#!/usr/bin/env node
// Stand-in for `tm` in worker tests: prints $TASKMEM_VAULT/graph.json for `tm export graph`, a synthetic
// brief for `tm task brief <id>` (`nope`: not found),
// records its arguments in $TASKMEM_VAULT/args.json, and fails like tm when $TASKMEM_VAULT/fail exists.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const vault = process.env.TASKMEM_VAULT ?? ''
const args = process.argv.slice(2)
writeFileSync(join(vault, 'args.json'), JSON.stringify(args))
if (args[0] === 'task' && args[1] === 'brief') {
  // `tm task brief <id>`: a synthetic brief, or tm's error envelope for an unknown id.
  if (args[2] === 'nope') {
    process.stderr.write(JSON.stringify({ error: { code: 'E_NOT_FOUND', message: `task ${args[2]} not found` } }) + '\n')
    process.exit(1)
  }
  process.stdout.write(`# Brief: FAKE TASK - a synthetic task\n\nTask id \`${args[2]}\`\n\n## TaskMem\nsession_attach(node=<your node id>, task_id="${args[2]}")\n`)
  process.exit(0)
}
if (args[0] !== 'export') {
  process.stderr.write("tm: error: argument cmd: invalid choice: 'export'\n")
  process.exit(2)
}
if (existsSync(join(vault, 'fail'))) {
  process.stderr.write(JSON.stringify({ error: { code: 'E_STATE', message: 'vault is locked' } }) + '\n')
  process.exit(1)
}
process.stdout.write(readFileSync(join(vault, 'graph.json'), 'utf8'))
