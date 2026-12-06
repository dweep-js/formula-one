import { svgPathProperties } from 'svg-path-properties'
// Deferred wet equalizer helpers can be re-imported from '../physics/f1PhysicsEngine.js' when revisited

/**
 * Researched F1 circuit physical and telemetry reference profiles for all 28 tracks:
 * lengthKm: official FIA circuit lap length in kilometers
 * avgSpeedKmh: realistic dry qualifying/race average lap speed (km/h)
 * topSpeedKmh: typical peak DRS / end-of-straight speed trap (km/h)
 * minCornerKmh: tightest corner / hairpin apex speed (km/h)
 * pitLimitKmh: FIA pit lane speed limit (80 km/h standard, 60 km/h narrow/street lanes)
 * pitLossSec: typical total green-flag pit stop delta (seconds)
 */
export const CIRCUIT_TELEMETRY_PROFILES = {
  Bahrain: {
    lengthKm: 5.412,
    avgSpeedKmh: 213,
    topSpeedKmh: 325,
    minCornerKmh: 66,
    pitLimitKmh: 80,
    pitLossSec: 22.8,
  },
  Saudi_Arabia: {
    lengthKm: 6.174,
    avgSpeedKmh: 251,
    topSpeedKmh: 338,
    minCornerKmh: 84,
    pitLimitKmh: 80,
    pitLossSec: 20.5,
  },
  Australia: {
    lengthKm: 5.278,
    avgSpeedKmh: 242,
    topSpeedKmh: 330,
    minCornerKmh: 88,
    pitLimitKmh: 80,
    pitLossSec: 21.4,
  },
  Japan: {
    lengthKm: 5.807,
    avgSpeedKmh: 226,
    topSpeedKmh: 315,
    minCornerKmh: 72,
    pitLimitKmh: 80,
    pitLossSec: 22.9,
  },
  China: {
    lengthKm: 5.451,
    avgSpeedKmh: 214,
    topSpeedKmh: 342,
    minCornerKmh: 65,
    pitLimitKmh: 80,
    pitLossSec: 25.4,
  },
  Miami: {
    lengthKm: 5.412,
    avgSpeedKmh: 221,
    topSpeedKmh: 338,
    minCornerKmh: 68,
    pitLimitKmh: 80,
    pitLossSec: 21.8,
  },
  Canada: {
    lengthKm: 4.361,
    avgSpeedKmh: 217,
    topSpeedKmh: 334,
    minCornerKmh: 62,
    pitLimitKmh: 80,
    pitLossSec: 19.6,
  },
  Monaco: {
    lengthKm: 3.337,
    avgSpeedKmh: 163,
    topSpeedKmh: 292,
    minCornerKmh: 48,
    pitLimitKmh: 60,
    pitLossSec: 18.4,
  },
  Portugal: {
    lengthKm: 4.653,
    avgSpeedKmh: 218,
    topSpeedKmh: 324,
    minCornerKmh: 74,
    pitLimitKmh: 80,
    pitLossSec: 22.2,
  },
  Great_Britain: {
    lengthKm: 5.891,
    avgSpeedKmh: 239,
    topSpeedKmh: 331,
    minCornerKmh: 86,
    pitLimitKmh: 80,
    pitLossSec: 26.2,
  },
  Austria: {
    lengthKm: 4.318,
    avgSpeedKmh: 234,
    topSpeedKmh: 319,
    minCornerKmh: 78,
    pitLimitKmh: 80,
    pitLossSec: 20.6,
  },
  Belgium: {
    lengthKm: 7.004,
    avgSpeedKmh: 240,
    topSpeedKmh: 346,
    minCornerKmh: 69,
    pitLimitKmh: 80,
    pitLossSec: 23.5,
  },
  Hungary: {
    lengthKm: 4.381,
    avgSpeedKmh: 204,
    topSpeedKmh: 312,
    minCornerKmh: 70,
    pitLimitKmh: 80,
    pitLossSec: 21.2,
  },
  Italy: {
    lengthKm: 5.793,
    avgSpeedKmh: 253,
    topSpeedKmh: 356,
    minCornerKmh: 68,
    pitLimitKmh: 80,
    pitLossSec: 24.4,
  },
  Madring: {
    lengthKm: 5.414,
    avgSpeedKmh: 212,
    topSpeedKmh: 320,
    minCornerKmh: 72,
    pitLimitKmh: 80,
    pitLossSec: 21.5,
  },
  Baku: {
    lengthKm: 6.003,
    avgSpeedKmh: 212,
    topSpeedKmh: 349,
    minCornerKmh: 71,
    pitLimitKmh: 80,
    pitLossSec: 21.0,
  },
  Istanbul: {
    lengthKm: 5.338,
    avgSpeedKmh: 228,
    topSpeedKmh: 328,
    minCornerKmh: 73,
    pitLimitKmh: 80,
    pitLossSec: 22.0,
  },
  Singapore: {
    lengthKm: 4.94,
    avgSpeedKmh: 198,
    topSpeedKmh: 314,
    minCornerKmh: 64,
    pitLimitKmh: 60,
    pitLossSec: 25.8,
  },
  USA: {
    lengthKm: 5.513,
    avgSpeedKmh: 213,
    topSpeedKmh: 328,
    minCornerKmh: 67,
    pitLimitKmh: 80,
    pitLossSec: 21.6,
  },
  Mexico: {
    lengthKm: 4.304,
    avgSpeedKmh: 208,
    topSpeedKmh: 353,
    minCornerKmh: 68,
    pitLimitKmh: 80,
    pitLossSec: 22.4,
  },
  Brazil: {
    lengthKm: 4.309,
    avgSpeedKmh: 214,
    topSpeedKmh: 334,
    minCornerKmh: 76,
    pitLimitKmh: 80,
    pitLossSec: 21.8,
  },
  Las_Vegas: {
    lengthKm: 6.201,
    avgSpeedKmh: 239,
    topSpeedKmh: 350,
    minCornerKmh: 74,
    pitLimitKmh: 80,
    pitLossSec: 20.9,
  },
  Qatar: {
    lengthKm: 5.419,
    avgSpeedKmh: 233,
    topSpeedKmh: 325,
    minCornerKmh: 85,
    pitLimitKmh: 80,
    pitLossSec: 23.6,
  },
  Abu_Dhabi: {
    lengthKm: 5.281,
    avgSpeedKmh: 214,
    topSpeedKmh: 333,
    minCornerKmh: 66,
    pitLimitKmh: 80,
    pitLossSec: 21.9,
  },
  Emilia_Romagna: {
    lengthKm: 4.909,
    avgSpeedKmh: 233,
    topSpeedKmh: 322,
    minCornerKmh: 70,
    pitLimitKmh: 80,
    pitLossSec: 26.8,
  },
  India: {
    lengthKm: 5.125,
    avgSpeedKmh: 208,
    topSpeedKmh: 324,
    minCornerKmh: 69,
    pitLimitKmh: 80,
    pitLossSec: 22.6,
  },
  Malaysia: {
    lengthKm: 5.543,
    avgSpeedKmh: 212,
    topSpeedKmh: 323,
    minCornerKmh: 67,
    pitLimitKmh: 80,
    pitLossSec: 22.5,
  },
  Russia: {
    lengthKm: 5.848,
    avgSpeedKmh: 214,
    topSpeedKmh: 332,
    minCornerKmh: 78,
    pitLimitKmh: 80,
    pitLossSec: 22.8,
  },
}

