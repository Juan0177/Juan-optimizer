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
      '{Fischl N1 E? | Fischl N2 Q} -> Bennett E',
      team
    )
    expect(block.script).toContain(
      '  if .fischl.skill.ready {\n    fischl attack, skill;\n  } else {\n    fischl attack:2, burst;\n  }'
    )
  })

  it('waits in frames, walks, plunges and dashes', () => {
    const team = names(['Xiao', 'Furina'])
    const { script } = roundTrip('Furina E W0.5 -> Xiao Q HP HP LP D J WK30f', team)
    expect(script).toContain('  furina skill;\n  wait(30);')
    expect(script).toContain(
      '  xiao burst, high_plunge, high_plunge, low_plunge, dash, jump, walk[f=30];'
    )
  })

  it('swaps back to the member the rotation loops to, only when another is on the field', () => {
    const team = names(['Xiangling', 'Bennett', 'Xingqiu'])
    const toThird = rotationToGcsim({
      text: 'Xiangling E Q -> Bennett E -> Xingqiu E -> Bennett',
      members: team,
    })
    expect(toThird.script.endsWith('  xingqiu skill;\n  bennett swap;\n}')).toBe(
      true
    )
    for (const text of [
      'Xiangling E Q -> Bennett E -> Xiangling',
      'Xiangling E Q -> Bennett E Q -> Bennett',
    ])
      expect(rotationToGcsim({ text, members: team }).script).not.toContain(
        'swap'
      )
  })

  it("a Charged Attack gets the Normal Attack gcsim needs before it (`chargeFollows`)", () => {
    const team = names(['TravelerCryo', 'HuTao', 'Arlecchino', 'Bennett'] as CharacterKey[])
    const { script, notes } = rotationToGcsim({
      text: 'TravelerCryo E CA Q -> HuTao E N2 CA CA -> Arlecchino E CA -> Bennett Q',
      members: team,
    })
    // (after a Skill: one added; after N2 it charges as written, and again after the Charged Attack)
    expect(script).toContain('  luminecryo skill, attack, charge, burst;')
    expect(script).toContain('  hutao skill, attack:2, charge, attack, charge;')
    // (Arlecchino charges from idle in gcsim too)
    expect(script).toContain('  arlecchino skill, charge;')
    expect(notes.filter((n) => /Normal Attack right before/.test(n))).toHaveLength(
      2
    )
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
    const team = names(['Anastasya', 'Odette', 'Danica', 'Mitya'] as CharacterKey[])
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
})
