import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { gcsimCharacterName, rotationToGcsim } from '../../gcsimExport'
import { GCSIM_ROSTER } from '../../gcsimRoster'
import { gcsimRotation } from '../../gcsimRotation'
import type { RotationMember } from '../../parse'
import { parseRotation } from '../../parse'
import { names } from '../kit'

/** What a rotation plays, member by member: each action's kind and its settings */
const played = (text: string, members: readonly RotationMember[]) =>
  parseRotation(text, members).steps.flatMap((s) =>
    s.actions.map(({ text: _, ...a }) => ({ who: s.characterKey, ...a }))
  )

/**
 * Exported, then read back by the gcsim import: the same rotation, and the same play first (the
 * import reads what comes before the loop with its first pass as the first rotation)
 */
const roundTrip = (
  text: string,
  members: readonly RotationMember[],
  opener = ''
) => {
  const { script, notes } = rotationToGcsim({ text, opener, members })
  const back = gcsimRotation(script, members)
  expect(back.notes).toEqual([])
  expect(played(back.rotation, members)).toEqual(played(text, members))
  expect(played(back.opener, members)).toEqual(
    opener ? [...played(opener, members), ...played(text, members)] : []
  )
  return { script, notes }
}

/** A player request: the rotation written here, as gcsim's action lines */
describe('rotation to gcsim', () => {
  it('counts the rotations for an action of every Nth one', () => {
    const team = names(['Xiangling', 'Bennett', 'Xingqiu'])
    const { script, notes } = rotationToGcsim({
      text: 'Bennett E -> Xiangling Q[every=2] N3 -> Xingqiu [Q?[every=3] E : N2] D[every=2]',
      opener: '',
      members: team,
    })
    expect(notes).toEqual([])
    expect(script).toBe(
      [
        'active bennett;',
        'let every_2 = 0;',
        'let every_3 = 0;',
        'while 1 {',
        '  bennett skill;',
        '  if every_2 == 0 {',
        '    xiangling burst;',
        '  }',
        '  xiangling attack:3;',
        '  if every_3 == 0 && .xingqiu.burst.ready {',
        '    xingqiu burst, skill;',
        '  } else {',
        '    xingqiu attack:2;',
        '  }',
        '  if every_2 == 0 {',
        '    xingqiu dash;',
        '  }',
        '  every_2 = every_2 + 1;',
        '  if every_2 == 2 {',
        '    every_2 = 0;',
        '  }',
        '  every_3 = every_3 + 1;',
        '  if every_3 == 3 {',
        '    every_3 = 0;',
        '  }',
        '}',
      ].join('\n')
    )
    // (gcsim's own import reads it: the Burst in the first pass, not in the second)
    const back = gcsimRotation(script, team)
    expect(`${back.opener} ${back.rotation}`).toContain('Q')
  })
  it('starts counting after an opener that has the action', () => {
    const team = names(['Xiangling', 'Bennett'])
    const { script } = rotationToGcsim({
      text: 'Bennett E -> Xiangling Q[every=2] N3',
      opener: 'Bennett E -> Xiangling Q[every=2] N3',
      members: team,
    })
    expect(script).toContain('let every_2_later = 1;')
    expect(script.split('while 1')[0]).toContain('xiangling burst, attack:3;')
  })
  it("writes each member's actions on a line, in a loop after who starts", () => {
    const team = names(['Xiangling', 'Bennett', 'Xingqiu'])
    const { script, notes } = roundTrip(
      'Xiangling E -> Bennett Q E -> Xingqiu Q N1 -> Xiangling Q N3',
      team
    )
    expect(script).toBe(
      [
        'active xiangling;',
        'while 1 {',
        '  xiangling skill;',
        '  bennett burst, skill;',
        '  xingqiu burst, attack;',
        '  xiangling burst, attack:3;',
        '}',
      ].join('\n')
    )
    expect(notes).toEqual([])
  })

  it('a Hu Tao string with repeats, holds, a bow member and the first rotation', () => {
    const team = names(['HuTao', 'Yelan', 'Nicole', 'Citlali'])
    const { script } = roundTrip(
      'Nicole E -> Citlali E -> Yelan E Q -> HuTao E 3[N4 CA D] 4[N2 CA D] -> Yelan E N2 CA',
      team,
      'Yelan E'
    )
    expect(script.split('\n').slice(0, 3)).toEqual([
      'active yelan;',
      'yelan skill;',
      'while 1 {',
    ])
    expect(script).toContain(
      '  hutao skill, attack:4, charge, dash, attack:4, charge, dash'
    )
    // (a bow's Charged Attack is gcsim's aimed shot)
    expect(script).toContain('  yelan skill, attack:2, aim;')
  })

  it('"when ready" and its fallback as gcsim\'s if/else on the Skill or Burst', () => {
    const team = names(['Xiangling', 'Bennett'])
    const { script } = roundTrip('Xiangling Q?/N3 -> Bennett hE E?', team)
    expect(script).toBe(
      [
        'active xiangling;',
        'while 1 {',
        '  if .xiangling.burst.ready {',
        '    xiangling burst;',
        '  } else {',
        '    xiangling attack:3;',
        '  }',
        '  bennett skill[hold=1];',
        '  if .bennett.skill.ready {',
        '    bennett skill;',
        '  }',
        '}',
      ].join('\n')
    )
  })

  it('"Q?1" waits up to that long before its if, and reads back', () => {
    const team = names(['Xiangling', 'Bennett'])
    const { script } = roundTrip('Xiangling N1 Q?1/N3 -> Bennett E', team)
    expect(script).toContain(
      [
        '  xiangling attack;',
        '  for let i = 0; i < 60 && !.xiangling.burst.ready && .xiangling.burst.cd <= 60 - i; i = i + 1 {',
        '    wait(1);',
        '  }',
        '  if .xiangling.burst.ready {',
        '    xiangling burst;',
        '  } else {',
      ].join('\n')
    )
    roundTrip('Xiangling [E?20f N1 : N3 D] -> Bennett Q?0.5', team)
    roundTrip('{Xiangling N1 Q?1 | Xiangling N2 D} -> Bennett E', team)
    roundTrip('Xiangling E -> {Bennett Q?1 -> Xiangling N2} -> Bennett E', team)
  })

  it('a group and a block decided by readiness, as nested if/else', () => {
    const team = names(['Xiangling', 'Fischl', 'Bennett'])
    // (gcsim's attacks carry the string on, as "N3 N3" does: read back as one N6)
    const group = rotationToGcsim({
      text: 'Xiangling [Q E E E]?/[N3 N3] -> Bennett E',
      members: team,
    })
    expect(group.script).toContain(
      '  if .xiangling.burst.ready {\n    xiangling burst, skill, skill, skill;\n  } else {\n    xiangling attack:3, attack:3;\n  }'
    )
    expect(gcsimRotation(group.script, team)).toMatchObject({
      rotation: 'Xiangling [Q? E E E : N6] -> Bennett E -> Xiangling',
      notes: [],
    })
    const block = roundTrip(
      '{Xiangling N1 E? | Xiangling N2 Q} -> Bennett E',
      team
    )
    expect(block.script).toContain(
      '  if .xiangling.skill.ready {\n    xiangling attack, skill;\n  } else {\n    xiangling attack:2, burst;\n  }'
    )
  })

  it('waits in frames, walks, plunges and dashes', () => {
    const team = names(['Xiao', 'Furina'])
    const { script } = roundTrip(
      'Furina E W0.5 -> Xiao Q HP HP LP D J WK30f',
      team
    )
    expect(script).toContain('  furina skill;\n  wait(30);')
    expect(script).toContain(
      '  xiao burst, high_plunge, high_plunge, low_plunge, dash, jump, walk[f=30];'
    )
  })

  it('a wait or a pickup that opens a turn comes after the swap to its member', () => {
    const team = names(['Xingqiu', 'Bennett', 'Zhongli'])
    const { script, notes } = roundTrip(
      'Xingqiu E W10f -> Bennett W20f N2 W5f -> Zhongli PU[hydro] N1 PU -> Bennett [E? N1 : W8f N1] W3f',
      team
    )
    expect(script).toBe(
      [
        'active xingqiu;',
        'while 1 {',
        '  xingqiu skill;',
        '  wait(10);',
        '  bennett swap;',
        '  wait(20);',
        '  bennett attack:2;',
        '  wait(5);',
        '  zhongli swap;',
        '  pick_up_crystallize("hydro");',
        '  zhongli attack;',
        '  pick_up_crystallize("any");',
        '  if .bennett.skill.ready {',
        '    bennett skill, attack;',
        '  } else {',
        '    bennett swap;',
        '    wait(8);',
        '    bennett attack;',
        '  }',
        '  bennett swap;',
        '  wait(3);',
        '}',
      ].join('\n')
    )
    expect(notes).toEqual([])
  })

  it('swaps back to the member the rotation loops to, only when another is on the field', () => {
    const team = names(['Xiangling', 'Bennett', 'Xingqiu'])
    const toThird = rotationToGcsim({
      text: 'Xiangling E Q -> Bennett E -> Xingqiu E -> Bennett',
      members: team,
    })
    expect(
      toThird.script.endsWith('  xingqiu skill;\n  bennett swap;\n}')
    ).toBe(true)
    for (const text of [
      'Xiangling E Q -> Bennett E -> Xiangling',
      'Xiangling E Q -> Bennett E Q -> Bennett',
    ])
      expect(rotationToGcsim({ text, members: team }).script).not.toContain(
        'swap'
      )
  })

  it('a Charged Attack gets the Normal Attack gcsim needs before it (`chargeFollows`)', () => {
    const team = names([
      'TravelerCryo',
      'HuTao',
      'Arlecchino',
      'Bennett',
    ] as CharacterKey[])
    const { script, notes } = rotationToGcsim({
      text: 'TravelerCryo E CA Q -> HuTao E N2 CA CA -> Arlecchino E CA -> Bennett Q',
      members: team,
    })
    // (after a Skill: one added; after N2 it charges as written, and again after the Charged Attack)
    expect(script).toContain('  luminecryo skill, attack, charge, burst;')
    expect(script).toContain('  hutao skill, attack:2, charge, attack, charge;')
    // (Arlecchino charges from idle in gcsim too)
    expect(script).toContain('  arlecchino skill, charge;')
    expect(
      notes.filter((n) => /Normal Attack right before/.test(n))
    ).toHaveLength(2)
  })

  it.each([
    ['Skirk E CA', 'skirk skill, charge;'],
    ['Furina E CA', 'furina skill, charge;'],
    ['Yanfei E CA', 'yanfei skill, charge;'],
    ['Diluc E CA', 'diluc skill, charge;'],
    ['Wriothesley E CA', 'wriothesley skill, attack, charge;'],
    ['ShikanoinHeizou E CA', 'shikanoinheizou skill, attack, charge;'],
    ['Prune E CA', 'prune skill, attack, charge;'],
    // (freed by their Skill until they attack)
    ['Iansan E CA CA', 'iansan skill, charge, attack, charge;'],
    ['Iansan E D CA', 'iansan skill, dash, charge;'],
    ['Iansan E W1 CA', 'iansan charge;'],
    ['Iansan E N1 D CA', 'iansan skill, attack, dash, attack, charge;'],
    ['Iansan CA', 'iansan attack, charge;'],
    ['Valeriy E Q CA', 'valeriy skill, burst, charge;'],
    ['Valeriy E N1 D CA', 'valeriy skill, attack, dash, attack, charge;'],
    // (an aimed shot)
    ['Tartaglia CA', 'tartaglia aim;'],
  ])('%s: %s', (text, line) => {
    const [who] = text.split(' ')
    const { script } = rotationToGcsim({
      text,
      members: names([who as CharacterKey]),
    })
    expect(script).toContain(`  ${line}`)
  })

  it('a charge their Skill freed is still free after a swap', () => {
    const { script, notes } = rotationToGcsim({
      text: 'Iansan E -> Bennett E -> Iansan CA -> Bennett Q -> Iansan CA',
      members: names(['Iansan', 'Bennett']),
    })
    expect(script.split('\n').slice(2, -1)).toEqual([
      '  iansan skill;',
      '  bennett skill;',
      '  iansan charge;',
      '  bennett burst;',
      '  iansan attack, charge;',
    ])
    expect(notes).toHaveLength(1)
  })

  it("Anastasya's Doom names the member it unseals, as kqmsim needs, and reads back", () => {
    const team = names([
      'Anastasya',
      'Odette',
      'Danica',
      'Mitya',
    ] as CharacterKey[])
    const { script } = roundTrip(
      'Odette E E -> Anastasya hE N4 Q N5 E N3 E N3 -> Danica Q',
      team
    )
    // (Odette is 2nd in the party, Danica 3rd; a tap Skill before her Burst is her own Skill)
    expect(script).toContain(
      '  anastasya skill[hold=1], attack:4, burst, attack:5, skill[unseal=2], attack:3, skill[unseal=3], attack:3;'
    )
    expect(
      rotationToGcsim({ text: 'Anastasya E N3 Q E', members: team }).script
    ).toContain('anastasya skill, attack:3, burst, skill;')
  })

  it("Mavuika's Flamestrider: a `charge` for each spin and one for the finisher, early dashes", () => {
    const team = names(['Mavuika'])
    const line = (script: string) => script.split('\n').at(-2)?.trim()
    expect(
      line(roundTrip('Mavuika Q CF D C3F D C2F N1 C5F D N1', team).script)
    ).toBe(
      'mavuika burst, charge, charge[final=1], dash[charge_cancel=1], ' +
        'charge:3, charge[hold=6], charge[final=1], dash[charge_cancel=1], ' +
        'charge:2, charge[final=1], attack, charge:5, charge[final=1], dash, attack;'
    )
    // (spins written one by one go on with each other: this is C3F, then C2)
    const { script } = rotationToGcsim({
      text: 'Mavuika Q CA CA CF D C2 D CA D CA',
      members: team,
    })
    expect(line(script)).toBe(
      'mavuika burst, charge, charge, charge, charge[hold=6], charge[final=1], ' +
        'dash[charge_cancel=1], charge:2, dash, charge, dash[charge_cancel=1], charge;'
    )
    // (on foot gcsim refuses the early dash)
    expect(
      line(rotationToGcsim({ text: 'Mavuika E CA D CA', members: team }).script)
    ).toBe('mavuika skill, charge, dash, charge;')
  })

  it("Mavuika's Skill on cooldown in her blessing switches her form: `recast`", () => {
    const team = names(['Mavuika', 'Bennett', 'Citlali'])
    const lines = (text: string, opener?: string) =>
      rotationToGcsim({ text, opener, members: team })
        .script.split('\n')
        .map((l) => l.trim())
    expect(
      roundTrip(
        'Mavuika E -> Bennett E Q W2 -> Citlali E Q N3 W3 -> Mavuika E CA D CA D CA D CA D CA N3',
        team
      ).script
    ).toContain(
      'mavuika skill[recast=1], charge, dash[charge_cancel=1], charge'
    )
    // (a third one is back to the ring, on foot; a held one after the cooldown is a new Skill)
    expect(
      lines('Mavuika E N1 E N3 E N1 -> Bennett E Q W5 -> Citlali E Q W7')
    ).toContain(
      'mavuika skill, attack, skill[recast=1], attack:3, skill[recast=1], attack;'
    )
    expect(lines('Mavuika hE N3 -> Bennett E Q')).toContain(
      'mavuika skill[hold=1], attack:3;'
    )
    // (asked for when ready, gcsim's "ready" is the Skill off cooldown)
    expect(
      lines('Mavuika E -> Bennett E Q W5 -> Mavuika E? N1 W9')
    ).not.toContain('mavuika skill[recast=1];')
    // (a loop so short that the same press is a new Skill in one and a switch in the next)
    expect(lines('Mavuika E -> Bennett E Q -> Mavuika E N1')).toContain(
      'mavuika skill, attack;'
    )
  })

  it("Mualani's waits while she surfs are a walk, Tartaglia's melee Charged Attack a charge", () => {
    const surf = rotationToGcsim({
      text: 'Mualani E W1 N1 W42f N1 E W0.5 N1 -> Bennett E -> Mualani W0.2 Q',
      members: names(['Mualani', 'Bennett']),
    }).script
    expect(surf).toContain(
      '  mualani skill, walk[f=60], attack, walk[f=42], attack, skill;\n  wait(30);'
    )
    expect(surf).toContain('  wait(12);\n  mualani burst;')
    const stance = roundTrip(
      'Tartaglia CA E N2 CA N1 CA E CA -> Bennett E',
      names(['Tartaglia', 'Bennett'])
    ).script
    expect(stance).toContain(
      'tartaglia aim, skill, attack:2, charge, attack, charge, skill, aim;'
    )
  })

  it("Kirara's hold is her whole roll, which gcsim takes in frames", () => {
    const { script } = roundTrip(
      'Kirara hE -> Yaoyao hE -> Kirara hE[short]',
      names(['Kirara', 'Yaoyao'])
    )
    expect(script).toContain('  kirara skill[hold=600];')
    expect(script).toContain('  yaoyao skill[hold=1];')
    expect(script).toContain('  kirara skill[short_hold=1];')
  })

  it("Fischl's Skill with Oz out recalls him, which gcsim waits for without `recast`", () => {
    const team = names(['Fischl', 'Bennett', 'Xiangling'])
    const script = (text: string) =>
      rotationToGcsim({ text, members: team }).script
    expect(
      script('Fischl E N2 -> Bennett E N5 -> Fischl E -> Xiangling W22')
    ).toContain(
      '  fischl skill, attack:2;\n  bennett skill, attack:5;\n  fischl skill[recast=1];'
    )
    // (out in the first rotation only, and "ready" with either)
    const optional = script('Fischl E? N2 -> Bennett E N5 -> Xiangling N5')
    expect(optional).toContain(
      '  if (.fischl.skill.ready || .fischl.oz) {\n    fischl skill[recast=1];\n  }'
    )
    expect(gcsimRotation(optional, team)).toMatchObject({
      rotation:
        'Fischl E[recast]? N2 -> Bennett E N5 -> Xiangling N5 -> Fischl',
      notes: [],
    })
  })

  it("Fischl's Skill also where Oz is out only if somebody lacked the Energy to Burst", () => {
    const fischl = (wait: number) =>
      rotationToGcsim({
        text: `Fischl E Q? -> Bennett N5 Q? -> Xiangling N5 Q? N1 W${wait}`,
        members: names(['Fischl', 'Bennett', 'Xiangling']),
        constellations: { Fischl: 6 },
      }).script
    expect(fischl(3.5)).toContain('  fischl skill[recast=1];')
    expect(fischl(5)).toContain('  fischl skill;')
  })

  it("the metres Iansan's Scale counts for each action, unless the rotation has its own", () => {
    const team = names(['Iansan', 'Varesa', 'Bennett'])
    const { script } = roundTrip(
      'Iansan E Q -> Varesa E CA N2[movement=3] D W0.5 -> Bennett Q N1',
      team
    )
    expect(script).toContain(
      [
        '  iansan skill, burst;',
        '  varesa skill[movement=6], charge[movement=6], attack[movement=3]:2, dash[movement=6];',
        '  wait(30);',
        '  bennett burst[movement=6], attack[movement=6];',
      ].join('\n')
    )
    expect(roundTrip('Iansan E -> Bennett Q N1', team).script).toContain(
      '  bennett burst, attack;'
    )
  })

  it("Varesa's plunges hit on the way down, as they do here", () => {
    const { script } = roundTrip('Varesa E CA P', names(['Varesa']))
    expect(script).toContain(
      '  varesa skill, charge, high_plunge[collision=1];'
    )
  })

  it("Beidou's held Skill is a counter, the only one gcsim has", () => {
    const { script, notes } = rotationToGcsim({
      text: 'Beidou hE N1 hE[stacks=1] N1 E',
      members: names(['Beidou']),
    })
    expect(script).toContain(
      '  beidou skill[counter=2], attack, skill[counter=1], attack, skill;'
    )
    expect(notes).toHaveLength(2)
  })

  it("Itto's Burst out of an attack asks for the stack an N1 leaves him", () => {
    const team = names(['AratakiItto', 'Gorou'])
    const { script } = roundTrip('Itto N1 Q N2 CA -> Gorou E -> Itto Q?', team)
    expect(script).toContain('attack, burst[prestack=1], attack:2, charge;')
    expect(script.match(/prestack/g)).toHaveLength(1)
    expect(script).toContain('gorou skill;')
  })

  it("a dash picks up a shard for the Geo resonance's shield, as it does here", () => {
    const text = 'Zhongli E D -> Neuvillette E D -> Bennett E -> Navia E D N1'
    const team = names(['Zhongli', 'Neuvillette', 'Bennett', 'Navia'])
    const { script } = roundTrip(text, team)
    const pickup =
      /dash;\n {2}if \.gadgets\.crystallizeshard\.all \{\n {4}pick_up_crystallize\("any"\);\n {2}\}/g
    expect(script.match(pickup)).toHaveLength(3)
    // (without the resonance no shield counts, and a "PU" decides alone)
    expect(
      roundTrip(
        text.replace('Navia', 'Furina'),
        names(['Zhongli', 'Neuvillette', 'Bennett', 'Furina'])
      ).script
    ).not.toContain('crystallize')
    expect(roundTrip(text.replace('N1', 'PU N1'), team).script).not.toContain(
      'gadgets'
    )
  })

  it("Linnea's Million Ton Crush: four Es get the fifth press gcsim waits for", () => {
    const team = names(['Linnea', 'Zibai'])
    const lines = (text: string) =>
      rotationToGcsim({ text, members: team }).script.split('\n')
    const five = '  linnea skill, skill, skill, skill, skill;'
    expect(lines('Linnea E E E E -> Zibai E')).toContain(five)
    expect(lines('Linnea E E E E E -> Zibai E')).toContain(five)
    expect(lines('Linnea E E E -> Zibai E')).toContain(
      '  linnea skill, skill, skill;'
    )
  })

  it("names gcsim knows: a Traveler by the player's gender", () => {
    expect(gcsimCharacterName('TravelerAnemo' as CharacterKey, 'M')).toBe(
      'aetheranemo'
    )
    expect(gcsimCharacterName('TravelerAnemo' as CharacterKey, 'F')).toBe(
      'lumineanemo'
    )
    expect(gcsimCharacterName('RaidenShogun')).toBe('raidenshogun')
  })

  it("notes what gcsim can't say, and an empty rotation is nothing", () => {
    const team = names(['Qingping', 'Bennett'])
    const { notes } = rotationToGcsim({
      text: 'Qingping E[foresight=crit,er] -> Bennett Q',
      members: team,
    })
    expect(notes.join(' ')).toMatch(/Subtle Foresight/)
    expect(rotationToGcsim({ text: '', members: team }).script).toBe('')
  })

  it('which sim has a character: gcsim, only kqmsim, or neither yet', () => {
    expect(GCSIM_ROSTER.Furina).toBe('gcsim')
    expect(GCSIM_ROSTER.Anastasya).toBe('kqmsim')
    expect(GCSIM_ROSTER.Kachina).toBeUndefined()
  })

  describe('with Archaic Petra', () => {
    const team = names(['Neuvillette', 'Furina', 'Zhongli', 'Bennett'])
    const exported = (text: string, petra: CharacterKey[], opener?: string) => {
      const { script } = rotationToGcsim({ text, opener, members: team, petra })
      const back = gcsimRotation(script, team)
      expect(back.notes).toEqual([])
      expect(played(back.rotation, team)).toEqual(played(text, team))
      return script.split('\n').map((l) => l.trim())
    }
    const fetched = (who: string, onField = '') => [
      `if .gadgets.crystallizeshard.all && ${onField}.${who}.mods.archaic-4pc < 360 {`,
      `${who} dash;`,
      'pick_up_crystallize("any");',
      '}',
    ]

    it('the wearer dashes to a shard before the next member comes in', () => {
      const text = 'Neuvillette E -> Bennett E Q -> Furina E'
      expect(exported(text, ['Bennett'])).toEqual([
        'active neuvillette;',
        'while 1 {',
        'neuvillette skill;',
        'bennett skill, burst;',
        ...fetched('bennett'),
        'furina skill;',
        '}',
      ])
      expect(exported(text, []).join()).not.toContain('crystallize')
    })

    it('at the end of the rotation and of the first one too', () => {
      const lines = exported(
        'Neuvillette E -> Bennett E',
        ['Bennett'],
        'Furina E -> Bennett E'
      )
      expect(lines.slice(-6)).toEqual([
        'bennett skill;',
        ...fetched('bennett'),
        '}',
      ])
      expect(lines.slice(1, 7)).toEqual([
        'furina skill;',
        'bennett skill;',
        ...fetched('bennett'),
      ])
    })

    it('a dash of its own picks one up, and it waits where the play does', () => {
      const lines = exported('Neuvillette CA -> Zhongli hE D -> Furina E', [
        'Zhongli',
      ])
      const at = lines.indexOf('zhongli skill[hold=1], dash;')
      expect(lines.slice(at + 1, at + 9)).toEqual([
        'pick_up_crystallize("any");',
        'for let i = 0; i < 63 && .zhongli.mods.archaic-4pc < 360 && !.gadgets.crystallizeshard.all; i = i + 1 {',
        'wait(1);',
        '}',
        ...fetched('zhongli'),
      ])
    })

    it('asks whether the wearer is on the field where it may not have come in', () => {
      const lines = exported('Neuvillette E -> Bennett Q? -> Furina E', [
        'Bennett',
      ])
      expect(lines).toContain(fetched('bennett', '.bennett.onfield && ')[0])
    })

    it('a "PU" in the rotation decides alone', () => {
      const lines = exported('Neuvillette E -> Bennett E D PU -> Furina E', [
        'Bennett',
      ])
      expect(lines.join('\n')).not.toContain('gadgets')
      expect(lines.filter((l) => l.startsWith('pick_up'))).toHaveLength(1)
    })
  })
})
