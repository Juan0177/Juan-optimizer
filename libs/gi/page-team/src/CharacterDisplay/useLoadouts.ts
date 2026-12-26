import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { showUndoToast } from '@genshin-optimizer/gi/ui'
import { useTranslation } from 'react-i18next'

/** The loadouts of a member's character, and using another in its team (its build stays) */
export function useLoadouts(teamId: string, teamCharId: string) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const characterKey = database.teamChars.get(teamCharId)?.key
  const teamsWith = (id: string) =>
    database.teams.entries.filter(([, { loadoutData }]) =>
      loadoutData.some((datum) => datum?.teamCharId === id)
    )
  const switchTo = (id: string, from = teamCharId) =>
    database.teams.set(teamId, ({ loadoutData }) => ({
      loadoutData: loadoutData.map((datum) =>
        datum?.teamCharId === from ? { ...datum, teamCharId: id } : datum
      ),
    }))
  /** Uses a loadout just made; undone, it is gone again */
  const switchToNew = (id: string, message: string) => {
    if (!id) return
    switchTo(id)
    showUndoToast({
      message,
      undo: () => {
        switchTo(teamCharId, id)
        database.teamChars.remove(id)
      },
    })
  }
  return {
    /** The one in use by the most teams first */
    loadouts: database.teamChars.entries
      .filter(([, { key }]) => key === characterKey)
      .map(([id, { name, customMultiTargets }]) => ({
        id,
        name,
        targets: customMultiTargets.length,
        teams: teamsWith(id).map(([, team]) => team.name),
      }))
      .sort(
        (a, b) =>
          b.teams.length - a.teams.length ||
          a.name.localeCompare(b.name, undefined, { numeric: true })
      ),
    /** The other teams with the one this team uses */
    others: teamsWith(teamCharId).filter(([id]) => id !== teamId),
    switchTo: (id: string) => switchTo(id),
    takeNew: () => {
      if (!characterKey) return
      switchToNew(
        database.teamChars.new(characterKey),
        t('loadout.newMade', 'This team now has a new, empty loadout')
      )
    },
    takeCopy: () =>
      switchToNew(
        database.teamChars.copy(teamCharId),
        t('loadout.ownMade', 'This team now has its own loadout')
      ),
  }
}
