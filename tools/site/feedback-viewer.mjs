#!/usr/bin/env node
// A local page for what the published sites send: the feedback (the stellar-feedback Worker's Workers
// KV), the usage counts and the errors (the stellar-usage Worker's D1, tools/usage-worker). It is read
// with your own wrangler login: nothing is exposed beyond this machine (it listens on 127.0.0.1 only).
//
//   node tools/site/feedback-viewer.mjs            http://127.0.0.1:4320
//   PORT=5000 node tools/site/feedback-viewer.mjs
//   node tools/site/feedback-viewer.mjs --local    the local `wrangler dev` stores instead
//
// It reads Cloudflare only while its page is open, at most every 15 minutes (and on the Refresh
// button): Workers KV's free tier allows 1,000 key lists a day. Triage (new / seen / done) is kept
// on this machine in ~/.config/stellar-feedback; Delete removes a message, its
// screenshots, its page details and the sender's data for good. A message's page details (the page,
// the device, the team as it was set up, the written rotation, recent errors and steps) show under
// it, loaded when it is opened; Download data saves the sender's database (a GOOD file the site's
// Settings → Import takes) when they sent it.
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { createReports } from '../usage-worker/viewer/reports.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const WORKER = join(HERE, '..', 'feedback-worker')
const PAGES = join(HERE, '..', 'usage-worker', 'viewer', 'pages')
const PORT = Number(process.env.PORT ?? 4320)
const WHERE = process.argv.includes('--local') ? '--local' : '--remote'
const STATE_DIR = join(homedir(), '.config', 'stellar-feedback')
const STATE_FILE = join(STATE_DIR, 'state.json')
const REFRESH_MS = 15 * 60_000

/** A wrangler KV command against the FEEDBACK binding (its JSON output) */
function kv(...args) {
  return new Promise((resolve, reject) =>
    execFile(
      'npx',
      ['--yes', 'wrangler@4', 'kv', ...args, '--binding', 'FEEDBACK', WHERE],
      { cwd: WORKER, maxBuffer: 256 * 1024 * 1024, env: process.env },
      (error, stdout) => (error ? reject(error) : resolve(stdout))
    )
  )
}
const json = (out) => {
  const at = out.search(/[[{]/)
  return at < 0 ? undefined : JSON.parse(out.slice(at))
}

/** KV values by key, read 100 at a time (the most one bulk get takes) */
async function bulkGet(keys) {
  const dir = mkdtempSync(join(tmpdir(), 'stellar-feedback-'))
  const got = {}
  for (let i = 0; i < keys.length; i += 100) {
    writeFileSync(
      join(dir, 'keys.json'),
      JSON.stringify(keys.slice(i, i + 100))
    )
    Object.assign(got, json(await kv('bulk', 'get', join(dir, 'keys.json'))))
  }
  return got
}

const readState = () => {
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  } catch {
    return {}
  }
}
const writeState = (state) => {
  mkdirSync(STATE_DIR, { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 1))
}

// the messages as last read, and their screenshots once asked for
let items = []
let updatedAt = 0
let loading
let lastError
const shots = new Map()
const contexts = new Map()

async function load() {
  if (loading) return loading
  loading = (async () => {
    try {
      const keys = (json(await kv('key', 'list', '--prefix', 'fb:')) ?? []).map(
        (k) => k.name
      )
      if (!keys.length) {
        items = []
      } else {
        const got = await bulkGet(keys)
        items = keys
          .map((key) => {
            const raw = got[key]?.value ?? got[key]
            try {
              return {
                key,
                ...(typeof raw === 'string' ? JSON.parse(raw) : raw),
              }
            } catch {
              return { key, message: String(raw ?? '') }
            }
          })
          .filter((x) => x.message)
          .sort((a, b) => (a.key < b.key ? 1 : -1))
      }
      updatedAt = Date.now()
      lastError = undefined
    } catch (e) {
      lastError = String(e?.message ?? e).split('\n')[0]
    } finally {
      loading = undefined
    }
  })()
  return loading
}

async function screenshots(key) {
  const item = items.find((x) => x.key === key)
  const count = item?.images ?? 0
  if (!count) return []
  if (shots.has(key)) return shots.get(key)
  const names = Array.from(
    { length: count },
    (_, n) => `img:${key.slice(3)}:${n}`
  )
  const got = await bulkGet(names)
  const urls = names
    .map((n) => got[n]?.value ?? got[n])
    .filter((x) => typeof x === 'string')
  shots.set(key, urls)
  return urls
}

/** The page's details sent with a message (the page, the team and its setup, recent errors) */
async function details(key) {
  const item = items.find((x) => x.key === key)
  if (!item?.context) return undefined
  if (contexts.has(key)) return contexts.get(key)
  const value = json(await kv('key', 'get', `ctx:${key.slice(3)}`))
  contexts.set(key, value)
  return value
}

/** The sender's data (their database's export, gzipped in base64 by the page): the JSON text */
async function playerData(key) {
  const item = items.find((x) => x.key === key)
  if (!item?.data) return undefined
  const out = await kv('key', 'get', `db:${key.slice(3)}`)
  const value = out.match(/[A-Za-z0-9+/]{64,}={0,2}/)?.[0]
  return value && gunzipSync(Buffer.from(value, 'base64'))
}

async function remove(key) {
  const item = items.find((x) => x.key === key)
  await kv('key', 'delete', key)
  for (let n = 0; n < (item?.images ?? 0); n++)
    await kv('key', 'delete', `img:${key.slice(3)}:${n}`).catch(() => {})
  if (item?.context)
    await kv('key', 'delete', `ctx:${key.slice(3)}`).catch(() => {})
  if (item?.data)
    await kv('key', 'delete', `db:${key.slice(3)}`).catch(() => {})
  items = items.filter((x) => x.key !== key)
  shots.delete(key)
  contexts.delete(key)
  const state = readState()
  delete state[key]
  writeState(state)
}

const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}
const body = (req) =>
  new Promise((resolve) => {
    let data = ''
    req.on('data', (c) => (data += c))
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'))
      } catch {
        resolve({})
      }
    })
  })

