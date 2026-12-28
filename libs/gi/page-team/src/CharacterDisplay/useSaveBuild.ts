import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { showUndoToast } from '@genshin-optimizer/gi/ui'
import { countUse } from '@genshin-optimizer/gi/usage'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { uniqueName } from '../buildNames'

/** Saves gear as a build of the open member's, under a name of its own; a toast undoes it */
export function useSaveBuild() {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  return ({
    name,
    ...gear
  }: { name: string } & Pick<
    Parameters<typeof database.builds.new>[0],
    'artifactIds' | 'weaponId' | 'description'
  >) => {
    const id = database.builds.new({
      ...gear,
      characterKey,
      name: uniqueName(
        database.builds.forCharacter(characterKey).map((b) => b.name),
        name
      ),
      srcTeamCharId: teamCharId,
      srcTeamId: teamId,
    })
    if (!id) return
    countUse('save-build')
    showUndoToast({
      message: t('scope.snapshotDone', {
        defaultValue: 'Saved as “{{name}}”',
        name: database.builds.get(id)?.name ?? '',
      }),
      detail: t('scope.snapshotDetail', 'Find it under Saved builds'),
      undo: () => database.builds.remove(id),
    })
  }
}
