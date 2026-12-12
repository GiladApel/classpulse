# EDD-AntiFraud

> Package `apps/api/src/challenge`. SDD §2.5. Covers FR-AF-01 … FR-AF-09.
> The spot check: "everyone who is here, point at your seat on this photo".

## 1. Classes: Template Method + State + Factory

```mermaid
classDiagram
  direction TB
  class Challenge {
    <<abstract>>
    #data: ChallengeData
    +state: ChallengeData
    +isExpired(now: Date) boolean
    +start(now: Date, durationSec: number) void
    +accept(r: SubmittedResponse, ctx: AcceptContext) void
    +close(responses, eligible: string[], now: Date, force: boolean) Map~string, Verdict~
    #assertState(expected: ChallengeStatus) void
    #validatePayload(payload: ResponsePayload, now: Date)* void
    #evaluate(responses: SubmittedResponse[])* Map~string, Verdict~
  }
  class VisualPingChallenge {
    -boxes: Box[]
    -hitTester: SeatHitTester
    #validatePayload(payload) void
    #evaluate(responses) Map~string, Verdict~
  }
  class ChallengeFactory {
    +create(data: ChallengeData, deps)$ Challenge
  }
  class SeatHitTester {
    -padding: number
    +classify(taps: Map~string, Point~, boxes: Box[]) Map~string, Verdict~
  }
  class ChallengeManager {
    -detector: PeopleCounter
    -images: ImageProcessor
    -headcounts: HeadcountRepository
    -challenges: ChallengeRepository
    -responses: ChallengeResponseRepository
    -attendance: AttendanceService
    -clock: Clock
    +snapHeadcount(session, photo: Attachment) Promise~HeadcountResult~
    +correctBoxes(session, headcountId, boxes: Box[]) Promise~HeadcountResult~
    +redetect(session, headcountId) Promise~HeadcountResult~
    +getHeadcount(id) Promise~Headcount~
    +launch(session, type: ChallengeType, headcountId, opts: afterClass) Promise~ChallengeData~
    +submitResponse(challengeId, student, payload) Promise~void~
    +get(challengeId) Promise~ChallengeData~
    +close(challengeId, force) Promise~Map~
    +closeExpired() Promise~number~
  }
  class HeadcountResult {
    +headcount: Headcount
    +presentCount: number
    +mismatch: boolean
    +detectionFailed: boolean
    +aiBusy: boolean
    +countedBy: ai, faces or null
  }
  class HeadcountRepository {
    <<interface>>
    +create(data, photo) Promise~Headcount~
    +update(id, boxes, peopleCount, confidence) Promise~Headcount~
    +getPhoto(id) Promise~Buffer~
    +purgePhotos(sessionId) Promise~void~
  }
  class ChallengeRepository {
    <<interface>>
    +findActiveBySession(sessionId) Promise~ChallengeData~
    +purgeImages(sessionId) Promise~void~
    +existsForHeadcount(headcountId) Promise~boolean~
    +listActiveExpired(now) Promise~ChallengeData[]~
  }
  class ChallengeResponseRepository {
    <<interface>>
    +findByChallengeAndStudent(challengeId, studentNumber) Promise~ChallengeResponse~
    +listByChallenge(challengeId) Promise~ChallengeResponse[]~
    +setVerdict(id, verdict) Promise~void~
  }

  Challenge <|-- VisualPingChallenge
  ChallengeFactory ..> Challenge : creates
  VisualPingChallenge o-- SeatHitTester
  ChallengeManager ..> ChallengeFactory
  ChallengeManager o-- PeopleCounter
  ChallengeManager o-- ImageProcessor
  ChallengeManager o-- AttendanceService
  ChallengeManager o-- HeadcountRepository
  ChallengeManager o-- ChallengeRepository
  ChallengeManager o-- ChallengeResponseRepository
  ChallengeManager ..> HeadcountResult
```

The challenge's life (pending → active → closed) is the [Challenge state machine](README.md#challenge).

## 2. Algorithms and rules

