import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allCharacterKeys,
  allElementKeys,
  allWeaponKeys,
} from '@genshin-optimizer/gi/consts'
import { z } from 'zod'
import type { TeamOptAttack } from './TeamOpt'

const character = z.enum(allCharacterKeys)
const frame = z.number().nonnegative()
const amount = z.number()
const event = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('particle'),
    frame,
    amount: amount.nonnegative(),
    catcher: character,
    element: z.enum(allElementKeys).optional(),
    variance: amount.min(0).max(1).optional(),
    /** Whose Skill (or turret) made them */
    source: character.optional(),
    /** A turret's (or a Skill's that gives them over time): made whatever the party does */
    turret: z.literal(true).optional(),
  }),
  z.object({
    kind: z.literal('flat'),
    frame,
    amount,
    character,
    giver: character.optional(),
  }),
  z.object({
    kind: z.literal('burst'),
    frame,
    amount: amount.nonnegative(),
    character,
    drainDelay: frame.optional(),
    /** Written optional ("Q?") or played as a fallback ("tE/Q"): left out, not waited for, when short of Energy */
    optional: z.literal(true).optional(),
    /** The frames an optional one waits for its Energy before it is left out ("Q?1") */
    patience: frame.optional(),
  }),
  z.object({
    kind: z.literal('favonius'),
    frame,
    character,
    /** Its hit's CRIT context: its key in the trace's `critHits` and the calculator's `favoniusCrit` */
    crit: z.string().optional(),
  }),
  z.object({
    kind: z.literal('weapon'),
    frame,
    character,
    weapon: z.enum(allWeaponKeys),
  }),
  /** A set's 4 pieces take Energy (Shimenawa's Reminiscence), from a build wearing them */
  z.object({
    kind: z.literal('setDrain'),
    frame,
    amount: amount.nonnegative(),
    character,
    set: z.enum(allArtifactSetKeys),
  }),
  z.object({ kind: z.literal('resonance'), frame, catcher: character }),
  z.object({ kind: z.literal('nightsoul'), frame }),
])
export const energyTraceSchema = z.object({
  members: z.array(character),
  frames: frame.positive(),
  repeat: z.boolean(),
  active: z.array(z.object({ frame, character })),
  events: z.array(event),
  /** Optional casts whose default cadence has yet to be replayed. */
  pendingOptional: z.array(character).optional(),
  /** Burst cadence used to play the repeating rotation. */
  cadence: z.partialRecord(character, z.number().nonnegative()).optional(),
  /** A whole steady run: the frame its counted rotations start (late arrivals kept past the end). */
  countedFrom: frame.optional(),
  /** How long the members' particles travel, where a player set it (Favonius' come later). */
  particleTravel: z.partialRecord(character, frame).optional(),
})
export const energyTimelineSchema = z.object({
  rotation: energyTraceSchema.optional(),
  opening: energyTraceSchema.optional(),
})
export type TeamEnergyEvent = z.infer<typeof event>
/** A Favonius hit's CRIT context: who deals it and its attack (buff states, reaction contributors) */
export interface TeamEnergyCritHit {
  key: string
  characterKey: CharacterKey
  attack: TeamOptAttack
}
export type TeamEnergyTrace = z.infer<typeof energyTraceSchema> & {
  /**
   * Its Favonius hits' CRIT contexts, what their chances are worked out from for some builds:
   * kept while it is in use, never saved (its events keep their keys)
   */
  critHits?: TeamEnergyCritHit[]
}
export type TeamEnergyTimeline = {
  rotation?: TeamEnergyTrace
  opening?: TeamEnergyTrace
}
