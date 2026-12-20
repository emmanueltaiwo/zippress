// Every sound comes from the same little bank of oscillators and filtered noise.
// Creating the AudioContext on a user gesture keeps loading silent.
export class Sound {
  private ctx?: AudioContext
  private output?: GainNode
  private buffer?: AudioBuffer
  private lastTap = -1
  private lastTurn = -1
  private cycle?: GainNode
  private toBus?: GainNode
  active = true

  unlock() {
    if (!this.active) return
    try {
      if (!this.ctx) {
        const ctx = new AudioContext()
        this.ctx = ctx
        this.output = ctx.createGain()
        this.output.gain.value = 0.52
        const limiter = ctx.createDynamicsCompressor()
        limiter.threshold.value = -8
        limiter.ratio.value = 6
        this.output.connect(limiter).connect(ctx.destination)
        this.toBus = this.output
        const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
        const data = buffer.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1
        this.buffer = buffer
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    } catch {
      /* The press also works when Web Audio is unavailable. */
    }
  }
  toggle() {
    this.active = !this.active
    this.unlock()
    if (this.ctx && this.output)
      this.output.gain.setTargetAtTime(this.active ? 0.52 : 0, this.ctx.currentTime, 0.005)
    if (this.active) this.tick(5)
  }
  private tone(
    hz: number,
    to: number,
    volume: number,
    length: number,
    offset = 0,
    type: OscillatorType = 'sine',
    sustain = 0.02,
  ) {
    const c = this.ctx
    if (!c || !this.active) return
    const start = c.currentTime + offset
    const o = c.createOscillator()
    const amp = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(hz, start)
    o.frequency.exponentialRampToValueAtTime(to, start + length * 0.78)
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.linearRampToValueAtTime(volume, start + Math.min(0.006, length / 9))
    amp.gain.setValueAtTime(volume, start + Math.max(0.008, length * sustain))
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length)
    o.connect(amp).connect(this.toBus!)
    o.start(start)
    o.stop(start + length + 0.002)
  }
  private noise(
    hz: number,
    to: number,
    q: number,
    volume: number,
    length: number,
    offset = 0,
    sustain = 0.03,
  ) {
    const c = this.ctx
    if (!c || !this.active) return
    const start = c.currentTime + offset
    const src = c.createBufferSource()
    src.buffer = this.buffer!
    const f = c.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = q
    f.frequency.setValueAtTime(hz, start)
    f.frequency.exponentialRampToValueAtTime(to, start + length)
    const amp = c.createGain()
    amp.gain.setValueAtTime(0, start)
    amp.gain.linearRampToValueAtTime(volume, start + 0.003)
    amp.gain.setValueAtTime(volume, start + Math.max(0.005, length * sustain))
    amp.gain.exponentialRampToValueAtTime(0.0001, start + length)
    src.connect(f).connect(amp).connect(this.toBus!)
    src.start(start, Math.random() * 0.25)
    src.stop(start + length)
  }
  tick(level: number) {
    this.noise(2750 + level * 104, 1100, 0.88, 0.29, 0.04)
    this.tone(780 + level * 35, 460 + level * 31, 0.087, 0.041)
    this.tone(340, 160, 0.14, 0.044, 0.004)
  }
  click() {
    this.noise(1450, 680, 0.85, 0.43, 0.084)
    this.tone(260, 68, 0.32, 0.115)
    this.noise(2600, 1800, 0.85, 0.2, 0.05, 0.076)
    this.tone(440, 157, 0.105, 0.072, 0.078)
  }
  tap(amount: number) {
    if (!this.ctx || this.ctx.currentTime - this.lastTap < 0.046) return
    this.lastTap = this.ctx.currentTime
    this.tone(335 + 90 * Math.random(), 124, 0.31 * amount, 0.14)
    this.noise(1200, 430, 0.5, 0.49 * amount, 0.117)
    this.noise(4300, 2420, 0.39, 0.12 * amount, 0.082, 0.019)
  }
  motor(duration: number) {
    if (!this.ctx) return
    this.cycle = this.ctx.createGain()
    this.cycle.connect(this.output!)
    this.toBus = this.cycle
    this.noise(1850, 3300, 2, 0.14, 0.35, 0.14, 0.24)
    this.noise(570, 200, 1, 0.15, duration, 0.12, 0.78)
    this.tone(64, 105, 0.13, duration, 0.17, 'triangle', 0.82)
    this.tone(178, 320, 0.035, duration, 0.17, 'sine', 0.8)
    this.tone(350, 550, 0.012, duration, 0.19, 'sine', 0.8)
    const n = Math.floor(duration * 18)
    for (let i = 0; i < n; i++) this.noise(470 + i * 7, 230, 1.7, 0.085, 0.08, 0.15 + i / 18)
  }
  crunch() {
    this.noise(870, 205, 0.6, 0.47, 0.214)
    for (let i = 0; i < 13; i++) {
      this.noise(2200 + Math.random() * 1150, 680, 1, 0.094, 0.058, i * 0.05)
      this.tone(180 - i * 6, 47, 0.065, 0.131, i * 0.045, 'triangle')
    }
  }
  stop() {
    if (this.ctx && this.cycle) {
      this.cycle.gain.setTargetAtTime(0, this.ctx.currentTime, 0.018)
      this.toBus = this.output
      this.cycle = undefined
    }
  }
  slam() {
    this.tone(137, 38, 0.76, 0.41)
    this.tone(492, 66, 0.24, 0.23, 0.009, 'triangle')
    this.noise(1680, 640, 0.7, 0.56, 0.15)
    this.noise(500, 135, 0.45, 0.53, 0.38)
    this.tone(730, 530, 0.054, 0.19, 0.026)
    this.noise(1850, 5900, 0.99, 0.185, 0.56, 0.13, 0.11)
  }
  release() {
    this.noise(3500, 1160, 1.1, 0.205, 0.49, 0, 0.2)
    this.tone(231, 57, 0.14, 0.54, 0, 'triangle', 0.54)
    this.noise(970, 390, 0.8, 0.28, 0.16, 0.42)
    this.tone(320, 105, 0.21, 0.14, 0.422)
  }
  turn(speed: number) {
    if (!this.ctx || this.ctx.currentTime - this.lastTurn < 0.042) return
    this.lastTurn = this.ctx.currentTime
    // Short overlapping bursts of cardboard friction track the hand.
    const s = Math.min(1, Math.abs(speed) * 12)
    this.noise(720 + s * 430, 340, 0.6, 0.06 + 0.11 * s, 0.12, 0, 0.32)
    this.noise(2500 + s * 400, 1820, 1.5, 0.032 + 0.05 * s, 0.071, 0.008, 0.2)
    this.tone(151 + s * 23, 88, 0.024 * s, 0.069)
  }
  rip() {
    this.noise(2640, 720, 0.72, 0.29, 0.183, 0, 0.56)
    for (let i = 0; i < 12; i++) this.noise(600 + i * 164, 630, 1, 0.28, 0.036, i * 0.013)
    this.noise(1220, 540, 0.5, 0.16, 0.16, 0.115)
  }
  print() {
    for (let j = 0; j < 3; j++) {
      const t = [0, 0.21, 0.49][j]
      this.noise(1950, 1600, 1.6, 0.12, 0.19, t, 0.5)
      this.tone(624, 608, 0.035, 0.148, t, 'triangle', 0.84)
      for (let i = 0; i < 9; i++) this.noise(800, 450, 1.5, 0.12, 0.034, t + i * 0.016)
    }
  }
  finish() {
    this.tone(784, 784, 0.106, 0.33)
    this.tone(1568, 1568, 0.016, 0.27)
    this.tone(1175, 1175, 0.093, 0.57, 0.115)
    this.tone(2350, 2350, 0.017, 0.38, 0.115)
  }
}
