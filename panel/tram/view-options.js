// sigma options of the graph view: the node and edge programs and the style functions, which read
// the view's display state (view.js) and the active theme. Nodes draw three layers: the shape fill,
// the built-in Lucide glyph (tinted with one colour, as before themes) and a theme's own art in full
// colour. Edges draw a plain line with a dashed layer over it that only themes switch on; a dash
// gap without its own colour is painted in the background colour.
import { DEFAULT_STYLES, layerDashed, layerFill, layerImage, layerPlain, pathLine, sdfCircle, sdfDiamond, sdfSquare, sdfTriangle } from '../vendor/graph-libs.js'
import { FULL_ART_SHAPE } from './art.js'
import { labelSize } from './labels.js'
import { edgeLook, mix } from './style.js'
import { ICON_TEXTURE } from './textures.js'

function textures(view) {
  return view.textures ? { textureManager: view.textures } : { textureManagerOptions: ICON_TEXTURE }
}

/**
 * A sharp square over the node's whole box: full-art nodes use it so the drawing is not cut to the
 * kind's shape (art.js drawnShape). Added last, so the four built-in shapes keep their ids.
 */
function sdfArtBox() {
  return {
    name: FULL_ART_SHAPE,
    glsl: `float sdf_${FULL_ART_SHAPE}(vec2 uv, float size) {\n  vec2 d = abs(uv) - vec2(size);\n  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);\n}\n`,
    uniforms: [],
    inradiusFactor: Math.SQRT1_2
  }
}

function primitives(view) {
  return {
    nodes: {
      shapes: [sdfCircle(), sdfSquare({ cornerRadius: 0.25 }), sdfDiamond(), sdfTriangle(), sdfArtBox()],
      layers: [
        layerFill(),
        layerImage({ drawingMode: 'color', colorAttribute: 'glyphColor', imageAttribute: 'image', padding: 0.22, ...textures(view) }),
        layerImage({ name: 'art', drawingMode: 'image', imageAttribute: 'art', padding: 0, ...textures(view) })
      ]
    },
    edges: {
      paths: [pathLine()],
      layers: [
        // The edge's own colour (as before themes; an attribute colour would round differently).
        layerPlain(),
        layerDashed({
          dashSize: { attribute: 'dash', default: 0, mode: 'pixels' },
          gapSize: { attribute: 'gap', default: 0, mode: 'pixels' },
          gapColor: { attribute: 'gapColor', default: 'transparent' }
        })
      ]
    }
  }
}

function nodeStyles(view) {
  return [DEFAULT_STYLES.nodes, {
    shape: (a) => view.shapeOf(a),
    size: (a) => (a.size ?? 5) * view.sizeScale * (view.theme.nodeSize ?? 1),
    color: (a) => view.nodeColor(a),
    glyphColor: () => view.theme.glyph,
    // A node with theme art drops the built-in glyph; dimmed nodes keep the plain look.
    image: (a) => (view.artOf(a) ? '' : a.image ?? ''),
    art: (a) => view.artOf(a),
    label: (a) => view.labelOf(a) ?? '',
    labelColor: (a) => (view.dimNode(a) ? view.theme.dim : view.theme.label ?? view.theme.text),
    labelSize: () => labelSize(),
    // Sigma's hover box is white by default: on a dark theme that hid the white label.
    backdropColor: () => mix(view.theme.text, view.theme.background, 0.12),
    backdropBorderColor: () => view.theme.dim,
    backdropBorderWidth: 1,
    backdropCornerRadius: 4,
    labelPosition: (a) => view.labelPos.get(a.node.key) ?? 'right',
    labelVisibility: (a) => view.labelShows(a),
    visibility: (a) => (view.hidden.has(a.node.key) ? 'hidden' : 'visible'),
    zIndex: (a) => (view.near.has(a.node.key) ? 2 : view.dimNode(a) ? 0 : 1)
  }]
}

function edgeStyles(view) {
  const dashed = (a) => !view.touches(a) && (edgeLook(a.edge, view.theme).dash ?? 0) > 0
  return [DEFAULT_STYLES.edges, {
    color: (a) => view.edgeColor(a),
    dash: (a) => (dashed(a) ? edgeLook(a.edge, view.theme).dash : 0),
    gap: (a) => (dashed(a) ? edgeLook(a.edge, view.theme).gap || edgeLook(a.edge, view.theme).dash : 0),
    // The plain layer runs under the dashes: an open gap is painted in the stage's background.
    gapColor: (a) => (dashed(a) && !view.center && !view.spot ? edgeLook(a.edge, view.theme).gapColor ?? view.theme.background : view.theme.background),
    // Layout units like node sizes: view.edgeScale (fit.js) keeps the look's width the same on any graph.
    size: (a) => edgeLook(a.edge, view.theme).size * view.edgeScale * (view.touches(a) ? 1.8 : 1),
    visibility: (a) => (view.edgeShown(a.edge) ? 'visible' : 'hidden'),
    zIndex: (a) => (view.touches(a) ? 2 : a.edge.type === 'task' ? 1 : 0)
  }]
}

export function viewOptions(view) {
  return {
    primitives: primitives(view),
    styles: { nodes: nodeStyles(view), edges: edgeStyles(view) },
    // allowInvalidContainer: the panel can start hidden (0 px); sigma throws on that otherwise.
    settings: { labelDensity: 0.7, labelRenderedSizeThreshold: 5, hideEdgesOnMove: false, stagePadding: 24, allowInvalidContainer: true }
  }
}
