import { z } from 'zod'

/*
 * What agents write teams in. Names are taken as players write them; numbers are as the game shows
 * them (46.6 for 46.6%).
 */

const DMG_BONUSES = [
  'pyro_dmg_',
  'hydro_dmg_',
  'electro_dmg_',
  'cryo_dmg_',
  'anemo_dmg_',
  'geo_dmg_',
  'dendro_dmg_',
  'physical_dmg_',
] as const

/** The longest a rotation search may run (s) */
export const MOST_SEARCH_SECONDS = 900

const refinement = z.int().min(1).max(5)
const ascension = z.int().min(0).max(6).optional()
const amount = z.number().min(0)

export const weaponInput = z.object({
  name: z.string().describe('e.g. "Staff of Homa" or "Homa"'),
  refinement: refinement.optional().describe('Default 1; 5 for 3★ and 4★'),
  level: z.int().min(1).max(90).optional().describe('Default 90'),
  ascension,
})

export const artifactsInput = z.object({
  sets: z
    .record(z.string(), z.int().min(1).max(5))
    .optional()
    .describe('Pieces per set, e.g. {"Emblem of Severed Fate": 4}'),
  sands: z
    .enum(['hp_', 'atk_', 'def_', 'eleMas', 'enerRech_'])
    .optional()
    .describe('Main stat'),
  goblet: z.enum(['hp_', 'atk_', 'def_', 'eleMas', ...DMG_BONUSES]).optional(),
  circlet: z
    .enum(['hp_', 'atk_', 'def_', 'eleMas', 'critRate_', 'critDMG_', 'heal_'])
    .optional(),
  substats: z
    .partialRecord(
      z.enum([
        'hp',
        'hp_',
        'atk',
        'atk_',
        'def',
        'def_',
        'eleMas',
        'enerRech_',
        'critRate_',
        'critDMG_',
      ]),
      amount
    )
    .optional()
    .describe('Totals over all five pieces, main stats not counted'),
  pieces: z
    .partialRecord(
      z.enum(['flower', 'plume', 'sands', 'goblet', 'circlet']),
      z.object({
        rarity: z.int().min(3).max(5),
        level: z.int().min(0).max(20),
      })
    )
    .optional()
    .describe('Only slots that are not 5★ +20 (4★ +16 for four of a 4★ set)'),
})

export const statsInput = z.partialRecord(
  z.enum([
    'hp',
    'atk',
    'def',
    'eleMas',
    'enerRech_',
    'critRate_',
    'critDMG_',
    'heal_',
    ...DMG_BONUSES,
  ]),
  amount
)

export const memberInput = z.object({
  character: z
    .string()
    .describe(
      'Name, e.g. "Raiden". The Traveler with an element: "Traveler Pyro"'
    ),
  constellation: z.int().min(0).max(6).optional(),
  level: z.int().min(1).max(100).optional().describe('Default 90'),
  ascension: ascension.describe(
    'Default: the most its level allows (80 is 80/90)'
  ),
  talents: z
    .partialRecord(z.enum(['auto', 'skill', 'burst']), z.int().min(1).max(10))
    .optional()
    .describe('Levels without constellation bonuses. Default 10'),
  weapon: weaponInput.optional(),
  artifacts: artifactsInput.optional(),
  stats: statsInput
    .optional()
    .describe(
      'Instead of artifact stats: totals on the character screen, e.g. {atk: 2100, critRate_: 70}. Give weapon and sets too'
    ),
  equipped: z
    .boolean()
    .optional()
    .describe('true: with the levels and gear the player’s own one has'),
})

const ELEMENTS = [
  'pyro',
  'hydro',
  'electro',
  'cryo',
  'anemo',
  'geo',
  'dendro',
  'physical',
] as const

const resistance = z.number().min(-200).max(200)
const percent = z.number().min(0).max(100)

export const enemyInput = z.object({
  boss: z
    .string()
    .optional()
    .describe(
      'A Stygian Onslaught boss, e.g. "Wavebinder". Its level, resistances and HP come with it'
    ),
  difficulty: z
    .enum(['fearless', 'dire'])
    .optional()
    .describe("The boss's. Default dire (level 110); fearless is 105"),
  phase: z
    .string()
    .optional()
    .describe('To see a boss at another phase than its main one: "weakened"'),
  level: z.int().min(1).max(200).optional().describe('Default 100'),
  resistance: resistance
    .optional()
    .describe('To every element and Physical, percent. Default 10'),
  resistances: z
    .partialRecord(z.enum(ELEMENTS), resistance)
    .optional()
    .describe('To single elements, where they differ: {"pyro": 70}'),
  hp: z.number().min(1).max(1e12).optional().describe('For the time it lasts'),
  defenseReduction: percent.optional(),
  defenseIgnore: percent.optional(),
  freezeImmune: z.boolean().optional().describe('Default false'),
  innateAura: z
    .enum(['pyro', 'hydro', 'electro', 'cryo', 'dendro'])
    .optional()
    .describe('An element it always carries, as a slime does'),
})

