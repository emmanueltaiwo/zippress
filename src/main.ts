import './style.css'
import { addGrain, drawLCD } from './display'
import { samples } from './samples'
import { assignPaths, prettySize, totalBytes, validate, type Item, type Update } from './archive'
import { Chamber } from './physics'
import { colors, kind, templates } from './cards'
import { Dial } from './dial'
import { Parcel } from './parcel'
import { Cycle } from './cycle'
import { Sound } from './sound'
import { PaperRoll, receipt, saveReceipt } from './receipt'
import { download, readDrop, toItems } from './files'
import Compressor from './zip.worker?worker&inline'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const btn = (id: string) => $<HTMLButtonElement>(id)
const app = $('app'),
  archiveName = $<HTMLInputElement>('archiveName')
const input = $<HTMLInputElement>('input'),
  tray = $<HTMLDialogElement>('tray')
const readout = $<HTMLCanvasElement>('readout'),
  ticket = $<HTMLCanvasElement>('ticket')
const action = btn('action'),
  manage = btn('manage'),
  reset = btn('reset')
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const inThread = document.documentElement.hasAttribute('data-thread')
function fit() {
  const compact = innerHeight <= 540 && innerWidth > innerHeight
  const width = inThread
    ? Math.min(640, document.querySelector('main')!.clientWidth - 12)
    : Math.min(
        680,
        innerWidth - (innerWidth > 580 ? 40 : 20),
        Math.max(compact ? 250 : 315, ((innerHeight - (compact ? 72 : 144)) * 680) / 626),
      )
  app.style.cssText = '--width:' + width + 'px;--zoom:' + width / 680
}
window.addEventListener('resize', fit)
fit()
addGrain()

type Phase = 'empty' | 'idle' | 'reading' | 'busy' | 'done'
let phase: Phase = 'empty'
let pendingDrop: { controller: AbortController; previous: Phase } | undefined
let batch: Item[] = []
let isSample = false
let archive: Blob | undefined
let worker: Worker | undefined
let cycle: Cycle | undefined
let run = 0
let readFraction = 0
let inputSize = 0
let name = 'Archive'
let toastTimer = 0

const sound = new Sound()
const dial = new Dial(
  $('knob'),
  (level) => {
    sound.unlock()
    sound.tick(level)
  },
  (value, word) => {
    if (value && word) {
      $('leftLabel').textContent = 'Level'
      $('rightLabel').textContent = word
      drawLCD(readout, value)
    } else refreshLCD(inputSize, 'Input size')
  },
)
const chamber = new Chamber(
  $('scene'),
  $('fileHint'),
  (strength) => sound.tap(strength),
  reduced,
  openTray,
  browse,
)
const roll = new PaperRoll(
  btn('receipt'),
  () => saveReceipt(ticket, name),
  () => sound.rip(),
  () => sound.print(),
  reduced,
)
const parts = {
  parcel: new Parcel(btn('parcel'), save, reduced, (speed) => sound.turn(speed)),
  head: $('head'),
  shafts: $('shafts'),
  assembly: $('housing'),
  light: document.querySelector<HTMLElement>('.worklight')!,
  box: btn('parcel'),
  ticket: $('paperGuide'),
  field: $<HTMLCanvasElement>('scene'),
}

