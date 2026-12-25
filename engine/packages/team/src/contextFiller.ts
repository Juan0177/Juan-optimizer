import type { FormulaTape } from '@genshin-optimizer/gi/wr'
import { TapeFiller } from '@genshin-optimizer/gi/wr'
import type { PlayContexts, SwitchColumn } from './buffSwitches'
import type { FormulaPart } from './teamProgramPlay'
import { isPart } from './teamProgramPlay'

/** Formulas of a play, by their numbers there */
export interface FormulasInContexts {
  formulas: readonly number[]
  parts: readonly FormulaPart[]
  /** The setting of each context they are in, by its slot (`settingOf`) */
  settings: readonly number[]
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
  /** The buffs' switches by name (undefined: another read), and what they are in the contexts */
  numberOf: (name: string) => number | undefined,
  columnOf: (number: number) => SwitchColumn,
  settingsBy: PlayContexts['settingsBy'],
  /** What the reads that stay are called in `to` */
  rename?: (name: string) => string
) {
  /** The switches that are not the same in all contexts */
  const switches: SwitchColumn[] = []
  /** Where they and the parts are among the reads that change */
  const switchesAt: number[] = []
  const partsAt: number[] = []
  let changing = 0
  const filler = new TapeFiller(from, to, (name) => {
    const number = numberOf(name)
    if (number !== undefined) {
      const column = columnOf(number)
      if (typeof column.values === 'number') return false
      switches.push(column)
      switchesAt.push(changing++)
    } else if (isPart(name)) partsAt[Number(name.slice(1))] = changing++
    else return false
    return true
  })
  filler.fill((name) => {
    const number = numberOf(name)
    const values = number === undefined ? undefined : columnOf(number).values
    return typeof values === 'number' ? values : undefined
  })
  if (rename) filler.rename(rename)

  const { settingOf, contexts } = settingsBy(switches)
  /** What the switches are in each setting (told as it is needed) */
  const told: Int16Array[] = []
  const settingValues = (setting: number) =>
    (told[setting] ??= Int16Array.from(switches, ({ values }) =>
      typeof values === 'number' ? values : values[contexts[setting]]
    ))

  const constants: number[] = []
  const steps = new Int32Array(changing)
  const enter = (setting: number, parts: readonly number[] = []) => {
    const own = settingValues(setting)
    steps.fill(-1)
    for (let i = 0; i < own.length; i++)
      steps[switchesAt[i]] = constants[own[i]] ??= to.constant(own[i])
    for (let i = 0; i < parts.length; i++)
      if (partsAt[i] !== undefined) steps[partsAt[i]] = parts[i]
    filler.enter(steps)
  }
  const copy = (formula: number) => filler.copy(formulas[formula])
  /** These settings in an order that has those nearly alike one after another */
  const inOrder = (settings: Iterable<number>) =>
    [...settings].sort((a, b) => {
      const [own, other] = [settingValues(a), settingValues(b)]
      for (let i = 0; i < own.length; i++)
        if (own[i] !== other[i]) return own[i] - other[i]
      return 0
    })
  return {
    settingOf: (context: number) => settingOf[context],
    /** These in their settings, with their parts filled in (little is copied twice) */
    copy(all: readonly FormulasInContexts[]): number[][] {
      const order = inOrder(new Set(all.flatMap(({ settings }) => settings)))
      const { steps: partSteps, numbersOf } = partsOf(all)
      const count = partSteps.length
      /** By setting and part: its copy there and 1 (0: not wanted, -1: wanted) */
      const parts = new Int32Array(contexts.length * count)
      const bySetting: number[][] = []
      all.forEach(({ parts: own, settings }, i) => {
        const alike = (bySetting[settings[0]] ??= [])
        alike.push(i)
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
        for (const i of bySetting[setting] ?? []) {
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
