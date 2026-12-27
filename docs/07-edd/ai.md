# EDD-AI

> Package `apps/api/src/ai`: the only place that talks to a model, and the face detector that counts when it cannot. SDD §2.8. Serves the AI parts of FR-AF-01,
> FR-BC-04, FR-PL-02, FR-VS-03, FR-VS-06, FR-HW-01, FR-HW-04, FR-HW-08, FR-HW-10, FR-LP-02.

## 1. Classes: Strategy + Adapter + Factory

```mermaid
classDiagram
  direction TB
  class LLMProvider {
    <<interface>>
    +generateStructured~T~(req: StructuredRequest) Promise~T~
  }
  class GeminiProvider {
    -client: GoogleGenAI
    -model: string
    +generateStructured~T~(req) Promise~T~
    -generate(params) Promise~GenerateContentResponse~
  }
  class MockProvider {
    -fixtures: Record~string, Fixture~
    +generateStructured~T~(req) Promise~T~
  }
  class LLMProviderFactory {
    +create(cfg: AiConfig)$ LLMProvider
  }
  class StructuredRequest {
    +task: string
    +prompt: string
    +schema: JsonSchema
    +files: Attachment[]
  }
  class LLMOutputError
  class LLMBusyError
  class PeopleCounter {
    <<interface>>
    +detect(photo: InlineAttachment) Promise~Detection~
  }
  class Detection {
    +count: number
    +confidence: number
    +boxes: Box[]
    +method: ai or faces
  }
  class PeopleDetector {
    -llm: LLMProvider
    +detect(photo: Attachment) Promise~Detection~
    +toBox(v)$ Box
  }
  class FaceCounter {
    -modelPath: string
    -session: InferenceSession
    +detect(photo: InlineAttachment) Promise~Detection~
  }
  class FallbackPeopleCounter {
    -primary: PeopleCounter
    -fallback: PeopleCounter
    +detect(photo: InlineAttachment) Promise~Detection~
  }
  class McqGenerator {
    -llm: LLMProvider
    +fromSlide(slide: Attachment) Promise~McqDraft[]~
    +toDraft(q)$ McqDraft
  }
  class PracticeQuestionGenerator {
    -llm: LLMProvider
    +fromLecture(deck: Attachment) Promise~string[]~
  }
  class LectureSummarizer {
    -llm: LLMProvider
    +summarize(source: LectureSource) Promise~LectureSummary~
    +validate(raw)$ LectureSummary
  }
  class LectureCoach {
    -llm: LLMProvider
    +review(source: LectureSource, signals: ClassSignals) Promise~LectureCoaching~
    +validate(raw, heardAudio)$ LectureCoaching
  }
  class HomeworkGuideGenerator {
    -llm: LLMProvider
    +fromHomework(pdf: Attachment, notes) Promise~ReviewGuide~
    +validate(raw)$ ReviewGuide
    +outline(guide)$ GuideOutline
  }
  class HomeworkReviewer {
    -llm: LLMProvider
    +reviewSolution(guide, solution: Attachment[], opts: notes, final) Promise~marks, mistakes~
    +validateSections(raw, guide)$ marks, mistakes
    +commonMistakes(perStudent: string[][], assignment) Promise~CommonMistake[]~
  }
  class FeedClusterer {
    -llm: LLMProvider
    +cluster(posts: FeedPost[]) Promise~Theme[]~
  }

  LLMProvider <|.. GeminiProvider
  GeminiProvider ..> LLMBusyError : throws
  LLMProvider <|.. MockProvider
  LLMProviderFactory ..> LLMProvider : creates
  LLMProvider ..> StructuredRequest
  PeopleDetector o-- LLMProvider
  PeopleCounter <|.. PeopleDetector
  PeopleCounter <|.. FaceCounter
  PeopleCounter <|.. FallbackPeopleCounter
  FallbackPeopleCounter o-- PeopleCounter : primary, fallback
  PeopleCounter ..> Detection
  McqGenerator o-- LLMProvider
  PracticeQuestionGenerator o-- LLMProvider
  LectureSummarizer o-- LLMProvider
  LectureCoach o-- LLMProvider
  HomeworkGuideGenerator o-- LLMProvider
  HomeworkReviewer o-- LLMProvider
  FeedClusterer o-- LLMProvider
  PeopleDetector ..> LLMOutputError : throws
```

## 2. Algorithms and rules

**Counting without the model ([ADR-014](../adr/ADR-014-face-count-fallback.md)).** `PeopleCounter` is the class count's Strategy. `FallbackPeopleCounter` asks `PeopleDetector` and, if it throws for any reason, `FaceCounter`; if both fail it rethrows the model's error, so "busy" still reaches the screen. `FaceCounter` runs YuNet (OpenCV model zoo, 230 KB, MIT) through ONNX Runtime's WebAssembly build, loaded on first use: the photo is cut into 640 × 640 tiles that overlap by 64 px; each anchor's score is √(class × objectness) and faces under 0.5 are dropped; a face that overlaps a better one (IoU > 0.3) or whose centre lies inside it is the same person; each face becomes a head-and-shoulders box (2.2 face widths, from 0.3 face heights above to 2.4 below its top), clamped to the photo. Its confidence is 0.6, because people looking down are missed (T11).

Every task class owns its prompt and JSON schema, and validates the reply before it reaches the domain: a malformed reply raises `LLMOutputError`. Student and lecturer files are passed as **data**, never as instructions (text addressing the model is ignored). Each prompt states the language to answer in.

