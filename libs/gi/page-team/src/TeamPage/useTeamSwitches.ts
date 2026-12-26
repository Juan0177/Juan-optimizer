import {
  buffStateKey,
  memberPage,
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
 * The team's buffs as switches for all of its members at once: each is set for every member's
 * Optimize tab. `teamData`: the first member's page, which the states here are of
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
          value: page.stateOf(ref).value,
        }))
        const value = states[0]?.value ?? ''
        if (states.every((state) => state.value === value)) return { value }
        const having = states.filter(({ value }) => value)
        return {
          value,
          differs:
            having.length < states.length
              ? t('teamPage.onlyFor', {
                  defaultValue: 'Only for {{names}}',
                  names: having
                    .map(({ characterKey }) =>
                      memberName(
                        t as unknown as TFunction,
                        characterKey,
                        gender
                      )
                    )
                    .join(', '),
                })
              : t('teamPage.stateDiffers', 'Not the same for every member'),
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
      /** How many are set by hand, here or on a member's Optimize tab */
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
