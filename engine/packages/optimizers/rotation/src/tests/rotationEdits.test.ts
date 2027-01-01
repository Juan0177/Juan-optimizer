import { rotationWords, wordsRotationText } from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import {
  allRotationEdits,
  fieldAttacks,
  keepsPlayable,
  mainMember,
  rotationEdits,
  rotationGuard,
  rotationVocabulary,
} from '../rotationEdits'
import { holdsSkill, normalStringLength } from '../rotationKit'

const names = (keys: CharacterKey[]) =>
  keys.map((characterKey) => ({ characterKey, name: characterKey }))

describe('a rotation as words', () => {
  const members = names(['Furina', 'Neuvillette', 'KaedeharaKazuha'])
  it('one action a word: glued ones apart, groups kept whole', () => {
    const steps = rotationWords(
      'Furina EQ -> Kazuha E P (a note) -> Neuvillette 3[CA J] 2N3CA N1 -> Furina',
      members
    )
    expect(steps.map((s) => [s.characterKey, s.name, s.words])).toEqual([
      ['Furina', 'Furina', ['E', 'Q']],
      ['KaedeharaKazuha', 'Kazuha', ['E', 'P']],
      ['Neuvillette', 'Neuvillette', ['3[CA J]', '2[N3 CA]', 'N1']],
      ['Furina', 'Furina', []],
    ])
    expect(wordsRotationText(steps)).toBe(
      'Furina E Q -> Kazuha E P -> Neuvillette 3[CA J] 2[N3 CA] N1 -> Furina'
    )
  })
  it('field attacks count a group’s repeats', () => {
    expect(fieldAttacks(['E', '3[CA J]', '2[N3 CA]', 'N1', 'Q'])).toBe(8)
  })
})

describe('the rotations one change away', () => {
  const members = names(['Furina', 'Neuvillette'])
  const steps = rotationWords(
    'Furina E Q -> Neuvillette 2[N3 CA] -> Furina',
    members
  )
  const texts = rotationEdits(steps, { Furina: ['D'] }).map(wordsRotationText)
  it('steps swapped, the loop back kept last and to whoever plays first', () => {
    expect(texts).toContain('Neuvillette 2[N3 CA] -> Furina E Q -> Neuvillette')
    for (const t of texts) {
      const parts = t.split(' -> ')
      expect(parts.at(-1)).toBe(parts[0].split(' ')[0])
    }
  })
  it('words left out, swapped and added', () => {
    expect(texts).toContain('Furina Q -> Neuvillette 2[N3 CA] -> Furina')
    expect(texts).toContain('Furina Q E -> Neuvillette 2[N3 CA] -> Furina')
    expect(texts).toContain('Furina E D Q -> Neuvillette 2[N3 CA] -> Furina')
  })
  it('a group repeated once more or less, and its own words changed', () => {
    expect(texts).toContain('Furina E Q -> Neuvillette 3[N3 CA] -> Furina')
    expect(texts).toContain('Furina E Q -> Neuvillette N3 CA -> Furina')
    expect(texts).toContain('Furina E Q -> Neuvillette 2[N2 CA] -> Furina')
    expect(texts).toContain('Furina E Q -> Neuvillette 2[CA N3] -> Furina')
  })
  it('a step keeps one word', () => {
    const one = rotationWords('Furina E -> Neuvillette CA', members)
    expect(
      rotationEdits(one, {})
        .map(wordsRotationText)
        .some((t) => /Furina\s*->/.test(t))
    ).toBe(false)
  })
})

