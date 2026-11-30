import AVFoundation
import SwiftUI
import UniformTypeIdentifiers

@main struct GituneApp: App {
  var body: some Scene { WindowGroup { RootView() } }
}

private let noteNames = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"]
private let noteColors = [
  0xFF997D, 0xF7BE7A, 0xF3D773, 0xD5E97F, 0x9DEB86, 0x77E7AA,
  0x68E5CA, 0x6DD9F0, 0x80BCFA, 0xA4A7FF, 0xC494FA, 0xF397D4,
].map { rgb in
  Color(
    red: Double(rgb >> 16) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255
  )
}
private func pitchClass(_ note: Int) -> Int { (note % 12 + 12) % 12 }
private func timestamp(_ seconds: Double) -> String {
  let seconds = Int(seconds)
  return String(format: "%d:%02d", seconds / 60, seconds % 60)
}

struct RootView: View {
  @StateObject private var audio = AudioStore()
  @Environment(\.scenePhase) private var scenePhase
  @AppStorage("a4") private var a4 = 440
  @AppStorage("thick") private var thick = true
  @AppStorage("wav") private var wav = false
  @AppStorage("showPlaylist") private var showPlaylist = true
  @AppStorage("playlist") private var playlist = ""
  @State private var page = 0
  @State private var importing = false
  @State private var deleting = false
  @State private var editingPlaylist = false
  @State private var playlistDraft = ""

