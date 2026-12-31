import type { Texts } from '../../seo/texts'
import { el } from './dom'

/** Of the bar while the engine loads, before it says how far it is */
const LOADING = 0.04

/** A bar with what is being done; `show` moves it on */
export function progressView(live: Texts['live']) {
  const fill = el('i')
  const words = el('p', { className: 'note' })
  const bar = el(
    'span',
    { className: 'track', role: 'progressbar', 'aria-label': live.progress },
    fill
  )
  const show = (share: number, message: string) => {
    const percent = String(Math.round(Math.max(LOADING, share) * 100))
    bar.setAttribute('aria-valuenow', percent)
    fill.style.width = `${percent}%`
    words.textContent = message
  }
  show(LOADING, live.loading)
  return { view: el('div', { className: 'progress' }, words, bar), show }
}
