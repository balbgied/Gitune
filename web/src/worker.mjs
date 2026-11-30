import { PCMAnalysis } from './analysis.mjs'

let live, review, samples, rate, offset
self.onmessage = ({ data }) => {
  if (data.type === 'liveStart') live = new PCMAnalysis(data.rate)
  if (data.type === 'live' && live) {
    live.consume(data.pcm)
    self.postMessage({ type: 'live', result: live.snapshot() })
  }
  if (data.type === 'open') {
    samples = data.samples
    rate = data.rate
    review = null
  }
  if (data.type === 'close') samples = review = null
  if (data.type === 'review') {
    if (!samples) {
      self.postMessage({ type: 'review', id: data.id })
      return
    }
    const end = Math.min(samples.length, Math.floor(data.seconds * rate))
    if (!review || data.reset || end < offset || end - offset > rate * 3) {
      offset = Math.max(0, end - rate * 30)
      review = new PCMAnalysis(rate, offset / rate, true)
    }
    review.consume(samples.subarray(offset, end))
    offset = end
    self.postMessage({ type: 'review', id: data.id, result: review.snapshot(data.seconds) })
  }
}
