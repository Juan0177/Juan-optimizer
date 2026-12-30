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
export const MOST_SEARCH_SECONDS = 300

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

export const enemyInput = z.object({
  level: z.int().min(1).max(200).optional().describe('Default 100'),
  resistance: z
    .number()
    .min(-200)
    .max(200)
    .optional()
    .describe('To every element and Physical, percent. Default 10'),
})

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
  enemy: enemyInput.optional(),
})

export type TeamInput = z.infer<typeof teamInput>
export type MemberInput = z.infer<typeof memberInput>
