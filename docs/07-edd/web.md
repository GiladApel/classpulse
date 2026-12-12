# EDD-Web

> Package `apps/web/src`: the React client for phones, the lecturer's laptop and the projector.
> SDD §2.1. Serves NFR-09 (accessibility) and NFR-10 (first-load budget), and shows every FR. Design decision: [ADR-013](../adr/ADR-013-ui-design-system.md).

## 1. Components and hooks: Composite + Observer

Screens are composed from a small set of primitives (`components/ui/`); data reaches them through three hooks. Live data is an Observer over PocketBase realtime; actions go to the API.

```mermaid
classDiagram
  direction TB
  class useLiveList~T~ {
    <<hook>>
    +items T[]
    +loading boolean
    +error string
    +retry() void
  }
  class useSession {
    <<hook>>
    +session SessionRecord
    +course CourseRecord
    +live boolean
    +questionsPaused boolean
    +error string
  }
  class useAction {
    <<hook>>
    +run(fn) Promise
    +busy boolean
    +error string
  }
  class DialogProvider {
    +confirm(options) Promise~boolean~
    +prompt(options) Promise~string~
  }
  class ToastProvider {
    +ok(text) void
    +error(text) void
  }
  class LessonPage {
    +studentTabs lesson, materials, homework
    +lecturerTabs attendance, forum, materials, homework
  }
  class ForumTab
  class AttendanceStatus
  class LecturerAttendance
  class StudentLivePanel
  class EngagementPanel
  class Feed
  class FeedBoard
  class ProjectorPage
  class DataTable~T~ {
    +columns Column[]
    +rows T[]
    +loading boolean
    +empty ReactNode
  }
  class Primitives {
    Button, IconButton, Card, Section, PageHeader, Stat
    Badge, Tabs, Menu, Dialog, FilePicker, Bidi
    EmptyState, Skeleton, ErrorText
  }
  LessonPage --> useSession
  LessonPage --> LecturerAttendance : lazy, lecturer only
  LessonPage --> ForumTab
  ForumTab --> AttendanceStatus : student
  ForumTab --> StudentLivePanel : student, live
  ForumTab --> EngagementPanel : lazy, lecturer only
  StudentLivePanel --> Feed
  EngagementPanel --> FeedBoard
  LecturerAttendance --> DataTable
  Feed --> useLiveList
  FeedBoard --> useLiveList
  LecturerAttendance --> useLiveList
  LecturerAttendance --> useAction
  Feed --> useAction
  ProjectorPage --> useLiveList
  LessonPage --> DialogProvider : confirm
  LessonPage ..> Primitives
  StudentLivePanel ..> Primitives
  LecturerAttendance ..> Primitives
```

| Part | Role |
|------|------|
| `components/ui/` | The 15 primitives. Tokens from `index.css` (`@theme`): zinc neutrals, black accent, `ok`/`warn`/`bad` for status only |
| `lib/useLiveRecords.ts` | `useLiveList`: first load + realtime subscription, with `loading` (so no false "empty"), `error` and `retry` |
| `lib/useSession.ts` | One lesson record, loaded once with its course and kept live, for the whole lesson page |
| `lib/useAction.ts` | `useAction` and `errorMessage`: one busy flag and one Hebrew message per action |
| `lib/icons.ts` | Every lucide icon, one file each |
| `components/ExportMenu.tsx` | Excel/CSV/Sheets in one menu; asks `/config` once per page load |
| `components/lesson/ForumTab.tsx` | The lecturer's "שאלות וסקרים" tab, and the student's "שיעור" tab: `AttendanceStatus` on top, then the live panel (or, after the lesson, feedback, closed polls and the read-only questions) |
| `components/lesson/AttendanceStatus.tsx` | The student's attendance in one line: marked at a time (with a note when flagged), or how to mark it |
| `components/StartLessonDialog.tsx` | Every "start a lesson" button (the timetable's now card, a course row, the course's lessons) opens it: the next name "הרצאה N" is filled in, the lecturer keeps or changes it and confirms ("אישור") |

