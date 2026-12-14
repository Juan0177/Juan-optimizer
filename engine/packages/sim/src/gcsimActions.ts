import type { GcsimAction, GcsimExpr } from './gcsimScript'
import type { Note } from './gcsimSteps'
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

/** One gcsim action as the writer's words ("attack:3" N3, "skill[hold=1]" hE) */
export function actionWords(
  action: GcsimAction,
  member: RotationMember,
  value: (e: GcsimExpr) => number | undefined,
  note: Note
): string[] {
  const { verb, count, line } = action
  const key = member.characterKey
  const said = `${verb}[${Object.entries(action.params)
    .map(([k, v]) => `${k}=${shortText(v)}`)
    .join(', ')}]`
  const params = new Map<string, number | undefined>()
  for (const [k, v] of Object.entries(action.params)) {
    if (QUIET_PARAMS.has(k)) continue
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
        x === undefined ? undefined : Math.max(0, Math.min(1, 1 - x))
      )
    } else params.set(k, value(v))
  }
  const used = new Set<string>()
  const take = (k: string) => {
    used.add(k)
    return params.get(k)
  }
  const has = (k: string) => params.has(k)
  let tokens: string[]
  switch (verb) {
    case 'attack':
      if (!count) return []
      tokens = [`N${Math.min(count, MOST_NORMALS)}`]
      if (count > MOST_NORMALS)
        tokens.push(`N${Math.min(count - MOST_NORMALS, MOST_NORMALS)}`)
      if (params.get('movement') !== undefined)
        tokens[0] += `[movement=${take('movement')}]`
      break
    case 'skill': {
      let word = 'E'
      if (has('counter')) {
        const stacks = Math.max(0, Math.min(2, take('counter') ?? 0))
        word = stacks ? `hE[stacks=${stacks}]` : 'E'
      } else if (has('short_hold') && take('short_hold')) {
        word = key === 'Kirara' ? 'hE[short]' : 'hE'
        if (key !== 'Kirara')
          note(line, `${member.name}: ${said} played as a hold (hE)`)
      } else if (has('hold')) word = take('hold') ? 'hE' : 'E'
      if (has('recast') && take('recast')) {
        if (key === 'Fischl') word += '[recast]'
        else if (key !== 'Mavuika')
          note(line, `${member.name}: ${said} played as a Skill (E)`)
      }
      tokens = Array(count).fill(word)
      break
    }
    case 'burst':
      tokens = Array(count).fill('Q')
      break
    case 'charge': {
      let word = 'CA'
      if (key === 'Mavuika' && (has('hold') || has('final'))) {
        const hold = take('hold')
        const spins = hold ? Math.max(1, Math.round(hold / 45)) : 0
        word = `C${spins || ''}${take('final') ? 'F' : ''}` || 'CA'
        if (word === 'C') word = 'CA'
      } else if (key === 'Sandrone' && has('frames')) {
        const frames = take('frames') ?? 180
        word = `CA[beams=${Math.max(1, Math.min(6, Math.floor(frames / 60)))}]`
      } else if (has('beams')) word = `CA[beams=${take('beams')}]`
      if (has('early_cancel') && take('early_cancel')) word += '[cancel]'
      tokens = Array(count).fill(word)
      break
    }
    case 'aim': {
      let word = 'CA'
      if (has('bullets')) word = `CA[bullets=${take('bullets')}]`
      if (has('weakspot') && take('weakspot')) word += '[weakspot]'
      if (has('hold')) {
        const level = take('hold')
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
        const share = take('collision')
        if (share)
          word +=
            share >= 1 ? '[collision]' : `[collision=${+share.toFixed(2)}]`
      }
      tokens = Array(count).fill(word)
      break
    }
    case 'dash': {
      let word = 'D'
      if (key === 'TravelerHydro' && has('pickup_droplets'))
        word = `D[pickup=${take('pickup_droplets')}]`
      tokens = Array(count).fill(word)
      break
    }
    case 'jump':
      tokens = Array(count).fill('J')
      break
    case 'walk': {
      const frames = has('f') ? take('f') : undefined
      tokens = Array(count).fill(frames ? `WK${Math.round(frames)}f` : 'WK')
      break
    }
    case 'swap':
      tokens = ['swap']
      break
    case 'wait':
    case 'delay': {
      const frames = has('f') ? take('f') : count
      tokens = frames ? [`W${Math.round(frames)}f`] : []
      break
    }
    default:
      note(line, `${member.name}: "${verb}" is not an action here: left out`)
      return []
  }
  // (a movement after any action, as the writer reads it)
  const movement = take('movement')
  if (verb !== 'attack' && movement !== undefined)
    tokens = tokens.map((t) => `${t}[movement=${movement}]`)
  const ignored = [...params.keys()].filter((k) => !used.has(k))
  if (ignored.length)
    note(
      line,
      `${member.name}: ${verb}[${ignored.join(', ')}] is not read (played without it)`
    )
  return tokens
}
