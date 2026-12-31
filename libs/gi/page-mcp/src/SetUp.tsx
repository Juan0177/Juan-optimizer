import { CodeBlock, Fold } from '@genshin-optimizer/common/ui'
import { giCtaSx, giTokens } from '@genshin-optimizer/gi/theme'
import { countUse } from '@genshin-optimizer/gi/usage'
import AddRoundedIcon from '@mui/icons-material/AddRounded'
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded'
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded'
import {
  Box,
  type BoxProps,
  Button,
  Link,
  Tab,
  Tabs,
  type Theme,
  Typography,
  useMediaQuery,
} from '@mui/material'
import type { ReactNode } from 'react'
import { useId, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { boxSx } from './box'
import { ChatGptForm } from './ChatGptForm'
import { CopyText } from './CopyText'
import { exampleTeam } from './example'
import {
  CONNECTOR,
  claudeFile,
  claudeLink,
  commands,
  cursorLink,
  DOWNLOADS,
  PACKAGE,
  SITE,
  settingsJson,
  vsCodeLink,
} from './install'
import { useNamesText } from './useNamesText'

declare const __GO_BETA_LABEL__: string

/** (the beta site has none of the files) */
const files =
  typeof __GO_BETA_LABEL__ === 'string' && __GO_BETA_LABEL__
    ? `${SITE}/${DOWNLOADS}`
    : DOWNLOADS

const apps = {
  chatgpt: { name: 'ChatGPT', Steps: ChatGpt },
  claude: { name: 'Claude', Steps: Claude },
  claudeCode: {
    name: 'Claude Code',
    Steps: () => <InTerminal text={commands.claudeCode} />,
  },
  codex: {
    name: 'Codex',
    Steps: () => <InTerminal text={commands.codex} />,
  },
  cursor: {
    name: 'Cursor',
    Steps: () => (
      <>
        <AddTo app="Cursor" link={cursorLink} />
        <NeedsNode />
      </>
    ),
  },
  vscode: {
    name: 'VS Code',
    Steps: () => (
      <>
        <AddTo app="VS Code" link={vsCodeLink} />
        <NeedsNode />
      </>
    ),
  },
  other: { name: undefined, Steps: InSettings },
}
type App = keyof typeof apps

const AFTER_NAME = { xs: 3, sm: 2.5 }

/** The apps, and what to do in the one picked */
export function SetUp({ onPick }: { onPick: (app: string) => void }) {
  const { t } = useTranslation('page_mcp')
  const id = useId()
  const [app, setApp] = useState<App>('chatgpt')
  const { Steps } = apps[app]
  return (
    <>
      <Tabs
        value={app}
        onChange={(_, picked: App) => {
          setApp(picked)
          onPick(picked)
        }}
        variant="scrollable"
        scrollButtons={false}
        aria-label={t('app')}
        sx={{
          minHeight: 0,
          mb: 3,
          boxShadow: `inset 0 -1px ${giTokens.hairlineStrong}`,
          // (on a phone the row goes on past the edge and fades out there: the room after each name is
          // the tab's own, so that one scrolled to is clear of the fade)
          '& .MuiTabs-scroller': {
            maskImage: {
              xs: 'linear-gradient(to left, transparent, #000 24px)',
              sm: 'none',
            },
          },
          '& .MuiTab-root': {
            minWidth: 0,
            minHeight: 42,
            p: 0,
            pr: AFTER_NAME,
            fontSize: 14,
            '&:hover': { color: 'text.primary' },
          },
          '& .MuiTabs-indicator': {
            pr: AFTER_NAME,
            boxSizing: 'border-box',
            backgroundClip: 'content-box',
          },
        }}
      >
        {(Object.keys(apps) as App[]).map((key) => (
          <Tab
            key={key}
            value={key}
            id={`${id}-${key}`}
            aria-controls={id}
            label={apps[key].name ?? t('others')}
          />
        ))}
      </Tabs>
      <Way role="tabpanel" id={id} aria-labelledby={`${id}-${app}`}>
        <Steps />
      </Way>
    </>
  )
}

const setUpDone = () => countUse('mcp-setup')

const ctaSx = [giCtaSx, { minHeight: 44, px: 2.5, fontSize: 15 }]

function Claude() {
  const { t } = useTranslation('page_mcp')
  return (
    <BothWays
      inApp={
        <>
          <Button
            href={files + claudeFile}
            download
            onClick={setUpDone}
            variant="contained"
            startIcon={<DownloadRoundedIcon />}
            sx={ctaSx}
          >
            {t('claude.download')}
          </Button>
          <Text>{t('claude.open')}</Text>
        </>
      }
      onWeb={<AddTo app="Claude" link={claudeLink} />}
    />
  )
}

function ChatGpt() {
  const { t } = useTranslation('page_mcp')
  return (
    <>
      <InChat />
      <OtherWay title={t('desktop')}>
        <Text>{t('chatgpt.open')}</Text>
        <ChatGptForm onCopy={setUpDone} />
        <Text>{t('chatgpt.save')}</Text>
        <NeedsNode />
      </OtherWay>
    </>
  )
}

/** (the chat has a computer of its own, which gets the package) */
function InChat() {
  const { t } = useTranslation('page_mcp')
  const names = useNamesText()
  return (
    <>
      <Text>{t('chat')}</Text>
      <CopyText
        text={t('say', { npm: PACKAGE, team: names(...exampleTeam) })}
        onCopy={setUpDone}
      />
    </>
  )
}

function InTerminal({ text }: { text: string }) {
  const { t } = useTranslation('page_mcp')
  return (
    <>
      <Text>{t('terminal')}</Text>
      <Command text={text} />
      <NeedsNode />
    </>
  )
}

/** Opens the app, which asks whether to add it */
function AddTo({ app, link }: { app: string; link: string }) {
  const { t } = useTranslation('page_mcp')
  return (
    <Button
      href={link}
      {...(link.startsWith('https:') && {
        target: '_blank',
        rel: 'noopener noreferrer',
      })}
      onClick={setUpDone}
      variant="contained"
      startIcon={<AddRoundedIcon />}
      sx={ctaSx}
    >
      {t('addTo', { app })}
    </Button>
  )
}

function InSettings() {
  const { t } = useTranslation('page_mcp')
  return (
    <BothWays
      inApp={
        <>
          <Text>{t('settings')}</Text>
          <Command text={settingsJson} />
          <NeedsNode />
        </>
      }
      onWeb={
        <>
          <Text>{t('connector')}</Text>
          <CopyText text={CONNECTOR} onCopy={setUpDone} />
        </>
      }
    />
  )
}

function Way({ children, ...props }: { children: ReactNode } & BoxProps) {
  return (
    <Box
      {...props}
      sx={{
        display: 'grid',
        justifyItems: 'start',
        gap: 1.5,
        gridTemplateColumns: 'minmax(0, 1fr)',
        '& > div': { width: '100%' },
      }}
    >
      {children}
    </Box>
  )
}

/** The way for the device this is read on, the other one folded */
function BothWays({ inApp, onWeb }: { inApp: ReactNode; onWeb: ReactNode }) {
  const { t } = useTranslation('page_mcp')
  const isPhone = useMediaQuery((theme: Theme) => theme.breakpoints.down('sm'))
  return isPhone ? (
    <>
      {onWeb}
      <OtherWay title={t('desktop')}>{inApp}</OtherWay>
    </>
  ) : (
    <>
      {inApp}
      <OtherWay title={t('web')}>{onWeb}</OtherWay>
    </>
  )
}

/** The way for where this is not read on, folded */
function OtherWay({ title, children }: { title: string; children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <Box sx={{ mt: 1 }}>
      <Button
        variant="text"
        color="inherit"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        endIcon={
          <KeyboardArrowDownRoundedIcon
            sx={{
              transform: isOpen ? 'rotate(180deg)' : 'none',
              transition: 'transform .18s',
            }}
          />
        }
        sx={{
          ml: -1,
          px: 1,
          color: isOpen ? 'text.primary' : 'text.secondary',
          '&:hover': { color: 'text.primary' },
        }}
      >
        {title}
      </Button>
      <Fold in={isOpen} unmountOnExit>
        <Box sx={{ pt: 1 }}>
          <Way>{children}</Way>
        </Box>
      </Fold>
    </Box>
  )
}

function Text({ children }: { children: ReactNode }) {
  return (
    <Typography
      color="text.secondary"
      sx={{ fontSize: 14, lineHeight: 1.5, textWrap: 'pretty' }}
    >
      {children}
    </Typography>
  )
}

function Command({ text }: { text: string }) {
  return (
    <Box
      sx={{
        '& > div': boxSx,
        '& .MuiIconButton-root': { color: 'text.secondary' },
      }}
    >
      <CodeBlock text={text} isNumbered={false} onCopy={setUpDone} />
    </Box>
  )
}

function NeedsNode() {
  const { t } = useTranslation('page_mcp')
  return (
    <Typography color="text.secondary" sx={{ fontSize: 13 }}>
      <Trans
        t={t}
        i18nKey="node"
        components={{
          node: (
            <Link
              href="https://nodejs.org"
              target="_blank"
              rel="noopener noreferrer"
              color="text.primary"
            />
          ),
        }}
      />
    </Typography>
  )
}
