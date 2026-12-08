/**
 * Realistic F1 Rigid-Body & Vehicle Dynamics Physics Engine
 * Powered by cannon-es (CANNON.World rigid-body solver, SAPBroadphase, ContactMaterial)
 * combined with F1 aerodynamics, hybrid ERS, tire thermodynamics, and fuel inertia.
 */

import {
  Body,
  Box,
  ContactMaterial,
  Material,
  SAPBroadphase,
  Vec3,
  World,
} from 'cannon-es'

export const F1_DRY_MASS_KG = 798
export const GRAVITY_MS2 = 9.81
export const AIR_DENSITY = 1.225
export const ERS_MAX_POWER_W = 120_000 // FIA 120 kW MGU-K limit

export const ERS_MODES = {
  harvest: { id: 'harvest', label: 'HARVEST', powerScale: 0.25, regenScale: 1.45, color: '#4cc38a' },
  balanced: { id: 'balanced', label: 'BALANCED', powerScale: 0.72, regenScale: 1.0, color: '#5b9dd9' },
  overtake: { id: 'overtake', label: 'OVERTAKE', powerScale: 1.0, regenScale: 0.65, color: '#e05252' },
}

export const TIRE_THERMAL_WINDOWS = {
  soft: { optMin: 88, optMax: 108, heatGain: 1.15, peakMu: 1.54 },
  medium: { optMin: 92, optMax: 112, heatGain: 1.0, peakMu: 1.49 },
  hard: { optMin: 96, optMax: 118, heatGain: 0.88, peakMu: 1.45 },
  intermediate: { optMin: 62, optMax: 86, heatGain: 0.95, peakMu: 1.28 },
  wet: { optMin: 45, optMax: 72, heatGain: 0.85, peakMu: 1.22 },
}

// 8-speed F1 gear top-speed thresholds (km/h)
const GEAR_THRESHOLDS_KMH = [0, 95, 138, 178, 218, 255, 290, 322, 375]

/**
 * Computes realistic F1 gear (1..8) and engine RPM (4800..12650) from current speed.
 */
export function computeGearAndRpm(speedKmh) {
  const v = Math.max(0, speedKmh)
  if (v < 8) {
    return { gear: 1, rpm: 4800 + Math.round(v * 350) }
  }
  let gear = 1
  for (let g = 1; g <= 8; g++) {
    if (v >= GEAR_THRESHOLDS_KMH[g - 1]) gear = g
  }
  const low = GEAR_THRESHOLDS_KMH[gear - 1]
  const high = GEAR_THRESHOLDS_KMH[gear] || 375
  const frac = Math.max(0, Math.min(1, (v - low) / Math.max(1, high - low)))
  const rpm = Math.round(9200 + frac * 3450)
  return { gear, rpm }
}

/**
 * Derives circuit aero downforce trim (0.85 low-drag power circuits .. 1.16 high-downforce street circuits).
 */
export function computeCircuitAeroTrim(profile = {}) {
  const top = profile.topSpeedKmh || 326
  const avg = profile.avgSpeedKmh || 218
  // Higher top speed + lower relative corner demand => lower drag wing trim
  const dragBias = (top - 325) / 140 - (215 - avg) / 180
  return Math.max(0.85, Math.min(1.16, 1.0 - dragBias))
}

/*
 * DEFERRED FEATURE (kept in comments for later design):
 * Wet-weather car equalization & Rain Master driver bonus:
 * - Concept: In the wet, car stats equalize heavily (~85% toward 86 avg) so driver skill dominates.
 * - Top 3-4 fastest car gate: Max Verstappen gets a +18 WET Rain Master boost ONLY when his
 *   car is actually competitive (Top 3-4 fastest car on the grid by car.avg), giving >90% win /
 *   ~100% Top-3 odds even from P22; outside Top 4 cars the extra overdrive is gated to 0.
 *
 * export const WET_WEATHER_BONUSES = {
 *   max_verstappen: { bonus: 18, gripBonus: 0.112, paceBonus: 0.036, rainControl: 0.12, badge: '+18 WET', label: 'Rain Master' },
 * }
 * export function getDriverWetBonus(driverId = '') { ... }
 * export function computeWetEqualizationFactor(trackWetness = 0) {
 *   return trackWetness < 18 ? 0 : Math.max(0, Math.min(1, (trackWetness - 15) / 30))
 * }
 */

