import type {
  TeamOptPicks,
  TeamOptPickView,
  TeamOptResult,
} from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import type { ComponentProps, ReactNode } from 'react'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { type Live, useNewLive, useWhenCalm } from './livePick'
import { TeamOptResults } from './TeamOptResults'

/** Equipment picked in the members' inspectors, and the team with it once worked out */
export interface TeamPicked {
  picks: TeamOptPicks
  view?: TeamOptPickView
  /** They could not be worked out (no build of theirs meets the minimums): the run's team is shown */
  isRunShown?: boolean
}

/** What the inspector and top builds get of the picks: ahead of the page around them */
export interface TeamPicking extends TeamPicked {
  /** The team's damage shown: a picked row's, until its team is worked out */
  total: Live<number | undefined>
  onPicks: (picks: TeamOptPicks) => void
  /** `done`: its rankings are known too */
  onView: (view: TeamOptPickView | undefined, done: boolean) => void
}

/**
 * The result with the equipment picked in its inspectors. The picks live here: a click draws the
 * result again, and the page around it (`onPage`: its timeline, rotation and charts, costly to
 * draw) only once the picks have settled. `page` set by the page itself replaces them at once.
 */
export function PickedTeamResults({
  page,
  onPage,
  run,
  runTime,
  compared,
  result,
  runTeamOpt,
  rotationTime,
  inspector,
  supplement,
  ...props
}: Omit<
  ComponentProps<typeof TeamOptResults>,
  'inspector' | 'supplement' | 'picked' | 'total' | 'totalTime'
> & {
  page: TeamPicked
  onPage: (picked: TeamPicked) => void
  /** The run's own result (`result`: the one the page shows, with its picks) */
  run: TeamOptResult
  /** Its rotation time */
  runTime?: number
  /** The page shows another gear comparison: no picks of its own then */
  compared?: boolean
  inspector: (picking: TeamPicking) => ReactNode
  /** The best teams and charts under it */
  supplement: (picking: TeamPicking) => ReactNode
}) {
  const [live, setLive] = useState(page)
  // (its own picks come back from the page: a click since is not taken back by them)
  const sent = useRef(new WeakSet<TeamPicked>())
  const [seen, setSeen] = useState(page)
  if (page !== seen) {
    setSeen(page)
    if (!sent.current.has(page)) setLive(page)
  }
  const latest = useRef(live)
  latest.current = live
  const { settle, cancel } = useWhenCalm((next: TeamPicked) => {
    sent.current.add(next)
    onPage(next)
  })
  const total = useNewLive<number | undefined>(() => undefined)
  useEffect(() => {
    if (sent.current.has(page)) return
    cancel()
    total.set(undefined)
  }, [page, cancel, total])
  const [caughtUp, setCaughtUp] = useState<{ at?: number }>()
  useEffect(() => {
    if (caughtUp && total.get() === caughtUp.at) total.set(undefined)
  }, [total, caughtUp])
  const onPicks = useCallback(
    (picks: TeamOptPicks) => {
      cancel()
      startTransition(() => setLive(({ view }) => ({ picks, view })))
    },
    [cancel]
  )
  const onView = useCallback(
    (view: TeamOptPickView | undefined, done: boolean) => {
      const { picks, view: before } = latest.current
      const isRunShown = done && !view && Object.keys(picks).length > 0
      const next =
        before === view && !isRunShown
          ? latest.current
          : { picks, view, ...(isRunShown && { isRunShown }) }
      const at = total.get()
      startTransition(() => {
        setLive(next)
        if (done) setCaughtUp({ at })
      })
      if (done) settle(next)
    },
    [settle, total]
  )
  const hasPicks = !!compared || Object.keys(live.picks).length > 0
  const ahead = live !== page
  const view = hasPicks ? live.view : undefined
  const shown = useMemo(
    () => (ahead ? (view ? { ...run, ...view } : run) : result),
    [ahead, view, run, result]
  )
  const shownTime = ahead ? (view?.rotationTime ?? runTime) : rotationTime
  const shownTeamOpt = useMemo((): TeamOpt => {
    if (!ahead) return runTeamOpt
    const attacks = view?.attacks ?? run.attacks
    return {
      ...runTeamOpt,
      ...(attacks && { attacks }),
      rotationTime: shownTime,
    }
  }, [ahead, runTeamOpt, view, run, shownTime])
  const picking = { ...live, total, onPicks, onView }
  return (
    <TeamOptResults
      {...props}
      result={shown}
      runTeamOpt={shownTeamOpt}
      rotationTime={shownTime}
      total={total}
      totalTime={runTime}
      picked={hasPicks && !live.isRunShown}
      inspector={inspector(picking)}
      supplement={supplement(picking)}
    />
  )
}
