import Matter from 'matter-js'
import type { Item } from './archive'
import { card } from './cards'

const { Bodies, Body, Engine, Composite, Constraint, Query } = Matter
const floor = 314
const rest = 96
const step = 1000 / 120
const maxCards = 14

export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x))
const mix = (a: number, b: number, factor: number) => a + (b - a) * factor
const smooth = (t: number) => t * t * (3 - 2 * t)
const easeIn = (n: number) => smooth(clamp(n))
type Piece = {
  body: Matter.Body
  path: string
  sprite: HTMLCanvasElement
  tint: string
  w: number
  h: number
  target: number
  angle: number
  delay: number
  bounced: boolean
}
type Sound = (strength: number) => void

export class Chamber {
  private engine = Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8 })
  private pieces: Piece[] = []
  private field: HTMLCanvasElement
  private c: CanvasRenderingContext2D
  private gesture?: {
    joint: Matter.Constraint
    pointer: number
    piece: Piece
    offset: Matter.Vector
    last: Matter.Vector
  }
  private mode: 'loading' | 'still' | 'free' | 'pressing' = 'still'
  private animation = 0
  private last = 0
  private partialTime = 0
  private releasedAt = 0
  private impact: Sound
  private reduced: () => boolean
  private hint: HTMLElement
  private lookTimer = 0
  private open: () => void
  private dragged = false
  private onEmptyClick: () => void
  private prompt: HTMLElement
  private readOnly = false

  constructor(
    canvas: HTMLCanvasElement,
    hint: HTMLElement,
    impact: Sound,
    reduced: () => boolean,
    open: () => void,
    onEmptyClick: () => void,
  ) {
    this.field = canvas
    this.hint = hint
    this.prompt = document.getElementById('pick')!
    this.c = canvas.getContext('2d')!
    this.c.setTransform(2, 0, 0, 2, 0, 0)
    this.impact = impact
    this.reduced = reduced
    this.open = open
    this.onEmptyClick = onEmptyClick
    this.engine.gravity.y = 1.72
    Composite.add(this.engine.world, [
      Bodies.rectangle(300, floor + 25, 700, 50, { isStatic: true }),
      Bodies.rectangle(300, rest - 25, 700, 50, { isStatic: true }),
      Bodies.rectangle(3, 170, 50, 360, { isStatic: true }),
      Bodies.rectangle(597, 170, 50, 360, { isStatic: true }),
    ])
    Matter.Events.on(this.engine, 'collisionStart', (e) => {
      if (this.mode !== 'free') return
      const strongest = Math.max(
        ...e.pairs.map((pair) =>
          Matter.Vector.magnitude(Matter.Vector.sub(pair.bodyA.velocity, pair.bodyB.velocity)),
        ),
      )
      if (strongest > 2.4) this.impact(clamp(strongest / 11, 0.16))
    })
    canvas.addEventListener('pointerdown', (e) => this.down(e))
    canvas.addEventListener('pointermove', (e) => this.move(e))
    canvas.addEventListener('pointerleave', () => this.hideHint())
    canvas.addEventListener('pointerup', (e) => this.up(e))
    canvas.addEventListener('lostpointercapture', () => this.release())
  }

  setLocked(value: boolean) {
    this.readOnly = value
    if (value) this.release()
    this.field.style.cursor = value ? 'default' : 'pointer'
    this.hideHint()
  }
  fill(batch: Item[], animate = true) {
    this.release()
    cancelAnimationFrame(this.animation)
    Composite.clear(this.engine.world, true)
    Engine.clear(this.engine)
    const n = Math.min(maxCards, batch.length)
    const cols = n < 8 ? n : Math.ceil(n / 2)
    const width = n < 8 ? Math.min(n === 1 ? 97 : 90, 495 / n) : 61
    const height = (width * 106) / 86
    const gap = Math.min(width + 13, 515 / Math.max(1, cols))
    const start = performance.now()
    const willDrop = animate && !this.reduced()
    const angles = [-0.197, 0.087, -0.094, 0.16, -0.1, 0.12, -0.17]
    this.pieces = batch.slice(0, n).map(({ path }, i) => {
      const extra = i === maxCards - 1 && batch.length > maxCards ? batch.length - i : 0
      const { canvas, tint } = card(path, extra)
      const row = i < cols ? 0 : 1
      const count = row ? n - cols : cols
      const x = 300 + ((i % cols) - (count - 1) / 2) * gap
      const angle = angles[i % angles.length] * (n === 1 ? -0.42 : n < 8 ? 1 : 0.39)
      const y =
        floor - (height * Math.cos(angle) + width * Math.abs(Math.sin(angle))) / 2 + 3 - row * (height + 1.5)
      const body = Bodies.rectangle(x, y, width - 2, height - 2, {
        angle,
        restitution: 0.31,
        friction: 0.48,
        frictionAir: 0.016,
        chamfer: { radius: 6 },
        sleepThreshold: 45,
      })
      Composite.add(this.engine.world, body)
      return {
        body,
        sprite: canvas,
        path: extra ? extra + ' more files' : path,
        tint,
        w: width,
        h: height,
        angle,
        target: y,
        delay: start + i * Math.min(76, 420 / n),
        bounced: !willDrop,
      }
    })
    this.prompt.style.left = ''
    this.prompt.style.top = ''
    this.prompt.classList.remove('compact', 'stashed')
    this.prompt.classList.toggle('two-rows', n > 7)
    this.mode = willDrop && n ? 'loading' : 'still'
    this.prompt.classList.toggle('stashed', this.mode === 'loading')
    if (this.mode === 'loading') this.enter(start)
    else this.paint()
  }
  private enter = (now: number) => {
    let complete = true
    for (const p of this.pieces) {
      const age = now - p.delay
      const t = clamp(age / 330)
      if (age < 680) complete = false
      const after = age - 330
      // Free fall followed by two short, dissipating bounces.
      let height = 0
      if (after > 0 && after < 190) height = 14 * 4 * (after / 190) * (1 - after / 190)
      if (after >= 190 && after < 286) height = 3 * 4 * ((after - 190) / 96) * (1 - (after - 190) / 96)
      if (!p.bounced && age >= 330) {
        this.impact(0.62)
        p.bounced = true
      }
      const y = mix(10, p.target, t * t) - height
      Body.setPosition(p.body, { x: p.body.position.x, y })
      const wobble = after >= 0 ? 0.15 * Math.sin(after * 0.035) * Math.exp(-after * 0.013) : 0
      Body.setAngle(p.body, p.angle * (2 - t) + wobble)
    }
    this.paint()
    if (complete) {
      this.mode = 'still'
      this.prompt.classList.remove('stashed')
    } else this.animation = requestAnimationFrame(this.enter)
  }

  private point(e: PointerEvent) {
    const r = this.field.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * 600) / r.width, y: ((e.clientY - r.top) * 330) / r.height }
  }
  private at(pt: Matter.Vector) {
    const hits = Query.point(
      this.pieces.map((p) => p.body),
      pt,
    )
    return this.pieces.find((p) => p.body === hits.at(-1))
  }
  private down(e: PointerEvent) {
    if (this.readOnly || e.button !== 0 || this.gesture || this.mode === 'pressing') return
    const point = this.point(e),
      piece = this.at(point)
    if (!piece) {
      this.onEmptyClick()
      return
    }
    if (this.reduced() || this.mode === 'loading') {
      this.open()
      return
    }
    this.hideHint()
    this.field.setPointerCapture(e.pointerId)
    const offset = Matter.Vector.sub(point, piece.body.position)
    const options = {
      bodyB: piece.body,
      pointB: offset,
      pointA: point,
      length: 0,
      stiffness: 0.14,
      damping: 0.18,
      angularStiffness: 0.84,
    }
    const joint = Constraint.create(options)
    this.gesture = { joint, piece, pointer: e.pointerId, offset, last: point }
    this.dragged = false
  }
  private move(e: PointerEvent) {
    if (this.readOnly) return
    const pt = this.point(e)
    const g = this.gesture
    if (g) {
      if (g.pointer !== e.pointerId) return
      if (!this.dragged && Matter.Vector.magnitude(Matter.Vector.sub(pt, g.last)) < 4) return
      if (!this.dragged) {
        this.dragged = true
        this.prompt.classList.add('stashed')
        Matter.Sleeping.set(g.piece.body, false)
        Composite.add(this.engine.world, g.joint)
        this.field.style.cursor = 'grabbing'
        this.animate()
      }
      const radius = Math.min(g.piece.w, g.piece.h) * 0.48
      g.joint.pointA = {
        x: clamp(pt.x, 28 + radius, 572 - radius),
        y: clamp(pt.y, rest + radius, floor - radius),
      }
      g.last = pt
    } else {
      const piece = this.at(pt)
      this.field.style.cursor = piece ? 'grab' : 'pointer'
      if (e.pointerType === 'mouse' && piece && this.mode !== 'loading') {
        if (this.hint.textContent !== piece.path) {
          this.hideHint()
          this.hint.textContent = piece.path
          this.lookTimer = window.setTimeout(() => {
            this.hint.hidden = false
            this.hint.style.left =
              clamp(piece.body.position.x - this.hint.offsetWidth / 2, 15, 585 - this.hint.offsetWidth) + 'px'
            this.hint.style.top = clamp(piece.body.position.y - piece.h * 0.5 - 41, 99, 258) + 'px'
          }, 340)
        }
      } else this.hideHint()
    }
  }
  private hideHint() {
    clearTimeout(this.lookTimer)
    this.hint.hidden = true
    this.hint.textContent = ''
  }
  private up(e: PointerEvent) {
    if (this.gesture?.pointer !== e.pointerId) return
    this.release()
    if (!this.dragged) this.open()
  }
  private release() {
    const g = this.gesture
    if (!g) return
    this.gesture = undefined
    this.releasedAt = performance.now()
    if (this.dragged) Composite.remove(this.engine.world, g.joint)
    if (this.field.hasPointerCapture(g.pointer)) this.field.releasePointerCapture(g.pointer)
    this.field.style.cursor = 'pointer'
  }

  private animate() {
    cancelAnimationFrame(this.animation)
    this.last = performance.now()
    this.partialTime = 0
    this.mode = 'free'
    this.animation = requestAnimationFrame(this.simulate)
  }
  private simulate = (now: number) => {
    this.partialTime += Math.min(64, now - this.last)
    this.last = now
    while (this.partialTime >= step) {
      for (const p of this.pieces) {
        const b = p.body
        if (b.speed > 19) Body.setSpeed(b, 19)
        if (b.angularSpeed > 0.36) Body.setAngularSpeed(b, 0.36)
      }
      Engine.update(this.engine, step)
      this.partialTime -= step
    }
    this.paint()
    const settled = this.pieces.every(
      ({ body }) => body.isSleeping || (body.speed < 0.28 && body.angularSpeed < 0.02),
    )
    // Pinched stacks can jitter forever below a pixel. Stop the renderer once
    // they look still, and let the next pointer gesture wake the engine again.
    const age = now - this.releasedAt
    if (!this.gesture && ((age > 420 && settled) || age > 1360)) {
      this.mode = 'still'
      for (const p of this.pieces) Matter.Sleeping.set(p.body, true)
      this.positionPrompt()
    } else this.animation = requestAnimationFrame(this.simulate)
  }
  private positionPrompt() {
    // Find free space after a throw, so a stack never hides the file picker.
    const ranges = this.pieces.map(({ body }) => body.bounds).filter((b) => b.min.y < 165)
    const free = [{ left: 38, right: 562 }]
    for (const r of ranges) {
      for (let i = free.length - 1; i >= 0; i--) {
        const gap = free[i]
        if (r.min.x > gap.right || r.max.x < gap.left) continue
        free.splice(i, 1)
        if (gap.left < r.min.x) free.push({ left: gap.left, right: r.min.x })
        if (gap.right > r.max.x) free.push({ left: r.max.x, right: gap.right })
      }
    }
    const space = free.sort((a, b) => b.right - b.left - (a.right - a.left))[0]
    const w = space ? space.right - space.left : 0
    const small = w < 258
    this.prompt.classList.toggle('compact', small)
    this.prompt.classList.remove('stashed')
    const padding = small ? 26 : 129
    const mid = w < 52 ? 300 : clamp(300, space.left + padding, space.right - padding)
    this.prompt.style.left = mid + 'px'
    this.prompt.style.top = (w < 52 ? 24 : 135) + 'px'
  }
  start() {
    this.setLocked(true)
    cancelAnimationFrame(this.animation)
    if (this.mode === 'loading') {
      for (const p of this.pieces) {
        Body.setPosition(p.body, { x: p.body.position.x, y: p.target })
        Body.setAngle(p.body, p.angle)
      }
    }
    this.mode = 'pressing'
  }
  paint(bottom = rest) {
    const c = this.c
    c.clearRect(0, 0, 600, 330)
    if (!this.pieces.length) return
    c.save()
    c.beginPath()
    c.rect(26, bottom - 4, 548, floor - bottom + 5)
    c.clip()
    const topmost = Math.min(...this.pieces.map((p) => p.body.bounds.min.y))
    for (const [i, p] of this.pieces.entries()) this.paintOne(p, i, bottom, topmost)
    c.restore()
  }
  private paintOne(p: Piece, i: number, bottom: number, topmost: number) {
    const c = this.c,
      { angle, position } = p.body
    const h0 = Math.abs(Math.cos(angle)) * p.h + Math.abs(Math.sin(angle)) * p.w
    const top = position.y - h0 / 2
    const base = Math.min(floor, position.y + h0 / 2)
    // Once the tallest file touches the ram the entire pile takes the load.
    // Map each vertical band into the remaining gap to keep both rows visible.
    const pressure = bottom <= rest ? 0 : clamp((bottom - 5 - topmost) / Math.max(1, floor - topmost))
    const squeeze = smooth(clamp((bottom - 244) / 53))
    const endHeight = Math.max(1, floor - bottom + 4) / this.pieces.length
    const stackBase = floor - endHeight * i
    const y1 = mix(mix(top, floor, pressure), stackBase - endHeight, squeeze)
    const y2 = mix(mix(base, floor, pressure), stackBase, squeeze)
    const x = mix(position.x, 300 + (i % 2 ? 1 : -1) * 2, squeeze)
    const w = mix(p.w * (1 + pressure * 0.31), 155, squeeze)
    const h = Math.max(1, y2 - y1)
    const a = mix(angle, Math.round(angle / Math.PI) * Math.PI, Math.max(squeeze, smooth(pressure)))
    const full = Math.abs(Math.cos(a)) * p.h + Math.abs(Math.sin(a)) * w
    const clearance = Math.max(0, floor - y2)
    c.save()
    c.fillStyle = 'rgba(0,0,0,' + 0.64 * Math.exp(-clearance / 58) + ')'
    c.filter = 'blur(4px)'
    c.beginPath()
    c.ellipse(x + 3, floor - 2, w * 0.56, 4, 0, 0, Math.PI * 2)
    c.fill()
    c.filter = 'none'
    c.translate(x, (y1 + y2) * 0.5)
    c.scale(1, h / full)
    c.rotate(a)
    c.shadowColor = '#0009'
    c.shadowBlur = 15
    c.shadowOffsetY = 6
    c.shadowOffsetX = 5
    c.drawImage(p.sprite, -w / 2, -p.h / 2, w, p.h)
    c.shadowColor = 'transparent'
    if (pressure > 0 && h > 4) {
      // The paper buckles along alternating folds as load increases.
      const folds = 6
      c.globalAlpha = easeIn(pressure * 1.42)
      for (let j = 0; j < folds; j++) {
        const ht = (p.h - 8) / folds
        const y = -p.h / 2 + 4 + j * ht
        const d = pressure * 4 * (j % 2 === 0 ? 1 : -1)
        const width = w + Math.abs(d * 2) - 2
        const scale = p.sprite.height / p.h
        c.drawImage(
          p.sprite,
          0,
          (j * ht + 4) * scale,
          p.sprite.width,
          ht * scale,
          -width / 2 + d,
          y,
          width,
          ht + 0.5,
        )
        const shade = c.createLinearGradient(0, y, 0, y + ht)
        shade.addColorStop(0, j % 2 ? '#0009' : '#fff6')
        shade.addColorStop(1, j % 2 ? '#fff4' : '#0009')
        c.fillStyle = shade
        c.fillRect(-width / 2 + d + 1, y, width - 2, ht)
      }
    }
    if (squeeze > 0.63) {
      c.fillStyle = p.tint
      c.globalAlpha = clamp((squeeze - 0.63) / 0.36)
      c.fillRect(-w / 2, -p.h / 2, w, p.h)
    }
    c.restore()
  }
  clear() {
    this.c.clearRect(0, 0, 600, 330)
  }
}
