// Runs test/fake-tm.mjs as `tm` on Windows, which starts only .exe and .com files without a shell
// (the script itself fails with EFTYPE). There the worker test sets node itself as the tm and
// NODE_OPTIONS=--import=<this file>: `node export graph …` imports this first, which hands the
// fake its `export graph …` (or `task brief …`) arguments and exits before node looks for a script named `export`.
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const fake = new URL('./fake-tm.mjs', import.meta.url)
// node made argv[1] (`export` or `task`) an absolute path: hand the fake its plain name.
process.argv.splice(1, 1, fileURLToPath(fake), basename(process.argv[1]))
await import(fake.href)
await new Promise((resolve) => process.stdout.write('', resolve)) // what the fake wrote is out
process.exit()
