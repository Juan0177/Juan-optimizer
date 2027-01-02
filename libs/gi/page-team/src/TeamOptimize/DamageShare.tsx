import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { TeamOptEvaluation } from '@genshin-optimizer/engine/optimizers/team'
import type {
  CharacterKey,
  ElementWithPhyKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { ElementIcon } from '@genshin-optimizer/gi/svgicons'
import { attackElement, attackKind } from '@genshin-optimizer/gi/team-play'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { alpha, Box, Tooltip, Typography } from '@mui/material'
import type { ReactNode } from 'react'
import { memo, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SHARED_CREDIT } from './attackGroups'
import type { ElementApplied } from './elementApplication'
import { formatRateFull, siteDecimal } from './format'
import { MemberAvatar } from './MemberAvatar'
import { ease, reducedMotion } from './motion'
import { useRotationConditions } from './rotationConditionsStore'
import type { RotationConditions } from './timelineModel'
import {
  hairline,
  memberName,
  numSx,
  SubsectionTitle,
  tokens,
  type,
} from './ui'

/** A part of the whole: who or what dealt it, its colour, its damage */
interface Slice {
  key: string
  label: string
  color: string
  value: number
  icon?: ReactNode
}

const LUNAR_NAMES: Record<string, string> = {
  lunarcharged: 'Lunar-Charged',
  lunarbloom: 'Lunar-Bloom',
  lunarcrystallize: 'Lunar-Crystallize',
}

/**
 * The rings' colours: each element's hue from the game, its lightness set for the dark panel and
 * spread so that a team's elements stay apart (also for red-green colour blindness), and a second
 * shade of the same hue for a second member of one element. Checked with the data-viz palette
 * validator (OKLab ΔE, dark surface #212124): the common teams' elements pass (Lunar-Charged,
 * National, Freeze, Hyperbloom, Burgeon, Geo), and each element's pair of shades passes. The names
 * and icons beside the ring always say which is which.
 */
const CHART: Record<string, [string, string]> = {
  pyro: ['#c21a13', '#e16e34'],
  hydro: ['#2955d3', '#3995f8'],
  electro: ['#ba6fd1', '#864089'],
  cryo: ['#43a0c2', '#236889'],
  anemo: ['#04764c', '#40a894'],
  geo: ['#bf8608', '#865400'],
  dendro: ['#7fa51b', '#3f7005'],
  physical: ['#69625d', '#99928d'],
}

export const chartColor = (element: string, shade = 0) =>
  (CHART[element] ?? CHART['physical'])[shade % 2]

/** Stellar Swirl's vortex detonations (Vodyanitsa's Wandering Vortex too): a lighter ice than Cryo's */
const VORTEX_COLOR = '#9fd8e6'
const isVortex = (attack: TeamOptAttack) =>
  attack.path[0] === 'reaction' &&
  !!attack.path[1]?.startsWith('stellarswirl_vortex')

/**
 * The team's damage, split two ways: by member and by element. Each a ring with its parts listed
 * beside it (name, share, damage); hovering a part (in the ring or the list) shows it in the
 * middle.
 */
export const DamageShare = memo(function DamageShare({
  members,
  evaluation,
  attacks,
  teamData,
  rotationTime,
  conditionsKey,
}: {
  members: CharacterKey[]
  evaluation: TeamOptEvaluation
  /** The rotation's attacks, as the evaluation counts them (per member, in order) */
  attacks: Partial<Record<CharacterKey, TeamOptAttack[]>>
  teamData: TeamData | undefined
  rotationTime?: number
  /** Where the results' timeline puts the rotation's conditions (`rotationConditionsStore`) */
  conditionsKey?: string
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen', 'sheet_gen'])
  const { gender } = useDBMeta()
  const conditions = useRotationConditions(conditionsKey)
  // (the member hovered in the member ring: the conditions show theirs)
  const [member, setMember] = useState<CharacterKey>()
  const byMember = useMemo<Slice[]>(() => {
    // (members of one element: the second its other shade, so the parts stay apart)
    const used = new Map<string, number>()
    return members.map((ck) => {
      const element = getCharEle(ck)
      const n = used.get(element) ?? 0
      used.set(element, n + 1)
      return {
        key: ck,
        label: memberName(t, ck, gender),
        color: chartColor(element, n),
        value: Math.max(0, evaluation.members?.[ck] ?? 0),
        icon: <MemberAvatar characterKey={ck} size={22} />,
      }
    })
  }, [members, evaluation, t, gender])
  const byElement = useMemo<Slice[]>(() => {
    // (Stellar and Lunar damage apart from their element's other damage: Cryo and Stellar Cryo)
    const sums = new Map<
      string,
      {
        element: string
        value: number
        label: () => string
        shade: number
        color?: string
      }
    >()
    const elementName = (element: string) =>
      t(`sheet_gen:element.${element}`, {
        defaultValue: element[0].toUpperCase() + element.slice(1),
      })
    for (const ck of members) {
      const list = attacks[ck] ?? []
      // (an evaluation without its attacks' damage: no element split)
      const damage = evaluation.attacks?.[ck] ?? []
      list.forEach((attack, i) => {
        const value = damage[i] ?? 0
        if (value <= 0) return
        const element = attackElement(teamData, ck, attack)
        if (isVortex(attack)) {
          const slice = sums.get('stellarswirl-vortex') ?? {
            element: 'cryo',
            value: 0,
            shade: 1,
            color: VORTEX_COLOR,
            label: () => t('teamOpt.kqm.shareVortex', 'Stellar Swirl vortex'),
          }
          slice.value += value
          sums.set('stellarswirl-vortex', slice)
          return
        }
        const kind = attackKind(teamData, ck, attack)
        const key = !kind
          ? element
          : kind.kind === 'stellar'
            ? `stellar-${element}`
            : kind.reaction
        const slice = sums.get(key) ?? {
          element,
          value: 0,
          shade: kind ? 1 : 0,
          label: () =>
            !kind
              ? elementName(element)
              : kind.kind === 'stellar'
                ? t('teamOpt.kqm.shareStellar', {
                    defaultValue: 'Stellar {{element}}',
                    element: elementName(element),
                  })
                : t(`teamOpt.kqm.shareLunar.${kind.reaction}`, {
                    defaultValue: LUNAR_NAMES[kind.reaction] ?? kind.reaction,
                  }),
        }
        slice.value += value
        sums.set(key, slice)
      })
    }
    return [...sums]
      .sort((a, b) => b[1].value - a[1].value)
      .map(([key, { element, value, label, shade, color }]) => ({
        key,
        label: label(),
        color: color ?? chartColor(element, shade),
        value,
        icon: (
          <ElementIcon
            ele={element as ElementWithPhyKey}
            iconProps={{ sx: { fontSize: 18 } }}
          />
        ),
      }))
  }, [members, attacks, evaluation, teamData, t])

  return (
    <Box
      component="section"
      aria-label={t('teamOpt.kqm.damageShare', 'Damage share')}
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
      }}
    >
      <SubsectionTitle
        info={
          <>
            <Box>
              {t(
                'teamOpt.kqm.shareTip',
                'How the team’s damage splits: by who deals it, and by the element it deals (a reaction’s damage counts as its element; Stellar and Lunar damage are apart from their element’s other damage, and Stellar Swirl’s vortex detonations apart from both).'
              )}
            </Box>
            {evaluation.shared && (
              <Box sx={{ mt: 0.75 }}>
                {t('teamOpt.sharedCredit', SHARED_CREDIT)}
              </Box>
            )}
          </>
        }
      >
        {t('teamOpt.kqm.damageShare', 'Damage share')}
      </SubsectionTitle>
      <Box
        sx={{
          border: `1px solid ${tokens.hairlineStrong}`,
          borderRadius: tokens.radius.inset,
          p: { xs: 1.5, sm: 2 },
          // (as tall as the table beside it, its rings in the middle)
          flex: 1,
          alignContent: 'center',
          display: 'grid',
          gap: { xs: 2.5, sm: 2 },
          gridTemplateColumns: 'minmax(0, 1fr)',
          '@container (min-width: 520px)': {
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          },
        }}
      >
        <Ring
          title={t('teamOpt.kqm.shareMembers', 'By member')}
          slices={byMember}
          rotationTime={rotationTime}
          onHover={(key) => setMember(key as CharacterKey | undefined)}
        />
        {byElement.length > 0 && (
          <Ring
            title={t('teamOpt.kqm.shareElements', 'By element')}
            slices={byElement}
            rotationTime={rotationTime}
            // (the team's damage is in the other ring's middle: this one leads with its element)
            lead
          />
        )}
        {conditions && <Conditions conditions={conditions} member={member} />}
      </Box>
    </Box>
  )
})

