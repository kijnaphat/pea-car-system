import { encode } from 'fast-png'

// The export is already raster-based. A small ink palette removes JPEG noise
// and preserves spatial resolution for Thai text, table lines and signature strokes.
const grey = Array.from({ length: 12 }, (_, i) => Array(3).fill(Math.round(i * 255 / 11)))
const blue = [[24, 41, 104], [60, 85, 164], [125, 150, 207], [196, 209, 237]]
const palette = [...grey, ...blue]

const smallPalette = [[0, 0, 0], [115, 115, 115], [255, 255, 255], [37, 66, 139]]

export function encodeReportInk({ width, height, data }, depth = 4) {
  const stride = Math.ceil(width * depth / 8)
  const packed = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const r = data[offset], g = data[offset + 1], b = data[offset + 2], alpha = data[offset + 3] / 255
      const lightness = 255 + (.2126 * r + .7152 * g + .0722 * b - 255) * alpha
      const isBlue = (b - r) * alpha > 18 && (b - g) * alpha > 12 && lightness < 222
      let ink = depth === 2
        ? (isBlue && lightness < 174 ? 3 : lightness < 82 ? 0 : lightness < 193 ? 1 : 2)
        : Math.round(lightness * 11 / 255)
      // Keep blue pen ink distinguishable, without tinting white backgrounds.
      if (depth === 4 && isBlue) {
        ink = lightness < 64 ? 12 : lightness < 116 ? 13 : lightness < 178 ? 14 : 15
      }
      const bit = x * depth
      packed[y * stride + (bit >> 3)] |= ink << (8 - depth - (bit & 7))
    }
  }
  return encode({ width, height, data: packed, channels: 1, depth, palette: depth === 2 ? smallPalette : palette })
}
