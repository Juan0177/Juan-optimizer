#!/usr/bin/env node
/**
 * What the tools know of the guides' numbers, so that they play a team as its page does: each one's
 * rotation (foundTeams.mjs), its others (otherRotations.mjs), and the example on the MCP page.
 * teams.mjs does this with them; by itself:
 *
 *   node tools/seo-builds/toAgent.mjs [--beta]
 */
import { SETTINGS, USUAL } from '../../apps/frontend/seo/settings.ts'
import { writeExample } from './example.mjs'
import { isBeta, readNumbers } from './files.mjs'
import { keepFound, saveFound } from './foundTeams.mjs'
import { writeOtherRotations } from './otherRotations.mjs'

/** From every fight's numbers */
export function writeToAgent(numbers) {
  const { teams } = numbers.get(USUAL)
  for (const team of teams) keepFound(team)
  saveFound()
  if (!isBeta) writeExample(teams)
  writeOtherRotations(numbers)
}

if (process.argv[1] === import.meta.filename)
  writeToAgent(
    new Map(SETTINGS.map((setting) => [setting, readNumbers(setting)]))
  )
