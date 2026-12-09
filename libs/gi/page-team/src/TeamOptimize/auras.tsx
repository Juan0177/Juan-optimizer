import { alpha, Box } from '@mui/material'
import type { Theme } from '@mui/material/styles'
import { useTranslation } from 'react-i18next'
import type { AuraKey } from './timelineModel'

const AURA_ELEMENT: Record<AuraKey, string> = {
  pyro: 'pyro',
  hydro: 'hydro',
  electro: 'electro',
  cryo: 'cryo',
  dendro: 'dendro',
  quicken: 'dendro',
  frozen: 'cryo',
  burning: 'pyro',
}
export const AURA_NAME: Record<AuraKey, string> = {
  pyro: 'Pyro',
  hydro: 'Hydro',
  electro: 'Electro',
  cryo: 'Cryo',
  dendro: 'Dendro',
  quicken: 'Quicken',
  frozen: 'Frozen',
  burning: 'Burning',
}
const ELEMENT_NAME: Record<string, string> = {
  ...AURA_NAME,
  anemo: 'Anemo',
  geo: 'Geo',
}
export const auraColor = (theme: Theme, aura: AuraKey) => {
  const palette = theme.palette as unknown as Record<string, { main: string }>
  return (palette[aura] ?? palette[AURA_ELEMENT[aura]])?.main ?? '#999'
}

/** The enemy's auras at a moment, a chip each in its element's colour */
export function AuraChips({ auras }: { auras: AuraKey[] }) {
  const { t } = useTranslation('page_team')
  return (
    <>
      {auras.map((aura) => (
        <Box
          key={aura}
          component="span"
          sx={(theme) => ({
            px: 0.75,
            borderRadius: 1,
            fontSize: 11.5,
            fontWeight: 650,
            lineHeight: '18px',
            whiteSpace: 'nowrap',
            color: auraColor(theme, aura),
            bgcolor: alpha(auraColor(theme, aura), 0.14),
            boxShadow: `inset 0 0 0 1px ${alpha(auraColor(theme, aura), 0.4)}`,
          })}
        >
          {t(`teamOpt.timeline.aura.${aura}`, AURA_NAME[aura])}
        </Box>
      ))}
    </>
  )
}

/**
 * The element a hit applies (through its ICD): a bead and its name, in the element's colour (only
 * the bead where room is short)
 */
export function AppliedElement({
  element,
  short,
}: {
  element: string
  short?: boolean
}) {
  const { t } = useTranslation('page_team')
  const text = t('teamOpt.timeline.applies', {
    defaultValue: 'Applies {{element}}',
    element: t(`teamOpt.timeline.aura.${element}`, ELEMENT_NAME[element]),
  })
  return (
    <Box
      component="span"
      role={short ? 'img' : undefined}
      aria-label={short ? text : undefined}
      sx={(theme) => ({
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        flexShrink: 0,
        fontSize: 11.5,
        fontWeight: 650,
        whiteSpace: 'nowrap',
        color: auraColor(theme, element as AuraKey),
        '&::before': {
          content: '""',
          width: 7,
          height: 7,
          borderRadius: 999,
          bgcolor: 'currentColor',
        },
      })}
    >
      {!short && text}
    </Box>
  )
}
