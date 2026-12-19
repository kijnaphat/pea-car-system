import { CAR_IMAGE_SNAPSHOT, CAR_IMAGE_SNAPSHOT_PROJECT } from './carImageSnapshot.js'

export const CAR_IMAGE_BUCKET = 'car-images'
export const COMPACT_CAR_IMAGE_BUCKET = 'car-images-compact'

const LEGACY_IMAGE_RULES = [
  { matches: car => car.car_type?.toUpperCase() === 'รถ EV', image: '/mg.png' },
  { matches: car => car.car_type?.toUpperCase() === 'รถ EV ทดเเทน', image: '/mg2.png' },
  { matches: car => car.car_type?.startsWith('รถกระเช้า'), image: '/aerial_lift.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 2 ตันเเก้ไฟ'), image: '/2_ton_truck.png' },
  { matches: car => car.car_type?.startsWith('รถเครน'), image: '/crane.png' },
  { matches: car => car.car_type?.startsWith('รถตู้โดยสาร') || car.car_type?.startsWith('รถตู้'), image: '/van.png' },
  { matches: car => car.car_type?.startsWith('รถกระบะ'), image: '/truck.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุกมีข้างเสริมหลังคา'), image: '/truck.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 2'), image: '/2ton.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 1 ตันแก้ไฟ'), image: '/1ton.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 6 ตัน ฮอทไลน์'), image: '/hotline.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุกขุดเจาะ'), image: '/3ton.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 7.5 ตัน ติดเครนแข็ง'), image: '/75ton.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 6 ล้อ'), image: '/hotline_6.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 6 ตัน'), image: '/6ton.png' },
  { matches: car => car.car_type?.startsWith('รถบรรทุก 3 ตันส่วนบุคคล'), image: '/3ton_2.png' },
  { matches: car => car.car_type?.startsWith('TEST_CAR'), image: '/scooter.png' },
]

export function getLegacyCarImage(car) {
  return LEGACY_IMAGE_RULES.find(rule => rule.matches(car))?.image || null
}

const CAR_IMAGE_VARIANTS = new Set(['thumb', 'card', 'hero'])

// Keep legacy origin reads disabled in Kamphaeng Saen. Only new, re-encoded,
// immutable uploads opt back in. Bundled photos remain entirely local.
export function isCarImageStoragePaused(projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  return typeof projectUrl === 'string' && projectUrl.replace(/\/$/, '') === CAR_IMAGE_SNAPSHOT_PROJECT
}

export function isCompactCarImagePath(path) {
  return typeof path === 'string' && /^cars\/[1-9]\d*\/compact-v1-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(webp|jpg)$/.test(path)
}

export function getCarImageBucket(path) {
  return isCompactCarImagePath(path) ? COMPACT_CAR_IMAGE_BUCKET : CAR_IMAGE_BUCKET
}

export function getBundledCarImageUrl(imagePath, variant = 'hero', projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  if (typeof projectUrl !== 'string' || projectUrl.replace(/\/$/, '') !== CAR_IMAGE_SNAPSHOT_PROJECT
    || !CAR_IMAGE_VARIANTS.has(variant) || !Object.hasOwn(CAR_IMAGE_SNAPSHOT, imagePath)) return null
  return CAR_IMAGE_SNAPSHOT[imagePath][variant] || null
}

export function getStoredCarImageUrl(imagePath, variant = 'hero') {
  if (!imagePath) return null
  const safeVariant = CAR_IMAGE_VARIANTS.has(variant) ? variant : 'hero'
  const bundled = getBundledCarImageUrl(imagePath, safeVariant)
  if (bundled) return bundled
  if (isCarImageStoragePaused() && !isCompactCarImagePath(imagePath)) return null
  const encodedPath = imagePath.split('/').map(encodeURIComponent).join('/')
  return `/api/car-image?path=${encodedPath}&variant=${safeVariant}`
}

export function getCarImage(car, variant = 'hero') {
  return getStoredCarImageUrl(car?.image_path, variant) || getLegacyCarImage(car || {})
    || (isCarImageStoragePaused() ? '/car-placeholder.svg' : null)
}
