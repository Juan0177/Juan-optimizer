/**
 * gcsim's script (gcsl, as kqmsim reads it: pkg/gcs/parser) read into statements: actions
 * ("xiangling skill, attack:3, burst[travel=10];"), let and assignments, if / else, while, for,
 * fn, switch, return / break / continue and calls ("wait(30)"). The config's other lines (char, add,
 * target, energy, options, active, hurt) are kept as `config`. `#` and `//` start comments.
 * A script that stops reading partway (being typed) keeps what it read and says where it stopped.
 */

export type GcsimExpr =
  | { kind: 'number'; value: number }
  | { kind: 'string'; value: string }
  | { kind: 'ident'; name: string }
  /** ".xiangling.burst.ready": the sim's state */
  | { kind: 'field'; path: string[] }
  | { kind: 'unary'; op: string; arg: GcsimExpr }
  | { kind: 'binary'; op: string; left: GcsimExpr; right: GcsimExpr }
  | { kind: 'call'; name: string; args: GcsimExpr[] }
  | { kind: 'map'; fields: Record<string, GcsimExpr> }
  | { kind: 'function'; params: string[]; body: GcsimStmt[] }

export interface GcsimAction {
  verb: string
  params: Record<string, GcsimExpr>
  /** ":3" (":0": none) */
  count: number
  line: number
}

export interface GcsimCase {
  /** absent: default */
  values?: GcsimExpr[]
  body: GcsimStmt[]
  fallthrough: boolean
}

export type GcsimStmt = { line: number } & (
  | { kind: 'action'; character: string; actions: GcsimAction[] }
  | { kind: 'expr'; expr: GcsimExpr }
  | { kind: 'let'; name: string; value: GcsimExpr }
  | { kind: 'assign'; name: string; op: string; value: GcsimExpr }
  | {
      kind: 'if'
      cond: GcsimExpr
      body: GcsimStmt[]
      otherwise: GcsimStmt[]
      /** Frames its Skill or Burst is waited for first (`withPatience`) */
      patience?: number
    }
  | { kind: 'while'; cond: GcsimExpr; body: GcsimStmt[] }
  | {
      kind: 'for'
      init?: GcsimStmt
      cond?: GcsimExpr
      post?: GcsimStmt
      body: GcsimStmt[]
    }
  | { kind: 'fn'; name: string; params: string[]; body: GcsimStmt[] }
  /** (no value: each case a condition, "switch { case .x.burst.ready: … }") */
  | { kind: 'switch'; value?: GcsimExpr; cases: GcsimCase[] }
  | { kind: 'return'; value?: GcsimExpr }
  /** "{ … }" on its own */
  | { kind: 'block'; body: GcsimStmt[] }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'config'; text: string }
)

export interface GcsimScript {
  body: GcsimStmt[]
  /** Where reading stopped (a script being typed, or not gcsim) */
  error?: { line: number; message: string }
}

type Token = {
  type: 'number' | 'string' | 'ident' | 'field' | 'op' | 'end'
  value: string
  line: number
}

const OPERATORS = [
  '==',
  '!=',
  '>=',
  '<=',
  '&&',
  '||',
  '+=',
  '-=',
  '*=',
  '/=',
  ...'{}()[];,:=<>!+-*/%|&',
]

/** The config lines that are not the rotation: "xiangling char …", "target …" */
const CONFIG_WORDS = new Set([
  'target',
  'energy',
  'options',
  'active',
  'hurt',
  'particle_threshold',
  'particle_drop_count',
  'particle_element',
])

class ScriptError extends Error {
  constructor(
    readonly line: number,
    message: string
  ) {
    super(message)
  }
}

const NUM_RE = /\d*\.?\d+(?:e[+-]?\d+)?/iy
const FIELD_RE = /(?:\.[A-Za-z_][\w%-]*)+/y
const IDENT_RE = /[A-Za-z_]\w*/y

