import { Zip, ZipDeflate, type ZipInputFile, type ZipOptions } from 'fflate'

export type Item = { file: File; path: string }
export type Request = { batch: Item[]; level: number }
export type Update =
  | { kind: 'progress'; read: number }
  | { kind: 'result'; zip: Blob }
  | { kind: 'error'; message: string }

export function totalBytes(batch: Item[]) {
  return batch.reduce((sum, { file }) => sum + file.size, 0)
}

export function prettySize(bytes: number, significant = 3) {
  const units = ['B', 'KB', 'MB', 'GB']
  const unit = bytes >= 1 ? Math.min(units.length - 1, Math.floor(Math.log10(bytes) / 3)) : 0
  const amount = Number((bytes / 1000 ** unit).toPrecision(significant))
  return amount >= 1000 ? '1 ' + units[unit + 1] : amount + ' ' + units[unit]
}

// ZIP names are relative paths. Allocate each shared prefix once and keep
// collisions distinct even on case-insensitive filesystems.
export function assignPaths(batch: Item[]): Item[] {
  const directories = new Map<string, string>()
  const used = new Set<string>()
  const suffixes = new Map<string, number>()
  const key = (path: string) => path.normalize('NFC').toLowerCase()
  function allocate(base: string, name: string) {
    const raw = key(base + name)
    const split = name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length
    let n = suffixes.get(raw) ?? 1
    let path = base + name
    while (used.has(key(path))) {
      n++
      path = base + name.slice(0, split) + ' (' + n + ')' + name.slice(split)
    }
    suffixes.set(raw, n)
    used.add(key(path))
    return path
  }
  return batch.map(({ file, path }) => {
    const parts = path.split('/').filter(Boolean)
    let prefix = ''
    let original = ''
    for (const [index, part] of parts.entries()) {
      const clean = part.replace(/[\x00-\x1f\\:*?"<>|]/g, '_').replace(/[. ]+$/g, '') || '_'
      if (index === parts.length - 1) return { file, path: allocate(prefix, clean) }
      original += part + '/'
      if (!directories.has(original)) directories.set(original, allocate(prefix, clean) + '/')
      prefix = directories.get(original)!
    }
    return { file, path: allocate('', 'untitled') }
  })
}

export function validate(batch: Item[]) {
  // The classic ZIP format uses 16-bit file counts and 32-bit offsets.
  if (!batch.length) throw Error('There are no files to press.')
  if (batch.length >= 65535)
    throw Error('Too many entries for a standard ZIP. Split the batch and try again.')
  if (totalBytes(batch) > 4_000_000_000)
    throw Error('This press makes standard ZIPs up to 4 GB. Try a smaller batch.')
}

export async function createArchive({ batch, level }: Request, progress: (read: number) => void) {
  validate(batch)
  if (!Number.isInteger(level) || level < 1 || level > 9)
    throw Error('Select a compression level from 1 to 9.')
  const parts: Blob[] = []
  const chunks: BlobPart[] = []
  let pending = 0
  let size = 0
  let done = false
  let read = 0
  let lastUpdate = 0
  const archive = new Zip((error, bytes, final) => {
    if (error) throw error
    size += bytes.byteLength
    if (size >= 0xffffffff) throw Error('ZIP size limit reached. Try a smaller batch.')
    chunks.push(bytes as Uint8Array<ArrayBuffer>)
    pending += bytes.byteLength
    // Move completed output into browser-managed storage in modest batches.
    if (pending >= 8 * 1024 * 1024 || chunks.length >= 1024 || final) {
      parts.push(new Blob(chunks))
      chunks.length = 0
      pending = 0
    }
    done = final
  })
  // Feed one file at a time so large inputs never need to be read in full.
  const block = 1024 * 1024
  for (const { file, path } of assignPaths(batch)) {
    const entry = new ZipDeflate(path, { level: level as ZipOptions['level'] })
    const year = new Date(file.lastModified).getFullYear()
    // Zip retains entry metadata until it writes the central directory. Keep
    // the much larger DEFLATE dictionaries out of that retained object graph.
    const header: ZipInputFile = {
      filename: path,
      size: file.size,
      compression: entry.compression,
      flag: entry.flag,
      crc: 0,
      mtime: year >= 1980 && year <= 2099 ? file.lastModified : new Date(1980, 0, 1),
    }
    archive.add(header)
    entry.ondata = (error, bytes, final) => {
      if (final) header.crc = entry.crc
      header.ondata!(error, bytes, final)
    }
    for (let start = 0; start < file.size; start += block) {
      const chunk = await file.slice(start, start + block).arrayBuffer()
      entry.push(new Uint8Array(chunk), start + block >= file.size)
      read += chunk.byteLength
      if (performance.now() - lastUpdate > 60) {
        progress(read)
        lastUpdate = performance.now()
      }
    }
    if (!file.size) entry.push(new Uint8Array(0), true)
  }
  archive.end()
  if (!done) throw Error('The ZIP could not be finalized. Try again.')
  return new Blob(parts, { type: 'application/zip' })
}