/** What the rotation's damage was dealt under (Cryo Resonance, the Polestar Field): a row under the rings, each in a ring's column */
function Conditions({
  conditions,
  member,
}: {
  conditions: RotationConditions
  /** Hovered in the member ring: the conditions as this member had them */
  member?: CharacterKey
}) {
  const { t } = useTranslation(['page_team', 'charNames_gen', 'sheet_gen'])
  const { gender } = useDBMeta()
  const { cryo, polestar, application } = conditions
  if (!cryo && !polestar && !application) return null
  const ownCryo = cryo?.members?.find((m) => m.characterKey === member)
  const ownPolestar = polestar?.members?.find((m) => m.characterKey === member)
  const who = member && memberName(t, member, gender)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  // (a member without hits it counts: a dash, the figures in their places)
  const or = (x: number | undefined, show: (x: number) => string) =>
    x === undefined ? '–' : show(x)
  const stacks = (x: number) => x.toFixed(1)
  const figure = (value: string, caption: string) => (
    <Box key={caption} sx={{ minWidth: 0 }}>
      <Typography noWrap sx={{ ...type.stat, fontSize: 16 }}>
        {value}
      </Typography>
      <Typography
        noWrap
        sx={{ fontSize: 11.5, color: 'text.secondary', lineHeight: 1.4 }}
      >
        {caption}
      </Typography>
    </Box>
  )
  const group = (
    key: string,
    icon: ReactNode | undefined,
    label: string,
    tip: string,
    figures: ReactNode[]
  ) => (
    <Box key={key} aria-label={label} sx={{ minWidth: 0 }}>
      <Typography
        sx={{
          ...type.label,
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          mb: 0.75,
        }}
      >
        {icon}
        {label}
        {who && (
          <Box component="span" sx={{ color: 'text.secondary' }}>
            · {who}
          </Box>
        )}
        <InfoTooltipInline title={tip} />
      </Typography>
      <Box
        sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 3.5, rowGap: 1 }}
      >
        {figures}
      </Box>
    </Box>
  )
  const ofHits = t('teamOpt.timeline.ofHits', 'of hits')
  const ofDamage = t('teamOpt.timeline.ofDamageShort', 'of damage')
  const uptime = t('teamOpt.timeline.uptime', 'uptime')
  const avgStacks = t('teamOpt.timeline.avgStacks', 'avg stacks')
  const byDamage = t('teamOpt.timeline.stacksByDamage', 'by damage')
  const applied = application
    ? member
      ? (application.members.find((m) => m.characterKey === member)?.elements ??
        [])
      : application.elements
    : undefined
  return (
    <Box
      sx={{
        gridColumn: '1 / -1',
        display: 'grid',
        gridTemplateColumns: 'subgrid',
        rowGap: 2,
        pt: 2,
        borderTop: hairline,
      }}
    >
      {cryo &&
        group(
          'cryo',
          <ElementIcon ele="cryo" iconProps={{ sx: { fontSize: 15 } }} />,
          t('teamOpt.timeline.cryoResonance', 'Cryo Resonance'),
          cryo.damage === undefined
            ? t(
                'teamOpt.timeline.cryoResonanceTipTime',
                '+15% CRIT Rate while the enemy has Cryo or is Frozen.'
              )
            : t(
                'teamOpt.timeline.cryoResonanceTip',
                '+15% CRIT Rate while the enemy has Cryo or is Frozen. Damage counts only hits that can crit.'
              ),
          [
            member
              ? figure(or(ownCryo?.hits, pct), ofHits)
              : figure(pct(cryo.time), uptime),
            ...(cryo.damage === undefined
              ? []
              : [
                  figure(
                    member ? or(ownCryo?.damage, pct) : pct(cryo.damage),
                    ofDamage
                  ),
                ]),
          ]
        )}
      {polestar &&
        group(
          'polestar',
          undefined,
          t('teamOpt.timeline.polestarField', 'Polestar Field'),
          [
            polestar.bonus.length
              ? t('teamOpt.timeline.polestarStacksTipBonus', {
                  defaultValue:
                    'Avg stacks: while the field is up, incl. {{bonus}}.',
                  bonus: polestar.bonus
                    .map(({ characterKey, stacks }) =>
                      t('teamOpt.timeline.polestarBonus', {
                        defaultValue: '+{{stacks}} from {{name}}',
                        stacks,
                        name: memberName(t, characterKey, gender),
                      })
                    )
                    .join(', '),
                })
              : t(
                  'teamOpt.timeline.polestarStacksTip',
                  'Avg stacks: while the field is up.'
                ),
            ...(polestar.damageStacks === undefined
              ? []
              : [
                  t(
                    'teamOpt.timeline.polestarDamageTip',
                    'By damage: on the Cryo, Electro and Stellar-Conduct hits it boosts.'
                  ),
                ]),
          ].join(' '),
          [
            member
              ? figure(or(ownPolestar?.hits, pct), ofHits)
              : figure(pct(polestar.time), uptime),
            figure(
              member
                ? or(ownPolestar?.stacks, stacks)
                : stacks(polestar.stacks),
              avgStacks
            ),
            ...(polestar.damageStacks === undefined
              ? []
              : [
                  figure(
                    member
                      ? or(ownPolestar?.damageStacks, stacks)
                      : stacks(polestar.damageStacks),
                    byDamage
                  ),
                ]),
          ]
        )}
      {applied && (
        <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
          {group(
            'application',
            undefined,
            t('teamOpt.timeline.application', 'Elemental application'),
            t(
              'teamOpt.timeline.applicationTip',
              'Hits that applied their element through their ICD, and how long its aura stays on the enemy.'
            ),
            [
              applied.length ? (
                <ApplicationTable
                  key="table"
                  elements={applied}
                  name={(element) =>
                    t(`sheet_gen:element.${element}`, {
                      defaultValue: element[0].toUpperCase() + element.slice(1),
                    })
                  }
                />
              ) : (
                <Typography
                  key="none"
                  sx={{ fontSize: 12.5, color: 'text.secondary' }}
                >
                  {t('teamOpt.timeline.applicationNone', 'Applies no element')}
                </Typography>
              ),
            ]
          )}
        </Box>
      )}
    </Box>
  )
}

