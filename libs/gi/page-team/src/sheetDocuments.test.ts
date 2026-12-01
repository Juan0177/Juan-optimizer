import { SandboxStorage } from '@genshin-optimizer/common/database'
import { getTeamDataWith } from '@genshin-optimizer/engine/team'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { LoadoutDatum } from '@genshin-optimizer/gi/db'
import { ArtCharDatabase } from '@genshin-optimizer/gi/db'
import { getCharSheet, getWeaponSheet } from '@genshin-optimizer/gi/sheets'
import type { UIData } from '@genshin-optimizer/gi/uidata'
import { uiDataForTeam } from '@genshin-optimizer/gi/uidata'
import type { NumNode } from '@genshin-optimizer/gi/wr'
import { input } from '@genshin-optimizer/gi/wr'
import { expect, it } from 'vitest'

describe('sword4', () => {
  describe('sheet fixes', () => {
    it('Mistsplitter Reforged has no teamBuff flag', () => {
      expect(
        getWeaponSheet('MistsplitterReforged').document.some(
          (d) => (d as { teamBuff?: boolean }).teamBuff
        )
      ).toBe(false)
    })

    it('Prototype Rancour conditional label uses hitOp.normalOrCharged', () => {
      const doc = getWeaponSheet('PrototypeRancour').document[0] as {
        name?: { props?: { key18?: string } }
      }
      expect(doc.name?.props?.key18).toBe('hitOp.normalOrCharged')
    })
  })
})

describe('bow2', () => {
  describe('Cloudforged', () => {
    it('shows its 18 s duration', () => {
      const doc = getWeaponSheet('Cloudforged').document[0] as unknown as {
        states: Record<string, { fields: { unit?: string; value?: number }[] }>
      }
      expect(doc.states['1'].fields.find((f) => f.unit === 's')?.value).toBe(18)
    })
  })

  describe('Range Gauge', () => {
    it('buffs only the wielder', () => {
      expect(
        getWeaponSheet('RangeGauge').document.some(
          (d) => (d as { teamBuff?: boolean }).teamBuff
        )
      ).toBe(false)
    })
  })

  describe('Scion of the Blazing Sun', () => {
    it('shows Heartsearer’s 10 s duration', () => {
      const doc = getWeaponSheet('ScionOfTheBlazingSun')
        .document[1] as unknown as {
        states: { on: { fields: { unit?: string; value?: number }[] } }
      }
      expect(
        doc.states.on.fields.filter((f) => f.unit === 's').map((f) => f.value)
      ).toEqual([10, 10])
    })
  })
})

describe('polearm3', () => {
  function setupPolearmTeam(
    char: CharacterKey,
    weapon: WeaponKey,
    conditional: Record<string, Record<string, string>> = {},
    teammate?: CharacterKey
  ) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    const addMember = (key: CharacterKey, wKey: WeaponKey, cond = {}) => {
      db.chars.set(key, {
        key,
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      })
      const teamCharId = db.teamChars.new(key, { conditional: cond })
      const buildTcId = db.buildTcs.new({
        characterKey: key,
        character: {
          level: 90,
          ascension: 6,
          constellation: 0,
          talent: { auto: 9, skill: 9, burst: 9 },
        },
        weapon: { key: wKey, level: 90, ascension: 6, refinement: 1 },
        artifact: {
          slots: {},
          substats: { type: 'max', stats: {}, rarity: 5 },
          sets: {},
        },
      } as never)
      return { teamCharId, buildType: 'tc', buildTcId } as LoadoutDatum
    }
    const loadoutData = [addMember(char, weapon, conditional)]
    if (teammate) loadoutData.push(addMember(teammate, 'DullBlade'))
    const teamId = db.teams.new({ loadoutData } as never)
    return { db, teamId }
  }

  describe('polearm3 sheet fixes', () => {
    it('BlackcliffPole and RoyalSpear do not mark self-only sections as teamBuff', () => {
      expect(getWeaponSheet('BlackcliffPole').document[0]).not.toHaveProperty(
        'teamBuff',
        true
      )
      expect(getWeaponSheet('RoyalSpear').document[0]).not.toHaveProperty(
        'teamBuff',
        true
      )
    })

    it('FracturedHalo applies afterShield Lunar-Charged DMG even when afterSkillBurst is off, and afterSkillBurst is not teamBuff', () => {
      expect(getWeaponSheet('FracturedHalo').document[0]).not.toHaveProperty(
        'teamBuff',
        true
      )
      // (Electrifying Edict outlasts the ATK bonus: its toggle is not hidden when that is off)
      expect(getWeaponSheet('FracturedHalo').document[1]).not.toHaveProperty(
        'canShow'
      )
      const read = (
        u: ReturnType<typeof uiDataForTeam>[CharacterKey],
        stat: string
      ) =>
        (
          u!.target as {
            get: (node: never) => { value: number } | undefined
          }
        ).get({ operation: 'read', path: ['premod', stat] } as never)?.value ??
        0

      const { db, teamId } = setupPolearmTeam(
        'Xiangling',
        'FracturedHalo',
        { FracturedHalo: { afterShield: 'on' } },
        'Fischl'
      )
      const base = setupPolearmTeam('Xiangling', 'FracturedHalo', {}, 'Fischl')
      const teamData = getTeamDataWith(db, teamId, {}) as never
      const baseData = getTeamDataWith(base.db, base.teamId, {}) as never
      const xianglingUi = uiDataForTeam(teamData, 'F', 'Xiangling').Xiangling
      const fischlUi = uiDataForTeam(teamData, 'F', 'Fischl').Fischl
      const xianglingBase = uiDataForTeam(baseData, 'F', 'Xiangling').Xiangling

      expect(read(xianglingUi, 'lunarcharged_dmg_')).toBeCloseTo(0.4, 6)
      expect(read(fischlUi, 'lunarcharged_dmg_')).toBeCloseTo(0.4, 6)
      expect(read(xianglingUi, 'atk_')).toBeCloseTo(
        read(xianglingBase, 'atk_'),
        6
      )
    })
  })
})

