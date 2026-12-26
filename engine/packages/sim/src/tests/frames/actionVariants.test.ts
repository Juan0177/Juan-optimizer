import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { getCharEle } from '@genshin-optimizer/gi/stats'
import { describe, expect, it } from 'vitest'
import { kitModels } from '../../kits'
import { parseRotation } from '../../parse'
import { simulateRotation } from '../../simulate'
import type { FrameData, RotationReactions } from '../../simulationTypes'
import type { HitElement, KitModel, RotationCalculation } from '../../types'
import { defineKit } from '../../types'

describe('a mode or stance version of an action', () => {
  const members: CharacterKey[] = ['Zibai', 'Linnea', 'Columbina', 'Illuga']
  const text =
    'bina EQ -> illuga EQ -> linnea E -> Zibai E N4 E N4 Q E N4 E -> bina'
  const run = (frameData = {}) =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { Zibai: 0, Columbina: 0, Linnea: 0, Illuga: 6 },
      elements: {
        Zibai: 'geo',
        Linnea: 'geo',
        Columbina: 'hydro',
        Illuga: 'geo',
      },
      frameData,
    })
  const zibaiSkills = (sim: ReturnType<typeof run>) =>
    sim.actions.filter((a) => a.characterKey === 'Zibai' && a.text === 'E')

  describe('a mode or stance’s version of an action', () => {
    it('plays Zibai’s E in Lunar Phase Shift as Spirit Steed’s Stride, with its own frame data', () => {
      const sim = run()
      const skills = zibaiSkills(sim)
      expect(skills.map((a) => a.frameKey)).toEqual([
        'skill',
        'skill@stride',
        'skill@stride',
        'skill@stride',
      ])
      expect(skills[1].variant).toMatchObject({
        label: "Spirit Steed's Stride",
        mode: 'Lunar Phase Shift',
      })
      const data = sim.actionData!.Zibai!
      expect(data['skill'].frames).toBe(52)
      expect(data['skill@stride']).toMatchObject({
        action: { kind: 'skill', text: 'E' },
        variant: { key: 'stride' },
      })
      // (Stride: 61 frames, into a normal attack at 45, plus its 2 × 2 hitlag frames)
      expect(data['skill@stride'].framesInto.normal).toBe(49)
    })
    it('keeps an edit of the ordinary E off the Strides, and an edit of the Stride off the E', () => {
      const plain = zibaiSkills(run())
      const editedE = zibaiSkills(run({ Zibai: { skill: { frames: 40 } } }))
      // the entry E is shorter, the Strides as they were
      expect(editedE[0].frames).toBeLessThan(plain[0].frames)
      expect(editedE.slice(1).map((a) => a.frames)).toEqual(
        plain.slice(1).map((a) => a.frames)
      )
      const editedStride = zibaiSkills(
        run({ Zibai: { 'skill@stride': { framesInto: { normal: 30 } } } })
      )
      expect(editedStride[0].frames).toBe(plain[0].frames)
      expect(editedStride[1].frames).toBeLessThan(plain[1].frames)
    })
    it('records every swap: who to whom, when and how long', () => {
      const sim = run()
      const swaps = sim.swaps ?? []
      // (the kept loop starts with the swap into its first member)
      expect(swaps.map((w) => `${w.from}>${w.to}`).sort()).toEqual([
        'Columbina>Illuga',
        'Illuga>Linnea',
        'Linnea>Zibai',
        'Zibai>Columbina',
      ])
      for (const w of swaps) {
        expect(w.frames).toBe(12)
        expect(w.cooldown).toBeGreaterThanOrEqual(0)
        // the incoming member's first action starts once the swap is over
        const next = sim.actions.find(
          (a) => a.characterKey === w.to && a.start >= w.start
        )
        if (next) expect(next.start).toBeGreaterThanOrEqual(w.start + w.frames)
      }
    })
  })

  describe('versions never change what is played', () => {
    // every kit that names versions, in mixed rotations, with and without its `variant`: the same
    // actions, frames and hits (a version only files the action under its own frame-data key)
    const texts = [
      'E N4 E N4 Q E N4 CA E N2 E CA',
      'Q N4 CA N4 CA E N3 CA hE N2 Q N4',
      'hE N3 CA E Q N5 CA E N1 P D J',
    ]
    const kits = Object.entries(kitModels).filter(([, k]) => k?.variant) as [
      CharacterKey,
      KitModel,
    ][]
    it('covers the kits with versions', () => {
      expect(kits.length).toBeGreaterThan(40)
    })
    it.each(kits)(
      '%s',
      (ck, kit) => {
        const plain: KitModel = { ...kit, variant: undefined }
        for (const text of texts)
          for (const cons of [0, 6]) {
            const play = (k: KitModel) => {
              try {
                const sim = simulateRotation({
                  rotation: parseRotation(`${ck} ${text} -> ${ck}`, [
                    { characterKey: ck, name: ck },
                  ]),
                  members: [ck],
                  constellations: { [ck]: cons },
                  elements: { [ck]: kit.element },
                  kits: { [ck]: k },
                  repeats: 2,
                  keep: 'all',
                })
                return JSON.stringify({
                  frames: sim.frames,
                  actions: sim.actions.map((a) => [a.text, a.start, a.frames]),
                  hits: sim.hits.map((h) => [h.t, h.path.join('.'), h.label]),
                })
              } catch (e) {
                return `throws ${(e as Error).message}`
              }
            }
            expect(play(kit), `${text} C${cons}`).toBe(play(plain))
          }
      },
      60_000
    )
  })
})

