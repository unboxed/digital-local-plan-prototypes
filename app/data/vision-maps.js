//
// Spatial monitoring (/plan/make/vision/monitoring/maps): example spatial data for the
// 2029/30 monitoring year, drawn with the shared GIS map (initGisMap) and listed in tables under
// it. ALL OF IT IS INVENTED AND ILLUSTRATIVE: the sites, completions, prior approvals, density
// areas and flood risk areas are rough shapes inside the City, not real boundaries or schemes.
// The one real layer is the City's "Identified Residential Areas" from COMPASS, fetched through
// the usual /gis-layers/:id/geojson route.
//
// The totals agree with the monitoring figures: homes completed add up to 126 (HOU1 for 2029/30)
// and office floorspace to 86,000 sq m (ECO1).
//
// Features carry `_fill` (a choropleth fill) and `_radius` (a point's size), which initGisMap
// reads and leaves out of the popup, as it does every property starting with "_".

const REAL_RESIDENTIAL_LAYER = 'compass-city-plan-2040-8'

// A rough rectangle as a GeoJSON polygon, from south-west to north-east corners.
function box (south, west, north, east) {
  return { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] }
}

function point (lat, lng) {
  return { type: 'Point', coordinates: [lng, lat] }
}

function feature (geometry, properties) {
  return { type: 'Feature', geometry, properties }
}

const ALLOCATIONS = [
  { ref: 'SA1', name: 'Former Museum of London and Bastion House, London Wall', use: 'Culture, offices and homes', capacity: '120 homes, 60,000 sq m', geometry: box(51.5172, -0.0975, 51.5184, -0.0955) },
  { ref: 'SA2', name: 'Smithfield General Market', use: 'Culture and leisure', capacity: '15,000 sq m', geometry: box(51.5180, -0.1045, 51.5192, -0.1022) },
  { ref: 'SA3', name: 'Fleet Street courts', use: 'Offices and justice', capacity: '45,000 sq m', geometry: box(51.5136, -0.1092, 51.5148, -0.1070) },
  { ref: 'SA4', name: 'Eastern Cluster tower site', use: 'Offices', capacity: '110,000 sq m', geometry: box(51.5138, -0.0828, 51.5150, -0.0808) },
  { ref: 'SA5', name: 'Mansell Street estate renewal', use: 'Homes', capacity: '160 homes', geometry: box(51.5114, -0.0762, 51.5128, -0.0745) },
  { ref: 'SA6', name: 'Upper Thames Street riverside', use: 'Offices and homes', capacity: '40 homes, 20,000 sq m', geometry: box(51.5094, -0.0965, 51.5103, -0.0935) }
]

// [site, homes (net), lat, lng, allocation or null, density (dph), in flood zone 3]
const HOUSING = [
  ['Mansell Street estate, phase 1', 52, 51.5121, -0.0753, 'SA5', 280, false],
  ['Middlesex Street', 31, 51.5160, -0.0772, null, 240, false],
  ['Golden Lane, Hatfield House extension', 18, 51.5208, -0.0945, null, 190, false],
  ['Fleet Street (office to homes)', 12, 51.5143, -0.1060, null, 310, false],
  ['Cloth Fair', 9, 51.5194, -0.1003, null, 95, false],
  ['Bread Street', 4, 51.5130, -0.0945, null, 70, false]
]

// [site, floorspace (sq m, net), lat, lng, allocation or null, use, in flood zone 3]
const EMPLOYMENT = [
  ['Eastern Cluster tower', 41000, 51.5144, -0.0818, 'SA4', 'Offices', false],
  ['London Wall Place retrofit', 18500, 51.5170, -0.0920, null, 'Offices', false],
  ['Moorgate', 11800, 51.5178, -0.0890, null, 'Offices', false],
  ['Fleet Street courts, offices', 9200, 51.5141, -0.1078, 'SA3', 'Offices', false],
  ['Cannon Street riverside', 5500, 51.5100, -0.0905, null, 'Offices', true]
]

// [address, homes, lat, lng, status, decided]
const PRIOR_APPROVALS = [
  ['Fleet Street', 12, 51.5143, -0.1060, 'Completed', 'March 2027'],
  ['Houndsditch', 24, 51.5170, -0.0800, 'Granted', 'September 2029'],
  ['Queen Victoria Street', 8, 51.5125, -0.0985, 'Granted', 'January 2030'],
  ['Gresham Street', 30, 51.5155, -0.0950, 'Refused', 'November 2029']
]

const DENSITY_BANDS = [
  { name: 'Under 30 dph', fill: '#9ecae1' },
  { name: '30 to 50 dph', fill: '#6baed6' },
  { name: '51 to 100 dph', fill: '#3182bd' },
  { name: '101 to 250 dph', fill: '#08519c' },
  { name: 'Over 250 dph', fill: '#08306b' }
]

