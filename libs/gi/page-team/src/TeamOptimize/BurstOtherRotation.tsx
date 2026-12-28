import { Fold } from '@genshin-optimizer/common/ui'
import type { RotationMember } from '@genshin-optimizer/engine/sim'
import { parseRotation } from '@genshin-optimizer/engine/sim'
import { useSimText } from '@genshin-optimizer/gi/i18n'
import { giTokens } from '@genshin-optimizer/gi/theme'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import { alpha, Box, Button, InputBase } from '@mui/material'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { mono } from './RotationInline'
import { tokens, type } from './ui'

/** The list's head (`title`), and another rotation to compare: written here, from the one shown */
export function BurstOtherRotation({
  title,
  from,
  names,
  disabled,
  onAdd,
}: {
  title: ReactNode
  /** What it starts from */
  from: string
  names: readonly RotationMember[]
  disabled?: boolean
  onAdd: (text: string) => void
}) {
  const { t } = useTranslation('page_team')
  const simText = useSimText()
  const [draft, setDraft] = useState<string>()
  const isOpen = draft !== undefined
  const text = draft?.trim() ?? ''
  const { warnings, steps } = useMemo(
    () => parseRotation(text, names),
    [text, names]
  )
  const canAdd = steps.some((s) => s.actions.length)
  return (
    <Box>
      <Box
        sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 32 }}
      >
        <Box sx={{ ...type.label, flexGrow: 1, minWidth: 0 }}>{title}</Box>
        <Button
          size="small"
          color="inherit"
          disabled={disabled}
          aria-expanded={isOpen}
          aria-label={t('teamOpt.bursts.addOther', 'Compare another rotation')}
          onClick={() => setDraft(isOpen ? undefined : from)}
          startIcon={<AddRoundedIcon sx={{ fontSize: '16px !important' }} />}
          sx={{
            flexShrink: 0,
            fontSize: 12.5,
            whiteSpace: 'nowrap',
            color: 'text.secondary',
          }}
        >
          {t('teamOpt.bursts.addOtherShort', 'Another rotation')}
        </Button>
      </Box>
      <Fold in={isOpen} unmountOnExit>
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!canAdd) return
            onAdd(text)
            setDraft(undefined)
          }}
          sx={{ display: 'grid', gap: 0.75, pt: 0.5, pb: 1.5 }}
        >
          <InputBase
            multiline
            autoFocus
            maxRows={6}
            value={draft ?? ''}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return
              // (it closes this, not the dialog)
              e.stopPropagation()
              setDraft(undefined)
            }}
            inputProps={{
              'aria-label': t('teamOpt.bursts.otherText', 'Another rotation'),
              spellCheck: false,
            }}
            sx={{
              px: 1.25,
              py: 1,
              fontFamily: mono,
              fontSize: 13,
              lineHeight: 1.5,
              borderRadius: tokens.radius.control,
              bgcolor: alpha(giTokens.parchment, 0.03),
              boxShadow: `inset 0 0 0 1px ${tokens.hairlineStrong}`,
              '&.Mui-focused': { boxShadow: `inset 0 0 0 1px ${tokens.gold}` },
            }}
          />
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 0.75,
            }}
          >
            <Box
              role="status"
              sx={{
                flexGrow: 1,
                minWidth: 0,
                fontSize: 12,
                color: 'text.secondary',
              }}
            >
              {simText(warnings[0] ?? '')}
            </Box>
            <Button
              size="small"
              color="inherit"
              onClick={() => setDraft(undefined)}
              sx={{ color: 'text.secondary' }}
            >
              {t('teamOpt.bursts.cancel', 'Cancel')}
            </Button>
            <Button
              type="submit"
              size="small"
              color="inherit"
              variant="outlined"
              disabled={!canAdd}
              sx={{ borderColor: tokens.hairlineStrong }}
            >
              {t('teamOpt.bursts.compareOther', 'Compare')}
            </Button>
          </Box>
        </Box>
      </Fold>
    </Box>
  )
}