  var body: some View {
    VStack(spacing: 6) {
      header
      if audio.permissionDenied {
        Button("Microphone access in Settings") {
          if let url = URL(string: UIApplication.openSettingsURLString) {
            UIApplication.shared.open(url)
          }
        }
        .frame(minHeight: 44)
      }
      TabView(selection: $page) {
        jam.tag(0).accessibilityLabel("Jam")
        tuner.tag(1).accessibilityLabel("Tuner")
      }
      .tabViewStyle(.page(indexDisplayMode: .never))
      .accessibilityAction(named: "Switch between Jam and Tuner") { page = 1 - page }
    }
    .padding(.horizontal, 10)
    .background(Color.black.ignoresSafeArea())
    .preferredColorScheme(.dark)
    .onAppear { updateActivity(scenePhase) }
    .onChange(of: scenePhase, perform: updateActivity)
    .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.interruptionNotification)) {
      note in
      if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        == AVAudioSession.InterruptionType.began.rawValue
      {
        audio.audioInterrupted()
      } else {
        audio.startMonitoring()
      }
    }
    .onReceive(NotificationCenter.default.publisher(for: .AVAudioEngineConfigurationChange)) { _ in
      if !audio.playing {
        audio.audioInterrupted()
        audio.startMonitoring()
      }
    }
    .fileImporter(isPresented: $importing, allowedContentTypes: [.audio]) { result in
      switch result {
      case .success(let url): audio.importAudio(url)
      case .failure(let error): audio.notice = error.localizedDescription
      }
    }
    .alert("Delete the copy in Gitune?", isPresented: $deleting) {
      Button("Cancel", role: .cancel) {}
      Button("Delete", role: .destructive) { audio.deleteSelection() }
    } message: {
      Text(audio.selection?.lastPathComponent ?? "")
    }
    .alert(
      "Audio",
      isPresented: Binding(get: { audio.notice != nil }, set: { if !$0 { audio.notice = nil } })
    ) {
      Button("OK") { audio.notice = nil }
    } message: {
      Text(audio.notice ?? "")
    }
    .sheet(isPresented: $editingPlaylist) {
      NavigationStack {
        TextEditor(text: $playlistDraft)
          .accessibilityLabel("One song per line")
          .padding()
          .navigationTitle("Playlist")
          .toolbar {
            ToolbarItem(placement: .cancellationAction) {
              Button("Cancel") { editingPlaylist = false }
            }
            ToolbarItem(placement: .confirmationAction) {
              Button("Done") {
                playlist = playlistDraft
                editingPlaylist = false
              }
            }
          }
      }
    }
  }

  private func updateActivity(_ phase: ScenePhase) {
    UIApplication.shared.isIdleTimerDisabled = phase == .active
    audio.setActive(phase == .active)
  }

  private var header: some View {
    HStack(spacing: 8) {
      Text(audio.readout.bpm.map(String.init) ?? "—")
        .font(.system(size: 30, weight: .bold, design: .monospaced))
        .foregroundStyle(Color(red: 1, green: 0.83, blue: 0.47))
      Text("BPM").font(.caption2).foregroundStyle(.secondary)
      Canvas { context, size in
        var path = Path()
        var connected = false
        let end = audio.readout.seconds
        for point in audio.readout.tempo where point.seconds >= end - 30 {
          guard let bpm = point.bpm else {
            connected = false
            continue
          }
          let x = size.width * (1 - (end - point.seconds) / 30)
          let fraction = min(1, max(0, Double(bpm - 48) / 175))
          let y = size.height * (0.85 - fraction * 0.7)
          if connected {
            path.addLine(to: CGPoint(x: x, y: y))
          } else {
            path.move(to: CGPoint(x: x, y: y))
            connected = true
          }
        }
        context.stroke(path, with: .color(.gray), lineWidth: 1.5)
      }
      .accessibilityHidden(true)
      Button(audio.recording ? "■ " + timestamp(Double(audio.elapsed)) : "● REC") {
        audio.toggleRecording(wav: wav)
      }
      .foregroundStyle(.pink)
      .font(.system(.body, design: .monospaced))
      .frame(minWidth: 80, minHeight: 44)
      .accessibilityLabel(audio.recording ? "Stop recording" : "Start recording")
    }
    .frame(height: 48)
  }

  private var jam: some View {
    VStack(spacing: 4) {
      PitchGraph(
        readout: audio.readout, a4: a4, thick: thick, playlist: showPlaylist ? playlist : ""
      )
      .frame(maxHeight: .infinity)
      HStack {
        Text(timestamp(audio.position))
        Slider(
          value: Binding(get: { audio.position }, set: audio.seek), in: 0...max(1, audio.duration)
        )
        .accessibilityLabel("Playback position")
        Text(timestamp(audio.duration))
      }
      .font(.caption.monospacedDigit())
      .disabled(audio.selection == nil)
      if audio.selection != nil {
        HStack(spacing: 8) {
          Button {
            audio.addBookmark()
          } label: {
            Image(systemName: "bookmark")
              .font(.system(size: 19, weight: .semibold))
              .overlay(alignment: .topTrailing) {
                Image(systemName: "plus.circle.fill")
                  .font(.system(size: 11, weight: .semibold))
                  .background(Circle().fill(.black))
                  .offset(x: 6, y: -3)
              }
              .frame(width: 44, height: 44)
          }
          .foregroundStyle(Color.mint)
          .accessibilityLabel("Add Bookmark")
          .disabled(audio.bookmarks.count >= 4)
          .accessibilityHint(
            audio.bookmarks.count >= 4
              ? "Remove a bookmark to make room for another."
              : "Saves the current playback position.")

          if !audio.bookmarks.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
              HStack(spacing: 8) {
                ForEach(audio.bookmarks, id: \.self) { bookmark in
                  Button(timestamp(bookmark)) { audio.seek(bookmark) }
                    .font(.callout.monospacedDigit())
                    .frame(minWidth: 44, minHeight: 44)
                    .accessibilityLabel("Bookmark at \(timestamp(bookmark))")
                    .contextMenu {
                      Button("Remove bookmark", role: .destructive) {
                        audio.removeBookmark(bookmark)
                      }
                    }
                }
              }
            }
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      HStack(spacing: 8) {
        Button { importing = true } label: {
          Image(systemName: "folder").frame(width: 44, height: 44)
        }
        .accessibilityLabel("Open Audio File")
        Text(audio.selection?.lastPathComponent ?? "No file selected")
          .lineLimit(1)
          .frame(maxWidth: .infinity, alignment: .leading)
        Button(role: .destructive) { deleting = true } label: {
          Image(systemName: "trash").frame(width: 44, height: 44)
        }
        .foregroundStyle(.pink)
        .accessibilityLabel("Delete Audio File")
        .disabled(audio.selection == nil)
        Button {
          audio.togglePlayback()
        } label: {
          Image(systemName: audio.playing ? "pause.fill" : "play.fill").frame(width: 44, height: 44)
        }
        .accessibilityLabel(audio.playing ? "Pause" : "Play")
        .disabled(audio.selection == nil)
      }
      .font(.callout)
    }
  }

  private var tuner: some View {
    GeometryReader { geometry in
      ScrollView {
        VStack(spacing: 12) {
          GaugeView(hz: audio.readout.hz, a4: a4).frame(maxHeight: .infinity)
          Toggle("Thick pitch line", isOn: $thick)
          HStack {
            Text("Recording format")
            Picker("Recording format", selection: $wav) {
              Text("AAC").tag(false)
              Text("WAV").tag(true)
            }
            .pickerStyle(.segmented)
            .disabled(audio.recording)
          }
          Text("A4 = \(a4) Hz").foregroundStyle(.mint)
          Slider(value: Binding(get: { Double(a4) }, set: { a4 = Int($0) }), in: 415...466, step: 1)
            .accessibilityLabel("A4 reference in hertz")
          HStack {
            Toggle("Show playlist", isOn: $showPlaylist)
            Button("Edit playlist") {
              playlistDraft = playlist
              editingPlaylist = true
            }
            .frame(minHeight: 44)
          }
        }
        .frame(minHeight: geometry.size.height)
        .padding(.horizontal, 8)
      }
    }
  }
}

private struct GaugeView: View {
  let hz: Double?
  let a4: Int

