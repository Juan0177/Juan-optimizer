#!/usr/bin/env python3
"""
JuanLab: posts the site's new changelog entries (the English ones in the localization's juanlab.json, the
same the home page shows) to Discord's #changelog. Run by .github/workflows/juanlab-changelog.yml.

The entries posted are those in --after that --before did not have (same date and title), oldest first;
with --latest, only the newest entry (to send it again by hand).

Posted by the JuanLab bot (DISCORD_BOT_TOKEN secret, CHANGELOG_CHANNEL_ID repository variable: the same bot as
the sync decisions), else by a webhook (DISCORD_WEBHOOK); with neither nothing is posted.
"""
import argparse
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

FILE = 'libs/gi/localization/assets/locales/en/juanlab.json'
SITE_URL = 'https://juan0177.github.io/Juan-optimizer/'
COLOR = 0x9BEF4D  # the green of JuanLab's #changelog posts
TITLE_MAX = 256
DESCRIPTION_MAX = 4000  # Discord allows 4096 in an embed's description
MAX_POSTS = 5  # per run, so a big merge does not flood the channel
KINDS = ('new', 'improved', 'fixed', 'juanlab')


def changelog(ref: str) -> dict | None:
    """The `changelog` block of juanlab.json at `ref` (None when the commit or the file is not there)."""
    if not ref or set(ref) == {'0'}:
        return None
    result = subprocess.run(['git', 'show', f'{ref}:{FILE}'], capture_output=True, text=True)
    if result.returncode != 0:
        return None
    return json.loads(result.stdout).get('changelog')


def key(entry: dict) -> tuple[str, str]:
    return entry.get('date', ''), entry.get('title', '')


def embed(entry: dict, labels: dict) -> dict:
    name = entry.get('title', '')
    # (as in the channel: "Juan-optimizer · update to Stellar Optimizer 1.76.0", other titles as written)
    if name.startswith('Update to '):
        name = 'u' + name[1:]
    title = f'Juan-optimizer · {name}'
    if len(title) > TITLE_MAX:
        title = title[: TITLE_MAX - 1] + '…'
    lines = [entry['summary']] if entry.get('summary') else []
    sections = sorted(
        (s for s in entry.get('sections', []) if s.get('items')),
        key=lambda s: KINDS.index(s['kind']) if s.get('kind') in KINDS else len(KINDS),
    )
    left = 0
    for section in sections:
        head = [''] + [f"**{labels.get(section.get('kind'), section.get('kind', ''))}**"]
        if len('\n'.join(lines + head)) > DESCRIPTION_MAX - 40:
            left += len(section['items'])
            continue
        lines += head
        for item in section['items']:
            line = f'• {item}'
            if len('\n'.join(lines + [line])) > DESCRIPTION_MAX - 40:
                left += 1
                continue
            lines.append(line)
    if left:
        lines += ['', f'… and {left} more on the site']
    return {
        'title': title,
        'url': SITE_URL,
        'description': '\n'.join(lines),
        'color': COLOR,
    }


def post(target: tuple[str, str], payload: dict) -> None:
    """`target`: ('bot', '<token>|<channel id>') or ('webhook', '<url>')."""
    kind, value = target
    headers = {'Content-Type': 'application/json', 'User-Agent': 'DiscordBot (https://github.com/Juan0177/Juan-optimizer, 1.0)'}
    if kind == 'bot':
        token, channel = value.split('|', 1)
        url = f'https://discord.com/api/v10/channels/{channel}/messages'
        headers['Authorization'] = f'Bot {token}'
    else:
        url = value + '?wait=true'
    request = urllib.request.Request(url, data=json.dumps(payload).encode(), method='POST', headers=headers)
    with urllib.request.urlopen(request, timeout=30) as response:
        response.read()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--before', default='', help='the commit before the push')
    parser.add_argument('--after', default='HEAD', help='the commit after the push')
    parser.add_argument('--latest', action='store_true', help='post only the newest entry, new or not')
    parser.add_argument('--dry-run', action='store_true', help='print the messages instead of posting them')
    args = parser.parse_args()

    after = changelog(args.after)
    if not after or not after.get('entries'):
        print('No changelog in juanlab.json.')
        return 0
    entries = after['entries']  # newest first
    if args.latest:
        new = entries[:1]
    else:
        before = changelog(args.before)
        if before is None:
            # (a new branch, a force push or a commit not fetched: nothing to compare with, nothing posted)
            print('No previous changelog to compare with: nothing posted (run by hand to send the newest entry).')
            return 0
        seen = {key(e) for e in before.get('entries', [])}
        new = [e for e in entries if key(e) not in seen]
    if not new:
        print('No new changelog entries.')
        return 0
    if len(new) > MAX_POSTS:
        print(f'::warning::{len(new)} new entries: only the newest {MAX_POSTS} are posted.')
        new = new[:MAX_POSTS]
    labels = after.get('kind', {})
    payloads = [
        {'allowed_mentions': {'parse': []}, 'embeds': [embed(e, labels)]}
        for e in reversed(new)  # oldest first, so the channel reads in order
    ]
    if args.dry_run:
        for payload in payloads:
            print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0
    token = os.environ.get('DISCORD_BOT_TOKEN', '').strip()
    channel = os.environ.get('CHANGELOG_CHANNEL_ID', '').strip()
    webhook = os.environ.get('DISCORD_WEBHOOK', '').strip()
    if token and channel:
        target = ('bot', f'{token}|{channel}')
    elif webhook:
        target = ('webhook', webhook)
    else:
        print('::warning::The CHANGELOG_CHANNEL_ID variable (with the DISCORD_BOT_TOKEN secret) or the '
              'CHANGELOG_DISCORD_WEBHOOK secret is missing: no changelog sent.')
        return 0
    for payload in payloads:
        try:
            post(target, payload)
        except urllib.error.HTTPError as error:
            print(f'::error::Discord refused the changelog ({error.code}): {error.read().decode(errors="replace")[:300]}')
            return 1
        except urllib.error.URLError as error:
            print(f'::error::Discord could not be reached: {error.reason}')
            return 1
        print(f"Posted: {payload['embeds'][0]['title']}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
