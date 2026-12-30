import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { layered } from './kits/common'
import type { RotationAction } from './parse'
import type { ActionFrameEdit, FrameKind } from './simulationTypes'
import type {
  ActionResult,
  ActionVariant,
  NormalStateStart,
  SimContext,
} from './types'

export interface FrameTrace {
  key: string
  frames: number
  framesInto: NonNullable<ActionResult['framesInto']>
  walkFrames?: number
  cooldown?: ActionResult['cooldown']
  next?: RotationAction['kind']
  walk?: boolean
  dynamic?: boolean
  timingVariant?: ActionVariant
  normalStarts?: ActionResult['normalStarts']
  stringLength?: number
  speed: number[]
  delays?: NormalStateStart['delays']
  hits: {
    id: number
    at: number
    label: string
    /** Its node in the character's sheet */
    path?: string[]
    direct: boolean
    travel?: number
    snapshot?: number
    pause?: number
    enemyPause?: number
  }[]
  windups: { at: number; frames: number }[]
  droplets?: { count: number; evaluation: number; channel: number }
  pauses: { key: string; at: number; frames: number; base: number }[]
  lastNormal?: { frames: number; into: NonNullable<ActionResult['framesInto']> }
  travel?: number
  manChai?: number
  extension?: number
}

const normalFlight = new Set<CharacterKey>([
  'Amber',
  'Anastasya',
  'Chasca',
  'Collei',
  'Diona',
  'Faruzan',
  'Fischl',
  'Ganyu',
  'Jahoda',
  'Klee',
  'Linnea',
  'Ningguang',
  'Ororon',
  'SangonomiyaKokomi',
  'Sethos',
  'Sigewinne',
  'Vodyanitsa',
  'Xianyun',
  'Yanfei',
  'Yelan',
])
const aimedFlight = new Set<CharacterKey>([
  'Amber',
  'Anastasya',
  'Collei',
  'Diona',
  'Fischl',
  'Jahoda',
  'Sethos',
  'Sigewinne',
  'Vodyanitsa',
  'Yelan',
  'Yoimiya',
])

// Many kits include the flight in the hitmark. Only split known release times.
function flight(member: CharacterKey, kind: FrameKind, variant?: string) {
  if (variant && member !== 'Vodyanitsa') return undefined
  if (kind === 'normal') {
    if (member === 'Wanderer') return 5
    if (normalFlight.has(member)) return 10
  }
  if (kind === 'charged' && aimedFlight.has(member)) return 10
  return undefined
}

// Input histories whose timing differs even though the kit has no named stance.
export const chargeAfter: Partial<Record<CharacterKey, string[]>> = {
  Arlecchino: ['N1'],
  Baizhu: ['N1'],
  Barbara: ['N1'],
  Charlotte: ['N1', 'E', 'Q'],
  Columbina: ['N1', 'CA'],
  Furina: ['N1'],
  Klee: ['N1', 'E'],
  Lisa: ['N1', 'hE'],
  Mitya: ['N1', 'Q'],
  Mona: ['N1', 'E', 'Q'],
  Mualani: ['N1'],
  Nahida: ['N1'],
  Neuvillette: ['N1', 'E', 'Q', 'CA'],
  Nicole: ['N1'],
  Ningguang: ['N1', 'CA'],
  Noelle: ['N3', 'CA', 'P', 'E', 'Q'],
  Prune: ['N1'],
  Sandrone: ['N1', 'E'],
  SangonomiyaKokomi: ['N1'],
  Sucrose: ['N1', 'CA'],
  Wanderer: ['N1', 'CA'],
  Xianyun: ['N1'],
  YaeMiko: ['N1'],
  Yanfei: ['N1', 'E', 'Q'],
  YumemizukiMizuki: ['N1'],
}
function afterMove(
  member: CharacterKey,
  action: RotationAction,
  prev?: RotationAction
) {
  if (!prev) return
  if (action.kind === 'jump' && prev.kind === 'dash') return 'D'
  if (
    action.kind === 'plunge' &&
    member === 'KaedeharaKazuha' &&
    prev.kind === 'skill'
  )
    return prev.hold ? 'hE' : 'E'
  if (action.kind !== 'charged') return
  const moves = chargeAfter[member]
  if (!moves) return
  const previous =
    prev.kind === 'normal'
      ? 'N1'
      : prev.kind === 'skill'
        ? prev.hold
          ? 'hE'
          : 'E'
        : prev.kind === 'burst'
          ? 'Q'
          : prev.kind === 'charged'
            ? 'CA'
            : prev.kind === 'plunge'
              ? 'P'
              : ''
  if (member === 'Noelle' && previous === 'N1')
    return prev.count === 3 ? 'N3' : undefined
  return moves.includes(previous) ? previous.replace('N1', 'N') : undefined
}
export function frameSuffix(
  action: RotationAction,
  member: CharacterKey,
  prev: RotationAction | undefined,
  counter: number,
  ctx: SimContext
) {
  if (action.kind === 'normal' && (action.from || counter))
    return `:from${action.from ?? counter + 1}`
  const assisted =
    ((action.kind === 'jump' && member !== 'Xianyun') ||
      (action.kind === 'plunge' &&
        prev?.kind === 'jump' &&
        (member === 'Chongyun' ||
          member === 'ShikanoinHeizou' ||
          (action.height === 'high' &&
            (member === 'Diluc' || member === 'HuTao'))))) &&
    ctx.hasBuff('Xianyun', ['Xianyun', '_airborne'])
  const after = afterMove(member, action, prev)
  if (
    action.kind !== 'plunge' &&
    action.kind !== 'skill' &&
    action.kind !== 'charged' &&
    !after &&
    !assisted
  )
    return ''
  const {
    height,
    collision,
    short,
    stacks,
    beams,
    bullets,
    beacons,
    spins,
    final,
    cancel,
    recast,
  } = action
  const suffix = [
    height,
    assisted && 'assisted',
    collision && 'collision',
    short && 'short',
    stacks !== undefined && `stacks${stacks}`,
    beams && `beams${beams}`,
    bullets && `bullets${bullets}`,
    beacons && `beacons${beacons}`,
    spins && `spins${spins}`,
    final && 'final',
    cancel && 'cancel',
    recast && 'recall',
    after && `after${after}`,
  ]
    .filter(Boolean)
    .join('-')
  return suffix ? `:${suffix}` : ''
}