## 2. Algorithms and rules
- **Live list merge.** Events that arrive while the first list loads are kept (the list adds only records not yet seen); `update` replaces, `delete` removes.
- **What a screen shows first.** The main content and one main action; rare actions sit in a "עוד" menu or a dialog, and a section with nothing to show is not drawn. The attendance check offers only the class photo until there is a count; the visual check then appears, as the main button when more students are marked than counted.
- **Tabs on a phone.** Tabs share the row's width below 640 px; the student's lesson page has three, so every row fits 390 px (TC-080).
- **Late results.** The class count is a live list, so a count that arrives late (a slow AI service, a retry the browser gave up on) shows up by itself.
- **Poll first on the phone.** An open poll sits on top of the student's lesson, above "I'm lost" and the questions; nothing is hidden while it is open, so a student who does not vote can still say they are lost. "I'm lost" pressed again within its minute (after a reload) says the earlier tap was already counted.
- **Closed polls.** The lecturer's questions tab lists the lesson's closed polls with their results under the open one, as the student's page does after the lesson.
- **Manual attendance.** The lecturer picks the student from the roster (rows of students who signed in); typing a student number is only for someone not on it, since most keys are generated at sign-in.
- **Homework links.** `/a/:id` is the student's page; a lecturer who opens it (`AssignmentForStudent`) is sent to `/dash/assignment/:id`.
- **Your own question.** Post authors are hidden fields, so the page cannot ask who wrote a question; `lib/myPosts.ts` keeps the ids of the questions this device posted (localStorage) and the vote button on them is greyed out as "השאלה שלך". On another device the server's `OWN_POST` still refuses the vote.
- **Course page header.** The course name is the heading and its code follows it, as on the home page.
- **Timeline errors.** If the "I'm lost" timeline cannot be loaded, the summary says so instead of dropping the timeline in silence.
- **Questions order.** Open before answered; among open ones by votes (or newest first), ties by time.
- **Seat picker.** A tap gives `(x, y)` as fractions of the photo; with the keyboard, arrows move a marker by 5 % and Enter sends it.
- **RTL.** Only logical properties (`ms`, `ps`, `start`); numbers and codes in `<bdi dir="ltr">`; arrows that mean "back" or "forward" are drawn for RTL.
- **Formulas inside Hebrew.** `Bidi` wraps each left-to-right run of a text (from a Latin or Greek letter, digit or math sign to the last such character or closing bracket) in `<bdi dir="ltr">`, so "למה O(n^2)?" is not shown as "(2^n)O?". Questions, answers, polls, summaries, practice questions, the rubric and the homework report use it.
- **Narrow phones.** Below 380 px tabs use smaller text and padding, so every tab row also fits a 360 px Android phone; the row never shows a scrollbar (TC-080).

## 3. Data
The client reads the collections of the [data dictionary](../04-srs.md#b-data-dictionary) directly from PocketBase, which applies each collection's rules to every read and realtime event. It writes only through the API.

## 4. Sequences

**SD-W1 · A screen loads a live list and runs an action**

```mermaid
sequenceDiagram
  actor L as Lecturer
  participant T as LecturerAttendance
  participant H as useLiveList
  participant PB as PocketBase
  participant A as useAction
  participant API as API
  T->>H: attendance_records of the session
  H->>PB: subscribe (filter)
  H->>PB: getFullList (filter, sort)
  H-->>T: loading = true, the table shows a skeleton
  PB-->>H: list
  H-->>T: items, loading = false
  L->>T: Remove (row menu)
  T->>T: usePrompt asks for the reason
  T->>A: run(DELETE /attendance/id)
  A->>API: request
  alt rule broken
    API-->>A: 4xx with a Hebrew message
    A-->>T: error shown above the table
  else done
    API-->>A: 200
    PB-->>H: realtime update
    H-->>T: the row shows "removed"
  end
```

## 5. Errors and edge cases
- Every failed read shows `ErrorText` with "try again" (`retry`); every failed action shows the API's message, or a generic one for 5xx and network errors. Nothing is swallowed silently.
- A request cancelled by a newer one is not an error.
- Unsubscribing after the connection dropped is ignored: there is nothing left to clean up.
- Without clipboard access (some in-app browsers), the login page shows the link in a dialog to copy by hand.

## 6. Configuration and performance

| Item | Value |
|------|-------|
| `VITE_PB_URL` | PocketBase URL (`/pb` in production) |
| Student first load | 140 KB gzipped JS (budget 150 KB, NFR-10, checked in CI) |
| Lazy chunks | Lecturer home, projector, homework admin, admin, and the lecturer panels inside the lesson and course pages |
| Fonts | Heebo variable, Hebrew subset 12 KB, loaded only for the characters on the page |
| Touch targets | Buttons 44 px (`md`), 52 px (`lg`); icon buttons 44 px |

## 7. Alternatives considered

| Alternative | Why not |
|-------------|---------|
| A component library (MUI, Chakra) | Larger than the student app itself |
| shadcn/ui (Radix) | RTL pop-ups need `dir` passed by hand; parts we do not use |
| `window.confirm` / `prompt` | Unstyled, untranslatable buttons, and blocked in some in-app browsers |
| A global store (Redux, Zustand) | Each screen's data is a live PocketBase list; hooks are enough |
| Dark projector | Washed out on real projectors |

## 8. Testing
- **Unit (Vitest + Testing Library, jsdom):** `useAction.test.ts` (busy, errors kept as messages), `useLiveRecords.test.ts` (loading, merge of early events, update/delete, retry, cancelled requests, unsubscribe), `components/ui/ui.test.tsx` (confirm and prompt, table loading/empty/rows, tabs with arrow keys in RTL, file picker).
- **E2E:** every scenario in `e2e/` drives these screens on Chromium and WebKit; `e2e/a11y.spec.ts` runs axe-core on the main screens (TC-078).
- **Budget:** `npm run budget` after the build (TC-079).
- **Screenshots:** `npm run screens` captures the main screens with their axe report, before and after a UI change.