- **Headcount.** A `PeopleCounter` returns person boxes: the model (`PeopleDetector`), or, when it fails, the face detector on the server (`FallbackPeopleCounter` → `FaceCounter`, [ADR-014](../adr/ADR-014-face-count-fallback.md)); `countedBy` tells the screen which, and a face count asks the lecturer to add people looking down; the count is the number of valid boxes, so the number shown always matches the boxes drawn ([EDD-AI](ai.md)). The server blurs a copy (`ImageProcessor.blur`: downscale, blur, upscale, so faces cannot be recovered) and stores both; `mismatch` is true when present check-ins exceed the count by more than the tolerance (10 %).
- **Correcting the boxes.** `correctBoxes` replaces the boxes with the lecturer's: each must lie inside the photo, at most 300. The count becomes the number of boxes and the confidence 1 (the lecturer counted), and `mismatch` is computed again. It also turns a photo the model could not read into a usable one. It is refused once any challenge used the photo (`PHOTO_IN_USE`), because the boxes decide that challenge's labels.
- **On the photo (web).** A tap on a person without a box adds one sized for that spot: the size of the boxes on the same row of seats; else the photo's boxes scaled for depth; else a seated person's size at that height, about a third at the top (the back rows) of the size at the bottom (`lib/photoBoxes.ts`). A drag draws a box of its own size. A tap on a box selects it and × removes it.
- **Busy model, retry.** When detection fails because the model service is overloaded (`LLMBusyError`), `HeadcountResult.aiBusy` says so and the screen offers "ניסיון חוזר". `redetect` runs the detection again on the stored clear photo and replaces the boxes; it is refused once a check used the photo (`PHOTO_IN_USE`) or after the lesson ended and deleted the clear photo (`PHOTO_GONE`); a second failure is `DETECTION_FAILED`, or `AI_BUSY` again.
- **Template Method.** `start`, `accept` and `close` fix the order of the guards: state, then expiry, then eligibility, then one answer per student. A subclass supplies only `validatePayload` (a Visual Ping checks the tap is inside the photo) and `evaluate`; Visual Ping is the one subclass since roll-call was removed (M20), and the template keeps another check type a new subclass. `close` adds `no_response` for every eligible student who did not answer, and flags every record whose label is not `ok`.
- **Eligibility.** Only students checked in (and not removed) when the challenge *started* are challenged; students who arrive later are not penalised.
- **`SeatHitTester`** (coordinates normalised to 0..1, each box padded by 0.03):
  - a tap inside no box → `empty_seat`;
  - two or more taps in the same box → `collision` for each (the lecturer decides who is real);
  - a tap inside two overlapping boxes → the nearest box centre wins;
  - no tap → `no_response`.
- **After class.** `launch(…, {afterClass: true})` is allowed only for a Visual Ping with a headcount, also on an ended lesson, and runs for 24 hours; it is answered from a card on the lesson page. The same `closeExpired` timer closes it.
- **One at a time.** A lesson has at most one active challenge.

## 3. Data

| Collection | Key fields | Rules |
|------------|-----------|-------|
| headcounts | session, photo (protected, deleted 24 h after the lesson), people_count, confidence, boxes, checkins_at_snap | The lecturer reads all; the photo is a protected file |
| challenges | session, headcount, type, status, started_at, expires_at, **secret**, image (the class photo, deleted 24 h after the lesson) | Checked-in students read the active challenge of their lesson (and so receive its realtime event) |
| challenge_responses | challenge, student, student_number, x, y, responded_at, verdict | Unique (challenge, student_number); a student reads only their own |

## 4. Sequences

### SD2: Headcount and Visual Ping (UC-13, UC-02)
```mermaid
sequenceDiagram
  autonumber
  actor L as Lecturer attendance tab
  participant API as ChallengeController
  participant CM as ChallengeManager
  participant PD as FallbackPeopleCounter
  participant LLM as LLMProvider
  participant IMG as ImageProcessor
  participant AS as AttendanceService
  participant PB as PocketBase
  actor S as Checked-in students

  L->>API: POST /sessions/:id/headcounts (photo)
  API->>CM: snapHeadcount(session, photo)
  CM->>PD: detect(photo)
  PD->>LLM: PeopleDetector: generateStructured(task=detect_people, schema, photo)
  alt the model answers
    LLM-->>PD: boxes
  else busy, out of quota or a broken answer
    PD->>PD: FaceCounter: YuNet on 640 px tiles, a box per face
  end
  PD-->>CM: Detection (count = number of boxes, method ai or faces)
  CM->>AS: presentCount(sessionId)
  AS-->>CM: 33
  CM->>PB: create headcounts {photo, count, boxes, checkins_at_snap}
  CM-->>API: HeadcountResult {count 28, present 33, mismatch true}
  API-->>L: "33 checked in vs ~28 people"

  L->>API: POST /sessions/:id/challenges {type: visual_ping, headcountId}
  API->>CM: launch(session, visual_ping, headcountId)
  CM->>CM: ChallengeFactory.create(), then start(now, 45) [pending to active]
  CM->>PB: create challenges {active, image = the class photo, expires_at = now + 45 s}
  PB--)S: realtime "create" (list rule: checked-in students only)
  PB--)L: realtime "create", the photo with a heatmap layer

  loop each student until expires_at
    S->>S: the class photo and a countdown, the student taps their seat
    S->>API: POST /challenges/:id/responses {x, y}
    API->>CM: submitResponse(challengeId, student, tap)
    CM->>CM: challenge.accept(r, {eligible, alreadyAnswered, now})
    alt not active, not eligible or already answered
      CM-->>API: DomainError
      API-->>S: 409
    else ok
      CM->>PB: create challenge_responses {x, y}
      PB--)L: realtime, a heatmap dot
      API-->>S: 200 "received"
    end
  end

  CM->>CM: closeExpired(), challenge.close(responses, eligible)
  CM->>CM: SeatHitTester.classify(taps, boxes)
  CM->>PB: update responses.verdict
  CM->>AS: flag(recordId, verdict) for each label not ok
  PB--)L: realtime, flagged rows
  L->>API: DELETE /attendance/:recordId or POST /attendance/:recordId/confirm
```

