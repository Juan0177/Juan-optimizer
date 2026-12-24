import { AnvilIcon, DiscordIcon } from '@genshin-optimizer/common/svgicons'
import {
  BootstrapTooltip,
  CardThemed,
  PageHeader,
} from '@genshin-optimizer/common/ui'
import { FlowerIcon } from '@genshin-optimizer/gi/svgicons'
import { giTokens } from '@genshin-optimizer/gi/theme'
import {
  Backpack,
  Computer,
  Download,
  EmojiEvents,
  OpenInNew,
  PersonSearch,
  SendToMobile,
  SportsEsports,
  Upload,
  WarningAmberRounded,
  YouTube,
} from '@mui/icons-material'
import { Box, Button, IconButton, Link, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import AdScanner from './AdeptiScanner.png'
import Artiscan from './artiscan.png'
import GIScanner from './GIScanner.png'
import Irminsul from './Irminsul.webp'

const tagIcons = {
  pc: <Computer />,
  mobile: <SendToMobile />,
  ps: <SportsEsports />,
  characters: <PersonSearch />,
  weapons: <AnvilIcon />,
  materials: <Backpack />,
  achievements: <EmojiEvents />,
  addlArti: <FlowerIcon />,
  gameMani: <WarningAmberRounded />,
  packetCap: <WarningAmberRounded />,
} as const
type Tag = keyof typeof tagIcons

type Scanner = {
  key: 'nb' | 'ik' | 'as' | 'is'
  name: string
  picture: string
  /** Its picture is a logo, to show whole */
  logo?: boolean
  href: string
  /** Runs in the browser: nothing to download */
  web?: boolean
  video?: string
  discord?: string
  tags: Tag[]
}
const scanners: Scanner[] = [
  {
    key: 'nb',
    name: 'Artiscan',
    picture: Artiscan,
    logo: true,
    href: 'https://artiscan.ninjabay.org/',
    web: true,
    video: 'https://youtu.be/_qzzunuef4Y',
    tags: ['pc', 'mobile', 'ps'],
  },
  {
    key: 'ik',
    name: 'Inventory Kamera',
    picture: GIScanner,
    href: 'https://github.com/taiwenlee/Inventory_Kamera/blob/master/README.md',
    discord: 'https://discord.gg/zh56aVWe3U',
    tags: ['pc', 'characters', 'weapons', 'materials', 'addlArti', 'gameMani'],
  },
  {
    key: 'as',
    name: 'AdeptiScanner',
    picture: AdScanner,
    href: 'https://github.com/D1firehail/AdeptiScanner-GI/blob/master/README.md',
    tags: ['pc', 'characters', 'weapons', 'addlArti', 'gameMani'],
  },
  {
    key: 'is',
    name: 'Irminsul',
    picture: Irminsul,
    href: 'https://konkers.github.io/irminsul/02-quickstart.html',
    discord: 'https://discord.gg/aQqdZPHEpP',
    tags: [
      'pc',
      'characters',
      'weapons',
      'materials',
      'achievements',
      'addlArti',
      'packetCap',
    ],
  },
]

/** Programs that read a player's inventory out of the game into a file to upload */
export default function PageScanner() {
  const { t } = useTranslation(['page_scanner', 'ui'])
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mb: 1 }}>
      <PageHeader
        title={t('ui:tabs.scanner')}
        actions={
          <Button
            variant="outlined"
            color="inherit"
            component={RouterLink}
            to="/setting"
            startIcon={<Upload />}
          >
            {t('upload', 'Upload a scan')}
          </Button>
        }
      />
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns:
            'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
        }}
      >
        {scanners.map((scanner) => (
          <ScannerCard key={scanner.key} scanner={scanner} />
        ))}
      </Box>
    </Box>
  )
}

const newTab = { target: '_blank', rel: 'noreferrer' }

