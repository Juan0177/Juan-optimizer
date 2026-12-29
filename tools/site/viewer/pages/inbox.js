// A list on the left and what is open of it on the right, as in a mail program: the Feedback and the
// Errors page.
import {
  button,
  choicesFrom,
  el,
  fill,
  icon,
  isDialogOpen,
  keepChoices,
  nothing,
  segmented,
  waiting,
} from './parts.js'

/** One that opened by itself counts as seen once it was in view for so long */
const SEEN_AFTER_MS = 3000

const wordsOf = (find) => find.toLowerCase().split(/\s+/).filter(Boolean)
/** A text with the words searched for marked in it */
export function marked(text, find) {
  const words = wordsOf(find).map((x) => x.replace(/[^\p{L}\p{N}]/gu, '\\$&'))
  if (!words.length) return text
  return text
    .split(new RegExp(`(${words.join('|')})`, 'giu'))
    .map((part, i) => (i % 2 ? el('mark', {}, part) : part))
}

/**
 * `page`: what the list is of.
 * - `tabs`: [value, text, whether an item is in it]; `defaults`: the choices, with `show` (the tab),
 *   `find` and `id`
 * - `filters(items, choices, choose)`: the controls beside the search; `matches(item, choices)`
 * - `textOf(item)`: what the search looks through; `idOf(item)`: its short name in the address
 * - `sorted(items, choices)`, `groupOf(item, choices, wasNew)`: the list's order and headings
 * - `row(item, choices)`, `head(item)`, `body(item)`: what is shown of an item
 * - `actions(item)`: [{ text, icon, keys, look, title, status | run }]
 * - `mark(item, status)`, `saysOf(status)`: how it is marked, and what that is called
 * - `nothing(choices, items)`: what the empty list says
 */
