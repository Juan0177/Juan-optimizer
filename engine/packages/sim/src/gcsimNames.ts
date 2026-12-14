import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'

/**
 * gcsim's other names for characters (its pkg/shortcut/character.dm.go, kqmsim 47a6bc7d6): the ones that
 * are not our key in lower case. Aether and Lumine are our Traveler of that element.
 */
export const GCSIM_NAMES: Readonly<Record<string, CharacterKey>> = {
  aetheranemo: 'TravelerAnemo',
  aethercryo: 'TravelerCryo',
  aetherdendro: 'TravelerDendro',
  aetherelectro: 'TravelerElectro',
  aethergeo: 'TravelerGeo',
  aetherhydro: 'TravelerHydro',
  aetherpyro: 'TravelerPyro',
  amy: 'Fischl',
  aratakitheoneandoniitto: 'AratakiItto',
  arle: 'Arlecchino',
  ayaka: 'KamisatoAyaka',
  ayato: 'KamisatoAyato',
  barb: 'Barbara',
  bina: 'Columbina',
  chev: 'Chevreuse',
  chiefjusticeoffontaine: 'Neuvillette',
  childe: 'Tartaglia',
  chong: 'Chongyun',
  cloudretainer: 'Xianyun',
  demoiselle: 'Navia',
  esco: 'Escoffier',
  faru: 'Faruzan',
  fish: 'Fischl',
  furinadefontaine: 'Furina',
  haitham: 'Alhaitham',
  heizou: 'ShikanoinHeizou',
  herexcellencythealmightynarukamiogoshogodofthunder: 'RaidenShogun',
  ht: 'HuTao',
  itto: 'AratakiItto',
  kabukimono: 'Wanderer',
  kaz: 'KaedeharaKazuha',
  kazuha: 'KaedeharaKazuha',
  keq: 'Keqing',
  koko: 'SangonomiyaKokomi',
  kokomi: 'SangonomiyaKokomi',
  kujosara: 'KujouSara',
  kuki: 'KukiShinobu',
  kuni: 'Wanderer',
  kunikuzushi: 'Wanderer',
  kusanali: 'Nahida',
  lesserlordkusanali: 'Nahida',
  liuyun: 'Xianyun',
  lumineanemo: 'TravelerAnemo',
  luminecryo: 'TravelerCryo',
  luminedendro: 'TravelerDendro',
  lumineelectro: 'TravelerElectro',
  luminegeo: 'TravelerGeo',
  luminehydro: 'TravelerHydro',
  luminepyro: 'TravelerPyro',
  mav: 'Mavuika',
  mizuki: 'YumemizukiMizuki',
  neuv: 'Neuvillette',
  ning: 'Ningguang',
  olorun: 'Ororon',
  raiden: 'RaidenShogun',
  rosa: 'Rosaria',
  sara: 'KujouSara',
  scara: 'Wanderer',
  scaramouche: 'Wanderer',
  tao: 'HuTao',
  tsaritsa: 'Anastasya',
  wrio: 'Wriothesley',
  xilo: 'Xilonen',
  xl: 'Xiangling',
  xq: 'Xingqiu',
  yae: 'YaeMiko',
  yoi: 'Yoimiya',
  zhong: 'Zhongli',
  zl: 'Zhongli',
}

/** A script's name for a character: the member it is, or (not in the team) the character it stands for */
export interface GcsimName {
  written: string
  characterKey?: CharacterKey
  character?: CharacterKey
}

/** What a script's name is: the member found, or else the character gcsim's name stands for */
export function gcsimFound(
  name: string,
  characterKey: CharacterKey | undefined
): Omit<GcsimName, 'written'> {
  if (characterKey) return { characterKey }
  const character =
    GCSIM_NAMES[name] ?? allCharacterKeys.find((k) => k.toLowerCase() === name)
  return character ? { character } : {}
}