/**
 * Computes how effectively a driver extracts the car's physical mechanical & aero limit.
 * Elite GOAT-tier ratings (pace, racecraft, late_braking, overall 95+) extract ~101.8%
 * relative to baseline 85-rated drivers (~98.5%), without altering car base physics.
 */
export function computeDriverLimitExtraction(ratings = {}, trackWetness = 0) {
  const pace = Number(ratings.pace ?? 85)
  const racecraft = Number(ratings.racecraft ?? 85)
  const lateBraking = Number(ratings.late_braking ?? 84)
  const cornerEntry = Number(ratings.corner_entry ?? 84)
  const awareness = Number(ratings.awareness ?? 85)
  const experience = Number(ratings.experience ?? 82)
  const overall = Number(ratings.overall ?? 85)

  const composite =
    racecraft * 0.28 +
    overall * 0.26 +
    pace * 0.24 +
    lateBraking * 0.12 +
    cornerEntry * 0.1

  // Centered around 86 -> 1.000; balanced extraction for multi-contender parity
  const dryExtraction = 1 + ((composite - 86) / 100) * 0.056

  // Wet-weather mastery: baseline rain skill from racecraft/awareness/experience
  // (To re-enable Top-4 gated Max bonus: multiply in wetFactor * wetBonus.gripBonus * (isTop4Car ? 1 : 0))
  const wetNorm = Math.max(0, Math.min(1, trackWetness / 100))
  const wetSkill = (racecraft * 0.4 + awareness * 0.35 + experience * 0.25 - 84) / 100
  const wetMastery = 1 + wetNorm * wetSkill * 0.22

  // Dirty air composure: light aero wash so chasing cars can close up and overtake
  const dirtyAirResistance = 0.94 + Math.min(0.04, Math.max(0, (racecraft - 75) / 25) * 0.04)

  return {
    dryExtraction,
    wetMastery,
    dirtyAirResistance,
  }
}

/**
 * Computes tire temperature evolution (°C) and resulting thermal friction multiplier.
 */
export function stepTireThermalModel({
  tireId = 'medium',
  currentTempC = 82,
  speedMs = 60,
  latG = 1.0,
  trackWetness = 0,
  safetyCar = false,
  vsc = false,
  dtRaceSec = 0.25,
}) {
  const win = TIRE_THERMAL_WINDOWS[tireId] || TIRE_THERMAL_WINDOWS.medium
  const ambientCooling = 26 + (trackWetness / 100) * 14
  const neutralHeatScale = safetyCar ? 0.45 : vsc ? 0.62 : 1
  const workHeat = (Math.abs(latG) * 16 + (speedMs / 90) * 18) * win.heatGain * neutralHeatScale
  const wetCooling = (trackWetness / 100) * (['intermediate', 'wet'].includes(tireId) ? 6 : 18)
  const targetTempC = Math.max(35, Math.min(132, ambientCooling + workHeat - wetCooling + 36))

  const nextTempC = currentTempC + (targetTempC - currentTempC) * Math.min(1, 0.22 * dtRaceSec)

  let thermalGripMult = 1.0
  if (nextTempC < win.optMin) {
    const coldDelta = win.optMin - nextTempC
    thermalGripMult = Math.max(0.88, 1 - coldDelta * 0.0028)
  } else if (nextTempC > win.optMax) {
    const hotDelta = nextTempC - win.optMax
    thermalGripMult = Math.max(0.86, 1 - hotDelta * 0.0042)
  }

  return {
    tempC: Math.round(nextTempC * 10) / 10,
    thermalGripMult,
    inWindow: nextTempC >= win.optMin && nextTempC <= win.optMax,
  }
}

