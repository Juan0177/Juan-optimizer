import { z } from 'zod'
import { en } from 'zod/locales'
import {
  artifactsInput,
  energyInput,
  limitsInput,
  MOST_SEARCH_SECONDS,
  memberInput,
  sameTeamInput,
  standardTeamInput,
  statsInput,
  teamInput,
  toldInput,
  weaponInput,
} from './inputs'
import type { AgentToolDef } from './types'

export type { MemberInput, TeamInput } from './inputs'
export type {
  AgentAnswer,
  AgentGear,
  AgentPicture,
  AgentProgress,
  AgentToolDef,
} from './types'
export { AgentError } from './types'

export { artifactsInput, memberInput, statsInput, teamInput, weaponInput }

// (zod sets its English messages in a module bundlers leave out: every mistake was "Invalid input")
z.config(en())

const tool = <Name extends string, Input extends z.ZodObject>(
  def: AgentToolDef<Name, Input>
) => def

/** One for a team answered before: agents name the team, and need not write it again */
const teamTool = <Name extends string, Options extends z.ZodRawShape>({
  options,
  ...def
}: Omit<AgentToolDef<Name>, 'input' | 'options'> & { options: Options }) =>
  tool({
    ...def,
    input: standardTeamInput.extend(options),
    options: z.object(options),
  })

/** …for that team as it was played, with the builds it had */
const playedTool = <Name extends string, Options extends z.ZodRawShape>({
  options,
  ...def
}: Omit<AgentToolDef<Name>, 'input' | 'options' | 'takesBuilds'> & {
  options: Options
}) =>
  tool({
    ...def,
    input: sameTeamInput.extend(options),
    options: z.object(options),
    takesBuilds: true,
  })

/** What an agent gives a tool */
export const givenInput = ({ input, options }: AgentToolDef): z.ZodObject => {
  if (options)
    return z.object({
      team: z.string().describe('The name in its answer, e.g. "team-3"'),
      ...options.shape,
    })
  return input === teamInput ? input : toldInput(input)
}

const kinds = ['character', 'weapon', 'artifact set'] as const

