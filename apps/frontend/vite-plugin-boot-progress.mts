// juanlab: the loading screen's real progress (see index.html). It needs the size of each file the
// page loads before the app starts: the built index.html's scripts, module preloads and styles.
// They are put in its inline script, as { "<file name>": bytes }.
import type { Plugin } from 'vite'

const PLACEHOLDER = '{} /* boot-sizes */'

export function bootProgressPlugin(): Plugin {
  return {
    name: 'boot-progress',
    apply: 'build',
    transformIndexHtml: {
      // after Vite's own, which adds the bundle's scripts, preloads and styles
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html
        if (!html.includes(PLACEHOLDER))
          throw new Error('[boot-progress] index.html has no boot-sizes')
        const sizes: Record<string, number> = {}
        for (const [, path] of html.matchAll(
          /(?:src|href)="([^"]+\.(?:js|css))"/g
        )) {
          const fileName = path.replace(/^\.?\//, '')
          const out = ctx.bundle[fileName]
          if (!out) continue
          const bytes =
            out.type === 'chunk'
              ? Buffer.byteLength(out.code)
              : typeof out.source === 'string'
                ? Buffer.byteLength(out.source)
                : out.source.byteLength
          sizes[fileName.split('/').pop() as string] = bytes
        }
        return html.replace(PLACEHOLDER, JSON.stringify(sizes))
      },
    },
  }
}
