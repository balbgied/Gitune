import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AudioLines, BookmarkPlus, Download, FolderOpen, Mic, Music2, Pause, Play, Plus, Square, Trash2, X } from 'lucide-react'
import { clamp, colors, midi, notes, pitchClass } from './analysis.mjs'
import { AudioSession, compressedFormat, emptyReadout } from './audio.mjs'
import { listAudio, removeAudio, saveAudio, setting, setSetting } from './library.mjs'
import './style.css'

const VERSION = '0.25' // Keep in sync with package.json and the Android versionName.

const clock = value => {
  const seconds = Math.max(0, Math.floor(value || 0))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function useSetting(key, fallback) {
  const [value, setValue] = useState(() => setting(key, fallback))
  useEffect(() => setSetting(key, value), [key, value])
  return [value, setValue]
}

function IconButton({ name, icon: Icon, children, ...props }) {
  return <button type="button" className="icon-button" aria-label={name} title={name} {...props}>
    <Icon size={21} aria-hidden="true" />{children}
  </button>
}

function Sheet({ title, close, children }) {
  const dialog = useRef(null)
  useEffect(() => { dialog.current.showModal() }, [])
  return <dialog ref={dialog} aria-label={title} onCancel={close} onClick={e => {
    if (e.target === e.currentTarget) close()
  }}>
    <section className="sheet">
      <div className="sheet-header"><h2>{title}</h2><IconButton name="Close" icon={X} onClick={close} /></div>
      {children}
    </section>
  </dialog>
}

function TempoTrace({ readout }) {
  let path = '', connected = false
  for (const point of readout.tempos) {
    if (point.seconds < readout.seconds - 30) continue
    if (point.bpm === null) { connected = false; continue }
    const x = 300 * (1 - (readout.seconds - point.seconds) / 30)
    const y = 42 * (0.85 - clamp((point.bpm - 48) / 175, 0, 1) * 0.7)
    path += (connected ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2) + ' '
    connected = true
  }
  return <svg className="tempo" viewBox="0 0 300 42" preserveAspectRatio="none" aria-hidden="true">
    <path d={path} stroke="#a2b3bc" vectorEffect="non-scaling-stroke" strokeWidth="1.5" fill="none" />
  </svg>
}

function PitchGraph({ readout, a4, thick, playlist }) {
  const canvas = useRef(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ width, height })
    })
    observer.observe(canvas.current)
    return () => observer.disconnect()
  }, [])
  const counts = useMemo(() => {
    const result = new Array(12).fill(0)
    let timestamp, seen
    for (const point of readout.pitch) {
      if (point.seconds < readout.seconds - 10) continue
      if (point.seconds !== timestamp) { timestamp = point.seconds; seen = new Set() }
      const note = pitchClass(Math.round(midi(point.hz, a4)))
      if (!seen.has(note)) { seen.add(note); result[note]++ }
    }
    return result
  }, [readout, a4])
  useLayoutEffect(() => {
    const element = canvas.current
    if (!size.width || !size.height) return
    const ratio = window.devicePixelRatio || 1
    const width = Math.round(size.width * ratio), height = Math.round(size.height * ratio)
    if (element.width !== width) element.width = width
    if (element.height !== height) element.height = height
    const ctx = element.getContext('2d')
    if (!ctx) return
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)
    const lane = size.height / 12
    ctx.strokeStyle = '#ffffff38'
    ctx.beginPath()
    for (let n = 0; n < 12; n++) {
      const y = (n + 0.5) * lane
      ctx.moveTo(0, y)
      ctx.lineTo(size.width, y)
    }
    ctx.stroke()
    for (const point of readout.pitch) {
      if (point.seconds < readout.seconds - 8 || point.seconds > readout.seconds) continue
      const value = midi(point.hz, a4), nearest = Math.round(value), note = pitchClass(nearest)
      const x = size.width * (1 - (readout.seconds - point.seconds) / 8)
      const y = size.height - lane * (note + 0.5 + value - nearest)
      ctx.fillStyle = colors[note]
      ctx.globalAlpha = point.estimated ? 0.65 : 1
      ctx.beginPath()
      ctx.arc(x, y, thick ? 6 : 2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }, [readout, size, a4, thick])

  const strongest = Math.max(...counts)
  return <div className="plot" style={{ '--lane': size.height / 12 + 'px' }}>
    <div className="plot-main">
      {playlist && <div className="playlist-scroll" tabIndex={0} aria-label="Jam playlist">
        {playlist.split(/\r?\n/).map((song, i) => <div key={i}>{song}</div>)}
      </div>}
      <canvas ref={canvas} aria-hidden="true" />
    </div>
    <div className="notes" role="img" aria-label={'Recent notes: ' + (notes.filter((_, i) => counts[i]).join(', ') || 'none')}>
      {notes.map((name, i) => <span key={name} style={{
        color: colors[i], opacity: counts[i] ? 0.12 + 0.88 * counts[i] / strongest : 0,
      }}>{name}</span>).reverse()}
    </div>
  </div>
}