describe('the members’ order and visits (a player request)', () => {
  const members = names(['Furina', 'Neuvillette', 'KaedeharaKazuha', 'Xianyun'])
  const steps = rotationWords(
    'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina',
    members
  )
  const vocabulary = rotationVocabulary(steps)
  const texts = (kinds = allRotationEdits) =>
    rotationEdits(steps, vocabulary, kinds).map(wordsRotationText)
  it('a Normal Attack string at any length in one step, inside a repeated group too', () => {
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N1 CA] -> Furina'
    )
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N2 CA] -> Furina'
    )
    // (her string has 3 hits: a longer one only starts it over)
    expect(texts()).not.toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N6 CA] -> Furina'
    )
  })
  it('a step moved anywhere: a support played right before the member who catches its particles', () => {
    expect(texts()).toContain(
      'Kazuha E P -> Xianyun E -> Furina E Q -> Neuvillette 2[N3 CA] -> Kazuha'
    )
    expect(texts()).toContain(
      'Xianyun E -> Furina E Q -> Kazuha E P -> Neuvillette 2[N3 CA] -> Xianyun'
    )
    // (the loop back follows whoever plays first: no swap to the old first member at the end)
    for (const t of texts()) {
      const parts = t.split(' -> ')
      expect(parts.at(-1)).toBe(parts[0].split(' ')[0])
    }
  })
  it('a member back on the field for a Skill or Burst, to refresh a buff', () => {
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Furina E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Kazuha E -> Furina'
    )
    // (no second Burst for a member that has one: it would wait out its cooldown)
    expect(texts()).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Kazuha Q -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(texts()).not.toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Furina Q -> Neuvillette 2[N3 CA] -> Furina'
    )
    // (never next to its own step: that is a word added to it)
    expect(texts()).not.toContain(
      'Furina E Q -> Furina E -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
  })
  it('an extra visit left out, never a member’s only one', () => {
    const twice = rotationWords(
      'Furina E Q -> Kazuha E P -> Furina E -> Neuvillette 2[N3 CA]',
      members
    )
    const edits = rotationEdits(twice, {}).map(wordsRotationText)
    expect(edits).toContain('Kazuha E P -> Furina E -> Neuvillette 2[N3 CA]')
    expect(edits).toContain('Furina E Q -> Kazuha E P -> Neuvillette 2[N3 CA]')
    expect(edits).not.toContain(
      'Furina E Q -> Furina E -> Neuvillette 2[N3 CA]'
    )
  })
  it('only the kinds of change chosen', () => {
    const none = {
      order: false,
      visits: false,
      attacks: false,
      actions: false,
      cadence: false,
    }
    expect(texts(none)).toEqual([])
    const order = texts({ ...none, order: true })
    expect(order).toContain(
      'Kazuha E P -> Furina E Q -> Xianyun E -> Neuvillette 2[N3 CA] -> Kazuha'
    )
    expect(order.every((t) => t.split(' -> ').length === 5)).toBe(true)
    const attacks = texts({ ...none, attacks: true })
    expect(attacks).toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 3[N3 CA] -> Furina'
    )
    expect(attacks).toContain(
      'Furina E Q -> Kazuha E -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(attacks).not.toContain(
      'Furina Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    const actions = texts({ ...none, actions: true })
    expect(actions).toContain(
      'Furina Q -> Kazuha E P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(actions).toContain(
      'Furina E Q -> Kazuha hE P -> Xianyun E -> Neuvillette 2[N3 CA] -> Furina'
    )
    expect(actions).not.toContain(
      'Furina E Q -> Kazuha E P -> Xianyun E -> Neuvillette 3[N3 CA] -> Furina'
    )
    const visits = texts({ ...none, visits: true })
    expect(visits.length).toBeGreaterThan(0)
    expect(visits.every((t) => t.split(' -> ').length === 6)).toBe(true)
  })
})

