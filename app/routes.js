//
// For guidance on how to create routes see:
// https://prototype-kit.service.gov.uk/docs/create-routes
//

const govukPrototypeKit = require('govuk-prototype-kit')
const router = govukPrototypeKit.requests.setupRouter()
const appConfig = require('./config.json')
const sessionDataDefaults = require('./data/session-data-defaults.js')

const path = require('path')
const fs = require('fs')
const SITE = require('./data/site-map.js')

// --- Site structure ---
//
// The site mirrors the proposed service: a home page (/), a plan start page (/start) where you
// choose the type of plan, then the plan maker home (/plan) and its sections, each at
// /plan/<section>. The prototypes sit inside the sections. They used to live at their own top-level
// URLs (/evidence, /policy-writing and so on). Those addresses now redirect to the new ones
// (MOVED_URLS), and the view files stay where they were, so a moved page is still rendered from
// its old folder (MOVED_VIEWS, used by the fallback at the end of this file). See CLAUDE.md,
// "Site structure".

// Old URL prefix → new, longest first. An old address keeps the rest of its path and its query.
const MOVED_URLS = [
  ['/project-management/make-your-plan', '/plan/manage/getting-ready'],
  ['/project-management/publish-plan-versions', '/plan/manage/versions'],
  ['/project-management/tasks', '/plan/manage/tasks'],
  ['/project-management', '/plan/manage'],
  ['/policy-writing-drafting', '/plan/make/policy-drafting'],
  ['/policy-writing-v2', '/plan/make/policy-side-by-side'],
  ['/policy-writing', '/plan/make/policy-writing'],
  ['/evidence', '/plan/sources'],
  ['/consultations', '/plan/consultation'],
  ['/pins-view', '/plan/view'],
  ['/gateway-2-progress-check', '/plan/view/gateway-2-progress-check'],
  ['/examination-inspector-view', '/plan/view/examination'],
  ['/statement-of-compliance', '/plan/make/gateways/statement-of-compliance'],
  ['/plan/view/statement-of-compliance/spatial-development-strategy/policies', '/plan/make/london-plan-alignment/policies'],
  ['/plan/view/statement-of-compliance/spatial-development-strategy/evidence', '/plan/make/london-plan-alignment/evidence'],
  ['/plan/view/statement-of-compliance', '/plan/make/gateways/statement-of-compliance'],
  ['/plan/make/gateways/statement-of-compliance/spatial-development-strategy/policies', '/plan/make/london-plan-alignment/policies'],
  ['/plan/make/gateways/statement-of-compliance/spatial-development-strategy/evidence', '/plan/make/london-plan-alignment/evidence'],
  ['/plan/make/gateway-preparation', '/plan/make/gateways'],
  ['/public-view', '/plan/view'],
  ['/user-stories', '/']
]
// The old hub pages, which have no page of their own now: their section page instead.
const MOVED_HUBS = { '/policy-writing': '/plan/make' }

// New URL prefix → the view folder its pages are still in, longest first.
const MOVED_VIEWS = [
  ['/plan/manage/getting-ready', 'project-management/make-your-plan'],
  ['/plan/manage/versions', 'project-management/publish-plan-versions'],
  ['/plan/manage/tasks', 'project-management/tasks'],
  ['/plan/make/policy-drafting', 'policy-writing-drafting'],
  ['/plan/make/policy-side-by-side', 'policy-writing-v2'],
  ['/plan/make/policy-writing', 'policy-writing'],
  ['/plan/make/miqs', 'miqs'],
  ['/plan/make/mods', 'mods'],
  ['/plan/make/vision', 'vision'],
  ['/plan/sources', 'evidence'],
  ['/plan/consultation', 'consultations'],
  ['/plan/view/gateway-2-progress-check', 'gateway-2-progress-check'],
  ['/plan/view/examination', 'examination-inspector-view'],
  ['/plan/make/gateways/statement-of-compliance', 'statement-of-compliance'],
  ['/plan/view', 'public-view']
]

function startsWithPrefix (urlPath, prefix) {
  return urlPath === prefix || urlPath.startsWith(prefix + '/')
}

// Old addresses (bookmarks, links shared before the move) go to their new ones.
router.use((req, res, next) => {
  const move = MOVED_URLS.find(([from]) => startsWithPrefix(req.path, from))
  if (!move) return next()
  const query = req.originalUrl.slice(req.path.length)
  const target = MOVED_HUBS[req.path] || (move[1] === '/' ? '/' : move[1] + req.path.slice(move[0].length))
  res.redirect(req.method === 'GET' ? 302 : 307, target + (move[1] === '/' ? '' : query))
})

// --- Site-wide service header ---
//
// setupRouter() mounts this router at "/", ahead of the kit's own auto-view-rendering
// fallback (see node_modules/govuk-prototype-kit/server.js), so this middleware runs for every
// request. It sets which section of the header nav is current (partials/service-header), from
// the URL: 'intro' (the home and plan start pages, with no nav), 'home' (the plan maker home and
// its dashboard features), 'insights' (the Insights section) or a section id. Prototypes seen by
// people outside the council (under /plan/view, and the consultant's and inspector's screens)
// override the header block themselves.
router.use((req, res, next) => {
  res.locals.organisationName = appConfig.organisationName
  res.locals.siteSections = SITE.SECTIONS
  res.locals.planName = SITE.PLAN_NAME
  const planType = SITE.PLAN_TYPES.find(type => type.value === (req.session.data || {}).planType)
  res.locals.planTypeName = planType ? planType.text : SITE.PLAN_TYPES[0].text
  if (req.path === '/' || req.path === '/start') {
    res.locals.activeSection = 'intro'
  } else if (startsWithPrefix(req.path, '/insights')) {
    res.locals.activeSection = 'insights'
  } else if (startsWithPrefix(req.path, '/plan')) {
    const section = SITE.SECTIONS.find(candidate => startsWithPrefix(req.path, candidate.href))
    res.locals.activeSection = section ? section.id : 'home'
  }
  next()
})

// For every template: socConnected(key) lists the regulation 32 requirements a policy,
// representation or evidence item is connected to, and socConnectLink(key) is its Connect to
// requirements page, coming back here. Used by partials/requirement-connections. Both are lazy
// (functions declared further down), so nothing is read until a template asks.
router.use((req, res, next) => {
  res.locals.socConnected = key => socConnectionsFor(req, key)
  res.locals.socConnectLink = key => socConnectHref(key, req.originalUrl)
  next()
})

// --- Home, plan start, plan maker home and section pages ---

router.get('/start', (req, res) => {
  res.render('start', { planTypes: SITE.PLAN_TYPES, value: (req.session.data || {}).planType })
})

router.post('/start', (req, res) => {
  const value = req.body.planType
  if (!SITE.PLAN_TYPES.some(type => type.value === value)) {
    return res.render('start', { planTypes: SITE.PLAN_TYPES, error: 'Select the type of plan you are making' })
  }
  req.session.data.planType = value
  res.redirect('/plan')
})

router.get('/plan', (req, res) => {
  res.render('plan/index', { dashboardFeatures: SITE.DASHBOARD_FEATURES })
})

SITE.SECTIONS.forEach(section => {
  router.get(section.href, (req, res) => {
    res.render('plan/section', { section })
  })
})

const {
  DOCUMENT_SOURCE,
  DOCUMENT_CHAPTER,
  DOCUMENT_PARAGRAPHS,
  DOCUMENTS,
  getDocument
} = require('./data/documents.js')
const EVIDENCE_TABLES = require('./data/evidence-tables.js')

const {
  POLICIES,
  getSearchTerms,
  getPoliciesForArea,
  getPolicy,
  getPolicyRefsForSource
} = require('./data/policies.js')
const { EVIDENCE_EXCERPTS } = require('./data/evidence-excerpts.js')
const { getParagraphsForPolicy, NATIONAL_POLICY_REFERENCES, POLICY_PARAGRAPHS, POLICY_RESOURCES, POLICY_TEXT } = require('./data/plan-paragraphs.js')
const { POLICY_TEMPLATES, getPolicyTemplate } = require('./data/policy-templates.js')
const { getEvidenceDocument } = require('./data/evidence-documents.js')
const {
  getChapterStatus,
  getEvidenceStatus,
  getChapterOfficers,
  getChapterBrief,
  getChapterAuditLog,
  getStageStatuses,
  getPolicyStatus,
  getSourceOfficerNote,
  getEvidenceOfficerNote,
  getChapterContent
} = require('./data/gateway-2-progress.js')
const {
  getRequirements,
  getRequirement,
  getStatus: getRequirementStatus,
  getHistory: getRequirementHistory,
  getPlannedActivity,
  getPlanTimeline,
  isKnownDocument,
  REGULATION_URL: SOC_REGULATION_URL,
  DEVELOPMENT_POLICY_REFS: SOC_DEVELOPMENT_POLICY_REFS,
  resolveLink: socResolveLink,
  getLinkRows: socLinkRows,
  getRowStatus: socRowStatus,
  ROW_STATUS_COLOURS: SOC_ROW_STATUS_COLOURS,
  startingLinks: socStartingLinks,
  linkOptions: socLinkOptions
} = require('./data/statement-of-compliance.js')

// --- Evidence prototype (E2US3 / E2US4) ---
//
// Session-backed evidence tagging flow:
//   /plan/sources                    - index of the evidence prototypes
//   /plan/sources/library            - evidence library, policy areas, filters
//   /plan/sources/document-tagging   - document viewing, passage and note tagging
//   /plan/sources/review             - review a document: details, tag it by hand
//                                  or from an AI summary, and take notes
//   /plan/sources/document-view      - read-only, PDF-style document preview
//   /plan/sources/results            - filtered results and export confirmation
//
// Evidence items are stored in req.session.data.evidenceItems. Search and
// filter state is stored in session too (evidenceSearch, evidenceTagFilter,
// evidencePolicyAreaFilter, evidencePolicyReferenceFilter) so it persists as
// a user moves between the library, the document and the results screen.
//
// Note the kit's session middleware auto-stores both req.body and req.query
// into req.session.data, and skips any field whose name starts with "_" —
// which is why transient control fields here are named _returnTo.

const SUGGESTED_TAGS = [
  'Need', 'Capacity', 'Heritage', 'Conservation', 'Green Belt',
  'AONB', 'SSSI', 'Article 4', 'Flood Risk', 'Site Allocations', 'Office'
]

// Maps each suggested tag to a govuk-tag colour modifier (blank = default blue)
// GOV.UK tag colours (govuk-tag--<colour>; '' is the default blue). Only the supported ones:
// turquoise and pink are deprecated in GOV.UK Frontend, so Conservation shares Heritage's purple
// and Office is grey. The text, not the colour, says which tag it is.
const TAG_COLOURS = {
  'Need': '',
  'Capacity': 'grey',
  'Heritage': 'purple',
  'Conservation': 'purple',
  'Green Belt': 'green',
  'AONB': 'teal',
  'SSSI': 'magenta',
  'Article 4': 'orange',
  'Flood Risk': 'red',
  'Site Allocations': 'yellow',
  'Office': 'grey'
}

const POLICY_AREAS = [
  'Health, inclusion and safety',
  'Housing',
  'Infrastructure',
  'Design',
  'Offices',
  'Retail',
  'Culture and visitors',
  'Heritage and Tall Buildings',
  'Open Spaces and Green Infrastructure',
  'Climate Resilience',
  'Transport'
]

// Pre-encoded so the sidebar's nav links don't depend on a urlencode filter
// being available in Nunjucks.
const POLICY_AREA_LINKS = POLICY_AREAS.map(area => ({
  label: area,
  encoded: encodeURIComponent(area)
}))

// The Local Plan's paragraphs, flattened into plan order (chapter, then policy, then
// paragraph within that policy) for the Examination - inspector view prototype. Computed once
// at startup since none of this is session data — array order *is* plan order, so moving to
// the previous/next paragraph is just stepping to the neighbouring array index.
const PLAN_PARAGRAPHS = POLICY_AREAS.flatMap(area =>
  getPoliciesForArea(area).flatMap(policy =>
    getParagraphsForPolicy(policy).map((paragraph, index) => ({
      id: policy.ref.toLowerCase() + '-' + (index + 1),
      policyRef: policy.ref,
      policyTitle: policy.title,
      policyArea: area,
      isStrategic: policy.isStrategic,
      sectionTitle: paragraph.sectionTitle,
      text: paragraph.text,
      body: paragraph.body,
      explanatoryText: paragraph.explanatoryText
    }))
  )
)

// Policy references are the City Plan 2040's own (policies.js), so a tagged item's reference
// names a real policy. POLICY_TITLES labels them in the select ("HS1 – Location of New Housing").
const POLICY_REFERENCES = POLICIES.map(policy => policy.ref)
const POLICY_TITLES = Object.fromEntries(POLICIES.map(policy => [policy.ref, policy.title]))

// The placeholder references used before (H1, T2, EMP1 and so on), mapped to the City Plan 2040
// policy nearest in meaning, so items saved in an existing session still name a real policy.
const LEGACY_POLICY_REFERENCES = {
  H1: 'S3',
  H2: 'HS1',
  H3: 'HS4',
  T1: 'VT1',
  T2: 'VT1',
  EN1: 'S15',
  EN2: 'CR2',
  HE1: 'HE1',
  HE2: 'HE2',
  GB1: 'OS1',
  SA1: 'HS1',
  SA2: 'HS1',
  EMP1: 'OF1',
  OFF1: 'OF2'
}

// An evidence item's sourceType decides its display header:
//   document                     -> "<source> / <chapter>"
//   note                         -> "Note"
//   scoping-consultation-response -> "Scoping consultation response"
//   consultation-response        -> "Consultation response"
const NOTE_SOURCE_TYPES = [
  { value: 'note', label: 'Note' },
  { value: 'scoping-consultation-response', label: 'Scoping consultation response' },
  { value: 'consultation-response', label: 'Consultation response' }
]

// The prototype kit merges session-data-defaults.js into a brand new
// session with a shallow Object.assign, so a fresh session's evidenceItems
// starts out as the *same array object* as the seed data. Deep-clone it on
// first touch so pushing a new item never mutates the shared seed data
// (which would otherwise leak added evidence into every future session).
function getEvidenceItems (req) {
  if (!req.session.data.evidenceItemsOwned) {
    req.session.data.evidenceItems = JSON.parse(JSON.stringify(req.session.data.evidenceItems || []))
    req.session.data.evidenceItemsOwned = true
  }
  req.session.data.evidenceItems.forEach(item => {
    if (LEGACY_POLICY_REFERENCES[item.policyReference]) item.policyReference = LEGACY_POLICY_REFERENCES[item.policyReference]
  })
  return req.session.data.evidenceItems
}

function asArray (value) {
  if (!value) return []
  return Array.isArray(value) ? value : [value]
}

// Date.now() alone collides when several items are created in the same
// millisecond (accepting several AI suggestions in one go does exactly
// that), and duplicate ids would make remove-tag strip a tag off the wrong
// item.
let evidenceIdCounter = 0
function nextEvidenceId () {
  evidenceIdCounter += 1
  return 'evidence-' + Date.now() + '-' + evidenceIdCounter
}

// Only ever redirect back to somewhere inside this prototype.
function safeReturn (value, fallback) {
  return typeof value === 'string' && value.indexOf('/plan/sources') === 0 ? value : fallback
}

// Builds an evidence item from a submitted tagging form. Tag lozenge
// selections arrive as a single comma-joined field; anything that isn't a
// recognised suggested tag is treated as a custom tag. Returns null when
// there is nothing worth saving.
function buildEvidenceItem (body, doc) {
  if (body.entryType === 'table') return buildTableEvidenceItem(body, doc)
  const submittedTags = parseTagList(body.tags)
  const tags = submittedTags.filter(tag => SUGGESTED_TAGS.includes(tag))
  const customTags = submittedTags.filter(tag => !SUGGESTED_TAGS.includes(tag))
  const policyAreas = parseTagList(body.policyAreas)

  if (!tags.length && !customTags.length && !policyAreas.length) return null

  const isNote = body.entryType === 'note'
  const text = (isNote ? body.noteText : body.selectedText || '').trim()
  if (!text) return null

  const sourceType = isNote
    ? (NOTE_SOURCE_TYPES.some(candidate => candidate.value === body.sourceType) ? body.sourceType : 'note')
    : 'document'

  return {
    id: nextEvidenceId(),
    type: isNote ? 'note' : 'passage',
    sourceType,
    text,
    source: doc.source,
    chapter: doc.chapter,
    tags,
    customTags,
    policyAreas,
    policyReference: body.policyReference || ''
  }
}

// A highlighted table, or a cell, row or column of it. Only the table id and the row and column
// indexes are taken from the form: the reference and the data are worked out again here from
// the document's own table, so what is saved can't drift from the document.
function buildTableEvidenceItem (body, doc) {
  const submittedTags = parseTagList(body.tags)
  const tags = submittedTags.filter(tag => SUGGESTED_TAGS.includes(tag))
  const customTags = submittedTags.filter(tag => !SUGGESTED_TAGS.includes(tag))
  const policyAreas = parseTagList(body.policyAreas)
  if (!tags.length && !customTags.length && !policyAreas.length) return null

  const table = (doc.tables || []).find(candidate => candidate.id === body.tableId)
  if (!table) return null
  const indexes = value => parseTagList(value).map(Number).filter(Number.isInteger)
  const selection = EVIDENCE_TABLES.selectTable(EVIDENCE_TABLES.resolveTable(table), indexes(body.tableRows), indexes(body.tableCols))

  return {
    id: nextEvidenceId(),
    type: 'table',
    sourceType: 'document',
    text: selection.text,
    reference: selection.reference,
    tableId: table.id,
    scope: selection.scope,
    rows: selection.rows,
    cols: selection.cols,
    data: selection.data,
    source: doc.source,
    chapter: doc.chapter,
    tags,
    customTags,
    policyAreas,
    policyReference: body.policyReference || ''
  }
}

function removeTagFromItem (items, itemId, tag) {
  const item = items.find(candidate => candidate.id === itemId)
  if (!item) return

  item.tags = item.tags.filter(candidate => candidate !== tag)
  item.customTags = item.customTags.filter(candidate => candidate !== tag)
  item.policyAreas = item.policyAreas.filter(candidate => candidate !== tag)
}

// Splits a comma-joined string (built client-side from lozenge selections)
// into a clean list of tag names.
function parseTagList (value) {
  if (!value) return []
  return value.split(',').map(tag => tag.trim()).filter(Boolean)
}

function getFilters (req) {
  const policyArea = req.session.data.evidencePolicyAreaFilter || ''
  return {
    search: req.session.data.evidenceSearch || '',
    tags: asArray(req.session.data.evidenceTagFilter),
    policyArea,
    policyAreaEncoded: encodeURIComponent(policyArea),
    policyReference: req.session.data.evidencePolicyReferenceFilter || ''
  }
}

function filterEvidenceItems (items, filters) {
  const search = filters.search.trim().toLowerCase()
  const policyReference = filters.policyReference.trim().toLowerCase()

  return items.filter(item => {
    const allTags = item.tags.concat(item.customTags)

    if (search) {
      const haystack = [item.text, item.source, item.policyReference]
        .concat(allTags)
        .concat(item.policyAreas)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(search)) return false
    }

    if (filters.tags.length && !filters.tags.some(tag => allTags.includes(tag))) {
      return false
    }

    if (filters.policyArea && !item.policyAreas.includes(filters.policyArea)) {
      return false
    }

    if (policyReference && !item.policyReference.toLowerCase().includes(policyReference)) {
      return false
    }

    return true
  })
}

// Everything a tag search can match: the suggested tags plus the policy
// references, tagged with their kind so the list can label them.
const TAG_SEARCH_OPTIONS = SUGGESTED_TAGS
  .map(tag => ({ value: tag, kind: 'tag' }))
  .concat(POLICY_REFERENCES.map(reference => ({ value: reference, kind: 'reference' })))

const evidenceViewData = {
  suggestedTags: SUGGESTED_TAGS,
  tagSearchOptionsJson: JSON.stringify(TAG_SEARCH_OPTIONS),
  tagColours: TAG_COLOURS,
  policyAreas: POLICY_AREAS,
  policyAreaLinks: POLICY_AREA_LINKS,
  // For the reference selects: each City Plan 2040 policy as { value, text }.
  policyReferences: POLICY_REFERENCES.map(ref => ({ value: ref, text: ref + ' – ' + POLICY_TITLES[ref] })),
  noteSourceTypes: NOTE_SOURCE_TYPES
}

// --- Compatibility redirects for earlier prototype URLs ---

router.get('/plan/sources/selected-evidence', (req, res) => {
  res.redirect('/plan/sources/library')
})

router.get('/plan/sources/tag-insight', (req, res) => {
  res.redirect('/plan/sources/document-tagging')
})

// --- Document viewing, highlight-to-tag and note tagging ---

router.get('/plan/sources/document-tagging', (req, res) => {
  const items = getEvidenceItems(req)
  const savedPassages = items.filter(item => item.source === DOCUMENT_SOURCE && item.type === 'passage')

  res.render('evidence/document-tagging/index', Object.assign({}, evidenceViewData, {
    documentSource: DOCUMENT_SOURCE,
    documentSourceEncoded: encodeURIComponent(DOCUMENT_SOURCE),
    documentChapter: DOCUMENT_CHAPTER,
    documentParagraphs: DOCUMENT_PARAGRAPHS,
    savedItems: items.filter(item => item.source === DOCUMENT_SOURCE).slice().reverse(),
    savedPassagesJson: JSON.stringify(savedPassages)
  }))
})

router.post('/plan/sources/document-tagging', (req, res) => {
  const items = getEvidenceItems(req)
  const item = buildEvidenceItem(req.body, getDocument(DOCUMENT_SOURCE))

  if (item) items.push(item)

  res.redirect('/plan/sources/document-tagging')
})

// Removes a single tag (suggested or custom) from a saved item, clicked
// directly on its chip within the document view.
router.post('/plan/sources/document-tagging/remove-tag', (req, res) => {
  removeTagFromItem(getEvidenceItems(req), req.body.itemId, req.body.tag)
  res.redirect('/plan/sources/document-tagging')
})

// --- Review evidence: document details, manual tagging or an AI summary ---

function getReviewReturn (source, fragment) {
  return '/plan/sources/review?source=' + encodeURIComponent(source) + (fragment || '')
}

// The policies the evidence base links a document to: those that cite it as a source
// (policies.js) and those its excerpts support (evidence-excerpts.js), in plan order. Not the
// references tagged in the session. Each links to its policy summary where there is one.
function getLinkedPolicies (source) {
  const refs = new Set(getPolicyRefsForSource(source))
  EVIDENCE_EXCERPTS.filter(excerpt => excerpt.source === source)
    .forEach(excerpt => excerpt.policyRefs.forEach(ref => refs.add(ref)))
  return POLICIES.filter(policy => refs.has(policy.ref)).map(policy => ({
    ref: policy.ref,
    title: policy.title,
    href: getPolicy(policy.ref) ? '/plan/make/policy-writing/policy-summary?ref=' + encodeURIComponent(policy.ref) : null
  }))
}

router.get('/plan/sources/review', (req, res) => {
  const items = getEvidenceItems(req)
  const source = req.query.source || DOCUMENT_SOURCE
  const doc = getDocument(source)
  const fromThisDocument = items.filter(item => item.source === source)

  // Whether a suggestion has been accepted is derived from the saved items
  // rather than stored separately, so the summary's "added" state and the
  // document's highlights can never disagree.
  const savedTexts = fromThisDocument.map(item => item.text)
  const dismissed = asArray(req.session.data.evidenceDismissedSuggestions)
  const summaryGenerated = asArray(req.session.data.evidenceSummariesGenerated).includes(source)

  const summarySections = (doc.summary ? doc.summary.sections : [])
    .filter(section => !dismissed.includes(section.id))
    .map(section => Object.assign({}, section, { saved: savedTexts.includes(section.quote) }))

  // Each table resolved once: its merged headers, and what each of its cells selects.
  const tables = (doc.tables || []).map(table => Object.assign(EVIDENCE_TABLES.resolveTable(table), { afterParagraph: table.afterParagraph }))
  const highlighted = fromThisDocument.filter(item => item.type === 'passage' || item.type === 'table')

  res.render('evidence/review/index', Object.assign({}, evidenceViewData, {
    doc,
    tables,
    tablesJson: JSON.stringify(tables.map(EVIDENCE_TABLES.tableClientData)),
    sourceEncoded: encodeURIComponent(source),
    linkedPolicies: getLinkedPolicies(source),
    returnTo: getReviewReturn(source),
    summaryGenerated,
    summarySections,
    notes: fromThisDocument.filter(item => item.type === 'note').slice().reverse(),
    passages: highlighted.slice().reverse(),
    savedPassagesJson: JSON.stringify(highlighted),
    documentParagraphsJson: JSON.stringify(doc.paragraphs)
  }))
})

router.post('/plan/sources/review', (req, res) => {
  const items = getEvidenceItems(req)
  const doc = getDocument(req.body.source || DOCUMENT_SOURCE)
  const item = buildEvidenceItem(req.body, doc)

  if (item) items.push(item)

  res.redirect(safeReturn(req.body._returnTo, getReviewReturn(doc.source)))
})

router.post('/plan/sources/review/remove-tag', (req, res) => {
  removeTagFromItem(getEvidenceItems(req), req.body.itemId, req.body.tag)
  res.redirect(safeReturn(req.body._returnTo, '/plan/sources/review'))
})

router.post('/plan/sources/review/generate-summary', (req, res) => {
  const source = req.body.source || DOCUMENT_SOURCE
  const generated = asArray(req.session.data.evidenceSummariesGenerated)

  if (!generated.includes(source)) {
    req.session.data.evidenceSummariesGenerated = generated.concat(source)
  }

  res.redirect(safeReturn(req.body._returnTo, getReviewReturn(source, '#auto-summarise')))
})

// Accepts an AI suggestion, turning that section into a real tagged evidence
// item. The verbatim quote is saved (not the paraphrase) so the passage
// still matches when the document view draws its highlights.
router.post('/plan/sources/review/accept-suggestion', (req, res) => {
  const items = getEvidenceItems(req)
  const source = req.body.source || DOCUMENT_SOURCE
  const doc = getDocument(source)
  const section = (doc.summary ? doc.summary.sections : [])
    .find(candidate => candidate.id === req.body.sectionId)

  if (section && !items.some(item => item.source === source && item.text === section.quote)) {
    items.push(buildEvidenceItem({
      entryType: 'passage',
      selectedText: section.quote,
      tags: section.suggestedTags.join(','),
      policyAreas: section.suggestedPolicyAreas.join(','),
      policyReference: section.suggestedPolicyReference
    }, doc))
  }

  res.redirect(safeReturn(req.body._returnTo, getReviewReturn(source, '#auto-summarise')))
})

router.post('/plan/sources/review/dismiss-suggestion', (req, res) => {
  const source = req.body.source || DOCUMENT_SOURCE
  const dismissed = asArray(req.session.data.evidenceDismissedSuggestions)

  if (req.body.sectionId && !dismissed.includes(req.body.sectionId)) {
    req.session.data.evidenceDismissedSuggestions = dismissed.concat(req.body.sectionId)
  }

  res.redirect(safeReturn(req.body._returnTo, getReviewReturn(source, '#auto-summarise')))
})

// A read-only, print/PDF-styled view of a document, opened in a new window
// by "Open in new window" actions. The prototype only holds the full body
// text for the interactive document (DOCUMENT_SOURCE) — for any other
// source, it falls back to showing the extracts already tagged from it.
router.get('/plan/sources/document-view', (req, res) => {
  const items = getEvidenceItems(req)
  const source = req.query.source || DOCUMENT_SOURCE
  const isInteractiveDocument = source === DOCUMENT_SOURCE

  res.render('evidence/document-view/index', {
    source,
    chapter: isInteractiveDocument ? DOCUMENT_CHAPTER : '',
    paragraphs: isInteractiveDocument ? DOCUMENT_PARAGRAPHS : [],
    extracts: isInteractiveDocument ? [] : items.filter(item => item.source === source).map(item => item.text)
  })
})

// --- Evidence library: policy area navigation, search, filter, browse ---

// The documents relating to the selected policy area (or all documents, if
// no area is selected) — one row per distinct source, regardless of how
// many tagged evidence items came from it.
function getDocumentsForPolicyArea (items, policyArea) {
  const inScope = policyArea
    ? items.filter(item => item.policyAreas.includes(policyArea))
    : items

  const documents = []
  inScope.forEach(item => {
    let document = documents.find(candidate => candidate.source === item.source)
    if (!document) {
      document = { source: item.source, chapter: item.chapter || '', count: 0, encoded: encodeURIComponent(item.source) }
      documents.push(document)
    }
    document.count += 1
  })

  return documents
}

router.get('/plan/sources/library', (req, res) => {
  const items = getEvidenceItems(req)
  const filters = getFilters(req)
  const documents = getDocumentsForPolicyArea(items, filters.policyArea)

  // The filtered evidence list only appears once the user has hit Apply on
  // the horizontal filter bar — browsing a policy area shows its documents
  // first, matching the "open a document" vs "filter for evidence" choice.
  const filtersApplied = req.query.applied === '1'
  const filteredItems = filtersApplied ? filterEvidenceItems(items, filters) : []

  res.render('evidence/library/index', Object.assign({}, evidenceViewData, {
    documents,
    items: filteredItems.slice().reverse(),
    resultCount: filteredItems.length,
    filtersApplied,
    filters
  }))
})

// --- Policy: view a policy summary ---

// Everything the policy screen's keyword search looks through: the excerpts
// held against the evidence base, the evidence a user has tagged, and the body
// text of the documents that evidence came from. Results are shown as
// excerpts, so each passage carries where it came from (`source`/`ref`) and
// the policies it relates to (`policyRefs`), which the modal shows against it.
//
// Excerpts state their own policy refs; for the other two, the refs are the
// policies that cite the document, capped so a widely cited document doesn't
// swamp the result with refs.
const MAX_DERIVED_POLICY_REFS = 3

function getSearchableEvidence (items) {
  const passages = EVIDENCE_EXCERPTS.map(excerpt => ({
    text: excerpt.text,
    source: excerpt.source,
    ref: excerpt.ref,
    policyRefs: excerpt.policyRefs,
    tagged: false
  }))

  // A tagged item's own policyReference is deliberately not used here: the
  // Evidence prototype tags against its own reference set (H1, T2, EN1), not
  // the City Plan refs the policy screen shows, and mixing the two vocabularies
  // in one result list would be misleading.
  items.forEach(item => {
    if (passages.some(passage => passage.text === item.text)) return
    passages.push({
      text: item.text,
      source: item.source,
      ref: item.chapter || '',
      policyRefs: getPolicyRefsForSource(item.source).slice(0, MAX_DERIVED_POLICY_REFS),
      tagged: true
    })
  })

  Object.keys(DOCUMENTS).forEach(source => {
    const derivedRefs = getPolicyRefsForSource(source).slice(0, MAX_DERIVED_POLICY_REFS)

    DOCUMENTS[source].paragraphs.forEach(paragraph => {
      // A tagged extract is usually a sentence lifted out of a paragraph that
      // is also in the corpus, which would otherwise show up as two near
      // identical results. Keep one: the full paragraph, because it reads
      // better as an excerpt, still marked as tagged.
      const tagged = passages.find(passage => {
        return passage.tagged && passage.source === source && paragraph.indexOf(passage.text) !== -1
      })

      if (tagged) {
        tagged.text = paragraph
        return
      }

      if (passages.some(passage => passage.text === paragraph)) return

      passages.push({
        text: paragraph,
        source,
        ref: DOCUMENTS[source].chapter || '',
        policyRefs: derivedRefs,
        tagged: false
      })
    })
  })

  return passages
}

router.get('/plan/make/policy-writing/policy-summary', (req, res) => {
  const items = getEvidenceItems(req)
  const policyArea = req.query.policyArea || ''
  const policies = getPoliciesForArea(policyArea)
  const policy = req.query.ref ? getPolicy(req.query.ref) : null

  res.render('policy-writing/policy-summary/index', {
    policyAreaLinks: POLICY_AREA_LINKS,
    tagColours: TAG_COLOURS,
    policyArea,
    policyAreaEncoded: encodeURIComponent(policyArea),
    policies,
    policy,
    searchableEvidenceJson: JSON.stringify(getSearchableEvidence(items)),
    searchTermsJson: JSON.stringify(getSearchTerms())
  })
})

// --- Filtered results and export confirmation ---

router.get('/plan/sources/results', (req, res) => {
  const items = getEvidenceItems(req)
  const filters = getFilters(req)
  const filteredItems = filterEvidenceItems(items, filters)

  res.render('evidence/results/index', Object.assign({}, evidenceViewData, {
    items: filteredItems.slice().reverse(),
    resultCount: filteredItems.length,
    filters,
    exportSummary: req.query.exported ? req.session.data.evidenceExportSummary : null
  }))
})

router.post('/plan/sources/results', (req, res) => {
  const items = getEvidenceItems(req)
  const filters = getFilters(req)
  const filteredItems = filterEvidenceItems(items, filters)

  req.session.data.evidenceExportSummary = {
    count: filteredItems.length,
    filters
  }

  res.redirect('/plan/sources/results?exported=1')
})

// --- Managing commissioned evidence ---
//
// An officer briefs an external consultant, the consultant submits a report, and the officer
// reviews, comments, adds notes and accepts it into the evidence library:
//   /plan/sources/commissioned                       - landing page, with a reset per entry point
//   /plan/sources/commissioned/create-brief          - write and send the brief
//   /plan/sources/commissioned/brief(-sent)          - the sent brief, and its confirmation
//   /plan/sources/commissioned/consultant/...        - the consultant's screens (an external user)
//   /plan/sources/commissioned/review                - the report, with comments beside it
//   /plan/sources/commissioned/notes                 - notes, sent to the consultant or internal
//   /plan/sources/commissioned/accept                - tag and accept the report
//   /plan/sources/commissioned/source                - the accepted source in the library
//
// The consultant's screens wouldn't be reachable from the officer's journey in a real service.
// Testers get to them through "Prototype only" handoff panels (commissioned/partials/handoff.html)
// and from the landing page, and they use their own header without the internal nav.
//
// Everything is one object, req.session.data.commissionedEvidence, read only through
// getCommission. Free-text fields are named `_…` so the kit doesn't copy them into session data.

const CE = '/plan/sources/commissioned'
const COMMISSIONED_EVIDENCE_SCHEMA_VERSION = 2

const {
  THEMES: CE_THEMES,
  OFFICER: CE_OFFICER,
  PREVIOUS_CONSULTANTS,
  getPreviousConsultant,
  startingCommission,
  emptyReport
} = require('./data/commissioned-evidence.js')

function getCommission (req) {
  if (req.session.data.commissionedEvidenceSchemaVersion !== COMMISSIONED_EVIDENCE_SCHEMA_VERSION) {
    req.session.data.commissionedEvidence = JSON.parse(JSON.stringify(sessionDataDefaults.commissionedEvidence))
    req.session.data.commissionedEvidenceOwned = true
    req.session.data.commissionedEvidenceSchemaVersion = COMMISSIONED_EVIDENCE_SCHEMA_VERSION
  }
  if (!req.session.data.commissionedEvidenceOwned) {
    req.session.data.commissionedEvidence = JSON.parse(JSON.stringify(req.session.data.commissionedEvidence))
    req.session.data.commissionedEvidenceOwned = true
  }
  return req.session.data.commissionedEvidence
}

// The seed with the report taken out: the brief has gone to the consultant and nothing has come
// back yet. This is where "See the consultant's view" starts.
function briefSentCommission () {
  const commission = JSON.parse(JSON.stringify(sessionDataDefaults.commissionedEvidence))
  commission.stage = 'brief-sent'
  commission.report = emptyReport()
  commission.summary = null
  commission.comments = []
  commission.notes = []
  commission.history = commission.history.slice(0, 1)
  commission.gisConnection = null
  return commission
}

const CE_STARTS = {
  start: { build: startingCommission, redirect: CE + '/create-brief' },
  consultant: { build: briefSentCommission, redirect: CE + '/consultant/submit-report' },
  review: { build: () => JSON.parse(JSON.stringify(sessionDataDefaults.commissionedEvidence)), redirect: CE + '/review' }
}

function ceTimeZoneFormat (options) {
  return new Date().toLocaleString('en-GB', Object.assign({ timeZone: 'Europe/London' }, options))
}

function ceNow () {
  return ceTimeZoneFormat({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function ceToday () {
  return ceTimeZoneFormat({ day: 'numeric', month: 'long', year: 'numeric' })
}

function ceLog (commission, actor, action, link) {
  commission.history.push({ at: ceNow(), actor, action, link: link || null })
}

function ceText (value) {
  return typeof value === 'string' ? value.trim() : ''
}

function ceThemes (value) {
  return [].concat(value || []).filter(theme => CE_THEMES.includes(theme))
}

function ceNextId (prefix, items) {
  return prefix + Date.now().toString(36) + items.length
}

// Errors survive the redirect in session data, and are cleared as soon as they're shown.
function ceSetErrors (req, errors) {
  req.session.data.commissionedEvidenceErrors = errors
}

function ceTakeErrors (req) {
  const errors = req.session.data.commissionedEvidenceErrors || {}
  delete req.session.data.commissionedEvidenceErrors
  return errors
}

function ceErrorList (errors) {
  return Object.keys(errors).map(id => ({ text: errors[id], href: '#' + id }))
}

function ceCommentLabel (comment) {
  return comment.section || 'General comment'
}

// Sidebar statuses follow from where the commission has got to. Only three states here, by
// design: Not started, In progress (the page you're on) and Completed. A step that can't be
// done yet reads as Not started rather than showing a lock; its page redirects back anyway.
function buildCommissionSidebar (commission, active, layerCount) {
  const briefSent = commission.stage !== 'not-started'
  const accepted = commission.status === 'accepted'
  const steps = [
    { key: 'brief', text: 'Create brief', href: briefSent ? CE + '/brief' : CE + '/create-brief', done: briefSent },
    { key: 'review', text: 'Review and comment', href: CE + '/review', done: accepted },
    { key: 'layers', text: 'Add GIS layers', href: CE + '/layers', done: layerCount > 0 },
    { key: 'accept', text: 'Accept and save', href: CE + '/accept', done: accepted },
    { key: 'source', text: 'Manage source', href: CE + '/source', done: false }
  ]
  return [{
    items: steps.map(step => {
      const isActive = step.key === active
      let status = 'Not started'
      if (step.done) status = 'Completed'
      else if (isActive) status = 'In progress'
      return { text: step.text, href: step.href, active: isActive, status }
    })
  }]
}

// Numbers each comment that is anchored to a paragraph, in reading order, so the [n] beside a
// paragraph and the [n] on its comment match.
function numberCommission (commission) {
  const paragraphs = commission.report.paragraphs.map((paragraph, index) => ({
    id: paragraph.id,
    text: paragraph.text,
    position: index + 1,
    comments: []
  }))
  const numbers = {}
  let next = 1
  paragraphs.forEach(paragraph => {
    commission.comments.filter(comment => comment.anchor === paragraph.id).forEach(comment => {
      numbers[comment.id] = next++
      paragraph.comments.push({ id: comment.id, number: numbers[comment.id], resolved: comment.resolved })
    })
    paragraph.highlighted = paragraph.comments.some(comment => !comment.resolved)
  })
  const comments = commission.comments.map(comment => Object.assign({}, comment, { number: numbers[comment.id] || null }))
  return { paragraphs, comments }
}

function renderCommissionPage (req, res, view, active, locals) {
  const commission = getCommission(req)
  const errors = ceTakeErrors(req)
  res.render('evidence/commissioned/' + view, Object.assign({
    commission,
    themes: CE_THEMES,
    officer: CE_OFFICER,
    viewer: CE_OFFICER.name,
    errors,
    errorList: ceErrorList(errors),
    sidebarSections: buildCommissionSidebar(commission, active, commissionLayers(req).length)
  }, locals))
}

// The commission's GIS layers: those in the shared collection added from here.
function commissionLayers (req) {
  return getGisLayers(req).filter(layer => layer.origins.includes('commissioned')).map(gisLayerView)
}

router.get(CE, (req, res) => {
  res.render('evidence/commissioned/index')
})

router.post(CE + '/reset', (req, res) => {
  const start = CE_STARTS[req.body._stage] || CE_STARTS.start
  getCommission(req)
  req.session.data.commissionedEvidence = start.build()
  req.session.data.commissionedEvidenceOwned = true
  delete req.session.data.commissionedEvidenceErrors
  // The commission's layers are part of its state: clear them, then put back the ones the
  // review state is seeded with (startingGisLayers in app/data/gis-layers.js).
  getGisLayers(req).slice().forEach(layer => removeGisLayerOrigin(req, layer.id, 'commissioned'))
  if (req.session.data.commissionedEvidence.gisConnection) {
    GIS.COMMISSIONED_SEED_LAYERS.forEach(id => addGisLayer(req, id, 'evidence', 'commissioned'))
  }
  res.redirect(start.redirect)
})

// --- Create brief ---

router.get(CE + '/create-brief', (req, res) => {
  if (getCommission(req).stage !== 'not-started') return res.redirect(CE + '/brief')
  renderCommissionPage(req, res, 'create-brief', 'brief', { consultants: PREVIOUS_CONSULTANTS })
})

router.post(CE + '/create-brief', (req, res) => {
  const commission = getCommission(req)
  if (commission.stage !== 'not-started') return res.redirect(CE + '/brief')
  const brief = commission.brief
  const body = req.body

  // Keep what was typed, so a validation error doesn't lose it.
  brief.title = ceText(body._title)
  brief.text = ceText(body._brief)
  brief.link = ceText(body._link)
  if (ceText(body._file)) brief.file = ceText(body._file)
  brief.themes = ceThemes(body._themes)
  brief.consultantMode = body._consultantMode === 'new' ? 'new' : 'previous'
  brief.consultantId = ceText(body._consultantId)
  brief.newConsultant = {
    name: ceText(body._consultantName),
    organisation: ceText(body._consultantOrganisation),
    email: ceText(body._consultantEmail)
  }

  const errors = {}
  if (!brief.title) errors.title = 'Enter a title for the brief'
  if (!brief.text) errors.brief = 'Describe what the consultant needs to investigate or report on'
  let consultant = null
  if (brief.consultantMode === 'previous') {
    consultant = getPreviousConsultant(brief.consultantId)
    if (!consultant) errors.consultantId = 'Select a consultant'
  } else {
    if (!brief.newConsultant.name) errors.consultantName = 'Enter the consultant\'s full name'
    if (!brief.newConsultant.email) errors.consultantEmail = 'Enter the consultant\'s email address'
    consultant = brief.newConsultant
  }
  if (Object.keys(errors).length) {
    ceSetErrors(req, errors)
    return res.redirect(CE + '/create-brief')
  }

  brief.consultant = {
    name: consultant.name,
    organisation: consultant.organisation,
    email: consultant.email
  }
  brief.commencedOn = ceToday()
  commission.stage = 'brief-sent'
  commission.status = 'draft'
  commission.report = emptyReport()
  commission.summary = null
  commission.comments = []
  commission.notes = []
  commission.history = []
  commission.tags = []
  commission.acceptedOn = null
  ceLog(commission, CE_OFFICER.name, 'Created brief and assigned it to ' + brief.consultant.name,
    { text: 'View brief', href: CE + '/brief' })
  res.redirect(CE + '/brief-sent')
})

router.get(CE + '/brief-sent', (req, res) => {
  if (getCommission(req).stage === 'not-started') return res.redirect(CE + '/create-brief')
  renderCommissionPage(req, res, 'brief-sent', 'brief')
})

router.get(CE + '/brief', (req, res) => {
  if (getCommission(req).stage === 'not-started') return res.redirect(CE + '/create-brief')
  renderCommissionPage(req, res, 'brief', 'brief')
})

// --- The consultant's screens (external user) ---

function renderConsultantPage (req, res, view, locals) {
  const commission = getCommission(req)
  const errors = ceTakeErrors(req)
  const report = commission.report
  res.render('evidence/commissioned/consultant/' + view, Object.assign({
    commission,
    viewer: commission.brief.consultant ? commission.brief.consultant.name : 'the consultant',
    errors,
    errorList: ceErrorList(errors),
    // The seed holds the report as paragraphs only, so rebuild the text box's contents from them.
    reportContent: report.content || report.paragraphs.map(paragraph => paragraph.text).join('\n\n'),
    notesFromCouncil: commission.notes.filter(note => note.sentToConsultant).slice().reverse()
  }, locals))
}

router.get(CE + '/consultant/submit-report', (req, res) => {
  renderConsultantPage(req, res, 'submit-report')
})

router.post(CE + '/consultant/submit-report', (req, res) => {
  const commission = getCommission(req)
  if (commission.stage === 'not-started' || commission.status === 'accepted') {
    return res.redirect(CE + '/consultant/submit-report')
  }
  const report = commission.report
  report.title = ceText(req.body._reportTitle)
  report.content = typeof req.body._reportContent === 'string' ? req.body._reportContent.trim() : ''
  const file = ceText(req.body._file)
  if (file && !report.files.includes(file)) report.files.push(file)

  if (req.body._action === 'add-link') {
    const link = ceText(req.body._linkUrl)
    if (!link) {
      ceSetErrors(req, { linkUrl: 'Enter a URL to add' })
    } else if (!report.links.includes(link)) {
      report.links.push(link)
    }
    return res.redirect(CE + '/consultant/submit-report#add-links')
  }

  const errors = {}
  if (!report.title) errors.reportTitle = 'Enter a title for your report'
  if (!report.content) errors.reportContent = 'Enter your report content'
  if (Object.keys(errors).length) {
    ceSetErrors(req, errors)
    return res.redirect(CE + '/consultant/submit-report')
  }

  // A blank line starts a new paragraph. Comments keep their paragraph by position, and any
  // whose paragraph has gone become general comments.
  report.paragraphs = report.content.split(/\n\s*\n/)
    .map(text => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map((text, index) => ({ id: 'p' + (index + 1), text }))
  const ids = report.paragraphs.map(paragraph => paragraph.id)
  commission.comments.forEach(comment => {
    if (comment.anchor && !ids.includes(comment.anchor)) comment.anchor = null
  })
  const revised = Boolean(report.submittedAt)
  report.submittedAt = ceNow()
  commission.stage = 'submitted'
  ceLog(commission, commission.brief.consultant.name, revised ? 'Submitted revised draft report' : 'Submitted draft report',
    { text: 'View version', href: CE + '/review' })
  res.redirect(CE + '/consultant/submitted')
})

router.get(CE + '/consultant/submitted', (req, res) => {
  if (getCommission(req).stage !== 'submitted') return res.redirect(CE + '/consultant/submit-report')
  renderConsultantPage(req, res, 'submitted')
})

// --- Add GIS layers ---
//
// The officer connects the GIS service holding the evidence's spatial data and brings layers
// in. They join the shared gisLayers collection tagged Evidence, with the origin
// 'commissioned', and can be switched to Plan from here or anywhere else they are listed.

function renderCommissionLayers (req, res) {
  const commission = getCommission(req)
  if (commission.stage === 'not-started') return res.redirect(CE + '/create-brief')
  const layers = commissionLayers(req)
  renderCommissionPage(req, res, 'layers', 'layers', {
    layers,
    gis: gisConnectLocals(req, {
      action: CE + '/layers',
      connection: commission.gisConnection,
      catalogue: GIS.catalogueFor(commission.gisConnection, 'evidence'),
      addedIds: layers.map(layer => layer.id),
      intro: 'Connect the GIS service that holds the spatial data for this evidence, such as the consultant\'s or your own. You can then choose which of its layers to bring in. They are added as Evidence layers.'
    })
  })
}

router.get(CE + '/layers', renderCommissionLayers)

router.post(CE + '/layers/connect', (req, res) => {
  const commission = getCommission(req)
  const result = readGisConnection(req.body)
  if (result.errors) {
    setGisErrors(req, result.errors, result.values)
    return res.redirect(CE + '/layers#gis-connect')
  }
  commission.gisConnection = result.connection
  ceLog(commission, CE_OFFICER.name, 'Connected a GIS service')
  res.redirect(CE + '/layers#gis-layers')
})

// Disconnecting keeps the layers already added.
router.post(CE + '/layers/disconnect', (req, res) => {
  getCommission(req).gisConnection = null
  res.redirect(CE + '/layers#gis-connect')
})

router.post(CE + '/layers/layers', (req, res) => {
  const commission = getCommission(req)
  if (!commission.gisConnection) return res.redirect(CE + '/layers')
  const catalogue = GIS.getCatalogue(GIS.catalogueFor(commission.gisConnection, 'evidence'))
  const selected = asArray(req.body._layers).map(id => catalogue.find(layer => layer.id === id)).filter(Boolean)
  if (!selected.length) {
    setGisErrors(req, { layers: 'Select at least one layer to add' })
    return res.redirect(CE + '/layers#gis-layers')
  }
  selected.forEach(layer => addGisLayer(req, layer.id, 'evidence', 'commissioned'))
  ceLog(commission, CE_OFFICER.name, 'Added GIS layers: ' + selected.map(layer => layer.name).join(', '))
  res.redirect(CE + '/layers#added-layers')
})

router.post(CE + '/layers/:layerId/remove', (req, res) => {
  removeGisLayerOrigin(req, req.params.layerId, 'commissioned')
  res.redirect(CE + '/layers#added-layers')
})


router.get(CE + '/review', (req, res) => {
  const commission = getCommission(req)
  if (commission.stage === 'not-started') return res.redirect(CE + '/create-brief')
  const numbered = numberCommission(commission)
  renderCommissionPage(req, res, 'review', 'review', {
    paragraphs: numbered.paragraphs,
    comments: numbered.comments,
    openCount: commission.comments.filter(comment => !comment.resolved).length,
    history: commission.history.slice().reverse()
  })
})

router.post(CE + '/review/comments', (req, res) => {
  const commission = getCommission(req)
  const text = ceText(req.body._comment)
  if (!text) {
    ceSetErrors(req, { comment: 'Enter a comment' })
    return res.redirect(CE + '/review#add-comment')
  }
  const index = commission.report.paragraphs.findIndex(paragraph => paragraph.id === req.body._anchor)
  const comment = {
    id: ceNextId('c', commission.comments),
    author: CE_OFFICER.name,
    at: ceNow(),
    anchor: index >= 0 ? commission.report.paragraphs[index].id : null,
    section: index >= 0 ? 'Paragraph ' + (index + 1) : 'General comment',
    text,
    replies: [],
    resolved: false
  }
  commission.comments.push(comment)
  ceLog(commission, CE_OFFICER.name,
    index >= 0 ? 'Added comment on Paragraph ' + (index + 1) : 'Added general comment',
    { text: 'View comment', href: CE + '/review#comment-' + comment.id })
  res.redirect(CE + '/review#comment-' + comment.id)
})

router.post(CE + '/review/comments/:commentId/reply', (req, res) => {
  const commission = getCommission(req)
  const comment = commission.comments.find(candidate => candidate.id === req.params.commentId)
  if (!comment) return res.redirect(CE + '/review')
  const text = ceText(req.body._reply)
  if (!text) {
    ceSetErrors(req, { ['reply-' + comment.id]: 'Enter a reply' })
    return res.redirect(CE + '/review#comment-' + comment.id)
  }
  comment.replies.push({ author: CE_OFFICER.name, at: ceNow(), text })
  ceLog(commission, CE_OFFICER.name, 'Replied to comment on ' + ceCommentLabel(comment),
    { text: 'View comment', href: CE + '/review#comment-' + comment.id })
  res.redirect(CE + '/review#comment-' + comment.id)
})

// Resolving is offered on both Review and Manage source, so it goes back to wherever it came from.
router.post(CE + '/comments/:commentId/resolve', (req, res) => {
  const commission = getCommission(req)
  const comment = commission.comments.find(candidate => candidate.id === req.params.commentId)
  const back = req.body._returnTo === 'source' ? CE + '/source' : CE + '/review'
  if (comment && !comment.resolved) {
    comment.resolved = true
    ceLog(commission, CE_OFFICER.name, 'Resolved comment on ' + ceCommentLabel(comment),
      { text: 'View comment', href: CE + '/review#comment-' + comment.id })
  }
  res.redirect(back + (comment ? '#comment-' + comment.id : ''))
})

router.post(CE + '/review/resolve-all', (req, res) => {
  const commission = getCommission(req)
  const open = commission.comments.filter(comment => !comment.resolved)
  if (open.length) {
    open.forEach(comment => { comment.resolved = true })
    ceLog(commission, CE_OFFICER.name, 'Resolved all comments (' + open.length + ')')
  }
  res.redirect(CE + '/review')
})

// --- Notes ---

router.get(CE + '/notes', (req, res) => {
  const commission = getCommission(req)
  if (commission.stage === 'not-started') return res.redirect(CE + '/create-brief')
  renderCommissionPage(req, res, 'notes', 'review', { notes: commission.notes.slice().reverse() })
})

router.post(CE + '/notes', (req, res) => {
  const commission = getCommission(req)
  const text = ceText(req.body._note)
  if (!text) {
    ceSetErrors(req, { note: 'Enter a note' })
    return res.redirect(CE + '/notes')
  }
  const sentToConsultant = req.body._send === 'consultant'
  commission.notes.push({
    id: ceNextId('n', commission.notes),
    text,
    date: ceTimeZoneFormat({ day: 'numeric', month: 'short', year: 'numeric' }),
    time: ceTimeZoneFormat({ hour: '2-digit', minute: '2-digit' }),
    by: CE_OFFICER.name,
    sentToConsultant
  })
  ceLog(commission, CE_OFFICER.name,
    sentToConsultant ? 'Sent a note to ' + commission.brief.consultant.name : 'Added an internal note',
    { text: 'View notes', href: CE + '/notes' })
  res.redirect(CE + '/notes')
})

// --- Accept and save ---

router.get(CE + '/accept', (req, res) => {
  const commission = getCommission(req)
  if (commission.stage !== 'submitted') return res.redirect(CE + '/review')
  // Until someone has chosen tags, start from the themes the brief asked about.
  const selectedTags = commission.status === 'accepted' || commission.tags.length
    ? commission.tags
    : commission.brief.themes
  renderCommissionPage(req, res, 'accept', 'accept', {
    selectedTags,
    openCount: commission.comments.filter(comment => !comment.resolved).length
  })
})

router.post(CE + '/accept', (req, res) => {
  const commission = getCommission(req)
  if (commission.stage !== 'submitted') return res.redirect(CE + '/review')
  commission.tags = ceThemes(req.body._tags)
  if (commission.status === 'accepted') {
    ceLog(commission, CE_OFFICER.name, 'Updated tags')
  } else {
    commission.status = 'accepted'
    commission.acceptedOn = ceToday()
    ceLog(commission, CE_OFFICER.name, 'Accepted document and added it to the evidence library',
      { text: 'View version', href: CE + '/review' })
  }
  res.redirect(CE + '/source')
})

// --- Manage source ---

router.get(CE + '/source', (req, res) => {
  const commission = getCommission(req)
  if (commission.status !== 'accepted') return res.redirect(CE + '/accept')
  const numbered = numberCommission(commission)
  const report = commission.report
  const slug = (report.title || commission.brief.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  renderCommissionPage(req, res, 'source', 'source', {
    comments: numbered.comments,
    openCount: commission.comments.filter(comment => !comment.resolved).length,
    history: commission.history.slice().reverse(),
    file: report.file || { name: (slug || 'report') + '.pdf', meta: 'Generated from the submitted report' },
    summary: commission.summary || (report.paragraphs[0] && report.paragraphs[0].text) || '',
    layers: commissionLayers(req)
  })
})

// --- Viewing and structuring evidence ---
//
// Linked screens built from Figma frames, with no session state: every page is static content
// from app/data/viewing-structuring-evidence.js, looked up by id.
//   /plan/sources/viewing-structuring                      - landing page
//   /plan/sources/viewing-structuring/documents/:id        - a document, with its tagged passages
//   /plan/sources/viewing-structuring/hearings/:id         - a hearing transcript, the same way
//   /plan/sources/viewing-structuring/evidence-items/:id   - an evidence item's report card
//   /plan/sources/viewing-structuring/lists/:id            - an officer's list of evidence items
//   /plan/sources/viewing-structuring/policy/:id           - a policy citing evidence items
//
// Save, Edit, Remove, Export, Share and the Create links are inert placeholders from the design.
// An unknown id goes back to the landing page.

const VSE = '/plan/sources/viewing-structuring'

const {
  TYPES: VSE_TYPES,
  POLICY_AREAS: VSE_POLICY_AREAS,
  POLICY_SECTIONS: VSE_POLICY_SECTIONS,
  EVIDENCE_ITEMS: VSE_EVIDENCE_ITEMS,
  getSource: getVseSource,
  getEvidenceItem: getVseEvidenceItem,
  getList: getVseList,
  getPolicy: getVsePolicy,
  getPassages: getVsePassages,
  getListSummaries: getVseListSummaries
} = require('./data/viewing-structuring-evidence.js')

// Every screen but the policy sits in the Offices policy area. The other areas have no content,
// so they lead back to the landing page.
function vseAreaSidebar () {
  return [{
    heading: 'Policy areas',
    items: VSE_POLICY_AREAS.map(area => ({ text: area.text, href: VSE, active: area.id === 'offices' }))
  }]
}

function vsePolicySidebar (current) {
  return [{
    heading: 'Policy sections',
    items: VSE_POLICY_SECTIONS.map(section => ({
      text: section.text,
      href: getVsePolicy(section.id) ? VSE + '/policy/' + section.id : VSE,
      active: section.id === current
    }))
  }]
}

function renderVse (res, template, locals) {
  res.render('evidence/viewing-structuring/' + template, Object.assign({
    vse: VSE,
    types: VSE_TYPES,
    evidenceItems: VSE_EVIDENCE_ITEMS,
    sidebarSections: vseAreaSidebar()
  }, locals))
}

router.get(VSE, (req, res) => {
  renderVse(res, 'index', {})
})

for (const kind of ['document', 'hearing']) {
  router.get(VSE + '/' + kind + 's/:id', (req, res) => {
    const source = getVseSource(kind, req.params.id)
    if (!source) return res.redirect(VSE)
    renderVse(res, 'source', {
      source,
      passages: getVsePassages(source),
      evidenceItem: getVseEvidenceItem(source.evidenceItem),
      assignOptions: Object.values(VSE_EVIDENCE_ITEMS).map(item => ({
        value: item.id,
        text: item.ref + ': ' + item.title,
        selected: item.id === source.evidenceItem
      }))
    })
  })
}

router.get(VSE + '/evidence-items/:id', (req, res) => {
  const item = getVseEvidenceItem(req.params.id)
  if (!item) return res.redirect(VSE)
  renderVse(res, 'evidence-item', { item, lists: getVseListSummaries() })
})

router.get(VSE + '/lists/:id', (req, res) => {
  const list = getVseList(req.params.id)
  if (!list) return res.redirect(VSE)
  renderVse(res, 'list', {
    list,
    items: list.items.map(getVseEvidenceItem),
    lists: getVseListSummaries()
  })
})

router.get(VSE + '/policy/:id', (req, res) => {
  const policy = getVsePolicy(req.params.id)
  if (!policy) return res.redirect(VSE)
  renderVse(res, 'policy', {
    // The policy is drafted in the Policy writer, so the header says so, as in the design.
    activeSection: 'policy-writing',
    policy,
    references: policy.clauses.filter(clause => clause.evidence).map(clause => ({
      item: getVseEvidenceItem(clause.evidence),
      type: clause.type
    })),
    sidebarSections: vsePolicySidebar(policy.id)
  })
})

// --- Policy writing prototype ---
//
// Session-backed, three-phase journey, in two independent variants (see PW_VARIANTS) so a user
// can experience either starting from realistic example data ("prefilled") or from a blank
// slate ("blank") — /plan/make links to both. Every route below is namespaced under
// /plan/make/policy-writing/:variant/... so the two never share state:
//   /plan/make/policy-writing/:variant/starting-points/:step   - 7-step "starting points" wizard
//   /plan/make/policy-writing/:variant/topics/...              - aggregate view + create/review topics
//   /plan/make/policy-writing/:variant/write/:topicId          - policy writer drafting workspace
//
// Starting point items are stored in req.session.data.policyStartingPointItems[variant], an
// object keyed by step slug. Topics are stored in req.session.data.policyTopics[variant]. The
// Sources panel in the writer workspace uses static seed data in
// req.session.data.policyWriterSources — shared across both variants since it's read-only
// reference data, never mutated by any route, so there's nothing for the two variants to leak
// into each other. The starting-point-items and topics accessors follow the same
// lazy-deep-clone-on-first-touch pattern as getEvidenceItems above (one clone per variant,
// tracked by a per-variant flag), since the kit merges session-data-defaults.js into a new
// session with a shallow Object.assign.

const PW_VARIANTS = ['prefilled', 'blank']

// Runs before any /plan/make/policy-writing/:variant/... route, so a mistyped or old-bookmarked variant
// segment falls back to the prototype's landing page rather than 404ing or reading undefined
// session data.
router.param('variant', (req, res, next, variant) => {
  if (!PW_VARIANTS.includes(variant)) return res.redirect('/plan/make')
  next()
})

const STARTING_POINT_STEPS = [
  {
    slug: 'adopted-plan-chapters',
    group: 'now',
    navLabel: 'Add adopted plan chapters',
    hint: 'Enter in the chapters in your currently adopted plan, these might be called themes or sections. You do not need to enter in each policy now, this will happen later.',
    itemLabel: 'Adopted plan chapter',
    sourceLabel: 'Adopted plan'
  },
  {
    slug: 'existing-plan-layers',
    group: 'now',
    navLabel: 'Add existing plan layers',
    hint: 'Connect your GIS system to bring in the layers on your adopted plan\'s policies map, such as conservation areas, site allocations or protected views.',
    itemLabel: 'Plan layer',
    sourceLabel: 'Existing plan layer',
    // Layers come from a connected GIS system rather than being typed in: step.html shows the
    // connection form instead of the usual add box. See app/data/gis-layers.js.
    gis: true
  },
  {
    slug: 'existing-data-sources',
    group: 'now',
    navLabel: 'Add existing data sources',
    hint: 'Enter the data sources you currently hold that are relevant to this plan.',
    itemLabel: 'Data source',
    sourceLabel: 'Existing data source'
  },
  {
    slug: 'current-trends',
    group: 'now',
    navLabel: 'Add current trends',
    hint: 'Enter emerging trends you have identified that may need a new policy response.',
    itemLabel: 'Trend',
    sourceLabel: 'New need'
  },
  {
    slug: 'scoping-consultation-themes',
    group: 'next',
    navLabel: 'Add scoping consultation themes',
    hint: 'Enter the themes raised in your scoping consultation.',
    itemLabel: 'Scoping consultation theme',
    sourceLabel: 'Scoping consultation theme'
  },
  {
    slug: 'political-priorities',
    group: 'next',
    navLabel: 'Add political priorities',
    hint: 'Enter the political priorities relevant to this plan.',
    itemLabel: 'Political priority',
    sourceLabel: 'Political priority'
  },
  {
    slug: 'other-plans-policies-strategies',
    group: 'next',
    navLabel: 'Add other plans, policies or strategies',
    hint: 'Enter other plans, policies or strategies this plan needs to align with.',
    itemLabel: 'Plan, policy or strategy',
    sourceLabel: 'Other plan, policy or strategy'
  },
  {
    slug: 'nppf-sds-requirements',
    group: 'next',
    navLabel: 'Add NPPF and SDS requirements',
    hint: 'Enter the NPPF and Spatial Development Strategy requirements relevant to this plan.',
    itemLabel: 'NPPF or SDS requirement',
    sourceLabel: 'NPPF/SDS'
  }
]

// --- GIS layers: one shared collection across the application ---
//
// Layers are added in the starting points (tagged Plan by default) and in Managing commissioned
// evidence (tagged Evidence by default), and can be sources in Policy drafting with starting
// points. Each is stored once in `gisLayers`, keyed by its catalogue id, with the places it was
// added from as `origins`. Removing it from one place removes that origin; the layer goes when
// none are left. Its tag can be switched from anywhere it is listed, through one route. The
// connection itself is simulated — see app/data/gis-layers.js.

const GIS = require('./data/gis-layers.js')
const GIS_LAYERS_SCHEMA_VERSION = 7

function getGisLayers (req) {
  if (req.session.data.gisLayersSchemaVersion !== GIS_LAYERS_SCHEMA_VERSION) {
    req.session.data.gisLayers = JSON.parse(JSON.stringify(sessionDataDefaults.gisLayers))
    req.session.data.gisLayersOwned = true
    req.session.data.gisLayersSchemaVersion = GIS_LAYERS_SCHEMA_VERSION
  }
  if (!req.session.data.gisLayersOwned) {
    req.session.data.gisLayers = JSON.parse(JSON.stringify(req.session.data.gisLayers || []))
    req.session.data.gisLayersOwned = true
  }
  return req.session.data.gisLayers
}

function findGisLayer (req, id) {
  return getGisLayers(req).find(layer => layer.id === id)
}

// Adds a catalogue layer, or records another place it was added from if it's already in the
// collection. An existing layer keeps the tag it has: someone may have switched it.
function addGisLayer (req, id, type, origin) {
  const source = GIS.getCatalogueLayer(id)
  if (!source) return null
  const layers = getGisLayers(req)
  let layer = layers.find(candidate => candidate.id === id)
  if (!layer) {
    layer = Object.assign({}, source, { type, origins: [] })
    layers.push(layer)
  }
  if (!layer.origins.includes(origin)) layer.origins.push(origin)
  return layer
}

function removeGisLayerOrigin (req, id, origin) {
  const layers = getGisLayers(req)
  const index = layers.findIndex(layer => layer.id === id)
  if (index === -1) return
  layers[index].origins = layers[index].origins.filter(candidate => candidate !== origin)
  if (!layers[index].origins.length) layers.splice(index, 1)
}

// What templates show for a layer: its tag, the tag it would switch to, and where it came from.
function gisLayerView (layer) {
  const type = GIS.LAYER_TYPES[layer.type] || GIS.LAYER_TYPES.evidence
  return Object.assign({}, layer, {
    typeLabel: type.label,
    otherType: type.other,
    otherLabel: GIS.LAYER_TYPES[type.other].label,
    originLabels: layer.origins.map(GIS.describeOrigin)
  })
}

// Validates the "Connect your GIS system" form. The API key is never kept, only whether one
// was given.
function readGisConnection (body) {
  const serviceType = GIS.getGisServiceType(body._serviceType) ? body._serviceType : ''
  const endpoint = (body._endpoint || '').trim()
  const errors = {}
  if (!serviceType) errors.serviceType = 'Select the type of GIS service'
  if (!endpoint) {
    errors.endpoint = 'Enter the endpoint URL for your GIS service'
  } else {
    let url = null
    try { url = new URL(endpoint) } catch (error) {}
    if (!url) errors.endpoint = 'Enter the endpoint URL in the correct format, like https://gis.example.gov.uk/arcgis/rest/services/PoliciesMap/MapServer'
    else if (url.protocol !== 'https:') errors.endpoint = 'The endpoint URL must start with https://'
  }
  if (Object.keys(errors).length) return { errors, values: { serviceType, endpoint } }
  return {
    connection: {
      serviceType,
      endpoint,
      hasApiKey: Boolean((body._apiKey || '').trim()),
      connectedAt: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })
    }
  }
}

// Errors from the connect and add forms survive the redirect in session data, cleared once shown.
function setGisErrors (req, errors, values) {
  req.session.data.gisErrors = { errors, values: values || {} }
}

// Everything partials/gis/macro.njk's gisConnect needs, for a page that adds layers from
// `catalogue`. `addedIds` are the layers this place has already added, shown ticked.
function gisConnectLocals (req, { action, connection, catalogue, addedIds, intro }) {
  const stored = req.session.data.gisErrors || { errors: {}, values: {} }
  delete req.session.data.gisErrors
  return {
    action,
    intro,
    connection,
    serviceType: connection ? GIS.getGisServiceType(connection.serviceType) : null,
    serviceTypes: GIS.GIS_SERVICE_TYPES,
    layers: connection ? GIS.getCatalogue(catalogue).map(layer => Object.assign({ added: addedIds.includes(layer.id) }, layer)) : [],
    // The same layers in their folders, as the source map groups them, for the checkbox lists.
    groups: connection ? gisGroupLayers(GIS.getCatalogue(catalogue).map(layer => Object.assign({ added: addedIds.includes(layer.id) }, layer))) : [],
    errors: stored.errors,
    errorList: Object.keys(stored.errors).map(id => ({ text: stored.errors[id], href: '#' + id })),
    values: stored.values
  }
}

function gisGroupLayers (layers) {
  const groups = []
  layers.forEach(layer => {
    let group = groups.find(candidate => candidate.name === layer.group)
    if (!group) groups.push(group = { name: layer.group, layers: [] })
    group.layers.push(layer)
  })
  return groups
}

// Only a path on this site, so a crafted form can't send someone elsewhere.
function gisReturnTo (value, fallback) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : fallback
}

// --- Map data ---
//
// A layer's features as GeoJSON, for the map component (partials/gis/map.njk, initGisMap).
// Only catalogue layers are served, so this never fetches an address someone typed in. A real
// COMPASS layer is fetched from the City's ArcGIS server once and kept in memory for the life of
// the process, simplified a little for drawing; an invented layer gets generated, illustrative
// shapes. Proxying rather than fetching in the browser works from wherever the prototype is
// deployed, and saves every page view re-downloading large layers.
const gisGeoJSONCache = new Map()

// How far a simplified line may stray, in degrees, scaled to how far the layer reaches: about
// 2m for City layers, invisible at that scale; about 40m for London-wide boundaries and 150m for
// national ones, which are otherwise megabytes (UK Local Authorities is 15MB unsimplified).
const GIS_NATIONAL_LAYERS = ['compass-boundaryline-2', 'compass-boundaryline-5', 'compass-boundaryline-7']

function gisSimplification (layer) {
  if (GIS_NATIONAL_LAYERS.includes(layer.id)) return '0.002'
  if (layer.group === 'Boundaries') return '0.0005'
  if (layer.features > 400) return '0.00005'
  return '0.00002'
}

function gisQueryUrl (layer, offset, orderBy) {
  const params = new URLSearchParams({
    where: '1=1',
    outFields: '*',
    outSR: '4326',
    f: 'geojson',
    geometryPrecision: '6',
    maxAllowableOffset: gisSimplification(layer)
  })
  if (offset) params.set('resultOffset', String(offset))
  if (orderBy) params.set('orderByFields', orderBy)
  return (layer.dataUrl || layer.url) + '/query?' + params.toString()
}

async function gisFetchJSON (url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error('Map server responded ' + response.status)
  return response.json()
}

// The server returns at most 1,000 features a query and flags `exceededTransferLimit` when there
// are more (none of the catalogue does at present, but the City Plan's "Heights" had 1,405). Then the layer is read again in pages, ordered
// by its object id: without an order, pages overlap and some features never come back. Capped,
// so a server that never stops flagging can't loop forever.
async function gisFetchAllFeatures (layer) {
  const first = await gisFetchJSON(gisQueryUrl(layer))
  if (!first || first.type !== 'FeatureCollection') throw new Error('Map server returned no features')
  if (!first.exceededTransferLimit) return first

  const info = await gisFetchJSON((layer.dataUrl || layer.url) + '?f=json')
  const idField = ((info && info.fields) || []).find(field => field.type === 'esriFieldTypeOID')
  if (!idField) throw new Error('Map server layer has no object id to page by')
  const collection = Object.assign({}, first, { features: [] })
  delete collection.exceededTransferLimit
  for (let page = 0; page < 20; page++) {
    const data = await gisFetchJSON(gisQueryUrl(layer, collection.features.length, idField.name))
    if (!data || data.type !== 'FeatureCollection') throw new Error('Map server returned no features')
    collection.features.push(...data.features)
    if (!data.exceededTransferLimit || !data.features.length) break
  }
  return collection
}

router.get('/gis-layers/:layerId/geojson', async (req, res) => {
  const layer = GIS.getCatalogueLayer(req.params.layerId)
  if (!layer) return res.status(404).json({ error: 'No such layer' })
  if (!layer.url) return res.json(GIS.generateIllustrativeGeoJSON(layer))

  if (gisGeoJSONCache.has(layer.id)) return res.json(gisGeoJSONCache.get(layer.id))
  try {
    const data = await gisFetchAllFeatures(layer)
    gisGeoJSONCache.set(layer.id, data)
    res.json(data)
  } catch (error) {
    console.error('Could not load map layer ' + layer.id + ':', error.message)
    res.status(502).json({ error: 'The City of London map server could not be reached' })
  }
})

// What a map's checkbox list shows for each layer: everything gisLayerView gives, plus whether
// its shapes are made up.
function gisMapRows (layers) {
  return layers.map(layer => Object.assign(gisLayerView(Object.assign({ origins: [] }, layer)), {
    illustrative: !layer.url
  }))
}

// Switch a layer between Plan and Evidence, from wherever it is listed.
router.post('/gis-layers/:layerId/type', (req, res) => {
  const layer = findGisLayer(req, req.params.layerId)
  if (layer && GIS.LAYER_TYPES[req.body._type]) layer.type = req.body._type
  res.redirect(gisReturnTo(req.body._returnTo, '/'))
})


// --- GIS layer library ---
//
// /plan/sources/gis-layers: every layer in the shared gisLayers collection, as Policy layers (tag
// `plan`) or Evidence base layers (tag `evidence`), with a map preview and metadata. Layers added
// here have the origin 'library'; layers added in the starting points or commissioned evidence
// show up here too, because there is one collection. A layer's linked policies are `policyRefs`
// on the layer itself. Descriptions and versions come from GIS.LAYER_DETAILS (invented) or, for a
// layer added from an external source, from the layer. "Add to Local Plan timetable stage" and
// "See connected consultation responses" are inert placeholders from the sketch.
const GL = '/plan/sources/gis-layers'
const GL_TABS = {
  policy: { slug: 'policy', type: 'plan', title: 'Policy layers', other: 'evidence' },
  evidence: { slug: 'evidence', type: 'evidence', title: 'Evidence base layers', other: 'policy' }
}
const GL_PLAN = 'City Plan 2040'
const GL_NOT_PUBLISHED = 'Not yet published'

router.param('glTab', (req, res, next, glTab) => {
  if (!GL_TABS[glTab]) return res.redirect(GL + '/policy')
  next()
})

function glTabForType (type) {
  return type === 'evidence' ? GL_TABS.evidence : GL_TABS.policy
}

function glFormatDate (iso) {
  if (!iso) return 'Not recorded'
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })
}

function glToday () {
  return new Date().toISOString().slice(0, 10)
}

// The plan's chapters (policy areas), in plan order.
function glChapterNames () {
  return Array.from(new Set(POLICIES.map(policy => policy.policyArea)))
}

// A connection as a form value: `chapter:<policy area>` or `policy:<ref>`.
function glReadLink (value) {
  const match = /^(chapter|policy):(.+)$/.exec(String(value || ''))
  if (!match) return null
  if (match[1] === 'chapter') return glChapterNames().includes(match[2]) ? { kind: 'chapter', ref: match[2] } : null
  return POLICIES.some(policy => policy.ref === match[2]) ? { kind: 'policy', ref: match[2] } : null
}

// The library's connection to a GIS database, kept apart from the starting points' and the
// commission's. Starts unconnected.
function getGisLibraryConnection (req) {
  return req.session.data.gisLibraryConnection || null
}

// Everything a library card shows for a layer.
function glLayerView (layer) {
  const details = GIS.LAYER_DETAILS[layer.id] || {}
  const versions = (layer.versions || details.versions || [{ version: '1.0.0', created: layer.addedAt || null, publishedWith: null }])
    .map(version => Object.assign({}, version, {
      createdLabel: glFormatDate(version.created),
      publishedLabel: version.publishedWith || GL_NOT_PUBLISHED
    }))
  const policies = (layer.policyRefs || []).map(ref => {
    const policy = POLICIES.find(candidate => candidate.ref === ref)
    return { ref, title: policy ? policy.title : '', area: policy ? policy.policyArea : '' }
  })
  const wholeChapters = layer.chapters || []
  // What the layer is connected with, by chapter in plan order: the whole chapter, single
  // policies in it, or both.
  const connections = glChapterNames()
    .filter(name => wholeChapters.includes(name) || policies.some(policy => policy.area === name))
    .map(name => ({
      chapter: name,
      whole: wholeChapters.includes(name),
      policies: policies.filter(policy => policy.area === name)
    }))
  return Object.assign(gisLayerView(Object.assign({ origins: [] }, layer)), {
    description: layer.description || details.description || '',
    current: versions[0],
    previous: versions.slice(1),
    policies,
    connections,
    plan: GL_PLAN,
    // Only catalogue layers have shapes to preview; a layer from an external source has none.
    hasPreview: Boolean(GIS.getCatalogueLayer(layer.id)),
    illustrative: !layer.url,
    sourceLabel: layer.external ? 'External source' + (layer.source ? ': ' + layer.source : '') : (layer.origins || []).map(GIS.describeOrigin).join(', ')
  })
}

// The "Layer type" checkboxes, `glTypes`, are a sticky kit field. Unset means both. The form's
// hidden `_unchecked` lets unticking one be stored; unticking both makes the kit delete the field,
// so it falls back to both, as a filter with nothing selected usually does.
function glTypes (req) {
  const stored = req.session.data.glTypes
  if (stored === undefined) return Object.keys(GIS.LAYER_TYPES)
  return asArray(stored).filter(type => GIS.LAYER_TYPES[type])
}

function glFilters (req) {
  return {
    types: glTypes(req),
    year: req.session.data.glYear || '',
    published: req.session.data.glPublished || '',
    policy: req.session.data.glPolicy || ''
  }
}

function glMatches (view, filters) {
  if (!filters.types.includes(view.type)) return false
  if (filters.year && !(view.current.created || '').startsWith(filters.year)) return false
  if (filters.published && view.current.publishedLabel !== filters.published) return false
  if (filters.policy === 'none') return !view.connections.length
  const link = glReadLink(filters.policy)
  if (link && link.kind === 'chapter' && !view.connections.some(connection => connection.chapter === link.ref)) return false
  if (link && link.kind === 'policy' && !view.policies.some(policy => policy.ref === link.ref)) return false
  return true
}

function glSelectItems (values, selected, allLabel) {
  return [{ value: '', text: allLabel, selected: !selected }].concat(values.map(value => ({
    value: value.value, text: value.text, selected: value.value === selected
  })))
}

// Where a layer's card is, to come back to after acting on it.
function glLayerHref (layer) {
  return GL + '#layer-' + layer.id
}

// The old per-type addresses: show just that type.
router.get(GL + '/:glTab', (req, res) => {
  req.session.data.glTypes = [GL_TABS[req.params.glTab].type]
  res.redirect(GL)
})

router.get(GL, (req, res) => {
  const all = getGisLayers(req).map(glLayerView)

  // The year and policy options come from every layer, so ticking a layer type never removes the
  // option that is selected. A stored value no layer has any more is ignored.
  const years = Array.from(new Set(all.map(view => (view.current.created || '').slice(0, 4)).filter(Boolean))).sort().reverse()
  // Each chapter any layer is connected with, followed by the single policies in it that are.
  const linkedRefs = Array.from(new Set([].concat(...all.map(view => view.policies.map(policy => policy.ref)))))
  const linkedChapters = Array.from(new Set([].concat(...all.map(view => view.connections.map(connection => connection.chapter)))))
  const policyOptions = [].concat(...glChapterNames().filter(name => linkedChapters.includes(name)).map(name =>
    [{ value: 'chapter:' + name, text: name + ' chapter' }].concat(POLICIES
      .filter(policy => policy.policyArea === name && linkedRefs.includes(policy.ref))
      .map(policy => ({ value: 'policy:' + policy.ref, text: policy.ref + ' ' + policy.title })))
  )).concat([{ value: 'none', text: 'Not connected to any' }])
  const filters = glFilters(req)
  if (!years.includes(filters.year)) filters.year = ''
  if (!policyOptions.some(option => option.value === filters.policy)) filters.policy = ''
  const layers = all.filter(view => glMatches(view, filters))

  // With one type ticked, new layers are added as that type; otherwise as policy layers.
  const addTab = filters.types.length === 1 ? glTabForType(filters.types[0]) : GL_TABS.policy

  res.render('evidence/gis-layers/index', {
    layers,
    total: all.length,
    filters,
    filtered: filters.types.length !== Object.keys(GIS.LAYER_TYPES).length || Boolean(filters.year || filters.published || filters.policy),
    typeItems: Object.keys(GL_TABS).map(slug => ({
      value: GL_TABS[slug].type, text: GL_TABS[slug].title, checked: filters.types.includes(GL_TABS[slug].type)
    })),
    yearItems: glSelectItems(years.map(year => ({ value: year, text: year })), filters.year, 'Any year'),
    publishedItems: glSelectItems(GIS.PUBLISHED_WITH.concat([GL_NOT_PUBLISHED]).map(stage => ({ value: stage, text: stage })), filters.published, 'Any stage'),
    policyItems: glSelectItems(policyOptions, filters.policy, 'Any policy or chapter'),
    addTab,
    returnTo: GL
  })
})

// --- Add from a GIS database ---
// Under the tab it was started from, so layers come in with that tab's tag. The tab is in the
// path because the shared gisConnect forms post to `action` + /connect etc. with no extra fields.

function glAddGisHref (tab) {
  return GL + '/' + tab.slug + '/add/gis'
}

router.get(GL + '/:glTab/add/gis', (req, res) => {
  const tab = GL_TABS[req.params.glTab]
  const connection = getGisLibraryConnection(req)
  res.render('evidence/gis-layers/add-gis', {
    tab,
    otherTab: GL_TABS[tab.other],
    gis: gisConnectLocals(req, {
      action: glAddGisHref(tab),
      connection,
      catalogue: GIS.catalogueFor(connection, 'compass'),
      addedIds: getGisLayers(req).map(layer => layer.id),
      intro: 'Connect the GIS system that holds your plan\'s spatial data. You can then choose which of its layers to bring into the library.'
    })
  })
})

router.post(GL + '/:glTab/add/gis/connect', (req, res) => {
  const tab = GL_TABS[req.params.glTab]
  const result = readGisConnection(req.body)
  if (result.errors) {
    setGisErrors(req, result.errors, result.values)
    return res.redirect(glAddGisHref(tab) + '#gis-connect')
  }
  req.session.data.gisLibraryConnection = result.connection
  res.redirect(glAddGisHref(tab) + '#gis-layers')
})

router.post(GL + '/:glTab/add/gis/disconnect', (req, res) => {
  req.session.data.gisLibraryConnection = null
  res.redirect(glAddGisHref(GL_TABS[req.params.glTab]) + '#gis-connect')
})

router.post(GL + '/:glTab/add/gis/layers', (req, res) => {
  const tab = GL_TABS[req.params.glTab]
  const connection = getGisLibraryConnection(req)
  if (!connection) return res.redirect(glAddGisHref(tab))
  const catalogue = GIS.getCatalogue(GIS.catalogueFor(connection, 'compass'))
  const selected = asArray(req.body._layers).map(id => catalogue.find(layer => layer.id === id)).filter(Boolean)
  if (!selected.length) {
    setGisErrors(req, { layers: 'Select at least one layer to add' })
    return res.redirect(glAddGisHref(tab) + '#gis-layers')
  }
  selected.forEach(source => {
    const layer = addGisLayer(req, source.id, tab.type, 'library')
    if (layer && !layer.addedAt) layer.addedAt = glToday()
  })
  res.redirect(GL)
})

// --- Add from an external source ---
// Uploads keep only the file name: the form isn't multipart and nothing is stored.

router.get(GL + '/:glTab/add/external', (req, res) => {
  const stored = req.session.data.glExternalErrors || { errors: {}, values: {} }
  delete req.session.data.glExternalErrors
  const tab = GL_TABS[req.params.glTab]
  res.render('evidence/gis-layers/add-external', {
    tab,
    errors: stored.errors,
    errorList: Object.keys(stored.errors).map(id => ({ text: stored.errors[id], href: '#' + id })),
    values: Object.assign({ type: tab.type }, stored.values)
  })
})

router.post(GL + '/:glTab/add/external', (req, res) => {
  const tab = GL_TABS[req.params.glTab]
  const values = {
    name: (req.body._name || '').trim(),
    description: (req.body._description || '').trim(),
    type: GIS.LAYER_TYPES[req.body._type] ? req.body._type : '',
    file: (req.body._file || '').trim(),
    url: (req.body._url || '').trim()
  }
  const errors = {}
  if (!values.name) errors.name = 'Enter a name for the layer'
  if (!values.type) errors.type = 'Select whether this is a policy layer or an evidence base layer'
  if (!values.file && !values.url) errors.file = 'Upload a file or enter the address of the data'
  if (values.url) {
    let url = null
    try { url = new URL(values.url) } catch (error) {}
    if (!url || url.protocol !== 'https:') errors.url = 'Enter an address that starts with https://'
  }
  if (Object.keys(errors).length) {
    req.session.data.glExternalErrors = { errors, values }
    return res.redirect(GL + '/' + tab.slug + '/add/external')
  }
  getGisLayers(req).push({
    id: 'external-' + Date.now(),
    name: values.name,
    group: 'External source',
    geometry: 'Unknown',
    features: null,
    type: values.type,
    origins: ['library'],
    external: true,
    source: values.file || values.url,
    description: values.description,
    policyRefs: [],
    chapters: [],
    addedAt: glToday(),
    versions: [{ version: '1.0.0', created: glToday(), publishedWith: null }]
  })
  res.redirect(GL)
})

// --- Add to a policy or chapter ---
// A layer can be connected with a whole chapter (`chapters`, policy area names) or with single
// policies (`policyRefs`). The form value is `chapter:<area>` or `policy:<ref>`. The page follows
// Policy drafting's "Add sources": the existing connections, then a keyword search with filters
// whose results are ticked and added together.
const GL_LINK_RESULTS_PER_PAGE = 10
const GL_LINK_KINDS = [
  { value: 'chapter', text: 'Whole chapter' },
  { value: 'policy', text: 'Policy' }
]

// Everything a layer can be connected with: each chapter, followed by its policies, in plan order.
function glLinkCandidates () {
  return [].concat(...glChapterNames().map(name => [{
    value: 'chapter:' + name,
    kind: 'chapter',
    kindLabel: 'Whole chapter',
    ref: '',
    name: name + ' chapter',
    chapter: name,
    haystack: (name + ' chapter').toLowerCase()
  }].concat(POLICIES.filter(policy => policy.policyArea === name).map(policy => ({
    value: 'policy:' + policy.ref,
    kind: 'policy',
    kindLabel: 'Policy',
    ref: policy.ref,
    name: policy.title,
    chapter: name,
    haystack: (policy.ref + ' ' + policy.title + ' ' + name).toLowerCase()
  })))))
}

// The same AND-of-words rule as the library search, then the chapter and type filters.
function glSearchLinks (filters) {
  const words = String(filters.query || '').toLowerCase().split(/\s+/).filter(Boolean)
  return glLinkCandidates().filter(candidate =>
    words.every(word => candidate.haystack.includes(word)) &&
    (!filters.chapter || candidate.chapter === filters.chapter) &&
    (!filters.kind || candidate.kind === filters.kind))
}

// Type-ahead terms (initSuggestSearch). Chapters are 'Topic's so they're offered first.
let glLinkTerms = null
function glLinkSearchTerms () {
  if (!glLinkTerms) {
    glLinkTerms = glChapterNames().map(name => ({ term: name, kind: 'Topic', label: 'Chapter' }))
      .concat(POLICIES.map(policy => ({ term: policy.ref + ' ' + policy.title, kind: 'Policy', label: 'Policy' })))
  }
  return glLinkTerms
}

function glIsLinked (layer, value) {
  const link = glReadLink(value)
  if (!link) return false
  return ((link.kind === 'chapter' ? layer.chapters : layer.policyRefs) || []).includes(link.ref)
}

function glLinkPageUrl (layer, page, extra) {
  const params = []
  const pageNumber = parseInt(page, 10)
  if (pageNumber > 1) params.push('_page=' + pageNumber)
  if (extra) params.push(extra)
  return GL + '/layers/' + layer.id + '/policy' + (params.length ? '?' + params.join('&') : '')
}

// Search and filters are sticky (glLink*, kept apart from the library's own glPolicy filter); the
// page number is "_page" so a new search starts from the first page.
router.get(GL + '/layers/:layerId/policy', (req, res) => {
  const layer = findGisLayer(req, req.params.layerId)
  if (!layer) return res.redirect(GL)
  const session = req.session.data
  const chapters = glChapterNames()
  const filters = {
    query: session.glLinkSearch || '',
    chapter: chapters.includes(session.glLinkChapter) ? session.glLinkChapter : '',
    kind: GL_LINK_KINDS.some(kind => kind.value === session.glLinkKind) ? session.glLinkKind : ''
  }
  const searched = Object.values(filters).some(Boolean)
  const results = searched ? glSearchLinks(filters) : []
  const pageCount = Math.max(1, Math.ceil(results.length / GL_LINK_RESULTS_PER_PAGE))
  const page = Math.min(pageCount, Math.max(1, parseInt(req.query._page, 10) || 1))
  const start = (page - 1) * GL_LINK_RESULTS_PER_PAGE

  const view = glLayerView(layer)
  // The connections table: a chapter connected as a whole, then any single policies in it.
  const existing = [].concat(...view.connections.map(connection =>
    (connection.whole ? [{ value: 'chapter:' + connection.chapter, kindLabel: 'Whole chapter', ref: '', name: connection.chapter + ' chapter', chapter: connection.chapter }] : [])
      .concat(connection.policies.map(policy => ({ value: 'policy:' + policy.ref, kindLabel: 'Policy', ref: policy.ref, name: policy.title, chapter: connection.chapter })))))

  res.render('evidence/gis-layers/policy', {
    layer: view,
    existing,
    filters,
    searched,
    results: results.slice(start, start + GL_LINK_RESULTS_PER_PAGE)
      .map(result => Object.assign({ added: glIsLinked(layer, result.value) }, result)),
    resultCount: results.length,
    firstResult: results.length ? start + 1 : 0,
    lastResult: Math.min(start + GL_LINK_RESULTS_PER_PAGE, results.length),
    page,
    pageCount,
    chapters,
    kinds: GL_LINK_KINDS,
    searchTermsJson: JSON.stringify(glLinkSearchTerms()),
    addedCount: parseInt(req.query._added, 10) || 0,
    pageUrl: glLinkPageUrl(layer),
    backHref: glLayerHref(layer)
  })
})

// "Add selected": every ticked result in one go. Anything already connected is skipped, so the
// banner's count is what was actually added.
router.post(GL + '/layers/:layerId/policy', (req, res) => {
  const layer = findGisLayer(req, req.params.layerId)
  if (!layer) return res.redirect(GL)
  let added = 0
  asArray(req.body._links).forEach(value => {
    const link = glReadLink(value)
    if (!link || glIsLinked(layer, value)) return
    const key = link.kind === 'chapter' ? 'chapters' : 'policyRefs'
    if (!layer[key]) layer[key] = []
    layer[key].push(link.ref)
    added++
  })
  res.redirect(glLinkPageUrl(layer, req.body._page, added ? '_added=' + added : ''))
})

// Used from the library card and from the add page, so it goes back to whichever sent it.
router.post(GL + '/layers/:layerId/links/remove', (req, res) => {
  const layer = findGisLayer(req, req.params.layerId)
  if (!layer) return res.redirect(GL)
  const link = glReadLink(req.body._link)
  if (link) {
    const key = link.kind === 'chapter' ? 'chapters' : 'policyRefs'
    layer[key] = (layer[key] || []).filter(ref => ref !== link.ref)
  }
  res.redirect(gisReturnTo(req.body._returnTo, glLayerHref(layer)))
})

const EXISTING_DOCUMENTS = [
  'SHLAA 2025', 'Brownfield register v2.0', 'Housing needs assessment study',
  'Strategic Flood Risk Assessment', 'Employment Land Review'
]

function findStartingPointStep (slug) {
  return STARTING_POINT_STEPS.find(step => step.slug === slug)
}

// The kit merges session-data-defaults.js under any *existing* session data
// (Object.assign({}, sessionDataDefaults, req.session.data)), so a browser session that started
// before the policy-writing prototype had prefilled/blank variants still has
// policyStartingPointItems/policyTopics in the old flat (non-variant) shape — the top-level key
// already exists, so the fresh nested defaults never get merged in. Detect that legacy/malformed
// shape here and reseed from the current defaults, rather than silently reading `undefined` off
// the old shape (which otherwise renders as "no content" for every variant).
// A structural presence check (e.g. "does .prefilled exist?") isn't reliable here: an earlier,
// narrower version of this repair could itself leave behind a *truthy but empty* .prefilled/
// .blank object (e.g. `{}`, added onto an old flat-shaped session by code that blindly did
// `current[variant] || {}`), which then passes any "does it exist" check forever without ever
// containing real seed data. An explicit schema version sidesteps that whole class of bug:
// anything not stamped with the current version is fully reseeded, no structural guessing.
const POLICY_WRITING_SESSION_SCHEMA_VERSION = 2
// Starting points are versioned on their own, so adding a step (and its seed) reseeds them
// without also throwing away the topics a tester has built. 3 added existing plan layers; 4 their
// GIS connection, which is reset with them because the layers come from it; 5 the real COMPASS
// layers.
const POLICY_STARTING_POINTS_SCHEMA_VERSION = 8

function ensureStartingPointItemsShape (req) {
  if (req.session.data.policyStartingPointItemsSchemaVersion !== POLICY_STARTING_POINTS_SCHEMA_VERSION) {
    req.session.data.policyStartingPointItems = JSON.parse(JSON.stringify(sessionDataDefaults.policyStartingPointItems))
    req.session.data.policyStartingPointItemsOwned = { prefilled: true, blank: true }
    req.session.data.policyGisConnection = JSON.parse(JSON.stringify(sessionDataDefaults.policyGisConnection))
    req.session.data.policyGisConnectionOwned = { prefilled: true, blank: true }
    req.session.data.policyStartingPointItemsSchemaVersion = POLICY_STARTING_POINTS_SCHEMA_VERSION
  }
}

// The GIS connection for a variant, or null. Shares the starting points' schema stamp, and is
// deep-cloned on first touch like every other seeded object.
function getGisConnection (req, variant) {
  ensureStartingPointItemsShape(req)
  if (!req.session.data.policyGisConnectionOwned) req.session.data.policyGisConnectionOwned = {}
  if (!req.session.data.policyGisConnection) req.session.data.policyGisConnection = {}
  if (!req.session.data.policyGisConnectionOwned[variant]) {
    const seeded = req.session.data.policyGisConnection[variant]
    req.session.data.policyGisConnection[variant] = seeded ? JSON.parse(JSON.stringify(seeded)) : null
    req.session.data.policyGisConnectionOwned[variant] = true
  }
  return req.session.data.policyGisConnection[variant]
}

function setGisConnection (req, variant, connection) {
  getGisConnection(req, variant)
  req.session.data.policyGisConnection[variant] = connection
}

function ensurePolicyTopicsShape (req) {
  if (req.session.data.policyTopicsSchemaVersion !== POLICY_WRITING_SESSION_SCHEMA_VERSION) {
    req.session.data.policyTopics = JSON.parse(JSON.stringify(sessionDataDefaults.policyTopics))
    req.session.data.policyTopicsOwned = { prefilled: true, blank: true }
    req.session.data.policyTopicsSchemaVersion = POLICY_WRITING_SESSION_SCHEMA_VERSION
  }
}

function getStartingPointItems (req, variant, stepSlug) {
  ensureStartingPointItemsShape(req)
  if (!req.session.data.policyStartingPointItemsOwned) {
    req.session.data.policyStartingPointItemsOwned = {}
  }
  if (!req.session.data.policyStartingPointItemsOwned[variant]) {
    req.session.data.policyStartingPointItems[variant] = JSON.parse(JSON.stringify(req.session.data.policyStartingPointItems[variant] || {}))
    req.session.data.policyStartingPointItemsOwned[variant] = true
  }
  if (!req.session.data.policyStartingPointItems[variant][stepSlug]) {
    req.session.data.policyStartingPointItems[variant][stepSlug] = []
  }
  return req.session.data.policyStartingPointItems[variant][stepSlug]
}

function getPolicyTopics (req, variant) {
  ensurePolicyTopicsShape(req)
  if (!req.session.data.policyTopicsOwned) {
    req.session.data.policyTopicsOwned = {}
  }
  if (!req.session.data.policyTopicsOwned[variant]) {
    req.session.data.policyTopics[variant] = JSON.parse(JSON.stringify(req.session.data.policyTopics[variant] || []))
    req.session.data.policyTopicsOwned[variant] = true
  }
  return req.session.data.policyTopics[variant]
}

function getTopic (req, variant, topicId) {
  return getPolicyTopics(req, variant).find(topic => topic.id === topicId)
}

function getPolicyWriterSources (req) {
  if (!req.session.data.policyWriterSourcesOwned) {
    req.session.data.policyWriterSources = JSON.parse(JSON.stringify(req.session.data.policyWriterSources || []))
    req.session.data.policyWriterSourcesOwned = true
  }
  return req.session.data.policyWriterSources
}

// Builds the three-group sidebar (shared status vocabulary: Completed/In progress/Not started,
// shown via the status icons in partials/icons/status-icon.html) for every page across the
// starting-points and create-topics phases.
function buildStartingPointsSidebar (req, variant, activeHref) {
  const base = '/plan/make/policy-writing/' + variant

  const stepNavItem = step => {
    const href = base + '/starting-points/' + step.slug
    const complete = getStartingPointItems(req, variant, step.slug).length > 0
    return {
      text: step.navLabel,
      href,
      active: href === activeHref,
      status: complete ? 'Completed' : 'Not started'
    }
  }

  return [
    {
      heading: 'Policy starting points - now',
      items: STARTING_POINT_STEPS.filter(step => step.group === 'now').map(stepNavItem)
    },
    {
      heading: 'Policy starting points - next',
      items: STARTING_POINT_STEPS.filter(step => step.group === 'next').map(stepNavItem)
    },
    {
      heading: 'Create topics',
      items: [
        { text: 'Review starting points', href: base + '/topics/review-starting-points', active: activeHref === base + '/topics/review-starting-points' },
        { text: 'Create topics', href: base + '/topics/new', active: activeHref === base + '/topics/new' },
        { text: 'Review topics', href: base + '/topics', active: activeHref === base + '/topics' }
      ]
    }
  ]
}

// --- Starting points wizard: one shared set of handlers for all 8 steps ---
//
// The wizard runs in two places: the policy-writing variants, and Make your plan's scoping
// activities. A `journey` is either a variant or SCOPING_JOURNEY, and says where the items are
// kept, where the GIS connection is kept and which URL the steps live under. Each place
// registers its own routes onto the handlers below and renders its own page shell around
// policy-writing/starting-points/partials/step-body.html.

const SCOPING_JOURNEY = 'scoping'

function spBase (journey) {
  return journey === SCOPING_JOURNEY ? PM + '/scoping-activities' : '/plan/make/policy-writing/' + journey + '/starting-points'
}

// Make your plan keeps its starting points in projectManagement, so its statuses can be derived
// from that one object like every other task's.
function spItems (req, journey, stepSlug) {
  if (journey !== SCOPING_JOURNEY) return getStartingPointItems(req, journey, stepSlug)
  const state = getProjectManagement(req)
  if (!state.startingPoints[stepSlug]) state.startingPoints[stepSlug] = []
  return state.startingPoints[stepSlug]
}

function spConnection (req, journey) {
  return journey === SCOPING_JOURNEY ? getProjectManagement(req).gisConnection : getGisConnection(req, journey)
}

function spSetConnection (req, journey, connection) {
  if (journey === SCOPING_JOURNEY) getProjectManagement(req).gisConnection = connection
  else setGisConnection(req, journey, connection)
}

// Everything the step body needs, for either page shell. Null for an unknown step.
function spStepLocals (req, journey, slug) {
  const step = findStartingPointStep(slug)
  if (!step) return null
  const items = spItems(req, journey, step.slug)
  return Object.assign({
    step,
    items,
    editItem: req.query.edit ? items.find(item => item.id === req.query.edit) : null,
    spBase: spBase(journey)
  }, step.gis ? gisStepLocals(req, journey, items) : {})
}

router.get('/plan/make/policy-writing/:variant/starting-points/:step', (req, res) => {
  const { variant } = req.params
  const locals = spStepLocals(req, variant, req.params.step)
  if (!locals) return res.redirect(spBase(variant) + '/' + STARTING_POINT_STEPS[0].slug)

  res.render('policy-writing/starting-points/step', Object.assign(locals, {
    variant,
    continueHref: '/plan/make/policy-writing/' + variant + '/topics/review-starting-points',
    backHref: '/plan/make',
    sidebarSections: buildStartingPointsSidebar(req, variant, spBase(variant) + '/' + locals.step.slug)
  }))
})

// --- Existing plan layers: the (simulated) GIS connection ---
//
// Layers added here go into the shared gisLayers collection, tagged Plan, with the origin
// 'starting-points:<journey>'; each is also a starting point item carrying its layerId.

const GIS_STEP = 'existing-plan-layers'

function gisStepHref (journey) {
  return spBase(journey) + '/' + GIS_STEP
}

function gisStepLocals (req, journey, items) {
  const layers = {}
  getGisLayers(req).forEach(layer => { layers[layer.id] = gisLayerView(layer) })
  return {
    gis: gisConnectLocals(req, {
      action: gisStepHref(journey),
      connection: spConnection(req, journey),
      catalogue: GIS.catalogueFor(spConnection(req, journey), 'compass'),
      addedIds: items.map(item => item.layerId).filter(Boolean),
      intro: 'Connect the GIS system that holds your adopted plan\'s policies map. You can then choose which of its layers to bring in as starting points. They are added as Plan layers.'
    }),
    gisLayerById: layers,
    gisReturnTo: gisStepHref(journey) + '#added-layers'
  }
}

function spConnect (req, res, journey) {
  const result = readGisConnection(req.body)
  if (result.errors) {
    setGisErrors(req, result.errors, result.values)
    return res.redirect(gisStepHref(journey) + '#gis-connect')
  }
  spSetConnection(req, journey, result.connection)
  res.redirect(gisStepHref(journey) + '#gis-layers')
}

// Disconnecting keeps the layers already added: they are starting points now, not live data.
function spDisconnect (req, res, journey) {
  spSetConnection(req, journey, null)
  res.redirect(gisStepHref(journey) + '#gis-connect')
}

function spAddLayers (req, res, journey) {
  const connection = spConnection(req, journey)
  if (!connection) return res.redirect(gisStepHref(journey))
  const items = spItems(req, journey, GIS_STEP)
  const catalogue = GIS.getCatalogue(GIS.catalogueFor(connection, 'compass'))
  const selected = asArray(req.body._layers).map(id => catalogue.find(layer => layer.id === id)).filter(Boolean)
  if (!selected.length) {
    setGisErrors(req, { layers: 'Select at least one layer to add' })
    return res.redirect(gisStepHref(journey) + '#gis-layers')
  }
  selected.forEach(layer => {
    addGisLayer(req, layer.id, 'plan', 'starting-points:' + journey)
    if (items.some(item => item.layerId === layer.id)) return
    items.push({ id: 'psp-' + Date.now() + '-' + layer.id, text: layer.name, layerId: layer.id })
  })
  res.redirect(gisStepHref(journey) + '#added-layers')
}

function spSaveItem (req, res, journey) {
  const step = findStartingPointStep(req.params.step)
  if (!step) return res.redirect(spBase(journey) + '/' + STARTING_POINT_STEPS[0].slug)

  const items = spItems(req, journey, step.slug)
  const text = (req.body.itemText || '').trim()

  if (text) {
    if (req.body.itemId) {
      const existing = items.find(item => item.id === req.body.itemId)
      if (existing) existing.text = text
    } else {
      items.push({ id: 'psp-' + Date.now(), text })
    }
  }

  res.redirect(spBase(journey) + '/' + step.slug)
}

function spRemoveItem (req, res, journey) {
  const step = findStartingPointStep(req.params.step)
  if (step) {
    const items = spItems(req, journey, step.slug)
    const index = items.findIndex(item => item.id === req.params.itemId)
    if (index !== -1) {
      // A layer leaves the shared collection only if nowhere else added it too.
      if (items[index].layerId) removeGisLayerOrigin(req, items[index].layerId, 'starting-points:' + journey)
      items.splice(index, 1)
    }
  }
  res.redirect(spBase(journey) + '/' + req.params.step)
}

router.post('/plan/make/policy-writing/:variant/starting-points/' + GIS_STEP + '/connect', (req, res) => spConnect(req, res, req.params.variant))
router.post('/plan/make/policy-writing/:variant/starting-points/' + GIS_STEP + '/disconnect', (req, res) => spDisconnect(req, res, req.params.variant))
router.post('/plan/make/policy-writing/:variant/starting-points/' + GIS_STEP + '/layers', (req, res) => spAddLayers(req, res, req.params.variant))
router.post('/plan/make/policy-writing/:variant/starting-points/:step', (req, res) => spSaveItem(req, res, req.params.variant))
router.post('/plan/make/policy-writing/:variant/starting-points/:step/:itemId/remove', (req, res) => spRemoveItem(req, res, req.params.variant))

// --- Review starting points: aggregate table across all 8 steps ---

router.get('/plan/make/policy-writing/:variant/topics/review-starting-points', (req, res) => {
  const { variant } = req.params
  const rows = []
  STARTING_POINT_STEPS.forEach(step => {
    getStartingPointItems(req, variant, step.slug).forEach(item => {
      rows.push({
        id: item.id,
        text: item.text,
        stepSlug: step.slug,
        sourceLabel: step.sourceLabel,
        status: 'Not started'
      })
    })
  })

  res.render('policy-writing/topics/review-starting-points', {
    variant,
    rows,
    sidebarSections: buildStartingPointsSidebar(req, variant, '/plan/make/policy-writing/' + variant + '/topics/review-starting-points')
  })
})

router.post('/plan/make/policy-writing/:variant/topics/review-starting-points/:sourceStep/:itemId/remove', (req, res) => {
  const { variant } = req.params
  const step = findStartingPointStep(req.params.sourceStep)
  if (step) {
    const items = getStartingPointItems(req, variant, step.slug)
    const index = items.findIndex(item => item.id === req.params.itemId)
    if (index !== -1) items.splice(index, 1)
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/review-starting-points')
})

// --- Topics list ---

router.get('/plan/make/policy-writing/:variant/topics', (req, res) => {
  const { variant } = req.params
  res.render('policy-writing/topics/index', {
    variant,
    topics: getPolicyTopics(req, variant),
    sidebarSections: buildStartingPointsSidebar(req, variant, '/plan/make/policy-writing/' + variant + '/topics')
  })
})

// --- Create topics ---

router.get('/plan/make/policy-writing/:variant/topics/new', (req, res) => {
  const { variant } = req.params
  res.render('policy-writing/topics/new', {
    variant,
    startingPointGroups: STARTING_POINT_STEPS.map(step => ({
      step,
      items: getStartingPointItems(req, variant, step.slug)
    })),
    sidebarSections: buildStartingPointsSidebar(req, variant, '/plan/make/policy-writing/' + variant + '/topics/new')
  })
})

router.post('/plan/make/policy-writing/:variant/topics/new', (req, res) => {
  const { variant } = req.params
  const topics = getPolicyTopics(req, variant)
  const name = (req.body.topicName || '').trim()

  if (name) {
    const selectedRefs = asArray(req.body.startingPoints)
    const sources = selectedRefs.map(ref => {
      const [stepSlug, itemId] = ref.split('::')
      const step = findStartingPointStep(stepSlug)
      const item = step && getStartingPointItems(req, variant, stepSlug).find(candidate => candidate.id === itemId)
      if (!step || !item) return null
      return { id: 'src-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), label: item.text + ' (' + step.sourceLabel + ')' }
    }).filter(Boolean)

    topics.push({
      id: 'topic-' + Date.now(),
      name,
      assignedTo: '',
      brief: (req.body.brief || '').trim(),
      desiredImpact: '',
      sources,
      examplePolicies: [],
      evidenceNotes: '',
      linkedEvidence: [],
      additionalEvidenceNeeds: '',
      chapterTitle: '',
      explanatoryText: '',
      policyBlocks: [],
      policyHistory: [],
      latestNote: null
    })
  }

  res.redirect('/plan/make/policy-writing/' + variant + (req.body.action === 'add-another' ? '/topics/new' : '/topics'))
})

// --- Review topics: single-topic detail ---

router.get('/plan/make/policy-writing/:variant/topics/:topicId', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (!topic) return res.redirect('/plan/make/policy-writing/' + variant + '/topics')

  res.render('policy-writing/topics/show', {
    variant,
    topic,
    existingDocuments: EXISTING_DOCUMENTS,
    sidebarSections: buildStartingPointsSidebar(req, variant, '/plan/make/policy-writing/' + variant + '/topics')
  })
})

router.post('/plan/make/policy-writing/:variant/topics/:topicId', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (topic) {
    topic.name = (req.body.topicName || topic.name).trim()
    topic.brief = req.body.brief || ''
    topic.desiredImpact = req.body.desiredImpact || ''
    topic.evidenceNotes = req.body.evidenceNotes || ''
    topic.additionalEvidenceNeeds = req.body.additionalEvidenceNeeds || ''
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

router.get('/plan/make/policy-writing/:variant/topics/:topicId/assigned-to', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (!topic) return res.redirect('/plan/make/policy-writing/' + variant + '/topics')
  res.render('policy-writing/topics/assigned-to', { variant, topic })
})

router.post('/plan/make/policy-writing/:variant/topics/:topicId/assigned-to', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (topic) topic.assignedTo = (req.body.assignedTo || '').trim()
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

router.post('/plan/make/policy-writing/:variant/topics/:topicId/sources', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  const label = (req.body.sourceLabel || '').trim()
  if (topic && label) {
    topic.sources.push({ id: 'src-' + Date.now(), label })
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

router.post('/plan/make/policy-writing/:variant/topics/:topicId/sources/:sourceId/remove', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (topic) {
    topic.sources = topic.sources.filter(source => source.id !== req.params.sourceId)
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

router.post('/plan/make/policy-writing/:variant/topics/:topicId/example-policies', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  const label = (req.body.examplePolicyLabel || '').trim()
  if (topic && label) {
    topic.examplePolicies.push({ id: 'ep-' + Date.now(), label })
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

router.post('/plan/make/policy-writing/:variant/topics/:topicId/example-policies/:policyId/remove', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (topic) {
    topic.examplePolicies = topic.examplePolicies.filter(policy => policy.id !== req.params.policyId)
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

// Evidence can be linked either by picking an existing document from the dropdown, or by
// choosing a file to upload. The prototype kit's default body parser doesn't process file
// uploads, so — consistent with the "Policy writer" workspace's decorative rich-text toolbar —
// the file input is present but not wired up; only the "link to existing document" path
// actually records a linked-evidence entry.
router.post('/plan/make/policy-writing/:variant/topics/:topicId/linked-evidence', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  const label = (req.body.existingDocument || '').trim()
  if (topic && label) {
    topic.linkedEvidence.push({ id: 'le-' + Date.now(), label })
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/topics/' + req.params.topicId)
})

// --- Policy writer workspace ---

router.get('/plan/make/policy-writing/:variant/write/:topicId', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (!topic) return res.redirect('/plan/make/policy-writing/' + variant + '/topics')

  const sources = getPolicyWriterSources(req)
  const requestedKinds = asArray(req.query.sourceType)
  const activeKinds = requestedKinds.length ? requestedKinds : ['policy', 'evidence', 'comment']

  res.render('policy-writing/write/index', {
    variant,
    topic,
    sources: sources.filter(source => activeKinds.includes(source.kind)),
    totalSourceCount: sources.length,
    activeKinds
  })
})

// Shared by both routes below so that clicking "Add policy block" (a submit button with its
// own formaction, inside the same form) saves whatever the user has already typed before
// appending a new block, rather than discarding it.
function saveWorkspaceFields (topic, body) {
  topic.chapterTitle = body.chapterTitle || ''
  topic.explanatoryText = body.explanatoryText || ''

  const submittedBlocks = body.policyBlocks || {}
  topic.policyBlocks.forEach((block, index) => {
    const submitted = submittedBlocks[index]
    if (submitted) {
      block.title = submitted.title || ''
      block.detail = submitted.detail || ''
    }
  })
}

router.post('/plan/make/policy-writing/:variant/write/:topicId', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (topic) saveWorkspaceFields(topic, req.body)
  res.redirect('/plan/make/policy-writing/' + variant + '/write/' + req.params.topicId)
})

router.post('/plan/make/policy-writing/:variant/write/:topicId/policy-blocks', (req, res) => {
  const { variant } = req.params
  const topic = getTopic(req, variant, req.params.topicId)
  if (topic) {
    saveWorkspaceFields(topic, req.body)
    topic.policyBlocks.push({ id: 'block-' + Date.now(), title: '', detail: '' })
  }
  res.redirect('/plan/make/policy-writing/' + variant + '/write/' + req.params.topicId)
})

// --- Examination - inspector view prototype ---
//
// An external (non-LPA-staff) view of the submitted Local Plan for an independent planning
// inspector: a sidebar showing the plan's chapters (policy areas) and policies, and a
// paragraph-by-paragraph viewer for each policy's text with its related evidence, consultation
// representations and NPPF/SDS policy references. See app/data/plan-paragraphs.js for the
// paragraph and NPPF/SDS content this prototype adds on top of policies.js and
// evidence-excerpts.js.

// One sidebar section per chapter (policy area), each policy in it linking to its first
// paragraph. activePolicyRef highlights whichever policy the current page belongs to.
// Housing comes first: it is the worked example, so it is where an inspector should start.
// Only the sidebar is reordered; the plan's own order (POLICY_AREAS) is unchanged elsewhere.
const EXAMINATION_SIDEBAR_AREAS = ['Housing'].concat(POLICY_AREAS.filter(area => area !== 'Housing'))

function buildLocalPlanSidebarSections (activePolicyRef) {
  return EXAMINATION_SIDEBAR_AREAS.map(area => ({
    heading: area,
    items: getPoliciesForArea(area).map(policy => ({
      text: policy.ref + ' ' + policy.title,
      href: '/plan/view/examination/paragraphs/' + policy.ref.toLowerCase() + '-1',
      active: policy.ref === activePolicyRef
    }))
  }))
}

// Related evidence, consultation representations and NPPF/SDS references for a policy,
// normalised into one shape so the right-hand resource panel doesn't need to know which kind
// it's showing. Content is at policy level, not paragraph level, since none of the underlying
// data (evidence-excerpts.js, policies.js's consultationResponses, plan-paragraphs.js) is
// broken down any finer than that. Returned as separate lists (rather than one flat list the
// template would need to group by kind) plus "all" for the resource panel, which doesn't care
// which kind an item is.
function buildRelatedResources (policy, paragraphId) {
  // officerComment reuses the same commentary Gateway 2 progress check shows under a source/
  // evidence item (app/data/gateway-2-progress.js) — one officer's read of an evidence item
  // shouldn't read differently depending which prototype it's viewed from. Only evidence has
  // one today; representations and NPPF/SDS references fall back to "No officer comment" in
  // the template.
  //
  // A policy with its own lists in POLICY_RESOURCES (plan-paragraphs.js) uses those instead.
  const curated = POLICY_RESOURCES[policy.ref] || {}
  const fromCurated = (items, prefix) => items.map((item, index) => ({
    id: prefix + index,
    title: item.title,
    meta: item.ref || '',
    text: item.text,
    caveat: item.caveat,
    officerComment: item.officerComment
  }))

  const evidence = curated.evidence ? fromCurated(curated.evidence, 'evidence-') : EVIDENCE_EXCERPTS
    .filter(excerpt => excerpt.policyRefs.includes(policy.ref))
    .map((excerpt, index) => ({
      id: 'evidence-' + index,
      title: excerpt.source,
      meta: excerpt.ref,
      text: excerpt.text,
      officerComment: getEvidenceOfficerNote(excerpt)
    }))

  // Grouped by theme rather than shown as individual representations — each theme carries the
  // total representations count (policies.js's themeCount) plus the individual comments sample
  // for it, shown when the theme is opened in the resource viewer.
  const responsesByTheme = new Map()
  ;(curated.representations || policy.consultationResponses || []).forEach(response => {
    if (!responsesByTheme.has(response.theme)) {
      responsesByTheme.set(response.theme, { theme: response.theme, count: response.themeCount, responses: [] })
    }
    responsesByTheme.get(response.theme).responses.push(response)
  })

  const representations = Array.from(responsesByTheme.values()).map((group, index) => {
    const id = 'representation-' + index
    return {
      id,
      title: group.theme,
      meta: group.count + (group.count === 1 ? ' representation' : ' representations'),
      responses: group.responses,
      href: '/plan/view/examination/paragraphs/' + paragraphId + '/representations/' + id
    }
  })

  const nationalPolicy = curated.nationalPolicy ? fromCurated(curated.nationalPolicy, 'national-policy-') : NATIONAL_POLICY_REFERENCES
    .filter(reference => reference.policyRefs.includes(policy.ref))
    .map((reference, index) => ({
      id: 'national-policy-' + index,
      title: reference.source,
      meta: reference.ref,
      text: reference.text
    }))

  return {
    evidence,
    representations,
    nationalPolicy,
    // Only items with something to show get a panel in the resource viewer.
    all: evidence.concat(representations, nationalPolicy).filter(item => item.text || item.responses)
  }
}

router.get('/plan/view/examination', (req, res) => {
  res.render('examination-inspector-view/index.html', {
    sidebarSections: buildLocalPlanSidebarSections()
  })
})

router.get('/plan/view/examination/paragraphs/:id', (req, res) => {
  const index = PLAN_PARAGRAPHS.findIndex(paragraph => paragraph.id === req.params.id)
  if (index === -1) return res.redirect('/plan/view/examination')

  const paragraph = PLAN_PARAGRAPHS[index]
  const policy = POLICIES.find(policy => policy.ref === paragraph.policyRef)

  res.render('examination-inspector-view/paragraphs/show.html', {
    paragraph,
    previousParagraph: PLAN_PARAGRAPHS[index - 1] || null,
    nextParagraph: PLAN_PARAGRAPHS[index + 1] || null,
    relatedResources: buildRelatedResources(policy, paragraph.id),
    sidebarSections: buildLocalPlanSidebarSections(paragraph.policyRef),
    // A fixed set of the City's COMPASS layers for the policy's area (MAP_LAYERS_BY_AREA).
    mapLayers: gisMapRows(GIS.getMapLayersForArea(paragraph.policyArea))
  })
})

// A theme's full representations list — reached via "See all representations" from the
// paragraph's resource viewer. Representations are policy-level data (like the rest of
// buildRelatedResources), but the route is nested under the paragraph the user came from so
// the back link returns them to exactly where they were reading.
router.get('/plan/view/examination/paragraphs/:id/representations/:themeId', (req, res) => {
  const index = PLAN_PARAGRAPHS.findIndex(paragraph => paragraph.id === req.params.id)
  if (index === -1) return res.redirect('/plan/view/examination')

  const paragraph = PLAN_PARAGRAPHS[index]
  const policy = POLICIES.find(policy => policy.ref === paragraph.policyRef)
  const theme = buildRelatedResources(policy, paragraph.id).representations
    .find(representation => representation.id === req.params.themeId)

  if (!theme) return res.redirect('/plan/view/examination/paragraphs/' + paragraph.id)

  res.render('examination-inspector-view/representations/show.html', {
    paragraph,
    theme,
    sidebarSections: buildLocalPlanSidebarSections(paragraph.policyRef)
  })
})

// --- Policy writer v2 ---
//
// A second take on the drafting workspace: evidence and the policy draft side by side on a
// wider page, with a draggable divider between them. See CLAUDE.md.
//
// Slug note: this lives at /plan/make/policy-side-by-side, NOT nested under /plan/make/policy-writing/. Nested, the
// "v2" segment would be captured by router.param('variant', ...) above and bounced back to the
// policy-writing landing page. As a sibling path it is still caught by the activeSection
// middleware's startsWith('/plan/make') branch at the top of this file, which is what we
// want — v2 sits under "Policy writing" in the nav rather than adding a fifth nav item.

const POLICY_WRITER_V2_SCHEMA_VERSION = 6

// Same reasoning as ensurePolicyTopicsShape above: the kit merges session-data-defaults.js into
// a session with a shallow Object.assign, so an existing session whose top-level key is already
// present never picks up changes to the nested seed. The version stamp repairs those sessions
// outright rather than trying to patch them field by field.
function ensurePolicyWriterV2Shape (req) {
  if (req.session.data.policyWriterV2SchemaVersion !== POLICY_WRITER_V2_SCHEMA_VERSION) {
    req.session.data.policyWriterV2Chapter =
      JSON.parse(JSON.stringify(sessionDataDefaults.policyWriterV2Chapter))
    req.session.data.policyWriterV2ChapterOwned = true
    req.session.data.policyWriterV2SchemaVersion = POLICY_WRITER_V2_SCHEMA_VERSION
  }
}

// Deep-clone-on-first-touch, as everywhere else in this file. The sentinel is a plain boolean
// rather than the per-variant object getPolicyTopics uses, because v2 has no blank/prefilled
// split — there is only one journey.
function getV2Chapter (req) {
  ensurePolicyWriterV2Shape(req)
  if (!req.session.data.policyWriterV2ChapterOwned) {
    req.session.data.policyWriterV2Chapter =
      JSON.parse(JSON.stringify(req.session.data.policyWriterV2Chapter || {}))
    req.session.data.policyWriterV2ChapterOwned = true
  }
  return req.session.data.policyWriterV2Chapter
}

function getV2Policies (req) {
  return getV2Chapter(req).policies || []
}

function getV2Policy (req, policyId) {
  return getV2Policies(req).find(policy => policy.id === policyId)
}

const v2PolicyUrl = policyId => '/plan/make/policy-side-by-side/chapter/' + policyId

// The chapter's policies as a sidebar, using the shared side navigation component so status
// icons and the active-item treatment match the other prototypes (see CLAUDE.md).
function buildV2Sidebar (req, activePolicyId) {
  const chapter = getV2Chapter(req)

  return [
    {
      heading: 'Policies in this chapter',
      items: (chapter.policies || []).map(policy => ({
        text: (policy.ref ? policy.ref + ' ' : '') + (policy.title || 'Untitled policy'),
        href: v2PolicyUrl(policy.id),
        active: policy.id === activePolicyId,
        status: policy.status
      }))
    }
  ]
}

// Shared by every POST submitted from the draft form, so that "Add a policy block" and
// "Insert template" don't silently discard whatever the user has just typed — same reason
// saveWorkspaceFields exists for v1. The typeof guards mean a future button can submit a
// subset of the fields without blanking the rest.
function saveV2DraftFields (policy, body) {
  if (typeof body.policyRef === 'string') policy.ref = body.policyRef.trim()
  if (typeof body.policyTitle === 'string') policy.title = body.policyTitle.trim()
  if (typeof body.draftText === 'string') policy.draft = body.draftText
  if (policy.draft && policy.draft.trim() && policy.status === 'Not started') {
    policy.status = 'In progress'
  }
}

router.get('/plan/make/policy-side-by-side/chapter', (req, res) => {
  const policies = getV2Policies(req)
  if (!policies.length) return res.render('policy-writing-v2/chapter/index', { chapter: getV2Chapter(req), policy: null })
  res.redirect(v2PolicyUrl(policies[0].id))
})

// Declared before /chapter/:policyId would ever see it — but it's a sibling path, not a child,
// so it could never be captured by that route anyway.
router.get('/plan/make/policy-side-by-side/chapter-preview', (req, res) => {
  const chapter = getV2Chapter(req)
  const policies = chapter.policies || []
  res.render('policy-writing-v2/chapter-preview/index', {
    chapter,
    draftedCount: policies.filter(policy => policy.draft && policy.draft.trim()).length,
    sourceCount: policies.reduce((total, policy) => total + (policy.sources || []).length, 0)
  })
})

router.get('/plan/make/policy-side-by-side/chapter/:policyId', (req, res) => {
  const chapter = getV2Chapter(req)
  const policy = getV2Policy(req, req.params.policyId)
  if (!policy) return res.redirect('/plan/make/policy-side-by-side/chapter')

  const sources = policy.sources || []
  // Which source the middle pane is showing. Read from the query string so each row in the
  // sources rail can be a plain link, and so the choice survives a POST-redirect-GET.
  const selectedSource =
    sources.find(source => source.id === req.query.source) || sources[0] || null

  res.render('policy-writing-v2/chapter/index', {
    chapter,
    policy,
    selectedSource,
    selectedDocument: getEvidenceDocument(selectedSource),
    // The drag-to-view path renders client-side, so it needs the extracts too — attached here
    // rather than in the session, which holds only what the user actually owns.
    sourcesJson: JSON.stringify(sources.map(source => Object.assign({}, source, {
      document: getEvidenceDocument(source)
    }))),
    sidebarSections: buildV2Sidebar(req, policy.id),
    templates: POLICY_TEMPLATES,
    draftedCount: (chapter.policies || []).filter(item => item.draft && item.draft.trim()).length,
    // Serialised once and shared by both the search modal and the draft check — it's the
    // largest thing on the page, so don't emit it twice. Note getSearchableEvidence folds in
    // whatever the user has tagged in the evidence prototype, so this corpus varies with that
    // prototype's session state.
    searchableEvidenceJson: JSON.stringify(getSearchableEvidence(getEvidenceItems(req))),
    searchTermsJson: JSON.stringify(getSearchTerms())
  })
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/details', (req, res) => {
  const chapter = getV2Chapter(req)
  chapter.title = req.body.chapterTitleV2 || ''
  chapter.explanatoryText = req.body.explanatoryTextV2 || ''
  res.redirect(v2PolicyUrl(req.params.policyId))
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/draft', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  if (policy) saveV2DraftFields(policy, req.body)
  res.redirect(v2PolicyUrl(req.params.policyId))
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/policies', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  if (policy) saveV2DraftFields(policy, req.body)

  const newPolicy = {
    id: 'pw2-policy-' + Date.now(),
    ref: '',
    title: '',
    status: 'Not started',
    draft: '',
    sources: [],
    notes: []
  }
  getV2Policies(req).push(newPolicy)
  res.redirect(v2PolicyUrl(newPolicy.id))
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/template', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  const template = getPolicyTemplate(req.body.templateId)
  if (policy && template) {
    saveV2DraftFields(policy, req.body)
    policy.draft = policy.draft && policy.draft.trim()
      ? policy.draft.replace(/\s+$/, '') + '\n\n' + template.text
      : template.text
    if (policy.status === 'Not started') policy.status = 'In progress'
  }
  res.redirect(v2PolicyUrl(req.params.policyId))
})

// Handles both ways a source can arrive: the search modal's multi-select payload, and a single
// manual add. The modal's fields are named _selected[...] because the kit's session middleware
// skips anything starting with "_" — so a payload of full evidence excerpts never ends up
// duplicated into req.session.data, while Express still parses it into req.body.
router.post('/plan/make/policy-side-by-side/chapter/:policyId/sources', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  if (policy) {
    if (!policy.sources) policy.sources = []
    const incoming = []

    const selected = req.body._selected
    if (selected) {
      Object.keys(selected).forEach(key => {
        const entry = selected[key] || {}
        if (entry.text) {
          incoming.push({
            text: entry.text,
            source: entry.source || '',
            ref: entry.ref || '',
            policyRefs: (entry.policyRefs || '').split(',').map(ref => ref.trim()).filter(Boolean)
          })
        }
      })
    }

    if ((req.body.sourceText || '').trim()) {
      incoming.push({
        text: req.body.sourceText.trim(),
        source: (req.body.sourceTitle || '').trim(),
        ref: (req.body.sourceRef || '').trim(),
        policyRefs: []
      })
    }

    incoming.forEach((entry, index) => {
      // De-duplicate on the excerpt text, which is what identifies a passage across the
      // corpus — the same paragraph can arrive with different ids from different routes.
      const alreadyAdded = policy.sources.some(source => source.text === entry.text)
      if (!alreadyAdded) {
        policy.sources.push(Object.assign({ id: 'pw2-src-' + Date.now() + '-' + index }, entry))
      }
    })
  }
  res.redirect(v2PolicyUrl(req.params.policyId))
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/sources/:sourceId/remove', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  if (policy && policy.sources) {
    policy.sources = policy.sources.filter(source => source.id !== req.params.sourceId)
  }
  res.redirect(v2PolicyUrl(req.params.policyId))
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/notes', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  const text = (req.body.noteText || '').trim()
  if (policy && text) {
    if (!policy.notes) policy.notes = []
    policy.notes.push({
      id: 'pw2-note-' + Date.now(),
      author: 'You',
      date: 'Just now',
      text
    })
  }
  res.redirect(v2PolicyUrl(req.params.policyId))
})

router.post('/plan/make/policy-side-by-side/chapter/:policyId/notes/:noteId/remove', (req, res) => {
  const policy = getV2Policy(req, req.params.policyId)
  if (policy && policy.notes) {
    policy.notes = policy.notes.filter(note => note.id !== req.params.noteId)
  }
  res.redirect(v2PolicyUrl(req.params.policyId))
})


// A single evidence excerpt on its own page, for reading alongside the workspace in a second
// window. A GET at /source/ (singular) so it can't collide with the /sources/ POST routes.
router.get('/plan/make/policy-side-by-side/chapter/:policyId/source/:sourceId', (req, res) => {
  const chapter = getV2Chapter(req)
  const policy = getV2Policy(req, req.params.policyId)
  if (!policy) return res.redirect('/plan/make/policy-side-by-side/chapter')

  const source = (policy.sources || []).find(item => item.id === req.params.sourceId)
  if (!source) return res.redirect(v2PolicyUrl(policy.id))

  res.render('policy-writing-v2/source/index', {
    chapter,
    policy,
    source,
    document: getEvidenceDocument(source)
  })
})

// --- Gateway 2 progress check prototype ---
//
// A second, standalone view for planning inspectors, alongside Examination - inspector view but
// independent of it: a "Plan Progress" page listing every chapter (policy area) and every
// evidence base document with its current status, each with a "View" link through to a page for
// that item. Reuses the same chapters (policies.js's policy areas) and evidence base
// (documents.js) as Examination - inspector view rather than a second plan structure — status
// values themselves are illustrative content added by gateway-2-progress.js, since neither
// existing data source carries one. Like Examination - inspector view, this has no
// `activeSection` wiring: it's an external-viewer prototype with no standard site nav, just the
// title-only appExternalHeader.

// Verified against GOV.UK Frontend's actual govuk-tag modifiers (grey, green, purple, red,
// orange, teal, magenta, yellow, turquoise, pink, plus default/blue via no modifier) — same
// rendering pattern as the existing tagColours[tag] usage elsewhere (e.g. evidence-card.html).
// 'Completed' (as opposed to 'Complete') is the chapter detail table's standardised-vocabulary
// wording for the same underlying colour, reusing this map rather than adding a second one.
const CHAPTER_STATUS_COLOURS = {
  'Not started': 'grey',
  'Brief prepared': '',
  'In progress': 'turquoise',
  Drafted: 'purple',
  Complete: 'green',
  Completed: 'green'
}
const EVIDENCE_STATUS_COLOURS = {
  'Not yet procured': 'grey',
  'In procurement': '',
  'Draft received': 'turquoise',
  'Accepted version': 'green'
}

// Hrefs are pre-encoded here, not with a Nunjucks urlencode filter, for the same reason
// POLICY_AREA_LINKS is pre-encoded above.
router.get('/plan/view/gateway-2-progress-check', (req, res) => {
  const chapters = POLICY_AREAS.map(area => ({
    name: area,
    status: getChapterStatus(area),
    href: '/plan/view/gateway-2-progress-check/chapters/' + encodeURIComponent(area)
  }))

  const evidence = Object.keys(DOCUMENTS).map(source => ({
    name: source,
    status: getEvidenceStatus(source),
    lastUpdated: DOCUMENTS[source].date,
    href: '/plan/view/gateway-2-progress-check/evidence/' + encodeURIComponent(source)
  }))

  res.render('gateway-2-progress-check/index.html', {
    chapters,
    evidence,
    chapterStatusColours: CHAPTER_STATUS_COLOURS,
    evidenceStatusColours: EVIDENCE_STATUS_COLOURS,
    planTimeline: getPlanTimeline()
  })
})

// The chapter's Sources/Evidence/Responses/Policy Text sections, built entirely from data and
// helpers already used elsewhere in this file rather than a second, chapter-specific corpus.
// Hrefs are pre-encoded/pre-resolved here rather than in the template, same reason as elsewhere
// in this file (POLICY_AREA_LINKS, the index route above) — an evidence excerpt's source isn't
// always one of documents.js's DOCUMENTS, so its href is null when there's nothing to link to.
function buildChapterResources (area) {
  const policies = getPoliciesForArea(area)
  const policyRefs = policies.map(policy => policy.ref)

  const sources = Object.values(DOCUMENTS)
    .filter(doc => doc.policyArea === area)
    .map(doc => Object.assign({
      href: '/plan/view/gateway-2-progress-check/evidence/' + encodeURIComponent(doc.source),
      officerNote: getSourceOfficerNote(doc.source)
    }, doc))

  const evidence = EVIDENCE_EXCERPTS
    .filter(excerpt => excerpt.policyRefs.some(ref => policyRefs.includes(ref)))
    .map(excerpt => Object.assign({
      href: DOCUMENTS[excerpt.source]
        ? '/plan/view/gateway-2-progress-check/evidence/' + encodeURIComponent(excerpt.source)
        : null,
      officerNote: getEvidenceOfficerNote(excerpt)
    }, excerpt))

  // Grouped into themes the same way as Examination - inspector view (buildRelatedResources,
  // reused per policy below) rather than a second, independent grouping — a theme should look
  // the same wherever an inspector encounters it. policyRef/policyTitle are added here because
  // this list spans every policy in the chapter, unlike buildRelatedResources's single-policy
  // callers, which don't need to say which policy a theme belongs to.
  const representations = policies.flatMap(policy =>
    buildRelatedResources(policy, policy.ref.toLowerCase() + '-1').representations
      .map(theme => Object.assign({ policyRef: policy.ref, policyTitle: policy.title }, theme)))

  const paragraphs = PLAN_PARAGRAPHS.filter(paragraph => paragraph.policyArea === area)

  // Each policy's full wording, where POLICY_TEXT (plan-paragraphs.js) has it — currently the
  // Housing chapter. The template shows these as expandable sections in place of `paragraphs`.
  const policyTexts = policies
    .filter(policy => POLICY_TEXT[policy.ref])
    .map(policy => ({ ref: policy.ref, title: policy.title, isStrategic: policy.isStrategic, body: POLICY_TEXT[policy.ref] }))

  // A chapter written out in full in gateway-2-progress.js (CHAPTER_CONTENT) replaces the
  // derived lists. Its evidence is grouped by document (`extracts` plus one officer note), so
  // the template checks for `extracts` to tell the two shapes apart.
  const content = getChapterContent(area)
  const policyTitles = {}
  policies.forEach(policy => { policyTitles[policy.ref] = policy.title })

  return {
    sources: content.sources || sources,
    evidence: content.evidence || evidence,
    representations: content.representations
      ? content.representations.map(theme => Object.assign({
        policyTitle: policyTitles[theme.policyRef],
        meta: theme.count + ' representations'
      }, theme))
      : representations,
    paragraphs,
    policyTexts
  }
}

router.get('/plan/view/gateway-2-progress-check/chapters/:area', (req, res) => {
  const area = req.params.area
  if (!POLICY_AREAS.includes(area)) return res.redirect('/plan/view/gateway-2-progress-check')

  const status = getChapterStatus(area)
  const policies = getPoliciesForArea(area)

  const policyStatuses = {}
  policies.forEach(policy => {
    policyStatuses[policy.ref] = getPolicyStatus(status, policy.hasSummary)
  })

  res.render('gateway-2-progress-check/chapters/show.html', {
    area,
    status,
    statusColours: CHAPTER_STATUS_COLOURS,
    policies,
    policyStatuses,
    officers: getChapterOfficers(area),
    brief: getChapterBrief(area),
    auditLog: getChapterAuditLog(area),
    stageStatuses: getStageStatuses(status),
    resources: buildChapterResources(area),
    // A fixed set of the City's COMPASS layers for this chapter (MAP_LAYERS_BY_AREA).
    mapLayers: gisMapRows(GIS.getMapLayersForArea(area))
  })
})

router.get('/plan/view/gateway-2-progress-check/evidence/:source', (req, res) => {
  const source = req.params.source
  if (!DOCUMENTS[source]) return res.redirect('/plan/view/gateway-2-progress-check')

  res.render('gateway-2-progress-check/evidence/show.html', {
    document: getDocument(source),
    status: getEvidenceStatus(source),
    statusColours: EVIDENCE_STATUS_COLOURS
  })
})

// --- Statement of compliance prototype ---
//
// For the local planning authority (not an external viewer, unlike Examination - inspector
// view and Gateway 2 progress check, so this carries the standard site nav): a checklist of the
// legislative requirements a statement of compliance must evidence, each with a status and a
// link through to that requirement's evidence (an audit log of what's been done, via the
// shared appTimeline partial — see app/data/statement-of-compliance.js for the status/history
// model this prototype shares with Gateway 2's audit logs).
//
// Two variants, same pattern as policy-writing (see CLAUDE.md's "Parallel journey variants"):
// "draft" (not everything met yet, each requirement's page shows Planned activities) and
// "completed" (everything Fully met, no further action required). Deliberately a DIFFERENT
// param name from policy-writing's :variant — router.param registers per parameter name across
// the whole router, not per route, so reusing :variant here would also run PW_VARIANTS'
// ['prefilled', 'blank'] check against 'draft'/'completed' and bounce every request to
// /plan/make.
const SOC_VARIANTS = ['draft', 'completed']

router.param('socVariant', (req, res, next, socVariant) => {
  if (!SOC_VARIANTS.includes(socVariant)) return res.redirect('/plan/make')
  next()
})

const STATEMENT_STATUS_COLOURS = {
  'Not yet met': 'grey',
  'Partially met': 'yellow',
  'Fully met': 'green'
}

// --- Gateways: Gateway 2 process and Gateway 3 process ---
//
// Gateways (formerly Gateway preparation, at /plan/make/gateway-preparation, which redirects
// here) is a feature of Make your plan with three prototypes (site-map.js): Planning to meet
// requirements (not built), and a landing page each for Gateway 2 and Gateway 3. The draft
// statement of compliance and Gateway 2 progress check sit under Gateway 2; the completed
// statement and the GLA's representations on general conformity under Gateway 3. Neither
// /plan/make/gateways nor the statement of compliance's own address has a page: both go to the
// section page, which lists the prototypes.
router.get('/plan/make/gateways/gateway-2', (req, res) => {
  res.render('gateways/gateway-2.html')
})

router.get('/plan/make/gateways/gateway-3', (req, res) => {
  res.render('gateways/gateway-3.html', { prepareBase: G3P })
})

// --- Prepare for Gateway 3 ---
//
// Getting ready's task list pattern (overview cards, sidebar with status icons), for the tasks
// before submitting at Gateway 3. Content is in app/data/gateway-3.js. The only state is the
// stage, `gateway3Stage` ('preparing' or 'complete'), set by the two entry points on the Gateway 3
// process page and by the "Prototype only" panel on the locked assessor's report. Statuses are
// fixed per stage, apart from the statement of compliance's, read from the statement itself:
// the draft while preparing, the completed statement once Gateway 3 is complete.
const G3 = require('./data/gateway-3.js')
const G3P = '/plan/make/gateways/gateway-3/prepare'

function g3Stage (req) {
  return G3.STAGES[req.session.data.gateway3Stage] ? req.session.data.gateway3Stage : 'preparing'
}

function g3Tasks (stage, meeting, reviews, officer, venue) {
  const variant = stage === 'complete' ? 'completed' : 'draft'
  const requirements = socRequirementRows(variant)
  const met = requirements.filter(requirement => requirement.status === 'Fully met').length
  return G3.TASKS.map(task => {
    let status = task.statuses
      ? task.statuses[stage]
      : (met === requirements.length ? 'Completed' : 'In progress')
    // Choosing a meeting starts political approval; it's done once Gateway 3 is complete.
    if (task.slug === 'political-approval' && stage === 'preparing' && meeting) status = 'In progress'
    // Adding a venue starts the preparation for hearings.
    if (task.slug === 'hearings' && stage === 'preparing' && venue) status = 'In progress'
    // Appointing a programme officer is done once they've been invited.
    if (task.slug === 'programme-officer' && stage === 'preparing') status = officer ? 'Completed' : 'Not started'
    // Review additional information follows its two documents' reviews while preparing.
    if (task.slug === 'additional-information' && stage === 'preparing') {
      const sent = G3.DOCUMENTS.filter(document => reviews[document.id])
      const approved = sent.filter(document => reviews[document.id].status === 'approved')
      status = approved.length === G3.DOCUMENTS.length ? 'Completed' : (sent.length ? 'In progress' : 'Not started')
    }
    return Object.assign({}, task, {
      status,
      href: G3P + '/' + task.slug,
      linkText: task.slug === 'assessors-report' ? 'View' : undefined,
      blockedReason: status === 'Cannot start' ? task.lockedReason : '',
      progressPercent: task.statuses ? null : Math.round(met / requirements.length * 100),
      requirements: task.statuses ? null : { met, total: requirements.length, variant }
    })
  })
}

function renderG3 (req, res, view, active, locals) {
  const stage = g3Stage(req)
  const chosen = G3.getMeeting(req.session.data.gateway3Meeting)
  const meeting = chosen && Object.assign({ when: pmFormatDate(chosen.date) }, chosen)
  const reviews = g3Reviews(req)
  const officer = req.session.data.gateway3ProgrammeOfficer || null
  const venue = req.session.data.gateway3Venue || null
  const tasks = g3Tasks(stage, meeting, reviews, officer, venue)
  const flash = req.session.data.gateway3Flash
  delete req.session.data.gateway3Flash
  res.render('gateways/prepare/' + view, Object.assign({
    g3Base: G3P,
    stage,
    stageName: G3.STAGES[stage],
    tasks,
    meeting,
    officer,
    venue,
    editingVenue: req.query._change === 'venue',
    flash,
    reviewDocs: G3.DOCUMENTS.map(document => g3ReviewView(document, reviews[document.id])),
    task: tasks.find(task => task.slug === active) || null,
    currentTasks: tasks.filter(task => task.status !== 'Completed'),
    completedTasks: tasks.filter(task => task.status === 'Completed'),
    sidebarSections: [{
      items: tasks.map(task => ({ text: task.title, href: task.href, status: task.status, active: task.slug === active }))
    }]
  }, locals))
}

router.post(G3P + '/reset', (req, res) => {
  req.session.data.gateway3Stage = G3.STAGES[req.body._stage] ? req.body._stage : 'preparing'
  // Starting again from the Gateway 3 process page clears the meeting; the panel on the locked
  // report (which only moves on to complete) keeps it.
  if (req.body._keep !== 'meeting') delete req.session.data.gateway3Meeting
  // Reviews: none sent while preparing; both approved once Gateway 3 is complete. The panel on
  // the locked report keeps whatever was sent.
  if (req.body._keep !== 'meeting') {
    req.session.data.gateway3Reviews = req.session.data.gateway3Stage === 'complete' ? g3ApprovedReviews() : {}
    if (req.session.data.gateway3Stage === 'complete') {
      req.session.data.gateway3ProgrammeOfficer = Object.assign({}, G3.SEED_PROGRAMME_OFFICER)
      req.session.data.gateway3Venue = Object.assign({}, G3.SEED_VENUE)
    } else {
      delete req.session.data.gateway3ProgrammeOfficer
      delete req.session.data.gateway3Venue
    }
  }
  res.redirect(G3P)
})

// --- Appoint a programme officer: invite them to the Plan Making Tool ---
//
// First name, last name, email and a postal address in the GOV.UK multiple-fields address
// pattern (address line 1, line 2, town or city, county, postcode; line 2 and county optional).
// Fields are `_`-prefixed. Send Invite stores them with the date as `gateway3ProgrammeOfficer`
// and the task is then Completed. Change (`_action` change) clears the invite to enter someone
// else.
// GOV.UK's multiple-fields address pattern, shared by the programme officer and the hearings
// venue (and the g3AddressFields macro in gateways/prepare/partials/address.html).
const G3_ADDRESS_FIELDS = [
  { name: 'addressLine1', label: 'Enter address line 1, typically the building and street' },
  { name: 'addressLine2', optional: true },
  { name: 'town', label: 'Enter town or city' },
  { name: 'county', optional: true },
  { name: 'postcode', label: 'Enter postcode' }
]

// Reads `fields` from a form (each posted as `_<name>`) into values and errors. A postcode must be
// a full UK one, and is stored in capitals with one space.
function g3ReadFields (body, fields) {
  const values = {}
  const errors = {}
  fields.forEach(field => {
    values[field.name] = String(body['_' + field.name] || '').trim()
    if (!values[field.name] && !field.optional) errors[field.name] = field.label
    if (values[field.name] && field.url) {
      const url = g3ReadUrl(values[field.name])
      if (url) values[field.name] = url
      else errors[field.name] = 'Enter a link in the correct format, like https://www.example.com'
    }
  })
  if (values.postcode) {
    const postcode = values.postcode.toUpperCase().replace(/\s+/g, '')
    if (/^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$/.test(postcode)) values.postcode = postcode.slice(0, -3) + ' ' + postcode.slice(-3)
    else errors.postcode = 'Enter a full UK postcode'
  }
  return { values, errors, errorList: fields.filter(field => errors[field.name]).map(field => ({ text: errors[field.name], href: '#' + field.id + '-' + field.name })) }
}

// A web address, or null if it isn't one. "www.example.com" is read as https://, and only http(s)
// addresses with a dotted host are accepted, so "example" or "javascript:…" never become links.
function g3ReadUrl (text) {
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : 'https://' + text
  try {
    const url = new URL(candidate)
    if (!['http:', 'https:'].includes(url.protocol)) return null
    if (!/^[^.\s]+(\.[^.\s]+)+$/.test(url.hostname)) return null
    return url.href
  } catch (error) {
    return null
  }
}

const G3_OFFICER_FIELDS = [
  { name: 'firstName', label: 'Enter a first name' },
  { name: 'lastName', label: 'Enter a last name' },
  { name: 'email', label: 'Enter an email address' }
].concat(G3_ADDRESS_FIELDS).map(field => Object.assign({ id: 'officer' }, field))

router.post(G3P + '/programme-officer', (req, res) => {
  if (req.body._action === 'change') {
    delete req.session.data.gateway3ProgrammeOfficer
    return res.redirect(G3P + '/programme-officer')
  }
  const { values, errors } = g3ReadFields(req.body, G3_OFFICER_FIELDS)
  if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    errors.email = 'Enter an email address in the correct format, like name@example.com'
  }
  const errorList = G3_OFFICER_FIELDS.filter(field => errors[field.name]).map(field => ({ text: errors[field.name], href: '#officer-' + field.name }))
  if (errorList.length) {
    return renderG3(req, res, 'task.html', 'programme-officer', {
      officerValues: values, officerErrors: errors, officerErrorList: errorList
    })
  }
  req.session.data.gateway3ProgrammeOfficer = Object.assign(values, { invitedAt: ppvNow().long })
  delete req.session.data.gateway3ProgrammeOfficer.address
  req.session.data.gateway3Flash = 'Invite sent to ' + values.firstName + ' ' + values.lastName + '.'
  res.redirect(G3P + '/programme-officer')
})

// --- Preparation for hearings: the venue ---
//
// The venue's name and address (GOV.UK's address pattern) and optional details for participants
// (`_name`, the address fields, an optional link to information about the venue, `_link`, which must
// be a web address, and `_details`). Save venue stores it as `gateway3Venue`; while
// preparing, that makes the task In progress. Change (`_action` change) shows the form again,
// filled in; Remove (`_action` remove) clears it. Gateway 3 complete seeds SEED_VENUE.
const G3_VENUE_FIELDS = [
  { name: 'name', label: 'Enter the venue’s name' }
].concat(G3_ADDRESS_FIELDS, [{ name: 'link', optional: true, url: true }, { name: 'details', optional: true }]).map(field => Object.assign({ id: 'venue' }, field))

router.post(G3P + '/hearings', (req, res) => {
  if (req.body._action === 'change') return res.redirect(G3P + '/hearings?_change=venue#venue')
  if (req.body._action === 'remove') {
    delete req.session.data.gateway3Venue
    req.session.data.gateway3Flash = 'Venue removed.'
    return res.redirect(G3P + '/hearings')
  }
  const { values, errors, errorList } = g3ReadFields(req.body, G3_VENUE_FIELDS)
  if (errorList.length) {
    return renderG3(req, res, 'task.html', 'hearings', { venueValues: values, venueErrors: errors, venueErrorList: errorList, editingVenue: true })
  }
  req.session.data.gateway3Venue = values
  req.session.data.gateway3Flash = 'Venue saved: ' + values.name + '.'
  res.redirect(G3P + '/hearings')
})

// --- Review additional information: send each summary for review ---
//
// Aligned with Publish plan versions' publishing approvals (/plan/manage/versions/approvals/:id):
// the officer sends a summary to one of the same approvers (PV.APPROVERS) with a message; the
// reviewer's screen shows what was sent, the content, and the decision, Approve or Request
// changes (a comment is required); a decided review shows the decision instead of the form.
// Changes requested can be sent again. State is `gateway3Reviews`:
// { <document id>: { status: 'awaiting' | 'changes' | 'approved', sentBy, sentTo, sentAt,
//   message, decidedAt, comment } }, a plain object built per session (no shared seed).
const G3_REVIEW_STATUSES = {
  none: { text: 'Not sent', classes: 'govuk-tag--grey' },
  awaiting: { text: 'Awaiting review', classes: 'govuk-tag--blue' },
  changes: { text: 'Changes requested', classes: 'govuk-tag--orange' },
  approved: { text: 'Approved', classes: 'govuk-tag--green' }
}
// A function, not a const: PMD is declared further down this file.
function g3Sender () { return PMD.TEAM.dd.name }
const G3AI = G3P + '/additional-information'

function g3Reviews (req) {
  const reviews = req.session.data.gateway3Reviews
  if (reviews && typeof reviews === 'object' && !Array.isArray(reviews)) return reviews
  req.session.data.gateway3Reviews = g3Stage(req) === 'complete' ? g3ApprovedReviews() : {}
  return req.session.data.gateway3Reviews
}

function g3ApprovedReviews () {
  const reviews = {}
  G3.DOCUMENTS.forEach(document => {
    reviews[document.id] = {
      status: 'approved', sentBy: g3Sender(), sentTo: PV.APPROVERS[0].id, sentAt: '9 Nov 2026',
      message: '', decidedAt: '13 Nov 2026', comment: ''
    }
  })
  return reviews
}

function g3Approver (id) {
  return PV.APPROVERS.find(approver => approver.id === id) || PV.APPROVERS[0]
}

// The summary of changes from Gateway 2 is Publish plan versions' comparison of two seeded versions.
function g3Comparison (document) {
  if (!document.compare) return null
  const earlier = PV.getSeedVersion(document.compare.earlier)
  const later = PV.getSeedVersion(document.compare.later)
  if (!earlier || !later) return null
  return {
    earlier, later, diff: ppvDiff(earlier, later),
    href: PPV + '/compare?_v=' + earlier.id + '&_v=' + later.id
  }
}

function g3ReviewView (document, review) {
  return Object.assign({}, document, {
    comparison: g3Comparison(document),
    review: review ? Object.assign({ approver: g3Approver(review.sentTo) }, review) : null,
    status: G3_REVIEW_STATUSES[review ? review.status : 'none'],
    href: G3AI + '/' + document.id,
    sendHref: G3AI + '/' + document.id + '/send',
    reviewHref: G3AI + '/' + document.id + '/review',
    canSend: !review || review.status === 'changes'
  })
}

router.param('g3Doc', (req, res, next, id) => {
  const document = G3.getDocument(id)
  if (!document) return res.redirect(G3AI)
  req.g3Doc = document
  next()
})

// The summary itself, in the task's sidebar layout, with its review status and Send for review.
router.get(G3AI + '/:g3Doc', (req, res) => {
  renderG3(req, res, 'document.html', 'additional-information', { doc: g3ReviewView(req.g3Doc, g3Reviews(req)[req.g3Doc.id]) })
})

router.get(G3AI + '/:g3Doc/send', (req, res) => {
  const doc = g3ReviewView(req.g3Doc, g3Reviews(req)[req.g3Doc.id])
  if (!doc.canSend) return res.redirect(doc.href)
  renderG3(req, res, 'send.html', 'additional-information', {
    doc, approvers: PV.APPROVERS, values: {}, errors: {}, sender: g3Sender()
  })
})

router.post(G3AI + '/:g3Doc/send', (req, res) => {
  const reviews = g3Reviews(req)
  const doc = g3ReviewView(req.g3Doc, reviews[req.g3Doc.id])
  if (!doc.canSend) return res.redirect(doc.href)
  const values = { approver: String(req.body._approver || ''), message: String(req.body._message || '').trim() }
  if (!PV.APPROVERS.some(approver => approver.id === values.approver)) {
    return renderG3(req, res, 'send.html', 'additional-information', {
      doc, approvers: PV.APPROVERS, values, sender: g3Sender(),
      errors: { approver: 'Select who to send it to for review' }
    })
  }
  reviews[req.g3Doc.id] = {
    status: 'awaiting', sentBy: g3Sender(), sentTo: values.approver, sentAt: ppvNow().short,
    message: values.message, decidedAt: '', comment: ''
  }
  req.session.data.gateway3Flash = req.g3Doc.name + ' sent to ' + g3Approver(values.approver).name + ' for review.'
  res.redirect(G3AI)
})

// The reviewer's screen, as the publishing approval screen is the manager's.
function g3ReviewPage (req, res, values, errors) {
  const doc = g3ReviewView(req.g3Doc, g3Reviews(req)[req.g3Doc.id])
  if (!doc.review) return res.redirect(doc.href)
  const flash = req.session.data.gateway3Flash
  delete req.session.data.gateway3Flash
  res.render('gateways/prepare/review.html', {
    doc, values, errors, flash,
    g3Base: G3P,
    viewer: doc.review.approver.name + ', ' + doc.review.approver.role,
    errorList: Object.keys(errors).map(key => ({ text: errors[key], href: key === 'decision' ? '#decision' : '#comment' }))
  })
}

router.get(G3AI + '/:g3Doc/review', (req, res) => g3ReviewPage(req, res, {}, {}))

router.post(G3AI + '/:g3Doc/review', (req, res) => {
  const review = g3Reviews(req)[req.g3Doc.id]
  if (!review || review.status !== 'awaiting') return res.redirect(G3AI + '/' + req.g3Doc.id + '/review')
  const values = { decision: String(req.body._decision || ''), comment: String(req.body._comment || '').trim() }
  const errors = {}
  if (!['approve', 'changes'].includes(values.decision)) errors.decision = 'Select whether to approve it or request changes'
  if (values.decision === 'changes' && !values.comment) errors.comment = 'Enter what needs to change'
  if (Object.keys(errors).length) return g3ReviewPage(req, res, values, errors)
  review.status = values.decision === 'approve' ? 'approved' : 'changes'
  review.decidedAt = ppvNow().short
  review.comment = values.comment
  req.session.data.gateway3Flash = review.status === 'approved'
    ? 'Approved. ' + review.sentBy + ' has been told.'
    : 'Changes requested. ' + review.sentBy + ' has been told what needs to change.'
  res.redirect(G3AI + '/' + req.g3Doc.id + '/review')
})

// Get political approval for examination: choose one of the upcoming meetings (`_meeting`), or
// cancel the chosen one (`_action` cancel) to choose again. The choice is kept as the meeting's id
// in `gateway3Meeting`.
router.post(G3P + '/political-approval', (req, res) => {
  if (req.body._action === 'cancel') {
    delete req.session.data.gateway3Meeting
    return res.redirect(G3P + '/political-approval')
  }
  const meeting = G3.getMeeting(req.body._meeting)
  if (!meeting) return res.redirect(G3P + '/political-approval?_error=meeting')
  req.session.data.gateway3Meeting = meeting.id
  res.redirect(G3P + '/political-approval')
})

router.get(G3P, (req, res) => {
  renderG3(req, res, 'overview.html', null)
})

router.get(G3P + '/:g3Task', (req, res) => {
  const task = G3.getTask(req.params.g3Task)
  if (!task) return res.redirect(G3P)
  // The statement task shows the statement itself: the draft while preparing, the completed
  // statement once Gateway 3 is complete.
  const statement = task.slug === 'statement-of-compliance'
    ? socStatementLocals(req, g3Stage(req) === 'complete' ? 'completed' : 'draft')
    : {}
  const approval = task.slug === 'political-approval'
    ? {
        meetings: G3.MEETINGS.map(meeting => Object.assign({ when: pmFormatDate(meeting.date) }, meeting)),
        meetingError: req.query._error === 'meeting',
        publishHref: '/plan/manage/versions/share?_new=1'
      }
    : {}
  renderG3(req, res, 'task.html', task.slug, Object.assign(statement, approval))
})

router.get(['/plan/make/gateways', '/plan/make/gateways/statement-of-compliance'], (req, res) => {
  res.redirect('/plan/make')
})

// --- Statement of compliance: representations on general conformity with the SDS ---
//
// For regulation 32(j): copies of the representations made under regulation 28 are one of the
// documents prepared for submission (regulation 34(1)(e)). The page shows the Greater London
// Authority's whole response to each consultation phase (static, from consultation-responses.js)
// and an optional short statement from the authority, kept in session data as `socSdsStatement`
// (a plain string, so there is nothing to deep-clone).
//
// Registered before .../statement-of-compliance/:socVariant, which would otherwise take
// "spatial-development-strategy" as a variant and redirect it away.
const SOC_SDS = '/plan/make/gateways/statement-of-compliance/spatial-development-strategy'
const SOC_SDS_CONSULTEE = 'greater-london-authority'

// One whole response per consultation phase, newest first, from the same response documents
// Managing consultation responses shows (crConsulteeDocument). `commentedOn` is what each one
// comments on: policies in the latest round, whose response is set out by policy, and topics
// with the policies they relate to in the earlier rounds, whose responses are set out by topic.
//
// Referenced as the MIQs check page references the inspector's document: each response has a
// document reference (<abbr>-<nn>, numbered in date order, so the scoping response is GLA-01), a
// file name starting with it, and numbered sections and comments (1, 1.1, 1.2 …), each comment
// with the policies it is about.
function socSdsDate (iso) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function socSdsPhases (consultee) {
  const policyTitle = ref => (POLICIES.find(policy => policy.ref === ref) || {}).title || ''
  const policyView = ref => ({ ref, title: policyTitle(ref) })
  const reps = getCrRepresentations().filter(rep => rep.consulteeId === consultee.id)
  const rounds = CR_CONSULTATIONS
    .filter(round => round.id === CR_CONSULTATION.id || (consultee.earlier || []).includes(round.id))
  return rounds
    .map(round => {
      const current = round.id === CR_CONSULTATION.id
      const document = crConsulteeDocument(consultee, round.id)
      const ref = consultee.abbr + '-' + String(rounds.indexOf(round) + 1).padStart(2, '0')
      const lastRep = reps.map(rep => rep.date).sort().pop()
      const phase = {
        id: round.id,
        ref,
        title: round.title,
        documentTitle: document.title,
        when: current ? CR_CONSULTATION.dates : round.month,
        received: socSdsDate(current ? lastRep : round.date),
        fileName: ref + '_' + document.fileName.replace(new RegExp('^' + consultee.abbr + '_'), ''),
        docHref: CR + '/consultees/' + consultee.id + '?_doc=' + round.id,
        intro: document.intro,
        current,
        commentedOn: [],
        sections: []
      }
      if (current) {
        // The representations, gathered under the policy each is about, in plan order.
        POLICIES.filter(policy => reps.some(rep => rep.policyRef === policy.ref)).forEach(policy => {
          const onPolicy = reps.filter(rep => rep.policyRef === policy.ref).sort((a, b) => a.date < b.date ? -1 : 1)
          phase.commentedOn.push({
            label: policy.ref + ' ' + policy.title,
            note: onPolicy.length + (onPolicy.length === 1 ? ' comment' : ' comments'),
            types: CR_COMMENT_TYPES.filter(type => onPolicy.some(rep => rep.commentType === type))
              .map(type => ({ type, colour: CR_COMMENT_COLOURS[type], count: onPolicy.filter(rep => rep.commentType === type).length }))
          })
          phase.sections.push({
            heading: 'Policy ' + policy.ref + ': ' + policy.title,
            comments: onPolicy.map(rep => ({ text: rep.text, rep: rep.id, type: rep.commentType, colour: CR_COMMENT_COLOURS[rep.commentType], policies: [policyView(policy.ref)] }))
          })
        })
      } else {
        consultee.themes.forEach(themeId => {
          const theme = getCrTheme(themeId)
          const type = theme.previous.type
          phase.commentedOn.push({
            label: theme.title,
            note: 'Policies ' + theme.policies.map(ref => ref + ' ' + policyTitle(ref)).join(', '),
            types: [{ type, colour: CR_COMMENT_COLOURS[type], count: 1 }]
          })
          phase.sections.push({
            heading: theme.title,
            comments: [{ text: theme.previous.text, type, colour: CR_COMMENT_COLOURS[type], policies: theme.policies.map(policyView) }]
          })
        })
      }
      // Numbered as the MIQs are: sections 1, 2 …, comments 1.1, 1.2 …
      phase.sections.forEach((section, index) => {
        section.number = String(index + 1)
        section.comments.forEach((comment, commentIndex) => { comment.number = section.number + '.' + (commentIndex + 1) })
      })
      return phase
    })
    .reverse()
}

router.get(SOC_SDS, (req, res) => {
  const consultee = getCrConsultee(SOC_SDS_CONSULTEE)
  const saved = req.session.data._socSdsSaved
  delete req.session.data._socSdsSaved

  res.render('statement-of-compliance/sds.html', {
    consultee,
    phases: socSdsPhases(consultee),
    consulteeHref: CR + '/consultees/' + SOC_SDS_CONSULTEE,
    statement: req.session.data.socSdsStatement || '',
    saved: Boolean(saved),
    alignmentHref: '/plan/make/london-plan-alignment'
  })
})

router.post(SOC_SDS, (req, res) => {
  req.session.data.socSdsStatement = String(req.body._statement || '').trim()
  req.session.data._socSdsSaved = true
  res.redirect(SOC_SDS + '#authority-statement')
})

// --- Statement of compliance: every policy in the proposed plan ---
//
// Linked from regulation 32(a) and its audit log. Every City Plan 2040 policy by policy area, in
// plan order, with the ones that set the amount, type, location or timing of development marked.
// Each policy has an id (policy-<ref>) so audit log entries can link to it. Registered before
// .../statement-of-compliance/:socVariant, which would otherwise take "policies" as a variant.
// --- Connecting representations, policies and evidence to requirements ---
//
// One set of connections, socLinks (getSocLinks below): { <requirement ref>: { <row id>: [keys] } }.
// Besides the data file's policy:/page:/document: keys, two kinds resolved here because they need
// the session or another prototype's data:
//   rep:<REP id>        a consultation representation (Managing consultation responses)
//   evidence:<item id>  a tagged evidence item in Manage sources (getEvidenceItems)
// Requirement pages add and remove them through Add/Remove; anywhere a representation, policy or
// evidence item is shown, `appRequirementConnections` lists the requirements it is connected to and
// links to the shared Connect to requirements page (SOC_CONNECT), which works on the same data.
// Registered before .../statement-of-compliance/:socVariant, which would take "connect" as a variant.
const SOC_CONNECT = '/plan/make/gateways/statement-of-compliance/connect'
const SOC_CONNECT_KINDS = ['policy', 'rep', 'evidence']

function socShorten (text, length) {
  const value = String(text || '').trim()
  return value.length > length ? value.slice(0, length - 1).replace(/\s+\S*$/, '') + '…' : value
}

// Any link key, with the session where it needs it: { key, text, href, kind }.
function socResolveAny (req, key) {
  const [kind, ...rest] = String(key).split(':')
  const id = rest.join(':')
  if (kind === 'rep') {
    const rep = getCrRepresentation(id)
    return rep
      ? { key, kind, text: 'Representation ' + rep.id + ', ' + rep.consulteeName + ' (' + rep.policyRef + ', ' + rep.commentType.toLowerCase() + ')', href: CR + '/officer?_rep=' + encodeURIComponent(rep.id) }
      : null
  }
  if (kind === 'evidence') {
    const item = getEvidenceItems(req).find(candidate => candidate.id === id)
    if (!item) return null
    const what = item.type === 'table' ? item.reference : '“' + socShorten(item.text, 70) + '”'
    return { key, kind, text: 'Evidence: ' + (item.source ? item.source + ', ' : '') + what, href: '/plan/sources/library?applied=1#evidence-' + encodeURIComponent(item.id) }
  }
  const link = socResolveLink(key)
  return link ? Object.assign({ kind }, link) : null
}

// The Add evidence select's options: the data file's, then every representation and evidence item.
function socAllLinkOptions (req) {
  return socLinkOptions().concat([
    {
      label: 'Consultation representations',
      options: getCrRepresentations().slice().sort((a, b) => a.id.localeCompare(b.id))
        .map(rep => ({ value: 'rep:' + rep.id, text: rep.id + ' ' + rep.consulteeName + ' (' + rep.policyRef + ', ' + rep.commentType.toLowerCase() + ')' }))
    },
    {
      label: 'Evidence',
      options: getEvidenceItems(req).map(item => ({ value: 'evidence:' + item.id, text: socResolveAny(req, 'evidence:' + item.id).text.replace(/^Evidence: /, '') }))
    }
  ])
}

// Every requirement part a key is connected to, in plan order.
function socConnectionsFor (req, key) {
  const links = getSocLinks(req)
  const found = []
  getRequirements().forEach(requirement => {
    socLinkRows(requirement.ref).forEach(row => {
      if ((links[requirement.ref] && links[requirement.ref][row.id] || []).includes(key)) {
        found.push({
          ref: requirement.ref,
          short: requirement.ref.replace('Regulation ', ''),
          title: requirement.title,
          rowId: row.id,
          part: row.requirement,
          href: socRequirementHref('draft', requirement.ref) + '#where-met'
        })
      }
    })
  })
  return found
}

function socConnectHref (key, returnTo) {
  return SOC_CONNECT + '?_item=' + encodeURIComponent(key) + (returnTo ? '&_returnTo=' + encodeURIComponent(returnTo) : '')
}

// Only paths on this site are followed back.
function socSafeReturn (value) {
  const path = String(value || '')
  return path.startsWith('/') && !path.startsWith('//') ? path : ''
}

function socConnectItem (req) {
  const key = String(req.query._item || req.body._item || '')
  return SOC_CONNECT_KINDS.includes(key.split(':')[0]) ? socResolveAny(req, key) : null
}

router.get(SOC_CONNECT, (req, res) => {
  const item = socConnectItem(req)
  if (!item) return res.redirect('/plan/make')
  const connected = socConnectionsFor(req, item.key)
  const options = getRequirements().map(requirement => ({
    label: requirement.ref + ' ' + requirement.title,
    options: socLinkRows(requirement.ref)
      .filter(row => !connected.some(connection => connection.ref === requirement.ref && connection.rowId === row.id))
      .map(row => ({ value: requirement.ref + '|' + row.id, text: requirement.ref.replace('Regulation ', '') + ': ' + row.requirement }))
  })).filter(group => group.options.length)
  res.render('statement-of-compliance/connect.html', {
    item,
    kindName: { policy: 'policy', rep: 'representation', evidence: 'evidence' }[item.kind],
    connected,
    options,
    returnTo: socSafeReturn(req.query._returnTo),
    error: req.query._error === 'choose'
  })
})

router.post(SOC_CONNECT, (req, res) => {
  const item = socConnectItem(req)
  if (!item) return res.redirect('/plan/make')
  const links = getSocLinks(req)
  const returnTo = socSafeReturn(req.body._returnTo)
  const back = socConnectHref(item.key, returnTo)
  const action = String(req.body._action || '')
  const target = action.startsWith('remove:') ? action.slice('remove:'.length) : String(req.body._target || '')
  const [ref, rowId] = target.split('|')
  const row = getRequirement(ref) && socLinkRows(ref).find(candidate => candidate.id === rowId)
  if (!row) return res.redirect(back + (action.startsWith('remove:') ? '' : '&_error=choose'))
  links[ref] = links[ref] || {}
  const keys = links[ref][rowId] = links[ref][rowId] || []
  if (action.startsWith('remove:')) {
    links[ref][rowId] = keys.filter(key => key !== item.key)
  } else if (!keys.includes(item.key)) {
    keys.push(item.key)
  }
  res.redirect(back)
})

router.get('/plan/make/gateways/statement-of-compliance/policies', (req, res) => {
  const base = '/plan/make/gateways/statement-of-compliance'
  const areas = []
  POLICIES.forEach(policy => {
    let area = areas.find(candidate => candidate.name === policy.policyArea)
    if (!area) areas.push(area = { name: policy.policyArea, policies: [] })
    area.policies.push({
      ref: policy.ref,
      title: policy.title,
      summary: policy.summary,
      development: SOC_DEVELOPMENT_POLICY_REFS.includes(policy.ref),
      href: getPolicy(policy.ref) ? '/plan/make/policy-writing/policy-summary?ref=' + encodeURIComponent(policy.ref) : null
    })
  })
  // Back to wherever in the statement the user came from (a requirement page, usually).
  let backHref = '/plan/make'
  try {
    const from = new URL(req.get('referer') || '')
    if (from.pathname.startsWith(base + '/') && from.pathname !== req.path) backHref = from.pathname
  } catch (error) {}

  res.render('statement-of-compliance/policies.html', {
    areas,
    total: POLICIES.length,
    developmentCount: SOC_DEVELOPMENT_POLICY_REFS.length,
    backHref
  })
})

// --- View alignment with London Plan (Make your plan) ---
//
// Every policy of the SDS (the London Plan 2021, for the City of London's City Plan 2040), with
// the local plan policies it is linked to, an authority comment on the linkage and, where a
// policy isn't addressed, evidence that it needn't be. Content and the seed are in
// app/data/sds-conformity.js. What the authority records is one session object, `sdsConformity`
// ({ policies: { <SDS ref>: { links, comment, evidence } }, flash }), read only through
// getSdsConformity. Statuses are derived (SDSC.getStatus), never stored. It began as the
// statement of compliance's SDS page, which is now the GLA's representations above.
const SDSC = require('./data/sds-conformity.js')
const SDS_BASE = '/plan/make/london-plan-alignment'
const SDS_CONFORMITY_SCHEMA_VERSION = 1

function getSdsConformity (req) {
  if (req.session.data.sdsConformitySchemaVersion !== SDS_CONFORMITY_SCHEMA_VERSION) {
    req.session.data.sdsConformity = SDSC.startingState()
    req.session.data.sdsConformitySchemaVersion = SDS_CONFORMITY_SCHEMA_VERSION
  }
  return req.session.data.sdsConformity
}

// "T6.1" is a valid id, but a full stop in an id has to be escaped in a CSS selector.
function sdsAnchor (ref) {
  return 'sds-' + ref.replace(/\./g, '-')
}

function sdsPolicyHref (ref) {
  return SDS_BASE + '/policies/' + encodeURIComponent(ref)
}

function sdsLocalPolicy (ref) {
  const policy = POLICIES.find(candidate => candidate.ref === ref)
  if (!policy) return null
  return {
    ref,
    title: policy.title,
    policyArea: policy.policyArea,
    href: getPolicy(ref) ? '/plan/make/policy-writing/policy-summary?ref=' + encodeURIComponent(ref) : null
  }
}

function sdsEvidenceView (id) {
  const item = SDSC.getEvidence(id)
  return item ? Object.assign({ href: SDS_BASE + '/evidence/' + encodeURIComponent(id) }, item) : null
}

// One SDS policy joined with what the authority has recorded against it.
function sdsPolicyView (policy, state) {
  const entry = state.policies[policy.ref] || { links: [], comment: '', evidence: [] }
  return {
    ref: policy.ref,
    title: policy.title,
    chapter: policy.chapter,
    anchor: sdsAnchor(policy.ref),
    href: sdsPolicyHref(policy.ref),
    links: entry.links.map(sdsLocalPolicy).filter(Boolean),
    comment: entry.comment,
    evidence: entry.evidence.map(sdsEvidenceView).filter(Boolean),
    status: SDSC.getStatus(entry),
    nextStep: SDSC.getNextStep(entry)
  }
}

router.get(SDS_BASE, (req, res) => {
  const state = getSdsConformity(req)
  const flash = state.flash ? SDSC.getSdsPolicy(state.flash) : null
  delete state.flash

  // Sticky filters, stored by the kit. A stored value that no longer matches anything is ignored.
  const chapterFilter = SDSC.getChapter(req.session.data.sdsChapter) ? String(req.session.data.sdsChapter) : ''
  const statusFilter = SDSC.STATUSES.includes(req.session.data.sdsStatus) ? req.session.data.sdsStatus : ''

  const all = SDSC.SDS_POLICIES.map(policy => sdsPolicyView(policy, state))
  const counts = SDSC.STATUSES.map(status => ({
    status,
    count: all.filter(policy => policy.status === status).length
  }))

  const chapters = SDSC.CHAPTERS
    .filter(chapter => !chapterFilter || String(chapter.number) === chapterFilter)
    .map(chapter => ({
      number: chapter.number,
      title: chapter.title,
      policies: all.filter(policy => policy.chapter === chapter.number && (!statusFilter || policy.status === statusFilter))
    }))
    .filter(chapter => chapter.policies.length)

  res.render('london-plan-alignment/index.html', {
    sds: SDSC.SDS,
    total: all.length,
    counts,
    chapters,
    chapterOptions: SDSC.CHAPTERS.map(chapter => ({ value: String(chapter.number), text: chapter.number + '. ' + chapter.title })),
    statuses: SDSC.STATUSES,
    filters: { chapter: chapterFilter, status: statusFilter },
    statusColours: SDSC.STATUS_COLOURS,
    flash: flash ? { ref: flash.ref, title: flash.title, anchor: sdsAnchor(flash.ref) } : null
  })
})

router.post(SDS_BASE + '/reset', (req, res) => {
  req.session.data.sdsConformity = SDSC.startingState()
  req.session.data.sdsConformitySchemaVersion = SDS_CONFORMITY_SCHEMA_VERSION
  res.redirect(SDS_BASE)
})

router.get(SDS_BASE + '/policies/:ref', (req, res) => {
  const policy = SDSC.getSdsPolicy(req.params.ref)
  if (!policy) return res.redirect(SDS_BASE)

  const state = getSdsConformity(req)
  const view = sdsPolicyView(policy, state)
  const index = SDSC.SDS_POLICIES.indexOf(policy)
  const neighbour = offset => {
    const other = SDSC.SDS_POLICIES[index + offset]
    return other ? { ref: other.ref, title: other.title, href: sdsPolicyHref(other.ref) } : null
  }

  // Local plan policies not yet linked, grouped by policy area for the select's optgroups.
  const linked = view.links.map(link => link.ref)
  const localPolicyGroups = []
  POLICIES.filter(candidate => !linked.includes(candidate.ref)).forEach(candidate => {
    let group = localPolicyGroups.find(existing => existing.label === candidate.policyArea)
    if (!group) {
      group = { label: candidate.policyArea, options: [] }
      localPolicyGroups.push(group)
    }
    group.options.push({ value: candidate.ref, text: candidate.ref + ': ' + candidate.title })
  })

  res.render('london-plan-alignment/policy.html', {
    sds: SDSC.SDS,
    chapter: SDSC.getChapter(policy.chapter),
    policy: view,
    statusColours: SDSC.STATUS_COLOURS,
    localPolicyGroups,
    evidenceOptions: SDSC.EVIDENCE
      .filter(item => !state.policies[policy.ref] || !state.policies[policy.ref].evidence.includes(item.id))
      .map(item => ({ value: item.id, text: item.title + ', ' + item.ref })),
    previous: neighbour(-1),
    next: neighbour(1),
    backHref: SDS_BASE + '#' + view.anchor
  })
})

// One form, so typing a comment and then adding a link doesn't lose the comment. `_action` is
// save | next | add-link | remove-link:<ref> | add-evidence | remove-evidence:<id>; every one
// saves the comment first.
router.post(SDS_BASE + '/policies/:ref', (req, res) => {
  const policy = SDSC.getSdsPolicy(req.params.ref)
  if (!policy) return res.redirect(SDS_BASE)

  const state = getSdsConformity(req)
  const entry = state.policies[policy.ref] || (state.policies[policy.ref] = { links: [], comment: '', evidence: [] })
  const action = String(req.body._action || 'save')
  const here = sdsPolicyHref(policy.ref)

  entry.comment = String(req.body._comment || '').trim()

  if (action === 'add-link') {
    const ref = String(req.body._link || '')
    if (sdsLocalPolicy(ref) && !entry.links.includes(ref)) entry.links.push(ref)
    return res.redirect(here + '#sds-links')
  }
  if (action.startsWith('remove-link:')) {
    entry.links = entry.links.filter(ref => ref !== action.slice('remove-link:'.length))
    return res.redirect(here + '#sds-links')
  }
  if (action === 'add-evidence') {
    const id = String(req.body._evidence || '')
    if (SDSC.getEvidence(id) && !entry.evidence.includes(id)) entry.evidence.push(id)
    return res.redirect(here + '#sds-evidence')
  }
  if (action.startsWith('remove-evidence:')) {
    entry.evidence = entry.evidence.filter(id => id !== action.slice('remove-evidence:'.length))
    return res.redirect(here + '#sds-evidence')
  }
  if (action === 'next') {
    const next = SDSC.SDS_POLICIES[SDSC.SDS_POLICIES.indexOf(policy) + 1]
    // With its own fragment, or the browser keeps the one from the last add or remove.
    if (next) return res.redirect(sdsPolicyHref(next.ref) + '#main-content')
  }

  state.flash = policy.ref
  res.redirect(SDS_BASE + '#' + sdsAnchor(policy.ref))
})

router.get(SDS_BASE + '/evidence/:id', (req, res) => {
  const item = SDSC.getEvidence(req.params.id)
  if (!item) return res.redirect(SDS_BASE)

  const state = getSdsConformity(req)
  const citedBy = SDSC.SDS_POLICIES
    .filter(policy => state.policies[policy.ref] && state.policies[policy.ref].evidence.includes(item.id))
    .map(policy => ({ ref: policy.ref, title: policy.title, href: sdsPolicyHref(policy.ref) }))

  res.render('london-plan-alignment/evidence.html', { sds: SDSC.SDS, item, citedBy })
})

// The statement's requirements for one variant, as listed by the checklist and by the
// Examination library's Statement of compliance record.
function socRequirementRows (variant) {
  return getRequirements().map(requirement => ({
    ref: requirement.ref,
    title: requirement.title,
    status: getRequirementStatus(requirement.ref, variant),
    // legislation.gov.uk has no anchors for a regulation's lettered paragraphs, so every
    // requirement links to regulation 32 itself.
    regulationHref: SOC_REGULATION_URL,
    href: '/plan/make/gateways/statement-of-compliance/' + variant + '/requirements/' + encodeURIComponent(requirement.ref)
  }))
}

// The PDF version is stamped with the date it's generated (today), as a real download would be.
// Size and page count are illustrative — there's no file behind the link.
const SOC_PDF = {
  draft: { size: '412 KB', pages: 18 },
  completed: { size: '486 KB', pages: 24 }
}

// Everything the statement's content needs (statement-of-compliance/partials/statement-body.html
// and the requirements table), shared by the checklist and Prepare for Gateway 3's statement task.
// The share link is always the statement's own address, wherever it is shown.
function socStatementLocals (req, variant) {
  return {
    variant,
    requirements: socRequirementRows(variant),
    regulationUrl: SOC_REGULATION_URL,
    statusColours: STATEMENT_STATUS_COLOURS,
    pdf: {
      ...SOC_PDF[variant],
      date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    },
    shareUrl: req.protocol + '://' + req.get('host') + '/plan/make/gateways/statement-of-compliance/' + variant
  }
}

router.get('/plan/make/gateways/statement-of-compliance/:socVariant', (req, res) => {
  res.render('statement-of-compliance/checklist.html', socStatementLocals(req, req.params.socVariant))
})

// Where each requirement is met: the links officers add to each part of a requirement, as
// { <requirement ref>: { <row id>: [link keys] } }, seeded from the data file's LINK_ROWS and
// stamped like the other prototypes' state. Shared by the draft and completed statements: where
// a requirement is met doesn't depend on which snapshot you're reading.
const SOC_LINKS_SCHEMA_VERSION = 3

function getSocLinks (req) {
  if (req.session.data.socLinksSchemaVersion !== SOC_LINKS_SCHEMA_VERSION) {
    req.session.data.socLinks = socStartingLinks()
    req.session.data.socLinksSchemaVersion = SOC_LINKS_SCHEMA_VERSION
  }
  return req.session.data.socLinks
}

function socRequirementHref (variant, ref) {
  return '/plan/make/gateways/statement-of-compliance/' + variant + '/requirements/' + encodeURIComponent(ref)
}

router.get('/plan/make/gateways/statement-of-compliance/:socVariant/requirements/:ref', (req, res) => {
  const variant = req.params.socVariant
  const requirement = getRequirement(req.params.ref)
  if (!requirement) return res.redirect('/plan/make/gateways/statement-of-compliance/' + variant)

  const links = getSocLinks(req)[requirement.ref] || {}
  res.render('statement-of-compliance/requirements/show.html', {
    variant,
    requirement,
    linkRows: socLinkRows(requirement.ref).map(row => {
      const rowLinks = (links[row.id] || []).map(key => socResolveAny(req, key)).filter(Boolean)
      return {
        id: row.id,
        requirement: row.requirement,
        links: rowLinks,
        status: socRowStatus(requirement.ref, row, variant, rowLinks.length),
        addHref: socRequirementHref(variant, requirement.ref) + '/add/' + encodeURIComponent(row.id),
        removeHref: socRequirementHref(variant, requirement.ref) + '/remove/' + encodeURIComponent(row.id)
      }
    }),
    rowStatusColours: SOC_ROW_STATUS_COLOURS,
    status: getRequirementStatus(requirement.ref, variant),
    statusColours: STATEMENT_STATUS_COLOURS,
    regulationUrl: SOC_REGULATION_URL,
    history: getRequirementHistory(requirement.ref, variant),
    plannedActivity: getPlannedActivity(requirement.ref, variant)
  })
})

// One form for the table: `_action` is `add` (with `_row` and `_link`) or
// `remove:<row id>:<link key>`. A link already in the row isn't added twice.
// Add or remove evidence for one part of a requirement: each its own page, reached from the row's
// Actions in the requirement's evidence table. Add's select offers every policy, page and document
// not already linked to that part (linkOptions in the data file); Remove ticks what to take off.
function socEvidenceRow (req, res, next) {
  const variant = req.params.socVariant
  const requirement = getRequirement(req.params.ref)
  if (!requirement) return res.redirect('/plan/make/gateways/statement-of-compliance/' + variant)
  const row = socLinkRows(requirement.ref).find(candidate => candidate.id === req.params.rowId)
  const backHref = socRequirementHref(variant, requirement.ref)
  if (!row) return res.redirect(backHref)
  const state = getSocLinks(req)
  const links = state[requirement.ref] || (state[requirement.ref] = {})
  req.socRow = { variant, requirement, row, backHref, links, keys: links[row.id] || [] }
  next()
}

router.get('/plan/make/gateways/statement-of-compliance/:socVariant/requirements/:ref/add/:rowId', socEvidenceRow, (req, res) => {
  const { variant, requirement, row, backHref, keys } = req.socRow
  res.render('statement-of-compliance/requirements/add.html', {
    variant,
    requirement,
    row,
    backHref,
    linked: keys.map(key => socResolveAny(req, key)).filter(Boolean),
    linkOptions: socAllLinkOptions(req)
      .map(group => Object.assign({}, group, { options: group.options.filter(option => !keys.includes(option.value)) }))
      .filter(group => group.options.length),
    error: req.query._error === 'choose'
  })
})

router.post('/plan/make/gateways/statement-of-compliance/:socVariant/requirements/:ref/add/:rowId', socEvidenceRow, (req, res) => {
  const { row, backHref, links } = req.socRow
  const key = String(req.body._link || '')
  if (!socResolveAny(req, key)) return res.redirect(req.path + '?_error=choose')
  links[row.id] = links[row.id] || []
  if (!links[row.id].includes(key)) links[row.id].push(key)
  res.redirect(backHref + '#where-met')
})

router.get('/plan/make/gateways/statement-of-compliance/:socVariant/requirements/:ref/remove/:rowId', socEvidenceRow, (req, res) => {
  const { variant, requirement, row, backHref, keys } = req.socRow
  if (!keys.length) return res.redirect(backHref + '#where-met')
  res.render('statement-of-compliance/requirements/remove.html', {
    variant,
    requirement,
    row,
    backHref,
    linked: keys.map(key => socResolveAny(req, key)).filter(Boolean),
    error: req.query._error === 'choose'
  })
})

router.post('/plan/make/gateways/statement-of-compliance/:socVariant/requirements/:ref/remove/:rowId', socEvidenceRow, (req, res) => {
  const { row, backHref, links } = req.socRow
  const chosen = [].concat(req.body._links || []).map(String)
  if (!chosen.length) return res.redirect(req.path + '?_error=choose')
  links[row.id] = (links[row.id] || []).filter(key => !chosen.includes(key))
  res.redirect(backHref + '#where-met')
})

// A placeholder viewer for the materials linked from the audit log (the notice, a consultation
// summary, the self-assessment, and so on) — there's no real document behind any of them, so
// this renders the title only rather than pretending to show real content.
router.get('/plan/make/gateways/statement-of-compliance/documents/:title', (req, res) => {
  if (!isKnownDocument(req.params.title)) return res.redirect('/plan/make')

  res.render('statement-of-compliance/documents/show.html', {
    title: req.params.title
  })
})
// --- Policy drafting with starting points ---
//
// Built from the Figma designs for this journey (see CLAUDE.md). Two phases:
//   /plan/make/policy-drafting/starting-points      - review starting points (include/remove)
//   /plan/make/policy-drafting/chapters             - chapters made from them, and their briefs
//   /plan/make/policy-drafting/chapters/:id/<step>  - per-chapter steps, in CHAPTER_STEPS order
//
// Slug note: a sibling of /plan/make rather than nested in it, for the same reason as
// policy-writing-v2 — nested, the segment would be caught by router.param('variant', ...).
//
// Everything the user changes is in req.session.data.policyDrafting, read only through
// getPolicyDrafting. Static reference content (officers, evidence library, viewer extracts) is in
// app/data/policy-drafting.js. Form fields holding free text are named with a leading "_" so
// the kit's session middleware doesn't copy them into the top level of session data as well.

const {
  OFFICERS,
  NPPF_URL,
  getRequirementsForChapter,
  LIBRARY_STATUS_COLOURS,
  SOURCE_TYPES,
  PLANNING_DESIGNATIONS,
  SITES,
  getLibrarySource,
  searchLibrary,
  getLibrarySearchTerms,
  getViewerContent,
  getConsultationsForChapter,
  getSuggestedPolicyAreas
} = require('./data/policy-drafting.js')

const PD = '/plan/make/policy-drafting'
const POLICY_DRAFTING_SCHEMA_VERSION = 3
const PD_RESULTS_PER_PAGE = 10

function ensurePolicyDraftingShape (req) {
  if (req.session.data.policyDraftingSchemaVersion !== POLICY_DRAFTING_SCHEMA_VERSION) {
    req.session.data.policyDrafting = JSON.parse(JSON.stringify(sessionDataDefaults.policyDrafting))
    req.session.data.policyDraftingOwned = true
    req.session.data.policyDraftingSchemaVersion = POLICY_DRAFTING_SCHEMA_VERSION
  }
}

function getPolicyDrafting (req) {
  ensurePolicyDraftingShape(req)
  if (!req.session.data.policyDraftingOwned) {
    req.session.data.policyDrafting = JSON.parse(JSON.stringify(req.session.data.policyDrafting))
    req.session.data.policyDraftingOwned = true
  }
  return req.session.data.policyDrafting
}

// The per-chapter steps, in sidebar order. `done` decides the step's status icon, and together
// they decide the chapter's status on the chapters list.
const CHAPTER_STEPS = [
  { slug: 'officers', label: 'Assign officers', done: chapter => chapter.officers.length > 0 },
  { slug: 'explanatory-text', label: 'Add explanatory text', done: chapter => Boolean(chapter.explanatoryText.trim()) },
  { slug: 'sources', label: 'Add sources', done: chapter => chapter.sources.length > 0 },
  { slug: 'policies', label: 'Manage policies', done: chapter => Boolean(chapter.policiesConfirmed) },
  { slug: 'draft', label: 'Draft policy', done: chapter => Object.keys(chapter.drafts).length > 0 },
  // Goes to Publish plan versions' Share or publish (a new share), not the chapter's own export
  // page, by request. The export page is still there, from the draft's "View and export chapter".
  { slug: 'export', label: 'Share and publish', href: '/plan/manage/versions/share?_new=1', done: chapter => chapter.exports.length > 0 }
]

const pdChapterUrl = (chapter, step) => PD + '/chapters/' + chapter.id + '/' + step

function chapterStatus (chapter) {
  const done = CHAPTER_STEPS.filter(step => step.done(chapter)).length
  if (done === 0) return 'Not started'
  return done === CHAPTER_STEPS.length ? 'Completed' : 'In progress'
}

function newChapter (id, name, startingPointIds) {
  return {
    id,
    name,
    startingPointIds,
    brief: '',
    officers: [],
    explanatoryText: '',
    sources: [],
    policyAreas: null,
    drafts: {},
    exports: []
  }
}

function uniqueChapterId (data, base) {
  const slug = String(base).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chapter'
  let id = slug
  let n = 2
  while (data.chapters.some(chapter => chapter.id === id)) id = slug + '-' + n++
  return id
}

// Keeps the chapters in step with the starting points once they're reviewed: an included
// starting point with no chapter gets one, and a chapter left with none of its starting points
// is removed — unless work has started on it, which is never thrown away. Chapters added by hand
// (never had a starting point) are left alone.
function syncChaptersWithStartingPoints (data) {
  const included = data.startingPoints.filter(point => point.included)
  const includedIds = included.map(point => point.id)

  data.chapters = data.chapters.filter(chapter => {
    const hadStartingPoints = chapter.startingPointIds.length > 0
    chapter.startingPointIds = chapter.startingPointIds.filter(id => includedIds.includes(id))
    const orphaned = hadStartingPoints && chapter.startingPointIds.length === 0
    return !(orphaned && chapterStatus(chapter) === 'Not started' && !chapter.brief)
  })

  included.forEach(point => {
    const covered = data.chapters.some(chapter => chapter.startingPointIds.includes(point.id))
    if (!covered) data.chapters.push(newChapter(uniqueChapterId(data, point.name), point.name, [point.id]))
  })
}

// Materialises the suggested policy areas the first time a chapter's policies are touched, so
// editing or adding one has a list to change.
function ensurePolicyAreas (chapter) {
  if (!Array.isArray(chapter.policyAreas)) {
    chapter.policyAreas = getSuggestedPolicyAreas(chapter.name).map(area => ({
      id: area.ref.toLowerCase(),
      ref: area.ref,
      name: area.name,
      selected: true
    }))
  }
  return chapter.policyAreas
}

function selectedPolicyAreas (chapter) {
  return (chapter.policyAreas || []).filter(area => area.selected)
}

function pdTimestamp () {
  return new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/London' })
}

// Sidebar: the starting points phase, then every chapter, with the current chapter's steps
// nested under it (the shared side navigation's `children`).
//
// The chapters are always listed, so nothing has to be confirmed in "Manage chapters" first.
function buildDraftingSidebar (data, active) {
  const everyChapterHasBrief = data.chapters.length > 0 && data.chapters.every(chapter => chapter.brief.trim())
  const firstWithoutBrief = data.chapters.find(chapter => !chapter.brief.trim())

  const phaseItem = (key, text, href, done) => ({
    text,
    href,
    active: active.page === key,
    status: done ? 'Completed' : (active.page === key ? 'In progress' : 'Not started')
  })

  const sections = [
    {
      heading: 'Starting points',
      items: [
        phaseItem('review', 'Review starting points', PD + '/starting-points', data.reviewed),
        phaseItem('chapters', 'Manage chapters', PD + '/chapters', data.chaptersConfirmed),
        phaseItem('briefs', 'Add briefs',
          firstWithoutBrief ? pdChapterUrl(firstWithoutBrief, 'brief') : PD + '/chapters',
          everyChapterHasBrief)
      ]
    }
  ]

  sections.push({
    heading: 'Chapters',
    items: data.chapters.map(chapter => {
      const item = { text: chapter.name, href: pdChapterUrl(chapter, CHAPTER_STEPS[0].slug) }
      if (chapter.id === active.chapterId) {
        item.children = CHAPTER_STEPS.map(step => {
          const isActive = step.slug === active.step
          return {
            text: step.label,
            href: step.href || pdChapterUrl(chapter, step.slug),
            active: isActive,
            status: step.done(chapter) ? 'Completed' : (isActive ? 'In progress' : 'Not started')
          }
        })
      }
      return item
    })
  })
  return sections
}

// Every chapter page needs the chapter, the sidebar and the breadcrumb root.
function renderChapterPage (req, res, view, step, locals) {
  const data = getPolicyDrafting(req)
  const chapter = req.pdChapter
  res.render('policy-writing-drafting/' + view, Object.assign({
    chapter,
    sidebarSections: buildDraftingSidebar(data, { chapterId: chapter.id, step, page: step === 'brief' ? 'briefs' : null })
  }, locals))
}

// Loads the chapter for every /chapters/:pdChapterId/... route, and sends anything stale
// (a merged or removed chapter) back to the list.
router.param('pdChapterId', (req, res, next, id) => {
  const chapter = getPolicyDrafting(req).chapters.find(candidate => candidate.id === id)
  if (!chapter) return res.redirect(PD + '/chapters')
  req.pdChapter = chapter
  next()
})

router.get(PD, (req, res) => {
  res.render('policy-writing-drafting/index')
})

// --- Starting points ---

router.get(PD + '/starting-points', (req, res) => {
  const data = getPolicyDrafting(req)
  res.render('policy-writing-drafting/starting-points/index', {
    startingPoints: data.startingPoints,
    sidebarSections: buildDraftingSidebar(data, { page: 'review' })
  })
})

router.post(PD + '/starting-points', (req, res) => {
  const data = getPolicyDrafting(req)
  data.reviewed = true
  syncChaptersWithStartingPoints(data)
  res.redirect(PD + '/chapters')
})

router.post(PD + '/starting-points/:pointId/toggle', (req, res) => {
  const point = getPolicyDrafting(req).startingPoints.find(candidate => candidate.id === req.params.pointId)
  if (point) point.included = !point.included
  res.redirect(PD + '/starting-points')
})

const STARTING_POINT_SOURCES = ['Adopted plan', 'New need', 'NPPF/SDS']

router.get(PD + '/starting-points/new', (req, res) => {
  const data = getPolicyDrafting(req)
  res.render('policy-writing-drafting/starting-points/new', {
    sources: STARTING_POINT_SOURCES,
    sidebarSections: buildDraftingSidebar(data, { page: 'review' })
  })
})

router.post(PD + '/starting-points/new', (req, res) => {
  const data = getPolicyDrafting(req)
  const name = (req.body._startingPointName || '').trim()
  if (name) {
    data.startingPoints.push({
      id: 'sp-' + Date.now(),
      name,
      source: STARTING_POINT_SOURCES.includes(req.body._startingPointSource) ? req.body._startingPointSource : 'New need',
      included: true
    })
  }
  res.redirect(PD + '/starting-points')
})

// --- Chapters and briefs ---

router.get(PD + '/chapters', (req, res) => {
  const data = getPolicyDrafting(req)
  res.render('policy-writing-drafting/chapters/index', {
    chapters: data.chapters.map(chapter => Object.assign({ status: chapterStatus(chapter) }, chapter)),
    sidebarSections: buildDraftingSidebar(data, { page: 'chapters' })
  })
})

router.post(PD + '/chapters', (req, res) => {
  const data = getPolicyDrafting(req)
  data.chaptersConfirmed = true
  const next = data.chapters.find(chapter => !chapter.brief.trim()) || data.chapters[0]
  res.redirect(next ? pdChapterUrl(next, 'brief') : PD + '/chapters')
})

router.get(PD + '/chapters/new', (req, res) => {
  const data = getPolicyDrafting(req)
  res.render('policy-writing-drafting/chapters/new', {
    sidebarSections: buildDraftingSidebar(data, { page: 'chapters' })
  })
})

router.post(PD + '/chapters/new', (req, res) => {
  const data = getPolicyDrafting(req)
  const name = (req.body._chapterName || '').trim()
  if (name) data.chapters.push(newChapter(uniqueChapterId(data, name), name, []))
  res.redirect(PD + '/chapters')
})

router.get(PD + '/chapters/:pdChapterId/brief', (req, res) => {
  const data = getPolicyDrafting(req)
  renderChapterPage(req, res, 'chapters/brief', 'brief', {
    chapters: data.chapters,
    requirements: getRequirementsForChapter(req.pdChapter.name),
    nppfUrl: NPPF_URL
  })
})

// Saving the brief. "Assign to chapter" is shown, as in the design, but does nothing: the
// prototype never asks anyone to move a chapter.
router.post(PD + '/chapters/:pdChapterId/brief', (req, res) => {
  req.pdChapter.brief = (req.body._brief || '').trim().slice(0, 500)
  res.redirect(PD + '/chapters')
})

// --- Chapter steps ---

router.get(PD + '/chapters/:pdChapterId/officers', (req, res) => {
  const chapter = req.pdChapter
  renderChapterPage(req, res, 'chapter/officers', 'officers', {
    assigned: chapter.officers.map(id => OFFICERS.find(officer => officer.id === id)).filter(Boolean),
    available: OFFICERS.filter(officer => !chapter.officers.includes(officer.id))
  })
})

router.post(PD + '/chapters/:pdChapterId/officers', (req, res) => {
  const chapter = req.pdChapter
  if (req.body._action === 'continue') return res.redirect(pdChapterUrl(chapter, 'explanatory-text'))

  const officer = OFFICERS.find(candidate => candidate.id === req.body._officer)
  if (officer && !chapter.officers.includes(officer.id)) chapter.officers.push(officer.id)
  res.redirect(pdChapterUrl(chapter, 'officers'))
})

router.post(PD + '/chapters/:pdChapterId/officers/:officerId/remove', (req, res) => {
  const chapter = req.pdChapter
  chapter.officers = chapter.officers.filter(id => id !== req.params.officerId)
  res.redirect(pdChapterUrl(chapter, 'officers'))
})

router.get(PD + '/chapters/:pdChapterId/explanatory-text', (req, res) => {
  renderChapterPage(req, res, 'chapter/explanatory-text', 'explanatory-text', {
    requirements: getRequirementsForChapter(req.pdChapter.name),
    nppfUrl: NPPF_URL
  })
})

router.post(PD + '/chapters/:pdChapterId/explanatory-text', (req, res) => {
  const chapter = req.pdChapter
  chapter.explanatoryText = (req.body._explanatoryText || '').trim()
  res.redirect(pdChapterUrl(chapter, 'sources'))
})

// GIS layers as sources. A chapter's sources are library ids, or 'gis-<layer id>' for a layer
// from the shared gisLayers collection, so a layer's tag is always read live: switching it
// anywhere shows here too. A layer that has since been removed simply drops out.
const PD_LAYER_PREFIX = 'gis-'
const PD_LAYER_SOURCE_TYPE = 'GIS layer'

function pdLayerSource (layer) {
  const view = gisLayerView(layer)
  return {
    id: PD_LAYER_PREFIX + layer.id,
    name: layer.name,
    type: view.typeLabel,
    status: null,
    layer: view
  }
}

function pdSource (req, id) {
  if (typeof id !== 'string') return null
  if (id.startsWith(PD_LAYER_PREFIX)) {
    const layer = findGisLayer(req, id.slice(PD_LAYER_PREFIX.length))
    return layer ? pdLayerSource(layer) : null
  }
  return getLibrarySource(id)
}

// Layers matching a search, by the same AND-of-words rule as searchLibrary, over the layer's
// name, its tag and "gis layer map". Layers have no policy area, designation or site, so any of
// those filters leaves them out, as does a source type other than "GIS layer".
function pdSearchLayers (req, filters) {
  if (filters.type && filters.type !== PD_LAYER_SOURCE_TYPE) return []
  if (filters.area || filters.designation || filters.site) return []
  const words = String(filters.query || '').toLowerCase().split(/\s+/).filter(Boolean)
  return getGisLayers(req).map(pdLayerSource).filter(source => {
    const haystack = (source.name + ' ' + source.type + ' gis layer map spatial').toLowerCase()
    return words.every(word => haystack.includes(word))
  })
}

// Search and filters are sticky in session (the kit stores req.query there), named pd* so they
// can't collide with the evidence library's own evidenceSearch filter. The page number is
// "_page" so it isn't sticky: a new search should start from the first page.
router.get(PD + '/chapters/:pdChapterId/sources', (req, res) => {
  const chapter = req.pdChapter
  const session = req.session.data
  const filters = {
    query: session.pdSearch || '',
    type: session.pdSourceType || '',
    area: session.pdPolicyArea || '',
    designation: session.pdDesignation || '',
    site: session.pdSite || ''
  }
  const searched = Object.values(filters).some(Boolean)
  const results = searched ? searchLibrary(filters).concat(pdSearchLayers(req, filters)) : []
  const pageCount = Math.max(1, Math.ceil(results.length / PD_RESULTS_PER_PAGE))
  const page = Math.min(pageCount, Math.max(1, parseInt(req.query._page, 10) || 1))
  const start = (page - 1) * PD_RESULTS_PER_PAGE

  renderChapterPage(req, res, 'chapter/sources', 'sources', {
    chapterSources: chapter.sources.map(id => pdSource(req, id)).filter(Boolean),
    filters,
    searched,
    results: results.slice(start, start + PD_RESULTS_PER_PAGE),
    resultCount: results.length,
    firstResult: results.length ? start + 1 : 0,
    lastResult: Math.min(start + PD_RESULTS_PER_PAGE, results.length),
    page,
    pageCount,
    statusColours: LIBRARY_STATUS_COLOURS,
    searchTermsJson: JSON.stringify(getLibrarySearchTerms()),
    // Set after "Add selected sources", for the confirmation banner.
    addedCount: parseInt(req.query._added, 10) || 0,
    sourceTypes: SOURCE_TYPES.concat([PD_LAYER_SOURCE_TYPE]),
    pdLayerReturnTo: pdChapterUrl(chapter, 'sources') + '#pd-existing',
    policyAreas: POLICY_AREAS,
    designations: PLANNING_DESIGNATIONS,
    sites: SITES
  })
})

// Adding or removing keeps the user on the page of results they were on.
function sourcesReturnUrl (chapter, page, extra) {
  const params = []
  const pageNumber = parseInt(page, 10)
  if (pageNumber > 1) params.push('_page=' + pageNumber)
  if (extra) params.push(extra)
  return pdChapterUrl(chapter, 'sources') + (params.length ? '?' + params.join('&') : '')
}

// "Add selected sources": every ticked result in one go. Anything already on the chapter is
// skipped, so the banner's count is what was actually added.
router.post(PD + '/chapters/:pdChapterId/sources/add', (req, res) => {
  const chapter = req.pdChapter
  const incoming = asArray(req.body._sourceIds)
    .filter(id => pdSource(req, id) && !chapter.sources.includes(id))
    .filter((id, index, all) => all.indexOf(id) === index)
  chapter.sources.push(...incoming)
  res.redirect(sourcesReturnUrl(chapter, req.body._page, incoming.length ? '_added=' + incoming.length : ''))
})

router.post(PD + '/chapters/:pdChapterId/sources/:sourceId/remove', (req, res) => {
  const chapter = req.pdChapter
  chapter.sources = chapter.sources.filter(id => id !== req.params.sourceId)
  res.redirect(sourcesReturnUrl(chapter, req.body._page))
})

router.get(PD + '/chapters/:pdChapterId/policies', (req, res) => {
  renderChapterPage(req, res, 'chapter/policies', 'policies', {
    policyAreas: ensurePolicyAreas(req.pdChapter)
  })
})

router.post(PD + '/chapters/:pdChapterId/policies', (req, res) => {
  const chapter = req.pdChapter
  const selected = asArray(req.body._policyAreas)
  ensurePolicyAreas(chapter).forEach(area => { area.selected = selected.includes(area.id) })
  chapter.policiesConfirmed = true
  res.redirect(pdChapterUrl(chapter, 'draft'))
})

// One form for both editing a policy area and adding a policy.
router.get(PD + '/chapters/:pdChapterId/policies/new', (req, res) => {
  renderChapterPage(req, res, 'chapter/policy-area', 'policies', { policyArea: null })
})

router.get(PD + '/chapters/:pdChapterId/policies/:areaId/edit', (req, res) => {
  const policyArea = ensurePolicyAreas(req.pdChapter).find(area => area.id === req.params.areaId)
  if (!policyArea) return res.redirect(pdChapterUrl(req.pdChapter, 'policies'))
  renderChapterPage(req, res, 'chapter/policy-area', 'policies', { policyArea })
})

router.post(PD + '/chapters/:pdChapterId/policies/new', (req, res) => {
  const chapter = req.pdChapter
  const ref = (req.body._policyRef || '').trim()
  const name = (req.body._policyName || '').trim()
  if (name) {
    ensurePolicyAreas(chapter).push({
      id: 'pa-' + Date.now(),
      ref,
      name,
      selected: true
    })
  }
  res.redirect(pdChapterUrl(chapter, 'policies'))
})

router.post(PD + '/chapters/:pdChapterId/policies/:areaId/edit', (req, res) => {
  const chapter = req.pdChapter
  const policyArea = ensurePolicyAreas(chapter).find(area => area.id === req.params.areaId)
  if (policyArea) {
    policyArea.ref = (req.body._policyRef || '').trim() || policyArea.ref
    policyArea.name = (req.body._policyName || '').trim() || policyArea.name
  }
  res.redirect(pdChapterUrl(chapter, 'policies'))
})

// The sources the evidence viewer can show: the chapter's own, plus any consultation summary
// that covers this chapter.
function viewerSourcesFor (req, chapter) {
  return chapter.sources
    .concat(getConsultationsForChapter(chapter.name))
    .filter((id, index, all) => all.indexOf(id) === index)
    .map(id => pdSource(req, id))
    .filter(Boolean)
}

function viewerLocals (req, chapter, sourceId) {
  const viewerSources = viewerSourcesFor(req, chapter)
  const viewerSource = viewerSources.find(source => source.id === sourceId) || viewerSources[0] || null
  return {
    viewerSources,
    viewerSource,
    viewerContent: viewerSource ? getViewerContent(viewerSource.id) : null,
    // Every layer on the chapter, for the map the viewer shows when a layer is open.
    viewerLayers: gisMapRows(viewerSources.filter(source => source.layer).map(source => source.layer))
  }
}

// Who a policy is assigned to: one of the chapter's officers, taken in turn down its policy list,
// so each policy keeps the same person and choosing another policy can change the name. A
// chapter with no officers yet falls back to the whole team, so there's always someone shown.
function pdPolicyAssignee (chapter, areas, policyArea) {
  const team = chapter.officers.length
    ? chapter.officers.map(id => OFFICERS.find(officer => officer.id === id)).filter(Boolean)
    : OFFICERS
  return team[areas.indexOf(policyArea) % team.length] || null
}

router.get(PD + '/chapters/:pdChapterId/draft', (req, res) => {
  const chapter = req.pdChapter
  // The suggested policies are ready to draft without visiting Manage policies first.
  ensurePolicyAreas(chapter)
  const areas = selectedPolicyAreas(chapter)
  const policyArea = areas.find(area => area.id === req.query._policy) || areas[0] || null

  renderChapterPage(req, res, 'chapter/draft', 'draft', Object.assign({
    policyAreas: areas,
    policyArea,
    assignees: Object.fromEntries(areas.map(area => [area.id, pdPolicyAssignee(chapter, areas, area)])),
    draft: (policyArea && chapter.drafts[policyArea.id]) || {},
    detailBlocks: pdRichText(policyArea && chapter.drafts[policyArea.id] ? chapter.drafts[policyArea.id].detail : ''),
    detailPlain: pdRichTextPlain(policyArea && chapter.drafts[policyArea.id] ? chapter.drafts[policyArea.id].detail : ''),
    imageUploadUrl: PD + '/images',
    templates: POLICY_TEMPLATES
  }, viewerLocals(req, chapter, req.query._source)))
})

// --- Policy detail: rich text ---
//
// The policy detail is stored as blocks, never as HTML: the editor (initRichText) turns what is
// on screen into JSON, pdCleanRichText keeps only the shapes below, and partials/rich-text.html
// renders them with autoescaping. So nothing a drafter types or pastes is ever trusted as markup.
//   { type: 'paragraph', runs }   { type: 'list', ordered, items: [runs] }
//   { type: 'image', id, alt, caption }
//   run: { text, bold?, italic?, href? }
// A draft saved before the editor existed has a plain string, which pdRichText reads as
// paragraphs, so seeded drafts and export snapshots render either way.

const PD_IMAGE_TYPES = {
  png: { mime: 'image/png', test: bytes => bytes.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpg: { mime: 'image/jpeg', test: bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  gif: { mime: 'image/gif', test: bytes => bytes.slice(0, 4).toString('latin1') === 'GIF8' },
  webp: { mime: 'image/webp', test: bytes => bytes.slice(0, 4).toString('latin1') === 'RIFF' && bytes.slice(8, 12).toString('latin1') === 'WEBP' }
}
const PD_IMAGE_LIMIT = 5 * 1024 * 1024
const PD_IMAGE_ID = /^[a-f0-9]{16}\.(png|jpg|gif|webp)$/
// Uploaded images are kept on disk in the kit's git-ignored .tmp folder rather than in session
// data, which is read and written on every request. They outlive a restart of the dev server.
const PD_IMAGE_DIR = require('path').join(process.cwd(), '.tmp', 'policy-drafting-images')

function pdImageExists (id) {
  return PD_IMAGE_ID.test(id) && require('fs').existsSync(require('path').join(PD_IMAGE_DIR, id))
}

function pdSafeHref (value) {
  const href = typeof value === 'string' ? value.trim() : ''
  if (/^(https?:\/\/|mailto:)/i.test(href) || (href.startsWith('/') && !href.startsWith('//'))) return href.slice(0, 2000)
  return undefined
}

function pdCleanRuns (runs) {
  const cleaned = []
  ;(Array.isArray(runs) ? runs : []).slice(0, 500).forEach(run => {
    if (!run || typeof run.text !== 'string' || !run.text) return
    const next = { text: run.text.slice(0, 10000) }
    if (run.bold === true) next.bold = true
    if (run.italic === true) next.italic = true
    const href = pdSafeHref(run.href)
    if (href) next.href = href
    cleaned.push(next)
  })
  return cleaned
}

function pdCleanRichText (blocks) {
  const cleaned = []
  ;(Array.isArray(blocks) ? blocks : []).slice(0, 500).forEach(block => {
    if (!block) return
    if (block.type === 'paragraph') {
      const runs = pdCleanRuns(block.runs)
      if (runs.some(run => run.text.trim())) cleaned.push({ type: 'paragraph', runs })
    } else if (block.type === 'list') {
      const items = (Array.isArray(block.items) ? block.items : []).slice(0, 200).map(pdCleanRuns)
        .filter(runs => runs.some(run => run.text.trim()))
      if (items.length) cleaned.push({ type: 'list', ordered: block.ordered === true, items })
    } else if (block.type === 'image' && pdImageExists(block.id)) {
      cleaned.push({
        type: 'image',
        id: block.id,
        alt: typeof block.alt === 'string' ? block.alt.trim().slice(0, 500) : '',
        caption: typeof block.caption === 'string' ? block.caption.trim().slice(0, 500) : ''
      })
    }
  })
  return cleaned
}

// Plain text, from the no-JavaScript textarea or a draft saved before the editor: a paragraph
// per blank-line-separated chunk, keeping single line breaks inside it.
function pdRichText (detail) {
  if (Array.isArray(detail)) return detail
  return String(detail || '').split(/\n\s*\n/).map(text => text.trim()).filter(Boolean)
    .map(text => ({ type: 'paragraph', runs: [{ text }] }))
}

// What the no-JavaScript textarea shows. Images can't be shown in it, so it says where they are.
function pdRichTextPlain (detail) {
  return pdRichText(detail).map(block => {
    if (block.type === 'paragraph') return block.runs.map(run => run.text).join('')
    if (block.type === 'list') return block.items.map((runs, index) => (block.ordered ? (index + 1) + '. ' : '- ') + runs.map(run => run.text).join('')).join('\n')
    return '[Image: ' + (block.alt || 'no description') + ']'
  }).join('\n\n')
}

// Reads the request body as bytes. The kit only parses form and JSON bodies, so an image posted
// with its own content type arrives untouched. An oversized body is drained, not kept.
function pdReadBody (req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size <= limit) chunks.push(chunk)
    })
    req.on('end', () => resolve(size > limit ? null : Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

// The editor posts the chosen file's bytes here and gets back the id to put in the draft. The
// type is read from the file's first bytes, not trusted from the request, and SVG is not
// accepted because it can carry script.
router.post(PD + '/images', async (req, res) => {
  try {
    const bytes = await pdReadBody(req, PD_IMAGE_LIMIT)
    if (!bytes) return res.status(413).json({ error: 'The image must be smaller than 5MB' })
    const ext = Object.keys(PD_IMAGE_TYPES).find(key => bytes.length > 12 && PD_IMAGE_TYPES[key].test(bytes))
    if (!ext) return res.status(415).json({ error: 'The image must be a PNG, JPG, GIF or WebP' })
    const id = require('crypto').randomBytes(8).toString('hex') + '.' + ext
    const fs = require('fs')
    fs.mkdirSync(PD_IMAGE_DIR, { recursive: true })
    fs.writeFileSync(require('path').join(PD_IMAGE_DIR, id), bytes)
    res.json({ id, src: PD + '/images/' + id })
  } catch (error) {
    console.error('Policy drafting image upload failed:', error)
    res.status(500).json({ error: 'The image could not be uploaded. Try again.' })
  }
})

router.get(PD + '/images/:imageId', (req, res) => {
  const id = req.params.imageId
  if (!pdImageExists(id)) return res.sendStatus(404)
  res.set('Content-Type', PD_IMAGE_TYPES[id.split('.')[1]].mime)
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Cache-Control', 'private, max-age=31536000, immutable')
  // The folder is .tmp, and sendFile refuses paths through a dot folder unless told otherwise.
  res.sendFile(require('path').join(PD_IMAGE_DIR, id), { dotfiles: 'allow' })
})

// The editor's JSON when JavaScript ran, otherwise the textarea's plain text.
function pdReadPolicyDetail (body) {
  if (typeof body._policyDetailRich === 'string' && body._policyDetailRich) {
    try {
      return pdCleanRichText(JSON.parse(body._policyDetailRich))
    } catch (error) {}
  }
  return pdRichText((body._policyDetail || '').trim())
}

function pdSaveDraft (chapter, policyArea, body) {
  // The draft page no longer has a title field (the policy chosen above it is the title), so a
  // title saved before then is kept rather than blanked.
  const existing = chapter.drafts[policyArea.id] || {}
  chapter.drafts[policyArea.id] = {
    title: typeof body._policyTitle === 'string' ? body._policyTitle.trim() : (existing.title || ''),
    context: (body._policyContext || '').trim(),
    detail: pdReadPolicyDetail(body),
    strategic: body._strategic === 'yes',
    savedAt: pdTimestamp()
  }
  return chapter.drafts[policyArea.id]
}

function pdDraftReturn (chapter, areaId, body) {
  return pdChapterUrl(chapter, 'draft') + '?_policy=' + encodeURIComponent(areaId) +
    (body._source ? '&_source=' + encodeURIComponent(body._source) : '')
}

// A template's text as rich text blocks: blank lines separate blocks, and a block whose every
// line starts "1." or "a." is a numbered list.
function pdTemplateBlocks (text) {
  return text.split(/\n\s*\n/).map(chunk => chunk.split('\n').map(line => line.trim()).filter(Boolean)).filter(lines => lines.length).map(lines => {
    if (lines.every(line => /^([0-9]+|[a-z])\.\s/.test(line))) {
      return { type: 'list', ordered: true, items: lines.map(line => [{ text: line.replace(/^([0-9]+|[a-z])\.\s+/, '') }]) }
    }
    return { type: 'paragraph', runs: [{ text: lines.join(' ') }] }
  })
}

router.post(PD + '/chapters/:pdChapterId/draft/:areaId', (req, res) => {
  const chapter = req.pdChapter
  const policyArea = selectedPolicyAreas(chapter).find(area => area.id === req.params.areaId)
  if (policyArea) pdSaveDraft(chapter, policyArea, req.body)
  res.redirect(pdDraftReturn(chapter, req.params.areaId, req.body))
})

// "Insert template into draft": saves what's typed, then adds the template's skeleton to the end
// of the policy detail, as the side by side prototype does.
router.post(PD + '/chapters/:pdChapterId/draft/:areaId/template', (req, res) => {
  const chapter = req.pdChapter
  const policyArea = selectedPolicyAreas(chapter).find(area => area.id === req.params.areaId)
  const template = getPolicyTemplate(req.body._templateId)
  if (policyArea) {
    const draft = pdSaveDraft(chapter, policyArea, req.body)
    if (template) draft.detail = pdRichText(draft.detail).concat(pdTemplateBlocks(template.text))
  }
  res.redirect(pdDraftReturn(chapter, req.params.areaId, req.body) + '#pd-policy-detail-editor')
})

// The evidence viewer on a page of its own, for "Open in new window".
router.get(PD + '/chapters/:pdChapterId/viewer', (req, res) => {
  res.render('policy-writing-drafting/chapter/viewer', Object.assign({
    chapter: req.pdChapter
  }, viewerLocals(req, req.pdChapter, req.query._source)))
})

// What can be viewed or exported: each drafted-for policy in this chapter, the chapter, or the
// whole plan. Values are "<scope>:<id>" so one select or radio can carry both.
function exportOptions (data, chapter) {
  return selectedPolicyAreas(chapter).map(area => ({
    value: 'policy:' + chapter.id + ':' + area.id,
    text: area.ref + ': ' + area.name
  })).concat([
    { value: 'chapter:' + chapter.id, text: chapter.name + ' (full chapter)' },
    { value: 'plan', text: 'The whole draft plan' }
  ])
}

router.get(PD + '/chapters/:pdChapterId/export', (req, res) => {
  const data = getPolicyDrafting(req)
  const chapter = req.pdChapter
  renderChapterPage(req, res, 'chapter/export', 'export', {
    chapters: data.chapters,
    policyAreas: selectedPolicyAreas(chapter),
    exportOptions: exportOptions(data, chapter),
    exported: req.query._exported ? chapter.exports[chapter.exports.length - 1] : null
  })
})

// The content a view or an export covers, as plain copies, so an export's snapshot stays as it
// was when later drafting changes the chapter. scope is 'policy', 'chapter' or 'plan'.
function buildDraftContent (data, scope, chapterId, policyId) {
  const chapter = data.chapters.find(candidate => candidate.id === chapterId)
  const chapters = scope !== 'plan' && chapter ? [chapter] : data.chapters

  return JSON.parse(JSON.stringify({
    scope,
    chapters: chapters.map(item => ({
      chapter: { name: item.name, explanatoryText: item.explanatoryText },
      policyAreas: selectedPolicyAreas(item)
        .filter(area => scope !== 'policy' || area.id === policyId)
        .map(area => ({
          ref: area.ref,
          name: area.name,
          strategic: Boolean(area.strategic),
          draft: item.drafts[area.id] || null
        }))
    }))
  }))
}

// Export option values are "policy:<chapter>:<policy area>", "chapter:<chapter>" or "plan".
function parseExportOption (value) {
  const [scope, chapterId, policyId] = String(value).split(':')
  return { scope, chapterId, policyId }
}

// No file is produced — the prototype records the export in the chapter's audit log, with a
// snapshot of what was exported so that version can be viewed later.
router.post(PD + '/chapters/:pdChapterId/export', (req, res) => {
  const data = getPolicyDrafting(req)
  const chapter = req.pdChapter
  const option = exportOptions(data, chapter).find(candidate => candidate.value === req.body._what)
  const format = req.body._format === 'word' ? 'Word' : 'PDF'
  if (option) {
    const { scope, chapterId, policyId } = parseExportOption(option.value)
    chapter.exports.push({
      id: 'export-' + Date.now(),
      what: option.text,
      format,
      at: pdTimestamp(),
      by: 'You',
      snapshot: buildDraftContent(data, scope, chapterId, policyId)
    })
    return res.redirect(pdChapterUrl(chapter, 'export') + '?_exported=1')
  }
  res.redirect(pdChapterUrl(chapter, 'export'))
})

// One exported version from the audit log, opened in a new window.
router.get(PD + '/chapters/:pdChapterId/export/:exportId', (req, res) => {
  const chapter = req.pdChapter
  const entry = chapter.exports.find(candidate => candidate.id === req.params.exportId)
  if (!entry || !entry.snapshot) return res.redirect(pdChapterUrl(chapter, 'export'))
  res.render('policy-writing-drafting/preview', Object.assign({ version: entry }, entry.snapshot))
})

// The read-only draft, opened in a new window from "View in new window". _scope is policy,
// chapter or plan.
router.get(PD + '/preview', (req, res) => {
  const data = getPolicyDrafting(req)
  const scope = ['policy', 'chapter', 'plan'].includes(req.query._scope) ? req.query._scope : 'plan'
  res.render('policy-writing-drafting/preview',
    buildDraftContent(data, scope, req.query._chapter, req.query._policy))
})

// --- Managing consultation responses ---
//
// An officer imports a consultation's representations, responds to them — in bulk by theme, or
// one by one — and sends the finished responses for review:
//   /plan/consultation/managing-responses                  - landing page, one link per pathway
//   .../import                                          - upload a CSV (only the name is kept)
//   .../view, .../view/themes                           - View and respond, by consultee or theme
//   .../themes/:crThemeId                               - a theme, and its standard response
//   .../consultees/:crConsulteeId                       - a consultee's representations over time
//   .../templates                                       - every standard response
//   .../check                                           - filter, mark ready and send for review
//   .../review                                          - placeholder: no design yet
// The alternative pathway compares a representation with the same respondent's earlier one:
//   .../officer                                         - the policy officer drafts a response
//   .../inspector                                       - the inspector comments (external user)
//
// Representations themselves are static (app/data/consultation-responses.js). Session data holds
// only what changes, in one object read through getConsultationResponses: uploads, the standard
// response for each theme, and each representation's officer, status and response. A response is
// either { templateId } — so editing a standard response changes every representation it's
// assigned to, as the templates page promises — or { text } written for that one representation.

const CR = '/plan/consultation/managing-responses'
const CONSULTATION_RESPONSES_SCHEMA_VERSION = 2
const CR_PAGE_SIZE = 10
const CR_SIDE_BY_SIDE_PAGE_SIZE = 4

const {
  CURRENT_CONSULTATION: CR_CONSULTATION,
  CONSULTATIONS: CR_CONSULTATIONS,
  TOTAL_RESPONDENTS: CR_TOTAL_RESPONDENTS,
  CURRENT_OFFICER: CR_OFFICER,
  INSPECTOR: CR_INSPECTOR,
  RESPONDENT_TYPES: CR_RESPONDENT_TYPES,
  COMMENT_TYPES: CR_COMMENT_TYPES,
  POLICIES: CR_POLICIES,
  THEMES: CR_THEMES,
  CONSULTEES: CR_CONSULTEES,
  getTheme: getCrTheme,
  getConsultee: getCrConsultee,
  getRepresentations: getCrRepresentations,
  getRepresentation: getCrRepresentation,
  consulteeDocument: crConsulteeDocument,
  startingState: crStartingState
} = require('./data/consultation-responses.js')

function getConsultationResponses (req) {
  if (req.session.data.consultationResponsesSchemaVersion !== CONSULTATION_RESPONSES_SCHEMA_VERSION) {
    req.session.data.consultationResponses = JSON.parse(JSON.stringify(sessionDataDefaults.consultationResponses))
    req.session.data.consultationResponsesOwned = true
    req.session.data.consultationResponsesSchemaVersion = CONSULTATION_RESPONSES_SCHEMA_VERSION
  }
  if (!req.session.data.consultationResponsesOwned) {
    req.session.data.consultationResponses = JSON.parse(JSON.stringify(req.session.data.consultationResponses))
    req.session.data.consultationResponsesOwned = true
  }
  return req.session.data.consultationResponses
}

const CR_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const CR_LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']

// '2026-03-18' -> '18 Mar 2026', or '18 March 2026' with long.
function crDate (iso, long) {
  if (!iso) return ''
  const [year, month, day] = iso.split('-').map(Number)
  return day + ' ' + (long ? CR_LONG_MONTHS : CR_MONTHS)[month - 1] + ' ' + year
}

function crToday () {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
}

function crText (value) {
  return typeof value === 'string' ? value.trim() : ''
}

function crPick (value, allowed) {
  return allowed.includes(value) ? value : ''
}

function crPageNumber (value, pageCount) {
  const page = parseInt(value, 10)
  if (!page || page < 1) return 1
  return Math.min(page, Math.max(pageCount, 1))
}

// Messages and errors survive the redirect in session data and are cleared once shown.
function crFlash (req, text) {
  req.session.data.consultationResponsesFlash = text
}

function crSetErrors (req, errors, values) {
  req.session.data.consultationResponsesErrors = { errors, values: values || {} }
}

function crTake (req, key) {
  const value = req.session.data[key]
  delete req.session.data[key]
  return value
}

// How a response status reads on screen. A representation with no response yet is a draft
// with a note saying what's missing, as in the check-and-send design.
const CR_STATUS = {
  draft: { label: 'Draft', colour: 'grey' },
  ready: { label: 'Ready for review', colour: 'green' },
  changes: { label: 'Needs changes', colour: 'orange' },
  'in-review': { label: 'In review', colour: 'blue' }
}

const CR_COMMENT_COLOURS = { Support: 'green', Objection: 'red', Neutral: 'blue' }

// One representation, static content and session state together, ready to render.
function crRepView (data, rep) {
  const state = data.reps[rep.id]
  const template = state.response && state.response.templateId ? data.templates[state.response.templateId] : null
  let responseText = ''
  if (template) responseText = template.text
  else if (state.response && state.response.text) responseText = state.response.text
  const hasResponse = Boolean(responseText)

  const missing = []
  if (!state.officer) missing.push('Officer')
  if (!hasResponse) missing.push('response')
  let missingNote = ''
  if (missing.length === 2) missingNote = 'Officer and response required'
  else if (missing.length) missingNote = missing[0].charAt(0).toUpperCase() + missing[0].slice(1) + ' required'

  const status = hasResponse ? state.status : 'draft'
  return Object.assign({}, rep, {
    officer: state.officer,
    status,
    statusLabel: CR_STATUS[status].label,
    statusColour: CR_STATUS[status].colour,
    commentColour: CR_COMMENT_COLOURS[rep.commentType],
    hasResponse,
    responseText,
    responseSource: template ? 'template' : (hasResponse ? 'own' : null),
    templateId: template ? state.response.templateId : null,
    missingNote,
    // Ready to send means ready and nothing missing; anything else that isn't already with the
    // reviewers is outstanding and won't be sent.
    outstanding: status !== 'in-review' && !(status === 'ready' && state.officer),
    updated: state.updated,
    inspectorReviewed: state.inspectorReviewed,
    inspectorComments: state.inspectorComments
  })
}

function crRepViews (data) {
  return getCrRepresentations().map(rep => crRepView(data, rep))
}

function crNewestFirst (a, b) {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return a.id < b.id ? 1 : -1
}

function crReadiness (views) {
  const total = views.length
  const ready = views.filter(view => view.status === 'ready' && view.officer).length
  const inReview = views.filter(view => view.status === 'in-review').length
  const changes = views.filter(view => view.status === 'changes').length
  const incomplete = views.filter(view => view.status === 'draft').length
  const unassigned = views.filter(view => !view.officer && view.status !== 'in-review').length
  const outstanding = views.filter(view => view.outstanding).length
  return {
    total,
    ready,
    inReview,
    changes,
    incomplete,
    unassigned,
    outstanding,
    done: ready + inReview,
    percent: total ? Math.round((ready + inReview) / total * 100) : 0
  }
}

// Sidebar statuses follow from the data, using the shared status vocabulary.
function buildCrSidebar (data, active, options) {
  const views = crRepViews(data)
  const total = views.length
  const withResponse = views.filter(view => view.hasResponse).length
  const templates = Object.values(data.templates)
  const finals = templates.filter(template => template.status === 'final').length
  const inReview = views.filter(view => view.status === 'in-review').length
  const started = views.filter(view => ['ready', 'in-review'].includes(view.status)).length

  function progress (done, any, all) {
    if (done === all) return 'Completed'
    return any ? 'In progress' : 'Not started'
  }

  const steps = [
    { key: 'import', text: 'Import consultation', href: CR + '/import', status: data.uploads.length ? 'Completed' : 'Not started' },
    { key: 'view', text: 'View and respond', href: (options && options.viewHref) || CR + '/view', status: progress(withResponse, withResponse, total) },
    { key: 'templates', text: 'Manage response templates', href: CR + '/templates', status: progress(finals, templates.length, CR_THEMES.length) },
    { key: 'check', text: 'Check and send for review', href: CR + '/check', status: progress(inReview, started, total) },
    { key: 'review', text: 'Review responses', href: CR + '/review', status: inReview ? 'Not started' : 'Cannot start' }
  ]
  return [{
    items: steps.map(step => ({ text: step.text, href: step.href, status: step.status, active: step.key === active }))
  }]
}

function renderCr (req, res, view, active, locals) {
  const data = getConsultationResponses(req)
  const failed = crTake(req, 'consultationResponsesErrors') || { errors: {}, values: {} }
  res.render('consultations/managing-responses/' + view, Object.assign({
    data,
    consultation: CR_CONSULTATION,
    crDate,
    flash: crTake(req, 'consultationResponsesFlash'),
    errors: failed.errors,
    values: failed.values,
    errorList: Object.keys(failed.errors).map(id => ({ text: failed.errors[id], href: '#' + id })),
    sidebarSections: buildCrSidebar(data, active, locals && locals.sidebarOptions)
  }, locals))
}

function crConsulteesInTheme (views, themeId) {
  const ids = new Set(views.filter(view => view.themeId === themeId).map(view => view.consulteeId))
  return CR_CONSULTEES.filter(consultee => ids.has(consultee.id))
}

router.post(CR + '/reset', (req, res) => {
  getConsultationResponses(req)
  req.session.data.consultationResponses = crStartingState()
  req.session.data.crTheme = 'heritage'
  req.session.data.crPolicy = 'HE1'
  req.session.data.crRespondentType = ''
  req.session.data.crCommentType = ''
  res.redirect(CR + (req.body._to === 'import' ? '/import' : ''))
})

// --- Import consultation ---

router.get(CR + '/import', (req, res) => {
  renderCr(req, res, 'import', 'import')
})

// The form isn't multipart, so the browser sends only the file's name. That's all we keep.
router.post(CR + '/import', (req, res) => {
  const data = getConsultationResponses(req)
  const fileName = crText(req.body._file).split(/[\\/]/).pop()
  if (!fileName) {
    crSetErrors(req, { file: 'Select a CSV file to upload' })
  } else if (!/\.csv$/i.test(fileName)) {
    crSetErrors(req, { file: 'The selected file must be a CSV' })
  } else {
    data.uploads.unshift({
      id: 'upload-' + Date.now().toString(36),
      title: fileName.replace(/\.csv$/i, ''),
      size: (0.5 + (fileName.length % 30) / 10).toFixed(1) + ' MB',
      date: crToday()
    })
    crFlash(req, fileName + ' has been uploaded')
  }
  res.redirect(CR + '/import')
})

router.post(CR + '/import/:uploadId/remove', (req, res) => {
  const data = getConsultationResponses(req)
  const upload = data.uploads.find(candidate => candidate.id === req.params.uploadId)
  if (upload) {
    data.uploads = data.uploads.filter(candidate => candidate !== upload)
    crFlash(req, upload.title + ' has been removed')
  }
  res.redirect(CR + '/import')
})

// --- View and respond ---

router.get(CR + '/view', (req, res) => {
  const data = getConsultationResponses(req)
  const views = crRepViews(data)
  const search = crText(req.session.data.crConsulteeSearch)
  const rows = CR_CONSULTEES
    .filter(consultee => !search || consultee.name.toLowerCase().includes(search.toLowerCase()))
    .map(consultee => {
      const reps = views.filter(view => view.consulteeId === consultee.id)
      return { consultee, total: reps.length, assigned: reps.filter(view => view.hasResponse).length }
    })
  const pageCount = Math.ceil(rows.length / CR_PAGE_SIZE)
  const page = crPageNumber(req.query._page, pageCount)
  renderCr(req, res, 'view-consultees', 'view', {
    search,
    rows: rows.slice((page - 1) * CR_PAGE_SIZE, page * CR_PAGE_SIZE),
    resultCount: rows.length,
    page,
    pageCount
  })
})

router.get(CR + '/view/themes', (req, res) => {
  renderCr(req, res, 'view-themes', 'view', { themes: CR_THEMES, totalRespondents: CR_TOTAL_RESPONDENTS })
})

router.param('crThemeId', (req, res, next, id) => {
  req.crTheme = getCrTheme(id)
  if (!req.crTheme) return res.redirect(CR + '/view/themes')
  next()
})

router.get(CR + '/themes/:crThemeId', (req, res) => {
  const data = getConsultationResponses(req)
  const theme = req.crTheme
  const views = crRepViews(data).filter(view => view.themeId === theme.id)
  renderCr(req, res, 'theme', 'view', {
    theme,
    template: data.templates[theme.id] || null,
    consultees: crConsulteesInTheme(views, theme.id),
    totalRespondents: CR_TOTAL_RESPONDENTS,
    percent: (theme.respondents / CR_TOTAL_RESPONDENTS * 100).toFixed(1),
    repCount: views.length,
    assignedCount: views.filter(view => view.responseSource === 'template').length,
    ownCount: views.filter(view => view.responseSource === 'own').length,
    unassignedCount: views.filter(view => !view.hasResponse).length
  })
})

// "Assign this response to theme" is the bulk response: the standard response becomes final
// and is assigned to every representation on the theme that doesn't have a response yet.
// Representations with a response written for them keep it.
router.post(CR + '/themes/:crThemeId', (req, res) => {
  const data = getConsultationResponses(req)
  const theme = req.crTheme
  const text = crText(req.body._response)
  const back = CR + '/themes/' + theme.id + '#standard-response'
  if (!text) {
    crSetErrors(req, { response: 'Enter a standard response for this theme' })
    return res.redirect(back)
  }
  const existing = data.templates[theme.id]
  const today = crToday()

  if (req.body._action === 'assign') {
    data.templates[theme.id] = { text, status: 'final', updated: today }
    let count = 0
    const consultees = new Set()
    getCrRepresentations().filter(rep => rep.themeId === theme.id).forEach(rep => {
      const state = data.reps[rep.id]
      if (state.response) return
      state.response = { templateId: theme.id }
      state.status = 'draft'
      state.officer = state.officer || CR_OFFICER
      state.updated = today
      consultees.add(rep.consulteeId)
      count++
    })
    crFlash(req, count
      ? 'Standard response assigned to ' + count + ' representation' + (count === 1 ? '' : 's') + ' from ' + consultees.size + ' consultee' + (consultees.size === 1 ? '' : 's')
      : 'Standard response saved. Every representation on this theme already had a response, so nothing new was assigned')
  } else {
    data.templates[theme.id] = { text, status: existing ? existing.status : 'draft', updated: today }
    crFlash(req, existing && existing.status === 'final' ? 'Standard response updated for every representation it is assigned to' : 'Draft standard response saved')
  }
  res.redirect(back)
})

router.param('crConsulteeId', (req, res, next, id) => {
  req.crConsultee = getCrConsultee(id)
  if (!req.crConsultee) return res.redirect(CR + '/view')
  next()
})

router.get(CR + '/consultees/:crConsulteeId', (req, res) => {
  const data = getConsultationResponses(req)
  const consultee = req.crConsultee
  const reps = crRepViews(data).filter(view => view.consulteeId === consultee.id).sort(crNewestFirst)
  const allInReview = reps.length && reps.every(view => view.status === 'in-review')
  const rounds = CR_CONSULTATIONS
    .filter(round => round.id === CR_CONSULTATION.id || consultee.earlier.includes(round.id))
    .map(round => {
      const current = round.id === CR_CONSULTATION.id
      return {
        id: round.id,
        title: round.title,
        date: current ? reps[0].date : round.date,
        fileName: crConsulteeDocument(consultee, round.id).fileName,
        current,
        statusLabel: current ? (allInReview ? 'In review' : 'Pending response') : 'Response sent',
        statusClass: current ? (allInReview ? 'dlp-cr-status--blue' : 'dlp-cr-status--orange') : 'dlp-cr-status--green'
      }
    })
    .reverse()
  const showResponses = req.query._view === 'responses'
  const selected = rounds.find(round => round.id === req.query._doc) || rounds[0]
  renderCr(req, res, 'consultee', 'view', {
    consultee,
    rounds,
    selected,
    document: crConsulteeDocument(consultee, selected.id),
    showResponses,
    reps
  })
})

// --- Manage response templates ---

router.get(CR + '/templates', (req, res) => {
  const data = getConsultationResponses(req)
  const views = crRepViews(data)
  const rows = []
  const missing = []
  CR_THEMES.forEach(theme => {
    const template = data.templates[theme.id]
    if (!template) return missing.push(theme)
    const themeViews = views.filter(view => view.themeId === theme.id)
    const consultees = crConsulteesInTheme(themeViews, theme.id)
    const assigned = consultees.filter(consultee =>
      themeViews.some(view => view.consulteeId === consultee.id && view.templateId === theme.id))
    rows.push({ theme, template, assigned: assigned.length, consultees: consultees.length })
  })
  renderCr(req, res, 'templates', 'templates', { rows, missing })
})

// --- Check and send for review ---

const CR_CHECK_STATUSES = [
  { value: 'outstanding', text: 'Not ready to send' },
  { value: 'draft', text: 'Draft' },
  { value: 'ready', text: 'Ready for review' },
  { value: 'changes', text: 'Needs changes' },
  { value: 'in-review', text: 'In review' }
]
const CR_REVIEW_STATUSES = [
  { value: 'not-sent', text: 'Not sent for review' },
  { value: 'sent', text: 'Sent for review' }
]
const CR_SORTS = [
  { value: 'updated', text: 'Recently updated' },
  { value: 'respondent', text: 'Respondent (A to Z)' },
  { value: 'policy', text: 'Policy' }
]

function crCheckFilters (sessionData) {
  return {
    search: crText(sessionData.crcSearch),
    theme: crPick(sessionData.crcTheme, CR_THEMES.map(theme => theme.id)),
    policy: crPick(sessionData.crcPolicy, CR_POLICIES.map(policy => policy.ref)),
    respondentType: crPick(sessionData.crcRespondentType, CR_RESPONDENT_TYPES),
    commentType: crPick(sessionData.crcCommentType, CR_COMMENT_TYPES),
    status: crPick(sessionData.crcStatus, CR_CHECK_STATUSES.map(status => status.value)),
    review: crPick(sessionData.crcReview, CR_REVIEW_STATUSES.map(status => status.value)),
    sort: crPick(sessionData.crcSort, CR_SORTS.map(sort => sort.value)) || 'updated'
  }
}

function crMatchesCheck (view, filters) {
  if (filters.theme && view.themeId !== filters.theme) return false
  if (filters.policy && view.policyRef !== filters.policy) return false
  if (filters.respondentType && view.respondentType !== filters.respondentType) return false
  if (filters.commentType && view.commentType !== filters.commentType) return false
  if (filters.status === 'outstanding' && !view.outstanding) return false
  if (filters.status && filters.status !== 'outstanding' && view.status !== filters.status) return false
  if (filters.review === 'sent' && view.status !== 'in-review') return false
  if (filters.review === 'not-sent' && view.status === 'in-review') return false
  if (filters.search) {
    const haystack = [view.consulteeName, view.id, view.text, view.responseText].join(' ').toLowerCase()
    if (!haystack.includes(filters.search.toLowerCase())) return false
  }
  return true
}

const CR_SORTERS = {
  updated: (a, b) => (a.updated === b.updated ? (a.id < b.id ? -1 : 1) : (a.updated < b.updated ? 1 : -1)),
  respondent: (a, b) => a.consulteeName.localeCompare(b.consulteeName) || (a.id < b.id ? -1 : 1),
  policy: (a, b) => a.policyRef.localeCompare(b.policyRef, 'en', { numeric: true }) || (a.id < b.id ? -1 : 1)
}

router.get(CR + '/check', (req, res) => {
  const data = getConsultationResponses(req)
  const views = crRepViews(data)
  const filters = crCheckFilters(req.session.data)
  const byTheme = req.query._view === 'themes'
  const matching = views.filter(view => crMatchesCheck(view, filters)).sort(CR_SORTERS[filters.sort])
  const pageCount = Math.ceil(matching.length / CR_PAGE_SIZE)
  const page = crPageNumber(req.query._page, pageCount)
  const themeRows = CR_THEMES.map(theme => {
    const readiness = crReadiness(views.filter(view => view.themeId === theme.id))
    return Object.assign({ theme }, readiness)
  })
  renderCr(req, res, 'check', 'check', {
    filters,
    byTheme,
    readiness: crReadiness(views),
    themeCount: CR_THEMES.length,
    themeRows,
    results: matching.slice((page - 1) * CR_PAGE_SIZE, page * CR_PAGE_SIZE),
    resultCount: matching.length,
    page,
    pageCount,
    options: crFilterOptions(),
    statuses: CR_CHECK_STATUSES,
    reviewStatuses: CR_REVIEW_STATUSES,
    sorts: CR_SORTS,
    lastUpdated: crDate(crToday(), true)
  })
})

// Marks the ticked responses ready. Only a response with an officer and some wording can be;
// the rest are left alone and the message says how many and why.
router.post(CR + '/check/mark-ready', (req, res) => {
  const data = getConsultationResponses(req)
  const ids = [].concat(req.body._repIds || [])
  let marked = 0
  let skipped = 0
  ids.forEach(id => {
    const rep = getCrRepresentation(id)
    if (!rep) return
    const view = crRepView(data, rep)
    if (view.status === 'in-review') return
    if (!view.hasResponse || !view.officer) { skipped++; return }
    data.reps[id].status = 'ready'
    data.reps[id].updated = crToday()
    marked++
  })
  let message = marked + ' response' + (marked === 1 ? '' : 's') + ' marked ready for review'
  if (skipped) message += '. ' + skipped + ' could not be marked because ' + (skipped === 1 ? 'it has' : 'they have') + ' no officer or no response yet'
  crFlash(req, message)
  res.redirect(CR + '/check' + (req.body._page ? '?_page=' + encodeURIComponent(req.body._page) : ''))
})

router.post(CR + '/check/send', (req, res) => {
  const data = getConsultationResponses(req)
  let sent = 0
  crRepViews(data).forEach(view => {
    if (view.status === 'ready' && view.officer) {
      data.reps[view.id].status = 'in-review'
      data.reps[view.id].updated = crToday()
      sent++
    }
  })
  crFlash(req, sent
    ? sent + ' response' + (sent === 1 ? '' : 's') + ' sent to the Planning Policy review team'
    : 'There were no ready responses to send')
  res.redirect(CR + '/check')
})

router.get(CR + '/review', (req, res) => {
  renderCr(req, res, 'review', 'review')
})

// --- Side-by-side views (alternative pathway) ---
//
// Both list the representations matching four sticky filters (crTheme, crPolicy,
// crRespondentType, crCommentType — the kit stores them from the query string) and show the
// selected one beside the same respondent's earlier representation and the LPA's published
// reply to it. The officer drafts a response; the inspector comments.

// Select options for the filters, as { value, text }.
function crFilterOptions () {
  return {
    themes: CR_THEMES.map(theme => ({ value: theme.id, text: theme.title })),
    policies: CR_POLICIES.map(policy => ({ value: policy.ref, text: policy.ref + ' — ' + policy.title })),
    respondentTypes: CR_RESPONDENT_TYPES.map(type => ({ value: type, text: type })),
    commentTypes: CR_COMMENT_TYPES.map(type => ({ value: type, text: type }))
  }
}

function crSideBySideFilters (sessionData) {
  return {
    theme: crPick(sessionData.crTheme, CR_THEMES.map(theme => theme.id)),
    policy: crPick(sessionData.crPolicy, CR_POLICIES.map(policy => policy.ref)),
    respondentType: crPick(sessionData.crRespondentType, CR_RESPONDENT_TYPES),
    commentType: crPick(sessionData.crCommentType, CR_COMMENT_TYPES)
  }
}

function crSideBySide (req, data) {
  const filters = crSideBySideFilters(req.session.data)
  const matching = crRepViews(data).filter(view => crMatchesCheck(view, filters)).sort(crNewestFirst)
  const pageCount = Math.ceil(matching.length / CR_SIDE_BY_SIDE_PAGE_SIZE)
  let selected = matching.find(view => view.id === req.query._rep) || null
  // A representation linked to directly is shown even if the filters have moved on since.
  if (!selected && req.query._rep) {
    const rep = getCrRepresentation(req.query._rep)
    if (rep) selected = crRepView(data, rep)
  }
  const selectedIndex = selected ? matching.findIndex(view => view.id === selected.id) : -1
  const page = req.query._page
    ? crPageNumber(req.query._page, pageCount)
    : (selectedIndex >= 0 ? Math.floor(selectedIndex / CR_SIDE_BY_SIDE_PAGE_SIZE) + 1 : 1)
  const pageItems = matching.slice((page - 1) * CR_SIDE_BY_SIDE_PAGE_SIZE, page * CR_SIDE_BY_SIDE_PAGE_SIZE)
  if (!selected) selected = pageItems[0] || null

  const theme = getCrTheme(filters.theme)
  const policy = CR_POLICIES.find(candidate => candidate.ref === filters.policy)
  const summary = [theme ? theme.title : 'All themes', policy ? policy.ref + ' — ' + policy.title : 'All policies']
  return {
    filters,
    filterSummary: summary.join(' · '),
    matching,
    pageItems,
    page,
    pageCount,
    firstItem: matching.length ? (page - 1) * CR_SIDE_BY_SIDE_PAGE_SIZE + 1 : 0,
    lastItem: (page - 1) * CR_SIDE_BY_SIDE_PAGE_SIZE + pageItems.length,
    selected,
    options: crFilterOptions()
  }
}

router.get(CR + '/officer', (req, res) => {
  const data = getConsultationResponses(req)
  const view = crSideBySide(req, data)
  const templateOptions = CR_THEMES
    .filter(theme => data.templates[theme.id])
    .map(theme => ({ id: theme.id, title: theme.title, text: data.templates[theme.id].text, status: data.templates[theme.id].status }))
  renderCr(req, res, 'officer', 'view', Object.assign(view, {
    templateOptions,
    preview: req.query._preview === '1',
    sidebarOptions: { viewHref: CR + '/officer' }
  }))
})

// Save, mark ready or preview. A response whose wording is still exactly the chosen template's is
// stored as that template, so it keeps following edits to it; anything changed is the officer's own.
router.post(CR + '/officer/:repId', (req, res) => {
  const data = getConsultationResponses(req)
  const rep = getCrRepresentation(req.params.repId)
  if (!rep) return res.redirect(CR + '/officer')
  const state = data.reps[rep.id]
  const templateId = crPick(req.body._template, Object.keys(data.templates))
  const template = templateId ? data.templates[templateId] : null
  let text = crText(req.body._response)
  if (!text && template) text = template.text
  const action = ['save', 'ready', 'preview'].includes(req.body._action) ? req.body._action : 'save'
  const back = CR + '/officer?_rep=' + rep.id + (req.body._page ? '&_page=' + encodeURIComponent(req.body._page) : '')

  if (!text) {
    crSetErrors(req, { response: 'Enter an LPA response, or choose a template to start from' }, { template: templateId })
    return res.redirect(back + '#lpa-response')
  }
  state.response = template && text === template.text ? { templateId } : { text }
  state.officer = state.officer || CR_OFFICER
  state.updated = crToday()
  if (action === 'ready') {
    state.status = 'ready'
    crFlash(req, 'Response to ' + rep.id + ' marked ready for review')
  } else {
    state.status = 'draft'
    crFlash(req, action === 'preview' ? '' : 'Draft response to ' + rep.id + ' saved')
  }
  res.redirect(back + (action === 'preview' ? '&_preview=1#preview' : ''))
})

router.get(CR + '/inspector', (req, res) => {
  const data = getConsultationResponses(req)
  const view = crSideBySide(req, data)
  renderCr(req, res, 'inspector', 'inspector', Object.assign(view, {
    reviewedCount: view.matching.filter(rep => rep.inspectorReviewed).length,
    inspector: CR_INSPECTOR
  }))
})

router.post(CR + '/inspector/:repId', (req, res) => {
  const data = getConsultationResponses(req)
  const rep = getCrRepresentation(req.params.repId)
  if (!rep) return res.redirect(CR + '/inspector')
  const state = data.reps[rep.id]
  const back = CR + '/inspector?_rep=' + rep.id + (req.body._page ? '&_page=' + encodeURIComponent(req.body._page) : '')
  const text = crText(req.body._comment)

  if (req.body._action === 'reviewed') {
    state.inspectorReviewed = !state.inspectorReviewed
    if (text) state.inspectorComments.push({ author: CR_INSPECTOR, date: crToday(), text })
    crFlash(req, rep.id + (state.inspectorReviewed ? ' marked as reviewed' : ' marked as not reviewed'))
    return res.redirect(back)
  }
  if (!text) {
    crSetErrors(req, { comment: 'Enter a comment' })
    return res.redirect(back + '#inspector-comment')
  }
  state.inspectorComments.push({ author: CR_INSPECTOR, date: crToday(), text })
  crFlash(req, 'Comment saved on ' + rep.id)
  res.redirect(back + '#inspector-comments')
})

// --- Make your plan (project management) ---
//
// /plan/manage/getting-ready, built from the Figma frames in the git-ignored
// `Figma screenshots/Project management/` folder. An officer works through the first tasks of
// plan-making: the timetable, the Project Initiation Documentation (PID) and the notice of
// intention to commence.
//
//   /                          landing page, with a reset per entry point
//   /overview                  "Make your plan": every task, its status and progress
//   /timetable                 the timetable's three steps
//   /timetable/milestones      add or change plan milestones (?_milestone=<id>)
//   /timetable/committee       schedule milestones for committee (?_timeline=open for the panel)
//   /timetable/check           check and publish timetable
//   /timetable/preview         the published timetable on its own, for a new tab
//   /timetable/export.csv      the timetable in its data format
//   /pid, /pid/:section        the PID and its sections; /pid/approval(/send) to sign it off
//   /notice(/preview)          publish the notice of intention to commence
//
// Everything is one object, req.session.data.projectManagement, read only through
// getProjectManagement. Free-text fields are named `_…` so the kit doesn't copy them into
// session data. Every status is derived from that object by pmStatuses, never stored.

const PM = '/plan/manage/getting-ready'
// 2 added scoping activities' starting points and GIS connection.
// 4 added timetableTool, Create timetable's state.
// 5 added timetableTool.extras, milestones the officer adds.
const PROJECT_MANAGEMENT_SCHEMA_VERSION = 5
const PMD = require('./data/project-management.js')

function getProjectManagement (req) {
  if (req.session.data.projectManagementSchemaVersion !== PROJECT_MANAGEMENT_SCHEMA_VERSION) {
    req.session.data.projectManagement = JSON.parse(JSON.stringify(sessionDataDefaults.projectManagement))
    req.session.data.projectManagementOwned = true
    req.session.data.projectManagementSchemaVersion = PROJECT_MANAGEMENT_SCHEMA_VERSION
  }
  if (!req.session.data.projectManagementOwned) {
    req.session.data.projectManagement = JSON.parse(JSON.stringify(req.session.data.projectManagement))
    req.session.data.projectManagementOwned = true
  }
  return req.session.data.projectManagement
}

const PM_STARTS = {
  start: { build: PMD.startingState, redirect: PM + '/overview' },
  midway: { build: PMD.midwayState, redirect: PM + '/overview', scoping: true }
}

// Part way through, the scoping consultation is under way, so the starting points due before it
// are done. They are the policy-writing prefilled variant's, copied; its plan layers are added
// to the shared collection as this journey's too, through the same connection.
function pmSeedScoping (req, state) {
  const prefilled = sessionDataDefaults.policyStartingPointItems.prefilled
  STARTING_POINT_STEPS.filter(step => step.group === 'now').forEach(step => {
    state.startingPoints[step.slug] = JSON.parse(JSON.stringify(prefilled[step.slug] || []))
  })
  state.gisConnection = JSON.parse(JSON.stringify(sessionDataDefaults.policyGisConnection.prefilled))
  state.startingPoints[GIS_STEP].forEach(item => addGisLayer(req, item.layerId, 'plan', 'starting-points:' + SCOPING_JOURNEY))
}

// Layers added in scoping activities leave with the state that added them.
function pmClearScopingLayers (req) {
  const origin = 'starting-points:' + SCOPING_JOURNEY
  getGisLayers(req).filter(layer => layer.origins.includes(origin))
    .forEach(layer => removeGisLayerOrigin(req, layer.id, origin))
}

// The starting points wizard's steps as Make your plan shows them: a step is done once it has
// anything in it, as in the policy-writing sidebar.
function pmScopingSteps (state) {
  return STARTING_POINT_STEPS.map(step => {
    const count = (state.startingPoints[step.slug] || []).length
    return {
      slug: step.slug,
      group: step.group,
      title: step.navLabel,
      description: count ? count + ' added' : step.hint,
      status: count ? 'Completed' : 'Not started',
      href: PM + '/scoping-activities/' + step.slug
    }
  })
}

// Events after the proposed plan consultation can't be dated yet, so a timetable is complete
// without them. The timeline shows them as "Date needed".
const PM_LATER_STAGES = ['gateway-3', 'examination', 'adopted']

const PM_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']

function pmText (value) {
  return typeof value === 'string' ? value.trim() : ''
}

function pmToday () {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
}

// "2027-02-01" → "1 February 2027". Anything else comes back empty.
function pmFormatDate (iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!match) return ''
  return Number(match[3]) + ' ' + PM_MONTHS[Number(match[2]) - 1] + ' ' + match[1]
}

function pmDateParts (iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  return match ? { day: String(Number(match[3])), month: String(Number(match[2])), year: match[1] } : {}
}

// Reads a GOV.UK date input posted as `<name>-day` etc. An empty date is allowed (`iso: ''`);
// callers decide whether it's required.
function pmReadDate (body, name) {
  const day = pmText(body[name + '-day'])
  const month = pmText(body[name + '-month'])
  const year = pmText(body[name + '-year'])
  const parts = { day, month, year }
  if (!day && !month && !year) return { iso: '', parts }
  const d = Number(day)
  const m = Number(month)
  const y = Number(year)
  const date = new Date(Date.UTC(y, m - 1, d))
  const valid = /^\d{1,2}$/.test(day) && /^\d{1,2}$/.test(month) && /^\d{4}$/.test(year) &&
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
  if (!valid) return { iso: '', parts, invalid: true }
  return { iso: year + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), parts }
}

function pmMoney (value) {
  const cleaned = pmText(value).replace(/[£,\s]/g, '')
  return cleaned
}

function pmNextId (prefix) {
  return prefix + Date.now().toString(36) + Math.floor(Math.random() * 1000)
}

// Errors, and what was typed into the form that caused them, survive the redirect in session
// data and are cleared as soon as they're shown. A flash message works the same way.
function pmSetErrors (req, errors, values) {
  req.session.data.projectManagementErrors = { errors, values: values || {} }
}

function pmTakeErrors (req) {
  const stored = req.session.data.projectManagementErrors || { errors: {}, values: {} }
  delete req.session.data.projectManagementErrors
  return stored
}

function pmFlash (req, text) {
  req.session.data.projectManagementFlash = text
}

function pmTakeFlash (req) {
  const text = req.session.data.projectManagementFlash
  delete req.session.data.projectManagementFlash
  return text || ''
}

function pmErrorList (errors) {
  return Object.keys(errors).map(id => ({ text: errors[id], href: '#' + id }))
}

function pmLabelForMilestone (item) {
  const type = PMD.getEventType(item.event)
  return type ? type.label : (item.reference || 'New milestone')
}

function pmMilestoneRequired (item) {
  const type = PMD.getEventType(item.event)
  return !type || !PM_LATER_STAGES.includes(type.stage)
}

function pmCommittee (id) {
  return PMD.COMMITTEES.find(committee => committee.id === id)
}

function pmCommitteeLabel (committee) {
  return committee.name + ' - ' + pmFormatDate(committee.date)
}

// --- Statuses ---
//
// Every status and progress bar comes from here, so the overview, the sidebar and each task's
// own page can't disagree. Progress is the share of a task's steps that are done.

function pmCountStatus (done, total) {
  if (total && done >= total) return 'Completed'
  if (done > 0) return 'In progress'
  return 'Not started'
}

function pmFilled (pid, fields) {
  return fields.filter(field => pmText(pid[field])).length
}

const PM_GOVERNANCE_FIELDS = ['governanceSummary', 'councilLeadName', 'councilLeadEmail', 'sponsorName', 'sponsorEmail', 'seniorEngagement']
const PM_NOTICE_FIELDS = ['area', 'timetableLink', 'addresses', 'updates']

function pmTimetableSteps (state) {
  const required = state.milestones.filter(pmMilestoneRequired)
  const dated = required.filter(item => item.eventDate).length
  const assigned = state.committeeItems.filter(item => item.committee).length
  const timetable = state.timetable
  return [
    {
      key: 'milestones',
      title: 'Add or change plan milestones',
      description: 'Enter the planned date for each event in your timetable.',
      href: PM + '/timetable/milestones',
      status: pmCountStatus(dated, required.length)
    },
    {
      key: 'committee',
      title: 'Schedule milestones for committee',
      description: 'Link events from your timetable to your committee dates.',
      href: PM + '/timetable/committee',
      status: pmCountStatus(assigned, state.committeeItems.length)
    },
    {
      key: 'check',
      title: 'Check and publish timetable',
      description: 'Add a publication statement, check how the timetable will look and publish it.',
      href: PM + '/timetable/check',
      status: timetable.published ? 'Completed' : (timetable.statementSaved ? 'In progress' : 'Not started')
    }
  ]
}

function pmBudgetStatus (pid) {
  const filled = PMD.BUDGET_CATEGORIES.filter(category =>
    PMD.BUDGET_YEARS.some(year => pmText(pid.budget[category.key + '-' + year]))).length
  return pmCountStatus(filled, PMD.BUDGET_CATEGORIES.length)
}

// The PID's sections, in the order the design lists them. `link` sections live elsewhere.
const PM_PID_SECTIONS = [
  {
    slug: 'about',
    title: 'About the plan',
    status: pid => pmText(pid.planTitle) ? 'Completed' : (pid.lastUpdated ? 'In progress' : 'Not started')
  },
  {
    slug: 'timetable',
    title: 'Timetable',
    link: PM + '/create-timetable',
    linkText: 'Go to timetable',
    status: (pid, state) => pmTimetableToolStatus(state).status
  },
  {
    slug: 'governance',
    title: 'Governance',
    status: pid => pmCountStatus(pmFilled(pid, PM_GOVERNANCE_FIELDS), PM_GOVERNANCE_FIELDS.length)
  },
  {
    slug: 'staff',
    title: 'Staff resource and management',
    crumb: 'Staff resource',
    status: pid => (pid.saved.staff && pid.staff.length && pid.teamLead)
      ? 'Completed'
      : (pid.staff.length || pmText(pid.supportNeeds) ? 'In progress' : 'Not started')
  },
  {
    slug: 'evidence',
    title: 'Evidence',
    link: '/plan/sources',
    linkText: 'Go to evidence summary',
    // Lives in the Evidence prototype, which records no progress this one can read.
    status: () => 'Not started'
  },
  {
    slug: 'related',
    title: 'Related strategies, papers and documentation',
    crumb: 'Related documentation',
    status: pid => pid.saved.related ? 'Completed' : (pid.related.length ? 'In progress' : 'Not started')
  },
  {
    slug: 'stakeholder',
    title: 'Stakeholder engagement',
    status: pid => pmText(pid.engagementApproach) ? 'Completed' : 'Not started'
  },
  {
    slug: 'budget',
    title: 'Budget',
    status: pid => pmBudgetStatus(pid)
  },
  {
    slug: 'risks',
    title: 'Risks and mitigations',
    crumb: 'Risks',
    status: pid => (pid.saved.risks && pid.risks.length) ? 'Completed' : (pid.risks.length ? 'In progress' : 'Not started')
  },
  {
    slug: 'approval',
    title: 'Approve this PID',
    crumb: 'Approval',
    status: pid => pid.approval.approved ? 'Completed' : (pid.approval.sent ? 'In progress' : 'Not started')
  }
]

function pmPidSection (slug) {
  return PM_PID_SECTIONS.find(section => section.slug === slug)
}

function pmPidSections (state) {
  return PM_PID_SECTIONS.map(section => Object.assign({}, section, {
    status: section.status(state.pid, state),
    href: section.link || PM + '/pid/' + section.slug
  }))
}

// Sections that must be finished before the PID can go for approval: everything this
// prototype can record, which leaves out Evidence (in another prototype) and approval itself.
function pmPidOutstanding (state) {
  return pmPidSections(state).filter(section =>
    !['evidence', 'approval'].includes(section.slug) && section.status !== 'Completed')
}

function pmStatuses (state) {
  const timetable = pmTimetableToolStatus(state)
  const timetableDone = timetable.status === 'Completed'

  const sections = pmPidSections(state).filter(section => !section.link)
  const pidDone = Boolean(state.pid.approval.approved)
  const pidCompleted = sections.filter(section => section.status === 'Completed').length
  const pidStarted = sections.some(section => section.status !== 'Not started')

  const notice = state.notice
  const noticeFilled = PM_NOTICE_FIELDS.filter(field => pmText(notice[field])).length
  let noticeStatus = 'Not started'
  if (notice.published) noticeStatus = 'Completed'
  else if (!pidDone && (timetableDone || noticeFilled)) noticeStatus = 'Blocked'
  else if (noticeFilled) noticeStatus = 'In progress'

  const scopingSteps = pmScopingSteps(state)
  const scopingDone = scopingSteps.filter(step => step.status === 'Completed').length

  return {
    timetable,
    pid: {
      status: pidDone ? 'Completed' : (pidStarted ? 'In progress' : 'Not started'),
      progress: pidDone ? 1 : pidCompleted / sections.length
    },
    notice: {
      status: noticeStatus,
      progress: notice.published ? 1 : noticeFilled / (PM_NOTICE_FIELDS.length + 1),
      blockedReason: noticeStatus === 'Blocked' ? 'The Project Initiation Documentation must be approved before you publish the notice.' : ''
    },
    scopingActivities: {
      status: scopingDone === scopingSteps.length ? 'Completed' : (scopingDone ? 'In progress' : 'Not started'),
      progress: scopingDone / scopingSteps.length
    },
    scopingConsultation: {
      status: state.scopingConsultationStarted ? 'In progress' : 'Not started',
      progress: null
    }
  }
}

// The overview's cards, in the design's order. `start` is how a not-started task is begun: a
// link, or (for the scoping consultation, which lives in another prototype) a form that records
// it was started on the way there.
function pmTasks (state) {
  const statuses = pmStatuses(state)
  const team = PMD.TEAM
  return [
    {
      key: 'timetable',
      title: 'Timetable',
      description: 'Create and publish your timetable',
      href: PM + '/create-timetable',
      assignees: [team.dd, team.sm]
    },
    {
      key: 'notice',
      title: 'Publish timetable and notice',
      description: 'Publish your timetable and notification to start the plan making process',
      href: PM + '/notice',
      assignees: [team.dd, team.rk]
    },
    {
      key: 'pid',
      title: 'Project Initiation Documentation',
      description: 'Decide how you will manage and govern the plan making as a project',
      href: PM + '/pid',
      assignees: [team.sm, team.dd, team.jo]
    },
    {
      key: 'scopingActivities',
      title: 'Scoping activities',
      description: 'Scope your plan-making and set a vision',
      href: PM + '/scoping-activities',
      assignees: [team.jo]
    },
    {
      key: 'scopingConsultation',
      title: 'Scoping consultation',
      description: 'Manage public engagement on the scope of the local plan',
      href: PM + '/scoping-consultation',
      startAction: PM + '/scoping-consultation/start',
      assignees: [team.rk, team.dd]
    }
  ].map(task => Object.assign(task, statuses[task.key], {
    progressPercent: statuses[task.key].progress === null ? null : Math.round(statuses[task.key].progress * 100)
  }))
}

// On a scoping activities page its steps are nested under it, with `activeStep` current.
function buildPmSidebar (state, active, activeStep) {
  const statuses = pmStatuses(state)
  const items = [
    { key: 'timetable', text: 'Create and publish timetable', href: PM + '/create-timetable' },
    { key: 'pid', text: 'Project Initiation Documentation', href: PM + '/pid' },
    { key: 'scopingActivities', text: 'Scoping activities', href: PM + '/scoping-activities' },
    { key: 'scopingConsultation', text: 'Scoping consultation', href: PM + '/scoping-consultation' },
    { key: 'notice', text: 'Publish notice of plan-making', href: PM + '/notice' }
  ]
  return [{
    items: items.map(item => ({
      text: item.text,
      href: item.href,
      active: item.key === active && !activeStep,
      status: statuses[item.key].status,
      children: item.key === 'scopingActivities' && active === item.key
        ? pmScopingSteps(state).map(step => ({ text: step.title, href: step.href, active: step.slug === activeStep, status: step.status }))
        : undefined
    }))
  }]
}

function renderPm (req, res, view, active, locals) {
  const state = getProjectManagement(req)
  const stored = pmTakeErrors(req)
  res.render('project-management/make-your-plan/' + view, Object.assign({
    pm: state,
    pmBase: PM,
    statuses: pmStatuses(state),
    timetableSteps: pmTimetableSteps(state),
    errors: stored.errors,
    values: stored.values,
    errorList: pmErrorList(stored.errors),
    flash: pmTakeFlash(req),
    formatDate: pmFormatDate,
    dateParts: pmDateParts,
    guidanceUrl: PMD.GUIDANCE_URL,
    guidanceSearchUrl: PMD.GUIDANCE_SEARCH_URL,
    sidebarSections: buildPmSidebar(state, active, locals && locals.step ? locals.step.slug : null)
  }, locals))
}

router.post(PM + '/reset', (req, res) => {
  const start = PM_STARTS[req.body._stage] || PM_STARTS.start
  getProjectManagement(req)
  pmClearScopingLayers(req)
  req.session.data.projectManagement = start.build()
  req.session.data.projectManagementOwned = true
  if (start.scoping) pmSeedScoping(req, req.session.data.projectManagement)
  delete req.session.data.projectManagementErrors
  delete req.session.data.projectManagementFlash
  res.redirect(start.redirect)
})

// --- Overview ---

router.get(PM + '/overview', (req, res) => {
  const state = getProjectManagement(req)
  const tasks = pmTasks(state)
  renderPm(req, res, 'overview', null, {
    tasks,
    anyStarted: tasks.some(task => task.status !== 'Not started'),
    currentTasks: tasks.filter(task => task.status !== 'Completed'),
    completedTasks: tasks.filter(task => task.status === 'Completed')
  })
})

// The scoping consultation isn't built yet. Starting it here records that it has begun, so the
// overview can say so, and then goes to its placeholder.
router.post(PM + '/scoping-consultation/start', (req, res) => {
  getProjectManagement(req).scopingConsultationStarted = true
  res.redirect(PM + '/scoping-consultation')
})

router.get(PM + '/scoping-consultation', (req, res) => {
  renderPm(req, res, 'not-designed', 'scopingConsultation', {
    title: 'Scoping consultation',
    text: 'This section of the prototype has not been built yet.',
    standIn: false
  })
})

// --- Scoping activities: the policy starting points wizard ---
//
// The same steps, handlers and step body as /plan/make/policy-writing/:variant/starting-points (see
// SCOPING_JOURNEY), inside Make your plan's own page shell and sidebar.

router.get(PM + '/scoping-activities', (req, res) => {
  const steps = pmScopingSteps(getProjectManagement(req))
  renderPm(req, res, 'scoping-activities/index', 'scopingActivities', {
    groups: [
      { heading: 'Policy starting points – now', steps: steps.filter(step => step.group === 'now') },
      { heading: 'Policy starting points – next', steps: steps.filter(step => step.group === 'next') }
    ]
  })
})

router.get(PM + '/scoping-activities/:step', (req, res) => {
  const locals = spStepLocals(req, SCOPING_JOURNEY, req.params.step)
  if (!locals) return res.redirect(PM + '/scoping-activities')
  renderPm(req, res, 'scoping-activities/step', 'scopingActivities', Object.assign(locals, {
    continueHref: PM + '/scoping-activities',
    backHref: PM + '/scoping-activities'
  }))
})

router.post(PM + '/scoping-activities/' + GIS_STEP + '/connect', (req, res) => spConnect(req, res, SCOPING_JOURNEY))
router.post(PM + '/scoping-activities/' + GIS_STEP + '/disconnect', (req, res) => spDisconnect(req, res, SCOPING_JOURNEY))
router.post(PM + '/scoping-activities/' + GIS_STEP + '/layers', (req, res) => spAddLayers(req, res, SCOPING_JOURNEY))
router.post(PM + '/scoping-activities/:step', (req, res) => spSaveItem(req, res, SCOPING_JOURNEY))
router.post(PM + '/scoping-activities/:step/:itemId/remove', (req, res) => spRemoveItem(req, res, SCOPING_JOURNEY))

// --- Readiness checker ---
//
// Every check from the gateway 1 readiness checker, with its status, note and audit log. Statuses
// are set by hand; the "Automated by the system" rows are seeded. See CLAUDE.md.

function pmReadiness (state) {
  return PMD.READINESS_SECTIONS.map(section => Object.assign({}, section, {
    checks: section.checks.map(item => Object.assign({}, item, state.readiness[item.id] || { status: 'Not started', note: '', log: [] }))
  }))
}

// "DD-MM-YYYY HH:MM", as the design's audit logs show.
function pmLogTime () {
  const format = { timeZone: 'Europe/London', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', format).formatToParts(new Date()).map(part => [part.type, part.value]))
  return parts.day + '-' + parts.month + '-' + parts.year + ' ' + parts.hour + ':' + parts.minute
}

// Loads the check for /readiness-checker/:readinessCheckId/..., or goes back to the page.
function pmReadinessCheck (req, res) {
  const found = PMD.getReadinessCheck(req.params.readinessCheckId)
  if (!found) {
    res.redirect(PM + '/readiness-checker')
    return null
  }
  const state = getProjectManagement(req)
  if (!state.readiness[found.check.id]) state.readiness[found.check.id] = { status: 'Not started', note: '', log: [] }
  return Object.assign({ state, entry: state.readiness[found.check.id] }, found)
}

router.get(PM + '/readiness-checker', (req, res) => {
  renderPm(req, res, 'readiness-checker/index', null, {
    sections: pmReadiness(getProjectManagement(req))
  })
})

router.get(PM + '/readiness-checker/:readinessCheckId/status', (req, res) => {
  const found = pmReadinessCheck(req, res)
  if (!found) return
  renderPm(req, res, 'readiness-checker/status', null, {
    section: found.section,
    check: found.check,
    entry: found.entry,
    statuses: PMD.READINESS_STATUSES.map(status => ({ status, hint: PMD.readinessDescriptor(found.check, status) }))
  })
})

// Nothing is required: no choice, or the same status, just goes back.
router.post(PM + '/readiness-checker/:readinessCheckId/status', (req, res) => {
  const found = pmReadinessCheck(req, res)
  if (!found) return
  const status = req.body._status
  if (PMD.READINESS_STATUSES.includes(status) && status !== found.entry.status) {
    found.entry.status = status
    const comment = PMD.readinessDescriptor(found.check, status)
    found.entry.log.push(Object.assign({ at: pmLogTime(), by: PMD.OFFICER.name, activity: 'Status changed to ' + status }, comment ? { comment } : {}))
    pmFlash(req, 'Status updated to ' + status)
  }
  res.redirect(PM + '/readiness-checker#check-' + found.check.id)
})

router.get(PM + '/readiness-checker/:readinessCheckId/note', (req, res) => {
  const found = pmReadinessCheck(req, res)
  if (!found) return
  renderPm(req, res, 'readiness-checker/note', null, {
    section: found.section,
    check: found.check,
    entry: found.entry
  })
})

// A blank note removes the note.
router.post(PM + '/readiness-checker/:readinessCheckId/note', (req, res) => {
  const found = pmReadinessCheck(req, res)
  if (!found) return
  const note = pmText(req.body._note)
  if (note !== found.entry.note) {
    const activity = !note ? 'Note removed' : (found.entry.note ? 'Note updated' : 'Note added')
    found.entry.note = note
    found.entry.log.push({ at: pmLogTime(), by: PMD.OFFICER.name, activity })
    pmFlash(req, activity)
  }
  res.redirect(PM + '/readiness-checker#check-' + found.check.id)
})

// --- Timetable ---

// --- Create timetable: a recreation of the real service's timetable tool ---
//
// Rebuilt from github.com/unboxed/digital-local-plans (the Rails app in staging): its plan
// details form, its "Enter dates for your timetable" table, its milestone edit form with the same
// validation, and its export. See CLAUDE.md. The timetable's entry points (overview card, sidebar,
// PID) come here; the Figma-based flow under /timetable is still reachable by URL.
//
//   /create-timetable                    the milestones table (the details form if none yet)
//   /create-timetable/details            enter or change the plan's details
//   /create-timetable/milestones/:ttKey  add or change one milestone's dates
//   /create-timetable/export.zip         the timetable and its metadata as two CSVs

const PM_TT = PM + '/create-timetable'

router.get(PM + '/timetable-placeholder', (req, res) => res.redirect(PM_TT))

function pmTimetableTool (state) {
  return state.timetableTool
}

// Not started until the plan's details are saved; complete once every milestone has a planned
// date. The service has no published state for a timetable yet, so this is the prototype's.
function pmTimetableToolStatus (state) {
  const tool = pmTimetableTool(state)
  if (!tool.details) return { status: 'Not started', progress: 0 }
  const dated = tool.events.filter(event => event.eventDate).length
  if (dated === tool.events.length) return { status: 'Completed', progress: 1 }
  return { status: 'In progress', progress: dated / tool.events.length }
}

// Whole months from Gateway 1 (commencement) to adoption, as the service's plan_duration counts
// them: the difference in calendar months, ignoring the day.
function pmTimetableDuration (events) {
  const date = key => (events.find(event => event.key === key) || {}).eventDate
  const start = date('gateway-1-self-assessment')
  const end = date('adopted')
  if (!start || !end) return null
  const months = iso => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7))
  return months(end) - months(start)
}

function pmDaysBetween (fromIso, toIso) {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000)
}

// The service's two timetable validators, run over the events as they would be after a save,
// keeping only what concerns the milestone being saved. Out-of-order dates are errors; gaps that
// are too short are warnings, which the officer can save past ("Save anyway").
//
// The service words a gap warning the wrong way round ("Start scoping consultation should come at
// least 21 days after End scoping consultation"), so it reads correctly here.
function pmTimetableChecks (events, key) {
  const name = k => PMD.getTimetableEvent(k).name
  const dated = PMD.TIMETABLE_EVENTS
    .map(milestone => events.find(event => event.key === milestone.key && event.eventDate))
    .filter(Boolean)
  const errors = []
  for (let i = 1; i < dated.length; i++) {
    const earlier = dated[i - 1]
    const later = dated[i]
    if (later.eventDate < earlier.eventDate && (earlier.key === key || later.key === key)) {
      errors.push(name(later.key) + ' cannot come before ' + name(earlier.key))
    }
  }
  const warnings = []
  if (!errors.length) {
    PMD.TIMETABLE_GAPS.forEach(gap => {
      if (gap.from !== key && gap.to !== key) return
      const from = events.find(event => event.key === gap.from)
      const to = events.find(event => event.key === gap.to)
      if (!from.eventDate || !to.eventDate) return
      if (pmDaysBetween(from.eventDate, to.eventDate) < gap.days) {
        warnings.push(name(gap.to) + ' should be at least ' + gap.label + ' after ' + name(gap.from) + '.')
      }
    })
  }
  return { errors, warnings }
}

function renderPmTimetable (req, res, view, locals) {
  renderPm(req, res, 'create-timetable/' + view, 'timetable', Object.assign({
    ttBase: PM_TT,
    tool: pmTimetableTool(getProjectManagement(req)),
    checkAndProvideUrl: PMD.TIMETABLE_CHECK_AND_PROVIDE_URL,
    // This design has no sidebar: each step links to its GOV.UK guidance in the right-hand column.
    pmNoSidebar: true,
    stepGuidance: PMD.TIMETABLE_GUIDANCE[view]
  }, locals))
}

router.get(PM_TT, (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  if (!tool.details) return res.redirect(PM_TT + '/details')
  renderPmTimetable(req, res, 'index', {
    duration: pmTimetableDuration(tool.events),
    rows: pmTimetableRows(tool)
  })
})

// The required milestones in the service's order, with the officer's own milestones slotted in by
// date: each goes just before the first dated required milestone that comes after it.
function pmTimetableRows (tool) {
  const pending = tool.extras.slice().sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    .map(extra => Object.assign({ extra: true }, extra, {
      committee: extra.type === 'committee' ? PMD.getTimetableCommittee(extra.committeeId) : null
    }))
  const rows = []
  PMD.TIMETABLE_EVENTS.forEach((milestone, index) => {
    const event = tool.events.find(item => item.key === milestone.key)
    while (event.eventDate && pending.length && pending[0].eventDate < event.eventDate) rows.push(pending.shift())
    rows.push(Object.assign({ number: index + 1 }, milestone, event))
  })
  return rows.concat(pending)
}

// --- Added milestones: committee meetings and the officer's own ---
//
// Not in the service: added in the prototype. Kept apart from the required milestones, so the
// service's validators and the export see only those.
//
//   /create-timetable/add                  choose: your own milestone or a committee meeting
//   /create-timetable/add/committee        upcoming committee meetings (?_committee, ?_year)
//   /create-timetable/add/committee/:ttCommitteeId   name a committee meeting as a milestone
//   /create-timetable/add/custom           add your own milestone
//   /create-timetable/extra/:ttExtraId     change one; /remove to remove it

router.get(PM_TT + '/add', (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  if (!tool.details) return res.redirect(PM_TT)
  renderPmTimetable(req, res, 'add', {})
})

router.post(PM_TT + '/add', (req, res) => {
  if (req.body._type === 'custom') return res.redirect(PM_TT + '/add/custom')
  if (req.body._type === 'committee') return res.redirect(PM_TT + '/add/committee')
  pmSetErrors(req, { type: 'Select the type of milestone you want to add' })
  res.redirect(PM_TT + '/add')
})

router.get(PM_TT + '/add/committee', (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  if (!tool.details) return res.redirect(PM_TT)
  const today = pmToday()
  const committee = PMD.TIMETABLE_COMMITTEE_NAMES.find(item => item.slug === req.query._committee)
  const year = /^\d{4}$/.test(req.query._year || '') ? req.query._year : ''
  // By default, the next 12 months.
  const until = String(Number(today.slice(0, 4)) + 1) + today.slice(4)
  const upcoming = PMD.TIMETABLE_COMMITTEES.filter(meeting => meeting.date >= today)
  const shown = upcoming.filter(meeting =>
    (!committee || meeting.name === committee.name) &&
    (year ? meeting.date.startsWith(year) : meeting.date <= until))
  const added = {}
  tool.extras.filter(extra => extra.committeeId).forEach(extra => { added[extra.committeeId] = extra })

  // Grouped by month, each month showing the timetable's own milestones that fall in it, so the
  // officer can see which meeting comes before a milestone.
  const months = []
  shown.forEach(meeting => {
    const month = meeting.date.slice(0, 7)
    let group = months.find(item => item.month === month)
    if (!group) {
      group = {
        month,
        title: PM_MONTHS[Number(month.slice(5)) - 1] + ' ' + month.slice(0, 4),
        meetings: [],
        milestones: pmTimetableRows(tool).filter(row => row.eventDate && row.eventDate.startsWith(month))
      }
      months.push(group)
    }
    group.meetings.push(Object.assign({}, meeting, { added: added[meeting.id] }))
  })

  renderPmTimetable(req, res, 'committees', {
    months,
    committees: PMD.TIMETABLE_COMMITTEE_NAMES,
    selectedCommittee: committee ? committee.slug : '',
    years: [...new Set(upcoming.map(meeting => meeting.date.slice(0, 4)))],
    selectedYear: year
  })
})

function pmTimetableExtraForm (req, res, extra, locals) {
  const tool = pmTimetableTool(getProjectManagement(req))
  if (!tool.details) return res.redirect(PM_TT)
  renderPmTimetable(req, res, 'extra', Object.assign({ extra }, locals))
}

router.get(PM_TT + '/add/committee/:ttCommitteeId', (req, res) => {
  const meeting = PMD.getTimetableCommittee(req.params.ttCommitteeId)
  if (!meeting || meeting.date < pmToday()) return res.redirect(PM_TT + '/add/committee')
  pmTimetableExtraForm(req, res, { type: 'committee', committeeId: meeting.id, eventDate: meeting.date, name: '', notes: '' }, {
    meeting,
    action: PM_TT + '/add/committee/' + meeting.id
  })
})

router.get(PM_TT + '/add/custom', (req, res) => {
  pmTimetableExtraForm(req, res, { type: 'custom', name: '', eventDate: '', notes: '' }, {
    action: PM_TT + '/add/custom'
  })
})

router.get(PM_TT + '/extra/:ttExtraId', (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  const extra = tool.extras.find(item => item.id === req.params.ttExtraId)
  if (!extra) return res.redirect(PM_TT)
  pmTimetableExtraForm(req, res, extra, {
    meeting: extra.type === 'committee' ? PMD.getTimetableCommittee(extra.committeeId) : null,
    action: PM_TT + '/extra/' + extra.id,
    editing: true
  })
})

// One handler for adding and changing. A committee milestone's date is the meeting's, so only its
// name and notes are read; your own milestone needs a future date too.
function pmSaveTimetableExtra (req, res, extra, back, isNew) {
  const tool = pmTimetableTool(getProjectManagement(req))
  if (!tool.details) return res.redirect(PM_TT)
  const name = pmText(req.body._name)
  const notes = pmText(req.body._notes)
  const values = { name, notes }
  const errors = {}
  if (!name) errors.name = 'Enter a name for the milestone'
  let eventDate = extra.eventDate
  if (extra.type === 'custom') {
    const date = pmReadDate(req.body, '_eventDate')
    values.eventDate = date.parts
    const { day, month, year } = date.parts
    if (!day || !month || !year) errors.eventDate = 'Enter a planned date'
    else if (date.invalid) errors.eventDate = 'Enter a valid planned date'
    else if (date.iso < pmToday()) errors.eventDate = 'The planned date must be in the future'
    else if (Number(year) > 2050) errors.eventDate = 'The planned date must be before 2050'
    eventDate = date.iso
  }
  if (Object.keys(errors).length) {
    pmSetErrors(req, errors, values)
    return res.redirect(back)
  }
  Object.assign(extra, { name, notes, eventDate, entryDate: pmToday() })
  if (isNew) {
    extra.id = pmNextId('x')
    tool.extras.push(extra)
  }
  pmFlash(req, name + (isNew ? ' added' : ' updated'))
  res.redirect(PM_TT)
}

router.post(PM_TT + '/add/committee/:ttCommitteeId', (req, res) => {
  const meeting = PMD.getTimetableCommittee(req.params.ttCommitteeId)
  if (!meeting || meeting.date < pmToday()) return res.redirect(PM_TT + '/add/committee')
  pmSaveTimetableExtra(req, res, { type: 'committee', committeeId: meeting.id, eventDate: meeting.date },
    PM_TT + '/add/committee/' + meeting.id, true)
})

router.post(PM_TT + '/add/custom', (req, res) => {
  pmSaveTimetableExtra(req, res, { type: 'custom' }, PM_TT + '/add/custom', true)
})

router.post(PM_TT + '/extra/:ttExtraId', (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  const extra = tool.extras.find(item => item.id === req.params.ttExtraId)
  if (!extra) return res.redirect(PM_TT)
  pmSaveTimetableExtra(req, res, extra, PM_TT + '/extra/' + extra.id, false)
})

router.post(PM_TT + '/extra/:ttExtraId/remove', (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  const extra = tool.extras.find(item => item.id === req.params.ttExtraId)
  if (extra) {
    tool.extras.splice(tool.extras.indexOf(extra), 1)
    pmFlash(req, extra.name + ' removed')
  }
  res.redirect(PM_TT)
})

// --- Plan details ---

const PM_TT_DETAIL_FIELDS = ['reference', 'name', 'description', 'periodStartYear', 'periodEndYear',
  'documentationUrl', 'documentUrl', 'notes']

router.get(PM_TT + '/details', (req, res) => {
  renderPmTimetable(req, res, 'details')
})

// Every field is optional while the timetable is a draft, as in the service; only the years are
// checked. Saving for the first time makes the milestone records.
router.post(PM_TT + '/details', (req, res) => {
  const state = getProjectManagement(req)
  const tool = pmTimetableTool(state)
  const values = {}
  PM_TT_DETAIL_FIELDS.forEach(field => { values[field] = pmText(req.body['_' + field]) })

  const errors = {}
  const yearMessage = 'Enter a year in the format YYYY, for example 2024'
  const year = value => /^\d+$/.test(value) && Number(value) >= 1900 && Number(value) <= 2100
  if (values.periodStartYear && !year(values.periodStartYear)) errors.periodStartYear = yearMessage
  if (values.periodEndYear && !year(values.periodEndYear)) errors.periodEndYear = yearMessage
  if (!errors.periodStartYear && !errors.periodEndYear && values.periodStartYear && values.periodEndYear &&
      Number(values.periodEndYear) < Number(values.periodStartYear)) {
    errors.periodEndYear = 'Plan period end year must be the same as or after the start year'
  }
  if (!errors.periodEndYear && values.periodEndYear && Number(values.periodEndYear) <= Number(pmToday().slice(0, 4))) {
    errors.periodEndYear = 'Plan period end year must be in the future'
  }
  if (Object.keys(errors).length) {
    pmSetErrors(req, errors, values)
    return res.redirect(PM_TT + '/details')
  }

  if (!tool.details) tool.events = PMD.timetableToolEvents(values.reference)
  tool.details = values
  res.redirect(PM_TT)
})

// --- One milestone ---

function pmTimetableEventFor (req, res) {
  const tool = pmTimetableTool(getProjectManagement(req))
  const event = tool.details && tool.events.find(item => item.key === req.params.ttKey)
  if (!event) {
    res.redirect(PM_TT)
    return null
  }
  return { tool, event, milestone: PMD.getTimetableEvent(event.key) }
}

router.get(PM_TT + '/milestones/:ttKey', (req, res) => {
  const found = pmTimetableEventFor(req, res)
  if (!found) return
  const index = PMD.TIMETABLE_EVENTS.indexOf(found.milestone)
  const neighbours = [PMD.TIMETABLE_EVENTS[index - 1], PMD.TIMETABLE_EVENTS[index + 1]].filter(Boolean)
  renderPmTimetable(req, res, 'milestone', {
    event: found.event,
    milestone: found.milestone,
    adjacent: neighbours.map(milestone => ({
      name: milestone.name,
      eventDate: found.tool.events.find(event => event.key === milestone.key).eventDate
    }))
  })
})

router.post(PM_TT + '/milestones/:ttKey', (req, res) => {
  const found = pmTimetableEventFor(req, res)
  if (!found) return
  const { tool, event, milestone } = found
  const back = PM_TT + '/milestones/' + encodeURIComponent(event.key)

  const reference = pmText(req.body._reference)
  const notes = pmText(req.body._notes)
  const eventDate = pmReadDate(req.body, '_eventDate')
  const actualDate = pmReadDate(req.body, '_actualDate')
  const entryDate = pmReadDate(req.body, '_entryDate')
  const values = {
    reference,
    notes,
    eventDate: eventDate.parts,
    actualDate: actualDate.parts,
    entryDate: entryDate.parts
  }

  const errors = {}
  if (!reference) errors.reference = 'Enter a unique reference'
  const { day, month, year } = eventDate.parts
  if (!day || !month || !year) errors.eventDate = 'Enter a planned date'
  else if (eventDate.invalid) errors.eventDate = 'Enter a valid planned date'
  else if (eventDate.iso < pmToday()) errors.eventDate = 'The planned date must be in the future'
  else if (Number(year) > 2050) errors.eventDate = 'The planned date must be before 2050'
  // The service quietly drops a date it can't read; the prototype says so instead.
  if (actualDate.invalid) errors.actualDate = 'Enter a valid actual date'
  if (entryDate.invalid) errors.entryDate = 'Enter a valid entry date'

  let warnings = []
  if (!Object.keys(errors).length) {
    const after = tool.events.map(item => item.key === event.key ? Object.assign({}, item, { eventDate: eventDate.iso }) : item)
    const checks = pmTimetableChecks(after, event.key)
    if (checks.errors.length) errors.eventDate = checks.errors.join('. ')
    warnings = checks.warnings
  }
  if (Object.keys(errors).length) {
    pmSetErrors(req, errors, values)
    return res.redirect(back)
  }
  if (warnings.length && req.body._warningsConfirmed !== 'true') {
    pmSetErrors(req, {}, Object.assign(values, { warnings }))
    return res.redirect(back)
  }

  const changes = { reference, notes, eventDate: eventDate.iso, actualDate: actualDate.iso }
  const changed = Object.keys(changes).some(field => changes[field] !== (event[field] || ''))
  Object.assign(event, changes)
  // As the service does: any change besides the entry date itself makes the entry date today.
  event.entryDate = changed ? pmToday() : entryDate.iso
  pmFlash(req, milestone.name + ' updated')
  res.redirect(PM_TT)
})

// --- Export ---
//
// The service sends a zip of two CSVs: the timetable (one row per milestone) and its metadata.
// Column names are the service's, which follow planning.data.gov.uk's local plan datasets.

// A minimal zip writer (stored, not compressed), so the export needs no new dependency.
const PM_CRC_TABLE = (() => {
  const table = []
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    table.push(c >>> 0)
  }
  return table
})()

function pmCrc32 (buffer) {
  let crc = 0xFFFFFFFF
  for (const byte of buffer) crc = PM_CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function pmZip (files) {
  const locals = []
  const centrals = []
  let offset = 0
  files.forEach(file => {
    const name = Buffer.from(file.name)
    const data = Buffer.from(file.content)
    const crc = pmCrc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, name, data)
    centrals.push(central, name)
    offset += local.length + name.length + data.length
  })
  const directory = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat(locals.concat([directory, end]))
}

function pmCsv (header, rows) {
  return [header].concat(rows).map(row => row.map(pmCsvCell).join(',')).join('\n') + '\n'
}

router.get(PM_TT + '/export.zip', (req, res) => {
  const tool = pmTimetableTool(getProjectManagement(req))
  if (!tool.details) return res.redirect(PM_TT)
  const details = tool.details
  const timetableCsv = pmCsv(
    ['reference', 'plan', 'plan-event', 'event-date', 'actual-date', 'entry-date', 'notes'],
    PMD.TIMETABLE_EVENTS.map(milestone => {
      const event = tool.events.find(item => item.key === milestone.key)
      return [event.reference, event.plan, event.key, event.eventDate, event.actualDate, event.entryDate, event.notes]
    })
  )
  // local-planning-authorities, required-housing and entry-date aren't on the details form; the
  // service leaves them empty on a draft too.
  const metadataCsv = pmCsv(
    ['reference', 'name', 'dataset', 'description', 'local-planning-authorities', 'period-start-date',
      'period-end-date', 'documentation-url', 'document-url', 'required-housing', 'entry-date', 'notes'],
    [[details.reference, details.name, 'local-plan', details.description, '', details.periodStartYear,
      details.periodEndYear, details.documentationUrl, details.documentUrl, '', '', details.notes]]
  )
  const prefix = 'timetable-' + (details.reference || 'timetable') + '-' + pmToday()
  res.set('Content-Type', 'application/zip')
  res.set('Content-Disposition', 'attachment; filename="' + prefix.replace(/[^\w.-]/g, '-') + '.zip"')
  res.send(pmZip([
    { name: prefix + '-data.csv', content: timetableCsv },
    { name: prefix + '-metadata.csv', content: metadataCsv }
  ]))
})

// --- Timetable (the earlier, Figma-based flow; reachable by URL only) ---

router.get(PM + '/timetable', (req, res) => {
  renderPm(req, res, 'timetable/index', 'timetable')
})

function pmMilestoneView (item) {
  return Object.assign({}, item, { label: pmLabelForMilestone(item) })
}

function pmMilestoneSummary (state) {
  const required = state.milestones.filter(pmMilestoneRequired)
  return required.filter(item => item.eventDate).length + ' of ' + required.length + ' milestones have dates entered.'
}

router.get(PM + '/timetable/milestones', (req, res) => {
  const state = getProjectManagement(req)
  const isNew = req.query._milestone === 'new'
  const selected = isNew
    ? Object.assign(PMD.milestone(''), { id: 'new', reference: '', entryDate: pmToday() })
    : (state.milestones.find(item => item.id === req.query._milestone) || state.milestones[0])
  renderPm(req, res, 'timetable/milestones', 'timetable', {
    milestones: state.milestones.map(pmMilestoneView),
    selected: pmMilestoneView(selected),
    isNew,
    eventTypes: PMD.EVENT_TYPES,
    today: pmToday(),
    stepStatus: pmTimetableSteps(state)[0].status
  })
})

router.post(PM + '/timetable/milestones/:id', (req, res) => {
  const state = getProjectManagement(req)
  const isNew = req.params.id === 'new'
  const existing = state.milestones.find(item => item.id === req.params.id)
  if (!isNew && !existing) return res.redirect(PM + '/timetable/milestones')
  const back = PM + '/timetable/milestones?_milestone=' + encodeURIComponent(req.params.id)

  const reference = pmText(req.body._reference)
  const plan = pmText(req.body._plan)
  const event = PMD.getEventType(req.body._event) ? req.body._event : ''
  const eventDate = pmReadDate(req.body, '_eventDate')
  const actualDate = pmReadDate(req.body, '_actualDate')
  const entryDate = pmReadDate(req.body, '_entryDate')
  const notes = pmText(req.body._notes)

  const errors = {}
  if (!reference) errors.reference = 'Enter a reference for this event'
  else if (state.milestones.some(item => item.reference === reference && item.id !== req.params.id)) {
    errors.reference = 'Another milestone already has this reference. Give each event a unique reference'
  }
  if (!plan) errors.plan = 'Enter the reference of the plan this event belongs to'
  if (!event) errors.event = 'Select the type of plan event'
  if (eventDate.invalid) errors.eventDate = 'Planned date must be a real date, for example 1 4 2027'
  if (actualDate.invalid) errors.actualDate = 'Actual date must be a real date, for example 1 4 2027'
  if (entryDate.invalid) errors.entryDate = 'Entry date must be a real date, for example 20 7 2026'
  if (Object.keys(errors).length) {
    pmSetErrors(req, errors, {
      reference, plan, event, notes,
      eventDate: eventDate.parts, actualDate: actualDate.parts, entryDate: entryDate.parts
    })
    return res.redirect(back)
  }

  const item = existing || { id: pmNextId('m') }
  Object.assign(item, {
    reference,
    plan,
    event,
    eventDate: eventDate.iso,
    actualDate: actualDate.iso,
    entryDate: entryDate.iso || pmToday(),
    notes
  })
  if (!existing) state.milestones.push(item)
  // Changing a published timetable means publishing it again.
  state.timetable.published = ''
  pmFlash(req, pmLabelForMilestone(item) + ' saved successfully. ' + pmMilestoneSummary(state))
  if (req.body._action === 'add-another') return res.redirect(PM + '/timetable/milestones?_milestone=new')
  res.redirect(PM + '/timetable/milestones?_milestone=' + encodeURIComponent(item.id))
})

// The timeline panel: every milestone, then every committee item, in the order the design
// shows them. A milestone that has happened is Completed; one with a date is Upcoming.
function pmTimeline (state) {
  const milestones = state.milestones.map(item => {
    let status = 'Date needed'
    if (item.actualDate) status = 'Completed'
    else if (item.eventDate) status = 'Upcoming'
    return {
      title: pmLabelForMilestone(item),
      href: PM + '/timetable/milestones?_milestone=' + encodeURIComponent(item.id),
      date: pmFormatDate(item.actualDate || item.eventDate),
      status,
      sortDate: item.actualDate || item.eventDate || '9999'
    }
  })
  const committeeItems = state.committeeItems.map(item => {
    const committee = pmCommittee(item.committee)
    return {
      title: item.title,
      href: PM + '/timetable/committee#item-' + item.id,
      date: committee ? pmFormatDate(committee.date) : '',
      status: committee ? 'Scheduled' : 'Not yet assigned',
      committee: committee ? committee.name : '',
      sortDate: committee ? committee.date : '9999'
    }
  })
  return milestones.concat(committeeItems).sort((a, b) => a.sortDate < b.sortDate ? -1 : (a.sortDate > b.sortDate ? 1 : 0))
}

router.get(PM + '/timetable/committee', (req, res) => {
  const state = getProjectManagement(req)
  const items = state.committeeItems
  renderPm(req, res, 'timetable/committee', 'timetable', {
    unassigned: items.filter(item => !pmCommittee(item.committee)),
    committees: PMD.COMMITTEES.map(committee => ({
      id: committee.id,
      label: pmCommitteeLabel(committee),
      items: items.filter(item => item.committee === committee.id)
    })),
    committeeOptions: PMD.COMMITTEES.map(committee => ({ value: committee.id, text: pmCommitteeLabel(committee) })),
    committeeDatesUrl: PMD.COMMITTEE_DATES_URL,
    timelineOpen: req.query._timeline === 'open',
    timeline: pmTimeline(state),
    stepStatus: pmTimetableSteps(state)[1].status
  })
})

router.post(PM + '/timetable/committee', (req, res) => {
  const state = getProjectManagement(req)
  state.committeeItems.forEach(item => {
    const value = req.body['_committee-' + item.id]
    if (value === undefined) return
    item.committee = pmCommittee(value) ? value : ''
  })
  const assigned = state.committeeItems.filter(item => item.committee).length
  pmFlash(req, 'Committee schedule saved. ' + assigned + ' of ' + state.committeeItems.length + ' items are assigned to a committee date.')
  res.redirect(PM + '/timetable/committee')
})

router.post(PM + '/timetable/committee/items', (req, res) => {
  const state = getProjectManagement(req)
  const title = pmText(req.body._title)
  const description = pmText(req.body._description)
  if (!title) {
    pmSetErrors(req, { itemTitle: 'Enter a name for the item' }, { title, description })
    return res.redirect(PM + '/timetable/committee#add-item')
  }
  const item = { id: pmNextId('ci'), title, description, committee: '' }
  state.committeeItems.push(item)
  pmFlash(req, title + ' added to events to schedule.')
  res.redirect(PM + '/timetable/committee#item-' + item.id)
})

// The timetable as the authority's website would show it: stages, with a consultation's end
// date as the date representations must be received by.
function buildPublishedTimetable (state) {
  return PMD.PUBLISHED_STAGES.map((stage, index) => {
    const items = state.milestones.filter(item => {
      const type = PMD.getEventType(item.event)
      return type && type.stage === stage.stage
    })
    const start = items.find(item => (PMD.getEventType(item.event).part || 'start') === 'start')
    const end = items.find(item => PMD.getEventType(item.event).part === 'end')
    return Object.assign({}, stage, {
      number: index + 1,
      date: start ? pmFormatDate(start.eventDate) : '',
      endDate: end ? pmFormatDate(end.eventDate) : '',
      hasEnd: Boolean(end),
      editHref: start ? PM + '/timetable/milestones?_milestone=' + encodeURIComponent(start.id) : PM + '/timetable/milestones'
    })
  })
}

router.get(PM + '/timetable/check', (req, res) => {
  const state = getProjectManagement(req)
  renderPm(req, res, 'timetable/check', 'timetable', {
    published: buildPublishedTimetable(state),
    checkAndProvideUrl: PMD.CHECK_AND_PROVIDE_URL,
    stepStatus: pmTimetableSteps(state)[2].status
  })
})

router.post(PM + '/timetable/check', (req, res) => {
  const state = getProjectManagement(req)
  const statement = pmText(req.body._statement)
  const timetable = state.timetable
  if (!statement) {
    pmSetErrors(req, { statement: 'Enter a statement confirming that the timetable is to have effect' }, { statement })
    return res.redirect(PM + '/timetable/check')
  }
  if (statement !== timetable.statement) timetable.published = ''
  timetable.statement = statement
  timetable.statementSaved = true

  if (req.body._action !== 'publish') {
    pmFlash(req, 'Statement saved.')
    return res.redirect(PM + '/timetable/check')
  }
  // Only what can be dated now: events after the proposed plan consultation may stay blank.
  const undated = state.milestones.filter(pmMilestoneRequired).filter(item => !item.eventDate)
  if (undated.length) {
    pmSetErrors(req, {
      milestones: 'Enter a planned date for every milestone up to the proposed plan consultation before you publish the timetable. ' +
        pmMilestoneSummary(state).replace(/\.$/, '') + ', so ' + undated.length + ' still need one.'
    })
    return res.redirect(PM + '/timetable/check')
  }
  timetable.published = pmToday()
  pmFlash(req, 'Your timetable has been published.')
  res.redirect(PM + '/timetable')
})

router.get(PM + '/timetable/preview', (req, res) => {
  const state = getProjectManagement(req)
  res.render('project-management/make-your-plan/timetable/preview', {
    pm: state,
    published: buildPublishedTimetable(state)
  })
})

function pmCsvCell (value) {
  const text = String(value || '')
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

router.get(PM + '/timetable/export.csv', (req, res) => {
  const state = getProjectManagement(req)
  const header = ['reference', 'plan', 'plan-event', 'event-date', 'actual-date', 'entry-date', 'notes']
  const rows = state.milestones.map(item =>
    [item.reference, item.plan, item.event, item.eventDate, item.actualDate, item.entryDate, item.notes].map(pmCsvCell).join(','))
  res.set('Content-Type', 'text/csv; charset=utf-8')
  res.set('Content-Disposition', 'attachment; filename="local-plan-timetable.csv"')
  res.send([header.join(',')].concat(rows).join('\n') + '\n')
})

// --- Project Initiation Documentation ---

router.get(PM + '/pid', (req, res) => {
  renderPm(req, res, 'pid/index', 'pid', { sections: pmPidSections(getProjectManagement(req)) })
})

function pmPidStaffView (pid) {
  return pid.staff.map(member => Object.assign({}, member, { lead: member.id === pid.teamLead }))
}

// The approval check-your-answers rows, section by section, each with a Change link back to it.
function pmPidSummary (state) {
  const pid = state.pid
  const show = value => pmText(value) || '—'
  const money = value => pmText(value) ? '£' + Number(value).toLocaleString('en-GB') : ''
  const lead = pid.staff.find(member => member.id === pid.teamLead)
  const href = slug => PM + '/pid/' + slug
  return [
    {
      title: 'About the plan',
      rows: [
        { key: 'Plan title', value: show(pid.planTitle), href: href('about') },
        { key: 'Role of the plan', value: show(pid.roleOfPlan), href: href('about') },
        { key: 'Summary of the scope of the plan', value: 'A summary of the scope of the plan will appear here when the scoping activities have been completed.', href: PM + '/scoping-activities' }
      ]
    },
    {
      title: 'Governance',
      rows: [
        { key: 'Summary of governance', value: show(pid.governanceSummary), href: href('governance') },
        { key: 'Council Lead (Portfolio Holder) — Name', value: show(pid.councilLeadName), href: href('governance') },
        { key: 'Council Lead (Portfolio Holder) — Email', value: show(pid.councilLeadEmail), href: href('governance') },
        { key: 'Local Plan Sponsor (Lead Officer) — Name', value: show(pid.sponsorName), href: href('governance') },
        { key: 'Local Plan Sponsor (Lead Officer) — Email', value: show(pid.sponsorEmail), href: href('governance') },
        { key: 'Senior officer engagement approach', value: show(pid.seniorEngagement), href: href('governance') }
      ]
    },
    {
      title: 'Staff resource and management',
      rows: [
        {
          key: 'Staff members',
          value: pid.staff.length ? pid.staff.map(member => member.jobTitle + (member.name ? ' (' + member.name + ')' : ' (vacant)')).join(', ') : 'None added',
          href: href('staff')
        },
        { key: 'Team lead', value: lead ? (lead.name || lead.jobTitle) : '—', href: href('staff/team') },
        { key: 'Additional corporate support needs', value: show(pid.supportNeeds), href: href('staff/team') }
      ]
    },
    {
      title: 'Related strategies, papers and documentation',
      rows: [
        { key: 'Related documents', value: pid.related.length ? pid.related.map(doc => doc.name).join(', ') : 'None added', href: href('related') }
      ]
    },
    {
      title: 'Stakeholder engagement',
      rows: [{ key: 'Engagement approach', value: show(pid.engagementApproach), href: href('stakeholder') }]
    },
    {
      title: 'Budget',
      rows: PMD.BUDGET_CATEGORIES.map(category => {
        const years = PMD.BUDGET_YEARS
          .map(year => ({ year, value: money(pid.budget[category.key + '-' + year]) }))
          .filter(entry => entry.value)
        return {
          key: category.label,
          value: years.length ? years.map(entry => 'Year ' + entry.year + ': ' + entry.value).join(', ') : '—',
          href: href('budget')
        }
      }).concat([{
        key: 'Budget review date(s)',
        value: pid.budgetReviews.length ? pid.budgetReviews.map(pmFormatDate).join(', ') : '—',
        href: href('budget')
      }])
    },
    {
      title: 'Risks and mitigations',
      rows: [{ key: 'Risks', value: pid.risks.length ? pid.risks.map(risk => risk.risk).join(', ') : 'None added', href: href('risks') }]
    }
  ]
}

function pmApprovers (state) {
  const pid = state.pid
  const status = pid.approval.approved ? 'Approved' : (pid.approval.sent ? 'Awaiting approval' : '-')
  return [
    { role: 'Political lead', name: pmText(pid.councilLeadName) || 'Not yet named', status },
    { role: 'Chief Executive', name: PMD.CHIEF_EXECUTIVE, status },
    { role: 'Sponsor', name: pmText(pid.sponsorName) || 'Not yet named', status }
  ]
}

router.get(PM + '/pid/approval', (req, res) => {
  renderPm(req, res, 'pid/approval', 'pid', { summary: pmPidSummary(getProjectManagement(req)) })
})

router.get(PM + '/pid/approval/send', (req, res) => {
  const state = getProjectManagement(req)
  renderPm(req, res, 'pid/approval-send', 'pid', {
    outstanding: pmPidOutstanding(state),
    approvers: pmApprovers(state)
  })
})

router.post(PM + '/pid/approval/send', (req, res) => {
  const state = getProjectManagement(req)
  if (pmPidOutstanding(state).length) return res.redirect(PM + '/pid/approval/send')
  state.pid.approval.sent = pmToday()
  state.pid.lastUpdated = pmToday()
  pmFlash(req, 'Project Initiation Documentation sent for approval.')
  res.redirect(PM + '/pid/approval/send')
})

// Prototype only: stands in for the three approvers signing it off in the real service.
router.post(PM + '/pid/approval/approve', (req, res) => {
  const state = getProjectManagement(req)
  if (!state.pid.approval.sent) return res.redirect(PM + '/pid/approval/send')
  state.pid.approval.approved = pmToday()
  pmFlash(req, 'Project Initiation Documentation approved.')
  res.redirect(PM + '/pid')
})

router.get(PM + '/pid/staff/team', (req, res) => {
  const state = getProjectManagement(req)
  renderPm(req, res, 'pid/staff-team', 'pid', {
    section: pmPidSection('staff'),
    staffOptions: state.pid.staff.map(member => ({
      value: member.id,
      text: member.name ? member.name + ' (' + member.jobTitle + ')' : member.jobTitle + ' (vacant)'
    }))
  })
})

router.post(PM + '/pid/staff/team', (req, res) => {
  const pid = getProjectManagement(req).pid
  pid.teamLead = pid.staff.some(member => member.id === req.body._teamLead) ? req.body._teamLead : ''
  pid.supportNeeds = pmText(req.body._supportNeeds)
  pid.saved.staff = true
  pid.lastUpdated = pmToday()
  pmFlash(req, 'Staff resource and management saved.')
  res.redirect(PM + '/pid')
})

router.get(PM + '/pid/:section', (req, res) => {
  const section = pmPidSection(req.params.section)
  if (!section) return res.redirect(PM + '/pid')
  if (section.link) return res.redirect(section.link)
  if (section.slug === 'approval') return res.redirect(PM + '/pid/approval')
  const pid = getProjectManagement(req).pid
  renderPm(req, res, 'pid/' + section.slug, 'pid', {
    section,
    staff: pmPidStaffView(pid),
    levels: PMD.LEVELS,
    budgetCategories: PMD.BUDGET_CATEGORIES,
    budgetYears: PMD.BUDGET_YEARS
  })
})

// Each section's form. List sections (staff, related, risks, budget reviews) post an `_action`
// of add / remove, which come back to the same page, or save / next, which move on.
const PM_PID_HANDLERS = {
  about (req, pid) {
    pid.planTitle = pmText(req.body._planTitle)
    pid.roleOfPlan = pmText(req.body._roleOfPlan)
  },
  governance (req, pid) {
    PM_GOVERNANCE_FIELDS.forEach(field => { pid[field] = pmText(req.body['_' + field]) })
  },
  stakeholder (req, pid) {
    pid.engagementApproach = pmText(req.body._engagementApproach)
  },
  staff (req, pid) {
    const action = req.body._action || ''
    if (action.startsWith('remove:')) {
      const id = action.slice('remove:'.length)
      pid.staff = pid.staff.filter(member => member.id !== id)
      if (pid.teamLead === id) pid.teamLead = ''
      return '#staff'
    }
    if (action !== 'add') return PM + '/pid/staff/team'
    const values = {
      jobTitle: pmText(req.body._jobTitle),
      name: pmText(req.body._name),
      fte: pmText(req.body._fte),
      postStatus: ['Filled', 'Vacant'].includes(req.body._postStatus) ? req.body._postStatus : '',
      timeOnPlan: pmText(req.body._timeOnPlan).replace(/%$/, '')
    }
    const errors = {}
    if (!values.jobTitle) errors.jobTitle = 'Enter a job title'
    if (!values.fte) errors.fte = 'Enter the full-time equivalent, for example 1 or 0.6'
    else if (!/^\d*\.?\d+$/.test(values.fte) || Number(values.fte) <= 0 || Number(values.fte) > 1) errors.fte = 'Full-time equivalent must be a number between 0.1 and 1'
    if (!values.postStatus) errors.postStatus = 'Select whether the post is filled or vacant'
    if (values.timeOnPlan && (!/^\d+$/.test(values.timeOnPlan) || Number(values.timeOnPlan) > 100)) errors.timeOnPlan = 'Percentage of time must be a whole number between 0 and 100'
    if (Object.keys(errors).length) return { errors, values, anchor: '#add-staff' }
    pid.staff.push(Object.assign({ id: pmNextId('s') }, values))
    return '#staff'
  },
  related (req, pid) {
    const action = req.body._action || ''
    if (action.startsWith('remove:')) {
      const id = action.slice('remove:'.length)
      pid.related = pid.related.filter(doc => doc.id !== id)
      return '#related'
    }
    if (action !== 'add') {
      pid.saved.related = true
      return null
    }
    const values = { name: pmText(req.body._docName), link: pmText(req.body._docLink), file: pmText(req.body._docFile) }
    if (!values.name) return { errors: { docName: 'Enter the name of the strategy, paper or document' }, values, anchor: '#add-related' }
    pid.related.push(Object.assign({ id: pmNextId('d') }, values))
    return '#related'
  },
  risks (req, pid) {
    const action = req.body._action || ''
    if (action.startsWith('remove:')) {
      const id = action.slice('remove:'.length)
      pid.risks = pid.risks.filter(risk => risk.id !== id)
      return '#risks'
    }
    if (action !== 'add') {
      pid.saved.risks = true
      return null
    }
    const values = {
      risk: pmText(req.body._risk),
      likelihood: PMD.LEVELS.includes(req.body._likelihood) ? req.body._likelihood : '',
      impact: PMD.LEVELS.includes(req.body._impact) ? req.body._impact : '',
      mitigation: pmText(req.body._mitigation)
    }
    const errors = {}
    if (!values.risk) errors.risk = 'Describe the risk'
    if (!values.likelihood) errors.likelihood = 'Select how likely the risk is'
    if (!values.impact) errors.impact = 'Select the potential impact'
    if (!values.mitigation) errors.mitigation = 'Describe how the risk will be mitigated'
    if (Object.keys(errors).length) return { errors, values, anchor: '#add-risk' }
    pid.risks.push(Object.assign({ id: pmNextId('r') }, values))
    return '#risks'
  },
  budget (req, pid) {
    const errors = {}
    const values = {}
    PMD.BUDGET_CATEGORIES.forEach(category => PMD.BUDGET_YEARS.forEach(year => {
      const key = category.key + '-' + year
      const value = pmMoney(req.body['_budget-' + key])
      values[key] = value
      if (value && !/^\d+(\.\d{1,2})?$/.test(value)) errors['budget-' + key] = category.label + ', year ' + year + ' must be an amount in pounds, like 25000'
    }))
    if (Object.keys(errors).length) return { errors, values: { budget: values }, anchor: '' }
    pid.budget = values

    const action = req.body._action || ''
    if (action.startsWith('remove:')) {
      const date = action.slice('remove:'.length)
      pid.budgetReviews = pid.budgetReviews.filter(review => review !== date)
      return '#reviews'
    }
    if (action === 'add-review') {
      const review = pmReadDate(req.body, '_review')
      if (!review.iso) {
        return {
          errors: { review: review.invalid ? 'Budget review date must be a real date' : 'Enter a budget review date' },
          values: { budget: values, review: review.parts },
          anchor: '#reviews'
        }
      }
      if (!pid.budgetReviews.includes(review.iso)) pid.budgetReviews.push(review.iso)
      pid.budgetReviews.sort()
      return '#reviews'
    }
    return null
  }
}

router.post(PM + '/pid/:section', (req, res) => {
  const section = pmPidSection(req.params.section)
  const handler = section && PM_PID_HANDLERS[section.slug]
  if (!handler) return res.redirect(PM + '/pid')
  const pid = getProjectManagement(req).pid
  const page = PM + '/pid/' + section.slug
  const outcome = handler(req, pid)
  if (outcome && outcome.errors) {
    pmSetErrors(req, outcome.errors, outcome.values)
    return res.redirect(page + (outcome.anchor || ''))
  }
  pid.lastUpdated = pmToday()
  // A string is where to go next: an anchor on this page, or another page.
  if (typeof outcome === 'string') return res.redirect(outcome.startsWith('#') ? page + outcome : outcome)
  pmFlash(req, section.title + ' saved.')
  res.redirect(PM + '/pid')
})

// --- Publish notice of intention to commence ---

// The scoping consultation's dates for the notice, from Create timetable.
function pmTimetableScoping (state) {
  const date = key => pmFormatDate((pmTimetableTool(state).events.find(event => event.key === key) || {}).eventDate)
  return { date: date('scoping-consultation-start'), endDate: date('scoping-consultation-end') }
}

function pmNoticeLocals (state) {
  return {
    noticeStatus: pmStatuses(state).notice,
    timetablePublished: pmTimetableToolStatus(state).status === 'Completed',
    pidApproved: Boolean(state.pid.approval.approved),
    scoping: pmTimetableScoping(state)
  }
}

router.get(PM + '/notice', (req, res) => {
  const state = getProjectManagement(req)
  renderPm(req, res, 'notice/index', 'notice', pmNoticeLocals(state))
})

router.post(PM + '/notice', (req, res) => {
  const notice = getProjectManagement(req).notice
  PM_NOTICE_FIELDS.forEach(field => { notice[field] = pmText(req.body['_' + field]) })
  res.redirect(PM + '/notice/preview')
})

router.get(PM + '/notice/preview', (req, res) => {
  const state = getProjectManagement(req)
  renderPm(req, res, 'notice/preview', 'notice', Object.assign(pmNoticeLocals(state), {
    organisationName: appConfig.organisationName,
    missing: PM_NOTICE_FIELDS.filter(field => !pmText(state.notice[field]))
  }))
})

router.post(PM + '/notice/publish', (req, res) => {
  const state = getProjectManagement(req)
  const errors = {}
  if (PM_NOTICE_FIELDS.some(field => !pmText(state.notice[field]))) errors.notice = 'Fill in every detail of the notice before you publish it'
  if (pmTimetableToolStatus(state).status !== 'Completed') errors.timetable = 'Finish your timetable before or at the same time as this notice'
  if (!state.pid.approval.approved) errors.pid = 'The Project Initiation Documentation must be approved before you publish the notice'
  if (Object.keys(errors).length) {
    pmSetErrors(req, errors)
    return res.redirect(PM + '/notice/preview')
  }
  state.notice.published = pmToday()
  pmFlash(req, 'Notice of intention to commence published.')
  res.redirect(PM + '/overview')
})

// --- Publish plan versions (project management) ---
//
// Built from the Figma frames in `Figma screenshots/Versioning/`. An officer looks back through
// the plan's published versions, compares two side by side, and publishes or shares the current
// draft internally, which adds a timestamped entry to the history:
//   /plan/manage/versions               - landing page, with a reset
//   /plan/manage/versions/history       - step 1: version history and compare
//   /plan/manage/versions/versions/:id  - one version, read-only, with its layers
//   /plan/manage/versions/documents/:id - a supporting document's latest version
//     .../documents/:id/versions/:version                    - one earlier version of it
//     .../documents/compare                                  - two versions of one document (?_dv=a&_dv=b)
//   /plan/manage/versions/compare       - two versions side by side (?_v=a&_v=b)
//   /plan/manage/versions/share         - Share or publish, step 1: what
//   /plan/manage/versions/share/how     - step 2: copy a link, invite people, or
//                                                             send for approval (with when to publish)
//   /plan/manage/versions/share/check   - check, then send for approval
//
// Everything is one object, req.session.data.planVersions, read only through getPlanVersions.
// A new version is a snapshot (its content and, when published, the shared GIS layers as they
// were), so viewing or comparing it later shows what went out, not the current draft.

const PPV = '/plan/manage/versions'
const PLAN_VERSIONS_SCHEMA_VERSION = 9
const PV = require('./data/plan-versions.js')

function getPlanVersions (req) {
  if (req.session.data.planVersionsSchemaVersion !== PLAN_VERSIONS_SCHEMA_VERSION) {
    req.session.data.planVersions = PV.startingState()
    req.session.data.planVersionsSchemaVersion = PLAN_VERSIONS_SCHEMA_VERSION
  }
  return req.session.data.planVersions
}

function ppvNow () {
  const now = new Date()
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(now).map(part => [part.type, part.value]))
  return {
    short: parts.day + ' ' + parts.month + ' ' + parts.year,
    long: new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' }).format(now)
  }
}

function ppvAsArray (value) {
  if (value === undefined || value === null || value === '') return []
  return Array.isArray(value) ? value : [value]
}

// A layer as shown on a version: seeded layers carry only an id, type, version and date, so
// their name and shape come from the GIS catalogue; snapshotted layers carry everything.
function ppvLayerView (layer) {
  const catalogue = GIS.getCatalogueLayer(layer.id) || {}
  const type = GIS.LAYER_TYPES[layer.type] || GIS.LAYER_TYPES.evidence
  return {
    id: layer.id,
    name: layer.name || catalogue.name || layer.id,
    typeLabel: type.label,
    version: layer.version,
    created: layer.created,
    geometry: layer.geometry || catalogue.geometry,
    features: layer.features !== undefined ? layer.features : catalogue.features,
    hasPreview: Boolean(GIS.getCatalogueLayer(layer.id))
  }
}

// The shared GIS layers as they are now, frozen into a published version.
function ppvSnapshotLayers (req) {
  return getGisLayers(req).map(layer => {
    const view = glLayerView(layer)
    const catalogue = GIS.getCatalogueLayer(layer.id) || {}
    return {
      id: layer.id,
      name: view.name,
      type: layer.type,
      version: view.current.version,
      created: view.current.createdLabel || 'Not recorded',
      geometry: layer.geometry || catalogue.geometry,
      features: layer.features !== undefined ? layer.features : catalogue.features
    }
  })
}

// What a share or publish includes, as items: the whole plan or single chapters, then any other
// plan documents ("Other" by the name the user gave it). Each id is used in step 2's field names.
function ppvItems (pending) {
  const chapters = pending.allChapters
    ? [{ id: 'all-chapters', title: 'Full local plan (all chapters)', short: 'Full local plan' }]
    : pending.chapters.map(id => {
      const chapter = PV.getChapter(id)
      return { id: 'chapter-' + id, title: chapter.title, short: chapter.short || chapter.title }
    })
  const documents = pending.documents.map(id => {
    const document = PV.PLAN_DOCUMENTS.find(d => d.id === id)
    const title = id === 'other' ? pending.otherName : document.title
    return { id: 'doc-' + id, title, short: title }
  })
  return chapters.concat(documents)
}

// The items in words: "Full local plan, Timetable and SEA", or "Housing, Transport and 3 more items".
function ppvIncluded (pending) {
  // The usual case, everything, is said as such rather than as a list.
  const listed = PV.PLAN_DOCUMENTS.filter(d => d.id !== 'other').map(d => d.id)
  if (pending.allChapters && listed.every(id => pending.documents.includes(id))) {
    return 'Full local plan and all supporting documents' + (pending.documents.includes('other') ? ', and ' + pending.otherName : '')
  }
  const names = ppvItems(pending).map(item => item.short)
  if (names.length <= 3) return names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]
  return names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more items'
}

// Each item with when it goes out: now, or automatically at a milestone.
function ppvSchedule (pending) {
  return ppvItems(pending).map(item => {
    const when = (pending.when || {})[item.id] || {}
    return {
      id: item.id,
      title: item.title,
      when: when.when === 'milestone' ? 'milestone' : 'now',
      milestone: when.when === 'milestone' ? when.milestone : ''
    }
  })
}

// Compares two versions' content. Chapters are matched by id and paragraphs by their position in
// the chapter, since numbering can differ between versions (the draft's Housing is chapter 4, the
// published excerpts' is chapter 3). Each column lists every chapter in either version, with a
// note where a chapter is missing from that side.
function ppvDiff (earlier, later) {
  const leftChapters = earlier.content.chapters
  const rightChapters = later.content.chapters
  const ids = leftChapters.map(c => c.id).concat(rightChapters.map(c => c.id).filter(id => !leftChapters.some(c => c.id === id)))
  let changes = 0

  function column (own, other, mark) {
    return ids.map(id => {
      const chapter = own.find(c => c.id === id)
      const counterpart = other.find(c => c.id === id)
      if (!chapter) return { heading: counterpart.heading, missing: true, paragraphs: [] }
      return {
        heading: chapter.heading,
        missing: false,
        paragraphs: chapter.paragraphs.map((paragraph, index) => {
          const match = counterpart && counterpart.paragraphs[index]
          const changed = !match || match.text !== paragraph.text
          if (changed) changes++
          return Object.assign({}, paragraph, { mark: changed ? mark : null })
        })
      }
    })
  }

  const left = column(leftChapters, rightChapters, 'removed')
  const right = column(rightChapters, leftChapters, 'added')
  return { left, right, changes }
}

// Share or publish's steps and check page have no items of their own, so it stays current on all
// of them.
function ppvSteps (current) {
  return [{
    items: [
      { text: 'View and compare local plan versions', href: PPV + '/history', active: current === 'history' },
      { text: 'Share or publish local plan or supporting information', href: PPV + '/share?_new=1', active: current === 'share' },
      { text: 'Publishing approvals', href: PPV + '/approvals', active: current === 'approvals' }
    ]
  }]
}

function renderPpv (req, res, template, current, locals) {
  res.render('project-management/publish-plan-versions/' + template, Object.assign({
    ppv: PPV,
    planTitle: PV.PLAN_TITLE,
    draft: PV.DRAFT,
    sidebarSections: ppvSteps(current)
  }, locals))
}

router.get(PPV, (req, res) => {
  renderPpv(req, res, 'index', null, {})
})

router.post(PPV + '/reset', (req, res) => {
  req.session.data.planVersions = PV.startingState()
  req.session.data.planVersionsSchemaVersion = PLAN_VERSIONS_SCHEMA_VERSION
  res.redirect(PPV + '/history')
})

router.get(PPV + '/history', (req, res) => {
  const state = getPlanVersions(req)
  const flash = state.flash
  state.flash = null
  renderPpv(req, res, 'history', 'history', {
    versions: state.versions,
    documents: PV.SUPPORTING_DOCUMENTS.map(document => ppvDocumentView(req, document)),
    flash,
    compareError: req.query._error === 'compare',
    documentCompareError: { documents: 'Select two versions of a document to compare', 'documents-mismatch': 'Select two versions of the same document' }[req.query._error] || ''
  })
})

// A view-only link to one version, as "Share a link to this version" offers on its page.
// initCopyLink swaps in the page's own origin (see Choose how to share).
function ppvVersionLink (req, path) {
  return req.protocol + '://' + req.get('host') + PPV + path + '?access=view'
}

// --- Publishing approval (the manager's side) ---
//
// A version sent for approval ('awaiting-approval') is decided here: the manager sees its version
// information and contents, opens a preview of the public plan site as it will look once
// published, and approves or requests changes. Approving publishes it now, or marks it
// 'scheduled' when it was set to publish at a milestone; requesting changes ('changes-requested')
// needs a comment. The decision is recorded on the version, so the history shows it.

const PPV_APPROVAL_STATUSES = {
  'awaiting-approval': { text: 'Awaiting approval', classes: 'govuk-tag--blue' },
  'changes-requested': { text: 'Changes requested', classes: 'govuk-tag--orange' },
  scheduled: { text: 'Approved – scheduled', classes: 'govuk-tag--green' },
  published: { text: 'Approved and published', classes: 'govuk-tag--green' }
}

// Prototype only: the publishing approval screens are seen as the manager the seeded request
// is sent to.
const PPV_APPROVAL_VIEWER = PV.APPROVERS[0].name + ', ' + PV.APPROVERS[0].role

function ppvApprovals (req) {
  return getPlanVersions(req).versions.filter(version => version.method === 'approval' || version.approver)
}

function ppvPreviewView (req, version) {
  return {
    // What the manager is shown and can copy: the address it will have once published.
    display: 'https://' + PV.PUBLIC_SITE + '/preview/' + version.id,
    href: '/plan/view/preview/' + version.id
  }
}

router.get(PPV + '/approvals', (req, res) => {
  const approvals = ppvApprovals(req).slice().reverse()
  renderPpv(req, res, 'approvals', 'approvals', {
    awaiting: approvals.filter(version => version.status === 'awaiting-approval'),
    decided: approvals.filter(version => version.status !== 'awaiting-approval'),
    statuses: PPV_APPROVAL_STATUSES,
    viewer: PPV_APPROVAL_VIEWER
  })
})

function ppvApprovalView (req, res, version, values, errors) {
  const state = getPlanVersions(req)
  const flash = state.approvalFlash
  state.approvalFlash = null
  renderPpv(req, res, 'approval', 'approvals', {
    version,
    status: PPV_APPROVAL_STATUSES[version.status] || PPV_APPROVAL_STATUSES['awaiting-approval'],
    preview: ppvPreviewView(req, version),
    publicSite: PV.PUBLIC_SITE,
    // The milestone it publishes at, if it was set to wait for one (one choice covers everything).
    milestone: (version.schedule || []).find(item => item.when === 'milestone') || null,
    chapters: version.content.chapters,
    documents: (version.schedule || []).filter(item => item.id.startsWith('doc-')),
    values,
    errors,
    errorList: ppvErrorList(errors),
    flash,
    viewer: PPV_APPROVAL_VIEWER
  })
}

router.get(PPV + '/approvals/:id', (req, res) => {
  const version = ppvApprovals(req).find(v => v.id === req.params.id)
  if (!version) return res.redirect(PPV + '/approvals')
  ppvApprovalView(req, res, version, {}, {})
})

router.post(PPV + '/approvals/:id', (req, res) => {
  const version = ppvApprovals(req).find(v => v.id === req.params.id)
  if (!version) return res.redirect(PPV + '/approvals')
  if (version.status !== 'awaiting-approval') return res.redirect(PPV + '/approvals/' + version.id)
  const values = { decision: req.body._decision || '', comment: (req.body._comment || '').trim() }
  const errors = {}
  if (!['approve', 'changes'].includes(values.decision)) errors.decision = 'Select whether to approve publishing or request changes'
  if (values.decision === 'changes' && !values.comment) errors.comment = 'Enter what needs to change'
  if (Object.keys(errors).length) return ppvApprovalView(req, res, version, values, errors)

  const now = ppvNow()
  const milestone = (version.schedule || []).find(item => item.when === 'milestone')
  version.decidedAt = now.short
  version.decisionComment = values.comment
  if (values.decision === 'changes') {
    version.status = 'changes-requested'
  } else if (milestone) {
    version.status = 'scheduled'
    version.scheduledFor = milestone.milestone
  } else {
    version.status = 'published'
    version.published = now.short
    version.publishedLong = now.long
    version.title = version.title.replace(/^Publishing approval: /, 'Published: ')
  }
  getPlanVersions(req).approvalFlash = {
    changes: 'Changes requested. ' + version.exportedBy + ' has been told what needs to change.',
    scheduled: 'Approved. It will be published automatically at ' + version.scheduledFor + '.',
    published: 'Approved and published to ' + PV.PUBLIC_SITE + '.'
  }[version.status === 'changes-requested' ? 'changes' : version.status]
  res.redirect(PPV + '/approvals/' + version.id)
})

// --- The preview: the public plan site as it will look once published ---
//
// Under /plan/view so it has the public's header, not the internal nav. It reads the version
// from the session, as a real preview link would be tied to the version. Marked as a draft (a
// banner and a watermark) until it is published.

function pubPreviewLocals (req, res) {
  const version = getPlanVersions(req).versions.find(v => v.id === req.params.id)
  if (!version) {
    res.redirect(PPV + '/approvals')
    return null
  }
  const chapters = PV.CHAPTERS.map((chapter, index) => ({ chapter, number: index + 1 }))
    .filter(({ chapter }) => version.content.chapters.some(c => c.id === chapter.id))
    .map(({ chapter, number }) => ({
      id: chapter.id,
      number,
      title: chapter.title,
      summary: PV.CHAPTER_SUMMARIES[chapter.id] || '',
      href: '/plan/view/preview/' + version.id + '/chapters/' + chapter.id
    }))
  return {
    authority: 'City of London Corporation',
    version,
    plan: { title: PV.PUBLIC_PLAN_TITLE },
    publicSite: PV.PUBLIC_SITE,
    // The milestone it publishes at, if it was set to wait for one (one choice covers everything).
    milestone: (version.schedule || []).find(item => item.when === 'milestone') || null,
    previewHome: '/plan/view/preview/' + version.id,
    // The draw-on-a-map search, centred on the City. It has no plan areas, and drawing only comes
    // back to the preview homepage.
    mapJson: JSON.stringify({ centre: { lat: 51.5155, lng: -0.0918, zoom: 15 }, areas: [], chapters: [] }),
    approvalHref: PPV + '/approvals/' + version.id,
    isDraft: version.status !== 'published',
    draftTitle: {
      'awaiting-approval': 'Draft – awaiting approval',
      'changes-requested': 'Draft – changes requested',
      scheduled: 'Approved – publishes at ' + version.scheduledFor
    }[version.status] || 'Draft – not published',
    chapters,
    documents: (version.schedule || []).filter(item => item.id.startsWith('doc-'))
  }
}

router.get('/plan/view/preview/:id', (req, res) => {
  const locals = pubPreviewLocals(req, res)
  if (locals) res.render('public-view/preview/index', locals)
})

router.get('/plan/view/preview/:id/chapters/:chapterId', (req, res) => {
  const locals = pubPreviewLocals(req, res)
  if (!locals) return
  const chapter = locals.chapters.find(c => c.id === req.params.chapterId)
  if (!chapter) return res.redirect(locals.previewHome)
  const area = PV.CHAPTER_POLICY_AREAS[chapter.id]
  res.render('public-view/preview/chapter', Object.assign(locals, {
    chapter,
    content: locals.version.content.chapters.find(c => c.id === chapter.id),
    policies: area ? POLICIES.filter(policy => policy.policyArea === area) : []
  }))
})

router.get(PPV + '/versions/:id', (req, res) => {
  const version = getPlanVersions(req).versions.find(v => v.id === req.params.id)
  if (!version) return res.redirect(PPV + '/history')
  // Requests for publishing approval are viewed on their publishing approval page instead.
  if (ppvApprovals(req).includes(version)) return res.redirect(PPV + '/approvals/' + version.id)
  renderPpv(req, res, 'version', 'history', {
    version,
    layers: version.layers.map(ppvLayerView),
    shareUrl: ppvVersionLink(req, '/versions/' + version.id)
  })
})

// A supporting document with the status of its latest version: Draft, Complete, or Pending
// approval once something sent for approval in this session includes it.
function ppvDocumentView (req, document) {
  return Object.assign({}, document, { status: ppvItemStatus(req, 'doc-' + document.id, document.status) })
}

// Two versions of one supporting document, side by side, with the same diff as plan versions.
// Registered before /documents/:id so "compare" isn't taken for a document id.
router.get(PPV + '/documents/compare', (req, res) => {
  const picked = ppvAsArray(req.query._dv).map(PV.getDocumentVersion).filter(Boolean)
  if (picked.length !== 2) return res.redirect(PPV + '/history?_error=documents#documents-compare')
  if (picked[0].documentId !== picked[1].documentId) return res.redirect(PPV + '/history?_error=documents-mismatch#documents-compare')
  const document = PV.SUPPORTING_DOCUMENTS.find(d => d.id === picked[0].documentId)
  // Versions are oldest first, so the one earlier in the list is the earlier version.
  const [earlier, later] = picked.sort((a, b) => document.versions.indexOf(a) - document.versions.indexOf(b))
  renderPpv(req, res, 'compare', 'history', {
    earlier,
    later,
    diff: ppvDiff(earlier, later),
    compareTitle: 'Compare versions of the ' + document.title.charAt(0).toLowerCase() + document.title.slice(1),
    backHref: PPV + '/history#supporting-documents'
  })
})

router.get([PPV + '/documents/:id', PPV + '/documents/:id/versions/:version'], (req, res) => {
  const source = PV.SUPPORTING_DOCUMENTS.find(d => d.id === req.params.id)
  if (!source) return res.redirect(PPV + '/history')
  const document = ppvDocumentView(req, source)
  const version = req.params.version
    ? document.versions.find(v => v.version === req.params.version)
    : document.versions[document.versions.length - 1]
  if (!version) return res.redirect(PPV + '/documents/' + document.id)
  renderPpv(req, res, 'document', 'history', {
    document,
    version,
    layers: version.layers.map(ppvLayerView),
    // Always the numbered address, so the link keeps opening this version after a newer one.
    shareUrl: ppvVersionLink(req, '/documents/' + document.id + '/versions/' + version.version)
  })
})

router.get(PPV + '/compare', (req, res) => {
  const versions = getPlanVersions(req).versions
  const chosen = ppvAsArray(req.query._v)
  const picked = versions.filter(v => chosen.includes(v.id))
  if (picked.length !== 2) return res.redirect(PPV + '/history?_error=compare#compare')
  // The history is oldest first, so the first picked is the earlier version.
  const [earlier, later] = picked
  renderPpv(req, res, 'compare', 'history', {
    earlier,
    later,
    diff: ppvDiff(earlier, later)
  })
})

function ppvErrorList (errors) {
  // Each error links to its field's first input, which is where the macros put the id.
  return Object.keys(errors).map(key => ({ text: errors[key], href: '#' + key }))
}

// Every later step needs something chosen in step 1; without it, start again there.
function ppvPending (req, res) {
  const pending = getPlanVersions(req).pending
  if (!pending || !ppvItems(pending).length) {
    res.redirect(PPV + '/share')
    return null
  }
  return pending
}

// --- Step 1: what ---

// Each item's status for step 1: the seeded one, unless something sent for approval in this
// session includes it (sending all chapters counts for every chapter).
function ppvItemStatus (req, itemId, seeded) {
  const pending = getPlanVersions(req).versions.some(version =>
    version.status === 'awaiting-approval' && (version.schedule || []).some(item =>
      item.id === itemId || (item.id === 'all-chapters' && itemId.startsWith('chapter-'))))
  return PV.ITEM_STATUSES[pending ? 'pending' : seeded] || null
}

// The latest plan version with this chapter in it. The seeded versions are the full plan; one
// made in this session has the chapter if its schedule includes it or all chapters.
function ppvChapterLatest (versions, chapterId) {
  return versions.slice().reverse().find(version => !version.schedule || version.schedule.some(item =>
    item.id === 'all-chapters' || item.id === 'chapter-' + chapterId)) || null
}

function ppvShareView (req, res, values, errors) {
  renderPpv(req, res, 'share', 'share', {
    values,
    errors,
    errorList: ppvErrorList(errors),
    // Each table shows only the latest version, in the version history's columns: for a chapter,
    // the latest plan version that includes it; for a supporting document, its own latest.
    chapters: PV.CHAPTERS.map(chapter => ({
      id: chapter.id,
      title: chapter.title,
      latest: ppvChapterLatest(getPlanVersions(req).versions, chapter.id)
    })),
    documents: PV.PLAN_DOCUMENTS.filter(d => d.id !== 'other').map(document => {
      const source = PV.SUPPORTING_DOCUMENTS.find(d => d.id === document.id)
      return { id: document.id, title: document.title, latest: source ? source.versions.slice(-1)[0] : null }
    })
  })
}

// Everything starts ticked: sharing the whole plan and every supporting document is the usual
// case. The sidebar link (?_new=1) starts a new share, so it's everything again; the journey's
// own Back and Change links keep what was chosen. Each table's "Clear all" (?_clear=chapters or
// documents) unticks that table: in the page with JavaScript, through this without.
router.get(PPV + '/share', (req, res) => {
  const state = getPlanVersions(req)
  if (req.query._new) state.pending = null
  const values = Object.assign({
    allChapters: true,
    chapters: [],
    documents: PV.PLAN_DOCUMENTS.filter(d => d.id !== 'other').map(d => d.id),
    otherName: ''
  }, state.pending ? {
    allChapters: state.pending.allChapters,
    chapters: state.pending.chapters,
    documents: state.pending.documents,
    otherName: state.pending.otherName
  } : {})
  if (req.query._clear === 'chapters') Object.assign(values, { allChapters: false, chapters: [] })
  if (req.query._clear === 'documents') Object.assign(values, { documents: values.documents.filter(id => id === 'other') })
  ppvShareView(req, res, values, {})
})

router.post(PPV + '/share', (req, res) => {
  // Every chapter ticked is the full plan.
  const chapters = PV.CHAPTERS.map(c => c.id).filter(id => ppvAsArray(req.body._chapters).includes(id))
  const allChapters = chapters.length === PV.CHAPTERS.length
  // "Other" is never a checkbox: naming another document under "Add another document" adds it.
  const otherName = (req.body._otherName || '').trim()
  const documents = ppvAsArray(req.body._documents).filter(id => id !== 'other' && PV.PLAN_DOCUMENTS.some(d => d.id === id))
  if (otherName) documents.push('other')
  const values = {
    allChapters,
    chapters: allChapters ? [] : chapters,
    documents,
    otherName
  }
  const errors = {}
  if (!values.allChapters && !values.chapters.length && !values.documents.length) {
    errors.chapters = 'Select at least one chapter or document to share or publish'
  }
  if (Object.keys(errors).length) return ppvShareView(req, res, values, errors)

  // Keep later choices where they still apply, so changing what's included from the check page
  // doesn't throw away when and how.
  const state = getPlanVersions(req)
  // Links and invites already sent were for the old selection, so they start again.
  state.pending = Object.assign({ when: {}, approver: '', message: '' }, state.pending, values, { people: [], sharedId: null })
  res.redirect(PPV + '/share/how')
})

// --- Step 2: how ---
//
// One page with every way to share set out, each with its own action rather than a choice of
// method: copy a link to view or edit, invite people by email (each gets their own link), or
// send for publishing approval (with when each item publishes) and go on to the check page.
// Copying a link or inviting someone adds a "shared" entry to the version history the first
// time, and later copies and invites from the same share update that entry.

const PPV_ROLES = {
  edit: { label: 'Can edit', hint: 'Can make changes and comment' },
  view: { label: 'Can view', hint: 'Can read and comment' }
}

// The old step 2's address, for anyone with it open or bookmarked: "when" now sits inside the
// approval section.
router.get(PPV + '/share/when', (req, res) => {
  res.redirect(PPV + '/share/how#approval')
})

// The version a share's links open: the one already logged for this share, or the next one.
function ppvShareBase (req, state, pending) {
  return req.protocol + '://' + req.get('host') + PPV + '/versions/' + (pending.sharedId || 'v' + state.nextId)
}

function ppvHowView (req, res, pending, values, errors) {
  const state = getPlanVersions(req)
  const base = ppvShareBase(req, state, pending)
  renderPpv(req, res, 'share-how', 'share', {
    pending,
    values,
    errors,
    errorList: ppvErrorList(errors),
    included: ppvIncluded(pending),
    schedule: ppvSchedule(pending),
    milestones: PV.PUBLISH_MILESTONES,
    roles: PPV_ROLES,
    approvers: PV.APPROVERS,
    links: {
      view: base + '?access=view',
      edit: base + '?access=edit'
    },
    people: pending.people.map(person => Object.assign({}, person, { url: base + '?invite=' + person.token }))
  })
}

// The plan content as it is now, for the chapters chosen; documents only have none.
function ppvContent (pending) {
  return pending.allChapters
    ? PV.draftContent([])
    : (pending.chapters.length ? PV.draftContent(pending.chapters) : { chapters: [] })
}

// This share's entry in the version history, added the first time a link is copied or someone
// is invited, then kept up to date with who it's shared with.
function ppvLogShare (state, pending) {
  let version = pending.sharedId && state.versions.find(v => v.id === pending.sharedId)
  if (!version) {
    const included = ppvIncluded(pending)
    version = {
      id: 'v' + state.nextId++,
      title: 'Internal review: ' + included,
      versionDate: PV.DRAFT.versionDate,
      published: null,
      publishedLong: null,
      sharedAt: ppvNow().short,
      exportedBy: PV.OFFICER,
      status: 'shared',
      method: 'invite',
      included,
      // A share goes out now; only publishing waits for a milestone.
      schedule: ppvSchedule({ ...pending, when: {} }),
      links: [],
      people: [],
      approver: null,
      message: '',
      content: ppvContent(pending),
      layers: []
    }
    state.versions.push(version)
    pending.sharedId = version.id
  }
  version.people = pending.people.map(person => ({ email: person.email, role: PPV_ROLES[person.role].label }))
  state.flash = {
    title: 'Shared: ' + version.included,
    text: (version.people.length ? 'The people you invited would get an email with a link to it. ' : 'Anyone you send the link to can open it. ') +
      'It has been added to the version history.',
    id: version.id
  }
  return version
}

router.get(PPV + '/share/how', (req, res) => {
  const pending = ppvPending(req, res)
  if (pending) ppvHowView(req, res, pending, { email: '', role: '' }, {})
})

// Called by the copy-link buttons (fetch, no page load) when a view or edit link is copied.
router.post(PPV + '/share/how/copied', (req, res) => {
  const state = getPlanVersions(req)
  const pending = state.pending
  if (!pending || !ppvItems(pending).length) return res.status(204).end()
  const version = ppvLogShare(state, pending)
  const access = req.body._access
  if (['view', 'edit'].includes(access) && !version.links.includes(access)) version.links.push(access)
  res.status(204).end()
})

router.post(PPV + '/share/how', (req, res) => {
  const pending = ppvPending(req, res)
  if (!pending) return
  const state = getPlanVersions(req)
  const action = req.body._action || 'approval'

  if (action === 'add') {
    const values = { email: (req.body._email || '').trim(), role: PPV_ROLES[req.body._role] ? req.body._role : '' }
    const errors = {}
    if (!values.email) errors.email = 'Enter an email address'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Enter an email address in the correct format, like name@example.com'
    else if (pending.people.some(p => p.email.toLowerCase() === values.email.toLowerCase())) errors.email = values.email + ' has already been invited'
    if (!values.role) errors.role = 'Select whether they can edit or only view'
    if (Object.keys(errors).length) return ppvHowView(req, res, pending, values, errors)
    values.token = Math.random().toString(36).slice(2, 8)
    pending.people.push(values)
    ppvLogShare(state, pending)
    return res.redirect(PPV + '/share/how#people')
  }

  if (action.startsWith('remove:')) {
    pending.people.splice(Number(action.slice('remove:'.length)), 1)
    if (pending.sharedId) ppvLogShare(state, pending)
    return res.redirect(PPV + '/share/how#people')
  }

  // Send for publishing approval: one "when" for everything selected, then the manager and a
  // message. It's stored against each item, so the schedule keeps its per-item shape.
  const errors = {}
  const choice = req.body._when === 'milestone' ? 'milestone' : 'now'
  const milestone = choice === 'milestone' && PV.PUBLISH_MILESTONES.includes(req.body._milestone) ? req.body._milestone : ''
  if (choice === 'milestone' && !milestone) errors.milestone = 'Select a milestone'
  pending.when = {}
  ppvItems(pending).forEach(item => { pending.when[item.id] = { when: choice, milestone } })
  pending.approver = PV.APPROVERS.some(a => a.id === req.body._approver) ? req.body._approver : ''
  pending.message = (req.body._message || '').trim()
  if (!pending.approver) errors.approver = 'Select a manager'
  if (Object.keys(errors).length) return ppvHowView(req, res, pending, { email: '', role: '' }, errors)
  res.redirect(PPV + '/share/check')
})

// --- Check, then send for approval ---

function ppvApprovalReady (pending) {
  return PV.APPROVERS.some(a => a.id === pending.approver)
}

router.get(PPV + '/share/check', (req, res) => {
  const pending = ppvPending(req, res)
  if (!pending) return
  if (!ppvApprovalReady(pending)) return res.redirect(PPV + '/share/how#approval')
  renderPpv(req, res, 'share-check', 'share', {
    pending,
    schedule: ppvSchedule(pending),
    approver: PV.APPROVERS.find(a => a.id === pending.approver)
  })
})

router.post(PPV + '/share/check', (req, res) => {
  const pending = ppvPending(req, res)
  if (!pending) return
  if (!ppvApprovalReady(pending)) return res.redirect(PPV + '/share/how#approval')
  const state = getPlanVersions(req)
  const approver = PV.APPROVERS.find(a => a.id === pending.approver)
  const included = ppvIncluded(pending)
  // Nothing is published from here: publishing needs a manager's approval, so it has no layers.
  const version = {
    id: 'v' + state.nextId++,
    title: 'Publishing approval: ' + included,
    versionDate: PV.DRAFT.versionDate,
    published: null,
    publishedLong: null,
    sharedAt: ppvNow().short,
    exportedBy: PV.OFFICER,
    status: 'awaiting-approval',
    method: 'approval',
    included,
    schedule: ppvSchedule(pending),
    links: [],
    people: [],
    approver: approver.name + ', ' + approver.role,
    message: pending.message,
    content: ppvContent(pending),
    layers: []
  }
  state.versions.push(version)
  state.pending = null
  state.flash = {
    title: 'Sent for publishing approval: ' + included,
    text: approver.name + ' would get an email asking them to approve publishing. It has been added to the version history.',
    id: version.id,
    // A request for approval has no version page of its own: the publishing approval replaces it.
    href: PPV + '/approvals/' + version.id,
    linkText: 'View in publishing approvals'
  }
  res.redirect(PPV + '/history')
})

// The old preview step's addresses, for anyone with them open or bookmarked.
router.get([PPV + '/preview', PPV + '/preview/document'], (req, res) => {
  res.redirect(PPV + '/share')
})

// --- Examination library (Publish plan versions) ---
//
// A second journey from the Publish plan versions landing page: the public examination library
// for the submitted plan, built from the "Local Plan Examination Library" and "Inspector's report"
// idea frames in `Figma screenshots/Versioning/`. It is static content from
// app/data/examination-library.js, with no session state, and every download is inert.
//
// The aim is that readers can trust they're looking at the right version, so every item carries
// a version line (reference · version · Current/Superseded · published), the library says when
// it last changed and what, each item has a version page with its history and a superseded
// warning on old versions, and links into other prototypes say which version they open.
//   EXL                         - the library, with its search (_q), narrowed by section (_section)
//   EXL/items/:ref              - an item's current version
//   EXL/items/:ref/v/:version   - an earlier version, with the superseded warning
//   EXL/inspectors-report       - the Inspector's report reading page (EX-01)

const EXL = PPV + '/examination-library'
const EX = require('./data/examination-library.js')

// Policy and evidence records for the Evidence base section: the Housing chapter, which the
// Examination – inspector view covers in full, and the evidence each policy already cites.
function exlEvidenceRecords () {
  const policies = Object.keys(POLICY_TEXT).map(ref => POLICIES.find(policy => policy.ref === ref)).filter(Boolean)
  const evidence = []
  for (const policy of policies) {
    const sources = (POLICY_RESOURCES[policy.ref] && POLICY_RESOURCES[policy.ref].evidence) || policy.evidenceSources || []
    for (const source of sources) {
      let record = evidence.find(item => item.title === source.title)
      if (!record) {
        record = { kind: 'evidence', title: source.title, supports: [] }
        evidence.push(record)
      }
      if (!record.supports.includes(policy.ref)) record.supports.push(policy.ref)
    }
  }
  evidence.forEach((record, index) => {
    record.ref = 'EB-' + String(index + 1).padStart(2, '0')
    record.href = '/plan/view/examination/paragraphs/' + record.supports[0].toLowerCase() + '-1'
  })
  const policyRecords = policies.map(policy => ({
    kind: 'policy',
    ref: policy.ref,
    title: 'Policy ' + policy.ref + ': ' + policy.title,
    summary: policy.summary,
    href: '/plan/view/examination/paragraphs/' + policy.ref.toLowerCase() + '-1',
    related: evidence.filter(record => record.supports.includes(policy.ref))
  }))
  return policyRecords.concat(evidence)
}

function exlVersionView (item, version) {
  const date = EX.formatDate(version.published)
  return Object.assign({}, version, {
    publishedLabel: date.short,
    publishedLong: date.long,
    current: version === EX.currentVersion(item),
    // An item can describe its current version as something other than Current, as Modifications
    // does ("In progress"). Earlier versions are always Superseded.
    status: version === EX.currentVersion(item) ? (item.status || 'Current') : 'Superseded',
    href: EXL + '/items/' + item.ref.toLowerCase() + (version === EX.currentVersion(item) ? '' : '/v/' + version.version)
  })
}

// One row in the library.
function exlItemView (item) {
  const current = exlVersionView(item, EX.currentVersion(item))
  const previous = item.versions[1] ? exlVersionView(item, item.versions[1]) : null
  return {
    ref: item.ref,
    title: item.title,
    kind: item.kind,
    summary: item.summary,
    section: item.section,
    href: item.report ? EXL + '/inspectors-report' : current.href,
    detailsHref: item.report ? EXL + '/inspectors-report#about' : current.href + '#about',
    current,
    previous,
    pdfLabel: (item.pdfLabel || 'Download PDF') + ' · ' + item.ref + ' v' + current.version,
    content: item.content,
    listLink: item.listLink || null
  }
}

// The policies map's layers, as examined, against what the GIS layer library holds now.
function exlPinnedLayers (req, versionId) {
  const examined = PV.getSeedVersion(versionId)
  const live = getGisLayers(req)
  return examined.layers.map(layer => {
    const view = ppvLayerView(layer)
    const inLibrary = live.find(candidate => candidate.id === layer.id)
    const liveVersion = inLibrary ? glLayerView(inLibrary).current.version : null
    return Object.assign(view, {
      libraryHref: inLibrary ? '/plan/sources/gis-layers#layer-' + layer.id : null,
      // A layer missing from the library isn't a mismatch: there's nothing newer to confuse it with.
      libraryMatch: !inLibrary || liveVersion === layer.version,
      libraryNote: !inLibrary
        ? 'Not in the GIS layer library'
        : liveVersion === layer.version
          ? 'Same version in the GIS layer library'
          : 'The GIS layer library holds v' + liveVersion + '. v' + layer.version + ' was examined'
    })
  })
}

function exlSidebar (extra) {
  return [{
    heading: extra ? 'Library' : 'On this page',
    items: EX.SECTIONS.map(section => ({ text: section.title, href: EXL + '#' + section.id }))
  }]
}

function renderExl (res, template, locals) {
  res.render('project-management/publish-plan-versions/examination-library/' + template, Object.assign({
    exl: EXL,
    ppv: PPV,
    planTitle: PV.PLAN_TITLE,
    sidebarSections: exlSidebar(Boolean(locals.viewing))
  }, locals))
}

function exlMatches (text, query) {
  return text.toLowerCase().includes(query.toLowerCase())
}

router.get(EXL, (req, res) => {
  const items = EX.allItems().map(exlItemView)
  const records = exlEvidenceRecords()
  const query = (req.query._q || '').trim()
  // One search for the whole library, narrowed to a section by `_section`. The evidence base's
  // policy and evidence records are searched with it, as part of the Evidence base section.
  const searchSection = EX.SECTIONS.find(section => section.id === req.query._section) || null
  const inSection = id => !searchSection || searchSection.id === id

  const results = query
    ? items.filter(item => inSection(item.section.id) && exlMatches([item.ref, item.title, item.kind, item.summary].join(' '), query))
      .map(item => ({ ref: item.ref, title: item.title, href: item.href, meta: item.kind + ' · v' + item.current.version + ' · ' + item.section.title, summary: item.summary }))
      .concat(records.filter(record => inSection('evidence-base') && exlMatches(record.ref + ' ' + record.title + ' ' + (record.summary || ''), query))
        .map(record => ({ ref: record.ref, title: record.title, href: record.href, meta: (record.kind === 'policy' ? 'Policy content' : 'Evidence document') + ' · v1.0 · Evidence base', summary: record.summary })))
    : null

  const lastUpdated = EX.lastUpdated()
  renderExl(res, 'index', {
    // Type-ahead suggestions: every item and evidence record, matched on its reference as well as
    // its title, and opening its page when chosen. `scope` is its section, so choosing a section
    // narrows the suggestions too.
    searchTermsJson: JSON.stringify(items.map(item => ({
      term: item.title,
      search: item.ref + ' ' + item.title,
      label: item.ref + ' · ' + item.kind,
      href: item.href,
      scope: item.section.id
    })).concat(records.map(record => ({
      term: record.title,
      search: record.ref + ' ' + record.title,
      label: record.ref + ' · ' + (record.kind === 'policy' ? 'Policy content' : 'Evidence document'),
      href: record.href,
      scope: 'evidence-base'
    })))),
    sections: EX.SECTIONS.map(section => Object.assign({}, section, {
      items: items.filter(item => item.section.id === section.id)
    })),
    banner: {
      lastUpdated: EX.formatDate(lastUpdated).short,
      since: EX.formatDate(EX.LIBRARY_PUBLISHED).short,
      changes: EX.changesSince().map(change => ({
        ref: change.item.ref,
        title: change.item.title,
        // A newly published item has no earlier version.
        from: change.from ? change.from.version : null,
        to: change.to.version,
        date: EX.formatDate(change.to.published).short,
        href: change.item.report ? EXL + '/inspectors-report' : EXL + '/items/' + change.item.ref.toLowerCase()
      }))
    },
    libraryPublished: EX.formatDate(EX.LIBRARY_PUBLISHED).short,
    query,
    results,
    searchSection: searchSection ? searchSection.id : '',
    searchSectionTitle: searchSection ? searchSection.title : '',
    evidence: {
      total: records.length,
      // Unfiltered, the section shows a few records, as the frame does, and links to the rest: a
      // policy, a document supporting it, and the next policy.
      records: ['S3', 'EB-01', 'HS1'].map(ref => records.find(record => record.ref === ref)).filter(Boolean)
    }
  })
})

function exlItemPage (req, res, item, version) {
  const view = exlItemView(item)
  const viewed = exlVersionView(item, version)
  const content = version.content || item.content
  const locals = {
    item: view,
    viewed,
    content,
    links: item.links || [],
    history: item.versions.map(v => exlVersionView(item, v)),
    citation: EX.citation(item, version),
    filename: EX.pdfFilename(item, version),
    pdfLabel: (item.pdfLabel || 'Download PDF') + ' · ' + item.ref + ' v' + version.version,
    viewing: { ref: item.ref, title: item.title, version: version.version, status: viewed.status }
  }
  if (content.type === 'planVersion') {
    locals.planVersion = PV.getSeedVersion(content.versionId)
    locals.planVersionHref = PPV + '/versions/' + content.versionId
  }
  if (content.type === 'layers') {
    locals.planVersion = PV.getSeedVersion(content.versionId)
    locals.layers = exlPinnedLayers(req, content.versionId)
  }
  if (content.type === 'compliance') {
    locals.requirements = socRequirementRows(content.variant)
    locals.statusColours = STATEMENT_STATUS_COLOURS
  }
  renderExl(res, 'item', locals)
}

router.get(EXL + '/items/:ref', (req, res) => {
  const item = EX.getItem(req.params.ref)
  if (!item) return res.redirect(EXL)
  if (item.report) return res.redirect(EXL + '/inspectors-report')
  exlItemPage(req, res, item, EX.currentVersion(item))
})

router.get(EXL + '/items/:ref/v/:version', (req, res) => {
  const item = EX.getItem(req.params.ref)
  if (!item) return res.redirect(EXL)
  const version = item.versions.find(v => v.version === req.params.version)
  if (!version) return res.redirect(EXL + '/items/' + item.ref.toLowerCase())
  if (version === EX.currentVersion(item)) return res.redirect(EXL + '/items/' + item.ref.toLowerCase())
  exlItemPage(req, res, item, version)
})

router.get(EXL + '/inspectors-report', (req, res) => {
  const item = EX.getItem('EX-01')
  const version = EX.currentVersion(item)
  const published = exlVersionView(item, version)
  renderExl(res, 'report', {
    report: EX.REPORT,
    item: exlItemView(item),
    published,
    citation: EX.citation(item, version),
    filename: EX.pdfFilename(item, version),
    viewing: { ref: item.ref, title: item.title, version: version.version, status: published.status },
    // The report's own contents replace the library sections in the sidebar.
    sidebarSections: [{ heading: 'In this report', items: EX.REPORT.sections.map(section => ({ text: section.heading, href: '#' + section.id })) }]
  })
})

// --- Public view (/plan/view) ---
//
// What a member of the public sees: a local plan being made, and an adopted one. Static
// content only, from app/data/public-view.js, with Southampton as the example authority. The
// prototype pages show the external header (see public-view/partials/layout.html). Search
// fields are `_`-prefixed so the kit doesn't store them in session data.

const PUB = require('./data/public-view.js')

function pubDate (iso, precision) {
  const options = precision === 'month'
    ? { month: 'long', year: 'numeric' }
    : { day: 'numeric', month: 'long', year: 'numeric' }
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', Object.assign({ timeZone: 'Europe/London' }, options))
}

// "5 October to 16 November 2026", dropping the first year when both ends share it.
function pubDateRange (start, end, precision) {
  const from = pubDate(start, precision)
  const to = pubDate(end, precision)
  return start.slice(0, 4) === end.slice(0, 4) ? from.replace(/ \d{4}$/, '') + ' to ' + to : from + ' to ' + to
}

function pubMilestoneView (milestone) {
  let when
  if (milestone.status === 'optional') {
    when = 'Dates to be confirmed'
  } else if (milestone.status === 'completed') {
    when = 'Completed ' + pubDate(milestone.endDate || milestone.date)
  } else {
    const dates = milestone.endDate
      ? pubDateRange(milestone.date, milestone.endDate, milestone.precision)
      : pubDate(milestone.date, milestone.precision)
    when = milestone.status === 'current' ? dates : 'Due ' + dates
  }
  return Object.assign({}, milestone, { when })
}

function pubChapterView (chapter) {
  return Object.assign({}, chapter, { href: '/plan/view/adopted-plan/chapters/' + chapter.slug })
}

const PUB_POLICIES = '/plan/view/adopted-plan/policies/'
// The examination library prototype, linked from each policy so people can see how it was
// examined. It is the City of London example, not Southampton's.
const PUB_EXAMINATION_LIBRARY = '/plan/manage/versions/examination-library'

function pubPolicyHref (policy) {
  return PUB_POLICIES + policy.slug
}

// A policy for its page: its link, its chapter, related policies (linked only when
// they have a page of their own, otherwise to their chapter), and its map shapes resolved to
// polygons for initPublicPolicyMap.
function pubPolicyView (policy) {
  const chapter = pubChapterView(PUB.getChapter(policy.chapter))
  return Object.assign({}, policy, {
    href: pubPolicyHref(policy),
    chapterView: chapter,
    relatedViews: (policy.related || []).map(ref => {
      const related = PUB.getPolicyByRef(ref)
      return {
        ref: related.ref,
        title: related.title,
        href: related.text ? pubPolicyHref(related) : pubChapterView(PUB.getChapter(related.chapter)).href
      }
    }),
    mapJson: policy.map && JSON.stringify({
      centre: PUB.CITY_CENTRE,
      shapes: policy.map.shapes.map(shape => ({
        name: shape.name,
        colour: shape.colour,
        dash: shape.dash,
        polygon: shape.polygon || PUB.getArea(shape.area).polygon
      }))
    })
  })
}

function pubAdoptedPlanLocals () {
  return {
    plan: PUB.ADOPTED_PLAN,
    adoptedOn: pubDate(PUB.ADOPTED_PLAN.adopted),
    chapters: PUB.ADOPTED_PLAN.chapters.map(pubChapterView),
    popular: PUB.POPULAR_CHAPTERS.map(slug => pubChapterView(PUB.getChapter(slug))),
    searchTermsJson: JSON.stringify(PUB.searchTerms(chapter => pubChapterView(chapter).href, policy => pubPolicyHref(policy))),
    mapJson: JSON.stringify({
      centre: PUB.CITY_CENTRE,
      areas: PUB.PLAN_AREAS,
      chapters: PUB.ADOPTED_PLAN.chapters.map(chapter => ({
        number: chapter.number, title: chapter.title, areas: chapter.areas, href: pubChapterView(chapter).href
      }))
    })
  }
}

// The layer list and map data for a place's results page. `shapes` is the place: the areas a
// postcode is in, or the shape that was drawn.
function pubLayerLocals (shapes) {
  const counts = PUB.layerCountsFor(shapes)
  const groups = []
  PUB.MAP_LAYERS.forEach(layer => {
    let group = groups.find(g => g.name === layer.group)
    if (!group) groups.push(group = { name: layer.group, layers: [] })
    group.layers.push({
      key: layer.key,
      name: layer.name,
      description: layer.description,
      colour: layer.colour,
      dash: layer.dash,
      point: !!layer.features[0].point,
      count: counts[layer.key],
      selected: PUB.DEFAULT_MAP_LAYERS.includes(layer.key)
    })
  })
  return {
    layerGroups: groups,
    layersJson: JSON.stringify(PUB.MAP_LAYERS.map(layer => {
      const chapter = PUB.getChapter(layer.chapter)
      return Object.assign({}, layer, {
        chapter: { number: chapter.number, title: chapter.title, href: pubChapterView(chapter).href }
      })
    }))
  }
}

const PUB_ADOPTED_VARIANTS = { index: 'public-view/adopted-plan/index', 'map-first': 'public-view/adopted-plan/map-first' }

router.get('/plan/view/plan-making', (req, res) => {
  const current = pubMilestoneView(PUB.getCurrentMilestone())
  res.render('public-view/plan-making', {
    authority: PUB.AUTHORITY,
    milestones: PUB.SOUTHAMPTON_MILESTONES.map(pubMilestoneView),
    current,
    closes: pubDate(current.endDate)
  })
})

router.get('/plan/view/adopted-plan', (req, res) => {
  res.render(PUB_ADOPTED_VARIANTS.index, Object.assign({ authority: PUB.AUTHORITY, variant: 'index' }, pubAdoptedPlanLocals()))
})

router.get('/plan/view/adopted-plan/map-first', (req, res) => {
  res.render(PUB_ADOPTED_VARIANTS['map-first'], Object.assign({ authority: PUB.AUTHORITY, variant: 'map-first' }, pubAdoptedPlanLocals()))
})

// One results page for all three ways of searching: words (_q), a postcode (_postcode) or a
// drawn shape (_area, a JSON array of [lng, lat] points). A postcode that can't be found goes
// back to the page it came from (_from) with an error, as a GOV.UK form would.
router.get('/plan/view/adopted-plan/results', (req, res) => {
  const from = PUB_ADOPTED_VARIANTS[req.query._from] ? req.query._from : 'index'
  const backHref = from === 'index' ? '/plan/view/adopted-plan' : '/plan/view/adopted-plan/' + from
  const locals = Object.assign({ authority: PUB.AUTHORITY, variant: from, backHref }, pubAdoptedPlanLocals())

  if (req.query._postcode !== undefined) {
    const found = PUB.lookupPostcode(req.query._postcode)
    if (found.error) {
      return res.render(PUB_ADOPTED_VARIANTS[from], Object.assign(locals, {
        postcodeError: found.error,
        postcodeValue: req.query._postcode
      }))
    }
    const { specific, citywide } = PUB.chaptersForAreas([found.area.key])
    return res.render('public-view/adopted-plan/results', Object.assign(locals, pubLayerLocals([found.area.polygon]), {
      mode: 'place',
      heading: 'Policies for ' + found.postcode,
      areas: [found.area],
      point: { lat: found.lat, lng: found.lng },
      specific: specific.map(pubChapterView),
      citywide: citywide.map(pubChapterView)
    }))
  }

  if (req.query._area !== undefined) {
    let points = []
    try {
      points = JSON.parse(req.query._area)
    } catch (error) {}
    const valid = Array.isArray(points) && points.length >= 3 &&
      points.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))
    if (!valid) return res.redirect(backHref)
    const areas = PUB.areasOverlapping(points)
    const { specific, citywide } = PUB.chaptersForAreas(areas.map(area => area.key))
    return res.render('public-view/adopted-plan/results', Object.assign(locals, pubLayerLocals([points]), {
      mode: 'place',
      heading: 'Policies for the area you drew',
      areas,
      drawn: points,
      specific: specific.map(pubChapterView),
      citywide: citywide.map(pubChapterView)
    }))
  }

  const query = String(req.query._q || '').trim()
  if (!query) return res.redirect(backHref)
  res.render('public-view/adopted-plan/results', Object.assign(locals, {
    mode: 'search',
    query,
    results: PUB.searchChapters(query).map(pubChapterView),
    policies: PUB.searchPolicies(query).map(pubPolicyView),
    notCovered: PUB.findNotCovered(query)
  }))
})

// Chapter pages aren't built yet, beyond listing the chapter's policies.
router.get('/plan/view/adopted-plan/chapters/:slug', (req, res) => {
  const chapter = PUB.getChapter(req.params.slug)
  if (!chapter) return res.redirect('/plan/view/adopted-plan')
  res.render('public-view/adopted-plan/chapter', Object.assign({
    authority: PUB.AUTHORITY,
    chapter: pubChapterView(chapter),
    policies: PUB.POLICIES.filter(policy => policy.chapter === chapter.slug && policy.text).map(pubPolicyView)
  }, pubAdoptedPlanLocals()))
})

// A policy's page: the policy in the main column, its map, evidence, consultation and examination
// as previews alongside. Only policies written out in full have a page.
router.get('/plan/view/adopted-plan/policies/:slug', (req, res) => {
  const policy = PUB.getPolicy(req.params.slug)
  if (!policy || !policy.text) return res.redirect('/plan/view/adopted-plan')
  const view = pubPolicyView(policy)
  // Back to wherever they came from in the plan (search results, a chapter), else the chapter.
  const referer = req.get('referer') || ''
  const cameFrom = referer.replace(/^https?:\/\/[^/]+/, '')
  const backHref = cameFrom.startsWith('/plan/view/adopted-plan') && !cameFrom.startsWith(PUB_POLICIES)
    ? cameFrom
    : view.chapterView.href
  res.render('public-view/adopted-plan/policy-sidebar', Object.assign({
    authority: PUB.AUTHORITY,
    policy: view,
    backHref,
    examinationLibraryHref: PUB_EXAMINATION_LIBRARY
  }, pubAdoptedPlanLocals()))
})

// --- MIQs: responding to the inspector's matters, issues and questions (Make your plan) ---
//
// The authority's side of the MIQs workflow: receive the inspector's document, check what was
// read from it, publish it, receive hearing statements, prepare a response to every question,
// and send everything to the programme officer. The inspector and
// participants only appear in "Prototype only" panels. See CLAUDE.md, "MIQs".
//
// Everything is one object, req.session.data.miqs, read only through getMiqs. Every status and
// count is derived from it (miqStatuses, miqQuestionStatus), never stored.

const MIQ = '/plan/make/miqs'
const MIQS_SCHEMA_VERSION = 4
const MIQD = require('./data/miqs.js')

const MIQ_TABS = [
  { id: 'evidence', text: 'Evidence and representations' },
  { id: 'summary', text: 'Summary' },
  { id: 'soundness', text: 'Soundness' }
]

function getMiqs (req) {
  if (req.session.data.miqsSchemaVersion !== MIQS_SCHEMA_VERSION || !req.session.data.miqs) {
    req.session.data.miqs = MIQD.startingState('drafting')
    req.session.data.miqsSchemaVersion = MIQS_SCHEMA_VERSION
  }
  return req.session.data.miqs
}

function miqToday () {
  return new Date().toLocaleDateString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric' })
}

function miqLog (state, action) {
  state.history.push({ at: miqToday(), actor: MIQD.OFFICER, action })
}

function miqText (value) {
  return typeof value === 'string' ? value.trim() : ''
}

// Errors and the one-line confirmation survive the redirect in session data, and are cleared
// as soon as they're shown.
function miqSetErrors (req, errors) { req.session.data.miqsErrors = errors }
function miqSetFlash (req, flash) { req.session.data.miqsFlash = flash }

function miqTake (req, key) {
  const value = req.session.data[key]
  delete req.session.data[key]
  return value
}

// A question's policies: what was read from the document, unless the officer corrected them.
function miqPolicyRefs (state, question) {
  return state.linkOverrides[question.id] || question.policies
}

// Any policy in the plan. (getPolicy only returns the ones with a full summary page.)
function miqFindPolicy (ref) {
  return POLICIES.find(policy => policy.ref === ref) || null
}

function miqPolicyView (ref) {
  const policy = miqFindPolicy(ref)
  return {
    ref,
    title: policy ? policy.title : ref,
    summary: policy ? policy.summary : '',
    text: POLICY_TEXT[ref] || null
  }
}

function miqResponse (state, questionId) {
  return state.responses[questionId] || { text: '', complete: false, tests: [] }
}

function miqQuestionStatus (state, questionId) {
  const response = miqResponse(state, questionId)
  if (response.complete) return 'Completed'
  if (miqText(response.text)) return 'In progress'
  return 'Not started'
}

function miqMatterProgress (state, matter) {
  const ids = []
  matter.issues.forEach(issue => issue.questions.forEach(question => ids.push(question.id)))
  const complete = ids.filter(id => miqQuestionStatus(state, id) === 'Completed').length
  const started = ids.filter(id => miqQuestionStatus(state, id) !== 'Not started').length
  let status = 'Not started'
  if (complete === ids.length) status = 'Completed'
  else if (started) status = 'In progress'
  return { total: ids.length, complete, status }
}

function miqAllComplete (state) {
  return MIQD.QUESTIONS.every(question => miqQuestionStatus(state, question.id) === 'Completed')
}

// One status per step. A step that can't start until an earlier one is done has no status
// (null), so the sidebar shows no icon for it rather than a lock, by design request.
function miqStatuses (state) {
  const matters = MIQD.MATTERS.map(matter => miqMatterProgress(state, matter))
  const anyStarted = matters.some(progress => progress.status !== 'Not started')
  const allComplete = miqAllComplete(state)
  let statements = null
  if (state.published) statements = state.sent ? 'Completed' : (state.statements.length ? 'In progress' : 'Not started')
  let responses = null
  if (state.confirmed) responses = allComplete ? 'Completed' : (anyStarted ? 'In progress' : 'Not started')
  return {
    receive: state.confirmed ? 'Completed' : 'Not started',
    publish: state.published ? 'Completed' : (state.confirmed ? 'Not started' : null),
    statements,
    responses,
    send: state.sent ? 'Completed' : (allComplete && state.published ? 'Not started' : null)
  }
}

function buildMiqSidebar (state, active, activeMatterId) {
  const statuses = miqStatuses(state)
  const step = (key, text, href) => ({ text, href, active: active === key })
  const responses = step('responses', 'Prepare responses', MIQ + '/responses')
  if (state.confirmed) {
    responses.children = MIQD.MATTERS.map(matter => ({
      text: 'Matter ' + matter.id + ': ' + matter.title,
      href: MIQ + '/responses/matters/' + matter.id,
      status: miqMatterProgress(state, matter).status,
      active: matter.id === activeMatterId
    }))
    if (activeMatterId) responses.active = false
  }
  return [
    {
      items: [
        step('receive', 'Check the hearing document', MIQ + '/check'),
        step('publish', 'Publish on website', MIQ + '/publish'),
        step('statements', 'Hearing statements received', MIQ + '/statements'),
        responses,
        step('send', 'View and send hearing statements', MIQ + '/send')
      ]
    },
    {
      items: [{ text: 'History', href: MIQ + '/history', active: active === 'history' }]
    }
  ]
}

// The document's structure with each question's current policies, status and statements.
function miqMatterViews (state) {
  return MIQD.MATTERS.map(matter => Object.assign({}, matter, {
    progress: miqMatterProgress(state, matter),
    href: MIQ + '/responses/matters/' + matter.id,
    issues: matter.issues.map(issue => Object.assign({}, issue, {
      questions: issue.questions.map(question => ({
        id: question.id,
        text: question.text,
        href: MIQ + '/responses/' + question.id,
        policies: miqPolicyRefs(state, question).map(miqPolicyView),
        status: miqQuestionStatus(state, question.id),
        response: miqResponse(state, question.id),
        statementCount: state.statements.filter(statement => statement.questions.includes(question.id)).length
      }))
    }))
  }))
}

// With `state`, also the policies the statement comments on: those linked to the questions it
// responds to, as corrected in step 1, each once, in the order the questions come.
function miqStatementView (statement, state) {
  const consultee = getCrConsultee(statement.consulteeId)
  const view = Object.assign({}, statement, {
    consulteeName: consultee ? consultee.name : statement.consulteeId,
    respondentType: consultee ? consultee.type : '',
    // The consultee's past consultation responses, in Managing consultation responses.
    consulteeHref: consultee ? '/plan/consultation/managing-responses/consultees/' + consultee.id : ''
  })
  if (state) {
    const refs = []
    MIQD.QUESTIONS.filter(question => statement.questions.includes(question.id)).forEach(question => {
      miqPolicyRefs(state, question).forEach(ref => { if (!refs.includes(ref)) refs.push(ref) })
    })
    view.policies = refs.map(miqPolicyView)
  }
  return view
}

function renderMiq (req, res, view, active, locals) {
  const state = getMiqs(req)
  const errors = miqTake(req, 'miqsErrors') || {}
  res.render('miqs/' + view, Object.assign({
    state,
    statuses: miqStatuses(state),
    document: MIQD.MIQ_DOCUMENT,
    officer: MIQD.OFFICER,
    errors,
    errorList: Object.keys(errors).map(id => ({ text: errors[id], href: '#' + id })),
    flash: miqTake(req, 'miqsFlash'),
    sidebarSections: buildMiqSidebar(state, active, locals && locals.activeMatterId)
  }, locals))
}

// --- The four kinds of support for a question (the question workspace's tabs) ---

// Evidence for the question's policies: the policy's own resources first (the real SHMA for
// S3), then the excerpts that support the most of its policies.
function miqEvidence (refs) {
  const seen = new Set()
  const items = []
  const add = (source, ref, text, policyRefs) => {
    const key = source + '|' + ref
    if (seen.has(key)) return
    seen.add(key)
    items.push({ source, ref, text, policyRefs: policyRefs.filter(policyRef => refs.includes(policyRef)), citation: '(' + source + ', ' + ref.charAt(0).toLowerCase() + ref.slice(1) + ')' })
  }
  refs.forEach(ref => {
    const resources = POLICY_RESOURCES[ref]
    if (resources && resources.evidence) resources.evidence.forEach(item => add(item.title, item.ref, item.text, [ref]))
  })
  EVIDENCE_EXCERPTS
    .map(excerpt => ({ excerpt, score: excerpt.policyRefs.filter(ref => refs.includes(ref)).length }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .forEach(entry => add(entry.excerpt.source, entry.excerpt.ref, entry.excerpt.text, entry.excerpt.policyRefs))
  return items.slice(0, 8)
}

function miqThemes (refs) {
  return CR_THEMES.filter(theme => theme.policies.some(ref => refs.includes(ref)))
}

function miqRepresentations (refs) {
  const reps = getCrRepresentations().filter(rep => refs.includes(rep.policyRef))
  const counts = { Objection: 0, Support: 0, Neutral: 0 }
  reps.forEach(rep => { counts[rep.commentType] = (counts[rep.commentType] || 0) + 1 })
  // Objections first, then the rest, so the story starts with what has to be answered.
  const order = { Objection: 0, Neutral: 1, Support: 2 }
  const listed = reps.slice().sort((a, b) => order[a.commentType] - order[b.commentType]).slice(0, 6)
  return { total: reps.length, counts, listed }
}

// The Greater London Authority's response to the consultation on the proposed local plan, from
// the Managing consultation responses prototype: its title links to the GLA's consultee page.
// Its date is that of its latest representation.
function miqGlaResponse () {
  const id = 'greater-london-authority'
  const consultee = getCrConsultee(id)
  const dates = getCrRepresentations().filter(rep => rep.consulteeId === id).map(rep => rep.date).sort()
  const page = '/plan/consultation/managing-responses/consultees/' + id
  return {
    title: crConsulteeDocument(consultee, CR_CONSULTATION.id).title,
    date: dates.length ? new Date(dates[dates.length - 1] + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }) : '',
    href: page + '?_view=responses'
  }
}

function miqCompliance (req, state, question, refs) {
  return {
    requirements: question.compliance.map(ref => {
      const requirement = getRequirement(ref)
      return {
        ref,
        title: requirement ? requirement.title : '',
        status: getRequirementStatus(ref, 'completed'),
        href: '/plan/make/gateways/statement-of-compliance/completed/requirements/' + encodeURIComponent(ref)
      }
    }),
    policies: refs.map(miqPolicyView),
    statementDocument: MIQD.SOUNDNESS_STATEMENT_DOCUMENT,
    gla: miqGlaResponse(),
    // The example statements of soundness for the question's policies, or for the plan as a
    // whole when it is about none (or none with a statement).
    statements: (refs.map(ref => MIQD.SOUNDNESS_STATEMENTS[ref]).filter(Boolean).length
      ? refs.map(ref => MIQD.SOUNDNESS_STATEMENTS[ref]).filter(Boolean)
      : [MIQD.SOUNDNESS_STATEMENTS.plan]).map(statement => Object.assign({}, statement, {
      tests: MIQD.SOUNDNESS_TESTS.map(test => ({ title: test.title, text: statement.tests[test.id] }))
    }))
  }
}

// What an "insert" button adds to the response: a citation for a piece of evidence, the
// summary, or a reference to a participant's hearing statement. Worked out on the server from
// the same lists the page shows, so the no-JavaScript path inserts exactly what the button says.
function miqInsertText (state, question, key) {
  const refs = miqPolicyRefs(state, question)
  if (key === 'summary') return question.summary.evidence + ' ' + question.summary.issues
  if (key.startsWith('ev:')) {
    const item = miqEvidence(refs)[Number(key.slice(3))]
    return item ? item.citation : ''
  }
  if (key.startsWith('st:')) {
    const statement = state.statements.find(candidate => candidate.id === key.slice(3))
    return statement ? '(' + miqStatementView(statement).consulteeName + ', hearing statement)' : ''
  }
  return ''
}

function miqAppend (text, addition) {
  const base = (text || '').replace(/\s+$/, '')
  if (!addition) return base
  return base ? base + ' ' + addition : addition
}

// --- Routes ---

router.get(MIQ, (req, res) => {
  res.render('miqs/index', { document: MIQD.MIQ_DOCUMENT })
})

const MIQ_STARTS = {
  received: MIQ + '/check',
  drafting: MIQ + '/responses',
  ready: MIQ + '/send'
}

router.post(MIQ + '/reset', (req, res) => {
  const stage = MIQ_STARTS[req.body._stage] ? req.body._stage : 'received'
  getMiqs(req)
  req.session.data.miqs = MIQD.startingState(stage)
  delete req.session.data.miqsErrors
  delete req.session.data.miqsFlash
  res.redirect(MIQ_STARTS[stage])
})

// 1. The MIQ document has arrived (the prototype assumes so: every starting state has it).
// Check what was read from it. /receive was the upload page; it now goes to the check.

router.get(MIQ + '/receive', (req, res) => res.redirect(MIQ + '/check'))

router.get(MIQ + '/check', (req, res) => {
  const state = getMiqs(req)
  renderMiq(req, res, 'check', 'receive', {
    inspector: MIQD.INSPECTOR,
    matters: miqMatterViews(state),
    questionCount: MIQD.QUESTIONS.length,
    issueCount: MIQD.MATTERS.reduce((total, matter) => total + matter.issues.length, 0)
  })
})

router.post(MIQ + '/check', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) {
    state.confirmed = true
    miqLog(state, 'Checked the matters, issues and questions and their policies')
  }
  miqSetFlash(req, 'The matters, issues and questions have been checked')
  res.redirect(state.published ? MIQ + '/responses' : MIQ + '/publish')
})

// The whole document as the inspector sent it: introduction, hearing programme, then the
// matters, issues and questions. "View the hearing programme" links to its section.
router.get(MIQ + '/document', (req, res) => {
  const state = getMiqs(req)
  renderMiq(req, res, 'document', 'receive', {
    matters: miqMatterViews(state),
    programme: MIQD.HEARING_PROGRAMME,
    inspector: MIQD.INSPECTOR
  })
})

router.param('miqQuestionId', (req, res, next, id) => {
  const question = MIQD.getQuestion(id)
  if (!question) return res.redirect(MIQ + '/responses')
  req.miqQuestion = question
  next()
})

router.get(MIQ + '/check/:miqQuestionId', (req, res) => {
  const state = getMiqs(req)
  const question = req.miqQuestion
  const refs = miqPolicyRefs(state, question)
  renderMiq(req, res, 'check-policies', 'receive', {
    question,
    matter: MIQD.getMatter(question.matterId),
    policies: refs.map(miqPolicyView),
    candidates: POLICIES.filter(policy => !refs.includes(policy.ref)),
    changed: Boolean(state.linkOverrides[question.id])
  })
})

// `_action` is add, remove:<ref>, reset or done. A visually hidden "Add" comes first in the
// form, so pressing Enter in the select doesn't press a Remove.
router.post(MIQ + '/check/:miqQuestionId', (req, res) => {
  const state = getMiqs(req)
  const question = req.miqQuestion
  const action = String(req.body._action || 'add')
  const back = MIQ + '/check/' + question.id
  let refs = miqPolicyRefs(state, question).slice()
  if (action === 'done') return res.redirect(MIQ + '/check#question-' + question.id.replace('.', '-'))
  if (action === 'reset') {
    delete state.linkOverrides[question.id]
    return res.redirect(back)
  }
  if (action.startsWith('remove:')) {
    refs = refs.filter(ref => ref !== action.slice(7))
  } else {
    const ref = miqText(req.body._policy)
    if (!miqFindPolicy(ref)) {
      miqSetErrors(req, { 'miq-policy': 'Select a policy to add' })
      return res.redirect(back)
    }
    if (!refs.includes(ref)) refs.push(ref)
  }
  state.linkOverrides[question.id] = refs
  res.redirect(back)
})

// 2. Publish the MIQs on the examination website, with a deadline for hearing statements.

router.get(MIQ + '/publish', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) return res.redirect(MIQ + '/check')
  const values = req.session.data.miqsDeadlineValues || (state.published ? state.published.deadlineParts : MIQD.MIQ_DOCUMENT.defaultDeadline)
  delete req.session.data.miqsDeadlineValues
  renderMiq(req, res, 'publish', 'publish', { matters: miqMatterViews(state), deadline: values })
})

router.post(MIQ + '/publish', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) return res.redirect(MIQ + '/check')
  const parts = {
    day: miqText(req.body['_deadline-day']),
    month: miqText(req.body['_deadline-month']),
    year: miqText(req.body['_deadline-year'])
  }
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
  const valid = /^\d{1,2}$/.test(parts.day) && /^\d{1,2}$/.test(parts.month) && /^\d{4}$/.test(parts.year) &&
    date.getUTCDate() === Number(parts.day) && date.getUTCMonth() === Number(parts.month) - 1
  if (!valid) {
    miqSetErrors(req, { 'deadline-day': 'Enter a real date for hearing statements to be sent by' })
    req.session.data.miqsDeadlineValues = parts
    return res.redirect(MIQ + '/publish')
  }
  const deadline = date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
  const first = !state.published
  state.published = { at: first ? miqToday() : state.published.at, deadline, deadlineParts: parts }
  miqLog(state, first
    ? 'Published the matters, issues and questions, with hearing statements due by ' + deadline
    : 'Changed the deadline for hearing statements to ' + deadline)
  miqSetFlash(req, first ? 'The matters, issues and questions have been published' : 'The deadline has been changed')
  res.redirect(MIQ + '/publish')
})

// 3. Hearing statements received.

router.get(MIQ + '/statements', (req, res) => {
  const state = getMiqs(req)
  if (!state.published) return res.redirect(MIQ + '/publish')
  renderMiq(req, res, 'statements', 'statements', {
    statements: state.statements.map(statement => miqStatementView(statement, state)),
    questions: MIQD.QUESTIONS,
    consultees: CR_CONSULTEES,
    waiting: MIQD.HEARING_STATEMENTS.filter(seed => !state.statements.some(statement => statement.id === seed.id)).length,
    values: miqTake(req, 'miqsStatementValues') || {}
  })
})

// One statement, as a document. There is no real file behind it: the page stands in for the
// PDF, showing who sent it and when.
router.get(MIQ + '/statements/:statementId', (req, res) => {
  const state = getMiqs(req)
  const statement = state.statements.find(candidate => candidate.id === req.params.statementId)
  if (!statement) return res.redirect(MIQ + '/statements')
  renderMiq(req, res, 'statement', 'statements', { statement: miqStatementView(statement) })
})

// Stands in for participants sending their statements in: adds the seeded ones not yet here.
router.post(MIQ + '/statements/arrive', (req, res) => {
  const state = getMiqs(req)
  if (!state.published) return res.redirect(MIQ + '/publish')
  let added = 0
  MIQD.HEARING_STATEMENTS.forEach(seed => {
    if (state.statements.some(statement => statement.id === seed.id)) return
    state.statements.push(JSON.parse(JSON.stringify(seed)))
    added++
  })
  if (added) {
    miqLog(state, 'Received ' + added + ' hearing statement' + (added === 1 ? '' : 's'))
    miqSetFlash(req, added + ' hearing statement' + (added === 1 ? ' has' : 's have') + ' been received')
  }
  res.redirect(MIQ + '/statements')
})

// A statement that came in another way (by post, say), added by hand.
router.post(MIQ + '/statements/add', (req, res) => {
  const state = getMiqs(req)
  if (!state.published) return res.redirect(MIQ + '/publish')
  const consulteeId = miqText(req.body._consultee)
  const fileName = miqText(req.body._statementFile)
  const questions = [].concat(req.body._questions || []).filter(id => MIQD.getQuestion(id))
  const errors = {}
  if (!getCrConsultee(consulteeId)) errors['statement-consultee'] = 'Select who sent the statement'
  if (!fileName) errors['statement-file'] = 'Choose the statement to upload'
  if (!questions.length) errors['statement-questions'] = 'Select the questions the statement responds to'
  if (Object.keys(errors).length) {
    miqSetErrors(req, errors)
    req.session.data.miqsStatementValues = { consulteeId, questions }
    return res.redirect(MIQ + '/statements#add-statement')
  }
  state.statements.push({
    id: 'hs-' + Date.now().toString(36),
    consulteeId,
    questions,
    received: miqToday(),
    fileName
  })
  miqLog(state, 'Added a hearing statement from ' + getCrConsultee(consulteeId).name)
  miqSetFlash(req, 'The hearing statement has been added')
  res.redirect(MIQ + '/statements')
})

router.post(MIQ + '/statements/:statementId/remove', (req, res) => {
  const state = getMiqs(req)
  const statement = state.statements.find(candidate => candidate.id === req.params.statementId)
  if (statement && !state.sent) {
    state.statements = state.statements.filter(candidate => candidate !== statement)
    miqLog(state, 'Removed a hearing statement from ' + miqStatementView(statement).consulteeName)
  }
  res.redirect(MIQ + '/statements')
})

// 4. Prepare responses: every matter, one matter, then the question workspace.

router.get(MIQ + '/responses', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) return res.redirect(MIQ + '/check')
  renderMiq(req, res, 'responses', 'responses', { matters: miqMatterViews(state) })
})

router.get(MIQ + '/responses/matters/:matterId', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) return res.redirect(MIQ + '/check')
  const matter = miqMatterViews(state).find(candidate => candidate.id === req.params.matterId)
  if (!matter) return res.redirect(MIQ + '/responses')
  renderMiq(req, res, 'matter', 'responses', { matter, activeMatterId: matter.id })
})

router.get(MIQ + '/responses/:miqQuestionId', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) return res.redirect(MIQ + '/check')
  const question = req.miqQuestion
  const tab = MIQ_TABS.some(candidate => candidate.id === req.query._tab) ? req.query._tab : 'evidence'
  const refs = miqPolicyRefs(state, question)
  const matter = MIQD.getMatter(question.matterId)
  const issue = matter.issues.find(candidate => candidate.id === question.issueId)
  const index = MIQD.QUESTIONS.findIndex(candidate => candidate.id === question.id)
  const values = miqTake(req, 'miqsResponseValues')
  const response = miqResponse(state, question.id)
  renderMiq(req, res, 'question', 'responses', {
    activeMatterId: matter.id,
    question,
    matter,
    issue,
    status: miqQuestionStatus(state, question.id),
    response,
    responseText: values ? values.text : response.text,
    policies: refs.map(miqPolicyView),
    tab,
    tabs: MIQ_TABS.map(candidate => ({
      text: candidate.text,
      href: MIQ + '/responses/' + question.id + '?_tab=' + candidate.id + '#support',
      active: candidate.id === tab
    })),
    evidence: miqEvidence(refs),
    representations: miqRepresentations(refs),
    themes: miqThemes(refs).map(theme => ({ id: theme.id, title: theme.title, summary: theme.summary, respondents: theme.respondents, href: CR + '/themes/' + theme.id })),
    statements: state.statements.filter(statement => statement.questions.includes(question.id)).map(statement => miqStatementView(statement)),
    compliance: miqCompliance(req, state, question, refs),
    previous: MIQD.QUESTIONS[index - 1] || null,
    next: MIQD.QUESTIONS[index + 1] || null
  })
})

// One form for the whole workspace: the response box, plus the support panel's insert buttons
// and checkboxes (associated with it through form="…"). Every action saves the typing first.
// `_action` is save, complete, reopen or insert:<key>.
router.post(MIQ + '/responses/:miqQuestionId', (req, res) => {
  const state = getMiqs(req)
  const question = req.miqQuestion
  const action = String(req.body._action || 'save')
  const tab = MIQ_TABS.some(candidate => candidate.id === req.body._tab) ? req.body._tab : 'evidence'
  const back = MIQ + '/responses/' + question.id + '?_tab=' + tab
  if (state.sent) return res.redirect(back)
  const response = state.responses[question.id] = Object.assign({ text: '', complete: false, tests: [] }, state.responses[question.id])
  response.text = typeof req.body._response === 'string' ? req.body._response : response.text
  if (action.startsWith('insert:')) {
    response.text = miqAppend(response.text, miqInsertText(state, question, action.slice(7)))
    if (response.complete) response.complete = false
    return res.redirect(back + '#response')
  }
  if (action === 'complete') {
    if (!miqText(response.text)) {
      miqSetErrors(req, { response: 'Write a response before marking it as complete' })
      return res.redirect(back + '#response')
    }
    response.complete = true
    miqLog(state, 'Marked the response to question ' + question.id + ' as complete')
    miqSetFlash(req, 'The response to question ' + question.id + ' is complete')
    return res.redirect(back)
  }
  if (action === 'reopen') {
    response.complete = false
    miqLog(state, 'Reopened the response to question ' + question.id)
    return res.redirect(back + '#response')
  }
  miqSetFlash(req, 'Your response has been saved')
  res.redirect(back)
})

// The authority's hearing statement for a matter: its responses, in order.
router.get(MIQ + '/statement/:matterId', (req, res) => {
  const state = getMiqs(req)
  const matter = miqMatterViews(state).find(candidate => candidate.id === req.params.matterId)
  if (!matter) return res.redirect(MIQ + '/send')
  renderMiq(req, res, 'lpa-statement', 'send', { matter })
})

// 5. Send everything to the programme officer.

router.get(MIQ + '/send', (req, res) => {
  const state = getMiqs(req)
  if (!state.confirmed) return res.redirect(MIQ + '/check')
  const statuses = miqStatuses(state)
  // The progress tracker, after Gateway 2 progress check: one row per thing that goes to the
  // programme officer, each with a status tag in the standard words.
  const rows = [
    {
      name: 'Matters, issues and questions published',
      progress: state.published ? 'Published ' + state.published.at : 'Not published',
      status: statuses.publish || 'Not started',
      href: MIQ + '/publish',
      action: 'View'
    },
    {
      name: 'Participants’ hearing statements',
      progress: state.statements.length
        ? state.statements.length + ' received' + (state.published ? ', due by ' + state.published.deadline : '')
        : 'None received',
      status: statuses.statements || 'Not started',
      href: MIQ + '/statements',
      action: 'View'
    }
  ].concat(miqMatterViews(state).map(matter => ({
    name: 'Council’s statement: Matter ' + matter.id + ', ' + matter.title,
    progress: matter.progress.complete + ' of ' + matter.progress.total + ' questions answered',
    status: matter.progress.status,
    href: matter.progress.status === 'Completed' ? MIQ + '/statement/' + matter.id : matter.href,
    action: matter.progress.status === 'Completed' ? 'View statement' : 'Answer questions'
  })))
  renderMiq(req, res, 'send', 'send', {
    rows,
    allComplete: miqAllComplete(state),
    statements: state.statements.map(statement => miqStatementView(statement)),
    programmeOfficer: MIQD.PROGRAMME_OFFICER,
    inspector: MIQD.INSPECTOR
  })
})

router.post(MIQ + '/send', (req, res) => {
  const state = getMiqs(req)
  if (!state.published || !miqAllComplete(state) || state.sent) return res.redirect(MIQ + '/send')
  state.sent = { at: miqToday(), statementCount: state.statements.length }
  miqLog(state, 'Sent ' + MIQD.MATTERS.length + ' Corporation statements and ' + state.statements.length + ' hearing statements to the programme officer')
  miqSetFlash(req, 'All statements have been sent to the programme officer')
  res.redirect(MIQ + '/send')
})

router.get(MIQ + '/history', (req, res) => {
  const state = getMiqs(req)
  renderMiq(req, res, 'history', 'history', {
    entries: state.history.slice().reverse()
  })
})

// --- MODs: managing main modifications (Make your plan) ---
//
// The authority's side of the main modifications: capturing suggested changes at the hearings
// (the inspector's, the team's and the director's) and assigning them, drafting each modification
// as a team, a tracked changes version of the plan with its versions (one published for
// consultation), the consultation's comments and sending them to the inspector, and the schedule
// of modifications.
// The inspector and consultees only appear in "Prototype only" panels. See CLAUDE.md, "MODs".
//
// Everything is one object, req.session.data.mods, read only through getMods. A modification
// stores only its proposed wording: the current wording is always read from POLICY_TEXT, and the
// tracked change, the MM/AM numbers and every status and count are derived.

const MODS = '/plan/make/mods'
// 4: suggested changes replace the inspector's letter; minor changes (typos) added.
// 5: every suggestion has a policy.
const MODS_SCHEMA_VERSION = 5
const MODD = require('./data/mods.js')

const MOD_TABS = [
  { id: 'suggestion', text: 'Suggested change' },
  { id: 'comments', text: 'Comments' },
  { id: 'evidence', text: 'Evidence' }
]
const MOD_STATUS_TEXT = { draft: 'Draft', review: 'Ready for review', agreed: 'Agreed' }
const MOD_STATUS_ORDER = ['Not started', 'Draft', 'Ready for review', 'Agreed']
const MOD_TYPES = ['MM', 'AM', 'TYPO']
const MOD_TYPE_NAMES = { MM: 'Main modification', AM: 'Additional modification', TYPO: 'Minor change' }
const MOD_SHOW = ['all', 'mm', 'am', 'clean']

function getMods (req) {
  if (req.session.data.modsSchemaVersion !== MODS_SCHEMA_VERSION || !req.session.data.mods) {
    req.session.data.mods = MODD.startingState()
    req.session.data.modsSchemaVersion = MODS_SCHEMA_VERSION
  }
  return req.session.data.mods
}

function modsLog (state, action) {
  state.history.push({ at: MODD.TODAY, actor: MODD.OFFICER, action })
}

function modsSetFlash (req, flash) { req.session.data.modsFlash = flash }

// Every part of a policy that can be modified, in plan order: the supporting text, the
// introduction, each clause and each lettered item. Keys read "S3.exp", "S3.intro", "S3.2",
// "S3.2a". Built once, on first use, from POLICY_TEXT and POLICY_PARAGRAPHS.
let MOD_PARTS = null
function modParts () {
  if (MOD_PARTS) return MOD_PARTS
  const parts = []
  MODD.POLICY_REFS.forEach(ref => {
    const body = POLICY_TEXT[ref]
    if (!body) return
    const policy = miqFindPolicy(ref)
    const add = (key, label, text) => parts.push({ key, ref, policyTitle: policy ? policy.title : ref, label, name: ref + ' ' + label, text, order: parts.length })
    const paragraphs = POLICY_PARAGRAPHS[ref]
    const supporting = paragraphs && paragraphs[0] && paragraphs[0].explanatoryText
    if (supporting) add(ref + '.exp', 'supporting text', supporting)
    if (body.intro) add(ref + '.intro', 'introduction', body.intro)
    body.clauses.forEach((clause, index) => {
      const number = index + 1
      add(ref + '.' + number, 'clause ' + number, clause.text)
      ;(clause.items || []).forEach((item, itemIndex) => {
        const letter = String.fromCharCode(97 + itemIndex)
        add(ref + '.' + number + letter, 'clause ' + number + '(' + letter + ')', item)
      })
    })
  })
  MOD_PARTS = parts
  return parts
}

function modPart (key) {
  return modParts().find(part => part.key === key) || null
}

// A word-level tracked change: the longest common run of words is kept, everything else is
// deleted or inserted. Each word keeps the space after it. The same algorithm runs in the
// browser for the live preview (modDiff in application.js): change the two together.
function modTokens (text) {
  return (text || '').match(/\S+\s*/g) || []
}

function modDiff (before, after) {
  const a = modTokens(before)
  const b = modTokens(after)
  const word = token => token.trim()
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = word(a[i]) === word(b[j]) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const segments = []
  const push = (kind, text) => {
    const last = segments[segments.length - 1]
    if (last && last.kind === kind) last.text += text
    else segments.push({ kind, text })
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (word(a[i]) === word(b[j])) { push('same', b[j]); i++; j++ } else if (table[i + 1][j] >= table[i][j + 1]) { push('del', a[i]); i++ } else { push('ins', b[j]); j++ }
  }
  while (i < a.length) { push('del', a[i]); i++ }
  while (j < b.length) { push('ins', b[j]); j++ }
  return segments
}

function modChanged (segments) {
  return segments.some(segment => segment.kind !== 'same')
}

function modFor (state, id) {
  return state.modifications.find(item => item.id === id) || null
}

function modForTarget (state, target) {
  return state.modifications.find(item => item.target === target) || null
}

function modSuggestion (state, id) {
  return (state.suggestions || []).find(suggestion => suggestion.id === id) || null
}

// The suggestions about a part, oldest first.
function modSuggestionsFor (state, target) {
  return (state.suggestions || []).filter(suggestion => suggestion.target === target)
}

// A suggestion about a part with no modification yet, which a new modification to that part
// takes its kind (and assignee) from.
function modOpenSuggestion (state, target) {
  return modForTarget(state, target) ? null : (modSuggestionsFor(state, target)[0] || null)
}

// "MM3", "AM1", "Typo 2".
function modRefText (type, number) {
  return type === 'TYPO' ? 'Typo ' + number : type + number
}

// A Policies Map change (MODD.MAP_CHANGES) as a schedule entry. It has no part and no wording,
// so `part`, `mod` and `href` are null and `map` holds the change; `policyRef` is its policy,
// for the schedule's policy filter.
function modMapEntry (change, ref) {
  const assignee = MODD.teamMember(change.assignee)
  const policy = miqFindPolicy(change.policy)
  return {
    ref,
    type: change.type,
    typeName: MOD_TYPE_NAMES[change.type],
    part: null,
    map: change,
    policyRef: change.policy,
    policyTitle: policy ? policy.title : change.policy,
    mod: null,
    suggestion: null,
    status: MOD_STATUS_TEXT[change.status],
    segments: [],
    changed: true,
    reason: change.reason,
    assignee: assignee ? assignee.name : '',
    assigneeId: change.assignee || '',
    openComments: 0,
    href: null
  }
}

// The schedule: every modification, plus each suggested change about a part that hasn't been
// drafted yet (so the team can see what's missing), in plan order, numbered MM1…, AM1… and
// Typo 1… in that order. Numbers are never stored, so adding a modification to an earlier policy
// renumbers the ones after it, as a real schedule is renumbered.
function modsSchedule (state) {
  const order = entry => entry.order !== undefined ? entry.order : (modPart(entry.target) || { order: 999 }).order
  const entries = state.modifications.map(item => ({ mod: item, suggestion: modSuggestionsFor(state, item.target)[0] || null, target: item.target, type: item.type }))
  ;(state.suggestions || []).forEach(suggestion => {
    if (!suggestion.target || !modPart(suggestion.target)) return
    if (entries.some(entry => entry.target === suggestion.target)) return
    entries.push({ mod: null, suggestion, target: suggestion.target, type: suggestion.kind })
  })
  // The Policies Map changes, in the working copy only (a version has no suggestions): each
  // comes straight after its policy's last part.
  if (state.suggestions) {
    MODD.MAP_CHANGES.forEach((change, index) => {
      const last = modParts().filter(part => part.ref === change.policy).pop()
      entries.push({ map: change, type: change.type, order: (last ? last.order : 999) + 0.5 + index / 100 })
    })
  }
  entries.sort((x, y) => order(x) - order(y))
  const counters = { MM: 0, AM: 0, TYPO: 0 }
  return entries.map(entry => {
    counters[entry.type] += 1
    if (entry.map) return modMapEntry(entry.map, modRefText(entry.type, counters[entry.type]))
    const part = modPart(entry.target)
    const before = part ? part.text : ''
    const item = entry.mod
    const segments = item ? modDiff(before, item.after) : [{ kind: 'same', text: before }]
    const assignee = MODD.teamMember(item ? item.assignee : entry.suggestion.assignee)
    return {
      ref: modRefText(entry.type, counters[entry.type]),
      type: entry.type,
      typeName: MOD_TYPE_NAMES[entry.type],
      part,
      mod: item,
      suggestion: entry.suggestion,
      status: item ? MOD_STATUS_TEXT[item.status] : 'Not started',
      segments,
      changed: modChanged(segments),
      reason: item ? item.reason : '',
      assignee: assignee ? assignee.name : '',
      assigneeId: item ? item.assignee : (entry.suggestion.assignee || ''),
      openComments: item ? item.comments.filter(entryComment => !entryComment.resolved).length : 0,
      href: item ? MODS + '/drafts/' + item.id : MODS + '/drafts#suggestion-' + entry.suggestion.id
    }
  })
}

function buildModsSidebar (state, active) {
  const step = (key, text, href) => ({ text, href, active: active === key })
  return [
    {
      items: [
        step('suggestions', 'Capture suggested changes', MODS + '/suggestions'),
        step('drafts', 'Track modifications progress', MODS + '/drafts'),
        step('plan', 'View and publish changes', MODS + '/plan'),
        step('comments', 'View comments', MODS + '/comments'),
        step('schedule', 'Schedule of modifications', MODS + '/schedule')
      ]
    },
    {
      items: [{ text: 'History', href: MODS + '/history', active: active === 'history' }]
    }
  ]
}

function renderMods (req, res, view, active, locals) {
  const state = getMods(req)
  const errors = miqTake(req, 'modsErrors') || {}
  res.render('mods/' + view, Object.assign({
    state,
    officer: MODD.OFFICER,
    kinds: MODD.KINDS,
    errors,
    errorList: Object.keys(errors).map(id => ({ text: errors[id], href: '#' + id })),
    flash: miqTake(req, 'modsFlash'),
    sidebarSections: buildModsSidebar(state, active)
  }, locals))
}

function modsTouch (state, item) {
  item.updatedAt = MODD.TODAY
  item.updatedBy = MODD.OFFICER
  state.lastChange = { at: MODD.TODAY, by: MODD.OFFICER }
}

// The schedule entry for a modification (for its MM/AM number), or null.
function modsEntry (state, item) {
  return modsSchedule(state).find(entry => entry.mod === item) || null
}

// --- Routes ---

router.get(MODS, (req, res) => {
  res.render('mods/index')
})

// Start: reset to the examples.
router.post(MODS + '/reset', (req, res) => {
  getMods(req)
  req.session.data.mods = MODD.startingState()
  delete req.session.data.modsErrors
  delete req.session.data.modsFlash
  res.redirect(MODS + '/suggestions')
})

// 1. Capture suggested changes: notes taken during the hearings (and since), each with its kind,
// who suggested it (whoever is signed in) and, from the manager, the officer it is assigned to.
// The inspector's letter page this replaces redirects here.

router.get(MODS + '/letter', (req, res) => res.redirect(MODS + '/suggestions'))

// Who suggestions are captured as. The manager can assign them.
function modsActingAs (state) {
  const id = MODD.SUGGESTERS.some(suggester => suggester.id === state.actingAs) ? state.actingAs : 'priya-shah'
  const suggester = MODD.SUGGESTERS.find(candidate => candidate.id === id)
  return Object.assign({ roleName: suggester.role, isManager: id === MODD.MANAGER_ID }, MODD.person(id))
}

// A suggestion as the pages show it: its part, who made it, who it's assigned to (the
// modification's assignee once drafted), its status (its part's modification's) and its number in
// the schedule.
function modSuggestionView (state, suggestion, schedule) {
  const part = suggestion.target ? modPart(suggestion.target) : null
  const item = part ? modForTarget(state, part.key) : null
  const by = MODD.person(suggestion.by)
  const assigneeId = item ? item.assignee : suggestion.assignee
  const assignee = assigneeId ? MODD.teamMember(assigneeId) : null
  const entry = part ? (schedule || modsSchedule(state)).find(candidate => candidate.part && candidate.part.key === part.key) : null
  const question = suggestion.questionId ? MIQD.getQuestion(suggestion.questionId) : null
  return Object.assign({}, suggestion, {
    part,
    mod: item,
    entry,
    kindText: (MODD.KINDS.find(kind => kind.value === suggestion.kind) || {}).text,
    byName: by ? by.name : suggestion.by,
    byRole: by ? by.role : '',
    assigneeId: assigneeId || '',
    assigneeName: assignee ? assignee.name : '',
    status: item ? MOD_STATUS_TEXT[item.status] : 'Not started',
    matter: suggestion.matterId ? MIQD.getMatter(suggestion.matterId) : null,
    question,
    questionHref: question ? MIQ + '/responses/' + question.id : null,
    href: item ? MODS + '/drafts/' + item.id : MODS + '/drafts#suggestion-' + suggestion.id
  })
}

// The officers a suggestion can be assigned to: the team, less the manager.
function modsOfficers () {
  return MODD.TEAM.filter(member => member.id !== MODD.MANAGER_ID)
}

router.get(MODS + '/suggestions', (req, res) => {
  const state = getMods(req)
  const schedule = modsSchedule(state)
  renderMods(req, res, 'suggestions', 'suggestions', {
    suggestions: state.suggestions.map(suggestion => modSuggestionView(state, suggestion, schedule)).reverse(),
    actingAs: modsActingAs(state),
    suggesters: MODD.SUGGESTERS.map(suggester => Object.assign({ roleName: suggester.role }, MODD.person(suggester.id))),
    officers: modsOfficers(),
    groups: modTargetGroups(state),
    values: miqTake(req, 'modsValues') || {}
  })
})

// Prototype only: switch who suggestions are captured as.
router.post(MODS + '/suggestions/acting-as', (req, res) => {
  const state = getMods(req)
  if (MODD.SUGGESTERS.some(suggester => suggester.id === req.body._actingAs)) state.actingAs = req.body._actingAs
  res.redirect(MODS + '/suggestions')
})

// A new suggestion. It needs a description and the policy it relates to, so it can be drafted
// straight from Track modifications progress; the kind defaults to an additional modification.
router.post(MODS + '/suggestions', (req, res) => {
  const state = getMods(req)
  const text = miqText(req.body._text)
  const kind = MOD_TYPES.includes(req.body._kind) ? req.body._kind : 'AM'
  const target = modPart(req.body._target) ? req.body._target : null
  const errors = {}
  if (!text) errors.text = 'Describe the suggested change'
  if (!target) errors.target = 'Choose the policy this relates to'
  if (Object.keys(errors).length) {
    req.session.data.modsErrors = errors
    req.session.data.modsValues = { text, kind, target }
    return res.redirect(MODS + '/suggestions#add-suggestion')
  }
  const actor = modsActingAs(state)
  const suggestion = { id: 's' + state.nextSuggestionId, kind, target, by: actor.id, at: MODD.TODAY, assignee: null, text }
  state.nextSuggestionId += 1
  state.suggestions.push(suggestion)
  state.history.push({ at: MODD.TODAY, actor: actor.name, action: 'Captured a suggested change to ' + modPart(target).name })
  modsSetFlash(req, 'Suggested change added')
  res.redirect(MODS + '/suggestions#suggestion-' + suggestion.id)
})

// The manager assigns a suggestion to an officer. Once it has been drafted, that reassigns its
// modification too.
router.post(MODS + '/suggestions/:suggestionId/assign', (req, res) => {
  const state = getMods(req)
  const suggestion = modSuggestion(state, req.params.suggestionId)
  const actor = modsActingAs(state)
  const officer = modsOfficers().find(member => member.id === req.body._assignee)
  if (!suggestion || !actor.isManager) return res.redirect(MODS + '/suggestions')
  suggestion.assignee = officer ? officer.id : null
  const item = suggestion.target ? modForTarget(state, suggestion.target) : null
  if (item && officer) item.assignee = officer.id
  state.history.push({ at: MODD.TODAY, actor: actor.name, action: officer ? 'Assigned a suggested change to ' + officer.name : 'Unassigned a suggested change' })
  modsSetFlash(req, officer ? 'Assigned to ' + officer.name : 'No longer assigned')
  res.redirect(MODS + '/suggestions#suggestion-' + suggestion.id)
})

// 2. Track modifications progress (was Draft modifications): the list, a new one, and the drafting workspace.
// The list: suggested changes not drafted yet, each with a Start drafting button that goes
// straight to its policy, then the drafts.
router.get(MODS + '/drafts', (req, res) => {
  const state = getMods(req)
  const schedule = modsSchedule(state)
  renderMods(req, res, 'drafts', 'drafts', {
    counts: MOD_STATUS_ORDER.map(status => ({ status, count: schedule.filter(entry => entry.status === status).length })),
    drafts: schedule.filter(entry => entry.mod),
    waiting: state.suggestions.map(suggestion => modSuggestionView(state, suggestion, schedule)).filter(suggestion => !suggestion.mod)
  })
})

function modTargetGroups (state) {
  const groups = []
  modParts().forEach(part => {
    let group = groups.find(candidate => candidate.ref === part.ref)
    if (!group) {
      group = { ref: part.ref, title: part.policyTitle, parts: [] }
      groups.push(group)
    }
    const existing = modForTarget(state, part.key)
    group.parts.push({ key: part.key, label: part.label, taken: Boolean(existing) })
  })
  return groups
}

function modFirstFreeTarget (state) {
  const free = modParts().find(part => !modForTarget(state, part.key))
  return (free || modParts()[0]).key
}

// A new modification from scratch. Suggested changes are drafted with Start drafting instead.
router.get(MODS + '/drafts/new', (req, res) => {
  const state = getMods(req)
  renderMods(req, res, 'new', 'drafts', {
    groups: modTargetGroups(state),
    team: MODD.TEAM,
    values: Object.assign({ target: modFirstFreeTarget(state), type: 'AM', assignee: 'priya-shah' }, miqTake(req, 'modsValues') || {})
  })
})

router.post(MODS + '/drafts/new', (req, res) => {
  const state = getMods(req)
  // Nothing is required: a missing choice falls back to the first free part and an additional
  // modification, so the prototype never stops on a blank field.
  let target = modPart(req.body._target) ? req.body._target : null
  if (!target) target = modFirstFreeTarget(state)
  const existing = modForTarget(state, target)
  if (existing) {
    modsSetFlash(req, 'There is already a modification to ' + modPart(target).name + ', so you can work on it here.')
    return res.redirect(MODS + '/drafts/' + existing.id)
  }
  // A suggestion already made about the part gives the modification its kind.
  const suggestion = modOpenSuggestion(state, target)
  const assignee = MODD.teamMember(req.body._assignee) ? req.body._assignee : ((suggestion && suggestion.assignee) || 'priya-shah')
  if (suggestion && !suggestion.assignee) suggestion.assignee = assignee
  const type = MOD_TYPES.includes(req.body._type) ? req.body._type : (suggestion ? suggestion.kind : 'AM')
  const part = modPart(target)
  const created = {
    id: 'm' + state.nextId,
    type,
    target,
    after: part.text,
    reason: '',
    status: 'draft',
    assignee,
    updatedAt: MODD.TODAY,
    updatedBy: MODD.OFFICER,
    comments: []
  }
  state.nextId += 1
  state.modifications.push(created)
  state.lastChange = { at: MODD.TODAY, by: MODD.OFFICER }
  modsLog(state, 'Started ' + MOD_TYPE_NAMES[created.type].toLowerCase() + ' to ' + part.name)
  res.redirect(MODS + '/drafts/' + created.id)
})

// Start drafting straight from the list: makes the modification for a suggestion and opens its
// policy.
router.post(MODS + '/drafts/start', (req, res) => {
  const state = getMods(req)
  const suggestion = modSuggestion(state, req.body._suggestion)
  if (!suggestion || !modPart(suggestion.target)) return res.redirect(MODS + '/drafts')
  const existing = modForTarget(state, suggestion.target)
  if (existing) return res.redirect(MODS + '/drafts/' + existing.id)
  const part = modPart(suggestion.target)
  if (!suggestion.assignee) suggestion.assignee = 'priya-shah'
  const created = {
    id: 'm' + state.nextId,
    type: suggestion.kind,
    target: part.key,
    after: part.text,
    reason: '',
    status: 'draft',
    assignee: suggestion.assignee,
    updatedAt: MODD.TODAY,
    updatedBy: MODD.OFFICER,
    comments: []
  }
  state.nextId += 1
  state.modifications.push(created)
  state.lastChange = { at: MODD.TODAY, by: MODD.OFFICER }
  modsLog(state, 'Started ' + MOD_TYPE_NAMES[created.type].toLowerCase() + ' to ' + part.name)
  res.redirect(MODS + '/drafts/' + created.id + '#after-' + part.key.replace('.', '-'))
})

// Every part of a policy for the workspace's Update wording, by part key: its current wording,
// the wording as modified, the tracked change, and its modification (null if it has none).
// `active` is the modification the page is open on; `after` its unsaved wording, if any.
function modPolicyParts (state, ref, active, after) {
  const byTarget = {}
  modsSchedule(state).forEach(entry => { if (entry.mod) byTarget[entry.mod.target] = entry })
  const parts = {}
  modParts().filter(part => part.ref === ref).forEach(part => {
    const entry = byTarget[part.key] || null
    const wording = entry ? (entry.mod === active ? after : entry.mod.after) : part.text
    parts[part.key] = {
      key: part.key,
      name: part.name,
      before: part.text,
      after: wording,
      segments: modDiff(part.text, wording),
      modId: entry ? entry.mod.id : null,
      active: Boolean(entry) && entry.mod === active,
      change: entry ? { ref: entry.ref, type: entry.type, typeName: entry.typeName, agreed: entry.mod.status === 'agreed' } : null
    }
  })
  return parts
}

// Saves Update wording: `_after` is an object of part key to wording, for every part of the
// policy. A changed part with a modification updates it; a changed part without one starts a
// modification (of the kind a suggestion about that part asked for, otherwise additional).
// Returns what changed.
function modSaveWording (state, ref, wording) {
  const created = []
  const edited = []
  if (!wording || typeof wording !== 'object') return { created, edited }
  modParts().filter(part => part.ref === ref).forEach(part => {
    if (typeof wording[part.key] !== 'string') return
    const text = wording[part.key].replace(/\s+/g, ' ').trim()
    const existing = modForTarget(state, part.key)
    if (existing) {
      if (text !== existing.after) {
        existing.after = text
        modsTouch(state, existing)
        edited.push(existing)
      }
      return
    }
    if (!text || text === part.text) return
    const suggestion = modOpenSuggestion(state, part.key)
    const item = {
      id: 'm' + state.nextId,
      type: suggestion ? suggestion.kind : 'AM',
      target: part.key,
      after: text,
      reason: '',
      status: 'draft',
      assignee: (suggestion && suggestion.assignee) || 'priya-shah',
      updatedAt: MODD.TODAY,
      updatedBy: MODD.OFFICER,
      comments: []
    }
    state.nextId += 1
    state.modifications.push(item)
    state.lastChange = { at: MODD.TODAY, by: MODD.OFFICER }
    modsLog(state, 'Started ' + MOD_TYPE_NAMES[item.type].toLowerCase() + ' to ' + part.name)
    created.push(item)
  })
  return { created, edited }
}

router.get(MODS + '/drafts/:modId', (req, res) => {
  const state = getMods(req)
  const item = modFor(state, req.params.modId)
  if (!item) return res.redirect(MODS + '/drafts')
  const tab = MOD_TABS.some(candidate => candidate.id === req.query._tab) ? req.query._tab : 'suggestion'
  const base = MODS + '/drafts/' + item.id
  const part = modPart(item.target)
  const entry = modsEntry(state, item)
  const values = miqTake(req, 'modsValues') || {}
  const after = values.after !== undefined ? values.after : item.after
  const assignee = MODD.teamMember(item.assignee)
  renderMods(req, res, 'draft', 'drafts', {
    item,
    entry,
    part,
    after,
    reason: values.reason !== undefined ? values.reason : item.reason,
    segments: modDiff(part.text, after),
    // The whole policy for Update wording: every part editable, each with its modification.
    policy: modsPlanPolicies(state.modifications, 'all', true).find(candidate => candidate.ref === part.ref),
    policyParts: modPolicyParts(state, part.ref, item, after),
    policyMods: modsSchedule(state).filter(candidate => candidate.mod && candidate.part.ref === part.ref),
    statusText: MOD_STATUS_TEXT[item.status],
    assigneeName: assignee ? assignee.name : '',
    team: MODD.TEAM,
    suggestions: modSuggestionsFor(state, item.target).map(suggestion => modSuggestionView(state, suggestion)),
    evidence: miqEvidence([part.ref]),
    tab,
    base,
    tabs: MOD_TABS.map(candidate => ({
      text: candidate.id === 'comments' ? 'Comments (' + item.comments.filter(entryComment => !entryComment.resolved).length + ')' : candidate.text,
      href: base + '?_tab=' + candidate.id + '#support',
      active: candidate.id === tab
    }))
  })
})

router.post(MODS + '/drafts/:modId', (req, res) => {
  const state = getMods(req)
  const item = modFor(state, req.params.modId)
  if (!item) return res.redirect(MODS + '/drafts')
  const tab = MOD_TABS.some(candidate => candidate.id === req.body._tab) ? req.body._tab : 'suggestion'
  const back = MODS + '/drafts/' + item.id + '?_tab=' + tab
  const part = modPart(item.target)
  const action = typeof req.body._action === 'string' ? req.body._action : 'save'

  // Removing a modification puts any suggestion about its part back to Not started.
  if (action === 'remove') {
    state.modifications = state.modifications.filter(candidate => candidate !== item)
    state.lastChange = { at: MODD.TODAY, by: MODD.OFFICER }
    modsLog(state, 'Removed the ' + MOD_TYPE_NAMES[item.type].toLowerCase() + ' to ' + part.name)
    modsSetFlash(req, 'The modification to ' + part.name + ' has been removed')
    return res.redirect(MODS + '/drafts')
  }

  // Every action saves what has been typed first: the whole policy's wording, then this
  // modification's own fields.
  const { created, edited: wordingEdited } = modSaveWording(state, part.ref, req.body._after)
  const reason = typeof req.body._reason === 'string' ? req.body._reason.trim() : item.reason
  const type = MOD_TYPES.includes(req.body._type) ? req.body._type : item.type
  const assignee = MODD.teamMember(req.body._assignee) ? req.body._assignee : item.assignee
  const edited = reason !== item.reason || type !== item.type || assignee !== item.assignee
  if (edited) {
    item.reason = reason
    item.type = type
    item.assignee = assignee
    modsTouch(state, item)
  }

  const label = MOD_TYPE_NAMES[item.type].toLowerCase() + ' to ' + part.name
  if (action === 'ready' && item.status === 'draft') {
    item.status = 'review'
    modsTouch(state, item)
    modsLog(state, 'Sent the ' + label + ' for review')
    modsSetFlash(req, 'Sent for review')
  } else if (action === 'agree' && item.status === 'review') {
    item.status = 'agreed'
    modsTouch(state, item)
    modsLog(state, 'Agreed the ' + label)
    modsSetFlash(req, 'The ' + label + ' is agreed')
  } else if (action === 'reopen' && item.status !== 'draft') {
    item.status = 'draft'
    modsTouch(state, item)
    modsLog(state, 'Reopened the ' + label)
  } else if (action === 'comment') {
    const text = miqText(req.body._comment)
    if (!text) return res.redirect(MODS + '/drafts/' + item.id + '?_tab=comments')
    item.comments.unshift({ id: 'c' + Date.now(), author: MODD.OFFICER, at: MODD.TODAY, text, resolved: false, replies: [] })
    modsLog(state, 'Commented on the ' + label)
    return res.redirect(MODS + '/drafts/' + item.id + '?_tab=comments#support')
  } else if (action.startsWith('reply:')) {
    const target = item.comments.find(candidate => candidate.id === action.slice(6))
    const text = miqText(req.body['_reply-' + action.slice(6)])
    if (target && text) {
      target.replies.push({ author: MODD.OFFICER, at: MODD.TODAY, text })
      modsLog(state, 'Replied to a comment on the ' + label)
    }
    return res.redirect(MODS + '/drafts/' + item.id + '?_tab=comments#comment-' + (target ? target.id : ''))
  } else if (action.startsWith('resolve:')) {
    const target = item.comments.find(candidate => candidate.id === action.slice(8))
    if (target) {
      target.resolved = true
      modsLog(state, 'Resolved a comment on the ' + label)
    }
    return res.redirect(MODS + '/drafts/' + item.id + '?_tab=comments#support')
  } else if (action.startsWith('open:')) {
    // Switch to another modification in this policy, having saved.
    const other = modFor(state, action.slice(5))
    return res.redirect(MODS + '/drafts/' + (other ? other.id : item.id))
  } else if (created.length) {
    const schedule = modsSchedule(state)
    modsSetFlash(req, 'Your changes have been saved. Added ' + created.map(added => (schedule.find(entry => entry.mod === added) || {}).ref + ' to ' + modPart(added.target).name).join(' and ') + ' to the schedule.')
  } else if (edited || wordingEdited.length) {
    modsSetFlash(req, 'Your changes have been saved')
  }
  res.redirect(back)
})

// 5. The schedule of modifications, with sticky filters.
router.get(MODS + '/schedule', (req, res) => {
  const state = getMods(req)
  const schedule = modsSchedule(state)
  const data = req.session.data
  const filters = {
    type: MOD_TYPES.includes(data.modType) ? data.modType : '',
    policy: MODD.POLICY_REFS.includes(data.modPolicy) ? data.modPolicy : '',
    status: MOD_STATUS_ORDER.includes(data.modStatus) ? data.modStatus : '',
    // 'none' is "Not assigned".
    assignee: data.modAssignee === 'none' || MODD.teamMember(data.modAssignee) ? data.modAssignee : ''
  }
  const rows = schedule.filter(entry =>
    (!filters.type || entry.type === filters.type) &&
    (!filters.policy || (entry.part ? entry.part.ref : entry.policyRef) === filters.policy) &&
    (!filters.status || entry.status === filters.status) &&
    (!filters.assignee || (filters.assignee === 'none' ? !entry.assigneeId : entry.assigneeId === filters.assignee)))
  renderMods(req, res, 'schedule', 'schedule', {
    rows,
    total: schedule.length,
    filters,
    typeCounts: { MM: schedule.filter(entry => entry.type === 'MM').length, AM: schedule.filter(entry => entry.type === 'AM').length, TYPO: schedule.filter(entry => entry.type === 'TYPO').length },
    team: MODD.TEAM,
    policies: MODD.POLICY_REFS.map(ref => ({ ref, title: (miqFindPolicy(ref) || {}).title || ref })),
    statusOrder: MOD_STATUS_ORDER
  })
})

// The schedule as a table of modifications to publish, laid out like an inspector's report
// appendix (City of London's "Table of Main Modifications"): one table per kind, with chapter,
// paragraph, number, reason and the amended text, deletions struck through and insertions
// underlined. Policies Map changes are rows like the rest, with map extracts. A print-ready
// page; the browser's print saves it as a PDF. Every entry is in it, whatever the schedule's
// filters, so the numbers have no gaps.
function modParagraphRef (part) {
  if (!part) return ''
  const match = part.key.slice(part.ref.length + 1).match(/^(\d+)([a-z]?)$/)
  if (match) return part.ref + ' (' + match[1] + ')' + (match[2] ? ' (' + match[2] + ')' : '')
  return part.key.endsWith('.exp') ? part.ref + ' supporting text' : part.ref
}

// The box around a map change's shapes, as [[south, west], [north, east]], so its Existing and
// Proposed extracts show exactly the same area.
function modMapExtent (shapes) {
  const points = shapes.flatMap(shape => shape.polygon)
  const lngs = points.map(point => point[0])
  const lats = points.map(point => point[1])
  return [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]]
}

router.get(MODS + '/schedule/export', (req, res) => {
  const state = getMods(req)
  const schedule = modsSchedule(state)
  const tables = [
    { type: 'MM', title: 'Main modifications', numberHeading: 'MM number', reasonHeading: 'Main modification reason' },
    { type: 'AM', title: 'Additional modifications', numberHeading: 'AM number', reasonHeading: 'Reason' },
    { type: 'TYPO', title: 'Minor changes', numberHeading: 'Reference', reasonHeading: 'Reason' }
  ].map(table => Object.assign(table, {
    rows: schedule.filter(entry => entry.type === table.type).map(entry => Object.assign({}, entry, {
      chapter: MODD.POLICY_CHAPTERS[entry.part ? entry.part.ref : entry.policyRef] || '',
      paragraph: entry.map ? 'Policies Map' : modParagraphRef(entry.part),
      extent: entry.map ? modMapExtent(entry.map.existing.concat(entry.map.proposed)) : null
    }))
  })).filter(table => table.rows.length)
  res.render('mods/schedule-export', {
    tables,
    hasMapChanges: schedule.some(entry => entry.map),
    exportedOn: MODD.TODAY,
    notAgreed: schedule.filter(entry => entry.status !== 'Agreed').length
  })
})

// The plan's policies with full wording, each part shown with its modification marked, applied
// without marks, or not at all, according to "Show". `modifications` is the working copy's or
// a version's own copy; only the working copy's labels link to the drafts.
function modsPlanPolicies (modifications, show, linked) {
  const schedule = modsSchedule({ modifications })
  const byTarget = {}
  schedule.forEach(entry => { if (entry.mod) byTarget[entry.mod.target] = entry })
  const policies = []
  modParts().forEach(part => {
    let policy = policies.find(candidate => candidate.ref === part.ref)
    if (!policy) {
      policy = { ref: part.ref, title: part.policyTitle, body: POLICY_TEXT[part.ref], parts: {}, counts: { MM: 0, AM: 0 } }
      policies.push(policy)
    }
    const entry = byTarget[part.key]
    const segments = entry ? entry.segments : [{ kind: 'same', text: part.text }]
    const marked = Boolean(entry) && entry.changed && (show === 'all' || show === entry.type.toLowerCase())
    if (entry && entry.changed) policy.counts[entry.type] += 1
    policy.parts[part.key] = {
      segments,
      marked,
      change: entry ? { ref: entry.ref, type: entry.type, typeName: entry.typeName, href: linked ? entry.href : null, agreed: entry.mod.status === 'agreed' } : null
    }
  })
  return policies
}

function modsShow (req) {
  return MOD_SHOW.includes(req.session.data.modShow) ? req.session.data.modShow : 'all'
}

function modVersion (state, id) {
  return state.versions.find(item => item.id === id) || null
}

// 4. View and publish changes: the versions (as in Publish plan versions), then the current version of
// the plan with the latest tracked changes. Publishing isn't built: the button is inert.
router.get(MODS + '/plan', (req, res) => {
  const state = getMods(req)
  const show = modsShow(req)
  renderMods(req, res, 'plan', 'plan', {
    policies: modsPlanPolicies(state.modifications, show, true),
    show,
    versions: state.versions
  })
})

// A logged version: the plan with that version's own modifications, read only.
router.get(MODS + '/versions/:versionId', (req, res, next) => {
  const state = getMods(req)
  const version = modVersion(state, req.params.versionId)
  if (!version) return next()
  const show = modsShow(req)
  renderMods(req, res, 'version', 'plan', {
    version,
    policies: modsPlanPolicies(version.modifications, show, false),
    show
  })
})

// The old step pages now live in View and publish changes and View comments.
router.get(MODS + '/consult', (req, res) => res.redirect(MODS + '/plan'))
router.get(MODS + '/responses', (req, res) => res.redirect(MODS + '/comments'))

// 4. View comments: everyone who responded to the consultation version, then sending the
// comments to the inspector (with a preview first). Viewing a response isn't built.
function modsConsultation (state) {
  const version = state.versions.find(item => item.published && item.closes) || null
  if (!version) return null
  // Main and additional modifications: additional ones aren't consulted on, but people comment.
  const schedule = modsSchedule({ modifications: version.modifications }).filter(entry => entry.type === 'MM' || entry.type === 'AM')
  const respondents = []
  schedule.forEach(entry => {
    (MODD.RESPONSES[entry.part.key] || []).forEach(response => {
      let respondent = respondents.find(candidate => candidate.id === response.consulteeId)
      if (!respondent) {
        const consultee = getCrConsultee(response.consulteeId)
        respondent = { id: response.consulteeId, name: consultee ? consultee.name : response.consulteeId, refs: [] }
        respondents.push(respondent)
      }
      respondent.refs.push(entry.ref)
    })
  })
  respondents.sort((x, y) => x.name.localeCompare(y.name))
  const rows = schedule.map(entry => {
    const responses = MODD.RESPONSES[entry.part.key] || []
    const counts = { Support: 0, Objection: 0, Neutral: 0 }
    responses.forEach(response => { counts[response.type] += 1 })
    return { ref: entry.ref, type: entry.type, part: entry.part, total: responses.length, counts }
  })
  return { version, respondents, rows, total: rows.reduce((sum, row) => sum + row.total, 0) }
}

router.get(MODS + '/comments', (req, res) => {
  const state = getMods(req)
  renderMods(req, res, 'comments', 'comments', {
    consultation: modsConsultation(state),
    inspector: MODD.INSPECTOR
  })
})

router.get(MODS + '/comments/preview', (req, res) => {
  const state = getMods(req)
  const consultation = modsConsultation(state)
  if (!consultation) return res.redirect(MODS + '/comments')
  renderMods(req, res, 'comments-preview', 'comments', {
    consultation,
    inspector: MODD.INSPECTOR,
    programmeOfficer: MODD.PROGRAMME_OFFICER
  })
})

router.post(MODS + '/comments/send', (req, res) => {
  const state = getMods(req)
  if (!modsConsultation(state) || state.sent) return res.redirect(MODS + '/comments')
  state.sent = { at: MODD.TODAY }
  modsLog(state, 'Sent the consultation comments to the inspector')
  modsSetFlash(req, 'The comments have been sent to the inspector')
  res.redirect(MODS + '/comments#send')
})

router.get(MODS + '/history', (req, res) => {
  const state = getMods(req)
  renderMods(req, res, 'history', 'history', {
    entries: state.history.slice().reverse()
  })
})

// --- Vision, objectives and outcomes (Make your plan) ---
//
// The plan's SWOT analysis, vision, priorities, objectives and up to 10 measurable outcomes
// (regulation 11 of the 2026 Regulations), drafted by the team in any order, each in a
// workspace with its sources alongside; the whole thing viewed and published as one draft
// document at any time; then, after adoption, the annual monitoring report against the outcomes,
// sent to MHCLG as data. See CLAUDE.md, "Vision, objectives and outcomes".
//
// Everything is one object, req.session.data.visionOutcomes, read only through getVision and
// built from VD.startingState, so there is no shared seed to deep-clone. Every status, number,
// count and reference list is derived, never stored.

const VOO = '/plan/make/vision'
// 2: the SWOT analysis has images.
// 3: outcomes have a list of indicators, quantitative or qualitative.
// 4: Table 3's standardised metrics; a tenth outcome; indicators link to metrics.
const VOO_SCHEMA_VERSION = 4
const VD = require('./data/vision.js')
const VOO_STAGES = ['drafting', 'blank', 'adopted']
const VOO_COLLECTIONS = { priorities: 'priority', objectives: 'objective', outcomes: 'outcome' }
const VOO_TABS = [
  { id: 'sources', text: 'Sources' },
  { id: 'comments', text: 'Comments' },
  { id: 'activity', text: 'Activity' }
]
const VOO_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function getVision (req) {
  if (req.session.data.visionOutcomesSchemaVersion !== VOO_SCHEMA_VERSION || !req.session.data.visionOutcomes) {
    req.session.data.visionOutcomes = VD.startingState('drafting')
    req.session.data.visionOutcomesSchemaVersion = VOO_SCHEMA_VERSION
  }
  return req.session.data.visionOutcomes
}

function vooTake (req, key) {
  const value = req.session.data[key]
  delete req.session.data[key]
  return value
}

// "9 December 2026" from "2026-12-09".
function vooDate (iso) {
  if (!iso) return ''
  const [year, month, day] = String(iso).split('-').map(Number)
  if (!year || !month || !day) return String(iso)
  return day + ' ' + VOO_MONTHS[month - 1] + ' ' + year
}

function vooAddDays (iso, days) {
  const date = new Date(iso + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// A figure as typed ("1200000", "93.6") shown with thousands separators; anything else as is.
function vooNumber (value) {
  const text = String(value === undefined || value === null ? '' : value).trim()
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text
  const [whole, fraction] = text.split('.')
  return Number(whole).toLocaleString('en-GB') + (fraction ? '.' + fraction : '')
}

function vooParse (value) {
  const text = String(value === undefined || value === null ? '' : value).replace(/,/g, '').trim()
  return /^-?\d+(\.\d+)?$/.test(text) ? parseFloat(text) : NaN
}

function vooWithUnit (value, unit) {
  if (value === '' || value === undefined || value === null) return ''
  return vooNumber(value) + (unit === '%' ? '%' : unit ? ' ' + unit : '')
}

function vooArray (value) {
  if (value === undefined || value === null || value === '') return []
  return (Array.isArray(value) ? value : [value]).filter(Boolean)
}

function vooLog (state, action, item) {
  state.history.push({ at: state.today, by: VD.OFFICER, action, item: item || null })
}

function vooFlash (req, text) { req.session.data.vooFlash = text }

// --- Labels, links and statuses ---

function vooCollection (kind) { return VD.KINDS[kind].collection }

function vooLabel (state, kind, item) {
  if (kind === 'vision') return 'the vision'
  return VD.KINDS[kind].title + ' ' + (state[vooCollection(kind)].indexOf(item) + 1)
}

function vooFullLabel (state, kind, item) {
  if (kind === 'vision') return 'Vision'
  return vooLabel(state, kind, item) + ': ' + (item.title || 'Untitled')
}

function vooHref (kind, item) {
  return kind === 'vision' ? VOO + '/vision' : VOO + '/' + vooCollection(kind) + '/' + item.id
}

function vooItemKey (kind, item) {
  return kind === 'vision' ? 'vision' : kind + ':' + item.id
}

// Every part of the document a history entry or a reference can point at.
function vooAllItems (state) {
  const items = [{ kind: 'vision', item: state.vision }]
  Object.values(VOO_COLLECTIONS).forEach(kind => {
    state[vooCollection(kind)].forEach(item => items.push({ kind, item }))
  })
  return items
}

function vooFindKey (state, key) {
  if (key === 'swot') return { label: 'SWOT analysis', href: VOO + '/swot' }
  if (key && key.startsWith('report:')) {
    const year = VD.REPORTING_YEARS.find(candidate => candidate.id === key.slice(7))
    return year ? { label: year.name + ' monitoring report', href: VOO + '/monitoring/' + year.id } : null
  }
  const found = vooAllItems(state).find(entry => vooItemKey(entry.kind, entry.item) === key)
  return found ? { label: vooFullLabel(state, found.kind, found.item), href: vooHref(found.kind, found.item) } : null
}

function vooItemStatus (item) {
  const empty = !(item.text || '').trim() && !(item.title || '').trim()
  if (empty) return 'Not started'
  return item.status === 'agreed' ? 'Completed' : 'In progress'
}

function vooGroupStatus (items) {
  if (!items.length) return 'Not started'
  return items.every(item => item.status === 'agreed') ? 'Completed' : 'In progress'
}

function vooSwotStatus (swot) {
  if (!swot.points.length) return 'Not started'
  return VD.QUADRANTS.every(quadrant => swot.points.some(point => point.quadrant === quadrant.id)) ? 'Completed' : 'In progress'
}

function vooStatuses (state) {
  return {
    swot: vooSwotStatus(state.swot),
    vision: vooItemStatus(state.vision),
    priorities: vooGroupStatus(state.priorities),
    objectives: vooGroupStatus(state.objectives),
    outcomes: vooGroupStatus(state.outcomes)
  }
}

function buildVooSidebar (state, active) {
  const statuses = vooStatuses(state)
  const children = collection => {
    if (!active || !active.startsWith(collection)) return undefined
    const kind = VOO_COLLECTIONS[collection]
    const items = state[collection].map(item => ({
      text: vooFullLabel(state, kind, item),
      href: vooHref(kind, item),
      active: active === collection + ':' + item.id
    }))
    return items.length ? items : undefined
  }
  const link = (key, text, href, status) => ({ text, href, status, active: active === key, children: VOO_COLLECTIONS[key] ? children(key) : undefined })
  return [
    {
      heading: 'Draft',
      items: [
        link('overview', 'Overview', VOO + '/overview'),
        link('swot', 'SWOT analysis', VOO + '/swot', statuses.swot),
        link('priorities', 'Priorities', VOO + '/priorities', statuses.priorities),
        link('objectives', 'Objectives', VOO + '/objectives', statuses.objectives),
        link('vision', 'Vision', VOO + '/vision', statuses.vision),
        link('outcomes', 'Measurable outcomes (' + state.outcomes.length + ' of ' + VD.MAX_OUTCOMES + ')', VOO + '/outcomes', statuses.outcomes)
      ]
    },
    {
      heading: 'Publish',
      items: [
        link('document', 'View the draft document', VOO + '/document'),
        link('publish', 'Publish or share a version', VOO + '/publish'),
        link('versions', 'Versions', VOO + '/versions')
      ]
    },
    {
      heading: 'Monitor',
      items: [
        link('monitoring', 'Annual monitoring reports', VOO + '/monitoring'),
        link('submit-data', 'Submit monitoring data', VOO + '/monitoring/submit-data'),
        link('maps', 'Spatial monitoring', VOO + '/monitoring/maps')
      ]
    },
    { items: [link('history', 'History', VOO + '/history')] }
  ]
}

function renderVoo (req, res, view, active, locals) {
  const state = getVision(req)
  const errors = vooTake(req, 'vooErrors') || {}
  res.render('vision/' + view, Object.assign({
    state,
    VOO,
    date: vooDate,
    number: vooNumber,
    withUnit: vooWithUnit,
    team: VD.TEAM,
    officer: VD.OFFICER,
    statusText: VD.STATUS_TEXT,
    planTitle: VD.PLAN_TITLE,
    maxOutcomes: VD.MAX_OUTCOMES,
    regulationUrl: VD.REGULATION_URL,
    today: vooDate(state.today),
    adopted: state.stage === 'adopted',
    statuses: vooStatuses(state),
    errors,
    errorList: Object.keys(errors).map(id => ({ text: errors[id], href: '#' + id })),
    flash: vooTake(req, 'vooFlash'),
    sidebarSections: buildVooSidebar(state, active)
  }, locals))
}

// --- Sources ---
//
// Each source is {id, name, section, caveat?, url?, href?, blocks}, where a block is a
// {heading} or a citable {ref, label, text, cite}. "(cite)" is what goes into a draft.

function vooSwotSource (swot) {
  const blocks = []
  VD.QUADRANTS.forEach(quadrant => {
    const points = swot.points.filter(point => point.quadrant === quadrant.id)
    if (!points.length) return
    blocks.push({ heading: quadrant.name })
    points.forEach(point => blocks.push({ ref: point.id, label: point.id, text: point.text, cite: 'SWOT analysis, ' + point.id }))
  })
  return {
    id: 'swot',
    name: 'SWOT analysis',
    section: swot.intro || 'The team’s SWOT analysis, added in this prototype.',
    href: VOO + '/swot',
    hrefText: 'Change the SWOT analysis',
    empty: 'The SWOT analysis is empty.',
    images: swot.images || [],
    blocks
  }
}

function vooVisionSource (vision) {
  const paragraphs = (vision.text || '').split(/\n\s*\n/).map(text => text.trim()).filter(Boolean)
  return {
    id: 'vision',
    name: 'Vision',
    section: 'The vision as drafted now.',
    href: VOO + '/vision',
    hrefText: 'Open the vision',
    empty: 'The vision hasn’t been drafted yet.',
    blocks: paragraphs.map((text, index) => ({ ref: 'paragraph ' + (index + 1), label: 'Paragraph ' + (index + 1), text, cite: 'Vision, paragraph ' + (index + 1) }))
  }
}

function vooListSource (state, kind) {
  const info = VD.KINDS[kind]
  return {
    id: info.collection,
    name: info.titlePlural,
    section: 'From this document, as drafted now.',
    href: VOO + '/' + info.collection,
    hrefText: 'View all ' + info.plural,
    empty: 'There are no ' + info.plural + ' yet.',
    blocks: state[info.collection].map((item, index) => {
      const label = info.title + ' ' + (index + 1) + ': ' + (item.title || 'Untitled')
      return { ref: info.title + ' ' + (index + 1), label, text: item.text, cite: label }
    })
  }
}

const VOO_SOURCE_ORDER = {
  vision: ['swot', 'baseline', 'nppf', 'london-plan', 'scoping-summary', 'plan-content-responses', 'priorities'],
  priority: ['swot', 'vision', 'nppf', 'london-plan', 'baseline', 'scoping-summary', 'plan-content-responses'],
  objective: ['priorities', 'swot', 'vision', 'nppf', 'london-plan', 'baseline', 'plan-content-responses'],
  outcome: ['baseline', 'objectives', 'priorities', 'vision', 'nppf', 'london-plan', 'swot', 'plan-content-responses']
}

// Every source, by id.
function vooAllSources (state) {
  return {
    swot: vooSwotSource(state.swot),
    vision: vooVisionSource(state.vision),
    priorities: vooListSource(state, 'priority'),
    objectives: vooListSource(state, 'objective'),
    nppf: VD.nppfSource(),
    'london-plan': VD.LONDON_PLAN,
    baseline: VD.BASELINE_SOURCE,
    'scoping-summary': VD.SCOPING_SUMMARY,
    'plan-content-responses': VD.PLAN_CONTENT_RESPONSES
  }
}

function vooSources (state, kind) {
  const all = vooAllSources(state)
  return VOO_SOURCE_ORDER[kind].map(id => all[id])
}

// The references written into a text, as "(cite)", that match a block in one of the sources, in
// the order they first appear.
function vooReferencesIn (text, sources) {
  const found = []
  sources.forEach(source => {
    source.blocks.forEach(block => {
      if (!block.cite) return
      const position = (text || '').indexOf('(' + block.cite + ')')
      if (position >= 0) found.push({ position, cite: block.cite, label: block.label, source })
    })
  })
  return found.sort((a, b) => a.position - b.position)
}

// Where a citation appears in the document.
function vooCitedBy (state, cite) {
  return vooAllItems(state)
    .filter(entry => (entry.item.text || '').includes('(' + cite + ')'))
    .map(entry => ({ label: vooFullLabel(state, entry.kind, entry.item), href: vooHref(entry.kind, entry.item) }))
}

// --- Progress towards an outcome ---
//
// Expected progress is a straight line from the baseline in its year to the target in its year.
// At or beyond that line is On track; moved the right way from the baseline is Some progress;
// otherwise Not on track.
function vooProgress (outcome, value, yearEnd) {
  const base = vooParse(outcome.baselineValue)
  const target = vooParse(outcome.targetValue)
  const current = vooParse(value)
  const start = parseInt(outcome.baselineYear, 10)
  const end = parseInt(outcome.targetYear, 10)
  if ([base, target, current].some(Number.isNaN) || base === target) return null
  const share = end > start ? Math.min(Math.max((yearEnd - start) / (end - start), 0), 1) : 1
  const expected = base + (target - base) * share
  const rising = target > base
  const onTrack = rising ? current >= expected : current <= expected
  const moving = rising ? current > base : current < base
  const status = onTrack ? 'On track' : moving ? 'Some progress' : 'Not on track'
  const percent = Math.round(Math.min(Math.max((current - base) / (target - base), 0), 1) * 100)
  return {
    status,
    colour: onTrack ? 'green' : moving ? 'yellow' : 'red',
    percent,
    expected: vooNumber(Math.round(expected * 10) / 10)
  }
}

// --- The document, from the live state or a version's snapshot ---

// An indicator as the pages show it: its baseline and target (figures, or the narrative for a
// qualitative one) and its link, if it reads as one.
function vooIndicatorView (indicator) {
  const quantitative = indicator.kind !== 'qualitative'
  const by = indicator.targetYear ? ' by ' + indicator.targetYear : ''
  return Object.assign({}, indicator, {
    quantitative,
    kindText: quantitative ? 'Quantitative' : 'Qualitative',
    baselineShow: quantitative
      ? (indicator.baselineValue !== '' ? vooWithUnit(indicator.baselineValue, indicator.unit) + (indicator.baselineYear ? ' (' + indicator.baselineYear + ')' : '') : '')
      : indicator.baselineText,
    targetShow: quantitative
      ? (indicator.targetValue !== '' ? vooWithUnit(indicator.targetValue, indicator.unit) + by : '')
      : (indicator.targetText ? indicator.targetText + (indicator.targetYear ? ' (' + indicator.targetYear + ')' : '') : ''),
    href: vooLink(indicator.dataLink),
    metricInfo: VD.getMetric(indicator.metric)
  })
}

function vooDocument (content) {
  const priorities = content.priorities.map((item, index) => Object.assign({ number: index + 1, label: 'Priority ' + (index + 1) }, item))
  const objectives = content.objectives.map((item, index) => Object.assign({ number: index + 1, label: 'Objective ' + (index + 1) }, item, {
    priorityLabels: (item.priorities || []).map(id => priorities.find(p => p.id === id)).filter(Boolean)
  }))
  const outcomes = content.outcomes.map((item, index) => Object.assign({ number: index + 1, label: 'Outcome ' + (index + 1) }, item, {
    indicators: (item.indicators || []).map(vooIndicatorView),
    objectiveLabels: (item.objectives || []).map(id => objectives.find(o => o.id === id)).filter(Boolean),
    policyLinks: (item.policies || []).map(ref => ({ ref, title: POLICY_TITLES[ref] || '' }))
  }))
  const threads = priorities.map(priority => {
    const delivering = objectives.filter(objective => (objective.priorities || []).includes(priority.id))
    return {
      priority,
      objectives: delivering,
      outcomes: outcomes.filter(outcome => (outcome.objectives || []).some(id => delivering.some(objective => objective.id === id)))
    }
  })
  return {
    vision: (content.vision.text || '').split(/\n\s*\n/).map(text => text.trim()).filter(Boolean),
    visionStatus: content.vision.status,
    priorities,
    objectives,
    outcomes,
    threads,
    swot: VD.QUADRANTS.map(quadrant => Object.assign({ points: content.swot.points.filter(point => point.quadrant === quadrant.id) }, quadrant)),
    swotImages: content.swot.images || []
  }
}

// --- Routes: start, overview, SWOT ---

router.get(VOO, (req, res) => {
  res.render('vision/index')
})

router.post(VOO + '/reset', (req, res) => {
  getVision(req)
  const stage = VOO_STAGES.includes(req.body._stage) ? req.body._stage : 'drafting'
  req.session.data.visionOutcomes = VD.startingState(stage)
  delete req.session.data.vooFlash
  delete req.session.data.vooErrors
  res.redirect(VOO + (stage === 'adopted' ? '/monitoring' : '/overview'))
})

router.get(VOO + '/overview', (req, res) => {
  const state = getVision(req)
  const agreed = items => items.filter(item => item.status === 'agreed').length
  const openComments = vooAllItems(state).reduce((total, entry) => total + entry.item.comments.filter(c => !c.resolved).length, 0)
  renderVoo(req, res, 'overview', 'overview', {
    counts: {
      swot: state.swot.points.length,
      priorities: state.priorities.length,
      prioritiesAgreed: agreed(state.priorities),
      objectives: state.objectives.length,
      objectivesAgreed: agreed(state.objectives),
      outcomes: state.outcomes.length,
      outcomesAgreed: agreed(state.outcomes),
      openComments
    },
    latestVersion: state.versions[state.versions.length - 1] || null,
    purposeText: Object.fromEntries(VD.PURPOSES.map(purpose => [purpose.value, purpose.text]))
  })
})

router.get(VOO + '/swot', (req, res) => {
  const state = getVision(req)
  renderVoo(req, res, 'swot', 'swot', {
    quadrants: VD.QUADRANTS.map(quadrant => Object.assign({
      points: state.swot.points.filter(point => point.quadrant === quadrant.id).map(point => Object.assign({
        citedBy: vooCitedBy(state, 'SWOT analysis, ' + point.id)
      }, point))
    }, quadrant)),
    baseliningUrl: VD.BASELINING_URL,
    visionGuidanceUrl: VD.VISION_GUIDANCE_URL,
    imageDraft: vooTake(req, 'vooImageDraft') || {}
  })
})

function vooTouchSwot (state) {
  state.swot.updatedAt = state.today
  state.swot.updatedBy = VD.OFFICER
}

router.post(VOO + '/swot', (req, res) => {
  const state = getVision(req)
  const action = req.body._action || ''
  if (action === 'intro') {
    state.swot.intro = (req.body._intro || '').trim()
    vooTouchSwot(state)
    vooLog(state, 'Updated the note about the SWOT analysis', 'swot')
    vooFlash(req, 'Saved the note about the SWOT analysis')
    return res.redirect(VOO + '/swot')
  }
  const quadrant = VD.QUADRANTS.find(candidate => action === 'add:' + candidate.id)
  if (!quadrant) return res.redirect(VOO + '/swot')
  const text = (req.body['_text-' + quadrant.id] || '').trim()
  if (!text) {
    req.session.data.vooErrors = { ['text-' + quadrant.id]: 'Enter a ' + quadrant.singular }
    return res.redirect(VOO + '/swot#' + quadrant.id)
  }
  const numbers = state.swot.points.filter(point => point.quadrant === quadrant.id).map(point => parseInt(point.id.slice(1), 10) || 0)
  const id = quadrant.letter + (Math.max(0, ...numbers) + 1)
  state.swot.points.push({ id, quadrant: quadrant.id, text })
  vooTouchSwot(state)
  vooLog(state, 'Added ' + quadrant.singular + ' ' + id + ' to the SWOT analysis', 'swot')
  vooFlash(req, 'Added ' + quadrant.singular + ' ' + id)
  res.redirect(VOO + '/swot#' + quadrant.id)
})

// --- SWOT images ---
//
// Images (a photo of the workshop's SWOT, a diagram) go with "About this analysis". The form is
// an ordinary multipart upload, so it works without JavaScript: the kit parses only urlencoded
// and JSON bodies, so vooReadMultipart reads this one itself. The type is read from the file's
// first bytes, with Policy drafting's PD_IMAGE_TYPES and 5MB limit (never SVG), and the file is
// written to the git-ignored .tmp/vision-images/. Only the id is kept in session data.

const VOO_IMAGE_DIR = path.join(process.cwd(), '.tmp', 'vision-images')

function vooReadMultipart (req, limit) {
  return new Promise((resolve, reject) => {
    const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.headers['content-type'] || '')
    if (!match) return resolve(null)
    const boundary = Buffer.from('--' + (match[1] || match[2]))
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size <= limit) chunks.push(chunk)
    })
    req.on('error', reject)
    req.on('end', () => {
      if (size > limit) return resolve({ tooBig: true, fields: {}, files: {} })
      const body = Buffer.concat(chunks)
      const result = { fields: {}, files: {} }
      let start = body.indexOf(boundary)
      while (start >= 0) {
        const next = body.indexOf(boundary, start + boundary.length)
        if (next < 0) break
        const part = body.subarray(start + boundary.length + 2, next - 2)
        const split = part.indexOf('\r\n\r\n')
        if (split >= 0) {
          const headers = part.subarray(0, split).toString('utf8')
          const content = part.subarray(split + 4)
          const name = (/name="([^"]*)"/i.exec(headers) || [])[1]
          const filename = (/filename="([^"]*)"/i.exec(headers) || [])[1]
          if (name && filename !== undefined) result.files[name] = { filename, bytes: content }
          else if (name) result.fields[name] = content.toString('utf8')
        }
        start = next
      }
      resolve(result)
    })
  })
}

router.post(VOO + '/swot/images', async (req, res) => {
  const state = getVision(req)
  if (!state.swot.images) state.swot.images = []
  try {
    const form = await vooReadMultipart(req, PD_IMAGE_LIMIT + 64 * 1024)
    const fields = (form && form.fields) || {}
    const file = form && form.files._image
    const alt = (fields._alt || '').trim()
    const caption = (fields._caption || '').trim()
    const errors = {}
    let ext = null
    if (form && form.tooBig) errors.image = 'The image must be smaller than 5MB'
    else if (!file || !file.bytes.length) errors.image = 'Select an image'
    else {
      ext = Object.keys(PD_IMAGE_TYPES).find(key => file.bytes.length > 12 && PD_IMAGE_TYPES[key].test(file.bytes))
      if (!ext) errors.image = 'The image must be a PNG, JPG, GIF or WebP'
    }
    if (!alt) errors.alt = 'Describe the image'
    if (Object.keys(errors).length) {
      req.session.data.vooErrors = errors
      req.session.data.vooImageDraft = { alt, caption }
      return res.redirect(VOO + '/swot#about')
    }
    const id = require('crypto').randomBytes(8).toString('hex') + '.' + ext
    fs.mkdirSync(VOO_IMAGE_DIR, { recursive: true })
    fs.writeFileSync(path.join(VOO_IMAGE_DIR, id), file.bytes)
    state.swot.images.push({ id, alt, caption, name: file.filename, at: state.today, by: VD.OFFICER })
    vooTouchSwot(state)
    vooLog(state, 'Added an image to the SWOT analysis' + (caption ? ': ' + caption : ''), 'swot')
    vooFlash(req, 'Added the image' + (caption ? ' “' + caption + '”' : ''))
    res.redirect(VOO + '/swot#about')
  } catch (error) {
    console.error('SWOT image upload failed:', error)
    req.session.data.vooErrors = { image: 'The image could not be uploaded. Try again.' }
    res.redirect(VOO + '/swot#about')
  }
})

router.get(VOO + '/swot/images/:vooImage', (req, res) => {
  const id = req.params.vooImage
  if (!PD_IMAGE_ID.test(id) || !fs.existsSync(path.join(VOO_IMAGE_DIR, id))) return res.sendStatus(404)
  res.set('Content-Type', PD_IMAGE_TYPES[id.split('.')[1]].mime)
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Cache-Control', 'private, max-age=31536000, immutable')
  // The folder is .tmp, and sendFile refuses paths through a dot folder unless told otherwise.
  res.sendFile(path.join(VOO_IMAGE_DIR, id), { dotfiles: 'allow' })
})

router.post(VOO + '/swot/images/:vooImage/remove', (req, res) => {
  const state = getVision(req)
  const image = (state.swot.images || []).find(candidate => candidate.id === req.params.vooImage)
  if (image) {
    // The file stays on disk: a published version may still show it.
    state.swot.images = state.swot.images.filter(candidate => candidate !== image)
    vooTouchSwot(state)
    vooLog(state, 'Removed an image from the SWOT analysis' + (image.caption ? ': ' + image.caption : ''), 'swot')
    vooFlash(req, 'Removed the image')
  }
  res.redirect(VOO + '/swot#about')
})

function vooSwotPoint (state, id) {
  return state.swot.points.find(point => point.id === id) || null
}

router.get(VOO + '/swot/:swotPoint', (req, res) => {
  const state = getVision(req)
  const point = vooSwotPoint(state, req.params.swotPoint)
  if (!point) return res.redirect(VOO + '/swot')
  renderVoo(req, res, 'swot-point', 'swot', {
    point,
    quadrant: VD.QUADRANTS.find(candidate => candidate.id === point.quadrant),
    citedBy: vooCitedBy(state, 'SWOT analysis, ' + point.id)
  })
})

router.post(VOO + '/swot/:swotPoint', (req, res) => {
  const state = getVision(req)
  const point = vooSwotPoint(state, req.params.swotPoint)
  if (!point) return res.redirect(VOO + '/swot')
  const quadrant = VD.QUADRANTS.find(candidate => candidate.id === point.quadrant)
  if (req.body._action === 'remove') {
    state.swot.points = state.swot.points.filter(candidate => candidate !== point)
    vooTouchSwot(state)
    vooLog(state, 'Removed ' + quadrant.singular + ' ' + point.id + ' from the SWOT analysis', 'swot')
    vooFlash(req, 'Removed ' + quadrant.singular + ' ' + point.id)
    return res.redirect(VOO + '/swot#' + quadrant.id)
  }
  const text = (req.body._text || '').trim()
  if (!text) {
    req.session.data.vooErrors = { text: 'Enter the ' + quadrant.singular }
    return res.redirect(VOO + '/swot/' + point.id)
  }
  if (text !== point.text) {
    point.text = text
    vooTouchSwot(state)
    vooLog(state, 'Changed ' + quadrant.singular + ' ' + point.id + ' in the SWOT analysis', 'swot')
  }
  vooFlash(req, 'Saved ' + quadrant.singular + ' ' + point.id)
  res.redirect(VOO + '/swot#' + quadrant.id)
})

// --- Routes: the drafting workspace (vision, priorities, objectives, outcomes) ---

function vooWorkspace (req, res, kind, item) {
  const state = getVision(req)
  const sources = vooSources(state, kind)
  const source = sources.find(candidate => candidate.id === req.query._source) || sources[0]
  const tab = VOO_TABS.some(candidate => candidate.id === req.query._tab) ? req.query._tab : 'sources'
  const href = vooHref(kind, item)
  const key = vooItemKey(kind, item)
  const query = (tabId, sourceId) => href + '?_tab=' + tabId + (sourceId ? '&_source=' + sourceId : '')
  const strategic = POLICIES.filter(policy => /^S\d/.test(policy.ref)).map(policy => policy.ref)
  const policyRefs = strategic.concat((item.policies || []).filter(ref => !strategic.includes(ref)))
    .concat(POLICIES.filter(policy => !/^S\d/.test(policy.ref)).map(policy => policy.ref).filter(ref => !strategic.includes(ref) && !(item.policies || []).includes(ref)))
  renderVoo(req, res, 'workspace', kind === 'vision' ? 'vision' : vooCollection(kind) + ':' + item.id, {
    kind,
    info: VD.KINDS[kind] || { title: 'Vision', name: 'vision' },
    item,
    key,
    label: kind === 'vision' ? 'Vision' : vooLabel(state, kind, item),
    href,
    sources,
    source,
    tab,
    tabs: VOO_TABS.map(candidate => ({
      text: candidate.id === 'comments' ? 'Comments (' + item.comments.filter(c => !c.resolved).length + ')' : candidate.text,
      href: query(candidate.id, source.id),
      active: candidate.id === tab
    })),
    references: vooReferencesIn(item.text, sources).map(reference => Object.assign({ href: query('sources', reference.source.id) + '#ref-' + reference.source.id + '-' + reference.label.replace(/[^A-Za-z0-9]+/g, '-') }, reference)),
    activity: state.history.filter(entry => entry.item === key).reverse(),
    prompts: VD.VISION_PROMPTS,
    baseliningUrl: VD.BASELINING_URL,
    visionGuidanceUrl: VD.VISION_GUIDANCE_URL,
    priorityOptions: state.priorities.map((priority, index) => ({ value: priority.id, text: 'Priority ' + (index + 1) + ': ' + (priority.title || 'Untitled'), checked: (item.priorities || []).includes(priority.id) })),
    objectiveOptions: state.objectives.map((objective, index) => ({ value: objective.id, text: 'Objective ' + (index + 1) + ': ' + (objective.title || 'Untitled'), checked: (item.objectives || []).includes(objective.id) })),
    policyOptions: policyRefs.map(ref => ({ value: ref, text: ref + ': ' + (POLICY_TITLES[ref] || ''), checked: (item.policies || []).includes(ref) })),
    deliveredBy: kind === 'priority'
      ? state.objectives.filter(objective => (objective.priorities || []).includes(item.id)).map(objective => ({ label: vooFullLabel(state, 'objective', objective), href: vooHref('objective', objective) }))
      : kind === 'objective'
        ? state.outcomes.filter(outcome => (outcome.objectives || []).includes(item.id)).map(outcome => ({ label: vooFullLabel(state, 'outcome', outcome), href: vooHref('outcome', outcome) }))
        : [],
    assignee: VD.teamMember(item.assignee),
    indicators: (item.indicators || []).map(vooIndicatorView),
    metrics: VD.METRICS.filter(metric => metric.applies)
  })
}

// Every field of an indicator, quantitative or qualitative (VD.blankIndicator).
const VOO_INDICATOR_FIELDS = ['name', 'metric', 'unit', 'baselineValue', 'baselineYear', 'baselineSource', 'targetValue', 'targetYear', 'assessment', 'baselineText', 'targetText', 'dataSource', 'dataLink']

// The link to where an indicator's evidence comes from, as typed: "www.…" is read as https://, and
// anything that isn't an http(s) address with a dotted host is null (g3ReadUrl).
function vooLink (text) {
  return text ? g3ReadUrl(text) : null
}

function vooReadWorkspace (state, kind, item, body, errors) {
  const snapshot = () => JSON.stringify([item.title, item.text, item.priorities, item.objectives, item.policies, item.indicators])
  const before = snapshot()
  if (kind !== 'vision') item.title = (body._title || '').trim()
  item.text = String(body._text || '').replace(/\r\n/g, '\n').replace(/\s+$/, '')
  if (kind === 'objective') {
    item.priorities = vooArray(body._priorities).filter(id => state.priorities.some(priority => priority.id === id))
  }
  if (kind === 'outcome') {
    ;(item.indicators || []).forEach(indicator => {
      VOO_INDICATOR_FIELDS.forEach(field => {
        const name = '_ind-' + indicator.id + '-' + field
        if (name in body) indicator[field] = String(body[name] || '').replace(/\r\n/g, '\n').trim()
      })
      if (('_ind-' + indicator.id + '-direction') in body) indicator.direction = body['_ind-' + indicator.id + '-direction'] === 'decrease' ? 'decrease' : 'increase'
      if (indicator.metric && !VD.getMetric(indicator.metric)) indicator.metric = ''
      if (indicator.dataLink && !vooLink(indicator.dataLink)) errors['ind-' + indicator.id + '-dataLink'] = 'Enter a link that starts with https://, like https://www.planning.data.gov.uk'
    })
    item.objectives = vooArray(body._objectives).filter(id => state.objectives.some(objective => objective.id === id))
    item.policies = vooArray(body._policies).filter(ref => POLICY_TITLES[ref])
  }
  if (VD.teamMember(body._assignee)) item.assignee = body._assignee
  return before !== snapshot()
}

function vooSaveWorkspace (req, res, kind, item) {
  const state = getVision(req)
  const body = req.body
  const action = String(body._action || 'save')
  const key = vooItemKey(kind, item)
  const href = vooHref(kind, item)
  const back = (tab, anchor) => {
    const sourceId = body._viewSource || body._source || ''
    const source = /^[a-z-]+$/.test(sourceId) ? '&_source=' + sourceId : ''
    return href + '?_tab=' + (tab || (VOO_TABS.some(candidate => candidate.id === body._tab) ? body._tab : 'sources')) + source + (anchor ? '#' + anchor : '')
  }

  if (action === 'remove' && kind !== 'vision') {
    const label = vooFullLabel(state, kind, item)
    const collection = vooCollection(kind)
    state[collection] = state[collection].filter(candidate => candidate !== item)
    if (kind === 'priority') state.objectives.forEach(objective => { objective.priorities = (objective.priorities || []).filter(id => id !== item.id) })
    if (kind === 'objective') state.outcomes.forEach(outcome => { outcome.objectives = (outcome.objectives || []).filter(id => id !== item.id) })
    vooLog(state, 'Removed ' + label)
    vooFlash(req, 'Removed ' + label)
    return res.redirect(VOO + '/' + collection)
  }

  const errors = {}
  const changed = vooReadWorkspace(state, kind, item, body, errors)
  const label = vooLabel(state, kind, item)
  const Label = label.charAt(0).toUpperCase() + label.slice(1)
  let reopened = false
  if (changed) {
    item.updatedAt = state.today
    item.updatedBy = VD.OFFICER
    if (item.status === 'agreed' && action !== 'agree') { item.status = 'draft'; reopened = true }
    vooLog(state, 'Edited ' + label + (reopened ? ', which reopened it as a draft' : ''), key)
  }

  // An outcome's indicators: add one of either kind, or remove one.
  if (kind === 'outcome' && action.startsWith('add-indicator:')) {
    const indicator = VD.blankIndicator(item.id + '-' + (state.nextId++), action.slice(14))
    item.indicators.push(indicator)
    if (item.status === 'agreed') item.status = 'draft'
    if (Object.keys(errors).length) req.session.data.vooErrors = errors
    vooLog(state, 'Added a ' + indicator.kind + ' indicator to ' + label, key)
    vooFlash(req, 'Added a ' + indicator.kind + ' indicator. Fill it in below, then save.')
    return res.redirect(back(null, 'indicator-' + indicator.id))
  }
  if (kind === 'outcome' && action.startsWith('remove-indicator:')) {
    const indicator = item.indicators.find(candidate => candidate.id === action.slice(17))
    if (indicator) {
      item.indicators = item.indicators.filter(candidate => candidate !== indicator)
      if (item.status === 'agreed') item.status = 'draft'
      delete errors['ind-' + indicator.id + '-dataLink']
      vooLog(state, 'Removed the indicator “' + (indicator.name || 'untitled') + '” from ' + label, key)
      vooFlash(req, 'Removed the indicator' + (indicator.name ? ' “' + indicator.name + '”' : ''))
    }
    if (Object.keys(errors).length) req.session.data.vooErrors = errors
    return res.redirect(back(null, 'indicators'))
  }

  // A link that isn't a web address stops anything but saving, so it can be corrected.
  if (Object.keys(errors).length) {
    req.session.data.vooErrors = errors
    return res.redirect(back(null, Object.keys(errors)[0]))
  }

  if (action === 'review' || action === 'agree' || action === 'reopen') {
    item.status = { review: 'review', agree: 'agreed', reopen: 'draft' }[action]
    const verb = { review: 'Sent ' + label + ' for review', agree: 'Agreed ' + label, reopen: 'Reopened ' + label }[action]
    vooLog(state, verb, key)
    vooFlash(req, verb)
    return res.redirect(back())
  }

  if (action === 'comment') {
    const text = (body._comment || '').trim()
    if (!text) {
      req.session.data.vooErrors = { comment: 'Enter a comment' }
      return res.redirect(back('comments', 'comment'))
    }
    item.comments.unshift({ id: 'c' + (state.nextId++), author: VD.OFFICER, at: state.today, text, resolved: false, replies: [] })
    vooLog(state, 'Commented on ' + label, key)
    vooFlash(req, 'Posted your comment')
    return res.redirect(back('comments'))
  }

  if (action.startsWith('reply:') || action.startsWith('resolve:')) {
    const [verb, id] = action.split(':')
    const thread = item.comments.find(candidate => candidate.id === id)
    if (!thread) return res.redirect(back('comments'))
    if (verb === 'resolve') {
      thread.resolved = true
      vooLog(state, 'Resolved a comment on ' + label, key)
      vooFlash(req, 'Resolved the comment from ' + thread.author)
      return res.redirect(back('comments'))
    }
    const text = (body['_reply-' + id] || '').trim()
    if (!text) {
      req.session.data.vooErrors = { ['reply-' + id]: 'Enter a reply' }
      return res.redirect(back('comments', 'reply-' + id))
    }
    thread.replies.push({ author: VD.OFFICER, at: state.today, text })
    vooLog(state, 'Replied to a comment on ' + label, key)
    vooFlash(req, 'Posted your reply')
    return res.redirect(back('comments', 'comment-' + id))
  }

  // Without JavaScript, a source's "Insert reference" button submits the form, and the reference
  // goes at the end of the text. With it, initInsertText puts it at the cursor instead.
  if (action.startsWith('insert:')) {
    const cite = action.slice(7).trim()
    if (cite) {
      item.text = (item.text ? item.text.replace(/\s+$/, '') + ' ' : '') + '(' + cite + ')'
      item.updatedAt = state.today
      item.updatedBy = VD.OFFICER
      if (item.status === 'agreed') { item.status = 'draft'; reopened = true }
      vooLog(state, 'Added a reference to ' + cite + ' in ' + label, key)
      vooFlash(req, 'Added the reference (' + cite + ') to the end of the text')
    }
    return res.redirect(back('sources'))
  }

  // An outcome's quantitative indicator takes a baseline figure from the baseline data: the one
  // chosen in the sources pane (_baselineFor), or the first, or a new one if it has none.
  if (action.startsWith('baseline:') && kind === 'outcome') {
    const row = VD.baselineRow(action.slice(9))
    if (row) {
      const quantitative = item.indicators.filter(candidate => candidate.kind === 'quantitative')
      let indicator = quantitative.find(candidate => candidate.id === body._baselineFor) || quantitative[0]
      if (!indicator) {
        indicator = VD.blankIndicator(item.id + '-' + (state.nextId++), 'quantitative')
        item.indicators.push(indicator)
      }
      indicator.baselineValue = row.value.replace(/,/g, '')
      indicator.baselineYear = row.year
      indicator.baselineSource = 'Baseline data, ' + row.ref
      if (!indicator.unit) indicator.unit = row.unit
      if (!indicator.name) indicator.name = row.label
      if (!indicator.dataSource) indicator.dataSource = row.source
      item.updatedAt = state.today
      item.updatedBy = VD.OFFICER
      if (item.status === 'agreed') item.status = 'draft'
      vooLog(state, 'Set the baseline of “' + indicator.name + '” in ' + label + ' from ' + row.ref, key)
      vooFlash(req, 'Used ' + row.ref + ' as the baseline for “' + indicator.name + '”')
      return res.redirect(back('sources', 'indicator-' + indicator.id))
    }
    return res.redirect(back('sources'))
  }

  // Choosing another source saves the typing too, but only says so if something changed.
  if (!changed && body._viewSource && body._viewSource !== body._source) return res.redirect(back('sources'))
  vooFlash(req, reopened ? 'Saved. ' + Label + ' was agreed, so it is a draft again.' : changed ? 'Saved ' + label : 'No changes to save')
  res.redirect(back())
}

// A source on its own page, for "View in new window" in the workspace's sources pane. Read-only:
// inserting a reference happens in the workspace. `_for` keeps the picker to the sources of the
// part being drafted (vision, priority, objective or outcome).
// The picker on that page submits ?_source=; send it to the source's own address.
router.get(VOO + '/sources', (req, res) => {
  const query = VOO_SOURCE_ORDER[req.query._for] ? '?_for=' + req.query._for : ''
  res.redirect(VOO + '/sources/' + encodeURIComponent(String(req.query._source || 'swot')) + query)
})

router.get(VOO + '/sources/:vooSource', (req, res) => {
  const state = getVision(req)
  const all = vooAllSources(state)
  const source = all[req.params.vooSource]
  if (!source) return res.redirect(VOO + '/overview')
  const kind = VOO_SOURCE_ORDER[req.query._for] ? req.query._for : null
  res.render('vision/source', {
    VOO,
    planTitle: VD.PLAN_TITLE,
    source,
    kind,
    sources: kind ? vooSources(state, kind) : Object.values(all)
  })
})

router.get(VOO + '/vision', (req, res) => vooWorkspace(req, res, 'vision', getVision(req).vision))
router.post(VOO + '/vision', (req, res) => vooSaveWorkspace(req, res, 'vision', getVision(req).vision))

Object.entries(VOO_COLLECTIONS).forEach(([collection, kind]) => {
  const info = VD.KINDS[kind]
  const find = req => getVision(req)[collection].find(item => item.id === req.params.vooItem) || null

  router.get(VOO + '/' + collection, (req, res) => {
    const state = getVision(req)
    const document = vooDocument(state)
    renderVoo(req, res, 'list', collection, {
      kind,
      info,
      collection,
      items: document[collection].map(entry => Object.assign({}, entry, {
        href: VOO + '/' + collection + '/' + entry.id,
        assignee: VD.teamMember(entry.assignee),
        openComments: entry.comments.filter(c => !c.resolved).length,
        deliveredBy: kind === 'priority' ? document.objectives.filter(objective => (objective.priorities || []).includes(entry.id)) : []
      })),
      full: kind === 'outcome' && state.outcomes.length >= VD.MAX_OUTCOMES
    })
  })

  router.post(VOO + '/' + collection + '/new', (req, res) => {
    const state = getVision(req)
    if (kind === 'outcome' && state.outcomes.length >= VD.MAX_OUTCOMES) {
      vooFlash(req, null)
      return res.redirect(VOO + '/outcomes')
    }
    const item = {
      id: kind.charAt(0) + 'n' + (state.nextId++),
      title: '',
      text: '',
      status: 'draft',
      assignee: 'priya-shah',
      updatedAt: state.today,
      updatedBy: VD.OFFICER,
      comments: []
    }
    if (kind === 'objective') item.priorities = []
    if (kind === 'outcome') Object.assign(item, { objectives: [], policies: [], indicators: [VD.blankIndicator(item.id + '-1', 'quantitative')] })
    state[collection].push(item)
    vooLog(state, 'Started ' + vooLabel(state, kind, item), vooItemKey(kind, item))
    res.redirect(VOO + '/' + collection + '/' + item.id)
  })

  router.post(VOO + '/' + collection + '/move', (req, res) => {
    const state = getVision(req)
    const [direction, id] = String(req.body._action || '').split(':')
    const list = state[collection]
    const index = list.findIndex(item => item.id === id)
    const swap = direction === 'up' ? index - 1 : index + 1
    if (index >= 0 && swap >= 0 && swap < list.length) {
      ;[list[index], list[swap]] = [list[swap], list[index]]
      vooLog(state, 'Moved ' + (list[swap].title || 'an untitled ' + info.name) + ' ' + direction + ', to ' + info.title + ' ' + (swap + 1))
      vooFlash(req, 'Moved ' + (list[swap].title || 'the ' + info.name) + ' to ' + info.title + ' ' + (swap + 1))
    }
    res.redirect(VOO + '/' + collection + '#' + id)
  })

  router.get(VOO + '/' + collection + '/:vooItem', (req, res) => {
    const item = find(req)
    if (!item) return res.redirect(VOO + '/' + collection)
    vooWorkspace(req, res, kind, item)
  })

  router.post(VOO + '/' + collection + '/:vooItem', (req, res) => {
    const item = find(req)
    if (!item) return res.redirect(VOO + '/' + collection)
    vooSaveWorkspace(req, res, kind, item)
  })
})

// --- Routes: the document, publishing and versions ---

function vooPurpose (value) {
  return VD.PURPOSES.find(purpose => purpose.value === value) || null
}

router.get(VOO + '/document', (req, res) => {
  const state = getVision(req)
  const parts = vooAllItems(state)
  renderVoo(req, res, 'document', 'document', {
    doc: vooDocument(state),
    notAgreed: parts.filter(entry => entry.item.status !== 'agreed' && vooItemStatus(entry.item) !== 'Not started').length
  })
})

router.get(VOO + '/publish', (req, res) => {
  const state = getVision(req)
  renderVoo(req, res, 'publish', 'publish', {
    purposes: VD.PURPOSES,
    notAgreed: vooAllItems(state).filter(entry => entry.item.status !== 'agreed').map(entry => vooFullLabel(state, entry.kind, entry.item))
  })
})

router.post(VOO + '/publish', (req, res) => {
  const state = getVision(req)
  const purpose = vooPurpose(req.body._purpose)
  if (!purpose) {
    req.session.data.vooErrors = { purpose: 'Select what this version is for' }
    return res.redirect(VOO + '/publish')
  }
  const version = {
    id: 'v' + (state.nextId++),
    purpose: purpose.value,
    title: (req.body._title || '').trim() || purpose.text + ': ' + vooDate(state.today),
    at: state.today,
    closes: purpose.minDays ? vooAddDays(state.today, purpose.minDays) : null,
    by: VD.OFFICER,
    note: (req.body._note || '').trim(),
    snapshot: VD.snapshot(state)
  }
  state.versions.push(version)
  const verb = purpose.value === 'internal' ? 'Shared' : 'Published'
  vooLog(state, verb + ' a version: ' + version.title)
  vooFlash(req, verb + ' ' + version.title)
  res.redirect(VOO + '/versions/' + version.id)
})

router.get(VOO + '/versions', (req, res) => {
  const state = getVision(req)
  renderVoo(req, res, 'versions', 'versions', {
    versions: state.versions.slice().reverse().map(version => Object.assign({ purposeText: (vooPurpose(version.purpose) || {}).text }, version))
  })
})

router.get(VOO + '/versions/:vooVersion', (req, res) => {
  const state = getVision(req)
  const version = state.versions.find(candidate => candidate.id === req.params.vooVersion)
  if (!version) return res.redirect(VOO + '/versions')
  renderVoo(req, res, 'version', 'versions', {
    version,
    purpose: vooPurpose(version.purpose),
    doc: vooDocument(version.snapshot)
  })
})

router.get(VOO + '/history', (req, res) => {
  const state = getVision(req)
  renderVoo(req, res, 'history', 'history', {
    entries: state.history.slice().reverse().map(entry => Object.assign({ link: vooFindKey(state, entry.item) }, entry))
  })
})

// --- Routes: annual monitoring reports ---
//
// Only once the plan is adopted (the "after adoption" start). A report is made from the template
// (VD.REPORT_SECTIONS) and the plan's measurable outcomes, with the figures planning data already
// knows filled in, then checked and sent to MHCLG as data.

function vooReport (state, id) {
  return state.reports.find(report => report.id === id) || null
}

function vooYear (id) {
  return VD.REPORTING_YEARS.find(year => year.id === id) || null
}

function vooYearEnd (year) {
  return parseInt(year.to.slice(0, 4), 10)
}

function vooSectionStatus (section, data) {
  if (!data) return 'Not started'
  if (data.done) return 'Completed'
  if (section.kind === 'text') return (data.text || '').trim() ? 'In progress' : 'Not started'
  return Object.values(data.values).some(entry => String(entry.value).trim() || entry.commentary) ? 'In progress' : 'Not started'
}

function vooReportStatus (report) {
  if (!report) return 'Not started'
  return report.status === 'submitted' ? 'Submitted' : 'In progress'
}

// Each outcome in a report, with a row for each of its indicators: this year's figure and its
// progress (or, for a qualitative indicator, the rating and narrative given), last year's, and
// whether it went the right way. Indicators are numbered within their outcome: M4.2.
const VOO_RATING_COLOURS = { 'On track': 'green', 'Some progress': 'yellow', 'Not on track': 'red', 'Too early to say': 'grey' }

function vooOutcomeRows (state, report, year) {
  const previous = state.reports
    .filter(candidate => candidate.status === 'submitted' && candidate.id < report.id)
    .sort((a, b) => a.id < b.id ? 1 : -1)[0]
  return state.outcomes.map((outcome, index) => ({
    outcome,
    ref: 'M' + (index + 1),
    label: 'Outcome ' + (index + 1),
    indicators: (outcome.indicators || []).map((indicator, indicatorIndex) => {
      const view = vooIndicatorView(indicator)
      const entry = report.sections.outcomes.values[indicator.id] || { value: '', rating: '', commentary: '' }
      const last = previous && previous.sections.outcomes.values[indicator.id]
      let progress = null
      let trend = null
      if (view.quantitative) {
        progress = vooProgress(indicator, entry.value, vooYearEnd(year))
        const now = vooParse(entry.value)
        const before = last ? vooParse(last.value) : NaN
        if (!Number.isNaN(now) && !Number.isNaN(before)) {
          const better = indicator.direction === 'decrease' ? now < before : now > before
          trend = now === before ? 'No change' : better ? 'Improved' : 'Worse'
        }
      } else if (entry.rating) {
        progress = { status: entry.rating, colour: VOO_RATING_COLOURS[entry.rating] || 'grey', percent: null }
      }
      return {
        indicator: view,
        ref: 'M' + (index + 1) + '.' + (indicatorIndex + 1),
        entry,
        progress,
        previous: last ? (view.quantitative ? last.value : last.rating) : '',
        previousYear: previous ? vooYear(previous.id).name : '',
        trend
      }
    })
  }))
}

// The standardised metrics in a report: only those that apply to the plan, unless `all`. Each
// has its entry, a progress-like rating for a qualitative one, and the outcome indicators that
// are related to it.
function vooMetricRows (report, options) {
  const state = options && options.state
  return VD.METRICS.filter(metric => metric.applies || (options && options.all)).map(metric => {
    const entry = report.sections.metrics.values[metric.code] || { value: '', rating: '', commentary: '' }
    const related = state ? state.outcomes.flatMap((outcome, index) => (outcome.indicators || [])
      .filter(indicator => indicator.metric === metric.code)
      .map(indicator => ({ outcome, label: 'Outcome ' + (index + 1), indicator }))) : []
    return Object.assign({
      entry,
      quantitative: metric.kind === 'quantitative',
      progress: metric.kind === 'qualitative' && entry.rating ? { status: entry.rating, colour: VOO_RATING_COLOURS[entry.rating] || 'grey' } : null,
      related
    }, metric)
  })
}

// The rows sent to MHCLG. The format is illustrative: there is no published data standard yet.
function vooReportData (state, report, year) {
  const rows = []
  vooOutcomeRows(state, report, year).forEach(outcomeRow => outcomeRow.indicators.forEach(row => rows.push({
    type: 'local-outcome',
    kind: row.indicator.kind,
    ref: row.ref,
    indicator: row.indicator.name,
    unit: row.indicator.quantitative ? row.indicator.unit : '',
    value: row.indicator.quantitative ? row.entry.value : '',
    baseline: row.indicator.quantitative ? row.indicator.baselineValue : row.indicator.baselineText,
    baselineYear: row.indicator.baselineYear,
    target: row.indicator.quantitative ? row.indicator.targetValue : row.indicator.targetText,
    targetYear: row.indicator.targetYear,
    status: row.progress ? row.progress.status : '',
    narrative: row.indicator.quantitative ? '' : row.entry.commentary
  })))
  vooMetricRows(report).forEach(metric => rows.push({
    type: 'national-metric',
    kind: metric.kind,
    ref: metric.code,
    indicator: metric.name,
    unit: metric.unit,
    value: metric.quantitative ? metric.entry.value : '',
    baseline: '',
    baselineYear: '',
    target: '',
    targetYear: '',
    status: metric.quantitative ? '' : metric.entry.rating,
    narrative: metric.quantitative ? '' : metric.entry.commentary
  }))
  return rows
}

// --- "View detail" in the annual monitoring report ---
//
// Charts and tables behind each outcome, after Southampton's Authority Monitoring Report 2024/25.
// Bar charts are drawn as inline SVG from the geometry worked out here (vooBarChart), so the
// template only places what it's given; every chart also has its figures in a table. Shares
// (density bands, how people travel) are stacked bars built from plain HTML. History before the
// monitoring years is VD.DETAIL; the monitoring years are read from the reports, so a figure
// changed in the report or in Submit monitoring data changes its chart too.

const VOO_STACK_COLOURS = ['#1d70b8', '#f47738', '#00703c', '#912b88']
const VOO_DENSITY_COLOURS = ['#9ecae1', '#6baed6', '#3182bd', '#08519c', '#08306b']

// A round step for about four gridlines up to `value`: 1, 2 or 5 times a power of ten.
function vooNiceStep (value) {
  if (!(value > 0)) return 1
  const raw = value / 4
  const power = Math.pow(10, Math.floor(Math.log10(raw)))
  return [1, 2, 5, 10].map(step => step * power).find(candidate => candidate >= raw)
}

function vooCompact (value) {
  if (Math.abs(value) >= 1000000) return vooNumber(Math.round(value / 100000) / 10) + 'm'
  if (Math.abs(value) >= 10000) return vooNumber(Math.round(value / 1000)) + 'k'
  return vooNumber(Math.round(value * 10) / 10)
}

// A single-series bar chart: bars rounded at the top and anchored to the baseline, a recessive
// grid, an optional dashed reference line (a target, or what's needed each year) and a value
// label on the last bar only.
function vooBarChart (spec) {
  const width = 640
  const height = 260
  const left = 56
  const right = 16
  const top = 28
  const bottom = 40
  const plotW = width - left - right
  const plotH = height - top - bottom
  const values = spec.bars.map(bar => bar.value).concat(spec.reference ? [spec.reference.value] : [])
  const step = vooNiceStep(Math.max(...values, 0) * 1.08)
  const max = step * Math.ceil(Math.max(...values, 0) * 1.08 / step)
  const baseline = top + plotH
  const y = value => baseline - (value / max) * plotH
  const slot = plotW / spec.bars.length
  const barW = Math.min(44, slot * 0.62)
  const short = spec.bars.length > 7
  const bars = spec.bars.map((bar, index) => {
    const x = left + slot * index + (slot - barW) / 2
    const h = Math.max(0, baseline - y(bar.value))
    const r = Math.min(4, h / 2, barW / 2)
    const yTop = baseline - h
    const path = h <= 0 ? '' : 'M' + x + ',' + baseline + ' V' + (yTop + r) + ' Q' + x + ',' + yTop + ' ' + (x + r) + ',' + yTop +
      ' H' + (x + barW - r) + ' Q' + (x + barW) + ',' + yTop + ' ' + (x + barW) + ',' + (yTop + r) + ' V' + baseline + ' Z'
    return Object.assign({}, bar, {
      path,
      hitX: left + slot * index,
      hitW: slot,
      cx: x + barW / 2,
      labelY: yTop - 6,
      axisLabel: short ? String(bar.label).replace(/^20(\d\d\/)/, '$1') : bar.label,
      valueText: vooWithUnit(Math.round(bar.value * 10) / 10, spec.unit),
      last: index === spec.bars.length - 1
    })
  })
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, index) => ({ y: y(step * index), label: vooCompact(step * index) }))
  return Object.assign({}, spec, {
    kind: 'bars',
    width,
    height,
    left,
    right: width - right,
    baseline,
    bars,
    ticks,
    reference: spec.reference ? Object.assign({ y: y(spec.reference.value) }, spec.reference) : null,
    tableHead: ['Year', 'Value'],
    tableRows: bars.map(bar => [bar.label, bar.valueText])
  })
}

function vooStacked (spec) {
  return Object.assign({ kind: 'stacked' }, spec, {
    tableHead: ['Year'].concat(spec.categories),
    tableRows: spec.rows.map(row => [row.label].concat(row.values.map(value => value + '%'))),
    rows: spec.rows.map(row => ({
      label: row.label,
      segments: row.values.map((value, index) => ({ name: spec.categories[index], value, colour: spec.colours[index] })).filter(segment => segment.value > 0)
    }))
  })
}

// The reports up to and including this one, oldest first.
function vooReportsTo (state, report) {
  return state.reports.filter(candidate => candidate.id <= report.id).sort((a, b) => a.id < b.id ? -1 : 1)
}

function vooYearName (id) {
  const year = vooYear(id)
  return year ? year.name : id
}

function vooOutcomeDetail (state, report, outcomeRow) {
  const blocks = []
  const reports = vooReportsTo(state, report)
  const outcomeValue = (candidate, id) => vooParse((candidate.sections.outcomes.values[id] || {}).value)
  const metricValue = (candidate, code) => vooParse((candidate.sections.metrics.values[code] || {}).value)
  const upTo = rows => rows.filter(row => !vooYear(row[0]) || row[0] <= report.id)
  const outcomeId = outcomeRow.outcome.id

  // Outcome-specific charts and tables, after the Southampton report.
  if (outcomeId === 'm2') {
    const bars = VD.DETAIL.homesByYear.map(([label, value]) => ({ label, value }))
    reports.forEach(candidate => {
      const value = metricValue(candidate, 'HOU1')
      if (!Number.isNaN(value)) bars.push({ label: vooYearName(candidate.id), value })
    })
    blocks.push(vooBarChart({ id: outcomeId + '-annual', title: 'New homes completed each year (net)', unit: 'homes', bars, reference: { value: 114, label: 'Needed each year: 114' }, source: 'Completions recorded from planning applications. Before 2028/29 from the City Corporation’s monitoring.' }))
    blocks.push({
      kind: 'table',
      title: 'Homes completed on large and small sites (net)',
      head: ['Year', 'Large sites (10 or more homes)', 'Small sites', 'Total'],
      numeric: true,
      rows: upTo(VD.DETAIL.homesBySiteSize).map(([label, large, small]) => [vooYearName(label), vooNumber(large), vooNumber(small), vooNumber(large + small)])
    })
    const density = Object.keys(VD.DETAIL.density).filter(id => id <= report.id)
    if (density.length) {
      blocks.push(vooStacked({
        id: outcomeId + '-density',
        title: 'Density of new homes on schemes of 5 or more homes (%)',
        categories: VD.DETAIL.densityBands,
        colours: VOO_DENSITY_COLOURS,
        rows: density.map(id => ({ label: vooYearName(id), values: VD.DETAIL.density[id] })),
        note: 'Dwellings per hectare (dph). Purpose-built student accommodation is left out.'
      }))
    }
  }
  if (outcomeId === 'm3') {
    blocks.push({
      kind: 'table',
      title: 'Affordable homes completed, by tenure',
      head: ['Year'].concat(VD.DETAIL.affordableTenures, ['Total']),
      numeric: true,
      rows: upTo(VD.DETAIL.affordable).map(([label, ...values]) => [vooYearName(label)].concat(values.map(vooNumber), [vooNumber(values.reduce((a, b) => a + b, 0))]))
    })
  }
  if (outcomeId === 'm1') {
    const bars = VD.DETAIL.officeByYear.map(([label, value]) => ({ label, value }))
    let cumulative = VD.DETAIL.officeByYear.reduce((total, [, value]) => total + value, 0)
    reports.forEach(candidate => {
      const value = outcomeValue(candidate, 'm1-1')
      if (Number.isNaN(value)) return
      bars.push({ label: vooYearName(candidate.id), value: value - cumulative })
      cumulative = value
    })
    blocks.push(vooBarChart({ id: outcomeId + '-annual', title: 'Office floorspace completed each year (net)', unit: 'sq m', bars, reference: { value: 80000, label: 'Needed each year: 80,000' }, source: 'Worked out from the cumulative figure reported each year.' }))
    const floorspace = VD.DETAIL.floorspace[report.id]
    if (floorspace) {
      blocks.push({
        kind: 'table',
        title: 'Floorspace completed in ' + vooYearName(report.id) + ', by type (sq m, net)',
        head: ['Type', 'Completed', 'Annual target'],
        numeric: true,
        rows: VD.DETAIL.floorspaceTypes.map(([type, target], index) => [type, vooNumber(floorspace[index]), target ? vooNumber(target) : 'No target'])
      })
    }
  }
  if (outcomeId === 'm5') {
    blocks.push(vooStacked({
      id: outcomeId + '-modes',
      title: 'How people travel into the City in the morning peak (%)',
      categories: VD.DETAIL.modes,
      colours: VOO_STACK_COLOURS,
      rows: upTo(VD.DETAIL.modalSplit).map(([label, ...values]) => ({ label: vooYearName(label), values })),
      note: 'City Streets survey, with Transport for London data.'
    }))
  }

  // Every indicator: its progress so far, or the assessments so far.
  outcomeRow.indicators.forEach(ind => {
    const indicator = ind.indicator
    if (indicator.quantitative) {
      const bars = []
      const base = vooParse(indicator.baselineValue)
      if (!Number.isNaN(base)) bars.push({ label: 'Baseline ' + indicator.baselineYear, value: base })
      reports.forEach(candidate => {
        const value = outcomeValue(candidate, indicator.id)
        if (!Number.isNaN(value)) bars.push({ label: vooYearName(candidate.id), value })
      })
      const target = vooParse(indicator.targetValue)
      if (bars.length > 1) {
        blocks.push(vooBarChart({
          id: indicator.id + '-progress',
          title: ind.ref + ': ' + indicator.name,
          unit: indicator.unit,
          bars,
          reference: Number.isNaN(target) ? null : { value: target, label: 'Target ' + indicator.targetYear + ': ' + vooWithUnit(target, indicator.unit) }
        }))
      }
    } else {
      const history = reports.map(candidate => Object.assign({ year: vooYearName(candidate.id) }, candidate.sections.outcomes.values[indicator.id] || {}))
        .filter(entry => entry.rating || entry.commentary)
      if (history.length) {
        blocks.push({
          kind: 'history',
          title: ind.ref + ': ' + indicator.name,
          entries: history.map(entry => Object.assign({ colour: VOO_RATING_COLOURS[entry.rating] || 'grey' }, entry))
        })
      }
    }
  })
  return blocks
}

function renderReport (req, res, view, report, year, locals) {
  const state = getVision(req)
  const outcomeRows = vooOutcomeRows(state, report, year)
  renderVoo(req, res, 'monitoring/' + view, 'monitoring', Object.assign({
    report,
    year,
    sections: VD.REPORT_SECTIONS.map(section => Object.assign({ status: vooSectionStatus(section, report.sections[section.id]), href: VOO + '/monitoring/' + report.id + '/' + section.id }, section)),
    outcomeRows,
    details: view === 'document' ? outcomeRows.map(row => vooOutcomeDetail(state, report, row)) : [],
    metricRows: vooMetricRows(report, { state: getVision(req) }),
    metricsSourceUrl: VD.METRICS_SOURCE_URL,
    submitted: report.status === 'submitted',
    lpaCode: VD.LPA_CODE,
    organisation: VD.ORGANISATION,
    monitoringLawUrl: VD.MONITORING_LAW_URL,
    ratings: VD.RATINGS
  }, locals))
}

router.get(VOO + '/monitoring', (req, res) => {
  const state = getVision(req)
  renderVoo(req, res, 'monitoring/index', 'monitoring', {
    adoptedOn: vooDate(VD.ADOPTED_ON),
    years: VD.REPORTING_YEARS.slice().reverse().map(year => {
      const report = vooReport(state, year.id)
      return Object.assign({ report, status: vooReportStatus(report), due: vooDate(year.due), period: vooDate(year.from) + ' to ' + vooDate(year.to) }, year)
    }),
    agreedOutcomes: state.outcomes.filter(outcome => outcome.status === 'agreed').length,
    monitoringLawUrl: VD.MONITORING_LAW_URL
  })
})

// --- Submit monitoring data: the data return, after the timetable tool ---
//
// One table per monitoring year, like Create timetable's milestones table: the standardised
// metrics (VD.METRICS, Table 3 of the plan-making reforms consultation) and the plan's
// measurable outcomes and their indicators, each row with Add or Change to its own page. It edits
// the same figures as that year's annual monitoring report (report.sections.outcomes / .metrics),
// so the two never disagree. Export works as Create timetable's does: a zip of a data CSV and a metadata
// CSV, and a link that opens Check and Provide. The format is illustrative.
//
//   /monitoring/submit-data                       the latest year
//   /monitoring/submit-data/:vooDataYear          the table
//   /monitoring/submit-data/:vooDataYear/rows/:vooRow   one row: metric-<code>, indicator-<id>
//   /monitoring/submit-data/:vooDataYear/export.zip

const VOO_DATA = VOO + '/monitoring/submit-data'

function vooDataFor (req, res) {
  const state = getVision(req)
  const year = vooYear(req.params.vooDataYear)
  if (!year) {
    res.redirect(VOO_DATA)
    return null
  }
  const report = vooReport(state, year.id)
  return { state, year, report, base: VOO_DATA + '/' + year.id, locked: !!(report && report.status === 'submitted') }
}

function vooDataReference (year, code) {
  return VD.LPA_CODE + '-' + year.id + '-' + code
}

// Every row of the table, in order: standardised metrics by category, then each outcome's
// indicators. `entry` is the stored figure or assessment.
function vooDataRows (state, report, year) {
  const rows = []
  vooMetricRows(report, { state, all: true }).forEach(metric => {
    rows.push({
      group: 'metrics',
      key: 'metric-' + metric.code,
      code: metric.code,
      category: metric.category,
      name: metric.name,
      unit: metric.unit,
      quantitative: metric.quantitative,
      applies: metric.applies,
      entry: metric.entry,
      related: metric.related.map(link => link.label + ': ' + (link.indicator.name || 'untitled indicator')),
      reference: vooDataReference(year, metric.code)
    })
  })
  vooOutcomeRows(state, report, year).forEach(outcomeRow => {
    outcomeRow.indicators.forEach((ind, index) => {
      rows.push({
        group: 'outcomes',
        outcome: outcomeRow,
        first: index === 0,
        key: 'indicator-' + ind.indicator.id,
        code: ind.ref,
        name: ind.indicator.name || 'Untitled indicator',
        unit: ind.indicator.unit,
        quantitative: ind.indicator.quantitative,
        applies: true,
        entry: ind.entry,
        progress: ind.progress,
        indicator: ind.indicator,
        previous: ind.previous,
        previousYear: ind.previousYear,
        related: ind.indicator.metricInfo ? [ind.indicator.metricInfo.code + ': ' + ind.indicator.metricInfo.name] : [],
        reference: vooDataReference(year, ind.ref)
      })
    })
  })
  rows.forEach(row => {
    row.done = row.quantitative ? String(row.entry.value || '') !== '' : !!row.entry.rating
  })
  return rows
}

router.get(VOO_DATA, (req, res) => {
  const years = VD.REPORTING_YEARS
  res.redirect(VOO_DATA + '/' + years[years.length - 1].id)
})

router.get(VOO_DATA + '/:vooDataYear', (req, res) => {
  const found = vooDataFor(req, res)
  if (!found) return
  const { state, year, report } = found
  const rows = report ? vooDataRows(state, report, year) : []
  const counted = rows.filter(row => row.applies)
  renderVoo(req, res, 'monitoring/data', 'submit-data', {
    year,
    report,
    base: found.base,
    locked: found.locked,
    years: VD.REPORTING_YEARS.map(candidate => ({ text: candidate.name, href: VOO_DATA + '/' + candidate.id, active: candidate.id === year.id })),
    metricRows: rows.filter(row => row.group === 'metrics'),
    outcomeRows: rows.filter(row => row.group === 'outcomes'),
    entered: counted.filter(row => row.done).length,
    total: counted.length,
    metricsSourceUrl: VD.METRICS_SOURCE_URL,
    checkAndProvideUrl: PMD.TIMETABLE_CHECK_AND_PROVIDE_URL,
    period: vooDate(year.from) + ' to ' + vooDate(year.to)
  })
})

function vooDataRowFor (req, res) {
  const found = vooDataFor(req, res)
  if (!found) return null
  if (!found.report || found.locked) {
    res.redirect(found.base)
    return null
  }
  const row = vooDataRows(found.state, found.report, found.year).find(candidate => candidate.key === req.params.vooRow && candidate.applies)
  if (!row) {
    res.redirect(found.base)
    return null
  }
  return Object.assign({ row }, found)
}

router.get(VOO_DATA + '/:vooDataYear/rows/:vooRow', (req, res) => {
  const found = vooDataRowFor(req, res)
  if (!found) return
  renderVoo(req, res, 'monitoring/data-row', 'submit-data', {
    year: found.year,
    base: found.base,
    row: found.row,
    ratings: VD.RATINGS,
    typed: vooTake(req, 'vooDataTyped') || null
  })
})

router.post(VOO_DATA + '/:vooDataYear/rows/:vooRow', (req, res) => {
  const found = vooDataRowFor(req, res)
  if (!found) return
  const { state, report, year, row, base } = found
  const values = row.group === 'metrics' ? report.sections.metrics.values : report.sections.outcomes.values
  const id = row.group === 'metrics' ? row.code : row.indicator.id
  const entry = values[id] || (values[id] = { value: '', rating: '', fromData: false, commentary: '' })
  const errors = {}
  const value = String(req.body._value || '').replace(/,/g, '').trim()
  if (row.quantitative && value && Number.isNaN(vooParse(value))) errors.value = 'Enter a number, like 1200 or 93.6'
  if (Object.keys(errors).length) {
    req.session.data.vooErrors = errors
    req.session.data.vooDataTyped = { value: req.body._value, notes: req.body._notes }
    return res.redirect(base + '/rows/' + row.key)
  }
  if (row.quantitative) {
    if (value !== entry.value) entry.fromData = false
    entry.value = value
  } else {
    entry.rating = VD.RATINGS.includes(req.body._rating) ? req.body._rating : ''
    entry.commentary = String(req.body._commentary || '').replace(/\r\n/g, '\n').trim()
  }
  entry.notes = String(req.body._notes || '').trim()
  entry.entryDate = state.today
  vooLog(state, 'Entered ' + year.name + ' monitoring data for ' + row.code + ', ' + row.name.charAt(0).toLowerCase() + row.name.slice(1), 'report:' + year.id)
  vooFlash(req, 'Saved ' + row.code)
  res.redirect(base + '#' + row.key)
})

router.get(VOO_DATA + '/:vooDataYear/export.zip', (req, res) => {
  const found = vooDataFor(req, res)
  if (!found) return
  const { state, report, year } = found
  if (!report) return res.redirect(found.base)
  const rows = vooDataRows(state, report, year).filter(row => row.applies)
  const type = { metrics: 'standardised-metric', outcomes: 'measurable-outcome' }
  const dataCsv = pmCsv(
    ['reference', 'organisation', 'plan', 'period-start-date', 'period-end-date', 'metric-type', 'metric-code',
      'metric', 'kind', 'unit', 'value', 'assessment', 'narrative', 'related', 'notes', 'entry-date'],
    rows.map(row => [row.reference, VD.LPA_CODE, VD.PLAN_TITLE, year.from, year.to, type[row.group], row.code,
      row.name, row.quantitative ? 'quantitative' : 'qualitative', row.unit || '', row.quantitative ? (row.entry.value || '') : '',
      row.quantitative ? '' : (row.entry.rating || ''), row.quantitative ? '' : (row.entry.commentary || ''),
      row.related.join('; '), row.entry.notes || '', row.entry.entryDate || ''])
  )
  const metadataCsv = pmCsv(
    ['reference', 'organisation', 'name', 'dataset', 'plan', 'period-start-date', 'period-end-date', 'entry-date'],
    [[VD.LPA_CODE + '-' + year.id, VD.LPA_CODE, VD.ORGANISATION + ' monitoring data ' + year.name, 'local-plan-monitoring', VD.PLAN_TITLE, year.from, year.to, state.today]]
  )
  res.set('Content-Type', 'application/zip')
  res.set('Content-Disposition', 'attachment; filename="monitoring-data-' + VD.LPA_CODE + '-' + year.id + '.zip"')
  res.send(pmZip([
    { name: 'monitoring-data.csv', content: dataCsv },
    { name: 'monitoring-metadata.csv', content: metadataCsv }
  ]))
})

// --- Spatial monitoring ---
//
// Example spatial data for 2029/30 (app/data/vision-maps.js, all illustrative) on the shared GIS
// map: each example layer names its own data address (data-dlp-gis-url), and the City's real
// Identified Residential Areas come through the usual catalogue route. Tables under the map
// give the same data.

const VM = require('./data/vision-maps.js')

router.get(VOO + '/monitoring/maps', (req, res) => {
  const residential = GIS.getCatalogueLayer(VM.REAL_RESIDENTIAL_LAYER)
  const homes = VM.HOUSING.reduce((total, row) => total + row[1], 0)
  const onAllocations = VM.HOUSING.filter(row => row[4]).reduce((total, row) => total + row[1], 0)
  const floorspace = VM.EMPLOYMENT.reduce((total, row) => total + row[1], 0)
  const floorspaceOnAllocations = VM.EMPLOYMENT.filter(row => row[4]).reduce((total, row) => total + row[1], 0)
  renderVoo(req, res, 'monitoring/maps', 'maps', {
    layers: VM.LAYERS.map(layer => ({ id: 'voo-' + layer.id, name: layer.name, description: layer.description, url: VOO + '/monitoring/maps/layers/' + layer.id, illustrative: true }))
      .concat(residential ? [{ id: residential.id, name: residential.name + ' (City Plan 2040)', description: 'The City’s real layer, from its COMPASS map.', url: null, real: true, dataUrl: residential.url }] : []),
    // "Map data" shows one layer's table at a time, chosen in a GET form (_layer, not stored).
    tableLayer: ['allocations', 'housing', 'employment', 'density', 'prior-approvals', 'flood', 'residential'].includes(req.query._layer) ? req.query._layer : 'housing',
    allocations: VM.ALLOCATIONS.map(site => ({ ref: site.ref, name: site.name, use: site.use, capacity: site.capacity })),
    selected: ['voo-allocations', 'voo-housing', 'voo-employment'],
    densityBands: VM.DENSITY_BANDS,
    housing: VM.HOUSING.map(([site, units, , , allocation, dph, flood]) => ({ site, units, allocation: VM.allocationName(allocation), allocated: !!allocation, dph, band: VM.densityBand(dph).name, flood })),
    employment: VM.EMPLOYMENT.map(([site, area, , , allocation, use, flood]) => ({ site, area, allocation: VM.allocationName(allocation), use, flood })),
    priorApprovals: VM.PRIOR_APPROVALS.map(([address, units, , , status, decided]) => ({ address, units, status, decided })),
    densityAreas: VM.DENSITY_AREAS.map(([area, dph]) => ({ area, dph, band: VM.densityBand(dph).name })),
    floodAreas: VM.FLOOD_AREAS.map(([name, type]) => ({ name, type })),
    totals: {
      homes,
      onAllocations,
      onAllocationsShare: Math.round(onAllocations / homes * 100),
      floorspace,
      floorspaceOnAllocations,
      floorspaceShare: Math.round(floorspaceOnAllocations / floorspace * 100),
      inFlood: VM.HOUSING.filter(row => row[6]).length + VM.EMPLOYMENT.filter(row => row[6]).length
    }
  })
})

router.get(VOO + '/monitoring/maps/layers/:vooMapLayer', (req, res) => {
  const data = VM.getLayerGeoJSON(req.params.vooMapLayer)
  if (!data) return res.sendStatus(404)
  res.json(data)
})

router.post(VOO + '/monitoring/new', (req, res) => {
  const state = getVision(req)
  const year = vooYear(req.body._year)
  if (!year || state.stage !== 'adopted') return res.redirect(VOO + '/monitoring')
  if (!vooReport(state, year.id)) {
    const report = VD.newReport(year, state.outcomes)
    report.createdAt = state.today
    report.createdBy = VD.OFFICER
    state.reports.push(report)
    vooLog(state, 'Started the ' + year.name + ' annual monitoring report from the template', 'report:' + year.id)
    vooFlash(req, 'Started the ' + year.name + ' ' + (req.body._then === 'data' ? 'monitoring data' : 'report') + ' from the template. Figures already in planning data have been filled in.')
  }
  res.redirect(VOO + '/monitoring/' + (req.body._then === 'data' ? 'submit-data/' : '') + year.id)
})

function vooReportFor (req, res) {
  const state = getVision(req)
  const report = vooReport(state, req.params.vooReport)
  const year = report && vooYear(report.id)
  if (!report || !year) {
    res.redirect(VOO + '/monitoring')
    return null
  }
  return { state, report, year }
}

router.get(VOO + '/monitoring/:vooReport', (req, res) => {
  const found = vooReportFor(req, res)
  if (!found) return
  renderReport(req, res, 'report', found.report, found.year, {})
})

router.get(VOO + '/monitoring/:vooReport/check', (req, res) => {
  const found = vooReportFor(req, res)
  if (!found) return
  renderReport(req, res, 'check', found.report, found.year, {
    data: vooReportData(found.state, found.report, found.year)
  })
})

router.post(VOO + '/monitoring/:vooReport/submit', (req, res) => {
  const found = vooReportFor(req, res)
  if (!found) return
  const { state, report, year } = found
  if (report.status === 'submitted') return res.redirect(VOO + '/monitoring/' + report.id + '/submitted')
  const errors = {}
  VD.REPORT_SECTIONS.forEach(section => {
    if (!report.sections[section.id].done) errors['section-' + section.id] = 'Complete ' + section.title.charAt(0).toLowerCase() + section.title.slice(1) + ' before you submit'
  })
  vooReportData(state, report, year).forEach(row => {
    const name = row.ref + ', ' + (row.indicator || 'untitled indicator').charAt(0).toLowerCase() + (row.indicator || 'untitled indicator').slice(1)
    if (row.kind === 'qualitative' && !row.status) errors['value-' + row.ref] = 'Give an assessment for ' + name
    if (row.kind !== 'qualitative' && Number.isNaN(vooParse(row.value))) errors['value-' + row.ref] = 'Enter a figure for ' + name
  })
  if (Object.keys(errors).length) {
    req.session.data.vooErrors = errors
    return res.redirect(VOO + '/monitoring/' + report.id + '/check')
  }
  Object.assign(report, {
    status: 'submitted',
    submittedAt: state.today,
    submittedBy: VD.OFFICER,
    reference: 'AMR-' + VD.LPA_CODE + '-' + vooYearEnd(year) + '-' + (4400 + state.nextId++)
  })
  vooLog(state, 'Submitted the ' + year.name + ' annual monitoring report to MHCLG', 'report:' + year.id)
  res.redirect(VOO + '/monitoring/' + report.id + '/submitted')
})

router.get(VOO + '/monitoring/:vooReport/submitted', (req, res) => {
  const found = vooReportFor(req, res)
  if (!found) return
  if (found.report.status !== 'submitted') return res.redirect(VOO + '/monitoring/' + found.report.id + '/check')
  renderReport(req, res, 'submitted', found.report, found.year, {})
})

router.get(VOO + '/monitoring/:vooReport/report', (req, res) => {
  const found = vooReportFor(req, res)
  if (!found) return
  renderReport(req, res, 'document', found.report, found.year, {})
})

router.get(VOO + '/monitoring/:vooReport/data.csv', (req, res) => {
  const found = vooReportFor(req, res)
  if (!found) return
  const { state, report, year } = found
  const quote = value => {
    const text = String(value === undefined || value === null ? '' : value)
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }
  const header = ['lpa_code', 'plan', 'period_start', 'period_end', 'type', 'indicator_kind', 'reference', 'indicator', 'unit', 'value', 'baseline', 'baseline_year', 'target', 'target_year', 'status', 'narrative']
  const lines = [header.join(',')].concat(vooReportData(state, report, year).map(row => [
    VD.LPA_CODE, VD.PLAN_TITLE, year.from, year.to, row.type, row.kind, row.ref, row.indicator, row.unit,
    String(row.value).replace(/,/g, ''), row.baseline, row.baselineYear, row.target, row.targetYear, row.status, row.narrative
  ].map(quote).join(',')))
  res.set('Content-Type', 'text/csv; charset=utf-8')
  res.set('Content-Disposition', 'attachment; filename="monitoring-' + VD.LPA_CODE + '-' + year.id + '.csv"')
  res.send(lines.join('\n') + '\n')
})

function vooSectionFor (req, res) {
  const found = vooReportFor(req, res)
  if (!found) return null
  const section = VD.REPORT_SECTIONS.find(candidate => candidate.id === req.params.vooSection)
  if (!section) {
    res.redirect(VOO + '/monitoring/' + found.report.id)
    return null
  }
  return Object.assign({ section }, found)
}

router.get(VOO + '/monitoring/:vooReport/:vooSection', (req, res) => {
  const found = vooSectionFor(req, res)
  if (!found) return
  const index = VD.REPORT_SECTIONS.indexOf(found.section)
  renderReport(req, res, 'section', found.report, found.year, {
    section: found.section,
    data: found.report.sections[found.section.id],
    next: VD.REPORT_SECTIONS[index + 1] || null
  })
})

router.post(VOO + '/monitoring/:vooReport/:vooSection', (req, res) => {
  const found = vooSectionFor(req, res)
  if (!found) return
  const { state, report, year, section } = found
  const base = VOO + '/monitoring/' + report.id
  if (report.status === 'submitted') return res.redirect(base + '/report')
  const data = report.sections[section.id]
  const errors = {}
  if (section.kind === 'text') {
    data.text = String(req.body._text || '').replace(/\r\n/g, '\n').trim()
  } else {
    // Every indicator (or metric) gets an entry, including one added to an outcome since the
    // report was started. A qualitative indicator has a rating and a narrative, not a figure.
    const qualitative = {}
    if (section.kind === 'outcomes') {
      state.outcomes.forEach(outcome => (outcome.indicators || []).forEach(indicator => {
        if (!data.values[indicator.id]) data.values[indicator.id] = { value: '', rating: '', fromData: false, commentary: '' }
        if (indicator.kind === 'qualitative') qualitative[indicator.id] = true
      }))
    }
    if (section.kind === 'metrics') {
      VD.METRICS.filter(metric => metric.applies && metric.kind === 'qualitative').forEach(metric => { qualitative[metric.code] = true })
    }
    Object.keys(data.values).forEach(id => {
      const entry = data.values[id]
      entry.commentary = String(req.body['_commentary-' + id] || '').replace(/\r\n/g, '\n').trim()
      if (qualitative[id]) {
        entry.rating = VD.RATINGS.includes(req.body['_rating-' + id]) ? req.body['_rating-' + id] : ''
        return
      }
      const value = String(req.body['_value-' + id] || '').replace(/,/g, '').trim()
      if (value !== entry.value) entry.fromData = false
      entry.value = value
      if (value && Number.isNaN(vooParse(value))) errors['value-' + id] = 'Enter a number, like 1200 or 93.6'
    })
    data.qualitative = qualitative
  }
  const done = req.body._done === 'yes'
  if (done) {
    if (section.kind === 'text' && !data.text && !section.optional) errors.text = 'Enter some text, or say this section isn’t complete'
    if (section.kind === 'text' && /\[[^\]]+\]/.test(data.text)) errors.text = 'Replace the template’s placeholders in square brackets, or say this section isn’t complete'
    if (section.kind !== 'text') {
      Object.keys(data.values).forEach(id => {
        if (data.qualitative && data.qualitative[id]) {
          if (!data.values[id].rating) errors['rating-' + id] = 'Choose how it is going, or say this section isn’t complete'
          if (!data.values[id].commentary) errors['commentary-' + id] = 'Describe what this year’s assessment found, or say this section isn’t complete'
          return
        }
        if (!data.values[id].value && !errors['value-' + id]) errors['value-' + id] = 'Enter a figure, or say this section isn’t complete'
      })
    }
  }
  delete data.qualitative
  data.done = done && !Object.keys(errors).length
  if (Object.keys(errors).length) {
    req.session.data.vooErrors = errors
    return res.redirect(base + '/' + section.id)
  }
  vooLog(state, 'Updated ' + section.title.charAt(0).toLowerCase() + section.title.slice(1) + ' in the ' + year.name + ' monitoring report', 'report:' + year.id)
  vooFlash(req, 'Saved ' + section.title.charAt(0).toLowerCase() + section.title.slice(1))
  res.redirect(base)
})

// --- Not built yet, and moved prototype pages ---
//
// These come last, so every route above wins. A feature with no prototype has a page saying so:
// /plan/<slug> for the plan maker home's own features, /plan/<section>/<slug> for a section's.
router.get('/plan/:slug', (req, res, next) => {
  const feature = SITE.getNotBuiltFeature('dashboard', req.params.slug)
  if (!feature) return next()
  res.render('plan/not-built', { feature, parent: { title: 'Plan maker home', href: '/plan' } })
})

router.get('/plan/:section/:slug', (req, res, next) => {
  const feature = SITE.getNotBuiltFeature(req.params.section, req.params.slug)
  if (!feature) return next()
  const section = SITE.getSection(req.params.section)
  res.render('plan/not-built', { feature, parent: { title: section.title, href: section.href } })
})

// --- Insights: what we learned about each prototype ---
//
// Internal research notes, from the prototype insights register (app/data/insights-data.json,
// read through app/data/insights.js). Not part of the service being prototyped, so it sits
// outside /plan, with its own item in the header nav.
//
//   /insights                 every prototype, grouped by theme
//   /insights/:slug           one prototype: its link, summary and Miro frames
//   /insights/:slug/all       its raw insights, filtered by ?_type, ?_source, ?_role, ?_screen
//
// The filter fields start with "_" so the kit doesn't save them into the session: a filtered
// view is just its URL, which can be shared or reloaded.
const INSIGHTS = require('./data/insights.js')

router.get('/insights', (req, res) => {
  res.render('insights/index', {
    meta: INSIGHTS.META,
    themes: INSIGHTS.getThemes(),
    totals: INSIGHTS.getTotals()
  })
})

function insightsNotFound (res) {
  res.status(404).render('insights/not-found')
}

router.get('/insights/:insightsSlug', (req, res) => {
  const prototype = INSIGHTS.getPrototype(req.params.insightsSlug)
  if (!prototype) return insightsNotFound(res)
  res.render('insights/prototype', { prototype })
})

router.get('/insights/:insightsSlug/all', (req, res) => {
  const prototype = INSIGHTS.getPrototype(req.params.insightsSlug)
  if (!prototype) return insightsNotFound(res)
  const query = {}
  INSIGHTS.FILTERS.forEach(filter => { query[filter.key] = req.query['_' + filter.key] })
  res.render('insights/all', {
    prototype,
    meta: INSIGHTS.META,
    result: INSIGHTS.getFilteredInsights(prototype.id, query),
    linkifyText: INSIGHTS.linkifyText
  })
})

// A moved prototype's page with no route of its own (the kit would have rendered it from the
// URL): render it from its old view folder. `x` is views/<folder>/x.html or views/<folder>/x/index.html.
const VIEWS_DIR = path.join(__dirname, 'views')
// Express 5 needs a named wildcard (`*rest`); the handler reads req.path, not the param.
router.get('/plan/*rest', (req, res, next) => {
  const move = MOVED_VIEWS.find(([prefix]) => startsWithPrefix(req.path, prefix))
  if (!move) return next()
  const rest = req.path.slice(move[0].length).replace(/\/$/, '')
  if (rest.includes('..')) return next()
  const view = [move[1] + rest, move[1] + rest + '/index']
    .find(candidate => fs.existsSync(path.join(VIEWS_DIR, candidate + '.html')))
  if (!view) return next()
  res.render(view)
})
