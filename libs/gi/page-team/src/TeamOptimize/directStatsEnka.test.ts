import type { EnkaAvatar } from '@genshin-optimizer/gi/good'
import { describe, expect, it } from 'vitest'
import { enkaStatDraft, enkaTeamStatDrafts } from './directStatsEnka'

const ayato: EnkaAvatar = {
  avatarId: 10000066,
  skillDepotId: 6601,
  propMap: { 4001: { val: '90' }, 1002: { val: '6' } },
  talentIdList: [1, 2],
  skillLevelMap: { 10661: 6, 10662: 9, 10665: 8 },
  fightPropMap: {
    1: 13715,
    2000: 26000,
    2001: 1800,
    2002: 920,
    20: 0.725,
    22: 1.8,
    23: 1.4,
    28: 12,
    26: 0,
    42: 0.76,
  },
  equipList: [
    ...[
      'EQUIP_BRACER',
      'EQUIP_NECKLACE',
      'EQUIP_SHOES',
      'EQUIP_RING',
      'EQUIP_DRESS',
    ].map((equipType) => ({
      itemId: 1,
      reliquary: { level: 21 },
      flat: {
        equipType,
        setId: 15016, // Heart of Depth
        reliquaryMainstat: { mainPropId: 'FIGHT_PROP_HP' },
      },
    })),
    {
      itemId: 11510,
      weapon: { level: 90, promoteLevel: 6, affixMap: { 1: 1 } },
    },
  ],
}

describe('team stat import from Enka', () => {
  it('uses final sheet stats and percent units, and brings over the matching gear', () => {
    const result = enkaStatDraft({ avatarInfoList: [ayato] }, 'KamisatoAyato')
    expect(result).toEqual({
      character: {
        level: 90,
        ascension: 6,
        constellation: 2,
        talent: { auto: 6, skill: 9, burst: 8 },
      },
      totals: {
        hp: 26000,
        atk: 1800,
        def: 920,
        eleMas: 12,
        critRate_: 72.5,
        critDMG_: 180,
        enerRech_: 140,
        hydro_dmg_: 76,
        heal_: 0,
      },
      weapon: {
        key: 'HaranGeppakuFutsu',
        level: 90,
        ascension: 6,
        refinement: 2,
      },
      sets: { HeartOfDepth: 4 },
      incompleteSets: false,
    })
  })

  it('keeps both two-piece bonuses and flags an unknown set', () => {
    const source = {
      ...ayato,
      equipList: ayato.equipList?.map((equip, i) =>
        equip.flat
          ? {
              ...equip,
              flat: { ...equip.flat, setId: i < 2 ? 15001 : i < 4 ? 15016 : 1 },
            }
          : equip
      ),
    }
    expect(
      enkaStatDraft({ avatarInfoList: [source] }, 'KamisatoAyato')
    ).toMatchObject({
      sets: { GladiatorsFinale: 2, HeartOfDepth: 2 },
      incompleteSets: true,
    })
  })

  it('can distinguish a missing member, stats, or usable weapon', () => {
    const showcase = { avatarInfoList: [ayato] }
    expect(enkaStatDraft(showcase, 'Amber')).toEqual({
      error: 'missingCharacter',
    })
    expect(
      enkaStatDraft(
        { avatarInfoList: [{ ...ayato, fightPropMap: undefined }] },
        'KamisatoAyato'
      )
    ).toEqual({ error: 'missingStats' })
    expect(
      enkaStatDraft(
        {
          avatarInfoList: [
            {
              ...ayato,
              equipList: ayato.equipList?.filter((e) => !('weapon' in e)),
            },
          ],
        },
        'KamisatoAyato'
      )
    ).toEqual({ error: 'missingWeapon' })
  })
  it('matches the team by character and reports unavailable members independently', () => {
    const result = enkaTeamStatDrafts(
      { avatarInfoList: [ayato, { avatarId: 10000021 }] },
      [
        { teamCharId: 'amber', characterKey: 'Amber' },
        { teamCharId: 'ganyu', characterKey: 'Ganyu' },
        { teamCharId: 'ayato', characterKey: 'KamisatoAyato' },
        { teamCharId: 'bennett', characterKey: 'Bennett' },
      ]
    )
    expect(result).toMatchObject([
      { teamCharId: 'amber', result: { error: 'missingStats' } },
      { teamCharId: 'ganyu', result: { error: 'missingCharacter' } },
      { teamCharId: 'ayato', result: { totals: { atk: 1800 } } },
      { teamCharId: 'bennett', result: { error: 'missingCharacter' } },
    ])
  })
})