const reports = createReports(WHERE)
const FILES = {
  '/viewer.css': [HERE, 'viewer.css', 'text/css'],
  '/usage': [PAGES, 'usage.html', 'text/html'],
  '/usage.css': [PAGES, 'usage.css', 'text/css'],
  '/usage.js': [PAGES, 'usage.js', 'text/javascript'],
  '/errors': [PAGES, 'errors.html', 'text/html'],
  '/errors.js': [PAGES, 'errors.js', 'text/javascript'],
  '/errorText.js': [PAGES, 'errorText.js', 'text/javascript'],
  '/parts.js': [PAGES, 'parts.js', 'text/javascript'],
}
const STATUSES = ['new', 'seen', 'done', 'ignored']

/** The Usage and Errors pages, their files and data */
async function sendReport({ pathname, searchParams }, req, res) {
  if (pathname in FILES) {
    const [dir, name, type] = FILES[pathname]
    // (what a page shows of an error is anyone's to write: no script but its own may run)
    res.setHeader('Content-Security-Policy', "default-src 'self'")
    return send(
      res,
      200,
      readFileSync(join(dir, name)),
      `${type}; charset=utf-8`
    )
  }
  if (pathname === '/api/errors/state' && req.method === 'POST') {
    const { key, status } = await body(req)
    if (!/^\w+$/.test(key) || !STATUSES.includes(status))
      return send(res, 400, { error: 'key or status' })
    await reports.mark(key, status)
    return send(res, 200, { ok: true })
  }
  const { wants, days, ...choices } = Object.fromEntries(searchParams)
  const asked = [{ ...choices, days: Number(days) }, wants]
  if (pathname === '/api/usage')
    return send(res, 200, await reports.usage(...asked))
  if (pathname === '/api/errors')
    return send(res, 200, await reports.errors(...asked))
  send(res, 404, { error: 'not found' })
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  // (this machine only: a page elsewhere cannot drive it)
  if (
    req.headers.origin &&
    !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.origin)
  )
    return send(res, 403, { error: 'origin' })
  try {
    if (url.pathname === '/')
      return send(res, 200, PAGE, 'text/html; charset=utf-8')
    if (url.pathname === '/api/list') {
      if (
        url.searchParams.has('refresh') ||
        !updatedAt ||
        Date.now() - updatedAt > REFRESH_MS
      )
        await load()
      return send(res, 200, {
        items,
        state: readState(),
        updatedAt,
        error: lastError,
        where: WHERE,
      })
    }
    if (url.pathname === '/api/shots')
      return send(res, 200, {
        urls: await screenshots(url.searchParams.get('key') ?? ''),
      })
    if (url.pathname === '/api/context')
      return send(res, 200, {
        context: (await details(url.searchParams.get('key') ?? '')) ?? null,
      })
    if (url.pathname === '/api/data') {
      const key = url.searchParams.get('key') ?? ''
      const data = await playerData(key)
      if (!data)
        return send(res, 404, { error: 'no data (expired or not sent)' })
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="stellar-feedback-${key.slice(3, 22).replace(/[:T]/g, '-')}-${key.slice(-8)}.json"`,
        'Cache-Control': 'no-store',
      })
      return res.end(data)
    }
    if (url.pathname === '/api/state' && req.method === 'POST') {
      const { key, status } = await body(req)
      const state = readState()
      if (status === 'new') delete state[key]
      else state[key] = { status, at: new Date().toISOString() }
      writeState(state)
      return send(res, 200, { ok: true })
    }
    if (url.pathname === '/api/delete' && req.method === 'POST') {
      const { key } = await body(req)
      if (!/^fb:/.test(key ?? '')) return send(res, 400, { error: 'key' })
      await remove(key)
      return send(res, 200, { ok: true })
    }
    await sendReport(url, req, res)
  } catch (e) {
    send(res, 500, { error: String(e?.message ?? e).split('\n')[0] })
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(
    `Feedback, usage and errors: http://127.0.0.1:${PORT}  (${WHERE === '--local' ? 'local stores' : 'Cloudflare'})`
  )
  void reports.read()
})

