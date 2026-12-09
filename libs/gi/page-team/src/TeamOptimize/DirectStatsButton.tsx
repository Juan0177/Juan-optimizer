import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import type { BuildTc } from '@genshin-optimizer/gi/db'
import { type DirectStatKey, directStatKeys } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { StatIcon } from '@genshin-optimizer/gi/svgicons'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import { CharacterName, statName } from '@genshin-optimizer/gi/ui'
import CloseRoundedIcon from '@mui/icons-material/CloseRounded'
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded'
import TuneIcon from '@mui/icons-material/Tune'
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BuildTcContext, type SetBuildTcAction } from '../BuildTcContext'
import {
  buildBeforeTc,
  previousBuildDatum,
} from '../CharacterDisplay/Tabs/TabTheorycraft/buildBeforeTc'
import { characterLevelsText } from './BuildCharacterNotice'
import { buildCharacterGap } from './buildCharacter'
import { DirectStatsEnkaImport } from './DirectStatsEnkaImport'
import { DirectStatsEquipment } from './DirectStatsEquipment'
import {
  createStatDraft,
  importStatDraft,
  prepareStatBuild,
  type StatDraft,
  statNumber,
} from './directStatsDraft'
import type { EnkaTeamStatDrafts } from './directStatsEnka'
import { MemberAvatar } from './MemberAvatar'
import { focusSx, hairline, numSx, tokens, type } from './ui'

export function DirectStatsButton({
  teamId,
  members,
  disabled,
}: {
  teamId: string
  members: readonly TeamOptMember[]
  disabled?: boolean
}) {
  const { t } = useTranslation('page_team')
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'))
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const title = t('teamOpt.directStats.title', 'Enter character stats')

  return (
    <>
      <Button
        variant="outlined"
        color="inherit"
        size="small"
        startIcon={<TuneIcon />}
        onClick={() => setOpen(true)}
        disabled={disabled || !members.length}
      >
        {title}
      </Button>
      <Dialog
        open={open && !!members.length}
        onClose={close}
        fullWidth
        fullScreen={phone}
        maxWidth="md"
        aria-labelledby="direct-stats-title"
        PaperProps={{ sx: { borderRadius: { xs: 0, sm: 3 } } }}
      >
        <DialogTitle
          id="direct-stats-title"
          sx={{
            fontSize: { xs: 21, sm: 23 },
            fontWeight: 650,
            letterSpacing: '-0.018em',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            px: { xs: 2, sm: 3 },
            py: { xs: 1, sm: 1.25 },
          }}
        >
          {title}
          <IconButton
            onClick={close}
            aria-label={t('teamOpt.directStats.close', 'Close')}
          >
            <CloseRoundedIcon />
          </IconButton>
        </DialogTitle>
        {open && !!members.length && (
          <DirectStatsEditor
            key={JSON.stringify([
              teamId,
              ...members.map(({ teamCharId }) => teamCharId),
            ])}
            teamId={teamId}
            members={members}
            onClose={close}
          />
        )}
      </Dialog>
    </>
  )
}

