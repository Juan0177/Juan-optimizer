import {
  type FrameData,
  PARTICLE_ROW,
  particleDelay,
  particleTravel,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Box, Button, Popover, Typography } from '@mui/material'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MemberAvatar } from './MemberAvatar'
import { SettingChip } from './RotationSettingChip'
import { FramesInput } from './RotationTiming'
import { hairline, memberName, type } from './ui'

/** A particle later than this comes after most rotations have moved on (`parseFrameData`'s limit) */
const LONGEST = 600

/** The members' frame data with their particles taking `frames` (undefined: each its default) */
export function withParticleTime(
  frameData: FrameData,
  members: readonly CharacterKey[],
  frames?: number
): FrameData {
  const data = { ...frameData }
  for (const member of members) {
    const { [PARTICLE_ROW]: _, ...rows } = data[member] ?? {}
    if (frames !== undefined && frames !== particleDelay(member))
      rows[PARTICLE_ROW] = { travel: frames }
    if (Object.keys(rows).length) data[member] = rows
    else delete data[member]
  }
  return data
}

export function ParticleTimeChip({
  members,
  frameData,
  setFrameData,
}: {
  members: readonly CharacterKey[]
  frameData: FrameData
  setFrameData: (data: FrameData) => void
}) {
  const { t } = useTranslation('page_team')
  const { gender } = useDBMeta()
  const [anchor, setAnchor] = useState<HTMLElement>()
  const travel = particleTravel(frameData)
  const times = members.map((m) => particleDelay(m, travel))
  const [shortest, longest] = [Math.min(...times), Math.max(...times)]
  const edited = members.some((m) => travel?.[m] !== undefined)
  const label = t('teamOpt.frames.particles', 'Particles')
  const title = t('teamOpt.frames.particleTime', 'Particle travel time')
  const everyone = t('teamOpt.frames.particleAll', 'Everyone')
  const set = (who: readonly CharacterKey[], frames?: number) =>
    setFrameData(withParticleTime(frameData, who, frames))
  const row = { display: 'flex', alignItems: 'center', gap: 1 } as const
  return (
    <>
      <SettingChip
        label={label}
        value={`${shortest === longest ? shortest : `${shortest}–${longest}`} f`}
        edited={edited}
        dialogOpen={!!anchor}
        onClick={(event) => setAnchor(event.currentTarget)}
      />
      <Popover
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => setAnchor(undefined)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{
          role: 'dialog',
          'aria-label': title,
          sx: { width: 304, p: 2, mt: 0.75 },
        }}
      >
        <Typography sx={type.title}>{title}</Typography>
        <Typography sx={{ ...type.label, mt: 0.25 }}>
          {t(
            'teamOpt.frames.particleSub',
            'From the hit that makes them to the Energy.'
          )}
        </Typography>
        <Box sx={{ ...row, py: 1, mt: 0.5, borderBottom: hairline }}>
          <Typography sx={{ ...type.body, flex: 1, fontWeight: 600 }}>
            {everyone}
          </Typography>
          <FramesInput
            value={shortest === longest ? shortest : undefined}
            defaultValue={Math.max(...members.map((m) => particleDelay(m)))}
            min={0}
            max={LONGEST}
            onChange={(v) => set(members, v)}
            label={`${label} · ${everyone}`}
          />
        </Box>
        <Box sx={{ display: 'grid', gap: 0.75, pt: 1 }}>
          {members.map((m, i) => (
            <Box key={m} sx={row}>
              <MemberAvatar characterKey={m} size={26} />
              <Typography noWrap sx={{ ...type.body, flex: 1, minWidth: 0 }}>
                {memberName(t, m, gender)}
              </Typography>
              <FramesInput
                value={times[i]}
                defaultValue={particleDelay(m)}
                min={0}
                max={LONGEST}
                onChange={(v) => set([m], v)}
                label={`${label} · ${memberName(t, m, gender)}`}
              />
            </Box>
          ))}
        </Box>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <Button
            size="small"
            color="inherit"
            disabled={!edited}
            onClick={() => set(members)}
          >
            {t('teamOpt.frames.particleReset', 'Reset to default')}
          </Button>
        </Box>
        <Box
          component="details"
          sx={{
            ...type.label,
            mt: 0.5,
            '& summary': { cursor: 'pointer', mb: 0.5 },
          }}
        >
          <summary>{t('teamOpt.frames.particleRule', 'What to enter')}</summary>
          {t(
            'teamOpt.frames.particleHelp',
            'In game it changes with distance and ping. Up close we measured 64–98 f; from further away it takes longer. Whoever is on the field when they arrive gets the most Energy, so this changes the Energy Recharge each member needs. It counts for a member’s Skill, summons, Favonius weapon and Electro Resonance, in all your teams.'
          )}
        </Box>
      </Popover>
    </>
  )
}
