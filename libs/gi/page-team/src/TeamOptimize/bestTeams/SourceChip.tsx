// juanlab: find the best teams, a member's real build and a generated one told apart at a glance
import { giTokens } from '@genshin-optimizer/gi/theme'
import { alpha, Box } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { numSx } from '../ui'

/** A real build, or a TC one the user has saved: a filled chip. A TC build: a dashed outline, with its rolls once it is made */
export function SourceChip({
  own,
  saved,
  made,
  changed,
  rolls,
  constellation,
  chosen,
  brief,
}: {
  own: boolean
  /** Its own is a TC build the user has saved */
  saved?: boolean
  /** Its own is made of the free pieces: `false`, it cannot be */
  made?: boolean
  /** Its build may have changed since: nothing is said of it */
  changed?: boolean
  rolls?: { rolls: number; asked: number }
  /** The one a TC build is made at; `chosen`: not the character's own */
  constellation?: number
  chosen?: boolean
  /** Little room on a phone: the constellation alone there */
  brief?: boolean
}) {
  const { t } = useTranslation('juanlab')
  // (a 4★ piece's rolls count 0.8)
  const whole = rolls && {
    rolls: Math.round(rolls.rolls),
    asked: Math.round(rolls.asked),
  }
  return (
    <Box
      component="span"
      title={
        own
          ? changed
            ? undefined
            : t(
                made === undefined
                  ? saved
                    ? 'bestTeams.savedTcTip'
                    : 'bestTeams.buildTip'
                  : made
                    ? 'bestTeams.madeTip'
                    : 'bestTeams.noBuildTip'
              )
          : whole && t('bestTeams.tcOfTip', whole)
      }
      sx={{
        display: 'inline-block',
        boxSizing: 'border-box',
        height: 17,
        px: 0.625,
        borderRadius: 0.75,
        fontSize: 11,
        fontWeight: 600,
        lineHeight: '15px',
        whiteSpace: 'nowrap',
        ...numSx,
        ...(own
          ? {
              color: 'text.primary',
              bgcolor: alpha(giTokens.parchment, 0.14),
              border: '1px solid transparent',
            }
          : {
              color: 'text.secondary',
              border: `1px dashed ${alpha(giTokens.parchment, 0.35)}`,
            }),
        ...(chosen && { color: 'primary.main', borderColor: 'primary.main' }),
      }}
    >
      {own
        ? t(
            made === undefined
              ? saved
                ? 'bestTeams.savedTc'
                : 'bestTeams.build'
              : made
                ? 'bestTeams.made'
                : 'bestTeams.noBuild'
          )
        : whole
          ? t('bestTeams.tcOf', whole)
          : !brief && t('bestTeams.tc')}
      {brief && (
        <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
          {t('bestTeams.tc')}
        </Box>
      )}
      {constellation !== undefined && ` C${constellation}`}
    </Box>
  )
}
