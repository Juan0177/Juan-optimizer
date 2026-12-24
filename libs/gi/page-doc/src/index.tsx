import { CardThemed, CodeBlock, PageHeader } from '@genshin-optimizer/common/ui'
import {
  allArtifactSetKeys,
  allLocationCharacterKeys,
  allWeaponKeys,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { allStats } from '@genshin-optimizer/gi/stats'
import { statPercent } from '@genshin-optimizer/gi/ui'
import type { Theme } from '@mui/material'
import {
  Box,
  Link as MuiLink,
  Skeleton,
  Tab,
  Tabs,
  useMediaQuery,
} from '@mui/material'
import type { ReactNode } from 'react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Route, Routes, useMatch } from 'react-router-dom'
import { Section } from './Section'
import { TeamLinkPane } from './TeamLinkPane'

const panes: { path: string; label: ReactNode; pane: ReactNode }[] = [
  { path: '', label: 'Overview', pane: <Overview /> },
  { path: 'KeyNaming', label: 'Key names', pane: <KeyNamingPane /> },
  { path: 'StatKey', label: <code>StatKey</code>, pane: <StatKeyPane /> },
  {
    path: 'ArtifactSetKey',
    label: <code>ArtifactSetKey</code>,
    pane: <ArtifactSetKeyPane />,
  },
  {
    path: 'CharacterKey',
    label: <code>CharacterKey</code>,
    pane: <CharacterKeyPane />,
  },
  { path: 'WeaponKey', label: <code>WeaponKey</code>, pane: <WeaponKeyPane /> },
  {
    path: 'MaterialKey',
    label: <code>MaterialKey</code>,
    pane: <MaterialKeyPane />,
  },
  { path: 'TeamLink', label: 'Team links', pane: <TeamLinkPane /> },
  {
    path: 'VersionHistory',
    label: 'Version history',
    pane: <VersionHistoryPane />,
  },
]

/** The file format the site reads and writes, for the makers of other tools */
export default function PageDocumentation() {
  const tab = useMatch('/doc/:currentTab')?.params.currentTab ?? ''
  const wide = useMediaQuery((theme: Theme) => theme.breakpoints.up('md'))
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mb: 1 }}>
      <PageHeader title="Documentation" count="GOOD version 3" />
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: {
            xs: 'minmax(0, 1fr)',
            md: '200px minmax(0, 1fr)',
          },
          alignItems: 'start',
        }}
      >
        <Tabs
          component="nav"
          orientation={wide ? 'vertical' : 'horizontal'}
          variant="scrollable"
          scrollButtons={false}
          value={panes.some(({ path }) => path === tab) ? tab : false}
          aria-label="Documentation"
          sx={{
            minHeight: 0,
            position: { md: 'sticky' },
            top: { md: 'calc(var(--site-header, 57px) + 12px)' },
            maxHeight: { md: 'calc(100vh - var(--site-header, 57px) - 24px)' },
            borderBottom: { xs: 1, md: 0 },
            borderRight: { md: 1 },
            borderColor: { xs: 'divider', md: 'divider' },
            '& .MuiTab-root': {
              minHeight: { xs: 44, md: 38 },
              minWidth: 0,
              maxWidth: 'none',
              px: 1.5,
              alignItems: { md: 'flex-start' },
              fontSize: 14,
              color: 'text.secondary',
              transition: 'color .12s',
              '&:hover, &.Mui-selected': { color: 'text.primary' },
            },
          }}
        >
          {panes.map(({ path, label }) => (
            <Tab
              key={path}
              value={path}
              label={label}
              component={Link}
              to={path}
            />
          ))}
        </Tabs>
        <CardThemed
          sx={{
            p: { xs: 1.5, sm: 2.5 },
            display: 'grid',
            gap: 3,
            minWidth: 0,
          }}
        >
          <Suspense fallback={<Skeleton variant="rounded" height={600} />}>
            <Routes>
              {panes.map(({ path, pane }) => (
                <Route key={path} path={path} element={pane} />
              ))}
            </Routes>
          </Suspense>
        </CardThemed>
      </Box>
    </Box>
  )
}

