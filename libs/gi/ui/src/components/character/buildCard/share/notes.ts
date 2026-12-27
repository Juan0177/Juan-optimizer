import { breakable, type ShareKit, type TextOptions } from './kit'

/** Between two notes of a picture */
const NOTE_GAP = '  ·  '
export const joinNotes = (notes: readonly (string | undefined)[]) =>
  notes.filter(Boolean).join(NOTE_GAP)

/** Notes as they were typed, without blank ends or more than one empty line in a row */
export const cleanNotes = (text: string) =>
  text
    .replace(/[^\S\n]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

/** Where a line of notes breaks: between them, their parts, their words, else anywhere */
const pieces = (value: string, level: number) => {
  const by = [NOTE_GAP, ' · '][level]
  if (by) return value.split(by).map((text) => ({ text, before: by }))
  if (level > 2) return [...value].map((text) => ({ text, before: '' }))
  return breakable(value)
    .filter(({ text }) => text)
    .map(({ text, space }) => ({ text, before: space ? ' ' : '' }))
}

/** Notes on lines of `max`, their own line breaks kept: each note whole where it fits one line */
export function noteLines(
  k: ShareKit,
  text: string,
  max: number,
  type: TextOptions
): string[] {
  const fits = (line: string) => k.width(line, type) <= max
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    const add = (piece: string, before: string, level: number) => {
      const last = lines[lines.length - 1]
      if (last !== undefined && fits(last + before + piece))
        lines[lines.length - 1] = last + before + piece
      else if (level > 3 || fits(piece)) lines.push(piece)
      else
        pieces(piece, level).forEach((part, i) =>
          add(part.text, i ? part.before : before, level + 1)
        )
    }
    add(paragraph, '', 0)
    return lines
  })
}
