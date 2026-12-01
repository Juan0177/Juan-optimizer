import type { CharacterKey } from '@genshin-optimizer/gi/consts'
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
  Furina: ['furina'],
  Neuvillette: ['neuv', 'neuvi'],
  Wriothesley: ['wrio'],
  Xianyun: ['xy', 'cloud retainer'],
  Arlecchino: ['arle'],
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

/** The member a word (or a few words) names exactly: its key, displayed name or a nickname */
function exactMember(
  word: string,
  members: readonly RotationMember[]
): CharacterKey | undefined {
  const w = norm(word)
  if (!w) return undefined
  const found = members.filter(
    (m) =>
      norm(m.characterKey) === w ||
      norm(m.name) === w ||
      (NICKNAMES[m.characterKey] ?? []).some((n) => norm(n) === w)
  )
  return found.length === 1 ? found[0].characterKey : undefined
}

/**
 * A part written without arrows ("Ineffa Q E Columbina E Q"): a new step starts at every later
 * word (or two or three) that names a member exactly; words in parentheses (notes) never do
 */
export function splitOnNames(
  part: string,
  members: readonly RotationMember[]
): string[] {
  const words = part.split(/\s+/)
  const nameAt = (i: number) =>
    memberHead(words.slice(i, i + 3), members, true)?.length ?? 0
  const parts: string[][] = [[]]
  let depth = 0
  // (the words of a name just matched: "Kaedehara Kazuha" is one name, not two steps)
  let inName = memberHead(words, members)?.length ?? 0
  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    if (i > 0 && depth === 0 && inName <= 0) {
      const n = nameAt(i)
      if (n) {
        parts.push([])
        inName = n
      }
    }
    parts[parts.length - 1].push(word)
    inName--
    depth = Math.max(
      0,
      depth +
        (word.match(/\(/g)?.length ?? 0) -
        (word.match(/\)/g)?.length ?? 0)
    )
  }
  return parts.map((p) => p.join(' ')).filter(Boolean)
}

/** Which member a step's name refers to (undefined: none, or ambiguous) */
export function matchMember(
  word: string,
  members: readonly RotationMember[]
): CharacterKey | undefined {
  const exact = exactMember(word, members)
  if (exact) return exact
  const w = norm(word)
  if (w.length < 3) return undefined
  const prefix = members.filter(
    (m) =>
      norm(m.characterKey).startsWith(w) ||
      norm(m.name).startsWith(w) ||
      m.name.split(/\s+/).some((part) => norm(part).startsWith(w))
  )
  return prefix.length === 1 ? prefix[0].characterKey : undefined
}

/** The first words of a step that name a member, shared by the parser and the writer. */
export function memberHead(
  words: readonly string[],
  members: readonly RotationMember[],
  exactOnly = false
) {
  const names: string[] = []
  for (const word of words.slice(0, 3)) {
    if (/[()]/.test(word)) break
    names.push(names.length ? `${names[names.length - 1]} ${word}` : word)
  }
  const match = exactOnly ? exactMember : matchMember
  for (let length = names.length; length > 0; length--) {
    const characterKey = match(names[length - 1], members)
    if (!characterKey) continue
    // An action can complete a longer name after normalization ("Arl E" becomes "arle").
    const includesAction = names.slice(0, length - 1).some((name, i) => {
      const shorter = matchMember(name, members)
      if (!shorter) return false
      const warnings: string[] = []
      return (
        parseActions(words[i + 1], warnings, name, shorter).length > 0 &&
        !warnings.length
      )
    })
    if (!includesAction) return { characterKey, length }
  }
  return undefined
}