describe('a kit’s own ways of writing an action', () => {
  const members = names(['Sandrone', 'Beidou', 'Xianyun'])
  const steps = rotationWords(
    'Xianyun E -> Beidou hE -> Sandrone E 2[CA N1] HP',
    members
  )
  const vocabulary = rotationVocabulary(steps, { Sandrone: 1 })
  const texts = rotationEdits(steps, vocabulary).map(wordsRotationText)
  it('a held Skill only for a kit that plays one otherwise than a tap', () => {
    expect(holdsSkill('Furina')).toBe(false)
    expect(holdsSkill('Skirk')).toBe(true)
    // (its hold only in Nightsoul's Blessing, or with Verdant Dew: declared by its kit)
    expect(holdsSkill('Kinich')).toBe(true)
    expect(holdsSkill('Lauma')).toBe(true)
    const furina = rotationVocabulary(
      rotationWords('Furina E Q -> Skirk E N3', [
        { characterKey: 'Furina', name: 'Furina' },
        { characterKey: 'Skirk', name: 'Skirk' },
      ])
    )
    expect(furina.Furina).not.toContain('hE')
    expect(furina.Skirk).toContain('hE')
  })
  it('are in the members’ vocabulary', () => {
    expect(vocabulary.Sandrone).toContain('CA[beams=6]')
    // (before C1 a charge fires 3 beams at most: no more are offered)
    const c0 = rotationVocabulary(steps, { Sandrone: 0 }).Sandrone ?? []
    expect(c0).toContain('CA[beams=2]')
    expect(c0).toContain('CA[beams=3]')
    expect(c0.some((w) => /beams=[4-6]/.test(w))).toBe(false)
    expect(vocabulary.Beidou).toContain('hE[stacks=1]')
  })
  it('are tried in place of the action, in groups too', () => {
    expect(texts).toContain(
      'Xianyun E -> Beidou hE -> Sandrone E 2[CA[beams=4] N1] HP'
    )
    expect(texts).toContain(
      'Xianyun E -> Beidou hE[stacks=1] -> Sandrone E 2[CA N1] HP'
    )
    expect(texts).toContain('Xianyun E -> Beidou E -> Sandrone E 2[CA N1] HP')
    // (Xianyun's Skill has no hold: never written held)
    expect(texts.some((t) => t.startsWith('Xianyun hE'))).toBe(false)
  })
  it('a plunge high, low or with a hit on the way only for a kit that has those', () => {
    const tried = (text: string, keys: CharacterKey[]) => {
      const steps = rotationWords(text, names(keys))
      return rotationEdits(steps, rotationVocabulary(steps)).map(
        wordsRotationText
      )
    }
    const diluc = tried('Xianyun E -> Diluc E J HP N2', ['Xianyun', 'Diluc'])
    expect(diluc).toContain('Xianyun E -> Diluc E J LP N2')
    expect(diluc).toContain('Xianyun E -> Diluc E J HP[collision] N2')
    expect(diluc).toContain('Xianyun E -> Diluc E J HP N2 J LP')
    const gaming = tried('Xianyun E -> Gaming Q 2[E P]', ['Xianyun', 'Gaming'])
    expect(gaming).toContain('Xianyun E -> Gaming Q J P 2[E P]')
    expect(gaming.filter((t) => /[HL]P/.test(t))).toEqual([])
  })
  it('each action in one spelling, whichever the rotation has', () => {
    const steps = rotationWords('Mavuika hE 2[C D] CF', names(['Mavuika']))
    const texts = rotationEdits(steps, rotationVocabulary(steps)).map(
      wordsRotationText
    )
    expect(texts).toContain('Mavuika hE 2[C2 D] CF')
    expect(texts).toContain('Mavuika hE 2[C D] CF CA')
    expect(texts.filter((t) => /\[CA|C1/.test(t))).toEqual([])
  })
})

describe('what a search keeps to', () => {
  const members = names(['Furina', 'Neuvillette', 'Xianyun'])
  const seed = rotationWords(
    'Furina E Q -> Xianyun E -> Neuvillette Q E CA CA CA CA',
    members
  )
  const ok = rotationGuard(seed)
  const words = (text: string) => rotationWords(text, members)
  it('the main DPS is the member with the most field attacks', () => {
    expect(mainMember(seed)).toBe('Neuvillette')
  })
  it('of members with as many attacks, the one with the most hits', () => {
    const team = names(['Bennett', 'Xiangling', 'RaidenShogun'])
    expect(
      mainMember(
        rotationWords('Bennett N2 E N1 -> Xiangling E -> Raiden Q N4 N4', team)
      )
    ).toBe('RaidenShogun')
  })
  describe('one that attacks by itself while it waits in its Skill', () => {
    const team = names(['YumemizukiMizuki', 'Odette', 'Anastasya', 'Faruzan'])
    const own = (text: string) => rotationWords(text, team)
    const text =
      'Anastasya E Q N1 -> Faruzan E Q -> Odette E E -> YumemizukiMizuki N1 E W0.8 OUT0.8 W7.5'
    it('is on the field for as long as it waits', () => {
      expect(mainMember(own(text))).toBe('YumemizukiMizuki')
      expect(mainMember(own(text.replace('W0.8 OUT0.8 W7.5', '')))).toBe(
        'Anastasya'
      )
    })
    it('a wait before the Skill, or anyone else’s, is only a wait', () => {
      expect(mainMember(own('Anastasya E Q N1 -> YumemizukiMizuki W9 E'))).toBe(
        'Anastasya'
      )
      expect(
        mainMember(own('Odette E W9 -> Anastasya N1 -> YumemizukiMizuki E W3'))
      ).toBe('YumemizukiMizuki')
    })
    it('gets no dash or jump that cancels nothing, and may drop a written one', () => {
      const turns = (words: string) =>
        rotationEdits(own(`Odette E E -> YumemizukiMizuki ${words}`), {
          YumemizukiMizuki: ['N1', 'D', 'J'],
        }).map((steps) => steps[1].words.join(' '))
      const idle = /(E|Q\??|W[\d.]+|OUT[\d.]+) [DJ]( |$)/
      const plain = turns('E W0.5 Q? W8')
      expect(plain.length).toBeGreaterThan(5)
      expect(plain.filter((turn) => idle.test(turn))).toEqual([])
      expect(turns('E W8 N1')).toContain('E W8 N1 D')
      const written = turns('E W0.8 OUT0.8 D W4.5')
      expect(written).toContain('E W0.8 OUT0.8 W4.5')
      expect(written).toContain('N1 E W0.8 OUT0.8 D W4.5')
    })
    it('may wait anywhere after its Skill: a Burst later in it', () => {
      const steps = own('Odette E E -> YumemizukiMizuki E Q? W8')
      const vocabulary = rotationVocabulary(steps)
      expect(vocabulary.YumemizukiMizuki).toContain('W0.5')
      expect(vocabulary.Odette).not.toContain('W0.5')
      const turns = rotationEdits(steps, vocabulary).map((next) =>
        next[1]?.words.join(' ')
      )
      expect(turns).toContain('E W0.5 Q? W8')
      expect(turns).not.toContain('W0.5 E Q? W8')
    })
    it('keeps at least half its time in it', () => {
      const keeps = rotationGuard(own(text))
      expect(keeps(own(text.replace('W7.5', 'W5')))).toBe(true)
      expect(keeps(own(text.replace('W0.8 OUT0.8 W7.5', 'W2')))).toBe(false)
    })
  })
  it('the main DPS keeps its Burst unless its cadence may change, and half its field hits', () => {
    expect(
      rotationGuard(seed, { cadence: true })(
        words('Furina E Q -> Xianyun E -> Neuvillette E CA CA CA')
      )
    ).toBe(true)
    // (an N4 is 4 hits: half of 4 Charged Attacks)
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette Q E N4'))).toBe(
      true
    )
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette Q E CA CA'))).toBe(
      true
    )
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette E CA CA CA'))).toBe(
      false
    )
    expect(ok(words('Furina E Q -> Xianyun E -> Neuvillette Q E CA'))).toBe(
      false
    )
  })
  it('the others take at most 2 field attacks over their own', () => {
    expect(
      ok(words('Furina E Q N1 N1 -> Xianyun E -> Neuvillette Q E CA CA CA CA'))
    ).toBe(true)
    expect(
      ok(
        words('Furina E Q N1 N1 N1 -> Xianyun E -> Neuvillette Q E CA CA CA CA')
      )
    ).toBe(false)
  })
})

