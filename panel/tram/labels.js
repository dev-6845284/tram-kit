// Labels on a graph of any size: only the ones that fit. Most important first (node size, which
// follows the kind: realm, memory core, project, trunk and agent, wave, branch, then tasks and
// facts; ties by degree), each on the first side (right, left, below, above) where it stays on the
// stage and covers no node and no label placed before it; a label with no such side is left out.
// Long titles are cut to LABEL_PX with an ellipsis. Recomputed when the camera or the layout moves,
// so zooming in shows more. A small graph (up to LABELLED shown nodes) is fitted with room for its
// labels (fit.js), so all of them usually fit.
import { hitsNode, labelBox, overlaps } from './layout.js'

/** A label is at most this wide (CSS px, at the 12 px label size); the hovered or selected node shows all of it. */
export const LABEL_PX = 140
const BASE_PX = 12
const BASE_H = 14
let labelPx = BASE_PX
const SIDES = ['right', 'left', 'below', 'above']

const inside = (box, width, height) => box[0] >= 0 && box[1] >= 0 && box[2] <= width && box[3] <= height

/**
 * Key → side for the labels that fit on a `width` × `height` stage. `items`: { key, x, y, r, w,
 * rank } in screen px (w = label width, 0 = no label); higher rank is placed first.
 */
export function fittingLabels(items, width, height) {
  const visible = items.filter((n) => n.x + n.r >= 0 && n.x - n.r <= width && n.y + n.r >= 0 && n.y - n.r <= height)
  const placed = []
  const out = new Map()
  for (const item of [...visible].sort((a, b) => b.rank - a.rank)) {
    if (!item.w) continue
    const fits = (side) => {
      const box = labelBox(item, side)
      return inside(box, width, height) && !placed.some((p) => overlaps(box, p)) && !visible.some((n) => n !== item && hitsNode(box, n))
    }
    const side = SIDES.find(fits)
    if (!side) continue
    placed.push(labelBox(item, side))
    out.set(item.key, side)
  }
  return out
}

/** `text` cut to at most `max` px wide (as `measure` gives it), ending in an ellipsis when cut. */
export function clip(text, max, measure) {
  if (!text || measure(text) <= max) return text
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (measure(`${text.slice(0, mid).trimEnd()}…`) <= max) lo = mid
    else hi = mid - 1
  }
  return `${text.slice(0, lo).trimEnd()}…`
}

let measure = null
/** Width in CSS px of a label in sigma's label font (sans-serif at the label size). */
export function labelWidth(text) {
  measure ??= document.createElement('canvas').getContext('2d')
  measure.font = `${labelPx}px sans-serif`
  return text ? measure.measureText(text).width + 4 * (labelPx / BASE_PX) : 0
}

/** The graph's label size in CSS px (the Text size setting scales it). */
export const labelSize = () => labelPx

/** Sets the label size; true when it changed (the cut titles are measured again). */
export function setLabelSize(px) {
  const next = Number.isFinite(px) && px > 0 ? px : BASE_PX
  if (next === labelPx) return false
  labelPx = next
  clipped.clear()
  return true
}

const clipped = new Map()
/** `text` as a label shows it: cut to LABEL_PX (scaled with the label size) with an ellipsis (cached). */
export const shortTitle = (text) => {
  if (!clipped.has(text)) clipped.set(text, clip(text, LABEL_PX * (labelPx / BASE_PX), labelWidth))
  return clipped.get(text)
}

/**
 * Sets `view.labelShown` (keys whose label fits), `view.labelPos` and
 * `view.labelText` (cut titles) from the shown nodes where the camera is now, then redraws.
 */
export function updateLabels(view) {
  if (placeLabelsNow(view)) view.sigma.refresh()
}

/**
 * Keeps the labels on the stage when sigma's canvas changes size (the panel resized,
 * or `orca plugin shot --width` captured it at another width before the debounced fit and the
 * camera-driven placement ran): they were placed for the old size and ran past the new edges.
 * After a frame drawn at a size the labels were not placed for, they are placed again and the
 * frame is drawn once more at once (the second frame finds the size unchanged).
 */
export function relabelOnResize(view) {
  view.sigma.on('afterRender', () => {
    const { width, height } = view.sigma.getDimensions()
    if (view.labelShown && view.labelStage !== `${width}x${height}`) updateLabels(view)
  })
}

/** Places the labels for the stage as it is now without drawing; true when the view needs a redraw. */
function placeLabelsNow(view) {
  const s = view.sigma
  const { width, height } = s.getDimensions()
  const shown = view.graph.filterNodes((key) => !view.hidden.has(key))
  if (!width || !height) return false
  const text = new Map()
  const items = shown.flatMap((key) => {
    const d = s.getNodeDisplayData(key)
    if (!d) return []
    const p = s.framedGraphToViewport(d)
    text.set(key, shortTitle(view.graph.getNodeAttribute(key, 'label')))
    const rank = (view.graph.getNodeAttribute(key, 'size') ?? 0) * 1000 + view.graph.degree(key)
    return [{ key, x: p.x, y: p.y, r: s.scaleSize(d.size), w: labelWidth(text.get(key)), h: BASE_H * (labelPx / BASE_PX), rank }]
  })
  view.labelPos = fittingLabels(items, width, height)
  view.labelStage = `${width}x${height}`
  view.labelShown = new Set(view.labelPos.keys())
  view.labelText = text
  return true
}
