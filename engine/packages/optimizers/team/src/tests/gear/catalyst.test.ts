import { SandboxStorage } from '@genshin-optimizer/common/database'
import type {
  HitTag,
  KitModel,
  RotationAction,
  RotationActionKind,
  SimContext,
  SimHit,
  SimulationResult,
} from '@genshin-optimizer/engine/sim'
import {
  parseRotation,
  rotationAttacks,
  simulateRotation,
  simulateRotationSamples,
  WornGear,
} from '@genshin-optimizer/engine/sim'
import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum, TeamOptAttack } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { describe, expect, it } from 'vitest'
import { evaluateTeamRotation } from '../../evaluate'

describe('procs of sim weapons/catalyst3.ts on a team', () => {
  type Options = Parameters<typeof simulateRotation>[0]
  type Sim = ReturnType<typeof simulateRotation>
  const members: CharacterKey[] = ['Lisa', 'Bennett']
  const parse = (text: string) =>
    parseRotation(
      text,
      members.map((characterKey) => ({ characterKey, name: characterKey }))
    )

  function options(
    weapon: string,
    schedule: (ctx: SimContext, action: RotationAction) => void,
    frames = 2000,
    extra: Partial<Options> = {}
  ): Options {
    return {
      rotation: parse('Lisa E'),
      members,
      constellations: {},
      elements: { Lisa: 'electro', Bennett: 'pyro' },
      gear: { Lisa: { weapon, refinement: 1 } },
      repeats: 1,
      keep: 'all',
      kits: {
        Lisa: {
          characterKey: 'Lisa',
          element: 'electro',
          source: 'test',
          act(ctx, _state, action) {
            schedule(ctx, action)
            return { frames }
          },
        },
        Bennett: {
          characterKey: 'Bennett',
          element: 'pyro',
          source: 'test',
          act: () => ({ frames }),
        },
      },
      ...extra,
    }
  }
  const run = (...args: Parameters<typeof options>) =>
    simulateRotation(options(...args))
  function hit(
    ctx: SimContext,
    t: number,
    label: string,
    extra: Partial<SimHit> = {}
  ) {
    ctx.hit(t, {
      path: ['normal', '0'],
      tag: 'normal',
      element: 'physical',
      applies: false,
      label,
      ...extra,
    })
  }
  const marker = (ctx: SimContext, t: number, name: string) =>
    hit(ctx, t, name, { path: ['_marker', name], tag: 'other' })
  const attacks = (sim: Sim) => Object.values(rotationAttacks(sim)).flat()
  const state = (sim: Sim, label: string, weapon: string, cond: string) => {
    const attack = attacks(sim).find(
      (a) => a.description === label || a.description?.startsWith(`${label} (`)
    )
    expect(attack, label).toBeDefined()
    return (
      attack?.states?.find(
        (s) => s.owner === 'Lisa' && s.path.join('.') === `${weapon}.${cond}`
      )?.value ?? ''
    )
  }
  const procs = (sim: Sim, weapon: string) =>
    sim.hits.filter((h) => h.path[0] === `weapon:${weapon}`)

  describe('Cashflow Supervision', () => {
    it('gains and refreshes shared stacks, enforces the HP-change ICD and resets after expiry', () => {
      const sim = run('CashflowSupervision', (ctx) => {
        for (const t of [10, 20, 29, 48, 250, 500]) marker(ctx, t, 'hpChange')
        for (const t of [9, 10, 20, 29, 48, 249, 250, 489, 490, 500])
          hit(ctx, t, `probe ${t}`)
      })
      // (a stack refreshed at 250 lasts 240 frames: gcsim's attack modifier no longer applies on
      // its expiry frame, 490, while the stack count still carries over an HP change on it)
      expect(
        [9, 10, 20, 29, 48, 249, 250, 489, 490, 500].map((t) =>
          state(sim, `probe ${t}`, 'CashflowSupervision', 'hpChanges')
        )
      ).toEqual(['', '1', '1', '2', '3', '3', '3', '3', '', '1'])
      expect(sim.buffWindows).toContainEqual(
        expect.objectContaining({
          path: ['CashflowSupervision', '_normalAttackSpeed'],
          value: '0.08',
          start: 48,
          end: 490,
        })
      )
    })

    it('carries its stacks over an HP change on their expiry frame, whose own damage is unbuffed', () => {
      const sim = run('CashflowSupervision', (ctx) => {
        hit(ctx, 278, 'expiry frame')
        for (const t of [0, 19, 38, 278]) marker(ctx, t, 'hpChange')
        hit(ctx, 279, 'after refresh')
      })
      expect(
        state(sim, 'expiry frame', 'CashflowSupervision', 'hpChanges')
      ).toBe('')
      expect(
        state(sim, 'after refresh', 'CashflowSupervision', 'hpChanges')
      ).toBe('3')
    })

    it.each([
      [1, 'CashflowSupervision', 0.08],
      [5, 'CashflowSupervision', 0.16],
      [1, 'candidate', 0],
    ] as const)('gives its three-stack ATK SPD to Normal Attacks only (R%i %s)', (refinement, worn, speed) => {
      const seen: Partial<Record<string, number>> = {}
      run(
        'CashflowSupervision',
        (ctx, action) => {
          if (action.kind === 'skill')
            for (const t of [0, 19, 38]) marker(ctx, t, 'hpChange')
          else
            seen[action.kind] =
              action.kind === 'normal'
                ? ctx.normalAttackSpeed(false)
                : ctx.attackSpeed
        },
        50,
        {
          rotation: parse('Lisa E N1 CA'),
          gear: {
            Lisa:
              worn === 'candidate'
                ? {
                    weapon: 'OtherworldlyStory',
                    candidates: { weapons: ['CashflowSupervision'] },
                  }
                : { weapon: worn, refinement },
          },
        }
      )
      expect(seen['normal']).toBeCloseTo(speed)
      expect(seen['charged']).toBe(0)
    })

    it('uses the holder clock for the ICD and duration', () => {
      const sim = run('CashflowSupervision', (ctx) => {
        for (const t of [0, 19, 39]) marker(ctx, t, 'hpChange')
        hit(ctx, 5, 'pause', {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          animationPause: 20,
        })
        for (const t of [19, 39, 278, 279]) hit(ctx, t, `probe ${t}`)
      })
      expect(
        [19, 39, 278, 279].map((t) =>
          state(sim, `probe ${t}`, 'CashflowSupervision', 'hpChanges')
        )
      ).toEqual(['1', '2', '2', ''])
    })

    it('uses effective tracked HP changes, rejecting pure overheal', () => {
      const sim = run(
        'CashflowSupervision',
        (ctx) => {
          ctx.healPercent('Lisa', 0.1, ['Lisa']) // full HP: no change
          ctx.at(20, (at) => at.drainHp('Lisa', 0.1))
          ctx.at(40, (at) => at.healPercent('Lisa', 0.2, ['Lisa']))
          for (const t of [1, 21, 41]) hit(ctx, t, `probe ${t}`)
        },
        500,
        {
          calculate: (_k, path) =>
            path.join('.') === 'total.hp' ? 10000 : undefined,
        }
      )
      expect(
        [1, 21, 41].map((t) =>
          state(sim, `probe ${t}`, 'CashflowSupervision', 'hpChanges')
        )
      ).toEqual(['', '1', '2'])
    })

    it('opens candidate buffs without quickening the play, and cannot gain off field', () => {
      const speeds: number[] = []
      const gear = WornGear.of({
        Lisa: {
          weapon: 'OtherworldlyStory',
          candidates: { weapons: ['CashflowSupervision'] },
        },
      })
      const sim = run(
        'CashflowSupervision',
        (ctx) => {
          for (const t of [0, 19, 38, 100]) marker(ctx, t, 'hpChange')
          ctx.at(45, (at) => speeds.push(at.normalAttackSpeed(true)))
          hit(ctx, 101, 'off-field probe')
        },
        50,
        {
          rotation: parse('Lisa E -> Bennett E W5'),
          gear,
        }
      )
      expect(
        state(sim, 'off-field probe', 'CashflowSupervision', 'hpChanges')
      ).toBe('3')
      // (its attack speed is for who wears it, and the play says that it asked)
      expect(speeds).toEqual([0])
      expect(gear.answers.Lisa?.['CashflowSupervision']).toBe(false)
      const lastGain = sim.buffWindows
        .filter((w) => w.path[1] === 'hpChanges' && w.value === '3')
        .pop()!
      expect(lastGain.end).toBe(278) // the off-field marker at 100 did not refresh it
    })
  })

  describe("Jadefall's Splendor", () => {
    it('opens Burst/shield windows and counts only uncancelled energy callbacks, a candidate’s too', () => {
      const schedule = (ctx: SimContext) => {
        for (const t of [100, 300]) marker(ctx, t, 'shield')
        for (const t of [1, 279, 280, 300, 479, 480]) hit(ctx, t, `probe ${t}`)
      }
      const sim = run('JadefallsSplendor', schedule, 800, {
        rotation: parse('Lisa Q'),
      })
      expect(
        [1, 279, 280, 300, 479, 480].map((t) =>
          state(sim, `probe ${t}`, 'JadefallsSplendor', 'condPassive')
        )
      ).toEqual(['on', 'on', '', 'on', 'on', ''])
      expect(
        sim.hits
          .filter(
            (h) => h.path.join('.') === '_marker.weaponEnergy.JadefallsSplendor'
          )
          .map((h) => h.t)
      ).toEqual([242, 442])
      const candidate = run('JadefallsSplendor', schedule, 800, {
        rotation: parse('Lisa Q'),
        gear: {
          Lisa: {
            weapon: 'OtherworldlyStory',
            candidates: { weapons: ['JadefallsSplendor'] },
          },
        },
      })
      expect(
        state(candidate, 'probe 1', 'JadefallsSplendor', 'condPassive')
      ).toBe('on')
      expect(
        candidate.hits.filter((h) => h.path[1] === 'weaponEnergy')
      ).toHaveLength(2)
    })

    it('retains the activation HP component snapshot and refreshes it on an off-field shield', () => {
      const sim = run(
        'JadefallsSplendor',
        (ctx) => {
          ctx.at(50, (at) => at.state('Lisa', ['Test', 'hpBuff'], 'on'))
          marker(ctx, 100, 'shield')
          hit(ctx, 80, 'old snapshot')
          hit(ctx, 110, 'refreshed snapshot')
        },
        20,
        { rotation: parse('Lisa Q -> Bennett E W3') }
      )
      const component = (label: string) =>
        attacks(sim)
          .find((a) => a.description === label)
          ?.statSnapshots?.find(
            (s) =>
              s.path.join('.') ===
              'display.weapon:JadefallsSplendor.electro_dmg_'
          )
      expect(
        component('old snapshot')?.states.find((s) => s.path[1] === 'hpBuff')
          ?.value ?? ''
      ).toBe('')
      expect(
        component('refreshed snapshot')?.states.find(
          (s) => s.path[1] === 'hpBuff'
        )?.value
      ).toBe('on')
      expect(component('refreshed snapshot')?.onField).toBe('Bennett')
      expect(
        state(sim, 'refreshed snapshot', 'JadefallsSplendor', 'condPassive')
      ).toBe('on')
    })
  })

  describe("Nightweaver's Looking Glass", () => {
    it('opens independent statuses off field, preserves the triggering hit, and exposes their overlap to teammates', () => {
      const sim = run(
        'NightweaversLookingGlass',
        (ctx) => {
          hit(ctx, 10, 'wrong element', {
            path: ['skill', 'dmg'],
            tag: 'skill',
            element: 'electro',
          })
          hit(ctx, 20, 'Prayer trigger', {
            path: ['skill', 'dmg'],
            tag: 'skill',
            element: 'dendro',
          })
          hit(ctx, 30, 'Verse trigger', {
            characterKey: 'Bennett',
            path: ['_reaction', 'lunarBloom'],
            tag: 'other',
          })
          // (off the field, she doesn't feel her own attack's pause)
          hit(ctx, 100, 'pause', {
            path: ['_marker', 'hitlag'],
            tag: 'other',
            animationPause: 20,
          })
          for (const t of [21, 31, 290, 291, 630, 631])
            hit(ctx, t, `team probe ${t}`, { characterKey: 'Bennett' })
        },
        5,
        { rotation: parse('Lisa E -> Bennett E W12') }
      )
      expect(
        state(
          sim,
          'wrong element',
          'NightweaversLookingGlass',
          'afterHydroOrDendro'
        )
      ).toBe('')
      expect(
        state(
          sim,
          'Prayer trigger',
          'NightweaversLookingGlass',
          'afterHydroOrDendro'
        )
      ).toBe('')
      expect(
        [21, 31, 290, 291].map((t) =>
          state(
            sim,
            `team probe ${t}`,
            'NightweaversLookingGlass',
            'afterHydroOrDendro'
          )
        )
      ).toEqual(['on', 'on', 'on', ''])
      expect(
        [21, 31, 630, 631].map((t) =>
          state(
            sim,
            `team probe ${t}`,
            'NightweaversLookingGlass',
            'afterLunarBloom'
          )
        )
      ).toEqual(['', 'on', 'on', ''])
    })
  })

  describe("Surf's Up", () => {
    it('expires unconsumed stacks after 14 s and enforces the separate Vaporize gain cooldown', () => {
      const sim = run('SurfsUp', (ctx) => {
        hit(ctx, 10, 'first loss')
        for (const t of [20, 30, 110, 111])
          hit(ctx, t, `vape ${t}`, {
            tag: 'skill',
            path: ['skill', 'dmg'],
            reaction: 'vaporize',
          })
        hit(ctx, 101, 'second loss')
        for (const t of [31, 112, 839, 840])
          hit(ctx, t, `charged ${t}`, {
            tag: 'charged',
            path: ['charged', 'dmg'],
          })
      })
      expect(
        [20, 30, 110, 111].map((t) =>
          state(sim, `vape ${t}`, 'SurfsUp', 'stacks')
        )
      ).toEqual(['3', '4', '3', '3'])
      expect(
        [31, 112, 839, 840].map((t) =>
          state(sim, `charged ${t}`, 'SurfsUp', 'stacks')
        )
      ).toEqual(['4', '4', '4', ''])
    })

    it('consumes after damage with an independent loss ICD, can regain from zero, and does not extend its lifetime', () => {
      const sim = run('SurfsUp', (ctx) => {
        for (const t of [10, 20, 100, 101, 192, 283, 401, 840, 841])
          hit(ctx, t, `normal ${t}`)
        hit(ctx, 400, 'Vaporize skill', {
          tag: 'skill',
          path: ['skill', 'dmg'],
          reaction: 'vaporize',
        })
      })
      expect(
        [10, 20, 100, 101, 192, 283, 401, 840, 841].map((t) =>
          state(sim, `normal ${t}`, 'SurfsUp', 'stacks')
        )
      ).toEqual(['4', '3', '3', '3', '2', '1', '1', '', ''])
      expect(state(sim, 'Vaporize skill', 'SurfsUp', 'stacks')).toBe('')
      expect(
        sim.buffWindows
          .filter((w) => w.path[0] === 'SurfsUp' && w.value !== '')
          .every((w) => w.end <= 841)
      ).toBe(true)
    })

    it('lets a Vaporizing Normal carry a fifth internal stack before consumption', () => {
      const sim = run('SurfsUp', (ctx) => {
        hit(ctx, 10, 'vape normal', { reaction: 'vaporize' })
        hit(ctx, 11, 'next normal')
        hit(ctx, 41, 'overflow expired')
      })
      expect(
        ['vape normal', 'next normal', 'overflow expired'].map((label) =>
          state(sim, label, 'SurfsUp', 'stacks')
        )
      ).toEqual(['4', '4', '4'])
    })

    it('gates activation on Skill and its owner-clock cooldown', () => {
      const sim = run(
        'SurfsUp',
        (ctx, action) => {
          hit(ctx, 1, `${action.kind} ${ctx.now}`)
        },
        1,
        { rotation: parse('Lisa Q E W899f E W1f E') }
      )
      expect(state(sim, 'burst 0', 'SurfsUp', 'stacks')).toBe('')
      const grants = sim.buffWindows.filter(
        (w) => w.path[0] === 'SurfsUp' && w.value === '4'
      )
      expect(grants.map((w) => w.start)).toEqual([1, 903])
    })
  })

  describe('Skill-triggered EM and ER', () => {
    it.each([
      ['EtherlightSpindlelute', 'condPassive', 'on', 1200],
      ['OathswornEye', 'faLight', 'skillBurst', 600],
    ] as const)('%s triggers only on Skill and expires on the holder clock', (weapon, cond, value, duration) => {
      const sim = run(
        weapon,
        (ctx) => {
          hit(ctx, 1, `probe ${ctx.now + 1}`)
          if (ctx.now === 1) {
            hit(ctx, 10, 'pause', {
              path: ['_marker', 'hitlag'],
              tag: 'other',
              animationPause: 20,
            })
            hit(ctx, duration + 19, 'last active')
            hit(ctx, duration + 20, 'expired')
          }
        },
        1,
        { rotation: parse('Lisa Q E W25') }
      )
      expect(state(sim, 'probe 1', weapon, cond)).toBe('')
      expect(state(sim, 'probe 2', weapon, cond)).toBe(value)
      expect(state(sim, 'last active', weapon, cond)).toBe(value)
      expect(state(sim, 'expired', weapon, cond)).toBe('')
    })

    it('refreshes Etherlight instead of stacking and ignores the stale expiry callback', () => {
      const sim = run(
        'EtherlightSpindlelute',
        (ctx) => {
          hit(ctx, 1100, `probe ${ctx.now + 1100}`)
        },
        1,
        { rotation: parse('Lisa E W999f E W25') }
      )
      expect(
        state(sim, 'probe 1100', 'EtherlightSpindlelute', 'condPassive')
      ).toBe('on')
      expect(
        state(sim, 'probe 2100', 'EtherlightSpindlelute', 'condPassive')
      ).toBe('on')
      expect(
        sim.buffWindows.filter(
          (w) =>
            w.path[0] === 'EtherlightSpindlelute' &&
            w.value === 'on' &&
            w.end > w.start
        )
      ).toHaveLength(1)
    })
  })

  describe('Catalyst damage procs', () => {
    it('Skyward Atlas rolls per eligible Normal, keeps six summon snapshots, and persists across swaps', () => {
      const draws = [0.25, 0.75]
      const sim = run(
        'SkywardAtlas',
        (ctx) => {
          hit(ctx, 0, 'failed roll')
          hit(ctx, 10, 'summon')
          ctx.at(100, (at) => at.state('Lisa', ['Test', 'lateAtk'], 'on'))
        },
        20,
        {
          rotation: parse('Lisa E -> Bennett E W20'),
          random: () => draws.shift() ?? 0.75,
        }
      )
      expect(procs(sim, 'SkywardAtlas').map((h) => h.t)).toEqual([
        167, 314, 461, 608, 755, 902,
      ])
      expect(
        procs(sim, 'SkywardAtlas').every(
          (h) => h.snapshotT === 10 && h.onField === 'Bennett'
        )
      ).toBe(true)
      const procAttacks = attacks(sim).filter(
        (a) => a.path[0] === 'weapon:SkywardAtlas'
      )
      expect(
        procAttacks.every(
          (a) =>
            a.statSnapshots
              ?.find((s) => s.stat === 'atk')
              ?.states.find((s) => s.path[1] === 'lateAtk')?.value !== 'on'
        )
      ).toBe(true)
    })

    it('Skyward Atlas starts its hitlag-aware cooldown on summon', () => {
      const sim = run(
        'SkywardAtlas',
        (ctx) => {
          for (const t of [0, 1800, 1820, 1821]) hit(ctx, t, `normal ${t}`)
          hit(ctx, 100, 'pause', {
            path: ['_marker', 'hitlag'],
            tag: 'other',
            animationPause: 20,
          })
        },
        3000,
        { random: () => 0.75 }
      )
      expect(procs(sim, 'SkywardAtlas').map((h) => h.t)).toEqual([
        157, 304, 451, 598, 745, 892, 1978, 2125, 2272, 2419, 2566, 2713,
      ])
    })

    it('Ash-Graven Drinking Horn emits an HP proc and enforces the owner-clock cooldown', () => {
      const sim = run('AshGravenDrinkingHorn', (ctx) => {
        for (const t of [0, 900, 920, 921]) hit(ctx, t, `normal ${t}`)
        hit(ctx, 100, 'pause', {
          path: ['_marker', 'hitlag'],
          tag: 'other',
          animationPause: 20,
        })
      })
      expect(procs(sim, 'AshGravenDrinkingHorn').map((h) => h.t)).toEqual([
        1, 922,
      ])
      expect(
        procs(sim, 'AshGravenDrinkingHorn').every(
          (h) =>
            h.snapshotT === h.t - 1 &&
            h.tag === 'other' &&
            h.element === 'physical'
        )
      ).toBe(true)
    })

    it('Frostbearer uses independent failed/successful rolls and the cooldown begins on success', () => {
      const draws = [0.99, 0.1, 0.1]
      const sim = run(
        'Frostbearer',
        (ctx) => {
          for (const t of [0, 10, 20, 610, 611]) hit(ctx, t, `normal ${t}`)
        },
        1000,
        { random: () => draws.shift() ?? 0.1 }
      )
      expect(procs(sim, 'Frostbearer').map((h) => h.t)).toEqual([11, 612])
      expect(procs(sim, 'Frostbearer').map((h) => h.path[1])).toEqual([
        'dmgAoe',
        'dmgAoe',
      ])
    })

    it.each([
      'cryo',
      'frozen',
    ] as const)('Frostbearer selects only its replacement node against live %s', (aura) => {
      const sim = run(
        'Frostbearer',
        (ctx) => {
          if (aura === 'frozen')
            hit(ctx, 0, 'Hydro aura', {
              path: ['skill', 'hydro'],
              tag: 'skill',
              element: 'hydro',
              applies: true,
              icd: 'none',
            })
          hit(ctx, 1, 'Cryo aura', {
            path: ['skill', 'cryo'],
            tag: 'skill',
            element: 'cryo',
            applies: true,
            icd: 'none',
          })
          hit(ctx, 10, 'normal')
        },
        500,
        { random: () => 0.1 }
      )
      expect(procs(sim, 'Frostbearer').map((h) => h.path[1])).toEqual([
        'dmgOnCryoOp',
      ])
    })

    it.each([
      'SkywardAtlas',
      'Frostbearer',
      'AshGravenDrinkingHorn',
    ])('%s never emits candidate-weapon procs or off-field procs', (weapon) => {
      const schedule = (ctx: SimContext) => hit(ctx, 100, 'normal')
      const candidate = run(weapon, schedule, 500, {
        gear: {
          Lisa: {
            weapon: 'OtherworldlyStory',
            candidates: { weapons: [weapon] },
          },
        },
        random: () => (weapon === 'SkywardAtlas' ? 0.75 : 0.1),
      })
      expect(procs(candidate, weapon)).toHaveLength(0)
      const offField = run(weapon, schedule, 20, {
        rotation: parse('Lisa E -> Bennett E W5'),
        random: () => (weapon === 'SkywardAtlas' ? 0.75 : 0.1),
      })
      expect(procs(offField, weapon)).toHaveLength(0)
    })

    it('averages complete seeded Atlas and Frostbearer timelines when sampling is requested', () => {
      const atlas = simulateRotationSamples(
        options('SkywardAtlas', (ctx) => hit(ctx, 0, 'normal'), 1000),
        16,
        123
      )
      const frost = simulateRotationSamples(
        options('Frostbearer', (ctx) => hit(ctx, 0, 'normal'), 1000),
        10,
        123
      )
      const expected = (sim: Sim, weapon: string) =>
        sim.samples!.reduce(
          (n, s) => n + s.probability * procs(s.result, weapon).length,
          0
        )
      expect(expected(atlas, 'SkywardAtlas')).toBeCloseTo(3)
      expect(expected(frost, 'Frostbearer')).toBeCloseTo(0.6)
    })
  })

  function build(weapon: string, refinement: number) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const character = {
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    } as const
    db.chars.set('Lisa', { key: 'Lisa', ...character })
    const teamCharId = db.teamChars.new('Lisa', {})
    const buildTcId = db.buildTcs.new({
      characterKey: 'Lisa',
      character,
      weapon: { key: weapon, level: 90, ascension: 6, refinement },
      artifact: {
        slots: {},
        substats: { type: 'max', stats: {}, rarity: 5 },
        sets: {},
      },
    } as never)
    const teamId = db.teams.new({
      loadoutData: [
        { teamCharId, buildType: 'tc', buildTcId },
      ] as LoadoutDatum[],
    } as never)
    const damage = (attack: TeamOptAttack) =>
      evaluateTeamRotation(db, teamId, 'F', {
        arts: {},
        attacks: { Lisa: [attack] },
      })!.total
    return { db, teamId, damage }
  }

  describe('Proc sheet integration', () => {
    it.each([
      'SkywardAtlas',
      'Frostbearer',
      'AshGravenDrinkingHorn',
    ])('%s emitted hits evaluate on their existing damage node at R1 and R5', (weapon) => {
      const sim = run(weapon, (ctx) => hit(ctx, 0, 'normal'), 1000, {
        random: () => (weapon === 'SkywardAtlas' ? 0.75 : 0.1),
      })
      const attack = attacks(sim).find((a) => a.path[0] === `weapon:${weapon}`)!
      expect(attack).toBeDefined()
      const r1 = build(weapon, 1).damage(attack)
      const r5 = build(weapon, 5).damage(attack)
      expect(r1).toBeGreaterThan(0)
      expect(r5 / r1).toBeCloseTo(weapon === 'Frostbearer' ? 1.4 / 0.8 : 2)
      expect(build('OtherworldlyStory', 1).damage(attack)).toBe(0)
    })

    it('Frostbearer replaces its ordinary multiplier with the Cryo multiplier at every refinement', () => {
      for (const refinement of [1, 2, 3, 4, 5]) {
        const { damage } = build('Frostbearer', refinement)
        const attack = (node: string): TeamOptAttack => ({
          path: ['weapon:Frostbearer', node],
          hits: 1,
          hitMode: 'avgHit',
        })
        expect(
          damage(attack('dmgOnCryoOp')) / damage(attack('dmgAoe'))
        ).toBeCloseTo((1.6 + 0.4 * refinement) / (0.65 + 0.15 * refinement))
      }
    })
  })
})

