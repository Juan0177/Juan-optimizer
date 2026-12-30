import { lazyPart } from '@genshin-optimizer/common/react-util'
import { aboveBottomBar } from '@genshin-optimizer/common/ui'
import { giTokens } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import FeedbackOutlinedIcon from '@mui/icons-material/FeedbackOutlined'
import { alpha, Box, ButtonBase, Tooltip } from '@mui/material'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { installFeedbackLog, pageView } from './feedbackLog'

// (from the start: the details a message carries include the last errors and steps on the page)
installFeedbackLog()

const FeedbackPanel = lazyPart(() =>
  import('./FeedbackPanel.js').then((m) => ({ default: m.FeedbackPanel }))
)

/**
 * Feedback, from any page: a small button at the bottom right opens a panel to report a bug or send
 * an idea, with screenshots (added, dropped anywhere on the panel or pasted) and, if they like, a
 * Discord name for a reply. The page and the app's version go with it. Drafts survive closing it.
 */
/** Opens the feedback panel from elsewhere (phones: the menu and the footer, no floating button) */
export const openFeedback = () =>
  window.dispatchEvent(new Event('stellar:feedback'))

export function FeedbackButton() {
  const { t } = useTranslation('ui')
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  // (what the page had open before the panel covered it)
  const [view, setView] = useState<ReturnType<typeof pageView>>()
  const opened = useCallback(() => {
    countUse('feedback')
    setView(pageView())
    setMounted(true)
    setOpen(true)
  }, [])
  const closed = useCallback(() => setOpen(false), [])
  // (opened from the menu or the footer)
  useEffect(() => {
    window.addEventListener('stellar:feedback', opened)
    return () => window.removeEventListener('stellar:feedback', opened)
  }, [opened])

  return (
    <>
      <Tooltip
        title={t('feedback.button', 'Feedback')}
        placement="left"
        disableHoverListener={open}
      >
        <ButtonBase
          ref={anchor}
          onClick={opened}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t('feedback.open', 'Send feedback or report a bug')}
          sx={(theme) => ({
            position: 'fixed',
            right: 16,
            bottom: aboveBottomBar(20),
            zIndex: theme.zIndex.speedDial,
            display: { xs: 'none', sm: 'inline-flex' },
            alignItems: 'center',
            gap: 0.75,
            height: 40,
            px: { xs: 0, sm: 1.75 },
            width: { xs: 40, sm: 'auto' },
            justifyContent: 'center',
            borderRadius: 999,
            bgcolor: alpha(giTokens.panelRaised, 0.92),
            backdropFilter: 'blur(8px)',
            color: giTokens.parchment,
            boxShadow: `inset 0 0 0 1px ${giTokens.hairlineStrong}, 0 8px 24px rgba(0, 0, 0, 0.35)`,
            fontSize: 13.5,
            fontWeight: 600,
            transition: 'color .15s, box-shadow .15s, transform .15s',
            '&:hover': {
              color: giTokens.gold,
              boxShadow: `inset 0 0 0 1px ${alpha(giTokens.gold, 0.55)}, 0 8px 24px rgba(0, 0, 0, 0.35)`,
            },
            '&:focus-visible': {
              outline: `2px solid ${giTokens.gold}`,
              outlineOffset: 2,
            },
            '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
          })}
        >
          <FeedbackOutlinedIcon sx={{ fontSize: 19 }} />
          <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
            {t('feedback.button', 'Feedback')}
          </Box>
        </ButtonBase>
      </Tooltip>

      {mounted && (
        <Suspense fallback={null}>
          <FeedbackPanel
            open={open}
            onClose={closed}
            anchor={anchor}
            view={view}
          />
        </Suspense>
      )}
    </>
  )
}
