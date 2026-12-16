// Agents keep clear of other nodes (agent-space.js): after a fit every agent is at least its own
// drawn radius away from every other node's edge, next to its task. Synthetic data only.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { AGENT_GAP, AGENT_REACH, spaceAgents } from '../panel/tram/agent-space.js'

type Spot = { key: string; x: number; y: number; r: number; agent: boolean; anchor: string | null }

const node = (key: string, x: number, y: number, r = 10): Spot => ({ key, x, y, r, agent: false, anchor: null })
const agent = (key: string, x: number, y: number, anchor: string | null, r = 10): Spot => ({ key, x, y, r, agent: true, anchor })

/** The nodes with the moves applied. */
function after(nodes: Spot[]): Spot[] {
  const moves: Map<string, [number, number]> = spaceAgents(nodes)
  return nodes.map((n) => (moves.has(n.key) ? { ...n, x: moves.get(n.key)![0], y: moves.get(n.key)![1] } : n))
}

/** Every agent clear of every other node by its radius × AGENT_GAP (a hair of rounding allowed). */
function assertClear(nodes: Spot[]) {
  for (const a of nodes.filter((n) => n.agent)) {
    for (const b of nodes) {
      if (a === b) continue
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      assert.ok(dist >= a.r + b.r + AGENT_GAP * Math.min(a.r, b.r) - 1e-6, `${a.key} too close to ${b.key}: ${dist.toFixed(1)}`)
    }
  }
}

const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y)
/** Edge-to-edge distance in diameters of the larger of the two. */
const diameters = (a: Spot, b: Spot) => (dist(a, b) - a.r - b.r) / (2 * Math.max(a.r, b.r))
const overlaps = (nodes: Spot[]) => nodes.filter((a) => a.agent).flatMap((a) => nodes.filter((b) => b !== a && dist(a, b) < a.r + b.r))

test('an agent on top of its task moves to a ring next to it', () => {
  const nodes = after([node('task', 0, 0, 12), node('wave', 80, 0, 14), agent('elf', 2, 1, 'task')])
  assertClear(nodes)
  const [task, , elf] = nodes
  assert.ok(dist(elf, task) <= 12 + 10 + 2 * 10, `elf stays next to its task: ${dist(elf, task)}`)
})

test('an agent exactly on its task gets a direction too', () => {
  const nodes = after([node('task', 5, 5), agent('elf', 5, 5, 'task')])
  assertClear(nodes)
  assert.ok(Number.isFinite(nodes[1].x) && Number.isFinite(nodes[1].y))
})

test('an agent already clear of everything stays where it is', () => {
  const moves = spaceAgents([node('task', 0, 0), agent('elf', 40, 0, 'task')])
  assert.equal(moves.size, 0)
})

test('the gap is measured in drawn radii: a theme that draws nodes larger moves the agent further', () => {
  const plain = [node('task', 0, 0, 10), agent('elf', 32, 0, 'task', 10)]
  assert.equal(spaceAgents(plain).size, 0)
  const christmas = plain.map((n) => ({ ...n, r: n.r * 1.3 }))
  const moved = after(christmas)
  assertClear(moved)
  assert.ok(dist(moved[1], moved[0]) >= 13 + 13 + 13)
})

test('agents on the same task keep clear of each other', () => {
  const nodes = after([node('task', 0, 0), ...['a', 'b', 'c', 'd', 'e'].map((k) => agent(k, 1, 0, 'task'))])
  assertClear(nodes)
})

test('an agent finds a spot between crowded neighbours of its task: in reach, apart, if not by the full gap', () => {
  const ring = Array.from({ length: 10 }, (_, i) => node(`n${i}`, Math.cos(i * 0.628) * 34, Math.sin(i * 0.628) * 34, 8))
  const nodes = after([node('task', 0, 0), ...ring, agent('elf', 0, 0, 'task')])
  const elf = nodes.at(-1)!
  assert.ok(diameters(elf, nodes[0]) <= AGENT_REACH, `elf in reach: ${diameters(elf, nodes[0]).toFixed(2)}`)
  for (const b of nodes.slice(0, -1)) assert.ok(dist(elf, b) >= elf.r + b.r + 0.2 * elf.r, `elf apart from ${b.key}`)
})

test('an agent without a shown task moves out of the node it sits on', () => {
  const nodes = after([node('fact', 0, 0), agent('elf', 3, 0, 'gone')])
  assertClear(nodes)
  assert.ok(dist(nodes[1], nodes[0]) < 60)
})

test('the same input gives the same spots', () => {
  const input = [node('task', 0, 0), agent('a', 0, 0, 'task'), agent('b', 0, 0, 'task')]
  assert.deepEqual([...spaceAgents(input)], [...spaceAgents(input)])
})


/** A crowded cluster: a grid of facts packed tight round (0, 0), with the task at its rim. */
function crowd(step = 27): Spot[] {
  const out: Spot[] = []
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i || j) out.push(node(`f${i},${j}`, i * step, j * step, 10))
  return out
}

test('in a crowded cluster an agent lands on the side of its task facing away from the cluster', () => {
  const cluster = crowd()
  const task = node('task', 4 * 27, 0, 10)
  const rest = cluster.filter((n) => !(n.x === task.x && n.y === task.y))
  const nodes = after([task, ...rest, agent('elf', 3 * 27 + 2, 1, 'task', 11)])
  const elf = nodes.at(-1)!
  assert.equal(overlaps(nodes).length, 0)
  assert.ok(diameters(elf, nodes[0]) <= AGENT_REACH, `elf within ${AGENT_REACH} diameters: ${diameters(elf, nodes[0]).toFixed(2)}`)
  assert.ok(elf.x > task.x, `elf outside the cluster: x ${elf.x.toFixed(1)}`)
})

test('crowded agents on a task deep inside a cluster stay within reach with no overlaps', () => {
  // Too tight for the full gap anywhere near the task, room enough for the agents themselves.
  const cluster = crowd(44)
  const nodes = after([node('task', 0, 0, 10), ...cluster, ...['a', 'b', 'c', 'd'].map((k) => agent(k, 1, 1, 'task', 11))])
  assert.equal(overlaps(nodes).length, 0)
  for (const elf of nodes.filter((n) => n.agent)) assert.ok(diameters(elf, nodes[0]) <= AGENT_REACH + 1e-9, `${elf.key}: ${diameters(elf, nodes[0]).toFixed(2)}`)
})

test('an agent clear but far from its task moves next to it, away from the graph centre', () => {
  const nodes = after([node('hub', 0, 0, 14), node('task', 100, 0, 10), agent('elf', -200, 0, 'task', 11)])
  const [, task, elf] = nodes
  assertClear(nodes)
  assert.ok(diameters(elf, task) <= AGENT_REACH, `elf near its task: ${diameters(elf, task).toFixed(2)}`)
  assert.ok(elf.x > task.x, `elf on the outer side: x ${elf.x.toFixed(1)}`)
})

test('a sub follows its session when the session moves', () => {
  const nodes = after([node('task', 0, 0, 10), agent('ses', 1, 0, 'task', 16), agent('sub', 300, 300, 'ses', 11)])
  const [, ses, sub] = nodes
  assert.ok(diameters(sub, ses) <= AGENT_REACH, `sub near its session: ${diameters(sub, ses).toFixed(2)}`)
  assert.equal(overlaps(nodes).length, 0)
})