function toast(message: string) {
  clearTimeout(toastTimer)
  $('toast').hidden = false
  $('toast').textContent = message
  toastTimer = window.setTimeout(() => ($('toast').hidden = true), 3600)
}
function setIcon(button: HTMLElement, icon: string) {
  button.querySelector('use')!.setAttribute('href', '#' + icon)
}
function fileCount() {
  return batch.length + (batch.length === 1 ? ' file' : ' files')
}
function refreshLCD(bytes: number, label: string) {
  $('leftLabel').textContent = 'Files'
  $('rightLabel').textContent = label
  const size = prettySize(bytes)
  drawLCD(readout, batch.length, size)
  $('liveValue').textContent = fileCount() + '. ' + label + ' ' + size
  btn('display').setAttribute('aria-label', 'Review ' + $('liveValue').textContent)
}
function state(next: Phase) {
  clearTimeout(toastTimer)
  $('toast').hidden = true
  phase = next
  app.dataset.phase = next
  const busy = phase === 'busy',
    reading = phase === 'reading',
    done = phase === 'done',
    empty = phase === 'empty'
  const locked = busy || reading
  $('statusLabel').textContent = {
    reading: 'Loading',
    empty: 'Idle',
    idle: 'Ready',
    busy: 'Pressing',
    done: 'Done',
  }[phase]
  $('pick').hidden = locked || done
  $('pickLabel').innerHTML =
    isSample || empty ? 'Drop files or <strong>browse</strong>' : 'Add files or <strong>browse</strong>'
  action.disabled = locked
  setIcon(action, done ? 'save-icon' : empty ? 'plus' : 'zip-icon')
  action.querySelector('b')!.textContent = done ? 'Download' : empty ? 'Add files' : 'Compress'
  action.setAttribute(
    'aria-label',
    done ? 'Download ' + name + '.zip' : empty ? 'Add files' : 'Compress ' + fileCount(),
  )
  $('trayLabel').textContent = empty
    ? 'Load samples'
    : done
      ? 'ZIP details'
      : isSample
        ? 'Sample files'
        : fileCount()
  manage.disabled = locked
  manage.querySelector<SVGElement>('.caret')!.style.display = empty ? 'none' : ''
  manage.setAttribute('aria-haspopup', empty ? 'false' : 'dialog')
  btn('display').disabled = locked
  const canCancel = busy || !!pendingDrop
  reset.disabled = reading && !canCancel
  reset.hidden = empty
  setIcon(reset, canCancel ? 'close' : 'reset-icon')
  $('resetLabel').textContent = canCancel ? 'Cancel' : done ? 'Reset press' : 'Clear'
  $('receipt').toggleAttribute('disabled', !done)
  parts.box.disabled = !done
  chamber.setLocked(locked || done)
  dial.lock(locked || done)
  refreshLCD(done ? archive!.size : inputSize, done ? 'ZIP size' : 'Input size')
}

function unload() {
  roll.reset()
  worker?.terminate()
  worker = undefined
  cycle?.cancel()
  cycle = undefined
  archive = undefined
  readFraction = 0
}
function load(files: Item[], sample: boolean, animate = true, keepName = false) {
  unload()
  batch = files
  inputSize = totalBytes(batch)
  isSample = sample && batch.length > 0
  if (!keepName || !batch.length) name = isSample ? 'ZipPress Samples' : 'Archive'
  state(batch.length ? 'idle' : 'empty')
  chamber.fill(batch, animate)
  $('announcement').textContent = batch.length
    ? fileCount() + ' loaded. ' + prettySize(inputSize) + '.'
    : 'Press cleared.'
}
function welcome(files: Item[], old: Phase) {
  if (!files.length) {
    state(old)
    toast('No files found. Try a file or a folder with files inside.')
    return
  }
  const append = old === 'idle' && !isSample
  const next = append ? [...batch, ...files] : files
  try {
    validate(next)
    load(next, false, true, append)
  } catch (err) {
    state(old)
    toast((err as Error).message)
  }
}
function browse() {
  if (phase === 'busy' || phase === 'reading') return
  input.click()
}
function save() {
  if (phase !== 'done' || !archive) return
  sound.click()
  download(archive, name + '.zip')
}
function cancelDrop() {
  if (!pendingDrop) return
  const { controller, previous } = pendingDrop
  pendingDrop = undefined
  controller.abort()
  state(previous)
  toast('Loading canceled.')
}
function resetPress() {
  const cancel = phase === 'busy'
  load(batch, isSample, !cancel, true)
  if (cancel) toast('Compression canceled. Files are still loaded.')
}
function fail(message: string) {
  load(batch, isSample, false, true)
  toast(message)
}
function compress() {
  if (phase !== 'idle' || !batch.length) return
  sound.click()
  state('busy')
  $('announcement').textContent = 'Compressing ' + fileCount() + '.'
  const motion = new Cycle(parts, chamber, sound, reduced())
  cycle = motion
  const started = performance.now()
  let lastLCD = 0
  try {
    const task = new Compressor()
    worker = task
    task.onmessage = ({ data }: MessageEvent<Update>) => {
      if (task !== worker) return
      if (data.kind === 'error') return fail(data.message)
      if (data.kind === 'progress') {
        readFraction = Math.min(0.999, data.read / Math.max(1, inputSize))
        if (!archive && performance.now() - started > 400)
          $('statusLabel').textContent = 'Pressing ' + Math.floor(readFraction * 100) + '%'
        return
      }
      archive = data.zip
      readFraction = 1
      $('statusLabel').textContent = 'Pressing'
      const description = receipt(ticket, run + 1, batch.length, inputSize, archive.size)
      $('receipt').setAttribute('aria-label', description + ' Save receipt image.')
      task.terminate()
      worker = undefined
    }
    task.onerror = (e) => {
      if (task === worker) fail(e.message || 'The ZIP worker could not start. Please retry.')
    }
    task.onmessageerror = () => {
      if (task === worker) fail('The ZIP could not be read. Try a smaller batch.')
    }
    task.postMessage({ batch, level: dial.value })
    motion.run(
      dial.value,
      () => readFraction,
      (p) => {
        if (!archive || !p || (performance.now() - lastLCD < 32 && p < 1)) return
        // Only animate once the true archive size is known.
        refreshLCD(Math.round(inputSize + (archive.size - inputSize) * p), p < 1 ? 'Pressing' : 'ZIP size')
        lastLCD = performance.now()
      },
      () => {
        if (!archive || cycle !== motion) return
        run++
        state('done')
        $('announcement').textContent =
          'ZIP ready. ' + prettySize(archive.size) + '. Choose Download to save it.'
        sound.finish()
      },
    )
  } catch (error) {
    fail((error as Error).message || 'Unable to create the archive.')
  }
}

