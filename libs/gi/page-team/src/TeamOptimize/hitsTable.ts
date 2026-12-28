import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { damagingHits, type HitReaction, hitReaction } from './timelineModel'

const FPS = 60

/** A member's stats while a hit lands: what its damage takes */
export interface HitStats {
  hp: number
  atk: number
  def: number
  em: number
  /** Percentages (50 for 50%) */
  er: number
  critRate: number
  critDmg: number
  /** All DMG Bonus that counts for the hit: all, its element's and its talent's */
  dmgBonus: number
  /** The enemy's: its RES to the hit's element and its DEF as multipliers (0.9: 10% less), DMG taken */
  resMulti: number
  defMulti: number
  dmgTaken: number
}

/** One hit of the timeline, as the export writes it */
export interface HitRow {
  /** Seconds from the play's start, and from its rotation's */
  time: number
  rotationTime: number
  frame: number
  /** "Opener", or the rotation's number from 1 */
  rotation: string
  /** One of the rotations the result counts */
  counted: boolean
  member: string
  attack: string
  talent: string
  element: string
  reaction: string
  onField: string
  /** How many hits it counts as (expected extra hits: 1.33) */
  weight: number
  damage?: number
  /** Its damage without a CRIT and with one (equal for a hit that cannot CRIT) */
  nonCrit?: number
  crit?: number
  /** The damage of the play up to and with this hit */
  cumulative?: number
  stats?: HitStats
  /** The timed buffs its damage was calculated with, by name (and state) */
  buffs: string[]
  /** What the other members add to it, each with its value ("ATK (Bennett) 1,203") */
  teammates: string[]
}

/** Writes a text in the site's language, from its key and its English */
export type HitWords = (
  key: string,
  english: string | ({ defaultValue: string } & Record<string, unknown>)
) => string
const inEnglish: HitWords = (_, english) =>
  typeof english === 'string'
    ? english
    : english.defaultValue.replace(/\{\{(\w+)\}\}/g, (_, key) =>
        String(english[key])
      )

const talentName = (tag: string, t: HitWords): string | undefined => {
  switch (tag) {
    case 'normal':
      return t('teamOpt.hitsExport.talent.normalAttack', 'Normal Attack')
    case 'charged':
      return t('teamOpt.hitsExport.talent.chargedAttack', 'Charged Attack')
    case 'plunge':
      return t('teamOpt.hitsExport.talent.plungingAttack', 'Plunging Attack')
    case 'skill':
      return t('teamOpt.hitsExport.talent.elementalSkill', 'Elemental Skill')
    case 'burst':
      return t('teamOpt.hitsExport.talent.elementalBurst', 'Elemental Burst')
    case 'directLunarCrystallize':
    case 'reactionLunarCrystallize':
      return t(
        'teamOpt.hitsExport.talent.lunarCrystallize',
        'Lunar-Crystallize'
      )
    case 'directStellarSwirl':
      return t('teamOpt.hitsExport.talent.stellarSwirl', 'Stellar Swirl')
    case 'directStellarConduct':
      return t('teamOpt.hitsExport.talent.stellarConduct', 'Stellar-Conduct')
    default:
      return undefined
  }
}

/** A word as a name: "hydroSwirl" → "Hydro Swirl", "lunarcharged" → "Lunarcharged" */
export const titled = (word: string) =>
  word
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^\w/, (c) => c.toUpperCase())

/** The talent a hit counts as (a reaction's own damage: the reaction) */
export function hitTalent(hit: SimHit, t: HitWords = inEnglish): string {
  if (hit.path[0] === 'reaction')
    return t('teamOpt.hitsExport.talent.reaction', 'Reaction')
  return talentName(hit.tag, t) ?? t('teamOpt.hitsExport.talent.other', 'Other')
}

/**
 * The timeline's hits as rows: in time order, each with its rotation (`countedFrom`: the first
 * counted one, the ones after it counted too; none: all of them), its damage as the timeline shows
 * it and the stats and timed buffs its damage was calculated with
 */
