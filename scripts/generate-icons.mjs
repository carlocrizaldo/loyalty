// Generates the PWA icon set into public/icons plus public/favicon.svg.
// Dependency-free: a tiny RGBA PNG encoder on top of node:zlib.
//
//   node scripts/generate-icons.mjs
//
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(ROOT, 'public', 'icons')
mkdirSync(OUT, { recursive: true })

const BROWN = [120, 53, 15] // #78350f (manifest theme_color)
const CREAM = [255, 251, 235] // #fffbeb (manifest background_color)
const AMBER = [245, 158, 11] // #f59e0b

// ---------------------------------------------------------------------------
// PNG encoding
// ---------------------------------------------------------------------------
function crc32(buf) {
  let c
  const table = crc32.table || (crc32.table = (() => {
    const t = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      t[n] = c >>> 0
    }
    return t
  })())
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0 // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type: RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------------------------------------------------------------------------
// Scene: signed-distance style tests in a 0..1 coordinate space
// ---------------------------------------------------------------------------
function inRoundedRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= r * r
}

function inEllipse(x, y, cx, cy, rx, ry) {
  const dx = (x - cx) / rx
  const dy = (y - cy) / ry
  return dx * dx + dy * dy <= 1
}

function inRing(x, y, cx, cy, r, thickness) {
  const d = Math.hypot(x - cx, y - cy)
  return d <= r && d >= r - thickness
}

// Returns [r,g,b,a] for a point. `inset` shrinks the glyph for maskable icons.
function sample(x, y, { rounded, glyphScale }) {
  // Backdrop
  if (rounded && !inRoundedRect(x, y, 0, 0, 1, 1, 0.22)) return [0, 0, 0, 0]

  // Map into glyph space (centred, scaled)
  const gx = (x - 0.5) / glyphScale + 0.5
  const gy = (y - 0.5) / glyphScale + 0.5

  // Saucer
  if (inRoundedRect(gx, gy, 0.235, 0.705, 0.735, 0.745, 0.02)) return [...CREAM, 255]

  // Cup body (tapered trapezoid): top y=0.40 width .44..70, bottom y=.69 width .47..67
  if (gy >= 0.4 && gy <= 0.69) {
    const t = (gy - 0.4) / 0.29
    const left = 0.43 + t * 0.045
    const right = 0.71 - t * 0.035
    if (gx >= left && gx <= right) {
      // Coffee surface highlight near the rim
      if (gy < 0.435) return [...AMBER, 255]
      return [...CREAM, 255]
    }
  }

  // Handle
  if (inRing(gx, gy, 0.775, 0.535, 0.115, 0.035) && gx > 0.70) return [...CREAM, 255]

  // Steam: three wavy strokes above the cup
  if (gy >= 0.20 && gy <= 0.355) {
    for (const sx of [0.475, 0.565, 0.655]) {
      const wave = Math.sin((gy - 0.2) * 26 + sx * 40) * 0.014
      if (Math.abs(gx - (sx + wave)) <= 0.018) return [...AMBER, 255]
    }
  }

  return [...BROWN, 255]
}

function render(size, opts) {
  const rgba = Buffer.alloc(size * size * 4)
  const SS = 3 // 3x3 supersampling for smooth edges
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (px + (sx + 0.5) / SS) / size
          const y = (py + (sy + 0.5) / SS) / size
          const [cr, cg, cb, ca] = sample(x, y, opts)
          r += cr * ca
          g += cg * ca
          b += cb * ca
          a += ca
        }
      }
      const n = SS * SS
      const alpha = a / n
      const i = (py * size + px) * 4
      rgba[i] = a ? Math.round(r / a) : 0
      rgba[i + 1] = a ? Math.round(g / a) : 0
      rgba[i + 2] = a ? Math.round(b / a) : 0
      rgba[i + 3] = Math.round(alpha)
    }
  }
  return encodePng(size, size, rgba)
}

const targets = [
  { file: 'icon-192.png', size: 192, opts: { rounded: true, glyphScale: 1 } },
  { file: 'icon-512.png', size: 512, opts: { rounded: true, glyphScale: 1 } },
  { file: 'icon-maskable-512.png', size: 512, opts: { rounded: false, glyphScale: 0.78 } },
  { file: 'apple-touch-icon.png', size: 180, opts: { rounded: false, glyphScale: 0.86 } },
]

for (const t of targets) {
  const png = render(t.size, t.opts)
  writeFileSync(resolve(OUT, t.file), png)
  console.log(`wrote public/icons/${t.file} (${t.size}x${t.size}, ${png.length} bytes)`)
}

// favicon.svg — mirrors the drawn icon, crisp at any size.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Coffee Rewards">
  <rect width="512" height="512" rx="112" fill="#78350f"/>
  <g fill="#fffbeb">
    <path d="M220 204h144l-22 148H244z"/>
    <rect x="120" y="361" width="256" height="20" rx="10"/>
    <path d="M372 228h14a44 44 0 0 1 44 44 44 44 0 0 1-44 44h-24l6-22h18a22 22 0 0 0 0-44h-20z"/>
  </g>
  <g stroke="#f59e0b" stroke-width="14" stroke-linecap="round" fill="none">
    <path d="M226 172c12-14-12-26 0-40"/>
    <path d="M272 168c12-14-12-26 0-40"/>
    <path d="M318 172c12-14-12-26 0-40"/>
  </g>
</svg>
`
writeFileSync(resolve(ROOT, 'public', 'favicon.svg'), favicon)
console.log('wrote public/favicon.svg')
