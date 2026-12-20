import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { assignPaths, createArchive, prettySize, validate } from '../src/archive.ts'

function item(name, bytes = name) {
  return { path: name, file: new File([bytes], name.split('/').pop(), { lastModified: 0 }) }
}
test('duplicate leaf names, case and normalized Unicode remain individually extractable', () => {
  const batch = [
    'x.pdf',
    'X.pdf',
    'x (2).pdf',
    'x.pdf',
    'café',
    'cafe\u0301',
    'map',
    'map/graph.js',
    'map/index.ts',
    'MAP/v2/file',
  ].map((s) => item(s))
  assert.deepEqual(
    assignPaths(batch).map((a) => a.path),
    [
      'x.pdf',
      'X (2).pdf',
      'x (2) (2).pdf',
      'x (3).pdf',
      'café',
      'cafe\u0301 (2)',
      'map',
      'map (2)/graph.js',
      'map (2)/index.ts',
      'MAP (3)/v2/file',
    ],
  )
})

test('entry names cannot leave their relative root', () => {
  const paths = ['/dir/../report.txt', '..\\dir/../x.csv', 'C:/./../a', '/', '././hello.txt', '/usr/a:b']
  const safe = assignPaths(paths.map((s) => item(s))).map((item) => item.path)
  for (const path of safe) {
    assert(!path.startsWith('/'))
    assert(!path.match(/[:\\]/))
    assert(!path.split('/').some((part) => part === '.' || part === '..' || part === ''))
  }
})

test('zero length files, binary, Unicode, repeated files and multiple block boundaries round trip', async () => {
  const data = new Uint8Array(3 * 1024 * 1024 + 5)
  for (let i = 0; i < data.length; i++) data[i] = (i * 7 + (i >> 15)) % 223
  const items = [
    item('empty', new Uint8Array()),
    item('nested/🚀.bin', data),
    item('report.txt', 'a'),
    item('report.txt', 'b'),
  ]
  for (const level of [1, 6, 9]) {
    const zip = await createArchive({ batch: items, level }, () => {})
    assert.equal(zip.type, 'application/zip')
    assert(zip.size < data.byteLength / 5)
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
    assert.equal(Object.keys(files).length, 4)
    assert.equal(files.empty.byteLength, 0)
    assert.deepEqual(files['nested/🚀.bin'], data)
    assert.equal(files['report.txt'][0], 97)
    assert.equal(files['report (2).txt'][0], 98)
  }
})
test('compression levels and archive bounds are checked', async () => {
  assert.throws(() => validate([]))
  assert.throws(() => validate(new Array(65535)))
  assert.throws(() => validate([{ file: { size: 4000000001 } }]))
  for (const level of [-1, 0, 1.8, 10, NaN])
    await assert.rejects(() => createArchive({ level, batch: [item('foo')] }, () => {}))
})
test('sizes use readable decimal units up to standard ZIP capacity', () => {
  assert.deepEqual(
    [0, 1, 987, 1000, 1234, 999999, 1100109, 4e9].map((n) => prettySize(n)),
    ['0 B', '1 B', '987 B', '1 KB', '1.23 KB', '1 MB', '1.1 MB', '4 GB'],
  )
})

test('thousands of small entries plus a large binary survive both output flush boundaries', async () => {
  const data = new Uint8Array(10 * 1024 * 1024 + 777)
  let state = 123456
  for (let i = 0; i < data.length; i++) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    data[i] = state & 255
  }
  const batch = Array.from({ length: 2048 }, (_, i) => item('data/' + i + '.txt', 'file ' + i))
  batch.splice(1270, 0, item('binary', data))
  const updates = []
  const zip = await createArchive({ batch, level: 6 }, (n) => updates.push(n))
  assert(zip.size >= data.length)
  assert(updates.every((n, i) => !i || n > updates[i - 1]))
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
  assert.equal(Object.keys(files).length, batch.length)
  assert.deepEqual(files.binary, data)
  assert.equal(new TextDecoder().decode(files['data/2047.txt']), 'file 2047')
})
