import { clamp, type Chamber } from './physics'
import type { Parcel } from './parcel'
import type { Sound } from './sound'

const out = (u: number) => 1 - (1 - u) ** 3
const lerp = (a: number, b: number, u: number) => a + (b - a) * u

const fragments = ['#ffc858', '#f9922f', '#f6eecb', '#cda4ff', '#8fc4ff', '#79e7b2']
function puff(c: CanvasRenderingContext2D, elapsed: number) {
  // Small bits of paper and a cold puff escape at the contact line.
  const t = elapsed / 1000
  for (let i = 0; i < 36; i++) {
    const dir = i % 2 === 0 ? -1 : 1
    const dt = t - (i % 4) * 0.024
    if (dt < 0) continue
    const x = 300 + dir * (43 + (i % 5) * 10 + (139 + ((i * 43) % 268)) * dt)
    const y = 308 - dt * (120 + ((i * 13) % 280)) + 519 * dt * dt
    if (y > 316 || x < 30 || x > 570) continue
    c.save()
    c.translate(x, y)
    c.globalAlpha = clamp(1 - dt * 1.5)
    c.fillStyle = fragments[i % fragments.length]
    c.rotate(dir * (dt * 10 + i * 0.63))
    c.fillRect(-2, -1.3, 3 + (i % 5), 1.7 + Math.sin(i * dt))
    c.restore()
  }
  for (let i = 0; i < 16; i++) {
    const dt = t - (i % 7) * 0.022
    if (dt < 0 || dt > 0.87) continue
    const x = 300 + (i % 2 ? 1 : -1) * (59 + dt * (136 + (i % 4) * 52))
    const y = 309 - dt * (124 - (i % 5) * 19)
    const r = 12 + (56 + (i % 3) * 27) * dt
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,244,231,' + 0.14 * clamp(1 - dt * 1.15) + ')')
    g.addColorStop(1, 'rgba(242,241,236,0)')
    c.fillStyle = g
    c.fillRect(x - r, y - r, r * 2, Math.min(r * 2, 314 - y + r))
  }
}

export type CycleParts = {
  head: HTMLElement
  shafts: HTMLElement
  assembly: HTMLElement
  light: HTMLElement
  parcel: Parcel
  box: HTMLButtonElement
  ticket: HTMLElement
  field: HTMLCanvasElement
}

