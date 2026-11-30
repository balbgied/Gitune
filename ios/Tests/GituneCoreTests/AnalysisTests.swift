import XCTest

@testable import GituneCore

final class AnalysisTests: XCTestCase {
  func testTempoFollowsBeatChangesAndClearsOnSilence() {
    var detector = TempoDetector()
    var bpm: Int?
    for frame in 0..<800 {
      let period = frame < 300 ? 25 : 20
      let rms = frame >= 650 ? 0 : 0.02 + (frame.isMultiple(of: period) ? 0.20 : 0)
      bpm = detector.update(seconds: Double(frame) * 0.02, rms: rms)
      if frame == 299 { XCTAssertEqual(bpm, 120) }
      if frame == 649 { XCTAssertEqual(bpm, 150) }
    }
    XCTAssertNil(bpm)
  }

  func testPitchFindsFundamentalAndSeparateSpectralHint() throws {
    var tracker = LivePitchTracker()
    let samples = (0..<800).map { index -> Double in
      let t = Double(index) / 8000
      return 0.5 * sin(2 * .pi * 110 * t) + 0.2 * sin(2 * .pi * 220 * t)
    }
    let result = tracker.detect(samples, rms: 0.38)
    XCTAssertEqual(try XCTUnwrap(result.tunerHz), 110, accuracy: 1)
    XCTAssertTrue(result.hints.contains { abs($0 - 220) < 2 })
    XCTAssertLessThanOrEqual(result.hints.count, 2)
    XCTAssertNil(tracker.detect(Array(repeating: 0, count: 800), rms: 0).tunerHz)
  }

  func testTunerRejectsOneFrameOctaveJumpAndClearsAfterThreeMisses() throws {
    var smoother = TunerSmoother()
    for hz in [110.0, 220.0, 110.0] {
      XCTAssertEqual(try XCTUnwrap(smoother.update(hz)), 110, accuracy: 0.001)
    }
    XCTAssertNotNil(smoother.update(nil))
    XCTAssertNotNil(smoother.update(nil))
    XCTAssertNil(smoother.update(nil))
  }
}
