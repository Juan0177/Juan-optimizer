// juanlab: Import from Enka goes through our own Worker
import { ENKA_PROXY } from '../juanlab/enkaToGood'
import { fetchEnkaShowcase } from './enkaShowcase'

const answers = (status: number, body: unknown) => {
  const asked: string[] = []
  vi.stubGlobal('location', { host: 'juan0177.github.io' })
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    return new Response(JSON.stringify(body), { status })
  })
  return asked
}
afterEach(() => vi.unstubAllGlobals())

it('asks our Worker, and nobody else', async () => {
  const showcase = { avatarInfoList: [{ avatarId: 1 }] }
  const asked = answers(200, showcase)
  expect(await fetchEnkaShowcase(' 618285856 ')).toEqual({ showcase })
  expect(asked).toEqual([`${ENKA_PROXY}618285856`])
})

it.each([
  [404, 'not_found'],
  [424, 'maintenance'],
  [429, 'busy'],
  [500, 'upstream_fail'],
])('tells what went wrong by the status: %i', async (status, error) => {
  answers(status, { error: 'anything' })
  expect(await fetchEnkaShowcase('618285856')).toEqual({ error })
})
