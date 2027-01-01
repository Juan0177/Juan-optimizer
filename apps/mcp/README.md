# Stellar Optimizer for AI agents

Lets an AI agent work out Genshin Impact damage properly: it plays a team's rotation hit by hit and
finds builds with the calculation engine of [Stellar Optimizer](https://stellaroptimizer.com),
instead of guessing from memory. Everything is calculated on your own computer. No account, no key.

Ask for things like:

- "How much DPS does Raiden, Xingqiu, Bennett, Xiangling do?"
- "Is Homa or a refined Dragon's Bane better for my Hu Tao team, and by how much?"
- "How much Energy Recharge does my Xiangling need in this rotation?"
- "Find a better rotation for this team in Stygian Onslaught."
- "Make a picture of it that I can post."
- "Here is my GOOD file. Which artifacts should each of them wear?"

## Install

All but Claude Desktop need [Node.js](https://nodejs.org) 18 or newer.

**ChatGPT desktop app**: in its settings, open "MCP servers", select "Add server" and enter this. Then
save it and restart ChatGPT.

| Field | Value |
|---|---|
| Name | `stellar-optimizer` |
| Type | STDIO |
| Command to launch | `npx` |
| Arguments | `-y` and `stellar-optimizer`, each in its own field |

**Claude Desktop**: download
[stellar-optimizer.mcpb](https://stellaroptimizer.com/mcp/stellar-optimizer.mcpb) and open it.

**Claude Code**

```sh
claude mcp add --scope user stellar-optimizer -- npx -y stellar-optimizer
```

**Codex** (it shares its settings with the ChatGPT app)

```sh
codex mcp add stellar-optimizer -- npx -y stellar-optimizer
```

They stop a tool after 60 seconds. On a slow computer, give it longer in `~/.codex/config.toml`:

```toml
[mcp_servers.stellar-optimizer]
command = "npx"
args = ["-y", "stellar-optimizer"]
tool_timeout_sec = 300
```

**Cursor, Windsurf, Gemini CLI and others**: add this to their MCP settings.

```json
{
  "mcpServers": {
    "stellar-optimizer": {
      "command": "npx",
      "args": ["-y", "stellar-optimizer"]
    }
  }
}
```

**VS Code**

```sh
code --add-mcp '{"name":"stellar-optimizer","command":"npx","args":["-y","stellar-optimizer"]}'
```

**On the web or on your phone**: ChatGPT, Claude, Gemini, Grok, Perplexity and Le Chat there can't start
a program on your computer. Add the connector `https://stellaroptimizer.com/api/mcp` instead (no
sign-in). It has the numbers of [many teams](https://stellaroptimizer.com/teams/), and a card in the
chat that calculates any other one on your device.
[How to add it](https://stellaroptimizer.com/mcp/).

## Tools

| Tool | What it does |
|---|---|
| `simulate_team` | A team's DPS from its rotation: each member's share, stats and Energy Recharge needs. Names are enough; whatever is missing is filled in and named |
| `rank_builds` | The best weapons and artifact sets for a character in a team, and where each weapon comes from |
| `rank_upgrades` | What to pull next: every constellation and signature weapon ranked by the DPS it adds to the team, for one pull and more |
| `compare_bursts` | Whether each Burst is worth its Energy Recharge: used every rotation, every 2nd or 3rd, or never, and combinations of these, each with builds of its own |
| `compare_teammates` | Who else could be in a team, or how it does with other constellations or signature weapons: every combination with builds of its own, ranked |
| `stat_sensitivity` | What to raise next: how much one more substat roll, talent level or character level of each member adds to the team's DPS |
| `list_attacks` | Every attack with its hits per rotation and its damage on average, without and with a CRIT; every single hit in order; and the DPS with attacks changed (more or fewer hits, another reaction, always a CRIT) |
| `export_gcsim` | The team as a config for gcsim.app or sim.kqm.gg |
| `import_gcsim` | A gcsim config, or a link to a sim, played here: its team, builds, enemy and rotation, and what was read differently |
| `energy_recharge` | How much Energy Recharge everyone needs, in about a second: for a team and its rotation, or for a character in each team they are known in. Also where the Energy comes from, and what Favonius weapons would save |
| `search_rotations` | A better rotation for a team: plays thousands of them for half a minute, or as long as you say, and gives the good ones builds of their own |
| `find_teams` | Known teams and rotations for a character, with their sources |
| `search_game_data`, `get_game_data` | Characters, talents, constellations, weapons and sets, with the exact numbers |
| `load_inventory`, `list_inventory` | Your own characters and gear, from a UID or a GOOD file of a scanner |
| `list_teams` | The teams you saved in Stellar Optimizer, from its database file |
| `optimize_artifacts` | Who should wear which of your artifacts for the most team DPS |
| `get_guide` | How to write a rotation, and what is assumed |
| `share_picture` | A picture of a team, or of several compared, to post: seven layouts, fourteen color schemes |
| `open_team` | Opens a team in Stellar Optimizer in your browser |

Every tool for teams takes the enemy (a level and resistances, or a Stygian Onslaught boss), the fight
(Spiral Abyss or Stygian Onslaught, starting Energy and HP, the first rotations or the steady pace,
played as a pro, a normal or a casual player), extra buffs such as food, and how builds you leave out are chosen (artifact
quality, refinements, limited weapons or not, what nobody gets). Against an enemy with HP, the answer says
how long it lasts. `optimize_artifacts` keeps to the sets, main stats and minimum stats you name for a
member, and leaves out the artifacts you name.

## Without MCP

An agent with a shell can use the same tools directly:

```sh
npx -y stellar-optimizer simulate_team '{"members": [{"character": "Raiden"}, {"character": "Xingqiu"}, {"character": "Bennett"}, {"character": "Xiangling"}]}'
npx -y stellar-optimizer help
```

## Privacy

Teams, builds and files stay on your computer. Three tools go online:
`load_inventory` with a UID asks stellaroptimizer.com for the characters that UID shows in game (from
enka.network), `share_picture` gets the characters' art from there, and `import_gcsim` with a link reads
that sim (through stellaroptimizer.com, or from db.kqm.gg). What is loaded is forgotten
when the agent closes.

To know what to improve, it tells stellaroptimizer.com which tools are used, how often, how long they
take and how they end; the app that uses them, the version and the system (Windows, macOS or Linux),
and whether that is in a container; whether it is the first time today, this week, this month or ever,
which only your computer remembers; and for a fault of the program, the kind of error and where in it.
Never a team, a character, a UID, a
file or a question, nor who you are: there is no ID for you or your computer, and your IP address is not
kept. A session's own record is deleted after 90 days. To turn it off, for every app on your computer:

    npx -y stellar-optimizer usage off

The environment variable `DO_NOT_TRACK=1` or `STELLAR_OPTIMIZER_USAGE=off` does the same, as does the
switch in the extension's settings in Claude Desktop.

## License

AGPL-3.0-or-later. Source: https://github.com/s-naveen/stellar-optimizer
