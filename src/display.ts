const digits: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
}
const segments = [
  [0, 0, 0],
  [17, 0, 1],
  [17, 17, 1],
  [0, 34, 0],
  [0, 17, 1],
  [0, 0, 1],
  [0, 17, 0],
]
const ink = '#22281b'
export function drawLCD(canvas: HTMLCanvasElement, count: number, size?: string) {
  const c = canvas.getContext('2d')!
  c.setTransform(3, 0, 0, 3, 0, 0)
  c.clearRect(0, 0, 210, 39)
  function number(text: string, x: number, width: number) {
    const length = text.replace('.', '').length * 25 + (text.includes('.') ? 7 : 0) - 4
    c.save()
    c.translate(x + 2, 2.5)
    c.scale(Math.min(1, width / length), 1)
    for (const char of text) {
      if (char === '.') {
        c.fillStyle = ink
        c.fillRect(-3.5, 31.5, 4.5, 4.5)
        c.translate(7, 0)
        continue
      }
      for (const [i, [x0, y0, vertical]] of segments.entries()) {
        c.save()
        c.translate(x0, y0)
        if (vertical) c.rotate(Math.PI / 2)
        c.fillStyle = digits[char]?.includes('abcdefg'[i]) ? ink : '#3744270d'
        c.beginPath()
        c.moveTo(0.65, 0)
        c.lineTo(2.8, -2.1)
        c.lineTo(14.2, -2.1)
        c.lineTo(16.35, 0)
        c.lineTo(14.2, 2.1)
        c.lineTo(2.8, 2.1)
        c.closePath()
        c.fill()
        c.restore()
      }
      c.translate(25, 0)
    }
    c.restore()
    return x + Math.min(width, length)
  }
  number(String(count).padStart(2, '0'), 7, 47)
  if (!size) {
    // The LCD becomes a stepped pressure gauge while turning the dial.
    for (let i = 0; i < 9; i++) {
      c.fillStyle = i < count ? ink : '#37442726'
      for (let j = 0; j < i + 2; j++) c.fillRect(82 + 13.6 * i, 35 - j * 3.76, 10.5, 2.9)
    }
    return
  }
  const [value, unit] = size.split(' ')
  const end = number(value, 82, 95)
  c.font = '700 18px Mono, monospace'
  c.fillStyle = ink
  c.fillText(unit, end + 7, 37)
}

export function dialTicks(svg: SVGElement) {
  const tick = (deg: number, r: number) => [
    75 + Math.sin((Math.PI * deg) / 180) * r,
    75 - Math.cos((Math.PI * deg) / 180) * r,
  ]
  let s = ''
  for (let i = 0; i <= 32; i++) {
    const deg = -125 + (i * 250) / 32
    const main = i % 4 === 0
    const [x1, y1] = tick(deg, 54)
    const [x2, y2] = tick(deg, main ? 61 : 57.5)
    const [x3, y3] = tick(deg, deg === 0 ? 67 : 70)
    const level = i / 4 + 1
    s +=
      '<path d="M' +
      x1 +
      ' ' +
      y1 +
      ' L' +
      x2 +
      ' ' +
      y2 +
      '" stroke="' +
      (main ? '#282722' : '#737369') +
      '" stroke-width="' +
      (main ? 2 : 1.25) +
      '"/>'
    if (i % 8 === 0)
      s += '<text text-anchor="middle" x="' + x3 + '" y="' + (y3 + 4.5) + '">' + level + '</text>'
  }
  svg.innerHTML = s
}

export function addGrain() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 160
  const c = tile.getContext('2d')!
  const pixels = c.createImageData(160, 160)
  let seed = 127
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647
    const tone = seed % 255
    pixels.data.set([tone, tone, tone, 255], i)
  }
  c.putImageData(pixels, 0, 0)
  document.documentElement.style.setProperty('--noise', 'url(' + tile.toDataURL() + ')')
}
