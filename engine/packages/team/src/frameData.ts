import type {
  ActionFrameEdit,
  FrameData,
  FrameKind,
} from '@genshin-optimizer/engine/sim'
import { PARTICLE_ROW } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const frames = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const cancels: FrameKind[] = [
  'skill',
  'burst',
  'normal',
  'charged',
  'plunge',
  'dash',
  'jump',
  'wait',
  'swap',
]

function readEdit(value: unknown) {
  if (!record(value)) return
  const edit: ActionFrameEdit = {}
  if (frames(value['frames'])) edit.frames = value['frames']
  if (frames(value['hitDelay'])) edit.hitDelay = value['hitDelay']
  if (record(value['framesInto'])) {
    for (const kind of cancels) {
      const f = value['framesInto'][kind]
      if (frames(f)) (edit.framesInto ??= {})[kind] = f
    }
  }
  if (frames(value['travel']) && value['travel'] <= 600)
    edit.travel = value['travel']
  if (record(value['hitlag'])) {
    for (const [key, f] of Object.entries(value['hitlag']))
      if (/^\d{1,2}\.\d{1,2}$/.test(key) && frames(f) && f <= 60)
        (edit.hitlag ??= {})[key] = f
  }
  return Object.keys(edit).length ? edit : undefined
}

// Old profiles have no flight or hitlag overrides. Leave both absent so kit defaults stay live.
export function parseFrameData(raw: string | null): FrameData {
  const out: FrameData = {}
  if (!raw) return out
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return out
  }
  if (!record(data)) return out
  for (const [member, rows] of Object.entries(data)) {
    if (!/^[A-Z][a-zA-Z0-9]*$/.test(member) || !record(rows)) continue
    for (const [key, row] of Object.entries(rows)) {
      if (key === PARTICLE_ROW) {
        const travel = readEdit(row)?.travel
        if (travel !== undefined)
          (out[member as CharacterKey] ??= {})[key] = { travel }
        continue
      }
      if (
        !/^(skill(Hold)?|burst|normal\d+|charged|dash|jump|plunge)(@[\w-]+)?(:[\w-]+)?$/.test(
          key
        )
      )
        continue
      const edit = readEdit(row)
      if (edit) (out[member as CharacterKey] ??= {})[key] = edit
    }
  }
  return out
}
