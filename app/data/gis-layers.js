// GIS layers: one shared collection across the application.
//
// Layers are added from a (simulated) GIS connection in two places: the policy-writing
// prototype's "Add existing plan layers" starting point, and the "Add GIS layers" step of
// Managing commissioned evidence. Every layer carries a tag, Plan or Evidence, which can be
// switched wherever it is listed, and any layer can be added as a source in Policy drafting with
// starting points. The collection lives in session data as `gisLayers`, read only through
// getGisLayers in app/routes.js.
//
// The connection is simulated: nothing is requested from the endpoint the user enters. Any
// https URL "connects" and returns a catalogue (catalogueFor below):
// - COMPASS_LAYERS are REAL: the City of London's COMPASS map
//   (https://www.mapping.cityoflondon.gov.uk/geocortex/mapping/?viewer=compass), from its
//   "City Plan 2040", "Local Plan Supplementary Guidance", "Historic Environment" and
//   "Boundaries" folders. Names (typos included), groups, geometry types and the ArcGIS REST
//   addresses are as published; feature counts were read from each layer on 15 December 2026 and
//   are not kept up to date. The City Plan 2040 layers were in a "Draft Policies" service
//   (COMPASS_Planning_Draft_Policy) until the City stopped it; they are now the adopted plan's
//   COMPASS_City_Plan_2040 service, and five draft layers didn't carry over. Each layer's `url`
//   is its live ArcGIS REST layer. Most of that service's layers answer queries WITHOUT GEOMETRY
//   (checked 15 December 2026), so those carry a `dataUrl`: the same layer in the City's INSPIRE
//   service, which the map draws from. Heights and Thames Policy Area have no working copy
//   anywhere, so they are left out.
// - The 'evidence' catalogue is invented: a consultant's study data for commissioned evidence.

const GIS_SERVICE_TYPES = [
  { value: 'arcgis', text: 'ArcGIS REST service', hint: 'For example, https://…/arcgis/rest/services/PoliciesMap/MapServer' },
  { value: 'ogc-features', text: 'OGC API – Features', hint: 'For example, https://…/ogcapi/collections' },
  { value: 'wfs', text: 'Web Feature Service (WFS)', hint: 'For example, https://…/geoserver/wfs' }
]

const LAYER_TYPES = {
  plan: { value: 'plan', label: 'Plan layer', other: 'evidence' },
  evidence: { value: 'evidence', label: 'Evidence layer', other: 'plan' }
}

const COMPASS_SERVICES = 'https://www.mapping.cityoflondon.gov.uk/arcgis/rest/services'
const COMPASS_HOST = 'www.mapping.cityoflondon.gov.uk'