export function hitRows({
  sim,
  countedFrom,
  name,
  t = inEnglish,
  elementName = titled,
  reactionName = (reaction) => titled(reaction.key),
  attack = (hit) => hit.label,
  damage,
  buffsOf,
  teammatesOf,
  statsOf,
  rollsOf,
}: {
  sim: SimulationResult
  countedFrom?: number
  name: (characterKey: CharacterKey) => string
  t?: HitWords
  elementName?: (element: string) => string
  reactionName?: (reaction: HitReaction) => string
  /** What a hit is called (the simulation's own name) */
  attack?: (hit: SimHit) => string
  damage?: (hit: SimHit) => number | undefined
  buffsOf?: (hit: SimHit) => string[]
  teammatesOf?: (hit: SimHit) => string[]
  statsOf?: (hit: SimHit) => HitStats | undefined
  /** One hit of its attack without a CRIT, with one and on average: scaled to the row's damage */
  rollsOf?: (
    hit: SimHit
  ) => { normal: number; crit: number; average: number } | undefined
}): HitRow[] {
  const starts = sim.rotationStarts?.length ? sim.rotationStarts : [sim.start]
  let cumulative = 0
  return damagingHits(sim)
    .filter((hit) => hit.damage !== false)
    .map((hit) => {
      let index = -1
      while (index + 1 < starts.length && starts[index + 1] <= hit.t) index++
      const from = index < 0 ? sim.start : starts[index]
      const value = damage?.(hit)
      if (value !== undefined) cumulative += value
      const reaction = hitReaction(hit)
      const rolls = value !== undefined ? rollsOf?.(hit) : undefined
      const scale = rolls?.average ? value! / rolls.average : undefined
      return {
        time: round((hit.t - sim.start) / FPS, 3),
        rotationTime: round((hit.t - from) / FPS, 3),
        frame: hit.t - sim.start,
        rotation:
          index < 0
            ? t('teamOpt.hitsExport.opener', 'Opener')
            : String(index + 1),
        counted:
          index >= 0 && (countedFrom === undefined || index >= countedFrom),
        member: name(hit.characterKey),
        attack: attack(hit),
        talent: hitTalent(hit, t),
        element: elementName(hit.element),
        reaction: reaction ? reactionName(reaction) : '',
        onField: hit.onField ? name(hit.onField) : '',
        weight: hit.weight ?? 1,
        ...(value !== undefined && {
          damage: value,
          cumulative,
        }),
        ...(rolls &&
          scale !== undefined && {
            nonCrit: rolls.normal * scale,
            crit: rolls.crit * scale,
          }),
        ...(statsOf && { stats: statsOf(hit) }),
        buffs: buffsOf?.(hit) ?? [],
        teammates: teammatesOf?.(hit) ?? [],
      }
    })
}

/** A rotation of the play: its label, start and length (seconds), counted or not */
export interface PlayRotation {
  rotation: string
  start: number
  length: number
  counted: boolean
}

/** The play's rotations (an opener before them, when there is one), as `hitRows` labels them */
export function playRotations(
  sim: SimulationResult,
  countedFrom?: number,
  t: HitWords = inEnglish
): PlayRotation[] {
  const end = sim.start + sim.frames
  const starts = sim.rotationStarts?.length ? sim.rotationStarts : [sim.start]
  const seconds = (frames: number) => round(frames / FPS, 3)
  return [
    ...(starts[0] > sim.start
      ? [
          {
            rotation: t('teamOpt.hitsExport.opener', 'Opener'),
            start: 0,
            length: seconds(starts[0] - sim.start),
            counted: false,
          },
        ]
      : []),
    ...starts.map((s, i) => ({
      rotation: String(i + 1),
      start: seconds(s - sim.start),
      length: seconds((starts[i + 1] ?? end) - s),
      counted: countedFrom === undefined || i >= countedFrom,
    })),
  ]
}

const round = (n: number, digits: number) => {
  const f = 10 ** digits
  return Math.round(n * f) / f
}

