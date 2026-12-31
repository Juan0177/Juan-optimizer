import { GAME_ELEMENT } from '@genshin-optimizer/gi/share-picture'
import { alpha, Box, ButtonBase, Tooltip } from '@mui/material'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  isKqmSheetTheme,
  KQM_SHEET_THEMES,
  type KqmSheetTheme,
  type KqmSheetThemeId,
} from './kqmSheetThemes'

const storageKey = 'share_sheet_theme'
/** A swatch's member cells */
// (juanlab: read when drawn, not when the module loads: gi/ui's util and this module import each
// other through the components' index, and GAME_ELEMENT may not be set yet then)
const swatchHues = () =>
  (['electro', 'anemo', 'cryo'] as const).map(
    (element) => GAME_ELEMENT[element]
  )
/** Light ones first, then dark */
const ORDER: KqmSheetThemeId[] = [
  'paper',
  'ledger',
  'sakura',
  'parchment',
  'bento',
  'breeze',
  'graphite',
  'midnight',
  'abyss',
  'terminal',
  'lantern',
  'ember',
  'glass',
  'neon',
]

/** The sheet pictures' theme, kept on this device (Paper until another is picked) */
export function useSheetTheme() {
  const [theme, setTheme] = useState<KqmSheetThemeId>(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      return isKqmSheetTheme(stored) ? stored : 'paper'
    } catch {
      return 'paper'
    }
  })
  useEffect(() => {
    try {
      if (theme === 'paper') localStorage.removeItem(storageKey)
      else localStorage.setItem(storageKey, theme)
    } catch {
      // (kept for this visit only)
    }
  }, [theme])
  return [theme, setTheme] as const
}

/** The themes as small swatches of their colors, the chosen one ringed */
export function SheetThemePicker({
  value,
  onChange,
}: {
  value: KqmSheetThemeId
  onChange: (theme: KqmSheetThemeId) => void
}) {
  const { t } = useTranslation('ui')
  const names: Record<KqmSheetThemeId, string> = {
    paper: t('shareTheme.paper', 'Paper'),
    graphite: t('shareTheme.graphite', 'Graphite'),
    ledger: t('shareTheme.ledger', 'Ledger'),
    midnight: t('shareTheme.midnight', 'Midnight'),
    sakura: t('shareTheme.sakura', 'Sakura'),
    parchment: t('shareTheme.parchment', 'Parchment'),
    abyss: t('shareTheme.abyss', 'Abyss'),
    ember: t('shareTheme.ember', 'Ember'),
    glass: t('shareTheme.glass', 'Glass'),
    bento: t('shareTheme.bento', 'Bento'),
    terminal: t('shareTheme.terminal', 'Terminal'),
    neon: t('shareTheme.neon', 'Neon'),
    lantern: t('shareTheme.lantern', 'Lantern'),
    breeze: t('shareTheme.breeze', 'Breeze'),
  }
  return (
    <Box
      role="radiogroup"
      aria-label={t('shareTheme.label', 'Theme')}
      sx={{
        display: 'flex',
        gap: 1,
        overflowX: 'auto',
        pb: 0.5,
        mx: -0.5,
        px: 0.5,
        scrollbarWidth: 'thin',
      }}
    >
      {ORDER.map((id) => {
        const th: KqmSheetTheme = KQM_SHEET_THEMES[id]
        const on = id === value
        return (
          <Tooltip key={id} title={names[id]} arrow disableInteractive>
            <ButtonBase
              role="radio"
              aria-checked={on}
              aria-label={names[id]}
              onClick={() => onChange(id)}
              sx={(theme) => ({
                flex: '0 0 auto',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.5,
                p: 0.625,
                borderRadius: 1,
                color: on ? 'text.primary' : 'text.secondary',
                fontSize: 12,
                fontWeight: on ? 700 : 500,
                boxShadow: on
                  ? `inset 0 0 0 2px ${theme.palette.text.primary}`
                  : `inset 0 0 0 1px ${alpha(theme.palette.text.primary, 0.12)}`,
                transition: 'box-shadow .15s, color .15s, transform .18s',
                '&:hover': { color: 'text.primary' },
                '&:active': { transform: 'scale(.96)' },
              })}
            >
              {/* (the theme in miniature: its page, its header row, two members' cells) */}
              <Box
                aria-hidden
                sx={{
                  width: 58,
                  height: 36,
                  borderRadius: 1,
                  overflow: 'hidden',
                  background: th.page,
                  border: `1px solid ${th.grid}`,
                  display: 'grid',
                  gridTemplateRows: '9px 1fr',
                }}
              >
                <Box sx={{ background: th.head }} />
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1fr',
                    gap: '2px',
                    p: '3px',
                  }}
                >
                  {swatchHues().map((hue) => (
                    <Box
                      key={hue}
                      sx={{
                        borderRadius: '2px',
                        background: th.barColor ?? hue,
                        opacity: th.dark ? 0.85 : 0.7,
                      }}
                    />
                  ))}
                </Box>
              </Box>
              {names[id]}
            </ButtonBase>
          </Tooltip>
        )
      })}
    </Box>
  )
}
