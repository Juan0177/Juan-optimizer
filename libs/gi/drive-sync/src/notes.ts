import type { Device, Held } from './device'
import type { Changes, Texts } from './entries'
import { isSameText } from './json'
import { changesIn, hasNone, packedChanges, unpack } from './pack'
import { readsAllOf } from './site'
import type { SlotNotes, SlotState } from './store'
import type { Env } from './sync'
import { allIn, isAmong, lineOf, type Slot, type Version } from './versions'

/*
 * What this device knows of each database from its last round: it is what tells what was changed
 * here since then.
 */

export interface Notes {
  get(slot: Slot): Promise<SlotNotes | undefined>
  set(slot: Slot, notes: SlotNotes): Promise<void>
}

/** What a slot had after the last round: here, and as Drive has it */
export interface Base {
  before: Texts
  drive: Texts
  /** The teams that only their pages changed since then (see `isChanged`) */
  byPages?: Map<string, string>
}

/** Notes which databases may lack their last changes, before anything is signed again */
export async function noteCutOff(
  device: Device,
  notes: Notes,
  slots: readonly Slot[]
) {
  const signs = device.signs()
  const checked = (state: SlotState | undefined) =>
    state && state.signs > signs ? { ...state, isCutOff: true } : state
  for (const slot of slots) {
    const { state, sending } = (await notes.get(slot)) ?? {}
    if (Math.max(state?.signs ?? 0, sending?.signs ?? 0) > signs)
      await notes.set(slot, {
        state: checked(state),
        sending: checked(sending),
      })
  }
}

/** What was noted of a slot, where that still holds */
export async function stateOf(
  { notes, account, device }: Env,
  slot: Slot,
  versions: readonly Version[]
): Promise<SlotState | undefined> {
  const { state, sending } = (await notes.get(slot)) ?? {}
  const arrived =
    sending &&
    lineOf(versions, slot).filter((v) =>
      isAmong({ id: sending.version }, allIn(v))
    )
  const last = arrived?.length
    ? {
        ...sending!,
        file: arrived.find(({ id }) => id === sending!.version)?.file,
      }
    : state
  if (last?.account !== account || last.mark !== (await device.mark()))
    return undefined
  return last.behind && last.behind.id === device.taken(slot)
    ? { ...last, behind: undefined }
    : last
}

export async function note(env: Env, slot: Slot, state: SlotState, base: Base) {
  const signed = { ...state, signs: await env.device.sign() }
  await env.notes.set(slot, { state: signed })
  remember(env, slot, signed, base)
}
export function remember(env: Env, slot: Slot, state: SlotState, base: Base) {
  if (slot === env.device.activeSlot())
    env.recent.set(slot, { byPages: new Map(), ...base, state })
}

/**
 * Whether this version of the site reads what was noted otherwise than the one that did it: more of
 * what Drive has, or less. That is no change made here
 */
export const isReadAnew = (
  { dbVersion, reader, own }: SlotState,
  { device, site }: Env
) =>
  dbVersion !== device.dbVersion() ||
  (reader !== site && (!hasNone(own) || !readsAllOf(site, reader)))

export async function baseOf(
  env: Env,
  slot: Slot,
  state: SlotState,
  held: Held
): Promise<Base> {
  const { recent, device } = env
  const last = recent.get(slot)
  if (
    last?.state.version === state.version &&
    last.state.savedAt === state.savedAt &&
    last.state.behind?.id === state.behind?.id
  )
    return last
  const drive = await unpack(state.packed, held.texts)
  const before = new Map(drive)
  const own = await changesIn(state.behind?.own ?? state.own, held.texts)
  for (const [key, text] of own)
    if (text === null) before.delete(key)
    else before.set(key, text)
  if (!isReadAnew(state, env)) return { before, drive }
  return {
    before: device.opened(slot, before, state.dbVersion),
    drive: device.upToDate(drive, state.dbVersion),
  }
}

/** What `next` holds otherwise than `texts` */
export function ownIn(next: Texts, texts: Texts) {
  const own: Changes = []
  for (const key of new Set([...next.keys(), ...texts.keys()]))
    if (!isSameText(next.get(key), texts.get(key)))
      own.push([key, next.get(key) ?? null])
  return packedChanges(own)
}