export function inbox(root, page) {
  let items
  let choices = choicesFrom(page.defaults)
  let listed = []
  let open
  let seenTimer
  /** What the head of the open one shows now */
  let headShown
  /** Those that were new when the list was drawn first: opening one does not move it */
  let wasNew = new Set()

  const tabs = el('div.tabs-at')
  const filters = el('div.filters')
  const search = el('input', {
    ...{ type: 'search', value: choices.find, placeholder: page.searchHint },
    'aria-label': 'Search',
    oninput: () => choose({ find: search.value.trim() }),
  })
  const list = el('nav.list', { 'aria-label': page.title })
  const paneHead = el('header.pane-head')
  const paneBody = el('div.pane-body')
  const pane = el('article.pane', {}, paneHead, paneBody)
  const box = el('div.inbox', {}, list, pane)
  fill(list, waiting('rows', [88, 88, 88, 88, 88]))
  fill(
    root,
    el(
      'div.page-head',
      {},
      el('h1', {}, page.title),
      tabs,
      el('label.search', {}, icon('search'), search, el('kbd', {}, '/')),
      filters
    ),
    box
  )

  function choose(more) {
    choices = { ...choices, ...more }
    keepChoices(choices, page.defaults)
    if ('show' in more) wasNew = new Set()
    draw()
    if ('show' in more || 'find' in more) list.scrollTop = 0
    if (!open || !listed.includes(open)) go(listed[0])
  }

  /** What is left of the items with every choice but the tab */
  const found = () => {
    const words = wordsOf(choices.find)
    return items.filter((item) => {
      if (!page.matches(item, choices)) return false
      const text = words.length ? page.textOf(item).toLowerCase() : ''
      return words.every((word) => text.includes(word))
    })
  }

  function draw() {
    if (!items) return
    const all = found()
    const isIn = Object.fromEntries(
      page.tabs.map(([value, , is]) => [value, is])
    )
    fill(
      tabs,
      segmented(
        'Show',
        page.tabs.map(([value, text, is]) => [
          value,
          text,
          all.filter(is).length,
        ]),
        choices.show,
        (show) => choose({ show }),
        'tabs'
      )
    )
    fill(filters, page.filters(items, choices, choose))
    for (const item of all) if (item.status === 'new') wasNew.add(item.key)
    const shown = page.sorted(all.filter(isIn[choices.show]), choices, wasNew)
    listed = shown.map((item) => item.key)
    const hadFocus = list.contains(document.activeElement)
    const groups = Map.groupBy(shown, (x) => page.groupOf(x, choices, wasNew))
    fill(
      list,
      [...groups].map(([name, its]) => [
        name && el('h2', {}, name, el('span.count', {}, its.length)),
        its.map((item) =>
          el(
            'a.row',
            {
              ...{ href: `?id=${page.idOf(item)}`, 'data-key': item.key },
              class: item.status === 'new' && 'new',
              'aria-current': item.key === open && 'true',
              onclick: (e) => {
                if (e.metaKey || e.ctrlKey) return
                e.preventDefault()
                box.classList.add('reading')
                go(item.key, true)
              },
            },
            page.row(item, choices)
          )
        ),
      ]),
      !shown.length && page.nothing(choices, items)
    )
    if (hadFocus) rowOf(open)?.focus({ preventScroll: true })
  }
  const rowOf = (key) => key && list.querySelector(`[data-key="${key}"]`)
  const itemOf = (key) => items?.find((item) => item.key === key)

  /** Opens an item; `isByHand`: somebody picked it, and so has seen it */
  function go(key, isByHand) {
    const item = itemOf(key)
    clearTimeout(seenTimer)
    rowOf(open)?.removeAttribute('aria-current')
    open = item?.key
    choices.id = item && isByHand ? page.idOf(item) : ''
    keepChoices(choices, page.defaults)
    if (!item) {
      headShown = undefined
      fill(paneHead)
      fill(paneBody, nothing(page.icon, page.pickHint))
      box.classList.remove('reading')
      return
    }
    const row = rowOf(open)
    row?.setAttribute('aria-current', 'true')
    row?.scrollIntoView({ block: 'nearest' })
    drawHead()
    fill(paneBody, page.body(item))
    pane.scrollTop = 0
    if (item.status !== 'new') return
    if (isByHand) return void page.mark(item, 'seen')
    seenTimer = setTimeout(() => {
      if (document.hasFocus() && itemOf(open)?.status === 'new')
        page.mark(item, 'seen')
    }, SEEN_AFTER_MS)
  }

  /** Marks what is open and goes on to the next one if it leaves the list */
  function mark(status) {
    const item = itemOf(open)
    if (!item) return
    const before = item.status
    const at = listed.indexOf(open)
    const next = listed[at + 1] ?? listed[at - 1]
    page.mark(item, status)
    const isGone = !listed.includes(item.key)
    if (isGone) go(next)
    page.told(item, status, () => {
      page.mark(item, before)
      if (isGone) go(item.key, true)
    })
  }

  const step = (by) => {
    const next = listed[listed.indexOf(open) + by]
    if (next) go(next, true)
  }
  const does = ({ status, run }) => (run ? run(leave) : mark(status))
  /** After what is open was deleted */
  const leave = (at) => go(listed[at] ?? listed.at(-1))

  function drawHead() {
    const item = itemOf(open)
    if (!item) return
    const at = listed.indexOf(open)
    const shows = [open, item.status, at, listed.length].join()
    if (shows === headShown) return
    headShown = shows
    fill(
      paneHead,
      button({ icon: 'left', look: 'quiet back', text: 'List' }, () =>
        box.classList.remove('reading')
      ),
      page.head(item),
      el(
        'div.walk',
        {},
        button(
          {
            ...{ icon: 'up', look: 'quiet', title: 'The one before (K)' },
            disabled: at <= 0,
          },
          () => step(-1)
        ),
        at >= 0 && el('span', {}, `${at + 1} of ${listed.length}`),
        button(
          {
            ...{ icon: 'down', look: 'quiet', title: 'The next one (J)' },
            disabled: at >= listed.length - 1,
          },
          () => step(1)
        )
      ),
      el(
        'div.actions',
        {},
        page.actions(item, listed.indexOf(open)).map((action) =>
          button(
            {
              ...{ text: action.text, icon: action.icon, look: action.look },
              ...{ keys: action.keys, title: action.title },
            },
            () => does(action)
          )
        )
      )
    )
  }

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || isDialogOpen()) return
    const isTyping = e.target.matches('input, select, textarea')
    if (isTyping) {
      if (e.key !== 'Escape' || e.target !== search) return
      search.value = ''
      search.blur()
      return choose({ find: '' })
    }
    const isInList = list.contains(e.target)
    const by =
      { j: 1, k: -1 }[e.key] ??
      (isInList && { ArrowDown: 1, ArrowUp: -1 }[e.key])
    const item = itemOf(open)
    const action =
      item &&
      page
        .actions(item, listed.indexOf(open))
        .find(({ keys }) => keys?.toLowerCase() === e.key)
    if (e.key === '/') search.focus()
    else if (by) step(by)
    else if (action) does(action)
    else return
    e.preventDefault()
  }
  document.addEventListener('keydown', onKey)

  return {
    show(next) {
      const isFirst = !items
      items = next
      if (isFirst) {
        const asked =
          choices.id && items.find((item) => page.idOf(item) === choices.id)
        if (asked && !isShown(asked)) choices = { ...choices, show: 'all' }
        draw()
        box.classList.toggle('reading', !!asked)
        go(asked ? asked.key : listed[0], !!asked)
        return
      }
      draw()
      if (open) drawHead()
      else if (listed.length) go(listed[0])
    },
    close() {
      clearTimeout(seenTimer)
      document.removeEventListener('keydown', onKey)
    },
  }

  function isShown(item) {
    return page.tabs.find(([value]) => value === choices.show)?.[2](item)
  }
}
