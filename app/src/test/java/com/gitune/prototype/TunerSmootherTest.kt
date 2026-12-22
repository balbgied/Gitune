package com.gitune.prototype

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TunerSmootherTest {
    private fun update(smoother: TunerSmoother, hz: Float?): Float? = smoother.update(hz)

    @Test fun twoFrameOctaveSpikeIsRejected() {
        val smoother = TunerSmoother()
        assertEquals(110.0, update(smoother, 110f)!!.toDouble(), 0.001)
        update(smoother, 220f)
        update(smoother, 220f)
        for (i in 0 until 3) {
            assertEquals(110.0, update(smoother, 110f)!!.toDouble(), 0.001)
        }
    }

    @Test fun sustainedNoteChangeIsAdoptedAfterThreeFrames() {
        val smoother = TunerSmoother()
        assertEquals(110.0, update(smoother, 110f)!!.toDouble(), 0.001)
        update(smoother, 220f)
        assertEquals(110.0, update(smoother, 220f)!!.toDouble(), 0.001)
        assertEquals(220.0, update(smoother, 220f)!!.toDouble(), 0.001)
    }

    @Test fun smallDriftGlidesGentlyInsteadOfJumping() {
        val smoother = TunerSmoother()
        assertEquals(440.0, update(smoother, 440f)!!.toDouble(), 0.001)
        val next = update(smoother, 445f)!!
        // About 20 cents of drift, so only 15% of it is applied on this frame.
        assert(next > 440.0 && next < 441.0) { "unexpected glide: $next" }
    }

    @Test fun clearsAfterFiveMissedReadings() {
        val smoother = TunerSmoother()
        assertEquals(440.0, update(smoother, 440f)!!.toDouble(), 0.001)
        repeat(4) { assertEquals(440.0, update(smoother, null)!!.toDouble(), 0.001) }
        assertNull(update(smoother, null))
    }
}
