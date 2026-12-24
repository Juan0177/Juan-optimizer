import {
  CharacterContext,
  TeamCharacterContext,
  useDatabase,
} from '@genshin-optimizer/gi/db-ui'
import BookmarkAddOutlinedIcon from '@mui/icons-material/BookmarkAddOutlined'
import ScienceIcon from '@mui/icons-material/Science'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildGear } from '../BuildGear'
import { useOpenTheorycraft } from '../Tabs/TabUpgradeOpt/ImproveSections'
import { useSaveBuild } from '../useSaveBuild'
import { RowAction } from './BuildRow'
import { RatedBuildRow } from './RatedBuildRow'

/** What the character wears */
export function EquippedRow({
  active,
  onUse,
  onOpened,
}: {
  active: boolean
  onUse: () => void
  /** A copy of it was opened in Theorycraft */
  onOpened: () => void
}) {
  const { t } = useTranslation(['page_team', 'build'])
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const {
    character: { equippedArtifacts, equippedWeapon },
  } = useContext(CharacterContext)
  const save = useSaveBuild()
  const theorycraft = useOpenTheorycraft()
  return (
    <RatedBuildRow
      teamId={teamId}
      characterKey={characterKey}
      weaponId={equippedWeapon}
      artifactIds={equippedArtifacts}
      kind="equipped"
      name={t('buildSwitch.kind.equipped', 'Equipped')}
      facts={[]}
      active={active}
      onUse={onUse}
      actions={
        <>
          <RowAction
            label={t('buildList.theorycraft', 'Theorycraft a copy')}
            icon={<ScienceIcon />}
            onClick={() => {
              theorycraft(
                database.buildTcs.newFromBuild(
                  characterKey,
                  database.weapons.get(equippedWeapon),
                  Object.values(equippedArtifacts).map((id) =>
                    database.arts.get(id)
                  ),
                  teamCharId
                ),
                t('build:buildEqCard.copy.nameTc')
              )
              onOpened()
            }}
          />
          <RowAction
            label={t('scope.snapshot', 'Save as a build')}
            icon={<BookmarkAddOutlinedIcon />}
            onClick={() =>
              save({
                name: t('build:buildEqCard.copy.nameReal'),
                artifactIds: { ...equippedArtifacts },
                weaponId: equippedWeapon,
              })
            }
          />
        </>
      }
    >
      <BuildGear weaponId={equippedWeapon} artifactIds={equippedArtifacts} />
    </RatedBuildRow>
  )
}
