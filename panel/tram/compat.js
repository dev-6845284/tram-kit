// Orca compatibility on the panel side (docs/orca-compat.md). Pure: no DOM, so Node tests run it.

/** Frame API members the panel cannot start without: [path, what breaks]. */
export const FRAME_CORE = [
  ['plugin.request', 'the panel cannot reach its worker'],
  ['plugin.on', 'the panel gets no updates from its worker'],
  ['storage.get', 'saved view state cannot be read'],
  ['storage.set', 'view state cannot be saved'],
  ['on', 'theme changes are not followed']
]

function isFunction(root, path) {
  let at = root
  for (const part of path.split('.')) {
    if (at === null || at === undefined || (typeof at !== 'object' && typeof at !== 'function')) return false
    at = at[part]
  }
  return typeof at === 'function'
}

/** What `window.orca` lacks, as readable lines; [] when the panel can start. */
export function frameProblems(api) {
  if (!api || typeof api !== 'object') return ['window.orca is missing: this is not an Orca plugin frame']
  return FRAME_CORE.filter(([path]) => !isFunction(api, path)).map(([path, effect]) => `orca.${path} is missing: ${effect}`)
}

/** Footer note for the worker's `tram.compat` report; '' when all is well or unknown. */
export function compatNotice(report) {
  if (!report || report.ok) return ''
  if (report.fatal) return 'this Orca is not compatible with TRAM Kit (see plugin logs)'
  const features = (report.missing ?? []).map((m) => m.feature)
  return features.length ? `this Orca lacks: ${features.join(', ')}` : ''
}

/** Title and lines for the message box when the panel cannot start. */
export function brokenMessage(problems) {
  return {
    title: 'TRAM Kit does not fit this Orca version',
    lines: [
      ...problems,
      'An Orca update probably changed the plugin API. Update TRAM Kit (orca plugin update), or report it with the output of orca plugin logs local.tram-kit.'
    ]
  }
}
