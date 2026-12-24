import { range } from '@genshin-optimizer/common/util'
import { maxConstellationCount } from '@genshin-optimizer/gi/consts'
import { CharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { CharacterLevelSelect, TalentLevelRows } from '@genshin-optimizer/gi/ui'
import { Box, Typography } from '@mui/material'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext } from '../BuildTcContext'
import { SwitchRow } from '../CharacterDisplay/Tabs/TabOptimize/Components/SettingsCard'
import { buildAtLevels, switchLevels } from '../TeamOptimize/buildLevels'
import { insetSx, Segmented, type } from '../TeamOptimize/ui'
import { useSetLevels } from '../useSetLevels'

/** The level, constellation and talents of a member: its theorycraft build's own, if it has them */
export function LevelsFields() {
  const { t } = useTranslation(['page_team', 'page_character', 'sheet_gen'])
  const database = useDatabase()
  const { character } = useContext(CharacterContext)
  const { buildTc, setBuildTc } = useContext(BuildTcContext)
  const { ofBuild, setLevel, setConstellation, setTalent } = useSetLevels()
  const { level, ascension, constellation } = buildTc?.character ?? character
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {buildTc && (
        <Box sx={{ ...insetSx, px: 1.25, py: 0.75 }}>
          <SwitchRow
            label={t('levels.own', 'Own levels for this build')}
            hint={
              ofBuild
                ? t(
                    'levels.ownOn',
                    'Changes here stay in this theorycraft build.'
                  )
                : t('levels.ownOff', 'Changes here are made to the character.')
            }
            checked={ofBuild}
            onChange={() => {
              const at = ofBuild ? 'character' : 'build'
              setBuildTc(
                buildAtLevels(database, buildTc, at) ??
                  switchLevels(buildTc, at, character)
              )
            }}
          />
        </Box>
      )}
      <CharacterLevelSelect
        level={level}
        ascension={ascension}
        setBoth={setLevel}
      />
      <Box>
        <Typography sx={{ ...type.label, mb: 0.75 }}>
          {t('page_character:constellations.title')}
        </Typography>
        <Segmented
          fullWidth
          value={constellation}
          aria-label={t('page_character:constellations.setLevel')}
          options={range(0, maxConstellationCount).map((level) => ({
            value: level,
            label: `C${level}`,
            ariaLabel: t('sheet_gen:constellationLvl', { level }),
          }))}
          onChange={setConstellation}
        />
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <Typography sx={type.label}>
          {t('levels.talents', 'Talents')}
        </Typography>
        <TalentLevelRows setTalent={setTalent} />
      </Box>
    </Box>
  )
}
