// `node --import ./tools/ci/register.mjs --test ...`: installs ./hooks.mjs before the tests load.
import { register } from 'node:module'

register('./hooks.mjs', import.meta.url)
