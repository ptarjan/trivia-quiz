A trivia quiz that works with no internet, by voice (`index.html`) or typing (`type.html`).

The page in `next/` is tested by `.github/workflows/test.yml` before it is copied to the root. `ci/speak.py` makes the spoken clips.

It carries: onnxruntime-web 1.22.0 (MIT), Moonshine tiny speech recognition (MIT), Silero VAD 5.1.2 (MIT), and clips spoken by Kokoro (Apache-2.0).
