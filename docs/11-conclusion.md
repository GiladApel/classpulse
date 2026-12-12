# Conclusion: ClassPulse

> Assignment step 11. Results, plan against actual, the demo, a retrospective and future work.
> Written on 2026-11-24, before the demo; §3 is filled in after it.

## 1. Results summary
ClassPulse is a working, deployed web app for in-person lectures, used from students' phones with nothing to install. All ten planned features (F1–F10) are built and live at https://classpulse.giladautomation.com:
- **Attendance** by a rotating signed QR, with manual approval and Excel/CSV/Google Sheets export.
- **Anti-fraud** without face recognition: an AI headcount the lecturer can correct (counted by a face detector on the server when the model is unavailable), and a Visual Ping check (also after class), with the lecturer deciding.
- **Live class:** "I'm lost", anonymous questions, a course forum, polls from a slide or by hand with automatic close.
- **After class:** lecture summaries for students, a short improvement report for the lecturer with a trend, the lecture page, anonymous comments with export.
- **Homework:** a hidden AI rubric, two feedback checks without answers, one hand-in graded as a draft for the lecturer, copy detection.
- **Courses:** admins, rosters by email, weekly timetable, live lessons on the home screen.

**Quality, measured:** 225 unit and HTTP tests and 33 web component tests, 36 integration tests against a real PocketBase, 12 browser scenarios on Chromium and WebKit (two of them accessibility and phone-layout checks), all in CI on every push; ≥ 98 % line coverage on the domain packages; 78 requirements traced, 73 by automated tests, 5 manual, none untested; 80 check-ins in 30 s at server p95 183 ms.

### The UI redesign (M16)
After M15 the screens worked but each one styled itself. M16 rebuilt them on one small design system ([ADR-013](adr/ADR-013-ui-design-system.md), [EDD-Web](07-edd/web.md)) after studying how Slido, Wooclap, Mentimeter, Poll Everywhere, Kahoot and GOV.UK keep the same jobs simple. Measured with the same script before and after ([`e2e/screens/capture.spec.ts`](../e2e/screens/capture.spec.ts)):