describe('support vocabulary and meaningless cancel pruning', () => {
  const members = names([
    'Wriothesley',
    'YaeMiko',
    'Odette',
    'Anastasya',
    'Mona',
  ])

  it('keeps idle dashes, jumps and multi-hit combos out of off-field support vocabularies', () => {
    const steps = rotationWords(
      'Odette E E -> YaeMiko E E E -> Anastasya E Q -> Wriothesley E N5 C D',
      members
    )
    const vocab = rotationVocabulary(steps)
    for (const support of ['Odette', 'YaeMiko', 'Anastasya'] as const) {
      expect(vocab[support]).not.toContain('D')
      expect(vocab[support]).not.toContain('J')
      expect(vocab[support]).not.toContain('N2')
      expect(vocab[support]).not.toContain('N3')
      expect(vocab[support]).not.toContain('N4')
      expect(vocab[support]).not.toContain('CA')
      // Supports still keep N1 (for Favonius/Instructor/Hakushin/coordinated triggers) and skills/bursts
      expect(vocab[support]).toContain('N1')
      expect(vocab[support]).toContain('E')
      expect(vocab[support]).toContain('Q')
    }
    expect(vocab.Anastasya).toContain('hE')
    // Main attacker keeps full combo and cancel vocabulary
    expect(vocab.Wriothesley).toContain('D')
    expect(vocab.Wriothesley).toContain('J')
    expect(vocab.Wriothesley).toContain('N4')
    expect(vocab.Wriothesley).toContain('CA')
  })

  it('still allows alt-sprint dashes for Mona and Ayaka even as supports', () => {
    const steps = rotationWords('Mona E Q -> Wriothesley E N3 C', members)
    const vocab = rotationVocabulary(steps)
    expect(vocab.Mona).toContain('D')
    const edits = rotationEdits(steps, vocab).map(wordsRotationText)
    expect(edits).toContain('Mona D E Q -> Wriothesley E N3 C')
  })

  it('prunes leading, consecutive, and trailing non-attack cancels', () => {
    const steps = rotationWords(
      'Odette E E -> Wriothesley E N3 C N3 C D',
      members
    )
    const edits = rotationEdits(steps, {
      Odette: ['D', 'J', 'E'],
      Wriothesley: ['D', 'J', 'N3', 'C'],
    }).map(wordsRotationText)
    expect(edits.some((t) => /Odette (D|J) E/.test(t))).toBe(false)
    expect(edits.some((t) => /Odette E E (D|J)/.test(t))).toBe(false)
    expect(edits.some((t) => /\b(D|J) (D|J)\b/.test(t))).toBe(false)
    expect(edits.some((t) => /Wriothesley (D|J) E/.test(t))).toBe(false)
    // Valid cancel right after a field attack is still allowed
    expect(edits).toContain('Odette E E -> Wriothesley E N3 C D N3 C D')
    // (but not between a Normal Attack and the Charged Attack that needs it)
    expect(edits.some((t) => /N3 (D|J) C\b/.test(t))).toBe(false)
  })

  it('keeps weave-NA supports off field vocabulary while dual carries keep full combos', () => {
    const team = names(['Wriothesley', 'Shenhe', 'Zhongli', 'RaidenShogun'])
    const singleCarry = rotationWords(
      'Shenhe hE N1 Q -> Zhongli N1 hE D -> Wriothesley E 5[N3 CA J] N3 Q',
      team
    )
    const vocab = rotationVocabulary(singleCarry)
    for (const support of ['Shenhe', 'Zhongli'] as const) {
      expect(vocab[support]).not.toContain('N2')
      expect(vocab[support]).not.toContain('N3')
      expect(vocab[support]).not.toContain('CA')
      expect(vocab[support]).not.toContain('J')
    }
    expect(vocab.Shenhe).not.toContain('D')
    expect(vocab.Wriothesley).toContain('N4')
    expect(vocab.Wriothesley).toContain('D')

    // Dual-carry: a second member with >= 3 field attacks in one step keeps field vocabulary
    const dualCarry = rotationWords(
      'Shenhe hE N1 Q -> RaidenShogun Q N3 CA N3 CA N3 -> Wriothesley E 5[N3 CA J]',
      team
    )
    const dualVocab = rotationVocabulary(dualCarry)
    expect(dualVocab.RaidenShogun).toContain('D')
    expect(dualVocab.RaidenShogun).toContain('N4')
    expect(dualVocab.Shenhe).not.toContain('D')
  })

  it('rejects adjacent normal strings, cyclic duplicate visits, plunge-jump drops, and redundant optionals', () => {
    const team = names([
      'Skirk',
      'Faruzan',
      'Xiao',
      'Sucrose',
      'Clorinde',
      'Furina',
    ])
    // Adjacent normal strings (e.g. N5 D N2 N3, N5 N2, 2[N3]) are unplayable
    const skirkSteps = rotationWords(
      'Furina E Q -> Skirk E 2[N3 CA] N5 D N2 -> Furina',
      team
    )
    const skirkEdits = rotationEdits(
      skirkSteps,
      rotationVocabulary(skirkSteps)
    ).map(wordsRotationText)
    expect(skirkEdits.some((t) => /\bN[1-6]\s+N[1-6]\b/.test(t))).toBe(false)
    expect(skirkEdits.some((t) => /2\[N[1-6]\]/.test(t))).toBe(false)
    // Changing N2 -> N5 in place stays allowed
    expect(skirkEdits).toContain(
      'Furina E Q -> Skirk E 2[N3 CA] N5 D N5 -> Furina'
    )

    // Cyclic loop-back duplicate visits (... -> Faruzan E -> Faruzan) are rejected
    const xiaoSteps = rotationWords(
      'Faruzan Q -> Xiao E E Q 12[J HP[collision]] -> Faruzan',
      team
    )
    const xiaoEdits = rotationEdits(
      xiaoSteps,
      rotationVocabulary(xiaoSteps)
    ).map(wordsRotationText)
    expect(xiaoEdits.some((t) => /-> Faruzan [^->]+ -> Faruzan$/.test(t))).toBe(
      false
    )
    // Deleting the jump before Xiao's plunge (`12[J HP[collision]]` -> `12[HP[collision]]`) is rejected
    expect(xiaoEdits.some((t) => /12\[HP\[collision\]\]/.test(t))).toBe(false)

    // Adjacent optional duplicates (`Q Q?`, `E E?`) are rejected while `Q? -> Q` replacement is offered
    const optSteps = rotationWords(
      'Sucrose E N2 Q? -> Clorinde E E 5[N3 E] N3 E? -> Sucrose',
      team
    )
    const optEdits = rotationEdits(optSteps, rotationVocabulary(optSteps)).map(
      wordsRotationText
    )
    expect(optEdits.some((t) => /\bQ\??\s+Q\??\b/.test(t))).toBe(false)
    expect(optEdits.some((t) => /\bE\s+E\?\b|\bE\?\s+E\b/.test(t))).toBe(false)
    expect(optEdits).toContain(
      'Sucrose E N2 Q -> Clorinde E E 5[N3 E] N3 E? -> Sucrose'
    )
  })
})

