import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { encodeWav } from '../src/wav.mjs'

const root = process.env.GITUNE_TEST_URL || 'http://127.0.0.1:4173'
const directory = await mkdtemp(join(tmpdir(), 'gitune-browser-'))
const rate = 48000
const samples = Float32Array.from({ length: rate * 8 }, (_, i) => {
  const seconds = i / rate
  const attack = i % (rate / 2) < rate / 25 ? 0.45 : 0.12
  return attack * Math.sin(2 * Math.PI * 440 * seconds)
})
const wav = Buffer.from(await encodeWav([samples], rate).arrayBuffer())
const fixture = join(directory, 'Practice.wav')
await writeFile(fixture, wav)
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.GITUNE_BROWSER || undefined,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--use-file-for-fake-audio-capture=' + fixture],
  })
  const context = await browser.newContext({
    viewport: { width: 390, height: 780 }, deviceScaleFactor: 2,
    isMobile: true, hasTouch: true, permissions: ['microphone'],
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const named = name => page.getByRole('button', { name, exact: true })
  await page.goto(root)
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }))
    }
  })
  await page.waitForFunction(() => document.querySelector('.plot canvas')?.height > 300)
  const manifest = await (await context.request.get(root + '/manifest.webmanifest')).json()
  assert.equal(manifest.display, 'standalone')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.locator('.plot').evaluate(plot => {
    for (const [event, clientX] of [['touchstart', 260], ['touchend', 120]]) {
      const touch = new Touch({ identifier: 1, target: plot, clientX, clientY: 200 })
      plot.dispatchEvent(new TouchEvent(event, {
        bubbles: true, touches: event === 'touchstart' ? [touch] : [], changedTouches: [touch],
      }))
    }
  })
  await page.locator('.tuner').waitFor({ state: 'visible' })
  await named('Edit playlist').click()
  await page.getByRole('textbox', { name: 'One song per line' }).fill(
    Array.from({ length: 24 }, (_, i) => 'Song ' + (i + 1)).join('\n'))
  await named('Done').click()
  await named('Switch to Jam').click()
  const playlist = page.locator('.playlist-scroll')
  assert.ok(await playlist.evaluate(el => el.scrollHeight > el.clientHeight))
  await playlist.evaluate(el => { el.scrollTop = el.scrollHeight })
  assert.ok(await playlist.evaluate(el => el.scrollTop > 100))
  console.log('PASS mobile layout, view swipe and scrolling playlist')

  await named('Enable microphone').click()
  await named('Stop microphone').waitFor()
  await page.waitForFunction(() => document.querySelector('.notes').getAttribute('aria-label').includes('A'))
  await page.waitForFunction(() => document.querySelector('.bpm strong').textContent === '120')
  await named('Switch to Tuner').click()
  await page.waitForFunction(() => document.querySelector('.note').textContent === 'A4')
  await named('Start recording').click()
  await named('Stop recording').waitFor()
  await page.waitForTimeout(350)
  await named('Stop recording').click()
  await named('Switch to Jam').click()
  await page.waitForFunction(() => document.querySelector('.filename').textContent.endsWith('.wav'))
  const downloadPromise = page.waitForEvent('download')
  await named('Download audio').click()
  const download = await downloadPromise
  const recorded = await readFile(await download.path())
  assert.equal(recorded.toString('ascii', 0, 4), 'RIFF')
  assert.ok(recorded.length > 1000)
  await named('Switch to Tuner').click()
  const format = page.getByRole('combobox', { name: 'Recording format' })
  if (await format.locator('option[value=compressed]').count()) {
    await format.selectOption('compressed')
    await named('Start recording').click()
    await named('Stop recording').waitFor()
    await page.waitForTimeout(500)
    await named('Stop recording').click()
    await named('Switch to Jam').click()
    await page.waitForFunction(() => /\.(m4a|webm|ogg)$/.test(document.querySelector('.filename').textContent))
    await page.waitForFunction(() => !document.querySelector('.transport input').disabled)
    console.log('PASS browser-native compressed recording')
  } else {
    await named('Switch to Jam').click()
  }
  await named('Stop microphone').click()
  console.log('PASS simulated microphone, live pitch and tempo, WAV recording and export')

  await named('Open audio file').click()
  const chooser = page.waitForEvent('filechooser')
  await named('Import from Files').click()
  await (await chooser).setFiles(fixture)
  await page.getByText('Practice.wav', { exact: true }).waitFor()
  const seek = page.getByRole('slider', { name: 'Playback position' })
  await seek.evaluate(el => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '4')
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(() => document.querySelector('.transport span').textContent === '0:04')
  await named('Add bookmark').click()
  await named('Bookmark at 0:04').waitFor()
  await named('Play').click()
  await page.waitForFunction(() => document.querySelector('.notes').getAttribute('aria-label').includes('A'))
  await named('Pause').click()
  await page.reload()
  await named('Bookmark at 0:04').waitFor()
  await context.setOffline(true)
  await page.reload()
  await named('Bookmark at 0:04').waitFor()
  await named('Play').click()
  await page.waitForFunction(() => document.querySelector('.notes').getAttribute('aria-label').includes('A'))
  await named('Pause').click()
  await named('Delete audio file').click()
  await named('Delete').click()
  await page.getByText('No file selected', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS import, seek, bookmarks, playback analysis, offline reload and deletion')
} finally {
  await browser?.close()
  await rm(directory, { recursive: true, force: true })
}
