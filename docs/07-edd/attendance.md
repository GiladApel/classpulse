# EDD-Attendance

> Package `apps/api/src/attendance` (lessons, QR tokens, check-in, export). SDD §2.3. Covers FR-ATT-01 … FR-ATT-09.
> Courses, rosters and identity are in [EDD-Courses](courses.md).

## 1. Classes: Chain of Responsibility

```mermaid
classDiagram
  direction TB
  class CheckInRule {
    <<interface>>
    +check(ctx: CheckInContext) Promise~RuleResult~
  }
  class RuleResult {
    +kind: pass | reject
    +code: string
    +message: string
    +data: Record~string, unknown~
  }
  class CheckInContext {
    +session: Session
    +studentId: string
    +studentNumber: string
    +studentName: string
    +deviceId: string
    +token: string
    +now: Date
  }
  class TokenRule {
    -tokens: QrTokenService
    +check(ctx) Promise~RuleResult~
  }
  class SessionActiveRule {
    +check(ctx) Promise~RuleResult~
  }
  class DuplicateStudentRule {
    -repo: AttendanceRepository
    +check(ctx) Promise~RuleResult~
  }
  class DeviceBindingRule {
    -repo: AttendanceRepository
    +check(ctx) Promise~RuleResult~
  }
  class QrTokenService {
    -windowSec: number
    -clock: Clock
    +issue(sessionId: string, secret: string) string
    +parse(token: string) TokenClaims
    +verify(token: string, secret: string) TokenClaims
  }
  class AttendanceService {
    -baseRules: CheckInRule[]
    -repo: AttendanceRepository
    -clock: Clock
    +checkIn(ctx: CheckInContext) Promise~CheckInOutcome~
    +manualApprove(session, studentNumber, studentName, note) Promise~AttendanceRecord~
    +remove(recordId, reason) Promise~AttendanceRecord~
    +flag(recordId, reason) Promise~AttendanceRecord~
    +confirm(recordId) Promise~AttendanceRecord~
    +presentCount(sessionId) Promise~number~
    +requireParticipant(sessionId, studentNumber) Promise~AttendanceRecord~
    +get(recordId) Promise~AttendanceRecord~
    +listForSession(sessionId) Promise~AttendanceRecord[]~
  }
  class SessionService {
    -sessions: SessionRepository
    -courses: CourseRepository
    -tokens: QrTokenService
    -clock: Clock
    +start(lecturerId, input: StartSessionInput) Promise~Session~
    +setQuestionsPaused(session, paused) Promise~Session~
    +end(session) Promise~Session~
    +endForgotten() Promise~number~
    +purgeOldPhotos() Promise~number~
    +currentQrToken(session) QrTicket
    +get(sessionId) Promise~Session~
    +getCourse(courseId) Promise~Course~
    +getOwnedCourse(courseId, lecturerId) Promise~Course~
    +getOwned(sessionId, lecturerId) Promise~Session~
  }
  class AttendanceExportService {
    -repo: AttendanceRepository
    -courses: CourseRepository
    -users: UserRepository
    -exporters: Map~ExportFormat, SpreadsheetExporter~
    +formats() ExportFormat[]
    +export(session, format: ExportFormat) Promise~ExportOutput~
  }

  CheckInRule <|.. TokenRule
  CheckInRule <|.. SessionActiveRule
  CheckInRule <|.. DuplicateStudentRule
  CheckInRule <|.. DeviceBindingRule
  TokenRule o-- QrTokenService
  SessionService o-- QrTokenService
  AttendanceService o-- "*" CheckInRule : baseRules
  AttendanceExportService ..> SpreadsheetExporter
  CheckInRule ..> CheckInContext
  CheckInRule ..> RuleResult
```

## 2. Algorithms and rules

- **Rotating token.** `QrTokenService.issue` signs `sessionId.window` with the lesson's secret (HMAC-SHA256); `window = floor(now / 10 s)`. `verify` accepts the current or the previous window only (≤ 20 s of delay), compares the signature in constant time, and rejects a token signed for another lesson. The secret never leaves the server.
- **Chain semantics.** Rules run in order: `DuplicateStudentRule`, `TokenRule`, `SessionActiveRule`, `DeviceBindingRule`. The first `reject` stops the chain and becomes the message shown to the student. The duplicate check runs first, so a student already present who reopens an old link sees their own record instead of "code expired"; it can only return the caller's own record.
- **Idempotency.** `ALREADY_CHECKED_IN` is turned into "return the existing record". Two concurrent scans by the same student are caught by the unique index `(session, student_number)`; the loser also gets the existing record.
- **No location check.** The phone's location is not asked for. It was removed after the design phase ([ADR-015](../adr/ADR-015-remove-location-check.md)): indoor GPS errors made it a source of false flags, and the rotating QR, the headcount and the visual check already cover a check-in from outside the room.
- **A forgotten lesson.** `endForgotten` (a timer every minute) ends every lesson still active `MAX_LESSON_HOURS` (5) after its start, with `endedAt` = start + 5 h, so it stops showing as live and its lecture timeline stays within the lesson (`SessionRepository.listActiveStartedBefore`).
- **Class photos.** `purgeOldPhotos` (the same minute timer) deletes the headcount photos and challenge images of every lesson that ended `PHOTO_HOURS_AFTER_LESSON` (24) ago, then marks it `photosPurged` (`SessionRepository.listPhotosToPurge`, [ADR-016](../adr/ADR-016-clear-class-photo.md)).
- **Identity key.** Records store the student key (`studentNumber`) as well as the user id, so a lecturer can approve by hand a student who never signed in.
- **Export.** `AttendanceExportService` sorts by arrival time and adds each student's sign-in email (looked up by user id); only a real 9-digit ID is printed.