  var body: some View {
    let pitch = hz.map { midi($0, a4: a4) }
    let note = pitch.map { Int(floor($0 + 0.5)) }
    let cents = pitch.flatMap { value in note.map { (value - Double($0)) * 100 } }
    VStack(spacing: 12) {
      Text(note.map { noteNames[pitchClass($0)] + String(Int(floor(Double($0) / 12)) - 1) } ?? "—")
        .font(.system(size: 100, weight: .bold))
      Text(hz.map { String(format: "%.2f Hz", $0) } ?? "— Hz")
        .font(.title2.monospacedDigit()).foregroundStyle(.secondary)
      Canvas { context, size in
        let mid = size.height / 2
        let axis = Path { path in
          path.move(to: CGPoint(x: 0, y: mid))
          path.addLine(to: CGPoint(x: size.width, y: mid))
        }
        context.stroke(axis, with: .color(.gray))
        for index in 0...20 {
          let x = size.width * Double(index) / 20
          let length = index == 10 ? 26.0 : index.isMultiple(of: 5) ? 14.0 : 5.0
          let mark = Path { path in
            path.move(to: CGPoint(x: x, y: mid - length))
            path.addLine(to: CGPoint(x: x, y: mid + length))
          }
          context.stroke(
            mark, with: .color(index == 10 ? .white : .gray), lineWidth: index == 10 ? 3 : 1)
        }
        if let cents {
          let x = size.width * (min(50, max(-50, cents)) + 50) / 100
          context.fill(
            Path(
              roundedRect: CGRect(x: x - 4, y: 5, width: 8, height: size.height - 10),
              cornerRadius: 4), with: .color(Color(red: 1, green: 240.0 / 255, blue: 0)))
        }
      }
      .frame(height: 65)
      .padding(.horizontal, 20)
      .accessibilityHidden(true)
      HStack {
        ForEach(["−50¢", "−25¢", "0", "+25¢", "+50¢"], id: \.self) { label in
          Text(label).frame(maxWidth: .infinity)
        }
      }.font(.callout.monospacedDigit())
      if let cents {
        Text(
          String(
            format: "%+.0f cents · %@", cents,
            abs(cents) <= 5 ? "IN TUNE" : cents < 0 ? "FLAT" : "SHARP")
        )
        .foregroundStyle(.mint)
      }
    }
    .padding(.vertical, 14)
  }
}

private struct PitchGraph: View {
  let readout: Readout
  let a4: Int
  let thick: Bool
  let playlist: String

  private var counts: [Int] {
    var counts = Array(repeating: 0, count: 12)
    var last: Double?
    var seen = Set<Int>()
    for point in readout.pitch where point.seconds >= readout.seconds - 10 {
      guard let hz = point.hz else { continue }
      if last != point.seconds {
        seen.removeAll(keepingCapacity: true)
        last = point.seconds
      }
      let note = pitchClass(Int(midi(hz, a4: a4).rounded()))
      if seen.insert(note).inserted { counts[note] += 1 }
    }
    return counts
  }

  var body: some View {
    GeometryReader { geometry in
      let counts = counts
      let strongest = counts.max() ?? 0
      let rowHeight = geometry.size.height / 12
      HStack(spacing: 4) {
        ZStack(alignment: .topLeading) {
          if !playlist.isEmpty {
            ScrollView(.vertical) {
              LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(
                  Array(playlist.components(separatedBy: .newlines).enumerated()), id: \.offset
                ) { item in
                  Text(item.element).lineLimit(1).font(.system(size: min(34, rowHeight * 0.65)))
                    .foregroundStyle(.gray)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .frame(height: rowHeight)
                }
              }
            }
            .accessibilityLabel("Playlist")
          }
          Canvas { context, size in
            let lane = size.height / 12
            for i in 0..<12 {
              let y = lane * (Double(i) + 0.5)
              let line = Path { path in
                path.move(to: CGPoint(x: 0, y: y))
                path.addLine(to: CGPoint(x: size.width, y: y))
              }
              context.stroke(line, with: .color(.white.opacity(0.22)))
            }
            for point in readout.pitch where point.seconds >= readout.seconds - 8 {
              guard let hz = point.hz else { continue }
              let midiValue = midi(hz, a4: a4)
              let nearest = Int(floor(midiValue + 0.5))
              let note = pitchClass(nearest)
              let y = size.height - lane * (Double(note) + 0.5 + midiValue - Double(nearest))
              let x = size.width * (1 - (readout.seconds - point.seconds) / 8)
              let radius = thick ? 6.0 : 2.0
              let dot = Path(
                ellipseIn: CGRect(
                  x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius))
              context.fill(dot, with: .color(noteColors[note].opacity(point.estimated ? 0.65 : 1)))
            }
          }
          .allowsHitTesting(false)
          .accessibilityHidden(true)
        }
        .clipped()
        VStack(alignment: .leading, spacing: 0) {
          ForEach((0..<12).reversed(), id: \.self) { note in
            let opacity =
              counts[note] == 0 ? 0 : 0.12 + 0.88 * Double(counts[note]) / Double(strongest)
            Text(noteNames[note])
              .font(
                .system(
                  size: max(12, min(36, rowHeight * 0.72)), weight: .bold, design: .monospaced)
              )
              .foregroundStyle(noteColors[note].opacity(opacity))
              .frame(height: rowHeight)
          }
        }
        .fixedSize(horizontal: true, vertical: false)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Recent notes")
        .accessibilityValue(
          noteNames.indices.filter { counts[$0] > 0 }.map { noteNames[$0] }.joined(separator: ", "))
      }
    }
  }
}
