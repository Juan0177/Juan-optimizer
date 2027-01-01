import {
  deleteMessage,
  detailsOf,
  feedback,
  game,
  markMessage,
} from './data.js'
import { reportOf, reportText } from './details.js'
import { inbox, marked } from './inbox.js'
import {
  art,
  button,
  chip,
  clockOf,
  confirmed,
  copied,
  dateOf,
  el,
  fill,
  icon,
  lightbox,
  nothing,
  segmented,
  select,
  timeAgo,
  toast,
} from './parts.js'

const KINDS = { bug: 'Bug', idea: 'Idea', other: 'Other' }
const SAYS = {
  done: 'Marked as done',
  deferred: 'Deferred',
  notbug: 'Marked as not a bug',
  seen: 'Open again',
  new: 'Marked as new',
}
export const isOpenMessage = ({ status }) => ['new', 'seen'].includes(status)
const siteName = (site) => (/^gi-beta/.test(site) ? 'Beta' : 'Released')

const kindTile = (kind, size = 16) =>
  el(
    'span.tile-icon',
    { class: `kind-${kind}`, title: KINDS[kind] },
    icon(kind, size)
  )

/** Small pictures of a team, in its order */
const portraits = (members, facts, size = 26) =>
  members?.length > 0 &&
  el(
    'span.portraits',
    {},
    members.map((key) =>
      art('character', key, { ...facts?.characters[key], size })
    )
  )

/** What came with a message, as small signs */
const extras = ({ images, data, crash, contact }) => [
  images > 0 && chip(images, { icon: 'image', title: 'Screenshots' }),
  data > 0 && chip('', { icon: 'data', title: 'With their data' }),
  crash && chip('Crash', { icon: 'crash', look: 'bad' }),
  contact && chip(contact, { icon: 'person', title: 'Asked to hear back' }),
]

/** A message in a list: where it is from, its text and what came with it */
export const messageRow = (item, facts, find = '') => [
  kindTile(item.kind),
  el(
    'div.row-main',
    {},
    el(
      'div.row-top',
      {},
      el('b', {}, item.pageName ?? 'Unknown page'),
      siteName(item.site) === 'Beta' && el('span', {}, 'Beta'),
      timeAgo(item.at)
    ),
    el('p', {}, marked(item.message, find)),
    el('div.row-foot', {}, portraits(item.about?.members, facts), extras(item))
  ),
]

const DAY = 86_400_000
function whenOf({ at }) {
  const midnight = new Date().setHours(0, 0, 0, 0)
  const days = Math.ceil((midnight - new Date(at)) / DAY)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return 'This week'
  return new Date(at).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
  })
}

function pictures({ key, images = 0 }) {
  const addresses = Array.from(
    { length: images },
    (_, n) => `/picture?${new URLSearchParams({ key, n })}`
  )
  return (
    images > 0 &&
    el(
      'div.pictures',
      {},
      addresses.map((src, i) =>
        el(
          'button',
          {
            ...{ type: 'button', title: 'Show it in full size' },
            onclick: () => lightbox(addresses, i),
          },
          el('img', { src, alt: `Screenshot ${i + 1}` })
        )
      )
    )
  )
}

const NOTHING = {
  open: [
    'done',
    'Nothing open',
    'Every message is done, deferred or not a bug.',
  ],
  deferred: ['defer', 'Nothing deferred'],
  notbug: ['checked', 'None here', 'Reports checked and found to be no bug.'],
}

