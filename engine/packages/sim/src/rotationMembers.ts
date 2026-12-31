import type { CharacterKey } from '@genshin-optimizer/gi/consts'
import charNames from './charNames.json'
import type { RotationMember } from './parse'
import { parseActions } from './parseActions'

/** Short names players use, by character key (matched as whole words, case-insensitive) */
const NICKNAMES: Partial<Record<CharacterKey, string[]>> = {
  Columbina: ['bina', 'colu', 'columbina'],
  Valeriy: ['val', 'valeriy'],
  Anastasya: ['ana', 'tsaritsa', 'anastasya'],
  AratakiItto: ['itto'],
  RaidenShogun: ['raiden', 'ei'],
  KaedeharaKazuha: ['kazuha', 'kaz'],
  KamisatoAyaka: ['ayaka'],
  KamisatoAyato: ['ayato'],
  KujouSara: ['sara'],
  KukiShinobu: ['kuki', 'shinobu'],
  SangonomiyaKokomi: ['kokomi'],
  ShikanoinHeizou: ['heizou'],
  YaeMiko: ['yae', 'miko'],
  YumemizukiMizuki: ['mizuki'],
  Alhaitham: ['haitham'],
  Bennett: ['benny'],
  Xiangling: ['xl'],
  Xingqiu: ['xq'],
  Furina: ['furina'],
  Neuvillette: ['neuv', 'neuvi'],
  Wriothesley: ['wrio'],
  Xianyun: ['xy', 'cloud retainer'],
  Arlecchino: ['arle'],
  Tartaglia: ['childe', 'tartaglia'],
  Chasca: ['chasca'],
  Citlali: ['cit', 'citlali'],
  Mavuika: ['mav', 'mavuika'],
}

// (kept: the parser compares every word with every member's key, name and nicknames)
const normalizedNames = new Map<string, string>()
const NAMES_KEPT = 4096

/**
 * A name as compared: letters and digits of any script (Инеффа, 茜特菈莉, Ayaka), accents and case
 * ignored ("Ëlise" = "elise")
 */
const norm = (s: string) => {
  let normed = normalizedNames.get(s)
  if (normed === undefined) {
    if (normalizedNames.size >= NAMES_KEPT) normalizedNames.clear()
    normed = s
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '')
    normalizedNames.set(s, normed)
  }
  return normed
}

/** A name's words as compared: "Kaedehara Kazuha", "KaedeharaKazuha" and "Lumine (Pyro)" alike */
const nameWords = (name: string) =>
  name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .split(/[\s·・]+/)
    .map(norm)
    .filter(Boolean)

type Spelling = { joined: string; words: string[]; byWord: boolean }
// (kept: every word of every rotation is compared with every member's spellings)
const spelled = new Map<string, Spelling[]>()

/**
 * Every way a member is named: its key, displayed name and nicknames (Traveler: "traveler", "PMC");
 * `byWord`: one word of it names the member too (the displayed name's: "Tao", "Lumine" of "Lumine
 * (Pyro)"; not a key's, "pyro" of TravelerPyro, nor a nickname's, "cloud" of "cloud retainer")
 */
function spellings(m: RotationMember) {
  const id = `${m.characterKey}\u0000${m.name}`
  let found = spelled.get(id)
  if (!found) {
    if (spelled.size >= NAMES_KEPT) spelled.clear()
    const nicknames = [
      ...(NICKNAMES[m.characterKey] ?? []),
      ...(m.characterKey.startsWith('Traveler')
        ? ['traveler', 'mc', `${m.characterKey.at('Traveler'.length)}mc`]
        : []),
    ]
    found = [m.characterKey, m.name, ...nicknames].map((name, i) => ({
      joined: norm(name),
      words: nameWords(name),
      byWord: i === 1 && m.name !== m.characterKey,
    }))
    spelled.set(id, found)
  }
  return found
}

const spelledElsewhere = new Map<CharacterKey, Spelling[]>()
/**
 * A member's names in every language (`tools/scripts/char-names.mjs`): a rotation stays as it was
 * written when the page's language changes, or another player opens it. Asked for only where the
 * page's own (`spellings`) name nobody.
 */
function spellingsElsewhere({ characterKey }: RotationMember) {
  let found = spelledElsewhere.get(characterKey)
  if (!found) {
    const isTraveler = characterKey.startsWith('Traveler')
    const names = (charNames as Record<string, string[]>)[
      isTraveler ? 'Traveler' : characterKey
    ]
    found = [...(isTraveler ? [] : [characterKey]), ...(names ?? [])].map(
      (name) => ({ joined: norm(name), words: nameWords(name), byWord: true })
    )
    spelledElsewhere.set(characterKey, found)
  }
  return found
}

// (per team: the words names start with, and those of names of several words)
const indexes = new WeakMap<
  readonly RotationMember[],
  { firsts: Set<string>; manyFirst: Set<string> }
