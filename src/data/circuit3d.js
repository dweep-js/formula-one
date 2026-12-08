import { getTrackElevationAt } from './regionalBackdrops.js'

export const TRACK_HALF_WIDTH_WORLD = 1.75
export const TRACK_KERB_HALF_WIDTH_WORLD = 2.15
export const MAX_CAR_LATERAL_WORLD = 0.92

const SAMPLE_COUNT = 240

function resampleUniformClosed(arr, count) {
  const n = arr.length
  if (n < 3) return arr
  const cum = [0]
  for (let i = 0; i < n; i++) {
    const a = arr[i]
    const b = arr[(i + 1) % n]
    cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  const tot = Math.max(1e-6, cum[n])
  const out = []
  let ptr = 0
  for (let k = 0; k < count; k++) {
    const target = (k / count) * tot
    while (ptr < n - 1 && cum[ptr + 1] < target) ptr++
    const seg = Math.max(1e-6, cum[ptr + 1] - cum[ptr])
    const t = (target - cum[ptr]) / seg
    const a = arr[ptr]
    const b = arr[(ptr + 1) % n]
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

/**
 * Cleans PNG-skeleton backtrack spikes and smooths tight kinks via
 * curvature-adaptive relaxation so every circuit has natural, unbroken curve transitions.
 */
function smoothWorldControlPoints(rawPts) {
  if (!rawPts || rawPts.length < 4) return rawPts || []
  let pts = rawPts.map(([x, y]) => [x, y])

  // Pass 1: collapse skeleton backtrack spikes & narrow finger loops
  for (let pass = 0; pass < 8; pass++) {
    const n = pts.length
    const next = []
    for (let i = 0; i < n; i++) {
      const a3 = pts[(i - 3 + n) % n]
      const a2 = pts[(i - 2 + n) % n]
      const a = pts[(i - 1 + n) % n]
      const b = pts[i]
      const c = pts[(i + 1) % n]
      const c2 = pts[(i + 2) % n]
      const c3 = pts[(i + 3) % n]
      const v1x = b[0] - a[0]
      const v1y = b[1] - a[1]
      const v2x = c[0] - b[0]
      const v2y = c[1] - b[1]
      const d1 = Math.hypot(v1x, v1y)
      const d2 = Math.hypot(v2x, v2y)
      const dot = (v1x * v2x + v1y * v2y) / Math.max(1e-6, d1 * d2)
      const span3 = Math.hypot(c3[0] - a3[0], c3[1] - a3[1])
      const arc3 =
        Math.hypot(a2[0] - a3[0], a2[1] - a3[1]) +
        Math.hypot(a[0] - a2[0], a[1] - a2[1]) +
        d1 +
        d2 +
        Math.hypot(c2[0] - c[0], c2[1] - c[1]) +
        Math.hypot(c3[0] - c2[0], c3[1] - c2[1])
      if (dot < -0.3 || (arc3 > 1e-3 && span3 < 0.35 * arc3)) {
        next.push([(a[0] + c[0]) * 0.5, (a[1] + c[1]) * 0.5])
      } else {
        next.push(b)
      }
    }
    pts = next
  }

  pts = resampleUniformClosed(pts, SAMPLE_COUNT)

  // Pass 2: curvature-adaptive relaxation (keeps straights crisp while smoothing tight corners)
  const minRadius = 4.2
  for (let iter = 0; iter < 64; iter++) {
    if (iter > 0 && iter % 9 === 0) {
      pts = resampleUniformClosed(pts, SAMPLE_COUNT)
    }
    const n = pts.length
    const next = Array.from({ length: n })
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n]
      const b = pts[i]
      const c = pts[(i + 1) % n]
      const v1x = b[0] - a[0]
      const v1y = b[1] - a[1]
      const v2x = c[0] - b[0]
      const v2y = c[1] - b[1]
      const d1 = Math.hypot(v1x, v1y)
      const d2 = Math.hypot(v2x, v2y)
      const ds = (d1 + d2) * 0.5
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / Math.max(1e-6, d1 * d2)))
      const angle = Math.acos(dot)
      const radius = angle > 1e-4 ? ds / angle : 9999
      const weight = dot < -0.15 ? 0.65 : radius < minRadius ? 0.5 : iter < 3 ? 0.14 : 0.0
      const midX = (a[0] + c[0]) * 0.5
      const midY = (a[1] + c[1]) * 0.5
      next[i] = [b[0] + (midX - b[0]) * weight, b[1] + (midY - b[1]) * weight]
    }
    pts = next
  }

  pts = resampleUniformClosed(pts, SAMPLE_COUNT)

  // Pass 3: light C1 corner polish after final uniform resample
  for (let p = 0; p < 3; p++) {
    const n = pts.length
    pts = pts.map((b, i) => {
      const a = pts[(i - 1 + n) % n]
      const c = pts[(i + 1) % n]
      const d1 = Math.hypot(b[0] - a[0], b[1] - a[1])
      const d2 = Math.hypot(c[0] - b[0], c[1] - b[1])
      const dot = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / Math.max(1e-6, d1 * d2)
      const w = dot < 0.96 ? 0.28 : 0.06
      return [b[0] + ((a[0] + c[0]) * 0.5 - b[0]) * w, b[1] + ((a[1] + c[1]) * 0.5 - b[1]) * w]
    })
  }
  return pts
}