export class Cycle {
  private ui: CycleParts
  private chamber: Chamber
  private sound: Sound
  private anim = 0
  private reduced: boolean
  constructor(ui: CycleParts, chamber: Chamber, sound: Sound, reduced: boolean) {
    this.ui = ui
    this.chamber = chamber
    this.sound = sound
    this.reduced = reduced
  }
  private piston(y: number) {
    this.ui.head.style.transform = 'translateY(' + (y - 96) + 'px)'
    this.ui.shafts.style.height = y - 52 + 'px'
  }
  private reveal(t: number) {
    const { box, ticket } = this.ui
    box.hidden = t < 0
    if (t >= 0) {
      const u = clamp(t / 470)
      this.ui.parcel.pose(-11 * (1 - out(u)))
      const size = 0.12 + 0.88 * out(clamp(t / 205))
      const hop = 21 * 4 * u * (1 - u)
      const settle = t > 470 && t < 645 ? 5 * Math.sin((Math.PI * (t - 470)) / 175) : 0
      const x = (1 - out(u)) * 123
      const shake = Math.sin(2 * u * Math.PI) * 9 * (1 - u)
      const squash = 1 - 0.19 * clamp(1 - Math.abs(t - 470) / 66)
      box.style.transform =
        'translate(' +
        x +
        'px,' +
        (-hop - settle) +
        'px) rotate(' +
        shake +
        'deg) scale(' +
        size / squash +
        ',' +
        size * clamp(t / 178) * squash +
        ')'
    }
    ticket.hidden = t < 234
    if (t >= 234) {
      const elapsed = t - 234
      const feed =
        out(clamp(elapsed / 140)) * 0.27 +
        out(clamp((elapsed - 210) / 151)) * 0.36 +
        out(clamp((elapsed - 490) / 178)) * 0.37
      const vibrate = elapsed < 680 ? Math.sin(elapsed / 6) * 0.46 : 0
      ticket.style.clipPath = feed >= 0.9999 ? '' : 'inset(' + 100 * (1 - feed) + '% -12px -20px -12px)'
      ticket.style.transform = 'translateY(' + (-201 * (1 - feed) + vibrate) + 'px)'
    }
  }
  run(level: number, progress: () => number, readout: (squeeze: number) => void, finish: () => void) {
    const { ui, chamber, sound } = this
    chamber.start()
    ui.box.disabled = true
    const c = ui.field.getContext('2d')!
    const start = performance.now()
    let prev = start
    let compression = 0
    let impact = 0
    let crunched = false,
      vented = false,
      printed = false,
      landed = false
    const duration = 850 + level * 58
    if (!this.reduced) sound.motor((duration + 740) / 1000)
    const frame = (now: number) => {
      const delta = Math.max(now - prev, 0)
      prev = now
      const age = now - start
      const completion = progress()
      if (this.reduced) {
        if (completion === 1) {
          chamber.clear()
          this.reveal(2000)
          ui.box.disabled = false
          finish()
          return
        }
      } else if (!impact) {
        // Motor speed and worker progress independently limit the travel.
        if (age > 860)
          compression = Math.min(
            compression + Math.min(delta, 45) / duration,
            clamp((age - 860) / duration),
            0.48 + 0.52 * completion,
          )
        const approach = clamp((age - 155) / 705)
        const punch = clamp(compression)
        let bottom = lerp(96, 187, approach ** 1.6)
        if (punch > 0) bottom = lerp(187, 295, 1 - (1 - punch) ** 1.34)
        if (age > 860 && !crunched) {
          crunched = true
          sound.crunch()
        }
        const load = punch > 0 && punch < 0.97 ? Math.sin(age * 0.075) * 0.67 * punch : 0
        this.piston(bottom + load)
        chamber.paint(bottom + load)
        ui.light.style.opacity = String(0.16 * approach + 0.48 * punch * punch)
        readout(punch)
        if (compression >= 1) {
          impact = now
          sound.slam()
        }
      } else {
        const elapsed = now - impact
        let bottom = 295
        if (elapsed < 86) {
          bottom += 18 * (elapsed / 86) ** 2
          chamber.paint(bottom)
        } else {
          chamber.clear()
          bottom = 313
          puff(c, elapsed - 86)
        }
        if (elapsed > 275) {
          const u = clamp((elapsed - 275) / 456)
          bottom = 313 - 217 * (1 - (1 - u) ** 2.34)
          if (u === 1) bottom -= Math.sin((elapsed - 731) / 40) * 3.4 * clamp(1 - (elapsed - 731) / 128)
          if (!vented) {
            sound.release()
            vented = true
          }
        }
        this.piston(bottom)
        const shake = elapsed - 72
        const sh = shake > 0 && shake < 275 ? Math.sin(shake * 0.12) * Math.exp(-shake / 70) * 3.7 : 0
        ui.assembly.style.transform = 'translateY(' + sh + 'px)'
        ui.light.style.opacity = String(0.64 * clamp(1 - elapsed / 550))
        const popup = elapsed - 373
        this.reveal(popup)
        if (!printed && popup >= 234) {
          sound.print()
          printed = true
        }
        if (!landed && popup >= 470) {
          sound.tap(0.99)
          landed = true
        }
        if (popup > 950) {
          chamber.clear()
          ui.box.disabled = false
          ui.assembly.style.transform = ''
          this.piston(96)
          finish()
          return
        }
      }
      this.anim = requestAnimationFrame(frame)
    }
    this.anim = requestAnimationFrame(frame)
  }
  cancel() {
    cancelAnimationFrame(this.anim)
    this.sound.stop()
    this.piston(96)
    this.ui.light.style.opacity = '0'
    this.ui.assembly.style.transform = ''
    this.ui.parcel.reset()
    this.reveal(-1)
  }
}
