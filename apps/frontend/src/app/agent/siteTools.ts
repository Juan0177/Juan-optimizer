import type { AgentToolDef } from '@genshin-optimizer/gi/agent/catalog'
import { z } from 'zod'

const answerName = z
  .string()
  .describe('The name in the answer of another tool here, e.g. "team-3"')

/** What only the site can do: keep what was found in the player's own data */
export const siteTools = {
  save_team: {
    name: 'save_team',
    title: 'Save a team',
    description:
      'Use this when the player wants to keep a team that was simulated here. Adds it to their teams in Stellar Optimizer with its builds, rotation and enemy, and returns the address of its page. Changes nothing they have; the player can undo it.',
    input: z.object({
      answer: answerName,
      name: z
        .string()
        .max(80)
        .optional()
        .describe('What to call it. Default: its characters'),
    }),
  },
  equip_artifacts: {
    name: 'equip_artifacts',
    title: 'Equip the artifacts found',
    description:
      "Use this when the player says to equip what optimize_artifacts found. Moves artifacts and weapons between the player's characters in Stellar Optimizer, not in the game. The player sees it and can undo it.",
    input: z.object({
      answer: z
        .string()
        .describe('The name in the answer of optimize_artifacts, "team-3"'),
      characters: z
        .array(z.string())
        .max(4)
        .optional()
        .describe('Only these members. Default: all'),
    }),
  },
  undo_change: {
    name: 'undo_change',
    title: 'Undo the last change',
    description:
      'Use this when the player wants to take back what save_team or equip_artifacts did. Undoes the last of these changes made on this page.',
    input: z.object({}),
  },
} satisfies Record<string, AgentToolDef>

export type SiteToolName = keyof typeof siteTools
export type SiteInput<Name extends SiteToolName> = z.infer<
  (typeof siteTools)[Name]['input']
>
