// Edge widths after a fit (fit.js edgeScale): sizes are in layout units, so without the factor a
// small graph (tens of px per unit) drew its lines as wide bands and a large one as hairlines.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { edgeScale } from '../panel/tram/fit.js'

test('edgeScale: an edge is as wide on screen after a fit on a small graph as on a large one', () => {
  const look = 0.9   // a hierarchy line (style.js EDGE_LOOKS)
  for (const perUnit of [0.01, 1, 40, 48.6]) {
    const drawn = look * edgeScale(perUnit) * perUnit
    assert.ok(Math.abs(drawn - look) < 1e-9, `${perUnit} px per unit: ${drawn}`)
  }
  // Before edgeScale, a 7-note graph (40 px per unit) drew the 0.9 line 36 units wide, not 0.9.
  assert.ok(look * edgeScale(40) * 40 < 1)
})

test('edgeScale: no fit measured yet keeps the sizes as they are', () => {
  assert.equal(edgeScale(0), 1)
  assert.equal(edgeScale(NaN), 1)
  assert.equal(edgeScale(undefined), 1)
})
