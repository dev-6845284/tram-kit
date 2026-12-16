// tools/updates/linux/orca-plugin-update.sh against a fake Orca CLI: the plugin status check after
// an update (docs/orca-compat.md, "Detection"). No Orca, no network; notify-send is a stub that records.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'updates', 'linux', 'orca-plugin-update.sh')
const has = (cmd) => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0
const skip = process.platform === 'win32' || !has('bash') || !has('jq') ? 'needs bash and jq' : false

const OK = { status: 'running', needsReconsent: false, bundled: false, isDev: false, error: null }
const plugin = (key, over = {}) => ({ pluginKey: key, version: '1.0.0', source: { reference: 'v1.0.0' }, ...OK, ...over })

/** A temp dir with a fake CLI answering status / plugin update / plugin list, and a notify-send stub. */
function setup(plugins, updateExit = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'tram-updates-'))
  writeFileSync(join(dir, 'list.json'), JSON.stringify({ result: { plugins } }))
  const cli = join(dir, 'fake-orca')
  writeFileSync(cli, `#!/usr/bin/env bash
case "$1 $2" in
  "status --json") echo '{"result":{"runtime":{"reachable": true}}}' ;;
  "plugin update") echo '{"result":{"updates":[],"approvals":[],"failed":[]}}'; exit ${updateExit} ;;
  "plugin list") cat "${dir}/list.json" ;;
  *) exit 9 ;;
esac
`)
  const notify = join(dir, 'notify-send')
  writeFileSync(notify, `#!/usr/bin/env bash\nprintf '%s\\n' "$*" >>"${dir}/notified"\n`)
  for (const f of [cli, notify]) chmodSync(f, 0o755)
  const run = (...args) => spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, XDG_STATE_HOME: join(dir, 'state'), ORCA_CLI_COMMAND: cli },
  })
  const notified = () => (existsSync(join(dir, 'notified')) ? readFileSync(join(dir, 'notified'), 'utf8') : '')
  const setPlugins = (list) => writeFileSync(join(dir, 'list.json'), JSON.stringify({ result: { plugins: list } }))
  return { run, notified, setPlugins, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('update runner: healthy plugins log "plugin status ok" and notify nothing', { skip }, () => {
  const t = setup([plugin('dev-6845284.tram-kit'), plugin('stablyai.theme', { bundled: true, status: 'error' })])
  try {
    const r = t.run()
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /plugin status ok/)
    assert.equal(t.notified(), '')
  } finally { t.done() }
})

test('update runner: a plugin in error or needing approval is logged every run, notified once', { skip }, () => {
  const t = setup([
    plugin('dev-6845284.tram-kit', { status: 'error', error: 'requires Orca >=9.0.0 (this is 1.4.306)' }),
    plugin('acme.other', { needsReconsent: true }),
  ])
  try {
    const first = t.run()
    assert.equal(first.status, 0, first.stderr)
    assert.match(first.stdout, /PLUGIN NOT RUNNING: dev-6845284\.tram-kit: error: requires Orca >=9\.0\.0/)
    assert.match(first.stdout, /PLUGIN NOT RUNNING: acme\.other: needs approval again/)
    assert.equal(t.notified().split('Orca plugin not running').length - 1, 1)
    const second = t.run()
    assert.match(second.stdout, /PLUGIN NOT RUNNING: dev-6845284\.tram-kit/)
    assert.equal(t.notified().split('Orca plugin not running').length - 1, 1, 'same problems: no second notification')
    t.setPlugins([plugin('dev-6845284.tram-kit', { status: 'error', error: { message: 'manifest invalid' } })])
    assert.match(t.run().stdout, /tram-kit: error: manifest invalid/)
    assert.equal(t.notified().split('Orca plugin not running').length - 1, 2, 'changed problems: notified again')
  } finally { t.done() }
})

test('update runner: the check also runs after exit 3 and in a dry run, keeping the exit code', { skip }, () => {
  const t = setup([plugin('dev-6845284.tram-kit', { needsReconsent: true })], 3)
  try {
    const r = t.run()
    assert.equal(r.status, 3)
    assert.match(r.stdout, /APPROVAL NEEDED[\s\S]*PLUGIN NOT RUNNING: dev-6845284\.tram-kit/)
    const dry = t.run('--dry-run')
    assert.equal(dry.status, 0)
    assert.match(dry.stdout, /dry run:[\s\S]*PLUGIN NOT RUNNING/)
  } finally { t.done() }
})
