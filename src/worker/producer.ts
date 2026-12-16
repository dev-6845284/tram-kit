// Who made the export, for the Health tab's "Vault & source" checks: the graph contract and TaskMem's version.
// Read from the export only and checked against closed shapes, so no free text from the export reaches the panel.
import type { GraphDoc } from '../contract'
import { parseContract } from '../contract'

export type ProducerView = { contract: string; taskmem: string }

const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/

/** `{ contract: 'tram.graph/1.4', taskmem: '0.9.1' }`; a field that does not fit its shape is ''. */
export function producerState(doc: GraphDoc): ProducerView {
  const contract = parseContract(doc.contract) ? doc.contract : ''
  const version = doc.producer?.taskmem
  return { contract, taskmem: typeof version === 'string' && VERSION.test(version) ? version : '' }
}