const DEFAULT_PROFILE = {
  lengthKm: 5.2,
  avgSpeedKmh: 218,
  topSpeedKmh: 326,
  minCornerKmh: 70,
  pitLimitKmh: 80,
  pitLossSec: 22.0,
}

export function getCircuitProfile(trackFolder) {
  return CIRCUIT_TELEMETRY_PROFILES[trackFolder] || DEFAULT_PROFILE
}

/**
 * Per-circuit Pirelli dry compound degradation rates (wearPerLap %)
 * and expected stint life (~expectedLaps) for all 24 calendar circuits
 * plus fallback entries for bonus tracks.
 */
export const CIRCUIT_TIRE_DEGRADATION = {
  Bahrain: {
    soft: { wearPerLap: 3.3, expectedLaps: 18 },
    medium: { wearPerLap: 2.4, expectedLaps: 25 },
    hard: { wearPerLap: 1.8, expectedLaps: 33 },
  },
  Saudi_Arabia: {
    soft: { wearPerLap: 3.6, expectedLaps: 15 },
    medium: { wearPerLap: 3.1, expectedLaps: 20 },
    hard: { wearPerLap: 2.5, expectedLaps: 25 },
  },
  Australia: {
    soft: { wearPerLap: 5.0, expectedLaps: 12 },
    medium: { wearPerLap: 2.8, expectedLaps: 22 },
    hard: { wearPerLap: 2.0, expectedLaps: 30 },
  },
  Japan: {
    soft: { wearPerLap: 3.2, expectedLaps: 16 },
    medium: { wearPerLap: 2.7, expectedLaps: 24 },
    hard: { wearPerLap: 2.4, expectedLaps: 30 },
  },
  China: {
    soft: { wearPerLap: 3.3, expectedLaps: 14 },
    medium: { wearPerLap: 3.0, expectedLaps: 25 },
    hard: { wearPerLap: 2.3, expectedLaps: 32 },
  },
  Miami: {
    soft: { wearPerLap: 3.2, expectedLaps: 16 },
    medium: { wearPerLap: 2.9, expectedLaps: 24 },
    hard: { wearPerLap: 2.3, expectedLaps: 32 },
  },
  Canada: {
    soft: { wearPerLap: 2.2, expectedLaps: 24 },
    medium: { wearPerLap: 1.8, expectedLaps: 33 },
    hard: { wearPerLap: 1.5, expectedLaps: 40 },
  },
  Monaco: {
    soft: { wearPerLap: 2.5, expectedLaps: 17 },
    medium: { wearPerLap: 2.3, expectedLaps: 25 },
    hard: { wearPerLap: 1.8, expectedLaps: 32 },
  },
  Portugal: {
    soft: { wearPerLap: 2.5, expectedLaps: 18 },
    medium: { wearPerLap: 2.3, expectedLaps: 25 },
    hard: { wearPerLap: 1.8, expectedLaps: 32 },
  },
  Great_Britain: {
    soft: { wearPerLap: 3.5, expectedLaps: 16 },
    medium: { wearPerLap: 2.9, expectedLaps: 24 },
    hard: { wearPerLap: 2.1, expectedLaps: 31 },
  },
  Austria: {
    soft: { wearPerLap: 3.2, expectedLaps: 14 },
    medium: { wearPerLap: 2.8, expectedLaps: 23 },
    hard: { wearPerLap: 2.1, expectedLaps: 31 },
  },
  Belgium: {
    soft: { wearPerLap: 4.4, expectedLaps: 13 },
    medium: { wearPerLap: 4.0, expectedLaps: 20 },
    hard: { wearPerLap: 3.7, expectedLaps: 29 },
  },
  Hungary: {
    soft: { wearPerLap: 5.0, expectedLaps: 12 },
    medium: { wearPerLap: 3.8, expectedLaps: 23 },
    hard: { wearPerLap: 3.0, expectedLaps: 30 },
  },
  Italy: {
    soft: { wearPerLap: 2.4, expectedLaps: 17 },
    medium: { wearPerLap: 2.4, expectedLaps: 25 },
    hard: { wearPerLap: 2.1, expectedLaps: 33 },
  },
  Madring: {
    soft: { wearPerLap: 2.5, expectedLaps: 17 },
    medium: { wearPerLap: 2.3, expectedLaps: 22 },
    hard: { wearPerLap: 2.0, expectedLaps: 28 },
  },
  Baku: {
    soft: { wearPerLap: 3.0, expectedLaps: 16 },
    medium: { wearPerLap: 2.8, expectedLaps: 23 },
    hard: { wearPerLap: 2.4, expectedLaps: 31 },
  },
  Istanbul: {
    soft: { wearPerLap: 3.0, expectedLaps: 17 },
    medium: { wearPerLap: 2.9, expectedLaps: 25 },
    hard: { wearPerLap: 2.3, expectedLaps: 33 },
  },
  Singapore: {
    soft: { wearPerLap: 2.2, expectedLaps: 18 },
    medium: { wearPerLap: 2.1, expectedLaps: 26 },
    hard: { wearPerLap: 1.8, expectedLaps: 35 },
  },
  USA: {
    soft: { wearPerLap: 3.3, expectedLaps: 16 },
    medium: { wearPerLap: 3.0, expectedLaps: 23 },
    hard: { wearPerLap: 2.6, expectedLaps: 32 },
  },
  Mexico: {
    soft: { wearPerLap: 3.0, expectedLaps: 18 },
    medium: { wearPerLap: 2.6, expectedLaps: 24 },
    hard: { wearPerLap: 2.1, expectedLaps: 30 },
  },
  Brazil: {
    soft: { wearPerLap: 2.9, expectedLaps: 16 },
    medium: { wearPerLap: 2.6, expectedLaps: 23 },
    hard: { wearPerLap: 2.0, expectedLaps: 32 },
  },
  Las_Vegas: {
    soft: { wearPerLap: 2.8, expectedLaps: 16 },
    medium: { wearPerLap: 2.6, expectedLaps: 23 },
    hard: { wearPerLap: 2.1, expectedLaps: 31 },
  },
  Qatar: {
    soft: { wearPerLap: 2.9, expectedLaps: 15 },
    medium: { wearPerLap: 2.4, expectedLaps: 25 },
    hard: { wearPerLap: 2.1, expectedLaps: 34 },
  },
  Abu_Dhabi: {
    soft: { wearPerLap: 3.5, expectedLaps: 13 },
    medium: { wearPerLap: 2.9, expectedLaps: 23 },
    hard: { wearPerLap: 2.6, expectedLaps: 33 },
  },
  Emilia_Romagna: {
    soft: { wearPerLap: 3.1, expectedLaps: 17 },
    medium: { wearPerLap: 2.5, expectedLaps: 25 },
    hard: { wearPerLap: 1.9, expectedLaps: 33 },
  },
  India: {
    soft: { wearPerLap: 3.4, expectedLaps: 16 },
    medium: { wearPerLap: 2.7, expectedLaps: 24 },
    hard: { wearPerLap: 2.1, expectedLaps: 32 },
  },
  Malaysia: {
    soft: { wearPerLap: 3.7, expectedLaps: 14 },
    medium: { wearPerLap: 2.9, expectedLaps: 22 },
    hard: { wearPerLap: 2.2, expectedLaps: 31 },
  },
  Russia: {
    soft: { wearPerLap: 2.6, expectedLaps: 18 },
    medium: { wearPerLap: 2.2, expectedLaps: 26 },
    hard: { wearPerLap: 1.7, expectedLaps: 35 },
  },
}

