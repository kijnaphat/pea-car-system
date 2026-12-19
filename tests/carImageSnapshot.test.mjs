import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { CAR_IMAGE_SNAPSHOT, CAR_IMAGE_SNAPSHOT_PROJECT } from '../lib/carImageSnapshot.js'
import { getBundledCarImageUrl, getCarImage, getStoredCarImageUrl, isCarImageStoragePaused, isCompactCarImagePath } from '../lib/carImages.js'
import { IMAGE_CACHE_SECONDS, parseCarImageRequest } from '../lib/carImageDelivery.js'

const THAMAKA_PROJECT = 'https://dqwemzjmzowyxyhbljoe.supabase.co'
const sourcePaths = ['cars/11/main-1789094742831.webp', 'cars/999/main-9999999999999.webp', 'legacy/truck.png']
const variants = ['thumb', 'card', 'hero']
const routeSource = readFileSync(new URL('../app/api/car-image/route.js', import.meta.url), 'utf8')

function withProject(project, callback) {
  const previous = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (project === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
  else process.env.NEXT_PUBLIC_SUPABASE_URL = project
  return Promise.resolve().then(callback).finally(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous
  })
}

// Exercise the actual exported handler without importing Next's production cache
// or resolving its build-time @ alias. Both origin and renderer are observable stubs.
function handlerFixture() {
  const calls = { bundled: 0, origin: 0, rendered: 0 }
  const handler = new Function('parseCarImageRequest', 'getBundledCarImageUrl', 'isCarImageStoragePaused', 'readSource',
    'renderCarImage', 'IMAGE_CACHE_SECONDS', 'isCompactCarImagePath',
    `${routeSource.slice(routeSource.indexOf('export async function GET')).replace('export async function GET', 'async function GET')}; return GET;`)(
    parseCarImageRequest,
    (...args) => { calls.bundled++; return getBundledCarImageUrl(...args) },
    isCarImageStoragePaused,
    async () => { calls.origin++; return 'new-bounded-source' },
    async () => { calls.rendered++; return { bytes: Buffer.from('bounded-webp'), etag: '"fixture-etag"' } },
    IMAGE_CACHE_SECONDS, isCompactCarImagePath,
  )
  return { handler, calls }
}

function request(path, variant = 'hero') {
  return new Request(`https://example.test/api/car-image?${new URLSearchParams({ path, variant })}`)
}


test('Thamaka bundles no KPN vehicle photographs or snapshot paths', () => {
  assert.deepEqual(CAR_IMAGE_SNAPSHOT, {})
  const directory = new URL('../public/fleet-images', import.meta.url)
  assert.ok(!existsSync(directory) || readdirSync(directory).length === 0)
  for (const project of [THAMAKA_PROJECT, CAR_IMAGE_SNAPSHOT_PROJECT, undefined, 'https://other.test']) {
    for (const path of [...sourcePaths, '__proto__', 'constructor']) for (const variant of variants) {
      assert.equal(getBundledCarImageUrl(path, variant, project), null)
    }
  }
})

test('Thamaka image uploads are enabled without weakening original-office isolation', async () => {
  assert.equal(isCarImageStoragePaused(THAMAKA_PROJECT), false)
  assert.equal(isCarImageStoragePaused(CAR_IMAGE_SNAPSHOT_PROJECT), true)
  await withProject(THAMAKA_PROJECT, () => {
    assert.equal(isCarImageStoragePaused(), false)
    assert.equal(getStoredCarImageUrl('cars/1/main.webp', 'card'), '/api/car-image?path=cars/1/main.webp&variant=card')
    assert.equal(getCarImage({ car_type: 'รถ EV' }, 'card'), '/mg.png')
    assert.equal(getCarImage({ car_type: 'unknown' }, 'card'), null)
    assert.equal(getStoredCarImageUrl(null), null)
  })
})

test('old-office paths never resolve to original-office bundled photos', async () => {
  await withProject(CAR_IMAGE_SNAPSHOT_PROJECT, async () => {
    const { handler, calls } = handlerFixture()
    for (const path of sourcePaths) for (const variant of variants) {
      assert.equal(getStoredCarImageUrl(path, variant), null)
      const response = await handler(request(path, variant))
      assert.equal(response.status, 307)
      assert.equal(response.headers.get('location'), '/car-placeholder.svg')
      assert.equal(response.headers.get('x-car-image-delivery'), 'local-fallback')
    }
    assert.equal(calls.origin, 0)
    assert.equal(calls.rendered, 0)
  })
})

test('Thamaka API keeps bounded optimized dynamic delivery only for its configured origin', async () => {
  await withProject(THAMAKA_PROJECT, async () => {
    for (const path of sourcePaths) for (const variant of variants) {
      const { handler, calls } = handlerFixture()
      const response = await handler(request(path, variant))
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('content-type'), 'image/webp')
      assert.equal(await response.text(), 'bounded-webp')
      assert.deepEqual(calls, { bundled: 1, origin: 1, rendered: 1 })
    }
  })
})

test('malformed image requests fail before origin reads in the Thamaka deployment', async () => {
  await withProject(THAMAKA_PROJECT, async () => {
    const { handler, calls } = handlerFixture()
    for (const query of ['path=cars/1/main&variant=unsupported', 'path=cars/1/main&bust=1',
      'path=cars/1/main&path=cars/2/main', 'path=../secret', 'path=https://evil.test/a']) {
      const response = await handler(new Request(`https://example.test/api/car-image?${query}`))
      assert.equal(response.status, 400)
      assert.equal(response.headers.get('cache-control'), 'no-store')
    }
    assert.deepEqual(calls, { bundled: 0, origin: 0, rendered: 0 })
  })
})

test('KPN can serve a newly uploaded compact photo without allowing legacy origin reads', async () => {
  await withProject(CAR_IMAGE_SNAPSHOT_PROJECT, async () => {
    const path = 'cars/17/compact-v1-7b84ce35-cb3c-49b1-8229-f69f94ec5e56.webp'
    assert.equal(getStoredCarImageUrl(path, 'thumb'), '/api/car-image?path=' + path + '&variant=thumb')
    const { handler, calls } = handlerFixture()
    const response = await handler(request(path, 'thumb'))
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /immutable/)
    assert.equal(calls.origin, 1)
  })
})
