import type { SimHit, SimulationResult } from '@genshin-optimizer/engine/sim'
import type { TeamDataOverrides } from '@genshin-optimizer/engine/team'
import {
  attackHitData,
  teamOptExtraBuffs,
  teamOptMembers,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterSheetKeys,
  allWeaponKeys,
  charKeyToLocGenderedCharKey,
} from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta } from '@genshin-optimizer/gi/db-ui'
import { yieldTask } from '@genshin-optimizer/gi/solver'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import { GetCalcDisplay } from '@genshin-optimizer/gi/ui'
import type { CalcResult, UIData } from '@genshin-optimizer/gi/uidata'
import { input, type NumNode } from '@genshin-optimizer/gi/wr'
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import {
  ButtonBase,
  CircularProgress,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Tooltip,
} from '@mui/material'
import type { TFunction } from 'i18next'
import { isValidElement, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TeamBuff } from './buffs'
import { describeTimed } from './buffs'
import { itemLabel, talentLabel } from './buffText'
import {
  type HitRow,
  type HitStats,
  type HitsAbout,
  hitRows,
  hitsCsv,
  hitsMarkdown,
  playRotations,
} from './hitsTable'
import { teammateTerms } from './hitTeammates'
import { damagingHits, measuredPlay, measuredRange } from './timelineModel'
import { focusSx, quickSx, tokens } from './ui'
import { useTeamOpt } from './useTeamOpt'

/** The timeline's figures (`useTimelineFigures`): each hit's attack and damage */
export interface HitFigures {
  attackOf?: (
    hit: SimHit
  ) =>
    | { characterKey: CharacterKey; index: number; attack: TeamOptAttack }
    | undefined
  damage?: (hit: SimHit) => number | undefined
}

/** Looks up a translation (`ns:key`), with its values */
type Translator = (key: string, values?: Record<string, unknown>) => string

const titled = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/**
 * A node's text: the sheets name things with translation elements (`Translate`: `ns`, `key18`),
 * items by their own (`weaponKey`, `setKey`) and a resonance by its element; read with `tr`, the
 * game text's markup left out
 */
export function nodeText(node: ReactNode, tr?: Translator): string {
  if (node === null || node === undefined || typeof node === 'boolean')
    return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((n) => nodeText(n, tr)).join('')
  if (!isValidElement(node)) return ''
  const props = node.props as Record<string, unknown>
  if (
    tr &&
    typeof props['ns'] === 'string' &&
    typeof props['key18'] === 'string'
  ) {
    const key = `${props['ns']}:${props['key18']}`
    const text = tr(key, props['values'] as Record<string, unknown> | undefined)
    if (text && text !== key && text !== props['key18'])
      return text
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
  }
  if (tr && typeof props['weaponKey'] === 'string')
    return tr(`weaponNames_gen:${props['weaponKey']}`)
  if (tr && typeof props['setKey'] === 'string')
    return tr(`artifactNames_gen:${props['setKey']}`)
  if (typeof props['element'] === 'string' && props['children'] === undefined)
    return `${titled(props['element'])} Resonance`
  return nodeText(props['children'] as ReactNode, tr)
}

/** The translation namespaces a node's text needs (`Translate` elements') */
export function textNamespaces(node: ReactNode, into = new Set<string>()) {
  if (Array.isArray(node)) for (const n of node) textNamespaces(n, into)
  else if (isValidElement(node)) {
    const props = node.props as Record<string, unknown>
    if (typeof props['ns'] === 'string') into.add(props['ns'])
    textNamespaces(props['children'] as ReactNode, into)
  }
  return into
}

const TALENT_KEYS: Partial<Record<SimHit['tag'], string>> = {
  normal: 'normal',
  charged: 'charged',
  plunge: 'plunging',
  skill: 'skill',
  burst: 'burst',
}
const TOTAL = input.total as unknown as Record<string, NumNode | undefined>
const ELEMENTS = [
  'physical',
  'pyro',
  'hydro',
  'electro',
  'cryo',
  'dendro',
  'anemo',
  'geo',
] as const
const ENEMY = input.enemy as unknown as Record<string, NumNode | undefined>