const DEFAULT_TIRE_DEG = {
  soft: { wearPerLap: 3.3, expectedLaps: 16 },
  medium: { wearPerLap: 2.6, expectedLaps: 24 },
  hard: { wearPerLap: 2.0, expectedLaps: 32 },
  intermediate: { wearPerLap: 2.6, expectedLaps: 24 },
  wet: { wearPerLap: 2.1, expectedLaps: 30 },
}

export function getCircuitTireProfile(trackFolder, tireId = 'medium') {
  const circuit = CIRCUIT_TIRE_DEGRADATION[trackFolder]
  if (circuit && circuit[tireId]) {
    return circuit[tireId]
  }
  return DEFAULT_TIRE_DEG[tireId] || DEFAULT_TIRE_DEG.medium
}

const SAMPLE_BINS = 480

/**
 * 3-Category Driving Style Telemetry Curves (Aggressive, Defensive/Smooth, Pace).
 * Each category interpolates between Low (just in category), Mid (median cluster),
 * and High (elite upper end of that style) so drivers with different stats/OCs
 * produce distinct corner-entry, apex, exit, straight, and tire-wear telemetry.
 */
export const STYLE_CURVE_PROFILES = {
  aggressive: {
    id: 'aggressive',
    label: 'Aggressive',
    shortLabel: 'AGG',
    summary: 'Late braking, V-shaped apex, sharp throttle snap & relentless overtakes',
    entryDelta: [0.003, 0.007, 0.011],
    apexDelta: [-0.005, -0.002, 0.001],
    exitDelta: [0.0, 0.003, 0.006],
    straightDelta: [0.0, 0.002, 0.004],
    brakeResponse: 1.18,
    throttleResponse: 1.12,
    tireStress: [1.01, 1.02, 1.03],
    overtakeAggression: 1.24,
    defenseStrength: 1.06,
    incidentRisk: 1.16,
  },
  defensive: {
    id: 'defensive',
    label: 'Defensive / Smooth',
    shortLabel: 'DEF',
    summary: 'Smooth U-shaped trail-braking, high apex stability, tire preservation & tough defense',
    entryDelta: [-0.004, -0.001, 0.002],
    apexDelta: [0.002, 0.005, 0.009],
    exitDelta: [0.002, 0.005, 0.008],
    straightDelta: [0.0, 0.002, 0.004],
    brakeResponse: 0.95,
    throttleResponse: 1.05,
    tireStress: [0.96, 0.94, 0.92],
    overtakeAggression: 0.88,
    defenseStrength: 1.28,
    incidentRisk: 0.8,
  },
  pace: {
    id: 'pace',
    label: 'Pace',
    shortLabel: 'PACE',
    summary: 'Optimal qualifying line, late-exit traction & peak straight-line speed deployment',
    entryDelta: [-0.002, 0.002, 0.006],
    apexDelta: [0.0, 0.004, 0.008],
    exitDelta: [0.002, 0.005, 0.009],
    straightDelta: [0.0, 0.003, 0.007],
    brakeResponse: 1.06,
    throttleResponse: 1.1,
    tireStress: [1.0, 1.0, 0.98],
    overtakeAggression: 1.04,
    defenseStrength: 1.0,
    incidentRisk: 0.95,
  },
}

