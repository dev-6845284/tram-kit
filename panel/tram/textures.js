// The graph's image texture: one atlas for the built-in glyphs and the active theme's art.
import { DEFAULT_TEXTURE_MANAGER_OPTIONS, TextureManager } from '../vendor/graph-libs.js'
import { ICONS } from '../vendor/icons.js'
import { allIcons } from './style.js'

// Icons are SVG with a 24 px intrinsic size: draw their texture at 128 px so they stay sharp.
export const ICON_TEXTURE = { ...DEFAULT_TEXTURE_MANAGER_OPTIONS, size: { mode: 'force', value: 128 }, debounceTimeout: 30 }

const known = new WeakMap()

/** Registers `urls` in `manager`; resolves once a new texture is built, or after `waitMs` (at once when none is new). */
export function preload(manager, urls, waitMs) {
  if (!known.has(manager)) known.set(manager, new Set())
  const seen = known.get(manager)
  const fresh = urls.filter((url) => !seen.has(url))
  if (!fresh.length) return Promise.resolve(manager)
  for (const url of fresh) seen.add(url)
  return new Promise((resolve) => {
    let done = false
    const finish = () => { if (!done) { done = true; resolve(manager) } }
    manager.once(TextureManager.NEW_TEXTURE_EVENT, finish)
    setTimeout(finish, waitMs)
    for (const url of fresh) manager.registerImage(url)
  })
}

/**
 * Every icon a node can use, in one texture made before sigma draws. Until a texture exists the
 * image layer points its sampler at an unbound unit, which WebGL on Windows (ANGLE) reported as a
 * framebuffer/texture feedback loop on the first frames. Resolves after `waitMs` at the latest.
 */
export function iconTextures(waitMs = 1500) {
  return preload(new TextureManager(ICON_TEXTURE), allIcons(ICONS), waitMs)
}
