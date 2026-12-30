import {
  kitModels,
  parseRotation,
  simulateRotation,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { exampleRotation } from './rotationStore'
import { teamQuickTokens, teamSyntaxRows } from './rotationWriterHints'

const t = ((
  _key: string,
  opts?: string | { defaultValue?: string; [k: string]: unknown }
) => {
  if (typeof opts === 'string') return opts
  let out = opts?.defaultValue ?? ''
  for (const [k, v] of Object.entries(opts ?? {}))
    if (k !== 'defaultValue') out = out.replaceAll(`{{${k}}}`, String(v))
  return out
}) as unknown as TFunction

const makeTeam = (keys: CharacterKey[]) => ({
  members: keys.map((characterKey) => ({ characterKey })),
  names: keys.map((characterKey) => ({ characterKey, name: characterKey })),
})

describe('rotationWriterHints', () => {
  it('offers a wait and a walk on every team, as the sim plays them', () => {
    const { members, names } = makeTeam(['HuTao', 'Furina', 'Yelan', 'Xilonen'])
    const tokens = teamQuickTokens(members, names, t)
    const wait = tokens.find((tok) => tok.key === 'wait')!
    const walk = tokens.find((tok) => tok.key === 'walk')!
    expect([wait.caption, walk.caption]).toEqual(['W1 wait', 'WK walk'])
    expect(tokens.filter((tok) => tok.text === 'WK')).toHaveLength(1)
    expect(
      parseRotation(`HuTao ${walk.text}`, names).steps[0].actions[0]
    ).toMatchObject({ kind: 'wait', walk: true })
    expect(
      teamSyntaxRows(members, names, t).generalRows.map((r) => r.code)
    ).toContain('WK · WK11f')
    // (the tips' examples: a wait goes on with the string, a walk starts it again)
    const normals = (text: string) =>
      simulateRotation({
        rotation: parseRotation(text, names),
        members: ['HuTao'],
        elements: { HuTao: getCharEle('HuTao') },
        constellations: {},
        repeats: 1,
        keep: 'all',
      })
        .hits.filter((h) => h.path[0] === 'normal')
        .map((h) => h.path[1])
    expect(new Set(normals('HuTao N2 W0.3 N2'))).toContain('3')
    expect(new Set(normals('HuTao N2 WK N2'))).not.toContain('2')
  })

  it('shows an empty writer an example its first member can play, whoever it is', () => {
    for (const key of Object.keys(kitModels) as CharacterKey[])
      for (const keys of [[key], [key, 'Mona']] as CharacterKey[][]) {
        const { names } = makeTeam(keys)
        const text = exampleRotation(keys)
        const { warnings, unledCharges } = simulateRotation({
          rotation: parseRotation(text, names),
          members: keys,
          constellations: {},
          elements: Object.fromEntries(keys.map((k) => [k, getCharEle(k)])),
          repeats: 1,
          keep: 'all',
        })
        expect(unledCharges, `${text}: ${warnings}`).toBeUndefined()
      }
  })

  it('documents high and low plunges and the collision hit on every team', () => {
    const { members, names } = makeTeam([
      'KamisatoAyaka',
      'Furina',
      'Xingqiu',
      'Escoffier',
    ])
    const row = teamSyntaxRows(members, names, t).generalRows.find((r) =>
      r.code.includes('HP[collision]')
    )!
    expect(row.meaning).toContain('Xiao, Hu Tao, Diluc and Furina')
    const xiao = makeTeam(['Xiao'])
    for (const code of row.code.split(' · ')) {
      const read = parseRotation(`Xiao J ${code}`, xiao.names)
      expect(read.warnings, code).toEqual([])
    }
    expect(
      parseRotation('Xiao J HP[collision]', xiao.names).steps[0].actions[1]
    ).toMatchObject({ kind: 'plunge', height: 'high', collision: 1 })
    expect(
      parseRotation('Xiao J LP', xiao.names).steps[0].actions[1]
    ).toMatchObject({ kind: 'plunge', height: 'low' })
  })

  it('offers Gaming’s E-plunges with Man Chai’s walk back, read without a warning', () => {
    const { members, names } = makeTeam([
      'Gaming',
      'Bennett',
      'Sucrose',
      'Citlali',
    ])
    const chip = teamQuickTokens(members, names, t).find(
      (tok) => tok.key === 'gamingPlunges'
    )!
    expect(parseRotation(`Gaming Q ${chip.text}`, names).warnings).toEqual([])
    const row = teamSyntaxRows(members, names, t).teamRows.find((r) =>
      r.code.includes('man_chai_delay')
    )!
    for (const code of row.code.split(' · '))
      expect(parseRotation(`Gaming ${code}`, names).warnings, code).toEqual([])
  })

  it('notes Tartaglia’s walking Skill on the walk', () => {
    const { members, names } = makeTeam([
      'Tartaglia',
      'Bennett',
      'Xiangling',
      'KaedeharaKazuha',
    ])
    const walk = teamQuickTokens(members, names, t).find(
      (tok) => tok.key === 'walk'
    )!
    expect(walk.label).toContain('Tartaglia')
  })

  it('documents groups, and every example is a rotation that reads without a warning', () => {
    const { members, names } = makeTeam(['YaeMiko', 'Fischl'])
    const { generalRows, examples } = teamSyntaxRows(members, names, t)
    expect(generalRows.some((r) => r.code === '[Q E]?/[N3 N3]')).toBe(true)
    // (the block row, in the team's names, reads clean as a block of the two members)
    const block = generalRows.find((r) => r.code.startsWith('{'))!
    const read = parseRotation(block.code, names)
    expect(read.warnings, block.code).toEqual([])
    expect(read.steps.map((s) => s.actions[0].blocks?.[0].branch)).toEqual([
      'then',
      'then',
      'else',
    ])
    // (the conditions row: each of its blocks reads clean, with its condition)
    const conditions = generalRows.find((r) => r.code.startsWith('{if'))!
    for (const code of conditions.code.split(' · ')) {
      const parsed = parseRotation(code, names)
      expect(parsed.warnings, code).toEqual([])
      expect(parsed.steps[0].actions[0].blocks?.[0].cond, code).toBeTruthy()
    }
    expect(examples.length).toBeGreaterThanOrEqual(3)
    for (const { code } of examples) {
      const rotation = parseRotation(code, names)
      expect(rotation.warnings, code).toEqual([])
      expect(rotation.steps.length, code).toBeGreaterThan(0)
    }
    expect(
      parseRotation(examples[0].code, names).steps[0].actions.some(
        (a) => a.group !== undefined
      )
    ).toBe(true)
  })
  it('shows a named range shortcut and valid example only for Mizuki teams', () => {
    const { members, names } = makeTeam(['YumemizukiMizuki', 'Odette'])
    const quick = teamQuickTokens(members, names, t).find(
      (tok) => tok.key === 'mizukiOutOfRange'
    )
    expect(quick).toMatchObject({ caption: 'Mizuki out of range' })
    const rows = teamSyntaxRows(members, names, t).teamRows.filter(
      (row) =>
        row.characterKey === 'YumemizukiMizuki' && row.code.includes('OUT')
    )
    expect(rows).toHaveLength(2)
    for (const actions of [
      `E ${quick?.text}`,
      ...rows.map((row) => row.code),
    ]) {
      const rotation = parseRotation(`Mizuki ${actions}`, names)
      expect(rotation.warnings).toEqual([])
      expect(rotation.steps[0].actions).toContainEqual(
        expect.objectContaining({
          kind: 'wait',
          count: 0.8,
          outOfRange: true,
        })
      )
    }
  })
  it('omits entry, plunge, and unrelated kit tips on a standard team', () => {
    const { members, names } = makeTeam([
      'KamisatoAyaka',
      'SangonomiyaKokomi',
      'Xingqiu',
      'Escoffier',
    ])
    const tokens = teamQuickTokens(members, names, t)
    const texts = tokens.map((tok) => tok.text)

    expect(tokens.some((tok) => tok.key === 'mizukiOutOfRange')).toBe(false)
    expect(texts).not.toContain('entry')
    expect(texts).not.toContain('P')
    expect(texts).not.toContain('hE')
    expect(texts).not.toContain('CA[beams=2]')
    expect(texts).not.toContain('CA[cancel] D')
    expect(texts).not.toContain('C3F')
    expect(tokens.find((tok) => tok.text === 'E')?.label).toContain('E?')
    expect(tokens.find((tok) => tok.text === 'Q')?.label).toContain('Q?/N4')
    expect(tokens.find((tok) => tok.text === 'CA')?.label).toBe(
      'Charged Attack'
    )

    const { teamRows, generalRows } = teamSyntaxRows(members, names, t)
    expect(teamRows).toEqual([])
    expect(generalRows[0].code).toBe('KamisatoAyaka E Q')
    expect(generalRows.some((r) => r.code.includes('Q?/N4'))).toBe(true)
    expect(generalRows.some((r) => r.meaning.includes('Beidou'))).toBe(false)
    expect(generalRows.some((r) => r.meaning.includes('Sandrone'))).toBe(false)
  })

  it('offers CA[beacons=2] D in Mitya’s teams only', () => {
    const { members, names } = makeTeam(['Mitya', 'Bennett'])
    const tokens = teamQuickTokens(members, names, t)
    expect(tokens.map((tok) => tok.text)).toContain('CA[beacons=2] D')
    expect(tokens.find((tok) => tok.text === 'CA')?.label).toContain(
      'CA[beacons=2] D'
    )
    expect(
      teamSyntaxRows(members, names, t).teamRows.map((r) => r.code)
    ).toContain('CA[beacons=2] D')
    const others = makeTeam(['Chasca', 'Bennett'])
    expect(
      teamQuickTokens(others.members, others.names, t).map((tok) => tok.text)
    ).not.toContain('CA[beacons=2] D')
  })

  it('includes kit-specific chips and syntax rows only for characters in the team', () => {
    const { members, names } = makeTeam([
      'Arlecchino',
      'Iansan',
      'KaedeharaKazuha',
      'Bennett',
    ])
    const tokens = teamQuickTokens(members, names, t)
    const texts = tokens.map((tok) => tok.text)

    expect(texts).toContain('hE')
    expect(texts).toContain('P')
    expect(texts).toContain('CA[cancel] D')
    expect(texts).toContain('N3[movement=4]')
    expect(texts).not.toContain('entry')
    expect(texts).not.toContain('C3F')
    expect(texts).not.toContain('CA[beams=2]')
    expect(tokens.find((tok) => tok.text === 'CA')?.label).toContain(
      'Arlecchino'
    )
    expect(tokens.find((tok) => tok.text === 'CA')?.label).not.toContain(
      'Mavuika'
    )
    // Kazuha doesn't model plungeHeights (Diluc/Xiao only)
    expect(tokens.find((tok) => tok.text === 'P')?.label).toBe(
      'Plunging Attack'
    )

    const { teamRows } = teamSyntaxRows(members, names, t)
    const codes = teamRows.map((r) => r.code)
    expect(codes).toContain('hE')
    expect(codes).not.toContain('HP · LP · HP[collision]')
    expect(codes).toContain('CA[cancel] D')
    expect(codes).toContain('N3[movement=4]')
    expect(codes).not.toContain('entry')
    expect(codes).not.toContain('C3F · C2D')
  })

  it('shows HP/LP/collision only for plunge-height kits and CA[weakspot] for bow users', () => {
    const { members, names } = makeTeam(['Xiao', 'Xianyun', 'Furina', 'Ganyu'])
    const tokens = teamQuickTokens(members, names, t)
    expect(tokens.find((tok) => tok.text === 'P')?.label).toContain(
      'HP[collision]'
    )
    expect(tokens.map((tok) => tok.text)).toContain('CA[weakspot]')

    const { teamRows } = teamSyntaxRows(members, names, t)
    const codes = teamRows.map((r) => r.code)
    // (Xiao's own rows explain his heights and collision hit)
    expect(codes).toContain('J HP · J LP')
    expect(codes.some((code) => code.includes('HP[collision]'))).toBe(true)
    expect(codes).toContain('CA[weakspot]')
    expect(tokens.map((tok) => tok.text)).toContain('CA[ground]')
    expect(teamRows.find((r) => r.code === 'CA[ground]')).toMatchObject({
      characterKey: 'Ganyu',
    })
    expect(tokens.map((tok) => tok.text)).not.toContain('E[foresight=crit,er]')
    const qingping = makeTeam(['Qingping', 'Ganyu'])
    expect(
      teamQuickTokens(qingping.members, qingping.names, t).find(
        (tok) => tok.text === 'E[foresight=crit,er]'
      )
    ).toMatchObject({ characterKey: 'Qingping' })
    expect(
      teamSyntaxRows(qingping.members, qingping.names, t).teamRows.find(
        (r) => r.code === 'E[foresight=crit,er]'
      )?.meaning
    ).toMatch(/DMG, CRIT Rate, ER/)
    const diluc = makeTeam(['Diluc', 'Xiao'])
    expect(
      teamSyntaxRows(diluc.members, diluc.names, t).teamRows.find(
        (r) => r.code === 'HP · LP · HP[collision]'
      )
    ).toMatchObject({ characterKey: 'Diluc' })
  })

  it('includes entry chip and names teammates dynamically for kits with onSwapIn', () => {
    const { members, names } = makeTeam([
      'YumemizukiMizuki',
      'Furina',
      'Fischl',
      'Xingqiu',
    ])
    const tokens = teamQuickTokens(members, names, t)
    const entry = tokens.find((tok) => tok.text === 'entry')
    expect(entry).toBeDefined()
    expect(entry?.label).toContain('YumemizukiMizuki')

    const { teamRows } = teamSyntaxRows(members, names, t)
    expect(teamRows.some((r) => r.code === 'entry')).toBe(true)
  })

  it('surfaces CA[beams=6] for C1+ Sandrone and keeps CA[beams=2] at C0', () => {
    const { members, names } = makeTeam(['Sandrone', 'Mitya'])
    expect(
      teamQuickTokens(members, names, t, { Sandrone: 0 }).map((x) => x.text)
    ).toContain('CA[beams=2]')
    expect(
      teamQuickTokens(members, names, t, { Sandrone: 1 }).map((x) => x.text)
    ).toContain('CA[beams=6]')
    expect(
      teamSyntaxRows(members, names, t, { Sandrone: 1 }).teamRows.some(
        (r) => r.characterKey === 'Sandrone' && r.code.includes('CA[beams=6]')
      )
    ).toBe(true)
  })

  it('explains Xiao’s jump-plunges to his teams: a shortcut and a row that read without a warning, a jump before every plunge (a user request)', () => {
    const { members, names } = makeTeam([
      'Xiao',
      'Xianyun',
      'Faruzan',
      'Bennett',
    ])
    const token = teamQuickTokens(members, names, t).find(
      (tok) => tok.key === 'xiaoPlunges'
    )
    expect(token).toMatchObject({
      text: '12[J HP[collision]]',
      characterKey: 'Xiao',
      caption: 'Xiao jump-plunges',
    })
    expect(token?.label).toContain('J HP')
    const rows = teamSyntaxRows(members, names, t).teamRows.filter(
      (row) => row.characterKey === 'Xiao'
    )
    expect(rows.map((row) => row.code)).toEqual([
      'E E Q 12[J HP[collision]]',
      'J HP · J LP',
    ])
    for (const actions of [
      `Q ${token?.text}`,
      ...rows.map((row) => row.code.replace(' · ', ' ')),
    ]) {
      const rotation = parseRotation(`Xiao ${actions}`, names)
      expect(rotation.warnings, actions).toEqual([])
      const played = rotation.steps[0].actions.flatMap((a) =>
        a.kind === 'plunge' || a.kind === 'jump' ? [a.kind] : []
      )
      // (each plunge comes right after a jump)
      played.forEach((kind, i) => {
        if (kind === 'plunge') expect(played[i - 1], actions).toBe('jump')
      })
    }
    const other = makeTeam(['Furina', 'Xingqiu'])
    expect(
      teamQuickTokens(other.members, other.names, t).some(
        (tok) => tok.key === 'xiaoPlunges'
      )
    ).toBe(false)
  })

  it('offers Hydro Traveler’s D[pickup=2], which reads without a warning, only to her teams', () => {
    const { members, names } = makeTeam(['TravelerHydro', 'Xingqiu'])
    expect(teamQuickTokens(members, names, t).map((x) => x.text)).toContain(
      'D[pickup=2]'
    )
    expect(
      parseRotation('TravelerHydro hE D[pickup=2]', names).warnings
    ).toEqual([])
    const other = makeTeam(['Sandrone', 'Mitya'])
    expect(
      teamQuickTokens(other.members, other.names, t).map((x) => x.text)
    ).not.toContain('D[pickup=2]')
  })
})