function sampleTriplet(triplet, intensity) {
  const t = Math.max(0, Math.min(1, intensity))
  if (t <= 0.5) {
    const k = t * 2
    return triplet[0] + (triplet[1] - triplet[0]) * k
  }
  const k = (t - 0.5) * 2
  return triplet[1] + (triplet[2] - triplet[1]) * k
}

/**
 * Classifies a driver into Aggressive, Defensive / Smooth, or Pace based on their ratings,
 * plus computes their intra-category intensity (0..1) and tier (High / Mid / Base).
 */
export function classifyDriverStyle(ratings = {}, styleOverride = 'auto') {
  const pace = Number(ratings.pace ?? 82)
  const qual = Number(ratings.qualifying_pace ?? pace)
  const racecraft = Number(ratings.racecraft ?? 82)
  const awareness = Number(ratings.awareness ?? 82)
  const experience = Number(ratings.experience ?? 80)
  const aggression = Number(ratings.aggression ?? 82)
  const defense = Number(ratings.defense ?? 82)
  const lateBraking = Number(ratings.late_braking ?? Math.round(aggression * 0.45 + racecraft * 0.35 + pace * 0.2))

  let categoryId = styleOverride
  if (!STYLE_CURVE_PROFILES[categoryId]) {
    const paceAvg = (pace + qual) / 2
    const smoothAvg = defense * 0.45 + awareness * 0.3 + experience * 0.25
    const aggScore =
      aggression +
      (aggression - defense) * 1.15 +
      Math.max(0, aggression - 90) * 1.2 +
      Math.max(0, lateBraking - 92) * 0.8
    const defScore =
      smoothAvg +
      (defense - aggression) * 1.15 +
      Math.max(0, awareness - 90) * 0.6 +
      Math.max(0, defense - 90) * 0.6
    const paceScore =
      paceAvg + (paceAvg - aggression) * 0.75 + Math.max(0, paceAvg - 90) * 0.8

    if (aggScore >= defScore && aggScore >= paceScore) categoryId = 'aggressive'
    else if (defScore >= paceScore) categoryId = 'defensive'
    else categoryId = 'pace'
  }

  let rawIntensityMetric
  if (categoryId === 'aggressive') {
    rawIntensityMetric = aggression * 0.65 + lateBraking * 0.35
    // Typical range ~80..97
    rawIntensityMetric = (rawIntensityMetric - 80) / 17
  } else if (categoryId === 'defensive') {
    rawIntensityMetric = defense * 0.5 + awareness * 0.3 + pace * 0.2
    // Typical range ~79..94
    rawIntensityMetric = (rawIntensityMetric - 79) / 15
  } else {
    rawIntensityMetric = pace * 0.5 + qual * 0.35 + racecraft * 0.15
    // Typical range ~78..97
    rawIntensityMetric = (rawIntensityMetric - 78) / 19
  }

  const intensity = Math.max(0, Math.min(1, rawIntensityMetric))
  const tier = intensity >= 0.68 ? 'High' : intensity >= 0.35 ? 'Mid' : 'Base'
  const profile = STYLE_CURVE_PROFILES[categoryId]

  return {
    id: profile.id,
    label: profile.label,
    shortLabel: profile.shortLabel,
    summary: profile.summary,
    tier,
    intensity,
    override: STYLE_CURVE_PROFILES[styleOverride] ? styleOverride : 'auto',
    entryDelta: sampleTriplet(profile.entryDelta, intensity),
    apexDelta: sampleTriplet(profile.apexDelta, intensity),
    exitDelta: sampleTriplet(profile.exitDelta, intensity),
    straightDelta: sampleTriplet(profile.straightDelta, intensity),
    brakeResponse: profile.brakeResponse,
    throttleResponse: profile.throttleResponse,
    tireStress: sampleTriplet(profile.tireStress, intensity),
    overtakeAggression: profile.overtakeAggression * (0.88 + intensity * 0.24),
    defenseStrength: profile.defenseStrength * (0.88 + intensity * 0.24),
    incidentRisk: profile.incidentRisk,
  }
}

