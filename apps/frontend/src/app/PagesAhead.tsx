import { Offscreen } from '@genshin-optimizer/common/ui'
import { isDev } from '@genshin-optimizer/common/util'
import type { ReactNode } from 'react'
import {
  Component,
  memo,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  matchPath,
  NavigationType,
  UNSAFE_LocationContext as LocationContext,
} from 'react-router-dom'
import { whenIdle } from './whenIdle'

type Place = NonNullable<
  Parameters<typeof LocationContext.Provider>[0]['value']
>

export type AheadPage = {
  /** Where the menu's link to it goes */
  path: string
  /** Its addresses, if not that one alone */
  pattern?: string
  /** Fetches its code, and what it shows with other data: it is drawn once they are here */
  load: () => Promise<unknown>
}

/** A page on screen, or one drawn ahead */
type Slot = {
  id: number
  /** `undefined`: a page that is never drawn ahead */
  page: AheadPage | undefined
  ahead: boolean
}
type Slots = {
  /** Of the newest slot */
  lastId: number
  data: unknown
  shown: Slot
  /** Out of sight, for the next visit */
  ahead: readonly Slot[]
  /** Those of them that are done */
  drawn: readonly number[]
  /** Pages that threw while they were drawn: they are left for the visit */
  failed: readonly AheadPage[]
}

const isPlain = ({ location: { search, hash, state } }: Place) =>
  !search && !hash && !state

/**
 * Shows the page of the current address. A fresh copy of each of the `pages` is drawn ahead, out of
 * sight, while the browser is idle: switching to it only has to show it. A page that is left is
 * dropped as ever (its search, its open dialogs), and a new copy of it drawn.
 */
export function PagesAhead({
  pages,
  on,
  data,
  waiting,
  children,
}: {
  /** The most visited first */
  pages: readonly AheadPage[]
  /** From when on pages are drawn ahead */
  on: boolean
  /** The data the pages show: copies drawn from others are dropped */
  data: unknown
  /** Shown while a page loads */
  waiting: ReactNode
  /** The page at an address, `content` in its column */
  children: (
    pathname: string,
    content: (page: ReactNode) => ReactNode
  ) => ReactNode
}) {
  const here = useContext(LocationContext)
  const { pathname } = here.location
  const page = pages.find(({ path, pattern = path }) =>
    matchPath(pattern, pathname)
  )
  const [saved, setSlots] = useState<Slots>(() => ({
    lastId: 0,
    data,
    shown: { id: 0, page, ahead: false },
    ahead: [],
    drawn: [],
    failed: [],
  }))
  let slots = saved
  if (slots.shown.page !== page || slots.data !== data) {
    slots = moved(slots, page, data)
    setSlots(slots)
  }
  const { shown, ahead, drawn, failed } = slots

  const next =
    // (React's checks in development would run a hidden page's layout effects)
    on && !isDev && ahead.length === drawn.length
      ? pages.find(
          (candidate) =>
            candidate !== shown.page &&
            !failed.includes(candidate) &&
            !ahead.some((slot) => slot.page === candidate)
        )
      : undefined
  useEffect(() => {
    if (!next) return undefined
    let dropped = false
    const add = () => {
      if (!dropped) setSlots((slots) => withAhead(slots, next, shown))
    }
    const cancel = whenIdle(() => {
      // (offline: a failed import would reload the page, see main.tsx)
      if (navigator.onLine) next.load().then(add, () => undefined)
    })
    return () => {
      dropped = true
      cancel()
    }
  }, [next, shown])

  const onDrawn = useCallback(
    (id: number) =>
      setSlots((slots) =>
        slots.ahead.some((slot) => slot.id === id)
          ? { ...slots, drawn: [...slots.drawn, id] }
          : slots
      ),
    []
  )
  const onFailed = useCallback(
    (id: number) =>
      setSlots((slots) => {
        const failed = slots.ahead.find((slot) => slot.id === id)?.page
        if (!failed) return slots
        return { ...without(slots, id), failed: [...slots.failed, failed] }
      }),
    []
  )
  const places = useMemo(
    () => new Map(pages.map((page) => [page, placeOf(page.path)])),
    [pages]
  )
  return (
    <>
      {[shown, ...ahead].map((slot) => {
        const own = slot.page && places.get(slot.page)
        const plain =
          slot !== shown || (isPlain(here) && pathname === slot.page?.path)
        return (
          <PageSlot
            key={slot.id}
            slot={slot}
            hidden={slot !== shown}
            // (the same object for a page drawn ahead and then shown: nothing in it is drawn again)
            place={slot.ahead && own && plain ? own : here}
            waiting={waiting}
            onDrawn={onDrawn}
            onFailed={onFailed}
          >
            {children}
          </PageSlot>
        )
      })}
    </>
  )
}