function Gauge({ hz, a4 }) {
  const pitch = hz === null ? null : midi(hz, a4)
  const nearest = Math.round(pitch)
  const cents = pitch === null ? null : (pitch - nearest) * 100
  const name = pitch === null ? '—' : notes[pitchClass(nearest)] + (Math.floor(nearest / 12) - 1)
  return <div className="gauge">
    <div className="note">{name}</div>
    <div className="hz">{hz === null ? '—' : hz.toFixed(2)} Hz</div>
    <div className="meter">
      <div className="axis" aria-hidden="true" />
      {Array.from({ length: 21 }, (_, i) => <span key={i} aria-hidden="true"
        className={'tick ' + (i === 10 ? 'center' : i % 5 === 0 ? 'major' : '')} style={{ left: i * 5 + '%' }} />)}
      {cents !== null && <div className="needle" aria-hidden="true" style={{ left: clamp(cents + 50, 0, 100) + '%' }} />}
    </div>
    <div className="scale" aria-hidden="true"><span>−50¢</span><span>−25¢</span><span>0</span><span>+25¢</span><span>+50¢</span></div>
    <div className="result">{cents !== null && `${cents >= 0 ? '+' : '−'}${Math.abs(cents).toFixed(0)} cents · ${Math.abs(cents) <= 5 ? 'IN TUNE' : cents < 0 ? 'FLAT' : 'SHARP'}`}</div>
  </div>
}

