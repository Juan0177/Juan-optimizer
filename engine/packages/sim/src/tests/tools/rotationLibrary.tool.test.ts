import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import { templateProblems } from '../../templateProblems'
import {
  bump,
  convert,
  type Entry,
  keptOfTeam,
  kindOf,
  type Raw,
  teamId,
} from './rotationEntry'

// juanlab: writes the site's rotation library from KQM's database pages (tools/rotation-library)
const IN = process.env['ROTATION_LIBRARY_IN']
const OUT = process.env['ROTATION_LIBRARY_OUT']
/** A written library to replay at C0 (a report, nothing asserted on its counts) */
const CHECK = process.env['ROTATION_LIBRARY_CHECK']

/** Members whose constellation adds a Skill charge */
const MORE_CHARGES: Partial<
  Record<
    CharacterKey,
    {
      from: number
      /** Actions that need one more charge than they have below it, the last an E starting it */
      probe: string
      /** Which of the probe's Es starts the added charge's use (0 the first) */
      use: number
    }
  >
> = {
  Amber: { from: 4, probe: 'E E', use: 1 },
  Ganyu: { from: 2, probe: 'E E', use: 1 },
  // (her use is two presses: the dash and its kick)
  LanYan: { from: 6, probe: 'E E E E', use: 2 },
  Lynette: { from: 4, probe: 'E E', use: 1 },
  Shenhe: { from: 1, probe: 'E E', use: 1 },
  Sucrose: { from: 1, probe: 'E E', use: 1 },
  // (her use takes up to three presses, then its plunge)
  Xianyun: { from: 1, probe: 'E HP E', use: 1 },
  Xiao: { from: 1, probe: 'E E E', use: 2 },
  Yelan: { from: 1, probe: 'E E', use: 1 },
}

/** Frames from the probe's first E to the one that needs the added charge, at a constellation */
function skillGap(key: CharacterKey, constellation: number) {
  const { probe, use } = MORE_CHARGES[key]!
  const rotation = parseRotation(`${key} ${probe}`, [
    { characterKey: key, name: key },
  ])
  const sim = simulateRotation({
    rotation,
    members: [key],
    elements: { [key]: getCharEle(key) },
    constellations: { [key]: constellation },
    keep: 'play',
  })
  const starts = sim.actions
    .filter((a) => a.characterKey === key && a.text.endsWith('E'))
    .map((a) => a.start)
  return starts[use] - starts[0]
}

/** Whether a member's step writes the probe's actions back to back, nothing optional */
const writesProbe = (text: string, key: CharacterKey) =>
  new RegExp(
    `\\b${key} (?:[^>|{}]*? )?${MORE_CHARGES[key]!.probe.split(' ').join(' ')}(?![\\w?/[])`
  ).test(text)

describe('rotation library from the KQM database', () => {
  it.skipIf(!IN)('converts the pages and keeps what plays clean', async () => {
    const dir = IN as string
    const raws = readdirSync(dir)
      .filter((f) => /^page-\d+\.json$/.test(f))
      .sort((a, b) => Number(a.slice(5, -5)) - Number(b.slice(5, -5)))
      .flatMap(
        (f) =>
          (JSON.parse(readFileSync(join(dir, f), 'utf8')) as { data: Raw[] })
            .data
      )
    const dropped = new Map<string, number>()
    const details = new Map<string, number>()
    const seen = new Set<unknown>()
    const teams = new Map<string, Entry[]>()
    let clean = 0
    for (const [i, raw] of raws.entries()) {
      // (a turn for the runner's messages: the whole database takes over a minute)
      if (i % 100 === 0) await new Promise((resolve) => setTimeout(resolve))
      if (seen.has(raw._id)) {
        bump(dropped, 'repeated id')
        continue
      }
      seen.add(raw._id)
      let result: Entry | string
      try {
        result = convert(raw, details)
      } catch (error) {
        bump(details, `threw: ${kindOf(String(error))}`)
        result = 'threw'
      }
      if (typeof result === 'string') {
        bump(dropped, result)
        continue
      }
      clean++
      const key = `${result.main}/${teamId(result.members)}`
      teams.set(key, [...(teams.get(key) ?? []), result])
    }
    const library: Record<string, Record<string, Entry[]>> = {}
    let kept = 0
    for (const key of [...teams.keys()].sort()) {
      const [main, id] = key.split('/')
      const list = keptOfTeam(teams.get(key) as Entry[])
      kept += list.length
      library[main] ??= {}
      library[main][id] = list
    }
    const mains = Object.keys(library)
    const played = new Set(
      [...teams.values()].flatMap((list) => list.flatMap((e) => e.members))
    )
    const sorted = (counts: Map<string, number>) =>
      [...counts].sort((a, b) => b[1] - a[1])
    console.log(
      JSON.stringify(
        {
          read: raws.length,
          clean,
          kept,
          teams: new Set([...teams.keys()].map((k) => k.split('/')[1])).size,
          mains: mains.length,
          membersWithoutTeamAsMain: [...played].filter((k) => !library[k]),
          dropped: sorted(dropped),
          details: sorted(details).slice(0, 60),
        },
        null,
        1
      )
    )
    if (OUT) writeFileSync(OUT, `${JSON.stringify(library)}\n`)
    expect(kept).toBeGreaterThan(0)
  })

  it.skipIf(!CHECK)('replays every entry with all members at C0', async () => {
    const library = JSON.parse(readFileSync(CHECK as string, 'utf8')) as Record<
      string,
      Record<string, Entry[]>
    >
    const entries = Object.values(library).flatMap((teams) =>
      Object.values(teams).flat()
    )
    const problems = new Map<string, number>()
    const suspicious: string[] = []
    let passing = 0
    let needed = 0
    let neededPassing = 0
    for (const [i, e] of entries.entries()) {
      if (i % 100 === 0) await new Promise((resolve) => setTimeout(resolve))
      const above = e.members.some((k) => (e.constellations[k] ?? 0) > 0)
      if (above) needed++
      const found = templateProblems({
        members: e.members,
        text: e.text,
        opener: e.opener,
        checked: {
          constellations: Object.fromEntries(e.members.map((k) => [k, 0])),
        },
      }).problems
      if (found.length) {
        for (const kind of new Set(found.map(kindOf))) bump(problems, kind)
        continue
      }
      passing++
      if (above) neededPassing++
      for (const key of e.members) {
        const gate = MORE_CHARGES[key]
        if (!gate || (e.constellations[key] ?? 0) < gate.from) continue
        if (writesProbe(e.text, key))
          suspicious.push(`${e.source.url} ${key}: ${e.text}`)
      }
    }
    const probes = Object.entries(MORE_CHARGES).map(([k, gate]) => {
      const key = k as CharacterKey
      return `${key} "${gate.probe}": ${skillGap(key, 0)} frames at C0, ${skillGap(key, gate.from)} at C${gate.from}`
    })
    console.log(
      JSON.stringify(
        {
          entries: entries.length,
          passingAtC0: passing,
          writtenAboveC0: needed,
          writtenAboveC0PassingAtC0: neededPassing,
          problems: [...problems].sort((a, b) => b[1] - a[1]).slice(0, 25),
          probes,
          suspicious: suspicious.length,
          first: suspicious.slice(0, 20),
        },
        null,
        1
      )
    )
    expect(entries.length).toBeGreaterThan(0)
  })
})
