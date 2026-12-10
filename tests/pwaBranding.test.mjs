import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url))
const layout = read('app/layout.tsx').toString()
const manifest = read('app/manifest.ts').toString()

test('installed app uses FIZZ on iOS, Android, and browser metadata', () => {
  assert.match(layout, /title: "FIZZ"/)
  assert.match(layout, /applicationName: "FIZZ"/)
  assert.match(layout, /appleWebApp:\s*\{[^}]*title: "FIZZ"/s)
  assert.match(manifest, /name: "FIZZ"/)
  assert.match(manifest, /short_name: "FIZZ"/)
  assert.match(manifest, /start_url: "\/"/)
  assert.match(manifest, /scope: "\/"/)
  assert.match(manifest, /display: "standalone"/)
  assert.match(layout, /manifest: "\/manifest.webmanifest"/)
})

test('all explicit icon URLs use the new icon revision', () => {
  for (const path of ['/favicon.ico', '/favicon-32x32.png', '/apple-touch-icon.png']) {
    assert.ok(layout.includes(`${path}?v=8`), path)
  }
  for (const path of ['/pwa-icon-192.png', '/pwa-icon-512.png']) {
    assert.ok(manifest.includes(`${path}?v=8`), path)
  }
  assert.doesNotMatch(`${layout}\n${manifest}`, /\?v=[67]/)
})

test('PWA and Apple icons have valid, opaque PNGs at required sizes', () => {
  for (const [path, size] of [
    ['app/icon.png', 512],
    ['app/apple-icon.png', 180],
    ['public/apple-touch-icon.png', 180],
    ['public/favicon-32x32.png', 32],
    ['public/pwa-icon-192.png', 192],
    ['public/pwa-icon-512.png', 512],
  ]) {
    const png = read(path)
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', path)
    assert.equal(png.readUInt32BE(16), size, `${path} width`)
    assert.equal(png.readUInt32BE(20), size, `${path} height`)
    assert.equal(png[25], 2, `${path} must be opaque RGB`)
  }
  assert.deepEqual(read('app/icon.png'), read('public/pwa-icon-512.png'))
  assert.deepEqual(read('app/apple-icon.png'), read('public/apple-touch-icon.png'))
})

test('favicon contains valid PNG images at all declared ICO sizes', () => {
  const ico = read('app/favicon.ico')
  assert.equal(ico.readUInt16LE(0), 0)
  assert.equal(ico.readUInt16LE(2), 1)
  assert.equal(ico.readUInt16LE(4), 4)
  for (const [index, size] of [16, 32, 48, 64].entries()) {
    const entry = 6 + index * 16
    assert.equal(ico[entry], size)
    assert.equal(ico[entry + 1], size)
    const length = ico.readUInt32LE(entry + 8)
    const offset = ico.readUInt32LE(entry + 12)
    const png = ico.subarray(offset, offset + length)
    assert.equal(png.length, length)
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(png.readUInt32BE(16), size)
    assert.equal(png.readUInt32BE(20), size)
    assert.equal(png[25], 6, 'ICO PNG entries must be RGBA for Turbopack')
  }
})
