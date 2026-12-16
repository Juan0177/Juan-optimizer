import type {
  FrameData,
  ParsedRotation,
  RotationTimingSettings,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  type actionFrameProfiles,
  DEFAULT_SWAP_FRAMES,
  frameOverrides,
  seconds,
  swapFramesToPing,
  timingPing,
  withPing,
  withSwapFrames,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined'
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import TuneRoundedIcon from '@mui/icons-material/TuneRounded'
import {
  Box,
  Button,
  createTheme,
  IconButton,
  ThemeProvider,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CharacterFrames } from './CharacterFrames'
import { caption, line } from './FrameFacts'
import { FrameSteps } from './FrameSteps'
import { FramesInput } from './RotationTiming'
import { Pill, Segmented, type } from './ui'

export type FrameTeam = Parameters<typeof actionFrameProfiles>[0]
export type SelectFrame = (index?: number, start?: number) => void
export type FrameTab = 'steps' | 'characters' | 'settings'

export function FrameDataPanel({
  team,
  rotation,
  sim,
  frameData,
  setFrameData,
  timing,
  setTiming,
  tab,
  setTab,
  selectedStep,
  selectedStart,
  onSelectStep,
  onTimeline,
  onWrite,
  average,
  energy,
}: {
  team: FrameTeam
  rotation?: ParsedRotation
  sim?: SimulationResult
  frameData: FrameData
  setFrameData: (data: FrameData) => void
  timing: RotationTimingSettings
  setTiming: (s: RotationTimingSettings) => void
  tab: FrameTab
  setTab: (tab: FrameTab) => void
  selectedStep?: number
  selectedStart?: number
  onSelectStep: SelectFrame
  onTimeline: () => void
  onWrite: () => void
  average?: number
  energy?: boolean
}) {
  const { t } = useTranslation('page_team')
  const outer = useTheme()
  const [light, setLight] = useState(outer.palette.mode === 'light')
  const theme = useMemo(
    () =>
      light === (outer.palette.mode === 'light')
        ? outer
        : createTheme({
            palette: light
              ? {
                  contentLight: outer.palette.contentLight,
                  mode: 'light',
                  primary: { main: '#86541b' },
                  background: { paper: '#fffcf6' },
                  warning: { main: '#9c4200' },
                }
              : {
                  contentLight: outer.palette.contentLight,
                  mode: 'dark',
                  primary: { main: '#f0c479' },
                },
            typography: {
              fontFamily: outer.typography.fontFamily,
              button: { textTransform: 'none' },
            },
            shape: outer.shape,
          }),
    [outer, light]
  )
  const switchView = light
    ? t('teamOpt.frames.dark', 'Use dark frame view')
    : t('teamOpt.frames.light', 'Use light frame view')
  const { members } = team
  const [selection, select] = useState<CharacterKey>(members[0])
  const [open, setOpen] = useState<string>()
  const member = members.includes(selection) ? selection : members[0]
  const count = rotation
    ? Object.keys(frameOverrides(rotation, timing.edits)).length
    : 0
  const edited = members.reduce(
    (n, m) => n + Object.keys(frameData[m] ?? {}).length,
    0
  )
  const swap = timing.swapFrames ?? DEFAULT_SWAP_FRAMES
  const changed = timing.swapFrames !== undefined
  const settings = t('teamOpt.frames.settings', 'Swap settings')
  const reset = () => {
    const next = { ...frameData }
    for (const m of members) delete next[m]
    setFrameData(next)
    setTiming({ ...withSwapFrames(timing, DEFAULT_SWAP_FRAMES), edits: {} })
  }
  return (
    <ThemeProvider theme={theme}>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          color: 'text.primary',
          ...(light && {
            bgcolor: 'background.paper',
            '& [role=radiogroup]': { bgcolor: 'action.hover' },
            '& [role=radiogroup] > [aria-hidden]': {
              bgcolor: 'background.paper',
              boxShadow: '0 1px 3px #0002',
            },
            '& button[aria-pressed=false]': { borderColor: 'divider' },
            '& button:hover': { bgcolor: 'action.hover' },
          }),
        }}
      >
        <Box
          sx={{
            px: 1.75,
            pt: 1.5,
            pb: 1.25,
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          <Box
            sx={{
              ...line,
              justifyContent: 'space-between',
              mb: 1.25,
              gap: 0.5,
              flexWrap: 'wrap',
            }}
          >
            <Box>
              <Box sx={{ ...line, gap: 0.5 }}>
                <Typography component="h3" sx={type.title}>
                  {t('teamOpt.frames.title', 'Frame data')}
                </Typography>
                <Tooltip title={switchView}>
                  <IconButton
                    size="small"
                    aria-label={switchView}
                    onClick={() => setLight(!light)}
                    sx={{ p: 0.5 }}
                  >
                    {light ? (
                      <DarkModeOutlinedIcon sx={{ fontSize: 16 }} />
                    ) : (
                      <LightModeOutlinedIcon sx={{ fontSize: 16 }} />
                    )}
                  </IconButton>
                </Tooltip>
              </Box>
              <Typography sx={caption}>
                {t('teamOpt.frames.units', '60 f = 1 s')}
                {average !== undefined && (
                  <>
                    {' '}
                    ·{' '}
                    {t('teamOpt.frames.pace', {
                      defaultValue: '{{time}} s avg',
                      time: average.toFixed(2),
                    })}
                  </>
                )}
              </Typography>
            </Box>
            <Pill
              aria-label={settings}
              sx={{ whiteSpace: 'nowrap', flexShrink: 0, px: 1 }}
              selected={tab === 'settings' || changed}
              onClick={() => setTab(tab === 'settings' ? 'steps' : 'settings')}
              icon={<TuneRoundedIcon sx={{ fontSize: 16 }} />}
            >
              {t('teamOpt.frames.swapSummary', {
                defaultValue: 'Swap {{frames}} f · {{ping}} ms',
                frames: swap,
                ping: timingPing(timing),
              })}
            </Pill>
          </Box>
          <Segmented<FrameTab>
            fullWidth
            value={tab}
            aria-label={t('teamOpt.frames.title', 'Frame data')}
            onChange={setTab}
            options={[
              {
                value: 'steps',
                label:
                  t('teamOpt.frames.stepsTab', 'This rotation') +
                  (count ? ` · ${count}` : ''),
              },
              {
                value: 'characters',
                label:
                  t('teamOpt.frames.charactersTab', 'Characters') +
                  (edited ? ` · ${edited}` : ''),
              },
              {
                value: 'settings',
                label:
                  t('teamOpt.frames.global', 'Settings') +
                  (changed ? ' · 1' : ''),
              },
            ]}
          />
        </Box>
        <Box
          key={tab}
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            scrollPaddingBlock: '8px',
            pb: 1.5,
          }}
        >
          {tab === 'settings' ? (
            <Box sx={{ p: 2, display: 'grid', gap: 1.5 }}>
              <Typography sx={type.title}>{settings}</Typography>
              <Typography sx={type.body}>
                {t(
                  'teamOpt.frames.swapHelp',
                  'Every swap in this rotation takes about twice your ping. Attacks, Skills and Bursts keep their own timing.'
                )}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2,minmax(0,1fr))',
                  gap: 1,
                }}
              >
                <Box>
                  <Typography sx={caption}>
                    {t('teamOpt.frames.swapTime', 'Swap time')}
                  </Typography>
                  <FramesInput
                    large
                    value={swap}
                    defaultValue={DEFAULT_SWAP_FRAMES}
                    min={0}
                    onChange={(v) => setTiming(withSwapFrames(timing, v))}
                    label={t('teamOpt.frames.swapTime', 'Swap time')}
                  />
                </Box>
                <Box>
                  <Typography sx={caption}>
                    {t('teamOpt.frames.ping', 'Ping')}
                  </Typography>
                  <FramesInput
                    large
                    unit="ms"
                    value={timingPing(timing)}
                    defaultValue={swapFramesToPing(DEFAULT_SWAP_FRAMES)}
                    min={0}
                    onChange={(v) => setTiming(withPing(timing, v))}
                    label={t('teamOpt.frames.ping', 'Ping')}
                  />
                </Box>
              </Box>
              <Typography sx={caption}>
                {t('teamOpt.frames.swapRule', {
                  defaultValue:
                    '{{time}} s per swap. Once the new character arrives, the next swap has a separate 60 f cooldown.',
                  time: seconds(swap),
                })}
              </Typography>
              <Button
                variant="outlined"
                color="inherit"
                size="small"
                disabled={!changed}
                onClick={() =>
                  setTiming(withSwapFrames(timing, DEFAULT_SWAP_FRAMES))
                }
              >
                {t(
                  'teamOpt.frames.useKqmSwap',
                  'Use KQM standard (12 frames, about 100 ms)'
                )}
              </Button>
              <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
                <Typography sx={type.title}>
                  {t('teamOpt.frames.editScope', 'Where edits apply')}
                </Typography>
                <Typography sx={{ ...caption, mt: 0.5 }}>
                  {t(
                    'teamOpt.frames.scopeHelp',
                    'Steps and swap time belong to this rotation. Character edits apply across teams and databases in this browser. Save with “Use this rotation” or “Replace rotation”.'
                  )}
                </Typography>
                <Typography sx={{ ...caption, mt: 1 }}>
                  {t(
                    'teamOpt.frames.importHelp',
                    'The gcsim importer drops travel and uses kit flight times. Change flight in Characters where a separate release is known. Some bow charge levels import as a full shot.'
                  )}
                </Typography>
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<RestartAltIcon />}
                  disabled={!count && !edited && !changed}
                  onClick={reset}
                  sx={{ mt: 1 }}
                >
                  {t(
                    'teamOpt.frames.resetTeam',
                    'Reset swaps, steps and these characters'
                  )}
                </Button>
              </Box>
            </Box>
          ) : tab === 'steps' ? (
            rotation && sim ? (
              <FrameSteps
                rotation={rotation}
                sim={sim}
                timing={timing}
                setTiming={setTiming}
                frameData={frameData}
                energy={energy}
                selected={selectedStep}
                selectedStart={selectedStart}
                onSelect={onSelectStep}
                onTimeline={onTimeline}
                onWrite={onWrite}
                onCharacter={(m, key) => {
                  select(m)
                  setOpen(key)
                  setTab('characters')
                }}
              />
            ) : (
              <Typography sx={{ ...type.body, p: 2 }}>
                {t(
                  'teamOpt.frames.noSteps',
                  'Write a rotation to see its steps.'
                )}
              </Typography>
            )
          ) : (
            member && (
              <CharacterFrames
                member={member}
                team={team}
                select={(m) => {
                  select(m)
                  setOpen(undefined)
                }}
                open={open}
                setOpen={setOpen}
                sim={sim}
                frameData={frameData}
                setFrameData={setFrameData}
                rotation={rotation}
                onStep={(index, start) => {
                  onSelectStep(index, start)
                  setTab('steps')
                }}
              />
            )
          )}
        </Box>
      </Box>
    </ThemeProvider>
  )
}
