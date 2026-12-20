import { prettySize } from './archive'
import { download } from './files'

function savings(input: number, output: number) {
  if (input === 0) return ['Overhead', prettySize(output)]
  if (input === output) return ['Saved', '0%']
  const pct = (Math.abs(input - output) * 100) / input
  const value = pct < 0.1 ? '<0.1' : pct > 99.94 && output < input ? '>99.9' : Number(pct.toFixed(1))
  if (pct > 9999) return ['Overhead', prettySize(output - input)]
  return [input > output ? 'Saved' : 'Larger', value + '%']
}

export function receipt(
  canvas: HTMLCanvasElement,
  batch: number,
  files: number,
  input: number,
  output: number,
) {
  const c = canvas.getContext('2d')!
  c.setTransform(4, 0, 0, 4, 0, 0)
  c.clearRect(0, 0, 220, 201)
  c.save()
  const paper = c.createLinearGradient(0, 0, 220, 30)
  paper.addColorStop(0, '#e3e1d4')
  paper.addColorStop(0.22, '#fffef5')
  paper.addColorStop(0.65, '#fcfbf4')
  paper.addColorStop(0.96, '#eae9dc')
  paper.addColorStop(1, '#fbf9f1')
  c.fillStyle = paper
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(220, 0)
  for (let i = 0; i < 55; i++) c.lineTo(220 - 4 * i, 200 - (i % 2) * 4)
  c.lineTo(0, 197)
  c.closePath()
  c.fill()
  c.clip()
  const ink = '#272623'
  function row(name: string, value: string, y: number, sz = 15, tone = ink) {
    c.font = '700 ' + sz + 'px Mono, monospace'
    c.fillStyle = tone
    c.textAlign = 'left'
    c.fillText(name.toUpperCase(), 16, y, 122)
    c.textAlign = 'right'
    c.fillText(value, 204, y, 110)
  }
  const id = String(batch).padStart(3, '0')
  const [kind, value] = savings(input, output)
  row('ZIP RECEIPT', '#' + id, 36, 16)
  row('Files', String(files).padStart(2, '0'), 68)
  row('Input', prettySize(input), 90)
  row('ZIP size', prettySize(output), 112)
  row(kind, value, 148, 19, output >= input ? ink : '#226046')
  c.setLineDash([4, 3])
  c.beginPath()
  for (const y of [46, 122]) {
    c.moveTo(16, y)
    c.lineTo(204, y)
  }
  c.strokeStyle = '#25261f9c'
  c.lineWidth = 1.25
  c.stroke()
  c.fillStyle = ink
  let seed = output + batch
  for (let x = 16; x < 203; ) {
    seed = (seed * 16807) % 2147483647
    const width = 0.8 + (seed % 6) * 0.54
    c.fillRect(x, 162, width, 19)
    x += width + 1 + (seed % 3) * 0.46
  }
  c.restore()
  return (
    files +
    (files === 1 ? ' file. ' : ' files. ') +
    prettySize(input) +
    ' to ' +
    prettySize(output) +
    '. ' +
    kind +
    ' ' +
    value +
    '.'
  )
}

export function saveReceipt(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((blob) => {
    if (blob) download(blob, name + '-receipt.png')
  })
}

// The slip can be pulled off like thermal paper. An animated reprint keeps the
// result visible, and the saved PNG is always the original flat canvas.
export class PaperRoll {
  private drag?: { id: number; y: number; x: number; scale: number; side: number; travel: number }
  private dragged = false
  private motion?: Animation
  private timer = 0
  private button: HTMLButtonElement
  private rip: () => void
  private print: () => void
  private save: () => void
  private reduced: () => boolean

  constructor(
    button: HTMLButtonElement,
    save: () => void,
    rip: () => void,
    print: () => void,
    reduced: () => boolean,
  ) {
    this.button = button
    this.save = save
    this.rip = rip
    this.print = print
    this.reduced = reduced
    button.onpointerdown = (e) => {
      if (e.button !== 0 || this.drag || this.motion || button.disabled) return
      const r = button.getBoundingClientRect()
      const side = (e.clientX - r.left) / r.width < 0.5 ? -1 : 1
      this.dragged = false
      this.drag = { id: e.pointerId, y: e.clientY, x: e.clientX, scale: 220 / r.width, side, travel: 0 }
      button.setPointerCapture(e.pointerId)
    }
    button.onpointermove = (e) => {
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      const dx = (e.clientX - d.x) * d.scale,
        dy = (e.clientY - d.y) * d.scale
      if (!this.dragged && Math.hypot(dx, dy) < 5) return
      this.dragged = true
      d.travel = Math.max(0, dy)
      if (this.reduced()) return
      const pull = Math.min(1, d.travel / 46)
      const tilt = pull * d.side * 6 - Math.max(-2, Math.min(2, dx / 32))
      button.style.transition = 'none'
      button.style.transform =
        'translate(' +
        Math.max(-12, Math.min(12, dx * 0.2)) +
        'px,' +
        pull * 16 +
        'px) rotate(' +
        tilt +
        'deg) scaleY(' +
        (1 + pull * 0.026) +
        ')'
    }
    button.onpointerup = (e) => {
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      this.drag = undefined
      if (d.travel >= 32) this.tear(d.side)
      else this.relax()
    }
    button.onlostpointercapture = () => {
      if (this.drag) {
        this.drag = undefined
        this.relax()
      }
    }
    button.onclick = (e) => {
      if (!this.motion && (e.detail === 0 || !this.dragged)) this.tear(1)
      this.dragged = false
    }
  }
  private relax() {
    this.button.style.transition = ''
    this.button.style.transform = ''
  }
  private tear(side: number) {
    const el = this.button
    if (el.disabled) return
    this.save()
    this.rip()
    if (this.reduced()) {
      this.relax()
      return
    }
    const start = getComputedStyle(el).transform
    this.relax()
    el.setAttribute('aria-busy', 'true')
    // The entire sheet slips down past the floor. The next copy emerges in
    // three short advances from under the horizontal bar.
    this.motion = el.animate(
      [
        { offset: 0, transform: start, easing: 'cubic-bezier(.29,0,.8,.54)' },
        {
          offset: 0.27,
          transform: 'translate(' + side * 30 + 'px,278px) rotate(' + side * 19 + 'deg)',
          opacity: 1,
        },
        { offset: 0.28, transform: 'translateY(278px)', opacity: 0 },
        { offset: 0.33, transform: 'translateY(-205px)', opacity: 0 },
        { offset: 0.34, transform: 'translateY(-205px)', opacity: 1, easing: 'ease-out' },
        { offset: 0.48, transform: 'translateY(-138px)' },
        { offset: 0.54, transform: 'translateY(-138px)', easing: 'ease-out' },
        { offset: 0.69, transform: 'translateY(-76px)' },
        { offset: 0.82, transform: 'translateY(-76px)', easing: 'ease-out' },
        { offset: 1, transform: 'translateY(0)' },
      ],
      { duration: 1030 },
    )
    this.timer = window.setTimeout(() => this.print(), 350)
    this.motion.onfinish = () => this.reset()
  }
  reset() {
    this.drag = undefined
    this.dragged = false
    this.motion?.cancel()
    this.motion = undefined
    clearTimeout(this.timer)
    this.button.removeAttribute('aria-busy')
    this.relax()
  }
}