function tokenize(text: string): Token[] {
  const tokens: Token[] = []
  let line = 1
  let i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    if (c === '\n') {
      line++
      i++
    } else if (/\s/.test(c)) i++
    else if (c === '#' || (c === '/' && text[i + 1] === '/')) {
      while (i < n && text[i] !== '\n') i++
    } else if (c === '/' && text[i + 1] === '*') {
      i += 2
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') line++
        i++
      }
      if (i < n) i += 2
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[i + 1]))) {
      NUM_RE.lastIndex = i
      const m = NUM_RE.exec(text)!
      tokens.push({ type: 'number', value: m[0], line })
      i = NUM_RE.lastIndex
    } else if (c === '"' || c === '“' || c === '”') {
      let j = i + 1
      let val = ''
      while (j < n && !'"“”\n'.includes(text[j])) {
        if (text[j] === '\\' && j + 1 < n && text[j + 1] !== '\n') {
          val += text[j + 1]
          j += 2
        } else {
          val += text[j]
          j++
        }
      }
      tokens.push({ type: 'string', value: val, line })
      // (an unclosed quote ends at the line's end; the new line is still counted)
      i = text[j] === '\n' ? j : j + 1
    } else if (c === '.' && /[A-Za-z_]/.test(text[i + 1] ?? '')) {
      // (a field's names may hold "-" and "%", as gcsim's do: ".status.xianyun-airborne-buff")
      FIELD_RE.lastIndex = i
      const m = FIELD_RE.exec(text)!
      tokens.push({ type: 'field', value: m[0], line })
      i = FIELD_RE.lastIndex
    } else if (/[A-Za-z_]/.test(c)) {
      IDENT_RE.lastIndex = i
      const m = IDENT_RE.exec(text)!
      tokens.push({ type: 'ident', value: m[0], line })
      i = IDENT_RE.lastIndex
    } else {
      const op = OPERATORS.find((o) => text.startsWith(o, i))
      if (!op) throw new ScriptError(line, `"${c}" is not gcsim`)
      tokens.push({ type: 'op', value: op, line })
      i += op.length
    }
  }
  tokens.push({ type: 'end', value: '', line })
  return tokens
}

const PRECEDENCE: Record<string, number> = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '<': 4,
  '>': 4,
  '<=': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
}

/** Blocks and brackets inside each other, at most (deeper reads as a mistake, not a crash) */
const MOST_NESTED = 100

class Reader {
  private i = 0
  private nested = 0
  constructor(private readonly tokens: Token[]) {}

  inside<T>(read: () => T): T {
    if (++this.nested > MOST_NESTED)
      throw new ScriptError(this.peek().line, 'nested too deeply')
    try {
      return read()
    } finally {
      this.nested--
    }
  }

  peek(k = 0) {
    return this.tokens[Math.min(this.i + k, this.tokens.length - 1)]
  }
  next() {
    const token = this.peek()
    if (token.type !== 'end') this.i++
    return token
  }
  is(value: string, k = 0) {
    const token = this.peek(k)
    return token.type !== 'string' && token.value === value
  }
  accept(value: string) {
    if (!this.is(value)) return false
    this.next()
    return true
  }
  expect(value: string) {
    const token = this.peek()
    if (!this.accept(value))
      throw new ScriptError(
        token.line,
        token.type === 'end'
          ? `"${value}" missing at the end`
          : `"${value}" expected before "${token.value}"`
      )
  }
  ident() {
    const token = this.next()
    if (token.type !== 'ident')
      throw new ScriptError(
        token.line,
        `a name expected${token.type === 'end' ? ' at the end' : ` before "${token.value}"`}`
      )
    return token.value
  }

  statements(until?: string): GcsimStmt[] {
    const body: GcsimStmt[] = []
    while (this.peek().type !== 'end' && !(until && this.is(until))) {
      const at = this.i
      const stmt = this.statement()
      if (stmt) body.push(stmt)
      if (this.i === at) {
        const token = this.peek()
        throw new ScriptError(token.line, `"${token.value}" is not gcsim`)
      }
    }
    return body
  }

  block(): GcsimStmt[] {
    return this.inside(() => {
      this.expect('{')
      const body = this.statements('}')
      this.expect('}')
      return body
    })
  }

  end() {
    // (a statement's ";" may be left out before a "}" or the end)
    if (this.accept(';')) return
    if (this.is('}') || this.peek().type === 'end') return
    const token = this.peek()
    throw new ScriptError(token.line, `";" expected before "${token.value}"`)
  }

