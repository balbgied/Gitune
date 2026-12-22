# Gitune for iOS 0.2.1

Initial release · Build 1 · November 30, 2026

- **Jam.** Follow live pitch and tempo while you play. Scroll your playlist behind the pitch graph and swipe sideways to switch to Tuner.
- **Tuner.** See the note, frequency, and tuning offset. The tuner uses Android’s smoothing to steady the reading. Adjust the A4 reference from 415 to 466 Hz.
- **Recording and review.** Record AAC or WAV, or open an audio file from Files. Follow pitch and tempo during playback, seek to a passage, and save up to four bookmarks per file.

The iPhone 17 Pro simulator build has launched successfully, and three analysis tests passed. Microphone capture, recording, and playback still need an on-device check. See the [Xcode build and run instructions](README.md).

## Planned for 0.25 (unreleased)

The Android and web apps reached 0.25 with the changes below; the iOS port is still at 0.2.1 pending an Xcode build. See the [web app](https://balbgied.github.io/Gitune/) and the [project documentation](https://github.com/balbgied/Gitune#readme).

The following two use cases will be carried into the iOS 0.25 release, matching the Android and web builds:

1. **Recognizing pitches in a loud jam.** The Jam graph will keep a confidently detected main pitch, allow at most one extra hint in crowded audio, and leave blank frames when no candidate is convincing. This is display confidence, not instrument separation.
2. **Not seeing overtones.** Likely harmonic hints of a detected lower fundamental will be suppressed **always on**, with no toggle. Suppression applies only near integer multiples (orders 2–6, 25-cent tolerance, in hertz before A4 calibration); the main pitch, spectral fallback, and unrelated notes stay eligible.

The Tuner will also strengthen its separate smoother to match Android and web: a five-reading median, 15% glide, three-frame note-change confirmation and a five-frame dropout hold, leaving Jam dots unsmoothed. There will be no new control or persisted preference. BPM, recordings, bookmarks, and playback position are unaffected.