/** A member's stats while a hit lands, from the attack's data (its own buffs and snapshots) */
export function readHitStats(target: UIData, hit: SimHit): HitStats {
  const get = (node: NumNode | undefined) => (node ? target.get(node).value : 0)
  const talent = TALENT_KEYS[hit.tag]
  const own = (stat: string) => (talent ? get(TOTAL[`${talent}_${stat}`]) : 0)
  return {
    hp: get(TOTAL['hp']),
    atk: get(TOTAL['atk']),
    def: get(TOTAL['def']),
    em: get(TOTAL['eleMas']),
    er: get(TOTAL['enerRech_']) * 100,
    critRate: (get(TOTAL['critRate_']) + own('critRate_')) * 100,
    critDmg: (get(TOTAL['critDMG_']) + own('critDMG_')) * 100,
    dmgBonus:
      (get(TOTAL['all_dmg_']) +
        get(TOTAL[`${hit.element}_dmg_`]) +
        own('dmg_')) *
      100,
    resMulti: get(ENEMY[`${hit.element}_resMulti_`]),
    defMulti: get(ENEMY['def']),
    dmgTaken: get(ENEMY['dmgTakenMulti']),
  }
}

/** Where a stat's term comes from, as the hit's stats show it: " (Bennett)", " (The Catch)" */
export function sourceText(source: string | undefined, tr: Translator) {
  if (!source) return ''
  if (source === 'resonance') return ' (Elemental Resonance)'
  if (source === 'reaction') return ' (Reaction)'
  const ns = (allArtifactSetKeys as readonly string[]).includes(source)
    ? 'artifactNames_gen'
    : (allWeaponKeys as readonly string[]).includes(source)
      ? 'weaponNames_gen'
      : (allCharacterSheetKeys as readonly string[]).includes(source)
        ? 'charNames_gen'
        : undefined
  const text = ns && tr(`${ns}:${source}`)
  return text ? ` (${text})` : ''
}

/** A timed buff as its owner sets it during an attack */
type TimedState = { owner: string; path: readonly string[]; value: string }

/**
 * A timed buff's name in a hit's list, as the timeline names it: its owner ("Bennett", or the
 * team's), what it comes from (the item, the resonance, the talent) and its name and state from
 * the sheets. Undefined: the simulation's own bookkeeping (a switch no sheet lists), not a buff.
 */
export function timedBuffName(
  state: TimedState,
  teamData: TeamData | undefined,
  name: (characterKey: CharacterKey) => string,
  t: TFunction<'page_team'>,
  tr: Translator
): string | undefined {
  // (no stacks, or a switch set to nothing: off)
  if (state.value === '' || state.value === '0') return undefined
  const ref = { owner: state.owner as CharacterKey, path: [...state.path] }
  const info = teamData ? describeTimed(ref, state.value, teamData) : undefined
  const item = nodeText(itemLabel(ref), tr)
  const unlisted = !info || info.unnamed || info.name === state.path.join(' · ')
  if (unlisted && !item) return undefined
  const owner =
    state.owner === 'team'
      ? t('teamOpt.hitsExport.team', 'Team')
      : name(state.owner as CharacterKey)
  const source = item || nodeText(talentLabel(t, info?.talent, state.owner), tr)
  const own = unlisted ? '' : nodeText(info?.name, tr)
  const stacks =
    /^\d+$/.test(state.value) && +state.value > 1 && !own.includes(state.value)
      ? ` ×${state.value}`
      : ''
  return `${owner}: ${[source, own].filter(Boolean).join(' · ')}${stacks}`
}

/** A file saved from the page */
function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A file name's part from a team's name ("Big Dong Zhong" → "big-dong-zhong") */
const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase() || 'team'

/**
 * Download every hit of the timeline: a spreadsheet (CSV), or text for reading and for AI tools
 * (Markdown, which can be copied too). Each hit with its time and rotation, attacker and attack,
 * element and reaction, damage (as the timeline shows it), the attacker's stats while it lands and
 * the timed buffs its damage takes; the text adds the setup, each rotation's damage and each
 * member's share. The stats are worked out when asked, in slices with the page's other tasks.
 */
