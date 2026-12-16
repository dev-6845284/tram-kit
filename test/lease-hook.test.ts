// "Long-tool lease" status: the worker's derivation from the export (tool-lease.ts) and the note line's model
// (lease-hook.js). Synthetic data only.
import { assert, test } from 'orca/testing'
import type { GraphDoc, GraphNode } from '../src/contract'
import { toolLeaseState } from '../src/worker/tool-lease'
// @ts-expect-error plain JS module without type declarations
import { INSTALL_COMMAND, leaseHookInfo } from '../panel/tram/lease-hook.js'

const GEN = '2026-12-13T10:00:00Z'
const at = (min: number) => new Date(Date.parse(GEN) + min * 60000).toISOString()
const agent = (fields: Partial<GraphNode>) => ({ key: 'ses-a', kind: 'session', state: 'live', realm: 'r', title: 'a', path: 'p',
  created: null, updated: null, archived: false, tree_parent: null, depth: 0, order: 0, ...fields }) as GraphNode
const doc = (producer: GraphDoc['producer'], nodes: GraphNode[] = []) => ({ contract: 'tram.graph/1.3', producer, generated: GEN,
  scope: { realms: null, archived: false }, realms: [], nodes, edges: [], stats: { nodes: 0, edges: 0, unresolved: 0, ms: 0 }, warnings: [] }) as GraphDoc

test('the producer flag decides when TaskMem reports it', () => {
  assert.equal(toolLeaseState(doc({ tool_lease_hook: true })), 'on')
  assert.equal(toolLeaseState(doc({ tool_lease_hook: false })), 'off')
  assert.equal(toolLeaseState(doc({ tool_lease_hook: null })), 'unknown')
})

test('an older export: a live lease beyond the idle 30 minutes proves the hook, else unknown', () => {
  assert.equal(toolLeaseState(doc({ host: 'h' })), 'unknown')
  assert.equal(toolLeaseState(doc(undefined, [agent({ lease_until: at(29) })])), 'unknown')
  assert.equal(toolLeaseState(doc(undefined, [agent({ lease_until: at(110) })])), 'on')
  assert.equal(toolLeaseState(doc(undefined, [agent({ lease_until: at(110), state: 'ended' })])), 'unknown')
  assert.equal(toolLeaseState(doc({ tool_lease_hook: false }, [agent({ kind: 'sub', lease_until: at(100) })])), 'on')
})

test('the note line: agents and held tasks only, with the install command unless on', () => {
  assert.equal(leaseHookInfo({ kind: 'session', state: 'live' }, 'on').command, null)
  const off = leaseHookInfo({ kind: 'sub', state: 'live' }, 'off')
  assert.equal(off.text, 'Long-tool lease: off')
  assert.equal(off.command, INSTALL_COMMAND)
  assert.equal(INSTALL_COMMAND, 'tm hooks install --tool-lease')
  assert.equal(leaseHookInfo({ kind: 'task', holder: 'ses-a' }, 'unknown').command, INSTALL_COMMAND)
  assert.equal(leaseHookInfo({ kind: 'task' }, 'off'), null)
  assert.equal(leaseHookInfo({ kind: 'fact' }, 'off'), null)
  assert.equal(leaseHookInfo({ kind: 'session', state: 'ended' }, 'off'), null)
  assert.equal(leaseHookInfo({ kind: 'session', state: 'live' }, undefined), null)
})
