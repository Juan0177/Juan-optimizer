import {
  device,
  FROM_KEY,
  isApp,
  isCounted,
  navigationType,
  ownReferrer,
  readStored,
  send,
  store,
  withoutWww,
} from './browser'
import { usageUrl } from './early'
import type { GuideNumber, GuidePost } from './post'
import { languageOf } from './post'
import { noteGuest } from './seen'
import { IN_USE, VISIT_ENDS } from './visitTimes'

/** This tab's visit of the guides */
const VISIT_KEY = 'stellar-guides'
interface Visit {
  from?: string
  /** When it was last seen */
  at: number
}
type View = Pick<GuidePost['guide'], 'who' | 'from' | 'isEntry'>

const SECOND = 1000
/** Who leaves sooner did not find what they looked for */
const STAYED = 10 * SECOND
/** Less time in use is not worth a post of its own */
const WORTH_TELLING = 5 * SECOND

/** The address of a page that does not exist, unless it says more than one of ours would */
function wanted() {
  const path = location.pathname.toLowerCase().replace(/\/$/, '')
  return /^(\/[a-z\d-]{1,40}){1,3}$/.test(path) ? path : ''
}

function cameFrom(): { from?: string; isInside?: boolean } {
  const own = ownReferrer()
  if (own) return isApp(own) ? { from: 'app' } : { isInside: true }
  if (navigationType() !== 'navigate' || !document.referrer) return {}
  const host = withoutWww(new URL(document.referrer).host)
  // (the address with www sends on to this one: the page's head has kept where that was from)
  return host === withoutWww(location.host)
    ? { from: readStored<string>('sessionStorage', FROM_KEY) }
    : { from: host }
}

/**
 * Counts the looks at a guide, by the same rules as the app counts its visits (visit.ts). `page`: its
 * address. `calculated`: the event a calculator has on its document with each answer. It runs at the
 * end of each of them (countTag in apps/frontend/seo/shell.mts).
 */
export function countGuide(page: string, calculated: string) {
  const url = usageUrl()
  if (!url || !isCounted()) return
  const name =
    page === '404.html' ? `missing${wanted()}` : page.replace(/\/$/, '')

  let source: ReturnType<typeof cameFrom> | undefined
  let view: View | undefined
  let news: Partial<Record<GuideNumber, number>> = {}
  /** Time in use, in ms: of this look, and what was told of it */
  let used = 0
  let told = 0
  let hasStayed = false
  let hasGone = false
  let isShown = false
  let lastInput = 0
  let lastSpent = 0
  let stays: ReturnType<typeof setTimeout> | undefined

  const add = (what: GuideNumber) => {
    news[what] = (news[what] ?? 0) + 1
  }

  function open() {
    // (only the page's first look came by its link)
    source = source ? {} : cameFrom()
    const kept = readStored<Visit>('sessionStorage', VISIT_KEY)
    const visit = kept && Date.now() - kept.at < VISIT_ENDS ? kept : undefined
    const isEntry = !visit && !source.isInside
    const { from } = visit ?? source
    const { who, isFirstToday } = noteGuest(isEntry)
    view = { who, ...(from && { from }), isEntry }
    news = { views: 1, ...(isFirstToday && { visitors: 1 }) }
    used = told = 0
    hasStayed = hasGone = false
    keep()
  }

  function keep() {
    const visit: Visit = { from: view?.from, at: Date.now() }
    store('sessionStorage', VISIT_KEY, visit)
  }

  function spend() {
    const now = Date.now()
    const until = Math.min(now, lastInput + IN_USE)
    if (isShown) used += Math.max(0, until - lastSpent)
    lastSpent = now
  }

  function tell() {
    const more = used - told
    if (!view || (!Object.keys(news).length && more < WORTH_TELLING)) return
    const post: GuidePost = {
      guide: {
        page: name,
        lang: languageOf(navigator.language || ''),
        shown: document.documentElement.lang,
        device: device(),
        ...view,
        ...news,
        seconds: Math.round(more / SECOND),
      },
    }
    news = {}
    told = used
    void send(url, JSON.stringify(post))
  }

  function stay() {
    if (hasStayed) return
    hasStayed = true
    clearTimeout(stays)
    add('stayed')
  }

  function show() {
    if (isShown) return
    isShown = true
    if (!view || Date.now() - lastSpent > VISIT_ENDS) open()
    lastInput = lastSpent = Date.now()
    if (hasStayed) return
    stays = setTimeout(() => {
      spend()
      stay()
      tell()
    }, STAYED - used)
  }

  function hide() {
    if (!isShown) return
    spend()
    isShown = false
    clearTimeout(stays)
    keep()
    tell()
  }

  const look = () => (document.visibilityState === 'hidden' ? hide() : show())
  const touch = () => {
    spend()
    lastInput = Date.now()
  }
  const follow = ({ target, button }: MouseEvent) => {
    const link = (target as Element | null)?.closest?.('a')
    if (button > 1 || link?.host !== location.host) return
    if (link.pathname === location.pathname) return
    stay()
    if (hasGone || !isApp(link.pathname)) return
    hasGone = true
    add('toApp')
  }

  document.addEventListener('visibilitychange', look)
  addEventListener('pagehide', hide)
  addEventListener('pageshow', ({ persisted }) => {
    if (!persisted) return
    // (gone back to: another look at it, as if it had been loaded again)
    hide()
    view = undefined
    look()
  })
  document.addEventListener('click', follow, true)
  document.addEventListener('auxclick', follow, true)
  document.addEventListener(calculated, () => add('calculated'))
  for (const input of [
    'pointerdown',
    'keydown',
    'wheel',
    'touchmove',
    'scroll',
  ])
    addEventListener(input, touch, { passive: true, capture: true })
  look()
}