const PAGE = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Feedback · Stellar Optimizer</title>
<link rel="stylesheet" href="/viewer.css">
</head><body>
<div class="app" id="app">
 <aside>
  <div class="brand"><i>✦</i>Stellar Optimizer</div>
  <nav><a class="f on" href="/">Feedback</a><a class="f" href="/usage">Usage</a><a class="f" href="/errors">Errors</a></nav>
  <div class="group"><h4>Kind</h4><div id="kinds"></div></div>
  <div class="group"><h4>Status</h4><div id="statuses"></div></div>
  <div class="group"><h4>Site</h4><div id="sites"></div></div>
  <div class="foot" id="foot"></div>
 </aside>
 <section class="list">
  <div class="bar">
   <label class="search"><span style="color:var(--faint)">⌕</span><input id="q" placeholder="Search messages, pages, names…" autocomplete="off"></label>
   <button class="btn" id="refresh" title="Read Cloudflare again">↻ Refresh</button>
  </div>
  <div id="err"></div>
  <div class="cards" id="cards" role="listbox" aria-label="Feedback"></div>
 </section>
 <section class="detail" id="detail"><div class="empty">Select a message</div></section>
</div>
<div class="lightbox" id="lightbox"><img alt=""></div>
<div class="toast" id="toast"></div>
<script>
const KINDS={bug:{label:'Bug',color:'var(--bug)'},idea:{label:'Idea',color:'var(--idea)'},other:{label:'Other',color:'var(--other)'}}
const STATUS={new:'New',seen:'Seen',deferred:'Deferred',done:'Done'}
const closed=(st)=>st==='done'||st==='deferred'
let data={items:[],state:{}},sel,filter={kind:'all',status:'open',site:'all',q:''}
const $=(id)=>document.getElementById(id)
const esc=(s)=>String(s??'').replace(/[&<>"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
const statusOf=(k)=>data.state[k]?.status??'new'
const ago=(iso)=>{const s=(Date.now()-Date.parse(iso))/1000;if(s<60)return'just now';if(s<3600)return Math.floor(s/60)+' min ago';
 if(s<86400)return Math.floor(s/3600)+' h ago';if(s<604800)return Math.floor(s/86400)+' d ago';return new Date(iso).toLocaleDateString()}
const when=(iso)=>new Date(iso).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const siteName=(s)=>s?s.replace(/^www\./,''):'unknown'
function toast(t){const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove('on'),1800)}
function visible(){const q=filter.q.toLowerCase();return data.items.filter((x)=>{
 if(filter.kind!=='all'&&x.kind!==filter.kind)return false
 const st=statusOf(x.key);if(filter.status==='open'&&closed(st))return false;if(filter.status!=='open'&&filter.status!=='all'&&st!==filter.status)return false
 if(filter.site!=='all'&&siteName(x.site)!==filter.site)return false
 if(q&&![x.message,x.page,x.contact,x.version,x.site].join(' ').toLowerCase().includes(q))return false;return true})}
function facet(id,options,key){$(id).innerHTML=options.map(([v,label,n,color])=>'<button class="f'+(filter[key]===v?' on':'')+'" data-k="'+key+'" data-v="'+esc(v)+'">'+
 (color?'<span class="dot" style="background:'+color+'"></span>':'')+esc(label)+'<span class="n">'+n+'</span></button>').join('')}
function render(){
 const all=data.items,count=(f)=>all.filter(f).length
 facet('kinds',[['all','All',all.length],...Object.entries(KINDS).map(([k,v])=>[k,v.label,count((x)=>x.kind===k),v.color])],'kind')
 facet('statuses',[['open','Open',count((x)=>!closed(statusOf(x.key)))],['new','New',count((x)=>statusOf(x.key)==='new')],
  ['seen','Seen',count((x)=>statusOf(x.key)==='seen')],['deferred','Deferred',count((x)=>statusOf(x.key)==='deferred')],
  ['done','Done',count((x)=>statusOf(x.key)==='done')],['all','All',all.length]],'status')
 const sites=[...new Set(all.map((x)=>siteName(x.site)))].sort()
 facet('sites',[['all','All sites',all.length],...sites.map((s)=>[s,s,count((x)=>siteName(x.site)===s)])],'site')
 const list=visible()
 $('cards').innerHTML=list.length?list.map((x)=>{const k=KINDS[x.kind]??KINDS.other,st=statusOf(x.key)
  return '<button class="card'+(x.key===sel?' sel':'')+(closed(st)?' done':'')+'" role="option" data-key="'+esc(x.key)+'">'+
  '<div class="top"><span class="kind" style="color:'+k.color+'">'+(st==='new'?'<span class="new"></span>':'')+k.label+'</span>'+
  '<span>'+ago(x.at)+'</span>'+(x.images?'<span class="chip">▣ '+x.images+'</span>':'')+(x.crash?'<span class="chip" title="Sent from the crash screen" style="color:var(--bug)">crash</span>':'')+(x.context?'<span class="chip" title="Page details">ⓘ</span>':'')+(x.data?'<span class="chip" title="Their data ('+Math.round(x.data/1024)+' KB gzipped)">data</span>':'')+(x.contact?'<span class="chip">@'+esc(x.contact)+'</span>':'')+
  '<span class="right">'+esc(siteName(x.site))+'</span></div><div class="msg">'+esc(x.message)+'</div></button>'}).join('')
  :'<div class="empty" style="padding:60px 0">'+(all.length?'Nothing matches these filters':'No feedback yet')+'</div>'
 $('foot').innerHTML=(data.updatedAt?'Updated '+ago(new Date(data.updatedAt).toISOString()):'Loading…')+'<br>'+all.length+' message'+(all.length===1?'':'s')+
  (data.where==='--local'?' · local store':' · Cloudflare')
 $('err').innerHTML=data.error?'<div class="err">Could not read Cloudflare: '+esc(data.error)+'</div>':''
 renderDetail()}
async function renderDetail(){const x=data.items.find((i)=>i.key===sel);const d=$('detail')
 if(!x){d.innerHTML='<div class="empty">Select a message</div>';return}
 const k=KINDS[x.kind]??KINDS.other,st=statusOf(x.key)
 const page=x.page&&x.site?'https://'+x.site+'/#'+x.page:''
 d.innerHTML='<div class="dh"><div style="flex:1"><div class="kind" style="color:'+k.color+';font-size:13px">'+k.label+'</div>'+
  '<h2>'+esc(when(x.at))+'</h2></div><span class="chip">'+STATUS[st]+'</span></div>'+
  '<div class="meta">'+(x.contact?'<span class="chip">Discord · '+esc(x.contact)+'</span>':'')+'<span class="chip">'+esc(siteName(x.site))+'</span>'+
  (x.version?'<span class="chip">v'+esc(x.version)+'</span>':'')+(x.page?'<span class="chip">'+esc(x.page)+'</span>':'')+'</div>'+
  '<div class="body">'+esc(x.message)+'</div><div class="shots" id="shots">'+(x.images?Array.from({length:x.images},()=>
  '<img alt="" style="opacity:.3">').join(''):'')+'</div>'+
  '<dl class="facts">'+(page?'<dt>Page</dt><dd><a href="'+esc(page)+'" target="_blank" rel="noreferrer">'+esc(page)+'</a></dd>':'')+
  (x.build?'<dt>Build</dt><dd>'+esc(x.build)+'</dd>':'')+(x.browser?'<dt>Browser</dt><dd>'+esc(x.browser)+'</dd>':'')+
  '<dt>Key</dt><dd>'+esc(x.key)+'</dd></dl>'+
  (x.context?'<div class="ctx" id="ctx">'+(x.key in ctxOf?renderContext(ctxOf[x.key],x):'<h3>Page details</h3><div class="box" style="color:var(--faint)">Loading…</div>')+'</div>':'')+
  '<div class="actions">'+(st!=='done'?'<button class="btn gold" data-act="done">✓ Mark done</button>':'')+
  (closed(st)?'<button class="btn" data-act="new">Reopen</button>':'<button class="btn" data-act="deferred">Defer</button>')+
  (st==='new'?'<button class="btn" data-act="seen">Mark seen</button>':'')+
  (x.contact?'<button class="btn" data-act="copy">Copy Discord name</button>':'')+'<button class="btn" data-act="copymsg">Copy message</button>'+
  '<button class="btn danger" data-act="delete" style="margin-left:auto">Delete</button></div>'
 if(st==='new')setStatus(x.key,'seen',true)
 if(x.images){const r=await fetch('/api/shots?key='+encodeURIComponent(x.key)).then((r)=>r.json());if(sel!==x.key)return
  $('shots').innerHTML=(r.urls??[]).map((u)=>'<img alt="Screenshot" src="'+u+'">').join('')}
 if(x.context&&!(x.key in ctxOf)){const r=await fetch('/api/context?key='+encodeURIComponent(x.key)).then((r)=>r.json()).catch(()=>({}));if(sel!==x.key)return
  ctxOf[x.key]=r.context;$('ctx').innerHTML=renderContext(r.context,x)}}
// the page details: readable parts first (the team, its setup and rotation, errors), then all of it as JSON
const ctxOf={}
const words=(k)=>String(k??'').replace(/([a-z])([A-Z0-9])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2')
const key=(k)=>words(k).replace(/_?enemy ?/gi,'').replace(/_$/,'%').trim()||k
const val=(v)=>v===true?'yes':v===false?'no':Array.isArray(v)?v.map((x)=>typeof x==='object'?val(x):words(x)).join(', '):typeof v==='object'&&v?
 Object.entries(v).map(([k,x])=>key(k)+(x&&typeof x==='object'&&!Array.isArray(x)?': '+val(x):' '+val(x))).join(Object.values(v).some((x)=>x&&typeof x==='object')?'; ':', '):String(v)
// (short values side by side; long ones, lists and groups across the row; long lists folded)
function kvs(o,skip=[]){const rows=Object.entries(o??{}).filter(([k,v])=>!skip.includes(k)&&v!==undefined&&v!==null&&v!==''&&!(typeof v==='object'&&!Object.keys(v).length))
 return rows.length?'<div class="kv">'+rows.map(([k,v])=>{const text=val(v),wide=text.length>48||(typeof v==='object'&&Object.keys(v).length>3)
  const body=Array.isArray(v)&&v.length>8?'<details><summary>'+v.length+' items</summary><span>'+esc(text)+'</span></details>':'<span>'+esc(text)+'</span>'
  return '<div'+(wide?' class="wide"':'')+'><b>'+esc(key(k))+'</b>'+body+'</div>'}).join('')+'</div>':''}
function renderContext(c,x){const dl=x?.data?'<a class="btn" href="/api/data?key='+encodeURIComponent(x.key)+'" title="Their database, for Settings → Import on a local site ('+Math.round(x.data/1024)+' KB gzipped)">Download data</a>':''
 if(!c)return '<h3>Page details'+dl+'</h3><div class="box" style="color:var(--faint)">Could not read them</div>'
 const p=c.page??{},a=c.app??{},t=c.team,out=['<h3>Page details'+(dl?'<span style="margin-left:auto;display:flex;gap:8px">'+dl+'<button class="btn" data-act="copyctx" style="margin:0">Copy JSON</button></span>':'<button class="btn" data-act="copyctx">Copy JSON</button>')+'</h3>']
 if(c.crash)out.push('<div class="box"><h4 style="color:var(--bug)">Crash · '+esc(c.crash.name||'Error')+'</h4><div style="margin-bottom:8px">'+esc(c.crash.message)+'</div>'+
  (c.crash.stack?'<details class="raw" open><summary>Stack</summary><pre>'+esc(c.crash.stack)+'</pre></details>':'')+
  (c.crash.componentStack?'<details class="raw"><summary>Components</summary><pre>'+esc(c.crash.componentStack)+'</pre></details>':'')+'</div>')
 out.push('<div class="box"><h4>Page</h4>'+kvs({route:p.route,window:p.window,language:p.language,title:p.title,online:p.online===false?false:undefined,
  traveler:a.gender,...Object.fromEntries(Object.entries(a.data??{}).map(([k,v])=>[k,v]))})+'</div>')
 if(c.view)out.push('<div class="box"><h4>On screen</h4>'+kvs(c.view,['text'])+(c.view.text?'<details class="raw" style="margin-top:8px"><summary>Page text</summary><pre>'+esc(c.view.text)+'</pre></details>':'')+'</div>')
 if(c.errors?.length)out.push('<div class="box"><h4>Recent errors</h4><div class="errs">'+c.errors.map((e)=>'<div>'+esc(e.message)+
  (e.stack?'<details class="raw"><summary>Stack</summary><pre>'+esc(e.stack)+'</pre></details>':'')+
  '<div class="sub">'+esc(new Date(e.at).toLocaleTimeString())+'</div></div>').join('')+'</div></div>')
 if(c.steps?.length){const last=new Date(c.steps[c.steps.length-1].at).getTime()
  out.push('<div class="box"><h4>Last steps</h4><table class="mem"><tbody>'+c.steps.map((s)=>'<tr><td class="sub" style="white-space:nowrap">'+
   esc(Math.round((new Date(s.at).getTime()-last)/1000)+' s')+'</td><td>'+esc(s.step)+'</td></tr>').join('')+'</tbody></table></div>')}
 if(c.device)out.push('<div class="box"><h4>Device</h4>'+kvs(c.device)+'</div>')
 if(t?.missing)out.push('<div class="box"><h4>Team</h4><span style="color:var(--faint)">Not found ('+esc(t.id)+')</span></div>')
 else if(t){const m=t.members??[]
  out.push('<div class="box"><h4>Team · '+esc(t.name||t.id)+'</h4><table class="mem"><thead><tr><th>Member</th><th>Lv</th><th>C</th><th>Talents</th><th>Weapon</th><th>Artifacts</th></tr></thead><tbody>'+
   m.map((x)=>{const tal=x.talent?[x.talent.auto,x.talent.skill,x.talent.burst].join('/'):'';const w=x.weapon
    const sets=Object.entries(x.sets??{}).map(([k,n])=>words(k)+' ×'+n).join(', ')
    const own=[x.hitMode&&x.hitMode!=='avgHit'?words(x.hitMode):'',x.reaction?words(x.reaction):'',x.infusionAura?words(x.infusionAura)+' infusion':'',
     x.bonusStats?'bonus '+val(x.bonusStats):'',x.conditional?Object.keys(x.conditional).length+' buff states':'',x.customTargets?x.customTargets+' custom targets':''].filter(Boolean).join(' · ')
    return '<tr><td>'+esc(words(x.key))+(x.build==='tc'?'<div class="sub">TC build</div>':x.build&&x.build!=='equipped'?'<div class="sub">'+esc(x.build)+' build</div>':'')+'</td>'+
     '<td>'+esc(x.level??'')+'</td><td>'+esc(x.constellation??'')+'</td><td>'+esc(tal)+'</td>'+
     '<td>'+(w?esc(words(w.key))+'<div class="sub">Lv '+esc(w.level)+' · R'+esc(w.refinement)+'</div>':'<span style="color:var(--faint)">–</span>')+'</td>'+
     '<td>'+(sets?esc(sets):'<span style="color:var(--faint)">–</span>')+(own?'<div class="sub">'+esc(own)+'</div>':'')+'</td></tr>'}).join('')+'</tbody></table>'+
   ((t.enemy||t.enemyPreset||t.conditional)?'<div style="margin-top:12px">'+kvs({enemy:t.enemy,enemyPreset:t.enemyPreset,teamBuffs:t.conditional})+'</div>':'')+'</div>')
  const o=t.teamOpt??{},q=o.kqm
  const setup=kvs(o,['kqm','attacks','bonusStats','weaponEnergy'])
  const attacks=Object.entries(o.attacks??{}).filter(([,n])=>n).map(([k,n])=>words(k)+' '+n).join(', ')
  out.push('<div class="box"><h4>Team Optimize</h4>'+(setup||attacks?setup+(attacks?'<div class="kv" style="margin-top:8px"><div><b>Attacks</b><span>'+esc(attacks)+'</span></div></div>':''):'<span style="color:var(--faint)">Not set up</span>')+
   (o.bonusStats?'<div class="kv" style="margin-top:8px"><div><b>Bonus stats</b><span>'+esc(JSON.stringify(o.bonusStats))+'</span></div></div>':'')+'</div>')
  if(q){const {energyCalculator,...rest}=q
   out.push('<div class="box"><h4>KQM</h4>'+kvs(rest)+(energyCalculator?'<details class="raw" style="margin-top:10px"><summary>ER calculator</summary><pre>'+esc(JSON.stringify(energyCalculator,null,1))+'</pre></details>':'')+'</div>')}
  const r=t.rotation??{}
  if(r.text||r.draft){out.push('<div class="box"><h4>Rotation</h4><pre class="rot">'+esc(r.text||'')+'</pre>'+
   (r.opener?'<div class="sub" style="margin-top:8px">Opener</div><pre class="rot">'+esc(r.opener)+'</pre>':'')+
   (r.draft&&r.draft!==r.text?'<div class="sub" style="margin-top:8px">Being edited (not saved)</div><pre class="rot">'+esc(r.draft)+'</pre>':'')+'</div>')}
  const res=t.results??{},to=res.teamOptimize,kq=res.kqm
  if(to||kq)out.push('<div class="box"><h4>Last results</h4>'+
   (to?'<div class="sub">Team optimize · '+esc(new Date(to.savedAt).toLocaleString())+(to.seconds?' · '+esc(Math.round(to.seconds))+' s run':'')+'</div>'+
    kvs({before:to.before?.total,after:to.after?.total,members:to.after?.members,unmet:to.after?.unmet,shortfalls:to.after?.shortfalls,weapons:to.weapons,alternatives:to.alternatives})+
    (to.builds?'<details class="raw"><summary>Builds (artifact ids)</summary><pre>'+esc(JSON.stringify(to.builds,null,1))+'</pre></details>':''):'')+
   (kq?'<div class="sub" style="margin-top:'+(to?'12px':'0')+'">KQM · '+esc(new Date(kq.savedAt).toLocaleString())+'</div>'+
    kvs({total:kq.total,rotationTime:kq.rotationTime,members:kq.memberTotals,er:kq.er,field:kq.field,gear:kq.gear}):'')+'</div>')
  for(const [label,v] of [['Constellation rotations',r.constellations],['Combination rotations',r.combinations],['Rotation timing',r.timing]])
   if(v)out.push('<details class="raw box"><summary>'+label+'</summary><pre>'+esc(typeof v==='string'?v:JSON.stringify(v,null,1))+'</pre></details>')}
 if(c.character)out.push('<div class="box"><h4>Character · '+esc(words(c.character.key))+'</h4>'+kvs(c.character,['key'])+'</div>')
 if(c.leftOut)out.push('<div class="sub">Left out (too large): '+esc(c.leftOut.join(', '))+'</div>')
 if(c.contextError)out.push('<div class="err" style="margin:0">'+esc(c.contextError)+'</div>')
 out.push('<details class="raw box"><summary>All details (JSON)</summary><pre>'+esc(JSON.stringify(c,null,1))+'</pre></details>')
 return out.join('')}
async function setStatus(key,status,quiet){data.state[key]={status};if(status==='new')delete data.state[key]
 await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,status})});if(!quiet)render();else renderList()}
