/** The texts of the pages that are in every language, and of the calculator on them: texts/<language>.json */
import type en from './texts/en.json'

export type Texts = typeof en
export type Values = Record<string, string | number>

/** A text with its `{{values}}` */
export const fill = (text: string, values: Values = {}) =>
  text.replace(/{{(\w+)}}/g, (_, name: string) => String(values[name]))

/** `before <0>words</0> after`: the words are a link's */
export const LINK = /<(\d)>(.*?)<\/\1>/
