import {
  useDataManagerEntries,
  useDataManagerValues,
} from '@genshin-optimizer/common/database-ui'
import { InfoTooltipInline } from '@genshin-optimizer/common/ui'
import type { RotationEnergy } from '@genshin-optimizer/engine/energy'
import {
  automaticEnergyCalculator,
  isCalcEnergyWeapon,
  isFavonius,
  syncEnergyCalculator,
  withRotationEnergy,
  withRotationInputs,
} from '@genshin-optimizer/engine/energy'
import { startsWithoutEnergy } from '@genshin-optimizer/engine/fight'
import { previewFavoniusCrit } from '@genshin-optimizer/engine/optimizers/team'
import type { TeamOptMember } from '@genshin-optimizer/engine/team'
import {
  canWield,
  isWeaponExcludedFor,
  teamCalculatorEnergy,
  teamCalculatorTargets,
  teamEnergyAuto,
  teamOptCurrentWeapons,
  teamOptExtraBuffs,
  teamOptWeaponCandidates,
} from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  StatFilters,
  TeamOpt,
  TeamOptEnergyCalculator,
} from '@genshin-optimizer/gi/db'
import { useDatabase, useDBMeta, useTeam } from '@genshin-optimizer/gi/db-ui'
import { giCtaSx } from '@genshin-optimizer/gi/theme'
import CloseIcon from '@mui/icons-material/Close'
import { Box, Button, Drawer, IconButton, Typography } from '@mui/material'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { handSetCadences } from './draftEnergy'
import type { EnergyGear } from './energyEstimate'
import { energyEstimate } from './energyEstimate'
import type { EnergyFight } from './KqmEnergyCalculator'
import { calculatorDrawerZ, KqmEnergyCalculator } from './KqmEnergyCalculator'
import {
  teamRotationEnergyAsync,
  useMemberNames,
  useSimTeam,
} from './rotationReplay'
import { useAppliedRotation, useRotationSettings } from './rotationStore'
import { settingsJson } from './settingsJson'
import { focusSx, hairline, quickSx, tokens, type } from './ui'
import type { TeamOptUpdate } from './useTeamOpt'

const ER_PATH = JSON.stringify(['basic', 'enerRech_'])
/** The last play of each team's written rotation for its ER inputs (by its play key) */
const playedEnergy = new WeakMap<
  ReturnType<typeof useDatabase>,
  Map<string, WorkedEnergy>
>()

/**
 * A play of the written rotation for its ER inputs (`teamRotationEnergyAsync`): its length (s),
 * and the length with Sacrificial Skill resets when they change it (the play has none)
 */
interface WorkedEnergy {
  for: string
  energy?: RotationEnergy
  rotationTime?: number
  sacrificialRotationTime?: number
}

/** How a ticked energy weapon changes a member's Min ER (shown under Min ER in RunDialog) */
export interface MemberErHint {
  /** Lower ER reached when a ticked energy/Favonius weapon is held */
  lower?: {
    target: number
    diff: number
    weaponKey: WeaponKey
    holder?: CharacterKey
  }
  /** Higher ER needed if a currently-held energy/Favonius weapon is swapped out */
  higher?: {
    target: number
    weaponKey: WeaponKey
    holder: CharacterKey
  }
}

/** A member's Optimize settings with its minimum Energy Recharge set (undefined: none) */
export function setOptConfigEr(
  database: ArtCharDatabase,
  optConfigId: string,
  value: number | undefined
) {
  const statFilters: StatFilters =
    database.optConfigs.get(optConfigId)?.statFilters ?? {}
  const others = (statFilters[ER_PATH] ?? []).filter(
    (f, i, all) => f.disabled || all.findIndex((x) => !x.disabled) !== i
  )
  const next = { ...statFilters }
  if (value === undefined) {
    if (others.length) next[ER_PATH] = others
    else delete next[ER_PATH]
  } else next[ER_PATH] = [{ value, disabled: false }, ...others]
  database.optConfigs.set(optConfigId, { statFilters: next })
}

