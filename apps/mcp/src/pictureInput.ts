import type { ShareColorId } from '@genshin-optimizer/gi/share-picture'
import {
  SHARE_COLOR_IDS,
  TEAM_LAYOUT_IDS,
  VERSIONS_LAYOUT_IDS,
} from '@genshin-optimizer/gi/share-picture'
import { z } from 'zod'

const LAYOUTS = [...new Set([...TEAM_LAYOUT_IDS, ...VERSIONS_LAYOUT_IDS])]
const COLORS = SHARE_COLOR_IDS as readonly [ShareColorId, ...ShareColorId[]]
const MOST_TEAMS = 8

export const pictureInput = z.object({
  team: z.string().describe('The name in the answer, e.g. "team-3"'),
  compareWith: z
    .array(z.string())
    .max(MOST_TEAMS - 1)
    .optional()
    .describe('More teams by their names: one picture that compares all'),
  title: z
    .string()
    .max(60)
    .optional()
    .describe('Large at the top, e.g. "Raiden National". Default: none'),
  notes: z
    .string()
    .max(300)
    .optional()
    .describe('At the bottom. Default: what the damage was calculated under'),
  layout: z
    .enum(LAYOUTS as [string, ...string[]])
    .optional()
    .describe(
      `One team: ${TEAM_LAYOUT_IDS.join(', ')}. Several: ${VERSIONS_LAYOUT_IDS.join(', ')}. The first is the default`
    ),
  colors: z
    .enum(COLORS)
    .optional()
    .describe('Default paper. elementLight and elementDark: the main DPS’s'),
  folder: z
    .string()
    .optional()
    .describe('Where to save it, in full. Default: Downloads'),
})
export type PictureInput = z.infer<typeof pictureInput>
