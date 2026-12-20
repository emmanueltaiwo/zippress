// Integration tests run the actual single-file release from disk. No server or fixtures required.
import { appUrl, browser } from './browser.mjs'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const chrome = await browser()
const errors = []
const network = []
function check(page) {
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url())
  })
  return page
}
const waitFor = (page, state) => page.waitForSelector('#app[data-phase=' + state + ']')
async function save(page, selector, expected) {
  const waiting = page.waitForEvent('download')
  await page.locator(selector).click()
  const d = await waiting
  assert.equal(d.suggestedFilename(), expected)
  const buffer = await readFile(await d.path())
  await d.delete()
  return buffer
}
const file = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) })

try {
  const page = check(await chrome.newPage({ viewport: { width: 1000, height: 820 } }))
  const node = (id) => page.locator('#' + id)
  const phase = (next) => waitFor(page, next)
  await page.goto(appUrl)
  await phase('idle')
  await page.waitForSelector('.pick:not(.stashed)')
  assert.match(await node('liveValue').textContent(), /^5 files. Input size/)
  await node('sound').click()
  assert.equal(await node('sound').getAttribute('aria-pressed'), 'false')
  await node('sound').click()
  await node('dial').press('Home')
  assert.equal(await node('dial').getAttribute('aria-valuenow'), '1')
  assert.equal(await node('rightLabel').textContent(), 'Fastest')
  await node('dial').press('PageUp')
  assert.equal(await node('dial').getAttribute('aria-valuenow'), '3')
  const dial = await node('dial').boundingBox()
  await page.mouse.move(dial.x + 51, dial.y + 51)
  await page.mouse.down()
  await page.mouse.move(dial.x + 144, dial.y + 51, { steps: 10 })
  await page.mouse.up()
  assert.equal(await node('dial').getAttribute('aria-valuenow'), '9')
  assert.equal(await node('rightLabel').textContent(), 'Maximum')
  await node('action').click()
  await phase('busy')
  assert(await node('action').isDisabled())
  await page.waitForTimeout(950)
  await page.keyboard.press('Escape')
  await phase('idle')
  assert.equal(await node('head').evaluate((e) => e.style.transform), 'translateY(0px)')
  assert(await node('parcel').isHidden())
  assert.equal(await node('rightLabel').textContent(), 'Input size')
  await node('action').click()
  await phase('done')
  assert.match(await node('receipt').getAttribute('aria-label'), /Saved [0-9]/)
  const samples = unzipSync(await save(page, '#action', 'ZipPress Samples.zip'))
  assert.equal(Object.keys(samples).length, 5)
  assert.equal(Buffer.from(samples['Field guide.pdf']).subarray(0, 5).toString(), '%PDF-')
  assert.equal(JSON.parse(Buffer.from(samples['Presets.json']).toString()).length, 9)
  assert.equal(Buffer.from(samples['Chime.wav']).subarray(0, 4).toString(), 'RIFF')
  const png = await save(page, '#receipt', 'ZipPress Samples-receipt.png')
  assert.equal(png.readUInt32BE(16), 880)
  assert.equal(png.readUInt32BE(20), 804)
  await page.waitForSelector('#receipt:not([aria-busy])')
  const slip = await node('receipt').boundingBox()
  await page.mouse.move(slip.x + 190, slip.y + 160)
  const copy = page.waitForEvent('download')
  await page.mouse.down()
  await page.mouse.move(slip.x + 198, slip.y + 204, { steps: 6 })
  await page.mouse.up()
  assert.deepEqual(await readFile(await (await copy).path()), png)
  let unwanted = 0
  const count = () => unwanted++
  page.on('download', count)
  const parcel = await node('parcel').boundingBox()
  await page.mouse.move(parcel.x + 37, parcel.y + 70)
  await page.mouse.down()
  await page.mouse.move(parcel.x + 174, parcel.y + 68, { steps: 12 })
  await page.waitForTimeout(140)
  await page.mouse.up()
  await page.waitForTimeout(340)
  assert.equal(await node('parcel').getAttribute('data-face'), 'back')
  assert.equal(unwanted, 0)
  page.off('download', count)
  await node('parcel').press('ArrowLeft')
  await page.waitForSelector('#parcel[data-face=front]')
  assert.equal(Object.keys(unzipSync(await save(page, '#parcel', 'ZipPress Samples.zip'))).length, 5)
  await node('reset').click()
  await phase('idle')
  await page.waitForSelector('.pick:not(.stashed)')
  const field = await node('scene').boundingBox()
  await page.mouse.move(field.x + 98, field.y + 250)
  await page.mouse.down()
  await page.mouse.move(field.x + 330, field.y + 110, { steps: 15 })
  await page.mouse.up()
  await page.waitForSelector('.pick:not(.stashed)')
  await node('manage').click()
  assert.equal(await page.locator('.file-item').count(), 5)
  await page.keyboard.press('Escape')
  await node('reset').click()
  await phase('empty')
  await node('manage').click()
  await phase('idle')
  console.log('✓ Dial, mute, cancellation, sample ZIP, parcel drag, receipt, file physics and reset')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const small = file('report.txt', 'zippress value')
  await node('input').setInputFiles([small, small, file('remove.me', 'remove')])
  await node('input').setInputFiles([file('零.bin', '')])
  await node('display').click()
  assert.deepEqual(await page.locator('.file-item b').allTextContents(), [
    'report.txt',
    'report (2).txt',
    'remove.me',
    '零.bin',
  ])
  await page.getByRole('button', { name: 'Remove remove.me' }).click()
  await node('archiveName').fill('Invoices/June.zip')
  await node('done').click()
  await node('action').click()
  await phase('done')
  assert.match(await node('receipt').getAttribute('aria-label'), /Larger/)
  const userZip = unzipSync(await save(page, '#action', 'Invoices_June.zip'))
  assert.deepEqual(Object.keys(userZip), ['report.txt', 'report (2).txt', '零.bin'])
  assert.equal(Buffer.from(userZip['report (2).txt']).toString(), 'zippress value')
  assert.equal(userZip['零.bin'].length, 0)
  await node('manage').click()
  await node('clearBatch').click()
  await phase('empty')
  await node('input').setInputFiles(file('zero', ''))
  await node('action').click()
  await phase('done')
  assert.match(await node('receipt').getAttribute('aria-label'), /Overhead/)
  console.log('✓ Own files replace samples, appending, rename, removal, Unicode, empty and larger archives')

  // A normal DataTransfer plus a paginated directory, which FileList cannot represent.
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['one'], 'first.md'))
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: data }))
  })
  assert(await page.locator('#app.dropping').count())
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['one'], 'first.md'))
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: data }))
  })
  await phase('idle')
  await page.evaluate(() => {
    const leaf = (n) => ({ isFile: true, file: (accept) => accept(new File([String(n)], n + '.txt')) })
    const folder = (name, entries) => ({
      isDirectory: true,
      name,
      createReader: () => ({ readEntries: (accept) => accept(entries.splice(0, 100)) }),
    })
    const root = folder('kit', [
      folder(
        'parts',
        Array.from({ length: 221 }, (_, i) => leaf(i)),
      ),
      leaf(99),
    ])
    const event = new Event('drop', { cancelable: true })
    Object.defineProperty(event, 'dataTransfer', {
      value: { items: [{ kind: 'file', webkitGetAsEntry: () => root, getAsFile: () => null }], files: [] },
    })
    window.dispatchEvent(event)
  })
  await phase('idle')
  await node('manage').click()
  await page.locator('.show-more').click()
  assert.equal(await page.locator('.file-item').count(), 223)
  await node('done').click()
  await node('action').click()
  await phase('done')
  const folderZip = unzipSync(await save(page, '#action', 'Archive.zip'))
  assert.equal(Object.keys(folderZip).length, 223)
  assert.equal(Buffer.from(folderZip['kit/parts/220.txt']).toString(), '220')
  assert.equal(Buffer.from(folderZip['first.md']).toString(), 'one')
  console.log('✓ Drag and drop, nested directories, 223 entries and paginated lists')

  await node('input').setInputFiles(file('rescue.txt', 'recover'))
  await page.evaluate(() => {
    window.RealWorker = window.Worker
    window.Worker = class {
      constructor() {
        throw new Error('No worker available')
      }
    }
  })
  await node('action').click()
  await phase('idle')
  assert.equal(await node('toast').textContent(), 'No worker available')
  await page.evaluate(() => (window.Worker = window.RealWorker))
  await node('action').click()
  await phase('done')
  assert.equal(
    Buffer.from(unzipSync(await save(page, '#action', 'Archive.zip'))['rescue.txt']).toString(),
    'recover',
  )
  // Late results from a canceled folder read cannot replace a finished ZIP.
  await page.evaluate(() => {
    const item = {
      kind: 'file',
      getAsFile: () => null,
      getAsFileSystemHandle: () => new Promise((resolve) => (window.resolveDrop = resolve)),
    }
    const event = new Event('drop', { cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { items: [item], files: [] } })
    window.dispatchEvent(event)
  })
  await phase('reading')
  await node('reset').click()
  await page.evaluate(() =>
    window.resolveDrop({ kind: 'file', getFile: async () => new File(['late'], 'late.txt') }),
  )
  await phase('done')
  assert.equal(
    Buffer.from(unzipSync(await save(page, '#action', 'Archive.zip'))['rescue.txt']).toString(),
    'recover',
  )
  // Chromium exposes a different path for a file manager drop than for a
  // synthetic DataTransfer. Test both directly from the standalone file.
  const temp = await mkdtemp(join(tmpdir(), 'zippress-'))
  try {
    const folder = join(temp, 'Δ-kit')
    await mkdir(join(folder, 'nested'), { recursive: true })
    await writeFile(join(folder, 'nested', '記録.txt'), 'a different type of drop')
    const top = join(temp, 'separate.txt')
    await writeFile(top, 'one file')
    const session = await page.context().newCDPSession(page)
    const data = { items: [], files: [top, folder], dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) {
      await session.send('Input.dispatchDragEvent', { type, data, x: 510, y: 300 })
    }
    await page.waitForFunction(() => document.querySelector('#trayLabel').textContent === '2 files')
    await node('action').click()
    await phase('done')
    const dropped = unzipSync(await save(page, '#action', 'Archive.zip'))
    assert.equal(Buffer.from(dropped['separate.txt']).toString(), 'one file')
    assert.equal(Buffer.from(dropped['Δ-kit/nested/記録.txt']).toString(), 'a different type of drop')
    console.log('✓ Native file and folder drops in the offline app')
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
  await page.close()
  console.log('✓ Recovery after a worker failure, with the batch intact')

  const phone = check(
    await chrome.newPage({
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    }),
  )
  await phone.goto(appUrl)
  await waitFor(phone, 'idle')
  await phone.locator('#dial').tap()
  assert.equal(await phone.locator('#dial').getAttribute('aria-valuenow'), '7')
  await phone.locator('#action').tap()
  await waitFor(phone, 'done')
  await phone.locator('#manage').tap()
  assert(await phone.locator('#tray').isVisible())
  await phone.locator('#addMore').tap()
  await waitFor(phone, 'idle')
  for (const [width, height] of [
    [650, 318],
    [320, 568],
    [375, 667],
    [844, 390],
    [1024, 768],
    [1440, 900],
  ]) {
    await phone.setViewportSize({ width, height })
    await phone.waitForFunction((w) => document.documentElement.clientWidth === w, width)
    await phone.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const box = await phone.locator('#app').boundingBox()
    assert(
      box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= height + 1,
      JSON.stringify({ width, height, box }),
    )
    assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  }
  console.log('✓ Touch, reduced motion, usable viewport bounds from 320px phones to wide screens')
  assert.deepEqual(errors, [])
  assert.deepEqual(network, [])
  console.log('✓ No page errors or HTTP requests')
} finally {
  await chrome.close()
}
