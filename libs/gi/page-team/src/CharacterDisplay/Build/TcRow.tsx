import { tcBareGear } from '@genshin-optimizer/engine/optimizers/team'
import {
  TeamCharacterContext,
  useBuildTc,
  useDatabase,
  useDBMeta,
} from '@genshin-optimizer/gi/db-ui'
import {
  GcwebBuildButton,
  GearRatingLine,
  genInputFromTc,
  showUndoToast,
  useBuildDelete,
} from '@genshin-optimizer/gi/ui'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'
import EditRoundedIcon from '@mui/icons-material/EditRounded'
import { memo, useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GearRatingProvider } from '../../Benchmark/GearRatingProvider'
import { tcGear } from '../../Benchmark/rating'
import type { BuildKind } from '../../BuildSwitcher'
import { uniqueName } from '../../buildNames'
import { BuildRow, NameEditor, RowAction } from './BuildRow'
import { TcGear } from './TcGear'

/** A theorycraft build: rolls, or stats typed in */
export const TcRow = memo(function TcRow({
  buildTcId,
  kind,
  facts,
  active,
  onUse,
}: {
  buildTcId: string
  kind: BuildKind
  facts: readonly string[]
  active: boolean
  onUse: () => void
}) {
  const { t } = useTranslation(['page_team', 'build'])
  const database = useDatabase()
  const { teamId, teamChar } = useContext(TeamCharacterContext)
  const { gender } = useDBMeta()
  const buildTc = useBuildTc(buildTcId)
  const [editing, setEditing] = useState(false)
  const { request: requestDelete, dialog: deleteDialog } = useBuildDelete()
  if (!buildTc) return null
  const { name, description, character } = buildTc
  const rated = tcGear(buildTc)
  const duplicate = () => {
    const id = database.buildTcs.new({
      ...structuredClone(buildTc),
      name: uniqueName(
        database.buildTcs.forCharacter(buildTc.characterKey).map((b) => b.name),
        t('build:buildTcCard.copy.nameTc', { name })
      ),
    })
    if (!id) return
    showUndoToast({
      message: t('scope.snapshotDone', {
        defaultValue: 'Saved as “{{name}}”',
        name: database.buildTcs.get(id)?.name ?? '',
      }),
      detail: t('scope.snapshotDetail', 'Find it under Saved builds'),
      undo: () => database.buildTcs.remove(id),
    })
  }
  return (
    <GearRatingProvider
      teamId={teamId}
      characterKey={buildTc.characterKey}
      gear={tcBareGear(buildTc)}
    >
      <BuildRow
        kind={kind}
        name={name}
        description={description}
        rating={rated && <GearRatingLine arts={rated} />}
        facts={
          character
            ? [
                ...facts,
                t('buildList.ownLevels', {
                  defaultValue: 'Lv. {{level}} C{{constellation}} of its own',
                  level: character.level,
                  constellation: character.constellation,
                }),
              ]
            : facts
        }
        active={active}
        onUse={onUse}
        editor={
          editing && (
            <NameEditor
              name={name}
              description={description}
              onChange={(change) => database.buildTcs.set(buildTcId, change)}
              onDone={() => setEditing(false)}
            />
          )
        }
        actions={
          <>
            <RowAction
              label={t('buildList.rename', 'Name and description')}
              icon={<EditRoundedIcon />}
              onClick={() => setEditing(!editing)}
            />
            <RowAction
              label={t('buildList.duplicate', 'Duplicate')}
              icon={<ContentCopyRoundedIcon />}
              onClick={duplicate}
            />
            {
              // juanlab: i 5 manufatti della build TC per gc-web (senza `scales`: sottostatistiche giudicate dalla build)
              !!teamChar?.key && (
                <GcwebBuildButton
                  compact
                  input={() => genInputFromTc(buildTc)}
                  characterKey={teamChar.key}
                  gender={gender}
                  name={name}
                />
              )
            }
            <RowAction
              danger
              label={t('buildList.delete', 'Delete')}
              icon={<DeleteOutlineIcon />}
              onClick={() =>
                requestDelete({ kind: 'buildTc', id: buildTcId }, name)
              }
            />
          </>
        }
      >
        <TcGear buildTc={buildTc} />
        {deleteDialog}
      </BuildRow>
    </GearRatingProvider>
  )
})