  statement(): GcsimStmt | undefined {
    const token = this.peek()
    const { line } = token
    if (this.accept(';')) return undefined
    if (this.is('{')) return { line, kind: 'block', body: this.block() }
    if (token.type === 'ident')
      switch (token.value) {
        case 'if':
          return this.ifStatement()
        case 'while': {
          this.next()
          const cond = this.expression()
          return { line, kind: 'while', cond, body: this.block() }
        }
        case 'for':
          return this.forStatement()
        case 'fn': {
          this.next()
          const name = this.ident()
          const { params, body } = this.functionRest()
          return { line, kind: 'fn', name, params, body }
        }
        case 'let': {
          this.next()
          const name = this.ident()
          this.typeAnnotation()
          this.expect('=')
          const value = this.expression()
          this.end()
          return { line, kind: 'let', name, value }
        }
        case 'switch':
          return this.switchStatement()
        case 'return': {
          this.next()
          const value =
            this.is(';') || this.is('}') || this.peek().type === 'end'
              ? undefined
              : this.expression()
          this.end()
          return { line, kind: 'return', value }
        }
        case 'break':
        case 'continue':
        case 'fallthrough':
          this.next()
          this.end()
          return token.value === 'fallthrough'
            ? undefined
            : { line, kind: token.value as 'break' | 'continue' }
      }
    if (token.type === 'ident') {
      const after = this.peek(1)
      // (assignments and calls take priority over config words like "target", "active", "energy")
      if (
        ['=', '+=', '-=', '*=', '/='].includes(after.value) &&
        after.type === 'op'
      ) {
        const name = this.ident()
        const op = this.next().value
        const value = this.expression()
        this.end()
        return { line, kind: 'assign', name, op, value }
      }
      if (after.type === 'op' && after.value === '(') {
        const expr = this.expression()
        this.end()
        return { line, kind: 'expr', expr }
      }
      // a config line: "xiangling char …", "xiangling add …", "target …"
      if (
        CONFIG_WORDS.has(token.value) ||
        (after.type === 'ident' &&
          (after.value === 'char' || after.value === 'add'))
      ) {
        const parts: string[] = []
        let lastLine = line
        while (!this.is(';') && this.peek().type !== 'end') {
          const cur = this.peek()
          if (cur.line !== lastLine && this.startsStatement()) break
          lastLine = cur.line
          parts.push(this.next().value)
        }
        this.accept(';')
        return { line, kind: 'config', text: parts.join(' ') }
      }
      if (after.type === 'ident') return this.actionStatement()
    }
    const expr = this.expression()
    this.end()
    return { line, kind: 'expr', expr }
  }

  /** Whether the current token on a new line clearly starts a new statement (config missing ";") */
  private startsStatement() {
    const t = this.peek()
    if (t.type === 'op') return t.value === '{' || t.value === '}'
    if (t.type !== 'ident') return false
    if (
      [
        'if',
        'while',
        'for',
        'fn',
        'let',
        'switch',
        'return',
        'break',
        'continue',
      ].includes(t.value) ||
      CONFIG_WORDS.has(t.value)
    )
      return true
    const after = this.peek(1)
    return (
      after.type === 'ident' || (after.type === 'op' && after.value === '(')
    )
  }

  ifStatement(): GcsimStmt {
    return this.inside(() => {
      const { line } = this.next()
      const cond = this.expression()
      const body = this.block()
      let otherwise: GcsimStmt[] = []
      if (this.accept('else'))
        otherwise = this.is('if') ? [this.ifStatement()] : this.block()
      return { line, kind: 'if', cond, body, otherwise }
    })
  }

