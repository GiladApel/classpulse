# Software Design Document (SDD): ClassPulse

> Assignment step 6. The parts of the whole system and how they connect. How each part is built inside is in the
> [EDD](07-edd/README.md). Other documents cite sections here as "SDD §n".

## 1. Context

Who uses the system and which outside systems it depends on.

```mermaid
flowchart LR
  ST([Student<br/>phone browser])
  LE([Lecturer<br/>computer + projector])
  AD([Admin])
  subgraph CP[ClassPulse]
    SYS[Web app + API + PocketBase]
  end
  G[Google OAuth]
  GEM[Gemini API]
  GS[Google Sheets API]
  CF[Cloudflare<br/>HTTPS, tunnel]
  ST -- "check in, ask, vote, homework" --> CF
  LE -- "run lessons, rosters, reports" --> CF
  AD -- "appoint lecturers" --> CF
  CF --> SYS
  SYS -- "sign-in" --> G
  SYS -- "count, draft, summarise, review" --> GEM
  SYS -- "live attendance sheet" --> GS
```

## 2. Decomposition

```mermaid
flowchart TB
  subgraph WEB["2.1 apps/web: React PWA (Hebrew RTL)"]
    SV["Student pages<br/>home · /c/:token · /course/:id · /lesson/:id · /a/:id"]
    LV["Lecturer and admin pages<br/>/dash · /course/:id · /lesson/:id · /dash/assignment/:id · /admin"]
    PV["Projector<br/>/projector/:id"]
    APIC["api client<br/>(REST, Bearer = PB token)"]
    PBC["PocketBase SDK<br/>(sign-in, reads, subscriptions)"]
    SV & LV & PV --> APIC
    SV & LV & PV --> PBC
  end

  subgraph API["apps/api: Hono, TypeScript"]
    HTTP["2.2 http/<br/>controllers, auth, validation, errors"]
    ATT["2.3 attendance/<br/>sessions, QR, check-in rules, export"]
    CRS["2.4 courses and identity<br/>CourseService, RosterParser, StudentLinker, LessonAccess, admin/"]
    CH["2.5 challenge/<br/>headcount, Visual Ping"]
    ENG["2.6 engagement/<br/>feed, confusion, polls, comments"]
    CON["2.7 content/<br/>recordings, homework, materials"]
    AI["2.8 ai/<br/>LLMProvider + one class per AI task"]
    INF["2.9 infra/<br/>repositories, exporters, images, queue, clock"]
    ROOT["container.ts<br/>composition root"]
    HTTP --> ATT & CRS & CH & ENG & CON
    CH --> ATT
    ENG & CON --> CRS
    CH & ENG & CON --> AI
    ATT & CRS & CH & ENG & CON --> INF
    ROOT -. wires .-> HTTP
  end

  PB[("2.10 PocketBase<br/>SQLite · OAuth · realtime · files")]
  GEM[Gemini API]
  GS[Google Sheets API]

  APIC -- HTTPS --> HTTP
  PBC -- "HTTPS + SSE" --> PB
  INF -- "PB SDK, superuser" --> PB
  AI --> GEM
  INF --> GS
```

### 2.1 Web client (`apps/web`)
Pages for students (phone layout), lecturers (wide layout) and the projector (full screen, light). Reads and live updates come straight from PocketBase (`useLiveList`); every write goes to the API (`useAction`). Hebrew RTL, Tailwind, nothing to install. Screens are composed from 15 shared primitives on design tokens ([ADR-013](adr/ADR-013-ui-design-system.md), [EDD-Web](07-edd/web.md)); lecturer and admin screens load lazily, so a student's phone downloads only the student app. **Interfaces used:** REST API, PocketBase SDK.

