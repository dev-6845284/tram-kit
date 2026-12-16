// SET LINK: the tree bar's link button (link a saved selection to the focused Orca project) says
// why it is off. Real Orca gave the worker a project while the user had no saved selection, and
// the old title still read "Link to Orca project ~", so the off button looked broken.
import { assert, test } from 'orca/testing'
// @ts-expect-error plain JS module without type declarations
import { linkState, Selection } from '../panel/tram/tree-model.js'

// The project the worker posts (src/worker/orca-context.ts) for a worktree of Orca 1.4.308.
const PROJECT = { id: 'e3113364-0000-4000-8000-00000000a001', name: '~' }

test('set link: on with a chosen saved selection and a detected project', () => {
  const s = linkState({ active: 'Focus', project: PROJECT, access: true })
  assert.deepEqual(s, { enabled: true, title: 'Link to Orca project ~: applied when you switch to it' })
  assert.equal(linkState({ active: 'Focus', project: PROJECT, access: undefined }).enabled, true)  // before the first context
})

test('set link: each reason it is off is named', () => {
  const noSet = linkState({ active: null, project: PROJECT, access: true })
  assert.equal(noSet.enabled, false)
  assert.match(noSet.title, /save this one under a name/)
  assert.doesNotMatch(noSet.title, /no Orca project/)
  const noProject = linkState({ active: 'Focus', project: null, access: true })
  assert.match(noProject.title, /no Orca project detected/)
  assert.doesNotMatch(noProject.title, /saved selection/)
  const noAccess = linkState({ active: 'Focus', project: null, access: false })
  assert.match(noAccess.title, /no workspace access in Orca \(workspace:read\)/)
  assert.doesNotMatch(noAccess.title, /no Orca project detected/)
  const both = linkState({ active: null, project: null, access: true })
  assert.match(both.title, /no Orca project detected.*; choose a saved selection/)
})

test('set link: saving a selection makes it active, ticking leaves it, linking keeps one set per project', async () => {
  const store = new Map<string, unknown>()
  const sel = await new Selection({ get: async (k: string) => store.get(k), set: async (k: string, v: unknown) => void store.set(k, v) }).load()
  assert.equal(linkState({ active: sel.active, project: PROJECT, access: true }).enabled, false)
  sel.saveSet('Focus')
  assert.equal(linkState({ active: sel.active, project: PROJECT, access: true }).enabled, true)
  sel.linkActive(PROJECT)
  assert.equal(sel.forProject(PROJECT.id)?.name, 'Focus')
  sel.off.add('pm:x')
  sel.active = sel.matchingSet()
  assert.equal(sel.active, null)  // a changed selection is unsaved until saved again
})
