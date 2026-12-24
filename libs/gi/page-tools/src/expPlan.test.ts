import type { ExpStock } from './expPlan'
import { expPlan } from './expPlan'

const stock: ExpStock = {
  level: 1,
  exp: 0,
  mora: 1_000_000,
  books: { wit: 99, experience: 99, advice: 99 },
  below: false,
}

describe('expPlan', () => {
  it('reaches the next milestone with the least waste', () => {
    expect(expPlan(stock)).toEqual({
      milestone: 20,
      needed: 120_175,
      used: { wit: 6, experience: 0, advice: 1 },
      cost: 24_200,
      over: 825,
      end: { level: 20, exp: 0, mora: 975_800 },
      problem: undefined,
    })
  })
  it('stays just below it, and leaves the rest', () => {
    const plan = expPlan({ ...stock, below: true })
    expect(plan.used).toEqual({ wit: 6, experience: 0, advice: 0 })
    expect(plan.over).toBe(-175)
    expect(plan.end.level).toBe(19)
  })
  it('takes a bigger book when the small ones run out', () => {
    const books = { wit: 6, experience: 1, advice: 0 }
    expect(expPlan({ ...stock, books }).used).toEqual(books)
    expect(
      expPlan({ ...stock, books: { wit: 7, experience: 0, advice: 0 } }).used
    ).toEqual({ wit: 7, experience: 0, advice: 0 })
  })
  it('says what is missing', () => {
    const books = { wit: 6, experience: 0, advice: 0 }
    expect(expPlan({ ...stock, books })).toMatchObject({
      used: { wit: 0, experience: 0, advice: 0 },
      end: { level: 1 },
      problem: 'books',
    })
    expect(expPlan({ ...stock, mora: 0 }).problem).toBe('mora')
    expect(expPlan({ ...stock, level: 90 })).toMatchObject({
      needed: 0,
      cost: 0,
      end: { level: 90 },
      problem: 'top',
    })
  })
})