  forStatement(): GcsimStmt {
    const { line } = this.next()
    if (this.is('{')) return { line, kind: 'for', body: this.block() }
    let init: GcsimStmt | undefined
    // "for let i = 0; i < 4; i = i + 1 {": the init (a let or an assignment), the condition, the step
    const assigns = (k: number) =>
      this.peek(k).type === 'ident' &&
      this.peek(k + 1).type === 'op' &&
      ['=', '+=', '-=', '*=', '/='].includes(this.peek(k + 1).value)
    if (this.findBeforeBrace(';')) {
      if (this.accept(';')) init = undefined
      else if (this.is('let') || assigns(0)) init = this.statement()
    }
    const cond = this.is(';') || this.is('{') ? undefined : this.expression()
    let post: GcsimStmt | undefined
    if (this.accept(';') && !this.is('{')) {
      const at = this.peek().line
      if (assigns(0)) {
        const name = this.ident()
        const op = this.next().value
        const value = this.expression()
        post = { line: at, kind: 'assign', name, op, value }
      } else {
        post = { line: at, kind: 'expr', expr: this.expression() }
      }
    }
    return { line, kind: 'for', init, cond, post, body: this.block() }
  }

  /** Whether `value` comes before the next "{" (a for statement's parts) */
  findBeforeBrace(value: string) {
    for (let k = 0; ; k++) {
      const token = this.peek(k)
      if (token.type === 'end' || token.value === '{') return false
      if (token.value === value) return true
    }
  }

  switchStatement(): GcsimStmt {
    return this.inside(() => {
      const { line } = this.next()
      const value = this.is('{') ? undefined : this.expression()
      this.expect('{')
      const cases: GcsimCase[] = []
      while (!this.is('}') && this.peek().type !== 'end') {
        let values: GcsimExpr[] | undefined
        if (this.accept('case')) {
          values = [this.expression()]
          while (this.accept(',')) values.push(this.expression())
        } else this.expect('default')
        this.expect(':')
        const body: GcsimStmt[] = []
        let fallthrough = false
        while (
          !this.is('case') &&
          !this.is('default') &&
          !this.is('}') &&
          this.peek().type !== 'end'
        ) {
          if (this.is('fallthrough')) fallthrough = true
          const stmt = this.statement()
          if (stmt) body.push(stmt)
        }
        cases.push({ values, body, fallthrough })
      }
      this.expect('}')
      return { line, kind: 'switch', value, cases }
    })
  }

  actionStatement(): GcsimStmt {
    const { line } = this.peek()
    const character = this.ident()
    const actions: GcsimAction[] = []
    for (;;) {
      const at = this.peek().line
      const verb = this.ident()
      let params: Record<string, GcsimExpr> = this.is('[')
        ? this.mapLiteral().fields
        : {}
      let count = 1
      if (this.accept(':')) {
        const token = this.next()
        count = Number(token.value)
        if (token.type !== 'number' || !Number.isInteger(count) || count < 0)
          throw new ScriptError(
            token.line,
            `":" takes a count, not "${token.value}"`
          )
      }
      if (this.is('[')) params = { ...params, ...this.mapLiteral().fields }
      actions.push({ verb, params, count, line: at })
      if (!this.accept(',')) break
    }
    this.end()
    return { line, kind: 'action', character, actions }
  }

  typeAnnotation() {
    // ("let x number = 1", "fn f(a number) number {"): gcsim's optional types
    const token = this.peek()
    if (
      token.type === 'ident' &&
      ['number', 'string', 'map', 'fn'].includes(token.value)
    )
      this.next()
  }

  functionRest(): { params: string[]; body: GcsimStmt[] } {
    this.expect('(')
    const params: string[] = []
    while (!this.is(')')) {
      params.push(this.ident())
      this.typeAnnotation()
      if (!this.accept(',')) break
    }
    this.expect(')')
    this.typeAnnotation()
    return { params, body: this.block() }
  }

  mapLiteral(): { kind: 'map'; fields: Record<string, GcsimExpr> } {
    this.expect('[')
    const fields: Record<string, GcsimExpr> = {}
    while (!this.is(']')) {
      const key = this.next()
      if (key.type !== 'ident' && key.type !== 'string')
        throw new ScriptError(
          key.line,
          `a setting's name expected before "${key.value}"`
        )
      fields[key.value] = this.accept('=')
        ? this.expression()
        : { kind: 'number', value: 1 }
      if (!this.accept(',')) break
    }
    this.expect(']')
    return { kind: 'map', fields }
  }

  expression(min = 0): GcsimExpr {
    return this.inside(() => this.binary(min))
  }

