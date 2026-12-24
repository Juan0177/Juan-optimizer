import { DropdownButton } from '@genshin-optimizer/common/ui'
import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import {
  alpha,
  Box,
  FormControlLabel,
  MenuItem,
  Switch,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildNameWithSource } from '../BuildNameWithSource'

/**
 * The UI component that modifies the compare data in a TeamChar.
 * This is used in conjuction with useCompareData hook to supply a compareData to the compare UI.
 */

export default function CompareBtn() {
  const { t } = useTranslation('build')
  const database = useDatabase()
  const {
    teamId,
    teamCharId,
    loadoutDatum,
    teamChar: { key: characterKey },
  } = useContext(TeamCharacterContext)
  const characterBuilds = database.builds.entriesForCharacter(
    characterKey,
    teamCharId
  )
  const characterTcBuilds = database.buildTcs.entriesForCharacter(
    characterKey,
    teamCharId
  )
  const {
    buildType,
    buildId,
    buildTcId,
    compare,
    compareType,
    compareBuildId,
    compareBuildTcId,
  } = loadoutDatum
  const badge = <CurrentBadge>{t('compareBtn.crrBadge')}</CurrentBadge>
  const selectedName =
    compareType === 'real'
      ? (database.builds.get(compareBuildId)?.name ?? '')
      : compareType === 'tc'
        ? (database.buildTcs.get(compareBuildTcId)?.name ?? '')
        : t('compareBtn.equipped').trim()
  const current =
    (compareType === 'equipped' && buildType === 'equipped') ||
    (compareType === 'real' &&
      buildType === 'real' &&
      buildId === compareBuildId) ||
    (compareType === 'tc' &&
      buildType === 'tc' &&
      buildTcId === compareBuildTcId)
  const toggleCompare = () =>
    database.teams.setLoadoutDatum(teamId, teamCharId, {
      compare: !compare,
    })
  const pickerDisabled =
    !compare || (!characterBuilds.length && !characterTcBuilds.length)
  const menuItems = [
    <MenuItem
      key="equipped"
      onClick={() =>
        database.teams.setLoadoutDatum(teamId, teamCharId, {
          compareType: 'equipped',
        })
      }
    >
      {t('compareBtn.equipped')}
      {buildType === 'equipped' && badge}
    </MenuItem>,
    ...characterBuilds.map(([bId, { name, weaponId, srcTeamCharId }]) => (
      <MenuItem
        disabled={!weaponId}
        key={bId}
        onClick={() =>
          database.teams.setLoadoutDatum(teamId, teamCharId, {
            compareType: 'real',
            compareBuildId: bId,
          })
        }
      >
        <BuildNameWithSource
          name={name}
          srcTeamCharId={srcTeamCharId}
          suffix={buildType === 'real' && bId === buildId && badge}
        />
      </MenuItem>
    )),
    ...characterTcBuilds.map(([bTcId, { name, srcTeamCharId }]) => (
      <MenuItem
        key={bTcId}
        onClick={() =>
          database.teams.setLoadoutDatum(teamId, teamCharId, {
            compareType: 'tc',
            compareBuildTcId: bTcId,
          })
        }
      >
        <BuildNameWithSource
          name={name}
          srcTeamCharId={srcTeamCharId}
          suffix={buildType === 'tc' && bTcId === buildTcId && badge}
        />
      </MenuItem>
    )),
  ]

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
      <FormControlLabel
        sx={{ m: 0, gap: 0.5 }}
        control={
          <Switch size="small" checked={compare} onChange={toggleCompare} />
        }
        label={
          <Typography variant="body2">{t('compareBtn.compare')}</Typography>
        }
      />
      <DropdownButton
        size="small"
        variant="outlined"
        color="inherit"
        disabled={pickerDisabled}
        sx={{ minWidth: 0, maxWidth: 320 }}
        title={
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.75,
              minWidth: 0,
            }}
          >
            <Box
              component="span"
              sx={{
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {selectedName}
            </Box>
            {current && badge}
          </Box>
        }
      >
        {menuItems}
      </DropdownButton>
    </Box>
  )
}

function CurrentBadge({ children }: { children: ReactNode }) {
  return (
    <Box
      component="span"
      sx={(theme) => ({
        ml: 0.75,
        px: 0.75,
        borderRadius: 999,
        bgcolor: alpha(theme.palette.text.primary, 0.08),
        color: 'text.secondary',
        fontSize: '0.75rem',
        fontWeight: 600,
        lineHeight: '18px',
        whiteSpace: 'nowrap',
      })}
    >
      {children}
    </Box>
  )
}