/**
 * Builds an exact arc-length parameterized spline sampler using svg-path-properties
 * plus a physically calibrated braking / apex / exit speed profile envelope.
 */
export function buildCircuitArcSampler(pathD, profile = DEFAULT_PROFILE) {
  if (!pathD) return null

  const props = new svgPathProperties(pathD)
  const totalLen = Math.max(1, props.getTotalLength())
  const samples = []

  // First pass: uniform arc-length coordinates and tangents via svg-path-properties
  for (let i = 0; i < SAMPLE_BINS; i++) {
    const dist = (i / SAMPLE_BINS) * totalLen
    const p = props.getPropertiesAtLength(dist)
    const mag = Math.hypot(p.tangentX, p.tangentY) || 1
    const tx = p.tangentX / mag
    const ty = p.tangentY / mag
    samples.push({
      x: p.x,
      y: p.y,
      tx,
      ty,
      nx: -ty,
      ny: tx,
      angle: (Math.atan2(ty, tx) * 180) / Math.PI,
      targetKmh: profile.topSpeedKmh,
      cornerFactor: 1,
      cornerPhase: 'STRAIGHT',
      cornerLoad: 0,
      brakeLoad: 0,
      cornerRadiusM: 1800,
    })
  }

  // Second pass: measure multi-scale geometric curvature for chicanes & sweepers
  const dsMeters = Math.max(4, (profile.lengthKm * 1000) / SAMPLE_BINS)
  const rawCornerSpeeds = Array.from({ length: SAMPLE_BINS })
  const shortSpan = 4
  const wideSpan = 8
  for (let i = 0; i < SAMPLE_BINS; i++) {
    const prevS = samples[(i - shortSpan + SAMPLE_BINS) % SAMPLE_BINS]
    const curr = samples[i]
    const nextS = samples[(i + shortSpan) % SAMPLE_BINS]
    const prevW = samples[(i - wideSpan + SAMPLE_BINS) % SAMPLE_BINS]
    const nextW = samples[(i + wideSpan) % SAMPLE_BINS]

    const dotIn = Math.max(-1, Math.min(1, prevS.tx * curr.tx + prevS.ty * curr.ty))
    const dotOut = Math.max(-1, Math.min(1, curr.tx * nextS.tx + curr.ty * nextS.ty))
    const dotSpan = Math.max(-1, Math.min(1, prevS.tx * nextS.tx + prevS.ty * nextS.ty))
    const dotWide = Math.max(-1, Math.min(1, prevW.tx * nextW.tx + prevW.ty * nextW.ty))

    const shortTurn = Math.acos(Math.min(dotIn, dotOut, dotSpan))
    const wideTurn = Math.acos(dotWide) * 0.72
    const turnRad = Math.max(shortTurn, wideTurn)

    const arcLenM = 2 * shortSpan * dsMeters
    samples[i].cornerRadiusM = turnRad > 0.04 ? Math.max(18, Math.min(2000, arcLenM / turnRad)) : 2000

    const sharpness = Math.min(1, Math.pow(turnRad / 1.5, 0.88))
    rawCornerSpeeds[i] =
      profile.topSpeedKmh - sharpness * (profile.topSpeedKmh - profile.minCornerKmh)
  }

  // Third pass: true F1 longitudinal kinematics (v^2 = v0^2 +/- 2*a*ds)
  const topMs = profile.topSpeedKmh / 3.6
  const minMs = profile.minCornerKmh / 3.6
  const velMs = rawCornerSpeeds.map((kmh) => Math.max(minMs, kmh / 3.6))

  for (let pass = 0; pass < 3; pass++) {
    // Forward pass: traction + aero-power acceleration exiting corners
    for (let i = 0; i < SAMPLE_BINS; i++) {
      const prevV = velMs[(i - 1 + SAMPLE_BINS) % SAMPLE_BINS]
      const speedRatio = Math.min(0.99, prevV / Math.max(1, topMs))
      const aAccel = Math.max(2.0, 14.2 * (1 - Math.pow(speedRatio, 1.75)))
      const reachableV = Math.sqrt(prevV * prevV + 2 * aAccel * dsMeters)
      velMs[i] = Math.min(velMs[i], topMs, reachableV)
    }
    // Backward pass: progressive F1 carbon-brake deceleration (~3.5G low -> ~5.4G high downforce)
    for (let i = SAMPLE_BINS - 1; i >= 0; i--) {
      const nextV = velMs[(i + 1) % SAMPLE_BINS]
      const aBrake = 32 + Math.min(22, (nextV / 88) * 22)
      const brakeableV = Math.sqrt(nextV * nextV + 2 * aBrake * dsMeters)
      velMs[i] = Math.min(velMs[i], topMs, brakeableV)
    }
  }

  const envelope = velMs.map((v) => v * 3.6)
  const meanEnv = envelope.reduce((s, v) => s + v, 0) / SAMPLE_BINS
  const avgScale = meanEnv > 1 ? profile.avgSpeedKmh / meanEnv : 1

  for (let i = 0; i < SAMPLE_BINS; i++) {
    // Smoothly blend calibrated mean without exceeding physical min/top bounds
    const scaled =
      profile.minCornerKmh +
      ((envelope[i] - profile.minCornerKmh) / Math.max(1, profile.topSpeedKmh - profile.minCornerKmh)) *
        (profile.topSpeedKmh - profile.minCornerKmh) *
        (0.65 + 0.35 * avgScale)
    const calibrated = Math.max(profile.minCornerKmh, Math.min(profile.topSpeedKmh, scaled))
    samples[i].targetKmh = calibrated
    samples[i].cornerFactor = calibrated / Math.max(1, profile.avgSpeedKmh)
  }

  // Fourth pass: annotate corner phases (STRAIGHT, BRAKING, APEX, EXIT) and corner load
  const speedSpan = Math.max(1, profile.topSpeedKmh - profile.minCornerKmh)
  for (let i = 0; i < SAMPLE_BINS; i++) {
    const prev = samples[(i - 2 + SAMPLE_BINS) % SAMPLE_BINS].targetKmh
    const curr = samples[i].targetKmh
    const next = samples[(i + 2) % SAMPLE_BINS].targetKmh
    const dvIn = curr - prev
    const dvOut = next - curr
    const speedNorm = Math.max(0, Math.min(1, (curr - profile.minCornerKmh) / speedSpan))

    let cornerPhase = 'STRAIGHT'
    if (dvOut < -3.2 || (dvIn < -4.0 && speedNorm > 0.32 && dvOut <= 0)) {
      cornerPhase = 'BRAKING'
    } else if (speedNorm < 0.72 && dvIn <= 2.2 && dvOut >= -2.2) {
      cornerPhase = 'APEX'
    } else if (dvOut > 2.2 && speedNorm < 0.94) {
      cornerPhase = 'EXIT'
    }

    samples[i].cornerPhase = cornerPhase
    samples[i].cornerLoad = 1 - speedNorm
    samples[i].brakeLoad = cornerPhase === 'BRAKING' ? Math.min(1, Math.abs(dvOut) / 24) : 0
  }

  return {
    totalLen,
    profile,
    samples,
  }
}

