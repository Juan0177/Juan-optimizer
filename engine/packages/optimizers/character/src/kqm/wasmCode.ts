/** WebAssembly bytes as they are written */
export class WasmCode {
  private bytes = new Uint8Array(1024)
  private view = new DataView(this.bytes.buffer)
  length = 0

  private room(count: number) {
    if (this.length + count <= this.bytes.length) return
    const larger = new Uint8Array((this.length + count) * 2)
    larger.set(this.bytes)
    this.bytes = larger
    this.view = new DataView(larger.buffer)
  }
  byte(value: number) {
    this.room(1)
    this.bytes[this.length++] = value
  }
  /** An index, a size or an offset (LEB128) */
  unsigned(value: number) {
    this.room(5)
    while (value >= 128) {
      this.bytes[this.length++] = (value & 127) | 128
      value >>>= 7
    }
    this.bytes[this.length++] = value
  }
  double(value: number) {
    this.room(8)
    this.view.setFloat64(this.length, value, true)
    this.length += 8
  }
  append(other: Uint8Array | WasmCode) {
    const from =
      other instanceof WasmCode ? other.bytes.subarray(0, other.length) : other
    this.room(from.length)
    this.bytes.set(from, this.length)
    this.length += from.length
  }
  written(): Uint8Array<ArrayBuffer> {
    return this.bytes.slice(0, this.length)
  }
}

const GET = 0x20
const SET = 0x21
const TEE = 0x22
const F64_CONST = 0x44

/** How a function calculates: one number at a time, or two (`wide`) */
export interface WasmMath {
  /** The local type */
  type: number
  constant(code: WasmCode, value: number): void
  add(code: WasmCode): void
  sub(code: WasmCode): void
  mul(code: WasmCode): void
  div(code: WasmCode): void
  min(code: WasmCode): void
  max(code: WasmCode): void
  /** Of the two values below: the first where a >= b, else the second */
  choose(code: WasmCode): void
  /** The same where a < b */
  chooseLess(code: WasmCode): void
}

const single =
  (...bytes: number[]) =>
  (code: WasmCode) => {
    for (const byte of bytes) code.byte(byte)
  }

export const oneAtATime: WasmMath = {
  type: 0x7c,
  constant(code, value) {
    code.byte(F64_CONST)
    code.double(value)
  },
  add: single(0xa0),
  sub: single(0xa1),
  mul: single(0xa2),
  div: single(0xa3),
  min: single(0xa4),
  max: single(0xa5),
  choose: single(0x66, 0x1b),
  chooseLess: single(0x63, 0x1b),
}

export const twoAtATime: WasmMath = {
  type: 0x7b,
  constant(code, value) {
    code.byte(0xfd)
    code.byte(0x0c)
    code.double(value)
    code.double(value)
  },
  add: single(0xfd, 0xf0, 0x01),
  sub: single(0xfd, 0xf1, 0x01),
  mul: single(0xfd, 0xf2, 0x01),
  div: single(0xfd, 0xf3, 0x01),
  // (the pseudo-minimum: one instruction on every processor)
  min: single(0xfd, 0xf6, 0x01),
  max: single(0xfd, 0xf7, 0x01),
  choose: single(0xfd, 0x4c, 0xfd, 0x52),
  chooseLess: single(0xfd, 0x49, 0xfd, 0x52),
}

// a module with one 128-bit instruction
const WIDE_PROBE = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8,
  0, 65, 0, 253, 15, 253, 98, 11,
])
let wideKnown: boolean | undefined
/** Whether this browser calculates two at a time */
export const canGoWide = () => (wideKnown ??= WebAssembly.validate(WIDE_PROBE))

export const getLocal = (code: WasmCode, local: number) => {
  code.byte(GET)
  code.unsigned(local)
}
export const setLocal = (code: WasmCode, local: number) => {
  code.byte(SET)
  code.unsigned(local)
}
/** Keeps the value on the stack, too */
export const teeLocal = (code: WasmCode, local: number) => {
  code.byte(TEE)
  code.unsigned(local)
}
