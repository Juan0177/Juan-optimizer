import { CodeBlock } from '@genshin-optimizer/common/ui'
import { Button } from '@mui/material'
import { Section } from './Section'

const linkCode =
  'https://stellaroptimizer.com/#/teams/import?data=z.<base64url(deflateRaw(JSON))>'

/** Team links, for other sites' "Open in Stellar Optimizer" buttons: the spec is its own page */
export function TeamLinkPane() {
  return (
    <Section title="Team links">
      <p>
        A team link opens a team from another site in Stellar Optimizer: its
        members, their builds and its rotation. The player imports it as a new
        team, then runs it on those builds or switches to their own. No server
        or API is needed: the team rides in the link.
      </p>
      <CodeBlock text={linkCode} />
      <p>
        The format (fields, rules, rotation syntax and code to make the link) is
        on its own page.
      </p>
      <div>
        <Button
          variant="outlined"
          color="inherit"
          href="/import-spec/"
          target="_blank"
          rel="noopener"
        >
          Team link format
        </Button>
      </div>
    </Section>
  )
}