/**
 * Interpolates exact position, normal, heading angle, corner phase, and target speed (km/h)
 * along the arc-length circuit spline.
 */
export function sampleArcCircuitPoint(sampler, progress, lateralOffset = 0) {
  if (!sampler || !sampler.samples || sampler.samples.length === 0) {
    return {
      x: 80,
      y: 45,
      angle: 0,
      targetKmh: 215,
      cornerFactor: 1,
      cornerPhase: 'STRAIGHT',
      cornerLoad: 0.2,
      brakeLoad: 0,
      cornerRadiusM: 500,
    }
  }
  const n = sampler.samples.length
  const safeProg = Number.isFinite(progress) ? progress : 0
  const wrapped = ((safeProg % 1) + 1) % 1
  const scaled = wrapped * n
  const i0 = Math.floor(scaled) % n
  const i1 = (i0 + 1) % n
  const t = scaled - Math.floor(scaled)
  const a = sampler.samples[i0]
  const b = sampler.samples[i1]

  const nx = a.nx + (b.nx - a.nx) * t
  const ny = a.ny + (b.ny - a.ny) * t
  const x = a.x + (b.x - a.x) * t + nx * lateralOffset
  const y = a.y + (b.y - a.y) * t + ny * lateralOffset

  let diff = b.angle - a.angle
  if (diff > 180) diff -= 360
  if (diff < -180) diff += 360

  return {
    x,
    y,
    angle: a.angle + diff * t,
    targetKmh: a.targetKmh + (b.targetKmh - a.targetKmh) * t,
    cornerFactor: a.cornerFactor + (b.cornerFactor - a.cornerFactor) * t,
    cornerPhase: t < 0.5 ? a.cornerPhase : b.cornerPhase,
    cornerLoad: a.cornerLoad + (b.cornerLoad - a.cornerLoad) * t,
    brakeLoad: a.brakeLoad + (b.brakeLoad - a.brakeLoad) * t,
    cornerRadiusM: (a.cornerRadiusM || 500) + ((b.cornerRadiusM || 500) - (a.cornerRadiusM || 500)) * t,
  }
}

