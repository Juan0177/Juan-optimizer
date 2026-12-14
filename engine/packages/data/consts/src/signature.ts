import type { CharacterKey } from './character'
import type { WeaponKey } from './weapon'

/**
 * Each 5★ character's signature 5★ weapon: the one released on their banner (or with them, for
 * the Cryo Traveler's quest weapon). Characters whose signature is a 4★ (Albedo, Klee) or who have
 * none (the standard Diluc, Jean, Keqing, Mona, Qiqi; Aloy) are left out. One entry per line: the
 * released-only build drops unreleased characters' lines.
 */
export const signatureWeapons: Partial<Record<CharacterKey, WeaponKey>> = {
  Alhaitham: 'LightOfFoliarIncision',
  Anastasya: 'Silverdawn',
  AratakiItto: 'RedhornStonethresher',
  Arlecchino: 'CrimsonMoonsSemblance',
  Baizhu: 'JadefallsSplendor',
  Chasca: 'AstralVulturesCrimsonPlumage',
  Chiori: 'UrakuMisugiri',
  Citlali: 'StarcallersWatch',
  Clorinde: 'Absolution',
  Columbina: 'NocturnesCurtainCall',
  Cyno: 'StaffOfTheScarletSands',
  Danica: 'TorrentsOfSpring',
  Dehya: 'BeaconOfTheReedSea',
  Durin: 'AthameArtis',
  Emilie: 'LumidouceElegy',
  Escoffier: 'SymphonistOfScents',
  Eula: 'SongOfBrokenPines',
  Flins: 'BloodsoakedRuins',
  Furina: 'SplendorOfTranquilWaters',
  Ganyu: 'AmosBow',
  HuTao: 'StaffOfHoma',
  Ineffa: 'FracturedHalo',
  KaedeharaKazuha: 'FreedomSworn',
  KamisatoAyaka: 'MistsplitterReforged',
  KamisatoAyato: 'HaranGeppakuFutsu',
  Kinich: 'FangOfTheMountainKing',
  Lauma: 'NightweaversLookingGlass',
  Linnea: 'GoldenFrostboundOath',
  Lohen: 'DisasterAndRemorse',
  Lyney: 'TheFirstGreatMagic',
  Mavuika: 'AThousandBlazingSuns',
  Mitya: 'StarsealedEdict',
  Mualani: 'SurfsUp',
  Nahida: 'AThousandFloatingDreams',
  Navia: 'Verdict',
  Nefer: 'ReliquaryOfTruth',
  Neuvillette: 'TomeOfTheEternalFlow',
  Nicole: 'AngelosHeptades',
  Nilou: 'KeyOfKhajNisut',
  Odette: 'WhitelakeFrostfeather',
  Pingmo: 'AdeptalMelody',
  RaidenShogun: 'EngulfingLightning',
  Sandrone: 'ATeaspoonOfTranscendence',
  SangonomiyaKokomi: 'EverlastingMoonglow',
  Shenhe: 'CalamityQueller',
  Sigewinne: 'SilvershowerHeartstrings',
  Skirk: 'Azurelight',
  Tartaglia: 'PolarStar',
  Tighnari: 'HuntersPath',
  TravelerCryo: 'ExaiphanesBlade',
  Varesa: 'VividNotions',
  Varka: 'GestOfTheMightyWolf',
  Venti: 'TheDaybreakChronicles',
  Vesna: 'BeyondTheChrysalis',
  Vodyanitsa: 'HymnOfTheMaelstrom',
  Wanderer: 'TulaytullahsRemembrance',
  Wriothesley: 'CashflowSupervision',
  Xianyun: 'CranesEchoingCall',
  Xiao: 'PrimordialJadeWingedSpear',
  Xilonen: 'PeakPatrolSong',
  YaeMiko: 'KagurasVerity',
  Yelan: 'AquaSimulacra',
  Yoimiya: 'ThunderingPulse',
  YumemizukiMizuki: 'SunnyMorningSleepIn',
  Zhongli: 'VortexVanquisher',
  Zibai: 'LightbearingMoonshard',
}

/**
 * Signatures a beta weapon takes over, keyed by the weapon: the released-only build drops these
 * lines and keeps the old one. 7.4: Zhongli's "Geo Contract" (Max HP, 岩之契 after a Shield, more
 * for a Liyue wielder), released with his Enlightened rerun.
 */
const betaSignatures: Partial<Record<WeaponKey, CharacterKey>> = {
  GeoContract: 'Zhongli',
}
for (const [weapon, characterKey] of Object.entries(betaSignatures))
  signatureWeapons[characterKey] = weapon as WeaponKey
