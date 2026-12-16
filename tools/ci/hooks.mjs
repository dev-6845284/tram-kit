// Module hooks for running the plugin's tests under plain `node --test` in CI, close to how
// `orca plugin test` loads them: `orca/testing` -> ./orca-testing.mjs, extensionless relative
// imports ('./ssh') -> '.ts', and .ts sources transpiled with the esbuild build/deps.mjs installed (no reliance
// on Node's own type stripping, which some Node builds lack).
import { readFile } from 'node:fs/promises'
import { depsRequire } from '../../build/deps.mjs'

const SHIM = new URL('./orca-testing.mjs', import.meta.url).href
const { transform } = depsRequire()('esbuild')

export async function resolve(specifier, context, next) {
  if (specifier === 'orca/testing') return { url: SHIM, shortCircuit: true }
  try {
    return await next(specifier, context)
  } catch (error) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../')
    if (!relative || error?.code !== 'ERR_MODULE_NOT_FOUND' || /\.[cm]?[jt]sx?$/.test(specifier)) throw error
    return next(`${specifier}.ts`, context)
  }
}

export async function load(url, context, next) {
  if (!url.startsWith('file:') || !/\.m?tsx?$/.test(new URL(url).pathname)) return next(url, context)
  const source = await readFile(new URL(url), 'utf8')
  const loader = url.endsWith('x') ? 'tsx' : 'ts'
  const { code } = await transform(source, { loader, format: 'esm', target: 'es2022', sourcefile: url, sourcemap: 'inline' })
  return { format: 'module', source: code, shortCircuit: true }
}
