// What a language still lacks, and what is wrong in its files (docs/TRANSLATING.md).
//   node tools/scripts/i18n-check.mjs fr            the report
//   node tools/scripts/i18n-check.mjs fr --json     the texts to translate, as {"namespace:key": "English"}
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { simTexts } from './sim-text.mjs'

const ROOT = join(fileURLToPath(import.meta.url), '../../..')
const DIRS = ['gi', 'common'].map((lib) =>
  join(ROOT, `libs/${lib}/localization/assets/locales`)
)
const SOURCES = ['apps/frontend/src', 'libs']
// (unreleased bosses' texts: the released site cannot tell a translation of them from any other
// text, so they are translated once the bosses are live)
const LATER =
  /betaFightText\.ts|^enemy\.(geovishap|construct|summonLine|summonsLine|summonKeptLine|layersLine|layersNoneLine|mechanicsScopeBeta)|^enemy\.fight\.(summon|layer|shower|hitHeal|finisherHeal)/
const PLURAL = /_(zero|one|two|few|many|other)$/
const [lang, ...flags] = process.argv.slice(2)
if (!lang) {
  console.error('usage: node tools/scripts/i18n-check.mjs <language> [--json]')
  process.exit(2)
}

const load = (lng, ns) => {
  const file = DIRS.map((dir) => join(dir, lng, `${ns}.json`)).find(existsSync)
  return file ? JSON.parse(readFileSync(file, 'utf8')) : {}
}
const memo = new Map()
const texts = (lng, ns) => {
  const id = `${lng}/${ns}`
  if (!memo.has(id)) memo.set(id, load(lng, ns))
  return memo.get(id)
}
const at = (data, key) => key.split('.').reduce((o, k) => o?.[k], data)
const isText = (v) => typeof v === 'string'
const has = (lng, ns, key) => {
  const data = texts(lng, ns)
  if (at(data, key) !== undefined) return true
  if (isText(data[key])) return true
  return ['one', 'other'].some((s) => isText(at(data, `${key}_${s}`)))
}
const flat = (o, prefix = '', out = {}) => {
  for (const [k, v] of Object.entries(o))
    if (v && typeof v === 'object') flat(v, `${prefix}${k}.`, out)
    else out[prefix + k] = v
  return out
}
const tokens = (text) =>
  (String(text).match(/\{\{[^}]+\}\}|<\/?\w+\s*\/?>/g) ?? [])
    .map((s) => s.replace(/\s/g, ''))
    .sort()
    .join(' ')

