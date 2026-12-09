/** `base`, or with the first free number after it ("Name (2)") when a name in `taken` is it */
export function uniqueName(taken: Iterable<string>, base: string) {
  const names = new Set(taken)
  if (!names.has(base)) return base
  let n = 2
  while (names.has(`${base} (${n})`)) n++
  return `${base} (${n})`
}