describe('what a change must not write', () => {
  const team = names(['KaedeharaKazuha', 'Varesa', 'Xiao'])
  const isPlayable = (text: string, from = 'Xiao N1') =>
    keepsPlayable(rotationWords(from, team), rotationWords(text, team))
  it('a Plunging Attack from the ground: after a jump, or what lifts its member', () => {
    for (const text of ['Xiao E J P', 'Kazuha E P', 'Varesa E CA P'])
      expect(isPlayable(text)).toBe(true)
    for (const text of ['Xiao E P', 'Xiao P', 'Kazuha N2 P', 'Varesa E P'])
      expect(isPlayable(text)).toBe(false)
  })
  it('what can’t follow itself as a repeated group, nor another word before it', () => {
    for (const text of ['Xiao J 2[P]', 'Xiao 2[N3]', 'Xiao N1 2[N2 CA]'])
      expect(isPlayable(text)).toBe(false)
    expect(isPlayable('Xiao 2[J P]')).toBe(true)
  })
  it('one that was there may stay, no other takes its place', () => {
    const from = 'Xiao E P N1'
    expect(isPlayable('Xiao E P N3', from)).toBe(true)
    expect(isPlayable('Xiao E P N1 P', from)).toBe(false)
  })
})

describe('the plunge of a kit that leaps', () => {
  const edited = (text: string, main: CharacterKey) => {
    const steps = rotationWords(text, names([main, 'Bennett']))
    return rotationEdits(steps, rotationVocabulary(steps))
      .map(wordsRotationText)
      .filter((own) => / P\b/.test(own))
  }
  it('is added after what leaps, nowhere else', () => {
    expect(edited('Bennett E -> Chiori E Q N4 D', 'Chiori')).toEqual([
      'Bennett E -> Chiori E P Q N4 D',
    ])
    expect(edited('Bennett E -> Alhaitham hE Q N5 E', 'Alhaitham')).toEqual([
      'Bennett E -> Alhaitham hE P Q N5 E',
    ])
    expect(edited('Bennett E -> Keqing E Q N5', 'Keqing')).toEqual([])
  })
})