/**
 * Weapon audit batch catalyst4: the rotation simulation times Crane's Echoing Call, Kagura's
 * Verity, Nocturne's Curtain Call, Tome of the Eternal Flow, Ballad of the Boundless Blue, Dawning
 * Frost, Fruit of Fulfillment and Waveriding Whirl from the wielder's own triggers, and plays Eye
 * of Perception's bolt (rotation/weapons/catalyst4.ts), with a small test kit.
 */
describe('procs of sim weapons/catalyst4.ts on a team', () => {
  const members: CharacterKey[] = ['Lisa', 'Bennett']
  const hitAt = (
    c: SimContext,
    delay: number,
    tag: HitTag,
    path: string[],
    label: string,
    characterKey?: CharacterKey
  ) =>
    c.hit(delay, {
      path,
      tag,
      element: 'electro',
      label,
      ...(characterKey && { characterKey }),
    })

  type Own = Partial<Record<RotationActionKind, (c: SimContext) => void>>
  /**
   * A member: E, Q, CA and P hit 5 frames in (30-frame actions), a Normal string's hits 10 frames
   * in and every 20 frames; `own` replaces an action's hits
   */
  function kit(characterKey: CharacterKey, own: Own = {}): KitModel {
    return {
      characterKey,
      element: 'electro',
      source: 'test',
      act(c, _s, action) {
        const replace = own[action.kind]
        if (replace) {
          replace(c)
          return { frames: 30 }
        }
        if (action.kind === 'normal') {
          const n = action.count ?? 1
          for (let i = 0; i < n; i++)
            hitAt(c, 10 + 20 * i, 'normal', ['normal', '0'], `N${i + 1}`)
          return { frames: 20 * n + 10 }
        }
        const tags: Partial<Record<RotationActionKind, HitTag>> = {
          skill: 'skill',
          burst: 'burst',
          charged: 'charged',
          plunge: 'plunge',
        }
        const tag = tags[action.kind]
        if (tag) hitAt(c, 5, tag, [tag, 'dmg'], action.text)
        return { frames: 30 }
      },
    }
  }

  function run(
    text: string,
    weapon: string,
    lisa: Own = {},
    bennett: Own = {}
  ) {
    return simulateRotation({
      rotation: parseRotation(
        text,
        members.map((characterKey) => ({ characterKey, name: characterKey }))
      ),
      members,
      elements: { Lisa: 'electro', Bennett: 'pyro' },
      constellations: {},
      kits: { Lisa: kit('Lisa', lisa), Bennett: kit('Bennett', bennett) },
      gear: { Lisa: { weapon, refinement: 1 } },
      repeats: 1,
      keep: 'all',
    })
  }
  /**
   * The wielder's buff spans of a conditional (value, start, end): touching windows of one value
   * merged (a refresh re-sets the state), the off state ('') and declared ones left out
   */
  const windows = (sim: SimulationResult, path: string) => {
    const out: [string, number, number][] = []
    const list = sim.buffWindows
      .filter(
        (w) =>
          w.owner === 'Lisa' &&
          w.path.join('.') === path &&
          w.value !== '' &&
          w.end > w.start
      )
      .sort((a, b) => a.start - b.start)
    for (const w of list) {
      const last = out[out.length - 1]
      if (last && last[0] === w.value && last[2] === w.start) last[2] = w.end
      else out.push([w.value, w.start, w.end])
    }
    return out
  }
  const declared = (sim: SimulationResult, path: string) =>
    sim.buffWindows.some((w) => w.owner === 'Lisa' && w.path.join('.') === path)
  /** When the wielder's hits with this label land */
  const times = (sim: SimulationResult, label: string) =>
    sim.hits
      .filter((h) => h.characterKey === 'Lisa' && h.label === label)
      .map((h) => h.t)
  /** When the wielder's actions start */
  const starts = (sim: SimulationResult, text: string) =>
    sim.actions
      .filter((a) => a.characterKey === 'Lisa' && a.text === text)
      .map((a) => a.start)

  describe("Crane's Echoing Call: the party's Plunging DMG after the wielder's plunge", () => {
    const sim = run(
      'Lisa P W5 P -> Bennett P W25',
      'CranesEchoingCall',
      {},
      { plunge: (c) => hitAt(c, 5, 'plunge', ['plunge', 'dmg'], 'teammate P') }
    )
    it('opens 20 s from the hit after each plunge, not from a teammate’s', () => {
      const [p1, p2] = times(sim, 'P').map((t) => t + 1)
      expect(windows(sim, 'CranesEchoingCall.passive')).toEqual([
        ['on', p1, p2 + 1200],
      ])
      expect(declared(sim, 'CranesEchoingCall.passive')).toBe(true)
    })
  })

  describe("Kagura's Verity: Kagura Dance stacks from Skill uses", () => {
    const sim = run('Lisa E E E E W25 E', 'KagurasVerity')
    it('stacks to 3 for 24 s, all refreshed, and starts over once expired', () => {
      const [a, b, c, d, e] = starts(sim, 'E')
      expect(windows(sim, 'KagurasVerity.KaguraDance')).toEqual([
        ['1', a, b],
        ['2', b, c],
        ['3', c, d + 1440],
        ['1', e, e + 1440],
      ])
    })
  })

  describe("Nocturne's Curtain Call: Sacred Wine from the wielder's Lunar reactions and DMG", () => {
    const sim = run(
      'Lisa E W5 Q W15 CA N1 -> Bennett E',
      'NocturnesCurtainCall',
      {
        skill: (c) =>
          hitAt(c, 5, 'other', ['_reaction', 'lunarCharged'], 'LC trigger'),
        burst: (c) =>
          hitAt(c, 5, 'other', ['reaction', 'lunarcharged'], 'LC damage'),
        charged: (c) =>
          hitAt(c, 5, 'burst', ['burst', 'middleLunarDmg'], 'direct Lunar'),
      },
      {
        skill: (c) =>
          hitAt(c, 5, 'other', ['_reaction', 'lunarCharged'], 'teammate LC'),
      }
    )
    it('opens 12 s from each, refreshed while up; Normal hits and teammates do not', () => {
      const [m] = times(sim, 'LC trigger')
      const [r] = times(sim, 'LC damage')
      const [d] = times(sim, 'direct Lunar')
      expect(r + 1).toBeLessThanOrEqual(m + 721)
      expect(d + 1).toBeGreaterThan(r + 721)
      expect(windows(sim, 'NocturnesCurtainCall.passive')).toEqual([
        ['on', m + 1, r + 721],
        ['on', d + 1, d + 721],
      ])
    })
  })

  describe('Tome of the Eternal Flow: Charged DMG stacks from HP changes on the field', () => {
    const marker =
      (delay: number, characterKey?: CharacterKey) => (c: SimContext) =>
        hitAt(
          c,
          delay,
          'other',
          ['_marker', 'hpChange'],
          'hp change',
          characterKey
        )
    const sim = run(
      'Lisa E E -> Bennett E W5',
      'TomeOfTheEternalFlow',
      {
        skill: (c) => {
          marker(5)(c)
          marker(10)(c) // inside the 0.3 s ICD
        },
      },
      // (the wielder's HP changes while it is off the field)
      { skill: marker(5, 'Lisa') }
    )
    it('stacks once per 0.3 s for 4 s, all refreshed; not off the field', () => {
      const t = times(sim, 'hp change')
      expect(t).toHaveLength(5)
      const [a, , b] = t.map((x) => x + 1)
      expect(windows(sim, 'TomeOfTheEternalFlow.hpChanges')).toEqual([
        ['1', a, b],
        ['2', b, b + 240],
      ])
    })
    it('is not declared (without HP changes the player’s choice stays)', () => {
      const quiet = run('Lisa E E', 'TomeOfTheEternalFlow')
      expect(declared(quiet, 'TomeOfTheEternalFlow.hpChanges')).toBe(false)
    })
  })

  describe('Ballad of the Boundless Blue: stacks from Normal and Charged hits', () => {
    const sim = run('Lisa N3 E W7 CA', 'BalladOfTheBoundlessBlue', {
      charged: (c) => {
        hitAt(c, 5, 'charged', ['charged', 'dmg'], 'CA')
        hitAt(c, 10, 'charged', ['charged', 'dmg'], 'CA2') // inside the ICD
      },
    })
    it('stacks once per 0.3 s for 6 s, up to 3, all refreshed; not from a Skill', () => {
      const [n1, n2, n3] = [1, 2, 3].map((i) => times(sim, `N${i}`)[0] + 1)
      const ca = times(sim, 'CA')[0] + 1
      expect(windows(sim, 'BalladOfTheBoundlessBlue.hits')).toEqual([
        ['1', n1, n2],
        ['2', n2, n3],
        ['3', n3, n3 + 360],
        ['1', ca, ca + 360],
      ])
    })
  })

  describe('Dawning Frost: EM after Charged hits and after Skill hits, on the field', () => {
    const sim = run('Lisa CA E Q -> Bennett E W12', 'DawningFrost', {
      // a Skill hit that lands after the wielder has left the field
      burst: (c) => hitAt(c, 200, 'skill', ['skill', 'late'], 'late'),
    })
    it('opens each for 10 s from the hit after', () => {
      const ca = times(sim, 'CA')[0] + 1
      const e = times(sim, 'E')[0] + 1
      expect(times(sim, 'late')).toHaveLength(1)
      expect(windows(sim, 'DawningFrost.chargedHit')).toEqual([
        ['on', ca, ca + 600],
      ])
      expect(windows(sim, 'DawningFrost.skillHit')).toEqual([
        ['on', e, e + 600],
      ])
    })
  })

  describe('Fruit of Fulfillment: Wax and Wane from the wielder’s reactions', () => {
    const sim = run('Lisa E E Q W8 E', 'FruitOfFulfillment', {
      skill: (c) => {
        hitAt(c, 5, 'other', ['_reaction', 'overloaded'], 'reaction')
        hitAt(c, 10, 'other', ['_reaction', 'overloaded'], 'reaction 2') // ICD
      },
      burst: (c) =>
        hitAt(c, 5, 'other', ['_reaction', 'moondrift'], 'moondrift'),
    })
    it('gains a stack per reaction (0.3 s ICD) and loses one every 6 s without', () => {
      const [a, b, c] = times(sim, 'reaction').map((t) => t + 1)
      expect(c).toBeGreaterThan(b + 360)
      expect(windows(sim, 'FruitOfFulfillment.stacks')).toEqual([
        ['1', a, b],
        ['2', b, b + 360],
        ['1', b + 360, c],
        ['2', c, c + 360],
        ['1', c + 360, c + 720],
      ])
    })
  })

  describe('Waveriding Whirl: Max HP for 10 s after a Skill, once per 15 s', () => {
    const sim = run('Lisa E W5 E W10 E', 'WaveridingWhirl')
    it('keeps to its cooldown', () => {
      const [a, , c] = starts(sim, 'E')
      expect(c - a).toBeGreaterThanOrEqual(900)
      expect(windows(sim, 'WaveridingWhirl.passive')).toEqual([
        ['on', a, a + 600],
        ['on', c, c + 600],
      ])
    })
  })

  function lisa(weapon: string) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.chars.set('Lisa', {
      key: 'Lisa',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    })
    const teamCharId = db.teamChars.new('Lisa', {})
    const buildTcId = db.buildTcs.new({
      characterKey: 'Lisa',
      character: {
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon: { key: weapon, level: 90, ascension: 6, refinement: 1 },
      artifact: {
        slots: {},
        substats: { type: 'max', stats: {}, rarity: 5 },
        sets: {},
      },
    } as never)
    const teamId = db.teams.new({
      loadoutData: [
        { teamCharId, buildType: 'tc', buildTcId },
      ] as LoadoutDatum[],
    } as never)
    return { db, teamId }
  }

  describe('Eye of Perception: its Bolt of Perception', () => {
    const sim = run('Lisa N5 W12 N5', 'EyeOfPerception')
    const procs = sim.hits.filter((h) => h.path[0] === 'weapon:EyeOfPerception')
    it('fires 10 frames after every second eligible hit (50%), once per 12 s at R1', () => {
      const normals = sim.hits
        .filter((h) => h.characterKey === 'Lisa' && h.tag === 'normal')
        .map((h) => h.t)
      const late = normals.find((t) => t >= normals[1] + 720)!
      const next = normals[normals.indexOf(late) + 1]
      expect(procs.map((h) => [h.path[1], h.t])).toEqual([
        ['dmg_', normals[1] + 10],
        ['dmg_', next + 10],
      ])
    })
    it('is an attack Team optimize counts, for the build holding it only', () => {
      const attack = rotationAttacks(sim, () => undefined).Lisa!.find(
        (a) => a.path[0] === 'weapon:EyeOfPerception'
      )!
      expect(attack.path).toEqual(['weapon:EyeOfPerception', 'dmg_'])
      expect(attack.hits).toBe(procs.length)
      const eye = lisa('EyeOfPerception')
      const withEye = evaluateTeamRotation(eye.db, eye.teamId, 'F', {
        arts: {},
        attacks: { Lisa: [attack] },
      })!.total
      expect(withEye).toBeGreaterThan(0)
      const other = lisa('ApprenticesNotes')
      const without = evaluateTeamRotation(other.db, other.teamId, 'F', {
        arts: {},
        attacks: { Lisa: [attack] },
      })?.total
      expect(without ?? 0).toBe(0)
    })
  })
})
