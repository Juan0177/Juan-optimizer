import { skippedTries } from './gcsimClouds'
import type { GcsimAction, GcsimExpr } from './gcsimScript'
import { HELD_SPIN, type Note } from './gcsimSteps'
import { DEFAULT_MOVEMENT } from './kits/Iansan'
import { CLOUD_TRAVEL } from './kits/YumemizukiMizuki'
import type { RotationMember } from './parse'
import { MOST_NORMALS } from './rotationTokens'

/** Settings that only change when a hit lands (a projectile's travel), left out without a note */
const QUIET_PARAMS = new Set(['travel'])

/** An expression as gcsim writes it, for notes */
function exprText(e: GcsimExpr): string {
  switch (e.kind) {
    case 'number':
      return String(e.value)
    case 'string':
      return `"${e.value}"`
    case 'ident':
      return e.name
    case 'field':
      return `.${e.path.join('.')}`
    case 'unary':
      return `${e.op}${exprText(e.arg)}`
    case 'binary':
      return `${exprText(e.left)} ${e.op} ${exprText(e.right)}`
    case 'call':
      return `${e.name}(${e.args.map(exprText).join(', ')})`
    case 'map':
      return `[${Object.entries(e.fields)
        .map(([k, v]) => `${k}=${exprText(v)}`)
        .join(', ')}]`
    case 'function':
      return 'fn(…)'
  }
}

export const shortText = (e: GcsimExpr) => {
  const text = exprText(e)
  return text.length > 60 ? `${text.slice(0, 57)}…` : text
}

/** The most times one gcsim action repeat (":N") is expanded (guards against huge allocations) */
const MOST_REPEAT = 100

const finiteNonNeg = (v: number | undefined) =>
  v !== undefined && Number.isFinite(v) && v >= 0 ? v : undefined