export const fightInput = z.object({
  mode: z
    .enum(['abyss', 'stygian'])
    .optional()
    .describe(
      'stygian: no Energy particles from enemies, and a start with empty Energy. Default abyss, or stygian against a "boss"'
    ),
  startingEnergy: z
    .enum(['full', 'empty'])
    .optional()
    .describe("Default: the mode's"),
  startingHp: z
    .record(z.string(), z.number().min(1).max(100))
    .optional()
    .describe('Percent of Max HP by member. Default 100'),
  rotationsCounted: z
    .int()
    .min(1)
    .max(6)
    .optional()
    .describe(
      'DPS over the first this many rotations of the fight. Default: over later ones, once it is steady'
    ),
  openerCounted: z
    .boolean()
    .optional()
    .describe('With rotationsCounted: the opener is one of them'),
  playerSkill: z
    .enum(['pro', 'normal', 'casual'])
    .optional()
    .describe(
      'Who plays. Default pro: every input as early as it can be; normal and casual press them later, as most players do'
    ),
  ping: z.int().min(0).max(500).optional().describe('ms. Default 100'),
  enemyParticles: z
    .number()
    .min(0)
    .max(1000)
    .optional()
    .describe('Energy particles the enemies drop over clearTime. Default 9'),
  clearTime: z.number().min(1).max(3600).optional().describe('s. Default 90'),
  particleLuck: z
    .enum(['average', 'safe', 'worst'])
    .optional()
    .describe('How many particles Skills are counted on to make. Default safe'),
  wardSeconds: z
    .number()
    .min(1)
    .max(60)
    .optional()
    .describe("Radiant Moongecko: s to break its Anchor's ward"),
  healSeconds: z
    .number()
    .min(-1)
    .max(40)
    .optional()
    .describe('Radiant Moongecko: s to heal out of its Cocoon; -1: never'),
  summonDefeated: z
    .boolean()
    .optional()
    .describe('What a boss summons is defeated in time'),
  blastShield: z
    .enum(['geoElectro', 'other', 'none'])
    .optional()
    .describe("The shield up as a boss's big attack lands"),
  hitsTaken: z
    .int()
    .min(0)
    .max(20)
    .optional()
    .describe('Attacks that land each time a boss heals from them'),
})

export const buffsInput = z.record(z.string(), z.record(z.string(), z.number()))

/** Where weapons come from, as far as their refinement goes by it */
const WEAPON_GROUPS = [
  'battlePass',
  'limited4',
  'standard4',
  'limited5',
  'standard5',
] as const
export type WeaponGroupInput = (typeof WEAPON_GROUPS)[number]

export const fillInput = z.object({
  artifacts: z
    .enum(['casual', 'kqms', 'good', 'great', 'top', 'perfect'])
    .optional()
    .describe(
      'How good they are, weakest first. Default kqms (KQM Standards); casual is an average player, perfect the best possible'
    ),
  limitedWeapons: z
    .boolean()
    .optional()
    .describe('Weapons of limited banners too. Default false'),
  leaveOut: z
    .array(z.string())
    .max(60)
    .optional()
    .describe('Weapons and artifact sets nobody gets'),
  refinements: z
    .partialRecord(z.enum(WEAPON_GROUPS), refinement)
    .optional()
    .describe('Default 5 for limited4 and standard4, else 1'),
})
export type FillInput = z.infer<typeof fillInput>

const rotationText = z.string().max(5000)

export const teamInput = z.object({
  members: z.array(memberInput).min(1).max(4),
  rotation: rotationText
    .optional()
    .describe(
      'One loop, e.g. "Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Raiden Q N4C N4C". See get_guide "rotation"'
    ),
  opener: rotationText
    .optional()
    .describe('First rotation, when it differs from the loop'),
  enemy: enemyInput
    .optional()
    .describe('Default: one enemy of level 100 with 10% resistance'),
  fight: fightInput
    .optional()
    .describe('How the fight starts and is played. Give only what was asked'),
  buffs: buffsInput
    .optional()
    .describe(
      'Extra stats (food, blessings) of a member or the "team": {"team": {"atk_": 20}}. Names: get_guide "stats"'
    ),
  fill: fillInput
    .optional()
    .describe('How the weapons and artifacts not given are chosen'),
})

/** A schema without its descriptions: what it takes stays the same */
function bare(schema: z.ZodType): z.ZodType {
  if (schema instanceof z.ZodOptional)
    return bare(schema.unwrap() as z.ZodType).optional()
  if (schema instanceof z.ZodObject)
    return z.object(
      Object.fromEntries(
        Object.entries(schema.shape).map(([key, value]) => [
          key,
          bare(value as z.ZodType),
        ])
      )
    )
  if (schema instanceof z.ZodArray)
    return schema.clone({
      ...schema.def,
      element: bare(schema.element as z.ZodType),
    })
  return schema.clone()
}

