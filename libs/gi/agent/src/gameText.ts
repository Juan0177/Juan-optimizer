/** A game text as its file has it: lines by number, or text itself */
type GameText = string | { [line: string]: GameText } | undefined

/** A game text without its markup: a paragraph per line, the flavor text left out */
export function plainText(text: GameText): string {
  if (text === undefined) return ''
  if (typeof text !== 'string')
    return Object.values(text)
      .map(plainText)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  return (
    text
      .replace(/<i>[\s\S]*?<\/i>/g, '')
      // (some texts have the line break written out)
      .replace(/<br\s*\/?>|\\n/g, '\n')
      .replace(/<\/?[A-Za-z][^>]*>/g, '')
      .trim()
  )
}

interface TalentText {
  name: string
  description?: GameText
  fields?: Record<string, GameText>
  skillParams?: Record<string, string>
  skillParamsEncoding?: Record<string, string>
}

const amount = (value: number, digits: number) =>
  String(Number(value.toFixed(digits)))

/**
 * A talent's number at one level: "{{0, percent(fixed: 1)}}%" is "48.4%". `params`: the talent's
 * values per level, as the placeholders count them (from 0)
 */
export const talentNumber = (
  written: string,
  params: readonly (readonly number[])[],
  level: number
) =>
  plainText(
    written.replace(
      /\{\{\s*(\d+)\s*(?:,\s*(\w+)\s*(?:\(fixed:\s*(\d+)\))?)?\s*\}\}/g,
      (_, index: string, kind?: string, digits?: string) => {
        const values = params[Number(index)]
        const at = values?.[Math.min(level, values.length) - 1]
        if (at === undefined) return '?'
        return kind === 'percent'
          ? amount(100 * at, digits ? Number(digits) : 0)
          : amount(at, digits ? Number(digits) : 0)
      }
    )
  )

/** What a talent's table says at one level: "1-Hit DMG": "48.4%" */
export const talentNumbers = (
  { skillParams = {}, skillParamsEncoding = {} }: TalentText,
  params: readonly (readonly number[])[],
  level: number
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(skillParams).flatMap(([line, label]) => {
      const written = skillParamsEncoding[line]
      return label && written
        ? [[plainText(label), talentNumber(written, params, level)]]
        : []
    })
  )

/** A talent's text: its description, or a Normal Attack's by part */
export const talentText = ({ description, fields }: TalentText) =>
  fields ? plainText(fields) : plainText(description)

export type { GameText, TalentText }
