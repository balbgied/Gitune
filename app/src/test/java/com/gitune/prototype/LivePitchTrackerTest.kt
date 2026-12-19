package com.gitune.prototype

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class LivePitchTrackerTest {
    private val tracker = LivePitchTracker(8000, 800)

    private fun tone(hz: Double, sample: Int) = sin(2 * PI * hz * sample / 8000)

    private fun detect(samples: FloatArray) = detect(tracker, samples)

    private fun detect(tracker: LivePitchTracker, samples: FloatArray): LivePitch {
        val mean = samples.average()
        val rms = sqrt(samples.sumOf { (it - mean) * (it - mean) } / samples.size)
        return tracker.detect(samples, rms)
    }

    private val bandMix = FloatArray(800) {
        (0.45 * tone(220.0, it) + 0.4 * tone(319.0, it) +
            0.15 * tone(137.0, it) + 0.1 * tone(503.0, it)).toFloat()
    }

    @Test fun quietLowNoteReachesTheSharedMeasurement() {
        val pitch = detect(FloatArray(800) { (0.00027 * tone(65.406, it)).toFloat() })
        assertEquals(65.406, pitch.hz!!.toDouble(), 0.2)
        assertTrue(pitch.hints.isEmpty())
    }

    @Test fun mixedNotesProduceJamEstimatesAtDifferentLevels() {
        for (gain in listOf(0.002, 0.3)) {
            val pitch = detect(FloatArray(800) {
                (gain * (tone(146.83, it) + 0.76 * tone(196.0, it) + 0.69 * tone(311.0, it) + 0.64 * tone(466.0, it))).toFloat()
            })
            assertNull(pitch.hz)
            assertEquals(3, pitch.hints.size)
            for ((expected, actual) in listOf(146.83, 196.0, 311.0).zip(pitch.hints)) {
                assertEquals(expected, actual.toDouble(), 3.0)
            }
        }
    }

    @Test fun overtonesAreHiddenFromTheSharedMeasurement() {
        val pitch = detect(FloatArray(800) {
            (0.25 * tone(110.0, it) + 0.20 * tone(220.0, it) + 0.15 * tone(330.0, it)).toFloat()
        })
        assertEquals(110.0, pitch.hz!!.toDouble(), 0.2)
        assertTrue(pitch.hints.isEmpty())
    }

    @Test fun loudRecentInputRaisesTheGateWithoutBlockingEveryQuietNote() {
        val loud = FloatArray(800) { (0.5 * tone(220.0, it)).toFloat() }
        repeat(20) { detect(loud) }
        assertEquals(LivePitch(), detect(FloatArray(800) { (0.00027 * tone(65.406, it)).toFloat() }))
        assertEquals(65.406, detect(FloatArray(800) { (0.004 * tone(65.406, it)).toFloat() }).hz!!.toDouble(), 0.2)
        repeat(150) { detect(FloatArray(800)) }
        assertEquals(65.406, detect(FloatArray(800) { (0.00027 * tone(65.406, it)).toFloat() }).hz!!.toDouble(), 0.2)
    }

    @Test fun silenceAndBroadbandNoiseAreNotShownAsNotes() {
        assertEquals(LivePitch(), detect(FloatArray(800)))
        val random = Random(9)
        val results = List(100) { detect(FloatArray(800) { (random.nextFloat() - 0.5f) * 0.5f }) }
        assertTrue(results.all { it.hz == null })
        assertTrue(results.count { it.hints.isNotEmpty() } <= 2)
        assertTrue(results.all { result -> result.hints.all { it.isFinite() } })
    }

    @Test fun constantInputIsNotANote() {
        val pitch = detect(FloatArray(800) { 0.3f })
        assertEquals(LivePitch(), pitch)
    }

    @Test fun dcOffsetDoesNotShiftTheDetectedPitch() {
        val pitch = detect(FloatArray(800) { (0.4 + 0.25 * tone(220.0, it)).toFloat() })
        assertEquals(220.0, pitch.hz!!.toDouble(), 0.2)
        assertTrue(pitch.hints.isEmpty())
    }

    @Test fun highNotesNearTheTopOfTheRangeAreDetected() {
        val pitch = detect(FloatArray(800) { (0.2 * tone(1000.0, it)).toFloat() })
        assertEquals(1000.0, pitch.hz!!.toDouble(), 1.0)
        assertTrue(pitch.hints.isEmpty())
    }

    @Test fun noisySingleNoteReachesTheTunerAfterConfirmation() {
        val random = Random(11)
        val samples = FloatArray(800) { (0.20 * tone(220.0, it) + 0.50 * (random.nextFloat() - 0.5)).toFloat() }
        val results = List(6) { detect(samples) }
        assertNull(results[0].hz)
        assertNull(results[1].hz)
        assertEquals(220.0, results[2].hz!!.toDouble(), 3.0)
        assertEquals(220.0, results[5].hz!!.toDouble(), 3.0)
    }

    @Test fun harmonicMatchingUsesOrdersTwoToSixWithToleranceAndNeedsAFundamental() {
        assertTrue(isHarmonic(220f, 110f))
        assertTrue(isHarmonic(660f, 220f))
        assertTrue(isHarmonic(445f, 220f))
        assertFalse(isHarmonic(319f, 220f))
        assertFalse(isHarmonic(110f, 220f))
        assertFalse(isHarmonic(440f, null))
    }

    @Test fun crowdednessEntersAfterThreeFramesAndExitsAfterEight() {
        val local = LivePitchTracker(8000, 800)
        val clean = FloatArray(800) { (0.5 * tone(220.0, it)).toFloat() }
        repeat(2) { detect(local, bandMix) }
        assertFalse(local.crowded)
        detect(local, bandMix)
        assertTrue(local.crowded)
        repeat(7) { detect(local, clean) }
        assertTrue(local.crowded)
        detect(local, clean)
        assertFalse(local.crowded)
    }

    @Test fun crowdedFramesKeepOnePersistentHintAndRejectFlashes() {
        val local = LivePitchTracker(8000, 800)
        var result = LivePitch()
        repeat(4) { result = detect(local, bandMix) }
        assertTrue(local.crowded)
        assertTrue(result.hints.size <= 1)
        val flash = FloatArray(800) { (0.45 * tone(220.0, it) + 0.4 * tone(700.0, it)).toFloat() }
        val brief = detect(local, flash)
        assertFalse(brief.hints.any { abs(it - 700f) < 20f })
    }
}
