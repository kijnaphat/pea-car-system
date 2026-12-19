import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { ARCHIVE_MAX_BYTES, packArchiveFiles } from '../lib/archiveByteLimit.js'

const entry = (label, size) => ({ filename: 'ธ.ค. 69/' + label + '.pdf', bytes: new Uint8Array(size) })
const options = { JSZip, basename: 'ธ.ค. 69' }

test('ZIP stays in one file when it fits, including Thai paths and headers', async () => {
  const docs = [entry('รถ 01', 220_000), entry('รถ 02', 220_000)]
  const files = await packArchiveFiles(docs, options)
  assert.equal(files.length, 1)
  assert.equal(files[0].filename, 'ธ.ค. 69.zip')
  assert.ok(files[0].blob.size <= 5_000_000)
  const zip = await JSZip.loadAsync(await files[0].blob.arrayBuffer())
  for (const doc of docs) assert.deepEqual(await zip.file(doc.filename).async('uint8array'), doc.bytes)
})

test('oversized bundles generate independent numbered ZIPs, each at most 5 MB, without dropping PDFs', async () => {
  const entries = Array.from({ length: 7 }, (_, n) => entry('ทดสอบ-' + n, 1_600_000))
  const parts = await packArchiveFiles(entries, options)
  assert.equal(parts.length, 3)
  const names = []
  for (const [i, part] of parts.entries()) {
    assert.ok(part.blob.size <= ARCHIVE_MAX_BYTES)
    assert.match(part.filename, new RegExp('0' + (i + 1) + '-of-03\\.zip$'))
    const zip = await JSZip.loadAsync(await part.blob.arrayBuffer())
    names.push(...Object.values(zip.files).filter(file => !file.dir).map(file => file.name))
  }
  assert.deepEqual(names, entries.map(file => file.filename))
})

test('checks final ZIP overhead at the exact cap and does not offer a single oversized report', async () => {
  await assert.rejects(packArchiveFiles([entry('เกิน', ARCHIVE_MAX_BYTES)], options), /ใหญ่เกิน 5 MB/)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(packArchiveFiles([entry('ยกเลิก', 10)], { ...options, signal: controller.signal }), { name:'AbortError' })
})
