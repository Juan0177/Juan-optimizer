import type { FormulaTape } from '@genshin-optimizer/gi/wr'
import { grown, TapeFiller } from '@genshin-optimizer/gi/wr'
import type { CountingBuffs, PlannedContext } from './buffSwitches'
import type { FormulaPart } from './teamProgramPlay'
import { isPart } from './teamProgramPlay'

/** Formulas of a play, by their numbers there */
export interface FormulasInContexts {
  formulas: readonly number[]
  parts: readonly FormulaPart[]
  /** The setting of each context they are in, by its slot (`settingOf`) */
  settings: readonly number[]
}

const sameNumbers = (a: Int16Array, b: Int16Array) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/** The parts that some formulas take of their contexts alone (not `nested`), numbered */
function partsOf(all: readonly FormulasInContexts[]) {
  const steps: number[] = []
  const numbers = new Map<number, number>()
  const byList = new Map<readonly FormulaPart[], number[]>()
  for (const { parts } of all) {
    if (byList.has(parts)) continue
    const own = parts.map(({ step, nested }) => {
      if (nested) return -1
      let number = numbers.get(step)
      if (number === undefined)
        numbers.set(step, (number = steps.push(step) - 1))
      return number
    })
    byList.set(parts, own)
  }
  return {
    steps,
    numbersOf: (parts: readonly FormulaPart[]) => byList.get(parts)!,
  }
}

/**
 * Formulas in buff contexts, as steps of `to`: the buffs' switches filled in, and the parts an
 * attack's formula takes from its other contexts. `formulas`: steps of `from`, by the numbers a
 * play's plans have for them.
 */
export function contextFiller(
  from: FormulaTape,
  to: FormulaTape,
  formulas: ArrayLike<number>,
  /** The buffs' switches by name (undefined: another read), and what they are in a context */
  numberOf: (name: string) => number | undefined,
  tell: CountingBuffs['tell'],
  /** What the reads that stay are called in `to` */
  rename?: (name: string) => string
) {
  const switches: number[] = []
  /** Where the switches and the parts are among the reads that change */
  const switchesAt: number[] = []
  const partsAt: number[] = []
  let changing = 0
  const filler = new TapeFiller(from, to, (name) => {
    const number = numberOf(name)
    if (number !== undefined) {
      switches.push(number)
      switchesAt.push(changing++)
    } else if (isPart(name)) partsAt[Number(name.slice(1))] = changing++
    else return false
    return true
  })
  if (rename) filler.rename(rename)

  /** What the switches are in some contexts: alike in all of them */
  const settings: Int16Array[] = []
  const byHash = new Map<number, number[]>()
  /** By context: its setting and 1 (0: not told yet) */
  let settingOfContext = new Int32Array(256)
  const values = new Int16Array(switches.length)
  const settingOf = (context: PlannedContext): number => {
    if (context.id >= settingOfContext.length)
      settingOfContext = grown(settingOfContext, context.id + 1)
    const known = settingOfContext[context.id]
    if (known) return known - 1
    tell(context, switches, values)
    let hash = 0
    for (let i = 0; i < values.length; i++) {
      hash = Math.imul(hash ^ values[i], 0x9e3779b1)
      hash ^= hash >>> 15
    }
    const alike = byHash.get(hash) ?? []
    let setting = alike.find((i) => sameNumbers(settings[i], values))
    if (setting === undefined) {
      setting = settings.push(values.slice()) - 1
      alike.push(setting)
      byHash.set(hash, alike)
    }
    settingOfContext[context.id] = setting + 1
    return setting
  }

  const constants: number[] = []
  const steps = new Int32Array(changing)
  const enter = (setting: number, parts: readonly number[] = []) => {
    const own = settings[setting]
    steps.fill(-1)
    for (let i = 0; i < own.length; i++)
      steps[switchesAt[i]] = constants[own[i]] ??= to.constant(own[i])
    for (let i = 0; i < parts.length; i++)
      if (partsAt[i] !== undefined) steps[partsAt[i]] = parts[i]
    filler.enter(steps)
  }
  const copy = (formula: number) => filler.copy(formulas[formula])
  /** The settings in an order that has those nearly alike one after another */
  const inOrder = () =>
    settings
      .map((_, i) => i)
      .sort((a, b) => {
        const [own, other] = [settings[a], settings[b]]
        for (let i = 0; i < own.length; i++)
          if (own[i] !== other[i]) return own[i] - other[i]
        return 0
      })
  return {
    settingOf,
    /** These in their settings, with their parts filled in (little is copied twice) */
    copy(all: readonly FormulasInContexts[]): number[][] {
      const order = inOrder()
      const { steps: partSteps, numbersOf } = partsOf(all)
      const count = partSteps.length
      /** By setting and part: its copy there and 1 (0: not wanted, -1: wanted) */
      const parts = new Int32Array(settings.length * count)
      const bySetting: number[][] = settings.map(() => [])
      all.forEach(({ parts: own, settings }, i) => {
        bySetting[settings[0]].push(i)
        const numbers = numbersOf(own)
        for (let j = 0; j < own.length; j++)
          if (numbers[j] >= 0)
            parts[settings[own[j].slot] * count + numbers[j]] = -1
      })
      for (const setting of order)
        for (let i = 0; i < count; i++) {
          if (!parts[setting * count + i]) continue
          enter(setting)
          parts[setting * count + i] = copy(partSteps[i]) + 1
        }
      const copied: number[][] = []
      for (const setting of order)
        for (const i of bySetting[setting]) {
          const { formulas, parts: own, settings } = all[i]
          const numbers = numbersOf(own)
          const filled: number[] = []
          own.forEach(({ step, slot, nested }, j) => {
            if (nested) enter(settings[slot], filled)
            filled.push(
              nested
                ? copy(step)
                : parts[settings[slot] * count + numbers[j]] - 1
            )
          })
          enter(setting, filled)
          copied[i] = formulas.map(copy)
        }
      return copied
    },
  }
}