function openTray() {
  if (phase === 'busy' || phase === 'reading' || tray.open) return
  if (!batch.length) return browse()
  archiveName.value = name
  renderTray()
  tray.showModal()
}
function renderTray(visible = 200) {
  const done = phase === 'done'
  $('trayTitle').textContent = done ? 'ZIP details' : isSample ? 'Sample files' : 'File tray'
  $('trayNote').textContent = done
    ? 'Level ' + dial.value + ' · ' + prettySize(inputSize) + ' → ' + prettySize(archive!.size)
    : isSample
      ? 'Try the press with these examples. Adding your own files replaces the samples.'
      : fileCount() + ' · ' + prettySize(inputSize) + ' · Processed on this device.'
  const list = $('fileList')
  const fragment = document.createDocumentFragment()
  const allocated = assignPaths(batch)
  let offset = 0
  const more = () => {
    const stop = Math.min(offset + visible, allocated.length)
    visible = 200
    while (offset < stop) {
      const i = offset++
      const { path, file } = allocated[i]
      const item = document.createElement('div')
      item.className = 'file-item'
      const title = document.createElement('b')
      title.textContent = path
      title.title = path
      const icon = document.createElement('i')
      icon.style.backgroundColor = colors[kind(path).color]
      const size = document.createElement('small')
      size.textContent = prettySize(file.size)
      item.append(icon, title, size)
      if (!done) {
        const del = document.createElement('button')
        del.className = 'remove'
        del.setAttribute('aria-label', 'Remove ' + path)
        del.append($('closeTray').firstElementChild!.cloneNode(true))
        del.onclick = () => {
          sound.tick(1)
          load(
            batch.filter((_, n) => n !== i),
            isSample,
            false,
            true,
          )
          if (!batch.length) tray.close()
          else {
            renderTray(Math.max(200, offset))
            list.querySelectorAll<HTMLButtonElement>('.remove')[Math.min(i, batch.length - 1)]?.focus()
          }
        }
        item.append(del)
      }
      fragment.append(item)
    }
    if (offset < allocated.length) {
      const next = document.createElement('button')
      next.textContent = 'Show more files'
      next.className = 'show-more'
      next.onclick = () => {
        next.remove()
        more()
      }
      fragment.append(next)
    }
    list.append(fragment)
  }
  list.replaceChildren()
  more()
  $('clearBatch').textContent = done ? 'New batch' : 'Clear all'
  $('addMore').innerHTML = done ? 'Repack' : '<svg class="icon"><use href="#plus"/></svg>Add files'
}
function closeTray() {
  name =
    archiveName.value
      .trim()
      .replace(/\.zip$/i, '')
      .replace(/[\x00-\x1f\\/:*?"<>|]/g, '_')
      .replace(/[. ]+$/g, '') || 'Archive'
  tray.close()
  if (phase === 'done') state('done')
}

document.addEventListener('pointerdown', () => sound.unlock(), { capture: true })
document.addEventListener('keydown', (e) => {
  sound.unlock()
  if (tray.open) return
  if (e.key === 'Escape' && phase === 'busy') resetPress()
  if (e.key === 'Escape') {
    cancelDrop()
    app.classList.remove('dropping')
  }
})
generateEvents()
function generateEvents() {
  btn('sound').onclick = () => {
    sound.toggle()
    setIcon(btn('sound'), sound.active ? 'sound-on' : 'sound-off')
    btn('sound').setAttribute('aria-pressed', String(sound.active))
    btn('sound').title = sound.active ? 'Mute sound' : 'Enable sound'
  }
  input.onchange = () => {
    if (input.files?.length && phase !== 'busy' && phase !== 'reading') welcome(toItems(input.files), phase)
    input.value = ''
  }
  btn('pick').onclick = browse
  btn('display').onclick = openTray
  manage.onclick = () => {
    if (phase === 'empty') {
      void loadSamples()
    } else openTray()
  }
  action.onclick = () => {
    if (phase === 'idle') compress()
    else if (phase === 'empty') browse()
    else if (phase === 'done') save()
  }
  reset.onclick = () => {
    sound.tick(2)
    if (pendingDrop) cancelDrop()
    else if (phase === 'busy' || phase === 'done') resetPress()
    else load([], false)
  }
  btn('closeTray').onclick = btn('done').onclick = closeTray
  $('nameForm').onsubmit = (e) => {
    e.preventDefault()
    closeTray()
  }
  btn('clearBatch').onclick = () => {
    tray.close()
    load([], false)
  }
  btn('addMore').onclick = () => {
    closeTray()
    if (phase === 'done') resetPress()
    else browse()
  }
  tray.addEventListener('click', (e) => {
    if (e.target === tray) {
      const r = tray.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeTray()
    }
  })
  let dragDepth = 0
  function leave() {
    app.classList.remove('dropping')
    dragDepth = 0
  }
  window.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    dragDepth++
    if (phase !== 'busy' && phase !== 'reading' && !tray.open) app.classList.add('dropping')
  })
  window.addEventListener('dragover', (e) => {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = phase === 'busy' || phase === 'reading' ? 'none' : 'copy'
  })
  window.addEventListener('dragleave', () => {
    if (--dragDepth <= 0) leave()
  })
  window.addEventListener('dragend', leave)
  window.addEventListener('drop', async (e) => {
    e.preventDefault()
    leave()
    if (!e.dataTransfer || phase === 'busy' || phase === 'reading') return
    if (tray.open) closeTray()
    sound.unlock()
    const old = phase
    const controller = new AbortController()
    pendingDrop = { controller, previous: old }
    state('reading')
    try {
      const items = await readDrop(e.dataTransfer, controller.signal)
      if (controller.signal.aborted) return
      pendingDrop = undefined
      welcome(items, old)
    } catch {
      if (controller.signal.aborted) return
      pendingDrop = undefined
      state(old)
      toast('Some files could not be read. Try adding them separately.')
    }
  })
}

let demo: Item[] | undefined
async function loadSamples() {
  const phaseBeforeLoad = phase
  state('reading')
  try {
    demo ??= await samples()
    load(demo, true, !inThread || phaseBeforeLoad === 'empty')
  } catch {
    load([], false)
    toast('Could not load samples. You can still add your own files.')
  }
}
state('reading')
await Promise.all([templates, document.fonts.load('700 16px Mono'), document.fonts.load('800 18px Inter')])
await loadSamples()
