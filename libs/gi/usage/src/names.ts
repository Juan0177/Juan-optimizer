import type names from './names.json'

/**
 * Everything the site counts has a fixed name (names.json): the Worker (tools/usage-worker) takes no
 * other, so nothing a visitor typed can get into the counts. The words beside them are only for the
 * owner's viewer (tools/site/feedback-viewer.mjs), so the app needs no more than these types.
 */
type Names = typeof names

export type PageName = keyof Names['pages']
/** A part of the site that was used, in one of the viewer's groups */
export type UseName = {
  [G in keyof Names['uses']]: keyof Names['uses'][G]
}[keyof Names['uses']]
export type RunName = keyof Names['runs']
/** Why a run gave nothing, as `RunProblem` tells the player */
export type RunWhy = keyof Names['whys']
/** What went wrong, the worst first */
export type ProblemKind = keyof Names['problems']
/** What a newcomer did for the first time: each once per browser */
export type StepName = keyof Names['steps']
/** This browser's first visit of the (UTC) day, week or month, or its first one ever */
export type FirstOf = keyof Names['firsts']
export type Device = keyof Names['devices']
/** Who looks at the guides: `player` has been in the app with this browser */
export type GuestName = keyof Names['guests']
/** What the MCP server (apps/mcp) runs on */
export type HostName = keyof Names['hosts']
/** A tool of the MCP server (apps/mcp), and why a call of one gave nothing */
export type ToolName = keyof Names['tools']
export type ToolWhy = keyof Names['toolWhys']
