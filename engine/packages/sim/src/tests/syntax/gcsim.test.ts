import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import { describe, expect, it } from 'vitest'
import { gcsimRotation, looksLikeGcsim } from '../../gcsimRotation'
import { parseGcsimScript } from '../../gcsimScript'
import type { RotationMember } from '../../parse'
import { parseRotation } from '../../parse'
import { names, play } from '../kit'

const convert = (text: string, members: readonly RotationMember[]) =>
  gcsimRotation(text, members)

/** The writer reads what was made without a word it does not know */
const readsClean = (text: string, members: readonly RotationMember[]) => {
  const parsed = parseRotation(text, members)
  expect(parsed.warnings).toEqual([])
  return parsed
}

/** A player request: paste a gcsim config or rotation and get it in the writer's words */
describe('gcsim rotations', () => {
  it('turns actions into steps, leaving the config lines out', () => {
    const team = names(['Xiangling', 'Bennett', 'Xingqiu'])
    const result = convert(
      `options iteration=1000 duration=90 swap_delay=12;
xiangling char lvl=90/90 cons=4 talent=9,9,9;
xiangling add weapon="thecatch" refine=5 lvl=90/90;
xiangling add set="emblemofseveredfate" count=4;
xiangling add stats hp=4780 atk=311 er=0.518 pyro%=0.466 cr=0.311;
target lvl=100 resist=0.1 radius=2 pos=0,2.4 hp=999999999; # one target
energy every interval=480,720 amount=1;
active xiangling;
// the rotation
xiangling skill;
bennett burst, skill;
xingqiu burst, attack;
xiangling burst, attack:2, attack;`,
      team
    )
    expect(result).toEqual({
      rotation: 'Xiangling E -> Bennett Q E -> Xingqiu Q N1 -> Xiangling Q N3',
      opener: '',
      notes: [],
      names: [
        { written: 'xiangling', characterKey: 'Xiangling' },
        { written: 'bennett', characterKey: 'Bennett' },
        { written: 'xingqiu', characterKey: 'Xingqiu' },
      ],
    })
    readsClean(result.rotation, team)
  })

  it('makes the loop’s first pass the first rotation when it differs, and loops back to the first member', () => {
    const team = names(['Xingqiu', 'Bennett'])
    const result = convert(
      `for let i = 0; i < 5; i = i + 1 {
  if i == 0 {
    bennett skill;
  }
  xingqiu skill, burst;
  bennett burst;
}`,
      team
    )
    expect(result.rotation).toBe('Xingqiu E Q -> Bennett Q -> Xingqiu')
    expect(result.opener).toBe('Bennett E -> Xingqiu E Q -> Bennett Q')
    expect(result.notes).toEqual([])
    readsClean(result.rotation, team)
    readsClean(result.opener, team)
  })

  it('has no first rotation when every pass is the same', () => {
    const team = names(['Xingqiu', 'Bennett'])
    for (const loop of [
      'while 1 {',
      'while true {',
      'for {',
      'for let i = 0; i < 9; i += 1 {',
    ]) {
      const result = convert(
        `${loop}\n  xingqiu skill;\n  bennett burst;\n}`,
        team
      )
      expect(result.rotation, loop).toBe('Xingqiu E -> Bennett Q -> Xingqiu')
      expect(result.opener, loop).toBe('')
      expect(result.notes, loop).toEqual([])
    }
  })

  it('turns Burst and Skill ready checks into Q? and groups', () => {
    const team: RotationMember[] = [
      { characterKey: 'RaidenShogun', name: 'Raiden' },
      { characterKey: 'Xingqiu', name: 'Xingqiu' },
      { characterKey: 'Bennett', name: 'Bennett' },
      { characterKey: 'Sucrose', name: 'Sucrose' },
    ]
    const result = convert(
      `while 1 {
  raiden skill;
  if .xingqiu.burst.ready { xingqiu burst; } else { xingqiu skill, attack; }
  if .bennett.burst.ready { bennett burst, skill; }
  if !.raiden.burst.ready { raiden attack:3; } else { raiden burst, attack:5; }
  if .sucrose.skill.ready { sucrose skill; } else { sucrose attack; }
  if .sucrose.burst.ready { sucrose burst; }
}`,
      team
    )
    expect(result.rotation).toBe(
      'Raiden E -> Xingqiu [Q? : E N1] -> Bennett [Q? E] -> Raiden [Q? N5 : N3] -> Sucrose E?/N1 Q? -> Raiden'
    )
    expect(result.notes).toEqual([])
    readsClean(result.rotation, team)
  })

  it('reads a full Energy check as the Burst being ready, with or without .burst.ready', () => {
    const team = names(['Chasca', 'Ineffa'])
    const result = convert(
      `for let i = 0; i < 4; i = i + 1 {
  chasca skill;
  if .chasca.burst.ready && .chasca.energy == .chasca.energymax { chasca burst; }
  if i > 0 && .ineffa.energy >= .ineffa.energymax { ineffa burst; } else { ineffa skill; }
}`,
      team
    )
    expect(result.rotation).toBe('Chasca E Q? -> Ineffa Q?/E -> Chasca')
    expect(result.opener).toBe('Chasca E Q? -> Ineffa E')
    expect(result.notes).toEqual([])
  })

  it('plays two passes as one rotation when the loop alternates (is_even)', () => {
    const team = names(['Furina', 'Neuvillette'])
    const result = convert(
      `for let i = 0; i < 10; i = i + 1 {
  if is_even(i) { furina skill, burst; } else { furina skill; }
  neuvillette charge:3;
}`,
      team
    )
    expect(result.rotation).toBe(
      'Furina E Q -> Neuvillette CA CA CA -> Furina E -> Neuvillette CA CA CA -> Furina'
    )
    expect(result.opener).toBe('')
    readsClean(result.rotation, team)
  })

  it('keeps a setup before the loop as the first rotation, with an odd pass first after it', () => {
    const team = names(['Bennett', 'Xiangling'])
    const result = convert(
      `bennett burst;
let i = 0;
while i < 4 {
  if !is_even(i) { xiangling burst; }
  xiangling skill;
  i = i + 1;
}`,
      team
    )
    expect(result.opener).toBe('Bennett Q -> Xiangling E')
    expect(result.rotation).toBe('Xiangling Q E E')
    expect(result.notes).toEqual([])
  })

  it('follows functions, their arguments and let constants', () => {
    const team: RotationMember[] = [
      { characterKey: 'KaedeharaKazuha', name: 'Kazuha' },
      { characterKey: 'Bennett', name: 'Bennett' },
    ]
    const result = convert(
      `let first_nuke = true;
fn combo(n number) {
  kazuha skill[hold=1], high_plunge[collision=1];
  if n > 1 { kazuha burst; }
}
let swirl = fn() { kazuha attack; };
for let i = 0; i < 4; i = i + 1 {
  if i == 0 && first_nuke == true { bennett burst; }
  combo(2);
  swirl();
  wait(30);
}`,
      team
    )
    expect(result.opener).toBe('Bennett Q -> Kazuha hE HP[collision] Q N1 W30f')
    expect(result.rotation).toBe('Kazuha hE HP[collision] Q N1 W30f')
    expect(result.notes).toEqual([])
    readsClean(result.rotation, team)
  })

  it('maps gcsim’s action settings to the writer’s', () => {
    const cases: [CharacterKey, string, string][] = [
      ['Fischl', 'fischl skill[recast=1];', 'E[recast]'],
      ['Arlecchino', 'arle charge[early_cancel=1], dash;', 'CA[cancel] D'],
      ['Chasca', 'chasca aim[bullets=4];', 'CA[bullets=4]'],
      ['Ganyu', 'ganyu aim[weakspot=1], aim[hold=2];', 'CA[weakspot] CA'],
      [
        'Beidou',
        'beidou skill[counter=1], skill[counter=0];',
        'hE[stacks=1] E',
      ],
      ['Mavuika', 'mavuika skill[recast=1];', 'E'],
      [
        'Mavuika',
        'mavuika charge[hold=135, final=1], charge[final=1];',
        'C3F CF',
      ],
      ['Sandrone', 'sandrone charge[frames=130];', 'CA[beams=2]'],
      [
        'Varesa',
        'varesa high_plunge[collision=rand()>0.5];',
        'HP[collision=0.5]',
      ],
      ['Xiao', 'xiao low_plunge[collision=0];', 'LP'],
      ['Mualani', 'mualani walk[f=30];', 'WK30f'],
      ['TravelerHydro', 'aetherhydro dash[pickup_droplets=2];', 'D[pickup=2]'],
      ['Klee', 'klee attack[travel=10];', 'N1'],
      ['Xiangling', 'xiangling burst:2, jump, dash;', 'Q Q J D'],
      ['Xiangling', 'xiangling attack:25;', 'N20 N5'],
      ['Lauma', 'lauma skill[hold=1], skill[hold=0];', 'hE E'],
    ]
    for (const [key, text, words] of cases) {
      const team = names([key])
      const result = convert(text, team)
      expect(result.rotation, text).toBe(`${key} ${words}`)
      expect(result.notes, text).toEqual([])
      readsClean(result.rotation, team)
    }
  })

  it('says what it reads differently', () => {
    const run = (key: CharacterKey, text: string) =>
      convert(text, names([key])).notes.map((n) => n.text)
    expect(run('Ganyu', 'ganyu aim[hold=1];')).toEqual([
      'Ganyu: aim[hold=1] played as the fully charged shot (CA)',
    ])
    // (Kirara's short hold is read: hE[short], no note)
    expect(run('Kirara', 'kirara skill[short_hold=1];')).toEqual([])
    expect(run('Kinich', 'kinich attack[direction=1];')).toEqual([
      'Kinich: attack[direction] is not read (played without it)',
    ])
    expect(run('Xiangling', 'xiangling special_skill;')).toEqual([
      'Xiangling: "special_skill" is not an action here: left out',
    ])
  })

  it('leaves out a character not in the team, once, with its line', () => {
    const team = names(['Xiangling', 'Bennett'])
    const result = convert(
      'xiangling skill;\nyelan skill, burst;\nbennett burst;\nyelan attack;',
      team
    )
    expect(result.rotation).toBe('Xiangling E -> Bennett Q -> Xiangling')
    expect(result.notes).toEqual([
      {
        line: 2,
        text: '"yelan" is not in this team: its actions are left out',
      },
    ])
    // (the character it stands for, for a team with the script's characters)
    expect(result.names).toContainEqual({
      written: 'yelan',
      characterKey: undefined,
      character: 'Yelan',
    })
    expect(
      convert('kazuha skill;\nbennett burst;', team).names.find(
        (n) => n.written === 'kazuha'
      )?.character
    ).toBe('KaedeharaKazuha')
  })

  it('knows gcsim’s other names and a name’s start', () => {
    const team: RotationMember[] = [
      { characterKey: 'Alhaitham', name: 'Alhaitham' },
      { characterKey: 'Xilonen', name: 'Xilonen' },
      { characterKey: 'TravelerDendro', name: 'Traveler' },
      { characterKey: 'RaidenShogun', name: 'Raiden Shogun' },
    ]
    const result = convert(
      'haitham skill;\nxilo skill;\nluminedendro burst;\nraidenshogun burst;',
      team
    )
    expect(result.rotation).toBe(
      'Alhaitham E -> Xilonen E -> Traveler Q -> Raiden Shogun Q -> Alhaitham'
    )
    expect(result.notes).toEqual([])
    readsClean(result.rotation, team)
  })

  it('reads a check spanning members as a block of steps, else its Burst made optional', () => {
    const team = names(['Bennett', 'Xiangling', 'Chasca', 'YaeMiko'])
    const span = convert(
      'if .bennett.burst.ready { bennett burst; xiangling burst; } else { bennett skill; }',
      team
    )
    expect(span.rotation).toBe('{Bennett Q? -> Xiangling Q | Bennett E}')
    expect(span.notes).toEqual([])
    readsClean(span.rotation, team)
    // (the check's own Burst not played in its branch: a block on the check itself)
    const gateless = convert(
      'if .bennett.burst.ready { xiangling burst; } else { bennett skill; }',
      team
    )
    expect(gateless.rotation).toBe(
      '{if .bennett.burst.ready: Xiangling Q | Bennett E}'
    )
    expect(gateless.notes).toEqual([])
    readsClean(gateless.rotation, team)
    // (exact, no note: the "else" is the branch without the Burst)
    for (const text of [
      'if .bennett.burst.ready { bennett skill, burst; } else { bennett skill; }',
      'if .bennett.burst.ready { bennett burst; xiangling skill; } else { xiangling skill; }',
    ]) {
      const exact = convert(text, team)
      expect(exact.notes, text).toEqual([])
      readsClean(exact.rotation, team)
    }
    expect(
      convert(
        'if .bennett.burst.ready { bennett skill, burst; } else { bennett skill; }',
        team
      ).rotation
    ).toBe('Bennett E Q?')
    // ("else if": a block in the block's "|" part, Yae's Skill only with her Burst ready)
    const chain = convert(
      'if .chasca.burst.ready { chasca burst; } else if .yae.burst.ready { yae skill, burst; }',
      team
    )
    expect(chain.rotation).toBe('{Chasca Q? | {YaeMiko E Q?}}')
    expect(chain.notes).toEqual([])
    readsClean(chain.rotation, team)
  })

  it('plays what depends on the fight as if true, saying so', () => {
    const team = names(['Xiao', 'Xianyun'])
    const result = convert(
      `while 1 {
  xianyun skill;
  if .status.xianyun-airborne-buff > 0 { xiao high_plunge; } else { xiao attack; }
  while .xiao.status.xiao-burst > 0 { xiao high_plunge; }
}`,
      team
    )
    expect(result.rotation).toBe('Xianyun E -> Xiao HP HP -> Xianyun')
    expect(result.notes).toEqual([
      {
        line: 3,
        text: 'if .status.xianyun-airborne-buff > 0: played as if true',
      },
      { line: 4, text: 'while .xiao.status.xiao-burst > 0: played once' },
    ])
  })

  it('follows only the ready check of a condition that also depends on the fight', () => {
    const result = convert(
      'if .yelan.burst.ready && .yelan.status.breakthrough > 0 { yelan burst; }',
      names(['Yelan'])
    )
    expect(result.rotation).toBe('Yelan Q?')
    expect(result.notes.map((n) => n.text)).toEqual([
      'if .yelan.burst.ready && .yelan.status.breakthrough > 0: only its Burst check is followed',
    ])
  })

  it('leaves out loops that wait for a cooldown (the sim waits by itself), and other waits with a note', () => {
    const team = names(['RaidenShogun', 'Citlali'])
    const result = convert(
      `raidenshogun skill;
while !.raidenshogun.burst.ready { wait(1); }
while .citlali.swap.cd > 0 { wait(1); }
raidenshogun burst;
while .status.foo > 0 { wait(5); }
citlali skill; delay(12); citlali attack;`,
      team
    )
    expect(result.rotation).toBe(
      'RaidenShogun E Q -> Citlali E W12f N1 -> RaidenShogun'
    )
    expect(result.notes.map((n) => n.text)).toEqual([
      'while .status.foo > 0: the wait is left out',
    ])
  })

  it('drops a swap into the member who acts next, and keeps a swap on its own', () => {
    const team = names(['Xingqiu', 'Bennett', 'Xiangling'])
    expect(
      convert(
        'xingqiu swap; xingqiu skill; bennett swap; xiangling skill;',
        team
      ).rotation
    ).toBe('Xingqiu E -> Bennett swap -> Xiangling E -> Xingqiu')
  })

  it('follows switch, nested loops with a count, break and return', () => {
    const team = names(['Bennett', 'Xiangling'])
    const result = convert(
      `let r = 1;
switch r {
  case 0: bennett skill;
  case 1: bennett burst; fallthrough;
  case 2: xiangling skill;
  default: { xiangling burst; }
}
for let j = 0; j < 3; j = j + 1 { xiangling attack; }
fn early() { bennett skill; return; bennett burst; }
early();
while 1 { xiangling burst; break; xiangling skill; }`,
      team
    )
    // (what comes before the loop is its setup: the first rotation)
    expect(result.opener).toBe('Bennett Q -> Xiangling E N3 -> Bennett E')
    expect(result.rotation).toBe('Xiangling Q')
    expect(result.notes).toEqual([])
  })

  it('reads a switch with no value as an if / else if chain, ":0" as nothing and a for with no init', () => {
    const team = names(['Xiangling', 'Bennett', 'Sigewinne'])
    const result = convert(
      `let rot = 9;
for rot > 0; rot = rot - 1 {
  switch {
    case .bennett.burst.ready: bennett burst;
    case rot == 9: bennett skill;
    default: bennett attack;
  }
  xiangling skill, attack:0, burst;
}
sigewinne dash[pickup_droplets=2];`,
      team
    )
    expect(result.opener).toBe('Bennett Q?/E -> Xiangling E Q')
    expect(result.rotation).toBe('Bennett Q?/N1 -> Xiangling E Q -> Bennett')
    expect(result.notes.map((n) => n.text)).toEqual([
      'actions after the loop are left out',
    ])
    expect(
      convert('sigewinne dash[pickup_droplets=2];', team).notes.map(
        (n) => n.text
      )
    ).toEqual([
      'Sigewinne: dash[pickup_droplets] is not read (played without it)',
    ])
  })

  it('notes actions after the loop and calls it does not play', () => {
    const team = names(['Xiangling', 'Bennett'])
    const result = convert(
      `while 1 { xiangling skill; pick_up_crystallize("pyro"); execute_action(1, 2, []); print("x"); set_player_pos(0, 0); }
bennett burst;`,
      team
    )
    // (pick_up_crystallize is read: a pickup, "PU")
    expect(result.rotation).toBe('Xiangling E PU[pyro]')
    expect(result.notes.map((n) => n.text)).toEqual([
      'actions after the loop are left out',
      'execute_action(…): left out',
    ])
  })

  it('keeps what was read before a mistake, saying where reading stopped', () => {
    const team = names(['Xiangling', 'Bennett'])
    const result = convert('xiangling skill;\nbennett burst,\n', team)
    expect(result.rotation).toBe('Xiangling E')
    expect(result.notes).toEqual([
      { line: 3, text: 'a name expected at the end (read up to here)' },
    ])
    expect(convert('xiangling skill;\n@@', team).notes[0]).toEqual({
      line: 2,
      text: '"@" is not gcsim (read up to here)',
    })
  })

  it('never throws on a script cut off anywhere (typed as it is read)', () => {
    const team = names(['Xiangling', 'Bennett', 'Xingqiu', 'Sucrose'])
    const script = `xiangling char lvl=90/90 cons=4 talent=9,9,9;
for let i = 0; i < 4; i = i + 1 {
  if i == 0 { bennett skill[hold=1]; } else if .bennett.burst.ready && !is_even(i) { bennett burst; }
  switch i { case 1: sucrose skill; default: sucrose attack:2, dash; }
  fn f(x) { while x > 0 { xingqiu attack; x = x - 1; } }
  f(2); wait(.5); delay(3);
  xiangling high_plunge[collision=rand()>0.3], low_plunge;
}`
    for (let end = 0; end <= script.length; end++)
      expect(() => convert(script.slice(0, end), team)).not.toThrow()
    const whole = convert(script, team)
    expect(whole.notes.map((n) => n.text)).toEqual([
      'the loop changes every pass: its 2nd and 3rd passes are the rotation',
    ])
    // (waits one after the other are one wait)
    expect(whole.rotation).toContain('Xingqiu N2 W4f')
  })

  it('says only what the passes it uses read differently', () => {
    const result = convert(
      `for let i = 0; i < 9; i = i + 1 {
  xiangling skill;
  if i == 3 { if .status.foo > 0 { bennett burst; } }
}`,
      names(['Xiangling', 'Bennett'])
    )
    expect(result.rotation).toBe('Xiangling E')
    expect(result.notes).toEqual([])
  })

  it('keeps a function’s break and return inside it', () => {
    const result = convert(
      `fn f() { xiangling skill; break; xiangling burst; }
for let i = 0; i < 4; i = i + 1 { f(); bennett burst; }`,
      names(['Xiangling', 'Bennett'])
    )
    expect(result.rotation).toBe('Xiangling E -> Bennett Q -> Xiangling')
  })

  it('reads "while ready" as a "while" block, and a branch only for not ready as a block on it', () => {
    const team = names(['Bennett', 'Xiangling'])
    const loop = convert(
      'for { while .bennett.burst.ready { bennett burst; } xiangling skill; }',
      team
    )
    expect(loop.rotation).toBe(
      '{while .bennett.burst.ready: Bennett Q} -> Xiangling E'
    )
    expect(loop.notes).toEqual([])
    readsClean(loop.rotation, team)
    // (a filler while not ready, then that Burst: exact)
    for (const [text, words] of [
      [
        'if !.bennett.burst.ready { bennett attack:2; }\nbennett burst, skill;',
        'Bennett [Q? : N2 Q] E',
      ],
      [
        'if !.bennett.skill.ready { bennett attack; delay(10); }\nbennett skill[hold=1];',
        'Bennett [hE? : N1 W10f hE]',
      ],
    ] as const) {
      const filler = convert(text, team)
      expect(filler.rotation, text).toBe(words)
      expect(filler.notes, text).toEqual([])
      readsClean(filler.rotation, team)
    }
    const notReady = convert(
      'if !.bennett.burst.ready { bennett attack; } else { }\nxiangling skill;',
      team
    )
    expect(notReady.rotation).toBe(
      '{if !.bennett.burst.ready: Bennett N1} -> Xiangling E'
    )
    expect(notReady.notes).toEqual([])
    readsClean(notReady.rotation, team)
    // (nothing either way: nothing, and no note about it)
    expect(
      convert('if .bennett.burst.ready { yelan burst; }', team).notes.map(
        (n) => n.text
      )
    ).toEqual(['"yelan" is not in this team: its actions are left out'])
  })

  it('counts lines past an unclosed quote, and reads deep nesting as a mistake without throwing', () => {
    const team = names(['Xiangling'])
    expect(
      convert('print("open\nxiangling skill;\n@', team).notes.at(-1)
    ).toEqual({ line: 3, text: '"@" is not gcsim (read up to here)' })
    for (const deep of [
      '{'.repeat(5000),
      `let x = ${'('.repeat(5000)}1;`,
      `let x = ${'!'.repeat(5000)}1;`,
    ]) {
      const result = convert(
        `xiangling skill;
${deep}`,
        team
      )
      expect(result.rotation).toBe('Xiangling E')
      expect(result.notes.map((n) => n.text)).toEqual([
        'nested too deeply (read up to here)',
      ])
    }
  })

  it('says once when a script runs too long', () => {
    const loop = (v: string, inner: string) =>
      `for let ${v} = 0; ${v} < 30; ${v} = ${v} + 1 { ${inner} }`
    const result = convert(
      loop('a', loop('b', loop('c', loop('d', 'xiangling attack;')))),
      names(['Xiangling'])
    )
    expect(
      result.notes.filter((n) => n.text.includes('runs too long'))
    ).toEqual([
      {
        line: undefined,
        text: 'the script runs too long: the rest is left out',
      },
    ])
  })

  it('stops a runaway script', () => {
    const result = convert(
      'let n = 0;\nfn f() { n = n + 1; f(); }\nf();\nxiangling skill;',
      names(['Xiangling'])
    )
    expect(result.rotation).toBe('Xiangling E')
    expect(result.notes.map((n) => n.text)).toEqual([
      'f(…) calls itself too deep: left out',
    ])
  })

  it('says when nothing is played', () => {
    expect(convert('', names(['Bennett']))).toEqual({
      rotation: '',
      opener: '',
      notes: [],
      names: [],
    })
    expect(
      convert('bennett char lvl=90/90 cons=6 talent=9,9,9;', names(['Bennett']))
        .notes
    ).toEqual([{ line: undefined, text: 'no actions found' }])
  })

  it('plays as the writer’s own rotation (the sim takes it)', () => {
    const team: CharacterKey[] = ['Xiangling', 'Bennett', 'Xingqiu', 'Sucrose']
    const { rotation } = convert(
      `while 1 {
  xingqiu skill, burst, attack;
  bennett burst, skill;
  sucrose skill, attack;
  xiangling burst, skill, attack:2;
  if .bennett.skill.ready { bennett skill; }
}`,
      names(team)
    )
    expect(rotation).toBe(
      'Xingqiu E Q N1 -> Bennett Q E -> Sucrose E N1 -> Xiangling Q E N2 -> Bennett E? -> Xingqiu'
    )
    const sim = play(rotation, team)
    expect(sim.hits.some((h) => h.characterKey === 'Xiangling')).toBe(true)
    expect(sim.notes.filter((n) => /not|unknown/i.test(n))).toEqual([])
  })
})

describe('gcsim script', () => {
  it('reads statements with their lines', () => {
    const { body, error } = parseGcsimScript(
      'let x = 1;\nif x > 0 {\n  bennett skill;\n}'
    )
    expect(error).toBeUndefined()
    expect(body.map((s) => [s.kind, s.line])).toEqual([
      ['let', 1],
      ['if', 2],
    ])
  })
})

describe('looksLikeGcsim', () => {
  it('is gcsim', () => {
    expect(looksLikeGcsim('xiangling char lvl=90/90 cons=4;')).toBe(true)
    expect(looksLikeGcsim('  bennett burst, skill;\nxingqiu attack;')).toBe(
      true
    )
    expect(
      looksLikeGcsim('for let i = 0; i < 4; i = i + 1 {\n  raiden skill;\n}')
    ).toBe(true)
  })
  it('is not gcsim', () => {
    expect(looksLikeGcsim('Bennett E -> Xiangling Q N3')).toBe(false)
    expect(looksLikeGcsim('Mavuika E; Bennett Q; Xilonen E N2')).toBe(false)
    expect(looksLikeGcsim('Furina (skill; then swap) E Q')).toBe(false)
    expect(looksLikeGcsim('')).toBe(false)
  })
})
