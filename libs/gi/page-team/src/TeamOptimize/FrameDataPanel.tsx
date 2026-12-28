import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type {
  actionFrameProfiles,
  FrameData,
  ParsedRotation,
  RotationTimingSettings,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { useCounted } from '@genshin-optimizer/gi/usage'
import CloseIcon from '@mui/icons-material/Close'
import {
  Box,
  Dialog,
  IconButton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import i18next from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CharacterFrames } from './CharacterFrames'
import { caption, line } from './FrameLayout'
import { FrameSteps } from './FrameSteps'
import { localizeDecimal } from './format'
import { useHitLabel } from './hitLabel'
import { ParticleTimeChip } from './ParticleTimeChip'
import { SwapTimeChip } from './RotationSettingChip'
import { focusSx, hairline, quickSx, Segmented, tokens, type } from './ui'

export type FrameTeam = Parameters<typeof actionFrameProfiles>[0]
export type SelectFrame = (index?: number, start?: number) => void
export type FrameTab = 'characters' | 'steps'

export function FrameDataPanel({
  team,
  rotation,
  sim,
  frameData,
  setFrameData,
  timing,
  setTiming,
  initialTab = 'characters',
  selectedStep,
  selectedStart,
  onSelectStep,
  onClose,
  onTimeline,
  onWrite,
  average,
  energy,
  teamData,
}: {
  /** The hits' names in the site's language come from its sheets */
  teamData?: TeamData
  team: FrameTeam
  rotation?: ParsedRotation
  sim?: SimulationResult
  frameData: FrameData
  setFrameData: (data: FrameData) => void
  timing: RotationTimingSettings
  setTiming: (s: RotationTimingSettings) => void
  initialTab?: FrameTab
  selectedStep?: number
  selectedStart?: number
  onSelectStep: SelectFrame
  onClose: () => void
  onTimeline: () => void
  onWrite: () => void
  average?: number
  energy?: boolean
}) {
  const { t } = useTranslation('page_team')
  useCounted('frame-data')
  const hitLabel = useHitLabel(teamData)
  const theme = useTheme()
  const small = useMediaQuery(theme.breakpoints.down('md'))
  const [tab, setTab] = useState(initialTab)
  const { members } = team
  const [selection, select] = useState<CharacterKey>(members[0])
  const [open, setOpen] = useState<string>()
  const member = members.includes(selection) ? selection : members[0]
  const title = t('teamOpt.frames.title', 'Frame data')
  return (
    <Dialog
      open
      onClose={onClose}
      maxWidth={false}
      fullScreen={small}
      aria-labelledby="frame-title"
      PaperProps={{
        id: 'rotation-timing',
        sx: {
          width: small ? '100vw' : 'min(1112px, calc(100vw - 56px))',
          height: small ? '100dvh' : 'min(808px, calc(100dvh - 64px))',
          maxHeight: '100dvh',
          m: 0,
          overflow: 'hidden',
          bgcolor:
            theme.palette.mode === 'dark' ? tokens.panel : 'background.paper',
          backgroundImage: 'none',
          borderRadius: small ? 0 : tokens.radius.panel,
          border: small ? 'none' : hairline,
        },
      }}
    >
      <Box
        sx={{
          ...line,
          pl: { xs: 2, sm: 2.5 },
          pr: { xs: 1, sm: 1.5 },
          py: { xs: 1, md: 1.5 },
          flexWrap: 'wrap',
          borderBottom: hairline,
          gap: { xs: 1, md: 2 },
        }}
      >
        <Box sx={{ ...line, flex: 1, flexWrap: 'wrap', rowGap: 0 }}>
          <Typography id="frame-title" component="h2" sx={type.section}>
            {title}{' '}
            <InfoTooltipInline
              title={t(
                'teamOpt.frames.scopeHelp',
                'Steps and swaps apply to this rotation. Character edits apply across teams in this browser. Save in the writer with “Use this rotation” or “Replace rotation”.'
              )}
            />
          </Typography>
          {average !== undefined && (
            <Typography
              sx={{ ...caption, whiteSpace: 'nowrap' }}
              aria-live="polite"
            >
              {t('teamOpt.frames.pace', {
                defaultValue: '{{time}} s avg',
                time: localizeDecimal(
                  average.toFixed(2),
                  i18next.isInitialized ? i18next.language : undefined
                ),
              })}
            </Typography>
          )}
        </Box>
        <Box sx={{ order: { xs: 3, md: 0 }, width: { xs: '100%', md: 300 } }}>
          <Segmented<FrameTab>
            fullWidth
            value={tab}
            aria-label={title}
            onChange={setTab}
            options={[
              {
                value: 'characters',
                label: t('teamOpt.frames.charactersTab', 'Characters'),
              },
              {
                value: 'steps',
                label: t('teamOpt.frames.stepsTab', 'This rotation'),
              },
            ]}
          />
        </Box>
        <Box
          sx={{
            ...line,
            display: { xs: 'contents', sm: 'flex' },
            flex: { md: 1 },
            justifyContent: 'flex-end',
            gap: 1.5,
          }}
        >
          <Box
            sx={{
              ...line,
              order: { xs: 2, sm: 0 },
              width: { xs: '100%', sm: 'auto' },
              gap: { xs: 1, sm: 1.5 },
            }}
          >
            <SwapTimeChip timing={timing} setTiming={setTiming} compact />
            <ParticleTimeChip
              members={members}
              frameData={frameData}
              setFrameData={setFrameData}
            />
          </Box>
          <IconButton
            aria-label={t('teamOpt.editor.close', 'Close')}
            onClick={onClose}
            sx={{ ...quickSx, ...focusSx, order: { xs: 1, sm: 0 } }}
          >
            <CloseIcon />
          </IconButton>
        </Box>
      </Box>
      {tab === 'characters' ? (
        member && (
          <CharacterFrames
            hitLabel={hitLabel}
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
      ) : rotation && sim ? (
        <FrameSteps
          hitLabel={hitLabel}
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
          {t('teamOpt.frames.noSteps', 'Write a rotation to see its steps.')}
        </Typography>
      )}
    </Dialog>
  )
}