| Task class | Task id | Input → output | Validation |
|------------|---------|----------------|------------|
| `PeopleDetector` | `detect_people` | class photo → person boxes | Gemini returns `box_2d = [ymin, xmin, ymax, xmax]` on a 0–1000 grid; converted to normalised `{x, y, w, h}`, clamped, degenerate boxes dropped; count = number of boxes |
| `McqGenerator` | `generate_mcq` | slide image → ≤ 3 drafts | A draft needs 2+ non-empty options and a correct index that exists; none left → error |
| `PracticeQuestionGenerator` | `generate_practice` | slide deck → ≤ 8 open questions | Empty, over-long and repeated questions dropped |
| `FeedClusterer` | `cluster_feed` | open posts → themes | Only post ids it was given; each post in at most one theme |
| `LectureSummarizer` | `summarize_lecture` | video, audio or transcript → TL;DR, chapters, concepts, 5 questions | Chapter starts asked as MM:SS and parsed (T3); malformed ones dropped; sorted |
| `LectureCoach` | `coach_lecture` | the same source + class signals → scores, tips, promises, language, audio | Scores clamped to 1–5; at most 5 tips; a time of −1 means unknown; no audio notes for a transcript |
| `HomeworkGuideGenerator` | `generate_homework_guide` | homework PDF + lecturer notes → rubric | IDs (`q1`, `q1.2`) assigned by code, never by the model; ≤ 20 questions, ≤ 12 sections each; notes ≤ 3000 characters |
| `HomeworkReviewer` | `review_homework_solution` | rubric + solution → one mark per section | Exactly one mark per rubric section in order; unknown ids dropped; a missing section is unanswered (0); an answered 0 becomes 1. `commonMistakes` (task `aggregate_mistakes`) merges the per-student mistakes into class-wide ones |

**Practice vs. final review.** A feedback check goes to the student, so its prompt forbids the answer, working code, a final result or a rewritten passage. A `final` review is a grading draft for the lecturer and may state the correct idea.

**Large media.** An `Attachment` is in-memory bytes or a file path. `GeminiProvider` sends small files inline and uploads anything larger than ~15 MB (or any path) through the Gemini Files API, waits until it is `ACTIVE`, and deletes it afterwards. Video uses low media resolution (~66 tokens per frame), so a 90-minute lecture fits the context window.

**Retries.** The Google SDK does not retry by default; `GeminiProvider` enables its retry options (4 attempts, up to 8 s) for 429 and 5xx. A 503 or 429 that outlasts them becomes `LLMBusyError` (`isOverloaded`), so a screen can say "the AI service is busy, try again in a minute" instead of a generic failure. The log line (`busyLog`) keeps the task and Google's status: 503 is Google's load, 429 is this project's quota, and only the second needs action.

## 3. Data
No collections of its own; outputs are stored by the calling service (`headcounts.boxes`, `recordings.summary` and `coaching`, `assignments.guide`, `submissions.report` and `final_report`).

## 4. Sequences
The AI calls appear in SD2 ([EDD-AntiFraud](anti-fraud.md)), SD4 and SD7 ([EDD-LiveClass](live-class.md)), SD5 ([EDD-LectureContent](lecture-content.md)) and SD6 ([EDD-Homework](homework.md)).

## 5. Errors and edge cases

| Error | HTTP | When |
|-------|------|------|
| `LLM_OUTPUT` (`LLMOutputError`) | 409 | The reply failed validation (no usable boxes, drafts, questions or sections) |
| `AI_BUSY` (`LLMBusyError`) | 409 | The service answered 503 ("high demand") or 429 after the retries; worth trying again later |
| Provider errors | 500 for a direct call; a stored `failed` status for background jobs | Quota, overload, network |

A background job that fails keeps the previous result where there is one (a failed check keeps the last report; a failed report keeps the summary).

## 6. Configuration and performance

| Setting | Default | Where |
|---------|---------|-------|
| `LLM_PROVIDER` | `mock` without a key, `gemini` in production | env |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | env |
| `GEMINI_API_KEY` | — | env (server only) |

Measured (field test T8): headcount on `gemini-3.1-flash-lite` ~3 s and stable; `3.5-flash` ~25 s; larger models returned 503 "high demand".

## 7. Alternatives considered

| Alternative | Why not |
|-------------|---------|
| Calling the vendor SDK from each service | Untestable without the network; vendor lock-in (NFR-06) |
| Free-text replies parsed by regex | JSON schema output plus validation is reliable |
| Embeddings for homework similarity | Could not separate a copy from honest work (T9); fingerprints instead ([EDD-Homework](homework.md)) |
| A larger model by default | Slower and often unavailable on the free tier (T8) |

Adding a vendor is one new `LLMProvider` class and one line in `LLMProviderFactory`; no service changes (OCP).

## 8. Testing

- **Unit:** `PeopleDetector.test.ts`, `FaceCounter.test.ts` (decoding, duplicates, person boxes, the real model on an empty photo), `PeopleCounter.test.ts` (fallback order, both failing), `HomeworkGuideGenerator.test.ts`, `HomeworkReviewer.test.ts`, `LectureCoach.test.ts` (validation of malformed replies); every service test runs on `MockProvider` with fixtures keyed by task id.
- **Spikes on the real model:** headcount, model choice, summary, homework review and injection (see the [tools report](../02-tools-report.md)).
