import { section } from '@genshin-optimizer/common/react-util'
import { afterPaint, useOptimisticValue } from '@genshin-optimizer/common/ui'
import type { EvaluationSettings } from '@genshin-optimizer/engine/optimizers/team'
import { previewEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  BuffRef,
  MemberPageState,
  RunAttackState,
} from '@genshin-optimizer/engine/team'
import {
  buffStateKey,
  memberPage,
  setMemberPageState,
  switchCopies,
  teamOptMembers,
  withAttackStates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOpt } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { getTeamDataCalc } from '@genshin-optimizer/gi/ui'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { Typography } from '@mui/material'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Disclosure, hairline } from '../TeamOptimize/ui'
import { BuffBoard } from './BuffBoard'
import { BuffRow, COUNTS } from './BuffRow'
import type { BuffEntry } from './entries'
import { buffEntries } from './entries'

interface Listed {
  entry: BuffEntry & { ref: BuffRef }
  state: MemberPageState
  /** What it adds to the team's damage at best, as a part of it (undefined: being worked out) */
  worth: number | undefined
}

/** (an element to choose is worth something in some of its states only; of stacks the last is best) */
export const statesToTry = (states: BuffEntry['states']) =>
  (states.length > 5 ? states.slice(-1) : states).map(({ value }) => value)

/** What a buff adds at best, given each state's change from off; at worst where none of them adds */
export const atBest = (changes: readonly number[]) => {
  const best = Math.max(0, ...changes)
  return best < COUNTS ? Math.min(best, ...changes) : best
}

/**
 * The buffs that count as they are set by hand, each with what it is worth: every one for attacks
 * entered by hand; with a written rotation those on the enemy's HP while it has none, and any set
 * by hand before. Those that change nothing are left out.
 */
export const BuffSwitches = section(function BuffSwitches({
  teamId,
  teamData,
  teamOpt,
  settings,
  attackStates,
  disabled,
}: {
  teamId: string
  teamData: TeamData
  teamOpt: TeamOpt
  /** What the team's damage was last found with */
  settings: EvaluationSettings | undefined
  /** The bonuses the fight decides, by the enemy's HP */
  attackStates: readonly RunAttackState[] | undefined
  disabled: boolean
}) {
  const { t } = useTranslation('page_team')
  const [open, setOpen] = useState(false)
  const allByHand = !teamOpt.rotationBuffs
  const { listed, counted } = useSwitches(
    teamId,
    teamData,
    teamOpt,
    // (attacks entered by hand have a switch for every buff: worked out once they are looked at)
    disabled || (allByHand && !open) ? undefined : settings,
    attackStates
  )
  if (!listed.length && !(allByHand && open)) return null
  const first = Object.keys(teamData)[0] as CharacterKey
  const on = listed.filter(({ state }) => state.value).length
  return (
    <Disclosure
      label={
        allByHand
          ? t('buffs.byHand', 'Team buffs')
          : t('buffs.untold', 'Buffs the rotation can’t tell')
      }
      count={
        on > 0
          ? t('buffs.on', { defaultValue: '{{count}} on', count: on })
          : undefined
      }
      info={
        allByHand
          ? t(
              'buffs.byHandInfo',
              'Nothing says when a buff is on for attacks entered by hand, so you set them here. With a written rotation each one is timed for you.'
            )
          : t(
              'buffs.untoldInfo',
              'The rotation times every other buff. When one of these is on, it counts for the whole rotation. For a bonus on the enemy’s HP, give the enemy HP: it then counts for its part of the fight.'
            )
      }
      open={open}
      onToggle={() => setOpen((open) => !open)}
      sx={{ ml: -0.25, pt: 1.5, borderTop: hairline }}
    >
      {listed.length ? (
        <BuffBoard buffs={listed}>
          {(row) => (
            <SwitchRow
              key={row.entry.key}
              {...row}
              teamId={teamId}
              // (whose page it is set from makes no difference: nothing times it)
              characterKey={first}
              data={
                counted?.[row.entry.owner === 'team' ? first : row.entry.owner]
                  ?.target
              }
              disabled={disabled}
            />
          )}
        </BuffBoard>
      ) : (
        <Typography sx={{ fontSize: 13, color: 'text.secondary' }}>
          {t('buffs.none', 'No buff changes the damage of these attacks.')}
        </Typography>
      )}
    </Disclosure>
  )
})

