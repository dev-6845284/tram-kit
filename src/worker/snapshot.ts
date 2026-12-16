// One exported graph held by the worker: its pages for the panel, and a key index for note reads.
// The panel builds the tree itself from each node's `tree_parent`.
import type { GraphDoc, GraphNode } from '../contract'
import { paginate, type Page } from './exporter'

export class Snapshot {
  readonly doc: GraphDoc
  readonly pages: Page[]
  readonly byKey = new Map<string, GraphNode>()

  constructor(doc: GraphDoc, budget?: number) {
    this.doc = doc
    this.pages = paginate(doc, budget)
    for (const node of doc.nodes) this.byKey.set(node.key, node)
  }

  get generated(): string {
    return this.doc.generated
  }

  /** Same graph content (ignoring `generated` and timing)? */
  sameAs(other: GraphDoc): boolean {
    return (
      JSON.stringify([this.doc.nodes, this.doc.edges, this.doc.warnings]) ===
      JSON.stringify([other.nodes, other.edges, other.warnings])
    )
  }
}
