//
// Vision, objectives and outcomes (/plan/make/vision), a Make your plan prototype: the plan's
// SWOT analysis, vision, priorities, objectives and up to 10 measurable outcomes, drafted
// together and iteratively with their sources alongside, viewed and published as one draft
// document at any time, then, once the plan is adopted, the annual monitoring report against
// the outcomes, sent to MHCLG as data. See CLAUDE.md, "Vision, objectives and outcomes".
//
// The legal basis is real: regulation 11(1) of the Town and Country Planning (Local Planning)
// (England) Regulations 2026 (SI 2026/186) requires a vision and "no more than ten measurable
// outcomes, designed to monitor progress towards meeting the vision"; 11(3) allows aims and
// objectives. Monitoring information is prescribed under section 15LC of the Planning and
// Compulsory Purchase Act 2004. The vision prompts are the GOV.UK baselining guidance's critical
// analysis prompts.
//
// The NPPF and London Plan references are genuine, with the wording summarised, as elsewhere in
// the corpus. EVERYTHING ELSE IS INVENTED PROTOTYPE CONTENT: the SWOT, the drafts, the baseline
// figures, the consultation summaries, the monitoring figures, the list of "nationally
// prescribed metrics" (the standardised metrics' codes and units) and the submission date. Nothing here is the
// City Corporation's own.
//

const MODD = require('./mods.js')
const PD = require('./policy-drafting.js')

const OFFICER = MODD.OFFICER
const TEAM = MODD.TEAM

function teamMember (id) {
  return TEAM.find(member => member.id === id) || null
}

const PLAN_TITLE = 'City Plan 2040'
const ORGANISATION = 'City of London Corporation'
// The City of London's real ONS local authority code, used in the monitoring data.
const LPA_CODE = 'E09000001'

const REGULATION_URL = 'https://www.legislation.gov.uk/uksi/2026/186/regulation/11/made'
const MONITORING_LAW_URL = 'https://www.legislation.gov.uk/ukpga/2004/5/section/15LC'
const BASELINING_URL = 'https://www.gov.uk/guidance/gathering-baselining-information-to-inform-a-local-plan'
const VISION_GUIDANCE_URL = 'https://www.gov.uk/guidance/preparing-a-local-plan-vision'

const MAX_OUTCOMES = 10

// The prototype's "today" for each starting state, as ISO dates.
const TODAY = { drafting: '2026-12-09', blank: '2026-12-09', adopted: '2030-06-03' }
const ADOPTED_ON = '2028-10-16'

// The critical analysis prompts from the GOV.UK baselining guidance, shown while drafting the
// vision.
const VISION_PROMPTS = [
  'Are any changes to the settlement hierarchy necessary?',
  'Has the current spatial strategy been successful in terms of achieving the local plan vision to date?',
  'Have or will existing allocations come forward in the timeframes originally expected? If not, why not?',
  'What are the likely local and sub-regional strategic challenges that the emerging plan will need to address (housing, employment, infrastructure, and environmental)?',
  'Would providing new allocations that generally maintain the current spatial strategy likely address the strategic challenges?',
  'Might known investments, known constraints, or new growth opportunities require a change to the current spatial strategy?'
]

const QUADRANTS = [
  { id: 'strengths', letter: 'S', name: 'Strengths', singular: 'strength' },
  { id: 'weaknesses', letter: 'W', name: 'Weaknesses', singular: 'weakness' },
  { id: 'opportunities', letter: 'O', name: 'Opportunities', singular: 'opportunity' },
  { id: 'threats', letter: 'T', name: 'Threats', singular: 'threat' }
]

// What each part of the document is called. `kind` is the singular used in routes and history.
const KINDS = {
  priority: { collection: 'priorities', name: 'priority', plural: 'priorities', title: 'Priority', titlePlural: 'Priorities' },
  objective: { collection: 'objectives', name: 'objective', plural: 'objectives', title: 'Objective', titlePlural: 'Objectives' },
  outcome: { collection: 'outcomes', name: 'measurable outcome', plural: 'measurable outcomes', title: 'Outcome', titlePlural: 'Measurable outcomes' }
}

const STATUS_TEXT = { draft: 'Draft', review: 'Ready for review', agreed: 'Agreed' }

// What a version is published or shared for. `minDays` is the consultation's minimum length in
// the new system, which sets its closing date.
const PURPOSES = [
  { value: 'internal', text: 'Internal review', hint: 'Share with colleagues and members. It is not published.' },
  { value: 'scoping', text: 'Scoping consultation', hint: 'At least 21 days, before the 30 month process starts.', minDays: 21 },
  { value: 'plan-content', text: 'Consultation on proposed plan content and evidence', hint: 'At least 6 weeks, after Gateway 1.', minDays: 42 },
  { value: 'gateway-2', text: 'Gateway 2 submission', hint: 'Part of the proposed plan content sent for the Gateway 2 assessment.' },
  { value: 'proposed-plan', text: 'Consultation on the proposed local plan', hint: 'At least 8 weeks, after Gateway 2.', minDays: 56 },
  { value: 'gateway-3', text: 'Gateway 3 submission', hint: 'The final vision and outcomes, submitted with the plan.' }
]

// --- National and regional policy ----------------------------------------------------------
//
// Real references, summarised wording (see the top of this file). The NPPF entries come from
// Policy drafting's NATIONAL_REQUIREMENTS, so the two prototypes cite the same paragraphs.

const NPPF_REFS = ['PM2.1', 'HO1.2', 'E1.1', 'TC1.1', 'DP1.1', 'HE1.1', 'CC1.1', 'TR1.1', 'HC1.1', 'N1.1']

function nppfSource () {
  const blocks = [{ heading: 'Plan-making' }]
  NPPF_REFS.forEach(ref => {
    const requirement = PD.NATIONAL_REQUIREMENTS.find(candidate => candidate.ref === ref)
    if (!requirement) return
    blocks.push({ ref, label: requirement.title, text: requirement.text, cite: 'NPPF, ' + ref })
  })
  return {
    id: 'nppf',
    name: 'National Planning Policy Framework',
    section: 'August 2026. Paragraph references are to policy and paragraph ("PM2.1" is policy PM2, paragraph 1).',
    caveat: 'References are genuine; the wording is summarised for the prototype, not quoted.',
    url: PD.NPPF_URL,
    blocks
  }
}

