const mains = (sands: string, goblet: string, circlet = 'critRate_') => ({
  sands,
  goblet,
  circlet,
})
const substats = { atk_: 10, enerRech_: 22, critRate_: 20, critDMG_: 46 }

/** A team with everything given: nothing is chosen for it, so it is played at once */
export const WHOLE_NATIONAL = {
  members: [
    {
      character: 'Raiden Shogun',
      constellation: 2,
      weapon: { name: 'Engulfing Lightning' },
      artifacts: {
        sets: { 'Emblem of Severed Fate': 4 },
        ...mains('enerRech_', 'electro_dmg_'),
        substats,
      },
    },
    {
      character: 'Xingqiu',
      constellation: 6,
      weapon: { name: 'Sacrificial Sword', refinement: 5 },
      artifacts: {
        sets: { 'Emblem of Severed Fate': 4 },
        ...mains('atk_', 'hydro_dmg_'),
        substats,
      },
    },
    {
      character: 'Bennett',
      constellation: 5,
      weapon: { name: 'Aquila Favonia' },
      artifacts: {
        sets: { 'Noblesse Oblige': 4 },
        ...mains('enerRech_', 'pyro_dmg_'),
        substats: { ...substats, hp_: 10 },
      },
    },
    {
      character: 'Xiangling',
      constellation: 6,
      weapon: { name: 'The Catch', refinement: 5 },
      artifacts: {
        sets: { 'Emblem of Severed Fate': 4 },
        ...mains('enerRech_', 'pyro_dmg_'),
        substats: { ...substats, eleMas: 40 },
      },
    },
  ],
  rotation:
    'Raiden E -> Xingqiu E Q N1 -> Bennett Q E -> Xiangling Q E -> Raiden Q N4C N4C N1',
}
