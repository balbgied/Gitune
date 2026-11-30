import AVFoundation
import SwiftUI
import UIKit

struct TempoPoint {
  let seconds: Double
  let bpm: Int?
}

struct Readout {
  var seconds = 0.0
  var hz: Double?
  var bpm: Int?
  var pitch: [PitchPoint] = []
  var tempo: [TempoPoint] = []
}

/// One serial consumer owns the detectors, rolling PCM and optional recording file.
private final class PCMAnalysis {
  var readout = Readout()
  var writer: AVAudioFile?
  var writtenFrames = 0
  private var tracker = LivePitchTracker()
  private var smoother = TunerSmoother()
  private var tempo = TempoDetector()
  private var samples = Array(repeating: 0.0, count: 800)
  private var cursor = 0, filled = 0, ticks = 0
  private var downsampledCount = 0
  private var sampleCount = 0, phase = 0, groupCount = 0
  private var blockCount = 0, group = 0.0, total = 0.0, squares = 0.0
  private var pitchCount = 0, pitchTotal = 0.0, pitchSquares = 0.0
  private let review: Bool
  private let origin: Double

  init(review: Bool = false, origin: Double = 0) {
    self.review = review
    self.origin = origin
  }

  func consume(_ mono: [Float], rate: Int) -> Bool {
    guard rate >= 8000 else { return false }
    var published = false
    for value in mono {
      let sample = Double(value)
      sampleCount += 1
      blockCount += 1
      total += sample
      squares += sample * sample
      phase += 8000
      group += sample
      groupCount += 1
      if phase >= rate {
        phase -= rate
        let averaged = group / Double(groupCount)
        samples[cursor] = averaged
        cursor = (cursor + 1) % samples.count
        filled = min(samples.count, filled + 1)
        pitchCount += 1
        pitchTotal += averaged
        pitchSquares += averaged * averaged
        group = 0
        groupCount = 0
        downsampledCount += 1
        if review, filled == samples.count, downsampledCount.isMultiple(of: 400) {
          analyzePitch(at: origin + Double(sampleCount) / Double(rate))
        }
      }
      if blockCount >= rate / 50 {
        let seconds = origin + Double(sampleCount) / Double(rate)
        let mean = total / Double(blockCount)
        readout.bpm = tempo.update(
          seconds: seconds, rms: sqrt(max(0, squares / Double(blockCount) - mean * mean)))
        readout.tempo.append(TempoPoint(seconds: seconds, bpm: readout.bpm))
        readout.seconds = seconds
        if !review, ticks.isMultiple(of: 2), filled == samples.count {
          analyzePitch(at: seconds)
        }
        readout.pitch.removeAll { $0.seconds < seconds - 12 }
        readout.tempo.removeAll { $0.seconds < seconds - 30 }
        blockCount = 0
        total = 0
        squares = 0
        pitchTotal = 0
        pitchSquares = 0
        pitchCount = 0
        published = published || ticks.isMultiple(of: 2)
        ticks += 1
      }
    }
    return published
  }

  private func analyzePitch(at seconds: Double) {
    let window = Array(samples[cursor...] + samples[..<cursor])
    let count = Double(review ? window.count : pitchCount)
    let mean = (review ? window.reduce(0, +) : pitchTotal) / count
    let power = (review ? window.reduce(0) { $0 + $1 * $1 } : pitchSquares) / count
    let pitch = tracker.detect(window, rms: sqrt(max(0, power - mean * mean)))
    readout.hz = smoother.update(pitch.tunerHz)
    for hz in pitch.hints {
      readout.pitch.append(PitchPoint(seconds: seconds, hz: hz, estimated: true))
    }
    if let hz = pitch.tunerHz { readout.pitch.append(PitchPoint(seconds: seconds, hz: hz)) }
  }
}

private func monoSamples(_ buffer: AVAudioPCMBuffer) -> [Float] {
  guard let channels = buffer.floatChannelData else { return [] }
  let count = Int(buffer.frameLength)
  let channelCount = Int(buffer.format.channelCount)
  guard channelCount > 0 else { return [] }
  if channelCount == 1 && buffer.stride == 1 {
    return Array(UnsafeBufferPointer(start: channels[0], count: count))
  }
  return (0..<count).map { frame in
    var sum: Float = 0
    for channel in 0..<channelCount { sum += channels[channel][frame * buffer.stride] }
    return sum / Float(channelCount)
  }
}

