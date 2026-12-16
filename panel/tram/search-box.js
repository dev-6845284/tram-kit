// The header's search box: matches as you type, arrow keys move through the results, Enter opens one.
import { searchNodes } from './data.js'
import { renderResults } from './ui.js'

/** Wires the search box; `ctx`: { $, state (nodes, results, active), keep(node), select(key, from) }. */
export function wireSearch({ $, state, keep, select }) {
  const box = $('search')
  const draw = () => renderResults($('results'), state.results, state.active, pick)
  const search = (query) => {
    state.results = searchNodes(state.nodes, query, keep)
    state.active = state.results.length ? 0 : -1
    draw()
  }
  function pick(key) {
    box.value = ''
    search('')
    select(key, 'search')
  }
  box.addEventListener('input', () => search(box.value))
  box.addEventListener('blur', () => setTimeout(() => renderResults($('results'), [], -1, pick), 150))
  box.addEventListener('keydown', (event) => {
    const n = state.results.length
    if (event.key === 'ArrowDown' && n) state.active = (state.active + 1) % n
    else if (event.key === 'ArrowUp' && n) state.active = (state.active - 1 + n) % n
    else if (event.key === 'Enter' && state.active >= 0) return pick(state.results[state.active].key)
    else if (event.key === 'Escape') return search((box.value = ''))
    else return
    event.preventDefault()
    draw()
  })
}