/** What an agent can do with Stellar Optimizer (each description fits a browser's 500 characters) */
export const agentTools = {
  simulate_team: tool({
    name: 'simulate_team',
    title: 'Simulate a team',
    description:
      "Use this when someone wants a Genshin Impact team's DPS, compares teams, weapons, artifact sets, constellations or rotations, or asks how much Energy Recharge a member needs. Plays the rotation hit by hit; returns DPS, each member's share, stats and ER needs. Only names are required: missing builds are filled with KQM-standard ones, a missing rotation with a known or generated one. To compare, call it once per variant, changing one thing.",
    input: teamInput,
    isHeavy: true,
  }),
  rank_builds: tool({
    name: 'rank_builds',
    title: 'Rank weapons and artifact sets',
    description:
      "Use this when someone asks for the best weapon, artifact set or main stats for a Genshin Impact character. Ranks them for one member of a team by the team's DPS, with KQM-standard artifacts and everyone's Energy needs met, and says where each weapon comes from. Give that member only a weapon or only a set to rank the other with it. Not for a player's own artifacts: use optimize_artifacts for those.",
    input: sameTeamInput.extend({
      rankFor: z.string().describe('The member whose options are ranked'),
      top: z
        .int()
        .min(1)
        .max(30)
        .optional()
        .describe('How many of each. Default 10'),
    }),
    isHeavy: true,
  }),
  rank_upgrades: teamTool({
    name: 'rank_upgrades',
    title: 'Rank constellations and signature weapons',
    description:
      'Use this when someone asks what to pull next for a Genshin Impact team: a constellation or a signature weapon, for whom, and how much DPS it adds. For a team simulated here with the constellations and weapons they have now: ranks every way to spend one pull, then two and so on, each with KQM-standard builds found again for it. Takes a minute or more: tell the player.',
    options: {
      pulls: z
        .int()
        .min(1)
        .max(6)
        .optional()
        .describe(
          'The most constellations and weapon copies to spend. Default 2; each more takes longer'
        ),
      pullFor: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Only these members. Default: every limited 5★'),
      fourStars: z
        .boolean()
        .optional()
        .describe('Constellations of 4★ members too. Default false'),
      weapons: z
        .boolean()
        .optional()
        .describe('Weapons too, not only constellations. Default true'),
      pullWeapons: z
        .record(z.string(), z.string())
        .optional()
        .describe(
          'A weapon to pull for a member in place of its signature: {"Hu Tao": "Staff of the Scarlet Sands"}'
        ),
    },
    isHeavy: true,
    sharesWork: true,
  }),
  compare_bursts: teamTool({
    name: 'compare_bursts',
    title: 'Compare how often Bursts are used',
    description:
      "Use this when someone asks whether a Burst is worth its Energy Recharge: used every rotation, every 2nd or 3rd, or never. For a team simulated here: compares each member's options, and combinations of them, each with KQM-standard builds that have just the Energy Recharge it needs. Takes up to a minute: tell the player.",
    options: {
      who: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Only these members’ Bursts. Default: everyone’s'),
      seconds: z
        .int()
        .min(10)
        .max(MOST_SEARCH_SECONDS)
        .optional()
        .describe(
          'How long to compare. Default 30; the likely best come first'
        ),
    },
    isHeavy: true,
    sharesWork: true,
  }),
  compare_teammates: teamTool({
    name: 'compare_teammates',
    title: 'Compare teammates and investments',
    description:
      "Use this when someone asks who fits best in a Genshin Impact team, or how it does with other characters, constellations or signature weapons. For a team simulated here: makes every team of its members and the candidates, each with KQM-standard builds of its own and the newcomer's usual steps in the rotation, and ranks them by DPS. Takes up to a minute or two: tell the player.",
    options: {
      candidates: z
        .array(z.string())
        .max(8)
        .optional()
        .describe('Characters who could take a place in the team'),
      keep: z
        .array(z.string())
        .max(4)
        .optional()
        .describe(
          'Members who stay in every team. Default: the main DPS, or all without candidates'
        ),
      constellations: z
        .record(z.string(), z.array(z.int().min(0).max(6)).min(1).max(7))
        .optional()
        .describe('To compare someone at: {"Bennett": [0, 1, 6]}'),
      signatures: z
        .record(z.string(), z.array(z.int().min(0).max(5)).min(1).max(6))
        .optional()
        .describe(
          'Refinements of their signature weapon to compare, 0 is without it: {"Hu Tao": [0, 1]}'
        ),
      seconds: z
        .int()
        .min(10)
        .max(MOST_SEARCH_SECONDS)
        .optional()
        .describe('How long to compare. Default 60; fewest changes come first'),
    },
    isHeavy: true,
    sharesWork: true,
  }),
  stat_sensitivity: playedTool({
    name: 'stat_sensitivity',
    title: 'What raises the damage most',
    description:
      "Use this when someone asks which stats, talents or levels to raise for a Genshin Impact team, or what one more CRIT Rate, ATK or Elemental Mastery roll is worth. For a team simulated here, with the builds it was played with: how much one more substat roll, talent level or character level of each member adds to the team's DPS.",
    options: {
      who: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Only these members. Default: everyone'),
    },
    isHeavy: true,
  }),
  list_attacks: playedTool({
    name: 'list_attacks',
    title: 'List every attack and its damage',
    description:
      'Use this when someone asks what an attack hits for, what makes up the damage of a Genshin Impact team, or how the DPS changes if an attack hits more or less often, reacts or crits. For a team simulated here: each attack with its hits per rotation, damage on average, without and with a CRIT, reaction and share; on request every single hit in order.',
    options: {
      who: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Only these members’ attacks. Default: everyone’s'),
      everyHit: z
        .boolean()
        .optional()
        .describe('Also each hit of one rotation, with its time'),
      change: z
        .array(
          z.object({
            character: z.string(),
            attack: z.string().describe('Its name in this tool’s answer'),
            hits: z
              .number()
              .min(0)
              .max(1000)
              .optional()
              .describe('Per rotation'),
            reaction: z
              .enum(['vaporize', 'melt', 'spread', 'aggravate', 'none'])
              .optional(),
            crits: z.enum(['average', 'always', 'never']).optional(),
          })
        )
        .max(20)
        .optional()
        .describe('Counts the DPS again with these attacks changed'),
    },
    isHeavy: true,
  }),
  export_gcsim: playedTool({
    name: 'export_gcsim',
    title: 'Write a gcsim config',
    description:
      'Use this when someone wants a Genshin Impact team as a gcsim config, or to check a result in gcsim or the KQM sim. For a team simulated here: the text to paste into gcsim.app or sim.kqm.gg, with its builds, enemy and rotation. It does not run gcsim.',
    options: {},
    isHeavy: true,
  }),
  import_gcsim: tool({
    name: 'import_gcsim',
    title: 'Play a gcsim config',
    description:
      'Use this when someone gives a gcsim config, or a link to a sim on gcsim.app, sim.kqm.gg or db.kqm.gg. Reads its team, builds, enemy and rotation, simulates them here and says what was read differently. The answer is a team like that of simulate_team, to compare and go on from.',
    input: z.object({
      config: z
        .string()
        .max(200_000)
        .optional()
        .describe('The text of the config'),
      link: z.string().max(300).optional().describe('…or the address of a sim'),
    }),
    isHeavy: true,
    isOnline: true,
  }),
  energy_recharge: tool({
    name: 'energy_recharge',
    title: 'How much Energy Recharge is needed',
    description:
      'Use this when someone asks only how much Energy Recharge (ER) a Genshin Impact character or team needs, or what a Favonius weapon would save. Plays the rotation for its Energy, usually in a second: what each member needs for every Burst to be ready, and where the Energy comes from. Give weapons only where known. simulate_team has the same needs beside the DPS.',
    input: energyInput,
    isHeavy: true,
  }),
  search_rotations: tool({
    name: 'search_rotations',
    title: 'Search for a better rotation',
    description:
      "Use this when someone asks for the best or a better rotation for a Genshin Impact team, or how much another way to play it would add. Plays thousands of rotations as a pro, normal or casual player would (fight.playerSkill), finds the good ones builds of their own that meet everyone's Energy needs, and returns the best beside the one it started from. It searches for a set time: tell the player it is running. For the DPS of one rotation use simulate_team.",
    input: sameTeamInput.extend({
      mainDps: z
        .string()
        .optional()
        .describe('Whom to play around. Default: the usual main DPS'),
      seconds: z
        .int()
        .min(10)
        .max(MOST_SEARCH_SECONDS)
        .optional()
        .describe(
          'How long to search. Default 30: the answer comes in under a minute. Longer may find a little more'
        ),
      longest: z
        .union([z.int().min(10).max(90), z.literal('any')])
        .optional()
        .describe(
          'The longest a rotation may be, in seconds. Default 25, or as long as the one it starts from'
        ),
      onlyChange: z
        .array(z.enum(['order', 'visits', 'attacks', 'actions', 'cadence']))
        .min(1)
        .optional()
        .describe(
          "Keeps the given rotation's plan but for these: visits is who comes back to the field, cadence how often Bursts are used"
        ),
      bursts: z
        .record(z.string(), z.enum(['every', 'other']))
        .optional()
        .describe(
          'How often members use their Bursts in what it finds: every rotation, or every other one. By name; the others as often as deals the most'
        ),
    }),
    isHeavy: true,
    sharesWork: true,
  }),
  find_teams: tool({
    name: 'find_teams',
    title: 'Find known teams',
    description:
      'Use this when someone asks what teams a Genshin Impact character plays in, or for a rotation. Returns known teams (Raiden National, Mavuika Melt…) with their rotations, each from a community guide or our own search, ready for simulate_team. Teams it does not know can still be simulated.',
    input: z.object({
      character: z.string().describe('Name, e.g. "Hu Tao"'),
      with: z
        .array(z.string())
        .max(3)
        .optional()
        .describe('Only teams that also have these characters'),
    }),
  }),
  search_game_data: tool({
    name: 'search_game_data',
    title: 'Search characters, weapons and sets',
    description:
      'Use this to look up which Genshin Impact characters, weapons or artifact sets exist, e.g. "4★ polearms" or "sets that raise Burst DMG". Matches names and effect texts. For everything about one of them, use get_game_data.',
    input: z.object({
      query: z
        .string()
        .max(100)
        .optional()
        .describe('Words in the name or the effect, e.g. "burst dmg"'),
      kind: z.enum(kinds).optional(),
      element: z
        .enum(['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo'])
        .optional()
        .describe('Characters only'),
      weaponType: z
        .enum(['sword', 'claymore', 'polearm', 'bow', 'catalyst'])
        .optional(),
      rarity: z.int().min(1).max(5).optional(),
    }),
  }),
  get_game_data: tool({
    name: 'get_game_data',
    title: 'Read about a character, weapon or set',
    description:
      "Use this when someone asks what a Genshin Impact character's talents, passives or constellations do, or a weapon's or artifact set's effect: exact texts, multipliers and stats from the game's data, a character's signature weapon, and where a weapon comes from. Prefer it to memory: numbers change between versions.",
    input: z.object({
      name: z
        .string()
        .describe('e.g. "Furina", "Staff of Homa", "Golden Troupe"'),
      kind: z
        .enum(kinds)
        .optional()
        .describe('Only if the name could be several things'),
      talentLevel: z
        .int()
        .min(1)
        .max(15)
        .optional()
        .describe('For the multipliers. Default 10'),
      refinement: z
        .int()
        .min(1)
        .max(5)
        .optional()
        .describe('For a weapon. Default 1'),
    }),
  }),
  load_inventory: tool({
    name: 'load_inventory',
    title: "Load the player's own characters and gear",
    description:
      'Use this before optimize_artifacts, or when someone wants results for their own account. Reads a UID (the characters on their in-game showcase, from enka.network), or a GOOD file from a scanner such as Inventory Kamera or Irminsul (all artifacts). Kept in memory for this session only. Ask for the UID or file if you have neither.',
    input: z.object({
      uid: z.string().optional().describe('The in-game UID, 9 or 10 digits'),
      file: z
        .string()
        .optional()
        .describe('Path to a GOOD .json file on this computer'),
      good: z
        .string()
        .max(5_000_000)
        .optional()
        .describe('The text of a GOOD file, if there is no path'),
    }),
    changesData: true,
    isOnline: true,
  }),
  list_inventory: tool({
    name: 'list_inventory',
    title: "List the player's characters and gear",
    description:
      'Use this to see which characters, weapons and artifacts are loaded: levels, constellations, talents and what each wears.',
    needs: 'Needs load_inventory first.',
    input: z.object({
      character: z
        .string()
        .optional()
        .describe('Only this one, with its artifacts'),
    }),
  }),
  list_teams: tool({
    name: 'list_teams',
    title: "List the player's saved teams",
    description:
      'Use this when the player speaks of a team they have saved in Stellar Optimizer ("my Hu Tao team"). Lists their teams; with a name, returns that team in full (builds, rotation, enemy), ready for simulate_team, rank_builds or optimize_artifacts.',
    needs:
      'Needs load_inventory with a database file exported from Stellar Optimizer.',
    input: z.object({
      team: z
        .string()
        .optional()
        .describe('A name from the list, or part of it: that team in full'),
      with: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Only teams with these characters'),
    }),
    readsTeams: true,
  }),
  optimize_artifacts: tool({
    name: 'optimize_artifacts',
    title: "Find the best of the player's artifacts",
    description:
      "Use this when someone wants the best artifacts from their own inventory for a team. Finds who should wear what for the most team DPS with everyone's Energy needs met, and what changes. Members need only names: levels, talents and weapons come from the inventory.",
    needs:
      'Needs load_inventory with a GOOD file (a UID only has the pieces on show).',
    input: sameTeamInput.omit({ fill: true }).extend({
      keep: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Members who keep what they wear'),
      chooseWeapons: z
        .boolean()
        .optional()
        .describe(
          "Also pick each member's weapon from the inventory. Default false"
        ),
      useOthersArtifacts: z
        .boolean()
        .optional()
        .describe(
          'Also take pieces worn by characters outside the team. Default false'
        ),
      notFrom: z
        .array(z.string())
        .optional()
        .describe('With useOthersArtifacts: characters who keep theirs'),
      limits: z
        .record(z.string(), limitsInput)
        .optional()
        .describe('What a member may wear, by name'),
      levels: z
        .object({
          from: z.int().min(0).max(20).optional(),
          to: z.int().min(0).max(20).optional(),
        })
        .optional()
        .describe('Only artifacts of these levels. Default 0 to 20'),
      countAsLeveled: z
        .boolean()
        .optional()
        .describe(
          "Compares artifacts by their main stat at +20, to see what is worth leveling. The team's DPS stays the real one"
        ),
      leaveOutArtifacts: z
        .array(z.string())
        .max(500)
        .optional()
        .describe('Artifacts nobody gets, by the "id" they are listed with'),
      leaveOutWeapons: z
        .array(z.string())
        .optional()
        .describe('With chooseWeapons: weapons nobody gets'),
      shareWeapons: z
        .boolean()
        .optional()
        .describe('With chooseWeapons: as if there were one of each for all'),
      rankOthers: z
        .boolean()
        .optional()
        .describe(
          "Also ranks the other weapons and sets each member could wear, by the team's DPS. Takes several times as long"
        ),
    }),
    isHeavy: true,
  }),
  get_guide: tool({
    name: 'get_guide',
    title: 'Read how it works',
    description:
      'Use this before writing a rotation, or to explain a result. Topics: "rotation" (how rotations are written), "method" (what is simulated and assumed, and how sure it is), "stats" (names of stats in inputs).',
    input: z.object({
      topic: z.enum(['rotation', 'method', 'stats']),
      characters: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('For "rotation": also the attacks only these have'),
    }),
  }),
} as const