/**
 * Computes instantaneous aerodynamic downforce (N), drag force (N), and
 * maximum lateral cornering speed limit given local curvature radius.
 */
export function computeAeroAndCornerLimit({
  speedMs,
  massKg,
  car = {},
  effectiveEngine = 85,
  cornerRadiusM = 500,
  downforceTrim = 1.0,
  dirtyAirResistance = 0.88,
  drsActive = false,
  slipstream = false,
  dirtyAir = false,
  frontWingDamage = false,
  gripMult = 1.0,
  tireWear = 0,
  sub80Breakthrough = false,
}) {
  // DEFERRED WET EQUALIZATION NOTE:
  // If re-enabled later, blend car.aero / car.chassis / effectiveEngine toward 86 by
  // computeWetEqualizationFactor(trackWetness) * 0.85 and neutralize sub80ChassisScale toward 1.0.
  const aeroNorm = ((car.aero ?? 84) - 84) / 100
  const chassisNorm = ((car.chassis ?? 84) - 84) / 100
  const engineNorm = (effectiveEngine - 84) / 100
  const carAvg = Number.isFinite(Number(car?.avg))
    ? Number(car.avg)
    : ((car?.aero ?? 84) + (car?.engine ?? 84) + (car?.chassis ?? 84)) / 3
  const sub80ChassisScale =
    carAvg < 80 ? (sub80Breakthrough ? 1.014 : 1 - (0.042 + (80 - carAvg) * 0.0024)) : 1.0

  // Base F1 coefficients scaled by circuit aero trim
  let clA = 3.5 * downforceTrim * (1 + aeroNorm * 0.075) * (frontWingDamage ? 0.84 : 1.0)
  if (dirtyAir) clA *= dirtyAirResistance

  let cdA = 0.94 * (0.9 + 0.1 * downforceTrim) * (1 - aeroNorm * 0.04) * (frontWingDamage ? 1.05 : 1.0)
  if (drsActive) cdA *= 0.68
  if (slipstream) cdA *= 0.76

  const q = 0.5 * AIR_DENSITY * speedMs * speedMs
  const downforceN = q * clA
  const dragN = q * cdA
  const rollingN = 0.015 * massKg * GRAVITY_MS2

  // Realistic F1 tire degradation curve:
  // - Linear pace loss of -0.25s per 10% wear up to 50% (~1.25s total drop at 50%)
  // - Accelerated grip loss between 50-70% (losing additional ~1.5s pace)
  // - Severe performance cliff past 70% (massive grip drop-off)
  const clampedWear = Math.max(0, Math.min(100, tireWear))
  let tireWearGripMult
  if (clampedWear <= 50) {
    // Linear loss: 10% wear = -0.25s pace (approx 0.0028 mu drop per 10% on 90s lap)
    tireWearGripMult = 1 - (clampedWear / 100) * 0.028
  } else if (clampedWear <= 70) {
    // Accelerated loss 50-70%
    const baseAt50 = 1 - 0.5 * 0.028 // 0.986
    const additionalLoss = ((clampedWear - 50) / 20) * 0.082 // Drop another 8.2% grip
    tireWearGripMult = baseAt50 - additionalLoss // 0.986 -> 0.904
  } else {
    // Severe Performance Cliff > 70%
    const baseAt70 = 0.904
    // Rapid falloff toward 0.50 grip at 100% wear
    tireWearGripMult = Math.max(0.48, baseAt70 - ((clampedWear - 70) / 30) * 0.424)
  }

  // Effective mechanical + aero tire grip mu (chassis determines mechanical ceiling)
  const baseMu = 1.5 * gripMult * tireWearGripMult * (1 + chassisNorm * 0.05) * sub80ChassisScale
  const normalForceN = massKg * GRAVITY_MS2 + downforceN
  const maxLatAccel = Math.max(5.5, (baseMu * normalForceN) / massKg)

  const safeRadius = Math.max(14, Math.min(2500, cornerRadiusM))
  const cornerMaxMs = Math.sqrt(maxLatAccel * safeRadius)

  // Engine ICE power (W): ~700..750 kW
  const icePowerW = 720_000 * (1 + engineNorm * 0.075) * sub80ChassisScale

  return {
    clA,
    cdA,
    downforceN,
    dragN,
    rollingN,
    icePowerW,
    maxLatAccel,
    cornerMaxMs,
  }
}