/**
 * Each element applied, a row: a second, a rotation, its gauge a second (on a wide panel), its
 * aura's uptime. The headers wrap and the gaps close up on a narrow one, the names in full.
 */
function ApplicationTable({
  elements,
  name,
}: {
  elements: ElementApplied[]
  name: (element: string) => string
}) {
  const { t } = useTranslation('page_team')
  const withAura = elements.some((e) => e.aura !== undefined)
  const wide = '@container (min-width: 520px)'
  const gauge = { display: 'none', [wide]: { display: 'block' } } as const
  const columns: { label: string; sx?: object }[] = [
    { label: t('teamOpt.timeline.applicationPerSecond', 'per second') },
    { label: t('teamOpt.timeline.applicationPerRotation', 'per rotation') },
    { label: t('teamOpt.timeline.applicationGauge', 'gauge / s'), sx: gauge },
    ...(withAura
      ? [{ label: t('teamOpt.timeline.applicationAura', 'aura uptime') }]
      : []),
  ]
  const count = (x: number) => (Number.isInteger(x) ? `${x}` : x.toFixed(1))
  const caption = {
    fontSize: 11.5,
    color: 'text.secondary',
    lineHeight: 1.3,
    textAlign: 'right',
    alignSelf: 'end',
  } as const
  const value = { ...type.stat, fontSize: 16, textAlign: 'right' } as const
  const valueColumn = 'minmax(min-content, max-content)'
  return (
    // (its own size, not the page's: Damage share can sit beside another panel)
    <Box sx={{ containerType: 'inline-size', width: '100%' }}>
      <Box
        role="table"
        sx={{
          display: 'grid',
          gridTemplateColumns: `max-content repeat(${columns.length - 1}, ${valueColumn})`,
          columnGap: 2,
          rowGap: 0.75,
          alignItems: 'baseline',
          [wide]: {
            gridTemplateColumns: `max-content repeat(${columns.length}, ${valueColumn})`,
            columnGap: 3.5,
          },
        }}
      >
        <Box role="row" sx={{ display: 'contents' }}>
          <Box role="columnheader" />
          {columns.map((c) => (
            <Typography
              key={c.label}
              role="columnheader"
              sx={{ ...caption, ...c.sx }}
            >
              {c.label}
            </Typography>
          ))}
        </Box>
        {elements.map((e) => (
          <Box key={e.element} role="row" sx={{ display: 'contents' }}>
            <Typography
              role="rowheader"
              noWrap
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
                fontSize: 13,
              }}
            >
              <ElementIcon
                ele={e.element}
                iconProps={{ sx: { fontSize: 15 } }}
              />
              {name(e.element)}
            </Typography>
            <Typography role="cell" noWrap sx={value}>
              {e.perSecond.toFixed(2)}
            </Typography>
            <Typography role="cell" noWrap sx={value}>
              {count(Math.round(e.perRotation * 10) / 10)}
            </Typography>
            <Typography role="cell" noWrap sx={{ ...value, ...gauge }}>
              {`${e.unitsPerSecond.toFixed(2)}U`}
            </Typography>
            {withAura && (
              <Typography role="cell" noWrap sx={value}>
                {e.aura === undefined ? '–' : `${Math.round(e.aura * 100)}%`}
              </Typography>
            )}
          </Box>
        ))}
      </Box>
    </Box>
  )
}