export type AgentToolName = keyof typeof agentTools
export type AgentInput<Name extends AgentToolName> = z.infer<
  (typeof agentTools)[Name]['input']
>

/** A tool's description for a host; `hasPlayerData`: on the player's own page, nothing is to load */
export const descriptionOf = (
  { description, needs }: AgentToolDef,
  { hasPlayerData = false } = {}
) => (needs && !hasPlayerData ? `${description} ${needs}` : description)

/** What an agent is told once, before any tool */
export const agentInstructions = `Stellar Optimizer calculates Genshin Impact team damage on this device: it plays a written rotation hit by hit (cooldowns, Energy, reactions, buffs, enemy resistance) and searches builds.

- A team's DPS needs only the characters' names. Give what the player told you (constellations, weapons, refinements, sets, stats) and leave the rest out: it is filled in and listed under "assumptions". Tell the player what was assumed.
- "My team" with no builds given: answer with the standard builds first, say so, and offer the exact number from their UID or GOOD file. Never search their computer for files.
- Compare by calling simulate_team once per variant with one thing changed. Start from the "team" of the last answer. Differences under about 2% are ties.
- For a better rotation: search_rotations. It takes about 40 seconds: tell the player before you call it.
- What to pull next, a constellation or a weapon: simulate the team with the constellations and weapons they have, then rank_upgrades.
- Who else could be in the team, or how it does with other constellations: compare_teammates. Which stat, talent or level to raise: stat_sensitivity. What an attack hits for: list_attacks.
- Only Energy Recharge asked: energy_recharge. Too much of it needed, or a Burst that may not be worth it: compare_bursts.
- How an average player does, or a rotation that is easy to play: "fight": {"playerSkill": "normal"}, or "casual". It changes both the DPS and which rotation is best.
- Stygian Onslaught, a boss, or another fight: "enemy" and "fight", which every tool for a team takes.
- Use its numbers rather than remembered ones, and say they are for a standard single-target fight unless an enemy was given.
- For a player's own gear: load_inventory, then optimize_artifacts or members with "equipped": true.`
