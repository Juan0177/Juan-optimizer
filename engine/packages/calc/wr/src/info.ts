import type { Info } from './type'

/** @deprecated */
export function info(key: string): Partial<Info> {
  return { path: key }
}
