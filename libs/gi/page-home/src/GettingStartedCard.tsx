import {
  useDataManagerKeys,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { useDatabase } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { EnkaImportButton } from '@genshin-optimizer/gi/ui'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import { alpha, Box, Button, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'

const hiddenKey = 'GOGettingStartedHidden'

type Step = {
  key: 'characters' | 'artifacts' | 'team' | 'optimize'
  done: boolean
  to?: string
  secondary?: { key: string; to: string }
}

/**
 * A checklist for new users: the order is the real dependency chain of the app
 * (characters → artifacts → team → optimizer), so the steps are numbered.
 * Disappears once every step is done, or when hidden.
 */
export default function GettingStartedCard() {
  const { t } = useTranslation('page_home')
  const { t: tj } = useTranslation('juanlab') // juanlab
  const titleId = useId()
  const database = useDatabase()
  const chars = useDataManagerKeys(database.chars)
  const arts = useDataManagerKeys(database.arts)
  const teamIds = useDataManagerKeys(database.teams)
  const buildLists = useDataManagerValues(database.generatedBuildList)
  const [hidden, setHidden] = useState(
    () => localStorage.getItem(hiddenKey) === '1'
  )
  if (hidden) return null

  // the most recently edited team with someone in it, to optimize
  const [optimizeId] = teamIds
    .flatMap((id) => {
      const team = database.teams.get(id)
      return team?.loadoutData.some((datum) => datum?.teamCharId)
        ? [{ id, lastEdit: team.lastEdit }]
        : []
    })
    .sort((a, b) => b.lastEdit - a.lastEdit)
    .map(({ id }) => id)
  const steps: Step[] = [
    { key: 'characters', done: chars.length > 0, to: '/characters' },
    {
      key: 'artifacts',
      done: arts.length > 0,
      to: '/setting',
      secondary: { key: 'scanners', to: '/scanner' },
    },
    { key: 'team', done: !!optimizeId, to: '/teams' },
    {
      key: 'optimize',
      done:
        buildLists.some(({ builds }) => builds.length > 0) ||
        teamIds.some(
          (id) =>
            database.teamOptResults.getSummary(id) ||
            database.teamKqmResults.getSummary(id)
        ),
      to: optimizeId && `/teams/${optimizeId}/optimize`,
    },
  ]
  const current = steps.findIndex(({ done }) => !done)
  if (current === -1) return null

  return (
    <Box component="section" aria-labelledby={titleId}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 2,
          mb: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h1"
            id={titleId}
            sx={{
              fontSize: { xs: 24, md: 32 },
              fontWeight: 700,
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
              textWrap: 'balance',
            }}
          >
            {t('hero.title')}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75, maxWidth: 620 }}>
            {t('gettingStarted.subtitle')}
          </Typography>
        </Box>
        <Button
          variant="text"
          color="inherit"
          size="small"
          onClick={() => {
            localStorage.setItem(hiddenKey, '1')
            setHidden(true)
          }}
          sx={{ flexShrink: 0, color: 'text.secondary' }}
        >
          {t('gettingStarted.hide')}
        </Button>
      </Box>
      <Box
        component="ol"
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            sm: 'repeat(2, minmax(0, 1fr))',
            lg: 'repeat(4, minmax(0, 1fr))',
          },
          gap: 1.5,
          listStyle: 'none',
          p: 0,
          m: 0,
        }}
      >
        {steps.map(({ key, done, to, secondary }, index) => {
          const now = index === current
          const action = t(`gettingStarted.steps.${key}.action`)
          return (
            <StepItem
              key={key}
              index={index}
              done={done}
              now={now}
              title={t(`gettingStarted.steps.${key}.title`)}
              description={t(`gettingStarted.steps.${key}.description`)}
            >
              {key === 'characters' && (
                <EnkaImportButton
                  size="small"
                  cta={now}
                  variant={now ? 'contained' : 'outlined'}
                  color="inherit"
                  label={t('gettingStarted.steps.characters.enka')}
                />
              )}
              {to && (
                <Button
                  size="small"
                  variant={
                    key === 'characters'
                      ? 'text'
                      : now
                        ? 'contained'
                        : 'outlined'
                  }
                  color="inherit"
                  component={RouterLink}
                  to={to}
                  sx={now && key !== 'characters' ? giCtaSx : undefined}
                >
                  {action}
                </Button>
              )}
              {/* juanlab: anche l'import da UID (Enka o Akasha) per armi e manufatti; per i personaggi
                  c'è già "Importa da Enka" di Stellar qui sopra */}
              {key === 'artifacts' && (
                <Button
                  size="small"
                  variant="text"
                  color="inherit"
                  onClick={focusUidImport}
                >
                  {tj('home.gettingStartedImport')}
                </Button>
              )}
              {secondary && (
                <Button
                  size="small"
                  variant="text"
                  color="inherit"
                  component={RouterLink}
                  to={secondary.to}
                >
                  {t(`gettingStarted.steps.${key}.${secondary.key}`)}
                </Button>
              )}
            </StepItem>
          )
        })}
      </Box>
    </Box>
  )
}

function StepItem({
  index,
  done,
  now,
  title,
  description,
  children,
}: {
  index: number
  done: boolean
  /** The one to do next */
  now: boolean
  title: string
  description: string
  children: ReactNode
}) {
  const { t } = useTranslation('page_home')
  return (
    <Box
      component="li"
      aria-current={now ? 'step' : undefined}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        p: 2,
        borderRadius: '6px', // juanlab: angoli contenuti (Stellar: 12px)
        bgcolor: now ? giTokens.panelRaised : giTokens.panel,
        border: `1px solid ${now ? giTokens.hairlineStrong : giTokens.hairline}`,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <Box
          component="span"
          role={done ? 'img' : undefined}
          aria-label={done ? t('gettingStarted.done') : undefined}
          sx={{
            flexShrink: 0,
            width: 26,
            height: 26,
            borderRadius: '50%',
            display: 'grid',
            placeItems: 'center',
            fontSize: 13.5,
            fontWeight: 700,
            ...(done
              ? {
                  color: giTokens.signal,
                  bgcolor: alpha(giTokens.signal, 0.14),
                }
              : {
                  color: now ? 'text.primary' : 'text.secondary',
                  boxShadow: `inset 0 0 0 1.5px ${now ? giTokens.gold : giTokens.hairlineStrong}`,
                }),
          }}
        >
          {done ? <CheckRoundedIcon sx={{ fontSize: 17 }} /> : index + 1}
        </Box>
        <Typography
          sx={{
            fontSize: 15,
            fontWeight: 650,
            lineHeight: 1.3,
            color: done ? 'text.secondary' : 'text.primary',
          }}
        >
          {title}
        </Typography>
      </Box>
      {/* finished steps keep their title only, so what is left stays in view */}
      {!done && (
        <>
          <Typography
            color="text.secondary"
            sx={{ fontSize: 13.5, lineHeight: 1.5 }}
          >
            {description}
          </Typography>
          <Box
            sx={{
              mt: 'auto',
              pt: 0.5,
              display: 'flex',
              gap: 1,
              flexWrap: 'wrap',
            }}
          >
            {children}
          </Box>
        </>
      )}
    </Box>
  )
}

/** juanlab: porta alla scheda "Importa dalla vetrina" della home e mette il cursore nel campo dell'UID */
function focusUidImport() {
  const card = document.getElementById('juanlab-import-uid')
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  card?.querySelector('input')?.focus({ preventScroll: true })
}
