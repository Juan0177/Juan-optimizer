// Dati inventati per il video: nessun account vero. Generatore con seme fisso, quindi sempre uguali.
let seed = 20261223
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}
const pick = (a) => a[Math.floor(rnd() * a.length)]

// Tiro massimo di ogni sottostatistica (5★); i quattro valori possibili sono 70, 80, 90 e 100%
const ROLL = {
  hp: 298.75,
  hp_: 5.83,
  atk: 19.45,
  atk_: 5.83,
  def: 23.15,
  def_: 7.29,
  eleMas: 23.31,
  enerRech_: 6.48,
  critRate_: 3.89,
  critDMG_: 7.77,
}
const FLAT = ['hp', 'atk', 'def', 'eleMas']
const SUBS = Object.keys(ROLL)
const MAINS = {
  flower: ['hp'],
  plume: ['atk'],
  sands: ['atk_', 'enerRech_', 'eleMas', 'hp_'],
  goblet: ['pyro_dmg_', 'hydro_dmg_', 'electro_dmg_', 'atk_'],
  circlet: ['critRate_', 'critDMG_', 'atk_', 'heal_'],
}
const SETS = [
  'EmblemOfSeveredFate',
  'NoblesseOblige',
  'CrimsonWitchOfFlames',
  'HeartOfDepth',
  'GladiatorsFinale',
]

function artifact(setKey, slotKey, mainStatKey, pool = SUBS) {
  const keys = []
  while (keys.length < 4) {
    const k = pick(keys.length < 2 ? pool : SUBS)
    if (k !== mainStatKey && !keys.includes(k)) keys.push(k)
  }
  const sum = keys.map((k) => ROLL[k] * pick([0.7, 0.8, 0.9, 1]))
  for (let i = 0; i < 4; i++) {
    const j = Math.floor(rnd() * 4)
    sum[j] += ROLL[keys[j]] * pick([0.7, 0.8, 0.9, 1])
  }
  const substats = keys.map((key, i) => ({
    key,
    value: FLAT.includes(key)
      ? Math.round(sum[i])
      : Math.round(sum[i] * 10) / 10,
  }))
  return {
    setKey,
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey,
    location: '',
    lock: false,
    substats,
  }
}

// Vetrina: quattro personaggi con una build qualunque, da migliorare
const TEAM = [
  {
    id: 10000052,
    name: 'RaidenShogun',
    c: 0,
    weapon: 13407,
    skills: [6, 9, 9],
    goblet: 'electro_dmg_',
    set: 'GladiatorsFinale',
  },
  {
    id: 10000023,
    name: 'Xiangling',
    c: 4,
    weapon: 13415,
    skills: [1, 8, 9],
    goblet: 'pyro_dmg_',
    set: 'NoblesseOblige',
  },
  {
    id: 10000025,
    name: 'Xingqiu',
    c: 6,
    weapon: 11403,
    skills: [1, 9, 9],
    goblet: 'hydro_dmg_',
    set: 'GladiatorsFinale',
  },
  {
    id: 10000032,
    name: 'Bennett',
    c: 5,
    weapon: 11401,
    skills: [1, 6, 9],
    goblet: 'atk_',
    set: 'NoblesseOblige',
  },
]
const SET_ID = { GladiatorsFinale: 15001, NoblesseOblige: 15007 }
const EQUIP = {
  plume: 'EQUIP_NECKLACE',
  flower: 'EQUIP_BRACER',
  sands: 'EQUIP_SHOES',
  goblet: 'EQUIP_RING',
  circlet: 'EQUIP_DRESS',
}
const PROP = {
  hp: 'HP',
  hp_: 'HP_PERCENT',
  atk: 'ATTACK',
  atk_: 'ATTACK_PERCENT',
  def: 'DEFENSE',
  def_: 'DEFENSE_PERCENT',
  eleMas: 'ELEMENT_MASTERY',
  enerRech_: 'CHARGE_EFFICIENCY',
  critRate_: 'CRITICAL',
  critDMG_: 'CRITICAL_HURT',
  pyro_dmg_: 'FIRE_ADD_HURT',
  hydro_dmg_: 'WATER_ADD_HURT',
  electro_dmg_: 'ELEC_ADD_HURT',
}
const prop = (k) => `FIGHT_PROP_${PROP[k]}`

// Pezzi indossati: come in una scansione vera, il file GOOD li contiene di nuovo
const worn = []

const enka = {
  playerInfo: { nickname: 'Viaggiatore demo' },
  avatarInfoList: TEAM.map((m) => ({
    avatarId: m.id,
    propMap: { 4001: { val: '90' }, 1002: { val: '6' } },
    talentIdList: Array.from({ length: m.c }, (_, i) => i + 1),
    skillLevelMap: Object.fromEntries(m.skills.map((l, i) => [i + 1, l])),
    equipList: [
      {
        itemId: m.weapon,
        weapon: {
          level: 90,
          promoteLevel: 6,
          affixMap: { 1: m.name === 'Xiangling' ? 4 : 0 },
        },
        flat: { itemType: 'ITEM_WEAPON' },
      },
      ...Object.keys(MAINS).map((slot) => {
        const main = {
          flower: 'hp',
          plume: 'atk',
          sands: 'atk_',
          goblet: m.goblet,
          circlet: 'critRate_',
        }[slot]
        const a = artifact(m.set, slot, main)
        worn.push({ ...a, location: m.name })
        return {
          itemId: 1,
          reliquary: { level: 21 },
          flat: {
            itemType: 'ITEM_RELIQUARY',
            equipType: EQUIP[slot],
            rankLevel: 5,
            setId: SET_ID[m.set],
            reliquaryMainstat: { mainPropId: prop(main), statValue: 0 },
            reliquarySubstats: a.substats.map((s) => ({
              appendPropId: prop(s.key),
              statValue: s.value,
            })),
          },
        }
      }),
    ],
  })),
}

// File GOOD di uno scanner: il resto dell'inventario
const GOOD_SUBS = ['critRate_', 'critDMG_', 'atk_', 'enerRech_', 'eleMas']
const artifacts = [...worn]
for (const set of SETS)
  for (const slot of Object.keys(MAINS))
    for (let i = 0; i < 9; i++)
      artifacts.push(
        artifact(
          set,
          slot,
          MAINS[slot][i % MAINS[slot].length],
          rnd() < 0.55 ? GOOD_SUBS : SUBS
        )
      )
const weapon = (key, refinement = 1) => ({
  key,
  level: 90,
  ascension: 6,
  refinement,
  location: '',
  lock: false,
})
const good = {
  format: 'GOOD',
  source: 'Scanner (dati dimostrativi)',
  version: 2,
  characters: [],
  weapons: [
    { ...weapon('FavoniusLance'), location: 'RaidenShogun' },
    { ...weapon('TheCatch', 5), location: 'Xiangling' },
    { ...weapon('SacrificialSword'), location: 'Xingqiu' },
    { ...weapon('FavoniusSword'), location: 'Bennett' },
    ...[
      'SkywardSpine',
      'Deathmatch',
      'DragonsBane',
      'TheFlute',
      'SkywardBlade',
    ].map((k) => weapon(k)),
  ],
  artifacts,
}
module.exports = { enka, good }
