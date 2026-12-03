//
// The Insights section (/insights): what we learned about each prototype from testing.
//
// insights-data.json is the prototype insights register, exported as JSON. It is read-only
// source data, regenerated from the register, so don't edit it by hand: the only hand edit is
// each prototype's prototypeUrl. Nothing from it is copied into templates; every count,
// grouping and filter option below is worked out from it when a page asks.
//
// The register is internal research. It must never carry personal names: the export replaces
// them with "[name]", and nothing here adds any.
//

const fs = require('fs')
const path = require('path')
const DATA = require('./insights-data.json')

const META = DATA.meta

// Each prototype's route in this site, used only when the data has no prototypeUrl. The routes
// are also written into insights-data.json, but that file is regenerated from the register,
// which has no URL column: this keeps the "View the prototype" buttons working when it is.
const PROTOTYPE_ROUTES = {
  'EV-01': '/plan/sources/commissioned',
  'EV-02': '/plan/sources/viewing-structuring',
  'EV-03': '/plan/sources/document-tagging',
  'EV-04': '/plan/sources/library',
  'EV-05': '/plan/sources/gis-layers',
  'PM-01': '/plan/manage/getting-ready',
  'PM-02': '/plan/manage/getting-ready/create-timetable',
  'PM-03': '/plan/manage/getting-ready/overview',
  'POL-01': '/plan/make/policy-writing/policy-summary',
  'POL-02': '/plan/make/policy-writing/prefilled/starting-points/adopted-plan-chapters',
  'POL-03': '/plan/make/policy-drafting',
  'POL-04': '/plan/manage/versions',
  'CON-01': '/plan/consultation/managing-responses',
  'EXM-01': '/plan/view/examination',
  'EXM-02': '/plan/view/gateway-2-progress-check',
  'EXM-03': '/plan/consultation/managing-responses/inspector',
  'EXM-04': '/plan/make/mods',
  'PUB-01': '/plan/view'
}

// Screenshots of Miro frames, where we have one: app/assets/images/insights/miro/<prototype
// slug>-<frame date>.jpg, served by the kit at /public/images/insights/miro/. They are copies of
// the board with every personal name blacked out, at a size where the smallest sticky-note text
// can't be read. Never add an original export: the boards show participants' names.
const MIRO_IMAGES_DIR = path.join(__dirname, '..', 'assets', 'images', 'insights', 'miro')

// A screenshot of each prototype's first page, made by scripts/capture-prototype-screenshots.js
// (which hides people's names), at app/assets/images/insights/prototypes/<slug>.jpg.
const PROTOTYPE_IMAGES_DIR = path.join(__dirname, '..', 'assets', 'images', 'insights', 'prototypes')

function prototypeImage (prototype) {
  const file = prototype.slug + '.jpg'
  return fs.existsSync(path.join(PROTOTYPE_IMAGES_DIR, file)) ? '/public/images/insights/prototypes/' + file : null
}

function miroImage (prototype, frame) {
  const file = prototype.slug + '-' + frame.date + '.jpg'
  return fs.existsSync(path.join(MIRO_IMAGES_DIR, file)) ? '/public/images/insights/miro/' + file : null
}

// The Miro frames for a prototype, newest first, each with its screenshot (`image`) or null.
// For now they come from the register, but the pages only ever read frames through this
// function, so it can later be swapped for the Miro API (frame thumbnails, sticky notes pulled
// straight from the board) without touching the templates. Keep it the one place that knows
// where frames come from.
function getMiroFrames (prototypeId) {
  const prototype = DATA.prototypes.find(item => item.id === prototypeId)
  const frames = (prototype && prototype.miroFrames) || []
  return frames
    .map(frame => Object.assign({}, frame, { image: miroImage(prototype, frame) }))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']

// "2026-09-01" as "1 September 2026"; anything else as it is.
function formatDate (iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!match) return iso || ''
  return Number(match[3]) + ' ' + MONTHS[Number(match[2]) - 1] + ' ' + match[1]
}

function insightsFor (prototypeId) {
  return DATA.insights.filter(insight => insight.prototypeId === prototypeId)
}

// A count for every value in `order` (zero where there are none), in that order.
function countBy (insights, field, order) {
  return order.map(value => ({ value, count: insights.filter(insight => insight[field] === value).length }))
}