const LONDON_PLAN = {
  id: 'london-plan',
  name: 'The London Plan 2021 (spatial development strategy)',
  section: 'Chapter 1: Planning London’s Future (Good Growth policies), and the Central Activities Zone. The vision must be in general conformity with the spatial development strategy.',
  caveat: 'Policy references and titles are genuine; the wording is summarised for the prototype, not quoted.',
  url: 'https://www.london.gov.uk/programmes-strategies/planning/london-plan/london-plan-2021',
  blocks: [
    { heading: 'Good Growth policies' },
    { ref: 'Policy GG1', label: 'Building strong and inclusive communities', text: 'Growth should build on London’s diversity, give everyone access to opportunity, provide the social infrastructure communities need, and create places that are accessible and welcoming to all.' },
    { ref: 'Policy GG2', label: 'Making the best use of land', text: 'Development should prioritise brownfield land, intensify the use of land around well-connected locations, and follow a design-led approach to optimising density.' },
    { ref: 'Policy GG3', label: 'Creating a healthy city', text: 'Plans should improve Londoners’ health and reduce health inequalities, applying the Healthy Streets Approach and tackling poor air quality.' },
    { ref: 'Policy GG4', label: 'Delivering the homes Londoners need', text: 'More homes should be delivered, with a strategic target of 50 per cent of new homes being genuinely affordable.' },
    { ref: 'Policy GG5', label: 'Growing a good economy', text: 'Plans should create the conditions for a strong and inclusive economy, with sufficient high-quality space for business and the promotion of the Central Activities Zone’s strengths.' },
    { ref: 'Policy GG6', label: 'Increasing efficiency and resilience', text: 'London should become a zero-carbon city by 2050, more resilient to flooding and overheating, and make efficient use of resources through the circular economy.' },
    { heading: 'Spatial development' },
    { ref: 'Policy SD4', label: 'The Central Activities Zone (CAZ)', text: 'The CAZ’s nationally and internationally significant office functions should be promoted and enhanced, alongside its cultural, retail, leisure and visitor roles.' },
    { ref: 'Policy H1', label: 'Increasing housing supply', text: 'Ten-year targets for net housing completions are set for each borough, which should optimise housing delivery on suitable brownfield sites.' },
    { ref: 'Policy SI 2', label: 'Minimising greenhouse gas emissions', text: 'Major development should be net zero carbon, following the energy hierarchy, and calculate and reduce whole life-cycle carbon emissions.' }
  ].map(block => block.ref ? Object.assign({ cite: 'London Plan, ' + block.ref }, block) : block)
}

// --- Baseline data (invented, illustrative) ------------------------------------------------
//
// Each figure can be cited, and used as an outcome's baseline.

const BASELINE = [
  { heading: 'People and homes' },
  { ref: 'B1', label: 'Resident population', value: '8,600', unit: 'people', year: '2021', source: 'Census 2021' },
  { ref: 'B2', label: 'Net additional homes completed, 2015/16 to 2024/25', value: '1,050', unit: 'homes', year: '2025', source: 'City Corporation monitoring' },
  { ref: 'B3', label: 'Net additional homes completed since 2025/26', value: '0', unit: 'homes', year: '2025', source: 'Starting point for monitoring' },
  { ref: 'B4', label: 'Share of net new homes that were affordable, 2015/16 to 2024/25', value: '14', unit: '%', year: '2025', source: 'City Corporation monitoring' },
  { ref: 'B5', label: 'Households on the housing register with a City connection', value: '1,120', unit: 'households', year: '2025', source: 'Housing register' },
  { heading: 'Economy and visitors' },
  { ref: 'B6', label: 'Workers based in the City', value: '615,000', unit: 'workers', year: '2023', source: 'Business Register and Employment Survey' },
  { ref: 'B7', label: 'Office floorspace', value: '9,600,000', unit: 'sq m', year: '2025', source: 'City Corporation monitoring' },
  { ref: 'B8', label: 'Net additional office floorspace completed since 2025', value: '0', unit: 'sq m', year: '2025', source: 'Starting point for monitoring' },
  { ref: 'B9', label: 'Visitors to the City each year', value: '18.6', unit: 'million visitors', year: '2023', source: 'Destination City visitor survey' },
  { heading: 'Environment and movement' },
  { ref: 'B10', label: 'Annual mean nitrogen dioxide at roadside monitors', value: '33', unit: 'µg/m³', year: '2024', source: 'City air quality monitoring' },
  { ref: 'B11', label: 'Trips into the City on foot, by cycle or public transport', value: '93', unit: '%', year: '2024', source: 'City Streets survey' },
  { ref: 'B12', label: 'Major office schemes keeping most of the existing structure, 2020 to 2024', value: '30', unit: '%', year: '2024', source: 'City Corporation monitoring' },
  { ref: 'B13', label: 'Heritage assets on the Heritage at Risk Register', value: '6', unit: 'assets', year: '2024', source: 'Historic England' },
  { ref: 'B14', label: 'New or improved public open space and greening since 2025', value: '0', unit: 'hectares', year: '2025', source: 'Starting point for monitoring' },
  { ref: 'B15', label: 'Carbon emissions from the City’s buildings', value: '1,050', unit: 'thousand tonnes CO₂e', year: '2023', source: 'London Energy and Greenhouse Gas Inventory' }
].map(block => block.ref
  ? Object.assign({ cite: 'Baseline data, ' + block.ref, text: block.value + (block.unit === '%' ? '' : ' ') + block.unit + ' (' + block.year + '). Source: ' + block.source + '.' }, block)
  : block)

const BASELINE_SOURCE = {
  id: 'baseline',
  name: 'Baseline data',
  section: 'Gathered for the plan before Gateway 1, following the GOV.UK baselining guidance.',
  caveat: 'Figures are illustrative, written for the prototype. They are not official statistics.',
  url: BASELINING_URL,
  urlText: 'Read the baselining guidance on GOV.UK',
  blocks: BASELINE
}

function baselineRow (ref) {
  return BASELINE.find(block => block.ref === ref) || null
}

// --- What people said (invented) ------------------------------------------------------------

function consultationSource (id, name, section, paragraphs) {
  return {
    id,
    name,
    section,
    caveat: 'Invented for the prototype.',
    blocks: paragraphs.map((text, index) => ({ ref: 'paragraph ' + (index + 1), label: 'Paragraph ' + (index + 1), text, cite: name + ', paragraph ' + (index + 1) }))
  }
}

