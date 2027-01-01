import { factsFile } from './facts'

describe('the file with the numbers of a page', () => {
  it.each([
    ['teams/hu-tao-xingqiu/', 'data/teams/hu-tao-xingqiu.json'],
    ['raiden-shogun/', 'data/characters/raiden-shogun.json'],
    // (the address it had until v2.14: the server chats ask reads either)
    ['raiden-shogun-optimizer/', 'data/characters/raiden-shogun.json'],
  ])('%s', (page, file) => {
    expect(factsFile(page)).toBe(file)
  })
})