/** Every t('key', 'English'), t('key', { defaultValue }) and <Trans i18nKey defaults> */
const used = []
const literal = (n) => {
  if (!n) return undefined
  if (ts.isStringLiteralLike(n)) return n.text
  if (
    ts.isBinaryExpression(n) &&
    n.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const [a, b] = [literal(n.left), literal(n.right)]
    return a === undefined || b === undefined ? undefined : a + b
  }
  return undefined
}
function scan(path) {
  const code = readFileSync(join(ROOT, path), 'utf8')
  if (!/\bt\w*\(|<Trans/.test(code)) return
  const file = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true)
  const hooks = []
  const findHooks = (n) => {
    if (
      ts.isVariableDeclaration(n) &&
      n.initializer &&
      ts.isCallExpression(n.initializer) &&
      n.initializer.expression.getText() === 'useTranslation' &&
      ts.isObjectBindingPattern(n.name)
    ) {
      const arg = n.initializer.arguments[0]
      const ns = !arg
        ? 'ui'
        : literal(ts.isArrayLiteralExpression(arg) ? arg.elements[0] : arg)
      let scope = n.parent
      while (!ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent
      for (const el of n.name.elements)
        if ((el.propertyName ?? el.name).getText() === 't')
          hooks.push({ name: el.name.getText(), ns, scope })
    }
    // (a helper that says whose texts it takes: `t: TFunction<'settings'>`)
    if (ts.isParameter(n) && n.type && ts.isTypeReferenceNode(n.type)) {
      const [of] = n.type.typeArguments ?? []
      if (n.type.typeName.getText() === 'TFunction' && of)
        if (ts.isLiteralTypeNode(of) && ts.isStringLiteral(of.literal))
          hooks.push({
            name: n.name.getText(),
            ns: of.literal.text,
            scope: n.parent,
          })
    }
    ts.forEachChild(n, findHooks)
  }
  findHooks(file)
  const nsAt = (name, n) =>
    hooks
      .filter(
        (h) => h.name === name && h.scope.pos <= n.pos && n.end <= h.scope.end
      )
      .sort((a, b) => b.scope.pos - a.scope.pos)[0]?.ns
  const add = (n, key, ns, english) => {
    const named = /^(\w+):(.+)$/.exec(key)
    used.push({
      ns: named ? named[1] : ns,
      key: named ? named[2] : key,
      english,
      at: `${path}:${file.getLineAndCharacterOfPosition(n.getStart()).line + 1}`,
    })
  }
  const keysOf = (n) =>
    ts.isConditionalExpression(n)
      ? [...keysOf(n.whenTrue), ...keysOf(n.whenFalse)]
      : ts.isParenthesizedExpression(n)
        ? keysOf(n.expression)
        : [literal(n)].filter((k) => k !== undefined)
  const visit = (n) => {
    if (ts.isCallExpression(n)) {
      const name = n.expression.getText()
      if (/^(t|t[A-Z_]\w*|tk|i18n\.t)$/.test(name) && n.arguments[0]) {
        let english = literal(n.arguments[1])
        let ns = nsAt(name, n)
        for (const arg of n.arguments.slice(1))
          if (ts.isObjectLiteralExpression(arg))
            for (const p of arg.properties)
              if (ts.isPropertyAssignment(p)) {
                const prop = p.name.getText()
                if (/^defaultValue(_other)?$/.test(prop))
                  english = literal(p.initializer) ?? english
                if (prop === 'ns') ns = literal(p.initializer) ?? ns
              }
        for (const key of keysOf(n.arguments[0])) add(n, key, ns, english)
      }
    }
    if (
      (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) &&
      n.tagName.getText() === 'Trans'
    ) {
      const attr = {}
      for (const p of n.attributes.properties)
        if (ts.isJsxAttribute(p))
          attr[p.name.getText()] =
            p.initializer && ts.isStringLiteral(p.initializer)
              ? p.initializer.text
              : literal(p.initializer?.expression)
      if (attr.i18nKey)
        add(
          n,
          attr.i18nKey,
          attr.ns ?? nsAt('t', n),
          attr.defaults ?? '(text inside <Trans>)'
        )
    }
    ts.forEachChild(n, visit)
  }
  visit(file)
}
function walk(dir) {
  for (const e of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = `${dir}/${e.name}`
    if (e.isDirectory()) {
      if (!/^(node_modules|assets|dist|tests)$/.test(e.name)) walk(path)
    } else if (/(?<!\.test|\.stories|\.d)\.tsx?$/.test(e.name)) scan(path)
  }
}
for (const dir of SOURCES) walk(dir)

const missing = {}
const unknown = []
let later = 0
for (const u of used) {
  // (a helper given a plain `t` has no namespace here: its callers', nearly always page_team)
  const spaces = u.ns ? [u.ns] : ['page_team', 'ui', 'page_character_optimize']
  if (spaces.some((ns) => ns.endsWith('_gen') || has(lang, ns, u.key))) continue
  const inEnglish = spaces.find((ns) => has('en', ns, u.key))
  const english =
    u.english ??
    (inEnglish &&
      (at(texts('en', inEnglish), u.key) ??
        at(texts('en', inEnglish), `${u.key}_other`)))
  if (LATER.test(u.at) || LATER.test(u.key)) later++
  else if (!isText(english)) unknown.push(u)
  else missing[`${inEnglish ?? spaces[0]}:${u.key}`] ??= { english, at: u.at }
}
// (lists whose keys are only made at run time: every English one counts)
const NEW_BOSSES = /\.(1015061|1015062|5269015)\b/
for (const ns of ['languages', 'stygian']) {
  const own = flat(texts(lang, ns))
  for (const [key, english] of Object.entries(flat(texts('en', ns))))
    if (isText(english) && !isText(own[key]) && !NEW_BOSSES.test(key))
      missing[`${ns}:${key}`] ??= { english, at: `${ns}.json` }
}
const engine = simTexts()
const ownEngine = texts(lang, 'simText')
for (const [english, at] of Object.entries(engine))
  if (!isText(ownEngine[english]))
    missing[`simText:${english}`] = { english, at }
if (flags.includes('--json')) {
  const list = Object.entries(missing).map(([id, m]) => [id, m.english])
  const json = JSON.stringify(Object.fromEntries(list), null, 2)
  await new Promise((done) => process.stdout.write(`${json}\n`, done))
  process.exit(0)
}

const problems = []
for (const [english, text] of Object.entries(ownEngine)) {
  if (!(english in engine))
    problems.push(`unused      simText: the engine has no "${english}"`)
  const filled = (s) => [...new Set(s.match(/\{\{\d+\}\}/g))].sort().join(' ')
  if (filled(english) !== filled(text))
    problems.push(`placeholders simText: ${english}\n    ${lang} ${text}`)
}
for (const dir of DIRS)
  for (const file of existsSync(join(dir, lang))
    ? readdirSync(join(dir, lang))
    : []) {
    if (!file.endsWith('.json')) continue
    const ns = file.slice(0, -5)
    if (ns === 'simText') continue
    const own = flat(texts(lang, ns))
    const english = flat(texts('en', ns))
    for (const u of used)
      if ((u.ns ?? 'page_team') === ns && u.english && !(u.key in english))
        english[u.key] = u.english
    for (const [key, text] of Object.entries(own)) {
      if (!isText(text)) continue
      const other = english[key] ?? english[key.replace(PLURAL, '')]
      if (isText(other) && !other.startsWith('(text')) {
        const [a, b] = [tokens(other), tokens(text)]
        const plural = PLURAL.test(key)
        // (a plural form may say its number in words)
        const rest = (of) => of.replace('{{count}}', '').trim()
        if (a !== b && !(plural && rest(a) === rest(b)))
          problems.push(
            `placeholders ${ns}:${key}\n    en ${a}\n    ${lang} ${b}`
          )
      }
      if (
        key
          .split('.')
          .some((_, i, k) => i && isText(own[k.slice(0, i).join('.')]))
      )
        problems.push(
          `shadowed    ${ns}:${key} (a text is stored at its parent key)`
        )
    }
  }
// (Chinese codes are the site's own; a form for millions is never needed)
const ownForms = new Intl.PluralRules(
  { chs: 'zh', cht: 'zh' }[lang] ?? lang
).resolvedOptions().pluralCategories
for (const dir of DIRS)
  for (const file of existsSync(join(dir, lang))
    ? readdirSync(join(dir, lang))
    : []) {
    const own = flat(JSON.parse(readFileSync(join(dir, lang, file), 'utf8')))
    for (const key of Object.keys(own)) {
      if (!key.endsWith('_other') || file === 'simText.json') continue
      const base = key.slice(0, -'_other'.length)
      const lacks = ownForms.filter((form) => !isText(own[`${base}_${form}`]))
      if (lacks.length)
        problems.push(
          `plural      ${file.slice(0, -5)}:${base} has no ${lacks.join(', ')}`
        )
    }
  }
const calls = new Map(used.map((u) => [`${u.ns ?? 'page_team'}:${u.key}`, u]))
for (const [id, u] of calls) {
  const parent = id.split('.').slice(0, -1).join('.')
  if (calls.has(parent))
    problems.push(`key clash   ${id} and ${parent} are both texts (${u.at})`)
}

console.log(`${lang}: ${Object.keys(missing).length} texts missing`)
for (const [id, m] of Object.entries(missing))
  console.log(`  ${id}  ${m.at}\n    ${m.english.slice(0, 140)}`)
if (later)
  console.log(`${later} texts of unreleased bosses, left for their release`)
console.log(`${problems.length} problems`)
for (const p of problems) console.log(`  ${p}`)
if (unknown.length)
  console.log(`${unknown.length} calls with no English text to be found`)
for (const u of unknown.slice(0, 20)) console.log(`  ${u.ns}:${u.key} ${u.at}`)
process.exitCode = Object.keys(missing).length || problems.length ? 1 : 0