function fitRouteToWorldXY(route) {
  if (!route || route.length < 3) return []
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
  const targetW = 122
  const targetH = 68
  const scale = Math.min(targetW / w, targetH / h)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2

  // World XY centered at (0, 0), with +Y pointing north (up)
  const rawWorld = route.map(([nx, ny]) => [(nx * 160 - cx) * scale, -(ny * 90 - cy) * scale])
  return smoothWorldControlPoints(rawWorld)
}

function smoothScalarArray(arr, passes = 2) {
  let cur = [...arr]
  const n = cur.length
  for (let p = 0; p < passes; p++) {
    const nxt = Array.from({ length: n })
    for (let i = 0; i < n; i++) {
      nxt[i] = 0.25 * cur[(i - 1 + n) % n] + 0.5 * cur[i] + 0.25 * cur[(i + 1) % n]
    }
    cur = nxt
  }
  return cur
}

function lerpHex(hexA, hexB, t) {
  const k = Math.max(0, Math.min(1, t))
  const a = parseInt(hexA.slice(1), 16)
  const b = parseInt(hexB.slice(1), 16)
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * k)
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k)
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * k)
  return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`
}

function findBestStraightWindows(samples, count) {
  const n = samples.length
  const scores = samples.map((_, i) => {
    const a = samples[(i - 6 + n) % n]
    const c = samples[(i + 6) % n]
    return a.tx * c.tx + a.ty * c.ty
  })
  const peaks = [0.05]
  const candidates = scores.map((score, i) => ({ frac: i / n, score })).sort((a, b) => b.score - a.score)
  for (const cand of candidates) {
    if (peaks.length >= Math.max(1, count)) break
    const farEnough = peaks.every((p) => {
      const d = Math.abs(p - cand.frac)
      return Math.min(d, 1 - d) > 0.24
    })
    if (farEnough) peaks.push(cand.frac)
  }
  return peaks.slice(0, Math.max(1, count))
}

/**
 * Builds the single-source-of-truth 3D centerline model for a circuit.
 * Both the 3D track mesh and all 22 car positions sample from this exact model.
 */
export function buildCircuit3DModel(track) {
  const route = track?.route || []
  if (route.length < 3) {
    return {
      folder: track?.folder || '',
      samples: [],
      drsRanges: [],
      pitPoints: [],
      highPoint: null,
      lowPoint: null,
      speedTrapSample: null,
      sectorSamples: [],
      countryLabel: (track?.country || 'GP').toUpperCase().slice(0, 10),
    }
  }

  const smoothXY = fitRouteToWorldXY(route)

  // Compute total arc length for curvature scaling
  let totalLen = 0
  for (let i = 0; i < smoothXY.length; i++) {
    const a = smoothXY[i]
    const b = smoothXY[(i + 1) % smoothXY.length]
    totalLen += Math.hypot(b[0] - a[0], b[1] - a[1])
  }
  totalLen = Math.max(1, totalLen)

  const rawSamples = []
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const frac = i / SAMPLE_COUNT
    const prev = smoothXY[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT]
    const curr = smoothXY[i]
    const next = smoothXY[(i + 1) % SAMPLE_COUNT]
    const dx = next[0] - prev[0]
    const dy = next[1] - prev[1]
    const mag = Math.hypot(dx, dy) || 1
    const tx = dx / mag
    const ty = dy / mag
    const ev = getTrackElevationAt(track?.folder, frac)
    const maxHeightWorld = Math.min(13.0, Math.max(4.5, 3.3 + (ev.elevDelta || 15) * 0.13))
    const wz = 1.6 + ev.normZ * maxHeightWorld
    rawSamples.push({
      idx: i,
      frac,
      wx: curr[0],
      wy: curr[1],
      wz,
      elevM: ev.elevM,
      normZ: ev.normZ,
      tx,
      ty,
      nx: -ty,
      ny: tx,
      angleDeg: (Math.atan2(-ty, tx) * 180) / Math.PI,
      isCorner: false,
      cornerSign: 0,
      wL: TRACK_HALF_WIDTH_WORLD,
      wR: TRACK_HALF_WIDTH_WORLD,
      kL: TRACK_KERB_HALF_WIDTH_WORLD,
      kR: TRACK_KERB_HALF_WIDTH_WORLD,
      inDrs: false,
    })
  }

  // Curvature-safe inner-edge clamping so tight hairpins NEVER fold or bow-tie
  const dsAvg = totalLen / SAMPLE_COUNT
  const rawWL = Array.from({ length: SAMPLE_COUNT })
  const rawWR = Array.from({ length: SAMPLE_COUNT })
  const rawKL = Array.from({ length: SAMPLE_COUNT })
  const rawKR = Array.from({ length: SAMPLE_COUNT })

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const prev = rawSamples[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT]
    const next = rawSamples[(i + 1) % SAMPLE_COUNT]
    const dot = Math.max(-1, Math.min(1, prev.tx * next.tx + prev.ty * next.ty))
    const cross = prev.tx * next.ty - prev.ty * next.tx
    const dAngle = Math.atan2(cross, dot)
    const kappa = dAngle / Math.max(0.12, 2 * dsAvg)

    rawSamples[i].isCorner = dot < 0.94
    rawSamples[i].cornerSign = cross >= 0 ? 1 : -1

    rawWL[i] = kappa > 0.04 ? Math.max(0.55, Math.min(TRACK_HALF_WIDTH_WORLD, 0.68 / kappa)) : TRACK_HALF_WIDTH_WORLD
    rawWR[i] = kappa < -0.04 ? Math.max(0.55, Math.min(TRACK_HALF_WIDTH_WORLD, 0.68 / -kappa)) : TRACK_HALF_WIDTH_WORLD
    rawKL[i] = kappa > 0.04 ? Math.max(0.75, Math.min(TRACK_KERB_HALF_WIDTH_WORLD, 0.78 / kappa)) : TRACK_KERB_HALF_WIDTH_WORLD
    rawKR[i] = kappa < -0.04 ? Math.max(0.75, Math.min(TRACK_KERB_HALF_WIDTH_WORLD, 0.78 / -kappa)) : TRACK_KERB_HALF_WIDTH_WORLD
  }

  const smWL = smoothScalarArray(rawWL, 3)
  const smWR = smoothScalarArray(rawWR, 3)
  const smKL = smoothScalarArray(rawKL, 3)
  const smKR = smoothScalarArray(rawKR, 3)
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    rawSamples[i].wL = Math.min(rawWL[i], smWL[i])
    rawSamples[i].wR = Math.min(rawWR[i], smWR[i])
  }

  // Exact geometric non-fold pass: guarantee left/right edges always advance monotonically along tangent
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const j = (i + 1) % SAMPLE_COUNT
      const a = rawSamples[i]
      const b = rawSamples[j]
      const minStep = dsAvg * 0.18
      const lDot = (b.wx + b.nx * b.wL - (a.wx + a.nx * a.wL)) * a.tx + (b.wy + b.ny * b.wL - (a.wy + a.ny * a.wL)) * a.ty
      if (lDot < minStep) {
        a.wL = Math.max(0.45, a.wL * 0.72)
        b.wL = Math.max(0.45, b.wL * 0.72)
      }
      const rDot = (b.wx - b.nx * b.wR - (a.wx - a.nx * a.wR)) * a.tx + (b.wy - b.ny * b.wR - (a.wy - a.ny * a.wR)) * a.ty
      if (rDot < minStep) {
        a.wR = Math.max(0.45, a.wR * 0.72)
        b.wR = Math.max(0.45, b.wR * 0.72)
      }
    }
  }

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    rawSamples[i].kL = Math.max(rawSamples[i].wL + 0.16, Math.min(rawKL[i], smKL[i]))
    rawSamples[i].kR = Math.max(rawSamples[i].wR + 0.16, Math.min(rawKR[i], smKR[i]))
  }
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const j = (i + 1) % SAMPLE_COUNT
      const a = rawSamples[i]
      const b = rawSamples[j]
      const minStep = dsAvg * 0.14
      const klDot = (b.wx + b.nx * b.kL - (a.wx + a.nx * a.kL)) * a.tx + (b.wy + b.ny * b.kL - (a.wy + a.ny * a.kL)) * a.ty
      if (klDot < minStep) {
        a.kL = Math.max(a.wL + 0.12, a.kL * 0.78)
        b.kL = Math.max(b.wL + 0.12, b.kL * 0.78)
      }
      const krDot = (b.wx - b.nx * b.kR - (a.wx - a.nx * a.kR)) * a.tx + (b.wy - b.ny * b.kR - (a.wy - a.ny * a.kR)) * a.ty
      if (krDot < minStep) {
        a.kR = Math.max(a.wR + 0.12, a.kR * 0.78)
        b.kR = Math.max(b.wR + 0.12, b.kR * 0.78)
      }
    }
  }

  // Mark DRS zone segments
  const zoneCount = Array.isArray(track?.zones) && track.zones.length > 0 ? track.zones.length : 2
  const windows = findBestStraightWindows(rawSamples, zoneCount)
  const drsRanges = windows.map((centerFrac, idx) => ({
    zone: track?.zones?.[idx]?.zone || idx + 1,
    start: centerFrac - 0.045,
    end: centerFrac + 0.065,
  }))
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const f = rawSamples[i].frac
    rawSamples[i].inDrs = drsRanges.some((r) => {
      const s = ((r.start % 1) + 1) % 1
      const e = ((r.end % 1) + 1) % 1
      return s <= e ? f >= s && f <= e : f >= s || f <= e
    })
  }

  // Pit lane bypass loop along start/finish straight at exact track height
  const pitPoints = []
  const pitWallPoints = []
  const pitSteps = 20
  for (let s = 0; s <= pitSteps; s++) {
    const frac = (((-0.065 + (s / pitSteps) * 0.13) % 1) + 1) % 1
    const edgeWeight = Math.sin((s / pitSteps) * Math.PI)
    const pt = interpolateSampleArray(rawSamples, frac, 3.05 * edgeWeight)
    const wallPt = interpolateSampleArray(rawSamples, frac, 2.25 * edgeWeight)
    pitPoints.push({ wx: pt.wx, wy: pt.wy, wz: pt.wz + 0.04 })
    pitWallPoints.push({ wx: wallPt.wx, wy: wallPt.wy, wz: wallPt.wz + 0.18 })
  }

  // Starting grid box coordinates behind s0
  const gridBoxes = []
  for (let g = 0; g < 10; g++) {
    const frac = (((-0.004 - g * 0.0038) % 1) + 1) % 1
    const lat = g % 2 === 0 ? 0.62 : -0.62
    const gpt = interpolateSampleArray(rawSamples, frac, lat)
    gridBoxes.push({ ...gpt, frac })
  }

  let highPoint = rawSamples[0]
  let lowPoint = rawSamples[0]
  for (const s of rawSamples) {
    if (s.wz > highPoint.wz) highPoint = s
    if (s.wz < lowPoint.wz) lowPoint = s
  }

  const speedTrapSample = interpolateSampleArray(rawSamples, (windows[0] || 0.05) + 0.06, 0)
  const sectorSamples = [0.33, 0.67].map((f, idx) => ({
    label: `S${idx + 2}`,
    ...interpolateSampleArray(rawSamples, f, 0),
  }))

  return {
    folder: track?.folder || '',
    samples: rawSamples,
    drsRanges,
    pitPoints,
    pitWallPoints,
    gridBoxes,
    highPoint,
    lowPoint,
    speedTrapSample,
    sectorSamples,
    countryLabel: (track?.country || 'GP').toUpperCase().slice(0, 10),
  }
}

function interpolateSampleArray(samples, progress, lateralOffsetWorld = 0) {
  const n = samples.length
  if (!n) {
    return { wx: 0, wy: 0, wz: 2, nx: 0, ny: 1, tx: 1, ty: 0, angleDeg: 0, elevM: 0 }
  }
  const safeProg = Number.isFinite(progress) ? progress : 0
  const wrapped = ((safeProg % 1) + 1) % 1
  const scaled = wrapped * n
  const i0 = Math.floor(scaled) % n
  const i1 = (i0 + 1) % n
  const t = scaled - Math.floor(scaled)
  const a = samples[i0]
  const b = samples[i1]

  const txRaw = a.tx + (b.tx - a.tx) * t
  const tyRaw = a.ty + (b.ty - a.ty) * t
  const mag = Math.hypot(txRaw, tyRaw) || 1
  const tx = txRaw / mag
  const ty = tyRaw / mag
  const nx = -ty
  const ny = tx

  const wx = a.wx + (b.wx - a.wx) * t + nx * lateralOffsetWorld
  const wy = a.wy + (b.wy - a.wy) * t + ny * lateralOffsetWorld
  const wz = a.wz + (b.wz - a.wz) * t
  const elevM = Math.round(a.elevM + (b.elevM - a.elevM) * t)

  return {
    wx,
    wy,
    wz,
    tx,
    ty,
    nx,
    ny,
    angleDeg: (Math.atan2(-ty, tx) * 180) / Math.PI,
    elevM,
  }
}

/**
 * Samples an exact 3D point on the track surface, strictly clamping lateral offset
 * inside the asphalt ribbon so cars never leave the track into non-track space.
 */
export function sample3DCircuitPoint(model3d, progress, lateralOffsetWorld = 0) {
  const safeLat = Math.max(
    -MAX_CAR_LATERAL_WORLD,
    Math.min(MAX_CAR_LATERAL_WORLD, Number.isFinite(lateralOffsetWorld) ? lateralOffsetWorld : 0),
  )
  return interpolateSampleArray(model3d?.samples || [], progress, safeLat)
}

/**
 * Projects a 3D world point (wx, wy, wz) through a perspective camera into 2D SVG (0..160 x 0..90).
 */
export function project3DPoint(wx, wy, wz, cam) {
  const dx = wx - cam.targetX
  const dy = wy - cam.targetY
  const dz = wz - cam.targetZ

  const cyaw = Math.cos(cam.yawRad)
  const syaw = Math.sin(cam.yawRad)
  const rx = dx * cyaw - dy * syaw
  const ry = dx * syaw + dy * cyaw
  const rz = dz

  const cp = Math.cos(cam.pitchRad)
  const sp = Math.sin(cam.pitchRad)

  const camRight = rx
  const camUp = ry * sp + rz * cp
  const depth = cam.camDist + ry * cp - rz * sp

  const clampedDepth = Math.max(8, depth)
  const scale = cam.focalLen / clampedDepth

  return {
    sx: 80 + camRight * scale,
    sy: 45 - camUp * scale,
    depth,
    scale,
    visible: depth > 8,
  }
}

/**
 * Builds the full depth-sorted 3D SVG scene (black 3D perspective grid, ground shadow,
 * 3D viaduct pillars & side walls, seamless 3D asphalt deck, kerbs, DRS zones, start gantry, and 3D cars).
 */
export function buildProjected3DScene(
  model3d,
  cam,
  cars = [],
  { isWet = false, atStart = false, safetyCar = null, flagZone = null } = {},
) {
  const gridLines = []
  const gridStep = 10
  const gridHalfX = 110
  const gridHalfY = 90

  // True 3D perspective black grid on ground plane z = 0
  for (let gx = -gridHalfX; gx <= gridHalfX; gx += gridStep) {
    const pA = project3DPoint(gx, -gridHalfY, 0, cam)
    const pB = project3DPoint(gx, gridHalfY, 0, cam)
    if (!pA.visible && !pB.visible) continue
    gridLines.push({
      key: `gx-${gx}`,
      x1: pA.sx.toFixed(2),
      y1: pA.sy.toFixed(2),
      x2: pB.sx.toFixed(2),
      y2: pB.sy.toFixed(2),
      major: gx === 0 || gx % 30 === 0,
    })
  }
  for (let gy = -gridHalfY; gy <= gridHalfY; gy += gridStep) {
    const pA = project3DPoint(-gridHalfX, gy, 0, cam)
    const pB = project3DPoint(gridHalfX, gy, 0, cam)
    if (!pA.visible && !pB.visible) continue
    gridLines.push({
      key: `gy-${gy}`,
      x1: pA.sx.toFixed(2),
      y1: pA.sy.toFixed(2),
      x2: pB.sx.toFixed(2),
      y2: pB.sy.toFixed(2),
      major: gy === 0 || gy % 30 === 0,
    })
  }

  const samples = model3d?.samples || []
  if (samples.length < 3) {
    return {
      gridLines,
      groundShadowD: '',
      pitPointsStr: '',
      items: [],
      highPin: null,
      lowPin: null,
      speedTrapPin: null,
    }
  }

  const n = samples.length
  const projTopL = []
  const projTopR = []
  const projKerbL = []
  const projKerbR = []
  const projWallL = []
  const projWallR = []
  const projCenter = []
  const projGround = []

  for (let i = 0; i < n; i++) {
    const s = samples[i]
    const botZ = Math.max(0, s.wz - 1.45)
    projTopL.push(project3DPoint(s.wx + s.nx * s.wL, s.wy + s.ny * s.wL, s.wz, cam))
    projTopR.push(project3DPoint(s.wx - s.nx * s.wR, s.wy - s.ny * s.wR, s.wz, cam))
    projKerbL.push(project3DPoint(s.wx + s.nx * s.kL, s.wy + s.ny * s.kL, s.wz - 0.03, cam))
    projKerbR.push(project3DPoint(s.wx - s.nx * s.kR, s.wy - s.ny * s.kR, s.wz - 0.03, cam))
    projWallL.push(project3DPoint(s.wx + s.nx * s.kL, s.wy + s.ny * s.kL, botZ, cam))
    projWallR.push(project3DPoint(s.wx - s.nx * s.kR, s.wy - s.ny * s.kR, botZ, cam))
    projCenter.push(project3DPoint(s.wx, s.wy, s.wz + 0.02, cam))
    projGround.push(project3DPoint(s.wx, s.wy, 0, cam))
  }

  // Ground shadow footprint on z = 0
  let groundShadowD = ''
  for (let i = 0; i < n; i++) {
    const g = projGround[i]
    if (!g.visible) continue
    groundShadowD += `${groundShadowD ? ' L ' : 'M '}${g.sx.toFixed(2)} ${g.sy.toFixed(2)}`
  }
  if (groundShadowD) groundShadowD += ' Z'

  const drawables = []
  const asphaltLow = isWet ? '#142642' : '#1d2233'
  const asphaltHigh = isWet ? '#23416e' : '#313956'

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const sA = samples[i]
    const sB = samples[j]

    const cA = projCenter[i]
    const cB = projCenter[j]
    if (!cA.visible || !cB.visible) continue

    const tlA = projTopL[i]
    const tlB = projTopL[j]
    const trA = projTopR[i]
    const trB = projTopR[j]
    const klA = projKerbL[i]
    const klB = projKerbL[j]
    const krA = projKerbR[i]
    const krB = projKerbR[j]
    const wlA = projWallL[i]
    const wlB = projWallL[j]
    const wrA = projWallR[i]
    const wrB = projWallR[j]

    const segDepth = (cA.depth + cB.depth) * 0.5

    // Viaduct support pillar every 6 segments when elevated above grid
    if (i % 6 === 0 && sA.wz > 2.2) {
      const topPil = project3DPoint(sA.wx, sA.wy, Math.max(0, sA.wz - 1.3), cam)
      const botPil = projGround[i]
      if (topPil.visible && botPil.visible) {
        drawables.push({
          kind: 'pillar',
          key: `pil-${i}`,
          depth: botPil.depth + 0.8,
          x1: topPil.sx.toFixed(2),
          y1: topPil.sy.toFixed(2),
          x2: botPil.sx.toFixed(2),
          y2: botPil.sy.toFixed(2),
          w: Math.max(0.36, 0.7 * topPil.scale).toFixed(2),
          footRx: Math.max(0.7, 1.25 * botPil.scale).toFixed(2),
          footRy: Math.max(0.3, 0.52 * botPil.scale).toFixed(2),
        })
      }
    }

    const leftLight = 0.55 + 0.45 * Math.max(-1, Math.min(1, sA.nx * 0.7 + sA.ny * 0.7))
    const rightLight = 0.55 + 0.45 * Math.max(-1, Math.min(1, -sA.nx * 0.7 - sA.ny * 0.7))
    const leftWallColor = leftLight > 0.6 ? '#37405c' : '#171b29'
    const rightWallColor = rightLight > 0.6 ? '#2f3750' : '#131622'

    const segFrac = i / n
    let inYellowZone = false
    if (flagZone?.status === 'YELLOW') {
      if (Number.isFinite(flagZone.lapFrac)) {
        const rawDiff = Math.abs(segFrac - (((flagZone.lapFrac % 1) + 1) % 1))
        const wrappedDiff = Math.min(rawDiff, 1 - rawDiff)
        inYellowZone = wrappedDiff <= 0.085
      } else {
        inYellowZone = true
      }
    }
    const roadFill = lerpHex(asphaltLow, asphaltHigh, (sA.normZ + sB.normZ) * 0.5)
    const apexEdgeColor = inYellowZone
      ? '#d9a441'
      : flagZone?.status === 'RED'
        ? '#e05252'
        : sA.isCorner
          ? i % 2 === 0
            ? '#e05252'
            : '#eaeaeb'
          : null

    // Bundle walls + kerb shoulder + asphalt + apex kerb + DRS/center line into ONE depth-sorted segment
    drawables.push({
      kind: 'segment',
      key: `seg-${i}`,
      depth: segDepth,
      isDrs: Boolean(sA.inDrs || sB.inDrs),
      isYellowZone: inYellowZone,
      isRedZone: flagZone?.status === 'RED',
      wallLPoints: `${klA.sx.toFixed(2)},${klA.sy.toFixed(2)} ${klB.sx.toFixed(2)},${klB.sy.toFixed(2)} ${wlB.sx.toFixed(2)},${wlB.sy.toFixed(2)} ${wlA.sx.toFixed(2)},${wlA.sy.toFixed(2)}`,
      wallRPoints: `${krA.sx.toFixed(2)},${krA.sy.toFixed(2)} ${krB.sx.toFixed(2)},${krB.sy.toFixed(2)} ${wrB.sx.toFixed(2)},${wrB.sy.toFixed(2)} ${wrA.sx.toFixed(2)},${wrA.sy.toFixed(2)}`,
      wallLFill: leftWallColor,
      wallRFill: rightWallColor,
      kerbPoints: `${klA.sx.toFixed(2)},${klA.sy.toFixed(2)} ${krA.sx.toFixed(2)},${krA.sy.toFixed(2)} ${krB.sx.toFixed(2)},${krB.sy.toFixed(2)} ${klB.sx.toFixed(2)},${klB.sy.toFixed(2)}`,
      roadPoints: `${tlA.sx.toFixed(2)},${tlA.sy.toFixed(2)} ${trA.sx.toFixed(2)},${trA.sy.toFixed(2)} ${trB.sx.toFixed(2)},${trB.sy.toFixed(2)} ${tlB.sx.toFixed(2)},${tlB.sy.toFixed(2)}`,
      roadFill,
      apexKerb: apexEdgeColor
        ? sA.cornerSign > 0
          ? {
              x1: klA.sx.toFixed(2),
              y1: klA.sy.toFixed(2),
              x2: klB.sx.toFixed(2),
              y2: klB.sy.toFixed(2),
              color: apexEdgeColor,
              w: Math.max(0.32, 0.42 * cA.scale).toFixed(2),
            }
          : {
              x1: krA.sx.toFixed(2),
              y1: krA.sy.toFixed(2),
              x2: krB.sx.toFixed(2),
              y2: krB.sy.toFixed(2),
              color: apexEdgeColor,
              w: Math.max(0.32, 0.42 * cA.scale).toFixed(2),
            }
        : null,
      centerLine:
        sA.inDrs || sB.inDrs
          ? {
              x1: cA.sx.toFixed(2),
              y1: cA.sy.toFixed(2),
              x2: cB.sx.toFixed(2),
              y2: cB.sy.toFixed(2),
              stroke: '#4cc38a',
              w: Math.max(0.38, 0.56 * cA.scale).toFixed(2),
              opacity: 0.9,
            }
          : i % 2 === 0
            ? {
                x1: cA.sx.toFixed(2),
                y1: cA.sy.toFixed(2),
                x2: cB.sx.toFixed(2),
                y2: cB.sy.toFixed(2),
                stroke: 'rgba(205, 214, 244, 0.22)',
                w: Math.max(0.2, 0.28 * cA.scale).toFixed(2),
                opacity: 1,
              }
            : null,
    })
  }

  // Pit lane loop + apex label
  const pitProj = (model3d.pitPoints || []).map((pt) => project3DPoint(pt.wx, pt.wy, pt.wz, cam)).filter((p) => p.visible)
  const pitPointsStr = pitProj.map((p) => `${p.sx.toFixed(2)},${p.sy.toFixed(2)}`).join(' ')
  const pitMid = pitProj.length > 0 ? pitProj[Math.floor(pitProj.length * 0.5)] : null
  const pitLabelPt = pitMid ? { x: pitMid.sx, y: pitMid.sy + 2.1 } : null

  // Starting grid box tick marks
  for (let g = 0; g < (model3d.gridBoxes || []).length; g++) {
    const gb = model3d.gridBoxes[g]
    const a = project3DPoint(gb.wx + gb.nx * 0.26, gb.wy + gb.ny * 0.26, gb.wz + 0.04, cam)
    const b = project3DPoint(gb.wx - gb.nx * 0.26, gb.wy - gb.ny * 0.26, gb.wz + 0.04, cam)
    if (a.visible && b.visible) {
      drawables.push({
        kind: 'line',
        key: `grid-box-${g}`,
        depth: (a.depth + b.depth) * 0.5 - 0.08,
        x1: a.sx.toFixed(2),
        y1: a.sy.toFixed(2),
        x2: b.sx.toFixed(2),
        y2: b.sy.toFixed(2),
        stroke: 'rgba(245, 224, 220, 0.4)',
        strokeWidth: Math.max(0.24, 0.34 * a.scale).toFixed(2),
        opacity: 0.72,
      })
    }
  }

  // Start/Finish 3D line + 3D overhead gantry
  const s0 = samples[0]
  const sfL = project3DPoint(s0.wx + s0.nx * s0.kL, s0.wy + s0.ny * s0.kL, s0.wz + 0.05, cam)
  const sfR = project3DPoint(s0.wx - s0.nx * s0.kR, s0.wy - s0.ny * s0.kR, s0.wz + 0.05, cam)
  const gTopL = project3DPoint(s0.wx + s0.nx * s0.kL, s0.wy + s0.ny * s0.kL, s0.wz + 3.8, cam)
  const gTopR = project3DPoint(s0.wx - s0.nx * s0.kR, s0.wy - s0.ny * s0.kR, s0.wz + 3.8, cam)
  if (sfL.visible && sfR.visible) {
    const sfDepth = (sfL.depth + sfR.depth) * 0.5 - 0.15
    drawables.push({
      kind: 'line',
      key: 'start-line',
      depth: sfDepth,
      x1: sfL.sx.toFixed(2),
      y1: sfL.sy.toFixed(2),
      x2: sfR.sx.toFixed(2),
      y2: sfR.sy.toFixed(2),
      stroke: '#eaeaeb',
      strokeWidth: Math.max(0.65, 0.95 * sfL.scale).toFixed(2),
      opacity: 1,
    })
    if (gTopL.visible && gTopR.visible) {
      drawables.push({
        kind: 'gantry',
        key: 'start-gantry',
        depth: (gTopL.depth + gTopR.depth) * 0.5 - 0.95,
        lx1: sfL.sx.toFixed(2),
        ly1: sfL.sy.toFixed(2),
        lx2: gTopL.sx.toFixed(2),
        ly2: gTopL.sy.toFixed(2),
        rx1: sfR.sx.toFixed(2),
        ry1: sfR.sy.toFixed(2),
        rx2: gTopR.sx.toFixed(2),
        ry2: gTopR.sy.toFixed(2),
        cx: ((gTopL.sx + gTopR.sx) * 0.5).toFixed(2),
        cy: ((gTopL.sy + gTopR.sy) * 0.5).toFixed(2),
        angleDeg: ((Math.atan2(gTopR.sy - gTopL.sy, gTopR.sx - gTopL.sx) * 180) / Math.PI).toFixed(1),
        label: model3d.countryLabel,
        scale: Math.max(0.65, Math.min(1.38, gTopL.scale)).toFixed(3),
      })
    }
  }

  // Sector split lines + pins
  const sectorPins = []
  for (const sec of model3d.sectorSamples || []) {
    const a = project3DPoint(sec.wx + sec.nx * TRACK_HALF_WIDTH_WORLD, sec.wy + sec.ny * TRACK_HALF_WIDTH_WORLD, sec.wz + 0.05, cam)
    const b = project3DPoint(sec.wx - sec.nx * TRACK_HALF_WIDTH_WORLD, sec.wy - sec.ny * TRACK_HALF_WIDTH_WORLD, sec.wz + 0.05, cam)
    const pin = project3DPoint(sec.wx + sec.nx * (TRACK_HALF_WIDTH_WORLD + 2.1), sec.wy + sec.ny * (TRACK_HALF_WIDTH_WORLD + 2.1), sec.wz + 0.6, cam)
    if (a.visible && b.visible) {
      drawables.push({
        kind: 'line',
        key: `sec-${sec.label}`,
        depth: (a.depth + b.depth) * 0.5 - 0.12,
        x1: a.sx.toFixed(2),
        y1: a.sy.toFixed(2),
        x2: b.sx.toFixed(2),
        y2: b.sy.toFixed(2),
        stroke: '#d9a441',
        strokeWidth: Math.max(0.38, 0.58 * a.scale).toFixed(2),
        opacity: 0.78,
      })
    }
    if (pin.visible) {
      sectorPins.push({ label: sec.label, x: pin.sx, y: pin.sy })
    }
  }

  // Project every car on its exact 3D track surface point
  for (const car of cars) {
    const pt = sample3DCircuitPoint(model3d, car.progress, car.lateralWorld || 0)
    const proj = project3DPoint(pt.wx, pt.wy, pt.wz + 0.35, cam)
    const shadow = project3DPoint(pt.wx, pt.wy, pt.wz + 0.03, cam)
    if (!proj.visible) continue
    const carScale = Math.max(0.68, Math.min(2.35, proj.scale * 0.96))
    drawables.push({
      kind: 'car',
      key: `car-${car.id}`,
      depth: proj.depth - 0.72,
      car,
      sx: proj.sx,
      sy: proj.sy,
      shadowSx: shadow.sx,
      shadowSy: shadow.sy,
      scale: carScale,
      atStart,
    })
  }

  // Project physical Safety Car (Aston Martin / Mercedes road car) when active
  if (safetyCar && safetyCar.active) {
    const pt = sample3DCircuitPoint(model3d, safetyCar.progress, safetyCar.lateralWorld || 0)
    const proj = project3DPoint(pt.wx, pt.wy, pt.wz + 0.38, cam)
    const shadow = project3DPoint(pt.wx, pt.wy, pt.wz + 0.03, cam)
    if (proj.visible) {
      const scScale = Math.max(0.72, Math.min(2.45, proj.scale * 1.02))
      drawables.push({
        kind: 'safetyCar',
        key: 'safety-car-road',
        depth: proj.depth - 0.76,
        safetyCar,
        sx: proj.sx,
        sy: proj.sy,
        shadowSx: shadow.sx,
        shadowSy: shadow.sy,
        scale: scScale,
      })
    }
  }

  // Painter's algorithm: farthest first -> nearest last
  drawables.sort((a, b) => b.depth - a.depth)

  // Elevation high / low pins
  let highPin = null
  if (model3d.highPoint) {
    const hp = project3DPoint(model3d.highPoint.wx, model3d.highPoint.wy, model3d.highPoint.wz + 1.2, cam)
    if (hp.visible) highPin = { x: hp.sx, y: hp.sy, elevM: model3d.highPoint.elevM }
  }
  let lowPin = null
  if (model3d.lowPoint) {
    const lp = project3DPoint(model3d.lowPoint.wx, model3d.lowPoint.wy, model3d.lowPoint.wz + 0.6, cam)
    if (lp.visible) lowPin = { x: lp.sx, y: lp.sy, elevM: model3d.lowPoint.elevM }
  }
  let speedTrapPin = null
  if (model3d.speedTrapSample) {
    const stp = project3DPoint(model3d.speedTrapSample.wx, model3d.speedTrapSample.wy, model3d.speedTrapSample.wz + 0.9, cam)
    if (stp.visible) speedTrapPin = { x: stp.sx, y: stp.sy }
  }

  return {
    gridLines,
    groundShadowD,
    pitPointsStr,
    pitLabelPt,
    items: drawables,
    highPin,
    lowPin,
    speedTrapPin,
    sectorPins,
  }
}
