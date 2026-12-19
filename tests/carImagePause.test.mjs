import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { getCarImageBucket, isCompactCarImagePath } from '../lib/carImages.js'
import { MAX_CAR_UPLOAD_BYTES } from '../lib/optimizeCarImage.js'

const admin = readFileSync(new URL('../app/admin/page.js', import.meta.url), 'utf8')
test('admin upload is available without moving local photos back to Supabase', () => {
  const chooser = admin.match(/<input\b[^>]*type="file"[^>]*>/)?.[0]
  assert.ok(chooser)
  assert.match(chooser, /disabled=\{isSubmitting \|\| isOptimizingImage\}/)
  assert.doesNotMatch(admin, /migrateLegacyImages|carImageStoragePaused/)
  assert.match(admin, /MAX_CAR_ORIGINAL_BYTES/)
  assert.match(admin, /80 KB/)
})
test('new paths are cacheable, versioned, and isolated from legacy paths', () => {
  assert.equal(MAX_CAR_UPLOAD_BYTES, 80000)
  assert.ok(isCompactCarImagePath('cars/17/compact-v1-7b84ce35-cb3c-49b1-8229-f69f94ec5e56.webp'))
  assert.equal(getCarImageBucket('cars/17/compact-v1-7b84ce35-cb3c-49b1-8229-f69f94ec5e56.webp'), 'car-images-compact')
  assert.equal(getCarImageBucket('legacy/new.webp'), 'car-images')
  for (const path of ['legacy/new.webp', 'cars/17/main-123.jpg', 'cars/17/compact-v1-123.webp', 'cars/17/compact-v1-7b84ce35-cb3c-49b1-8229-f69f94ec5e56.png']) {
    assert.equal(isCompactCarImagePath(path), false)
  }
})