function ScannerCard({ scanner }: { scanner: Scanner }) {
  const { t } = useTranslation('page_scanner')
  const { key, name, picture, logo, href, web, video, discord, tags } = scanner
  return (
    <CardThemed
      component="article"
      sx={{ display: 'flex', flexDirection: 'column' }}
    >
      <Box
        component="img"
        src={picture}
        alt=""
        loading="lazy"
        sx={{
          display: 'block',
          width: '100%',
          aspectRatio: '16 / 9',
          objectFit: logo ? 'contain' : 'cover',
          objectPosition: logo ? 'center' : 'top',
          // (the others are white windows)
          filter: logo ? undefined : 'brightness(0.85)',
        }}
      />
      <Box
        sx={{
          p: { xs: 1.5, sm: 2 },
          flexGrow: 1,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.5,
        }}
      >
        <Typography component="h2" sx={{ fontSize: 17, fontWeight: 650 }}>
          {name}
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          {tags.map((tag) => (
            <TagChip key={tag} tag={tag} />
          ))}
        </Box>
        <Box
          sx={{
            display: 'grid',
            gap: 1,
            fontSize: 14,
            lineHeight: 1.55,
            '& p': { m: 0 },
          }}
        >
          <About scanner={key} />
        </Box>
        <Box
          sx={{
            mt: 'auto',
            pt: 0.5,
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          <Button
            variant="outlined"
            color="inherit"
            href={href}
            {...newTab}
            startIcon={web ? <OpenInNew /> : <Download />}
            aria-label={`${web ? t('open', 'Open') : t('download', 'Download')} ${name}`}
            sx={{ mr: 'auto' }}
          >
            {web ? t('open', 'Open') : t('download', 'Download')}
          </Button>
          {video && (
            <BootstrapTooltip title={t('video', 'How to use it (video)')}>
              <IconButton href={video} {...newTab}>
                <YouTube />
              </IconButton>
            </BootstrapTooltip>
          )}
          {discord && (
            <BootstrapTooltip title="Discord">
              <IconButton href={discord} {...newTab}>
                <DiscordIcon />
              </IconButton>
            </BootstrapTooltip>
          )}
        </Box>
      </Box>
    </CardThemed>
  )
}

/** What a scanner reads and where, or what to know first (amber, with the reason in its tooltip) */
function TagChip({ tag }: { tag: Tag }) {
  const { t } = useTranslation('page_scanner')
  const risky = tag === 'gameMani' || tag === 'packetCap'
  const why = risky ? (
    <Risk strong={tag === 'packetCap'} />
  ) : tag === 'addlArti' ? (
    t('addlArtiText')
  ) : undefined
  const chip = (
    <Box
      component="span"
      tabIndex={why ? 0 : undefined}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.625,
        height: 26,
        px: 1,
        borderRadius: 1,
        bgcolor: giTokens.panelDark,
        fontSize: 13,
        color: risky ? 'warning.light' : 'text.secondary',
        cursor: why ? 'help' : undefined,
        '& svg': { fontSize: 16 },
      }}
    >
      {tagIcons[tag]}
      {t(`tags.${tag}`)}
    </Box>
  )
  return why ? (
    <BootstrapTooltip placement="top" describeChild title={why}>
      {chip}
    </BootstrapTooltip>
  ) : (
    chip
  )
}

function Risk({ strong }: { strong: boolean }) {
  const { t } = useTranslation('page_scanner')
  return (
    <Trans t={t} i18nKey={strong ? 'tosStrongWarn' : 'tosWarn'}>
      As any tools that indirectly interact with the game, although their usage
      is virtually undetectable,
      <Link
        color="inherit"
        href="https://genshin.mihoyo.com/en/news/detail/5763"
        {...newTab}
      >
        there could still be risk with using them.
      </Link>
      Users discretion is advised.
    </Trans>
  )
}

function Site({ href, children }: { href: string; children?: ReactNode }) {
  return (
    <Link color="inherit" href={href} {...newTab}>
      {children}
    </Link>
  )
}
const seelie = <Site href="https://seelie.me/">Seelie.me</Site>

function About({ scanner }: { scanner: Scanner['key'] }) {
  const { t } = useTranslation('page_scanner')
  const english = (
    <p>
      <Trans t={t} i18nKey="goodeng">
        This app only scans in English and exports to
        <code>GOOD</code>
        format.
      </Trans>
    </p>
  )
  const materials = (
    <p>
      <Trans t={t} i18nKey="seelieme">
        This app can also scan materials for
        {seelie}
      </Trans>
    </p>
  )
  switch (scanner) {
    case 'nb':
      return (
        <>
          <p>{t('nb.p1')}</p>
          <p>{t('nb.p2')}</p>
          <p>{t('nb.p3')}</p>
          {english}
        </>
      )
    case 'ik':
      return (
        <>
          <p>{t('ik.p1')}</p>
          {materials}
          {english}
        </>
      )
    case 'as':
      return (
        <>
          <p>
            <Trans t={t} i18nKey="as.p1">
              Scans all artifacts and weapons in your inventory. Has a manual
              scanning mode and can also import via
              <Site href="https://enka.network/">Enka.Network</Site>.
            </Trans>
          </p>
          {english}
        </>
      )
    case 'is':
      return (
        <>
          <p>{t('is.p1')}</p>
          {materials}
          <p>
            <Trans t={t} i18nKey="is.p2">
              This app is also able to scan achievements for
              <Site href="https://paimon.moe">Paimon.moe</Site>
              and
              {seelie}.
            </Trans>
          </p>
          <p>
            <Trans t={t} i18nKey="good">
              This app exports to
              <code>GOOD</code>
              format.
            </Trans>
          </p>
        </>
      )
  }
}
