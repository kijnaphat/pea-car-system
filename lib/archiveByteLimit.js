export const ARCHIVE_MAX_BYTES = 5_000_000

// Measure the generated archive, including paths and central-directory overhead.
// A failed sizing attempt never creates a download or silently drops a report.
export async function packArchiveFiles(entries, { JSZip, basename, signal, limit = ARCHIVE_MAX_BYTES }) {
  if (!entries.length) throw new Error('ไม่มีรายงานใน ZIP')
  const zip = new JSZip()
  const names = new Set()
  for (const { filename, bytes } of entries) {
    signal?.throwIfAborted()
    if (names.has(filename)) throw new Error('ชื่อไฟล์รายงานซ้ำ: ' + filename)
    names.add(filename)
    zip.file(filename, bytes)
  }
  const blob = await zip.generateAsync({
    type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/zip',
  }, () => signal?.throwIfAborted())
  signal?.throwIfAborted()
  return blob.size <= limit ? { blob, filename: basename + '.zip' } : null
}
