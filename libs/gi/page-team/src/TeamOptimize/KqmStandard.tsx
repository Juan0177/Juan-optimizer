import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import {
  kqmBuildRollTotals,
  kqmMemberStandard,
} from '@genshin-optimizer/engine/optimizers/kqm'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allKqmStandardKeys,
  kqmCustomMaxRolls,
  kqmOwnRollsMax,
} from '@genshin-optimizer/gi/consts'
import type { TeamOpt, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { defaultTeamOptKqm } from '@genshin-optimizer/gi/db'
import type { KqmStandard } from '@genshin-optimizer/gi/solver'
import {
  kqmCustomOf,
  kqmOwnOf,
  kqmStandardOf,
  ownRollsProblem,
  ownRollsTotal,
  sameKqmStandard,
} from '@genshin-optimizer/gi/solver'
import { Box, MenuItem, TextField } from '@mui/material'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import {
  KqmCustomField,
  kqmCustomLimitsText,
  kqmCustomMarks,
  kqmOwnText,
} from './KqmCustomEditor'
import { FieldLabel, numSx, type } from './ui'
import type { TeamOptUpdate } from './useTeamOpt'

/*
 * The artifact standard: KQM Standards (2 fixed rolls of every substat and 20 placed), a tier
 * built piece by piece as the game makes artifacts, up to Perfect, the best the game can make, or
 * Custom per member: each substat's rolls as the player sets them, at average or highest values
 */

/** A standard's name (Custom with its rolls, and MAX; one saved as wanted rolls with its marks) */
export function kqmStandardName(t: TFunction, standard: KqmStandard) {
  const own = kqmOwnOf(standard)
  if (own)
    return t('teamOpt.kqm.customNamed', {
      defaultValue: 'Custom ({{rolls}})',
      rolls: [ownRollsTotal(own), ...kqmCustomMarks(t, standard)].join(' · '),
    })
  const custom = kqmCustomOf(standard)
  if (custom) {
    const marks = kqmCustomMarks(t, standard)
    return t('teamOpt.kqm.customNamed', {
      defaultValue: 'Custom ({{rolls}})',
      rolls: [custom.rolls, ...marks].join(' · '),
    })
  }
  switch (standard) {
    case 'casual':
      return t('teamOpt.kqm.tierCasual', 'Casual')
    case 'good':
      return t('teamOpt.kqm.tierGood', 'Good')
    case 'great':
      return t('teamOpt.kqm.tierGreat', 'Great')
    case 'top':
      return t('teamOpt.kqm.tierTop', 'Top')
    case 'perfect':
      return t('teamOpt.kqm.tierPerfect', 'Perfect')
    default:
      return t('teamOpt.kqm.standard20', 'KQM Standard')
  }
}
/** A standard's name in a member's row: KQMS for KQM Standard */
const kqmStandardShort = (t: TFunction, standard: KqmStandard) =>
  standard === 'kqms'
    ? t('teamOpt.kqm.standard20Short', 'KQMS')
    : kqmStandardName(t, standard)
/** What a standard's artifacts are, in a line */
export function kqmStandardDetail(t: TFunction, standard: KqmStandard) {
  const own = kqmOwnOf(standard)
  if (own)
    return [
      ownRollsTotal(own)
        ? t('teamOpt.kqm.ownDetail', {
            defaultValue: '{{rolls}}: {{total}} of {{max}} rolls',
            rolls: kqmOwnText(t, own),
            total: ownRollsTotal(own),
            max: kqmOwnRollsMax,
          })
        : t('teamOpt.kqm.ownDetailNone', 'No substat rolls set'),
      ...(own.highest
        ? [t('teamOpt.kqm.customDetailMax', 'every roll at its highest value')]
        : []),
    ].join(' · ')
  const custom = kqmCustomOf(standard)
  if (custom) {
    const limits = kqmCustomLimitsText(t, standard)
    return [
      t('teamOpt.kqm.customDetail', {
        defaultValue:
          '{{rolls}} of the set’s {{total}} rolls on wanted stats, the rest on stats it does not use',
        rolls: custom.rolls,
        total: kqmCustomMaxRolls(custom.liners),
      }),
      ...(custom.liners === 3
        ? [t('teamOpt.kqm.customDetail3', 'pieces start with 3 lines')]
        : []),
      ...(custom.highest
        ? [t('teamOpt.kqm.customDetailMax', 'every roll at its highest value')]
        : []),
      ...(limits
        ? [
            t('teamOpt.kqm.customDetailSet', {
              defaultValue: 'set rolls: {{limits}}',
              limits,
            }),
          ]
        : []),
    ].join(' · ')
  }
  switch (standard) {
    case 'casual':
      return t(
        'teamOpt.kqm.tierCasualDetail',
        '20 useful rolls: 2 of a piece’s 4 lines and 2 of its 4 upgrades on wanted stats, the rest on stats it does not use · up to 188 CV'
      )
    case 'good':
      return t(
        'teamOpt.kqm.tierGoodDetail',
        '31 useful rolls: 3 of a piece’s 4 lines and 3 of its 5 upgrades on wanted stats (4 on the flower), the rest on a stat it does not use · up to 228 CV'
      )
    case 'great':
      return t(
        'teamOpt.kqm.tierGreatDetail',
        '36 useful rolls: 3 of a piece’s 4 lines and 4 of its 5 upgrades on wanted stats (all 5 on the flower), the rest on a stat it does not use · up to 261 CV'
      )
    case 'top':
      return t(
        'teamOpt.kqm.tierTopDetail',
        '45 useful rolls: every line and upgrade on wanted stats · up to 287 CV'
      )
    case 'perfect':
      return t(
        'teamOpt.kqm.tierPerfectDetail',
        'Top with every roll at its highest value: the best the game can make · up to 327 CV'
      )
    default:
      return t(
        'teamOpt.kqm.tierKqmsDetail',
        '20 placed rolls plus 2 of every substat, at most 2 a piece per stat · up to 208 CV'
      )
  }
}

/** The members' standards, in their order */
const memberStandards = (
  kqm: Pick<TeamOptKqm, 'standard' | 'memberStandards'> | undefined,
  keys: readonly CharacterKey[]
) => keys.map((k) => kqmMemberStandard(k, kqm))

/** Whether the members' artifact standards differ */
export function kqmStandardsMixed(
  kqm: Pick<TeamOptKqm, 'standard' | 'memberStandards'> | undefined,
  keys: readonly CharacterKey[]
) {
  const all = memberStandards(kqm, keys)
  return all.some((s) => !sameKqmStandard(s, all[0]))
}

/** The members' standard by name, or Mixed when they differ */
export function kqmStandardText(
  t: TFunction,
  kqm: Pick<TeamOptKqm, 'standard' | 'memberStandards'> | undefined,
  keys: readonly CharacterKey[]
) {
  return kqmStandardsMixed(kqm, keys)
    ? t('teamOpt.kqm.standardMixed', 'Mixed')
    : kqmStandardName(
        t,
        keys.length
          ? kqmMemberStandard(keys[0], kqm)
          : kqmStandardOf(kqm?.standard)
      )
}

/** A run's builds, per member: where Custom's rolls start */
export type KqmRunBuilds = Partial<Record<CharacterKey, KqmBuild>>

/**
 * A member's Custom rolls when Custom is picked: its own if it has them, else its build's in the
 * last run (none without one), at the highest value with Perfect's
 */
function ownRollsFor(standard: KqmStandard, build: KqmBuild | undefined) {
  const own = kqmOwnOf(standard)
  if (own) return own
  const subs = build ? kqmBuildRollTotals(build) : {}
  const highest = standard === 'perfect' || !!kqmCustomOf(standard)?.highest
  const rolls = kqmStandardOf({ subs, ...(highest && { highest }) })
  return kqmOwnOf(rolls) && !ownRollsProblem(kqmOwnOf(rolls)!)
    ? rolls
    : kqmStandardOf({ subs: {} })
}

/** A standard typed in (Custom): its own rolls, or wanted rolls saved before */
const isCustom = (standard: KqmStandard) =>
  !!kqmCustomOf(standard) || !!kqmOwnOf(standard)

/** Every member at `standard` */
function setAllStandards(o: TeamOpt, standard: KqmStandard) {
  const settings = (o.kqm ??= { ...defaultTeamOptKqm })
  settings.standard = standard === 'kqms' ? undefined : standard
  settings.memberStandards = undefined
}
/** One member at `standard` (all the same again: one standard for the team) */
function setMemberStandard(
  o: TeamOpt,
  keys: readonly CharacterKey[],
  characterKey: CharacterKey,
  standard: KqmStandard
) {
  const settings = (o.kqm ??= { ...defaultTeamOptKqm })
  const next = {
    ...settings,
    memberStandards: { ...settings.memberStandards, [characterKey]: standard },
  }
  const all = memberStandards(next, keys)
  if (all.every((s) => sameKqmStandard(s, all[0]))) setAllStandards(o, all[0])
  else settings.memberStandards = next.memberStandards
}
/** Custom for every member, each at its build's rolls in the last run */
function setAllCustom(
  o: TeamOpt,
  keys: readonly CharacterKey[],
  builds: KqmRunBuilds | undefined
) {
  const settings = (o.kqm ??= { ...defaultTeamOptKqm })
  const all = memberStandards(settings, keys).map((standard, i) =>
    ownRollsFor(standard, builds?.[keys[i]])
  )
  if (all.every((s) => sameKqmStandard(s, all[0])))
    setAllStandards(o, all[0] ?? kqmStandardOf({ subs: {} }))
  else {
    settings.standard = undefined
    settings.memberStandards = Object.fromEntries(
      keys.map((k, i) => [k, all[i]])
    )
  }
}

const CUSTOM = 'custom'
const MIXED = 'mixed'

/**
 * The standards with what each one's artifacts are, then Custom (`custom`): a standard menu's items
 * (juanlab: exported for the roll selector of the best teams' search, which has its own Custom)
 */
export function kqmStandardMenuItems(
  t: TFunction,
  { custom }: { custom: boolean }
) {
  const item = (value: string, name: string, detail: string) => (
    <MenuItem
      key={value}
      value={value}
      sx={{ display: 'block', maxWidth: 360, whiteSpace: 'normal' }}
    >
      <Box component="span" sx={{ display: 'block' }}>
        {name}
      </Box>
      <Box component="span" sx={{ ...type.label, display: 'block' }}>
        {detail}
      </Box>
    </MenuItem>
  )
  return [
    ...allKqmStandardKeys.map((standard) =>
      item(
        standard,
        kqmStandardName(t, standard),
        kqmStandardDetail(t, standard)
      )
    ),
    ...(custom
      ? [
          item(
            CUSTOM,
            t('teamOpt.kqm.standardCustom', 'Custom'),
            t(
              'teamOpt.kqm.customItemDetailOwn',
              'Set each member’s rolls of every substat (starting from the last run’s builds); KQM picks the sets, main stats and weapons around them'
            )
          ),
        ]
      : []),
  ]
}

/** The artifact standard for every member at once (Mixed while they differ) */
export function KqmArtifactStandard({
  kqm,
  members,
  builds,
  setTeamOpt,
}: {
  kqm: TeamOptKqm | undefined
  members: readonly CharacterKey[]
  /** The last run's builds: where Custom's rolls start */
  builds?: KqmRunBuilds
  setTeamOpt: (update: TeamOptUpdate) => void
}) {
  const { t } = useTranslation('page_team')
  const mixed = kqmStandardsMixed(kqm, members)
  const custom =
    members.length > 0 && memberStandards(kqm, members).every(isCustom)
  const standard = members.length
    ? kqmMemberStandard(members[0], kqm)
    : kqmStandardOf(kqm?.standard)
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <FieldLabel
        tip={t(
          'teamOpt.kqm.standardAllTipCustomFull',
          'Sets every member’s artifacts; each can be changed in its row. KQM Standard is KQM’s own: 20 rolls placed for damage plus 2 of every substat, at most 2 a piece per stat. Casual, Good, Great, Top and Perfect are this site’s: each piece is built as the game makes one (4 different lines, never its main stat, and 4 or 5 upgrades); its useful rolls go on the stats the build wants, the rest on stats it does not use. A piece that cannot hold that many wanted lines (its main stat is one of them) has more random ones. Perfect is the best five artifacts the game can make. Custom: per member, each substat’s rolls as you set them (starting from the last run’s builds), at average or max values; KQM picks the sets, main stats and weapons around them. A 4★ piece has 2 fewer rolls, each 0.8 of a 5★ one. Every roll is KQM’s average roll value (crit rate 3.31%, crit DMG 6.62%), except Perfect’s, at the highest. CV: the most crit value the five artifacts can reach, a crit circlet’s 62.2 included. Without a crit circlet it is the substats alone: Good 172, Great 205, Top 232.'
        )}
      >
        {t('teamOpt.kqm.standard', 'Artifacts')}
      </FieldLabel>
      <TextField
        select
        size="small"
        value={custom ? CUSTOM : mixed ? MIXED : standard}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setTeamOpt((o) => setAllCustom(o, members, builds))
            return
          }
          setTeamOpt((o) => setAllStandards(o, kqmStandardOf(e.target.value)))
        }}
        SelectProps={{
          renderValue: (v) =>
            v === CUSTOM
              ? t('teamOpt.kqm.standardCustom', 'Custom')
              : v === MIXED
                ? t('teamOpt.kqm.standardMixed', 'Mixed')
                : kqmStandardName(t, kqmStandardOf(v)),
        }}
        inputProps={{
          'aria-label': t(
            'teamOpt.kqm.standardAll',
            'Every member’s artifacts'
          ),
        }}
        sx={{
          minWidth: 150,
          '& .MuiInputBase-root': { fontSize: 13 },
          '& .MuiSelect-select': { py: 0.5 },
        }}
      >
        {kqmStandardMenuItems(t, { custom: true })}
        <MenuItem value={MIXED} sx={{ display: 'none' }} />
      </TextField>
    </Box>
  )
}