describe('rotationMitya', () => {
  function mitya(
    constellation: number,
    conditional: Record<string, string>,
    withSucrose = false
  ) {
    const db = new ArtCharDatabase(1, new SandboxStorage({}))
    db.chars.set('Mitya', {
      key: 'Mitya',
      level: 90,
      ascension: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
      constellation,
    })
    db.weapons.new({
      key: 'ApprenticesNotes',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: 'Mitya',
      lock: false,
    })
    const id = db.teamChars.new('Mitya', {
      conditional: { Mitya: conditional },
    })
    const teamCharIds = [id]
    if (withSucrose) {
      db.chars.set('Sucrose', { key: 'Sucrose', level: 90, ascension: 6 })
      db.weapons.new({
        key: 'SacrificialFragments',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'Sucrose',
        lock: false,
      })
      const sucrose = db.teamChars.new('Sucrose', {
        conditional: { Sucrose: { skillHit: 'hit' } },
      })
      teamCharIds.push(sucrose)
    }
    const teamId = db.teams.new({
      loadoutData: teamCharIds.map((teamCharId) => ({
        teamCharId,
      })) as LoadoutDatum[],
    })
    return uiDataForTeam(getTeamDataWith(db, teamId, {})!, 'F', 'Mitya').Mitya!
      .target
  }

  describe('Mitya’s Talent tab', () => {
    it('shows the total Gradient Detonation Charged Attack damage only in Overload', () => {
      const fields = getCharSheet('Mitya', 'F')
        .getTalentOfKey('auto')!
        .sections.flatMap((s) => ('fields' in s ? (s.fields ?? []) : []))
      const total = fields.find(
        (f) => 'node' in f && f.canShow !== undefined
      ) as unknown as { node: NumNode; canShow: (data: UIData) => boolean }
      const at = (core: string, beacons: string) => {
        const ui = mitya(0, { detectionCore: core, gradientBeacons: beacons })
        const d = ui.getDisplay()
        return {
          shown: total.canShow(ui),
          value: ui.get(total.node).value,
          main: d['charged']['gradientDmg'].value,
          each: d['charged']['gradientStellarDmg'].value,
        }
      }
      const four = at('overloaded', '4')
      expect(four.shown).toBe(true)
      expect(four.value).toBeCloseTo(four.main + 4 * four.each, 6)
      const one = at('overloaded', '1')
      expect(one.value).toBeCloseTo(one.main + one.each, 6)
      // (Gradient Detonation needs an Overloaded core and a Beacon)
      expect(at('steady', '4').shown).toBe(false)
      expect(at('overloaded', '').shown).toBe(false)
    })

    it('shows Steady State detonation per beacon and in total at post-consumption EM', () => {
      const fields = getCharSheet('Mitya', 'F')
        .getTalentOfKey('skill')!
        .sections.flatMap((s) => ('fields' in s ? (s.fields ?? []) : []))
      const [perBeacon, total] = fields.filter(
        (field) => 'node' in field && typeof field.node === 'function'
      )
      if (
        !perBeacon ||
        !('node' in perBeacon) ||
        typeof perBeacon.node !== 'function' ||
        !total ||
        !('node' in total) ||
        typeof total.node !== 'function'
      )
        throw new Error('Missing Steady State detonation fields')

      for (const [constellation, count] of [
        [0, 1],
        [0, 4],
        [6, 5],
      ]) {
        const steady = { detectionCore: 'steady', a0StellarRadianceSc: 'on' }
        const before = mitya(
          constellation,
          { ...steady, gradientBeacons: `${count}` },
          true
        )
        const after = mitya(constellation, steady, true)
        const beforeSkill = before.getDisplay()['skill']
        const afterSkill = after.getDisplay()['skill']

        // Sucrose shares 20% of her EM, including Mitya's pre-detonation A1 buff.
        expect(
          before.get(input.total.eleMas).value -
            after.get(input.total.eleMas).value
        ).toBeCloseTo(30 * count * 1.2, 6)
        expect(beforeSkill['steadyConsumeDmg'].value).toBeGreaterThan(
          afterSkill['steadyConsumeDmg'].value
        )
        const preview = perBeacon.node(before)!
        expect(preview.result.value).toBeCloseTo(
          afterSkill['steadyDetonateDmg'].value,
          6
        )
        expect(preview.data.getDisplay()['skill']['steadyDetonateDmg']).toBe(
          preview.result
        )
        const totalPreview = total.node(before)!
        expect(totalPreview.result.value).toBeCloseTo(
          count * preview.result.value,
          6
        )
        expect(
          totalPreview.data.getDisplay()['skill']['steadyDetonationTotal']
        ).toBe(totalPreview.result)
        expect(total.node(after)).toBeUndefined()
      }

      for (const detectionCore of ['overloaded', '']) {
        const ui = mitya(0, { detectionCore, gradientBeacons: '4' })
        expect(total.node(ui)).toBeUndefined()
      }
    })
  })
})