const placeOf = (pathname: string): Place => ({
  location: { pathname, search: '', hash: '', state: null, key: 'default' },
  navigationType: NavigationType.Pop,
})

/** The slots once `page` is the one to show */
function moved(
  slots: Slots,
  page: AheadPage | undefined,
  data: unknown
): Slots {
  const lastId = slots.lastId + 1
  const visit = { id: lastId, page, ahead: false }
  if (slots.data !== data)
    return {
      lastId,
      data,
      shown: slots.shown.page === page ? slots.shown : visit,
      ahead: [],
      drawn: [],
      failed: slots.failed,
    }
  const copy = slots.ahead.find((slot) => slot.page === page)
  return {
    ...(copy ? without(slots, copy.id) : slots),
    lastId,
    // (one that is still being drawn is dropped: the page is then drawn as it is opened)
    shown: copy && slots.drawn.includes(copy.id) ? copy : visit,
  }
}

function without(slots: Slots, id: number): Slots {
  return {
    ...slots,
    ahead: slots.ahead.filter((slot) => slot.id !== id),
    drawn: slots.drawn.filter((drawn) => drawn !== id),
  }
}

function withAhead(slots: Slots, page: AheadPage, shown: Slot): Slots {
  if (slots.shown !== shown || slots.ahead.some((slot) => slot.page === page))
    return slots
  const lastId = slots.lastId + 1
  return {
    ...slots,
    lastId,
    ahead: [...slots.ahead, { id: lastId, page, ahead: true }],
  }
}

const PageSlot = memo(function PageSlot({
  slot: { id, ahead },
  hidden,
  place,
  waiting,
  onDrawn,
  onFailed,
  children,
}: {
  slot: Slot
  hidden: boolean
  place: Place
  waiting: ReactNode
  onDrawn: (id: number) => void
  onFailed: (id: number) => void
  children: (
    pathname: string,
    content: (page: ReactNode) => ReactNode
  ) => ReactNode
}) {
  const { pathname } = place.location
  const page = useMemo(
    () => (
      <LocationContext.Provider value={place}>
        {children(pathname, (page) =>
          // (a page that is opened as it loads leaves the one before it on screen meanwhile)
          ahead ? (
            <Suspense fallback={waiting}>
              {page}
              <Drawn id={id} onDrawn={onDrawn} />
            </Suspense>
          ) : (
            page
          )
        )}
      </LocationContext.Provider>
    ),
    [place, pathname, children, ahead, waiting, id, onDrawn]
  )
  return (
    <AheadBoundary hidden={hidden} onError={() => onFailed(id)}>
      <Offscreen hidden={hidden}>{page}</Offscreen>
    </AheadBoundary>
  )
})

function Drawn({ id, onDrawn }: { id: number; onDrawn: (id: number) => void }) {
  useEffect(() => onDrawn(id), [id, onDrawn])
  return null
}

/**
 * A page that throws while it is drawn ahead is dropped: nobody asked for it, and once opened it
 * says so itself. The app's own boundary takes the errors of the page on screen.
 */
class AheadBoundary extends Component<{
  hidden: boolean
  onError: () => void
  children: ReactNode
}> {
  constructor(props: AheadBoundary['props']) {
    super(props)
    // (React looks for it as something throws)
    Object.defineProperty(this, 'componentDidCatch', {
      get: () => (this.props.hidden ? this.props.onError : undefined),
    })
  }
  override render() {
    return this.props.children
  }
}
