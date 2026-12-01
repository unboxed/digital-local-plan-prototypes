//
// Screenshots of each prototype for the Insights section (/insights/:slug).
//
// Opens every prototype's route (its prototypeUrl, from app/data/insights.js) in headless
// Google Chrome, in a fresh session, hides people's names (see FIRST_NAMES) and saves the top
// of the page to app/assets/images/insights/prototypes/<slug>.jpg. Re-run it whenever the
// prototypes change, and check the results: no personal names may appear in Insights.
//
//   1. Start the prototype locally:  npm run dev
//   2. In another terminal:          node scripts/capture-prototype-screenshots.js
//
// Options: --base=http://localhost:3000 (where the prototype is running), --only=ev-01,pol-04
// (just those prototypes) and --chrome=/path/to/chrome.
//
// No dependencies: it drives Chrome through its remote debugging protocol, using Node's own
// fetch and WebSocket (Node 22 or later). Not part of the site: nothing here runs on Render.
//

const { spawn } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const INSIGHTS = require('../app/data/insights.js')

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const [key, ...value] = arg.replace(/^--/, '').split('=')
  return [key, value.join('=')]
}))
const BASE = (args.base || 'http://localhost:3000').replace(/\/$/, '')
const ONLY = args.only ? args.only.split(',') : null
const CHROME = args.chrome || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT_DIR = path.join(__dirname, '..', 'app', 'assets', 'images', 'insights', 'prototypes')
const PORT = 9333
const VIEWPORT = { width: 1280, height: 800 }
// After the page has loaded: time for its JavaScript, fonts and map tiles to settle.
const SETTLE_MS = 2500

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

// Insights must show no personal names, and the prototypes use invented people (and one real
// public figure as a placeholder user). Before each screenshot, any "Firstname Surname" whose
// first name is in this list is replaced on the page with "[name]", as the insights register
// does. It covers every first name the prototype data uses, plus common ones; add to it if a
// screenshot shows a name it misses (the script lists any it replaced). Names after a title
// ("Inspector A. Rahman") are replaced whatever the first name.
const FIRST_NAMES = `Aaron Abby Adam Adrian Aisha Alan Alex Alice Alison Amanda Amber Amy Andrew Angela Anna
  Anne Anthony Ben Beth Bill Bob Brian Carl Caroline Catherine Charlie Charlotte Chloe Chris Claire
  Clare Colin Craig Dan Daniel Danny Dave David Dean Debbie Diane Ed Edward Elena Ellie Emily Emma
  Eric Fiona Frank Gary Garima George Grace Graham Hannah Harry Helen Ian Jack James Jane Jason Jen
  Jenny Jess Jessica Jo Joe John Jomo Jon Jonathan Josh Julia Julie Karen Kate Katie Kevin Kim Laura
  Lauren Leila Liam Lisa Liz Louise Lucy Luke Marcus Maria Mark Martin Mary Matt Matthew Michael
  Michelle Mike Mohammed Natalie Neil Nick Nicola Nikki Oliver Olivia Owen Paul Pauline Peter Phil
  Priya Rachel Rebecca Richard Rob Robert Ryan Sam Sarah Scott Shelly Simon Sophie Stephen Steve Sue
  Susan Tom Tony Will William Zoe`.split(/\s+/)

// Runs in the page: returns the names it replaced.
function hideNamesInPage (firstNames) {
  const pattern = new RegExp('\\b(' + firstNames.join('|') + ')( [A-Z]\\.)? [A-Z][a-z\'’-]+\\b', 'g')
  // "Inspector A. Rahman", "Cllr J. Smith": a title, an initial and a surname. The title stays.
  const titled = /\b(Inspector|Councillor|Cllr|Mr|Mrs|Ms|Miss|Dr|Professor|Prof)\.? ([A-Z]\. ?)+[A-Z][a-z'’-]+\b/g
  const replaced = []
  const swap = text => text
    .replace(pattern, name => { replaced.push(name); return '[name]' })
    .replace(titled, (name, title) => { replaced.push(name); return title + ' [name]' })
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const text = swap(node.nodeValue)
    if (text !== node.nodeValue) node.nodeValue = text
  }
  document.querySelectorAll('input, textarea').forEach(field => { field.value = swap(field.value) })
  return [...new Set(replaced)]
}

async function devtoolsTarget () {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = targets.find(target => target.type === 'page')
      if (page) return page
    } catch (error) { /* Chrome is still starting */ }
    await wait(200)
  }
  throw new Error('Chrome did not start. Is it installed? Pass --chrome=/path/to/chrome.')
}

// A minimal client: send a command and await its result, or await the next named event.
function connect (url) {
  const socket = new WebSocket(url)
  let nextId = 0
  const pending = new Map()
  const waiters = []
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data)
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id)
      pending.delete(message.id)
      message.error ? reject(new Error(message.error.message)) : resolve(message.result)
    } else if (message.method) {
      waiters.filter(waiter => waiter.method === message.method).forEach(waiter => {
        waiters.splice(waiters.indexOf(waiter), 1)
        waiter.resolve(message.params)
      })
    }
  })
  return new Promise((resolve, reject) => {
    socket.addEventListener('error', reject)
    socket.addEventListener('open', () => resolve({
      send: (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++nextId
        pending.set(id, { resolve, reject })
        socket.send(JSON.stringify({ id, method, params }))
      }),
      next: method => new Promise(resolve => waiters.push({ method, resolve })),
      close: () => socket.close()
    }))
  })
}

async function main () {
  const prototypes = INSIGHTS.getPrototypes()
    .filter(prototype => prototype.prototypeUrl && (!ONLY || ONLY.includes(prototype.slug)))
  if (!prototypes.length) throw new Error('No prototypes to capture.')
  try {
    await fetch(BASE)
  } catch (error) {
    throw new Error(`Nothing is running at ${BASE}. Start the prototype with npm run dev first.`)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'dlp-screenshots-'))
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`, 'about:blank'
  ], { stdio: 'ignore' })

  let client
  try {
    client = await connect((await devtoolsTarget()).webSocketDebuggerUrl)
    await client.send('Page.enable')
    await client.send('Runtime.enable')
    await client.send('Network.enable')
    await client.send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, deviceScaleFactor: 1, mobile: false })

    for (const prototype of prototypes) {
      // A fresh session for each, so every prototype starts from its own starting state.
      await client.send('Network.clearBrowserCookies')
      const loaded = client.next('Page.loadEventFired')
      await client.send('Page.navigate', { url: BASE + prototype.prototypeUrl })
      await Promise.race([loaded, wait(15000)])
      await wait(SETTLE_MS)
      const hidden = await client.send('Runtime.evaluate', {
        expression: `(${hideNamesInPage.toString()})(${JSON.stringify(FIRST_NAMES)})`,
        returnByValue: true
      })
      const names = (hidden.result && hidden.result.value) || []
      const { data } = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })
      const file = path.join(OUT_DIR, prototype.slug + '.jpg')
      fs.writeFileSync(file, Buffer.from(data, 'base64'))
      console.log(`${prototype.id.padEnd(7)} ${prototype.prototypeUrl} -> ${path.relative(process.cwd(), file)}` +
        (names.length ? `  (names hidden: ${names.length})` : ''))
    }
  } finally {
    if (client) client.close()
    chrome.kill()
    await wait(300)
    fs.rmSync(profile, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error.message)
  process.exit(1)
})