const SCOPING_SUMMARY = consultationSource('scoping-summary', 'Scoping consultation summary', 'Scoping consultation, 12 January to 16 February 2026. 214 responses.', [
  'Most respondents agreed that the City’s role as a world-leading business centre should remain at the heart of the plan, but many asked for it to be balanced with more life in the evenings and at weekends.',
  'Residents of the Barbican, Golden Lane and Portsoken stressed the need for affordable homes, local services and protection from noise and construction disruption.',
  'Businesses and their representatives asked for flexibility, so offices can adapt to changing ways of working, and for the plan to support retrofitting older buildings.',
  'Environmental groups and the Greater London Authority asked for clear, measurable commitments on carbon, air quality and urban greening.',
  'Historic England and amenity societies asked the plan to protect strategic views of St Paul’s Cathedral and the Tower of London, and the setting of heritage assets.',
  'Several respondents found the early priorities too general and asked how progress would be measured.'
])

const PLAN_CONTENT_RESPONSES = consultationSource('plan-content-responses', 'Responses on the draft vision', 'Consultation on proposed plan content and evidence, 7 September to 19 October 2026. 96 responses commented on the vision, priorities, objectives or outcomes.', [
  'There was broad support for the draft vision’s ambition, though several respondents found it long and asked for it to be more specific to the City’s places.',
  'The Greater London Authority supported the office floorspace and housing outcomes, and asked that the affordable housing outcome reflect the London Plan’s strategic target (London Plan, Policy GG4).',
  'Residents’ associations asked for an outcome on the quality of the public realm and greening, not only its quantity.',
  'The development industry said the retrofit outcome should allow for cases where demolition is justified, and questioned how it would be measured.',
  'Historic England welcomed the heritage priority and suggested an outcome based on the Heritage at Risk Register.',
  'Transport for London supported the active travel objective and offered its own data to monitor the share of trips by sustainable modes.'
])

// --- Example drafts (invented) -------------------------------------------------------------

const SWOT_POINTS = [
  ['S1', 'strengths', 'The UK’s leading centre for financial and professional services, with around 615,000 workers (Baseline data, B6) and a strong international reputation.'],
  ['S2', 'strengths', 'Exceptional public transport: every part of the City is a short walk from an Underground, Elizabeth line or National Rail station.'],
  ['S3', 'strengths', 'A rich historic environment, with St Paul’s Cathedral, hundreds of listed buildings and conservation areas, beside the Tower of London World Heritage Site.'],
  ['S4', 'strengths', 'A growing cultural offer, including the Barbican and the new London Museum at West Smithfield.'],
  ['W1', 'weaknesses', 'Few homes and little land for housing. Affordable housing delivery has been low (Baseline data, B4).'],
  ['W2', 'weaknesses', 'Poor air quality on the busiest streets, with nitrogen dioxide well above World Health Organization guidelines (Baseline data, B10).'],
  ['W3', 'weaknesses', 'Quiet in the evenings and at weekends outside a few hotspots, with many streets still dominated by motor traffic.'],
  ['W4', 'weaknesses', 'Little green space for the number of people using the City, and few trees in parts of it.'],
  ['O1', 'opportunities', 'Demand for high-quality, sustainable office space, including the retrofit of older offices.'],
  ['O2', 'opportunities', 'The Elizabeth line and the City Streets programme, giving more space to walking and cycling.'],
  ['O3', 'opportunities', 'Destination City: growing culture, leisure and visitor uses, especially at weekends.'],
  ['O4', 'opportunities', 'Major sites coming forward, such as the former Museum of London site at London Wall.'],
  ['T1', 'threats', 'Climate change: overheating, surface water flooding and tidal flood risk from the Thames.'],
  ['T2', 'threats', 'Hybrid working changing how much, and what kind of, office space is needed.'],
  ['T3', 'threats', 'Competition from other global financial centres.'],
  ['T4', 'threats', 'High construction costs, affecting the viability of affordable housing and retrofit.']
]

const VISION_TEXT = [
  'By 2040 the City of London will be the world’s leading international financial and professional services centre, and a vibrant destination for everyone, seven days a week (SWOT analysis, S1) (London Plan, Policy SD4).',
  'New and retrofitted offices will meet the needs of a changing economy, alongside more culture, leisure and shops in the Cultural Mile, Fleet Street and the Eastern Cluster. More people will live in the City, in good quality, affordable homes close to the Barbican, Golden Lane and Portsoken (SWOT analysis, W1).',
  'The City will be net zero, resilient to a changing climate and greener, with clean air and streets where walking and cycling come first (SWOT analysis, T1) (London Plan, Policy GG6). Its outstanding heritage, including St Paul’s Cathedral and the views of it, will be conserved and enjoyed by more people than ever.'
].join('\n\n')

const PRIORITIES = [
  ['p1', 'A world-leading business centre', 'Keep the City the UK’s foremost location for financial, professional and technology businesses, with high-quality, flexible and sustainable office space (SWOT analysis, S1) (London Plan, Policy GG5).', 'agreed', 'sarah-jenkins'],
  ['p2', 'A destination for everyone', 'Make the City lively and welcoming in the evenings and at weekends, with more culture, leisure and shops (SWOT analysis, O3) (Scoping consultation summary, paragraph 1).', 'review', 'james-chen'],
  ['p3', 'Homes and healthy, inclusive communities', 'Deliver more homes, especially affordable homes, and support the health and wellbeing of residents and workers (SWOT analysis, W1) (NPPF, HO1.2).', 'draft', 'priya-shah'],
  ['p4', 'A net zero, climate-resilient City', 'Cut carbon from buildings and transport, prioritise retrofit, and adapt to overheating and flood risk (SWOT analysis, T1) (London Plan, Policy GG6).', 'draft', 'tom-okafor'],
  ['p5', 'Distinctive places', 'Conserve the City’s heritage and strategic views, and create beautiful, green streets and spaces (SWOT analysis, S3) (NPPF, HE1.1).', 'agreed', 'helen-marsh']
]

