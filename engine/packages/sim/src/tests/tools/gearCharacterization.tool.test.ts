import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { GEAR_KEYS } from '../../gearEffects'
import { parseRotation } from '../../parse'
import { rotationAttacks } from '../../rotationAttacks'
import { simulateRotation } from '../../simulate'
import type { SimGear } from '../../types'

const OUT = process.env['GEAR_OUT']
const gearSources = [
  join(__dirname, '../../gearEffects.ts'),
  ...readdirSync(join(__dirname, '../../gear')).map((f) =>
    join(__dirname, '../../gear', f)
  ),
]
const source = gearSources.map((f) => readFileSync(f, 'utf8')).join('\n')
const items = [
  ...new Set(source.match(/'[A-Z][A-Za-z]+'/g)!.map((s) => s.slice(1, -1))),
]
  .filter((k) => GEAR_KEYS.has(k))
  .sort()
const TEAMS: CharacterKey[][] = [
  ['Mavuika', 'Xilonen', 'Citlali', 'Bennett'],
  ['RaidenShogun', 'Xingqiu', 'Xiangling', 'Bennett'],
  ['Nahida', 'Furina', 'Navia', 'Zhongli'],
  ['Neuvillette', 'KaedeharaKazuha', 'Fischl', 'Layla'],
  ['Flins', 'Ineffa', 'Lauma', 'Aino'],
  ['Ganyu', 'Mona', 'Diona', 'Venti'],
]

async function run(
  team: CharacterKey[],
  gear: Partial<Record<CharacterKey, SimGear>>
) {
  const [a, b, c, d] = team
  const text = `${a} E Q ${b} E Q ${c} E Q ${d} E Q ${a} N3 CA hE D J P ${b} N2 E ${c} N2 ${d} N2 Q ${a} E N4`
  const rotation = parseRotation(
    text,
    team.map((k) => ({ characterKey: k, name: k }))
  )
  const sim = simulateRotation({
    rotation,
    members: team,
    constellations: Object.fromEntries(team.map((k) => [k, 2])),
    elements: Object.fromEntries(team.map((k) => [k, getCharEle(k)])) as never,
    gear,
    repeats: 2,
  })
  const data = JSON.stringify([sim, rotationAttacks(sim)], (_, v) =>
    v instanceof Set || v instanceof Map ? [...v] : v
  )
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(data)
  )
  return {
    digest: Buffer.from(hash).toString('hex'),
    frames: sim.frames,
    hits: sim.hits.map((h) => [
      h.t,
      h.characterKey,
      h.path.join('.'),
      h.tag,
      h.element,
      h.weight ?? 1,
      h.onField ?? '',
      h.label,
    ]),
    windows: sim.buffWindows.map((w) => JSON.stringify(w)).sort(),
    counted: sim.countedBuffs.map((w) => JSON.stringify(w)).sort(),
    notes: sim.notes,
    warnings: sim.warnings,
  }
}

describe.skipIf(!OUT)('gear effects characterization (GEAR_OUT=<dir>)', () => {
  it('writes every gear item on every member of every team', async () => {
    if (!OUT) return
    mkdirSync(OUT, { recursive: true })
    for (const [ti, team] of TEAMS.entries()) {
      const lines: string[] = []
      lines.push(JSON.stringify(['none', await run(team, {})]))
      for (const item of items)
        for (const m of team) {
          const worn: SimGear = {
            sets: { [item]: 4 },
            weapon: item,
            refinement: 1,
          }
          lines.push(
            JSON.stringify([`${item}@${m}`, await run(team, { [m]: worn })])
          )
        }
      for (const m of team)
        lines.push(
          JSON.stringify([
            `candidates@${m}`,
            await run(team, {
              [m]: { candidates: { sets: items, weapons: items } },
            }),
          ])
        )
      writeFileSync(join(OUT, `team${ti}.jsonl`), `${lines.join('\n')}\n`)
    }
    expect(items.length).toBeGreaterThan(30)
  }, 600_000)
})