function densityBand (dph) {
  if (dph < 30) return DENSITY_BANDS[0]
  if (dph <= 50) return DENSITY_BANDS[1]
  if (dph <= 100) return DENSITY_BANDS[2]
  if (dph <= 250) return DENSITY_BANDS[3]
  return DENSITY_BANDS[4]
}

// Median density of homes completed since 2025, by area.
const DENSITY_AREAS = [
  ['Barbican and Golden Lane', 190, box(51.5165, -0.1000, 51.5215, -0.0900)],
  ['Smithfield and Farringdon', 95, box(51.5160, -0.1080, 51.5210, -0.1000)],
  ['Fleet Valley and Temple', 160, box(51.5105, -0.1120, 51.5160, -0.1020)],
  ['St Paul’s and Cheapside', 70, box(51.5110, -0.1020, 51.5160, -0.0920)],
  ['Bank and Moorgate', 300, box(51.5110, -0.0920, 51.5165, -0.0840)],
  ['Eastern Cluster', 320, box(51.5110, -0.0840, 51.5190, -0.0790)],
  ['Aldgate and Portsoken', 260, box(51.5105, -0.0790, 51.5175, -0.0745)],
  ['Riverside', 85, box(51.5088, -0.1050, 51.5110, -0.0790)]
]

const FLOOD_AREAS = [
  ['Flood zone 3: Thames tidal, defended', 'Tidal', box(51.5082, -0.1120, 51.5097, -0.0750)],
  ['Surface water flood risk: Fleet Valley', 'Surface water', box(51.5132, -0.1062, 51.5158, -0.1040)],
  ['Surface water flood risk: Aldgate', 'Surface water', box(51.5128, -0.0782, 51.5142, -0.0764)],
  ['Surface water flood risk: Moorgate', 'Surface water', box(51.5168, -0.0905, 51.5180, -0.0885)]
]

function allocationName (ref) {
  const allocation = ALLOCATIONS.find(candidate => candidate.ref === ref)
  return allocation ? allocation.ref + ' ' + allocation.name : 'Not allocated (windfall)'
}

const LAYERS = [
  {
    id: 'allocations',
    name: 'Site allocations',
    description: 'Sites allocated in the City Plan 2040.',
    features: () => ALLOCATIONS.map(site => feature(site.geometry, { Allocation: site.ref, Site: site.name, 'Allocated for': site.use, Capacity: site.capacity }))
  },
  {
    id: 'housing',
    name: 'Housing completions 2029/30',
    description: 'Each scheme completed, sized by the number of homes.',
    features: () => HOUSING.map(([site, homes, lat, lng, allocation, dph]) => feature(point(lat, lng), {
      Site: site, 'Homes (net)': homes, Allocation: allocationName(allocation), Density: dph + ' dph', _radius: Math.round(4 + Math.sqrt(homes) * 1.6)
    }))
  },
  {
    id: 'employment',
    name: 'Employment floorspace completions 2029/30',
    description: 'Each scheme completed, sized by its floorspace.',
    features: () => EMPLOYMENT.map(([site, floorspace, lat, lng, allocation, use]) => feature(point(lat, lng), {
      Site: site, 'Floorspace (sq m, net)': floorspace.toLocaleString('en-GB'), Use: use, Allocation: allocationName(allocation), _radius: Math.round(4 + Math.sqrt(floorspace) / 18)
    }))
  },
  {
    id: 'density',
    name: 'Housing density by area',
    description: 'Median density of homes completed since 2025, in dwellings per hectare (dph).',
    features: () => DENSITY_AREAS.map(([area, dph, geometry]) => feature(geometry, { Area: area, 'Median density': dph + ' dph', Band: densityBand(dph).name, _fill: densityBand(dph).fill }))
  },
  {
    id: 'prior-approvals',
    name: 'Prior approvals: offices to homes',
    description: 'Applications for prior approval to change offices to homes, and what happened to them.',
    features: () => PRIOR_APPROVALS.map(([address, homes, lat, lng, status, decided]) => feature(point(lat, lng), { Address: address, Homes: homes, Status: status, Decided: decided }))
  },
  {
    id: 'flood',
    name: 'Flood risk',
    description: 'Flood zone 3 along the Thames, and areas at high risk of surface water flooding.',
    features: () => FLOOD_AREAS.map(([name, type, geometry]) => feature(geometry, { Area: name, Type: type }))
  }
]

function getLayerGeoJSON (id) {
  const layer = LAYERS.find(candidate => candidate.id === id)
  if (!layer) return null
  return { type: 'FeatureCollection', features: layer.features().map(item => Object.assign(item, { properties: Object.assign({ illustrative: true }, item.properties) })) }
}

module.exports = {
  REAL_RESIDENTIAL_LAYER,
  ALLOCATIONS,
  HOUSING,
  EMPLOYMENT,
  PRIOR_APPROVALS,
  DENSITY_BANDS,
  DENSITY_AREAS,
  FLOOD_AREAS,
  LAYERS,
  densityBand,
  allocationName,
  getLayerGeoJSON
}