const OBJECTIVES = [
  ['o1', 'Office growth', 'Deliver at least 1.2 million square metres of net additional office floorspace by 2040, prioritising the retrofit of existing buildings (Baseline data, B7).', ['p1', 'p4'], 'agreed', 'sarah-jenkins'],
  ['o2', 'Culture and visitors', 'Increase culture, leisure and visitor uses, focused on the Cultural Mile, Fleet Street and the Eastern Cluster.', ['p2'], 'review', 'james-chen'],
  ['o3', 'New homes', 'Deliver at least 1,706 net additional homes between 2025/26 and 2039/40, with at least 50% affordable housing on public sector land (London Plan, Policy H1).', ['p3'], 'draft', 'priya-shah'],
  ['o4', 'Clean air and health', 'Improve air quality and health by reducing motor traffic and requiring development to be at least Air Quality Neutral (SWOT analysis, W2).', ['p3', 'p4'], 'draft', 'daniel-reyes'],
  ['o5', 'Net zero buildings', 'Make new and refurbished buildings net zero carbon, and prefer retrofit to demolition where it is practical (London Plan, Policy SI 2).', ['p4', 'p1'], 'draft', 'tom-okafor'],
  ['o6', 'Climate resilience', 'Reduce the risk of flooding and overheating through greening, sustainable drainage and building design (SWOT analysis, T1).', ['p4'], 'draft', 'tom-okafor'],
  ['o7', 'Healthy streets', 'Prioritise walking, wheeling and cycling, and make more space for people on the City’s streets (SWOT analysis, O2).', ['p2', 'p3', 'p4'], 'review', 'daniel-reyes'],
  ['o8', 'Heritage and views', 'Conserve and enhance heritage assets and their settings, and protect strategic views of St Paul’s Cathedral and the Tower of London (SWOT analysis, S3).', ['p5'], 'agreed', 'helen-marsh']
]

// An outcome is measured by one or more indicators. A quantitative indicator has a figure, a
// baseline and a target; a qualitative one is a narrative: how it will be assessed, where things
// start and what success looks like. Every indicator says where its evidence comes from each
// year, with an optional link.
//
// [id, title, description, objectives, policies, status, assignee, indicators]
// Quantitative: ['n', name, unit, baseline ref, target value, target year, direction, data source, link,
//                related standardised metric code (optional, see METRICS)]
// Qualitative:  ['q', name, how it is assessed, starting point, what success looks like, target year, data source, link]
const PLANNING_DATA_URL = 'https://www.planning.data.gov.uk/'
const OUTCOMES = [
  ['m1', 'More office space', 'Net additional office floorspace completed grows steadily towards 1.2 million square metres.', ['o1'], ['S4'], 'agreed', 'sarah-jenkins', [
    ['n', 'Net additional office floorspace completed since 2025', 'sq m', 'B8', '1200000', '2040', 'increase', 'Completions recorded from planning applications', PLANNING_DATA_URL, 'ECO1']
  ]],
  ['m2', 'More homes', 'At least 1,706 net additional homes are completed by 2040.', ['o3'], ['S3', 'HS1'], 'review', 'priya-shah', [
    ['n', 'Net additional homes completed since 2025/26', 'homes', 'B3', '1706', '2040', 'increase', 'Completions recorded from planning applications', PLANNING_DATA_URL, 'HOU1']
  ]],
  ['m3', 'More affordable homes', 'A greater share of new homes are affordable.', ['o3'], ['S3'], 'draft', 'priya-shah', [
    ['n', 'Share of net new homes that are affordable', '%', 'B4', '35', '2040', 'increase', 'Completions recorded from planning applications', PLANNING_DATA_URL, 'HOU2']
  ]],
  ['m4', 'Cleaner air', 'Air pollution at the roadside falls towards the World Health Organization’s interim targets.', ['o4'], ['HL2'], 'draft', 'daniel-reyes', [
    ['n', 'Annual mean nitrogen dioxide at roadside monitors', 'µg/m³', 'B10', '20', '2040', 'decrease', 'City air quality monitoring network', ''],
    ['n', 'Annual mean fine particulate matter (PM2.5) at roadside monitors', 'µg/m³', { value: '11', year: '2024', source: 'City air quality monitoring' }, '8', '2040', 'decrease', 'City air quality monitoring network', '']
  ]],
  ['m5', 'Sustainable travel', 'Even more trips into the City are made on foot, by cycle or by public transport, on streets that are pleasant to use.', ['o7'], ['S10'], 'draft', 'daniel-reyes', [
    ['n', 'Share of trips into the City on foot, by cycle or public transport', '%', 'B11', '95', '2040', 'increase', 'Transport for London’s Travel in London reports', 'https://tfl.gov.uk/corporate/publications-and-reports/travel-in-london-reports'],
    ['q', 'Quality of walking and cycling routes', 'An annual walking and cycling audit of the City’s main routes against the Healthy Streets Indicators, written up as a short narrative with photographs.', 'In 2024 most main routes met fewer than half of the Healthy Streets Indicators, with narrow, crowded pavements on Cheapside and Fenchurch Street (SWOT analysis, W3).', 'Every main route meets most of the Healthy Streets Indicators, with wider pavements, safe crossings and protected cycle routes.', '2040', 'City Streets walking and cycling audit', '']
  ]],
  ['m6', 'Retrofit first', 'Most major office schemes keep and reuse the existing structure.', ['o5', 'o1'], ['S8', 'S16'], 'draft', 'tom-okafor', [
    ['n', 'Share of major office schemes approved that keep most of the existing structure', '%', 'B12', '60', '2030', 'increase', 'Planning application decisions', PLANNING_DATA_URL]
  ]],
  ['m7', 'A destination for everyone', 'More people visit the City for culture and leisure, and it is lively in the evenings and at weekends.', ['o2'], ['S6'], 'draft', 'james-chen', [
    ['n', 'Visitors to the City each year', 'million visitors', 'B9', '25', '2040', 'increase', 'Destination City visitor survey', ''],
    ['q', 'Life in the evenings and at weekends', 'An annual place review by the Destination City team, drawing on footfall counts, business surveys and what visitors say.', 'Busy on weekdays, but quiet outside a few hotspots in the evenings and at weekends (SWOT analysis, W3).', 'The Cultural Mile, Fleet Street and the Eastern Cluster are lively seven days a week, with places to eat, drink and enjoy culture open at weekends.', '2040', 'Destination City annual place review', '']
  ]]
]

