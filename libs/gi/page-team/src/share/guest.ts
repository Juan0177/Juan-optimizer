import { SandboxStorage } from '@genshin-optimizer/common/database'
import type { GenderKey } from '@genshin-optimizer/gi/consts'
import { ArtCharDatabase, packTeamAttacks } from '@genshin-optimizer/gi/db'
import { isGuideTeam, TeamShareError } from '@genshin-optimizer/gi/ui'
import type { i18n } from 'i18next'
import { useEffect, useRef, useState } from 'react'
import { calculateOnOpen } from '../TeamOptimize/calculateOnOpen'
import { saveDrafts } from '../TeamOptimize/rotationStore'
import { importTeamFromLink } from '../teamLinkApply'
import { addOwnTeam } from './addOwnTeam'
import { isGiven, shareData } from './linkData'
import { ownTeamOf } from './makeLink'
import type { OwnTeam, SharedTab } from './ownTeam'
import { readSharedTeam } from './ownTeam'

/*
 * A shared team is opened in a database of its own, kept in memory: the player's characters, weapons
 * and artifacts and that one team. The team's pages work on it as on any other, and nothing done
 * there reaches the player's own database.
 */
export interface Guest {
  database: ArtCharDatabase
  teamId: string
  tab: SharedTab
}
export type GuestState =
  | { status: 'loading' | 'gone' | 'failed' }
  /** A link for the import page: more than one team, or one that can't be read */
  | { status: 'import'; payload: string }
  | ({ status: 'ready' } & Guest)

const TEAM_ID = /^team_shared-([A-Za-z\d]+(?:-[a-z]+)*)(-\d+)?$/
/** The short link's id in the id of a team opened by one, or made from it there */
export const shareIdOfTeam = (teamId: string | undefined) =>
  TEAM_ID.exec(teamId ?? '')?.[1]

const OWN = /^(db_ver|dbIndex|dbMeta|(char|charMeta|weapon|artifact)_.*)$/
function guestDatabase(own: ArtCharDatabase, shareId: string) {
  const database = new ArtCharDatabase(
    own.dbIndex,
    new SandboxStorage(
      Object.fromEntries(own.storage.entries.filter(([key]) => OWN.test(key)))
    )
  )
  // (the address of a team opened here says which link it is from, also of a copy or a variant)
  let made = 0
  database.teams.generateKey = () =>
    `team_shared-${shareId}${made++ ? `-${made}` : ''}`
  return database
}

/** In this browser tab: a reload, or a phone that let the tab go, costs no changes */
const keptAt = (shareId: string) => `stellar-shared-${shareId}`
export function keepGuest(shareId: string, { database, teamId, tab }: Guest) {
  if (!database.teams.get(teamId)) return
  const { team, results } = ownTeamOf(database, teamId, { withResults: true })
  const packed = { team: packTeamAttacks(team), tab }
  for (const own of [{ ...packed, results }, packed])
    try {
      sessionStorage.setItem(keptAt(shareId), JSON.stringify(own))
      return
    } catch {
      // (no room for the results too, or none at all)
    }
}
function keptGuest(own: ArtCharDatabase, shareId: string): Guest | undefined {
  try {
    const kept = sessionStorage.getItem(keptAt(shareId))
    if (!kept) return undefined
    const database = guestDatabase(own, shareId)
    const team = JSON.parse(kept) as OwnTeam
    const teamId = addOwnTeam(database, team)
    if (!teamId) return undefined
    return calculated({ database, teamId, tab: team.tab ?? 'optimize' })
  } catch {
    return undefined
  }
}
function forgetGuest(shareId: string) {
  try {
    sessionStorage.removeItem(keptAt(shareId))
  } catch {
    // storage unavailable
  }
}

/** What it has no results for is worked out by itself once it is on the page */
function calculated(guest: Guest): Guest {
  const { database, teamId, tab } = guest
  calculateOnOpen(database, teamId)
  if (tab === 'kqm') calculateOnOpen(database, teamId, tab)
  return guest
}

async function openShared(
  own: ArtCharDatabase,
  shareId: string,
  settings: { i18n: i18n; gender: GenderKey; buildName: string }
): Promise<GuestState> {
  const kept = keptGuest(own, shareId)
  if (kept) return { status: 'ready', ...kept }
  const { payload, link, own: whole } = readSharedTeam(await shareData(shareId))
  const [{ team } = { team: undefined }, ...others] = link.teams
  if (!team || others.length) return { status: 'import', payload }
  const database = guestDatabase(own, shareId)
  const teamId =
    (whole && addOwnTeam(database, whole)) ||
    (await importTeamFromLink(database, team, {
      ...settings,
      source: link.source,
    }))
  // (a guide's or the DPS calculator's team has its numbers on the KQM tab)
  const isCalculated = isGuideTeam(shareId) || isGiven(shareId)
  const tab = whole?.tab ?? (isCalculated ? 'kqm' : 'optimize')
  return { status: 'ready', ...calculated({ database, teamId, tab }) }
}

/** What was opened in this visit, as it is now: it is still there after another page */
const opened = new Map<string, Promise<GuestState>>()
const OPENED_KEPT = 3

/** The shared team of a short link; `startOver` opens it again as it was shared */
export function useGuest(
  own: ArtCharDatabase,
  shareId: string,
  settings: { i18n: i18n; gender: GenderKey; buildName: string }
) {
  const [attempt, setAttempt] = useState(0)
  const of = `${shareId}:${attempt}`
  const [found, setFound] = useState<{ of: string; state: GuestState }>()
  // (opened once, with what there is then)
  const latest = useRef({ own, settings })
  latest.current = { own, settings }
  useEffect(() => {
    let left = false
    const before = opened.get(shareId)
    const { own, settings } = latest.current
    const opening =
      before ??
      openShared(own, shareId, settings).catch((error): GuestState => {
        opened.delete(shareId)
        if (error instanceof TeamShareError)
          return { status: error.why === 'gone' ? 'gone' : 'failed' }
        console.error(error)
        return { status: 'failed' }
      })
    opened.delete(shareId)
    opened.set(shareId, opening)
    for (const key of [...opened.keys()].slice(0, -OPENED_KEPT))
      opened.delete(key)
    void opening.then((state) => {
      if (!left) setFound({ of, state })
    })
    return () => {
      left = true
    }
  }, [shareId, of])
  /** Opens it again as it was shared; gives back what brings the changes back */
  const startOver = () => {
    saveDrafts()
    const before = opened.get(shareId)
    opened.delete(shareId)
    forgetGuest(shareId)
    setAttempt((n) => n + 1)
    return () => {
      if (before) opened.set(shareId, before)
      setAttempt((n) => n + 1)
    }
  }
  const state: GuestState =
    found?.of === of ? found.state : { status: 'loading' }
  return { state, startOver }
}