describe('catalyst1', () => {
  describe('Quantum Cat-alyst', () => {
    it('its EM stacks are the wielder’s own: not shown as a team buff', () => {
      const sheet = getWeaponSheet('QuantumCatalyst') as unknown as {
        document: { path?: string[]; teamBuff?: boolean }[]
      }
      const stacks = sheet.document.find(
        (d) => d.path?.join('.') === 'QuantumCatalyst.stacks'
      )
      expect(stacks).toBeDefined()
      expect(stacks?.teamBuff).toBeFalsy()
    })
  })
})

describe('catalyst2', () => {
  describe('Reliquary of Truth', () => {
    it('Moon of Truth’s shown duration is 4 s', () => {
      const doc = getWeaponSheet('ReliquaryOfTruth').document as unknown as {
        path?: string[]
        states?: Record<string, { fields: { value?: number }[] }>
      }[]
      const moon = doc.find((s) => s.path?.at(-1) === 'afterLunarBloom')!
      expect(moon.states!['on'].fields[1].value).toBe(4)
    })
  })

  describe('Sunny Morning Sleep-In', () => {
    it('lists none of its conditionals as team buffs (they are the wielder’s own)', () => {
      for (const weapon of ['SunnyMorningSleepIn', 'TheWidsith'] as const)
        expect(
          (getWeaponSheet(weapon).document as { teamBuff?: boolean }[]).some(
            (s) => s.teamBuff
          )
        ).toBe(false)
    })
  })
})

describe('claymore1', () => {
  describe('Fruitful Hook', () => {
    it('is the wielder’s own buff (not a team buff)', () => {
      const doc = getWeaponSheet('FruitfulHook').document.find(
        (d) => 'path' in d && d.path?.[1] === 'afterPlunging'
      ) as { teamBuff?: boolean } | undefined
      expect(doc).toBeDefined()
      expect(doc?.teamBuff).toBeFalsy()
    })
  })

  describe('Blazing Lionfang’s sheet', () => {
    it('labels its cooldown with the shared CD text', () => {
      const doc = getWeaponSheet('BlazingLionfang').document[0] as unknown as {
        states: Record<
          string,
          { fields: { text?: { props?: { ns?: string } } }[] }
        >
      }
      const cd = doc.states['on'].fields.find((f) => f.text)
      expect(cd?.text?.props?.ns).toBe('sheet_gen')
    })
  })
})

describe('sword3', () => {
  describe('sheet fixes', () => {
    it('The Dockhand’s Assistant’s EM is its own, not a team buff', () => {
      expect(
        getWeaponSheet('TheDockhandsAssistant').document.some(
          (d) => (d as { teamBuff?: boolean }).teamBuff
        )
      ).toBe(false)
    })
  })
})