// Added after the consultation on proposed plan content, so only in the adopted plan, which
// has the full ten.
const LATER_OUTCOMES = [
  ['m8', 'Heritage at risk', 'No heritage assets in the City are at risk.', ['o8'], ['S11'], 'agreed', 'helen-marsh', [
    ['n', 'Heritage assets on the Heritage at Risk Register', 'assets', 'B13', '0', '2040', 'decrease', 'Historic England’s Heritage at Risk Register', 'https://historicengland.org.uk/advice/heritage-at-risk/']
  ]],
  ['m9', 'Greener spaces', 'Five hectares of new or improved public open space and greening by 2040, designed well and used by people.', ['o6', 'o7'], ['S14'], 'agreed', 'james-chen', [
    ['n', 'New or improved public open space and greening since 2025', 'hectares', 'B14', '5', '2040', 'increase', 'City Corporation open spaces monitoring', '', 'ENV1'],
    ['q', 'Quality of new green spaces', 'A yearly review of the spaces completed, using visits, user surveys and the Urban Greening Factor achieved, written up as a short narrative.', 'Most of the City’s green space is in small churchyards and gardens, and few streets have trees (SWOT analysis, W4).', 'New spaces are well used throughout the year, are rich in plants and trees, and help cool the streets around them.', '2040', 'Open spaces annual review', '']
  ]],
  ['m10', 'Net zero buildings', 'Carbon emissions from the City’s buildings fall steadily to net zero by 2040.', ['o5'], ['DE1', 'S16'], 'agreed', 'tom-okafor', [
    ['n', 'Carbon emissions from the City’s buildings', 'thousand tonnes CO₂e', 'B15', '0', '2040', 'decrease', 'London Energy and Greenhouse Gas Inventory', 'https://data.london.gov.uk/dataset/leggi', 'ENV4']
  ]]
]

const RATINGS = ['On track', 'Some progress', 'Not on track', 'Too early to say']

// A blank indicator of either kind. Every field is there for both, so switching or reading is
// never a special case.
function blankIndicator (id, kind) {
  return { id, kind: kind === 'qualitative' ? 'qualitative' : 'quantitative', name: '', metric: '', unit: '', baselineValue: '', baselineYear: '', baselineSource: '', targetValue: '', targetYear: '', direction: 'increase', assessment: '', baselineText: '', targetText: '', dataSource: '', dataLink: '' }
}

function indicatorItem (outcomeId, row, index) {
  const id = outcomeId + '-' + (index + 1)
  if (row[0] === 'q') {
    const [, name, assessment, baselineText, targetText, targetYear, dataSource, dataLink] = row
    return Object.assign(blankIndicator(id, 'qualitative'), { name, assessment, baselineText, targetText, targetYear, dataSource, dataLink })
  }
  const [, name, unit, baselineRef, targetValue, targetYear, direction, dataSource, dataLink, metric] = row
  const baseline = typeof baselineRef === 'string' ? baselineRow(baselineRef) : null
  return Object.assign(blankIndicator(id, 'quantitative'), {
    name,
    unit,
    baselineValue: baseline ? baseline.value.replace(/,/g, '') : baselineRef.value,
    baselineYear: baseline ? baseline.year : baselineRef.year,
    baselineSource: baseline ? 'Baseline data, ' + baseline.ref : baselineRef.source,
    targetValue,
    targetYear,
    direction,
    dataSource,
    dataLink,
    metric: metric || ''
  })
}

function comment (id, author, at, text, replies) {
  return { id, author, at, text, resolved: false, replies: (replies || []).map(([who, when, what]) => ({ author: who, at: when, text: what })) }
}

function draftItem (fields) {
  return Object.assign({ status: 'draft', assignee: 'priya-shah', updatedAt: '2026-12-02', updatedBy: OFFICER, comments: [] }, fields)
}

function outcomeItem ([id, title, text, objectives, policies, status, assignee, indicators]) {
  return draftItem({
    id,
    title,
    text,
    indicators: indicators.map((row, index) => indicatorItem(id, row, index)),
    objectives,
    policies,
    status,
    assignee
  })
}

// --- Annual monitoring report --------------------------------------------------------------
//
// The template every report starts from. A section is `text` (one box, prefilled from the
// template) or `values` (a figure for each outcome or metric). `optional` sections can be
// marked complete with nothing in them.

const REPORT_SECTIONS = [
  { id: 'introduction', title: 'Introduction', kind: 'text', hint: 'What the report covers and why. The template fills in the plan and the monitoring period.' },
  { id: 'timetable', title: 'Progress on the local plan timetable', kind: 'text', hint: 'Where the plan, and any new plan or supplementary plan, has got to against its timetable.' },
  { id: 'outcomes', title: 'Measurable outcomes', kind: 'outcomes', hint: 'This year’s figure or assessment for each indicator of the plan’s measurable outcomes, and what it shows.' },
  { id: 'metrics', title: 'Nationally prescribed metrics', kind: 'metrics', hint: 'The figures every local planning authority reports.' },
  { id: 'policies', title: 'Policies not being implemented', kind: 'text', optional: true, hint: 'Any policy in the plan that isn’t being implemented, why, and what you will do about it. Leave it empty if there are none.' },
  { id: 'cooperation', title: 'Working with other authorities', kind: 'text', hint: 'What you have done with other authorities and bodies on strategic matters this year.' },
  { id: 'contributions', title: 'Developer contributions', kind: 'text', hint: 'Community Infrastructure Levy and planning obligations collected and spent.' },
  { id: 'neighbourhood', title: 'Neighbourhood plans', kind: 'text', optional: true, hint: 'Any neighbourhood plans or orders made, and neighbourhood areas designated.' }
]

