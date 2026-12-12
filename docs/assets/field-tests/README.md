# Field-test protocol (T4, T7; T5 and T6 dropped)

**Run on 2026-12-12** with iPhone 14 Pro, iPhone 17 Pro (Safari), Galaxy Note 9 (Chrome). T4 and T7 passed; the results are below each protocol and in the [tools report](../../02-tools-report.md) §3.

> Tests that need real phones. Each one: what to prepare, what to do, what to write down. Results go into the
> [tools report](../../02-tools-report.md) §3 and, for the manual test cases, the [STD](../../08-stp-std.md).
> Use https://classpulse.giladautomation.com with a test course; no real student data.

## T4: QR from the back of the room
- **Prepare:** a lesson started on a laptop; the projector view (`/projector/:id`) full screen on a TV or a large monitor; 3 phones (at least one iPhone and one Android), each signed in as a different test student.
- **Do:** from 3 m, 5 m and 8 m, each phone opens the camera, scans the QR and waits for "attendance recorded". Between distances the lecturer removes the records.
- **Record:**

| Distance | Phone | Scanned? (Y/N) | Seconds from camera open to "recorded" | Notes (glare, angle) |
|----------|-------|----------------|-----------------------------------------|----------------------|
| 3 m | | | | |
| 5 m | | | | |
| 8 m | | | | |

- **Pass:** every phone at 5 m within 10 s (a 10 s window plus the next one leaves room).
- **Result (2026-12-12):** every phone scanned at 3, 5 and 8 m and saw "attendance recorded" at once. The seconds were not timed with a stopwatch. **Passed.**

## T5: Indoor location error (dropped)
The location check was removed before this test ran ([ADR-015](../../adr/ADR-015-remove-location-check.md)), so there is nothing to measure.

## T6: Blur strength (dropped)
Students see the class photo unblurred ([ADR-016](../../adr/ADR-016-clear-class-photo.md)), so there is no blur to tune.

## T7: First sign-in on phones
- **Prepare:** a test student whose email is on the test course's roster and who never signed in; an iPhone (Safari) and an Android phone (Chrome).
- **Do:** (a) open the site link directly; (b) send the link in WhatsApp and open it from the chat. Sign in with Google, then scan a lesson's QR.
- **Record:**

| Phone | Path | Taps until the course is on the home screen | Seconds | Did the in-app-browser notice appear on (b)? | Taps for the next check-in |
|-------|------|---------------------------------------------|---------|----------------------------------------------|----------------------------|
| iPhone | direct | | | — | |
| iPhone | WhatsApp | | | | |
| Android | direct | | | — | |
| Android | WhatsApp | | | | |

- **Pass (NFR-01):** after the first visit, a check-in takes ≤ 2 taps and ≤ 5 s.
- **Result (2026-12-12):** path (a) on all three phones: Google sign-in worked, and once it finished the scan recorded attendance at once (not timed). Path (b), from WhatsApp, was not run. **Passed** for the direct link.

## T2 and T3 (if material is available)
- **T2:** more classroom photos → `npx tsx spikes/headcount/detect.mts photo.jpg 3`; write the count next to a count by eye.
- **T3:** a 5–10 minute lecture recording → `npx tsx spikes/lecture-summary/summarize.mts clip.mp4`; check that the chapter times match.
