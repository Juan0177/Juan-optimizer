import {
  buffStateKey,
  isFieldState,
  memberPage,
  saysInside,
  setBuffsByHand,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { SheetSwitches, TeamData } from '@genshin-optimizer/gi/ui'
import { showUndoToast } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { memberName } from '../TeamOptimize/ui'

/**
 * The team's buffs as switches for all of its members at once: each is set for every member's own
 * pages. `teamData`: the first member's page, which the states here are of
 */
export function useTeamSwitches(
  teamId: string,
  teamData: TeamData | undefined
) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  const team = useTeam(teamId)
  return useMemo(() => {
    const pages = teamOptMembers(database, teamId).flatMap(
      ({ characterKey }) => {
        const page = memberPage(database, teamId, characterKey)
        return page ? [{ characterKey, page }] : []
      }
    )
    const keys = pages.map(({ characterKey }) => characterKey)
    const switches: SheetSwitches = {
      stateOf(ref) {
        const states = pages.map(({ characterKey, page }) => ({
          characterKey,
          ...page.stateOf(ref),
        }))
        const value = states[0]?.value ?? ''
        if (states.every((state) => state.value === value)) {
          const setsField =
            states.some((state) => state.byHand) &&
            saysInside({ owner: ref.owner, path: [...ref.path], value }) !==
              undefined
          return {
            value,
            note: !setsField
              ? undefined
              : isFieldState(ref)
                ? t(
                    'teamPage.insideField',
                    'Characters count as inside it too.'
                  )
                : t('teamPage.sameInside', 'The same for every character.'),
          }
        }
        const having = states.filter(({ value }) => value)
        if (having.length === states.length)
          return {
            value,
            note: t('teamPage.stateDiffers', 'Not the same for every member'),
          }
        const names = having
          .map(({ characterKey }) =>
            memberName(t as unknown as TFunction, characterKey, gender)
          )
          .join(', ')
        return {
          value,
          note: value
            ? t('teamPage.onlyFor', {
                defaultValue: 'Only for {{names}}',
                names,
              })
            : t('teamPage.onForOnly', {
                defaultValue: 'On for {{names}} only',
                names,
              }),
        }
      },
      set: (ref, value) =>
        setBuffsByHand(database, teamId, keys, [{ ref, value }]),
    }
    const buffsByHand = team?.buffsByHand
    const byHand = new Set(
      Object.values(buffsByHand ?? {}).flatMap((states) =>
        (states ?? []).map(buffStateKey)
      )
    )
    return {
      switches,
      /** How many are set by hand, here or on a member's pages */
      changed: byHand.size,
      reset() {
        database.teams.set(teamId, { buffsByHand: undefined })
        showUndoToast({
          message: t('buffs.allReset', 'Team buffs reset'),
          undo: () => database.teams.set(teamId, { buffsByHand }),
        })
      },
    }
  }, [database, teamId, gender, team, teamData, t])
}
