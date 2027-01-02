import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { Tooltip, Typography } from '@mui/material'
import { useTranslation } from 'react-i18next'
import { memberName, numSx, type } from './ui'

/** "33% hit twice": the share of an attack's hits that may come twice (Columbina's Lunar Domain) */
export function useHitTwice() {
  const { t } = useTranslation(['page_team', 'charNames_gen'])
  const { gender } = useDBMeta()
  return (twice: number) => {
    const percent = Math.round(twice * 100)
    return percent
      ? {
          text: t('teamOpt.rotation.hitTwice', {
            percent,
            defaultValue: '{{percent}}% hit twice',
          }),
          hint: t('teamOpt.rotation.hitTwiceHint', {
            name: memberName(t, 'Columbina', gender),
            defaultValue:
              'During {{name}}’s Burst, each of these hits has a 33% chance to hit a second time. The damage counts that on average; the number of hits leaves it out, as the timeline does.',
          }),
        }
      : undefined
  }
}

export function HitTwice({ twice }: { twice: number }) {
  const shown = useHitTwice()(twice)
  return shown ? (
    <Tooltip title={shown.hint} placement="top">
      <Typography
        component="div"
        sx={{ ...type.label, fontSize: 12, ...numSx }}
      >
        {shown.text}
      </Typography>
    </Tooltip>
  ) : null
}
