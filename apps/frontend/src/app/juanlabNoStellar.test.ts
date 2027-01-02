// juanlab: nothing our visitors do may reach Stellar Optimizer's servers. An update taken from Stellar
// that adds such an address fails here
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const ROOT = resolve(__dirname, '../../../..')
const KNOWN = [
  // (only on Stellar's own sites, by their host name)
  'libs/gi/usage/src/early.ts',
]
const isCode = (file: string) =>
  /\.[mc]?[jt]sx?$/.test(file) && !/\.test\.[jt]sx?$/.test(file)

it('no code of the site has the address of a server of Stellar Optimizer', () => {
  const found = ['libs', 'apps/frontend/src', 'apps/frontend/seo'].flatMap(
    (folder) =>
      readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
        .filter((file) => isCode(file) && !file.includes('node_modules'))
        .map((file) => join(ROOT, folder, file))
        .filter((file) =>
          /stellaroptimizer\.com\/api/.test(readFileSync(file, 'utf8'))
        )
        .map((file) => relative(ROOT, file).replaceAll('\\', '/'))
  )
  expect(found).toEqual(KNOWN)
})
