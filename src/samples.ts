import { toItems } from './files'

// The five example files are generated in memory, even when running offline.
// They form a small, usable press kit, so the sample ZIP is worth opening.
function guide() {
  const lines = [
    '01   Drop files onto the press or browse to choose them.',
    '02   Turn the dial. Level 1 favors speed. Level 9 favors size.',
    '03   Push COMPRESS, then download the finished ZIP.',
    '',
    'Open the file tray under the press to remove items.',
    'Your first real file replaces the whole sample kit.',
    'Files stay on your device.',
    '',
    'Inside your sample kit',
    'Blue hour.png   /   Original landscape print',
    'Chime.wav   /   Two-note completion signal',
    'Pressure.csv   /   Simulated sensor readings',
    'Presets.json   /   Compression dial settings',
    '',
    'A ZIP preserves every byte of your files. Already compressed',
    'files such as JPEGs may get a little larger inside an archive.',
  ]
  const stream = [
    '0.95 0.94 0.9 rg 0 0 612 792 re f',
    '1 0.28 0.06 rg 50 685 58 13 re f 50 667 58 13 re f 50 649 58 13 re f',
    '0.13 0.13 0.13 rg BT /F1 42 Tf 128 658 Td (ZipPress) Tj ET',
    'BT /F2 13 Tf 50 594 Td (ZP-01    /    OPERATING GUIDE) Tj ET',
    '0.28 0.28 0.26 rg 50 571 512 1 re f',
    ...lines.map((line, i) => 'BT /F2 12 Tf 50 ' + (530 - i * 25) + ' Td (' + line + ') Tj ET'),
    'BT /F1 13 Tf 50 58 Td (Designed by Emmanuel Taiwo) Tj ET',
  ].join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const pos = pdf.length
    pdf += i + 1 + ' 0 obj\n' + body + '\nendobj\n'
    return String(pos).padStart(10, '0') + ' 00000 n \n'
  })
  const xref = pdf.length
  return (
    pdf +
    'xref\n0 7\n0000000000 65535 f \n' +
    offsets.join('') +
    'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n' +
    xref +
    '\n%%EOF\n'
  )
}

async function print() {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1440
  const c = canvas.getContext('2d')!
  const sky = c.createLinearGradient(0, 0, 0, 1030)
  sky.addColorStop(0, '#223ab5')
  sky.addColorStop(0.55, '#76bddf')
  sky.addColorStop(1, '#ffaf72')
  c.fillStyle = sky
  c.fillRect(0, 0, 1080, 1440)
  c.fillStyle = '#ffdfab'
  c.beginPath()
  c.arc(680, 690, 175, 0, Math.PI * 2)
  c.fill()
  ;['#7076bc', '#4048a5', '#1a2980', '#101958'].forEach((tone, i) => {
    c.fillStyle = tone
    c.beginPath()
    c.moveTo(0, 1440)
    for (let x = 0; x <= 1080; x += 2)
      c.lineTo(
        x,
        847 +
          i * 120 +
          111 * Math.sin(x / 245 + i * 2) +
          50 * Math.cos(x / 163 + i * 4) +
          8 * Math.cos(x / 23 + i * 8),
      )
    c.lineTo(1080, 1440)
    c.fill()
  })
  c.fillStyle = '#f6edd2'
  c.font = '44px monospace'
  c.fillText('BLUE HOUR', 70, 1360)
  c.fillText('ZP / 01', 815, 1360)
  return new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(Error('No canvas available'))), 'image/png'),
  )
}

function chime() {
  const rate = 44100
  const wav = new ArrayBuffer(44 + rate * 2)
  const v = new DataView(wav)
  function tag(at: number, s: string) {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i))
  }
  tag(0, 'RIFF')
  v.setUint32(4, wav.byteLength - 8, true)
  tag(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  tag(36, 'data')
  v.setUint32(40, rate * 2, true)
  const tone = (t: number, f: number) =>
    t < 0 ? 0 : Math.min(1, t * 180) * Math.sin(Math.PI * 2 * f * t) * Math.exp(-8 * t)
  for (let i = 0; i < rate; i++)
    v.setInt16(44 + 2 * i, 15000 * (tone(i / rate, 784) + tone(i / rate - 0.115, 1175)), true)
  return wav
}

export async function samples() {
  const readings = ['time_ms,cycle,level,pressure_kpa,position_mm\n']
  for (let i = 0; i < 96000; i++) {
    const phase = Math.sin((Math.PI * (i % 800)) / 800)
    const cycle = Math.floor(i / 800)
    const level = 1 + (cycle % 9)
    readings.push(
      [i * 10, cycle, level, (phase ** 3 * (700 + level * 54)).toFixed(2), (phase * 184).toFixed(2)].join(
        ',',
      ) + '\n',
    )
  }
  const presets = Array.from({ length: 9 }, (_, i) => ({ level: i + 1, method: 'deflate' }))
  return toItems([
    new File([guide()], 'Field guide.pdf', { type: 'application/pdf' }),
    new File([await print()], 'Blue hour.png', { type: 'image/png' }),
    new File([chime()], 'Chime.wav', { type: 'audio/wav' }),
    new File([JSON.stringify(presets, null, 2)], 'Presets.json', { type: 'application/json' }),
    new File([readings.join('')], 'Pressure.csv', { type: 'text/csv' }),
  ])
}
