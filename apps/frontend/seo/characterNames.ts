import type { PageCharacter } from './pageData'

export const plain = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')

export const wordsOf = (text: string) =>
  text.split(/[^\p{L}\p{N}]+/u).map(plain)
export const namesOf = ({
  name,
  own = name,
  key,
  also = [],
}: PageCharacter) => [name, own, key, ...also]

/**
 * Whom a name means, where it is easy to tell: the engine knows more ways to write one, and its
 * answer names them
 */
export function characterCalled<Character extends PageCharacter>(
  name: string,
  characters: readonly Character[]
) {
  const asked = plain(name)
  if (!asked) return undefined
  const askedWords = wordsOf(name).sort().join(' ')
  const only = (fits: (character: Character) => boolean) => {
    const found = characters.filter(fits)
    return found.length === 1 ? found[0] : undefined
  }
  return (
    only((c) => namesOf(c).some((each) => plain(each) === asked)) ??
    only((c) => wordsOf(c.name).sort().join(' ') === askedWords) ??
    only((c) => wordsOf(c.name).includes(asked)) ??
    only((c) => wordsOf(c.name).some((word) => word.startsWith(asked)))
  )
}

/** Those a search field's text leaves, by name or element */
export const charactersWith = (
  text: string,
  characters: readonly PageCharacter[]
) => {
  const asked = plain(text)
  return characters.filter(
    (c) =>
      namesOf(c).some((each) => plain(each).includes(asked)) ||
      c.element === asked
  )
}