/** The switches that can count, but for those that turn out to change nothing, and the team with them */
function useSwitches(
  teamId: string,
  teamData: TeamData,
  teamOpt: TeamOpt,
  settings: EvaluationSettings | undefined,
  attackStates: readonly RunAttackState[] | undefined
): { listed: Listed[]; counted: TeamData | undefined } {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [worth, setWorth] = useState<ReadonlyMap<string, number>>(new Map())
  // (one turned off here stays, to be turned on again)
  const known = useRef(worth)
  known.current = worth
  const entries = useMemo(
    () => buffEntries(teamData).flatMap((group) => group.entries),
    [teamData]
  )
  const { candidates, counted } = useMemo(() => {
    const members = teamOptMembers(database, teamId)
    const pages = members.flatMap(
      ({ characterKey }) => memberPage(database, teamId, characterKey, []) ?? []
    )
    const byFight = new Set(attackStates?.map(buffStateKey))
    const candidates = entries.flatMap((entry) => {
      const { ref } = entry
      if (!ref || !pages.length || byFight.has(buffStateKey(ref))) return []
      const states = pages.map((page) => page.stateOf(ref))
      const [state] = states
      const counts =
        !states.some(({ timed }) => timed) &&
        (!teamOpt.rotationBuffs ||
          state.byHand ||
          // (a weapon's and a set's are with them, in their own dialogs)
          (state.automatic.from === 'enemyHp' && !entry.item) ||
          !!known.current.get(entry.key))
      return counts ? [{ entry: { ...entry, ref }, state }] : []
    })
    return {
      candidates,
      // (as a member's page counts it: `teamData` has only what is set by hand)
      counted: candidates.length
        ? getTeamDataCalc(
            database,
            teamId,
            gender,
            members[0].teamCharId,
            0,
            undefined,
            undefined,
            undefined,
            false
          )
        : undefined,
    }
  }, [database, teamId, gender, teamOpt, entries, attackStates])
  useEffect(() => {
    if (!settings || !candidates.length) return undefined
    let cancelled = false
    const damage = (of: EvaluationSettings) =>
      previewEvaluation(database, teamId, gender, of, () => cancelled).then(
        (evaluation) => evaluation?.total,
        () => undefined
      )
    const timer = setTimeout(async () => {
      const members = teamOptMembers(database, teamId)
      const next = new Map<string, number>()
      const now = await damage(settings)
      for (const { entry, state } of candidates) {
        if (cancelled) return
        const copies = switchCopies(entry.ref, members)
        const damageIn = async (value: string) =>
          (value === state.value
            ? now
            : await damage(inState(settings, copies, value))) || 0
        const off = await damageIn('')
        const changes: number[] = []
        if (off)
          for (const value of statesToTry(entry.states))
            changes.push((await damageIn(value)) / off - 1)
        next.set(entry.key, atBest(changes))
      }
      if (!cancelled) setWorth(next)
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [database, gender, teamId, candidates, settings])
  const listed = useMemo(
    () =>
      candidates
        .map((row) => ({ ...row, worth: worth.get(row.entry.key) }))
        .filter(({ worth, state }) =>
          worth === undefined
            ? // (one left on by hand is there once it is known to count)
              !teamOpt.rotationBuffs || state.automatic.from === 'enemyHp'
            : Math.abs(worth) >= COUNTS
        ),
    [candidates, worth, teamOpt.rotationBuffs]
  )
  return { listed, counted }
}

/** The settings with a buff in another state: its member's switch, or the team's on each attack */
function inState(
  settings: EvaluationSettings,
  copies: readonly BuffRef[],
  value: string
): EvaluationSettings {
  const team = copies.filter(({ owner }) => owner === 'team')
  const conditionals = { ...settings.conditionalOverrides }
  for (const { owner, path } of copies) {
    if (owner === 'team') continue
    const [item, cond] = path
    const own = conditionals[owner]
    conditionals[owner] = { ...own, [item]: { ...own?.[item], [cond]: value } }
  }
  return {
    ...settings,
    conditionalOverrides: conditionals,
    attacks: team.length
      ? withAttackStates(
          settings.attacks,
          team.map(({ owner, path }) => ({ owner, path: [...path], value }))
        )
      : settings.attacks,
  }
}

const SwitchRow = memo(function SwitchRow({
  teamId,
  characterKey,
  entry,
  state,
  data,
  worth,
  disabled,
}: Listed & {
  teamId: string
  characterKey: CharacterKey
  data: UIData | undefined
  disabled: boolean
}) {
  const database = useDatabase()
  const [value, select] = useOptimisticValue(state.value, false)
  return (
    <BuffRow
      entry={entry}
      state={{ ...state, value, byHand: value !== state.automatic.value }}
      onChange={(next) => {
        select(next)
        afterPaint(() =>
          setMemberPageState(database, teamId, characterKey, entry.ref, next)
        )
      }}
      data={data}
      settling={value !== state.value}
      worth={worth}
      disabled={disabled}
    />
  )
})