/**
 * Steps ERS battery SoC (0..100%) and returns electric MGU-K drive power (W) for this tick.
 */
export function stepErsSystem({
  ersBattery = 75,
  ersMode = 'balanced',
  cornerPhase = 'STRAIGHT',
  brakePct = 0,
  throttlePct = 100,
  safetyCar = false,
  vsc = false,
  dtRaceSec = 0.25,
}) {
  const mode = ERS_MODES[ersMode] || ERS_MODES.balanced
  let nextBat = Math.max(0, Math.min(100, ersBattery))
  let ersPowerW = 0

  if (cornerPhase === 'BRAKING' || brakePct > 15) {
    const regenRate = (6.0 + (brakePct / 100) * 7.5) * mode.regenScale
    nextBat = Math.min(100, nextBat + regenRate * dtRaceSec)
  } else if (!safetyCar && !vsc && throttlePct > 65 && nextBat > 4) {
    const deployFactor = cornerPhase === 'EXIT' ? 0.95 : cornerPhase === 'STRAIGHT' ? 0.85 : 0.2
    const drainRate = (2.6 + mode.powerScale * 5.0) * deployFactor
    nextBat = Math.max(0, nextBat - drainRate * dtRaceSec)
    ersPowerW = ERS_MAX_POWER_W * mode.powerScale * deployFactor
  } else if (safetyCar || vsc) {
    nextBat = Math.min(100, nextBat + 1.8 * dtRaceSec)
  }

  return {
    ersBattery: Math.round(nextBat * 10) / 10,
    ersPowerW,
  }
}

/**
 * Integrates one physics step (with internal sub-stepping for smooth braking/cornering accuracy).
 */