| Measure | Before (M15) | After (M16) |
|---------|--------------|-------------|
| Serious accessibility violations (axe-core, 10 main screens) | 15 on 6 screens | **0** |
| JavaScript a student's phone downloads first (gzipped) | 157 KB (the whole app, lecturer screens included) | **140 KB** (lecturer screens load on first use; budget 150 KB in CI) |
| Colour families in the UI | 8 | **4** (zinc, and green/amber/red for status only) |
| Browser `confirm`/`prompt` dialogs | 9 | **0** (the app's own dialog) |
| Errors swallowed silently | 31 | **0** |
| Emoji used as icons | ~56 | **0** (lucide icons with labels) |
| Web component tests | 0 | **19** |

| Screen | Before | After |
|--------|--------|-------|
| Lecturer: attendance | [before](assets/screens/before/05-lecturer-attendance.png) | [after](assets/screens/after/05-lecturer-attendance.png) |
| Student: live lesson | [before](assets/screens/before/03-student-live.png) | [after](assets/screens/after/03-student-live.png) |
| Projector: poll | [before](assets/screens/before/09-projector-poll.png) | [after](assets/screens/after/09-projector-poll.png) |
| Lecturer: questions and polls | [before](assets/screens/before/06-lecturer-questions.png) | [after](assets/screens/after/06-lecturer-questions.png) |

The redesign also fixed two bugs found on the way: the projector glued the poll timer to the next word ("1:53הצבעות"), and the login page still asked students for an ID number after M15 had moved identity to email.

### Simplification (M17)
M16 made the screens consistent but left them busy: the student's lesson page had four tabs that did not fit a phone, and the lecturer saw every setting and every check at once. M17 applies progressive disclosure (SDD §2.1): one main action per screen, rare actions in a "עוד" menu or a dialog, and no empty sections. No feature was removed. Measured with the same script, which now also counts what each screen shows (`ui.json`):

| Measure | Before (M16) | After (M17) |
|---------|--------------|-------------|
| Tabs on the student's lesson page | 4 | **3** (attendance is a line at the top of "שיעור") |
| Screens whose tab row scrolls sideways on a 390 px phone | 6 of 14 | **0** (TC-080 in CI) |
| Controls on the lecturer's home (desktop / phone) | 10 / 11 | **4 / 5** (start a lesson from the course row; settings and "new course" in dialogs) |
| Controls on the lecturer's attendance tab | 16 | **14** (extra checks in a menu; the table in 5 columns, not 7) |
| Tabs on the lecturer's course page | 5 | **4** (roster and timetable under "ניהול") |
| Buttons under 44 px on a phone | small buttons were 36 px | **0** (TC-080) |
| Serious accessibility violations | 0 | **0** (one found on the way: the loading skeleton had a label without a role) |

The questions tab changed less in numbers (18 → 17): its controls are the questions' own actions, which grow with the questions. What changed there is what stays on screen when nothing happens: holding questions and grouping them into themes now sit in the list's menu.

| Screen | Before | After |
|--------|--------|-------|
| Student: live lesson (phone) | [before](assets/screens/m17-before/03-student-live.png) | [after](assets/screens/after-m17/03-student-live.png) |
| Lecturer: home (phone) | [before](assets/screens/m17-before/11-lecturer-home-phone.png) | [after](assets/screens/after-m17/11-lecturer-home-phone.png) |
| Lecturer: attendance | [before](assets/screens/m17-before/05-lecturer-attendance.png) | [after](assets/screens/after-m17/05-lecturer-attendance.png) |
| Lecturer: course page (phone) | [before](assets/screens/m17-before/14-course-hub-phone.png) | [after](assets/screens/after-m17/14-course-hub-phone.png) |

### Homework and questions (M18)
The same method applied to the two screens M17 left out. The lecturer's homework tab had an always-open publish form under the list; it is now a "שיעורי בית חדשים" button that opens the form in a dialog (controls on a phone: 14 → 10). An assignment's page now opens on who checked and handed in, with the AI's grade. The rubric follows, folded once it is locked, and deleting the homework sits in the page's menu. In the questions list, each row had two text buttons ("כתיבת תשובה", "נענתה"). The question itself now opens its answer box and "answered" is one icon, so each row is half as tall. The control count stays the same (two per question), but the list reads as questions, not buttons. TC-080 now covers both homework screens, and it found one more small target: the homework badge in the lesson header (26 px → 44 px).

| Screen | Before | After |
|--------|--------|-------|
| Lecturer: lesson homework tab (phone) | [before](assets/screens/m18-before/15-lecturer-homework-tab-phone.png) | [after](assets/screens/after-m18/15-lecturer-homework-tab-phone.png) |
| Lecturer: an assignment's page (phone) | [before](assets/screens/m18-before/16-lecturer-homework-phone.png) | [after](assets/screens/after-m18/16-lecturer-homework-phone.png) |
| Lecturer: questions and polls | [before](assets/screens/m18-before/06-lecturer-questions.png) | [after](assets/screens/after-m18/06-lecturer-questions.png) |

### Course management (M19)
A lecturer could create a course but not rename or delete it. The course page's "ניהול" tab now opens with the course's code and name ("שמירה" is enabled once something changed) and ends with "מחיקת הקורס": the dialog lists what goes with it and asks for the course code; deleting is refused while a lesson is live. The lecturer home reaches it from each course row's menu. FR-AD-03, UC-23, TC-081.

### One attendance check (M20)
The lesson had two spot checks: Roll-call (rescan a one-time QR within 30 s) and Visual Ping (tap your seat on the blurred class photo). Roll-call is gone. It was the weaker one, since a code can be photographed and sent out of the room in 30 s, and it was one more choice and one more projector screen to explain. Visual Ping got the piece it lacked: the lecturer now fixes the model's boxes on the class photo before the check (tap a missed person to add a box, tap a wrong box to remove it), and the count and the labels follow the fixed boxes. This also covers the case Roll-call was the fallback for: a photo the model could not count can now be marked by hand. The after-class check is a button instead of a menu, and a flagged student is told to see the lecturer instead of "the lecturer will check". FR-AF-03 now states the correction; TC-013, TC-014 and TC-015 test it.

### Fixes from a full test run (M21)
A tester went through the app as a lecturer and as a student on production. Checking each finding against the server log and the database showed that half were one cause: a lesson left open since the day before. The lesson stayed "live", and an "I'm lost" press landed 20 hours into a 45-minute transcript. A lesson still open 5 hours after its start now ends by itself. The other real defects fixed:
- The confusion ratio ignored members who pressed without checking in.
- The practice check scored a wrong final result like a partly right one (70 against the hand-in grade's 20). Both now use one scale.
- A student could upvote their own question.
- Formulas inside Hebrew were drawn backwards ("(2^n)O?").
- A class count that came back late from a busy AI service never reached the open screen.
- Homework hand-ins were counted against those who had started, not against the roster.

Smaller fixes: the course name before its code and on the live-lesson card, tab rows that fit a 360 px phone, a capped class photo, a visible "שמירה", renaming materials, a Hebrew roster name over an English Google name, and homework not handed in yet on the student's home. Two findings were not defects: the "I'm lost" button changes only after the server answers, and the 80 the tester saw was the practice check, while the lecturer's grade was 60.

### A second test run, and a count without the model
The tester ran the whole app a second time on production. Both large findings of the first run were fixed. Of the new ones, the server log and the database confirmed most, and one turned out not to be a bug: the "I'm lost" timeline had loaded, but a single press is below the threshold for a confusion point, so the strip showed one thin bar and a small note. Fixed:
- A closed poll's results disappeared from the lecturer's tab. They are now listed under the open poll.
- Manual attendance asked for a student number. Since sign-in is by email, most students' keys are generated, so no lecturer could know them. The lecturer now picks the student from the roster.
- An open poll hid "I'm lost" and the questions until the student voted. The poll now stays on top and nothing is hidden.
- A lecturer who opened a homework link saw the student's hand-in page. It now opens the lecturer's page.
- A failed summary asked for a transcript even when a transcript had failed, and called a busy AI service a failure.

Smaller fixes: a repeated "I'm lost" says the earlier press was counted, "הצבעה אחת" instead of "1 הצבעות", a greyed-out vote button on your own question, a clearer lesson-score card when there is only one lesson, timetable rows that fit a phone, and an admin who can delete an account that was never used (FR-AD-04).

The model service was overloaded twice in real use (once for about 15 minutes), and every class photo in that time came back uncounted. A spike (T11) ran a small face detector, YuNet, on six lecture-hall photos of 28–47 people and compared it with the model and with a hand count:

| Photo | By hand | Model | Faces |
|-------|---------|-------|-------|
| p2 | ~40 | 35 | 39 |
| p11 | ~44 | 42 | 44 |
| p15 | ~29 | 28 | 27 |

The model drops people in crowded back rows. Faces find them, but miss people looking down. Faces took under a second, against 4–6 s for the model. The server now counts faces whenever the model fails ([ADR-014](adr/ADR-014-face-count-fallback.md)), and the screen says so and asks the lecturer to add anyone looking down. FR-AF-01, TC-083.

The last change after the test run removed a feature. Every check-in asked the phone for its location and flagged a check-in far from the lecturer. Indoors, GPS is often tens of metres off, every student got a permission prompt, and a student who refused it was flagged for nothing. The QR that expires in 20 s and the class checks already catch a check-in from outside. The location check, its two policies, FR-ATT-06 and TC-007 were removed, and starting a lesson now only asks for its name, with "הרצאה N" filled in ([ADR-015](adr/ADR-015-remove-location-check.md)).

The blur went the same way. Students tapped their seat on a heavily blurred copy of the class photo, and in a full lecture hall that copy is colour blobs: an honest student could not find their own seat. They now see the photo as taken, still only during a check and only if checked in, and every class photo is deleted 24 hours after the lesson ([ADR-016](adr/ADR-016-clear-class-photo.md)). FR-AF-04, FR-AF-08, NFR-04 and TC-020 were reworded; field test T6 (blur strength) was dropped.

## 2. Plan vs. actual

| Deliverable | Planned (SoW) | Actual | Accepted? |
|-------------|---------------|--------|-----------|
| D-1 Repository + README | Clean clone runs; CI green | Done; CI on every push | Yes (CI) |
| D-2 Tools report | Every tool tried for real; ADRs | 11 field tests (T1, T8–T11 complete; T2, T3 partial; T4, T7 open; T5 and T6 dropped with the location check and the blur), 16 ADRs, `spikes/` | Partly: T4, T7 open |
| D-3 SoW | Six parts, Zoom out of scope | Done | Yes |
| D-4 SRS | Testable, traced, no Must in Gap | 78 requirements, matrix generated in CI, 0 Gap | Yes (CI) |
| D-5 Use cases | Full template | UC-01…UC-23, use-case and activity diagrams, user stories | Yes |
| D-6 SDD | Every requirement allocated | Done | Yes |
| D-7 EDD | Names match the code; Mermaid renders | 8 component EDDs, 5 state machines, API docs; all diagrams render | Yes |
| D-8 STP/STD | Test plan per class; numbered test cases | STP A.1–A.7, TC-001…TC-083 (TC-007 withdrawn) | Yes |
| D-9 Web app | Deployed, all tests pass | Deployed; CI green | Yes (CI, live URL) |
| D-10 Demo | Every step maps to a requirement; backup video | [Demo plan](10-demo-plan.md) ready | After the demo |
| D-11 Conclusion | Results, plan vs. actual, retrospective | This document | After the demo |

**Time.** The core (M1–M7) was built on 5 November; the scope then grew through M8–M14 (5–17 November) with features the lecturer asked for in class (comments with export, a report for the lecturer, polls that close by themselves, identity by email). M15, the move of every document to the lecturer's templates, CI and identity by email, started on 23 November against a plan of 30 November. Most time went to the features added after the first plan, not to the planned ones: scope was the main schedule risk (R-7), as the SoW predicted. M16, the UI redesign with its accessibility and size checks, followed on 9 December, M17, the simplification for phones, the same day, and M18, the homework and questions screens, on 10 December.

## 3. Demo results
*To be filled in after the demo:* what worked live, timings against the plan, how many students checked in, what failed and how plan B worked, the lecturer's questions.

## 4. Retrospective

| Keep | Stop | Start |
|------|------|-------|
| Measuring a change before and after with the same script (the UI audit) | Styling each screen on its own | An accessibility check and a bundle budget in CI from the first screen |
| Checking every screen at phone width, the lecturer's too | Showing every setting up front "just in case" | Deciding what a screen shows first before building it |
| Measuring before deciding: two spikes overturned the first plan (T8 model, T9 embeddings) | Writing documents after the code; they drifted (a documented offline queue and a planned provider that never existed had to be removed) | Generating what can be generated (the traceability matrix) and checking it in CI |
| Small commits, each with its tests | Large milestone commits (M1–M7 landed as one commit each) | Running the field tests early, on real phones, not just before the demo |
| A fake for every port, so 225 tests run in ~5 s | Planning without the lecturer's latest class in hand | A short check against the lecturer's notes every week |
| Hidden fields with an integration test each | | |

## 5. Future work
- Field tests T4 and T7 on real phones, T2's eighth photo, T3 on a real lecture clip.
- Counting faces first and asking the model only on request, if more lecture photos confirm T11 (it is faster and needs no quota).
- Zoom or Meet participation (out of scope by decision, SoW §3).
- Offline support for poor classroom networks.
- A database-side vote counter, so the API could run as more than one instance.
- Running the homework reviewer and the lecturer report on real student work and real lectures, then tuning the prompts.