// The standardised metrics: Table 3, "Monitoring of plans", of the plan-making reforms
// consultation (chapter 10). They were proposed, not yet prescribed. The metric names are the
// table's own wording; the codes, units and `kind` are added for the prototype (the table has
// only the metric and its category). Minerals and waste metrics are only for plans with minerals
// and waste policies, which the City Plan doesn't have (PLAN_HAS_MINERALS_WASTE). A qualitative
// metric is reported as a rating and a narrative, like a qualitative indicator.
const METRICS_SOURCE_URL = 'https://www.gov.uk/government/consultations/plan-making-reforms-consultation-on-implementation/levelling-up-and-regeneration-bill-consultation-on-implementation-of-plan-making-reforms#chapter10'
const PLAN_HAS_MINERALS_WASTE = false
const METRICS = [
  { code: 'HOU1', category: 'Housing', name: 'Net additional dwellings completed (including conversions)', unit: 'dwellings' },
  { code: 'HOU2', category: 'Housing', name: 'Net affordable units completed', unit: 'dwellings' },
  { code: 'HOU3', category: 'Housing', name: 'Proportion of new homes permitted on brownfield land', unit: '%' },
  { code: 'HOU4', category: 'Housing', name: 'Net additional pitches & plots for gypsies and travellers', unit: 'pitches and plots' },
  { code: 'ECO1', category: 'Economy', name: 'Net change in employment floorspace', unit: 'sq m' },
  { code: 'ENV1', category: 'Environment and open space', name: 'Net change in designated open space', unit: 'hectares' },
  { code: 'ENV2', category: 'Environment and open space', name: 'Net change in designated habitats due to development', unit: 'hectares' },
  { code: 'ENV3', category: 'Environment and open space', name: 'Delivery of 10% Biodiversity Net Gain', unit: '% of permitted schemes' },
  { code: 'ENV4', category: 'Environment and open space', name: 'Progress toward net zero emissions from buildings (to be developed)', kind: 'qualitative' },
  { code: 'MIN1', category: 'Minerals', name: 'Aggregate landbank', unit: 'years', mineralsWaste: true },
  { code: 'MIN2', category: 'Minerals', name: 'Amount (ha) of non-mineral development granted permission in a Mineral Safeguarding Area despite a Mineral Planning Authority objection', unit: 'hectares', mineralsWaste: true },
  { code: 'WST1', category: 'Waste', name: 'Waste generated (split by waste stream)', unit: 'tonnes', mineralsWaste: true },
  { code: 'WST2', category: 'Waste', name: 'Waste management methods (% recycled, recovered and disposed)', unit: '%', mineralsWaste: true },
  { code: 'WST3', category: 'Waste', name: 'Capacity at waste management facilities (split by management method)', unit: 'tonnes a year', mineralsWaste: true },
  { code: 'EOR1', category: 'Environmental Outcome Reports', name: 'Assessment of the contribution to meeting Environmental Outcomes and identification of any remedial action that needs to be undertaken', kind: 'qualitative' }
].map(metric => Object.assign({ kind: 'quantitative', unit: '', applies: !metric.mineralsWaste || PLAN_HAS_MINERALS_WASTE }, metric))

function getMetric (code) {
  return METRICS.find(metric => metric.code === code) || null
}

// Each year's figures, by indicator id. 2028/29 is the part year after adoption, already
// submitted; 2029/30's figures are what planning data already knows, filled in when the report is
// created. A qualitative indicator has a rating and a narrative instead of a figure.
const MONITORING_FIGURES = {
  '2028-29': {
    outcomes: { 'm1-1': '245000', 'm2-1': '412', 'm3-1': '22', 'm4-1': '28', 'm4-2': '10.2', 'm5-1': '93.6', 'm6-1': '48', 'm7-1': '21.2', 'm8-1': '5', 'm9-1': '1.1', 'm10-1': '930' },
    narratives: {
      'm5-2': ['Some progress', 'The audit found clear improvements at Bank junction and on Beech Street, which now meet most of the Healthy Streets Indicators. Cheapside and Fenchurch Street are still crowded at peak times; widening schemes are planned for 2030.'],
      'm7-2': ['On track', 'Weekend footfall in the Cultural Mile rose by about a fifth, helped by the new London Museum and late openings at the Barbican. Fleet Street is still quiet at weekends.'],
      'm9-2': ['Some progress', 'Two new pocket parks opened and are well used at lunchtimes. Planting is still establishing, and the review recommends more trees on the surrounding streets.']
    },
    metrics: { HOU1: '188', HOU2: '41', HOU3: '100', HOU4: '0', ECO1: '98500', ENV1: '0.4', ENV2: '0', ENV3: '100' },
    metricNarratives: {
      ENV4: ['Some progress', 'Emissions from the City’s buildings fell for the third year running, to about 930 thousand tonnes CO₂e, as retrofits completed and buildings moved off gas. The metric is still to be developed nationally, so this uses the London Energy and Greenhouse Gas Inventory.'],
      EOR1: ['Too early to say', 'Environmental Outcome Reports were not yet in force for the plan, so there is no assessment against Environmental Outcomes this year. The plan’s strategic environmental assessment monitoring found no significant adverse effects.']
    }
  },
  '2029-30': {
    outcomes: { 'm1-1': '331000', 'm2-1': '538' },
    narratives: {},
    metrics: { HOU1: '126', HOU2: '30', HOU3: '100', HOU4: '0', ECO1: '86000' },
    metricNarratives: {}
  }
}

const REPORTING_YEARS = [
  { id: '2028-29', name: '2028/29', from: '2028-04-01', to: '2029-03-31', due: '2029-06-30' },
  { id: '2029-30', name: '2029/30', from: '2029-04-01', to: '2030-03-31', due: '2030-06-30' }
]

function reportTemplateText (sectionId, year) {
  const period = year.name
  switch (sectionId) {
    case 'introduction':
      return 'This is the City of London Corporation’s annual monitoring report for ' + period + '. It reports progress towards the vision of the ' + PLAN_TITLE + ' against the plan’s measurable outcomes, the nationally prescribed metrics, and the other information the Corporation must make available. The data in this report has also been sent to the Ministry of Housing, Communities and Local Government.'
    case 'timetable':
      return 'The ' + PLAN_TITLE + ' was adopted on 16 October 2028. [Say whether work has started on the next plan or any supplementary plan, and how it is progressing against its timetable.]'
    case 'cooperation':
      return '[Describe the strategic matters you have worked on with other authorities and bodies this year, such as the Greater London Authority, Transport for London and neighbouring boroughs.]'
    case 'contributions':
      return '[Give the Community Infrastructure Levy and planning obligations collected and spent this year, and the main projects funded.]'
    default:
      return ''
  }
}

function newReport (year, outcomes) {
  const figures = MONITORING_FIGURES[year.id] || { outcomes: {}, narratives: {}, metrics: {}, metricNarratives: {} }
  const sections = {}
  REPORT_SECTIONS.forEach(section => {
    if (section.kind === 'text') sections[section.id] = { text: reportTemplateText(section.id, year), done: false }
    if (section.kind === 'outcomes') {
      sections.outcomes = { done: false, values: {} }
      outcomes.forEach(outcome => {
        outcome.indicators.forEach(indicator => {
          const value = indicator.kind === 'quantitative' ? (figures.outcomes[indicator.id] || '') : ''
          sections.outcomes.values[indicator.id] = { value, rating: '', fromData: !!value, commentary: '' }
        })
      })
    }
    if (section.kind === 'metrics') {
      sections.metrics = { done: false, values: {} }
      METRICS.filter(metric => metric.applies).forEach(metric => {
        const value = metric.kind === 'quantitative' ? (figures.metrics[metric.code] || '') : ''
        sections.metrics.values[metric.code] = { value, rating: '', fromData: !!value, commentary: '', notes: '' }
      })
    }
  })
  return { id: year.id, status: 'in-progress', createdAt: null, createdBy: null, submittedAt: null, submittedBy: null, reference: null, sections }
}