export function stepF1VehiclePhysics({
  currentSpeedKmh = 0,
  targetCornerKmh = 215,
  cornerPhase = 'STRAIGHT',
  cornerRadiusM = 450,
  downforceTrim = 1.0,
  fuelKg = 55,
  tireId = 'medium',
  tireTempC = 92,
  tireWear = 0,
  ersBattery = 75,
  ersMode = 'balanced',
  car = {},
  ratings = {},
  effectiveEngine = 85,
  gripMult = 1.0,
  brakeResponse = 1.0,
  throttleResponse = 1.0,
  drsActive = false,
  slipstream = false,
  dirtyAir = false,
  frontWingDamage = false,
  trackWetness = 0,
  safetyCar = false,
  vsc = false,
  speedCapKmh = 375,
  sub80Breakthrough = false,
  dtRaceSec = 0.25,
}) {
  const totalDt = Math.max(0.01, Math.min(1.5, dtRaceSec))
  const substeps = totalDt > 0.3 ? 2 : 1
  const safeDt = totalDt / substeps

  const massKg = F1_DRY_MASS_KG + Math.max(0, fuelKg)
  const driverLim = computeDriverLimitExtraction(ratings, trackWetness)

  let vMs = Math.max(0, currentSpeedKmh / 3.6)
  let curTempC = tireTempC
  let curErs = ersBattery
  let lastResult = null

  for (let s = 0; s < substeps; s++) {
    const preLatG = (vMs * vMs) / (Math.max(18, cornerRadiusM) * GRAVITY_MS2)
    const thermal = stepTireThermalModel({
      tireId,
      currentTempC: curTempC,
      speedMs: vMs,
      latG: Math.min(5.6, preLatG),
      trackWetness,
      safetyCar,
      vsc,
      dtRaceSec: safeDt,
    })
    curTempC = thermal.tempC

    const effGrip = gripMult * thermal.thermalGripMult * driverLim.wetMastery
    const aero = computeAeroAndCornerLimit({
      speedMs: vMs,
      massKg,
      car,
      effectiveEngine,
      cornerRadiusM,
      downforceTrim,
      dirtyAirResistance: driverLim.dirtyAirResistance,
      drsActive,
      slipstream,
      dirtyAir,
      frontWingDamage,
      gripMult: effGrip,
      tireWear: tireWear,
      sub80Breakthrough,
    })

    const vscScale = vsc ? 0.6 : 1.0
    const physicalTargetMs = Math.min(
      speedCapKmh / 3.6,
      (targetCornerKmh * vscScale) / 3.6,
      aero.cornerMaxMs * (vsc ? 0.64 : 1.0),
    )

    let throttlePct = 0
    let brakePct = 0
    if (vMs > physicalTargetMs + 1.1) {
      brakePct = Math.min(100, Math.round(35 + ((vMs - physicalTargetMs) / 26) * 65))
    } else {
      throttlePct = Math.min(100, Math.round(72 + ((physicalTargetMs - vMs) / 18) * 28))
    }
    if ((safetyCar || vsc) && vMs > physicalTargetMs * 0.96) {
      throttlePct = vsc ? 42 : 28
    }

    const ers = stepErsSystem({
      ersBattery: curErs,
      ersMode,
      cornerPhase,
      brakePct,
      throttlePct,
      safetyCar,
      vsc,
      dtRaceSec: safeDt,
    })
    curErs = ers.ersBattery

    let nextVMs
    let longAccelMs2

    if (brakePct > 0) {
      // Weight transfer increases front axle braking bite; late_braking & trail-braking add stability
      const trailBrakeBoost = 1 + Math.max(0, ((ratings.late_braking ?? 84) - 84) / 100) * 0.25
      const maxBrakeAccel = Math.min(
        56,
        (29 + (aero.downforceN / massKg) * 0.98) * effGrip * brakeResponse * trailBrakeBoost,
      )
      const desiredDecel = (vMs - physicalTargetMs) / safeDt
      const actualDecel = Math.min(maxBrakeAccel, desiredDecel)
      longAccelMs2 = -actualDecel
      nextVMs = Math.max(physicalTargetMs, vMs - actualDecel * safeDt)
    } else {
      // Rear traction + power curve propulsion (with DRS/slipstream overtaking punch)
      const passPowerBoost = drsActive ? 1.06 : slipstream ? 1.025 : 1.0
      const totalPowerW =
        (aero.icePowerW + ers.ersPowerW) *
        (throttlePct / 100) *
        throttleResponse *
        passPowerBoost *
        (0.985 + driverLim.dryExtraction * 0.015)
      const tractionLimitN =
        1.64 * effGrip * (massKg * GRAVITY_MS2 * 0.57 + aero.downforceN * 0.54)
      const rawDriveN = totalPowerW / Math.max(15, vMs)
      const driveN = Math.min(tractionLimitN, rawDriveN)
      const netForceN = driveN - aero.dragN - aero.rollingN
      longAccelMs2 = netForceN / massKg
      nextVMs = Math.min(physicalTargetMs, Math.max(0, vMs + longAccelMs2 * safeDt))
    }

    vMs = nextVMs
    const nextSpeedKmh = Math.max(0, vMs * 3.6)
    const { gear, rpm } = computeGearAndRpm(nextSpeedKmh)
    const latG = Math.min(
      5.6,
      Math.round(((vMs * vMs) / (Math.max(18, cornerRadiusM) * GRAVITY_MS2)) * 100) / 100,
    )
    const longG = Math.round((longAccelMs2 / GRAVITY_MS2) * 100) / 100

    lastResult = {
      speedKmh: nextSpeedKmh,
      targetMaxMs: physicalTargetMs,
      gear,
      rpm,
      throttlePct,
      brakePct,
      tireTempC: curTempC,
      thermalGripMult: thermal.thermalGripMult,
      inThermalWindow: thermal.inWindow,
      ersBattery: curErs,
      ersPowerW: ers.ersPowerW,
      downforceN: Math.round(aero.downforceN),
      latG,
      longG,
      massKg: Math.round(massKg * 10) / 10,
    }
  }

  return lastResult
}

