// Built-in colour-blind safe themes. They sit in the theme drawer next to Follow Orca, cannot be
// edited or removed, and a new theme can start as a copy of one.
//
// "Colour-blind safe" keeps the five stage colours apart for protanopia, deuteranopia and
// tritanopia at once (Okabe–Ito hue families: reddish purple, yellow, blue, vermillion, bluish
// green). "Blue-yellow (tritan)" is tuned for tritanopia only: it keeps the familiar red / green /
// blue meanings with a wider margin. Both were searched in OKLCH for the largest smallest CIEDE2000
// distance between stage colours under the Machado et al. (2009) simulation at full severity, with
// 3.3:1 or more contrast on Orca's default backgrounds; test/cvd.test.ts checks them with
// tools/cvd.mjs (`node tools/cvd.mjs` prints the table).

/** Built-in themes: { id, name, note, dark, light } with the same keys as themes.js DEFAULTS. */
export const BUILTIN_THEMES = Object.freeze([
  {
    id: 'cvd',
    name: 'Colour-blind safe',
    note: 'Stage colours stay apart for red-green (protan, deutan) and blue-yellow (tritan) colour blindness.',
    dark: {
      new: '#cc87a1', defined: '#ebe608', progress: '#1c94ff', blocked: '#ff4500', done: '#b2f0c0',
      memory: '#71dcf4', summary: '#91a0cf', agent: '#eeb2c3'
    },
    light: {
      new: '#632c4e', defined: '#9f8401', progress: '#015da9', blocked: '#9e1800', done: '#009d7e',
      memory: '#007f75', summary: '#7671a3', agent: '#ab3a66'
    }
  },
  {
    id: 'cvd-tritan',
    name: 'Colour-blind safe: blue-yellow (tritan)',
    note: 'Tuned for tritanopia: red, green and blue keep their usual meanings.',
    dark: {
      new: '#cebfff', defined: '#ffbd39', progress: '#478fff', blocked: '#ff450f', done: '#92ff3d',
      memory: '#18c7e7', summary: '#9589bd', agent: '#c47eb5'
    },
    light: {
      new: '#8d3bf5', defined: '#643400', progress: '#218ecf', blocked: '#fa0000', done: '#264f18',
      memory: '#01775c', summary: '#4b3d6b', agent: '#a9598b'
    }
  }
].map((t) => Object.freeze({ ...t, dark: Object.freeze(t.dark), light: Object.freeze(t.light) })))

/** Which colour-vision simulations each built-in theme is meant for (test/cvd.test.ts). */
export const BUILTIN_TARGETS = { cvd: ['normal', 'protan', 'deutan', 'tritan'], 'cvd-tritan': ['normal', 'tritan'] }

/** The built-in theme with `id`, or undefined. */
export function builtinTheme(id) {
  return BUILTIN_THEMES.find((t) => t.id === id)
}
