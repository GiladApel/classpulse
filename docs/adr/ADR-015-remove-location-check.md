# ADR-015: Remove the location check from check-in

| | |
|---|---|
| **Status** | Accepted (after the second test run); replaces the location part of [ADR-011](ADR-011-rotating-qr.md) |
| **Deciders** | Gilad Apel |
| **Scope** | Whether a check-in also proves where the phone is |
| **Related** | [ADR-010](ADR-010-anti-fraud.md) · [ADR-011](ADR-011-rotating-qr.md) · [ADR-014](ADR-014-face-count-fallback.md) · [EDD-Attendance](../07-edd/attendance.md) |

## Context
Since M3 every check-in asked the phone for its location, and the lesson stored the lecturer's position, a radius (50 m) and a mode: lenient (accept and flag) or strict (refuse). In use it cost more than it gave:
- **Indoor GPS is often 30–100 m off** (risk R-1). The field test meant to set the radius (T5) was never run in a classroom, so the radius was a guess.
- **Every student got a location prompt** on every check-in, a step that has nothing to do with learning.
- **A refused permission became a flag.** A student who said no was marked "location unknown" on the lecturer's list: a flag that says nothing about where the student is.
- **The case it was meant to catch is already covered.** A photo of the QR sent home expires in ≤ 20 s ([ADR-011](ADR-011-rotating-qr.md)), and a friend checking in for an absent student is caught by the class count and the Visual Ping ([ADR-010](ADR-010-anti-fraud.md)). Since [ADR-014](ADR-014-face-count-fallback.md), the count works even when the model service does not.

## Decision
Remove the location check completely: no location prompt, no distance or flag on a record, no location fields on a lesson. The check-in chain is `DuplicateStudentRule → TokenRule → SessionActiveRule → DeviceBindingRule`. Starting a lesson asks only for its name ("הרצאה N" is suggested).

## Options considered
| Option | Prompt on every check-in | False flags | Catches a check-in from home | Work |
|---|---|---|---|---|
| **Remove it** | No | None | The QR expires in ≤ 20 s; the count and Visual Ping catch a friend in the room | Code, schema and docs |
| Keep it, off by default | Only in lessons that turn it on | Only in those lessons | Same, plus distance where it is on | A third mode that nobody would choose |
| Keep it as it was (lenient, 50 m) | Yes | Every denied or noisy fix | Partly: a relay through a friend in the room still passes | None |

## Consequences
- Check-in is one scan with no permission dialog; the lecturer's list shows only flags that mean something (a failed check).
- The `GeofencePolicy` Strategy, its factory and `GeoMath` are gone; FR-ATT-06 and TC-007 are withdrawn. Migration `1795300000_remove_location_check` drops the six location fields; existing records keep everything else.
- A student who walks out right after scanning is caught only by a later class photo (more check-ins than people). That was true before too: the location was read once, at the scan.

## Evidence
A design review after the second test run (2026-12-12); field test T5 dropped in the [tools report](../02-tools-report.md#3-spikes-and-field-tests); the tests that remain on the chain: `rules.test.ts`, `AttendanceService.test.ts`, `attendance.int.test.ts`, `e2e/attendance.spec.ts`.
