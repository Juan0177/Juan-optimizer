/**
 * gcsim fields a block's condition reads in the fight, as gcsim's conditional package has them:
 * ".x.normal" (the next hit of the string), ".airborne" (a jump under Xianyun's buff), kits' own
 * (Clorinde's Night Watch, Mualani's momentum), Nightsoul for any kit with it
 */
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import {
  gcsimFieldLost,
  gcsimFieldRead,
  gcsimMember,
} from '../../simConditions'
import { play } from '../kit'

const seq = (sim: ReturnType<typeof play>, who?: CharacterKey) =>
  sim.actions.filter((a) => !who || a.characterKey === who).map((a) => a.text)

describe('gcsim fields', () => {
  it("counts a stance's own string where gcsim does (Cyno's Burst, Clorinde's Skill)", () => {
    const strings = (text: string, who: CharacterKey) =>
      play(text, [who]).actions.map((a) => a.text)
    // (N2 before it: his ordinary string is at its 3rd hit, his Burst's own at its 1st)
    const next = (who: CharacterKey, lead: string) =>
      strings(
        `${who} N2 ${lead} N1 -> {if .${who.toLowerCase()}.normal == 2: ${who} D | ${who} J}`,
        who
      ).at(-1)
    expect(next('Cyno', 'Q')).toBe('D')
    expect(next('Clorinde', 'E')).toBe('D')
  })
  it('".x.normal": the next hit of the string, 1 again after its last (Razor\'s 4)', () => {
    const after3 = play(
      'Razor N3 -> {if .razor.normal > 3: Razor E | Razor N1}',
      ['Razor'],
      {
        repeats: 1,
      }
    )
    expect(seq(after3)).toEqual(['N3', 'E'])
    const after4 = play(
      'Razor N4 -> {if .razor.normal > 3: Razor E | Razor N1}',
      ['Razor'],
      {
        repeats: 1,
      }
    )
    expect(seq(after4)).toEqual(['N4', 'N1'])
  })

  it('".airborne": after a jump under Xianyun\'s airborne buff only', () => {
    const team: CharacterKey[] = ['Xianyun', 'Chongyun']
    const lifted = play(
      'Xianyun Q -> Chongyun J -> {if .airborne: Chongyun HP | Chongyun N1}',
      team,
      { repeats: 1 }
    )
    expect(seq(lifted, 'Chongyun')).toEqual(['J', 'HP'])
    const grounded = play(
      'Xianyun N1 -> Chongyun J -> {if .airborne: Chongyun HP | Chongyun N1}',
      team,
      { repeats: 1 }
    )
    expect(seq(grounded, 'Chongyun')).toEqual(['J', 'N1'])
  })

  it("kits' own: Clorinde's Night Watch as a \"while\", Mualani's Nightsoul and momentum", () => {
    const vigil = play(
      'Clorinde E -> {while .clorinde.status.clorinde-night-watch > 0: Clorinde N1} -> Clorinde Q',
      ['Clorinde'],
      { repeats: 1 }
    )
    const normals = vigil.actions.filter((a) => a.text === 'N1')
    expect(normals.length).toBeGreaterThan(3)
    expect(vigil.warnings.filter((w) => /rounds/.test(w))).toEqual([])
    const blessing = play(
      'Mualani E -> {while .mualani.nightsoul.state: Mualani N1}',
      ['Mualani'],
      { repeats: 1 }
    )
    expect(
      blessing.actions.filter((a) => a.text === 'N1').length
    ).toBeGreaterThan(3)
    // (gcsim's "while .mualani.momentum < 3 { mualani dash; }": dashes until the bite has 3)
    const momentum = play(
      'Mualani E -> {while .mualani.momentum < 3: Mualani D} -> Mualani N1',
      ['Mualani'],
      { repeats: 1 }
    )
    // (a stack per 0.7 s of surfing: 4 dashes of 24 frames, then a Surging Bite at 3)
    expect(seq(momentum)).toEqual(['E', 'D', 'D', 'D', 'D', 'N1'])
    expect(momentum.hits.some((h) => /Surging Bite/.test(h.label ?? ''))).toBe(
      true
    )
  })

  it('a Skill whose cooldown starts later reads as used from then ("while .chongyun.skill.ready")', () => {
    // (gcsim's SetCDWithDelay: Chongyun's Skill cooldown 34 frames in, read at its 35-frame cancel)
    const sim = play(
      'Chongyun N1 -> {while .chongyun.skill.ready: Chongyun E} -> Chongyun N2',
      ['Chongyun'],
      { repeats: 1 }
    )
    expect(seq(sim)).toEqual(['N1', 'E', 'N2'])
    expect(sim.warnings).toEqual([])
  })

  it('Razor\'s Wolf Within (mods.razor-q) and Fischl\'s Oz (oz) as "while" blocks: they end with them', () => {
    const wolf = play(
      'Razor Q -> {while .razor.mods.razor-q > 0: Razor N1} -> Razor E',
      ['Razor'],
      { repeats: 1 }
    )
    const n1 = wolf.actions.filter((a) => a.text === 'N1')
    expect(n1.length).toBeGreaterThan(5)
    expect(wolf.warnings).toEqual([])
    expect(wolf.actions.at(-1)?.text).toBe('E')
    const oz = play(
      'Fischl E -> {while .fischl.oz: Fischl N1} -> Fischl Q',
      ['Fischl'],
      {
        repeats: 1,
      }
    )
    expect(oz.actions.filter((a) => a.text === 'N1').length).toBeGreaterThan(5)
    expect(oz.warnings).toEqual([])
  })

  it('the import writes only what it reads: fields of members, kits and the party', () => {
    const team: CharacterKey[] = ['Xianyun', 'Clorinde', 'Mualani', 'Bennett']
    const read = (f: string) =>
      gcsimFieldRead(f.slice(1).split('.'), team, kitModels)
    for (const f of [
      '.airborne',
      '.stam',
      '.bennett.normal',
      '.bennett.onfield',
      '.clorinde.bolratio',
      '.clorinde.status.clorinde-night-watch',
      '.bennett.status.xianyun-airborne-buff',
      '.mualani.nightsoul.points',
      '.mualani.momentum',
      '.xianyun.adeptal-assistance',
    ])
      expect(read(f), f).toBe(true)
    const withOz: CharacterKey[] = ['Fischl', 'Razor']
    for (const f of [
      '.fischl.oz',
      '.fischl.oz-duration',
      '.razor.mods.razor-q',
    ])
      expect(gcsimFieldRead(f.slice(1).split('.'), withOz, kitModels), f).toBe(
        true
      )
    for (const f of [
      '.bennett.energy',
      '.bennett.mods.favonius-cd',
      '.bennett.nightsoul.state',
      '.state',
      '.element.pyro',
    ])
      expect(read(f), f).toBe(false)
  })

  it('reads Dendro and compound enemy auras, rejects malformed .element paths, and normalizes aliases like hu_tao', () => {
    const team: CharacterKey[] = ['Nahida', 'Bennett', 'HuTao']
    for (const el of ['dendro', 'quicken', 'frozen', 'burning'])
      expect(gcsimFieldRead(['element', 't0', el], team, kitModels), el).toBe(
        true
      )
    expect(gcsimFieldRead(['element', 'pyro'], team, kitModels)).toBe(false)

    const dendroSim = play(
      'Nahida E W0.5 -> {if .element.t0.dendro: Bennett E | Bennett N1}',
      ['Nahida', 'Bennett'],
      { repeats: 1 }
    )
    expect(seq(dendroSim, 'Bennett')).toEqual(['E'])

    const malformed = play(
      'Bennett E W0.5 -> {if .element.pyro: Bennett E | Bennett N2}',
      ['Bennett'],
      { repeats: 1 }
    )
    expect(seq(malformed)).toEqual(['E', 'N2'])

    expect(gcsimMember('hu_tao', team)).toBe('HuTao')
    expect(gcsimFieldRead(['hu_tao', 'hpratio'], team, kitModels)).toBe(true)
  })

  // juanlab
  it('says which fields need a member swapped out of the team', () => {
    const lost = (f: string, gone: CharacterKey[], team: CharacterKey[]) =>
      gcsimFieldLost(f.slice(1).split('.'), gone, team)
    const team: CharacterKey[] = ['HuTao', 'Yelan', 'Bennett', 'Zhongli']
    for (const f of [
      '.airborne',
      '.hutao.status.xianyun-airborne-buff',
      '.xianyun.skill.ready',
      '.xianyun.adeptal-assistance',
    ]) {
      expect(lost(f, ['Xianyun'], team), f).toBe(true)
      expect(lost(f, ['Charlotte'], team), f).toBe(false)
    }
    // an enemy aura none of the team applies any more (or a part of one)
    for (const el of ['cryo', 'frozen'])
      expect(lost(`.element.t0.${el}`, ['Charlotte'], team), el).toBe(true)
    expect(lost('.element.t0.cryo', ['Charlotte'], ['Diona', 'Yelan'])).toBe(
      false
    )
    for (const el of ['quicken', 'burning', 'dendro'])
      expect(lost(`.element.t0.${el}`, ['Nahida'], team), el).toBe(true)
    expect(lost('.element.t0.hydro', ['Xingqiu'], team)).toBe(false)
    expect(lost('.element.t0.pyro', ['Charlotte'], team)).toBe(false)
    for (const f of ['.stam', '.hutao.hpratio', '.yelan.burst.ready'])
      expect(lost(f, ['Xianyun'], team), f).toBe(false)
  })
})
