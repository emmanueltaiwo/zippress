import blue from './assets/blue.webp'
import gold from './assets/gold.webp'
import green from './assets/green.webp'
import red from './assets/red.webp'
import purple from './assets/purple.webp'
import gray from './assets/gray.webp'

const finishes = { blue, gold, green, red, purple, gray }
type Finish = keyof typeof finishes
const pages = new Map<Finish, HTMLImageElement>()
export const colors = {
  blue: '#479bff',
  gold: '#ffae35',
  green: '#30ce94',
  red: '#ff5d49',
  purple: '#a270ff',
  gray: '#d3d5da',
}
export const templates = Promise.all(
  Object.entries(finishes).map(async ([name, src]) => {
    const img = new Image()
    img.src = src
    await img.decode()
    pages.set(name as Finish, img)
  }),
)

const marks = {
  document: 'M26 34h24 M26 43h32 M26 52h32 M26 61h20',
  audio: 'M24 42v11 M31 35v23 M38 29v34 M45 39v16 M52 34v26 M59 42v9',
  code: 'M31 36 20 47l11 11 M53 36l11 11-11 11 M46 31 38 63',
  picture: 'M25 61h34q2 0 2-2V36q0-3-3-3H25q-2 0-2 3v23q0 2 2 2Z M24 55l10-10 9 9 7-6 10 10 M49 41h.8',
  table: 'M26 32h32q2 0 2 2v26q0 2-2 2H26q-2 0-2-2V34q0-2 2-2Z M24 42h36 M24 52h36 M36 42v20 M48 42v20',
  film: 'M25 33h34q2 0 2 2v24q0 2-2 2H25q-2 0-2-2V35q0-2 2-2Z M31 33v27 M53 33v27 M24 42h6 M24 51h6 M54 42h6 M54 51h6',
  archive: 'M23 31h38v9H23z M26 41v21h32V41 M38 48h8',
  layers: 'M21 41l21-10 21 10-21 10Z M22 49l20 10 20-10 M22 57l20 10 20-10',
}
type Kind = { color: Finish; mark: keyof typeof marks; label: string }

export function kind(path: string): Kind {
  const name = path.split('/').pop() ?? ''
  const label =
    (name.lastIndexOf('.') > 0 ? name.slice(name.lastIndexOf('.') + 1).slice(0, 5) : '').toUpperCase() ||
    'FILE'
  if (/^(PDF|PPT|PPTX|KEY)$/.test(label)) return { label, color: 'red', mark: 'document' }
  if (/^(PNG|JPEG|JPG|AVIF|WEBP|SVG|HEIC|GIF|BMP|TIFF|RAW|ICO)$/.test(label))
    return { label, color: 'blue', mark: 'picture' }
  if (/^(XLSX?|TSV|CSV|DB|ODS|NUMBE)$/.test(label)) return { label, color: 'green', mark: 'table' }
  if (/^(MP3|WAV|WMA|OGG|FLAC|AAC|M4A|AIFF|OPUS)$/.test(label))
    return { label, color: 'purple', mark: 'audio' }
  if (/^(MP4|M4V|MOV|AVI|WEBM|MKV|HEVC)$/.test(label)) return { label, color: 'red', mark: 'film' }
  if (/^(ZIP|7Z|RAR|TAR|GZ|BZ2|XZ)$/.test(label)) return { label, color: 'gold', mark: 'archive' }
  if (/^(HTML?|CSS|TSX?|JSX?|JSON|PY|RS|RB|CPP|H|C|SQL|YML|XML|JAVA|GO|SH)$/.test(label))
    return { label, color: 'gold', mark: 'code' }
  if (/^(DOCX?|TXT|MD|PAGES|ODT|RTF)$/.test(label)) return { label, color: 'blue', mark: 'document' }
  return { label, color: 'gray', mark: 'document' }
}

export function card(path: string, extra: number) {
  const { color, mark, label }: Kind = extra
    ? { color: 'gray', mark: 'layers', label: '+' + extra }
    : kind(path)
  const canvas = document.createElement('canvas')
  canvas.width = 86 * 3
  canvas.height = 106 * 3
  const c = canvas.getContext('2d')!
  c.scale(3, 3)
  c.drawImage(pages.get(color)!, 0, 0, 86, 106)
  c.translate(1, 1)
  c.strokeStyle = c.fillStyle = '#fffefa'
  c.shadowColor = 'rgba(29,18,7,.24)'
  c.shadowOffsetY = 2.5
  c.shadowBlur = 3
  c.lineWidth = mark === 'table' ? 3.4 : mark === 'picture' ? 4 : 4.4
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.stroke(new Path2D(marks[mark]))
  c.font = '800 ' + (label.length > 4 ? 14.5 : label.length > 3 ? 16.5 : 18.5) + 'px Inter, sans-serif'
  c.textAlign = 'center'
  c.fillText(label, 42, 88, 73)
  return { canvas, tint: colors[color] }
}