export function frameBaseKey(key: string) {
  const base = key.split(':')[0]
  return base === 'dash@honor' || base.includes('@after')
    ? base.split('@')[0]
    : base
}

/** The context an action plays in: `ctx`, or a layer over it that records its frames or edits them */
export function actionContext(
  ctx: SimContext,
  member: CharacterKey,
  action: RotationAction,
  variant: string | undefined,
  key: string,
  edit: ActionFrameEdit | undefined,
  record: boolean
) {
  if (!record && !edit?.hitDelay && !edit?.hitlag && edit?.travel === undefined)
    return ctx
  const travel = flight(member, action.kind, variant)
  const trace: FrameTrace | undefined = record
    ? {
        key,
        frames: 0,
        framesInto: {},
        speed: [],
        hits: [],
        windups: [],
        pauses: [],
        ...(action.kind === 'normal' && {
          delays: [
            ctx.normalAnimationDelay(member, 'xingqiu'),
            ctx.normalAnimationDelay(member, 'yelan'),
          ],
        }),
        ...(member === 'Gaming' &&
          (action.kind === 'burst' || variant === 'cloudstrider') && {
            manChai:
              action.manChaiDelay ?? (action.kind === 'burst' ? 100 : 92),
          }),
      }
    : undefined
  const observe = (c: SimContext, direct = false): SimContext => {
    const layer = layered(c, {})
    if (trace) {
      const wrap = (fn: (task: SimContext) => void) => (task: SimContext) =>
        fn(observe(task))
      layer.at = (d, fn) => c.at(d, wrap(fn))
      layer.atCharacter = (ck, d, fn) => c.atCharacter(ck, d, wrap(fn))
      layer.atEnemy = (d, fn) => c.atEnemy(d, wrap(fn))
    }
    layer.hit = (delay, h, scheduledTravel) => {
      const own =
        direct &&
        travel !== undefined &&
        h.tag === action.kind &&
        !h.path[0].startsWith('_') &&
        delay >= travel
      const adjusted =
        own && edit?.travel !== undefined ? edit.travel : undefined
      const d =
        delay +
        (direct ? (edit?.hitDelay ?? 0) : 0) +
        (adjusted === undefined ? 0 : adjusted - travel!)
      if (trace && (!h.characterKey || h.characterKey === member)) {
        if (own) trace.travel = travel
        const pause = h.path[0] === '_marker' && h.path[1] === 'hitlag'
        if (pause || (!h.path[0].startsWith('_') && h.damage !== false))
          trace.hits.push({
            id: trace.hits.length,
            at: c.now - ctx.now + Math.max(0, d),
            label: h.label,
            ...(!pause && { path: h.path }),
            direct,
            travel:
              scheduledTravel ??
              adjusted ??
              h.travel ??
              (own ? travel : undefined),
            snapshot:
              h.snapshotDelay === undefined
                ? undefined
                : c.now - ctx.now + h.snapshotDelay,
            ...(pause && {
              pause: h.animationPause ?? 0,
              enemyPause: h.enemyAnimationPause,
            }),
          })
      }
      c.hit(d, adjusted === undefined ? h : { ...h, travel: adjusted })
    }
    return layer
  }
  const layer = observe(ctx, true)
  layer.frameTrace = trace
  layer.hitlagEdit = edit?.hitlag
  if (trace) {
    layer.normalSequence = (length, count, stance) => {
      trace.stringLength = length
      return ctx.normalSequence(length, count, stance)
    }
    layer.normalAttackSpeed = (continuing) => {
      const speed = ctx.normalAttackSpeed(continuing)
      trace.speed.push(speed)
      return speed
    }
  }
  return layer
}

export function frameResult(result: ActionResult, edit?: ActionFrameEdit) {
  if (!edit) return result
  const shift = edit.frames !== undefined ? edit.frames - result.frames : 0
  return {
    ...result,
    frames: edit.frames ?? result.frames,
    ...(result.walkFrames !== undefined && {
      walkFrames: Math.max(0, result.walkFrames + shift),
    }),
    framesInto: {
      ...Object.fromEntries(
        Object.entries(result.framesInto ?? {}).map(([k, v]) => [
          k,
          Math.max(0, (v ?? 0) + shift),
        ])
      ),
      ...edit.framesInto,
    },
  }
}

export function recordResult(
  trace: FrameTrace,
  result: ActionResult,
  timingVariant?: ActionVariant
) {
  trace.timingVariant = timingVariant
  if (result.duration) trace.dynamic = true
  trace.frames = result.frames
  trace.framesInto = { ...result.framesInto }
  trace.normalStarts = result.normalStarts
  trace.delays = result.normalStarts?.[0]?.delays ?? trace.delays
  trace.walkFrames = result.walkFrames
  trace.cooldown = result.cooldown
}
