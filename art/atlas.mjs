// Run after render.py --final parcel spin. Sharp is only needed to rebuild art.
import { createRequire } from 'node:module'
const sharp = createRequire(import.meta.url)('sharp')
const w = 408,
  h = 352
const views = Array.from({ length: 48 }, (_, i) => ({
  input: '.work/spin/' + String(i).padStart(2, '0') + '.png',
  left: (i % 8) * w,
  top: Math.floor(i / 8) * h,
}))
await sharp({ create: { width: w * 8, height: h * 6, channels: 4, background: '#0000' } })
  .composite(views)
  .webp({ quality: 86, alphaQuality: 92, smartSubsample: true, effort: 6 })
  .toFile('src/assets/turn.webp')
