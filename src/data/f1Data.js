import { parseToon } from '../utils/toon.js'
import { TRACK_ROUTES } from './trackRoutes.js'

const trackToons = import.meta.glob('../Tracks/*/*.toon', { query: '?raw', eager: true, import: 'default' })
const trackPngs = import.meta.glob('../Tracks/*/*.png', { eager: true, import: 'default' })

const carToons = import.meta.glob('../Teams/*/Cars/*.toon', { query: '?raw', eager: true, import: 'default' })
const carPngs = import.meta.glob('../Teams/*/Cars/*.png', { eager: true, import: 'default' })

const driverToons = import.meta.glob('../Teams/*/*/*.toon', { query: '?raw', eager: true, import: 'default' })
const driverPngs = import.meta.glob('../Teams/*/*/*.png', { eager: true, import: 'default' })

const tirePngs = import.meta.glob('../Tires/*.png', { eager: true, import: 'default' })

export const TEAM_COLORS = {
  mercedes_amg_petronas: '#00D2BE',
  scuderia_ferrari: '#E8002D',
  oracle_red_bull_racing: '#3671C6',
  mclaren_mastercard: '#FF8000',
  bwt_alpine: '#0093CC',
  atlassian_williams: '#64C4FF',
  visa_cash_app_racing_bulls: '#6692FF',
  tgr_haas: '#B6BABD',
  audi_revolut: '#F50537',
  aston_martin_aramco: '#229971',
  cadillac: '#D4AF37',
}

export const TEAM_TEXT_COLORS = {
  mercedes_amg_petronas: '#11111b',
  scuderia_ferrari: '#ffffff',
  oracle_red_bull_racing: '#ffffff',
  mclaren_mastercard: '#11111b',
  bwt_alpine: '#ffffff',
  atlassian_williams: '#11111b',
  visa_cash_app_racing_bulls: '#11111b',
  tgr_haas: '#11111b',
  audi_revolut: '#ffffff',
  aston_martin_aramco: '#ffffff',
  cadillac: '#11111b',
}

export const TEAM_ACCENTS = {
  mercedes_amg_petronas: '#181825',
  scuderia_ferrari: '#f9e2af',
  oracle_red_bull_racing: '#f9e2af',
  mclaren_mastercard: '#181825',
  bwt_alpine: '#FF87BC',
  atlassian_williams: '#1e3a8a',
  visa_cash_app_racing_bulls: '#ffffff',
  tgr_haas: '#E8002D',
  audi_revolut: '#ffffff',
  aston_martin_aramco: '#a6e3a1',
  cadillac: '#11111b',
}

function getTireUrl(name) {
  return tirePngs[`../Tires/${name}.png`] || ''
}

export const TIRES = {
  soft: {
    id: 'soft',
    name: 'Soft',
    code: 'S',
    color: '#f38ba8',
    image: getTireUrl('soft'),
    dryGrip: 1.07,
    wetGrip: 0.34,
    wearPerLap: 3.9,
    condition: 'Dry',
  },
  medium: {
    id: 'medium',
    name: 'Medium',
    code: 'M',
    color: '#f9e2af',
    image: getTireUrl('medium'),
    dryGrip: 1.01,
    wetGrip: 0.38,
    wearPerLap: 2.35,
    condition: 'Dry',
  },
  hard: {
    id: 'hard',
    name: 'Hard',
    code: 'H',
    color: '#cdd6f4',
    image: getTireUrl('hard'),
    dryGrip: 0.96,
    wetGrip: 0.41,
    wearPerLap: 1.45,
    condition: 'Dry',
  },
  intermediate: {
    id: 'intermediate',
    name: 'Inter',
    code: 'I',
    color: '#a6e3a1',
    image: getTireUrl('intermediate'),
    dryGrip: 0.78,
    wetGrip: 0.97,
    wearPerLap: 2.6,
    condition: 'Damp / Light Rain',
  },
  wet: {
    id: 'wet',
    name: 'Full Wet',
    code: 'W',
    color: '#89b4fa',
    image: getTireUrl('wet'),
    dryGrip: 0.64,
    wetGrip: 1.03,
    wearPerLap: 2.1,
    condition: 'Heavy Rain',
  },
}

export const TIRE_LIST = Object.values(TIRES)

function orientRoute(points, direction) {
  if (!points || points.length < 3) return []
  let area = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    area += x1 * y2 - x2 * y1
  }
  // In screen coordinates (y down), positive shoelace area is clockwise
  const isClockwise = area > 0
  if (direction === 'counter-clockwise' && isClockwise) {
    return [...points].reverse()
  }
  if (direction === 'clockwise' && !isClockwise) {
    return [...points].reverse()
  }
  return points
}

