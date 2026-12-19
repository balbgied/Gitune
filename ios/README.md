# Gitune for iOS

Initial release 0.2.1 (build 1); 0.24 alignment is pending. See the [iOS release notes](RELEASE_NOTES.md), the [project documentation](https://github.com/balbgied/Gitune#readme), and the [web app](https://balbgied.github.io/Gitune/).

Open [Gitune.xcodeproj](Gitune.xcodeproj) in Xcode and select the **Gitune** scheme. The deployment target is iOS 16. To run on a connected iPhone, select your development team under Signing & Capabilities, select the device, and press Run.

Jam and Tuner use the shared [UI specification](../docs/UI_SPEC.md). Swipe between views. In Jam, record a take or import audio from Files, then play, seek, or add bookmarks. Gitune keeps imported copies and takes in its Audio folder. Delete removes the Gitune copy. Tap and hold a bookmark to remove it.

The Xcode target contains the app and the analysis core. To run the core tests independently, use `swift test --package-path ios` from the repository root with Xcode’s toolchain selected.

To build an unsigned copy for the device SDK from the repository root:

```sh
DEVELOPER_DIR=/Users/gi/Downloads/tmp/Xcode.app/Contents/Developer \
  xcodebuild -project ios/Gitune.xcodeproj -scheme Gitune \
  -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
```

Device testing should cover microphone permissions and interruptions, both recording formats, file import, and analysis during playback and seeking. Recording requests a 48 kHz input and uses the sample rate negotiated with the active audio route.