/** The columns, as both files head them */
const columns = (
  t: HitWords
): { head: string; cell: (row: HitRow) => string | number }[] => [
  {
    head: t('teamOpt.hitsExport.head.time', 'Time (s)'),
    cell: (r) => r.time.toFixed(2),
  },
  { head: t('teamOpt.hitsExport.head.frame', 'Frame'), cell: (r) => r.frame },
  {
    head: t('teamOpt.hitsExport.head.rotation', 'Rotation'),
    cell: (r) => r.rotation,
  },
  {
    head: t('teamOpt.hitsExport.head.counted', 'Counted'),
    cell: (r) =>
      r.counted
        ? t('teamOpt.hitsExport.yes', 'yes')
        : t('teamOpt.hitsExport.no', 'no'),
  },
  {
    head: t('teamOpt.hitsExport.head.timeInRotation', 'Time in rotation (s)'),
    cell: (r) => r.rotationTime.toFixed(2),
  },
  {
    head: t('teamOpt.hitsExport.head.member', 'Member'),
    cell: (r) => r.member,
  },
  {
    head: t('teamOpt.hitsExport.head.attack', 'Attack'),
    cell: (r) => r.attack,
  },
  {
    head: t('teamOpt.hitsExport.head.talent', 'Talent'),
    cell: (r) => r.talent,
  },
  {
    head: t('teamOpt.hitsExport.head.element', 'Element'),
    cell: (r) => r.element,
  },
  {
    head: t('teamOpt.hitsExport.head.reaction', 'Reaction'),
    cell: (r) => r.reaction,
  },
  {
    head: t('teamOpt.hitsExport.head.onField', 'On field'),
    cell: (r) => r.onField,
  },
  { head: t('teamOpt.hitsExport.head.hits', 'Hits'), cell: (r) => r.weight },
  {
    head: t('teamOpt.hitsExport.head.averageDamage', 'Average damage'),
    cell: (r) => (r.damage === undefined ? '' : Math.round(r.damage)),
  },
  {
    head: t('teamOpt.hitsExport.head.nonCrit', 'Non-CRIT damage'),
    cell: (r) => whole(r.nonCrit),
  },
  {
    head: t('teamOpt.hitsExport.head.crit', 'CRIT damage'),
    cell: (r) => whole(r.crit),
  },
  {
    head: t(
      'teamOpt.hitsExport.head.averageDamageSoFar',
      'Average damage so far'
    ),
    cell: (r) => (r.cumulative === undefined ? '' : Math.round(r.cumulative)),
  },
  {
    head: t('teamOpt.hitsExport.head.hp', 'HP'),
    cell: (r) => stat(r, 'hp', 0),
  },
  {
    head: t('teamOpt.hitsExport.head.atk', 'ATK'),
    cell: (r) => stat(r, 'atk', 0),
  },
  {
    head: t('teamOpt.hitsExport.head.def', 'DEF'),
    cell: (r) => stat(r, 'def', 0),
  },
  {
    head: t('teamOpt.hitsExport.head.elementalMastery', 'Elemental Mastery'),
    cell: (r) => stat(r, 'em', 0),
  },
  {
    head: t('teamOpt.hitsExport.head.energyRecharge', 'Energy Recharge (%)'),
    cell: (r) => stat(r, 'er', 1),
  },
  {
    head: t('teamOpt.hitsExport.head.critRate', 'CRIT Rate (%)'),
    cell: (r) => stat(r, 'critRate', 1),
  },
  {
    head: t('teamOpt.hitsExport.head.critDmg', 'CRIT DMG (%)'),
    cell: (r) => stat(r, 'critDmg', 1),
  },
  {
    head: t('teamOpt.hitsExport.head.dmgBonus', 'DMG Bonus (%)'),
    cell: (r) => stat(r, 'dmgBonus', 1),
  },
  {
    head: t('teamOpt.hitsExport.head.enemyRes', 'Enemy RES multiplier'),
    cell: (r) => stat(r, 'resMulti', 3),
  },
  {
    head: t('teamOpt.hitsExport.head.enemyDef', 'Enemy DEF multiplier'),
    cell: (r) => stat(r, 'defMulti', 3),
  },
  {
    head: t(
      'teamOpt.hitsExport.head.enemyDmgTaken',
      'Enemy DMG taken multiplier'
    ),
    cell: (r) => stat(r, 'dmgTaken', 3),
  },
  {
    head: t('teamOpt.hitsExport.head.buffs', 'Buffs'),
    cell: (r) => r.buffs.join('; '),
  },
  {
    head: t('teamOpt.hitsExport.head.fromTeammates', 'From teammates'),
    cell: (r) => r.teammates.join('; '),
  },
]
const whole = (n: number | undefined) =>
  n !== undefined && Number.isFinite(n) ? Math.round(n) : ''
const stat = (row: HitRow, key: keyof HitStats, digits: number) => {
  const value = row.stats?.[key]
  return value !== undefined && Number.isFinite(value)
    ? value.toFixed(digits)
    : ''
}