/** One gcsim action as the writer's words ("attack:3" N3, "skill[hold=1]" hE) */
export function actionWords(
  action: GcsimAction,
  member: RotationMember,
  value: (e: GcsimExpr) => number | undefined,
  note: Note
): string[] {
  const { verb, line } = action
  const rawCount = action.count
  const count = Math.min(rawCount, MOST_REPEAT)
  if (rawCount > MOST_REPEAT && verb !== 'wait' && verb !== 'delay')
    note(line, `${member.name}: ${verb}:${rawCount} capped at ${MOST_REPEAT}`)
  const key = member.characterKey
  const said = `${verb}[${Object.entries(action.params)
    .map(([k, v]) => `${k}=${shortText(v)}`)
    .join(', ')}]`
  const params = new Map<string, number | undefined>()
  // (when Mizuki's clouds land decides what they Swirl and which one Revelation enhances)
  const clouds =
    key === 'YumemizukiMizuki' && (verb === 'skill' || verb === 'walk')
  for (const [k, v] of Object.entries(action.params)) {
    if (QUIET_PARAMS.has(k) && !(clouds && value(v) !== CLOUD_TRAVEL)) continue
    // ("collision=rand()>0.5": on half of them)
    if (
      v.kind === 'binary' &&
      v.op === '>' &&
      v.left.kind === 'call' &&
      v.left.name === 'rand'
    ) {
      const x = value(v.right)
      params.set(
        k,
        x === undefined || !Number.isFinite(x)
          ? undefined
          : Math.max(0, Math.min(1, 1 - x))
      )
    } else params.set(k, value(v))
  }
  const used = new Set<string>()
  const take = (k: string) => {
    used.add(k)
    return params.get(k)
  }
  const has = (k: string) => params.has(k)
  // (Gaming's Burst and plunges: how long Suanni Man Chai takes to come back)
  const manChaiDelay = () => {
    if (key !== 'Gaming' || !has('man_chai_delay')) return ''
    const frames = finiteNonNeg(take('man_chai_delay'))
    return frames && frames >= 1 ? `[man_chai_delay=${Math.round(frames)}]` : ''
  }
  let tokens: string[]
  switch (verb) {
    case 'attack': {
      if (!count) return []
      tokens = []
      for (let rem = count; rem > 0; ) {
        const n = Math.min(rem, MOST_NORMALS)
        tokens.push(`N${n}`)
        rem -= n
      }
      break
    }
    case 'skill': {
      let word = 'E'
      if (has('counter')) {
        const stacks = Math.max(
          0,
          Math.min(2, finiteNonNeg(take('counter')) ?? 0)
        )
        word = stacks ? `E[counter=${Math.round(stacks)}]` : 'E'
      } else if (has('short_hold') && take('short_hold')) {
        word = key === 'Kirara' ? 'hE[short]' : 'hE'
        if (key !== 'Kirara')
          note(line, `${member.name}: ${said} played as a hold (hE)`)
      } else if (has('hold')) word = take('hold') ? 'hE' : 'E'
      // (kqmsim's Doom names the member it unseals: the Skill plays it here as it can)
      if (key === 'Anastasya' && has('unseal')) take('unseal')
      if (has('recast') && take('recast')) {
        if (key === 'Fischl') word += '[recast]'
        else if (key !== 'Mavuika')
          note(line, `${member.name}: ${said} played as a Skill (E)`)
      }
      tokens = Array(count).fill(word)
      break
    }
    case 'burst':
      // (the stack of an N1 before it: Itto has it here by himself)
      if (key === 'AratakiItto' && has('prestack')) take('prestack')
      tokens = Array(count).fill(`Q${manChaiDelay()}`)
      break
    case 'charge': {
      let word = 'CA'
      if (key === 'Mavuika' && (has('hold') || has('final'))) {
        // (a turn is 45 frames, the most one `charge` is held on for, and hits after 42: a longer
        // hold is that many turns, as this writer's exports once had it)
        const hold = finiteNonNeg(take('hold')) ?? 0
        const spins = hold > 45 ? Math.round(hold / 45) : 0
        if (take('final')) word = spins ? `C${spins}F` : 'CF'
        else if (spins) word = `C${spins}`
        else if (hold && hold < 42) word = HELD_SPIN
      } else if (key === 'Sandrone' && has('frames')) {
        const frames = finiteNonNeg(take('frames')) ?? 180
        word = `CA[beams=${Math.max(1, Math.min(6, Math.floor(frames / 60)))}]`
      } else if (has('beams')) {
        const beams = finiteNonNeg(take('beams'))
        if (beams !== undefined) word = `CA[beams=${Math.round(beams)}]`
        else
          note(line, `${member.name}: ${said} played as a plain Charged Attack`)
      }
      if (has('early_cancel') && take('early_cancel')) word += '[cancel]'
      tokens = Array(count).fill(word)
      break
    }
    case 'aim': {
      let word = 'CA'
      if (has('bullets')) {
        const bullets = finiteNonNeg(take('bullets'))
        if (bullets !== undefined) word = `CA[bullets=${Math.round(bullets)}]`
        else
          note(line, `${member.name}: ${said} played as a plain Charged Attack`)
      }
      if (has('weakspot') && take('weakspot')) word += '[weakspot]'
      if (has('hold')) {
        const level = finiteNonNeg(take('hold'))
        if (level !== undefined && level < 2)
          note(
            line,
            `${member.name}: ${said} played as the fully charged shot (CA)`
          )
      }
      tokens = Array(count).fill(word)
      break
    }
    case 'high_plunge':
    case 'low_plunge': {
      let word = verb === 'high_plunge' ? 'HP' : 'LP'
      if (key === 'Alhaitham' && has('short') && take('short'))
        word += '[short]'
      if (has('collision')) {
        const share = finiteNonNeg(take('collision'))
        // (every plunge of hers has it here)
        if (key === 'Varesa' && share && share >= 1) word = 'P'
        else if (share)
          word +=
            share >= 1 ? '[collision]' : `[collision=${+share.toFixed(2)}]`
      }
      word += manChaiDelay()
      tokens = Array(count).fill(word)
      break
    }
    case 'dash': {
      let word = 'D'
      if (key === 'TravelerHydro' && has('pickup_droplets')) {
        const pickup = finiteNonNeg(take('pickup_droplets'))
        if (pickup !== undefined) word = `D[pickup=${Math.round(pickup)}]`
        else note(line, `${member.name}: ${said} played as a plain Dash`)
      }
      // (her bike's dash is cancelled into the next Charged Attack wherever the game allows it)
      if (key === 'Mavuika' && has('charge_cancel')) take('charge_cancel')
      tokens = Array(count).fill(word)
      break
    }
    case 'jump':
      tokens = Array(count).fill('J')
      break
    case 'walk': {
      const tries = clouds && finiteNonNeg(take('skip_ticks'))
      if (tries) {
        const walked = finiteNonNeg(take('f')) ?? 1
        tokens = [
          skippedTries(Math.round(tries)),
          `W${Math.max(1, Math.round(walked))}f`,
        ]
        break
      }
      const raw = has('f') ? take('f') : undefined
      const frames = finiteNonNeg(raw)
      if (has('f') && frames === undefined)
        note(line, `${member.name}: ${said} played as WK`)
      tokens = Array(count).fill(
        frames && frames > 0 ? `WK${Math.max(1, Math.round(frames))}f` : 'WK'
      )
      break
    }
    case 'swap':
      tokens = ['swap']
      break
    case 'wait':
    case 'delay': {
      const raw = has('f') ? take('f') : rawCount
      const frames = finiteNonNeg(raw)
      if (frames === undefined) {
        note(line, `${member.name}: ${said}: left out`)
        return []
      }
      tokens = frames > 0 ? [`W${Math.max(1, Math.round(frames))}f`] : []
      break
    }
    default:
      note(line, `${member.name}: "${verb}" is not an action here: left out`)
      return []
  }
  // (a movement after any action, as the writer reads it)
  if (has('movement')) {
    const movement = finiteNonNeg(take('movement'))
    if (movement === undefined)
      note(line, `${member.name}: ${said} played without movement`)
    else if (movement !== DEFAULT_MOVEMENT)
      tokens = tokens.map((t) => `${t}[movement=${movement}]`)
  }
  const ignored = [...params.keys()].filter((k) => !used.has(k))
  if (ignored.length)
    note(
      line,
      `${member.name}: ${verb}[${ignored.join(', ')}] is not read (played without it)`
    )
  return tokens
}
