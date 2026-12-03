/** One generated statement and the names it declares */
export type Line = { code: string; decl: string[] }

const identifiers = (code: string) => code.match(/[A-Za-z_$][\w$]*/g) ?? []

export const joined = (lines: Line[]) => lines.map((l) => l.code).join('')

/**
 * `groups` without the statements that no output reads, directly or through others (an interval's
 * low end where only its high end is checked): split, their values would cross through an array,
 * and V8 could not drop them
 */
export function liveLines(groups: Line[][], outs: string[][]): Line[][] {
  const declared = new Set(groups.flat().flatMap((line) => line.decl))
  const needed = new Set(outs.flat())
  const live = groups.map((group) => group.map(() => false))
  for (let g = groups.length - 1; g >= 0; g--)
    for (let i = groups[g].length - 1; i >= 0; i--) {
      const line = groups[g][i]
      if (!line.decl.some((d) => needed.has(d))) continue
      live[g][i] = true
      for (const id of identifiers(line.code))
        if (declared.has(id)) needed.add(id)
    }
  return groups.map((group, g) => group.filter((_, i) => live[g][i]))
}

/** Where a name's value is: in the kernel's own code, or in part `n` */
const KERNEL = -1

/**
 * The kernel's code for each of `groups`, in order: a group of at most `inlineChars` characters
 * runs in the kernel; a larger one runs in functions of about `partChars` characters
 * (`name<n>(X,<args>)`), called from the kernel. A value declared on one side and read on the
 * other, or an output the kernel checks, goes through `X` (a `Float64Array` of `slots.size`,
 * declared by the caller). `inputs` are the stat values the statements read, each with its
 * expression over `args`: a part computes those it reads, and an inline group's segment lists them
 * (`inputs`) for the kernel to define. Each statement runs as written, on the same values: the
 * results are the same bit for bit as the statements in one function.
 */
export function splitLines(
  groups: Line[][],
  outs: string[][],
  {
    name,
    partChars,
    inlineChars,
    inlineTotal = Number.POSITIVE_INFINITY,
    slots,
    inputs,
    args,
  }: {
    name: string
    partChars: number
    inlineChars: number
    /** The most code of all the inline groups */
    inlineTotal?: number
    slots: Map<string, number>
    inputs: Map<string, string>
    args: string
  }
) {
  const where = new Map<string, number>(
    [...inputs.keys()].map((id) => [id, KERNEL])
  )
  let part = -1,
    inlineLeft = inlineTotal
  const plan = groups.map((group) => {
    const chars = joined(group).length
    const inline = chars <= inlineChars && chars <= inlineLeft
    if (inline) inlineLeft -= chars
    const parts: Line[][] = []
    let inPart = 0
    for (const line of group) {
      if (!inline && (!parts.length || inPart > partChars)) {
        parts.push([])
        part++
        inPart = 0
      }
      if (!inline) {
        parts[parts.length - 1].push(line)
        inPart += line.code.length
      }
      for (const d of line.decl) where.set(d, inline ? KERNEL : part)
    }
    return { group, inline, parts }
  })
  const readsOf = (line: Line) => {
    const own = new Set(line.decl)
    return new Set(
      identifiers(line.code).filter((id) => where.has(id) && !own.has(id))
    )
  }
  const slot = (id: string) => {
    let s = slots.get(id)
    if (s === undefined) slots.set(id, (s = slots.size))
    return s
  }
  // values read on the other side of where they are declared, or checked by the kernel
  const crossing = new Set<string>()
  part = -1
  for (const { group, inline, parts } of plan) {
    if (inline) {
      for (const line of group)
        for (const id of readsOf(line))
          if (where.get(id) !== KERNEL) crossing.add(id)
      continue
    }
    for (const lines of parts) {
      part++
      for (const line of lines)
        for (const id of readsOf(line))
          if (where.get(id) !== part && !inputs.has(id)) crossing.add(id)
    }
  }
  for (const group of outs)
    for (const out of group)
      if (where.has(out) && where.get(out) !== KERNEL) crossing.add(out)

  const functions: string[] = []
  const segments: { code: string; inputs: Set<string> }[] = []
  const storedByKernel = new Set<string>()
  const loadedByKernel = new Set<string>()
  part = -1
  for (const { group, inline, parts } of plan) {
    const read = new Set<string>()
    if (inline) {
      let code = ''
      for (const line of group)
        for (const id of readsOf(line))
          if (inputs.has(id)) read.add(id)
          else if (where.get(id) !== KERNEL && !loadedByKernel.has(id)) {
            loadedByKernel.add(id)
            code += `const ${id}=X[${slot(id)}];`
          }
      segments.push({ code: code + joined(group), inputs: read })
      continue
    }
    let code = ''
    for (const lines of parts) {
      part++
      let head = '',
        body = ''
      const loaded = new Set<string>()
      for (const line of lines) {
        for (const id of readsOf(line)) {
          if (where.get(id) === part || loaded.has(id)) continue
          loaded.add(id)
          if (inputs.has(id)) {
            head += `const ${id}=${inputs.get(id)};`
            continue
          }
          head += `const ${id}=X[${slot(id)}];`
          if (where.get(id) === KERNEL && !storedByKernel.has(id)) {
            storedByKernel.add(id)
            code += `X[${slot(id)}]=${id};`
          }
        }
        body += line.code
        for (const d of line.decl)
          if (crossing.has(d)) body += `X[${slot(d)}]=${d};`
      }
      functions.push(`function ${name}${part}(X,${args}){${head}${body}}`)
      code += `${name}${part}(X,${args});`
    }
    segments.push({ code, inputs: read })
  }
  /** An output as the kernel reads it */
  const value = (out: string) => {
    const at = where.get(out)
    if (at === undefined) return out
    if (at === KERNEL) return inputs.has(out) ? inputs.get(out)! : out
    return `X[${slot(out)}]`
  }
  return { functions, segments, value }
}
