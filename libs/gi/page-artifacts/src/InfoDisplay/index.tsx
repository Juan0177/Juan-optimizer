import { iconInlineProps } from '@genshin-optimizer/common/svgicons'
import { range } from '@genshin-optimizer/common/util'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { cachedArtifact } from '@genshin-optimizer/gi/db'
import type { IArtifact } from '@genshin-optimizer/gi/good'
import { ArtifactCardObj } from '@genshin-optimizer/gi/ui'
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded'
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded'
import SettingsIcon from '@mui/icons-material/Settings'
import StarRoundedIcon from '@mui/icons-material/StarRounded'
import type { TypographyProps } from '@mui/material'
import { Box, Button, Link, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'

const example = (
  artifact: Pick<IArtifact, 'setKey' | 'slotKey' | 'mainStatKey' | 'level'>,
  substats: [SubstatKey, number][]
) =>
  cachedArtifact(
    {
      ...artifact,
      rarity: 5,
      substats: substats.map(([key, value]) => ({ key, value })),
      location: '',
      lock: false,
    },
    ''
  ).artifact

const sands = example(
  {
    setKey: 'GladiatorsFinale',
    slotKey: 'sands',
    mainStatKey: 'atk_',
    level: 8,
  },
  [
    ['atk', 19],
    ['critRate_', 3.9],
    ['hp_', 5.3],
    ['hp', 568],
  ]
)
const goblet = {
  setKey: 'WanderersTroupe',
  slotKey: 'goblet',
  mainStatKey: 'atk_',
} as const
const goblet4 = example({ ...goblet, level: 4 }, [
  ['hp_', 5.8],
  ['critRate_', 3.5],
  ['atk', 14],
  ['enerRech_', 5.8],
])
const goblet8 = example({ ...goblet, level: 8 }, [
  ['hp_', 5.8],
  ['critRate_', 7.4],
  ['atk', 14],
  ['enerRech_', 5.8],
])

const H = (props: TypographyProps) => (
  <Typography
    component="h3"
    {...props}
    sx={{ fontSize: 15, fontWeight: 650, '&:not(:first-of-type)': { mt: 2 } }}
  />
)
const P = (props: TypographyProps<'div'>) => (
  <Typography
    component="div"
    {...props}
    sx={{
      mt: 0.5,
      fontSize: 14,
      lineHeight: 1.55,
      color: 'text.secondary',
      '& b, & strong': { color: 'text.primary', fontWeight: 600 },
      '& ul': { m: 0, my: 0.5, pl: 2.5 },
    }}
  />
)

/** From a low roll to the best one, as on a card */
function Colors() {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'flex-end',
        gap: '2px',
        height: 11,
        mx: 0.5,
      }}
    >
      {range(3, 6).map((n) => (
        <Box
          key={n}
          component="i"
          sx={{
            width: 3,
            height: `${(n - 2) * 20 + 20}%`,
            borderRadius: '1px',
            bgcolor: `roll${n}.main`,
          }}
        />
      ))}
    </Box>
  )
}

/** A part of the guide: its text, and what it is about beside it */
function Part({
  children,
  beside,
}: {
  children: ReactNode
  beside: ReactNode
}) {
  return (
    <Box
      component="section"
      sx={{
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          md: 'minmax(0, 1fr) 280px',
        },
        columnGap: 4,
        rowGap: 2,
        py: 2.5,
        '& + &': { borderTop: 1, borderColor: 'divider' },
      }}
    >
      <Box>{children}</Box>
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          maxWidth: 280,
          '& [data-artifact-card]': { height: 'auto' },
        }}
      >
        {beside}
      </Box>
    </Box>
  )
}