**UI conventions** (checked in review and by `e2e/a11y.spec.ts`):
- One main action per screen, as the biggest button on it, never fixed over the content (a fixed button covered the poll answers in testing).
- Black is the only accent. Green, amber and red mean status only, and a status is always an icon and a word too.
- Every list has a loading state (skeleton), an empty state that says what to do next, and an error with "try again".
- Touch targets of at least 44 px on a phone, small buttons included; a visible focus ring on everything interactive; no browser `confirm`/`prompt`.
- Progressive disclosure: a screen shows its main content and one main action. Settings and rare actions (a lesson with custom settings, holding questions until after class, grouping questions into themes, publishing or deleting homework) sit in a "עוד" menu or a dialog. In a list, the item itself is the action (a question opens its answer box) and a row keeps at most one small button. A section with nothing to show is hidden, not an empty card.
- Every tab row fits a 390 px phone without scrolling sideways. The student's lesson page has three tabs (שיעור, חומרים, שיעורי בית): their attendance is a line at the top of "שיעור", above the poll, "I'm lost" and the questions. The lecturer's has four (נוכחות, שאלות וסקרים, חומרים, שיעורי בית); the course page has four for the lecturer, with the roster and the timetable together under "ניהול".
- One word per concept:

| Concept | Word on screen |
|---------|----------------|
| The live lesson's questions and polls (lecturer's lesson tab) | שאלות וסקרים |
| The lesson itself: attendance, poll, "I'm lost", questions (student's lesson tab) | שיעור |
| The course's details, roster and timetable, and deleting it (lecturer's course tab) | ניהול |
| The course's code and name (top of ניהול) / opening ניהול from the lecturer home | פרטי הקורס / ניהול הקורס |
| Deleting a course (bottom of ניהול; the dialog asks for the course code) | מחיקת הקורס / מחיקה לצמיתות |
| The menu of rare actions | עוד |
| The after-class check (a button next to the visual check) | בדיקה אחרי השיעור · 24 שעות |
| Fixing the AI's boxes on the class photo / marking people when it could not count | תיקון הזיהוי / סימון האנשים בתמונה |
| Removing the selected box / a count the lecturer fixed | הסרת הריבוע / סומן ידנית |
| The model service was overloaded / running the detection again on the same photo | שירות ה-AI עמוס כרגע / ניסיון חוזר |
| A student whose check-in a check flagged | הנוכחות שלך סומנה לבדיקה · גשו למרצה בסוף השיעור כדי לאמת את הנוכחות. |
| Starting a lesson: the dialog after any start button, with the suggested name / confirming it | שם השיעור (filled with הרצאה N) / אישור |
| Questions held until after class | שאלות מושהות |
| Publish homework (opens the form) | שיעורי בית חדשים |
| Questions between lessons (course tab) | פורום הקורס |
| Homework not handed in yet (student home) | מטלות להגשה |
| A course with a live lesson (lecturer home row) | שיעור פעיל |
| Renaming a material (its row menu) | שינוי כותרת |
| One open question / a transcript being processed | שאלה פתוחה אחת / ה-AI קורא את התמליל… |
| Deleting an unused account (admin, a user row's menu) | מחיקת המשתמש |
| "I'm lost" pressed again within its minute / one vote | הלחיצה הקודמת שלך כבר נספרה / הצבעה אחת |
| Manual attendance: a student from the roster / someone not on it | סטודנט · בחרו מהרשימה… / מישהו שלא ברשימה… |
| The lesson's closed polls (lecturer's questions tab, student's lesson after it ends) | סקרים מהשיעור |
| The student's own question (its vote button is greyed out) | השאלה שלך |
| A count made by the face detector because the model was unavailable | ספירת פנים |
| The report scores across the course's lessons (course lessons tab; one lesson shows its three scores, a chart from two on) / opening that lesson's report | ציוני השיעורים לאורך הקורס / לדוח השיעור |
| Cancel / confirm in a dialog | ביטול / אישור (or the action's own verb: מחיקה, הסרה, הגשה) |
| Running now | עכשיו (with a live dot) |
| A flagged check-in | לבדיקה |

### 2.2 HTTP layer (`apps/api/src/http`)
One controller per area (Session, Attendance, Course, Challenge, Engagement, Poll, Content, LectureContent, Homework, Admin). Resolves the PocketBase token to a user, guards roles per route, validates bodies, and maps domain errors to HTTP status codes. Holds no business rules.

### 2.3 Attendance (`attendance/`)
Lesson lifecycle (`SessionService`), rotating HMAC tokens (`QrTokenService`), the check-in rule chain (`DuplicateStudentRule → TokenRule → SessionActiveRule → DeviceBindingRule`), manual approval, and the attendance export (`AttendanceExportService`).

### 2.4 Courses and identity (`attendance/` + `admin/`)
Courses, rosters and the weekly timetable (`CourseService`, `RosterParser`); linking a signed-in student to roster rows by email (`StudentLinker`); who may take part in a live lesson (`LessonAccess`); admins appoint lecturers and delete unused accounts (`UserAdminService`).

### 2.5 Anti-fraud (`challenge/`)
Headcount from a class photo and the lecturer's corrections to its boxes, the challenge lifecycle (`ChallengeManager`, `Challenge` with `VisualPingChallenge`), and labelling taps against person boxes (`SeatHitTester`).

### 2.6 Engagement (`engagement/`)
"I'm lost" meter (`ConfusionMeter`), lesson and course forum (`FeedService`), polls with timers (`PollService`), anonymous lecture comments (`FeedbackService`) and their export (`CommentsExportService`).

### 2.7 Content (`content/`)
Recording upload and processing into a summary and a lecturer report (`RecordingPipeline`, `LessonSignals`), homework rubric, checks, hand-ins and grading (`HomeworkAnalysisService`, `ScoreCalculator`, `Fingerprinter`, `SimilarityAnalyzer`, `TextExtractor`), materials and practice questions (`MaterialService`, `PracticeService`).

### 2.8 AI (`ai/`)
The only place that talks to a model. `LLMProvider` (Strategy) with `GeminiProvider` and `MockProvider`, chosen by `LLMProviderFactory`. When the model cannot count a class photo, `FallbackPeopleCounter` hands it to `FaceCounter`, a face detector that runs on the server ([ADR-014](adr/ADR-014-face-count-fallback.md)). One class per task owns its prompt, JSON schema and output validation: `PeopleDetector`, `McqGenerator`, `FeedClusterer`, `LectureSummarizer`, `LectureCoach`, `HomeworkGuideGenerator`, `HomeworkReviewer`, `PracticeQuestionGenerator`.

### 2.9 Infrastructure (`infra/`)
Repositories (`Pb*Repository` for production, `InMemory*` for tests), spreadsheet exporters (xlsx, CSV, Google Sheets), photo normalising (`ImageProcessor`, sharp), chunked uploads (`UploadStore`), the background job queue (`BackgroundQueue`), per-key locks (`KeyedLock`) and time (`Clock`).

### 2.10 PocketBase
Accounts and Google sign-in, the database (SQLite), file storage and realtime push. Its list/view rules decide what each user may read and which live events they receive; collections written by the API have no create/update rule. Schema as code in `pocketbase/pb_migrations`.

## 3. Interfaces

| From → to | Interface | What goes through it |
|-----------|-----------|----------------------|
| Web → API | REST over HTTPS, JSON, `Authorization: Bearer <PocketBase token>` | Every write with a business rule ([API docs](07-edd/README.md#api)) |
| Web → PocketBase | PocketBase SDK: queries and server-sent events | Reads and live updates, filtered by the collection rules |
| API → PocketBase | PocketBase SDK as superuser, behind `Repository` interfaces | All writes, hidden fields |
| Domain → AI | `LLMProvider.generateStructured({task, prompt, schema, files})` | Structured JSON, validated by the task class |
| Domain → exports | `SpreadsheetExporter.export(table, meta)` | A table to xlsx, CSV or a Google Sheet |
| Domain → time, images | `Clock`, `ImageProcessor` | Injected, so tests use fixed time and fake images |

## 4. Data

Main entities (the full list of fields, and which are hidden, is the [data dictionary](04-srs.md#b-data-dictionary)).

```mermaid
erDiagram
  USERS ||--o{ COURSES : "teaches"
  COURSES ||--o{ ENROLLMENTS : "roster"
  COURSES ||--o{ COURSE_SLOTS : "timetable"
  COURSES ||--o{ SESSIONS : "lessons"
  COURSES ||--o{ FEED_POSTS : "forum"
  COURSES ||--o{ ASSIGNMENTS : "homework"
  SESSIONS ||--o{ ATTENDANCE_RECORDS : "check-ins"
  SESSIONS ||--o{ HEADCOUNTS : "photos"
  SESSIONS ||--o{ CHALLENGES : "checks"
  CHALLENGES ||--o{ CHALLENGE_RESPONSES : "taps"
  SESSIONS ||--o{ POLLS : "polls"
  POLLS ||--o{ POLL_VOTES : "votes"
  SESSIONS ||--o{ LOST_SIGNALS : "lost"
  SESSIONS ||--o{ LESSON_FEEDBACK : "comments"
  SESSIONS ||--o{ RECORDINGS : "summary, report"
  SESSIONS ||--o{ MATERIALS : "files, links"
  SESSIONS ||--o{ PRACTICE_QUESTIONS : "review"
  FEED_POSTS ||--o{ POST_VOTES : "upvotes"
  ASSIGNMENTS ||--o{ SUBMISSIONS : "checks, hand-ins"
  ASSIGNMENTS ||--o| ASSIGNMENT_INSIGHTS : "analysis"
  USERS ||--o{ ATTENDANCE_RECORDS : "student"
  USERS ||--o{ SUBMISSIONS : "student"
```

**Identity.** A student is known by the email they sign in with. Every user gets a *student key* (`users.student_id`): the 9-digit ID when a roster gives one, otherwise a generated 12-digit key. Records that belong to a student (check-ins, votes, submissions) store that key, and a roster row becomes the student's when the key is written into it (`StudentLinker`).

**Privacy by hidden fields.** Anonymous authors, "I'm lost" identities, the poll's correct answer until it closes, challenge and QR secrets, the homework rubric and the lecturer's notes, hand-in grades, copy-detection fingerprints and the lecturer report are hidden fields: only the API can read them. Every one has an integration test against the real PocketBase.

## 5. Deployment

```mermaid
flowchart LR
  subgraph Clients
    PH[Student phones]
    LP[Lecturer laptop]
    PJ[Projector]
  end
  CF[Cloudflare<br/>HTTPS + tunnel]
  subgraph VPS["VPS do-server (Docker Compose, 1 GB RAM, shared)"]
    NG["nginx (web)<br/>127.0.0.1:8092<br/>/ static app"]
    APIc["api container<br/>node:24-alpine, 320 MB"]
    PBc["pocketbase container<br/>SQLite in ./pb_data, 160 MB"]
    NG -- "/api/" --> APIc
    NG -- "/pb/" --> PBc
    APIc -- superuser --> PBc
  end
  GEM[Gemini API]
  PH & LP & PJ --> CF --> NG
  APIc --> GEM
```

- One public hostname, so the browser sees one origin (no CORS); the web build uses `VITE_PB_URL=/pb`.
- Nothing listens on a public port; HTTPS (needed for the camera) ends at Cloudflare.
- The PocketBase admin UI is refused through Cloudflare and used only through an SSH tunnel.
- `deploy/deploy.sh` builds locally, ships the build and the migrations, and runs `docker compose up`; secrets live only in the server's `.env`.
- The API is single-instance by design (in-memory job queue and locks).

## 6. Rationale

| Decision | Alternatives | Why this one | Record |
|----------|--------------|--------------|--------|
| PocketBase for data, sign-in and realtime | Supabase, Firebase | One binary, self-hosted, realtime and file storage included, schema as code | [ADR-001](adr/ADR-001-database.md) |
| A separate TypeScript API for business rules | PocketBase JS hooks | Real classes that map to the class diagrams, unit-testable without a database | [Tools report](02-tools-report.md) |
| Clients read PocketBase directly, write through the API | Everything through the API | Live updates for free (Observer), and rules stay in one place | §2.10 |
| The LLM behind an interface | Calling Gemini from each service | Swap the vendor or use the mock without touching services (NFR-06, NFR-08) | §2.8 |
| Anti-fraud by counting, not by recognising faces | Face recognition | Privacy (NFR-04); the lecturer keeps the decision | [Tools report](02-tools-report.md) |
| A face detector on the server counts when the model cannot | Only the model; the detector in the browser | The count survives an overloaded or exhausted model service, in under a second; the photo is on the server already (T11) | [ADR-014](adr/ADR-014-face-count-fallback.md) |
| Hosting on an existing VPS behind Cloudflare | Render, Fly.io | No cold start during the demo; HTTPS for the camera | [Tools report](02-tools-report.md) |

## 7. Requirement allocation

Every requirement of the [SRS](04-srs.md) is allocated to the component that implements it (the web client, §2.1, shows all of them and is not repeated).

| Component | Requirements |
|-----------|--------------|
| §2.3 Attendance | FR-ATT-01 … FR-ATT-09 |
| §2.4 Courses and identity | FR-AD-01 … FR-AD-04, FR-EN-01 … FR-EN-05, FR-TT-01 … FR-TT-04, FR-BC-05 |
| §2.5 Anti-fraud | FR-AF-01 … FR-AF-09 |
| §2.6 Engagement | FR-BC-01 … FR-BC-04, FR-BC-06, FR-BC-07, FR-PL-01 … FR-PL-05, FR-FB-01 … FR-FB-04 |
| §2.7 Content | FR-VS-01 … FR-VS-07, FR-HW-01 … FR-HW-10, FR-LP-01 … FR-LP-05 |
| §2.8 AI | The AI parts of FR-AF-01, FR-BC-04, FR-PL-02, FR-VS-03, FR-VS-06, FR-HW-01, FR-HW-04, FR-HW-08, FR-LP-02 |
| §2.9 Infrastructure | FR-ATT-09 and FR-FB-04 (exporters), FR-AF-04 (photo normalising), FR-VS-01 (chunked upload) |
| §2.1 Web client | NFR-09 (accessibility), NFR-10 (first-load budget) |
| §2.10 PocketBase | NFR-03, NFR-04 (access rules, hidden fields), the realtime parts of FR-ATT-07, FR-PL-03, FR-PL-04 |
| Whole system | NFR-01, NFR-02, NFR-05 … NFR-08 |

## 8. Architectural rules

1. **Dependency direction:** `http → domain → (ai, infra interfaces)`. Domain packages never import PocketBase, sharp or the Gemini SDK.
2. **Read/write split:** clients read and subscribe to PocketBase directly, filtered by the collection rules; every write that carries a business rule goes through the API. Those collections have no create/update rule, so only the API (superuser) writes them.
3. **Observer through PocketBase realtime:** PocketBase is the subject; each client subscribes to what it shows, and an API write notifies them. No custom WebSocket server.
4. **Composition root:** `container.ts` builds every object once and injects its dependencies. Switching Gemini and the mock is configuration (`LLM_PROVIDER`); another vendor is one new `LLMProvider` class.
5. **Persistence behind repositories:** the domain uses named repository methods, never PocketBase filters ([ADR-001](adr/ADR-001-database.md)).
6. **Secrets stay on the server:** QR secrets, the LLM key and the Google service-account key.
7. **One API instance:** the background queue and `KeyedLock` live in memory, by design for this scale.
