import type { TeamOpt, TeamOptBuffState } from '@genshin-optimizer/gi/db'
import { withAttackStates } from './lowHpUptime'
import type { TeamOptMember } from './members'
import { buffNumber, switchCopies } from './members'
import { SHEET_SWITCHES } from './rotationBuffs'

/** What a play tells beside a sheet's switch, and the sheet then reads in its place */
const PLAYED_BESIDE: Record<string, readonly string[]> = {
  'Anastasya.blessing': [
    'c2LoveWindow',
    'c2HonorWindow',
    'c6LoveWindow',
    'c6HonorWindow',
  ],
  'Mavuika.a4TimeSinceBurst': ['a4Spirit'],
  'Venti.lockBurstSwirl': ['burstHexBuff'],
}
/** What a play sets in place of a sheet's switch, by that switch: its name, and the state it stands for */
const PLAYED_INSTEAD = new Map(
  Object.entries(SHEET_SWITCHES).map(([played, [[cond, value]]]) => {
    const [item, name] = played.split('.')
    return [`${item}.${cond}`, { name, value }] as const
  })
)

/**
 * The states set by hand as a sheet reads them: off is every member's copy of a party switch, and
 * what a play tells in a switch's place or beside it follows the switch. `timeline`: the items
 * whose sheets go by the play's own switches alone
 */
export function sheetStatesByHand(
  byHand: readonly TeamOptBuffState[],
  members: readonly Pick<TeamOptMember, 'characterKey'>[],
  timeline: ReadonlySet<string> = new Set()
): TeamOptBuffState[] {
  return byHand.flatMap(({ owner, path, value }) => {
    const [item, cond] = path
    const instead = PLAYED_INSTEAD.get(`${item}.${cond}`)
    return [
      ...(value
        ? [{ owner, path, value }]
        : switchCopies({ owner, path }, members).map((copy) => ({
            owner: copy.owner,
            path: [...copy.path],
            value,
          }))),
      ...(PLAYED_BESIDE[`${item}.${cond}`] ?? []).map((name) => ({
        owner,
        path: [item, name],
        value: '',
      })),
      ...(instead
        ? [
            {
              owner,
              path: [item, instead.name],
              value: timeline.has(item) && value === instead.value ? 'on' : '',
            },
          ]
        : []),
    ]
  })
}

/** The attacks with the buffs set by hand on a member's pages for all of them, whatever the play has */
export function withStatesByHand(
  attacks: TeamOpt['attacks'],
  byHand: readonly TeamOptBuffState[] | undefined,
  members: readonly Pick<TeamOptMember, 'characterKey'>[]
): TeamOpt['attacks'] {
  if (!byHand?.length) return attacks
  const timeline = new Set<string>()
  for (const list of Object.values(attacks))
    for (const { states } of list ?? [])
      for (const { path, value } of states ?? [])
        if (value && path[1] === 'timeline') timeline.add(path[0])
  const states = sheetStatesByHand(byHand, members, timeline)
  const set = new Set(states.map(buffNumber))
  // (a limited one covers an attack's first hits only)
  const unlimited = Object.fromEntries(
    Object.entries(attacks).map(([key, list]) => [
      key,
      list?.map((attack) =>
        attack.limits?.some((limit) => set.has(buffNumber(limit)))
          ? {
              ...attack,
              limits: attack.limits.filter(
                (limit) => !set.has(buffNumber(limit))
              ),
            }
          : attack
      ),
    ])
  ) as TeamOpt['attacks']
  return withAttackStates(unlimited, states)
}