/**
 * Automatic ER's inputs worked out from the written rotation, and the calculator applied by itself
 * when they change. Its Burst cadence is what the rotation's attacks, preview and runs play, so it
 * runs on the page too (`TeamEnergySync`), not only in the run window.
 */
function useTeamEnergyAuto(
  teamId: string,
  members: TeamOptMember[],
  teamOpt: TeamOpt,
  setTeamOpt: (update: TeamOptUpdate) => void
) {
  const database = useDatabase()
  const { gender } = useDBMeta()
  const zeroEnergy = startsWithoutEnergy(useTeam(teamId))
  const keys = useMemo(() => members.map((m) => m.characterKey), [members])
  const own = useSimTeam(members)

  // the written rotation's inputs, worked out after the page shows (it is a full replay)
  const text = useAppliedRotation(teamId)
  const { opener, timing, frameData } = useRotationSettings(teamId)
  const names = useMemberNames(members)
  const written = text.trim()
    ? `${text.trim()}|${JSON.stringify([opener, timing, frameData])}`
    : ''
  // (the Burst cadences set by hand on their chips, not the saved measured ones: the play measures
  // the rest from the rotation, `measuredEnergy`)
  const handSet = handSetCadences(teamOpt.energyCalculator)
  const playKey = `${written}|${JSON.stringify([own.constellations, own.gear, zeroEnergy, handSet])}`
  const [worked, setWorked] = useState<WorkedEnergy>()
  const latest = useRef({ own, names, members, teamOpt })
  latest.current = { own, names, members, teamOpt }
  useEffect(() => {
    if (!written) {
      setWorked(undefined)
      return
    }
    // (played before with the same inputs: that play at once)
    const seen = playedEnergy.get(database)?.get(teamId)
    if (seen?.for === playKey) {
      setWorked(seen)
      return
    }
    let cancelled = false
    const id = setTimeout(() => {
      void teamRotationEnergyAsync(
        {
          database,
          teamId,
          members: latest.current.members,
          gender,
          names: latest.current.names,
          team: latest.current.own,
          fixed: handSetCadences(latest.current.teamOpt.energyCalculator),
        },
        () => cancelled
      )
        .catch(() => undefined)
        .then((result) => {
          if (cancelled) return
          const next = {
            for: playKey,
            energy: result?.energy,
            rotationTime: result?.rotationTime,
            sacrificialRotationTime: result?.sacrificialRotationTime,
          }
          const byTeam = playedEnergy.get(database) ?? new Map()
          playedEnergy.set(database, byTeam)
          byTeam.set(teamId, next)
          setWorked(next)
        })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [database, teamId, gender, written, playKey])
  const ready = !!written && worked?.for === playKey && !!worked.energy
  const updating =
    teamOpt.energySource !== 'manual' && !!written && worked?.for !== playKey
  const energy = ready ? worked?.energy : undefined
  const playedTime = ready ? worked?.rotationTime : undefined
  const sacrificialRotationTime = ready
    ? worked?.sacrificialRotationTime
    : undefined

  // The Favonius hits' CRIT chances for the members' builds as they are, after the play
  const arts = useDataManagerValues(database.arts)
  const weapons = useDataManagerValues(database.weapons)
  const gearVersion = useMemo(() => ({ arts, weapons }), [arts, weapons])
  const timeline = energy?.timeline
  const critInputs = JSON.stringify([
    members.map((m) => [m.characterKey, m.weaponId, m.artifactIds, m.isTc]),
    teamOpt.assumeMaxMain,
    teamOpt.bonusStats,
  ])
  const [crit, setCrit] = useState<{
    for: unknown[]
    chances?: Record<string, number>
  }>()
  const critFor = [timeline, gearVersion, critInputs]
  const critReady = !!crit && crit.for.every((value, i) => value === critFor[i])
  useEffect(() => {
    if (!timeline) return undefined
    let cancelled = false
    const id = setTimeout(() => {
      const { members: now, teamOpt: settings } = latest.current
      void previewFavoniusCrit(
        database,
        teamId,
        gender,
        { timeline },
        {
          mainStatAssumptionLevel: settings.assumeMaxMain ? 20 : 0,
          ...teamOptExtraBuffs(
            settings,
            now.map((m) => m.characterKey)
          ),
        },
        () => cancelled
      )
        .catch(() => undefined)
        .then((chances) => {
          if (!cancelled)
            setCrit({ for: [timeline, gearVersion, critInputs], chances })
        })
    }, 0)
    return () => {
      cancelled = true
      clearTimeout(id)
    }
  }, [database, teamId, gender, timeline, gearVersion, critInputs])
  const favoniusCrit = critReady ? crit?.chances : undefined

  // Automatic ER's calculator: from the rotation alone (only the fight's settings and what is set
  // by hand on the page kept)
  const automaticOf = useCallback(
    (saved: TeamOptEnergyCalculator | undefined) => {
      const settings = automaticEnergyCalculator(
        keys,
        saved,
        playedTime || (teamOpt.rotationTime ?? 20),
        teamOpt.onField ?? keys[0],
        own.constellations,
        energy
      )
      return favoniusCrit ? { ...settings, favoniusCrit } : settings
    },
    [
      keys,
      playedTime,
      teamOpt.rotationTime,
      teamOpt.onField,
      own.constellations,
      energy,
      favoniusCrit,
    ]
  )
  const automatic = useMemo(
    () => automaticOf(teamOpt.energyCalculator),
    [automaticOf, teamOpt.energyCalculator]
  )
  // Manual ER's calculator: the inputs changed by hand kept, the rotation's filling in the rest
  const calculatorOf = useCallback(
    (saved: TeamOptEnergyCalculator | undefined) => {
      const settings = syncEnergyCalculator(
        keys,
        saved,
        teamOpt.rotationTime ?? 20,
        teamOpt.onField ?? keys[0],
        own.constellations
      )
      if (!zeroEnergy || !written) delete settings.opening
      if (!written) delete settings.timeline
      else if (!zeroEnergy && settings.timeline?.opening)
        settings.timeline = { rotation: settings.timeline.rotation }
      return {
        ...withRotationEnergy(settings, keys, energy),
        rotationTime: playedTime || (teamOpt.rotationTime ?? 20),
        ...(favoniusCrit && { favoniusCrit }),
      }
    },
    [
      keys,
      teamOpt.rotationTime,
      teamOpt.onField,
      own,
      energy,
      playedTime,
      zeroEnergy,
      written,
      favoniusCrit,
    ]
  )

  // Automatic ER follows the rotation and the members: it applies by itself once a rotation is
  // written, for a team that never chose (Manual, chosen, stays Manual)
  const lastWritten = useRef<string>()
  useEffect(() => {
    const source = teamOpt.energySource
    if (source === 'manual') return
    // (not before the rotation's energy is worked out: the typed rotation time would be saved, then
    // the played one, on every visit; nor before its Favonius CRIT chances)
    if (updating || (timeline && !critReady)) return
    const newRotation = ready && teamOpt.energyRotation !== written
    if (source !== 'calculator' && !(ready && !source)) return
    const applied = teamOpt.energyCalculator
    const energyCalculator = automatic
    const json = settingsJson(energyCalculator)
    if (
      source === 'calculator' &&
      !newRotation &&
      json === settingsJson(applied)
    )
      return
    // (written once per change: if the saved settings come back different, the same inputs are
    // not written again, or it would loop)
    const key = `${json}|${ready ? written : ''}`
    // A rapid switch back to Auto can yield the previous result after the pin invalidated it.
    if (key === lastWritten.current && !newRotation) return
    lastWritten.current = key
    setTeamOpt((o) => {
      o.energySource = 'calculator'
      o.energyCalculator = energyCalculator
      if (ready) o.energyRotation = written
    })
  }, [
    teamOpt,
    ready,
    updating,
    written,
    automatic,
    setTeamOpt,
    timeline,
    critReady,
  ])

  return {
    keys,
    own,
    zeroEnergy,
    written,
    ready,
    updating,
    automatic,
    automaticOf,
    calculatorOf,
    sacrificialRotationTime,
  }
}

/** Automatic ER kept up to date while the run window (which does it itself) is closed */
export function TeamEnergySync({
  teamId,
  members,
  teamOpt,
  setTeamOpt,
}: {
  teamId: string
  members: TeamOptMember[]
  teamOpt: TeamOpt
  setTeamOpt: (update: TeamOptUpdate) => void
}) {
  useTeamEnergyAuto(teamId, members, teamOpt, setTeamOpt)
  return null
}

/**
 * Team optimize's Energy Recharge, Automatic or Manual as chosen. Automatic: the ER calculator, as
 * KQM theorycrafting has it, filled in from the written rotation (played with the members' own
 * constellations and gear) unless set by hand, applied by itself once a rotation is written, and
 * worked out in a run for the weapons each build holds. Manual: each member's own minimum.
 */
export function useTeamEnergy(
  teamId: string,
  members: TeamOptMember[],
  teamOpt: TeamOpt,
  setTeamOpt: (update: TeamOptUpdate) => void
) {
  const database = useDatabase()
  const inventoryWeapons = useDataManagerValues(database.weapons)
  const optConfigs = useDataManagerEntries(database.optConfigs)
  const {
    keys,
    own,
    zeroEnergy,
    written,
    ready,
    updating,
    automatic,
    automaticOf,
    calculatorOf,
    sacrificialRotationTime,
  } = useTeamEnergyAuto(teamId, members, teamOpt, setTeamOpt)
  // the weapons a member may hold in a run: its own, or (weapons chosen too) those it may wield
  const gear = useMemo<EnergyGear>(() => {
    const locations = new Set(members.map((m) => m.location as string))
    return {
      constellation: (key) => own.constellations[key] ?? 0,
      weapons: (key) => {
        const member = members.find((m) => m.characterKey === key)
        if (!member) return []
        const current = database.weapons.get(member.weaponId)
        const list =
          teamOpt.optimizeWeapons && !member.isTc && !teamOpt.keep.includes(key)
            ? teamOptWeaponCandidates(
                database,
                member,
                member.weaponId,
                teamOpt,
                locations,
                new Set()
              )
            : current
              ? [current]
              : []
        return list.map((w) => ({ key: w.key, refinement: w.refinement }))
      },
    }
  }, [database, members, own, teamOpt])

  const calculated = teamEnergyAuto(teamOpt)
  // (the members' targets with the weapons they hold now; a run works them out per weapon)
  const currentWeapons = useMemo(
    () => teamOptCurrentWeapons(database, members),
    [database, members]
  )
  const targets = useMemo(
    () =>
      calculated
        ? teamCalculatorTargets(keys, currentWeapons, teamOpt)
        : undefined,
    [calculated, keys, currentWeapons, teamOpt]
  )
  const blockedBurst = useMemo(() => {
    if (!ready) return undefined
    const result = teamCalculatorEnergy(keys, currentWeapons, teamOpt)
    const opening =
      zeroEnergy &&
      Object.entries(result?.opening ?? {}).find(
        ([, burst]) =>
          !Number.isFinite(burst.required) &&
          (!teamOpt.optimizeWeapons || burst.castTime === 0)
      )
    const loop =
      !teamOpt.optimizeWeapons &&
      Object.entries(result?.tracked ?? {}).find(
        ([, burst]) => !Number.isFinite(burst.required)
      )
    return opening || loop || undefined
  }, [keys, currentWeapons, teamOpt, zeroEnergy, ready])
  // Per member, how a ticked energy / Favonius weapon shifts their ER requirement during a run
  const erHints = useMemo<Partial<Record<CharacterKey, MemberErHint>>>(() => {
    if (!teamOpt.optimizeWeapons) return {}
    const hints: Partial<Record<CharacterKey, MemberErHint>> = {}
    if (calculated && targets) {
      const locations = new Set(members.map((m) => m.location as string))
      for (const m of members) {
        if (m.isTc || teamOpt.keep.includes(m.characterKey)) continue
        const candidates = teamOptWeaponCandidates(
          database,
          m,
          m.weaponId,
          teamOpt,
          locations,
          new Set()
        )
        const current = currentWeapons[m.characterKey]
        const energyCands = candidates.filter(
          (w) => isFavonius(w.key) || isCalcEnergyWeapon(w.key)
        )
        for (const w of energyCands) {
          if (
            current &&
            current.key === w.key &&
            current.refinement === w.refinement
          )
            continue
          const alt = teamCalculatorTargets(
            keys,
            { ...currentWeapons, [m.characterKey]: w },
            teamOpt
          )
          if (!alt) continue
          for (const ck of keys) {
            const base = targets[ck]
            const next = alt[ck]
            if (base === undefined || next === undefined) continue
            const diff = Math.round((base - next) * 10) / 10
            if (diff >= 0.1) {
              const prev = hints[ck]?.lower
              if (!prev || next < prev.target)
                hints[ck] = {
                  ...hints[ck],
                  lower: {
                    target: next,
                    diff,
                    weaponKey: w.key,
                    holder: m.characterKey,
                  },
                }
            }
          }
        }
        // If this member currently holds an energy/Fav weapon and another non-energy weapon is
        // allowed, show the higher ER needed when they switch off it.
        const nonEnergy =
          current &&
          (isFavonius(current.key) || isCalcEnergyWeapon(current.key))
            ? candidates.find(
                (w) => !isFavonius(w.key) && !isCalcEnergyWeapon(w.key)
              )
            : undefined
        if (current && nonEnergy) {
          const alt = teamCalculatorTargets(
            keys,
            { ...currentWeapons, [m.characterKey]: nonEnergy },
            teamOpt
          )
          if (alt)
            for (const ck of keys) {
              const base = targets[ck]
              const next = alt[ck]
              if (base === undefined || next === undefined) continue
              if (next - base >= 0.1) {
                const prev = hints[ck]?.higher
                if (!prev || next > prev.target)
                  hints[ck] = {
                    ...hints[ck],
                    higher: {
                      target: next,
                      weaponKey: current.key,
                      holder: m.characterKey,
                    },
                  }
              }
            }
        }
      }
      return hints
    }
    // Manual ER mode: relief configured on any ticked inventory weapon that a member can wield
    const usableWeapons = inventoryWeapons.filter((w) =>
      members.some(
        (m) =>
          !m.isTc &&
          !teamOpt.keep.includes(m.characterKey) &&
          canWield(m.characterKey, w) &&
          !isWeaponExcludedFor(m.characterKey, w, teamOpt) &&
          Object.keys(teamOpt.weaponEnergy[w.id] ?? {}).length > 0
      )
    )
    const configMap = new Map(optConfigs)
    for (const m of members) {
      if (m.isTc) continue
      const saved = configMap
        .get(m.teamChar.optConfigId)
        ?.statFilters[ER_PATH]?.find((f) => !f.disabled)?.value
      if (!(saved && saved > 100)) continue
      for (const w of usableWeapons) {
        const relief = teamOpt.weaponEnergy[w.id]?.[m.characterKey] ?? 0
        if (!(relief > 0)) continue
        const target = Math.max(100, Math.round((saved - relief) * 10) / 10)
        const diff = Math.round((saved - target) * 10) / 10
        if (diff >= 0.1) {
          const prev = hints[m.characterKey]?.lower
          if (!prev || target < prev.target)
            hints[m.characterKey] = {
              lower: { target, diff, weaponKey: w.key },
            }
        }
      }
    }
    return hints
  }, [
    calculated,
    targets,
    teamOpt,
    members,
    database,
    currentWeapons,
    keys,
    inventoryWeapons,
    optConfigs,
  ])

  // (the calculator's window: Automatic shows what the rotation gives, Manual's can be changed)
  const [draftInputs, setDraftInputs] = useState<TeamOptEnergyCalculator>()
  const draft = useMemo(() => {
    if (!draftInputs) return undefined
    const settings = calculated ? { ...automatic } : calculatorOf(draftInputs)
    if (!ready) delete settings.timeline
    return settings
  }, [draftInputs, calculated, automatic, calculatorOf, ready])
  const updateDraft = (
    update: (settings: TeamOptEnergyCalculator) => TeamOptEnergyCalculator
  ) => setDraftInputs((previous) => previous && update(calculatorOf(previous)))
  const openCalculator = () =>
    setDraftInputs(structuredClone(calculatorOf(teamOpt.energyCalculator)))
  const closeCalculator = () => setDraftInputs(undefined)
  /** Manual ER's calculator applied: its targets become the members' own minimums */
  const applyCalculator = () => {
    if (!draft || calculated) return
    const targets = teamCalculatorTargets(keys, currentWeapons, {
      ...teamOpt,
      energySource: 'calculator',
      energyCalculator: draft,
    })
    for (const m of members) {
      const target = targets?.[m.characterKey]
      setOptConfigEr(
        database,
        m.teamChar.optConfigId,
        target !== undefined && target > 100 ? target : undefined
      )
    }
    setTeamOpt((o) => {
      o.energySource = 'manual'
      o.energyCalculator = structuredClone(draft)
    })
    setDraftInputs(undefined)
  }
  /**
   * Automatic ER: the calculator from the rotation as it is now, at once (still being worked out:
   * the sync writes it once it is)
   */
  const toAuto = () =>
    setTeamOpt((o) => {
      o.energySource = 'calculator'
      if (!ready) return
      o.energyCalculator = structuredClone(automatic)
      o.energyRotation = written
    })
  /**
   * Automatic ER: what it keeps set by hand changed (a weapon card's Favonius count given back to
   * the rotation), its calculator saved at once (the sync saves one calculator once)
   */
  const setHandSet = (
    update: (settings: TeamOptEnergyCalculator) => TeamOptEnergyCalculator
  ) =>
    setTeamOpt((o) => {
      if (!o.energyCalculator) return
      const next = update(o.energyCalculator)
      o.energyCalculator = updating ? next : automaticOf(next)
    })
  /** Automatic ER's fight settings, kept on the team: its calculator follows them */
  const setFight = (fight: EnergyFight) =>
    setTeamOpt((o) => {
      o.energyCalculator = {
        ...(o.energyCalculator ?? structuredClone(automatic)),
        ...fight,
      }
    })
  /** Manual ER: each member's own minimum, and what energy weapons save them (as set on each) */
  const toManual = () =>
    setTeamOpt((o) => {
      o.energySource = 'manual'
    })
  // (Automatic ER's targets are its saved calculator's: its length, played without the resets)
  const savedTime = teamOpt.energyCalculator?.rotationTime
  const sacrificialTimes =
    calculated && savedTime !== undefined && sacrificialRotationTime
      ? { seconds: savedTime, withResets: sacrificialRotationTime }
      : undefined
  return {
    calculated,
    targets,
    blockedBurst,
    erHints,
    gear,
    fromRotation: ready,
    sacrificialRotationTime,
    sacrificialTimes,
    updating,
    draft,
    updateDraft,
    draftErrors: draft ? energyEstimate(keys, draft, gear).errors : [],
    openCalculator,
    closeCalculator,
    applyCalculator,
    toAuto,
    toManual,
    setFight,
    setHandSet,
  }
}

export type TeamEnergy = ReturnType<typeof useTeamEnergy>

/** The ER calculator in a side panel, as the KQM tab opens it; Apply uses its targets */
export function TeamEnergyDrawer({
  members,
  energy,
}: {
  members: TeamOptMember[]
  energy: TeamEnergy
}) {
  const { t } = useTranslation('page_team')
  const { draft, updateDraft } = energy
  // (the panel keeps its content while it slides out)
  const shown = useRef(draft)
  if (draft) shown.current = draft
  const settings = draft ?? shown.current
  const title = t('teamOpt.kqm.calc.tab', 'ER calculator')
  return (
    <Drawer
      anchor="right"
      open={!!draft}
      onClose={energy.closeCalculator}
      // (over the run window it opens from)
      sx={(theme) => ({ zIndex: calculatorDrawerZ(theme) })}
      PaperProps={{
        role: 'dialog',
        'aria-modal': true,
        'aria-label': title,
        sx: {
          width: { xs: '100%', md: 880 },
          maxWidth: '100%',
          bgcolor: tokens.panel,
          backgroundImage: 'none',
          borderLeft: hairline,
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          pl: { xs: 2, sm: 2.5 },
          pr: 1.25,
          minHeight: 60,
          borderBottom: hairline,
          flexShrink: 0,
        }}
      >
        <Typography
          component="h2"
          sx={{
            ...type.section,
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
            flex: 1,
            minWidth: 0,
          }}
        >
          {title}
          <InfoTooltipInline
            title={t(
              'teamOpt.energy.intro',
              'Confirm skill uses, particle catching and field time for one rotation. ER is calculated for the whole team, then worked out in the run for the weapons each build holds. Extra energy from abilities or effects goes in Bonus flat energy.'
            )}
          />
        </Typography>
        <IconButton
          onClick={energy.closeCalculator}
          aria-label={t('teamOpt.editor.close', 'Close')}
          sx={{ ...quickSx, ...focusSx }}
        >
          <CloseIcon />
        </IconButton>
      </Box>
      <Box sx={{ p: { xs: 1.5, sm: 2.5 }, overflowY: 'auto', flex: 1 }}>
        {settings && (
          <KqmEnergyCalculator
            members={members}
            kqm={undefined}
            gear={energy.gear}
            fromRotation={energy.fromRotation}
            sacrificialRotationTime={energy.sacrificialRotationTime}
            readOnly={energy.calculated}
            mode={{
              automatic: energy.calculated,
              onChange: (on) => (on ? energy.toAuto() : energy.toManual()),
            }}
            setFight={energy.calculated ? energy.setFight : undefined}
            onUseRotationInputs={
              energy.calculated
                ? () =>
                    energy.setHandSet((previous) =>
                      withRotationInputs(
                        previous,
                        members.map((m) => m.characterKey)
                      )
                    )
                : undefined
            }
            settings={settings}
            setSettings={updateDraft}
          />
        )}
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          px: { xs: 2, sm: 2.5 },
          py: 1.5,
          borderTop: hairline,
          flexShrink: 0,
        }}
      >
        <Typography
          role="status"
          sx={{
            flex: 1,
            minWidth: 0,
            fontSize: 12.5,
            color: 'warning.main',
          }}
        >
          {energy.draftErrors[0] ?? ''}
        </Typography>
        {energy.calculated ? (
          <Button
            variant="contained"
            sx={giCtaSx}
            onClick={energy.closeCalculator}
          >
            {t('teamOpt.kqm.done', 'Done')}
          </Button>
        ) : (
          <Button
            variant="contained"
            sx={giCtaSx}
            disabled={!!energy.draftErrors.length}
            onClick={energy.applyCalculator}
          >
            {t('teamOpt.kqm.calc.apply', 'Apply ER targets')}
          </Button>
        )}
      </Box>
    </Drawer>
  )
}