export function ArtifactInfoDisplay({
  onShowExample,
}: {
  /** Sets the filters of its example */
  onShowExample: () => void
}) {
  const { t } = useTranslation('artifact')
  const caption = (text: string) => (
    <Typography
      sx={{ fontSize: 12.5, fontWeight: 600, color: 'text.secondary' }}
    >
      {text}
    </Typography>
  )
  return (
    <>
      <Part beside={<ArtifactCardObj artifact={sands} />}>
        <Trans t={t} i18nKey="info.section1">
          <H>Substat rolls</H>
          <P>
            The <b>number of rolls</b> a substat has is shown to the left of the
            substat. As the number gets higher, the substat is more colorful:
            <Colors />.
          </P>

          <H>Substat Roll Value</H>
          <P>
            The Roll Value(RV) of an subtat is a percentage of the current value
            over the highest potential 5<StarRoundedIcon {...iconInlineProps} />
            value. From the Image, the maximum roll value of CRIT DMG is 7.8%.
            In RV: <b>5.8/7.8 = 69.2%.</b>
          </P>

          <H>Current Roll Value vs. Maximum Roll Value</H>
          <P>
            When a 5<StarRoundedIcon {...iconInlineProps} /> have 9(4+5) total
            rolls, with each of the rolls having the highest value, that is
            defined as a 900% RV artifact. However, most of the artifacts are
            not this lucky. The <b>Current RV</b> of an artifact is a percentage
            over that 100% artifact. The <b>Maximum RV</b> is the maximum
            possible RV an artifact can achieve, if the remaining artifact rolls
            from upgrades are the hightest possible value.
          </P>
        </Trans>
      </Part>
      <Part
        beside={
          <>
            {caption(t('editor.upArt'))}
            <ArtifactCardObj artifact={goblet4} />
            {caption(t('editor.preview'))}
            <ArtifactCardObj artifact={goblet8} />
          </>
        }
      >
        <Trans t={t} i18nKey="info.section2">
          <H>Artifact Editor</H>
          <P>
            A fully featured artifact editor, that can accept any 3
            <StarRoundedIcon {...iconInlineProps} /> to 5
            <StarRoundedIcon {...iconInlineProps} /> Artifact. When a substat is
            inputted, it can calculate the exact roll values. It will also make
            sure that you have the correct number of rolls in the artifact
            according to the level, along with other metrics of validation.
          </P>

          <H>Scan screenshots</H>
          <P>
            Manual input is not your cup of tea? You can scan in your artifacts
            with screenshots! On the Artifact Editor, click the
            <HelpOutlineRoundedIcon {...iconInlineProps} /> button to learn
            more.
          </P>

          <H>Automatic Artifact Scanner</H>
          <P>
            If you are playing Genshin on PC, you can download a tool that
            automatically scans all your artifacts for you, and you can then
            import that data in <SettingsIcon {...iconInlineProps} /> Database.
            <Link component={RouterLink} to="/scanner">
              Click here
            </Link>
            for a list of scanners that are compatible with Stellar Optimizer.
          </P>

          <H>Duplicate/Upgrade artifact detection</H>
          {/* (the text has its words as the 2nd and the 4th part of this one) */}
          <P>
            Finds the <b>duplicate</b> or the <b>upgrade</b> of an artifact.
          </P>
        </Trans>
      </Part>
      <Part
        beside={
          <Button
            variant="outlined"
            color="inherit"
            startIcon={<FilterListRoundedIcon />}
            onClick={onShowExample}
            sx={{ alignSelf: 'flex-start' }}
          >
            {t('info.showExample', 'Show these artifacts')}
          </Button>
        }
      >
        <Trans t={t} i18nKey="info.section3">
          <H>Artifact Inventory</H>
          <P>
            All your artifacts that you've added to Stellar Optimizer are
            displayed here. The filters here allow you to further refine your
            view of your artifacts.{' '}
          </P>
          <H>Example: Finding Fodder Artifacts</H>
          <P>
            By utilizing the artifact filter, and the artifact RV, you can
            quickly find artifacts to feed as food.
          </P>
          <P>In this example, the filters are set thusly: </P>
          <P>
            <ul>
              <li>Limit level to 0-8.</li>
              <li>Unlocked artifacts in Inventory.</li>
              <li>
                Removing the contribution of flat HP, flat DEF and Energy
                Recharge to RV calculations.
              </li>
              <li>Sorted by Ascending Max Roll Value.</li>
            </ul>
          </P>
          <P>
            This will filter the artifact Inventory by the lowest RV artifacts,
            for desired substats.
          </P>
        </Trans>
      </Part>
    </>
  )
}
