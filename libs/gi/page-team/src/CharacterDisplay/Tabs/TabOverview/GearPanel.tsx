import { objKeyMap } from '@genshin-optimizer/common/util'
import {
  type ArtifactSlotKey,
  allArtifactSlotKeys,
} from '@genshin-optimizer/gi/consts'
import {
  TeamCharacterContext,
  useBuild,
  useDatabase,
} from '@genshin-optimizer/gi/db-ui'
import {
  DataContext,
  showUndoToast,
  undoableGearChange,
} from '@genshin-optimizer/gi/ui'
import { uiInput as input } from '@genshin-optimizer/gi/wr'
import { Box, Button, Typography } from '@mui/material'
import { useContext, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ArtifactBenchmarks } from '../../../Benchmark/ArtifactBenchmarks'
import { BuildSets, wornSets } from '../../../SetLine'
import { Panel, type } from '../../../TeamOptimize/ui'
import { BuildGear, useGearScope } from '../../BuildGear'
import { useSaveBuild } from '../../useSaveBuild'
import { WhatToFarmStrip } from '../TabUpgradeOpt/WhatToFarmStrip'
import { gearNoteSx } from './gearNoteSx'

/** The open build's weapon and pieces, changed in place, and what they are worth */
export function GearPanel() {
  const { t } = useTranslation(['page_team', 'build', 'page_character'])
  const database = useDatabase()
  const {
    teamId,
    teamChar: { key: characterKey },
    loadoutDatum: { buildType, buildId },
  } = useContext(TeamCharacterContext)
  const { data } = useContext(DataContext)
  const build = useBuild(buildType === 'real' ? buildId : '')
  const weaponId = data.get(input.weapon.id).value
  const artifactIds = useMemo(
    () =>
      objKeyMap(
        allArtifactSlotKeys,
        (slotKey) => data.get(input.art[slotKey].id).value || undefined
      ) as Record<ArtifactSlotKey, string | undefined>,
    [data]
  )
  const otherTeams = build
    ? database.teams.entries.filter(
        ([id, team]) =>
          id !== teamId &&
          team.loadoutData.some(
            (d) => d?.buildType === 'real' && d.buildId === buildId
          )
      ).length
    : 0

  const unequipAll = () =>
    showUndoToast({
      message: t('gear.unequipped', 'Artifacts taken off'),
      undo: undoableGearChange(database, build && buildId, () => {
        if (build)
          database.builds.set(buildId, {
            artifactIds: objKeyMap(allArtifactSlotKeys, () => undefined),
          })
        else
          for (const id of Object.values(artifactIds))
            if (id) database.arts.set(id, { location: '' })
      }),
    })
  const save = useSaveBuild()
  const scope = useGearScope(build && buildId, characterKey)
  const worn = allArtifactSlotKeys.some((slotKey) => artifactIds[slotKey])
  const pieces = Object.values(artifactIds).map((id) => database.arts.get(id))
  const sets = wornSets(pieces)
  return (
    <Panel
      title={t('gear.title', 'Gear')}
      info={scope}
      aside={
        <Box sx={{ minWidth: 0, ml: 1 }}>
          <BuildSets
            sets={sets}
            none={worn && t('teamPage.noSet', 'No set effect')}
          />
        </Box>
      }
      actions={
        <>
          {otherTeams > 0 && (
            <Typography sx={{ ...type.label, color: 'warning.light' }}>
              {t('scope.otherTeams', {
                defaultValue_one: 'Also used by {{count}} other team',
                defaultValue_other: 'Also used by {{count}} other teams',
                count: otherTeams,
              })}
            </Typography>
          )}
          {!build && (
            <Button
              size="small"
              color="inherit"
              onClick={() =>
                save({
                  name: t(
                    'build:buildEqCard.copy.nameReal',
                    'Duplicate of Equipped'
                  ),
                  artifactIds: { ...artifactIds },
                  weaponId,
                })
              }
            >
              {t('scope.snapshot', 'Save as a build')}
            </Button>
          )}
          {worn && (
            <Button
              size="small"
              color="inherit"
              onClick={unequipAll}
              sx={{ color: 'text.secondary' }}
            >
              {t('gear.unequipAll', 'Take off artifacts')}
            </Button>
          )}
        </>
      }
    >
      <BuildGear
        buildId={build && buildId}
        weaponId={weaponId}
        artifactIds={artifactIds}
      />
      <ArtifactBenchmarks gear={pieces} sx={gearNoteSx} />
      <WhatToFarmStrip />
    </Panel>
  )
}
