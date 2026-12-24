import { EmptyState } from '@genshin-optimizer/common/ui'
import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { BetaNotice } from '@genshin-optimizer/gi/ui' // juanlab-beta
import ScienceIcon from '@mui/icons-material/Science'
import { Box, Button, Skeleton } from '@mui/material'
import { Suspense, useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router-dom'
import { CharacterHeader } from './CharacterHeader'
import FormulaModal from './FormulaModal'
import TabBuild from './Tabs/TabOptimize'
import TabOverview from './Tabs/TabOverview'
import TabTalent from './Tabs/TabTalent'
import TabTheorycraft from './Tabs/TabTheorycraft'
import {
  buildBeforeTc,
  previousBuildDatum,
} from './Tabs/TabTheorycraft/buildBeforeTc'
import TabUpopt from './Tabs/TabUpgradeOpt'
export default function Content({ tab }: { tab?: string }) {
  const { teamCharId, teamChar, loadoutDatum } =
    useContext(TeamCharacterContext)
  const { buildType, buildId, buildTcId } = loadoutDatum
  const isTCBuild = !!(buildTcId && buildType === 'tc')
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <FormulaModal />
      <CharacterHeader key={teamChar.key} tab={tab} />
      <BetaNotice characterKey={teamChar.key} />
      {/* (the page starts afresh with another loadout or build; the header and its dialogs stay) */}
      <CharacterPanel
        key={`${teamCharId}${buildType === 'tc' ? buildTcId : buildId}`}
        isTCBuild={isTCBuild}
      />
    </Box>
  )
}

function CharacterPanel({ isTCBuild }: { isTCBuild: boolean }) {
  return (
    <Suspense
      fallback={<Skeleton variant="rounded" width="100%" height={1000} />}
    >
      <Routes>
        {/* Character Panel */}
        {isTCBuild ? (
          <Route path="" element={<TabTheorycraft />} />
        ) : (
          <Route path="" element={<TabOverview />} />
        )}
        <Route path="talent" element={<TabTalent />} />
        {/* a theorycraft build has no real artifacts to search: explain instead of hiding the tabs */}
        <Route
          path="optimize"
          element={isTCBuild ? <NeedsRealBuild /> : <TabBuild />}
        />
        <Route
          path="upopt"
          element={isTCBuild ? <NeedsRealBuild /> : <TabUpopt />}
        />
        <Route path="*" element={<Navigate to="" replace />} />
      </Routes>
    </Suspense>
  )
}
/** Shown on Optimize / Artifact Upgrader while the loadout uses a theorycraft build. */
function NeedsRealBuild() {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { teamId, teamCharId, loadoutDatum } = useContext(TeamCharacterContext)
  // the build the theorycraft copy came from, when it is not just the equipped one
  const back = buildBeforeTc(database, loadoutDatum)
  const use = (buildType: 'equipped' | 'real') =>
    database.teams.setLoadoutDatum(
      teamId,
      teamCharId,
      buildType === 'real' ? previousBuildDatum(back) : { buildType }
    )
  return (
    <Box sx={{ p: { xs: 1, md: 2 } }}>
      <EmptyState
        icon={<ScienceIcon />}
        title={t(
          'tcNoOptimize.noArtifacts',
          'This build has no artifacts of yours'
        )}
        description={t(
          'tcNoOptimize.noArtifactsDesc',
          'The optimizer and the artifact upgrader search the artifacts you own, so they need Equipped or a saved build of your own gear. This build stays in your saved builds: pick it again from the build button above.'
        )}
        actions={
          <Box
            sx={{
              display: 'flex',
              gap: 1,
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {back.buildType === 'real' && (
              <Button sx={giCtaSx} onClick={() => use('real')}>
                {t('tcNoOptimize.back', {
                  defaultValue: 'Back to {{name}}',
                  name: database.teams.getActiveBuildName({
                    ...loadoutDatum,
                    ...back,
                  }),
                })}
              </Button>
            )}
            <Button
              // the main (gold) action unless "Back to <build>" is offered
              sx={back.buildType === 'real' ? undefined : giCtaSx}
              onClick={() => use('equipped')}
            >
              {t('tcNoOptimize.useEquipped')}
            </Button>
          </Box>
        }
      />
    </Box>
  )
}
