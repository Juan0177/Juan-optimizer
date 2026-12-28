import type {
  StygianBoss,
  StygianPhaseKey,
} from '@genshin-optimizer/engine/fight'
import { stygianFightModelled } from '@genshin-optimizer/engine/fight'
import { StygianResSummary, stygianPhaseName } from '@genshin-optimizer/gi/ui'
import { Box, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { numSx, Segmented, type } from '../TeamOptimize/ui'

/**
 * A boss's RES in each of its phases. With its whole fight modelled they are only shown: its time to
 * defeat goes through all of them, the damage is at its main one's. Else the phase is picked here,
 * for both.
 */
export function BossPhases({
  boss,
  phase,
  onPhase,
}: {
  boss: StygianBoss
  phase: StygianPhaseKey
  onPhase: (phase: StygianPhaseKey) => void
}) {
  const { t } = useTranslation('page_team')
  const current = boss.phases.find((p) => p.key === phase) ?? boss.phases[0]
  const several = boss.phases.length > 1
  if (several && stygianFightModelled(boss.id))
    return (
      <Box sx={{ display: 'grid', gap: 0.75, minWidth: 0 }}>
        <Box
          component="dl"
          aria-label={t('enemy.resByPhase', 'RES in each phase')}
          sx={{
            m: 0,
            display: 'grid',
            gridTemplateColumns: 'max-content minmax(0, 1fr)',
            columnGap: 2,
            rowGap: 0.5,
            fontSize: 13.5,
            ...numSx,
            '& dd': { m: 0, minWidth: 0 },
          }}
        >
          {boss.phases.map((p) => (
            <Box key={p.key} sx={{ display: 'contents' }}>
              <Box
                component="dt"
                sx={{
                  color:
                    p.key === boss.main ? 'text.primary' : 'text.secondary',
                  fontWeight: p.key === boss.main ? 650 : 400,
                }}
              >
                {stygianPhaseName(t, p.key)}
              </Box>
              <dd>
                <StygianResSummary res={p.res} whole />
              </dd>
            </Box>
          ))}
        </Box>
        <Typography sx={{ ...type.label, fontWeight: 400 }}>
          {t('enemy.resByPhaseNote', {
            defaultValue:
              'DPS and builds are for its {{phase}} RES. The time to defeat it goes through every phase.',
            phase: stygianPhaseName(t, boss.main),
          })}
        </Typography>
      </Box>
    )
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 1.5,
        rowGap: 1,
      }}
    >
      {several && (
        <Segmented
          size="small"
          value={current.key}
          onChange={onPhase}
          aria-label={t('enemy.phase', 'Phase')}
          options={boss.phases.map((p) => ({
            value: p.key,
            label: stygianPhaseName(t, p.key),
          }))}
        />
      )}
      <Typography
        component="div"
        sx={{ fontSize: 13.5, ...numSx, display: 'flex', gap: 1 }}
      >
        <Box component="span" sx={{ color: 'text.secondary' }}>
          {t('enemy.res', 'RES')}
        </Box>
        <StygianResSummary res={current.res} />
      </Typography>
    </Box>
  )
}
