import type { WeaponChoice } from '@genshin-optimizer/engine/formulas'
import type { CharacterKey, GenderKey } from '@genshin-optimizer/gi/consts'
import type {
  ArtCharDatabase,
  ICachedWeapon,
  StatFilters,
  TeamEnergyCritHit,
  TeamOpt,
} from '@genshin-optimizer/gi/db'
import type { ConstantNode, Data, OptNode } from '@genshin-optimizer/gi/wr'
import {
  customRead,
  FormulaTape,
  statFilterToNumNode,
  TapeFiller,
  tapeValues,
} from '@genshin-optimizer/gi/wr'
import { buffSwitches } from './buffSwitches'
import type { FormulasInContexts } from './contextFiller'
import { contextFiller } from './contextFiller'
import type { BuffContext } from './data'
import { critChance } from './favoniusCrit'
import type { BuffRef } from './members'
import { teamOptMembers } from './members'
import type { TeamRotationSettings } from './objective'
import type { HitPlan, KnownFormulas, PlannedPlay } from './teamProgramPlay'
import {
  attackContexts,
  isPart,
  planCrits,
  planHits,
  planPlay,
} from './teamProgramPlay'
import { isSwitch, sharedTeam } from './teamSources'

/** What stays the same for all the problems of a program */
export type TeamProgramSettings = Omit<
  TeamRotationSettings,
  'arts' | 'attacks' | 'dyn' | 'statFilters' | 'weapons'
>

/** The members' gear: artifacts as constants (`art`, `artSet`) */
export interface ProgramGear {
  arts: Partial<Record<CharacterKey, Data>>
  weapons: Partial<Record<CharacterKey, ICachedWeapon>>
}

/** One member's artifacts variable, everyone's weapon and the others' artifacts given */
export interface TeamProgramProblem extends ProgramGear {
  dyn: CharacterKey
  play: PlannedPlay
  statFilters?: Partial<Record<CharacterKey, StatFilters>>
  /** Whether a buff's states count (absent: all do): not those of gear nobody in it can have */
  keep?: (buff: BuffRef) => boolean
}

/** A problem's formulas: steps of `tape`, which reads `dyn`'s artifact stats */
export interface TeamProgramFormulas {
  tape: FormulaTape
  /** The rotation's damage: each formula this many times */
  terms: { step: number; hits: number }[]
  constraints: {
    characterKey: CharacterKey
    path: string[]
    step: number
    min: number
  }[]
}

const weaponId = (w: ICachedWeapon) =>
  `${w.key}|${w.level}|${w.ascension}|${w.refinement}`
/** A weapon's switch (marked as all are: `isSwitch`) */
const HELD = '\u00a7w|'
/** More than a play has plans or a problem has settings (three of them make one number) */
const MANY = 2 ** 17
/** Teammates' builds whose formulas are kept */
const TEAMMATES_KEPT = 8

/** The others' weapons and artifacts filled in (`dyn`'s stats, weapon and all buffs open) */
interface Around {
  tape: FormulaTape
  filler: TapeFiller
}

/**
 * One team calculation for every problem of a run: all members' artifacts are variables, each
 * weapon they may hold and each buff that differs between hits a switch. A problem is it with
 * values filled in, for a fraction of what calculating the team again takes; the same numbers as
 * `teamRotationNodes`.
 */
