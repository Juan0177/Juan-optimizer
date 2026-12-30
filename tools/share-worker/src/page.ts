import type { TeamInBrief } from './team'

const escaped = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

/** "RaidenShogun" as "Raiden Shogun" */
const nameOf = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2')

/**
 * The page of a short link: what a chat shows of it, and the way on to the team in the site.
 * `team` is left out where nothing may be said of it.
 */
export function linkPage(id: string, team?: TeamInBrief) {
  const members = team?.members.map(nameOf).join(', ')
  const title = escaped(team?.name || members || 'A team')
  const about = escaped(
    [
      team?.name ? members : undefined,
      team?.dps && `${Math.round(team.dps).toLocaleString('en-US')} DPS`,
      team ? undefined : 'Builds, rotation and damage, ready to try out',
    ]
      .filter(Boolean)
      .join(' · ')
  )
  const to = `/#/t/${id}`
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Stellar Optimizer</title>
<meta name="robots" content="noindex">
<meta name="description" content="${about}">
<meta name="theme-color" content="#d9b96a">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Stellar Optimizer">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:url" content="https://stellaroptimizer.com/t/${id}">
<meta name="twitter:card" content="summary">
<script>location.replace('${to}')</script>
<meta http-equiv="refresh" content="1;url=${to}">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#121211;font:16px sans-serif}a{color:#d9b96a}</style>
</head>
<body><a href="${to}">Open the team in Stellar Optimizer</a></body>
</html>
`
}