>()
function memberIndex(members: readonly RotationMember[]) {
  let index = indexes.get(members)
  if (!index) {
    const all = members.flatMap((m) => [
      ...spellings(m),
      ...spellingsElsewhere(m),
    ])
    index = {
      firsts: new Set(all.flatMap((sp) => [sp.joined, ...sp.words])),
      manyFirst: new Set(
        all.filter((sp) => sp.words.length > 1).map((sp) => sp.words[0])
      ),
    }
    indexes.set(members, index)
  }
  return index
}

/** The one member found (members listed twice count once; undefined: none, or ambiguous) */
function onlyMember(found: readonly RotationMember[]) {
  const keys = new Set(found.map((m) => m.characterKey))
  return keys.size === 1 ? found[0].characterKey : undefined
}

/** The one member with a spelling that fits: as the page names them, else in any language */
function memberFitting(
  members: readonly RotationMember[],
  fits: (spelling: Spelling) => boolean
) {
  for (const spellingsOf of [spellings, spellingsElsewhere]) {
    const found = members.filter((m) => spellingsOf(m).some(fits))
    if (found.length) return onlyMember(found)
  }
  return undefined
}

/**
 * The member a word (or a few words) names exactly: its key, displayed name or a nickname, or one
 * word of a name of several ("Tao", "Lumine" of "Lumine (Pyro)"). A name of several words matches
 * word for word ("Hu Tao", "Yae Miko"): "Ya E" is not Yae and a Skill.
 */
function exactMember(
  word: string,
  members: readonly RotationMember[]
): CharacterKey | undefined {
  const words = word.split(/\s+/).map(norm)
  if (words.some((w) => !w)) return undefined
  return memberFitting(members, (sp) =>
    words.length === 1
      ? sp.joined === words[0] ||
        (sp.words.length === 1 && sp.words[0] === words[0]) ||
        (sp.byWord && words[0].length >= 3 && sp.words.includes(words[0]))
      : sp.words.length === words.length &&
        sp.words.every((w, i) => w === words[i])
  )
}
/**
 * A part written without arrows ("Ineffa Q E Columbina E Q"): the words where a new step starts,
 * every later word (or two or three) that names a member exactly; never inside closed brackets or
 * parentheses (notes), nor inside the name just read ("Kaedehara Kazuha" is one name)
 */
export function nameStarts(
  words: readonly { word: string; inside: boolean }[],
  members: readonly RotationMember[]
): number[] {
  const texts = words.map((w) => w.word)
  const starts: number[] = []
  // (a word no name starts with starts no step: most words are actions)
  const { firsts } = memberIndex(members)
  let inName = memberHead(texts, members)?.length ?? 0
  for (let i = 0; i < words.length; i++) {
    if (
      i > 0 &&
      !words[i].inside &&
      inName <= 0 &&
      firsts.has(norm(texts[i]))
    ) {
      const n = memberHead(texts.slice(i, i + 3), members, true)?.length ?? 0
      if (n) {
        starts.push(i)
        inName = n
      }
    }
    inName--
  }
  return starts
}

/** Which member a step's name refers to: exactly, or the start of a name (3 letters or more) */
export function matchMember(
  word: string,
  members: readonly RotationMember[]
): CharacterKey | undefined {
  const exact = exactMember(word, members)
  if (exact) return exact
  const words = word.split(/\s+/).map(norm)
  if (words.some((w) => !w)) return undefined
  const last = words[words.length - 1]
  if (words.length === 1 && last.length < 3) return undefined
  return memberFitting(members, (sp) =>
    words.length === 1
      ? sp.joined.startsWith(last) || sp.words.some((w) => w.startsWith(last))
      : sp.words.length >= words.length &&
        words.every((w, i) =>
          i < words.length - 1 ? sp.words[i] === w : sp.words[i].startsWith(w)
        )
  )
}

/** The first words of a step that name a member, shared by the parser and the writer. */
export function memberHead(
  words: readonly string[],
  members: readonly RotationMember[],
  exactOnly = false
) {
  const names: string[] = []
  for (const word of words.slice(0, 3)) {
    // (no name has brackets, "?", "!" or "/", or is only punctuation: "!!! Xiangling" is not
    // hers, "Yun J?" is Yun Jin and a jump)
    if (/[()[\]?!/]/.test(word) || !norm(word)) break
    names.push(names.length ? `${names[names.length - 1]} ${word}` : word)
  }
  const match = exactOnly ? exactMember : matchMember
  const { manyFirst } = memberIndex(members)
  for (let length = names.length; length > 0; length--) {
    // (a name of several words starts with one only such names start with)
    if (length > 1 && !manyFirst.has(norm(words[0]))) continue
    const characterKey = match(names[length - 1], members)
    if (!characterKey) continue
    // An action can complete a longer name after normalization ("Arl E" becomes "arle").
    const includesAction = names.slice(0, length - 1).some((name, i) => {
      const shorter = matchMember(name, members)
      if (!shorter) return false
      return parseActions(words[i + 1], [], name, shorter).length > 0
    })
    if (!includesAction) return { characterKey, length }
  }
  return undefined
}