### SD3: Correcting the boxes (UC-13, step 4)
```mermaid
sequenceDiagram
  autonumber
  actor L as Lecturer attendance tab
  participant API as ChallengeController
  participant CM as ChallengeManager
  participant AS as AttendanceService
  participant PB as PocketBase

  L->>L: "תיקון הזיהוי", tap a person to add a box, tap a box and × to remove it
  L->>API: PUT /headcounts/:id/boxes {boxes}
  API->>CM: getHeadcount(id), then the lecturer must own its lesson
  API->>CM: correctBoxes(session, headcountId, boxes)
  CM->>CM: every box inside the photo, at most 300
  CM->>PB: existsForHeadcount(headcountId)
  alt a check already used the photo
    CM-->>API: PHOTO_IN_USE
    API-->>L: 409
  else
    CM->>PB: update headcounts {boxes, people_count = boxes, confidence 1}
    CM->>AS: presentCount(sessionId)
    CM-->>API: HeadcountResult {count, present, mismatch}
    API-->>L: "33 checked in vs 31 people", marked by hand
  end
```

## 5. Errors and edge cases

| Code | HTTP | When |
|------|------|------|
| `CHALLENGE_ACTIVE` | 409 | Launching while another challenge of the lesson is active |
| `PHOTO_REQUIRED` | 409 | An after-class check without a class photo |
| `PHOTO_IN_USE` | 409 | Correcting the boxes of, or re-detecting, a photo a check already used |
| `PHOTO_GONE` | 409 | Re-detecting, or starting an after-class check, once the photo was deleted (24 h after the lesson) |
| `AI_BUSY` / `DETECTION_FAILED` | 409 | Re-detecting while the model service is overloaded, or it failed again |
| `BAD_BOX` / `TOO_MANY_BOXES` | 400 | A box outside the photo, or more than 300 |
| `NOT_FOUND` | 404 | A headcount that does not exist or belongs to another lesson |
| `SESSION_ENDED` | 409 | A live challenge on an ended lesson (only the after-class check is allowed) |
| `NOT_CHECKED_IN` | 409 | A response from a student who was not checked in when it started |
| Challenge state errors | 409 | Answering a closed challenge, or answering twice |

Edge cases: an LLM failure leaves the headcount with `detectionFailed` ("count unavailable"); the lecturer can mark the people by hand or take another photo. A student removed during the challenge is not labelled.

## 6. Configuration and performance

| Setting | Default |
|---------|---------|
| Visual Ping / after-class duration | 45 s / 24 h |
| Mismatch tolerance | 10 % |
| Class photos kept | 24 h after the lesson ends (`PHOTO_HOURS_AFTER_LESSON`), then deleted by a timer every minute |
| Box padding | 0.03 |
| Class photo | ≤ 15 MB |
| Expiry timer | every 2 s (`index.ts`, shared with polls) |

## 7. Alternatives considered

| Alternative | Why not |
|-------------|---------|
| Face recognition per student | Privacy (NFR-04), consent, and accuracy in a lecture hall |
| A blurred copy for students ([ADR-006](../adr/ADR-006-blur.md), until [ADR-016](../adr/ADR-016-clear-class-photo.md)) | In a full lecture hall the blurred copy is colour blobs and a student cannot find their own seat |
| Automatic removal of flagged records | The lecturer keeps the decision (FR-AF-07); `collision` is ambiguous by nature |
| Roll-call (rescan a one-time QR within 30 s) | Built in M4 and removed in M20: a student in the room can photograph the code and send it to a friend outside within 30 s, so it is weaker than a seat tap, and a second check type was one more thing to explain. The hand-corrected boxes cover the case it was the fallback for (a photo the model could not count) |
| Automatic re-detection when the count looks wrong | The lecturer sees the room; fixing a box by hand is faster than another model call and cannot get worse |

## 8. Testing

- **Unit:** `Challenge.test.ts` (template order, state, expiry, eligibility), `SeatHitTester.test.ts` (empty seat, collision, overlap, padding), `ChallengeManager.test.ts` (headcount mismatch, the face detector standing in, correcting the boxes, launch rules, after-class, close and flags), `PeopleDetector.test.ts`.
- **HTTP:** `app.challenge.test.ts` (roles, responses, correcting the boxes).
- **Integration:** `challenges.int.test.ts` (only checked-in students see the challenge, the secret and the headcount photo are hidden, corrected boxes are stored and lock once used, photos are deleted by the purge).
- **E2E:** `challenge.spec.ts` (the lecturer fixes the boxes and they decide the Visual Ping labels; the flagged student is told to see the lecturer; after-class check from home).