const csvCell = (value: string | number) => {
  const s = String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** The rows as CSV (UTF-8 with its byte order mark: spreadsheets read the names as written) */
export function hitsCsv(
  rows: readonly HitRow[],
  t: HitWords = inEnglish
): string {
  const cols = columns(t)
  const lines = [
    cols.map((c) => csvCell(c.head)).join(','),
    ...rows.map((row) => cols.map((c) => csvCell(c.cell(row))).join(',')),
  ]
  return `﻿${lines.join('\r\n')}\r\n`
}

/** What the text file says about the play before its hits */
export interface HitsAbout {
  team: string
  /** "Team optimize, the members' own builds" */
  source: string
  members: { name: string; build?: string }[]
  rotation: string
  opener?: string
  /** "Lv. 100, 10% RES to every element" */
  enemy?: string
  /** The buffs on for the whole play (not timed by the simulation) */
  alwaysOn: string[]
  /** What the play shown is, when not the rotation alone */
  note?: string
  /** The page's team DPS: the counted play averaged over its seeded plays (random effects) */
  averaged?: { dps: number; plays: number }
  /** "2026-12-14 16:05, stellaroptimizer.com v1.86.0" */
  exported: string
}

const mdCell = (value: string | number) =>
  String(value).replace(/\|/g, '\\|').replace(/\n/g, ' ')
const thousands = (n: number) => Math.round(n).toLocaleString('en-US')

/**
 * The play as Markdown, for reading and for AI tools: what was played and with whom, each
 * rotation's time and damage, each member's share of the counted damage, then every hit
 */
export function hitsMarkdown(
  about: HitsAbout,
  rows: readonly HitRow[],
  rotations: readonly PlayRotation[],
  t: HitWords = inEnglish
) {
  const cols = columns(t)
  const counted = rows.filter((r) => r.counted)
  const damageOf = (rotation: string) =>
    rows
      .filter((r) => r.rotation === rotation)
      .reduce((sum, r) => sum + (r.damage ?? 0), 0)
  const countedSeconds = rotations
    .filter((r) => r.counted)
    .reduce((sum, r) => sum + r.length, 0)
  const lines: string[] = [
    `# ${t('teamOpt.hitsExport.md.title', { defaultValue: '{{team}}: every hit of the rotation', team: mdCell(about.team) })}`,
    '',
    `${t('teamOpt.hitsExport.md.exported', { defaultValue: 'Exported from Stellar Optimizer ({{when}}).', when: about.exported })} ${about.source}.${about.note ? ` ${about.note}` : ''}`,
    '',
    `## ${t('teamOpt.hitsExport.md.setup', 'Setup')}`,
    '',
    ...about.members.map(
      (m) => `- **${mdCell(m.name)}**${m.build ? `: ${mdCell(m.build)}` : ''}`
    ),
    ...(about.enemy
      ? [
          `- ${t('teamOpt.hitsExport.md.enemy', { defaultValue: 'Enemy: {{enemy}}', enemy: about.enemy })}`,
        ]
      : []),
    ...(about.alwaysOn.length
      ? [
          `- ${t('teamOpt.hitsExport.md.alwaysOn', { defaultValue: 'Buffs on throughout: {{buffs}}', buffs: about.alwaysOn.map(mdCell).join('; ') })}`,
        ]
      : []),
    '',
    `## ${t('teamOpt.hitsExport.md.rotation', 'Rotation')}`,
    '',
    ...(about.opener
      ? [
          t('teamOpt.hitsExport.md.first', 'First rotation only:'),
          '',
          '```',
          about.opener,
          '```',
          '',
          t('teamOpt.hitsExport.md.then', 'Then:'),
          '',
        ]
      : []),
    '```',
    about.rotation,
    '```',
    '',
    `## ${t('teamOpt.hitsExport.md.rotations', 'Rotations')}`,
    '',
    `| ${[t('teamOpt.hitsExport.head.rotation', 'Rotation'), t('teamOpt.hitsExport.head.counted', 'Counted'), t('teamOpt.hitsExport.md.start', 'Start (s)'), t('teamOpt.hitsExport.md.length', 'Length (s)'), t('teamOpt.hitsExport.head.hits', 'Hits'), t('teamOpt.hitsExport.md.damage', 'Damage'), 'DPS'].join(' | ')} |`,
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rotations.map((r) => {
      const total = damageOf(r.rotation)
      const hits = rows.filter((x) => x.rotation === r.rotation).length
      return `| ${r.rotation} | ${r.counted ? t('teamOpt.hitsExport.yes', 'yes') : t('teamOpt.hitsExport.no', 'no')} | ${r.start.toFixed(2)} | ${r.length.toFixed(2)} | ${hits} | ${thousands(total)} | ${r.length ? thousands(total / r.length) : ''} |`
    }),
    '',
  ]
  if (counted.length) {
    const total = counted.reduce((sum, r) => sum + (r.damage ?? 0), 0)
    const byMember = new Map<string, { hits: number; damage: number }>()
    for (const r of counted) {
      const m = byMember.get(r.member) ?? { hits: 0, damage: 0 }
      m.hits += r.weight
      m.damage += r.damage ?? 0
      byMember.set(r.member, m)
    }
    lines.push(
      `## ${t('teamOpt.hitsExport.md.byMember', 'Damage by member (counted rotations)')}`,
      '',
      `| ${[t('teamOpt.hitsExport.head.member', 'Member'), t('teamOpt.hitsExport.head.hits', 'Hits'), t('teamOpt.hitsExport.md.damage', 'Damage'), t('teamOpt.hitsExport.md.share', 'Share')].join(' | ')} |`,
      '| --- | --- | --- | --- |',
      ...[...byMember]
        .sort((a, b) => b[1].damage - a[1].damage)
        .map(
          ([member, m]) =>
            `| ${mdCell(member)} | ${round(m.hits, 2)} | ${thousands(m.damage)} | ${total ? ((m.damage / total) * 100).toFixed(1) : '0.0'}% |`
        ),
      '',
      countedSeconds
        ? t('teamOpt.hitsExport.md.total', {
            defaultValue:
              'Total: {{damage}} in {{seconds}} s, {{dps}} team DPS.',
            damage: thousands(total),
            seconds: countedSeconds.toFixed(2),
            dps: thousands(total / countedSeconds),
          })
        : t('teamOpt.hitsExport.md.totalOnly', {
            defaultValue: 'Total: {{damage}} in {{seconds}} s.',
            damage: thousands(total),
            seconds: countedSeconds.toFixed(2),
          }),
      ...(about.averaged
        ? [
            '',
            about.averaged.plays > 1
              ? t('teamOpt.hitsExport.md.averaged', {
                  defaultValue:
                    "The page's team DPS averages {{plays}} seeded plays of the rotation (it has random effects): {{dps}}. The hits here are one of them, the one the timeline shows.",
                  plays: about.averaged.plays,
                  dps: thousands(about.averaged.dps),
                })
              : t('teamOpt.hitsExport.md.pageDps', {
                  defaultValue: "The page's team DPS: {{dps}}.",
                  dps: thousands(about.averaged.dps),
                }),
          ]
        : []),
      ''
    )
  }
  lines.push(
    `## ${t('teamOpt.hitsExport.md.hits', 'Hits')}`,
    '',
    t(
      'teamOpt.hitsExport.md.about',
      'Average damage is each hit\'s expected damage, CRIT counted at its rate: Non-CRIT damage + CRIT Rate × (CRIT damage − Non-CRIT damage). Non-CRIT and CRIT damage are the same hit without and with a CRIT (equal for a hit that cannot CRIT; for a shared Lunar or Stellar reaction, no contributor\'s or every one\'s). Stats are the attacker\'s while the hit lands, with the buffs listed for it; "DMG Bonus" adds its all, element and talent DMG Bonus. The enemy multipliers are its RES to the hit\'s element and its DEF as the damage takes them (0.9: 10% less), and its DMG taken. "Hits" is how many hits it counts as. "Buffs" are the switches the rotation turns on for the hit; "From teammates" is what each other member adds to it, with its value, as the hit\'s stats show it (switches or not: a passive too).'
    ),
    '',
    `| ${cols.map((c) => c.head).join(' | ')} |`,
    `| ${cols.map(() => '---').join(' | ')} |`,
    ...rows.map(
      (row) => `| ${cols.map((c) => mdCell(c.cell(row))).join(' | ')} |`
    ),
    ''
  )
  return lines.join('\n')
}
