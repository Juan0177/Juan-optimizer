/** What a database's entry holds */
export type Fields = Record<string, unknown>

export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const isSame = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b)

export function parsed(text: string | undefined): unknown {
  if (text === undefined) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const ESCAPES =
  /\\(?:u(d[89ab][\da-f]{2})\\u(d[c-f][\da-f]{2})|u([\da-f]{4})|.)/gi
/**
 * A JSON text as `JSON.stringify` writes it. The app's storage may have one with its letters escaped
 * (`\u5922`), where that takes half the memory
 */
export function unescaped(text: string) {
  if (!text.includes('\\u')) return text
  return text.replace(ESCAPES, (all, high, low, one) => {
    if (high) return String.fromCharCode(hex(high), hex(low))
    if (!one) return all
    const code = hex(one)
    const isEscaped =
      code < 0x20 ||
      code === 0x22 ||
      code === 0x5c ||
      (code >= 0xd800 && code < 0xe000)
    return isEscaped ? all : String.fromCharCode(code)
  })
}
const hex = (digits: string) => Number.parseInt(digits, 16)
/** Whether two JSON texts are the same, in whichever way each is written */
export const isSameText = (a: string | undefined, b: string | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    (a.includes('\\u') || b.includes('\\u')) &&
    unescaped(a) === unescaped(b))

export function fieldsIn(text: string | undefined): Fields {
  const value = parsed(text)
  return isFields(value) ? value : {}
}
