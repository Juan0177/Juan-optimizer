// Every sentence the simulator, the parser and the optimizers can show: notes, warnings, errors
// and hints. They are written in English in the engine; a language's simText.json maps each to its
// translation, with {{0}}, {{1}}... where the engine fills something in (docs/TRANSLATING.md).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const PACKAGES = join(
  fileURLToPath(import.meta.url),
  '../../../engine/packages'
)
const MOST_VARIANTS = 16
/** The arguments that are shown, by the end of what is called */
const CALLS = [
  [/(^|\.)(note|warn)$/, [0, 1]],
  [/(^|\.)noteOnce$/, [1, 2]],
  [/(notes|warnings)\.(add|push|unshift)$/, [0]],
  [/errors\.push$/, [0]],
  [/^say$/, [0, 2]],
  [/^skip$/, [0, 1]],
  [/^problem$/, [2]],
  [/^(warnHeldPress|warnGroundPlunge)$/, [3]],
  [
    /^(ScriptError|TeamOptSettingsError|InfeasibleError|TeamOptInfeasible\w*)$/,
    [0],
  ],
  [/setResource$/, [2]],
  [/\.resource$/, [1]],
]
const PROPS =
  /^(failed|summary|cue|about|warning|message|problem|error|reason|source)$/
const NAMED = /(Missed|Reason|Note|[wW]arning|Warnings|waitDuring)$/

const files = []
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, e.name)
    if (e.isDirectory()) {
      if (!/^(node_modules|kqmsim|tests?|dist)$/.test(e.name)) walk(path)
    } else if (/(?<!\.test|\.d)\.ts$/.test(e.name)) files.push(path)
  }
}

/** The sentences: {English: where it is} */
export function simTexts() {
  files.length = 0
  for (const name of ['sim', 'optimizers', 'energy', 'team'])
    walk(join(PACKAGES, name))
  const found = {}
  for (const path of files) scan(path, found)
  return found
}

function scan(path, found) {
  const code = readFileSync(path, 'utf8')
  const file = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true)
  const consts = new Map()
  const functions = new Map()
  const collect = (n) => {
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.initializer
    ) {
      const f = n.initializer
      if (ts.isArrowFunction(f)) functions.set(n.name.text, f)
      else consts.set(n.name.text, [...(consts.get(n.name.text) ?? []), n])
    }
    if (ts.isFunctionDeclaration(n) && n.name) functions.set(n.name.text, n)
    ts.forEachChild(n, collect)
  }
  collect(file)

  const constAt = (name, n) => {
    const near = (consts.get(name) ?? []).filter((d) => {
      let scope = d.parent
      while (!ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent
      return scope.pos <= n.pos && n.end <= scope.end
    })
    return near.sort((a, b) => b.pos - a.pos).find((d) => d.pos < n.pos)
      ?.initializer
  }
  const returned = (f) => {
    if (f.body && !ts.isBlock(f.body)) return [f.body]
    const list = []
    const visit = (n) => {
      if (n !== f && ts.isFunctionLike(n)) return
      if (ts.isReturnStatement(n) && n.expression) list.push(n.expression)
      ts.forEachChild(n, visit)
    }
    if (f.body) visit(f.body)
    return list
  }

  /** What an expression can read as (null in a list: a filled-in part) */
  const read = (n, depth = 0) => {
    if (depth > 6) return [[null]]
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n))
      return read(n.expression, depth)
    if (ts.isNonNullExpression(n)) return read(n.expression, depth)
    if (ts.isStringLiteralLike(n)) return [[n.text]]
    if (ts.isConditionalExpression(n))
      return [...read(n.whenTrue, depth + 1), ...read(n.whenFalse, depth + 1)]
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.PlusToken
    )
      return join2(read(n.left, depth + 1), read(n.right, depth + 1))
    if (ts.isTemplateExpression(n)) {
      let all = [[n.head.text]]
      for (const span of n.templateSpans) {
        let part = read(span.expression, depth + 1)
        if (all.length * part.length > MOST_VARIANTS) {
          for (const p of part) add(p, span)
          part = [[null]]
        }
        all = join2(join2(all, part), [[span.literal.text]])
      }
      return all
    }
    if (ts.isIdentifier(n)) {
      const value = constAt(n.text, n)
      if (value) {
        const texts = read(value, depth + 1)
        if (texts.some((t) => t.some((p) => p !== null))) return texts
      }
    }
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) {
      const f = functions.get(n.expression.text)
      const texts = f ? returned(f).flatMap((r) => read(r, depth + 1)) : []
      if (texts.length && texts.every((t) => t.some((p) => p !== null)))
        return texts
    }
    return [[null]]
  }
  const join2 = (a, b) => a.flatMap((x) => b.map((y) => [...x, ...y]))
  const add = (parts, at, named) => {
    let k = 0
    const text = parts.map((p) => (p === null ? `{{${k++}}}` : p)).join('')
    const words = text.replace(/\{\{\d+\}\}/g, '').match(/[A-Za-z’']{3,}/g)
    if (/^[ :]|\{\{0\}\}\/[a-z]+ \(/.test(text)) return
    if (!words || (!named && !/\s/.test(text.trim()))) return
    const line = file.getLineAndCharacterOfPosition(at.getStart()).line + 1
    found[text] ??= `${path.slice(PACKAGES.length + 1)}:${line}`
  }
  const root = (n, named) => {
    for (const parts of read(n)) add(parts, n, named)
  }

  const visit = (n) => {
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      const name = n.expression.getText().replace(/\s/g, '')
      for (const [test, args] of CALLS)
        if (test.test(name) && !name.startsWith('console'))
          for (const k of args) if (n.arguments?.[k]) root(n.arguments[k])
      if (n.expression.kind === ts.SyntaxKind.SuperKeyword && n.arguments?.[0])
        root(n.arguments[0])
    }
    if (ts.isPropertyAssignment(n)) {
      const prop = n.name.getText()
      const beside = (name) =>
        n.parent.properties.some((p) => p.name?.getText() === name)
      if (PROPS.test(prop)) root(n.initializer)
      // (what a kit calls an action, its state and what it runs on)
      if (
        prop === 'mode' ||
        (prop === 'label' && beside('key') && !beside('path')) ||
        (prop === 'name' && beside('about'))
      )
        root(n.initializer, true)
    }
    if (
      ts.isVariableDeclaration(n) &&
      n.initializer &&
      n.name.getText() === 'mode'
    )
      root(n.initializer, true)
    if (
      ts.isVariableDeclaration(n) &&
      n.initializer &&
      NAMED.test(n.name.getText()) &&
      ts.isArrowFunction(n.initializer)
    )
      for (const r of returned(n.initializer)) root(r)
    if (
      (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) &&
      n.name &&
      NAMED.test(n.name.getText())
    )
      for (const r of returned(n)) root(r)
    if (ts.isPropertyAssignment(n) && NAMED.test(n.name.getText())) {
      if (ts.isArrowFunction(n.initializer))
        for (const r of returned(n.initializer)) root(r)
    }
    ts.forEachChild(n, visit)
  }
  visit(file)
}
