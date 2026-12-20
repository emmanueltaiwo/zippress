import front from './assets/parcel.webp'
import views from './assets/turn.webp'

// Forty-eight orthographic views share the same pivot as the full-resolution face.
// The two detents are the ZIP label and the maker's stamp on the reverse.
const frames = 48
const wrap = (frame: number) => ((Math.round(frame) % frames) + frames) % frames
type Drag = { id: number; x: number; origin: number; speed: number; time: number }

export class Parcel {
  private ctx: CanvasRenderingContext2D
  private atlas = new Image()
  private face = new Image()
  private angle = 0
  private drawn = -1
  private animation = 0
  private drag?: Drag
  private moved = false
  private button: HTMLButtonElement
  private reduced: () => boolean
  constructor(
    button: HTMLButtonElement,
    save: () => void,
    reduced: () => boolean,
    turn: (speed: number) => void,
  ) {
    this.button = button
    this.reduced = reduced
    this.ctx = button.querySelector('canvas')!.getContext('2d')!
    this.face.onload = this.atlas.onload = () => {
      this.drawn = -1
      this.pose(this.angle)
    }
    this.face.src = front
    this.atlas.src = views
    button.addEventListener('pointerdown', (e) => {
      if (button.disabled || this.drag || e.button !== 0) return
      cancelAnimationFrame(this.animation)
      this.drag = { id: e.pointerId, x: e.clientX, origin: this.angle, speed: 0, time: performance.now() }
      this.moved = false
      button.setPointerCapture(e.pointerId)
    })
    button.addEventListener('pointermove', (e) => {
      const d = this.drag
      if (!d || e.pointerId !== d.id) return
      const dx = e.clientX - d.x
      if (!this.moved && Math.abs(dx) < 4) return
      this.moved = true
      const next = d.origin + (dx / button.getBoundingClientRect().width) * 36
      const now = performance.now()
      d.speed = d.speed * 0.45 + (0.55 * (next - this.angle)) / Math.max(8, now - d.time)
      d.time = now
      turn(d.speed)
      this.pose(next)
    })
    button.addEventListener('lostpointercapture', () => {
      const d = this.drag
      this.drag = undefined
      if (!d || !this.moved || button.disabled) return
      const momentum = Math.max(
        -10,
        Math.min(10, d.speed * 110 * Math.exp((d.time - performance.now()) / 89)),
      )
      this.settle(Math.round((this.angle + momentum) / 24) * 24)
    })
    button.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        turn(0.075)
        this.settle((Math.round(this.angle / 24) + (e.key === 'ArrowRight' ? 1 : -1)) * 24)
      }
    })
    button.onclick = (e) => {
      if (!this.moved || e.detail === 0) save()
      this.moved = false
    }
  }
  pose(angle: number) {
    this.angle = angle
    const frame = wrap(angle)
    if (frame === this.drawn) return
    const ctx = this.ctx
    ctx.clearRect(0, 0, 408, 352)
    if ((frame === 0 || !this.atlas.naturalWidth) && this.face.naturalWidth) {
      ctx.drawImage(this.face, 0, 0, 408, 352)
    } else if (this.atlas.naturalWidth) {
      ctx.drawImage(this.atlas, (frame % 8) * 408, Math.floor(frame / 8) * 352, 408, 352, 0, 0, 408, 352)
    }
    this.drawn = frame
    this.button.dataset.face = frame >= 17 && frame <= 32 ? 'back' : 'front'
  }
  private settle(to: number) {
    cancelAnimationFrame(this.animation)
    if (this.reduced()) {
      this.pose(to)
      return
    }
    const from = this.angle
    const start = performance.now()
    const duration = 160 + Math.abs(to - from) * 14
    const glide = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      this.pose(to + (from - to) * (1 - t) ** 2)
      if (t < 1) this.animation = requestAnimationFrame(glide)
    }
    this.animation = requestAnimationFrame(glide)
  }
  reset() {
    cancelAnimationFrame(this.animation)
    this.drag = undefined
    this.moved = false
    this.pose(0)
  }
}
