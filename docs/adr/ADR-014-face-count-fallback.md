# ADR-014: A face detector on the server when the model cannot count

| | |
|---|---|
| **Status** | Accepted (after T11) |
| **Deciders** | Gilad Apel |
| **Scope** | The class photo count (FR-AF-01) when the language model is busy, out of quota or broken |
| **Related** | [ADR-004](ADR-004-llm.md) · [ADR-010](ADR-010-anti-fraud.md) · [EDD-AI](../07-edd/ai.md) · [EDD-AntiFraud](../07-edd/anti-fraud.md) |

## Context
The class count came only from Gemini. Twice in real use the model service was overloaded (once for about 15 minutes), and every photo in that time came back as "the AI service is busy": the lecturer had to mark every person by hand or give up the check. A count that depends on a remote service with a free-tier quota is the weakest part of the attendance check in a live lecture.

## Decision
`ChallengeManager` depends on a `PeopleCounter` interface. Production wires a `FallbackPeopleCounter`: the model (`PeopleDetector`) first; if it fails for any reason, **YuNet**, a 230 KB face detector from the OpenCV model zoo, runs on the server through ONNX Runtime's WebAssembly build (`FaceCounter`). Each face becomes a head-and-shoulders box, so the lecturer's corrections and the Visual Ping work as before. The result says who counted (`countedBy: 'faces'`), and the lecturer is told that people looking down were not counted.

## Options considered
| Option | Works when the model is down | Accuracy (T11, 6 lecture photos) | Cost | Notes |
|---|---|---|---|---|
| **YuNet on the server, as a fallback** | Yes | Within 2 of a hand count on the 3 counted photos (the model: up to 5 low, in the back rows); as many or more than the model on 5 of 6; misses people looking down | 230 KB model, ~0.3–0.9 s, no quota | The photo is already on the server (it blurs it) |
| YuNet in the lecturer's browser | Yes | Same | ~10 MB of WebAssembly to the lecturer's phone | Nothing gained: the clear photo goes to the server anyway |
| YuNet first, the model only on request | Yes | Same | Free and fast for every photo | Changes a flow that is tested and used; kept open until more field data |
| Native ONNX Runtime (`onnxruntime-node`) | Yes | Same | 294 MB package, no build for the Alpine image | The WebAssembly build runs the same model in ~0.1 s |
| Only the model, retry later | No | — | — | The situation that started this |

## Consequences
- The count no longer depends on one remote service; a demo without Gemini still counts real people.
- A face count is a floor (people looking down or turned away are missed), so its confidence is fixed at 0.6 and the screen asks the lecturer to check the boxes.
- The API image keeps only the three ONNX Runtime files Node loads; the model loads on the first fallback (about 110 MB more memory, within the container's 320 MB).
- Face *detection* only: no face is stored, compared or recognised, so the anti-fraud decision to avoid biometrics ([ADR-010](ADR-010-anti-fraud.md)) stands.

## Evidence
Field test T11 in the [tools report](../02-tools-report.md#3-spikes-and-field-tests) ([`spikes/headcount/faces.mts`](../../spikes/headcount/faces.mts)); unit tests `FaceCounter.test.ts` (decoding, duplicate faces, person boxes, the real model), `PeopleCounter.test.ts`, `ChallengeManager.test.ts` › the face detector counts instead.