// In folder order, and in each map server's own layer order within a folder. Two layers
// are both called "Smoke Control Orders", in different folders, so lists show the group too.
const COMPASS_LAYERS = [
    { id: 'compass-city-plan-2040-0', name: "Aerodrome Lines", group: "City Plan 2040", geometry: 'Line', features: 2, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/0' },
    { id: 'compass-city-plan-2040-1', name: "Assets of Community Value", group: "City Plan 2040", geometry: 'Polygon', features: 2, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/1', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/138' },
    { id: 'compass-city-plan-2040-2', name: "Barbican and Golden Lane Neighbourhood Area", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/2', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/139' },
    { id: 'compass-city-plan-2040-3', name: "City Flood Risk Area", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/3', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/144' },
    { id: 'compass-city-plan-2040-4', name: "Community Infrustructure Levy", group: "City Plan 2040", geometry: 'Polygon', features: 2, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/4', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/142' },
    { id: 'compass-city-plan-2040-5', name: "Conservation Areas", group: "City Plan 2040", geometry: 'Polygon', features: 28, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/5', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/105' },
    { id: 'compass-city-plan-2040-6', name: "Cycleways", group: "City Plan 2040", geometry: 'Line', features: 155, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/6' },
    { id: 'compass-city-plan-2040-7', name: "Highways Hierarchy", group: "City Plan 2040", geometry: 'Line', features: 73, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/7', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/147' },
    { id: 'compass-city-plan-2040-8', name: "Identified Residential Areas", group: "City Plan 2040", geometry: 'Polygon', features: 10, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/8', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/148' },
    { id: 'compass-city-plan-2040-9', name: "Immediate Setting of Bevis Marks Synagogue", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/9', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/140' },
    { id: 'compass-city-plan-2040-10', name: "Key Areas of Change", group: "City Plan 2040", geometry: 'Polygon', features: 7, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/10', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/149' },
    { id: 'compass-city-plan-2040-12', name: "LVMF Protected Vistas", group: "City Plan 2040", geometry: 'Polygon', features: 43, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/12', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/150' },
    { id: 'compass-city-plan-2040-13', name: "LVMF Protected Silhouettes", group: "City Plan 2040", geometry: 'Polygon', features: 3, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/13', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/151' },
    { id: 'compass-city-plan-2040-15', name: "Monument Views and Setting", group: "City Plan 2040", geometry: 'Polygon', features: 6, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/15' },
    { id: 'compass-city-plan-2040-16', name: "Principal Shopping Centres", group: "City Plan 2040", geometry: 'Polygon', features: 4, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/16' },
    { id: 'compass-city-plan-2040-17', name: "Riverside Walkway", group: "City Plan 2040", geometry: 'Line', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/17' },
    { id: 'compass-city-plan-2040-18', name: "Safeguarded Wharf", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/18', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/156' },
    { id: 'compass-city-plan-2040-19', name: "Site of Metropolitan Importance for Nature Conservation", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/19', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/153' },
    { id: 'compass-city-plan-2040-20', name: "St Pauls Heights Policy Area", group: "City Plan 2040", geometry: 'Polygon', features: 4, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/20', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/157' },
    { id: 'compass-city-plan-2040-22', name: "Tall Buildings Policy Area", group: "City Plan 2040", geometry: 'Polygon', features: 3, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/22', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/158' },
    { id: 'compass-city-plan-2040-23', name: "Broadgate Tall Building Site", group: "City Plan 2040", geometry: 'Line', features: 3, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/23', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/141' },
    { id: 'compass-city-plan-2040-24', name: "City Cluster - Tall Building Contours", group: "City Plan 2040", geometry: 'Line', features: 22, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/24', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/143' },
    { id: 'compass-city-plan-2040-25', name: "Fleet Street Valley - Tall Building Contours", group: "City Plan 2040", geometry: 'Line', features: 16, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/25' },
    { id: 'compass-city-plan-2040-27', name: "The Temples", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/27', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/159' },
    { id: 'compass-city-plan-2040-28', name: "Tower of London World Heritage Site", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/28', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/160' },
    { id: 'compass-city-plan-2040-29', name: "Tower of London WHS Local Setting Area", group: "City Plan 2040", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_City_Plan_2040/MapServer/29', dataUrl: COMPASS_SERVICES + '/INSPIRE/MapServer/161' },
    { id: 'compass-local-plan-supp-guidance-0', name: "Open Space Audit", group: "Local Plan Supplementary Guidance", geometry: 'Polygon', features: 573, url: COMPASS_SERVICES + '/COMPASS_Planning_Local_Plan_Supp_Guidance/MapServer/0' },
    { id: 'compass-local-plan-supp-guidance-1', name: "St Pauls Depth", group: "Local Plan Supplementary Guidance", geometry: 'Polygon', features: 7, url: COMPASS_SERVICES + '/COMPASS_Planning_Local_Plan_Supp_Guidance/MapServer/1' },
    { id: 'compass-local-plan-supp-guidance-2', name: "Protected Squares", group: "Local Plan Supplementary Guidance", geometry: 'Polygon', features: 3, url: COMPASS_SERVICES + '/COMPASS_Planning_Local_Plan_Supp_Guidance/MapServer/2' },
    { id: 'compass-local-plan-supp-guidance-3', name: "Smoke Control Orders", group: "Local Plan Supplementary Guidance", geometry: 'Polygon', features: 14, url: COMPASS_SERVICES + '/COMPASS_Planning_Local_Plan_Supp_Guidance/MapServer/3' },
    { id: 'compass-local-plan-supp-guidance-4', name: "Tall Buildings", group: "Local Plan Supplementary Guidance", geometry: 'Polygon', features: 98, url: COMPASS_SERVICES + '/COMPASS_Planning_Local_Plan_Supp_Guidance/MapServer/4' },
    { id: 'compass-local-plan-supp-guidance-5', name: "Barbican and Golden Lane Neighbourhood Area", group: "Local Plan Supplementary Guidance", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_Planning_Local_Plan_Supp_Guidance/MapServer/5' },
    { id: 'compass-historic-environment-0', name: "Protected Trees", group: "Historic Environment", geometry: 'Point', features: 34, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/0' },
    { id: 'compass-historic-environment-4', name: "Listed Buildings", group: "Historic Environment", geometry: 'Polygon', features: 614, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/4' },
    { id: 'compass-historic-environment-5', name: "Scheduled Ancient Monuments", group: "Historic Environment", geometry: 'Polygon', features: 50, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/5' },
    { id: 'compass-historic-environment-2', name: "Conservation Areas", group: "Historic Environment", geometry: 'Polygon', features: 28, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/2' },
    { id: 'compass-historic-environment-1', name: "Smoke Control Orders", group: "Historic Environment", geometry: 'Polygon', features: 14, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/1' },
    { id: 'compass-historic-environment-3', name: "Historic Parks Gardens", group: "Historic Environment", geometry: 'Polygon', features: 5, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/3' },
    { id: 'compass-historic-environment-6', name: "Tower of London WHS Local Setting Area", group: "Historic Environment", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_Planning_Historic_Environment/MapServer/6' },
    { id: 'compass-boundaryline-1', name: "City of London Ward Boundaries", group: "Boundaries", geometry: 'Polygon', features: 25, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/1' },
    { id: 'compass-boundaryline-2', name: "Wards outside London", group: "Boundaries", geometry: 'Polygon', features: 341, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/2' },
    { id: 'compass-boundaryline-3', name: "London Wards", group: "Boundaries", geometry: 'Polygon', features: 657, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/3' },
    { id: 'compass-boundaryline-5', name: "Parliament constituencies outside London", group: "Boundaries", geometry: 'Polygon', features: 25, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/5' },
    { id: 'compass-boundaryline-6', name: "Parliamentary Constituencies GL", group: "Boundaries", geometry: 'Polygon', features: 73, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/6' },
    { id: 'compass-boundaryline-7', name: "UK Local Authorities", group: "Boundaries", geometry: 'Polygon', features: 363, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/7' },
    { id: 'compass-boundaryline-8', name: "Greater London", group: "Boundaries", geometry: 'Polygon', features: 1, url: COMPASS_SERVICES + '/COMPASS_Boundaryline/MapServer/8' }
]

const COMPASS_GROUPS = ['City Plan 2040', 'Local Plan Supplementary Guidance', 'Historic Environment', 'Boundaries']

// What a connection returns. Ids are unique across catalogues, because a layer is stored once in
// the shared collection, keyed by its id.
const CATALOGUES = {
  compass: COMPASS_LAYERS,
  // A consultant's study data: what the commissioned evidence step offers by default. Invented.
  evidence: [
    { id: 'housing-completions', name: 'Housing completions 2020–2025', group: 'Housing delivery assessment', geometry: 'Point', features: 148 },
    { id: 'housing-capacity-sites', name: 'Housing capacity sites', group: 'Housing delivery assessment', geometry: 'Polygon', features: 36 },
    { id: 'infrastructure-capacity', name: 'Infrastructure capacity areas', group: 'Housing delivery assessment', geometry: 'Polygon', features: 9 },
    { id: 'surface-water-flood-risk', name: 'Surface water flood risk', group: 'Housing delivery assessment', geometry: 'Polygon', features: 212 },
    { id: 'air-quality-focus-areas', name: 'Air quality focus areas', group: 'Housing delivery assessment', geometry: 'Polygon', features: 6 }
  ]
}

// Which catalogue a connection returns: COMPASS for any address on the City's mapping server,
// otherwise the place's own default (COMPASS for the starting points, the consultant's data for
// commissioned evidence).
function catalogueFor (connection, fallback) {
  if (!connection) return fallback
  try {
    if (new URL(connection.endpoint).host === COMPASS_HOST) return 'compass'
  } catch (error) {}
  return fallback
}

const ALL_CATALOGUE_LAYERS = CATALOGUES.compass.concat(CATALOGUES.evidence)

function getGisServiceType (value) {
  return GIS_SERVICE_TYPES.find(type => type.value === value)
}

function getCatalogue (name) {
  return CATALOGUES[name] || []
}

function getCatalogueLayer (id) {
  return ALL_CATALOGUE_LAYERS.find(layer => layer.id === id)
}

// Where a layer was added from, as people read it. An origin is a short code so it can be
// added and removed without duplicating text: 'starting-points:<variant>' (or
// 'starting-points:scoping', Make your plan's scoping activities) or 'commissioned'.
function describeOrigin (origin) {
  if (origin === 'starting-points:prefilled') return 'Starting points (pre-filled)'
  if (origin === 'starting-points:blank') return 'Starting points (blank)'
  if (origin === 'starting-points:scoping') return 'Scoping activities (Make your plan)'
  if (origin === 'commissioned') return 'Commissioned evidence'
  if (origin === 'library') return 'GIS layer library'
  return origin
}

function seedLayer (id, type, origin) {
  return Object.assign({}, getCatalogueLayer(id), {
    type,
    origins: [origin],
    policyRefs: (SEED_POLICY_REFS[id] || []).slice(),
    chapters: (SEED_CHAPTERS[id] || []).slice()
  })
}

// The whole chapters (policy areas, as named in app/data/policies.js) each seeded layer starts
// connected to, as well as any single policies below.
const SEED_CHAPTERS = {
  'compass-historic-environment-2': ['Heritage and Tall Buildings'],
  'housing-completions': ['Housing'],
  'housing-capacity-sites': ['Housing']
}

// The policies each seeded layer starts linked to, as the GIS layer library shows them. Refs are
// the City Plan 2040's, as in app/data/policies.js.
const SEED_POLICY_REFS = {
  'compass-historic-environment-2': ['HE1'],
  'compass-city-plan-2040-16': ['RE1'],
  'compass-city-plan-2040-22': ['S12'],
  'compass-city-plan-2040-13': ['S13'],
  'housing-completions': ['S3'],
  'housing-capacity-sites': ['HS1']
}

// The collection's starting state: the five COMPASS layers the pre-filled starting points bring
// in, and two from the housing delivery assessment the commissioned evidence prototype opens on.
const PREFILLED_PLAN_LAYERS = [
  'compass-historic-environment-2',
  'compass-city-plan-2040-10',
  'compass-city-plan-2040-16',
  'compass-city-plan-2040-22',
  'compass-city-plan-2040-13'
]

function startingGisLayers () {
  return PREFILLED_PLAN_LAYERS.map(id => seedLayer(id, 'plan', 'starting-points:prefilled'))
    .concat([
      seedLayer('housing-completions', 'evidence', 'commissioned'),
      seedLayer('housing-capacity-sites', 'evidence', 'commissioned')
    ])
}

// The ids startingGisLayers gives the commissioned evidence, so its reset can put them back.
const COMMISSIONED_SEED_LAYERS = ['housing-completions', 'housing-capacity-sites']

module.exports = {
  COMPASS_SERVICES,
  COMPASS_GROUPS,
  PREFILLED_PLAN_LAYERS,
  catalogueFor,
  GIS_SERVICE_TYPES,
  LAYER_TYPES,
  getGisServiceType,
  getCatalogue,
  getCatalogueLayer,
  describeOrigin,
  startingGisLayers,
  COMMISSIONED_SEED_LAYERS
}

// --- Maps --------------------------------------------------------------------------------
//
// The inspector screens (Gateway 2 progress check, Examination – inspector view) show a fixed
// set of COMPASS layers for each policy area, chosen for this prototype. They are static: they
// don't come from the session's shared collection, so what testers add elsewhere doesn't change
// them. Each carries its own Plan/Evidence tag.
const MAP_LAYERS_BY_AREA = {
  'Health, inclusion and safety': [
    ['compass-boundaryline-1', 'evidence'],
    ['compass-city-plan-2040-8', 'plan'],
    ['compass-local-plan-supp-guidance-0', 'evidence'],
    ['compass-local-plan-supp-guidance-3', 'plan']
  ],
  Housing: [
    ['compass-city-plan-2040-8', 'plan'],
    ['compass-city-plan-2040-10', 'plan'],
    ['compass-local-plan-supp-guidance-5', 'plan'],
    ['compass-boundaryline-1', 'evidence']
  ],
  Infrastructure: [
    ['compass-city-plan-2040-7', 'plan'],
    ['compass-city-plan-2040-4', 'plan'],
    ['compass-city-plan-2040-10', 'plan'],
    ['compass-boundaryline-1', 'evidence']
  ],
  Design: [
    ['compass-local-plan-supp-guidance-4', 'evidence'],
    ['compass-city-plan-2040-25', 'plan'],
    ['compass-historic-environment-2', 'plan'],
    ['compass-local-plan-supp-guidance-2', 'plan']
  ],
  Offices: [
    ['compass-city-plan-2040-24', 'plan'],
    ['compass-city-plan-2040-10', 'plan'],
    ['compass-city-plan-2040-22', 'plan']
  ],
  Retail: [
    ['compass-city-plan-2040-16', 'plan'],
    ['compass-city-plan-2040-10', 'plan']
  ],
  'Culture and visitors': [
    ['compass-city-plan-2040-15', 'plan'],
    ['compass-city-plan-2040-17', 'plan'],
    ['compass-city-plan-2040-28', 'plan'],
    ['compass-historic-environment-3', 'evidence']
  ],
  'Heritage and Tall Buildings': [
    ['compass-historic-environment-2', 'plan'],
    ['compass-historic-environment-4', 'evidence'],
    ['compass-historic-environment-5', 'evidence'],
    ['compass-city-plan-2040-22', 'plan'],
    ['compass-city-plan-2040-13', 'plan'],
    ['compass-city-plan-2040-28', 'plan'],
    ['compass-city-plan-2040-25', 'plan'],
    ['compass-city-plan-2040-20', 'plan'],
    ['compass-local-plan-supp-guidance-1', 'plan']
  ],
  'Open Spaces and Green Infrastructure': [
    ['compass-local-plan-supp-guidance-0', 'evidence'],
    ['compass-local-plan-supp-guidance-2', 'plan'],
    ['compass-historic-environment-3', 'evidence'],
    ['compass-historic-environment-0', 'evidence']
  ],
  'Climate Resilience': [
    ['compass-city-plan-2040-3', 'plan'],
    ['compass-local-plan-supp-guidance-3', 'plan'],
    ['compass-local-plan-supp-guidance-0', 'evidence'],
    ['compass-city-plan-2040-17', 'plan']
  ],
  Transport: [
    ['compass-city-plan-2040-6', 'plan'],
    ['compass-city-plan-2040-7', 'plan'],
    ['compass-city-plan-2040-17', 'plan']
  ]
}

function getMapLayersForArea (area) {
  return (MAP_LAYERS_BY_AREA[area] || [])
    .map(([id, type]) => {
      const layer = getCatalogueLayer(id)
      return layer ? Object.assign({}, layer, { type }) : null
    })
    .filter(Boolean)
}

// Made-up shapes for the invented layers, which have no real data. Deterministic, so a layer
// looks the same every time: a small seeded generator (mulberry32) places points, or small
// rectangles for polygon layers, inside the City. Every feature says it is illustrative.
const CITY_BOUNDS = { west: -0.1120, east: -0.0745, south: 51.5085, north: 51.5215 }

function seededRandom (text) {
  let seed = 0
  for (let index = 0; index < text.length; index++) seed = (seed * 31 + text.charCodeAt(index)) | 0
  return function () {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generateIllustrativeGeoJSON (layer) {
  const random = seededRandom(layer.id)
  const width = CITY_BOUNDS.east - CITY_BOUNDS.west
  const height = CITY_BOUNDS.north - CITY_BOUNDS.south
  const features = []
  for (let index = 0; index < layer.features; index++) {
    const x = CITY_BOUNDS.west + random() * width
    const y = CITY_BOUNDS.south + random() * height
    let geometry
    if (layer.geometry === 'Point') {
      geometry = { type: 'Point', coordinates: [round(x), round(y)] }
    } else {
      const w = 0.0006 + random() * 0.0018
      const h = 0.0004 + random() * 0.0012
      geometry = {
        type: 'Polygon',
        coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => [round(a), round(b)])]
      }
    }
    features.push({
      type: 'Feature',
      id: index + 1,
      geometry,
      properties: { name: layer.name + ' ' + (index + 1), illustrative: true }
    })
  }
  return { type: 'FeatureCollection', illustrative: true, features }
}

function round (value) {
  return Math.round(value * 1e6) / 1e6
}

module.exports.getMapLayersForArea = getMapLayersForArea
module.exports.generateIllustrativeGeoJSON = generateIllustrativeGeoJSON

// --- GIS layer library -----------------------------------------------------------------------
//
// What the library (/plan/sources/gis-layers) shows about a layer beyond what its map server says.
// A layer's name, folder, geometry, feature count and data address are real (see COMPASS_LAYERS);
// THE DESCRIPTIONS, VERSIONS, DATES AND CONSULTATIONS BELOW ARE INVENTED FOR THE PROTOTYPE. The
// City's server publishes none of them. Versions are newest first; dates are ISO.
const PUBLISHED_WITH = [
  'Scoping consultation',
  'Consultation on proposed plan content and evidence',
  'Consultation on the proposed local plan'
]

const LAYER_DETAILS = {
  'compass-city-plan-2040-22': {
    description: 'The areas the City Plan 2040 identifies as appropriate for tall buildings, with the contours that limit their height.',
    versions: [
      { version: '1.1.0', created: '2025-02-01', publishedWith: 'Consultation on proposed plan content and evidence' },
      { version: '1.0.0', created: '2024-02-01', publishedWith: 'Scoping consultation' }
    ]
  },
  'compass-city-plan-2040-25': {
    description: 'The contours that limit the height of tall buildings in the Fleet Street Valley.',
    versions: [
      { version: '1.1.0', created: '2025-02-01', publishedWith: 'Consultation on proposed plan content and evidence' },
      { version: '1.0.0', created: '2024-02-01', publishedWith: 'Scoping consultation' }
    ]
  },
  'compass-city-plan-2040-13': {
    description: 'The protected silhouettes of St Paul\'s Cathedral and the Tower of London from the London View Management Framework viewpoints.',
    versions: [{ version: '1.0.0', created: '2024-02-01', publishedWith: 'Scoping consultation' }]
  },
  'compass-city-plan-2040-16': {
    description: 'The boundaries of the City\'s Principal Shopping Centres, where retail and active frontages are protected.',
    versions: [
      { version: '2.0.0', created: '2025-03-14', publishedWith: 'Consultation on proposed plan content and evidence' },
      { version: '1.0.0', created: '2024-01-22', publishedWith: 'Scoping consultation' }
    ]
  },
  'compass-city-plan-2040-10': {
    description: 'The Key Areas of Change, where the plan expects the most significant development over its period.',
    versions: [{ version: '1.0.0', created: '2025-03-14', publishedWith: 'Consultation on proposed plan content and evidence' }]
  },
  'compass-city-plan-2040-8': {
    description: 'The City\'s identified residential areas, where new housing is focused and residential amenity protected.',
    versions: [{ version: '1.0.0', created: '2024-02-01', publishedWith: 'Scoping consultation' }]
  },
  'compass-historic-environment-2': {
    description: 'The City\'s 28 conservation areas, as designated.',
    versions: [
      { version: '3.2.0', created: '2025-06-30', publishedWith: null },
      { version: '3.1.0', created: '2024-02-01', publishedWith: 'Scoping consultation' }
    ]
  },
  'housing-completions': {
    description: 'Net housing completions recorded across the City from 2020 to 2025, from the housing delivery assessment.',
    versions: [{ version: '1.0.0', created: '2025-09-12', publishedWith: null }]
  },
  'housing-capacity-sites': {
    description: 'Sites the housing delivery assessment found to have capacity for new homes over the plan period.',
    versions: [
      { version: '1.1.0', created: '2025-10-03', publishedWith: null },
      { version: '1.0.0', created: '2025-09-12', publishedWith: null }
    ]
  }
}

module.exports.PUBLISHED_WITH = PUBLISHED_WITH
module.exports.LAYER_DETAILS = LAYER_DETAILS