describe('the kits’ mode and stance versions (A–H)', () => {
  interface Case {
    members: CharacterKey[]
    text: string
    cons?: number
    reactions?: RotationReactions
    /** The member's frame keys, in order */
    keys: string[]
    /** Each version's label */
    labels: Record<string, string>
  }

  const cases: Record<string, Case> = {
    Anastasya: {
      members: ['Anastasya'],
      // one Blessed Spear N5 string ends the Honor Sealing (value 120): Doom's three attacks follow
      text: 'ana N2 hE N2 Q N5 E E E',
      keys: [
        'normal2',
        'skillHold',
        'normal2@honor',
        'burst@honor',
        'normal5@honor',
        'skill@doom1',
        'skill@doom2',
        'skill@doom3',
      ],
      labels: {
        'normal2@honor': 'Blessed Spear',
        'burst@honor': 'The Evernight Yields to Dawn',
        'skill@doom1': 'Palestar Edict: Doom 1-Hit',
        'skill@doom3': 'Palestar Edict: Doom 3-Hit',
      },
    },
    AratakiItto: {
      members: ['AratakiItto'],
      // N4 leaves 3 stacks: left, right, final, then Saichimonji
      text: 'itto N4 CA CA CA CA',
      keys: [
        'normal4',
        'charged@kesagiriLeft',
        'charged@kesagiriRight',
        'charged@kesagiriFinal',
        'charged',
      ],
      labels: {
        'charged@kesagiriLeft': 'Arataki Kesagiri Combo Slash (left)',
        'charged@kesagiriFinal': 'Arataki Kesagiri Final Slash',
      },
    },
    Chasca: {
      members: ['Chasca'],
      text: 'chasca N1 CA E N1 CA Q E',
      keys: [
        'normal1',
        'charged',
        'skill',
        'normal1@nightsoul',
        'charged@nightsoul',
        'burst@nightsoul',
        'skill@nightsoul',
      ],
      labels: {
        'normal1@nightsoul': 'Multitarget Fire (Tap)',
        'charged@nightsoul': 'Multitarget Fire (Hold)',
      },
    },
    Chiori: {
      members: ['Chiori', 'Bennett'],
      text: 'chiori E E',
      keys: ['skill', 'skill@tapestry'],
      labels: { 'skill@tapestry': 'Tapestry' },
    },
    Clorinde: {
      members: ['Clorinde'],
      text: 'clorinde N2 E N2 E Q',
      keys: [
        'normal2',
        'skill',
        'normal2@nightVigil',
        'skill@nightVigil',
        'burst@nightVigil',
      ],
      labels: {
        'normal2@nightVigil': 'Swift Hunt',
        'skill@nightVigil': 'Impale the Night',
      },
    },
    Columbina: {
      members: ['Columbina'],
      text: 'bina CA W2 CA',
      // Dew from 2 s on
      reactions: {
        onHit() {
          return
        },
        dewAt: (t) => (t >= 120 ? 3 : 0),
        consumeDewAt: (_t, n) => n,
      },
      keys: ['charged', 'charged@moondew'],
      labels: { 'charged@moondew': 'Moondew Cleanse' },
    },
    Cyno: {
      members: ['Cyno'],
      text: 'cyno N2 Q N2 CA P E',
      keys: [
        'normal2',
        'burst',
        'normal2@pactsworn',
        'charged@pactsworn',
        'plunge@pactsworn',
        'skill@pactsworn',
      ],
      labels: { 'skill@pactsworn': 'Mortuary Rite' },
    },
    Danica: {
      members: ['Danica'],
      // four Anchor attacks fill the Excitement
      text: 'danica N1 E N4 E',
      keys: ['normal1', 'skill', 'normal4@anchor', 'skill@battleMaid'],
      labels: {
        'normal4@anchor': 'Anchor Normal Attack',
        'skill@battleMaid': 'On-Field Skill E2',
      },
    },
    Dehya: {
      members: ['Dehya'],
      text: 'dehya E E Q N1 D J',
      keys: [
        'skill',
        'skill@rangingFlame',
        'burst',
        'normal1@lioness',
        'dash@lioness',
        'jump@lioness',
      ],
      labels: {
        'skill@rangingFlame': 'Ranging Flame',
        'normal1@lioness': 'Roaring Barrage',
        'jump@lioness': 'Incineration Drive',
      },
    },
    Diluc: {
      members: ['Diluc'],
      text: 'diluc E E E',
      keys: ['skill', 'skill@onslaught2', 'skill@onslaught3'],
      labels: { 'skill@onslaught3': 'Searing Onslaught 3-Hit' },
    },
    Diona: {
      members: ['Diona'],
      cons: 4,
      text: 'diona CA Q CA',
      keys: ['charged', 'burst', 'charged@c4'],
      labels: { 'charged@c4': 'Fully-Charged Aimed Shot (C4)' },
    },
    Durin: {
      members: ['Durin'],
      text: 'durin E N1 E E',
      keys: ['skill', 'normal1@darkness', 'skill', 'skill@purity'],
      labels: {
        'normal1@darkness': 'Transmutation: Denial of Darkness',
        'skill@purity': 'Transmutation: Confirmation of Purity',
      },
    },
    Faruzan: {
      members: ['Faruzan'],
      text: 'faruzan CA E CA CA',
      keys: ['charged', 'skill', 'charged@gale', 'charged'],
      labels: { 'charged@gale': 'Hurricane Arrow' },
    },
    Fischl: {
      members: ['Fischl'],
      text: 'fischl E E',
      keys: ['skill', 'skill@recast'],
      labels: { 'skill@recast': 'Nightrider (recall Oz)' },
    },
    Flins: {
      members: ['Flins'],
      text: 'flins N1 E E Q',
      keys: ['normal1', 'skill', 'skill@manifestFlame', 'burst@symphony'],
      labels: {
        'skill@manifestFlame': 'Northland Spearstorm',
        'burst@symphony': 'Thunderous Symphony',
      },
    },
    Freminet: {
      members: ['Freminet'],
      text: 'freminet E N4 N1 W10 E N2 E W10 E N4 E',
      keys: [
        'skill',
        'normal4',
        'normal1@shatteringLv4',
        'skill',
        'normal2',
        'skill@shattering',
        'skill',
        'normal4',
        'skill@shatteringLv4',
      ],
      labels: {
        'skill@shattering': 'Shattering Pressure',
        'skill@shatteringLv4': 'Shattering Pressure (Level 4)',
      },
    },
    Furina: {
      members: ['Furina'],
      text: 'furina N1 CA E',
      keys: ['normal1', 'charged', 'skill@pneuma'],
      labels: { 'skill@pneuma': 'Singer of Many Waters' },
    },
    Gaming: {
      members: ['Gaming'],
      text: 'gaming E P P',
      keys: ['skill', 'plunge@cloudstrider', 'plunge'],
      labels: {
        'plunge@cloudstrider': 'Plunging Attack: Charmed Cloudstrider',
      },
    },
    Ganyu: {
      members: ['Ganyu'],
      cons: 6,
      text: 'ganyu CA E CA CA',
      keys: ['charged', 'skill', 'charged@c6', 'charged'],
      labels: { 'charged@c6': 'Frostflake Arrow (C6, no charging)' },
    },
    HuTao: {
      members: ['HuTao'],
      text: 'hutao CA P E N1 CA P',
      keys: [
        'charged',
        'plunge',
        'skill',
        'normal1@paramita',
        'charged@paramita',
        'plunge@paramita',
      ],
      labels: { 'charged@paramita': 'Charged Attack' },
    },
  }

  const play = (c: Case, frameData: FrameData = {}) =>
    simulateRotation({
      rotation: parseRotation(
        c.text,
        c.members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members: c.members,
      elements: Object.fromEntries(
        c.members.map((m) => [m, getCharEle(m)])
      ) as never,
      constellations: Object.fromEntries(
        c.members.map((m) => [m, c.cons ?? 0])
      ),
      reactions: c.reactions,
      repeats: 1,
      keep: 'all',
      frameData,
    })

  for (const [key, c] of Object.entries(cases)) {
    const member = key as CharacterKey
    const own = (sim: ReturnType<typeof play>) =>
      sim.actions.filter((a) => a.characterKey === member)
    it(`plays ${member}'s versions with frame data of their own`, () => {
      const sim = play(c)
      const actions = own(sim)
      expect(actions.map((a) => a.frameKey)).toEqual(c.keys)
      for (const [frameKey, label] of Object.entries(c.labels))
        expect(
          actions.find((a) => a.frameKey === frameKey)?.variant?.label
        ).toBe(label)
      const data = sim.actionData![member]!
      for (const frameKey of c.keys.filter((k) => k.includes('@'))) {
        const [, version] = frameKey.split('@')
        expect(data[frameKey]).toMatchObject({ variant: { key: version } })
      }
      // an edit of each version's ordinary action leaves the versions' frames alone
      const bases = [
        ...new Set(
          c.keys.filter((k) => k.includes('@')).map((k) => k.split('@')[0])
        ),
      ]
      const edited = play(c, {
        [member]: Object.fromEntries(bases.map((b) => [b, { frames: 77 }])),
      })
      const versions = (sim: ReturnType<typeof play>) =>
        own(sim)
          .filter((a) => a.variant)
          .map((a) => `${a.frameKey} ${a.frames}`)
      expect(own(edited).map((a) => a.frameKey)).toEqual(c.keys)
      expect(versions(edited)).toEqual(versions(sim))
    })
  }
})

describe('mode and stance versions of actions (kits I–Q)', () => {
  type Options = Partial<Parameters<typeof simulateRotation>[0]>

  const run = (
    members: CharacterKey[],
    text: string,
    extra: Options = {}
  ): ReturnType<typeof simulateRotation> =>
    simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: Object.fromEntries(members.map((k) => [k, getCharEle(k)])),
      constellations: {},
      repeats: 1,
      keep: 'all',
      ...extra,
    })

  const frameKeys = (sim: ReturnType<typeof run>, member: CharacterKey) =>
    sim.actions.filter((a) => a.characterKey === member).map((a) => a.frameKey)

  // Lohen's Masterstroke needs teammate damage (Will to Win) and Joy: as in rotationLohen.test.ts
  const lohenCalculate: RotationCalculation = (_member, path) =>
    path.join('.') === 'base.atk' ? 100 : path[1] === 'hp' ? 20000 : 9
  lohenCalculate.damage = () => [
    { damage: 1001, probability: 0.5 },
    { damage: 3000, probability: 0.5 },
  ]
  const lohenAlly = defineKit({
    characterKey: 'Fischl',
    element: 'electro',
    source: 'test',
    init: () => ({ fired: false }),
    act: () => ({ frames: 1 }),
    onPartyAction(c, s, actor, action) {
      if (actor !== 'Lohen' || action.kind !== 'skill' || s.fired) return
      s.fired = true
      c.hit(1, {
        characterKey: 'Fischl',
        path: ['skill', 'ozDmg'],
        tag: 'skill',
        element: 'physical',
        label: 'Damage probe',
      })
    },
  })

  interface Case {
    member: CharacterKey
    members: CharacterKey[]
    text: string
    /** The member's frame keys, in order */
    keys: string[]
    /** Each version's label, by its frame key */
    labels: Record<string, string>
    extra?: Options
    /** More checks on the run */
    check?: (sim: ReturnType<typeof run>) => void
  }

  const cases: Case[] = [
    {
      member: 'Iansan',
      members: ['Iansan', 'Bennett'],
      text: 'Iansan CA E N1 CA W1',
      keys: ['charged', 'skill', 'normal1@swift', 'charged@swift'],
      labels: {
        'normal1@swift': 'Swift Stormflight',
        'charged@swift': 'Swift Stormflight',
      },
    },
    {
      member: 'Ifa',
      members: ['Ifa', 'Bennett'],
      text: 'Ifa N1 E N1 CA D Q E W1',
      keys: [
        'normal1',
        'skill',
        'normal1@nightsoul',
        'charged@nightsoul',
        'dash@nightsoul',
        'burst@nightsoul',
        'skill@nightsoul',
      ],
      labels: {
        'normal1@nightsoul': 'Tonic Shot',
        'skill@nightsoul': "End Nightsoul's Blessing",
      },
    },
    {
      member: 'Jahoda',
      members: ['Jahoda', 'Ineffa'],
      text: 'Jahoda E E W1',
      keys: ['skill', 'skill@drain'],
      labels: { 'skill@drain': 'Drain the Treasure Flask' },
    },
    {
      member: 'Kachina',
      members: ['Kachina', 'Bennett'],
      text: 'Kachina N1 hE N1 E E W1',
      keys: [
        'normal1',
        'skillHold',
        'normal1@riding',
        'skill@dismount',
        'skill@mount',
      ],
      labels: {
        'normal1@riding': 'Turbo Twirly Slam',
        'skill@dismount': 'Dismount Turbo Twirly',
        'skill@mount': 'Mount Turbo Twirly',
      },
    },
    {
      member: 'KamisatoAyato',
      members: ['KamisatoAyato', 'Bennett'],
      text: 'KamisatoAyato N2 E N2 W1',
      keys: ['normal2', 'skill', 'normal2@shunsuiken'],
      labels: { 'normal2@shunsuiken': 'Shunsuiken' },
    },
    {
      member: 'Keqing',
      members: ['Keqing', 'Bennett'],
      text: 'Keqing E E W1',
      keys: ['skill', 'skill@slash'],
      labels: { 'skill@slash': 'Stellar Restoration (blink slash)' },
    },
    {
      member: 'Kinich',
      members: ['Kinich', 'Bennett'],
      text: 'Kinich N2 E N2 W1',
      keys: ['normal2', 'skill', 'normal2@nightsoul'],
      labels: { 'normal2@nightsoul': 'Loop Shot' },
    },
    {
      member: 'KujouSara',
      members: ['KujouSara', 'Bennett'],
      text: 'KujouSara CA E CA W1',
      keys: ['charged', 'skill', 'charged@crowfeather'],
      labels: {
        'charged@crowfeather': 'Fully-Charged Aimed Shot (Crowfeather)',
      },
    },
    {
      member: 'LanYan',
      members: ['LanYan', 'Bennett'],
      text: 'LanYan N1 E N1 W1',
      keys: ['normal1', 'skill', 'normal1@rings'],
      labels: { 'normal1@rings': 'Feathermoon Rings' },
    },
    {
      member: 'Lauma',
      members: ['Lauma', 'Bennett'],
      text: 'Lauma CA N1 CA W1',
      keys: ['charged', 'normal1', 'charged@prayer'],
      labels: { 'charged@prayer': 'Spiritcall Prayer' },
    },
    {
      member: 'Linnea',
      members: ['Linnea', 'Zibai'],
      text: 'Linnea E E E E E W1',
      keys: [
        'skill',
        'skill@feed',
        'skill@feed',
        'skill@crush',
        'skill@fifthTap',
      ],
      labels: {
        'skill@feed': 'Continuous Tapping (feed Lumi)',
        'skill@crush': 'Continuous Tapping (Million Ton Crush)',
        'skill@fifthTap': 'Continuous Tapping (fifth tap)',
      },
    },
    {
      member: 'Lohen',
      members: ['Lohen', 'Fischl'],
      text: 'Fischl E -> Lohen E N4 E W1',
      keys: ['skill', 'normal4', 'skill@etch'],
      labels: { 'skill@etch': 'Etched Into Bone and Soul' },
      extra: {
        calculate: lohenCalculate,
        kits: { Lohen: kitModels.Lohen, Fischl: lohenAlly },
      },
    },
    {
      member: 'Lyney',
      members: ['Lyney', 'Bennett'],
      text: 'Lyney E W15 Q E W1',
      keys: ['skill', 'burst', 'skill@parade'],
      labels: { 'skill@parade': 'Explosive Firework' },
    },
    {
      member: 'Mavuika',
      members: ['Mavuika', 'Bennett'],
      text: 'Mavuika N1 hE N1 CA D J P W1',
      keys: [
        'normal1',
        'skillHold',
        'normal1@flamestrider',
        'charged@flamestrider',
        'dash@flamestrider',
        'jump@flamestrider',
        'plunge@flamestrider',
      ],
      labels: {
        'normal1@flamestrider': 'Flamestrider Normal Attack',
        'plunge@flamestrider': 'Flamestrider Plunging Attack',
      },
    },
    {
      member: 'Mitya',
      members: ['Mitya', 'Bennett'],
      text: 'Mitya CA E E CA W1',
      keys: ['charged', 'skill', 'skill@switch', 'charged@overload'],
      labels: {
        'skill@switch': 'Switch the Detection Core',
        'charged@overload': 'Gradient Detonation',
      },
    },
    {
      member: 'Mualani',
      members: ['Mualani', 'Bennett'],
      // (C2: the blessing starts with 2 Wave Momentum, and the dash makes 3: a Surging Bite; its
      // Puffer and the jump make 3 again; the second Puffer leaves 1)
      text: 'Mualani N1 E D N1 J N1 N1 E W1',
      keys: [
        'normal1',
        'skill',
        'dash@sharky',
        'normal1@surging',
        'jump@sharky',
        'normal1@surging',
        'normal1@sharky',
        'skill@sharky',
      ],
      labels: {
        'normal1@sharky': "Sharky's Bite",
        'normal1@surging': "Sharky's Surging Bite",
        'skill@sharky': "End Nightsoul's Blessing",
      },
      extra: { constellations: { Mualani: 2 } },
      check: (sim) => {
        // each bite's version is the bite it plays
        const bites = sim.actions.filter((a) =>
          a.frameKey?.startsWith('normal1@')
        )
        const hits = sim.hits.filter((h) => h.label.startsWith("Sharky's"))
        expect(bites.map((a) => a.frameKey)).toEqual(
          hits.map((h) =>
            h.label.startsWith("Sharky's Surging")
              ? 'normal1@surging'
              : 'normal1@sharky'
          )
        )
      },
    },
    {
      member: 'Nefer',
      members: ['Nefer', 'Lauma', 'Xingqiu', 'Bennett'],
      text: 'Xingqiu E Q -> Lauma E -> Nefer CA E N1 CA W1',
      keys: ['charged', 'skill', 'normal1', 'charged@phantasm'],
      labels: { 'charged@phantasm': 'Phantasm Performance' },
      extra: { constellations: { Xingqiu: 6 } },
    },
    {
      member: 'Nilou',
      members: ['Nilou', 'Bennett'],
      text: 'Nilou N1 E N1 E W1',
      keys: ['normal1', 'skill', 'normal1@dance', 'skill@whirl'],
      labels: {
        'normal1@dance': 'Sword Dance',
        'skill@whirl': 'Whirling Steps',
      },
    },
    {
      member: 'Odette',
      members: ['Odette', 'Mitya'],
      text: 'Odette E E W1',
      keys: ['skill', 'skill@coda'],
      labels: { 'skill@coda': "Adagio: Coda at Dawn's Tolling" },
    },
    {
      member: 'Prune',
      members: ['Prune', 'Xingqiu'],
      text: 'Xingqiu E -> Prune E E W1',
      keys: ['skill', 'skill@clang'],
      labels: { 'skill@clang': 'Clang Clang! Witch-tribution Comes!' },
    },
  ]

  it.each(cases)('$member: $text', (c) => {
    const sim = run(c.members, c.text, c.extra)
    expect(frameKeys(sim, c.member)).toEqual(c.keys)
    const data = sim.actionData![c.member]!
    for (const [key, label] of Object.entries(c.labels)) {
      const action = sim.actions.find(
        (a) => a.characterKey === c.member && a.frameKey === key
      )!
      expect(action.variant?.label).toBe(label)
      expect(data[key]).toMatchObject({
        variant: { key: key.split('@')[1], label },
      })
    }
    c.check?.(sim)
  })

  it('keeps an edit of the ordinary action off its version, and the other way round', () => {
    const keqing = (frameData = {}) =>
      run(['Keqing', 'Bennett'], 'Keqing E E N1 W1', { frameData })
        .actions.filter((a) => a.characterKey === 'Keqing')
        .map((a) => a.frames)
    // (an action's frames here run to the next action: its edited length shifts its cancels)
    const plain = keqing()
    const editedE = keqing({ Keqing: { skill: { frames: 20 } } })
    expect(editedE[0]).toBeLessThan(plain[0])
    expect(editedE[1]).toBe(plain[1])
    const editedSlash = keqing({ Keqing: { 'skill@slash': { frames: 30 } } })
    expect(editedSlash[0]).toBe(plain[0])
    expect(editedSlash[1]).toBeLessThan(plain[1])

    const mavuika = (frameData = {}) =>
      run(['Mavuika', 'Bennett'], 'Mavuika N1 hE N1 W1', { frameData })
        .actions.filter((a) => a.characterKey === 'Mavuika')
        .map((a) => a.frames)
    const before = mavuika()
    const edited = mavuika({ Mavuika: { normal1: { frames: 20 } } })
    expect(edited[0]).toBeLessThan(before[0])
    expect(edited[2]).toBe(before[2])
  })
})

