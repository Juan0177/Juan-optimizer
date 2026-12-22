import {
  crawlObject,
  getObjectKeysRecursive,
  layeredAssignment,
  ObjNotMatchError,
  objMultiplication,
  objPathValue,
  sameData,
  verifyObjKeys,
} from './object'

test('crawlObject', () => {
  const obj = { a: { b: { c: 'Test', c1: false }, b1: null }, a1: {} }
  crawlObject(
    obj,
    [],
    (t) => t === 'Test',
    (o, keys) => {
      expect(o).toBe('Test')
      expect(keys).toEqual(['a', 'b', 'c'])
    }
  )
})

test('layeredAssignment', () => {
  const obj = {}
  const keys = ['a', 'b', 'c', 'd']
  const expected = { a: { b: { c: { d: 'test' } } } }
  expect(layeredAssignment(obj, keys, 'test')).toEqual(expected)
})

test('objMultiplication', () => {
  const obj = { a: { b: { c: 3 }, d: 'e', f: 5 } }
  objMultiplication(obj, 2)
  expect(obj).toEqual({ a: { b: { c: 6 }, d: 'e', f: 10 } })
})

describe('sameData', () => {
  const shared = { path: ['a', 'b'], value: 'on' }
  const data = () => ({
    list: [
      { hits: 1.5, states: [shared, { ...shared }] },
      { hits: Number.NaN },
    ],
    none: undefined,
    zero: 0,
  })
  test('should find equal data in other objects', () => {
    expect(sameData(data(), data())).toBe(true)
    expect(sameData(undefined, undefined)).toBe(true)
  })
  test.each([
    ['a number', { ...data(), zero: 1 }],
    ['a deep value', { ...data(), list: [{ hits: 1.5, states: [] }] }],
    [
      'one of two shared parts',
      {
        ...data(),
        list: [
          { hits: 1.5, states: [shared, { ...shared, value: '' }] },
          { hits: Number.NaN },
        ],
      },
    ],
    ['a key more', { ...data(), more: undefined }],
    [
      'another key with no value',
      { list: data().list, nil: undefined, zero: 0 },
    ],
    ['an object for a list', { ...data(), list: { ...data().list } }],
    ['nothing', null],
    ['text', 'data'],
  ])('should tell %s apart', (_, other) => {
    expect(sameData(data(), other)).toBe(false)
    expect(sameData(other, data())).toBe(false)
  })
})

describe('getObjectKeysRecursive', () => {
  test('should get keys', () => {
    const obj = { a: { b: { c: 3 }, d: 'e' } }
    expect(getObjectKeysRecursive(obj).sort()).toEqual(
      ['a', 'b', 'c', 'd', 'e'].sort()
    )
  })
  test('should handle string', () => {
    expect(getObjectKeysRecursive('test').sort()).toEqual(['test'].sort())
  })
})

test('objPathValue ', () => {
  const obj = { a: { b: { c: 'test' }, b1: {} } }
  expect(objPathValue(obj, ['a', 'b', 'c'])).toBe('test')
  expect(objPathValue(obj, ['a', 'b', 'c', 'd'])).toBe(undefined)
  expect(objPathValue(obj, ['a', 'b1'])).toEqual({})
  expect(objPathValue(obj, ['a', 'b1', 'c'])).toBe(undefined)
})

describe('verifyObjKeys ', () => {
  test('should fail with extra keys', () => {
    const obj = { a: '1', b: '2' }
    const keys = ['a']
    expect.assertions(3)
    try {
      verifyObjKeys(obj, keys)
    } catch (err) {
      expect(err instanceof ObjNotMatchError).toBeTruthy()
      if (err instanceof ObjNotMatchError) {
        expect(err.extraKeys.join()).toBe('b')
        expect(err.missingKeys.join()).toBe('')
      }
    }
  })
  test('should fail with missing keys', () => {
    const obj = { a: '1' }
    const keys = ['a', 'b']
    expect.assertions(3)
    try {
      verifyObjKeys(obj, keys)
    } catch (err) {
      expect(err instanceof ObjNotMatchError).toBeTruthy()
      if (err instanceof ObjNotMatchError) {
        expect(err.extraKeys.join()).toBe('')
        expect(err.missingKeys.join()).toBe('b')
      }
    }
  })
  test('should fail with both missing and extra keys', () => {
    const obj = { a: '1', c: '2' }
    const keys = ['a', 'b']
    expect.assertions(3)
    try {
      verifyObjKeys(obj, keys)
    } catch (err) {
      expect(err instanceof ObjNotMatchError).toBeTruthy()
      if (err instanceof ObjNotMatchError) {
        expect(err.extraKeys.join()).toBe('c')
        expect(err.missingKeys.join()).toBe('b')
      }
    }
  })
  test('should succeed', () => {
    const obj = { a: '1', c: '2' }
    const keys = ['a', 'c']
    expect(() => verifyObjKeys(obj, keys)).not.toThrow()
  })
})