// The prototype as the pages use it: the data's own fields, plus its route, its insights and
// counts. `summary` and the lists are always present, empty when the data has none.
function prototypeView (prototype) {
  const insights = insightsFor(prototype.id)
  const frames = getMiroFrames(prototype.id)
  const summary = prototype.summary || {}
  return Object.assign({}, prototype, {
    href: '/insights/' + prototype.slug,
    allHref: '/insights/' + prototype.slug + '/all',
    prototypeUrl: prototype.prototypeUrl || PROTOTYPE_ROUTES[prototype.id] || null,
    screenshot: prototypeImage(prototype),
    valuePropositionAssumptions: prototype.valuePropositionAssumptions || [],
    summary: {
      note: summary.note || null,
      workingWell: summary.workingWell || [],
      toImprove: summary.toImprove || [],
      status: summary.status || null
    },
    miroFrames: frames.map(frame => Object.assign({}, frame, { dateText: formatDate(frame.date) })),
    latestMiroDate: frames.length ? formatDate(frames[0].date) : null,
    insightCount: insights.length,
    typeCounts: countBy(insights, 'type', META.types)
  })
}

function getPrototypes () {
  return DATA.prototypes.map(prototypeView)
}

function getPrototype (slug) {
  const prototype = DATA.prototypes.find(item => item.slug === slug)
  return prototype ? prototypeView(prototype) : null
}

// The index: the themes in meta order, each with its prototypes in data order.
function getThemes () {
  const prototypes = getPrototypes()
  return META.themes.map(theme => ({
    title: theme,
    prototypes: prototypes.filter(prototype => prototype.theme === theme)
  }))
}

function getTotals () {
  return {
    total: DATA.insights.length,
    prototypes: DATA.prototypes.length,
    byType: countBy(DATA.insights, 'type', META.types),
    bySource: countBy(DATA.insights, 'source', META.sources)
  }
}

// The raw insights page: a prototype's insights narrowed by the filters, grouped by type in
// meta order. Each filter's options are the values its insights actually have (types and
// sources in meta order, roles and screens alphabetically), each with its count, so no option
// ever returns nothing. A filter value that isn't one of the options is ignored.
const FILTERS = [
  { key: 'type', field: 'type', label: 'Type', all: 'All types' },
  { key: 'source', field: 'source', label: 'Source', all: 'All sources' },
  { key: 'role', field: 'participantRole', label: 'Participant role', all: 'All roles' },
  { key: 'screen', field: 'screen', label: 'Screen', all: 'All screens' }
]

function filterOptions (insights, filter) {
  const values = [...new Set(insights.map(insight => insight[filter.field]).filter(Boolean))]
  const order = filter.key === 'type' ? META.types : filter.key === 'source' ? META.sources : null
  if (order) values.sort((a, b) => order.indexOf(a) - order.indexOf(b))
  else values.sort((a, b) => a.localeCompare(b))
  return values.map(value => ({ value, count: insights.filter(insight => insight[filter.field] === value).length }))
}

function getFilteredInsights (prototypeId, query) {
  const insights = insightsFor(prototypeId)
  const filters = FILTERS.map(filter => {
    const options = filterOptions(insights, filter)
    const wanted = typeof query[filter.key] === 'string' ? query[filter.key] : ''
    const selected = options.some(option => option.value === wanted) ? wanted : ''
    return Object.assign({}, filter, { options, selected })
  })
  const active = filters.filter(filter => filter.selected)
  const results = insights.filter(insight => active.every(filter => insight[filter.field] === filter.selected))
  return {
    total: insights.length,
    filters,
    active,
    resultCount: results.length,
    groups: META.types
      .map(type => ({ type, insights: results.filter(insight => insight.type === type) }))
      .filter(group => group.insights.length)
  }
}

// Insight text exactly as written, escaped as HTML, with any http(s) address in it made a
// link. Trailing punctuation (a full stop after an address) is left out of the link. The
// result is HTML, so templates mark it `safe`; everything in it has been escaped here.
function escapeHtml (text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function linkifyText (text) {
  if (text === null || text === undefined) return ''
  const source = String(text)
  const pattern = /https?:\/\/[^\s<>"']+/g
  let html = ''
  let last = 0
  let match
  while ((match = pattern.exec(source))) {
    let url = match[0]
    const trailing = url.match(/[.,;:!?)\]]+$/)
    if (trailing) url = url.slice(0, -trailing[0].length)
    html += escapeHtml(source.slice(last, match.index))
    html += '<a class="govuk-link" href="' + escapeHtml(url) + '" rel="noreferrer noopener">' + escapeHtml(url) + '</a>'
    last = match.index + url.length
    pattern.lastIndex = last
  }
  return html + escapeHtml(source.slice(last))
}

module.exports = {
  META,
  FILTERS,
  getMiroFrames,
  getPrototypes,
  getPrototype,
  getThemes,
  getTotals,
  getFilteredInsights,
  linkifyText
}