export function createTeamProgram(
  database: ArtCharDatabase,
  teamId: string,
  gender: GenderKey,
  settings: TeamProgramSettings,
  /** Every weapon each member may hold */
  weapons: Partial<Record<CharacterKey, readonly ICachedWeapon[]>>,
  /** The states its rotations' buffs may be in (`addBuffStates`) */
  states: ReadonlyMap<string, BuffContext>
) {
  const members = teamOptMembers(database, teamId)
  const memberKeys = members.map((m) => m.characterKey)
  const defaultActive =
    settings.onField && memberKeys.includes(settings.onField)
      ? settings.onField
      : memberKeys[0]
  const heldBy = new Map<string, string>()
  const weaponChoices: Partial<Record<CharacterKey, WeaponChoice[]>> = {}
  for (const ck of memberKeys)
    weaponChoices[ck] = (weapons[ck] ?? []).map((weapon) => {
      const held = `${HELD}${heldBy.size}`
      heldBy.set(`${ck}|${weaponId(weapon)}`, held)
      return { weapon, held: customRead(['dyn', held]) }
    })
  const shared = sharedTeam(
    database,
    teamId,
    gender,
    {
      ...settings,
      arts: Object.fromEntries(memberKeys.map((ck) => [ck, []])),
      weaponChoices,
    },
    memberKeys,
    states
  )
  if (!shared || !defaultActive) return undefined

  /** Every formula, all variables open */
  const whole = new FormulaTape()
  const steps = new WeakMap<OptNode, number>()
  const stepOf = (formula: OptNode) => whole.addFormula(formula, steps)
  const dataOf = (ck: CharacterKey) =>
    shared.teamOn(defaultActive)?.[ck]?.target.data[0]
  /** A member's stat (its path among those shown), by member and path */
  const stats = new Map<string, number>()

  const around = new Map<string, Around>()
  function aroundOf({
    dyn,
    arts,
    weapons,
  }: ProgramGear & { dyn: CharacterKey }): Around {
    const given = numbersOf({ arts, weapons }, dyn)
    const key = `${dyn};${[...given].map((x) => x.join('=')).join(';')}`
    let found = around.get(key)
    if (found) around.delete(key)
    else {
      const tape = new FormulaTape()
      found = { tape, filler: new TapeFiller(whole, tape) }
      const own = `${dyn}|`
      const ownWeapons = new Set(
        (weapons[dyn] && weaponChoices[dyn]?.map((w) => w.held.path[1])) ?? []
      )
      found.filler.fill((name) =>
        name.startsWith(HELD)
          ? ownWeapons.has(name)
            ? undefined
            : (given.get(name) ?? 0)
          : isSwitch(name) || isPart(name) || name.startsWith(own)
            ? undefined
            : (given.get(name) ?? 0)
      )
    }
    around.set(key, found)
    if (around.size > TEAMMATES_KEPT) around.delete(around.keys().next().value!)
    return found
  }
  /** What the members' gear makes of the variables that are not 0 (all but `except`'s) */
  function numbersOf({ arts, weapons }: ProgramGear, except?: CharacterKey) {
    const given = new Map<string, number>()
    for (const ck of memberKeys) {
      if (ck === except) continue
      for (const part of [arts[ck]?.['art'], arts[ck]?.['artSet']])
        for (const [stat, node] of Object.entries(part ?? {}))
          given.set(`${ck}|${stat}`, (node as ConstantNode<number>).value)
      given.set(heldOf(ck, weapons[ck]), 1)
    }
    return given
  }
  function heldOf(ck: CharacterKey, weapon: ICachedWeapon | undefined) {
    const held = weapon && heldBy.get(`${ck}|${weaponId(weapon)}`)
    if (!held) throw new Error(`Weapon not prepared: ${ck}, ${weapon?.key}`)
    return held
  }

  const buffs = buffSwitches(shared)
  const attackFormulas: KnownFormulas = new Map()
  const critFormulas: KnownFormulas = new Map()
  return {
    /** Whether a rotation has only buff states that the program was made for */
    covers(attacks: TeamOpt['attacks']): boolean {
      let covered = true
      attackContexts(attacks, (context) => {
        covered &&= shared.covers(context)
      })
      return covered
    },

    /** A rotation's attacks as formulas of this program, for its problems */
    plan: (attacks: TeamOpt['attacks']): PlannedPlay =>
      planPlay(
        shared,
        buffs,
        members,
        defaultActive,
        attacks,
        stepOf,
        attackFormulas
      ),

    problem({
      dyn,
      play,
      arts,
      weapons,
      statFilters = {},
      keep = () => true,
    }: TeamProgramProblem): TeamProgramFormulas {
      const wanted: Omit<TeamProgramFormulas['constraints'][number], 'step'>[] =
        []
      const wantedSteps: number[] = []
      for (const ck of memberKeys) {
        const data = dataOf(ck)
        if (!data || !statFilters[ck]) continue
        for (const { value, path, minimum } of statFilterToNumNode(
          data,
          statFilters[ck]
        )) {
          const key = `${ck}|${path.join('|')}`
          let step = stats.get(key)
          if (step === undefined) {
            step = stepOf(shared.fold([value], data)[0])
            stats.set(key, step)
          }
          wanted.push({ characterKey: ck, path, min: minimum })
          wantedSteps.push(step)
        }
      }

      // the others' builds filled in, then the weapon: small formulas of `dyn`'s stats, with the
      // buffs' switches still open
      const { tape: open, filler: withOthers } = aroundOf({
        dyn,
        arts,
        weapons,
      })
      const held = heldOf(dyn, weapons[dyn])
      const armed = new FormulaTape()
      const withWeapon = new TapeFiller(open, armed)
      withWeapon.fill((name) =>
        name.startsWith(HELD) ? (name === held ? 1 : 0) : undefined
      )
      const filled = [...play.steps, ...wantedSteps]
        .map((step) => withOthers.copy(step))
        .map((step) => withWeapon.copy(step))

      // each buff context's formulas
      const own = `${dyn}|`
      const tape = new FormulaTape()
      const { counts, columnIn } = buffs.where(keep)
      const contexts = contextFiller(
        armed,
        tape,
        filled,
        buffs.numberOf,
        (number) => columnIn(play.contexts, number),
        play.contexts.settingsBy,
        (name) => (name.startsWith(own) ? name.slice(own.length) : name)
      )
      const attacks = new Map<number, FormulasInContexts & { hits: number }>()
      // the settings of the contexts that attacks captured, and a number for those alike
      const around: { id: number; settings: number[] }[] = []
      const alike = new Map<string, number>()
      play.forProblem(
        counts,
        ({ id, parts, step }, hits, context, captured) => {
          const setting = contexts.settingOf(context)
          let own = around[captured.id]
          if (!own) {
            const settings = captured.contexts.map(contexts.settingOf)
            const key = settings.join()
            const known = alike.get(key) ?? alike.size
            alike.set(key, known)
            around[captured.id] = own = { id: known, settings }
          }
          const key = (id * MANY + setting) * MANY + own.id
          const same = attacks.get(key)
          if (same) same.hits += hits
          else {
            const settings = [setting, ...own.settings]
            attacks.set(key, { formulas: [step], parts, settings, hits })
          }
        }
      )
      const [constraints, ...damage] = contexts.copy([
        {
          formulas: wanted.map((_, i) => play.steps.length + i),
          parts: [],
          settings: [contexts.settingOf(play.unbuffed)],
        },
        ...attacks.values(),
      ])
      const hitsOf = new Map<number, number>()
      let at = 0
      for (const { hits } of attacks.values()) {
        const [step] = damage[at++]
        hitsOf.set(step, (hitsOf.get(step) ?? 0) + hits)
      }
      return {
        tape,
        terms: [...hitsOf].map(([step, hits]) => ({ step, hits })),
        constraints: wanted.map((c, i) => ({ ...c, step: constraints[i] })),
      }
    },

    /** With this gear, one hit's damage of attacks, by member and attack: `teamRotationNodes`' terms */
    hitDamage(gear: ProgramGear) {
      const given = numbersOf(gear)
      const geared = new FormulaTape()
      const withGear = new TapeFiller(whole, geared)
      withGear.fill((name) =>
        (isSwitch(name) && !name.startsWith(HELD)) || isPart(name)
          ? undefined
          : (given.get(name) ?? 0)
      )
      const { columnIn } = buffs.where(() => true)
      return (
        attacks: TeamOpt['attacks']
      ): Partial<Record<CharacterKey, number[]>> => {
        const {
          steps,
          contexts: all,
          plans,
        } = planHits(
          shared,
          buffs,
          members,
          defaultActive,
          attacks,
          stepOf,
          attackFormulas
        )
        const tape = new FormulaTape()
        const contexts = contextFiller(
          geared,
          tape,
          steps.map((step) => withGear.copy(step)),
          buffs.numberOf,
          (number) => columnIn(all, number),
          all.settingsBy
        )
        const copied = contexts.copy(
          Object.values(plans).flatMap((own) =>
            own.flatMap((plan) =>
              plan
                ? [
                    {
                      formulas: [plan.formula],
                      parts: plan.parts,
                      settings: plan.contexts.map(contexts.settingOf),
                    },
                  ]
                : []
            )
          )
        )
        let at = 0
        const damage: Partial<Record<CharacterKey, number[]>> = {}
        for (const [ck, own] of Object.entries(plans) as [
          CharacterKey,
          (HitPlan | undefined)[],
        ][])
          damage[ck] = own.map((plan) => {
            if (!plan) return 0
            const [step] = copied[at++]
            if (!tape.isConstant(step))
              throw new Error('A formula reads more than gear and buffs')
            return tape.values[step]
          })
        return damage
      }
    },

    /** These Favonius hits' CRIT chances for any gear: as `favoniusCritChances`, by their keys */
    crits(
      hits: Iterable<TeamEnergyCritHit>
    ): (gear: ProgramGear) => Record<string, number> {
      const {
        steps,
        contexts: all,
        plans,
      } = planCrits(shared, buffs, hits, stepOf, critFormulas)
      const tape = new FormulaTape()
      const { columnIn } = buffs.where(() => true)
      const contexts = contextFiller(
        whole,
        tape,
        steps,
        buffs.numberOf,
        (number) => columnIn(all, number),
        all.settingsBy
      )
      const copied = contexts.copy(
        plans.map(({ formulas, parts, contexts: own }) => ({
          formulas,
          parts,
          settings: own.map(contexts.settingOf),
        }))
      )
      const chances = plans.map(({ hit }, i) => ({ hit, formulas: copied[i] }))
      return (gear) => {
        const given = numbersOf(gear)
        const values = tapeValues(
          tape,
          tape.columns.map((name) => given.get(name) ?? 0)
        )
        const found: Record<string, number> = {}
        for (const { hit, formulas } of chances) {
          const chance = critChance(
            hit,
            formulas.map((step) => values[step])
          )
          if (chance !== undefined) found[hit.key] = chance
        }
        return found
      }
    },
  }
}

export type TeamProgram = NonNullable<ReturnType<typeof createTeamProgram>>