const goodCode = `interface IGOOD {
  format: "GOOD" // A way for people to recognize this format.
  version: number // GOOD API version.
  source: string // The app that generates this data.
  characters?: ICharacter[]
  artifacts?: IArtifact[]
  weapons?: IWeapon[]
  materials?: { // Added in version 2
    [key:MaterialKey]: number
  }
}`

const artifactCode = `interface IArtifact {
  setKey: SetKey //e.g. "GladiatorsFinale"
  slotKey: SlotKey //e.g. "plume"
  level: number //0-20 inclusive
  rarity: number //1-5 inclusive
  mainStatKey: StatKey
  location: CharacterKey|"" //where "" means not equipped.
  lock: boolean //Whether the artifact is locked in game.
  substats: ISubstat[]
  // Below are new to GOOD 3
  totalRolls?: number // 3-9 for valid 5* artifacts; includes starting rolls
  astralMark?: boolean // Favorite star in-game
  elixirCrafted?: boolean // Flag for if the artifact was created using Sanctifying Elixir. This guarantees the main stat + 2 additional rolls on the first 2 substats
  unactivatedSubstats?: ISubstat[] // Unactivated substat(s). Once a substat is activated, it should be moved to \`substats\` instead
}

interface ISubstat {
  key: StatKey //e.g. "critDMG_"
  value: number //e.g. 19.4
  // Below is new to GOOD 3
  initialValue?: number // Initial roll of the artifact, if it is known. This includes the first roll of this stat, even if it was not revealed initially e.g. from \`unactivatedSubstats\`
}

type SlotKey = "flower" | "plume" | "sands" | "goblet" | "circlet"`

const weaponCode = `interface IWeapon {
  key: WeaponKey //"CrescentPike"
  level: number //1-90 inclusive
  ascension: number //0-6 inclusive. need to disambiguate 80/90 or 80/80
  refinement: number //1-5 inclusive
  location: CharacterKey | "" //where "" means not equipped.
  lock: boolean //Whether the weapon is locked in game.
}`
const characterCode = `interface ICharacter {
  key: CharacterKey //e.g. "Rosaria"
  level: number //1-100 inclusive
  constellation: number //0-6 inclusive
  ascension: number //0-6 inclusive. need to disambiguate 80/90 or 80/80
  talent: { //does not include boost from constellations. 1-15 inclusive
    auto: number
    skill: number
    burst: number
  }
}`

function Overview() {
  return (
    <>
      <Section title="Genshin Open Object Description (GOOD)">
        <p>
          <strong>GOOD</strong> is a data format description to map Genshin Data
          into a parsable JSON. This is intended to be a standardized format to
          allow Genshin developers/programmers to transfer data without needing
          manual conversion.
        </p>
        <p>
          Stellar Optimizer's database export conforms to this format. For
          compatibility with other GOOD tools, exports keep the source name
          shown in the examples below.
        </p>
        <CodeBlock text={goodCode} />
      </Section>
      <Section title="Artifacts">
        <CodeBlock text={artifactCode} />
      </Section>
      <Section title="Weapons">
        <CodeBlock text={weaponCode} />
      </Section>
      <Section title="Characters">
        <CodeBlock text={characterCode} />
      </Section>
    </>
  )
}

function KeyNamingPane() {
  return (
    <Section title="Key names">
      <p>
        The keys in the GOOD format, like Artifact sets, weapon keys, character
        keys, are all in <strong>PascalCase</strong>. This makes the name easy
        to derive from the in-game text, assuming no renames occur. If a rename
        is needed, then the standard will have to increment versions. (Last
        change was in 1.2 when the Prototype weapons were renamed)
      </p>
      <p>
        To derive the PascalKey from a specific name, remove all symbols from
        the name, and Capitalize each word:
      </p>
      {[
        ["Gladiator's Finale", 'GladiatorsFinale'],
        ['Spirit Locket of Boreas', 'SpiritLocketOfBoreas'],
        ['"The Catch"', 'TheCatch'],
      ].map(([name, key]) => (
        <p key={key}>
          {name} → <code>{key}</code>
        </p>
      ))}
    </Section>
  )
}

