import { resolve } from 'node:path'
import { build, type Plugin, type Rolldown } from 'vite'

/** Its address never changes: chats keep the page that loads it */
export const CARD_SCRIPT = 'embed/team.js'

/**
 * The card chats show a team's DPS in (src/chat), as one script of its own: the page a chat makes
 * for it has no import map, by which the site's other scripts find each other.
 */
export function chatCardPlugin(): Plugin {
  let target: Rolldown.TransformOptions['target']
  return {
    name: 'go-chat-card',
    apply: 'build',
    configResolved(config) {
      target = config.build.target as typeof target
    },
    async generateBundle() {
      const { output } = (await build({
        configFile: false,
        logLevel: 'warn',
        root: import.meta.dirname,
        build: {
          write: false,
          copyPublicDir: false,
          modulePreload: false,
          target,
          rolldownOptions: {
            input: resolve(import.meta.dirname, 'src/chat/main.ts'),
            output: { codeSplitting: false },
          },
        },
      })) as Rolldown.RolldownOutput
      this.emitFile({
        type: 'asset',
        fileName: CARD_SCRIPT,
        source: output[0].code,
      })
    },
  }
}
