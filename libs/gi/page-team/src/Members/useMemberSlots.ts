import { teamOptMembers } from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { keepOnField } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { showUndoToast, teamPlaceOf } from '@genshin-optimizer/gi/ui'
import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { memberName } from '../TeamOptimize/ui'

/** Changing who is in the team's four places; whoever leaves it can be put back from a toast */
export function useMemberSlots(teamId: string) {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const database = useDatabase()
  const { gender } = useDBMeta()
  return useMemo(() => {
    const loadouts = () => database.teams.get(teamId)!.loadoutData
    const keys = () =>
      teamOptMembers(database, teamId).map((m) => m.characterKey)
    /** (a member who leaves takes its attacks along: undone, they are back too) */
    const undoable = (change: () => void) => {
      const { loadoutData, teamOpt } = database.teams.get(teamId)!
      const before = keys()
      change()
      const now = keys()
      const left = before.filter((key) => !now.includes(key))
      if (!left.length) return
      showUndoToast({
        message: t('teamPage.removed', {
          defaultValue: '{{names}} removed from the team',
          names: left
            .map((key) => memberName(t as unknown as TFunction, key, gender))
            .join(', '),
        }),
        ...(left.some((key) => teamOpt?.attacks[key]?.length) && {
          detail: t(
            'teamPage.removedAttacks',
            'Undo brings back the attacks in the rotation too'
          ),
        }),
        undo: () => database.teams.set(teamId, { loadoutData, teamOpt }),
      })
    }
    const placeOf = (characterKey: CharacterKey) =>
      loadouts().findIndex(
        (datum) =>
          datum &&
          database.teamChars.get(datum.teamCharId)?.key === characterKey
      )
    const swap = (a: number, b: number) =>
      database.teams.moveMembers(
        teamId,
        loadouts().map((_, i) => (i === a ? b : i === b ? a : i))
      )
    return {
      /** One of the team's own members changes places with the one at `index` */
      put: (characterKey: CharacterKey, index: number) => {
        const from = placeOf(characterKey)
        if (from >= 0) {
          if (loadouts()[index]) swap(from, index)
          return
        }
        const place = teamPlaceOf(database, characterKey)
        if (place)
          undoable(() =>
            database.teams.set(teamId, (team) => {
              team.loadoutData[index] = place
            })
          )
      },
      /** The whole team at once, without empty places between its members */
      putAll: (chosen: readonly (CharacterKey | '')[]) => {
        const wanted = chosen.filter((key): key is CharacterKey => !!key)
        const before = keys()
        const places = loadouts()
        const loadoutData = places.map((_, index) => {
          const key = wanted[index]
          return key && (places[placeOf(key)] ?? teamPlaceOf(database, key))
        })
        undoable(() =>
          database.teams.set(teamId, (team) => ({
            loadoutData,
            ...(team.teamOpt && {
              teamOpt: keepOnField(team.teamOpt, before, wanted),
            }),
          }))
        )
      },
      remove: (index: number) =>
        undoable(() =>
          database.teams.set(teamId, (team) => {
            team.loadoutData[index] = undefined
          })
        ),
      swap,
    }
  }, [database, teamId, gender, t])
}