function DirectStatsEditor({
  teamId,
  members,
  onClose,
}: {
  teamId: string
  members: readonly TeamOptMember[]
  onClose: () => void
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [selected, setSelected] = useState(members[0].teamCharId)
  const [initial] = useState(() =>
    Object.fromEntries(
      members.map((member) => [
        member.teamCharId,
        createStatDraft(database, member),
      ])
    )
  )
  const [edits, setEdits] = useState<Record<string, StatDraft>>({})
  const [equipped, setEquipped] = useState<ReadonlySet<string>>(() => new Set())
  const [error, setError] = useState<string>()
  const member =
    members.find(({ teamCharId }) => teamCharId === selected) ?? members[0]
  const { teamCharId, characterKey, loadoutDatum, isTc } = member
  const draft = edits[teamCharId] ?? initial[teamCharId]
  const restoreEquipped = equipped.has(teamCharId)
  const backName = database.teams.getActiveBuildName({
    ...loadoutDatum,
    ...buildBeforeTc(database, loadoutDatum),
  })
  const canRestore =
    isTc && !!database.buildTcs.get(loadoutDatum.buildTcId)?.directStats
  const pending = members.filter(
    ({ teamCharId }) => !!edits[teamCharId] || equipped.has(teamCharId)
  )

  const importTeam = (imports: EnkaTeamStatDrafts) => {
    setEdits((current) => {
      const next = { ...current }
      for (const { teamCharId, result } of imports)
        if (!('error' in result))
          next[teamCharId] = importStatDraft(
            current[teamCharId] ?? initial[teamCharId],
            result
          )
      return next
    })
    setEquipped((current) => {
      const next = new Set(current)
      for (const { teamCharId, result } of imports)
        if (!('error' in result)) next.delete(teamCharId)
      return next
    })
    setError(undefined)
  }

  const submit = () => {
    const builds: {
      teamCharId: string
      existingId?: string
      build: BuildTc
    }[] = []
    const team = database.teams.get(teamId)
    if (!team) return
    for (const { teamCharId } of pending) {
      if (equipped.has(teamCharId)) continue
      const loadout = team.loadoutData.find(
        (slot) => slot?.teamCharId === teamCharId
      )
      const previous = database.buildTcs.get(loadout?.buildTcId)
      const build =
        loadout &&
        prepareStatBuild(
          database,
          teamCharId,
          edits[teamCharId],
          previous?.directStats
            ? previous.name
            : t('teamOpt.directStats.build', 'Direct stats')
        )
      if (!build) {
        setSelected(teamCharId)
        setError(teamCharId)
        return
      }
      const existingId = previous?.directStats ? loadout?.buildTcId : undefined
      const shared =
        existingId &&
        database.teams.entries.some(([id, other]) =>
          other.loadoutData.some(
            (slot) =>
              slot &&
              (id !== teamId || slot.teamCharId !== teamCharId) &&
              (slot.buildTcId === existingId ||
                slot.compareBuildTcId === existingId)
          )
        )
      builds.push({
        teamCharId,
        existingId: shared ? undefined : existingId,
        build,
      })
    }

    // Validate the whole batch before assigning any of the builds to the team.
    const buildIds = new Map<string, string>()
    for (const { teamCharId, existingId, build } of builds) {
      const id = existingId
        ? database.buildTcs.set(existingId, build) && existingId
        : database.buildTcs.new(build)
      if (!id) {
        setSelected(teamCharId)
        setError(teamCharId)
        return
      }
      buildIds.set(teamCharId, id)
    }
    database.teams.set(teamId, (team) => {
      team.loadoutData.forEach((slot, index) => {
        if (!slot) return
        const id = buildIds.get(slot.teamCharId)
        if (id)
          team.loadoutData[index] = { ...slot, buildType: 'tc', buildTcId: id }
        else if (equipped.has(slot.teamCharId))
          team.loadoutData[index] = {
            ...slot,
            ...previousBuildDatum(buildBeforeTc(database, slot)),
          }
      })
    })
    onClose()
  }

  const character = draft.build.character ?? database.chars.get(characterKey)
  const page = database.chars.get(characterKey)
  const pageGap = buildCharacterGap({ character }, page)

  return (
    <>
      <Box sx={{ px: { xs: 1.5, sm: 3 }, pb: 1, borderBottom: hairline }}>
        <Tabs
          value={teamCharId}
          onChange={(_, id: string) => setSelected(id)}
          variant="fullWidth"
          selectionFollowsFocus
          aria-label={t('teamOpt.directStats.members', 'Team members')}
          sx={{
            minHeight: 0,
            '& .MuiTabs-flexContainer': { gap: { xs: 0.5, sm: 0.75 } },
            '& .MuiTabs-indicator': { display: 'none' },
          }}
        >
          {members.map(({ teamCharId: id, characterKey }) => (
            <Tab
              key={id}
              id={`direct-stats-tab-${id}`}
              aria-controls={`direct-stats-panel-${id}`}
              value={id}
              sx={{
                ...focusSx,
                minWidth: 0,
                minHeight: 56,
                flex: 1,
                px: { xs: 0.5, sm: 1 },
                py: 0.75,
                border: hairline,
                borderRadius: 2,
                alignItems: 'center',
                textTransform: 'none',
                color: 'text.secondary',
                '&:hover': { bgcolor: tokens.hover },
                '&.Mui-selected': {
                  bgcolor: tokens.inset,
                  borderColor: 'primary.dark',
                  color: 'text.primary',
                },
              }}
              label={
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  alignItems="center"
                  justifyContent="center"
                  gap={0.55}
                  sx={{ minWidth: 0, width: '100%' }}
                >
                  <MemberAvatar characterKey={characterKey} size={29} />
                  <Typography
                    component="span"
                    noWrap
                    sx={{
                      fontSize: { xs: 11, sm: 13 },
                      fontWeight: 650,
                      maxWidth: '100%',
                    }}
                  >
                    <CharacterName
                      characterKey={characterKey}
                      gender={gender}
                    />
                  </Typography>
                  {(edits[id] || equipped.has(id)) && (
                    <Box
                      aria-label={t(
                        'teamOpt.directStats.pending',
                        'Pending changes'
                      )}
                      component="span"
                      role="img"
                      sx={{
                        width: 6,
                        height: 6,
                        flexShrink: 0,
                        borderRadius: '50%',
                        bgcolor: 'primary.main',
                        position: { xs: 'absolute', sm: 'static' },
                        right: 5,
                        top: 5,
                      }}
                    />
                  )}
                </Stack>
              }
            />
          ))}
        </Tabs>
      </Box>
      <DialogContent sx={{ px: { xs: 2, sm: 3 }, py: 2 }}>
        <Stack spacing={2}>
          <DirectStatsEnkaImport
            members={members}
            selectedMember={member}
            onImport={importTeam}
          />
          <Box
            role="tabpanel"
            id={`direct-stats-panel-${teamCharId}`}
            aria-labelledby={`direct-stats-tab-${teamCharId}`}
          >
            {restoreEquipped ? (
              <Alert severity="info">
                {t('teamOpt.directStats.backPending', {
                  defaultValue:
                    'This member goes back to {{name}} when you apply the changes.',
                  name: backName,
                })}
              </Alert>
            ) : (
              <Stack spacing={1.5}>
                <Stack
                  direction="row"
                  alignItems="baseline"
                  gap={1}
                  flexWrap="wrap"
                >
                  <Typography component="h2" sx={type.section}>
                    <CharacterName
                      characterKey={characterKey}
                      gender={gender}
                    />
                  </Typography>
                  {character && (
                    <Typography sx={{ ...type.label, ...numSx }}>
                      {t(
                        'teamOpt.directStats.characterLevel',
                        'Lv. {{level}} · C{{constellation}} · Talents {{auto}}/{{skill}}/{{burst}}',
                        {
                          level: character.level,
                          constellation: character.constellation,
                          ...character.talent,
                        }
                      )}
                    </Typography>
                  )}
                </Stack>
                {pageGap && page && character && (
                  <Stack
                    role="status"
                    direction="row"
                    alignItems="center"
                    flexWrap="wrap"
                    columnGap={1}
                  >
                    <Typography
                      variant="body2"
                      sx={{ color: 'warning.main', ...numSx }}
                    >
                      {t('teamOpt.directStats.pageGap', {
                        defaultValue:
                          'These stats are for {{build}}; the character page has {{page}}.',
                        build: characterLevelsText(
                          t,
                          pageGap.build,
                          pageGap.talents
                        ),
                        page: characterLevelsText(
                          t,
                          pageGap.page,
                          pageGap.talents
                        ),
                      })}
                    </Typography>
                    <Button
                      size="small"
                      color="warning"
                      onClick={() =>
                        setEdits((current) => {
                          const now = current[teamCharId] ?? initial[teamCharId]
                          return {
                            ...current,
                            [teamCharId]: {
                              ...now,
                              build: {
                                ...now.build,
                                character: {
                                  ...character,
                                  constellation: page.constellation,
                                  talent: { ...page.talent },
                                },
                              },
                            },
                          }
                        })
                      }
                      sx={{ py: 0, minWidth: 0 }}
                    >
                      {t('teamOpt.buildCharacter.use', {
                        defaultValue: 'Use {{page}}',
                        page: characterLevelsText(
                          t,
                          pageGap.page,
                          pageGap.talents
                        ),
                      })}
                    </Button>
                  </Stack>
                )}
                {error === teamCharId && (
                  <Alert severity="error">
                    {t(
                      'teamOpt.directStats.error',
                      'Could not match these totals. Check the entered numbers and weapon settings.'
                    )}
                  </Alert>
                )}
                <DirectStatsForm
                  key={teamCharId}
                  draft={draft}
                  onChange={(update) => {
                    setEdits((current) => ({
                      ...current,
                      [teamCharId]: update(
                        current[teamCharId] ?? initial[teamCharId]
                      ),
                    }))
                    if (error === teamCharId) setError(undefined)
                  }}
                />
              </Stack>
            )}
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions
        sx={{
          borderTop: hairline,
          flexWrap: 'wrap',
          gap: 0.75,
          px: { xs: 2, sm: 3 },
          pt: 1.25,
          pb: { xs: 'max(10px, env(safe-area-inset-bottom))', sm: 1.25 },
          '& > :not(style) ~ :not(style)': { ml: 0 },
        }}
      >
        {canRestore && (
          <Button
            size="small"
            sx={{ mr: 'auto' }}
            onClick={() =>
              setEquipped((current) => {
                const next = new Set(current)
                if (!next.delete(teamCharId)) next.add(teamCharId)
                return next
              })
            }
          >
            {restoreEquipped
              ? t('teamOpt.directStats.undoEquipped', 'Keep direct stats')
              : t('teamOpt.directStats.backTo', {
                  defaultValue: 'Back to {{name}}',
                  name: backName,
                })}
          </Button>
        )}
        <Button color="inherit" onClick={onClose}>
          {t('teamOpt.editor.cancel', 'Cancel')}
        </Button>
        <Button
          variant="contained"
          sx={giCtaSx}
          disabled={!pending.length}
          onClick={submit}
        >
          {equipped.size
            ? t('teamOpt.directStats.applyChanges', 'Apply changes')
            : pending.length > 1
              ? t('teamOpt.directStats.useTeam', 'Apply {{count}} builds', {
                  count: pending.length,
                })
              : t('teamOpt.directStats.use', 'Use these stats')}
        </Button>
      </DialogActions>
    </>
  )
}

function DirectStatsForm({
  draft,
  onChange,
}: {
  draft: StatDraft
  onChange: (update: (current: StatDraft) => StatDraft) => void
}) {
  const { t } = useTranslation('page_team')
  const { build, text } = draft
  const { characterKey } = build
  const setBuildTc = (action: SetBuildTcAction) =>
    onChange((current) => {
      const build = structuredClone(current.build)
      const changes = typeof action === 'function' ? action(build) : action
      return { ...current, build: { ...build, ...changes } }
    })
  const elementKey = `${getCharEle(characterKey)}_dmg_` as const
  const primary = [...directStatKeys.slice(0, 7), elementKey]
  const field = (key: DirectStatKey) => {
    const id = `direct-stat-${key}`
    return (
      <Box key={key} sx={{ minWidth: 0 }}>
        <Typography
          component="label"
          htmlFor={id}
          sx={{
            ...type.label,
            fontWeight: 550,
            display: 'flex',
            alignItems: 'center',
            gap: 0.55,
            minHeight: 22,
            mb: 0.5,
          }}
        >
          <StatIcon
            statKey={key}
            iconProps={{ sx: { fontSize: 15, color: 'text.secondary' } }}
          />
          {statName(key)}
        </Typography>
        <TextField
          id={id}
          value={text[key] ?? ''}
          onChange={(e) => {
            const value = e.target.value
            onChange((current) => ({
              ...current,
              text: { ...current.text, [key]: value },
            }))
          }}
          size="small"
          fullWidth
          error={
            !!text[key]?.trim() && !Number.isFinite(statNumber(text[key]!))
          }
          inputProps={{ inputMode: 'decimal' }}
          InputProps={{
            endAdornment: key.endsWith('_') ? (
              <InputAdornment position="end" aria-hidden>
                %
              </InputAdornment>
            ) : undefined,
          }}
          sx={{
            '& .MuiOutlinedInput-root': { bgcolor: 'background.default' },
            '& input': { ...numSx, fontSize: 16, fontWeight: 550 },
          }}
        />
      </Box>
    )
  }
  const fieldGrid = {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    columnGap: 1.5,
    rowGap: 1.2,
  }

  return (
    <BuildTcContext.Provider value={{ buildTc: build, setBuildTc }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          '@media (min-width: 760px)': {
            gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)',
          },
          alignItems: 'start',
          gap: { xs: 2, sm: 2.5 },
        }}
      >
        <Stack
          component="section"
          aria-labelledby="direct-stats-sheet"
          spacing={1.5}
        >
          <Box>
            <Typography
              component="h3"
              id="direct-stats-sheet"
              sx={type.section}
            >
              {t('teamOpt.directStats.sheet', 'Character sheet')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {t(
                'teamOpt.directStats.hint',
                'Use your character sheet totals with temporary buffs off. Blank fields use the unbuffed value without artifacts.'
              )}
            </Typography>
          </Box>
          <Box sx={fieldGrid}>{primary.map(field)}</Box>
          <Box
            component="details"
            sx={{
              borderTop: hairline,
              pt: 1.25,
              '& .direct-stats-chevron': { transition: 'rotate .15s' },
              '&[open] .direct-stats-chevron': { rotate: '180deg' },
            }}
          >
            <Typography
              component="summary"
              sx={{
                ...type.label,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                width: 'fit-content',
                cursor: 'pointer',
                py: 0.5,
                listStyle: 'none',
                '&::-webkit-details-marker': { display: 'none' },
              }}
            >
              <ExpandMoreRoundedIcon
                className="direct-stats-chevron"
                fontSize="small"
              />
              {t('teamOpt.directStats.more', 'More stats')}
            </Typography>
            <Box sx={{ ...fieldGrid, mt: 1 }}>
              {directStatKeys
                .filter((key) => !primary.includes(key))
                .map(field)}
            </Box>
          </Box>
        </Stack>
        <DirectStatsEquipment />
      </Box>
    </BuildTcContext.Provider>
  )
}
