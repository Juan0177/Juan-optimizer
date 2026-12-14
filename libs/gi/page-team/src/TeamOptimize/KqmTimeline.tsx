import type { KqmBuild } from '@genshin-optimizer/engine/optimizers/kqm'
import type {
  SimBuffOwner,
  SimGear,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  GEAR_KEYS,
  rotationAttacks,
  sampledAttacks,
} from '@genshin-optimizer/engine/sim'
import type {
  TeamDataOverrides,
  TeamOptMember,
} from '@genshin-optimizer/engine/team'
import {
  kqmBurstEvery,
  ownConditional,
  simulateWrittenAsync,
  teamBurstEvery,
  type WrittenRotation,
  writtenSeconds,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { TeamOptAttack, TeamOptKqm } from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import type { TeamData } from '@genshin-optimizer/gi/ui'
import OpenInFullIcon from '@mui/icons-material/OpenInFull'
import {
  alpha,
  Box,
  ButtonBase,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material'
import type { ReactNode } from 'react'
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { AttackEditor } from './AttackEditor'
import { AttackName } from './AttackName'
import type { TeamBuff } from './buffs'
import { buffsForAttacker } from './buffs'
import { siteDecimal } from './format'
import { HitsExportButton } from './HitsExport'
import type { TimelineMoment } from './RotationTimeline'
import { RotationTimeline } from './RotationTimeline'
import { STEADY_COUNTED, STEADY_REPEATS } from './RotationTiming'
import { conditionsKey, publishConditions } from './rotationConditionsStore'
import { enemyPrint, useMemberNames, useSimTeam } from './rotationReplay'
import {
  rotationIdOf,
  useAppliedRotation,
  useRotationSettings,
} from './rotationStore'
import { TimelineDetailDialog } from './TimelineDetailDialog'
import { useMomentFigures } from './TimelineFigures'
import type { AuraKey } from './timelineModel'
import {
  attackKey,
  aurasAt,
  rotationConditions,
  timelineTracks,
} from './timelineModel'
import { timelinePlay } from './timelinePlay'
import {
  focusSx,
  numSx,
  quickSx,
  SubsectionTitle,
  subsectionSx,
  tokens,
  type,
} from './ui'
import {
  energyShownSim,
  useEnergyShown,
  useEnergyTimeline,
} from './useEnergyTimeline'

/** No step of the written rotation is edited here (the timeline only shows it) */
const NONE: ReadonlySet<number> = new Set()
const noop = () => undefined
/** The talent an action is (E, tE, hE: the Skill; Q: the Burst; N4: Normal Attacks…), if one */
function talentOf(text: string) {
  const action = text.replace(/^[a-z]+(?=[A-Z])/, '')
  if (action.startsWith('E')) return 'skill'
  if (action.startsWith('Q')) return 'burst'
  if (action.startsWith('CA')) return 'charged'
  if (action.startsWith('N')) return 'normal'
  if (action.startsWith('P')) return 'plunging'
  return undefined
}
/**
 * The written rotation as these builds play it, under the results: the simple timeline (each
 * member's actions, swaps and the buffs that matter). KQM's: at its constellations with the shown
 * builds' weapons and sets, never the members' own; Team optimize's: the members' own, with the
 * result's weapons and sets (`gear`). A bar opens its attack: its damage and the buffs during it.
 */
export function KqmTimeline({
  teamId,
  members,
  teamData,
  kqm,
  kqmBuilds,
  gear,
  kqmBuffs,
  kqmAttacks,
  kqmDamage,
  overrides,
  onField,
  mainStatAssumptionLevel = 0,
  erNeed,
}: {
  teamId: string
  members: TeamOptMember[]
  teamData?: TeamData
  /** KQM theorycrafting's settings (absent: Team optimize's builds, the members' own) */
  kqm?: TeamOptKqm
  /** The builds shown: their weapon and set effects are played */
  kqmBuilds?: Partial<Record<CharacterKey, KqmBuild>>
  /** Team optimize: the result's weapons and sets, played instead of the members' own */
  gear?: Partial<Record<CharacterKey, SimGear>>
  kqmBuffs?: TeamBuff[]
  /**
   * The run's attacks as the page lists them (played: per rotation): a bar opens its attack among
   * these, as the rotation's member rows do
   */
  kqmAttacks?: Partial<Record<CharacterKey, TeamOptAttack[]>>
  /**
   * Each of those attacks' damage in the run (per member, in their order): an action's hits are
   * listed most damage first, and the window opens on that one
   */
  kqmDamage?: Partial<Record<CharacterKey, number[]>>
  /** The KQM builds shown (an attack's figures are read with them, never the members' own) */
  overrides?: TeamDataOverrides
  /** Who is on the field by default */
  onField?: CharacterKey
  mainStatAssumptionLevel?: number
  /** The shown KQM result's ER minimums: the Energy rows judge its builds against them */
  erNeed?: Partial<Record<CharacterKey, number>>
}) {
  const { t } = useTranslation('page_team')
  const database = useDatabase()
  const { gender } = useDBMeta()
  // (the tab's own rotation: the KQM tab's, or Team optimize's)
  const rotationId = rotationIdOf(teamId, kqm)
  const applied = useAppliedRotation(rotationId)
  const { opener, timing, frameData } = useRotationSettings(rotationId)
  const simTeam = useSimTeam(members, kqm, kqmBuilds)
  // (a Burst every 2nd rotation, as the run plays it: the KQM tab's, or Team optimize's)
  const tabTeamOpt = useTeam(teamId)?.teamOpt
  const burstEveryKey = JSON.stringify(
    (kqm ? kqmBurstEvery(kqm) : teamBurstEvery(tabTeamOpt)) ?? null
  )
  const burstEvery = useMemo(
    () =>
      (JSON.parse(burstEveryKey) ?? undefined) as
        | Partial<Record<CharacterKey, number>>
        | undefined,
    [burstEveryKey]
  )
  const prevTeam = useRef<{ sig: string; value: typeof simTeam }>()
  const team = useMemo(() => {
    const next = gear
      ? { ...simTeam, gear: { ...simTeam.gear, ...gear } }
      : simTeam
    const sig = JSON.stringify(next)
    if (prevTeam.current?.sig === sig) return prevTeam.current.value
    prevTeam.current = { sig, value: next }
    return next
  }, [simTeam, gear])
  const names = useMemberNames(members)
  const isKqm = !!kqm
  const rosterKey = members
    .map((m) => `${m.characterKey}:${m.teamCharId}`)
    .join(',')
  const memberKeys = useMemo(
    () =>
      rosterKey
        ? (rosterKey
            .split(',')
            .map((entry) => entry.split(':')[0]) as CharacterKey[])
        : [],
    [rosterKey]
  )
  const membersRef = useRef(members)
  membersRef.current = members
  // Only the team/member conditionals that `ownConditional` reads affect the played timeline
  // (not build swaps from Save/Equip, which leave the result's `gear` and conditionals untouched).
  const teamConditional = database.teams.get(teamId)?.conditional
  const condsSig = useMemo(
    () =>
      JSON.stringify([
        teamConditional,
        members.map((m) => database.teamChars.get(m.teamCharId)?.conditional),
      ]),
    [teamConditional, members, database]
  )
  // Match `writtenKqmReplay`'s baseline conditionals when KQM overrides are given, so hits with a
  // timed buff off (e.g. TTDS on cooldown) carry the same `limits` as `kqmAttacks`.
  const current = useMemo(() => {
    if (!isKqm || !overrides) return undefined
    return (owner: SimBuffOwner, path: string[]) => {
      if (owner === 'team') {
        const switches = overrides.teamConditional as
          | Record<string, Record<string, string>>
          | undefined
        return switches
          ? switches[path[0]]?.[path[1]] || undefined
          : ownConditional(database, teamId, membersRef.current, owner, path)
      }
      const kqmSwitch =
        overrides.conditionalOverrides?.[owner]?.[path[0]]?.[path[1]]
      if (kqmSwitch !== undefined) return kqmSwitch || undefined
      if (
        overrides.ownKit !== false &&
        !(overrides.ownBuild === false && GEAR_KEYS.has(path[0]))
      ) {
        const own = ownConditional(
          database,
          teamId,
          membersRef.current,
          owner,
          path
        )
        if (own !== undefined) return own
      }
      return (
        overrides.extraConditionals?.[owner] as
          | Record<string, Record<string, string>>
          | undefined
      )?.[path[0]]?.[path[1]]
    }
  }, [isKqm, overrides, database, teamId, rosterKey, condsSig])
  const simInputsRef = useRef({ team, names, timing, frameData, burstEvery })
  simInputsRef.current = { team, names, timing, frameData, burstEvery }
  // (the tab's enemy as the replay plays on it: freezing, innate aura, members' HP at the start)
  const enemy = enemyPrint(useTeam(teamId), isKqm)
  const simKey = useMemo(
    () =>
      applied.trim()
        ? JSON.stringify([
            isKqm,
            applied,
            opener,
            timing,
            frameData,
            team,
            burstEvery,
            names,
            rosterKey,
            condsSig,
            teamId,
            gender,
            enemy,
          ])
        : '',
    [
      isKqm,
      applied,
      opener,
      timing,
      frameData,
      team,
      burstEvery,
      names,
      rosterKey,
      condsSig,
      teamId,
      gender,
      enemy,
    ]
  )
  // (a heavy team's sampled play can take seconds: yield between samples so clicks and saves paint
  // first, and never re-run when only unrelated loadout state changes)
  const [played, setPlayed] = useState<{
    result: WrittenRotation | undefined
    gear: typeof team.gear
  }>()
  useEffect(() => {
    if (!simKey) {
      setPlayed(undefined)
      return undefined
    }
    let cancelled = false
    const timer = setTimeout(() => {
      if (cancelled) return
      const {
        team: activeTeam,
        names: activeNames,
        timing: activeTiming,
        frameData: activeFrameData,
        burstEvery: activeBurstEvery,
      } = simInputsRef.current
      void simulateWrittenAsync(
        timelinePlay({
          kqm: isKqm,
          text: applied,
          opener,
          timing: activeTiming,
          frameData: activeFrameData,
          team: activeTeam,
          names: activeNames,
          members: membersRef.current,
          database,
          teamId,
          gender,
          current,
          overrides,
          // (a Burst every 2nd rotation, as the run plays it)
          ...(activeBurstEvery && { burstEvery: activeBurstEvery }),
        }),
        () => cancelled
      )
        .then((next) => {
          if (!cancelled)
            startTransition(() =>
              setPlayed({ result: next, gear: activeTeam.gear })
            )
        })
        .catch(() => {
          if (!cancelled) setPlayed(undefined)
        })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [
    simKey,
    isKqm,
    applied,
    opener,
    database,
    teamId,
    gender,
    current,
    overrides,
  ])
  const result = played?.result
  const heldGear = played?.gear ?? team.gear
  // with the ER calculator's timed method, Energy shown: the same play from the start at each of
  // these builds' ER, its Bursts waiting for their Energy (all of it shown, as the writer does)
  const [energyOn, setEnergyOn] = useEnergyShown()
  // biome-ignore lint/correctness/useExhaustiveDependencies: `simKey` stands for the play's inputs
  const energyArgs = useMemo(() => {
    if (!simKey) return undefined
    const { team, names, timing, frameData, burstEvery } = simInputsRef.current
    return timelinePlay({
      kqm: isKqm,
      text: applied,
      opener,
      timing,
      frameData,
      team,
      names,
      members: membersRef.current,
      database,
      teamId,
      gender,
      current,
      overrides,
      ...(burstEvery && { burstEvery }),
    })
  }, [
    simKey,
    isKqm,
    applied,
    opener,
    database,
    teamId,
    gender,
    current,
    overrides,
  ])
  // Steady DPS: every rotation played (the opener before them) and the counted ones marked, as the
  // writer shows them; a single sample, never counted
  const repeating = !!result?.counted && result.fromStart === undefined
  const [whole, setWhole] = useState<WrittenRotation>()
  useEffect(() => {
    if (!repeating || !energyArgs) {
      setWhole(undefined)
      return undefined
    }
    let cancelled = false
    void simulateWrittenAsync(
      {
        ...energyArgs,
        repeats: STEADY_REPEATS,
        keep: 'play',
        samples: 1,
        timelineOnly: true,
      },
      () => cancelled
    )
      .then((next) => {
        if (!cancelled) startTransition(() => setWhole(next))
      })
      .catch(() => {
        if (!cancelled) setWhole(undefined)
      })
    return () => {
      cancelled = true
    }
  }, [repeating, energyArgs])
  const wholeSim = repeating ? whole?.sim : undefined
  const {
    energy,
    available: energyAvailable,
    untimed: energyUntimed,
  } = useEnergyTimeline(teamId, result ? energyArgs : undefined, {
    primed: !!result,
    kqm,
    overrides,
    shown: energyOn,
    need: erNeed,
  })
  const energySim = useMemo(
    () => energyShownSim(energy, repeating, true),
    [energy, repeating]
  )
  const energyToggle = useMemo(
    () =>
      energyAvailable
        ? { on: energyOn, onChange: setEnergyOn, untimed: energyUntimed }
        : undefined,
    [energyAvailable, energyOn, setEnergyOn, energyUntimed]
  )
  // each hit of a play, its attack (its first sample): the run's play's, and the one shown's
  const mapping = useMemo(
    () =>
      result?.sim
        ? hitAttacksOf(result.sim, result.own, result.explicitGear)
        : undefined,
    [result]
  )
  const shownSim = energySim ?? wholeSim ?? result?.sim
  const shownMapping = useMemo(() => {
    const sim = energySim ?? wholeSim
    return sim && result
      ? hitAttacksOf(sim, result.own, result.explicitGear)
      : mapping
  }, [energySim, wholeSim, result, mapping])
  // the attack a bar opened: among the run's, the one it is (else the first of its talent)
  // the action a bar opened: its hits' attacks (among the run's, else the play's own), one shown
  type Part = {
    attack: TeamOptAttack
    moment: { seconds: number; auras: AuraKey[] }
  }
  const [opened, setOpened] = useState<{
    characterKey: CharacterKey
    parts: Part[]
    index: number
    /** Opened at a hit's mark: the window steps through the member's hits from it */
    hit?: SimHit
  }>()
  const openAction = ({
    characterKey,
    start,
    text,
  }: {
    characterKey: CharacterKey
    start: number
    frames: number
    text: string
  }) => {
    const sim = shownSim
    if (!sim || !shownMapping) return
    // its hits: the member's from the action's start until its next action (damage lands after
    // the action itself: projectiles, pulses, a summon's hits); of its own talent when it has any
    // (Mitya's Gradient Detonation: its ATK hit and its Stellar-Conduct one)
    const nextStart = Math.min(
      sim.start + sim.frames,
      ...sim.actions
        .filter((x) => x.characterKey === characterKey && x.start > start)
        .map((x) => x.start)
    )
    const all = sim.hits.filter(
      (h) =>
        h.characterKey === characterKey &&
        h.t >= start &&
        h.t < nextStart &&
        shownMapping.hitAttacks.has(h)
    )
    const talent = talentOf(text)
    // (its own talent's hits until that talent's next use: Mitya's Burst hit lands after his next
    // action has started)
    const nextOwn = Math.min(
      sim.start + sim.frames,
      ...sim.actions
        .filter(
          (x) =>
            x.characterKey === characterKey &&
            x.start > start &&
            talentOf(x.text) === talent
        )
        .map((x) => x.start)
    )
    const own = talent
      ? sim.hits.filter(
          (h) =>
            h.characterKey === characterKey &&
            h.t >= start &&
            h.t < nextOwn &&
            (h.talent ?? h.path[0]) === talent &&
            shownMapping.hitAttacks.has(h)
        )
      : []
    const hits = own.length ? own : all
    const listed = kqmAttacks?.[characterKey] ?? []
    const parts: Part[] = []
    for (const hit of hits) {
      const part = partOf(hit, true)
      // (one part an attack: at its first hit here)
      if (part && !parts.some((p) => p.attack === part.attack)) parts.push(part)
    }
    // most damage in the rotation first (Mitya's Gradient Detonation: its Stellar-Conduct hit
    // before its ATK one); the play's order otherwise
    const damage = (part: Part) => {
      const i = listed.indexOf(part.attack)
      return i < 0 ? 0 : (kqmDamage?.[characterKey]?.[i] ?? 0)
    }
    parts.sort((a, b) => damage(b) - damage(a))
    // (a swap, an entry or a buff with no hit of its own: nothing to open)
    if (parts.length) setOpened({ characterKey, parts, index: 0 })
  }
  /**
   * A hit's attack: the run's same one, else the play's own (`loose`: else the run's first of the
   * same name, as a bar's window lists the run's attacks)
   */
  const partOf = (hit: SimHit, loose = false): Part | undefined => {
    const sim = shownSim
    const at = shownMapping?.hitAttacks.get(hit)
    const mine = at && shownMapping?.attacks[at.characterKey]?.[at.index]
    if (!sim || !at || !mine) return undefined
    const samePath = (kqmAttacks?.[at.characterKey] ?? []).filter(
      (x) => JSON.stringify(x.path) === JSON.stringify(mine.path)
    )
    return {
      attack:
        samePath.find(
          (x) => attackKey(x, heldGear) === attackKey(mine, heldGear)
        ) ??
        (loose ? samePath[0] : undefined) ??
        mine,
      moment: {
        seconds: (hit.t - sim.start) / 60,
        auras: aurasAt(sim, hit.t),
      },
    }
  }
  // Match each distinct timeline attack once, with the same first-match rule
  // as the attack list. Every hit of that attack uses its per-hit damage.
  const hitDamageOf = useMemo(() => {
    if (!kqmDamage) return undefined
    return (of: NonNullable<typeof mapping>) => {
      const damage = new Map<CharacterKey, (number | undefined)[]>()
      for (const [ck, attacks] of Object.entries(of.attacks) as [
        CharacterKey,
        TeamOptAttack[],
      ][]) {
        const exact = new Map<string, number>()
        const withoutGear = new Map<string, number>()
        const byPath = new Map<string, { sum: number; hits: number }>()
        const listed = kqmAttacks?.[ck] ?? []
        for (const [i, attack] of listed.entries()) {
          const full = attackKey(attack, heldGear)
          const loose = attackKey(attack, heldGear, true)
          if (!exact.has(full)) exact.set(full, i)
          if (!withoutGear.has(loose)) withoutGear.set(loose, i)
          const total = kqmDamage[ck]?.[i]
          if (total === undefined) continue
          const path = JSON.stringify(attack.path)
          const sums = byPath.get(path) ?? { sum: 0, hits: 0 }
          sums.sum += total
          sums.hits += attack.hits || 1
          byPath.set(path, sums)
        }
        damage.set(
          ck,
          attacks.map((attack) => {
            const i =
              exact.get(attackKey(attack, heldGear)) ??
              withoutGear.get(attackKey(attack, heldGear, true))
            if (i === undefined) {
              // (a state the run sampled apart from this play, e.g. Furina's Fanfare: the run's
              // average hit of that attack)
              const sums = byPath.get(JSON.stringify(attack.path))
              return sums?.hits ? sums.sum / sums.hits : undefined
            }
            const total = kqmDamage[ck]?.[i]
            return total === undefined
              ? undefined
              : total / (listed[i].hits || 1)
          })
        )
      }
      // (an attack counts its hits by weight: a hit's damage is its weight's)
      return (hit: SimHit) => {
        const at = of.hitAttacks.get(hit)
        const perHit = at && damage.get(at.characterKey)?.[at.index]
        return perHit === undefined ? undefined : perHit * (hit.weight ?? 1)
      }
    }
  }, [kqmAttacks, kqmDamage, heldGear])
  const hitDamage = useMemo(
    () => mapping && hitDamageOf?.(mapping),
    [mapping, hitDamageOf]
  )
  // (the shown play's: the timeline's marks as tall as their damage)
  const shownHitDamage = useMemo(
    () => shownMapping && hitDamageOf?.(shownMapping),
    [shownMapping, hitDamageOf]
  )
  // the play the result counts, every sample's hits with their damage: what the readout's DPS
  // figures measure
  const measure = useMemo(() => {
    const counted = result?.counted?.sim
    const damage =
      counted &&
      hitDamageOf?.(sampledAttacks(counted, result.own, result.explicitGear))
    return counted && damage ? { sim: counted, damage } : undefined
  }, [result, hitDamageOf])
  // (the rotation's Cryo Resonance and Polestar Field, for Damage share beside it)
  const conditions = useMemo(
    () =>
      result?.sim
        ? rotationConditions(
            result.sim,
            timelineTracks(result.sim),
            memberKeys,
            hitDamage
          )
        : undefined,
    [result, memberKeys, hitDamage]
  )
  const shownKey = conditionsKey(teamId, isKqm ? 'kqm' : 'team')
  useEffect(() => {
    publishConditions(shownKey, conditions)
    return () => publishConditions(shownKey, undefined)
  }, [shownKey, conditions])
  // a hit's mark clicked (an off-field member's too, which has no bar): its attack, as it landed
  const openHit = (hit: SimHit) => {
    const part = partOf(hit)
    if (part)
      setOpened({
        characterKey: hit.characterKey,
        parts: [part],
        index: 0,
        hit,
      })
  }
  // (the opened member's hits in play order, for stepping through them)
  const openedHit = opened?.hit
  const memberHits =
    openedHit && shownSim && shownMapping
      ? shownSim.hits
          .filter(
            (h) =>
              h.characterKey === openedHit.characterKey &&
              shownMapping.hitAttacks.has(h)
          )
          .sort((a, b) => a.t - b.t)
      : []
  const openedIndex = openedHit ? memberHits.indexOf(openedHit) : -1
  // the members' stats at the moment shown and what each buff up then gives, with these builds
  const [moment, setMoment] = useState<TimelineMoment>()
  const [detailOpen, setDetailOpen] = useState(false)
  const { stats, effects } = useMomentFigures(teamId, moment, {
    enabled: !!overrides,
    teamData,
    overrides,
    mainStatAssumptionLevel,
  })
  // every hit of the play shown, to download: its attack and damage as the timeline has them
  const exportSim = shownSim
  const exportCounted =
    repeating && (energySim || wholeSim)
      ? STEADY_REPEATS - STEADY_COUNTED
      : undefined
  const exportRotation = useCallback(
    () => ({ text: applied, opener }),
    [applied, opener]
  )
  const hitsExport = useMemo(() => {
    if (!exportSim || !shownMapping) return undefined
    const { attacks, hitAttacks } = shownMapping
    const attackOf = (hit: SimHit) => {
      const at = hitAttacks.get(hit)
      const attack = at && attacks[at.characterKey]?.[at.index]
      return at && attack ? { ...at, attack } : undefined
    }
    return (
      <HitsExportButton
        teamId={teamId}
        sim={exportSim}
        countedFrom={exportCounted}
        figures={{ attackOf, damage: shownHitDamage }}
        teamData={teamData}
        buffs={kqmBuffs}
        overrides={overrides}
        builds={isKqm ? 'kqm' : 'result'}
        onField={onField}
        mainStatAssumptionLevel={mainStatAssumptionLevel}
        rotation={exportRotation}
        measure={measure}
        note={
          energySim
            ? t(
                'teamOpt.hitsExport.energyNote',
                'Energy is shown: each Burst waits for its Energy (the timed ER calculator), so a rotation can take longer than written.'
              )
            : undefined
        }
      />
    )
  }, [
    exportSim,
    shownMapping,
    exportCounted,
    shownHitDamage,
    teamId,
    teamData,
    kqmBuffs,
    overrides,
    isKqm,
    onField,
    mainStatAssumptionLevel,
    exportRotation,
    measure,
    energySim,
    t,
  ])
  if (!result?.sim) return null
  // (one written rotation's length, as the writer shows it)
  const length =
    writtenSeconds(result as NonNullable<typeof result>) ??
    result.sim.frames / 60
  const shownRotation = wholeSim && whole ? whole.rotation : result.rotation
  const countedFrom =
    repeating && (energySim || wholeSim)
      ? STEADY_REPEATS - STEADY_COUNTED
      : undefined
  return (
    <Box component="section" sx={{ ...subsectionSx, minWidth: 0 }}>
      <SubsectionTitle
        dense
        actions={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Typography
              component="span"
              sx={{ ...type.label, ...numSx, display: 'inline-flex', gap: 0.5 }}
            >
              {t('teamOpt.kqm.rotationLength', 'Rotation')}
              <Box
                component="span"
                sx={{ color: 'text.primary', fontWeight: 650 }}
              >
                {siteDecimal(length)} s
              </Box>
            </Typography>
            <Tooltip
              arrow
              title={t(
                'teamOpt.timeline.detailedTip',
                'The enemy’s auras, every stack, resource and buff over time, each member’s stats at any moment, and the damage as it adds up.'
              )}
            >
              <IconButton
                size="small"
                onClick={() => setDetailOpen(true)}
                aria-label={t(
                  'teamOpt.timeline.openDetail',
                  'Detailed timeline'
                )}
                sx={{ color: 'text.secondary', ...quickSx, ...focusSx }}
              >
                <OpenInFullIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </Tooltip>
          </Box>
        }
        info={
          kqm
            ? t(
                'teamOpt.kqm.timelineTip',
                'The written rotation as these builds play it: each member’s actions and swaps, at the KQM constellations with these weapons and artifact sets. Pick an attack to see its damage and the buffs during it.'
              )
            : t(
                'teamOpt.result.timelineTip',
                'The written rotation as these builds play it: each member’s actions and swaps, with these weapons and artifact sets. Pick an attack to see its damage and the buffs during it.'
              )
        }
      >
        {t('teamOpt.kqm.timeline', 'Rotation timeline')}
      </SubsectionTitle>
      <RotationTimeline
        members={members.map((m) => m.characterKey)}
        rotation={shownRotation}
        sim={shownSim ?? result.sim}
        countedFrom={countedFrom}
        energy={energySim ? energy : undefined}
        energyToggle={energyToggle}
        edited={NONE}
        onSelect={noop}
        onAction={openAction}
        onHit={openHit}
        teamData={teamData}
        buffs={kqmBuffs}
        damage={shownHitDamage}
        measure={measure}
        actions={hitsExport}
      />
      <TimelineDetailDialog
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        seconds={length}
        text={applied}
      >
        <RotationTimeline
          members={members.map((m) => m.characterKey)}
          rotation={shownRotation}
          sim={shownSim ?? result.sim}
          countedFrom={countedFrom}
          energy={energySim ? energy : undefined}
          energyToggle={energyToggle}
          edited={NONE}
          onSelect={noop}
          onAction={openAction}
          onHit={openHit}
          teamData={teamData}
          buffs={kqmBuffs}
          damage={shownHitDamage}
          measure={measure}
          actions={hitsExport}
          detail
          stats={stats}
          effects={effects}
          onMoment={overrides ? setMoment : undefined}
        />
      </TimelineDetailDialog>
      {/* the attack a bar opened: its damage and the buffs during it, as the KQM builds have them */}
      {opened && (
        <AttackEditor
          key={opened.index}
          open
          readOnly
          overrides={overrides}
          onClose={() => setOpened(undefined)}
          teamId={teamId}
          characterKey={opened.characterKey}
          data={teamData?.[opened.characterKey]?.target}
          attack={opened.parts[opened.index].attack}
          moment={opened.parts[opened.index].moment}
          stepper={
            openedIndex < 0
              ? undefined
              : {
                  index: openedIndex,
                  total: memberHits.length,
                  onPrev:
                    openedIndex > 0
                      ? () => openHit(memberHits[openedIndex - 1])
                      : undefined,
                  onNext:
                    openedIndex < memberHits.length - 1
                      ? () => openHit(memberHits[openedIndex + 1])
                      : undefined,
                }
          }
          switcher={
            opened.parts.length > 1 &&
            opened.parts.map((part, i) => (
              <PartTab
                key={part.attack.path.join('.')}
                selected={i === opened.index}
                onClick={() => setOpened({ ...opened, index: i })}
              >
                <AttackName
                  data={teamData?.[opened.characterKey]?.target}
                  path={part.attack.path}
                  oneLine
                />
              </PartTab>
            ))
          }
          buffs={buffsForAttacker(kqmBuffs ?? [], opened.characterKey)}
          mainStatAssumptionLevel={mainStatAssumptionLevel}
          members={members}
          onField={onField ?? opened.characterKey}
          onChange={noop}
          onDuplicate={noop}
          onRemove={noop}
        />
      )}
    </Box>
  )
}

/** Each hit of a play (its first sample), its attack among the play's own */
function hitAttacksOf(
  sim: SimulationResult,
  own: WrittenRotation['own'],
  explicitGear = false
) {
  const hitAttacks = new Map<
    SimHit,
    { characterKey: CharacterKey; index: number }
  >()
  const attacks = rotationAttacks(
    { ...sim, samples: undefined },
    own,
    [],
    hitAttacks,
    explicitGear
  )
  return { attacks, hitAttacks }
}

/** One of an action's hits, in its window's switcher */
function PartTab({
  selected,
  onClick,
  children,
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <ButtonBase
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      sx={(theme) => ({
        minWidth: 0,
        maxWidth: '100%',
        px: 1.25,
        py: 0.5,
        borderRadius: 1,
        border: `1px solid ${selected ? alpha(tokens.gold, 0.55) : theme.palette.divider}`,
        bgcolor: selected ? alpha(tokens.gold, 0.1) : 'transparent',
        opacity: selected ? 1 : 0.8,
        transition: 'background-color .12s, border-color .12s, opacity .12s',
        '&:hover': {
          opacity: 1,
          bgcolor: alpha(theme.palette.text.primary, 0.05),
        },
        ...focusSx,
      })}
    >
      {children}
    </ButtonBase>
  )
}
