package com.gitune.prototype

import kotlin.math.abs
import kotlin.math.log2
import kotlin.math.pow

/**
 * Smooths the tuner readout without changing the pitch samples plotted in Jam.
 * Stronger than the earlier three-reading median: a five-reading median rejects
 * two-frame spikes, small drift glides more gently, note changes need three
 * consecutive agreeing frames, and brief dropouts hold longer before clearing.
 */
internal class TunerSmoother {
    private val history = ArrayDeque<Double>()
    private var displayed: Double? = null
    private var misses = 0

    fun reset() {
        history.clear()
        displayed = null
        misses = 0
    }

    fun update(hz: Float?): Float? {
        if (hz == null) {
            // Bridge a brief dropout, but clear the note once the sound stops.
            if (++misses >= MISS_LIMIT) reset()
            return displayed?.let { 2.0.pow(it).toFloat() }
        }

        misses = 0
        val pitch = log2(hz.toDouble())
        history.addLast(pitch)
        while (history.size > HISTORY_SIZE) history.removeFirst()
        val sorted = history.sorted()
        val median = sorted[sorted.size / 2]
        val last = displayed
        val next = when {
            last == null -> median
            // Glide gently within the same note; don't slide between distinct notes.
            abs(median - last) * 1200.0 < NOTE_CENTS -> last + GLIDE * (median - last)
            confirmed() -> median
            else -> last
        }
        displayed = next
        return 2.0.pow(next).toFloat()
    }

    /** Require three consecutive agreeing frames before moving to another note. */
    private fun confirmed(): Boolean {
        if (history.size < CONFIRM_FRAMES) return false
        val recent = history.takeLast(CONFIRM_FRAMES)
        val target = recent.last()
        return recent.all { abs(it - target) * 1200.0 < NOTE_CENTS }
    }

    private companion object {
        const val HISTORY_SIZE = 5
        const val CONFIRM_FRAMES = 3
        const val MISS_LIMIT = 5
        const val NOTE_CENTS = 50.0
        const val GLIDE = 0.15
    }
}
