import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Each language's hand-written namespaces that another one has and it lacks (English: `simText`,
 * whose keys are the English sentences), from the locale folders
 * the build copies (`<dir>/<language>/<namespace>.json`). The game's own text (`*_gen`) is in
 * every language. Languages lacking none are left out, and so are the namespaces `leaveOut` names
 * (the released build's beta content, whose names must not reach it).
 */
export function missingLocales(
  dirs: string[],
  leaveOut: (namespace: string) => boolean = () => false
): Record<string, string[]> {
  const namespaces = new Map<string, Set<string>>()
  for (const dir of dirs) {
    if (!existsSync(dir)) continue
    for (const language of readdirSync(dir, { withFileTypes: true })) {
      if (!language.isDirectory()) continue
      const found = namespaces.get(language.name) ?? new Set<string>()
      namespaces.set(language.name, found)
      for (const file of readdirSync(join(dir, language.name)))
        if (file.endsWith('.json') && !file.endsWith('_gen.json'))
          found.add(file.slice(0, -'.json'.length))
    }
  }
  const all = new Set([...namespaces.values()].flatMap((found) => [...found]))
  const known = [...all].filter((ns) => !leaveOut(ns)).sort()
  const missing: Record<string, string[]> = {}
  for (const [language, found] of [...namespaces].sort()) {
    const lacks = known.filter((ns) => !found.has(ns))
    if (lacks.length) missing[language] = lacks
  }
  return missing
}