export function loadTracks() {
  const list = []
  for (const [path, raw] of Object.entries(trackToons)) {
    const parts = path.split('/')
    const folder = parts[parts.length - 2]
    const data = parseToon(raw)
    const imageUrl = trackPngs[`../Tracks/${folder}/${data.image}`] || ''
    const route = orientRoute(TRACK_ROUTES[folder] || [], data.direction)

    list.push({
      folder,
      id: data.id,
      name: data.name,
      country: data.country,
      location: data.location,
      image: imageUrl,
      turns: Number(data.turns || 15),
      round: data.round != null ? Number(data.round) : null,
      date: data.date || '',
      sprint: Boolean(data.sprint),
      homologationPending: Boolean(data.homologation_pending),
      laps: Number(data.laps || 55),
      rain: data.rain || { chance: '10%', min_percent: 10, max_percent: 10 },
      direction: data.direction || 'clockwise',
      speedTrap: data.speed_trap || 'pit straight',
      sectors: Array.isArray(data.sectors) ? data.sectors : [],
      zones: Array.isArray(data.zones) ? data.zones : [],
      route,
    })
  }

  return list.sort((a, b) => {
    if (a.round != null && b.round != null) return a.round - b.round
    if (a.round != null) return -1
    if (b.round != null) return 1
    return a.name.localeCompare(b.name)
  })
}

export function loadTeamsAndDrivers() {
  const driversByKey = {}
  for (const [path, raw] of Object.entries(driverToons)) {
    const parts = path.split('/')
    const teamFolder = parts[parts.length - 3]
    const driverFolder = parts[parts.length - 2]
    if (driverFolder === 'Cars') continue
    const data = parseToon(raw)
    const imgUrl = driverPngs[`../Teams/${teamFolder}/${driverFolder}/${data.image}`] || ''
    driversByKey[`${teamFolder}/${driverFolder}`] = {
      folder: driverFolder,
      teamFolder,
      id: data.id,
      name: data.name,
      number: data.number,
      team: data.team,
      seat: Number(data.seat || 1),
      image: imgUrl,
      ratings: data.ratings || {},
    }
  }

  const teams = []
  const drivers = []

  for (const [path, raw] of Object.entries(carToons)) {
    const parts = path.split('/')
    const teamFolder = parts[parts.length - 3]
    const data = parseToon(raw)
    const liv = data.liveries || {}
    const liveries = {
      front: liv.front ? carPngs[`../Teams/${teamFolder}/Cars/${liv.front}`] || '' : '',
      left: liv.left ? carPngs[`../Teams/${teamFolder}/Cars/${liv.left}`] || '' : '',
      top: liv.top ? carPngs[`../Teams/${teamFolder}/Cars/${liv.top}`] || '' : '',
      right: liv.right ? carPngs[`../Teams/${teamFolder}/Cars/${liv.right}`] || '' : '',
    }

    const teamDrivers = (data.drivers || [])
      .map((dFolder) => driversByKey[`${teamFolder}/${dFolder}`])
      .filter(Boolean)

    const teamObj = {
      folder: teamFolder,
      id: data.id,
      name: data.name,
      color: TEAM_COLORS[data.id] || '#cba6f7',
      car: data.car || { aero: 80, engine: 80, chassis: 80, avg: 80 },
      liveries,
      drivers: teamDrivers,
    }
    teams.push(teamObj)

    for (const d of teamDrivers) {
      drivers.push({
        ...d,
        teamId: teamObj.id,
        teamColor: teamObj.color,
        car: teamObj.car,
      })
    }
  }

  teams.sort((a, b) => (b.car?.avg || 0) - (a.car?.avg || 0))
  return { teams, drivers }
}

