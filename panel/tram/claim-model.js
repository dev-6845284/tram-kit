// A task's claim (tram.graph/1.3): which agent holds it, when it was last active and when its lease ends,
// or until when a handoff reserves it. Read-only and pure (no DOM): tests run it in Node. The export is a
// snapshot, so times are compared with this clock when the view renders.

const pad = (v) => String(v).padStart(2, '0')

/** `just now`, `3 min ago`, `2 h ago`, `4 d ago`; null for a missing or bad time. */
export function ago(iso, now = new Date()) {
  const at = iso ? new Date(iso) : null
  if (!at || Number.isNaN(at.getTime())) return null
  const min = Math.max(0, Math.round((now.getTime() - at.getTime()) / 60000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`
  return `${Math.round(min / 1440)} d ago`
}

/** Local `HH:MM`, with the date in front when it is not today's. */
export function clock(iso, now = new Date()) {
  const at = iso ? new Date(iso) : null
  if (!at || Number.isNaN(at.getTime())) return null
  const hm = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  return at.toDateString() === now.toDateString() ? hm : `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${hm}`
}

/**
 * { text, tag, title, state } for a task node, or null when nobody holds or reserves it.
 * text: `held by sub-… · active 3 min ago · lease ends 10:42` (note view); tag: the short form for a
 * to-do row (`held`, `lease ended`, `reserved`); state: held | expired | reserved.
 */
export function claimInfo(node, now = new Date()) {
  if (!node || node.kind !== 'task') return null
  if (node.holder) {
    const others = Array.isArray(node.holders) ? node.holders.length - 1 : 0
    const end = node.lease_until ? new Date(node.lease_until) : null
    const expired = Boolean(end && !Number.isNaN(end.getTime()) && end.getTime() < now.getTime())
    const active = ago(node.holder_active, now)
    const parts = [`held by ${node.holder}${others > 0 ? ` +${others}` : ''}`, active ? `active ${active}` : null,
      end ? `lease ${expired ? 'ended' : 'ends'} ${clock(node.lease_until, now)}` : null]
    const text = parts.filter(Boolean).join(' · ')
    return { text, tag: expired ? 'lease ended' : 'held', title: text, state: expired ? 'expired' : 'held' }
  }
  const until = node.reserved_until ? new Date(node.reserved_until) : null
  if (until && !Number.isNaN(until.getTime()) && until.getTime() >= now.getTime()) {
    const text = `reserved for a handoff until ${clock(node.reserved_until, now)}`
    return { text, tag: 'reserved', title: text, state: 'reserved' }
  }
  return null
}
