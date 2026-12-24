import {
  CardThemed,
  ModalWrapper,
  TextFieldLazy,
} from '@genshin-optimizer/common/ui'
import { TeamCharacterContext, useDatabase } from '@genshin-optimizer/gi/db-ui'
import { LoadoutName, showUndoToast } from '@genshin-optimizer/gi/ui'
import AddIcon from '@mui/icons-material/Add'
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded'
import {
  Box,
  Button,
  ButtonBase,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useContext, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DialogHead } from '../TeamOptimize/OptionTile'
import {
  focusSx,
  hairline,
  insetSx,
  numSx,
  rowHoverSx,
  tokens,
  type,
} from '../TeamOptimize/ui'
import BonusStatsModal from './BonusStatsModal'
import { CustomMultiTargetModal } from './CustomMultiTarget/CustomMultiTargetModal'

/** The teams named in the note on a shared loadout, before "and N more" */
const TEAMS_NAMED = 12

/**
 * The open member's loadout: its settings (bonus stats, custom targets), and which loadout the
 * team uses. Teams can share one.
 */
export function LoadoutDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation([
    'page_team',
    'page_character_optimize',
    'loadout',
  ])
  const database = useDatabase()
  const { teamId, teamCharId, teamChar } = useContext(TeamCharacterContext)
  const { key: characterKey, bonusStats, customMultiTargets } = teamChar
  const titleId = useId()
  const [editing, setEditing] = useState<'bonusStats' | 'targets'>()
  const closeEditor = () => setEditing(undefined)

  const teamsWith = (id: string) =>
    database.teams.entries.filter(([, { loadoutData }]) =>
      loadoutData.some((datum) => datum?.teamCharId === id)
    )
  const others = teamsWith(teamCharId).filter(([id]) => id !== teamId)
  const loadouts = database.teamChars.entries
    .filter(([, { key }]) => key === characterKey)
    .map(([id, { name }]) => ({
      id,
      name,
      teams: teamsWith(id).map(([, team]) => team.name),
    }))
    .sort(
      (a, b) =>
        b.teams.length - a.teams.length ||
        a.name.localeCompare(b.name, undefined, { numeric: true })
    )

  /** Uses another loadout in this team (its build stays: builds are the character's) */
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

  const count = (n: number) => (n ? `${n}` : t('loadout.none', 'None'))
  return (
    <>
      <ModalWrapper
        open
        onClose={onClose}
        containerProps={{ maxWidth: 'sm' }}
        aria-labelledby={titleId}
      >
        <CardThemed>
          <DialogHead
            title={<span id={titleId}>{t('loadout.title', 'Loadout')}</span>}
            info={t(
              'loadout.info',
              'A character’s own settings: bonus stats, targets, search settings, and the buffs you set by hand. Builds and gear are not part of it.'
            )}
            onClose={onClose}
          />
          <Box
            sx={{
              p: tokens.pad,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.75,
            }}
          >
            <Box sx={{ ...insetSx, overflow: 'hidden' }}>
              <SettingRow
                label={t('page_character_optimize:bonusStats.title')}
                value={count(Object.keys(bonusStats).length)}
                onClick={() => setEditing('bonusStats')}
              />
              <SettingRow
                label={t('page_character_optimize:settings.multiTargets')}
                value={count(customMultiTargets.length)}
                onClick={() => setEditing('targets')}
              />
            </Box>
            {!!others.length && (
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                <Tooltip
                  arrow
                  placement="top"
                  title={
                    <Box sx={{ whiteSpace: 'pre-line' }}>
                      {[
                        ...others
                          .slice(0, TEAMS_NAMED)
                          .map(([, team]) => team.name),
                        ...(others.length > TEAMS_NAMED
                          ? [`+${others.length - TEAMS_NAMED}`]
                          : []),
                      ].join('\n')}
                    </Box>
                  }
                >
                  <Typography
                    tabIndex={0}
                    sx={{ ...type.label, ...focusSx, flex: '1 1 240px' }}
                  >
                    {t('loadout.shared', {
                      defaultValue_one:
                        'Another team uses this loadout: what you change here changes there too.',
                      defaultValue_other:
                        '{{count}} other teams use this loadout: what you change here changes there too.',
                      count: others.length,
                    })}
                  </Typography>
                </Tooltip>
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  onClick={() =>
                    switchToNew(
                      database.teamChars.copy(teamCharId),
                      t('loadout.ownMade', 'This team now has its own loadout')
                    )
                  }
                >
                  {t('loadout.makeOwn', 'Use a copy in this team')}
                </Button>
              </Box>
            )}
            {loadouts.length > 1 && (
              <TextField
                select
                fullWidth
                size="small"
                label={t('loadout.used', 'Loadout this team uses')}
                value={teamCharId}
                onChange={(e) => switchTo(e.target.value)}
                SelectProps={{
                  renderValue: () => (
                    <LoadoutName
                      name={teamChar.name}
                      characterKey={characterKey}
                    />
                  ),
                }}
              >
                {loadouts.map(({ id, name, teams }) => (
                  <MenuItem key={id} value={id} sx={{ display: 'block' }}>
                    <LoadoutName name={name} characterKey={characterKey} />
                    <Typography noWrap sx={type.label}>
                      {teams.join(' · ') ||
                        t('loadout.unused', 'Not used by a team')}
                    </Typography>
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextFieldLazy
              key={`name${teamCharId}`}
              fullWidth
              size="small"
              label={t('loadout.name')}
              value={teamChar.name}
              onChange={(name) => database.teamChars.set(teamCharId, { name })}
            />
            <TextFieldLazy
              key={`description${teamCharId}`}
              fullWidth
              multiline
              size="small"
              label={t('loadout.desc')}
              value={teamChar.description}
              onChange={(description) =>
                database.teamChars.set(teamCharId, { description })
              }
            />
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={<AddIcon />}
              onClick={() =>
                switchToNew(
                  database.teamChars.new(characterKey),
                  t('loadout.newMade', 'This team now has a new, empty loadout')
                )
              }
              sx={{ alignSelf: 'flex-start' }}
            >
              {t('loadout.new', 'New loadout')}
            </Button>
          </Box>
        </CardThemed>
      </ModalWrapper>
      <BonusStatsModal open={editing === 'bonusStats'} onClose={closeEditor} />
      <CustomMultiTargetModal
        open={editing === 'targets'}
        onClose={closeEditor}
      />
    </>
  )
}

function SettingRow({
  label,
  value,
  onClick,
}: {
  label: ReactNode
  value: ReactNode
  onClick: () => void
}) {
  return (
    <ButtonBase
      onClick={onClick}
      aria-haspopup="dialog"
      sx={{
        width: '100%',
        minHeight: 44,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 1.5,
        textAlign: 'left',
        fontSize: 14,
        fontWeight: 600,
        ...rowHoverSx,
        ...focusSx,
        '&:focus-visible': { outlineOffset: -2 },
        '& + &': { borderTop: hairline },
      }}
    >
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        {label}
      </Box>
      <Box component="span" sx={{ ...type.label, ...numSx }}>
        {value}
      </Box>
      <ChevronRightRoundedIcon
        sx={{ fontSize: 20, color: 'text.secondary', mr: -0.5 }}
      />
    </ButtonBase>
  )
}