function getRouteTransform(route) {
  if (!route || route.length < 3) {
    return { minX: 0, minY: 0, scale: 1, offsetX: 80, offsetY: 45 }
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [nx, ny] of route) {
    const x = nx * 160
    const y = ny * 90
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  const w = Math.max(1, maxX - minX)
  const h = Math.max(1, maxY - minY)
  const targetW = 138
  const targetH = 74
  const scale = Math.min(targetW / w, targetH / h)
  const offsetX = (160 - w * scale) / 2
  const offsetY = (90 - h * scale) / 2
  return { minX, minY, scale, offsetX, offsetY }
}

function projectPoint(pt, tf) {
  return [
    tf.offsetX + (pt[0] * 160 - tf.minX) * tf.scale,
    tf.offsetY + (pt[1] * 90 - tf.minY) * tf.scale,
  ]
}

function catmullRomClosedPath(pts) {
  if (!pts.length) return ''
  const n = pts.length
  let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[(i + 2) % n]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`
  }
  return `${d} Z`
}

function buildSubPolyline(pts, startFrac, endFrac) {
  const n = pts.length
  const iStart = Math.floor(startFrac * n)
  const iEnd = Math.floor(endFrac * n)
  const seg = []
  for (let i = iStart; i <= iEnd; i++) {
    const p = pts[((i % n) + n) % n]
    seg.push(`${p[0].toFixed(2)},${p[1].toFixed(2)}`)
  }
  return seg.join(' ')
}

function getNormalOffset(pts, frac, dist = 3.6) {
  const n = pts.length
  const i = Math.floor(((frac % 1) + 1) % 1 * n) % n
  const pPrev = pts[(i - 1 + n) % n]
  const pCurr = pts[i]
  const pNext = pts[(i + 1) % n]
  const dx = pNext[0] - pPrev[0]
  const dy = pNext[1] - pPrev[1]
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  return {
    x: pCurr[0],
    y: pCurr[1],
    ox: pCurr[0] + nx * dist,
    oy: pCurr[1] + ny * dist,
    nx,
    ny,
  }
}

function findBestStraightWindows(pts, count) {
  const n = pts.length
  // Score straightness of each point using 6-step chord dot product
  const scores = pts.map((_, i) => {
    const a = pts[(i - 4 + n) % n]
    const b = pts[i]
    const c = pts[(i + 4) % n]
    const v1x = b[0] - a[0]
    const v1y = b[1] - a[1]
    const v2x = c[0] - b[0]
    const v2y = c[1] - b[1]
    const m1 = Math.hypot(v1x, v1y) || 1
    const m2 = Math.hypot(v2x, v2y) || 1
    return (v1x * v2x + v1y * v2y) / (m1 * m2)
  })

  // Always prefer main start/finish straight first, then well-separated straight peaks
  const peaks = [0.05]
  const stepCandidates = []
  for (let i = 0; i < n; i++) {
    const frac = i / n
    stepCandidates.push({ frac, score: scores[i] })
  }
  stepCandidates.sort((a, b) => b.score - a.score)

  for (const cand of stepCandidates) {
    if (peaks.length >= Math.max(1, count)) break
    const farEnough = peaks.every((p) => {
      const diff = Math.abs(p - cand.frac)
      return Math.min(diff, 1 - diff) > 0.24
    })
    if (farEnough) peaks.push(cand.frac)
  }
  return peaks.slice(0, Math.max(1, count))
}

export function buildCircuitGeometry(route, track = null) {
  if (!route || route.length < 3) {
    return {
      pathD: '',
      startLine: null,
      pitLanePoints: '',
      drsSegments: [],
      drsDetections: [],
      speedTrap: null,
      sectorMarkers: [],
      pts: [],
    }
  }
  const tf = getRouteTransform(route)
  const pts = route.map((p) => projectPoint(p, tf))
  const pathD = catmullRomClosedPath(pts)

  // Start/finish line
  const stLineInfo = getNormalOffset(pts, 0, 3.0)
  const startLine = {
    x1: stLineInfo.x - stLineInfo.nx * 2.8,
    y1: stLineInfo.y - stLineInfo.ny * 2.8,
    x2: stLineInfo.x + stLineInfo.nx * 2.8,
    y2: stLineInfo.y + stLineInfo.ny * 2.8,
  }

  // Pit lane bypass loop along start/finish straight
  const pitPts = []
  const pitSteps = 10
  for (let s = 0; s <= pitSteps; s++) {
    const frac = -0.05 + (s / pitSteps) * 0.1
    const edgeWeight = Math.sin((s / pitSteps) * Math.PI)
    const nOff = getNormalOffset(pts, frac, 3.4 * edgeWeight)
    pitPts.push(`${nOff.ox.toFixed(2)},${nOff.oy.toFixed(2)}`)
  }
  const pitLanePoints = pitPts.join(' ')

  // DRS Zones + Detection lines from track.zones count
  const zoneCount = Array.isArray(track?.zones) && track.zones.length > 0 ? track.zones.length : 2
  const windows = findBestStraightWindows(pts, zoneCount)
  const drsSegments = windows.map((centerFrac, idx) => ({
    zone: track?.zones?.[idx]?.zone || idx + 1,
    activation: track?.zones?.[idx]?.activation || `Zone ${idx + 1}`,
    points: buildSubPolyline(pts, centerFrac - 0.045, centerFrac + 0.065),
  }))
  const drsDetections = windows.map((centerFrac, idx) => {
    const det = getNormalOffset(pts, centerFrac - 0.065, 3.4)
    return {
      zone: track?.zones?.[idx]?.zone || idx + 1,
      x: det.x,
      y: det.y,
      ox: det.ox,
      oy: det.oy,
    }
  })

  // Speed trap gantry placed at end of primary DRS straight
  const trapPt = getNormalOffset(pts, windows[0] + 0.06, -4.4)
  const speedTrap = {
    x: trapPt.x,
    y: trapPt.y,
    gx1: trapPt.x - trapPt.nx * 2.4,
    gy1: trapPt.y - trapPt.ny * 2.4,
    gx2: trapPt.x + trapPt.nx * 2.4,
    gy2: trapPt.y + trapPt.ny * 2.4,
    ox: trapPt.ox,
    oy: trapPt.oy,
    label: track?.speedTrap || 'Speed Trap',
  }

  // Sector 1/2/3 split markers
  const sectorMarkers = [0.33, 0.67].map((f, idx) => {
    const info = getNormalOffset(pts, f, 3.6)
    return {
      label: `S${idx + 2}`,
      x1: info.x - info.nx * 2.1,
      y1: info.y - info.ny * 2.1,
      x2: info.x + info.nx * 2.1,
      y2: info.y + info.ny * 2.1,
      lx: info.ox,
      ly: info.oy,
    }
  })

  // Main straight Paddock & Pit Complex + opposite Grandstand ribbon for realistic F1 venue depth
  const paddockPts = []
  const grandstandPts = []
  for (let s = -4; s <= 5; s++) {
    const f = s * 0.008
    const pIn = getNormalOffset(pts, f, 6.2)
    const pOut = getNormalOffset(pts, f, -6.5)
    paddockPts.push(`${pIn.ox.toFixed(2)},${pIn.oy.toFixed(2)}`)
    grandstandPts.push(`${pOut.ox.toFixed(2)},${pOut.oy.toFixed(2)}`)
  }
  const paddockPoints = paddockPts.join(' ')
  const grandstandPoints = grandstandPts.join(' ')

  return {
    pathD,
    startLine,
    pitLanePoints,
    paddockPoints,
    grandstandPoints,
    drsSegments,
    drsDetections,
    speedTrap,
    sectorMarkers,
    pts,
    tf,
  }
}

export function interpolateCircuitPoint(route, progress, lateralOffset = 0) {
  if (!route || route.length < 2) return { x: 80, y: 45, angle: 0 }
  const tf = getRouteTransform(route)
  const n = route.length
  const wrapped = ((progress % 1) + 1) % 1
  const exactIdx = wrapped * n
  const i0 = Math.floor(exactIdx) % n
  const i1 = (i0 + 1) % n
  const iPrev = (i0 - 1 + n) % n
  const iNext2 = (i0 + 2) % n
  const t = exactIdx - Math.floor(exactIdx)

  const pPrev = projectPoint(route[iPrev], tf)
  const a = projectPoint(route[i0], tf)
  const b = projectPoint(route[i1], tf)
  const pNext2 = projectPoint(route[iNext2], tf)

  // Smoothed tangent across neighboring segments for natural human cornering rotation
  const tan0x = b[0] - pPrev[0]
  const tan0y = b[1] - pPrev[1]
  const tan1x = pNext2[0] - a[0]
  const tan1y = pNext2[1] - a[1]
  const tx = tan0x * (1 - t) + tan1x * t
  const ty = tan0y * (1 - t) + tan1y * t
  const mag = Math.hypot(tx, ty) || 1
  const nx = -ty / mag
  const ny = tx / mag
  const angle = (Math.atan2(ty, tx) * 180) / Math.PI

  return {
    x: a[0] + (b[0] - a[0]) * t + nx * lateralOffset,
    y: a[1] + (b[1] - a[1]) * t + ny * lateralOffset,
    angle,
  }
}

export function curvatureSpeedFactor(route, progress) {
  if (!route || route.length < 6) return 1
  const n = route.length
  const wrapped = ((progress % 1) + 1) % 1
  const idx = Math.floor(wrapped * n) % n
  const pPrev = route[(idx - 2 + n) % n]
  const pCurr = route[idx]
  const pNext = route[(idx + 2) % n]
  const v1x = pCurr[0] - pPrev[0]
  const v1y = pCurr[1] - pPrev[1]
  const v2x = pNext[0] - pCurr[0]
  const v2y = pNext[1] - pCurr[1]
  const m1 = Math.hypot(v1x, v1y) || 1
  const m2 = Math.hypot(v2x, v2y) || 1
  const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)))
  // dot = 1 on straight (~1.08), lower in hairpins (~0.66)
  return 0.66 + ((dot + 1) / 2) * 0.42
}