// The decoder and its buffer are used only on the serial review queue after initialization.
private final class FileReview: @unchecked Sendable {
  private let file: AVAudioFile
  private var analysis = PCMAnalysis(review: true)
  private let buffer: AVAudioPCMBuffer

  init(_ url: URL) throws {
    file = try AVAudioFile(forReading: url, commonFormat: .pcmFormatFloat32, interleaved: false)
    guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: 4096)
    else {
      throw CocoaError(.fileReadCorruptFile)
    }
    self.buffer = buffer
  }

  func read(to seconds: Double, reset: Bool) throws -> Readout {
    let rate = file.processingFormat.sampleRate
    let end = min(file.length, AVAudioFramePosition(seconds * rate))
    if reset || end < file.framePosition {
      let start = max(0, end - AVAudioFramePosition(30 * rate))
      file.framePosition = start
      analysis = PCMAnalysis(review: true, origin: Double(start) / rate)
    }
    while file.framePosition < end {
      try file.read(
        into: buffer, frameCount: AVAudioFrameCount(min(4096, end - file.framePosition)))
      guard buffer.frameLength > 0 else { break }
      _ = analysis.consume(monoSamples(buffer), rate: Int(rate))
    }
    var readout = analysis.readout
    readout.seconds = seconds
    return readout
  }
}

@MainActor final class AudioStore: ObservableObject {
  @Published private(set) var readout = Readout()
  @Published private(set) var recording = false
  @Published private(set) var elapsed = 0
  @Published private(set) var playing = false
  @Published private(set) var position = 0.0
  @Published private(set) var duration = 0.0
  @Published private(set) var selection: URL?
  @Published private(set) var bookmarks: [Double] = []
  @Published var notice: String?
  @Published private(set) var permissionDenied = false

  private let engine = AVAudioEngine()
  private let captureQueue = DispatchQueue(label: "gitune.capture", qos: .userInitiated)
  private let reviewQueue = DispatchQueue(label: "gitune.review", qos: .userInitiated)
  private var capture = PCMAnalysis()
  private var generation = 0
  private var tapInstalled = false
  private var active = false
  private var recordingURL: URL?
  private var recordingStarted = ProcessInfo.processInfo.systemUptime
  private var player: AVAudioPlayer?
  private var review: FileReview?
  private var reviewGeneration = 0
  private var reviewBusy = false
  private var pendingReview: (Double, Bool)?
  private var timer: Task<Void, Never>?
  private let defaults = UserDefaults.standard
  private var bookmarkKey: String? { selection.map { "bookmarks." + $0.lastPathComponent } }