describe('Normal Attack strings a search offers', () => {
  const edited = (text: string, keys: CharacterKey[]) => {
    const steps = rotationWords(text, names(keys))
    return rotationEdits(steps, rotationVocabulary(steps)).map(
      wordsRotationText
    )
  }
  const wordsOf = (texts: string[], member: string) =>
    new Set(
      texts.flatMap((t) =>
        t
          .split('->')
          .filter((s) => s.trim().startsWith(member))
          .flatMap((s) => s.match(/N[1-6]/g) ?? [])
      )
    )
  it('know each kit’s string, one that counts it itself too', () => {
    const strings = { Neuvillette: 3, RaidenShogun: 5, HuTao: 6, Klee: 3 }
    for (const [key, length] of Object.entries(strings))
      expect(normalStringLength(key as CharacterKey), key).toBe(length)
  })
  it('go no longer than the string, in groups and the vocabulary too', () => {
    const texts = edited('Furina E Q -> Neuvillette N2 2[N1 CA] Q', [
      'Furina',
      'Neuvillette',
    ])
    const neuvi = wordsOf(texts, 'Neuvillette')
    expect(neuvi.has('N3')).toBe(true)
    for (const n of ['N4', 'N5', 'N6']) expect(neuvi.has(n)).toBe(false)
    const steps = rotationWords(
      'Neuvillette N2 CA N2 CA Q',
      names(['Neuvillette'])
    )
    expect(rotationVocabulary(steps).Neuvillette).not.toContain('N4')
    const raiden = wordsOf(
      edited('Furina E -> RaidenShogun Q N4 CA N4', ['Furina', 'RaidenShogun']),
      'RaidenShogun'
    )
    expect(raiden.has('N5')).toBe(true)
    expect(raiden.has('N6')).toBe(false)
  })
  it('keep a longer string the rotation already writes (it starts the string over)', () => {
    const neuvi = wordsOf(
      edited('Furina E -> Neuvillette N5 CA Q', ['Furina', 'Neuvillette']),
      'Neuvillette'
    )
    expect(neuvi.has('N4')).toBe(true)
    expect(neuvi.has('N6')).toBe(false)
  })
})
