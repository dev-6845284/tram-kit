// Copy brief: TaskMem's own hand-off brief for one task, from `tm task brief <id>` (read-only; the
// same text the task_brief MCP tool returns), so a fresh agent gets exactly what TaskMem would brief.
// Run on demand only, by the same guarded tm (and over the same `sh -s` ssh) as the export.
import { execFile } from 'node:child_process'
import { explainFailure } from './exporter'

/** Characters of brief the panel gets; the rest is cut with a note (a brief is a few KiB). */
export const BRIEF_CAP = 48_000
export const BRIEF_TIMEOUT_MS = 30_000
/** `pm:<task id>`; the id never starts with `-`, so tm cannot read it as an option. */
const TASK_KEY = /^pm:([A-Za-z0-9_][A-Za-z0-9_-]{0,79})$/

export type BriefText = { text: string; truncated: boolean }

/** The task id of a task node's key (`pm:<id>`), or null for anything else. */
export function briefTaskId(key: string): string | null {
  return TASK_KEY.exec(key)?.[1] ?? null
}

export function briefArgs(taskId: string): string[] {
  if (!TASK_KEY.test(`pm:${taskId}`)) throw new Error(`not a task id: ${JSON.stringify(taskId)}`)
  return ['task', 'brief', taskId]
}

/** `raw` within BRIEF_CAP characters, with a closing line when it was cut. */
export function clipBrief(raw: string): BriefText {
  const text = raw.replace(/\r\n/g, '\n')
  if (text.length <= BRIEF_CAP) return { text, truncated: false }
  return { text: `${text.slice(0, BRIEF_CAP)}\n\n(Brief cut off by TRAM Kit: run \`tm task brief\` for the rest.)\n`, truncated: true }
}

/** Runs `tm task brief <id>` on this computer and resolves with its Markdown. */
export function runBrief(tm: string, vault: string, taskId: string): Promise<string> {
  const env = { ...process.env, TASKMEM_VAULT: vault, PYTHONUTF8: '1' }
  let args: string[]
  try {
    args = briefArgs(taskId)
  } catch (error) {
    return Promise.reject(error)
  }
  return new Promise((resolve, reject) => {
    execFile(tm, args, { env, maxBuffer: 4 * 1024 * 1024, timeout: BRIEF_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) reject(new Error(explainFailure(String(stderr), error.message)))
        else resolve(String(stdout))
      })
  })
}
