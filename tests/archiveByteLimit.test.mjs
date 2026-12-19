import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import JSZip from 'jszip'
import { decode } from 'fast-png'
import { ARCHIVE_MAX_BYTES, packArchiveFiles } from '../lib/archiveByteLimit.js'
import { encodeReportInk } from '../lib/reportInkPage.js'

const entry = (label, bytes) => ({ filename: 'ธ.ค. 69/' + label + '.pdf', bytes })
const options = { JSZip, basename: 'ธ.ค. 69' }

test('packages every PDF, preserving Thai paths, into exactly one ZIP below the cap', async () => {
  const docs = Array.from({ length: 26 }, (_, n) => entry('รถ ' + n, new Uint8Array(260_000).fill(n)))
  const file = await packArchiveFiles(docs, options)
  assert.equal(file.filename, 'ธ.ค. 69.zip')
  assert.ok(file.blob.size < ARCHIVE_MAX_BYTES)
  const zip = await JSZip.loadAsync(await file.blob.arrayBuffer(), { checkCRC32: true })
  assert.equal(Object.values(zip.files).filter(item => !item.dir).length, docs.length)
  for (const doc of docs) assert.deepEqual(await zip.file(doc.filename).async('uint8array'), doc.bytes)
})

test('archive never emits multiple ZIPs or a too-large ZIP, even just over the byte limit', async () => {
  const files = [entry('อย่างที่ 1', randomBytes(2_500_000)), entry('อย่างที่ 2', randomBytes(2_500_000))]
  assert.equal(await packArchiveFiles(files, options), null)
  const small = [entry('ชื่อรถ', new Uint8Array([1, 2, 3]))]
  const single = await packArchiveFiles(small, options)
  assert.ok(await packArchiveFiles(small, { ...options, limit: single.blob.size }))
  assert.equal(await packArchiveFiles(small, { ...options, limit: single.blob.size - 1 }), null)
})

test('duplicate filenames abort instead of losing cars, and cancelled jobs do not create a ZIP', async () => {
  const one = entry('ซ้ำ', new Uint8Array([1]))
  await assert.rejects(packArchiveFiles([one, one], options), /ชื่อไฟล์รายงานซ้ำ/)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(packArchiveFiles([one], { ...options, signal: controller.signal }), { name:'AbortError' })
})

test('compact pages keep fine ink, white backgrounds, blue signatures, and correct odd-width rows', () => {
  const pixels = new Uint8Array([
    0,0,0,255, 255,255,255,255, 24,41,104,255,
    0,0,0,0, 127,127,127,255, 0,0,0,255,
  ])
  const png = decode(encodeReportInk({ width: 3, height: 2, data: pixels }))
  assert.equal(png.depth, 4)
  assert.deepEqual([...png.data], [0x0b, 0xc0, 0xb5, 0])
  assert.deepEqual(png.palette[12].slice(0, 3), [24,41,104])
  const compact = decode(encodeReportInk({ width: 3, height: 2, data: pixels }, 2))
  assert.equal(compact.depth, 2)
  assert.deepEqual([...compact.data], [0x2c, 0x90])
})