/**
 * A member's artifact standard in its row: a named one, or its Custom artifacts and their editor
 * (Custom picked here is this member's alone; the editor takes it back to a named one)
 */
export function KqmMemberStandard({
  characterKey,
  members,
  kqm,
  builds,
  setTeamOpt,
}: {
  characterKey: CharacterKey
  members: readonly CharacterKey[]
  kqm: TeamOptKqm | undefined
  /** The last run's builds: where Custom's rolls start */
  builds?: KqmRunBuilds
  setTeamOpt: (update: TeamOptUpdate) => void
}) {
  const { t } = useTranslation('page_team')
  const standard = kqmMemberStandard(characterKey, kqm)
  const label = t('teamOpt.kqm.memberArtifacts', {
    defaultValue: '{{character}} artifacts',
    character: characterKey,
  })
  if (!isCustom(standard))
    return (
      <TextField
        select
        size="small"
        fullWidth
        value={typeof standard === 'object' ? CUSTOM : standard}
        onChange={(e) => {
          if (e.target.value === CUSTOM) {
            setTeamOpt((o) =>
              setMemberStandard(
                o,
                members,
                characterKey,
                ownRollsFor(standard, builds?.[characterKey])
              )
            )
            return
          }
          setTeamOpt((o) =>
            setMemberStandard(
              o,
              members,
              characterKey,
              kqmStandardOf(e.target.value)
            )
          )
        }}
        SelectProps={{
          renderValue: (v) => kqmStandardShort(t, kqmStandardOf(v)),
        }}
        inputProps={{ 'aria-label': label }}
        sx={{
          '& .MuiInputBase-root': { fontSize: 14 },
          '& .MuiSelect-select': { py: 0.875, ...numSx },
        }}
      >
        {kqmStandardMenuItems(t, { custom: true })}
      </TextField>
    )
  return (
    <KqmCustomField
      characterKey={characterKey}
      standard={standard}
      label={
        kqmCustomOf(standard)
          ? `${kqmCustomOf(standard)!.rolls}`
          : kqmStandardShort(t, standard)
      }
      build={builds?.[characterKey]}
      tip={kqmStandardDetail(t, standard)}
      presets={allKqmStandardKeys.map((preset) => ({
        standard: preset,
        name: kqmStandardName(t, preset),
        detail: kqmStandardDetail(t, preset),
      }))}
      onChange={(next) =>
        setTeamOpt((o) => setMemberStandard(o, members, characterKey, next))
      }
    />
  )
}