describe('a mode or stance’s version of an action (Raiden to Zhongli)', () => {
  interface VariantCase {
    member: CharacterKey
    element: HitElement
    /** The party with its elements (the member alone if not given) */
    party?: Partial<Record<CharacterKey, HitElement>>
    constellation?: number
    text: string
    /** The member's frame keys, in order */
    keys: string[]
    /** Each version's label and mode, by its frame key */
    versions: Record<string, [label: string, mode?: string]>
    /** A base key whose edit must leave every version's frames alone */
    edit: string
  }

  const cases: Record<string, VariantCase> = {
    'Raiden: Musou Isshin normals, charged and plunge': {
      member: 'RaidenShogun',
      element: 'electro',
      text: 'Raiden N1 C P Q N1 C P',
      keys: [
        'normal1',
        'charged',
        'plunge',
        'burst',
        'normal1@musou',
        'charged@musou',
        'plunge@musou',
      ],
      versions: {
        'normal1@musou': ['Musou Isshin Normal Attack', 'Musou Isshin'],
        'charged@musou': ['Musou Isshin Charged Attack', 'Musou Isshin'],
        'plunge@musou': ['Musou Isshin Plunging Attack', 'Musou Isshin'],
      },
      edit: 'normal1',
    },
    'Razor: tap and held E in Lightning Fang': {
      member: 'Razor',
      element: 'electro',
      text: 'Razor E Q E hE',
      keys: [
        'skill',
        'burst',
        'skill@lightningFang',
        'skillHold@lightningFang',
      ],
      versions: {
        'skill@lightningFang': ['Claw and Thunder', 'Lightning Fang'],
        'skillHold@lightningFang': [
          'Claw and Thunder (Hold)',
          'Lightning Fang',
        ],
      },
      edit: 'skill',
    },
    'Skirk: the Seven-Phase Flash’s normals, charged, Q and dash': {
      member: 'Skirk',
      element: 'cryo',
      text: 'Skirk N1 C E N1 C Q D',
      keys: [
        'normal1',
        'charged',
        'skill',
        'normal1@sevenPhase',
        'charged@sevenPhase',
        'burst@sevenPhase',
        'dash@sevenPhase',
      ],
      versions: {
        'normal1@sevenPhase': ['Seven-Phase Flash', 'Seven-Phase Flash'],
        'charged@sevenPhase': [
          'Seven-Phase Flash Charged Attack',
          'Seven-Phase Flash',
        ],
        'burst@sevenPhase': ['Havoc: Extinction', 'Seven-Phase Flash'],
        'dash@sevenPhase': ['Seven-Phase Flash Dash', 'Seven-Phase Flash'],
      },
      edit: 'normal1',
    },
    'Tartaglia: the Melee Stance': {
      member: 'Tartaglia',
      element: 'hydro',
      text: 'Tartaglia N1 C Q E N1 C Q E',
      keys: [
        'normal1',
        'charged',
        'burst',
        'skill',
        'normal1@melee',
        'charged@melee',
        'burst@melee',
        'skill@melee',
      ],
      versions: {
        'normal1@melee': ['Melee Stance Normal Attack', 'Melee Stance'],
        'charged@melee': ['Melee Stance Charged Attack', 'Melee Stance'],
        'burst@melee': ['Light of Obliteration', 'Melee Stance'],
        'skill@melee': ['Return to Ranged Stance', 'Melee Stance'],
      },
      edit: 'normal1',
    },
    'Tighnari: the Wreath Arrow in Vijnana Suffusion': {
      member: 'Tighnari',
      element: 'dendro',
      text: 'Tighnari C E C',
      keys: ['charged', 'skill', 'charged@suffusion'],
      versions: { 'charged@suffusion': ['Wreath Arrow', 'Vijnana Suffusion'] },
      edit: 'charged',
    },
    'Valeriy: Direct-Fire Mortar (charged, and a normal right after E)': {
      member: 'Valeriy',
      element: 'electro',
      text: 'Valeriy N1 C E C E N2',
      keys: [
        'normal1',
        'charged',
        'skill',
        'charged@mortar',
        'skill',
        'normal2@mortar',
      ],
      versions: {
        'charged@mortar': ['Direct-Fire Mortar'],
        'normal2@mortar': ['Direct-Fire Mortar'],
      },
      edit: 'charged',
    },
    'Varesa: Follow-Up Strike, Fiery Passion and the Volcanic Kablam': {
      member: 'Varesa',
      element: 'electro',
      text: 'Varesa N1 E N1 Q N1 E C P Q',
      keys: [
        'normal1',
        'skill',
        'normal1@followUp',
        'burst',
        'normal1@fiery',
        'skill@fiery',
        'charged@fieryFollowUp',
        'plunge@fiery',
        'burst@apex',
      ],
      versions: {
        'normal1@followUp': ['Follow-Up Strike'],
        'normal1@fiery': ['Fiery Passion Normal Attack', 'Fiery Passion'],
        'skill@fiery': ['Fiery Passion Rush', 'Fiery Passion'],
        'charged@fieryFollowUp': [
          'Fiery Passion Follow-Up Strike',
          'Fiery Passion',
        ],
        'plunge@fiery': ['Fiery Passion Plunging Attack', 'Fiery Passion'],
        'burst@apex': ['Volcanic Kablam', 'Apex Drive'],
      },
      edit: 'normal1',
    },
    // (in Sturm und Drang, a charged attack without a Four Winds charge is the ordinary one)
    'Varka: Azure Devour and Four Winds’ Ascension in Sturm und Drang': {
      member: 'Varka',
      element: 'anemo',
      party: { Varka: 'anemo', Venti: 'anemo', Bennett: 'pyro' },
      text: 'Varka C E C N5 C N5 E',
      keys: [
        'charged',
        'skill',
        'charged',
        'normal5',
        'charged@sturm',
        'normal5',
        'skill@sturm',
      ],
      versions: {
        'charged@sturm': ['Azure Devour', 'Sturm und Drang'],
        'skill@sturm': ["Four Winds' Ascension", 'Sturm und Drang'],
      },
      edit: 'skill',
    },
    'Vesna: Windborne Blade Lv. 1–3, and Transpose at C6': {
      member: 'Vesna',
      element: 'anemo',
      constellation: 6,
      text: 'Vesna E E E Q E N1',
      keys: [
        'skill',
        'skill@blade1',
        'skill@blade2',
        'burst',
        'skill@blade3',
        'normal1@transpose',
      ],
      versions: {
        'skill@blade1': ['Windborne Blade Lv. 1', 'Armed for Action'],
        'skill@blade2': ['Windborne Blade Lv. 2', 'Armed for Action'],
        'skill@blade3': ['Windborne Blade Lv. 3', 'Armed for Action'],
        'normal1@transpose': ['Windborne Sword: Transpose'],
      },
      edit: 'skill',
    },
    'Wanderer: Windfavored’s normals, charged, dash, jump and Q': {
      member: 'Wanderer',
      element: 'anemo',
      text: 'Wanderer N1 E N1 C D J Q',
      keys: [
        'normal1',
        'skill',
        'normal1@windfavored',
        'charged@windfavored',
        'dash@windfavored',
        'jump@windfavored',
        'burst@windfavored',
      ],
      versions: {
        'normal1@windfavored': ['Kuugo: Fushoudan', 'Windfavored'],
        'charged@windfavored': ['Kuugo: Toufukai', 'Windfavored'],
        'dash@windfavored': ['Windfavored Dash', 'Windfavored'],
        'jump@windfavored': ['Windfavored Jump', 'Windfavored'],
        'burst@windfavored': ['Kyougen: Five Ceremonial Plays', 'Windfavored'],
      },
      edit: 'normal1',
    },
    'Wanderer: the E that ends Windfavored': {
      member: 'Wanderer',
      element: 'anemo',
      text: 'Wanderer N1 E N1 E',
      keys: ['normal1', 'skill', 'normal1@windfavored', 'skill@windfavored'],
      versions: {
        'normal1@windfavored': ['Kuugo: Fushoudan', 'Windfavored'],
        'skill@windfavored': ['End Windfavored', 'Windfavored'],
      },
      edit: 'skill',
    },
    'Xianyun: Skyladder leaps, Driftcloud Waves and her Adeptal Assistance jump':
      {
        member: 'Xianyun',
        element: 'anemo',
        text: 'Xianyun J Q J P E E P E E E P',
        keys: [
          'jump',
          'burst',
          'jump@airborne',
          'plunge',
          'skill',
          'skill@leap2',
          'plunge@driftcloud2',
          'skill',
          'skill@leap2',
          'skill@leap3',
          'plunge@driftcloud3',
        ],
        versions: {
          'jump@airborne': ['High Jump', 'Adeptal Assistance'],
          'skill@leap2': ['Skyladder (leap 2)', 'Cloud Transmogrification'],
          'skill@leap3': ['Skyladder (leap 3)', 'Cloud Transmogrification'],
          'plunge@driftcloud2': [
            'Driftcloud Wave (2 leaps)',
            'Cloud Transmogrification',
          ],
          'plunge@driftcloud3': [
            'Driftcloud Wave (3 leaps)',
            'Cloud Transmogrification',
          ],
        },
        edit: 'jump',
      },
    'Xiao: the Bane of All Evil jump and the Xianyun-assisted plunge': {
      member: 'Xiao',
      element: 'anemo',
      party: { Xiao: 'anemo', Xianyun: 'anemo' },
      text: 'Xiao J P Q J -> Xianyun Q -> Xiao J P',
      keys: ['jump', 'plunge', 'burst', 'jump@bane', 'jump', 'plunge@airborne'],
      versions: {
        'jump@bane': ['High Jump', 'Bane of All Evil'],
        'plunge@airborne': ['Low Plunge', 'Adeptal Assistance'],
      },
      edit: 'plunge',
    },
    'Xilonen: Blade Roller, the Nightsoul plunge and the E that ends it': {
      member: 'Xilonen',
      element: 'geo',
      text: 'Xilonen N1 P E N1 P E',
      keys: [
        'normal1',
        'plunge',
        'skill',
        'normal1@nightsoul',
        'plunge@nightsoul',
        'skill@nightsoul',
      ],
      versions: {
        'normal1@nightsoul': ['Blade Roller', "Nightsoul's Blessing"],
        'plunge@nightsoul': ['High Plunge (Nightsoul)', "Nightsoul's Blessing"],
        'skill@nightsoul': ["End Nightsoul's Blessing", "Nightsoul's Blessing"],
      },
      edit: 'normal1',
    },
  }

  const run = (c: VariantCase, frameData: FrameData = {}) => {
    const party = c.party ?? { [c.member]: c.element }
    const members = Object.keys(party) as CharacterKey[]
    return simulateRotation({
      rotation: parseRotation(
        c.text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      constellations: { [c.member]: c.constellation ?? 0 },
      elements: party,
      repeats: 1,
      frameData,
    })
  }
  const own = (c: VariantCase, sim: ReturnType<typeof run>) =>
    sim.actions.filter((a) => a.characterKey === c.member && a.frameKey)
  /** The button of a frame key (`normal3@musou`: normal) */
  const kindOf = (key: string) =>
    key.startsWith('normal')
      ? 'normal'
      : key.startsWith('skill')
        ? 'skill'
        : key

  for (const [name, c] of Object.entries(cases))
    it(name, () => {
      const sim = run(c)
      expect(sim.warnings).toEqual([])
      const acts = own(c, sim)
      expect(acts.map((a) => a.frameKey)).toEqual(c.keys)
      const data = sim.actionData![c.member]!
      for (const a of acts) {
        const [base, version] = a.frameKey!.split('@')
        if (!version) {
          expect(a.variant).toBeUndefined()
          continue
        }
        const [label, mode] = c.versions[a.frameKey!]
        expect(a.variant).toEqual({
          key: version,
          label,
          ...(mode && { mode }),
        })
        // its own frame-data row, under its button
        expect(data[a.frameKey!]).toMatchObject({
          action: { kind: kindOf(base) },
          variant: { key: version },
        })
      }

      // an edit of the ordinary action leaves its versions' frames as they were
      const edited = own(
        c,
        run(c, {
          [c.member]: { [c.edit]: { frames: data[c.edit].frames + 30 } },
        })
      )
      expect(edited.map((a) => a.frameKey)).toEqual(c.keys)
      const versionFrames = (list: typeof acts) =>
        list.filter((a) => a.variant).map((a) => a.frames)
      expect(versionFrames(edited)).toEqual(versionFrames(acts))
      const first = acts.findIndex((a) => a.frameKey === c.edit)
      expect(edited[first].frames).toBe(acts[first].frames + 30)
    })
})
