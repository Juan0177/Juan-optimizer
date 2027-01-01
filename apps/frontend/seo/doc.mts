/** A page to read from top to bottom, with its parts listed beside it */
import { slugify } from './shell.mts'

/** `body`: its parts, each under an `<h2>`. `top`: what comes before them */
export function doc(top: string, body: string) {
  const parts: [id: string, title: string][] = []
  const marked = body.replace(
    /<h2(?: id="([^"]+)")?>(.*?)<\/h2>/g,
    (_, known: string | undefined, title: string) => {
      const id = known ?? slugify(title)
      parts.push([id, title])
      return `<h2 id="${id}">${title}</h2>`
    }
  )
  return `<section class="opening plain">
${top}
</section>
<div class="doc">
<nav class="contents" aria-label="On this page"><ul>${parts.map(([id, title]) => `<li><a href="#${id}">${title}</a></li>`).join('')}</ul></nav>
<article>
${marked}
</article>
</div>`
}