/**
 * Computes realistic driver + car target km/h at a specific circuit sample point
 * based on driving style curve (Aggressive / Defensive / Pace), intensity, and car physics.
 */
export function computeStyleTargetSpeedKmh({
  arcSample,
  ratings = {},
  car = {},
  effectiveEngine = 85,
  style = null,
  styleOverride = 'auto',
  sub80Breakthrough = false,
}) {
  const st = style || classifyDriverStyle(ratings, styleOverride)
  const phase = arcSample.cornerPhase || 'STRAIGHT'
  const cornerLoad = arcSample.cornerLoad ?? 0

  const paceNorm = ((ratings.pace ?? 85) - 85) / 100 // ~ -0.10 .. +0.13
  const qualNorm = ((ratings.qualifying_pace ?? 85) - 85) / 100
  const lateBrakeNorm = ((ratings.late_braking ?? 85) - 85) / 100
  const cornerEntryNorm = ((ratings.corner_entry ?? 85) - 85) / 100
  const racecraftNorm = ((ratings.racecraft ?? 85) - 85) / 100
  const overallNorm = ((ratings.overall ?? 85) - 85) / 100

  /*
   * DEFERRED WET WEATHER EQUALIZATION & BONUS (kept for future tuning):
   * In wet conditions, car stats (aero, chassis, effectiveEngine) can be equalized ~85% toward 86
   * and sub80PaceScale ~92% toward 1.0, while adding Top-4 car gated Max Verstappen wet pace bonus:
   *   const wetFactor = computeWetEqualizationFactor(trackWetness)
   *   const wetDriverBonusDelta = wetFactor * ((isTop4Car ? wetBonus.paceBonus : 0) + (racecraftNorm + overallNorm) * 0.008)
   */
  const aeroNorm = ((car.aero ?? 80) - 80) / 100
  const chassisNorm = ((car.chassis ?? 80) - 80) / 100
  const engineNorm = (effectiveEngine - 80) / 100
  const carAvg = Number.isFinite(Number(car.avg))
    ? Number(car.avg)
    : ((car.aero ?? 80) + (car.engine ?? 80) + (car.chassis ?? 80)) / 3

  // Car physics: realistic ~1.1-1.5% F1 constructor spread across grid
  // Cars below 80 rating carry a backbencher aero/chassis deficit unless they hit their rare breakthrough roll
  const sub80PaceScale =
    carAvg < 80 ? (sub80Breakthrough ? 1.01 : 1 - (0.032 + (80 - carAvg) * 0.0016)) : 1.0
  const carMult =
    (1 +
      engineNorm * (0.046 * (1 - cornerLoad * 0.5)) +
      aeroNorm * (0.046 * (0.35 + cornerLoad * 0.45)) +
      chassisNorm * (0.042 * cornerLoad)) *
    sub80PaceScale

  let phaseDelta =
    st.straightDelta + paceNorm * 0.036 + racecraftNorm * 0.014 + overallNorm * 0.014 + qualNorm * 0.01
  if (phase === 'BRAKING') {
    phaseDelta = st.entryDelta + lateBrakeNorm * 0.024 + paceNorm * 0.024 + racecraftNorm * 0.014
  } else if (phase === 'APEX') {
    phaseDelta = st.apexDelta + cornerEntryNorm * 0.022 + paceNorm * 0.028 + racecraftNorm * 0.015
  } else if (phase === 'EXIT') {
    phaseDelta = st.exitDelta + paceNorm * 0.034 + racecraftNorm * 0.015 + cornerEntryNorm * 0.012
  }

  return Math.max(42, arcSample.targetKmh * carMult * (1 + phaseDelta))
}

/**
 * Generates a realistic corner telemetry trace (Approach -> Braking -> Apex -> Exit -> Straight)
 * for visualizing how a driver's stats, driving style, and car shape their speed curve.
 */