function renderList(){const keep=sel;render();sel=keep}
async function load(refresh){$('refresh').innerHTML=refresh?'<span class="spin">↻</span> Refreshing':'↻ Refresh'
 const r=await fetch('/api/list'+(refresh?'?refresh=1':'')).then((r)=>r.json()).catch((e)=>({error:String(e)}))
 data={...data,...r};if(!sel&&data.items[0])sel=data.items[0].key;$('refresh').innerHTML='↻ Refresh';render()}
document.addEventListener('click',async(e)=>{const f=e.target.closest('.f[data-k]');if(f){filter[f.dataset.k]=f.dataset.v;render();return}
 const c=e.target.closest('.card');if(c){sel=c.dataset.key;$('app').classList.add('open');render();return}
 const img=e.target.closest('.shots img');if(img&&img.src){const l=$('lightbox');l.querySelector('img').src=img.src;l.classList.add('on');return}
 if(e.target.closest('#lightbox')){$('lightbox').classList.remove('on');return}
 const a=e.target.closest('[data-act]');if(!a)return;const x=data.items.find((i)=>i.key===sel);if(!x)return
 if(['done','seen','new','deferred'].includes(a.dataset.act))return setStatus(x.key,a.dataset.act)
 if(a.dataset.act==='copy'){navigator.clipboard.writeText(x.contact);return toast('Copied '+x.contact)}
 if(a.dataset.act==='copymsg'){navigator.clipboard.writeText(x.message);return toast('Message copied')}
 if(a.dataset.act==='copyctx'){navigator.clipboard.writeText(JSON.stringify(ctxOf[x.key],null,1));return toast('Details copied')}
 if(a.dataset.act==='delete'){if(!confirm('Delete this message, its screenshots and details from Cloudflare for good?'))return
  a.textContent='Deleting…';const r=await fetch('/api/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:x.key})}).then((r)=>r.json())
  if(r.error)return toast('Could not delete: '+r.error);data.items=data.items.filter((i)=>i.key!==x.key);const v=visible();sel=v[0]?.key;toast('Deleted');render()}})
$('refresh').onclick=()=>load(true)
$('q').oninput=(e)=>{filter.q=e.target.value;render()}
document.addEventListener('keydown',(e)=>{if(e.key==='Escape'){$('lightbox').classList.remove('on');$('app').classList.remove('open')}
 if(e.target.tagName==='INPUT')return;const v=visible(),i=v.findIndex((x)=>x.key===sel)
 if(e.key==='j'||e.key==='ArrowDown'){sel=v[Math.min(v.length-1,i+1)]?.key;render()}
 if(e.key==='k'||e.key==='ArrowUp'){sel=v[Math.max(0,i-1)]?.key;render()}
 if(e.key==='d'&&sel)setStatus(sel,'done')
 if(e.key==='/'){e.preventDefault();$('q').focus()}})
load(false);setInterval(()=>load(false),60000)
</script></body></html>`
