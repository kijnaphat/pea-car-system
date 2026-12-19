export const ARCHIVE_MAX_BYTES = 5_000_000

// Generate the real ZIP before deciding. Metadata/UTF-8 paths also count toward 5 MB.
export async function packArchiveFiles(entries, { JSZip, basename, signal, limit = ARCHIVE_MAX_BYTES }) {
  async function zipFiles(files) {
    const zip = new JSZip()
    for (const { filename, bytes } of files) zip.file(filename, bytes)
    signal?.throwIfAborted()
    return zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' },
      () => signal?.throwIfAborted())
  }

  const bytesEstimate = entries.reduce((sum, entry) => sum + entry.bytes.byteLength, 0)
  if (bytesEstimate <= limit) {
    const single = await zipFiles(entries)
    if (single.size <= limit) return [{ blob: single, filename: basename + '.zip', reports: entries.length }]
  }
  const blobs = []
  let group = [], bytes = 0
  async function addGroup(files) {
    const blob = await zipFiles(files)
    if (blob.size <= limit) {
      blobs.push({ blob, reports: files.length })
      return
    }
    if (files.length === 1) throw new Error('รายงาน ' + files[0].filename + ' ใหญ่เกิน 5 MB — ยังไม่ดาวน์โหลด')
    const midpoint = Math.floor(files.length / 2)
    await addGroup(files.slice(0, midpoint))
    await addGroup(files.slice(midpoint))
  }
  for (const entry of entries) {
    const estimate = entry.bytes.byteLength + 1024
    if (group.length && bytes + estimate > limit) {
      await addGroup(group)
      group = []; bytes = 0
    }
    group.push(entry)
    bytes += estimate
  }
  if (group.length) await addGroup(group)
  return blobs.map((part, index) => ({
    ...part,
    filename: `${basename} - ${String(index + 1).padStart(2, '0')}-of-${String(blobs.length).padStart(2, '0')}.zip`,
  }))
}