export function generateStyleCornerTrace(
  ratings = {},
  car = {},
  profile = DEFAULT_PROFILE,
  styleOverride = 'auto',
) {
  const st = classifyDriverStyle(ratings, styleOverride)
  const top = profile.topSpeedKmh
  const min = profile.minCornerKmh
  const effEng = car.engine ?? 85

  // 16 normalized distance stations across a signature braking/corner/exit complex
  const baseNodes = [
    { label: 'Approach', phase: 'STRAIGHT', ratio: 0.99, cornerLoad: 0.02 },
    { label: '200m', phase: 'STRAIGHT', ratio: 0.97, cornerLoad: 0.05 },
    { label: '150m', phase: 'BRAKING', ratio: 0.88, cornerLoad: 0.18 },
    { label: '100m', phase: 'BRAKING', ratio: 0.66, cornerLoad: 0.46 },
    { label: '50m', phase: 'BRAKING', ratio: 0.36, cornerLoad: 0.78 },
    { label: 'Turn-In', phase: 'BRAKING', ratio: 0.16, cornerLoad: 0.92 },
    { label: 'Apex', phase: 'APEX', ratio: 0.0, cornerLoad: 1.0 },
    { label: 'Mid-Apex', phase: 'APEX', ratio: 0.08, cornerLoad: 0.92 },
    { label: 'Exit 1', phase: 'EXIT', ratio: 0.26, cornerLoad: 0.72 },
    { label: 'Exit 2', phase: 'EXIT', ratio: 0.48, cornerLoad: 0.5 },
    { label: 'Traction', phase: 'EXIT', ratio: 0.7, cornerLoad: 0.28 },
    { label: 'Straight', phase: 'STRAIGHT', ratio: 0.92, cornerLoad: 0.08 },
  ]

  const points = baseNodes.map((node, idx) => {
    const baseKmh = min + (top - min) * node.ratio
    const driverKmh = computeStyleTargetSpeedKmh({
      arcSample: {
        targetKmh: baseKmh,
        cornerPhase: node.phase,
        cornerLoad: node.cornerLoad,
      },
      ratings,
      car,
      effectiveEngine: effEng,
      style: st,
      styleOverride,
    })
    return {
      idx,
      label: node.label,
      phase: node.phase,
      baseKmh: Math.round(baseKmh),
      driverKmh: Math.round(Math.min(top + 14, Math.max(min - 8, driverKmh))),
    }
  })

  return {
    style: st,
    points,
    entryKmh: points[3].driverKmh, // 100m braking zone
    apexKmh: points[6].driverKmh, // Apex minimum
    exitKmh: points[9].driverKmh, // Corner exit
    topKmh: points[0].driverKmh, // Approach / straight
  }
}

/**
 * Computes realistic speed multipliers from tire degradation/cliff,
 * PU health wear, and driver injury severity.
 *
 * Tire wear model:
 * - ~0.25s per 10% wear loss (linear until 45%)
 * - Significant grip loss starts at 45-50% wear
 * - Cliff past 70% wear (thermal/tread degradation)
 */
export function computeDynamicPaceDegradation({
  tireWear = 0,
  engineHealth = 100,
  injured = false,
  injurySeverity = 0,
  fuelFractionRemaining = 0.5,
}) {
  // 1. Tire wear curve with progressive degradation
  // - ~0.25s per 10% wear = ~0.025 pace loss per 1% wear (until cliff)
  // - Grip loss accelerates at 45-50% wear
  // - Cliff past 70% wear
  const clampedWear = Math.max(0, Math.min(100, tireWear))
  let tireMult
  if (clampedWear <= 45) {
    // Linear degradation: ~0.25s per 10% wear = 0.025s per 1%
    // Base lap time ~90s, so 0.25/90 = 0.00278 per 1% = 0.0278 per 10%
    tireMult = 1 - (clampedWear / 100) * 0.0278
  } else if (clampedWear <= 70) {
    // Accelerated degradation from 45-70%: compound loss + thermal issues
    // At 45%: ~0.9875, at 70%: ~0.93
    const baseAt45 = 1 - 0.45 * 0.0278 // ~0.9875
    tireMult = baseAt45 - ((clampedWear - 45) / 25) * 0.0575 // 0.9875 -> 0.93
  } else {
    // Tire cliff past 70% - severe thermal/tread degradation
    tireMult = Math.max(0.55, 0.93 - ((clampedWear - 70) / 30) * 0.38)
  }

  // 2. Engine / Power Unit health degradation (keeps >=99% optimal performance down to 20% health -> 7-8 races per PU)
  const clampedHealth = Math.max(0, Math.min(100, engineHealth))
  const healthLoss = 100 - clampedHealth
  const deratePenalty = clampedHealth < 20 ? ((20 - clampedHealth) / 20) * 0.36 : 0
  const engineMult = Math.max(0.62, 1 - healthLoss * 0.0001 - deratePenalty)

  // 3. Combined wear-down factor
  const wearMult = tireMult * engineMult

  // 4. Driver physical injury pace drop (dynamic severity 0..1)
  const effSeverity = injured ? Math.max(0.25, Math.min(0.9, injurySeverity || 0.45)) : 0
  const injuryMult = Math.max(0.58, 1 - effSeverity * 0.42)

  // 5. Realistic fuel burn effect (full tank ~2.8% heavier lap pace vs nearly empty end-of-race)
  const fuelMult = 1 - Math.max(0, Math.min(1, fuelFractionRemaining)) * 0.028

  return {
    tireMult,
    engineMult,
    wearMult,
    injuryMult,
    fuelMult,
    totalMult: wearMult * injuryMult * fuelMult,
    wearSlowdownPct: Math.round((1 - wearMult) * 1000) / 10,
    injurySlowdownPct: Math.round((1 - injuryMult) * 1000) / 10,
  }
}
