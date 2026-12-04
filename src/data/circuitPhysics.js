import { svgPathProperties } from 'svg-path-properties'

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

const SAMPLE_BINS = 360

/**
 * Builds an exact arc-length parameterized spline sampler using svg-path-properties
 * plus a forward braking / cornering speed profile envelope for each circuit.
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
    })
  }

  // Second pass: measure geometric turning angle across symmetric arc-length chord window
  const rawCornerSpeeds = new Array(SAMPLE_BINS)
  const span = 5 // ~5/360 = 1.4% of lap look-across
  for (let i = 0; i < SAMPLE_BINS; i++) {
    const prev = samples[(i - span + SAMPLE_BINS) % SAMPLE_BINS]
    const curr = samples[i]
    const next = samples[(i + span) % SAMPLE_BINS]

    // Compare incoming and outgoing unit tangent dot products
    const dotIn = Math.max(-1, Math.min(1, prev.tx * curr.tx + prev.ty * curr.ty))
    const dotOut = Math.max(-1, Math.min(1, curr.tx * next.tx + curr.ty * next.ty))
    const dotSpan = Math.max(-1, Math.min(1, prev.tx * next.tx + prev.ty * next.ty))
    const worstDot = Math.min(dotIn, dotOut, dotSpan)

    // Angle change in radians (0 = pure straight, ~pi = hairpin)
    const turnRad = Math.acos(worstDot)
    // Physics-inspired lateral speed curve between minCornerKmh and topSpeedKmh
    // Small bend (< 0.14 rad) remains flat-out (~0.94..1.0); sharp hairpins drop toward minCornerKmh
    const sharpness = Math.min(1, Math.pow(turnRad / 1.55, 0.88))
    rawCornerSpeeds[i] =
      profile.topSpeedKmh - sharpness * (profile.topSpeedKmh - profile.minCornerKmh)
  }

  // Third pass: forward & backward longitudinal braking/traction smoothing pass
  // Cars brake early approaching tight corners and accelerate gradually exiting apexes.
  // Adjust braking/accel based on circuit profile - tighter circuits need sharper braking
  const circuitTightness = 1 + (profile.minCornerKmh / profile.topSpeedKmh) // ~0.2-0.3
  const brakeDropPerBin = Math.round(26 * (1 + circuitTightness * 0.3)) // 26-35
  const accelGainPerBin = Math.round(14 * (1 - circuitTightness * 0.2)) // 14-11
  // Initialize envelope from rawCornerSpeeds
  const envelope = [...rawCornerSpeeds]
  for (let pass = 0; pass < 2; pass++) {
    // Forward pass: acceleration limit leaving corners
    for (let i = 0; i < SAMPLE_BINS; i++) {
      const prev = envelope[(i - 1 + SAMPLE_BINS) % SAMPLE_BINS]
      envelope[i] = Math.min(envelope[i], prev + accelGainPerBin)
    }
    // Backward pass: braking distance approaching tight corners
    for (let i = SAMPLE_BINS - 1; i >= 0; i--) {
      const next = envelope[(i + 1) % SAMPLE_BINS]
      envelope[i] = Math.min(envelope[i], next + brakeDropPerBin)
    }
  }

  // Calibrate envelope so mean speed closely matches the researched circuit avgSpeedKmh
  const meanEnv = envelope.reduce((s, v) => s + v, 0) / SAMPLE_BINS
  const avgScale = meanEnv > 1 ? profile.avgSpeedKmh / meanEnv : 1

  for (let i = 0; i < SAMPLE_BINS; i++) {
    const calibrated = Math.max(
      profile.minCornerKmh,
      Math.min(profile.topSpeedKmh, envelope[i] * avgScale),
    )
    samples[i].targetKmh = calibrated
    samples[i].cornerFactor = calibrated / Math.max(1, profile.avgSpeedKmh)
  }

  return {
    totalLen,
    profile,
    samples,
  }
}

/**
 * Interpolates exact position, normal, heading angle, and target speed (km/h)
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
    }
  }
  const n = sampler.samples.length
  const wrapped = ((progress % 1) + 1) % 1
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

  // Shortest angular interpolation
  let diff = b.angle - a.angle
  if (diff > 180) diff -= 360
  if (diff < -180) diff += 360

  return {
    x,
    y,
    angle: a.angle + diff * t,
    targetKmh: a.targetKmh + (b.targetKmh - a.targetKmh) * t,
    cornerFactor: a.cornerFactor + (b.cornerFactor - a.cornerFactor) * t,
  }
}

/**
 * Computes realistic speed multipliers from tire degradation/cliff,
 * PU health wear, and driver injury severity.
 */
export function computeDynamicPaceDegradation({
  tireWear = 0,
  engineHealth = 100,
  injured = false,
  injurySeverity = 0,
  fuelFractionRemaining = 0.5,
}) {
  // 1. Tire wear curve with thermal/tread cliff past 70% wear
  const clampedWear = Math.max(0, Math.min(100, tireWear))
  let tireMult
  if (clampedWear <= 35) {
    tireMult = 1 - (clampedWear / 35) * 0.015 // 1.000 -> 0.985
  } else if (clampedWear <= 70) {
    tireMult = 0.985 - ((clampedWear - 35) / 35) * 0.08 // 0.985 -> 0.905
  } else {
    // Tire cliff past 70%
    tireMult = Math.max(0.62, 0.905 - ((clampedWear - 70) / 30) * 0.285)
  }

  // 2. Engine / Power Unit health degradation
  const clampedHealth = Math.max(0, Math.min(100, engineHealth))
  const healthLoss = 100 - clampedHealth
  const deratePenalty = clampedHealth < 55 ? ((55 - clampedHealth) / 55) * 0.14 : 0
  const engineMult = Math.max(0.62, 1 - healthLoss * 0.0022 - deratePenalty)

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