export function openFeedback(root) {
  let facts
  const page = {
    title: 'Feedback',
    icon: 'feedback',
    searchHint: 'Text, name, character, id',
    pickHint: 'Pick a message to read it',
    defaults: { show: 'open', find: '', kind: 'all', site: 'all', id: '' },
    tabs: [
      ['open', 'Open', isOpenMessage],
      ['deferred', 'Deferred', ({ status }) => status === 'deferred'],
      ['notbug', 'Not a bug', ({ status }) => status === 'notbug'],
      ['done', 'Done', ({ status }) => status === 'done'],
      ['all', 'All', () => true],
    ],
    filters: (items, { kind, site }, choose) => [
      segmented(
        'Kind',
        [
          ['all', 'All'],
          ...Object.entries(KINDS).map(([value, text]) => [
            ...[value, text, undefined, value],
          ]),
        ],
        kind,
        (kind) => choose({ kind }),
        'segmented kinds'
      ),
      select(
        'Site',
        [
          ['all', 'Both sites'],
          ...[...new Set(items.map((x) => x.site))].sort().map((x) => [x, x]),
        ],
        site,
        (site) => choose({ site })
      ),
    ],
    matches: (item, { kind, site }) =>
      (kind === 'all' || item.kind === kind) &&
      (site === 'all' || item.site === site),
    textOf: (item) =>
      [
        ...[item.message, item.id, item.contact, item.pageName, item.version],
        ...[item.browser, item.system, item.about?.team],
        ...(item.about?.members ?? []).map(
          (key) => facts?.characters[key]?.name ?? key
        ),
      ].join(' '),
    idOf: ({ id }) => id,
    sorted: (items, { show }, wasNew) =>
      show === 'open'
        ? items.toSorted((a, b) => wasNew.has(b.key) - wasNew.has(a.key))
        : items,
    groupOf: (item, { show }, wasNew) => {
      if (show !== 'open') return whenOf(item)
      return wasNew.has(item.key) ? 'New' : 'Still open'
    },
    row: (item, { find }) => messageRow(item, facts, find),
    head: (item) =>
      el(
        'div.pane-title',
        {},
        kindTile(item.kind, 20),
        el(
          'div',
          {},
          el(
            'h2',
            {},
            `${KINDS[item.kind]} · ${item.pageName ?? 'Unknown page'}`
          ),
          el(
            'p',
            {},
            `${dateOf(item.at)}, ${clockOf(item.at)}`,
            el(
              'button.id',
              {
                ...{ type: 'button', title: 'Copy its id' },
                onclick: () => copied(item.id, 'Id copied'),
              },
              item.id
            ),
            item.status === 'done' &&
              chip('Done', { icon: 'done', look: 'good' }),
            item.status === 'deferred' &&
              chip('Deferred', { icon: 'defer', look: 'warn' }),
            item.status === 'notbug' && chip('Not a bug', { icon: 'checked' })
          )
        )
      ),
    body: (item) => {
      const report = el('div.report', {}, el('div.wait', {}, 'Reading…'))
      void Promise.all([item.context && detailsOf(item.key), game])
        .then(([details, game]) =>
          fill(report, reportOf(item, details || undefined, game))
        )
        .catch((e) =>
          fill(report, nothing('load', 'Could not read the details', e.message))
        )
      return [
        el('p.message', {}, item.message),
        item.contact &&
          button(
            {
              ...{ icon: 'person', text: item.contact, look: 'contact' },
              title: 'They asked to hear back: copy the name',
            },
            () => copied(item.contact, 'Name copied')
          ),
        pictures(item),
        report,
      ]
    },
    actions: (item, at) =>
      [
        isOpenMessage(item) || item.status === 'deferred'
          ? {
              ...{ text: 'Done', icon: 'check', keys: 'D', look: 'main' },
              status: 'done',
            }
          : { text: 'Open again', icon: 'reopen', keys: 'O', status: 'seen' },
        item.status === 'deferred'
          ? { text: 'Open again', icon: 'reopen', keys: 'O', status: 'seen' }
          : isOpenMessage(item) && {
              ...{ text: 'Defer', icon: 'defer', keys: 'F' },
              status: 'deferred',
            },
        (isOpenMessage(item) || item.status === 'deferred') &&
          item.kind !== 'idea' && {
            ...{ text: 'Not a bug', icon: 'checked', keys: 'N' },
            title: 'Checked, and it works as it should',
            status: 'notbug',
          },
        {
          ...{ text: 'Copy', icon: 'copy', keys: 'C' },
          title: 'Copy the message and where it is from, to paste it in a chat',
          run: () => copied(reportText(item, facts), 'Message copied'),
        },
        {
          ...{ icon: 'delete', look: 'quiet', title: 'Delete it for good' },
          run: async (leave) => {
            const isSure = await confirmed({
              title: 'Delete this message?',
              text: `“${item.message.slice(0, 140)}${item.message.length > 140 ? '…' : ''}” goes for good, with its screenshots, page details and the sender’s data. Mark it as done to keep it.`,
              action: 'Delete for good',
            })
            if (!isSure) return
            try {
              await deleteMessage(item.key)
              leave(at)
              toast('Deleted')
            } catch (e) {
              toast(`Could not delete it: ${e.message}`)
            }
          },
        },
      ].filter(Boolean),
    mark: (item, status) => markMessage(item.key, status),
    told: (_, status, undo) => toast(SAYS[status], undo),
    nothing: ({ show, find, kind, site }) =>
      find || kind !== 'all' || site !== 'all'
        ? nothing('search', 'Nothing found', 'Try fewer words or another tab.')
        : nothing(...(NOTHING[show] ?? ['feedback', 'No messages yet'])),
  }
  const its = inbox(root, page)
  let ends = () => {}
  let isClosed = false
  void game.then((found) => {
    facts = found
    if (!isClosed) ends = feedback.follow(({ items }) => its.show(items))
  })
  return () => {
    isClosed = true
    ends()
    its.close()
  }
}