## 3. Data

| Collection | Key fields | Rules |
|------------|-----------|-------|
| sessions | course, title, status, started_at, ended_at, **qr_secret**, questions_paused | Read by the lecturer and course members; written only by the API |
| attendance_records | session, student, student_number, device_id, method, status, note | Unique (session, student_number); the lecturer reads all, a student only their own |

## 4. Sequences

### SD1: Student check-in (UC-01)

```mermaid
sequenceDiagram
  autonumber
  actor S as Student phone
  participant P as Projector view
  participant API as AttendanceController
  participant SS as SessionService
  participant AS as AttendanceService
  participant R as CheckInRule chain
  participant REPO as PbAttendanceRepository
  participant PB as PocketBase
  actor L as Lecturer attendance tab

  loop every 10 s
    P->>API: GET /sessions/:id/qr
    API->>SS: currentQrToken(session)
    SS-->>API: token (HMAC, window w)
    API-->>P: token
    P->>P: render QR(url + token)
  end

  S->>S: camera scans QR, opens /c/:token
  S->>S: signed in? (else Google sign-in, then POST /me/link)
  S->>API: POST /checkins {token, deviceId}
  API->>AS: checkIn(ctx)
  loop rules in order: DuplicateStudent, Token, SessionActive, DeviceBinding
    AS->>R: check(ctx)
    R-->>AS: pass / reject
  end
  alt any reject
    AS-->>API: CheckInRejected(code)
    API-->>S: 422 + Hebrew message (expired, other device)
  else all pass
    AS->>REPO: create(record {method: qr, status: present})
    REPO->>PB: insert attendance_records
    PB--)L: realtime "create", the row appears
    AS-->>API: AttendanceRecord
    API-->>S: 201, the app opens the forum tab with "attendance recorded"
  end
```

## 5. Errors and edge cases

| Code | HTTP | When |
|------|------|------|
| `TOKEN_INVALID` | 400 / 422 | A token that does not parse, or is signed for another lesson |
| `TOKEN_EXPIRED` | 422 | Older than the previous window |
| `SESSION_ENDED` | 422 | The lesson ended |
| `DEVICE_IN_USE` | 422 | Another student checked in from this device in this lesson |
| `DEVICE_MISSING` | 422 | No device id |
| `REMOVED` | 422 | The lecturer removed this student's record |
| `ONBOARDING_REQUIRED` | 409 | The user has no student key yet (the web app links first) |
| `NOT_CHECKED_IN` | 409 | `requireParticipant` for someone not present |
| `EXPORT_UNAVAILABLE` | 409 | Google Sheets export without a service account |

## 6. Configuration and performance

| Setting | Default | Where |
|---------|---------|-------|
| `QR_WINDOW_SEC` | 10 s (3 s in E2E) | env |

Budget (NFR-02): 80 check-ins in 30 s with server p95 < 500 ms, measured p95 183 ms (field test T1); a check-in is one rule chain plus one insert.

## 7. Alternatives considered

| Alternative | Why not |
|-------------|---------|
| A static QR per lesson | A photo sent to a friend at home would work all lesson |
| A location check (geofence) | Built in M3 and removed ([ADR-015](../adr/ADR-015-remove-location-check.md)): indoor GPS is often 30–100 m off, every check-in asked for location, and a denied permission became a false flag |
| Bluetooth / Wi-Fi proximity | Needs an installed app (against KISS) |
| Face recognition | Privacy (NFR-04); counting plus challenges is enough ([EDD-AntiFraud](anti-fraud.md)) |

## 8. Testing

- **Unit:** `QrTokenService.test.ts` (windows, tampering), `rules.test.ts` (each rule and the chain order), `AttendanceService.test.ts` (chain order, idempotency, manual approval, flags), `SessionService.test.ts`, `exporters.test.ts`.
- **HTTP:** `app.test.ts` (check-in, roles, export formats).
- **Integration:** `attendance.int.test.ts` (unique index under concurrency, a student reads only their own record, the secret is hidden).
- **E2E:** `attendance.spec.ts` (check-in appears within 1 s, export, expired token).
