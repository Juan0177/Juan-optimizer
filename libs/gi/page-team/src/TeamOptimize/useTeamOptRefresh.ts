import type {
  TeamOptResult,
  TeamOptRunJob,
} from '@genshin-optimizer/engine/optimizers/team'
import {
  recalculateTeamOpt,
  startTeamOptWorker,
  TeamOptWorkerUnavailable,
} from '@genshin-optimizer/engine/optimizers/team'
import type { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { nextPaint } from '@genshin-optimizer/gi/solver'
import { useEffect, useRef, useState } from 'react'
import type { RunFailure } from './runFailure'
import { runFailureOf } from './runFailure'

type RefreshJob = TeamOptRunJob & {
  refreshFrom: NonNullable<TeamOptRunJob['refreshFrom']>
}

/** A score preview belongs to one gear selection and one set of live inputs. */
export function useTeamOptRefresh(
  database: ArtCharDatabase,
  inputs: object | undefined
) {
  const [state, setState] = useState<{
    inputs: object
    running?: boolean
    result?: TeamOptResult
    error?: RunFailure
  }>()
  const latest = useRef(inputs)
  const stop = useRef<() => void>()
  useEffect(() => {
    latest.current = inputs
    return () => stop.current?.()
  }, [inputs])

  const run = async (job: RefreshJob) => {
    if (!inputs) return
    stop.current?.()
    let cancelled = false
    let stopWorker: (() => void) | undefined
    stop.current = () => {
      cancelled = true
      stopWorker?.()
    }
    const current = () => !cancelled && latest.current === inputs
    const show = (result: TeamOptResult) => {
      if (current()) setState({ inputs, result })
    }
    setState({ inputs, running: true })
    try {
      await nextPaint()
      if (!current()) return
      try {
        const worker = startTeamOptWorker(database, job, {
          onResult: show,
          onProgress: () => {},
          onOptions: () => {},
        })
        stopWorker = worker.stop
        await worker.done
      } catch (error) {
        if (!(error instanceof TeamOptWorkerUnavailable)) throw error
        if (current()) show(recalculateTeamOpt(database, job, job.refreshFrom))
      }
    } catch (error) {
      if (current())
        setState({
          inputs,
          error: runFailureOf(error),
        })
    } finally {
      if (current()) stop.current = undefined
    }
  }
  const reset = () => {
    stop.current?.()
    stop.current = undefined
    setState(undefined)
  }
  return { state: state?.inputs === inputs ? state : undefined, run, reset }
}
