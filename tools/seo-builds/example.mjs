#!/usr/bin/env node
/**
 * The team the demo on the MCP page asks about (libs/gi/page-mcp), with the numbers
 * of its team page. teams.mjs writes it with them; by itself:
 *
 *   node tools/seo-builds/example.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../..')
const TEAMS = resolve(ROOT, 'apps/frontend/seo-teams.json')
const OUT = resolve(ROOT, 'libs/gi/page-mcp/src/example.json')

const MEMBERS = ['Raiden Shogun', 'Bennett', 'Xingqiu', 'Xiangling']

const keyOf = (name) =>
  name
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

export function exampleOf(teams) {
  const team = teams.find(
    ({ members }) =>
      members.length === MEMBERS.length &&
      members.every(({ character }) => MEMBERS.includes(character))
  )
  return {
    dps: team.dps,
    rotationSeconds: team.rotationSeconds,
    members: team.members.map(({ character, sharePercent }) => ({
      character: keyOf(character),
      sharePercent,
    })),
  }
}

export const writeExample = (teams) =>
  writeFileSync(OUT, `${JSON.stringify(exampleOf(teams), null, 2)}\n`)

if (process.argv[1] === import.meta.filename)
  writeExample(JSON.parse(readFileSync(TEAMS, 'utf8')).teams)
