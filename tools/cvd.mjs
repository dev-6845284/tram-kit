// Colour-vision checks for theme palettes: Machado et al. (2009) dichromacy simulation at full
// severity (applied in linear sRGB), CIELAB (D65) and CIEDE2000. Pure; test/cvd.test.ts uses it.
// Usage: node tools/cvd.mjs   prints the smallest stage-colour distance per theme, mode and
//                            simulation, and the weakest contrast on Orca's default background.
import { fileURLToPath } from 'node:url'

export const SIMULATIONS = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]]
}

/** The five stage colours that tell work states apart. */
export const STAGE_KEYS = ['new', 'defined', 'progress', 'blocked', 'done']
/** Orca's default backgrounds (themes.js orcaBase fallbacks; the light one as in the tests). */
export const BACKGROUNDS = { dark: '#1e1e1e', light: '#ffffff' }

const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c) => {
  const v = Math.min(1, Math.max(0, c))
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055
}
const times = (m, v) => m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2])

/** '#rrggbb' as a dichromat sees it ('normal' | 'protan' | 'deutan' | 'tritan'), as sRGB 0..1. */
export function simulate(hex, kind) {
  return times(SIMULATIONS[kind], hexRgb(hex).map(toLinear)).map(toGamma)
}

/** sRGB 0..1 to CIELAB (D65). */
export function lab(rgb) {
  const xyz = times([[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.072175], [0.0193339, 0.119192, 0.9503041]], rgb.map(toLinear))
  const [x, y, z] = [xyz[0] / 0.95047, xyz[1], xyz[2] / 1.08883].map((t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116))
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

const rad = (d) => (d * Math.PI) / 180
const hueDeg = (b, a) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360

function meanHue(h1, h2, zero) {
  if (zero) return h1 + h2
  if (Math.abs(h1 - h2) <= 180) return (h1 + h2) / 2
  return h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2
}

/** CIEDE2000 colour difference of two CIELAB colours. */
export function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)))
  const [p1, p2] = [a1 * (1 + g), a2 * (1 + g)]
  const [c1, c2] = [Math.hypot(p1, b1), Math.hypot(p2, b2)]
  const [h1, h2] = [hueDeg(b1, p1), hueDeg(b2, p2)]
  const zero = c1 * c2 === 0
  let dh = zero ? 0 : h2 - h1
  if (dh > 180) dh -= 360
  else if (dh < -180) dh += 360
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(rad(dh / 2))
  const [lBar, cpBar, hBar] = [(L1 + L2) / 2, (c1 + c2) / 2, meanHue(h1, h2, zero)]
  const t = 1 - 0.17 * Math.cos(rad(hBar - 30)) + 0.24 * Math.cos(rad(2 * hBar)) + 0.32 * Math.cos(rad(3 * hBar + 6)) - 0.2 * Math.cos(rad(4 * hBar - 63))
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2)
  const sc = 1 + 0.045 * cpBar
  const sh = 1 + 0.015 * cpBar * t
  const rt = -Math.sin(rad(60 * Math.exp(-(((hBar - 275) / 25) ** 2)))) * 2 * Math.sqrt(cpBar ** 7 / (cpBar ** 7 + 25 ** 7))
  const [x, y, z] = [(L2 - L1) / sl, (c2 - c1) / sc, dH / sh]
  return Math.sqrt(x * x + y * y + z * z + rt * y * z)
}

/** The closest pair of `keys` in `palette` under simulation `kind`: { de, a, b }. */
export function closestPair(palette, keys, kind) {
  const labs = keys.map((k) => lab(simulate(palette[k], kind)))
  let best = { de: Infinity, a: '', b: '' }
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const de = deltaE2000(labs[i], labs[j])
      if (de < best.de) best = { de, a: keys[i], b: keys[j] }
    }
  }
  return best
}

async function main() {
  const { DEFAULTS } = await import('../panel/tram/themes.js')
  const { BUILTIN_THEMES } = await import('../panel/tram/palettes.js')
  const { contrast } = await import('../panel/tram/style.js')
  const themes = [{ id: 'orca (default)', ...DEFAULTS }, ...BUILTIN_THEMES]
  const kinds = Object.keys(SIMULATIONS)
  console.log(`| theme | mode | ${kinds.join(' | ')} | min contrast |`)
  console.log(`|---|---|${kinds.map(() => '---').join('|')}|---|`)
  for (const theme of themes) {
    for (const mode of ['dark', 'light']) {
      const palette = theme[mode]
      const cells = kinds.map((k) => {
        const p = closestPair(palette, STAGE_KEYS, k)
        return `${p.de.toFixed(1)} (${p.a}/${p.b})`
      })
      const low = Math.min(...STAGE_KEYS.map((k) => contrast(palette[k], BACKGROUNDS[mode])))
      console.log(`| ${theme.id} | ${mode} | ${cells.join(' | ')} | ${low.toFixed(2)} |`)
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
