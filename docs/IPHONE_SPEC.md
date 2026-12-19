# Gitune iPhone Native App Specification

Status: Proposed
Source app: Android Gitune v0.24 (pitch filtering from v0.2.2, shared Jam/Tuner measurement from v0.24). The published web app is at [balbgied.github.io/Gitune](https://balbgied.github.io/Gitune/).
Recommended implementation: native SwiftUI application with AVFAudio and AVFoundation

## 1. Purpose

Build an iPhone version of Gitune with feature parity for:

- live tuner
- live pitch graph
- live tempo estimate and history
- practice recording
- playback with synchronized pitch and tempo analysis
- bookmarks
- playlist backdrop
- A4 tuning reference
- AAC and WAV recording
- offline operation

The iPhone app should preserve the Android app's interaction model and visual character while using native Apple audio, file, and lifecycle APIs.

## 2. Current Android baseline

The existing repository is an Android-only Gradle project:

- `app/src/main/java/com/gitune/prototype/MainActivity.kt` contains the Compose UI and application state.
- `LiveAudio.kt` owns microphone capture, live analysis, recording, and recording state.
- `ReviewAudio.kt` imports, decodes, plays, and analyzes selected audio files.
- `LivePitchTracker.kt`, `PitchDetector.kt`, `TempoDetector.kt`, and `TunerSmoother.kt` contain the portable signal-processing behavior.
- Preferences are stored through Android `SharedPreferences`.
- Recordings are published through Android `MediaStore` under `Music/`.
- File import uses Android's document picker.
- CI currently builds and releases APKs only.

The Android implementation is a behavioral reference, not a directly reusable iOS module. Its algorithms can be ported; its platform integrations must be replaced.

## 3. Recommended technical decisions

### 3.1 Native SwiftUI, not a UI cross-platform rewrite

Use SwiftUI for the iPhone interface and Observable state models for application state.

Reasons:

- The existing UI is already a small two-screen application.
- iOS audio lifecycle and route handling are platform-specific and should be explicit.
- Native SwiftUI gives direct access to `fileImporter`, accessibility, safe areas, and iOS navigation conventions.
- It avoids introducing a Kotlin Multiplatform or Compose Multiplatform migration before the product is proven on iOS.

### 3.2 Swift signal-processing module

Port the detector and smoothing algorithms into a platform-neutral Swift module inside the iOS target. Keep the processing code independent of SwiftUI and AVFAudio.

The processing layer should accept normalized mono PCM frames and return domain values. It must not import UIKit, SwiftUI, AVAudioEngine, or AVFoundation.

### 3.3 AVAudioEngine for live capture and analysis

Use:

- `AVAudioSession` for category, mode, activation, interruptions, and route changes.
- `AVAudioEngine.inputNode` tap for live PCM buffers.
- `AVAudioPCMBuffer` as the internal live-frame representation.
- `AVAudioFile` or a dedicated writer for recording output.
- `AVAudioConverter` when converting sample rate, channel layout, or encoding is required.

The engine tap should feed a bounded producer/consumer pipeline. Signal processing must not run on the main actor.

### 3.4 Actor-isolated application state

Use an `@MainActor` `GituneStore` for UI state and separate worker objects/actors for audio capture, file decoding, and analysis. UI updates should be throttled to a display-friendly rate; the audio callback must never synchronously wait for SwiftUI.

## 4. Proposed project structure

```text
Gitune/
├── Gitune.xcodeproj
├── Gitune/
│   ├── App/
│   │   ├── GituneApp.swift
│   │   └── AppEnvironment.swift
│   ├── UI/
│   │   ├── ContentView.swift
│   │   ├── JamView.swift
│   │   ├── TunerView.swift
│   │   ├── PitchPlotView.swift
│   │   ├── TunerGaugeView.swift
│   │   ├── PlaylistBackdropView.swift
│   │   └── Components/
│   ├── State/
│   │   ├── GituneStore.swift
│   │   ├── PreferencesStore.swift
│   │   └── ReviewState.swift
│   ├── Audio/
│   │   ├── AudioSessionController.swift
│   │   ├── LiveCaptureEngine.swift
│   │   ├── RecordingWriter.swift
│   │   ├── PlaybackController.swift
│   │   ├── AudioImporter.swift
│   │   └── AudioReviewAnalyzer.swift
│   ├── Analysis/
│   │   ├── PitchDetector.swift
│   │   ├── SpectralPitch.swift
│   │   ├── LivePitchTracker.swift
│   │   ├── TempoDetector.swift
│   │   ├── TunerSmoother.swift
│   │   └── AnalysisModels.swift
│   ├── Storage/
│   │   ├── RecordingStore.swift
│   │   ├── BookmarkStore.swift
│   │   └── FileAccess.swift
│   ├── Models/
│   │   ├── Recording.swift
│   │   ├── Bookmark.swift
│   │   └── RecordingFormat.swift
│   └── Resources/
│       ├── Assets.xcassets
│       └── Info.plist
├── GituneTests/
├── GituneUITests/
└── .github/workflows/ios.yml
```

A Swift Package target for `Analysis` is desirable after the first working port. It allows fast deterministic tests without starting an audio session.

## 5. Interface specification

The [shared Android and iOS UI specification](UI_SPEC.md) is authoritative for visual layout and shared UI behavior. The details below supply iOS context; use the shared specification if visual guidance conflicts.

### 5.1 Root navigation

Retain the Android interaction model:

- one full-screen root
- horizontally swipeable `Jam` and `Tuner` pages
- Jam is the default page
- no mandatory login, network, or onboarding
- dark visual theme
- keep the display awake while the app is visible

Approved layout revision:

- Do not show an app title at the top.
- Do not show `Jam` / `Tune` tab buttons or reserve a tab bar for them. Keep horizontal swipe navigation between the pages.
- Give the vertical space recovered from the app title and tabs to the pitch plot on the Jam page.
- Present the pitch plot directly on the page, without a section heading, surrounding card/frame, or section footer such as “8 secs”. The eight-second history remains part of the graph behavior.
- Apply the same treatment to other sections: remove decorative section frames, redundant section titles, and informational section footers, and expand the useful content into the recovered space.
- Retain note labels, axes, current readings, and labels needed to identify and operate controls. Preserve safe areas and accessible touch targets.
- Use pure black throughout the background. Place note labels on the right of the pitch graph; active labels use their pitch color with brightness proportional to recent detections, and inactive labels fade to black (Android: zero detections = zero opacity; otherwise `0.12 + 0.88 × count / strongest`).
- Stretch the BPM history graph across all available space between the BPM reading and recording button.
- Preserve Android's pitch-class palette, C through B: `#FF997D`, `#F7BE7A`, `#F3D773`, `#D5E97F`, `#9DEB86`, `#77E7AA`, `#68E5CA`, `#6DD9F0`, `#80BCFA`, `#A4A7FF`, `#C494FA`, `#F397D4`. Spectral hints use 0.65 opacity.

Use `TabView` with `PageTabViewStyle` or a custom pager. The exact control can differ if it improves VoiceOver and iPhone gesture behavior, but both pages must remain one horizontal swipe apart.

### 5.2 Jam page

Components, in order:

1. Tempo number and recent tempo trace.
2. Recording button with states `REC`, elapsed time, `Starting`, and `Saving`.
3. Pitch plot showing the last eight seconds.
4. Twelve pitch lanes and note labels.
5. Optional playlist text behind the plot.
6. Playback seek control.
7. Bookmark controls.
8. File import, filename, delete, and play/pause controls.

Behavioral parity:

- New detections enter at the right and move left.
- Normal detections and spectral hints use distinct visual opacity.
- The same analysis model is used for live input and file review.
- Playing a selected file switches analysis input from the microphone to the file.
- Playback completion returns to live monitoring.
- Recording stops before playback or file import starts.
- A selected file can have at most four bookmarks.
- Tapping a bookmark seeks to that position; long-press deletion should be replaced by an iOS-appropriate context menu or swipe action if needed for discoverability.

### 5.3 Tuner page

Components:

- large note and octave
- measured frequency
- cents gauge from -50 to +50
- yellow needle
- signed cents result
- `IN TUNE` within +/-5 cents
- thick pitch-line switch
- recording format selector
- A4 slider from 415 Hz to 466 Hz, default 440 Hz
- playlist editor and show/hide control

Use `Slider`, `Toggle`, and `Picker`/segmented control with accessibility labels. Preserve the numeric ranges and defaults from Android.

### 5.4 Permissions and privacy UI

Add `NSMicrophoneUsageDescription` to the app's Info.plist. Request microphone access only when the user starts monitoring or recording.

If permission is denied:

- show an actionable explanation and link to Settings
- keep file import and playback available
- do not repeatedly prompt on every screen appearance

## 6. Platform mapping

| Android behavior | iOS implementation |
|---|---|
| `AudioRecord` | `AVAudioEngine.inputNode` tap |
| 48 kHz mono PCM capture | Request a compatible input format; convert to the analysis format if needed |
| `AudioManager` recording callbacks | `AVAudioSession` interruption and route-change notifications |
| `MediaStore` recording output | App sandbox `Documents/Recordings` directory; optionally expose through Files sharing |
| `MediaPlayer` | `AVAudioPlayer` for simple playback; use `AVAudioEngine` if synchronized custom playback is required |
| `MediaExtractor` + `MediaCodec` | `AVAudioFile`/AVAudioEngine decoding, with `AVAudioConverter` where required |
| `ACTION_OPEN_DOCUMENT` | SwiftUI `fileImporter` / UIKit document picker |
| `SharedPreferences` | `UserDefaults` for settings and bookmark metadata |
| Android lifecycle visibility | SwiftUI scene phase plus audio-session interruption handling |
| keep-screen-on window flag | `UIApplication.shared.isIdleTimerDisabled` while the main view is active |
| Android Toast | SwiftUI inline notice/banner; use alerts only for destructive confirmation |
| Android back-independent pager | Native horizontal paging with VoiceOver page labels |

## 7. Audio architecture

### 7.1 Audio session states

Model the session explicitly:

```text
inactive
monitoring
recording
playing
interrupted
permissionDenied
unavailable
```

Configure the session as play-and-record when monitoring or recording. Select a measurement-oriented mode where supported. Activate only when needed, and deactivate when the app leaves the active audio workflow.

The exact category options must be tested with:

- silent mode
- wired headphones
- Bluetooth input/output
- phone calls and Siri
- another app playing audio
- device lock and app backgrounding

### 7.2 Live pipeline

```text
AVAudioEngine input tap
        ↓
bounded PCM frame queue
        ├── recording writer
        └── analysis worker
                ├── RMS / gate
                ├── pitch detector
                ├── spectral peaks
                ├── tuner smoother
                └── tempo detector
        ↓
coalesced MainActor state update
        ↓
JamView / TunerView
```

The capture callback must do only bounded copying/enqueueing. It must not allocate unbounded arrays, update SwiftUI, or perform FFT/YIN work synchronously.

Use a monotonic sample cursor for timestamps. Do not derive analysis time from wall-clock dates.

### 7.3 Recording formats

Support the Android-visible choices:

- AAC-LC, mono, 128 kbps, `.m4a`
- WAV, mono, 16-bit PCM, 48 kHz, `.wav`

Implement recording through one common PCM source and format-specific writers. WAV writing requires a finalized RIFF header after the recording stops. AAC output should use an Apple-supported encoder path and must be verified on physical devices.

A failed or interrupted recording must not leave an apparently valid zero-length or incomplete item in the recording list.

### 7.4 File review

Import supported audio through the document picker:

- AAC/M4A
- AAC/ADTS where the decoder supports it
- MP3
- FLAC
- WAV

On import:

1. obtain a security-scoped URL when required;
2. copy the source into the app's managed recordings directory;
3. validate that it contains a supported audio track;
4. persist a stable local identifier and original display name;
5. release the security-scoped access when finished.

Unlike Android's `DocumentsContract.deleteDocument`, iOS should not promise deletion of the user's original external file. Delete the managed copy by default. If the source is inside the app's own directory, it may be deleted there. The UI must state exactly which item will be deleted.

### 7.5 Playback and synchronized review analysis

Use a single playback clock as the source of truth for:

- seek position
- graph time window
- bookmark position
- analysis pacing

Preferred first implementation:

- `AVAudioPlayer` for playback
- independent `AVAudioFile` decode task for analysis
- throttle analysis to the current playback position

If drift becomes visible, move playback to an `AVAudioEngine` player node and use its node/player time as the clock. Do not maintain separate unsynchronized wall-clock timers.

## 8. Algorithm port requirements

Port behavior, not just names, from the Kotlin implementation:

- analysis sample rate: 8 kHz downsampled working signal
- live capture rate: nominally 48 kHz
- analysis window: 800 working samples
- live pitch graph: eight-second visible window
- tempo history: thirty seconds
- up to three pitch dots per update
- fallback spectral pitch requires repeated confirmation
- adaptive RMS gate rises faster than it falls
- A4 reference affects MIDI/note conversion, not recorded samples
- tuner smoothing is reset after discontinuities and interruptions
- note labels aggregate detections over roughly ten seconds

Create golden-vector tests with generated sine waves and recorded fixtures. Compare Swift output against expected ranges rather than requiring bit-identical floating-point results.

## 9. Persistence model

Use `UserDefaults` for:

- A4 reference
- recording format
- thick pitch-line setting
- playlist text
- playlist visibility
- bookmark positions keyed by local recording ID

Use the app's Documents directory for recordings and a small JSON metadata file or Codable store for:

- local recording ID
- filename
- duration
- creation date
- source display name
- bookmark positions

Do not key bookmarks by a temporary security-scoped URL. URLs can change across imports and app launches.

## 10. Error and interruption behavior

Required cases:

- microphone permission denied
- no input device
- audio session activation failure
- microphone interruption by phone call or Siri
- route change during recording
- another app silences or takes the input
- app backgrounds during recording
- app is terminated during recording
- unsupported or corrupt imported file
- insufficient storage
- failed AAC finalization
- external file access expires

For recording interruption, finalize the valid prefix when possible and mark it as interrupted. Never silently discard a user's recording.

The Android app stops recording when no longer visible. Match this initial policy on iOS unless background recording is explicitly required. Do not add the Audio background mode by default.

## 11. Testing strategy

### Unit tests

Port and test:

- MIDI/frequency conversion
- cents calculation and A4 changes
- pitch detector on synthetic tones
- spectral peak selection
- fallback confirmation
- tempo estimation on click tracks
- tuner smoothing and reset
- note-count aggregation
- bookmark sorting, limits, and persistence encoding
- WAV header sizes and finalization

### Audio integration tests

On physical iPhones, test:

- built-in microphone at multiple levels
- sustained bass notes and higher notes
- speech, claps, and steady click tracks
- quiet room and noisy ensemble
- wired headphones and Bluetooth routes
- AAC and WAV recording validity
- playback seek and graph synchronization
- interruptions and route changes

Simulator audio is not sufficient as the primary validation environment.

### UI tests

Cover:

- Jam/Tuner paging
- microphone permission denial path
- recording start/stop/save
- import and validation errors
- playback and seek
- bookmark add/jump/delete
- delete managed recording confirmation
- settings persistence after relaunch
- Dynamic Type and VoiceOver labels

## 12. CI and release workflow

Add `.github/workflows/ios.yml` using a macOS runner:

1. checkout
2. select a pinned Xcode version
3. resolve Swift packages, if any
4. build the app for a generic iOS destination
5. run unit tests
6. run UI tests where the runner supports them
7. archive only in a protected release workflow

Release workflow should:

- require an App Store Connect API key stored as GitHub Actions secrets
- archive a signed build
- upload to TestFlight with `xcrun altool` or the current Apple-supported upload path
- retain the unsigned test artifact only if useful
- avoid committing certificates or provisioning profiles

The existing Android workflows should remain unchanged. Use separate Android and iOS status checks.

## 13. Implementation phases

### Phase 1: project shell and visual parity

- create Xcode project and signing configuration
- implement theme, Jam/Tuner pager, plot, tuner gauge, controls
- add previews and accessibility labels
- use fixture data only

Acceptance: the two iPhone screens match the documented Android behavior using fixture data.

### Phase 2: analysis port

- port domain models and algorithms
- add deterministic tests and golden fixtures
- verify output ranges against Android test cases

Acceptance: detector and tempo tests pass without audio hardware.

### Phase 3: live audio

- implement audio session
- implement engine input tap and bounded frame pipeline
- connect live tuner, graph, note counts, and tempo
- implement interruptions and route changes

Acceptance: live tuning and Jam analysis work on a physical iPhone without UI stalls.

### Phase 4: recording and playback

- implement WAV and AAC writers
- implement playback controls and clock
- implement recording lifecycle and failure recovery

Acceptance: recordings are playable in Files and external players; playback graph remains synchronized after seek.

### Phase 5: import, persistence, and bookmarks

- implement document picker and managed-copy model
- persist settings, recordings, and bookmarks
- implement safe deletion semantics

Acceptance: relaunch preserves settings and bookmarks; external originals are never deleted accidentally.

### Phase 6: release hardening

- accessibility audit
- device matrix testing
- App Store privacy and metadata
- macOS CI and TestFlight upload

Acceptance: release candidate passes the physical-device, interruption, storage, and accessibility checklist.

## 14. Definition of parity

The iPhone implementation is functionally comparable when it can:

- tune a sustained note with the same A4 range and +/-5-cent in-tune threshold;
- show live pitch detections, spectral hints, note labels, and tempo;
- record mono AAC and WAV takes;
- play and analyze imported and recorded audio;
- seek and bookmark reviewed audio;
- persist playlist, tuning, display, format, and bookmark settings;
- run offline with no network permission;
- handle denied microphone access without blocking file review;
- recover safely from interruptions and failed saves.

Visual pixel identity is not required. Interaction meaning, timing behavior, defaults, terminology, and data safety are required.

## 15. Open decisions before implementation

1. Minimum supported iOS version. Recommended starting point: iOS 17.
2. Whether recordings should be visible in the Files app via document sharing, or remain app-private.
3. Whether playback must mix with other apps or silence them.
4. Whether background recording is required. Recommended initial answer: no.
5. Whether imported originals should ever be deletable. Recommended initial answer: no; delete only Gitune-managed copies.
6. Whether the iOS and Android implementations should eventually share analysis code through a C++ or Kotlin Multiplatform module. Recommended initial answer: defer until the native port is validated.

## 16. Apple references

- AVAudioSession: https://developer.apple.com/documentation/avfaudio/avaudiosession
- AVAudioEngine: https://developer.apple.com/documentation/avfaudio/avaudioengine
- AVAudioPCMBuffer: https://developer.apple.com/documentation/avfaudio/avaudiopcmbuffer
- AVAudioFile: https://developer.apple.com/documentation/avfaudio/avaudiofile
- AVAudioConverter: https://developer.apple.com/documentation/avfaudio/avaudioconverter
- AVAudioPlayer: https://developer.apple.com/documentation/avfaudio/avaudioplayer
- AVAudioRecorder: https://developer.apple.com/documentation/avfaudio/avaudiorecorder
- SwiftUI file importer: https://developer.apple.com/documentation/swiftui/view/fileimporter(ispresented:allowedcontenttypes:allowsmultiple:ontreasubmit:)
- Audio playback, recording, and processing: https://developer.apple.com/documentation/avfaudio
