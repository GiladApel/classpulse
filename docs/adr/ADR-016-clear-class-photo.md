# ADR-016: Students see the class photo unblurred; photos are deleted a day after the lesson

| | |
|---|---|
| **Status** | Accepted; replaces [ADR-006](ADR-006-blur.md) |
| **Deciders** | Gilad Apel |
| **Scope** | What students see in a Visual Ping, and how long class photos are kept |
| **Related** | [ADR-006](ADR-006-blur.md) · [ADR-010](ADR-010-anti-fraud.md) · [EDD-AntiFraud](../07-edd/anti-fraud.md) · [EDD-Infrastructure](../07-edd/infra.md) |

## Context
ADR-006 sent students a heavily blurred copy of the class photo: downscaled to 480 px and blurred twice (σ = 30). In a lecture hall of 30–50 people, that copy is colour blobs, so a student cannot tell which blob is them. A Visual Ping only works if every honest student can find their own seat; a student who cannot will tap the wrong spot and be flagged for nothing. Field test T6, meant to find a lighter blur that still hides faces, was never run.

## Decision
- **Students see the class photo as taken** (only rotated by EXIF and resized), during a Visual Ping and in the after-class check. There is no blurred copy.
- **Who can see it does not change:** the lecturer, and during a check only the lesson's checked-in students (PocketBase rules and protected files).
- **Every class photo of a lesson is deleted 24 hours after it ends** (`PHOTO_HOURS_AFTER_LESSON`). A timer (`SessionService.purgeOldPhotos`) deletes the headcount photos and the challenge images, then marks the lesson `photos_purged`. An after-class check closes before then, and none can start once the photo is gone (`PHOTO_GONE`).

## Options considered
| Option | A student finds their seat | Classmates' faces on phones | Kept |
|---|---|---|---|
| **The photo as taken, deleted a day after the lesson** | Yes | Yes, in the room, during a check | 24 h after the lesson |
| Heavy blur (ADR-006) | Hard in a full hall | No | The blurred copy, with no limit |
| Faces blurred only (face detector) | Yes | No | — |
| A lighter blur | Unclear without T6 | Partly | — |

Blurring only the faces was considered: it keeps clothes and seats sharp. It depends on the face detector finding every face, and it was not chosen.

## Consequences
- Students see the same room they are sitting in, now on their phones during a check, and can screenshot it. The photo is never public, is shown only to the lesson's checked-in students, and is gone a day later.
- The after-class check is open for 24 hours from its start, cut short so that it closes when the photo is deleted.
- The lecturer can also correct boxes or retry the detection after the lesson, until the photo is deleted.
- `ImageProcessor.blur` and the `blurred_photo` field are gone (migration `1795400000_clear_photo_24h`); field test T6 is dropped.
- Still no face recognition and no biometric data ([ADR-010](ADR-010-anti-fraud.md)).

## Evidence
`SessionService.test.ts` › keeps the class photos for PHOTO_HOURS_AFTER_LESSON after the lesson ends, then deletes them once; `ChallengeManager.test.ts` › after class: the check closes before its photo is deleted; `challenges.int.test.ts` (protected files, purge, the purge query).