/** A type of the format: every key it can be, each with its name in the game */
function KeyPane({
  type,
  keys,
  children,
}: {
  type: string
  keys: [key: string, name: string][]
  children?: ReactNode
}) {
  return (
    <Section title={<code>{type}</code>}>
      {children}
      <CodeBlock
        text={`type ${type}\n  = ${keys
          .map(([key, name]) => `"${key}" // ${name}`)
          .join('\n  | ')}`}
      />
    </Section>
  )
}
const inOrder = <Key extends string>(keys: readonly Key[]) =>
  [...new Set(keys)].sort()

function StatKeyPane() {
  const { t } = useTranslation('statKey_gen')
  const statKeys = [
    'hp',
    'hp_',
    'atk',
    'atk_',
    'def',
    'def_',
    'eleMas',
    'enerRech_',
    'heal_',
    'critRate_',
    'critDMG_',
    'physical_dmg_',
    'anemo_dmg_',
    'geo_dmg_',
    'electro_dmg_',
    'hydro_dmg_',
    'pyro_dmg_',
    'cryo_dmg_',
    'dendro_dmg_',
  ] as const
  return (
    <KeyPane
      type="StatKey"
      keys={statKeys.map((k) => [k, `${t(k)}${statPercent(k)}`])}
    />
  )
}
function ArtifactSetKeyPane() {
  const { t } = useTranslation('artifactNames_gen')
  return (
    <KeyPane
      type="ArtifactSetKey"
      keys={inOrder(allArtifactSetKeys).map((k) => [k, t(k)])}
    />
  )
}
function CharacterKeyPane() {
  const { t } = useTranslation('charNames_gen')
  const database = useDatabase()
  const { gender } = useDBMeta()
  return (
    <KeyPane
      type="CharacterKey"
      keys={inOrder(allLocationCharacterKeys).map((k) => [
        k,
        t(
          charKeyToLocGenderedCharKey(
            database.chars.LocationToCharacterKey(k),
            gender
          )
        ),
      ])}
    />
  )
}
function WeaponKeyPane() {
  const { t } = useTranslation('weaponNames_gen')
  return (
    <KeyPane
      type="WeaponKey"
      keys={inOrder(allWeaponKeys).map((k) => [k, t(k)])}
    />
  )
}
function MaterialKeyPane() {
  const { t } = useTranslation('material_gen')
  return (
    <KeyPane
      type="MaterialKey"
      keys={inOrder(Object.keys(allStats.material)).map((k) => [
        k,
        t(`${k}.name`),
      ])}
    >
      <p>
        The item names are taken from the english translation, and then
        converted into{' '}
        <MuiLink component={Link} to="/doc/KeyNaming" color="inherit">
          <code>PascalCase</code>
        </MuiLink>
        .
      </p>
    </KeyPane>
  )
}

function VersionHistoryPane() {
  return (
    <>
      <Section title="Version 3">
        <p>
          Adds new fields to <code>IArtifact</code> to represent new in-game
          properties, store initial rolls for reroll information, and help
          differentiate between 3 and 4-line starts for 5* artifacts. All other
          fields remain the same. V3 is backwards compatible with V2.
        </p>
        <p>
          New fields for <code>IArtifact</code>:{' '}
          <code>
            totalRolls, astralMark, elixirCrafted, unactivatedSubstats
          </code>
        </p>
        <p>
          New field for <code>ISubstat</code>: <code>initialValue</code>
        </p>
      </Section>
      <Section title="Version 2">
        <p>
          Adds <code>materials</code> field to <code>IGOOD</code>. All other
          fields remain the same. V2 is backwards compatible with V1.
        </p>
      </Section>
      <Section title="Version 1">
        <p>
          Created general <code>IGOOD</code> format with character, weapon,
          artifact fields.
        </p>
      </Section>
    </>
  )
}