/**
 * Creates a cannon-es 3D rigid-body physics world for a 22-car F1 grid.
 * Planar XY track frame: X = track distance (m), Y = lateral track position (m).
 * Normal load (m*g + aerodynamic downforce) is computed analytically in computeAeroAndCornerLimit.
 */
export function createF1CannonWorld(trackLengthM = 5412, drivers = []) {
  const world = new World({
    gravity: new Vec3(0, 0, 0),
  })
  world.broadphase = new SAPBroadphase(world)
  world.allowSleep = false

  const chassisMat = new Material('f1_chassis')

  world.addContactMaterial(
    new ContactMaterial(chassisMat, chassisMat, {
      friction: 0.04,
      restitution: 0.08,
    }),
  )

  const bodies = new Map()
  const pendingCollisions = []
  const collisionCooldowns = new Map()
  let worldRaceSec = 0

  for (const d of drivers) {
    const initMass = F1_DRY_MASS_KG + (d.fuelKg ?? 104)
    const body = new Body({
      mass: initMass,
      material: chassisMat,
      shape: new Box(new Vec3(2.5, 0.9, 0.45)),
      position: new Vec3(0, 0, 0.45),
      linearDamping: 0.0,
      angularDamping: 0.65,
      collisionFilterGroup: 4,
      collisionFilterMask: 0,
    })
    body.driverId = d.id
    body.lastSimProgress = 0
    body.solidUnlocked = false
    world.addBody(body)
    bodies.set(d.id, body)
  }

  world.addEventListener('beginContact', (event) => {
    const idA = event.bodyA?.driverId
    const idB = event.bodyB?.driverId
    if (!idA || !idB || idA === idB) return
    const key = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`
    const lastHit = collisionCooldowns.get(key) ?? -10
    if (worldRaceSec - lastHit < 2.5) return
    const relVel = event.bodyA.velocity.vsub(event.bodyB.velocity)
    const impactMs = relVel.length()
    if (Number.isFinite(impactMs) && impactMs > 0.6) {
      collisionCooldowns.set(key, worldRaceSec)
      pendingCollisions.push({
        driverA: idA,
        driverB: idB,
        impactMs: Math.round(impactMs * 100) / 100,
      })
    }
  })

  return {
    engine: 'cannon-es',
    trackLengthM: Math.max(500, trackLengthM),
    world,
    bodies,
    pendingCollisions,
    advanceClock(dt) {
      worldRaceSec += dt
    },
  }
}

/**
 * Steps all 22 F1 cars inside the cannon-es rigid-body world for one race tick,
 * applying aerodynamic/powertrain/steering forces and returning updated kinematics + contact events.
 */
export function stepF1CannonRaceWorld(cannonState, carInputs = [], dtRaceSec = 0.25) {
  const safeDt = Math.max(0.01, Math.min(1.85, dtRaceSec))
  const trackLen = cannonState.trackLengthM
  cannonState.advanceClock(safeDt)
  cannonState.pendingCollisions.length = 0

  const stepMeta = []

  // First sync positions and check overlap clearance before unlocking car-to-car contact
  const activePositions = []
  for (const input of carInputs) {
    const body = cannonState.bodies.get(input.id)
    if (!body || !input.active) continue
    if (Math.abs(input.progress - body.lastSimProgress) > 0.0004) {
      body.position.x = input.progress * trackLen
      body.velocity.x = Math.max(0, (input.currentSpeedKmh || 0) / 3.6)
    }
    if (input.progress >= 0.08 && input.status !== 'PIT') {
      activePositions.push({ id: input.id, x: body.position.x, y: body.position.y })
    }
  }

  for (const input of carInputs) {
    const body = cannonState.bodies.get(input.id)
    if (!body) continue

    if (!input.active) {
      body.velocity.set(0, 0, 0)
      body.angularVelocity.set(0, 0, 0)
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 0
      continue
    }

    // Unlock car-to-car collisions only after Turn 1 pack spreads AND car has clear space (disabled during SC/restarts)
    if (input.progress >= 0.18 && input.status !== 'PIT' && !input.safetyCar && !input.disableCollisions) {
      if (!body.solidUnlocked) {
        const overlapping = activePositions.some(
          (other) =>
            other.id !== input.id &&
            Math.abs(other.x - body.position.x) < 6.0 &&
            Math.abs(other.y - body.position.y) < 2.1,
        )
        if (!overlapping) {
          body.solidUnlocked = true
        }
      }
      if (body.solidUnlocked) {
        body.collisionFilterGroup = 2
        body.collisionFilterMask = 2
      } else {
        body.collisionFilterGroup = 4
        body.collisionFilterMask = 0
      }
    } else {
      body.collisionFilterGroup = 4
      body.collisionFilterMask = 0
    }

    const currentKmh =
      input.status === 'PIT' ? input.pitLimitKmh || 80 : Math.max(0, body.velocity.x * 3.6)
    const phys = stepF1VehiclePhysics({
      ...input,
      currentSpeedKmh: currentKmh,
      dtRaceSec: safeDt,
    })

    if (Math.abs(body.mass - phys.massKg) > 0.5) {
      body.mass = phys.massKg
      body.updateMassProperties()
    }

    const fx = phys.longG * GRAVITY_MS2 * phys.massKg
    const targetLatM = Math.max(-5.2, Math.min(5.2, input.targetLateralM || 0))
    stepMeta.push({ input, body, phys, fx, targetLatM })
  }

  // Sub-step cannon-es at <= 0.05s per step for unconditional spring & contact solver stability
  const substeps = Math.max(2, Math.min(36, Math.ceil(safeDt / 0.05)))
  const subDt = safeDt / substeps
  for (let s = 0; s < substeps; s++) {
    for (const { body, phys, fx, targetLatM } of stepMeta) {
      const fy = (targetLatM - body.position.y) * 6 * phys.massKg - body.velocity.y * 5 * phys.massKg
      body.applyForce(new Vec3(fx, fy, 0))
    }
    cannonState.world.step(subDt)
  }

  const resultsByDriver = new Map()
  for (const { input, body, phys } of stepMeta) {
    if (!Number.isFinite(body.position.x)) body.position.x = input.progress * trackLen
    if (!Number.isFinite(body.position.y)) body.position.y = 0
    if (!Number.isFinite(body.velocity.x)) body.velocity.x = (input.currentSpeedKmh || 0) / 3.6
    if (!Number.isFinite(body.velocity.y)) body.velocity.y = 0
    if (!Number.isFinite(body.angularVelocity.z)) body.angularVelocity.z = 0

    body.position.z = 0.45
    body.velocity.z = 0
    body.position.y = Math.max(-6.4, Math.min(6.4, body.position.y))
    body.angularVelocity.x = 0
    body.angularVelocity.y = 0

    if (input.status === 'PIT') {
      const pitMs = (input.pitLimitKmh || 80) / 3.6
      body.velocity.x = Math.min(pitMs, Math.max(0, body.velocity.x))
    } else {
      const microJitter = 1 + (Math.random() - 0.5) * 0.004
      const cappedMs = phys.targetMaxMs * microJitter
      body.velocity.x = Math.max(0, Math.min(cappedMs, body.velocity.x))
    }

    const nextProgress = Math.max(0, body.position.x / trackLen)
    body.lastSimProgress = nextProgress

    resultsByDriver.set(input.id, {
      ...phys,
      speedKmh: Math.max(0, body.velocity.x * 3.6),
      progress: nextProgress,
      lateralOffset: Math.max(-0.95, Math.min(0.95, body.position.y * 0.14)),
      yawWiggle: Math.max(-28, Math.min(28, body.angularVelocity.z * 8)),
    })
  }

  return {
    resultsByDriver,
    collisions: [...cannonState.pendingCollisions],
  }
}