// The 2028/29 report, already submitted.
function submittedReport (outcomes) {
  const year = REPORTING_YEARS[0]
  const report = newReport(year, outcomes)
  const figures = MONITORING_FIGURES[year.id]
  Object.keys(report.sections).forEach(id => { report.sections[id].done = true })
  outcomes.forEach(outcome => outcome.indicators.forEach(indicator => {
    const narrative = figures.narratives[indicator.id]
    report.sections.outcomes.values[indicator.id] = narrative
      ? { value: '', rating: narrative[0], fromData: false, commentary: narrative[1] }
      : { value: figures.outcomes[indicator.id], rating: '', fromData: true, commentary: '' }
  }))
  METRICS.filter(metric => metric.applies).forEach(metric => {
    const narrative = figures.metricNarratives[metric.code]
    report.sections.metrics.values[metric.code] = narrative
      ? { value: '', rating: narrative[0], fromData: false, commentary: narrative[1], notes: '' }
      : { value: figures.metrics[metric.code] || '', rating: '', fromData: true, commentary: '', notes: '' }
  })
  report.sections.outcomes.values['m1-1'].commentary = 'Several large schemes completed in the Eastern Cluster, including two major retrofits.'
  report.sections.outcomes.values['m4-1'].commentary = 'Roadside nitrogen dioxide continued to fall, helped by the Bank junction and Beech Street changes.'
  report.sections.timetable.text = 'The ' + PLAN_TITLE + ' was adopted on 16 October 2028, in line with its timetable. This report covers the part of the year after adoption as well as the months before it.'
  report.sections.cooperation.text = 'The Corporation worked with the Greater London Authority on the London Plan review, with Transport for London on the City Streets programme, and with Westminster, Camden, Islington, Hackney and Tower Hamlets on the Central Activities Zone.'
  report.sections.contributions.text = 'The Corporation collected £14.2 million in Community Infrastructure Levy and £21.7 million in planning obligations, and spent £9.8 million on public realm, transport and affordable housing projects.'
  report.sections.neighbourhood.text = 'No neighbourhood plans or orders were made, and no neighbourhood areas were designated.'
  Object.assign(report, { status: 'submitted', createdAt: '2029-05-07', createdBy: 'Tom Okafor', submittedAt: '2029-06-24', submittedBy: 'Helen Marsh', reference: 'AMR-E09000001-2029-4471' })
  return report
}

// --- Detail behind the monitoring report's outcomes (invented) ------------------------------
//
// "View detail" under each outcome in the annual monitoring report shows charts and tables after
// Southampton's Authority Monitoring Report 2024/25: completions each year, large and small sites,
// density, affordable homes by tenure, floorspace by type, and how people travel. The history
// before the monitoring years is invented but agrees with the baseline and the reported figures:
// homes completed 2015/16 to 2024/25 add up to the baseline's 1,050, and those since 2025/26 to
// the 412 reported for 2028/29. Monitoring years are keyed by report id.
const DETAIL = {
  homesByYear: [
    ['2015/16', 62], ['2016/17', 148], ['2017/18', 96], ['2018/19', 171], ['2019/20', 88],
    ['2020/21', 57], ['2021/22', 113], ['2022/23', 140], ['2023/24', 94], ['2024/25', 81],
    ['2025/26', 61], ['2026/27', 85], ['2027/28', 78]
  ],
  // [year, large sites (10 or more homes), small sites]
  homesBySiteSize: [['2025/26', 48, 13], ['2026/27', 70, 15], ['2027/28', 61, 17], ['2028-29', 160, 28], ['2029-30', 101, 25]],
  densityBands: ['Under 30 dph', '30 to 50 dph', '51 to 100 dph', '101 to 250 dph', 'Over 250 dph'],
  // Share of homes completed on schemes of 5 or more homes, by density band (%).
  density: { '2028-29': [0, 0, 12, 51, 37], '2029-30': [0, 0, 8, 46, 46] },
  affordableTenures: ['Social rent', 'London Affordable Rent', 'Intermediate'],
  affordable: [['2025/26', 4, 3, 5], ['2026/27', 10, 0, 8], ['2027/28', 6, 6, 4], ['2028-29', 22, 8, 11], ['2029-30', 16, 6, 8]],
  // Floorspace completed by type (sq m), with the plan's annualised target where it has one.
  floorspaceTypes: [['Offices', 80000], ['Retail', 2000], ['Culture and leisure', 3000], ['Hotels', null]],
  floorspace: { '2028-29': [53000, 1400, 6200, 0], '2029-30': [86000, 2100, 4800, 6300] },
  modes: ['Rail and Underground', 'Bus', 'Walking and cycling', 'Car, taxi and other'],
  // How people travel into the City in the morning peak (%).
  modalSplit: [['2015', 78, 9, 6, 7], ['2019', 77, 8, 8, 7], ['2022', 74, 7, 12, 7], ['2024', 75, 6, 12, 7], ['2028-29', 74, 6, 13.6, 6.4], ['2029-30', 74, 6, 14, 6]],
  officeByYear: [['2025/26', 58000], ['2026/27', 63000], ['2027/28', 71000]]
}

// --- Starting states -----------------------------------------------------------------------

function log (state, at, by, action, item) {
  state.history.push({ at, by, action, item: item || null })
}

function snapshot (state) {
  return JSON.parse(JSON.stringify({
    swot: state.swot,
    vision: state.vision,
    priorities: state.priorities,
    objectives: state.objectives,
    outcomes: state.outcomes
  }))
}

function blankState (stage) {
  return {
    stage,
    today: TODAY[stage],
    swot: { intro: '', points: [], images: [], updatedAt: null, updatedBy: null },
    vision: draftItem({ text: '', updatedAt: null, updatedBy: null, assignee: 'helen-marsh' }),
    priorities: [],
    objectives: [],
    outcomes: [],
    versions: [],
    reports: [],
    history: [],
    nextId: 1
  }
}

