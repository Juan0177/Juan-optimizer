import {
  allCharacterKeys,
  type CharacterKey,
} from '@genshin-optimizer/gi/consts'

/**
 * gcsim's other names for characters (its pkg/shortcut/character.dm.go, kqmsim 47a6bc7d6): the ones that
 * are not our key in lower case, by our character, one per line (the released-only build drops an
 * unreleased character's line). Aether and Lumine are our Traveler of that element.
 */
const NAMES_OF: Partial<Record<CharacterKey, readonly string[]>> = {
  Alhaitham: ['haitham'],
  Anastasya: ['tsaritsa'],
  AratakiItto: ['aratakitheoneandoniitto', 'itto'],
  Arlecchino: ['arle'],
  Barbara: ['barb'],
  Bennett: ['benny'],
  Chevreuse: ['chev', 'chevy'],
  Chongyun: ['chong'],
  Columbina: ['bina'],
  Escoffier: ['esco'],
  Faruzan: ['faru'],
  Fischl: ['amy', 'fish'],
  Furina: ['furinadefontaine'],
  HuTao: ['ht', 'tao'],
  KaedeharaKazuha: ['kaz', 'kazu', 'kazuha'],
  KamisatoAyaka: ['ayaka'],
  KamisatoAyato: ['ayato'],
  Keqing: ['keq'],
  KujouSara: ['kujosara', 'sara'],
  KukiShinobu: ['kuki', 'shinobu'],
  Mavuika: ['mav'],
  Nahida: ['kusanali', 'lesserlordkusanali'],
  Navia: ['demoiselle'],
  Neuvillette: ['chiefjusticeoffontaine', 'neuv', 'neuvi'],
  Ningguang: ['ning'],
  Ororon: ['olorun'],
  RaidenShogun: [
    'herexcellencythealmightynarukamiogoshogodofthunder',
    'raiden',
  ],
  Rosaria: ['rosa'],
  SangonomiyaKokomi: ['koko', 'kokomi', 'kok'],
  ShikanoinHeizou: ['heizou'],
  Tartaglia: ['childe', 'tartag'],
  Thoma: ['tohma'],
  TravelerAnemo: ['aetheranemo', 'lumineanemo'],
  TravelerCryo: ['aethercryo', 'luminecryo'],
  TravelerDendro: ['aetherdendro', 'luminedendro'],
  TravelerElectro: ['aetherelectro', 'lumineelectro'],
  TravelerGeo: ['aethergeo', 'luminegeo'],
  TravelerHydro: ['aetherhydro', 'luminehydro'],
  TravelerPyro: ['aetherpyro', 'luminepyro'],
  Wanderer: ['kabukimono', 'kuni', 'kunikuzushi', 'scara', 'scaramouche'],
  Wriothesley: ['wrio'],
  Xiangling: ['xl'],
  Xianyun: ['cloudretainer', 'liuyun'],
  Xilonen: ['xilo'],
  Xingqiu: ['xq'],
  YaeMiko: ['yae', 'miko'],
  Yoimiya: ['yoi'],
  YumemizukiMizuki: ['mizuki'],
  Zhongli: ['zhong', 'zl'],
}

/** gcsim's other names, each to our character */
export const GCSIM_NAMES: Readonly<Record<string, CharacterKey>> =
  Object.fromEntries(
    Object.entries(NAMES_OF).flatMap(([key, names]) =>
      (names ?? []).map((name) => [name, key as CharacterKey])
    )
  )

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