const SIZE = 156

const THICK = 20

/** The surface gap between parts, in pixels along the ring's middle */
const GAP = 2

/** An annular sector from `a0` to `a1` (radians, 0 at the top, clockwise) */
function arc(a0: number, a1: number, r: number, inner: number) {
  const c = SIZE / 2
  const point = (a: number, rad: number) =>
    `${(c + rad * Math.sin(a)).toFixed(2)} ${(c - rad * Math.cos(a)).toFixed(2)}`
  const large = a1 - a0 > Math.PI ? 1 : 0
  return [
    `M ${point(a0, r)}`,
    `A ${r} ${r} 0 ${large} 1 ${point(a1, r)}`,
    `L ${point(a1, inner)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${point(a0, inner)}`,
    'Z',
  ].join(' ')
}

/** One split: the ring (its total, or the part hovered, in the middle) and its parts listed */
function Ring({
  title,
  slices,
  rotationTime,
  lead,
  onHover,
}: {
  title: string
  slices: Slice[]
  rotationTime?: number
  /** In the middle, the largest part (not the total) when nothing is hovered */
  lead?: boolean
  onHover?: (key: string | undefined) => void
}) {
  const { t, i18n } = useTranslation('page_team')
  const titleId = useId()
  const [hover, setHoverState] = useState<string>()
  const setHover = (key: string | undefined) => {
    setHoverState(key)
    onHover?.(key)
  }
  const total = slices.reduce((s, x) => s + x.value, 0)
  const shown = slices.filter((s) => s.value > 0)
  const r = SIZE / 2 - 1
  const inner = r - THICK
  const mid = (r + inner) / 2
  const gap = shown.length > 1 ? GAP / mid : 0
  let at = 0
  const parts = shown.map((s) => {
    const span = (s.value / total) * Math.PI * 2
    const a0 = at + gap / 2
    const a1 = at + Math.max(span - gap / 2, gap / 2 + 0.001)
    at += span
    return {
      ...s,
      d: span >= Math.PI * 2 - 1e-6 ? undefined : arc(a0, a1, r, inner),
    }
  })
  const focus = hover
    ? shown.find((s) => s.key === hover)
    : lead
      ? shown.reduce<Slice | undefined>(
          (top, s) => (!top || s.value > top.value ? s : top),
          undefined
        )
      : undefined
  const pct = (v: number) =>
    total ? `${siteDecimal((v / total) * 100, v / total < 0.1 ? 1 : 0)}%` : '–'
  const unit = rotationTime
    ? t('teamOpt.kqm.dps', 'DPS')
    : t('teamOpt.kqm.dmg', 'DMG')

  return (
    <Box aria-labelledby={titleId} sx={{ minWidth: 0 }}>
      <Typography id={titleId} sx={{ ...type.label, mb: 1.25 }}>
        {title}
      </Typography>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        {/* the ring: each part a sector, 2 px apart; the middle says what is hovered */}
        <Box
          sx={{
            position: 'relative',
            width: SIZE,
            height: SIZE,
            flex: '0 0 auto',
            mx: 'auto',
          }}
        >
          <Box
            component="svg"
            width={SIZE}
            height={SIZE}
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            sx={{
              display: 'block',
              overflow: 'visible',
              '@keyframes damageRingIn': {
                from: { opacity: 0, transform: 'rotate(-70deg) scale(.86)' },
                to: { opacity: 1, transform: 'none' },
              },
              animation: `damageRingIn .7s ${ease.silk} backwards`,
              '& path': { transition: 'opacity .15s, stroke .15s, filter .2s' },
              [reducedMotion]: { animation: 'none' },
            }}
            role="img"
            aria-label={`${title}: ${shown.map((s) => `${s.label} ${pct(s.value)}`).join(', ')}`}
          >
            {parts.map((p) => (
              <Tooltip
                key={p.key}
                followCursor
                describeChild
                title={`${p.label}: ${pct(p.value)} · ${formatRateFull(p.value, rotationTime, i18n?.language)} ${unit}`}
              >
                {p.d ? (
                  // biome-ignore lint/a11y/noStaticElementInteractions: a hover highlight only (every part is listed beside the ring)
                  <path
                    d={p.d}
                    fill={p.color}
                    opacity={hover && hover !== p.key ? 0.28 : 1}
                    onMouseEnter={() => setHover(p.key)}
                    onMouseLeave={() => setHover(undefined)}
                    // (hovered: a thicker outline and a glow, the part itself kept in place)
                    stroke={hover === p.key ? p.color : 'transparent'}
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    style={{
                      cursor: 'default',
                      ...(hover === p.key && {
                        filter: `drop-shadow(0 0 6px ${alpha(p.color, 0.55)})`,
                      }),
                    }}
                  />
                ) : (
                  // biome-ignore lint/a11y/noStaticElementInteractions: a hover highlight only (every part is listed beside the ring)
                  <circle
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={mid}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={THICK}
                    onMouseEnter={() => setHover(p.key)}
                    onMouseLeave={() => setHover(undefined)}
                  />
                )}
              </Tooltip>
            ))}
          </Box>
          <Box
            key={focus?.key ?? ''}
            sx={{
              position: 'absolute',
              inset: THICK + 8,
              display: 'grid',
              placeContent: 'center',
              textAlign: 'center',
              pointerEvents: 'none',
              '@keyframes damageCenterIn': {
                from: { opacity: 0, transform: 'scale(.94)' },
                to: { opacity: 1, transform: 'none' },
              },
              animation: `damageCenterIn .22s ${ease.silk} backwards`,
              [reducedMotion]: { animation: 'none' },
            }}
          >
            <Typography
              sx={{ fontSize: 19, fontWeight: 650, lineHeight: 1.15, ...numSx }}
            >
              {focus
                ? pct(focus.value)
                : formatRateFull(total, rotationTime, i18n?.language)}
            </Typography>
            <Typography
              sx={{
                ...type.label,
                fontSize: 11.5,
                mt: 0.25,
                maxWidth: SIZE - 2 * THICK - 24,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {focus ? focus.label : t('teamOpt.kqm.teamDps', 'team DPS')}
            </Typography>
          </Box>
        </Box>
        {/* the parts, largest share first in the element split; names in ink, the swatch is the key */}
        <Box
          component="ul"
          sx={{
            listStyle: 'none',
            m: 0,
            p: 0,
            // (capped: each part's figures stay beside its name on a wide screen)
            flex: '1 1 180px',
            maxWidth: 300,
            minWidth: 0,
            display: 'grid',
            gap: 0.25,
          }}
        >
          {slices.map((s) => (
            <Box
              component="li"
              key={s.key}
              onMouseEnter={() => setHover(s.key)}
              onMouseLeave={() => setHover(undefined)}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'auto minmax(0, 1fr) auto',
                alignItems: 'center',
                columnGap: 1,
                px: 0.75,
                py: 0.5,
                borderRadius: 1.5,
                bgcolor: hover === s.key ? 'action.hover' : 'transparent',
                opacity: hover && hover !== s.key ? 0.6 : 1,
                transition: 'opacity .15s, background-color .15s',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                <Box
                  aria-hidden
                  sx={{
                    width: 10,
                    height: 10,
                    borderRadius: '3px',
                    bgcolor: s.color,
                    flex: '0 0 auto',
                  }}
                />
                {s.icon}
              </Box>
              <Typography
                sx={{
                  fontSize: 13,
                  fontWeight: 550,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {s.label}
              </Typography>
              <Typography
                sx={{
                  fontSize: 13,
                  fontWeight: 650,
                  textAlign: 'right',
                  ...numSx,
                }}
              >
                {pct(s.value)}
                <Box
                  component="span"
                  sx={{
                    display: 'block',
                    fontSize: 11.5,
                    fontWeight: 500,
                    color: 'text.secondary',
                  }}
                >
                  {formatRateFull(s.value, rotationTime, i18n?.language)}
                </Box>
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  )
}