  func setActive(_ value: Bool) {
    guard active != value else { return }
    active = value
    if value {
      if player == nil, let name = defaults.string(forKey: "selectedAudio"),
        let directory = try? audioDirectory()
      {
        try? select(directory.appendingPathComponent(name))
      }
      startMonitoring()
      timer = Task { [weak self] in
        while !Task.isCancelled {
          try? await Task.sleep(nanoseconds: 50_000_000)
          guard !Task.isCancelled, let self else { break }
          self.tick()
        }
      }
    } else {
      timer?.cancel()
      timer = nil
      if recording { stopRecording() }
      stopPlayback()
      stopMonitoring()
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
  }

  func startMonitoring() {
    guard active, !playing, !tapInstalled else { return }
    let session = AVAudioSession.sharedInstance()
    if session.recordPermission == .undetermined {
      session.requestRecordPermission { [weak self] _ in
        Task { @MainActor in self?.startMonitoring() }
      }
      return
    }
    permissionDenied = session.recordPermission != .granted
    guard !permissionDenied else { return }

    do {
      try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker])
      try session.setPreferredSampleRate(48_000)
      try session.setActive(true)
      let input = engine.inputNode
      let format = input.outputFormat(forBus: 0)
      guard format.sampleRate >= 8000, format.channelCount > 0 else {
        throw CocoaError(.featureUnsupported)
      }
      let worker = PCMAnalysis()
      capture = worker
      let queue = captureQueue
      let slots = DispatchSemaphore(value: 8)
      let epoch = generation
      input.installTap(onBus: 0, bufferSize: 960, format: format) { [weak self] buffer, _ in
        guard slots.wait(timeout: .now()) == .success else {
          Task { @MainActor [weak self] in
            guard let self, self.generation == epoch, self.recording else { return }
            self.stopRecording()
            self.notice = "Recording ended because audio processing fell behind."
          }
          return
        }
        let mono = monoSamples(buffer)
        queue.async {
          defer { slots.signal() }
          guard !mono.isEmpty else { return }
          if let writer = worker.writer {
            do {
              guard
                let pcm = AVAudioPCMBuffer(
                  pcmFormat: writer.processingFormat,
                  frameCapacity: AVAudioFrameCount(mono.count)),
                let channel = pcm.floatChannelData?[0]
              else { throw CocoaError(.fileWriteUnknown) }
              pcm.frameLength = pcm.frameCapacity
              mono.withUnsafeBufferPointer { samples in
                if let address = samples.baseAddress {
                  channel.update(from: address, count: samples.count)
                }
              }
              try writer.write(from: pcm)
              worker.writtenFrames += mono.count
            } catch {
              worker.writer = nil
              Task { @MainActor [weak self] in
                guard let self, self.generation == epoch, self.recording else { return }
                self.stopRecording()
                self.notice = "Recording ended early. \(error.localizedDescription)"
              }
            }
          }
          if worker.consume(mono, rate: Int(format.sampleRate)) {
            let snapshot = worker.readout
            Task { @MainActor [weak self] in
              if let self, self.generation == epoch, !self.playing { self.readout = snapshot }
            }
          }
        }
      }
      tapInstalled = true
      try engine.start()
    } catch {
      stopMonitoring()
      notice = "Microphone unavailable. \(error.localizedDescription)"
    }
  }

  private func stopMonitoring() {
    generation += 1
    if tapInstalled {
      engine.inputNode.removeTap(onBus: 0)
      tapInstalled = false
    }
    engine.stop()
    readout = Readout()
  }

  func audioInterrupted() {
    if recording { stopRecording() }
    stopPlayback()
    stopMonitoring()
  }

  func toggleRecording(wav: Bool) {
    if recording {
      stopRecording()
      return
    }
    stopPlayback()
    startMonitoring()
    guard engine.isRunning else { return }
    do {
      let directory = try audioDirectory()
      let stamp = Date.now.formatted(
        .iso8601.year().month().day().time(includingFractionalSeconds: true).timeSeparator(.omitted)
      )
      let url = directory.appendingPathComponent(
        "Gitune \(stamp)-\(UUID().uuidString.prefix(4))." + (wav ? "wav" : "m4a"))
      let rate = engine.inputNode.outputFormat(forBus: 0).sampleRate
      var settings: [String: Any] = [
        AVFormatIDKey: wav ? kAudioFormatLinearPCM : kAudioFormatMPEG4AAC,
        AVSampleRateKey: rate, AVNumberOfChannelsKey: 1,
      ]
      if wav {
        settings[AVLinearPCMBitDepthKey] = 16
      } else {
        settings[AVEncoderBitRateKey] = 128_000
      }
      let worker = capture
      try captureQueue.sync {
        worker.writer = try AVAudioFile(
          forWriting: url, settings: settings,
          commonFormat: .pcmFormatFloat32, interleaved: false)
        worker.writtenFrames = 0
      }
      recordingURL = url
      recordingStarted = ProcessInfo.processInfo.systemUptime
      elapsed = 0
      recording = true
    } catch { notice = "Couldn’t start recording. \(error.localizedDescription)" }
  }

  private func stopRecording() {
    guard let url = recordingURL else { return }
    let worker = capture
    let frames = captureQueue.sync {
      worker.writer = nil
      return worker.writtenFrames
    }
    recordingURL = nil
    recording = false
    guard frames > 0 else {
      try? FileManager.default.removeItem(at: url)
      notice = "No audio was captured."
      return
    }
    do { try select(url) } catch {
      notice = "Couldn’t open the saved recording. \(error.localizedDescription)"
    }
  }

  func importAudio(_ source: URL) {
    if recording { stopRecording() }
    stopPlayback()
    let access = source.startAccessingSecurityScopedResource()
    defer { if access { source.stopAccessingSecurityScopedResource() } }
    do {
      let directory = try audioDirectory()
      var target = directory.appendingPathComponent(source.lastPathComponent)
      if target.standardizedFileURL == source.standardizedFileURL {
        try select(target)
        return
      }
      if FileManager.default.fileExists(atPath: target.path) {
        let name =
          source.deletingPathExtension().lastPathComponent + "-" + UUID().uuidString.prefix(8)
        target = directory.appendingPathComponent(name).appendingPathExtension(source.pathExtension)
      }
      try FileManager.default.copyItem(at: source, to: target)
      do { try select(target) } catch {
        try? FileManager.default.removeItem(at: target)
        throw error
      }
    } catch { notice = "Couldn’t import audio. \(error.localizedDescription)" }
  }

  private func audioDirectory() throws -> URL {
    let directory = try FileManager.default.url(
      for: .documentDirectory, in: .userDomainMask,
      appropriateFor: nil, create: true
    ).appendingPathComponent("Audio")
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    return directory
  }

  private func select(_ url: URL) throws {
    let player = try AVAudioPlayer(contentsOf: url)
    let decoder = try FileReview(url)
    guard player.duration > 0 else { throw CocoaError(.fileReadCorruptFile) }
    self.player = player
    review = decoder
    selection = url
    duration = player.duration
    position = 0
    defaults.set(url.lastPathComponent, forKey: "selectedAudio")
    bookmarks = bookmarkKey.flatMap { defaults.array(forKey: $0) as? [Double] } ?? []
  }

  func deleteSelection() {
    guard let selection else { return }
    stopPlayback()
    do {
      try FileManager.default.removeItem(at: selection)
      if let bookmarkKey { defaults.removeObject(forKey: bookmarkKey) }
      defaults.removeObject(forKey: "selectedAudio")
      player = nil
      review = nil
      self.selection = nil
      duration = 0
      position = 0
      bookmarks = []
    } catch { notice = "Couldn’t delete the copy. \(error.localizedDescription)" }
  }

  func togglePlayback() {
    if playing {
      stopPlayback()
      return
    }
    if recording { stopRecording() }
    guard let player else { return }
    stopMonitoring()
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback)
      try session.setActive(true)
      player.currentTime = position < duration ? position : 0
      guard player.play() else { throw CocoaError(.fileReadUnknown) }
      playing = true
      requestReview(player.currentTime, reset: true)
    } catch {
      startMonitoring()
      notice = "Couldn’t play audio. \(error.localizedDescription)"
    }
  }

  private func stopPlayback() {
    guard playing else { return }
    player?.pause()
    playing = false
    reviewGeneration += 1
    pendingReview = nil
    startMonitoring()
  }

  func seek(_ seconds: Double) {
    let target = min(duration, max(0, seconds))
    position = target
    player?.currentTime = target
    if playing {
      reviewGeneration += 1
      readout = Readout(seconds: target)
      requestReview(target, reset: true)
    }
  }

  func addBookmark() {
    let time = playing ? player?.currentTime ?? position : position
    guard let bookmarkKey, bookmarks.count < 4,
      !bookmarks.contains(where: { abs($0 - time) < 0.1 })
    else { return }
    bookmarks.append(time)
    bookmarks.sort()
    defaults.set(bookmarks, forKey: bookmarkKey)
  }

  func removeBookmark(_ seconds: Double) {
    guard let bookmarkKey else { return }
    bookmarks.removeAll { $0 == seconds }
    defaults.set(bookmarks, forKey: bookmarkKey)
  }

  private func tick() {
    if recording { elapsed = Int(ProcessInfo.processInfo.systemUptime - recordingStarted) }
    guard playing, let player else { return }
    if !player.isPlaying {
      position = 0
      stopPlayback()
      return
    }
    position = player.currentTime
    requestReview(position, reset: false)
  }

  private func requestReview(_ seconds: Double, reset: Bool) {
    guard let review else { return }
    if reviewBusy {
      pendingReview = (seconds, reset || pendingReview?.1 == true)
      return
    }
    reviewBusy = true
    let epoch = reviewGeneration
    reviewQueue.async { [weak self] in
      let result = Result { try review.read(to: seconds, reset: reset) }
      Task { @MainActor [weak self] in
        guard let self else { return }
        self.reviewBusy = false
        if self.playing && self.reviewGeneration == epoch {
          switch result {
          case .success(let snapshot): self.readout = snapshot
          case .failure(let error):
            self.notice = "Couldn’t analyze playback. \(error.localizedDescription)"
          }
        }
        if let pending = self.pendingReview, self.playing {
          self.pendingReview = nil
          self.requestReview(pending.0, reset: pending.1)
        }
      }
    }
  }
}