  binary(min: number): GcsimExpr {
    let left = this.unary()
    for (;;) {
      const token = this.peek()
      const precedence =
        token.type === 'op' ? PRECEDENCE[token.value] : undefined
      if (precedence === undefined || precedence <= min) return left
      this.next()
      left = {
        kind: 'binary',
        op: token.value,
        left,
        right: this.expression(precedence),
      }
    }
  }

  unary(): GcsimExpr {
    if (this.is('!') || this.is('-')) {
      const op = this.next().value
      return { kind: 'unary', op, arg: this.inside(() => this.unary()) }
    }
    return this.primary()
  }

  primary(): GcsimExpr {
    const token = this.peek()
    switch (token.type) {
      case 'number':
        this.next()
        return { kind: 'number', value: Number(token.value) }
      case 'string':
        this.next()
        return { kind: 'string', value: token.value }
      case 'field':
        this.next()
        return { kind: 'field', path: token.value.slice(1).split('.') }
      case 'ident': {
        this.next()
        if (token.value === 'true') return { kind: 'number', value: 1 }
        if (token.value === 'false') return { kind: 'number', value: 0 }
        if (token.value === 'fn') {
          const { params, body } = this.functionRest()
          return { kind: 'function', params, body }
        }
        if (this.accept('(')) {
          const args: GcsimExpr[] = []
          while (!this.is(')')) {
            args.push(this.expression())
            if (!this.accept(',')) break
          }
          this.expect(')')
          return { kind: 'call', name: token.value, args }
        }
        return { kind: 'ident', name: token.value }
      }
      case 'op':
        if (token.value === '(') {
          this.next()
          const expr = this.expression()
          this.expect(')')
          return expr
        }
        if (token.value === '[') return this.mapLiteral()
    }
    throw new ScriptError(
      token.line,
      token.type === 'end'
        ? 'the script stops partway'
        : `"${token.value}" is not gcsim here`
    )
  }
}

/** One gcsim expression ("!.xiangling.burst.ready && f() > 600"): undefined when it is not one */
export function parseGcsimExpr(text: string): GcsimExpr | undefined {
  try {
    const reader = new Reader(tokenize(text))
    const expr = reader.expression()
    return reader.peek().type === 'end' ? expr : undefined
  } catch (e) {
    if (e instanceof ScriptError) return undefined
    throw e
  }
}

export function parseGcsimScript(text: string): GcsimScript {
  let tokens: Token[]
  try {
    tokens = tokenize(text)
  } catch (e) {
    if (!(e instanceof ScriptError)) throw e
    // (read up to the line it stopped at)
    const lines = text
      .split('\n')
      .slice(0, e.line - 1)
      .join('\n')
    return {
      body: e.line > 1 ? parseGcsimScript(lines).body : [],
      error: { line: e.line, message: e.message },
    }
  }
  const reader = new Reader(tokens)
  const body: GcsimStmt[] = []
  try {
    while (reader.peek().type !== 'end') {
      const stmt = reader.statement()
      if (stmt) body.push(stmt)
    }
    return { body }
  } catch (e) {
    if (!(e instanceof ScriptError)) throw e
    return { body, error: { line: e.line, message: e.message } }
  }
}

const ACTION_VERBS =
  '(?:skill|burst|attack|charge|high_plunge|low_plunge|aim|dash|jump|walk|swap)'

/**
 * Whether pasted text is gcsim rather than a written rotation: a config's character lines
 * ("xiangling char …", "xiangling add …"), an action line ("xiangling skill, attack:3;"), or
 * control flow wrapping gcsim actions ("while 1 { xiangling skill; }")
 */
export function looksLikeGcsim(text: string) {
  return (
    /^\s*\w+\s+(?:char|add)\s+\w/m.test(text) ||
    new RegExp(`^\\s*\\w+\\s+${ACTION_VERBS}\\b[^\\n]*[;}]`, 'm').test(text) ||
    new RegExp(
      `\\b(?:while|for|if)\\b[^{\\n]*\\{[^}]*\\b\\w+\\s+${ACTION_VERBS}\\b`
    ).test(text)
  )
}
