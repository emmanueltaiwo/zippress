import { clamp } from './physics'
import { dialTicks } from './display'

const min = -125,
  jump = 250 / 8
export class Dial {
  value = 6
  private pointer?: { id: number; x: number; y: number; start: number; angular: boolean; moved: boolean }
  private wheelStep = 0
  private hintTimer = 0
  private blocked = false
  private node: HTMLElement
  private hint: (value?: number, word?: string) => void
  private word = ''
  private detent: (level: number) => void
  constructor(
    wrapper: HTMLElement,
    detent: (level: number) => void,
    hint: (value?: number, word?: string) => void,
  ) {
    this.node = wrapper.querySelector<HTMLElement>('#dial')!
    this.hint = hint
    this.detent = detent
    const ticks = wrapper.querySelector<SVGElement>('#ticks')!
    dialTicks(ticks)
    this.set(this.value, false)
    ticks.addEventListener('click', (e) => {
      const pt = this.offset(e)
      this.set(this.atAngle(pt.x, pt.y))
    })
    const node = this.node
    node.addEventListener('keydown', (e) => {
      if (this.blocked) return
      const keys: Record<string, number> = {
        ArrowUp: this.value + 1,
        ArrowRight: this.value + 1,
        ArrowDown: this.value - 1,
        ArrowLeft: this.value - 1,
        PageUp: this.value + 2,
        PageDown: this.value - 2,
        Home: 1,
        End: 9,
        Enter: 6,
      }
      if (Object.hasOwn(keys, e.key)) {
        e.preventDefault()
        this.set(keys[e.key])
      }
    })
    node.addEventListener(
      'wheel',
      (e) => {
        if (this.blocked || e.ctrlKey) return
        e.preventDefault()
        this.wheelStep += e.deltaMode !== 0 ? e.deltaY * 25 : e.deltaY
        if (Math.abs(this.wheelStep) >= 30) {
          this.set(this.value - Math.sign(this.wheelStep))
          this.wheelStep = 0
        }
      },
      { passive: false },
    )
    node.addEventListener('pointerdown', (e) => {
      if (this.blocked || this.pointer || e.button !== 0) return
      const { x, y } = this.offset(e)
      this.pointer = {
        x,
        y,
        start: this.value,
        id: e.pointerId,
        moved: false,
        angular: Math.hypot(x, y) > 29,
      }
      node.setPointerCapture(e.pointerId)
      this.show()
    })
    node.addEventListener('pointermove', (e) => {
      const p = this.pointer
      if (this.blocked || p?.id !== e.pointerId) return
      const { x, y } = this.offset(e)
      const dx = x - p.x,
        dy = p.y - y
      if (!p.moved && Math.hypot(dx, dy) < 4) return
      p.moved = true
      this.set(
        p.angular ? this.atAngle(x, y) : p.start + Math.round((Math.abs(dx) > Math.abs(dy) ? dx : dy) / 14),
      )
    })
    node.addEventListener('pointerup', (e) => {
      const p = this.pointer
      if (p?.id !== e.pointerId) return
      if (!this.blocked && !p.moved) this.set(p.angular ? this.atAngle(p.x, p.y) : (this.value % 9) + 1)
      this.pointer = undefined
    })
    node.addEventListener('lostpointercapture', () => {
      this.pointer = undefined
      this.show()
    })
    node.addEventListener('focus', () => {
      if (node.matches(':focus-visible')) this.show()
    })
  }
  private offset(e: MouseEvent) {
    const box = this.node.getBoundingClientRect()
    return {
      x: ((e.clientX - box.x) / box.width - 0.5) * 102,
      y: ((e.clientY - box.y) / box.height - 0.5) * 102,
    }
  }
  private atAngle(x: number, y: number) {
    const theta = (Math.atan2(x, -y) * 180) / Math.PI
    if (this.pointer?.moved && Math.abs(theta) > 145) return this.value > 5 ? 9 : 1
    return Math.round((theta - min) / jump) + 1
  }
  private show() {
    if (this.blocked) return
    clearTimeout(this.hintTimer)
    this.hint(this.value, this.word)
    if (!this.pointer) this.hintTimer = window.setTimeout(() => this.hint(), 1200)
  }
  private set(n: number, audible = true) {
    if (this.blocked) return
    const value = clamp(n, 1, 9)
    if (audible && value !== this.value) this.detent(value)
    this.value = value
    const word =
      value === 1 ? 'Fastest' : value <= 3 ? 'Fast' : value <= 6 ? 'Balanced' : value < 9 ? 'High' : 'Maximum'
    this.word = word
    this.node.setAttribute('aria-valuenow', String(value))
    this.node.setAttribute('aria-valuetext', word + ' · ' + value)
    this.node.style.setProperty('--angle', min + jump * (value - 1) + 'deg')
    if (audible) this.show()
  }
  lock(disabled: boolean) {
    this.blocked = disabled
    this.node.setAttribute('aria-disabled', String(disabled))
    this.node.tabIndex = disabled ? -1 : 0
    this.node.parentElement!.classList.toggle('locked', disabled)
    clearTimeout(this.hintTimer)
    if (disabled) this.pointer = undefined
  }
}
