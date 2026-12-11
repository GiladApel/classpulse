# Models

`face_detection_yunet_2023mar.onnx`: YuNet face detector from the [OpenCV model zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) (MIT licence), 230 KB, input 1 × 3 × 640 × 640 (BGR, 0–255). Used by `src/ai/FaceCounter.ts` when the language model cannot count a class photo ([ADR-014](../../../docs/adr/ADR-014-face-count-fallback.md)).

SHA-256 `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4`.
