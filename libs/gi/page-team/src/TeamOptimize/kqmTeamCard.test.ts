import type { KqmMemberStats } from '@genshin-optimizer/gi/ui'
import i18next from 'i18next'
import { beforeEach, describe, expect, it } from 'vitest'
import enJuanlab from '../../../localization/assets/locales/en/juanlab.json'
import enKeymap from '../../../localization/assets/locales/en/keymap.json'
import en from '../../../localization/assets/locales/en/page_team.json'
import itJuanlab from '../../../localization/assets/locales/it/juanlab.json'
import itKeymap from '../../../localization/assets/locales/it/keymap.json'
import it_ from '../../../localization/assets/locales/it/page_team.json'
import {
  KQM_CARD_VIEW_KEY,
  kqmCardDetails,
  kqmCardFileName,
  kqmStandardNote,
  readKqmCardView,
  writeKqmCardView,
} from './kqmTeamCard'

const tIn = async (lng: 'en' | 'it') => {
  const i = i18next.createInstance()
  await i.init({
    lng,
    fallbackLng: 'en',
    ns: ['page_team', 'keymap', 'juanlab'],
    resources: {
      en: { page_team: en, keymap: enKeymap, juanlab: enJuanlab },
      it: { page_team: it_, keymap: itKeymap, juanlab: itJuanlab },
    },
    interpolation: { escapeValue: false },
  })
  return i.t.bind(i) as never
}

describe('kqmStandardNote', () => {
  it('says the artifacts’ rolls beside KQM’s talents, in the reader’s language', async () => {
    expect(kqmStandardNote(await tIn('it'), 10, 'Ottimo')).toBe(
      'Standard KQM · Talenti 10/10/10 · Manufatti: Ottimo'
    )
    expect(kqmStandardNote(await tIn('en'), 9, 'Great')).toBe(
      'KQM Standards · Talents 9/9/9 · Artifacts: Great'
    )
    // (no standard given: the line as before)
    expect(kqmStandardNote(await tIn('it'), 10)).toBe(
      'Standard KQM · Talenti 10/10/10'
    )
  })
})
/** An Electro member's build out of combat (as `kqmOutOfCombatStats` returns it) */
const stats: KqmMemberStats = {
  mains: { sands: 'atk_', goblet: 'electro_dmg_', circlet: 'critRate_' },
  stats: [
    { key: 'hp', value: 18420.4 },
    { key: 'atk', value: 2315.3 },
    { key: 'def', value: 812 },
    { key: 'eleMas', value: 80 },
    { key: 'critRate_', value: 0.705 },
    { key: 'critDMG_', value: 1.72 },
    { key: 'enerRech_', value: 1.28 },
    { key: 'electro_dmg_', value: 0.466 },
  ],
}

describe('KQM card details (the detailed view)', () => {
  it('writes the official Italian names and Italian figures', async () => {
    const d = kqmCardDetails(await tIn('it'), stats, 'it')
    expect(d).toStrictEqual({
      mainsTitle: 'Statistiche principali',
      statsTitle: 'Statistiche (fuori combattimento)',
      mains: [
        { slot: 'Sabbie', stat: 'ATT%' },
        { slot: 'Calice', stat: 'Bonus DAN da Electro' },
        { slot: 'Corona', stat: 'Tasso di CRIT' },
      ],
      stats: [
        { label: 'PS', value: '18.420' },
        { label: 'ATT', value: '2.315' },
        { label: 'DIF', value: '812' },
        { label: 'Maestria elementale', value: '80' },
        { label: 'Tasso di CRIT', value: '70,5%' },
        { label: 'DAN da CRIT', value: '172,0%' },
        { label: 'Ricarica di energia', value: '128,0%' },
        { label: 'Bonus DAN da Electro', value: '46,6%' },
      ],
    })
  })
  it('writes the English names and figures', async () => {
    const d = kqmCardDetails(await tIn('en'), stats, 'en')
    expect(d.mainsTitle).toBe('Main stats')
    expect(d.statsTitle).toBe('Stats (out of combat)')
    expect(d.mains).toStrictEqual([
      { slot: 'Sands', stat: 'ATK%' },
      { slot: 'Goblet', stat: 'Electro DMG Bonus' },
      { slot: 'Circlet', stat: 'CRIT Rate' },
    ])
    expect(d.stats.map((s) => [s.label, s.value])).toStrictEqual([
      ['HP', '18,420'],
      ['ATK', '2,315'],
      ['DEF', '812'],
      ['Elemental Mastery', '80'],
      ['CRIT Rate', '70.5%'],
      ['CRIT DMG', '172.0%'],
      ['Energy Recharge', '128.0%'],
      ['Electro DMG Bonus', '46.6%'],
    ])
  })
  it('marks only the rows whose written value differs from before', async () => {
    const was: KqmMemberStats = {
      ...stats,
      stats: stats.stats.map((s) =>
        s.key === 'atk'
          ? { ...s, value: 2100 }
          : s.key === 'enerRech_'
            ? { ...s, value: 1.111 }
            : // (differs, but not as written: no mark)
              s.key === 'def'
              ? { ...s, value: 812.2 }
              : s
      ),
    }
    const d = kqmCardDetails(await tIn('it'), stats, 'it', was)
    expect(d.stats.filter((s) => 'was' in s)).toStrictEqual([
      { label: 'ATT', value: '2.315', was: '2.100' },
      { label: 'Ricarica di energia', value: '128,0%', was: '111,1%' },
    ])
  })
})

describe('KQM card view (remembered in the browser)', () => {
  beforeEach(() => globalThis.localStorage?.removeItem(KQM_CARD_VIEW_KEY))
  it('is Normal until Detailed is picked, and remembers it', () => {
    expect(KQM_CARD_VIEW_KEY).toBe('juanlab-kqmCardView')
    expect(readKqmCardView()).toBe('normal')
    writeKqmCardView('detailed')
    expect(globalThis.localStorage.getItem(KQM_CARD_VIEW_KEY)).toBe('detailed')
    expect(readKqmCardView()).toBe('detailed')
    globalThis.localStorage.setItem(KQM_CARD_VIEW_KEY, 'other')
    expect(readKqmCardView()).toBe('normal')
  })
})

describe('KQM card file name', () => {
  it('keeps the usual name for Normal and adds -detailed for Detailed', () => {
    expect(kqmCardFileName('Team_X-kqm', 'normal')).toBe('Team_X-kqm')
    expect(kqmCardFileName('Team_X-kqm', 'detailed')).toBe(
      'Team_X-kqm-detailed'
    )
    expect(kqmCardFileName('KQM-Compare-Team_X', 'detailed')).toBe(
      'KQM-Compare-Team_X-detailed'
    )
  })
})
