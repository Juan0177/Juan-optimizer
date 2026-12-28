import { BorrowManager } from './BorrowManager'

/** Lends out numbers, a new one each time it has to make one */
function numbers() {
  const returned: number[] = []
  let made = 0
  const manager = new BorrowManager(
    () => ++made,
    (_key, value: number) => returned.push(value)
  )
  return { manager, returned }
}

it('shares one among those who borrow at the same time, and lets go of it after the last', async () => {
  const { manager, returned } = numbers()
  expect(
    await Promise.all([
      manager.borrow('a', async (n) => n),
      manager.borrow('a', async (n) => n),
    ])
  ).toEqual([1, 1])
  expect(returned).toEqual([1])
  expect(await manager.borrow('a', async (n) => n)).toBe(2)
})

it('lets go of one whose use failed: the next to borrow gets a new one', async () => {
  const { manager, returned } = numbers()
  await expect(
    manager.borrow('a', () => Promise.reject(new Error('no network')))
  ).rejects.toThrow('no network')
  expect(returned).toEqual([1])
  expect(await manager.borrow('a', async (n) => n)).toBe(2)
})
