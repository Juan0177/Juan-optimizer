// Runs your own wrangler. When it fails, the reason in words that help: its own are long, and speak
// of API tokens to somebody who only has to log in.
import { execFile } from 'node:child_process'
import { stripVTControlCharacters } from 'node:util'

const KNOWN = [
  [
    /CLOUDFLARE_API_TOKEN|logged in|authentication error/i,
    'wrangler is not logged in, run “npx wrangler login” in a terminal and try again',
  ],
  [
    /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN/i,
    'no connection to Cloudflare',
  ],
  [
    /no such table/i,
    'the store has no tables yet, run “npx wrangler d1 migrations apply stellar-usage --local” in tools/usage-worker',
  ],
]

export function reasonOf(said) {
  const text = stripVTControlCharacters(said)
  const known = KNOWN.find(([words]) => words.test(text))
  const [, own] =
    text.match(/"text": "(.*)"/) ?? text.match(/\[ERROR\] (.*)/) ?? []
  return known?.[1] ?? own ?? text.trim().split('\n')[0]
}

/** `folder`: the Worker it is about, whose wrangler.toml it reads. What it prints */
export const wrangler = (folder, args) =>
  new Promise((resolve, reject) =>
    execFile(
      'npx',
      ['--yes', 'wrangler@4', ...args],
      {
        cwd: folder,
        maxBuffer: 256 * 1024 * 1024,
        env: {
          ...process.env,
          WRANGLER_HIDE_BANNER: 'true',
          WRANGLER_SEND_METRICS: 'false',
        },
      },
      (error, stdout, stderr) =>
        error
          ? reject(new Error(reasonOf(stdout + stderr || error.message)))
          : resolve(stdout)
    )
  )