export function HitsExportButton({
  teamId,
  sim,
  countedFrom,
  figures,
  teamData,
  buffs,
  overrides,
  builds,
  onField: shownOnField,
  mainStatAssumptionLevel,
  rotation,
  note,
  measure,
}: {
  /** The play the result counts, every sample's hits with their damage (the page's DPS) */
  measure?: {
    sim: SimulationResult
    damage: (hit: SimHit) => number | undefined
  }
  /** What the play shown is, when not the rotation alone ("Bursts wait for their Energy") */
  note?: string
  teamId: string
  sim: SimulationResult
  countedFrom?: number
  figures: HitFigures
  teamData?: TeamData
  /** The team's buffs (on ones not timed by the simulation: on throughout) */
  buffs?: readonly TeamBuff[]
  /** The builds shown, when not the members' own (KQM theorycrafting's, a result's) */
  overrides?: TeamDataOverrides
  /** Whose builds: the members' own, KQM theorycrafting's, or a Team optimize result's */
  builds: 'own' | 'kqm' | 'result'
  /** Who is on the field by default (the tab's) */
  onField?: CharacterKey
  mainStatAssumptionLevel?: number
  /** The rotation shown (a getter: the writer's text changes on every key typed) */
  rotation: () => { text: string; opener: string }
}) {
  const { t, i18n } = useTranslation(['page_team', 'charNames_gen'])
  const { t: tTeam } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  const [teamOpt] = useTeamOpt(teamId)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const name = (ck: CharacterKey) =>
    t(`charNames_gen:${charKeyToLocGenderedCharKey(ck, gender)}`, ck)
  const label = t('teamOpt.hitsExport.button', 'Download every hit')

  /** The rows and what the text says about the play */
  const prepare = async () => {
    const keys = teamOptMembers(database, teamId).map((m) => m.characterKey)
    const extra = teamOptExtraBuffs(teamOpt, keys)
    const onField =
      shownOnField ??
      (builds === 'kqm'
        ? (teamOpt.kqm?.onField ?? teamOpt.onField)
        : teamOpt.onField)
    const level = mainStatAssumptionLevel ?? (teamOpt.assumeMaxMain ? 20 : 0)
    // (each attack's data once: hits of one attack share its buffs and stats)
    const data = new Map<TeamOptAttack, UIData | undefined>()
    const rolls = new Map<
      TeamOptAttack,
      { normal: number; crit: number; average: number }
    >()
    const memberData = new Map<CharacterKey, UIData>()
    const fromTeammates = new Map<TeamOptAttack, CalcResult[]>()
    let done = 0
    for (const hit of damagingHits(sim)) {
      const found = figures.attackOf?.(hit)
      if (!found || data.has(found.attack)) continue
      const hitData = attackHitData(database, teamId, gender, {
        attack: found.attack,
        characterKey: found.characterKey,
        mainStatAssumptionLevel: level,
        onField,
        ...extra,
        overrides,
        rolls: true,
      })
      data.set(found.attack, hitData?.target)
      const average = hitData?.hit?.value
      if (hitData?.rolls && typeof average === 'number')
        rolls.set(found.attack, { ...hitData.rolls, average })
      if (hitData?.hit)
        fromTeammates.set(
          found.attack,
          teammateTerms(hitData.hit, found.characterKey)
        )
      if (hitData && !memberData.has(found.characterKey))
        memberData.set(found.characterKey, hitData.target)
      if (++done % 6 === 0) await yieldTask()
    }
    // (the buffs' names: the sheets' translations, loaded first where the page has not yet)
    const timed = [
      ...new Map(
        [...data.keys()]
          .flatMap((a) => a.states ?? [])
          .map((st) => [`${st.owner}|${st.path.join('.')}|${st.value}`, st])
      ).values(),
    ]
    const constant = (buffs ?? []).filter(
      (b) => !b.inactive && b.value && b.ref.owner !== 'team'
    )
    const namespaces = new Set(['weaponNames_gen', 'artifactNames_gen'])
    if (teamData)
      for (const st of [
        ...timed,
        ...constant.map((b) => ({ ...b.ref, value: b.value })),
      ]) {
        const ref = { owner: st.owner as CharacterKey, path: [...st.path] }
        textNamespaces(describeTimed(ref, st.value, teamData).name, namespaces)
      }
    for (const ck of keys) namespaces.add(`char_${ck}_gen`)
    namespaces.add('charNames_gen')
    for (const terms of fromTeammates.values())
      for (const term of terms)
        textNamespaces(GetCalcDisplay(term).name, namespaces)
    await i18n.loadNamespaces([...namespaces]).catch(() => undefined)
    const tr: Translator = (key, values) =>
      i18n.t(key, { ...values, defaultValue: '' }) as string
    const names = new Map<string, string | undefined>()
    const buffName = (state: TimedState) => {
      const key = `${state.owner}|${state.path.join('.')}|${state.value}`
      if (!names.has(key))
        names.set(key, timedBuffName(state, teamData, name, tTeam, tr))
      return names.get(key)
    }
    const rows = hitRows({
      sim,
      countedFrom,
      name,
      damage: figures.damage,
      buffsOf: (hit) =>
        (figures.attackOf?.(hit)?.attack.states ?? []).flatMap(
          (state) => buffName(state) ?? []
        ),
      teammatesOf: (hit) => {
        const found = figures.attackOf?.(hit)
        return (found ? (fromTeammates.get(found.attack) ?? []) : []).map(
          (term) => {
            const display = GetCalcDisplay(term)
            const name = nodeText(display.name, tr).trim()
            return `${name}${sourceText(term.info.source, tr)} ${display.valueString}`
          }
        )
      },
      statsOf: (hit) => {
        const found = figures.attackOf?.(hit)
        const target = found && data.get(found.attack)
        return target ? readHitStats(target, hit) : undefined
      },
      rollsOf: (hit) => {
        const found = figures.attackOf?.(hit)
        return found && rolls.get(found.attack)
      },
    })
    const team = database.teams.get(teamId)
    const members = keys.map((ck) => {
      const target = memberData.get(ck)
      if (!target) return { name: name(ck) }
      const value = (node: { value: unknown }) => node.value
      const weapon = value(target.get(input.weapon.key)) as string
      const sets = allArtifactSetKeys
        .map((set) => [set, target.get(input.artSet[set]).value] as const)
        .filter(([, n]) => n >= 2)
        .map(
          ([set, n]) =>
            `${n >= 4 ? 4 : 2}× ${t(`artifactNames_gen:${set}`, set)}`
        )
      return {
        name: name(ck),
        build: [
          `Lv. ${target.get(input.lvl).value}`,
          `C${target.get(input.constellation).value}`,
          weapon &&
            `${t(`weaponNames_gen:${weapon}`, weapon)} R${target.get(input.weapon.refinement).value}`,
          ...sets,
        ]
          .filter(Boolean)
          .join(', '),
      }
    })
    const any = memberData.values().next().value as UIData | undefined
    const enemyLevel = any?.get(input.enemy.level).value
    const res = ELEMENTS.map(
      (el) =>
        [
          el,
          Math.round(
            (any ? any.get(ENEMY[`${el}_res_`] as NumNode).value : 0) * 100
          ),
        ] as const
    )
    const enemyRes = res.every(([, r]) => r === res[0][1])
      ? `${res[0][1]}% RES to every element`
      : `RES ${res.map(([el, r]) => `${el[0].toUpperCase()}${el.slice(1)} ${r}%`).join(', ')}`
    const { text, opener } = rotation()
    const now = new Date()
    const about: HitsAbout = {
      team: team?.name ?? t('teamOpt.hitsExport.untitled', 'Team'),
      source:
        builds === 'kqm'
          ? t(
              'teamOpt.hitsExport.kqmSource',
              'KQM theorycrafting, with the builds its result shows'
            )
          : builds === 'result'
            ? t(
                'teamOpt.hitsExport.resultSource',
                'Team optimize, with the builds of the result shown'
              )
            : t(
                'teamOpt.hitsExport.ownSource',
                'Team optimize, with the members’ own builds'
              ),
      members,
      rotation: text.trim(),
      ...(opener.trim() && { opener: opener.trim() }),
      ...(enemyLevel !== undefined && {
        enemy: `Lv. ${enemyLevel}, ${enemyRes}`,
      }),
      alwaysOn: constant.flatMap(
        (b) => buffName({ ...b.ref, value: b.value }) ?? []
      ),
      ...(note && { note }),
      exported: `${now.toISOString().slice(0, 16).replace('T', ' ')} UTC, ${globalThis.location?.host ?? ''}`,
    }
    // (the page's DPS: the counted play, averaged over its samples)
    if (measure) {
      const play = measuredPlay(measure.sim, measure.damage)
      if (play.rotations) {
        const all = measuredRange(
          play,
          { rotation: 0, through: 0 },
          { rotation: play.rotations - 1, through: 1 }
        )
        if (all.frames > 0)
          about.averaged = {
            dps: all.total / (all.frames / 60),
            plays: Math.max(1, measure.sim.samples?.length ?? 1),
          }
      }
    }
    const file = `${slug(about.team)}-hits-${now.toISOString().slice(0, 10)}`
    return { rows, about, file }
  }

  const run = async (
    use: (made: {
      rows: HitRow[]
      about: Parameters<typeof hitsMarkdown>[0]
      file: string
    }) => void | Promise<void>
  ) => {
    setAnchor(null)
    setBusy(true)
    try {
      await use(await prepare())
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Tooltip
        arrow
        title={
          busy
            ? t('teamOpt.hitsExport.busy', 'Preparing…')
            : copied
              ? t('teamOpt.hitsExport.copied', 'Copied')
              : label
        }
        open={copied || undefined}
      >
        <span>
          <ButtonBase
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={!!anchor}
            disabled={busy}
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{
              width: 26,
              minHeight: 26,
              '@media (pointer: coarse)': { width: 34, minHeight: 34 },
              flexShrink: 0,
              borderRadius: tokens.radius.control,
              color: anchor ? 'text.primary' : 'text.secondary',
              border: `1px solid ${tokens.hairlineStrong}`,
              ...quickSx,
              ...focusSx,
              '&:hover': { bgcolor: tokens.hover, color: 'text.primary' },
              '& svg': { fontSize: 16 },
            }}
          >
            {busy ? (
              <CircularProgress size={13} color="inherit" />
            ) : (
              <FileDownloadOutlinedIcon />
            )}
          </ButtonBase>
        </span>
      </Tooltip>
      <Menu
        open={!!anchor}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 280 } } }}
      >
        <MenuItem
          onClick={() =>
            run(({ rows, file }) =>
              save(`${file}.csv`, 'text/csv;charset=utf-8', hitsCsv(rows))
            )
          }
        >
          <ListItemIcon>
            <TableChartOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary={t('teamOpt.hitsExport.csv', 'Spreadsheet (CSV)')}
            secondary={t(
              'teamOpt.hitsExport.csvTip',
              'A row per hit, for Excel or Google Sheets'
            )}
          />
        </MenuItem>
        <MenuItem
          onClick={() =>
            run(({ rows, about, file }) =>
              save(
                `${file}.md`,
                'text/markdown;charset=utf-8',
                hitsMarkdown(about, rows, playRotations(sim, countedFrom))
              )
            )
          }
        >
          <ListItemIcon>
            <DescriptionOutlinedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary={t('teamOpt.hitsExport.markdown', 'Text report (Markdown)')}
            secondary={t(
              'teamOpt.hitsExport.markdownTip',
              'The setup, totals and every hit, to read or give to an AI'
            )}
          />
        </MenuItem>
        <MenuItem
          onClick={() =>
            run(async ({ rows, about }) => {
              await navigator.clipboard.writeText(
                hitsMarkdown(about, rows, playRotations(sim, countedFrom))
              )
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }
        >
          <ListItemIcon>
            <ContentCopyRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary={t('teamOpt.hitsExport.copy', 'Copy the text report')}
          />
        </MenuItem>
      </Menu>
    </>
  )
}
