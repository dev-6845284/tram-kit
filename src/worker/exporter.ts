// Runs `tm export graph` (read-only) and splits its document into pages that fit Orca's 1 MiB
// answer limit.
import { execFile } from 'node:child_process'
import { checkDoc, type GraphDoc, type GraphEdge, type GraphNode } from '../contract'

export type ExportOptions = { tm: string; vault: string; realms: string[]; archived: boolean; signal?: AbortSignal }

export type Page = { nodes: GraphNode[]; edges: GraphEdge[] }

/** Bytes of JSON per page; well under the 1 MiB answer cap, leaving room for the envelope. */
export const PAGE_BUDGET = 600_000

export function exportArgs(realms: string[], archived: boolean): string[] {
  const args = ['export', 'graph']
  for (const realm of realms) args.push('--realm', realm)
  if (archived) args.push('--archived')
  return args
}

/** A readable reason from tm's stderr (its JSON error envelope, or the last line). */
export function explainFailure(stderr: string, fallback: string): string {
  const text = stderr.trim()
  if (/invalid choice: 'export'|unknown command.*export|No such command 'export'/i.test(text)) {
    return 'This TaskMem has no `tm export graph` yet. Update TaskMem to a version with the graph export.'
  }
  try {
    const parsed = JSON.parse(text.split('\n').pop() ?? '') as { error?: { code?: string; message?: string } }
    if (parsed.error?.message) return `${parsed.error.code ?? 'error'}: ${parsed.error.message}`
  } catch {
    // not JSON: fall through
  }
  const last = text.split('\n').filter(Boolean).pop()
  return last ? last.slice(0, 400) : fallback
}

export function runExport(options: ExportOptions): Promise<GraphDoc> {
  const env = { ...process.env, TASKMEM_VAULT: options.vault, PYTHONUTF8: '1' }  // UTF-8 on Windows too
  return new Promise((resolve, reject) => {
    execFile(
      options.tm,
      exportArgs(options.realms, options.archived),
      { env, maxBuffer: 256 * 1024 * 1024, timeout: 120_000, signal: options.signal, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(explainFailure(String(stderr), error.message)))
          return
        }
        try {
          resolve(checkDoc(JSON.parse(String(stdout))))
        } catch (cause) {
          reject(new Error(`tm export graph: ${(cause as Error).message}`))
        }
      }
    )
  })
}

function size(value: unknown): number {
  return JSON.stringify(value).length + 1
}

/** Nodes first, then edges, each page at most `budget` bytes of JSON (one oversized item gets its own page). */
export function paginate(doc: Pick<GraphDoc, 'nodes' | 'edges'>, budget = PAGE_BUDGET): Page[] {
  const pages: Page[] = []
  let page: Page = { nodes: [], edges: [] }
  let used = 0
  const push = (bytes: number) => {
    if (used + bytes > budget && (page.nodes.length || page.edges.length)) {
      pages.push(page)
      page = { nodes: [], edges: [] }
      used = 0
    }
    used += bytes
  }
  for (const node of doc.nodes) {
    push(size(node))
    page.nodes.push(node)
  }
  for (const edge of doc.edges) {
    push(size(edge))
    page.edges.push(edge)
  }
  pages.push(page)
  return pages
}