function App() {
  const [page, setPage] = useState(0)
  const [readout, setReadout] = useState(emptyReadout)
  const [audioState, setAudioState] = useState({})
  const [files, setFiles] = useState([])
  const [selected, setSelected] = useState(null)
  const [sheet, setSheet] = useState(null)
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')
  const [importing, setImporting] = useState(false)
  const [format, setFormat] = useSetting('format', 'wav')
  const [a4, setA4] = useSetting('a4', 440)
  const [thick, setThick] = useSetting('thick', true)
  const [playlist, setPlaylist] = useSetting('playlist', '')
  const [showPlaylist, setShowPlaylist] = useSetting('showPlaylist', true)
  const input = useRef(null), session = useRef(null), gesture = useRef(null)
  const choice = useRef(null), hold = useRef(null)
  const awake = useRef(null)
  const audio = audioState
  const codec = compressedFormat()

  const error = err => setNotice(err?.name === 'NotAllowedError'
    ? 'Allow microphone access in your browser and try again.'
    : err?.message || 'Audio could not be opened.')

  async function select(item, decoded) {
    const current = session.current
    if (current.recording) current.stopRecording()
    const token = Symbol()
    choice.current = token
    current.worker.postMessage({ type: 'close' })
    current.select(item)
    setSelected(item)
    setSetting('selected', item?.id ?? null)
    if (!item) return
    try {
      const samples = decoded ?? await current.decode(item.blob)
      if (choice.current === token && !current.closed) current.setReviewAudio(samples)
    } catch (err) {
      if (choice.current === token) setNotice('Playback analysis is unavailable. ' + err.message)
    }
  }

  async function addAudio(blob, name) {
    const decoded = await session.current.decode(blob)
    const item = { id: crypto.randomUUID(), blob, name, bookmarks: [], added: Date.now() }
    try { await saveAudio(item) }
    catch {
      item.temporary = true
      setNotice('Storage is unavailable. Download the audio before closing Gitune.')
    }
    setFiles(previous => [...previous, item])
    await select(item, decoded)
  }

  useEffect(() => {
    const current = new AudioSession({ readout: setReadout, update: setAudioState, saved: addAudio, error })
    session.current = current
    listAudio().then(items => {
      if (current.closed) return
      setFiles(items)
      const item = items.find(item => item.id === setting('selected', null))
      if (item) void select(item)
    }).catch(() => setNotice('Saved audio is unavailable in this browser.'))
    return () => current.close()
  }, [])

  useEffect(() => {
    let canceled = false
    const request = async () => {
      if ((!audio.listening && !audio.playing && !audio.recording) || document.hidden || !navigator.wakeLock) return
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (canceled) await lock.release()
        else { void awake.current?.release(); awake.current = lock }
      } catch {}
    }
    void request()
    document.addEventListener('visibilitychange', request)
    return () => {
      canceled = true
      document.removeEventListener('visibilitychange', request)
      void awake.current?.release()
      awake.current = null
    }
  }, [audio.listening, audio.playing, audio.recording])

  function saveBookmarks(bookmarks) {
    if (!selected) return
    const updated = { ...selected, bookmarks }
    setSelected(updated)
    setFiles(items => items.map(item => item.id === updated.id ? updated : item))
    if (!updated.temporary) saveAudio(updated).catch(error)
  }

  function addBookmark() {
    const time = session.current.player.currentTime || 0
    if (!selected || selected.bookmarks.length >= 4 || selected.bookmarks.some(mark => Math.abs(mark - time) < 0.1)) return
    saveBookmarks([...selected.bookmarks, time].sort((a, b) => a - b))
  }

  function download() {
    const url = URL.createObjectURL(selected.blob)
    const link = document.createElement('a')
    link.href = url
    link.download = selected.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }

  async function deleteFile() {
    try {
      if (!selected.temporary) await removeAudio(selected.id)
      setFiles(items => items.filter(item => item.id !== selected.id))
      await select(null)
      setSheet(null)
    } catch (err) { error(err) }
  }

  async function importFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setImporting(true)
    setSheet(null)
    try { await addAudio(file, file.name) }
    catch (err) { error(err) }
    finally { setImporting(false) }
  }

  const switchPage = () => setPage(value => 1 - value)
  const canSeek = Boolean(selected && audio.duration)
  return <main onTouchStart={event => {
    if (event.touches.length !== 1 || event.target.closest('button,input,textarea,dialog,.bookmark-items')) return
    const { clientX, clientY } = event.touches[0]
    gesture.current = { clientX, clientY }
  }} onTouchCancel={() => { gesture.current = null }} onTouchEnd={event => {
    const start = gesture.current
    gesture.current = null
    if (!start) return
    const dx = event.changedTouches[0].clientX - start.clientX, dy = event.changedTouches[0].clientY - start.clientY
    if (Math.abs(dx) > 55 && Math.abs(dx) > 1.5 * Math.abs(dy)) setPage(dx < 0 ? 1 : 0)
  }} onKeyDown={event => {
    if (event.target.closest('input,textarea,button,dialog')) return
    if (event.key === 'ArrowLeft') setPage(0)
    if (event.key === 'ArrowRight') setPage(1)
  }}>
    <header>
      <div className="bpm"><strong>{readout.bpm ?? '—'}</strong><small>BPM</small></div>
      <TempoTrace readout={readout} />
      <IconButton name={page === 0 ? "Switch to Tuner" : "Switch to Jam"} icon={page === 0 ? Music2 : AudioLines} onClick={switchPage} />
      <IconButton name={audio.listening ? 'Stop microphone' : 'Enable microphone'} icon={Mic}
        aria-pressed={Boolean(audio.listening)} disabled={audio.recording || audio.playing || audio.starting}
        onClick={() => audio.listening ? session.current.stopListening() : session.current.listen().catch(error)} />
      <button className="record" disabled={audio.starting || audio.saving || importing} onClick={() => {
        if (audio.recording) session.current.stopRecording()
        else session.current.startRecording(format).catch(error)
      }} aria-label={audio.recording ? 'Stop recording' : 'Start recording'}>
        {audio.recording ? <><Square size={12} fill="currentColor" />{clock(audio.elapsed)}</>
          : audio.saving ? 'Saving' : audio.starting ? 'Starting' : <><span className="rec-dot" />REC</>}
      </button>
    </header>
    {notice && <div className="notice" role="status">{notice}<IconButton name="Dismiss notice" icon={X} onClick={() => setNotice('')} /></div>}
    <div className="view jam" hidden={page !== 0} aria-label="Jam">
      <PitchGraph readout={readout} a4={a4} thick={thick} playlist={showPlaylist ? playlist : ''} />
      <div className="transport">
        <span>{clock(audio.position)}</span>
        <input type="range" aria-label="Playback position" min="0" max={audio.duration || 1} step="0.01"
          value={audio.position || 0} disabled={!canSeek} onChange={e => session.current.seek(+e.target.value)} />
        <span>{clock(audio.duration)}</span>
      </div>
      {selected && <div className="bookmark-row">
        <IconButton name="Add bookmark" icon={BookmarkPlus} disabled={!canSeek || selected.bookmarks.length >= 4} onClick={addBookmark} />
        <div className="bookmark-items">
          {selected.bookmarks.map(mark => <button key={mark} className="bookmark"
            aria-label={'Bookmark at ' + clock(mark)} onClick={() => {
              if (hold.current === 'used') { hold.current = null; return }
              session.current.seek(mark)
            }} onContextMenu={event => { event.preventDefault(); setSheet({ bookmark: mark }) }}
            onPointerDown={() => {
              hold.current = setTimeout(() => { hold.current = 'used'; setSheet({ bookmark: mark }) }, 550)
            }} onPointerUp={() => clearTimeout(hold.current)} onPointerCancel={() => clearTimeout(hold.current)}
            onPointerLeave={() => clearTimeout(hold.current)}>{clock(mark)}</button>)}
        </div>
      </div>}
      <div className="files">
        <IconButton name="Open audio file" icon={FolderOpen} disabled={importing || audio.saving}
          onClick={() => {
            if (audio.recording) session.current.stopRecording()
            setSheet('library')
          }} />
        <span className="filename" title={selected?.name}>{importing ? 'Opening…' : selected?.name ?? 'No file selected'}</span>
        <IconButton name="Download audio" icon={Download} disabled={!selected} onClick={download} />
        <IconButton name="Delete audio file" icon={Trash2} disabled={!selected} onClick={() => setSheet('delete')} />
        <IconButton name={audio.playing ? 'Pause' : 'Play'} icon={audio.playing ? Pause : Play}
          disabled={!selected || audio.saving || audio.recording} onClick={() => session.current.play().catch(error)} />
      </div>
    </div>
    <div className="view tuner" hidden={page !== 1} aria-label="Tuner">
      <Gauge hz={readout.hz} a4={a4} />
      <div className="settings">
        <label>Thick pitch line<input type="checkbox" checked={thick} onChange={e => setThick(e.target.checked)} /></label>
        <label>Recording format<select value={format === 'compressed' && !codec ? 'wav' : format}
          disabled={audio.recording || audio.saving} onChange={e => setFormat(e.target.value)}>
          <option value="wav">WAV</option>{codec && <option value="compressed">{codec.label}</option>}
        </select></label>
        <label className="reference">A4 = {a4} Hz<input type="range" aria-label="A4 reference in hertz"
          min={415} max={466} value={a4} onChange={e => setA4(+e.target.value)} /></label>
        <div className="playlist-settings">
          <label>Show playlist<input type="checkbox" checked={showPlaylist} onChange={e => setShowPlaylist(e.target.checked)} /></label>
          <button onClick={() => { setDraft(playlist); setSheet('playlist') }}>Edit playlist</button>
        </div>
      </div>
      <a className="version-link" href="https://github.com/balbgied/Gitune#readme" target="_blank" rel="noreferrer">Gitune v. {VERSION}</a>
    </div>
    <input ref={input} type="file" aria-label="Import audio file" accept="audio/*,.m4a,.wav,.mp3,.flac,.aac,.ogg,.webm" hidden onChange={importFile} />
    {sheet === 'library' && <Sheet title="Audio files" close={() => setSheet(null)}>
      <button className="action" onClick={() => input.current.click()}><Plus size={17} />Import from Files</button>
      {files.slice().sort((a, b) => b.added - a.added).map(item => <button className="library-item" key={item.id}
        aria-current={item.id === selected?.id} onClick={() => { void select(item); setSheet(null) }}>{item.name}</button>)}
    </Sheet>}
    {sheet === 'playlist' && <Sheet title="Playlist" close={() => setSheet(null)}>
      <textarea aria-label="One song per line" placeholder="One song per line" value={draft} onChange={e => setDraft(e.target.value)} />
      <button className="action" onClick={() => { setPlaylist(draft); setSheet(null) }}>Done</button>
    </Sheet>}
    {sheet === 'delete' && selected && <Sheet title="Delete the Gitune copy?" close={() => setSheet(null)}>
      <p>{selected.name}</p>
      <button className="action destructive" onClick={deleteFile}>Delete</button>
    </Sheet>}
    {sheet?.bookmark != null && selected && <Sheet title={'Bookmark at ' + clock(sheet.bookmark)} close={() => setSheet(null)}>
      <button className="action destructive" onClick={() => {
        saveBookmarks(selected.bookmarks.filter(mark => mark !== sheet.bookmark))
        setSheet(null)
      }}>Remove bookmark</button>
    </Sheet>}
  </main>
}

createRoot(document.getElementById('root')).render(<App />)
if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.error), { once: true })
}
