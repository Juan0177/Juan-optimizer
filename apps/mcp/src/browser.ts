import { spawn } from 'node:child_process'

const commands: Partial<Record<NodeJS.Platform, readonly string[]>> = {
  darwin: ['open'],
  win32: ['rundll32', 'url.dll,FileProtocolHandler'],
}

/** Opens a page in the player's browser; false where there is none (a server, a container) */
export function openInBrowser(url: string): Promise<boolean> {
  const [command = 'xdg-open', ...args] = commands[process.platform] ?? []
  return new Promise((resolve) => {
    try {
      const opened = spawn(command, [...args, url], {
        detached: true,
        stdio: 'ignore',
      })
      opened.once('error', () => resolve(false))
      opened.once('exit', (code) => resolve(code === 0))
      opened.unref()
    } catch {
      // (in Node's permission mode it may start no program)
      resolve(false)
    }
  })
}