function startingState (stage) {
  if (stage === 'blank') return blankState('blank')
  const state = blankState(stage === 'adopted' ? 'adopted' : 'drafting')
  state.swot = {
    intro: 'Agreed at the policy team’s workshop on 4 November 2025, drawing on the baseline data and the scoping consultation. Reviewed after the consultation on proposed plan content and evidence.',
    points: SWOT_POINTS.map(([id, quadrant, text]) => ({ id, quadrant, text })),
    images: [],
    updatedAt: '2026-10-28',
    updatedBy: 'Helen Marsh'
  }
  state.vision = draftItem({
    text: VISION_TEXT,
    status: 'review',
    assignee: 'helen-marsh',
    updatedAt: '2026-11-30',
    updatedBy: 'Helen Marsh',
    comments: [
      comment('c1', 'Sarah Jenkins', '2026-11-25', 'Consultees said the vision was too long. Could we cut the second paragraph to one sentence?', [['Helen Marsh', '2026-11-26', 'I’ve shortened it. Let’s see what the director thinks.']]),
      comment('c2', 'Rachel Adeyemi', '2026-12-01', 'Should we name Smithfield as well as the Cultural Mile?')
    ]
  })
  state.priorities = PRIORITIES.map(([id, title, text, status, assignee]) => draftItem({ id, title, text, status, assignee }))
  state.priorities[2].comments.push(comment('c3', 'James Chen', '2026-11-20', 'The GLA asked us to reflect the 50% strategic affordable target here (Responses on the draft vision, paragraph 2).'))
  state.objectives = OBJECTIVES.map(([id, title, text, priorities, status, assignee]) => draftItem({ id, title, text, priorities, status, assignee }))
  state.outcomes = OUTCOMES.map(outcomeItem)
  state.outcomes[5].comments.push(comment('c4', 'Tom Okafor', '2026-11-28', 'Developers asked how we would measure "most of the existing structure". Should we define it by the share of the frame kept?'))

  state.versions = [
    {
      id: 'v1',
      purpose: 'scoping',
      title: 'Scoping consultation: SWOT and early priorities',
      at: '2026-01-12',
      closes: '2026-02-16',
      by: 'Helen Marsh',
      note: 'The SWOT analysis and four early priorities, to start the conversation.',
      snapshot: {
        swot: state.swot,
        vision: draftItem({ text: '' }),
        priorities: state.priorities.slice(0, 4).map(item => Object.assign({}, item, { comments: [] })),
        objectives: [],
        outcomes: []
      }
    },
    {
      id: 'v2',
      purpose: 'plan-content',
      title: 'Consultation on proposed plan content and evidence: draft vision and outcomes',
      at: '2026-09-07',
      closes: '2026-10-19',
      by: 'Helen Marsh',
      note: 'The draft vision, priorities, objectives and seven measurable outcomes.',
      snapshot: null
    }
  ]
  state.versions[1].snapshot = snapshot(state)
  // The consulted vision was longer, before the team shortened it in response.
  state.versions[1].snapshot.vision.text = VISION_TEXT.replace('More people will live in the City', 'The City’s residential communities will be supported and enhanced, and more people will live in the City')

  log(state, '2025-11-04', 'Helen Marsh', 'Added the SWOT analysis from the team’s workshop', 'swot')
  log(state, '2026-01-12', 'Helen Marsh', 'Published the SWOT and early priorities for the scoping consultation')
  log(state, '2026-09-07', 'Helen Marsh', 'Published the draft vision, priorities, objectives and outcomes for consultation on proposed plan content and evidence')
  log(state, '2026-10-28', 'Helen Marsh', 'Updated the SWOT analysis after the consultation', 'swot')
  log(state, '2026-11-20', 'James Chen', 'Commented on Priority 3', 'priority:p3')
  log(state, '2026-11-26', 'Helen Marsh', 'Shortened the vision in response to the consultation', 'vision')
  log(state, '2026-11-30', 'Helen Marsh', 'Sent the vision for review', 'vision')
  state.nextId = 20

  if (stage === 'adopted') return adoptedState(state)
  return state
}

// After adoption: every part agreed, the two later outcomes added, the plan's own versions, and
// the first monitoring report submitted.
function adoptedState (state) {
  state.vision.text = VISION_TEXT
  state.vision.comments = []
  ;[state.vision].concat(state.priorities, state.objectives).forEach(item => {
    item.status = 'agreed'
    item.comments = []
    item.updatedAt = '2027-03-15'
  })
  state.outcomes = OUTCOMES.concat(LATER_OUTCOMES).map(outcomeItem)
  state.outcomes.forEach(item => { item.status = 'agreed'; item.updatedAt = '2027-03-15' })
  state.versions.push(
    { id: 'v3', purpose: 'proposed-plan', title: 'Consultation on the proposed local plan: vision and measurable outcomes', at: '2027-04-19', closes: '2027-06-14', by: 'Helen Marsh', note: 'The final vision with ten measurable outcomes.', snapshot: snapshot(state) },
    { id: 'v4', purpose: 'gateway-3', title: 'Gateway 3 submission', at: '2027-09-20', by: 'Helen Marsh', note: '', snapshot: snapshot(state) }
  )
  state.reports = [submittedReport(state.outcomes)]
  log(state, '2027-03-15', 'Helen Marsh', 'Agreed the vision, priorities, objectives and ten measurable outcomes')
  log(state, '2027-04-19', 'Helen Marsh', 'Published the vision and outcomes for consultation on the proposed local plan')
  log(state, '2027-09-20', 'Helen Marsh', 'Submitted the vision and outcomes at Gateway 3')
  log(state, '2028-10-16', 'Helen Marsh', 'The plan was adopted')
  log(state, '2029-06-24', 'Helen Marsh', 'Submitted the 2028/29 annual monitoring report to MHCLG', 'report:2028-29')
  return state
}

module.exports = {
  OFFICER,
  TEAM,
  teamMember,
  PLAN_TITLE,
  ORGANISATION,
  LPA_CODE,
  REGULATION_URL,
  MONITORING_LAW_URL,
  BASELINING_URL,
  VISION_GUIDANCE_URL,
  MAX_OUTCOMES,
  ADOPTED_ON,
  VISION_PROMPTS,
  QUADRANTS,
  KINDS,
  STATUS_TEXT,
  PURPOSES,
  nppfSource,
  LONDON_PLAN,
  BASELINE_SOURCE,
  baselineRow,
  SCOPING_SUMMARY,
  PLAN_CONTENT_RESPONSES,
  REPORT_SECTIONS,
  RATINGS,
  blankIndicator,
  METRICS,
  METRICS_SOURCE_URL,
  PLAN_HAS_MINERALS_WASTE,
  getMetric,
  REPORTING_YEARS,
  DETAIL,
  newReport,
  snapshot,
  startingState
}
