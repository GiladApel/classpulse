# ADR-010: Anti-fraud by counting and spot checks, not face recognition

| | |
|---|---|
| **Status** | Accepted (M4) |
| **Deciders** | Gilad Apel |
| **Scope** | How a friend checking in for an absent student is caught |
| **Related** | [EDD-AntiFraud](../07-edd/anti-fraud.md) · [SoW](../03-sow.md) §3 |

## Context
A rotating QR stops a photo sent home, but a friend in the room can still check in from two phones. Recognising each student would solve it but needs consent, a face database and accuracy in a lecture hall.

## Decision
Count people in a class photo with the model; when check-ins exceed the count, run a **Roll-call** (rescan a one-time QR) or a **Visual Ping** (tap your seat on the class photo). Labels flag records; **the lecturer decides**.

## Options considered
| Option | Privacy | Catches two phones | Setup |
|---|---|---|---|
| **Count + spot checks** | No faces stored | Yes (collisions, empty seats) | One photo |
| Face recognition | Face database, consent | Yes | Enrolment photos |
| Bluetooth proximity | Good | No (same room) | An installed app |

## Consequences
- No biometric data; class photos are deleted a day after the lesson ([ADR-016](ADR-016-clear-class-photo.md)).
- A model that miscounts only triggers a check; it never removes anyone.

## Update (M20)
Roll-call was removed: a code shown for 30 s can be photographed and sent out of the room, while a tap on your own seat cannot. Visual Ping is the one check, and the lecturer can now correct the model's boxes before it runs, which also replaces Roll-call as the fallback when the model cannot count. The decision above stands: count, spot-check, the lecturer decides.

## Evidence
E2E scenario 4 (empty seat flagged); unit tests of `SeatHitTester`; T2 headcount accuracy.