/**
 * The same team for the tools beside simulate_team, which has it explained: every chat carries the
 * whole list of tools, so each thing is said once
 */
export const sameTeamInput = z.object({
  members: (
    bare(teamInput.shape.members) as typeof teamInput.shape.members
  ).describe('This and the rest of the team: as simulate_team explains it'),
  rotation: bare(teamInput.shape.rotation) as typeof teamInput.shape.rotation,
  opener: bare(teamInput.shape.opener) as typeof teamInput.shape.opener,
  enemy: bare(teamInput.shape.enemy) as typeof teamInput.shape.enemy,
  fight: bare(teamInput.shape.fight) as typeof teamInput.shape.fight,
  buffs: bare(teamInput.shape.buffs) as typeof teamInput.shape.buffs,
  fill: bare(teamInput.shape.fill) as typeof teamInput.shape.fill,
})

/** A schema without its limits */
function unlimited(schema: z.ZodType): z.ZodType {
  const said = (plain: z.ZodType) =>
    schema.description ? plain.describe(schema.description) : plain
  if (schema instanceof z.ZodNumber) return said(z.number())
  if (schema instanceof z.ZodString) return said(z.string())
  if (schema instanceof z.ZodOptional)
    return said(unlimited(schema.unwrap() as z.ZodType).optional())
  if (schema instanceof z.ZodObject)
    return said(
      z.object(
        Object.fromEntries(
          Object.entries(schema.shape).map(([key, value]) => [
            key,
            unlimited(value as z.ZodType),
          ])
        )
      )
    )
  if (schema instanceof z.ZodArray)
    return said(z.array(unlimited(schema.element as z.ZodType)))
  if (schema instanceof z.ZodRecord) {
    const valueType = unlimited(schema.valueType as z.ZodType)
    return said(
      schema.keyType instanceof z.ZodString
        ? z.object({}).catchall(valueType)
        : schema.clone({ ...schema.def, valueType })
    )
  }
  return schema
}

/**
 * A tool's input as its agents are told it: what is said of a team is short, for simulate_team has
 * its limits. A call is still checked against them all
 */
export const toldInput = (input: z.ZodObject): z.ZodObject =>
  z.object(
    Object.fromEntries(
      Object.entries(input.shape).map(([key, value]) => [
        key,
        key in sameTeamInput.shape
          ? unlimited(value as z.ZodType)
          : (value as z.ZodType),
      ])
    )
  )

const standardMember = memberInput.omit({ stats: true }).extend({
  artifacts: artifactsInput.omit({ substats: true, pieces: true }).optional(),
})
/** …for a tool that finds everyone's builds again, with standard substats */
export const standardTeamInput = sameTeamInput.extend({
  members: (
    bare(z.array(standardMember).min(1).max(4)) as z.ZodArray<
      typeof standardMember
    >
  ).describe(
    'As simulate_team explains it, but the substats are always standard ones'
  ),
})

const energyFight = fightInput.pick({
  mode: true,
  startingEnergy: true,
  enemyParticles: true,
  clearTime: true,
  particleLuck: true,
  playerSkill: true,
  ping: true,
})
const energyMember = memberInput
  .pick({ character: true, constellation: true, weapon: true })
  .extend({
    artifacts: artifactsInput.pick({ sets: true }).optional(),
    critRate: z.number().min(0).max(100).optional(),
  })
/** …for `energy_recharge`: of a build only what gives or takes Energy */
export const energyInput = z.object({
  members: (
    bare(z.array(energyMember).min(1).max(4)) as z.ZodArray<typeof energyMember>
  ).describe(
    'Fewer than four without a rotation: answered for each known team with them. critRate: of who holds a Favonius weapon, default 50'
  ),
  rotation: sameTeamInput.shape.rotation,
  opener: sameTeamInput.shape.opener,
  fight: (bare(energyFight) as typeof energyFight).optional(),
})

/** What `optimize_artifacts` finds a member's artifacts within */
export const limitsInput = z.object({
  sets: z
    .array(z.string())
    .max(20)
    .optional()
    .describe('Only 4 pieces of one of these, or 2 + 2'),
  sands: z.array(artifactsInput.shape.sands.unwrap()).optional(),
  goblet: z.array(artifactsInput.shape.goblet.unwrap()).optional(),
  circlet: z.array(artifactsInput.shape.circlet.unwrap()).optional(),
  minStats: z
    .partialRecord(
      z.enum(['hp', 'atk', 'def', 'eleMas', 'critRate_', 'critDMG_', 'heal_']),
      amount
    )
    .optional()
    .describe('Team buffs count. Energy Recharge comes from the rotation'),
})
export type LimitsInput = z.infer<typeof limitsInput>

export type TeamInput = z.infer<typeof teamInput>
export type MemberInput = z.infer<typeof memberInput>
