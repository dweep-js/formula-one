import { computed, getCurrentInstance, onUnmounted, reactive, ref } from 'vue'
import {
  TEAM_ACCENTS,
  TEAM_TEXT_COLORS,
  TIRES,
  curvatureSpeedFactor,
  loadTeamsAndDrivers,
  loadTracks,
  buildCircuitGeometry,
} from '../data/f1Data.js'
import {
  buildCircuit3DModel,
  MAX_CAR_LATERAL_WORLD,
  sample3DCircuitPoint,
} from '../data/circuit3d.js'
import {
  classifyDriverStyle,
  computeDynamicPaceDegradation,
  computeStyleTargetSpeedKmh,
  buildCircuitArcSampler,
  generateStyleCornerTrace,
  sampleArcCircuitPoint,
  getCircuitProfile,
  getCircuitTireProfile,
} from '../data/circuitPhysics.js'
import { buildCommentaryLine, F1_RULES_EXPLAINED } from '../data/commentary.js'
import {
  computeCircuitAeroTrim,
  createF1CannonWorld,
  ERS_MODES,
  F1_DRY_MASS_KG,
  stepF1CannonRaceWorld,
} from '../physics/f1PhysicsEngine.js'

export const GP_POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]
export const SPRINT_POINTS_TABLE = [8, 7, 6, 5, 4, 3, 2, 1]
export const MIN_RACE_DNF_LIMIT = 4
export const MAX_RACE_DNF_LIMIT = 5
export const SUB_80_CAR_RATING_THRESHOLD = 80
// Rarity level per car below 80 rating for a rare Top-8 breakthrough weekend (~6% chance per race across 8 backbencher cars)
export const SUB_80_CAR_TOP8_RARITY = 0.008
export const MAX_SEASON_ENGINES = 3
export const EXTRA_ENGINE_GRID_PENALTY = 15
export const MAX_STAT = 100

export function getCarRatingAvg(car = {}) {
  if (Number.isFinite(Number(car?.avg))) return Number(car.avg)
  const aero = Number(car?.aero ?? 80)
  const engine = Number(car?.engine ?? 80)
  const chassis = Number(car?.chassis ?? 80)
  return Math.round(((aero + engine + chassis) / 3) * 10) / 10
}
export const F1_CAR_LENGTH_M = 5.5
export const SC_MAX_CAR_LENGTHS = 10
export const SAFETY_CAR_FLEET = [
  { make: 'ASTON', brand: 'Aston Martin Vantage', shortLabel: 'SC·AM', color: '#006f62', accent: '#cde600' },
  { make: 'MERC', brand: 'Mercedes-AMG GT', shortLabel: 'SC·MB', color: '#d8dee9', accent: '#e05252' },
]
export const MIN_STAT = 1
export const SECTOR_SPLIT_FRACS = [0.333, 0.667]

/**
 * Determine official F1 timing color for a single sector time.
 * - purple: fastest time in that specific sector set by ANY driver in the session
 * - green: personal best time for this specific driver (not session-fastest)
 * - yellow: slower than the driver's own personal best in that sector
 * - grey: no sector time has been set yet
 */
export function getSectorColor(sectorTime, personalBestSector, sessionBestSector) {
  if (sectorTime === null || sectorTime === undefined || !Number.isFinite(sectorTime)) {
    return 'grey'
  }
  if (
    sessionBestSector !== null &&
    sessionBestSector !== undefined &&
    Number.isFinite(sessionBestSector) &&
    sectorTime <= sessionBestSector + 1e-6
  ) {
    return 'purple'
  }
  if (
    personalBestSector !== null &&
    personalBestSector !== undefined &&
    Number.isFinite(personalBestSector) &&
    sectorTime <= personalBestSector + 1e-6
  ) {
    return 'green'
  }
  return 'yellow'
}

export function formatLapTime(totalSec) {
  if (totalSec === null || totalSec === undefined || !Number.isFinite(totalSec) || totalSec <= 0) {
    return '--:--.---'
  }
  const mins = Math.floor(totalSec / 60)
  const secs = totalSec % 60
  return `${mins}:${secs.toFixed(3).padStart(6, '0')}`
}

export function formatSectorTime(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) {
    return '--.---'
  }
  return sec.toFixed(3)
}

export function clampStat(value, min = MIN_STAT, max = MAX_STAT) {
  const num = Number(value)
  if (!Number.isFinite(num)) return min
  return Math.max(min, Math.min(max, Math.round(num)))
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function calculateEffectiveEngine(baseEngine, durability, health) {
  // High durability (100) reduces power (-12); low durability (0) boosts power (+3)
  const durabilityDelta = 3 - (durability / 100) * 15
  // Keep optimal power (~98.5-100%) across 7-8 races (down to 20% PU health), then derate steeply below 20%
  const clampedH = Math.max(0, Math.min(100, Number(health ?? 100)))
  const healthFactor =
    clampedH >= 20
      ? 0.985 + 0.015 * ((clampedH - 20) / 80)
      : 0.6 + 0.385 * (clampedH / 20)
  return Math.max(30, Math.round((baseEngine + durabilityDelta) * healthFactor * 10) / 10)
}

export function expectedRaceEngineWear(durability) {
  // Optimal for 7-8 GP races per PU (~8.5-11.5% wear/race); higher durability = more wear
  return Math.round((8.5 + (durability / 100) * 3.0) * 10) / 10
}

export function interpolateRoutePoint(route, lapFraction) {
  if (!route || route.length === 0) return { x: 0.5, y: 0.5 }
  const n = route.length
  const wrapped = ((lapFraction % 1) + 1) % 1
  const scaled = wrapped * n
  const idx = Math.floor(scaled) % n
  const next = (idx + 1) % n
  const t = scaled - Math.floor(scaled)
  const [x1, y1] = route[idx]
  const [x2, y2] = route[next]
  return {
    x: x1 + (x2 - x1) * t,
    y: y1 + (y2 - y1) * t,
  }
}

export function useF1Sim() {
  const tracks = loadTracks()
  const { teams: rawTeams, drivers: rawDrivers } = loadTeamsAndDrivers()

  const initialTeamsSnapshot = rawTeams.map((t) => ({
    id: t.id,
    name: t.name,
    color: t.color,
    car: { ...t.car },
  }))
  const initialDriversSnapshot = rawDrivers.map((d) => ({
    id: d.id,
    teamId: d.teamId,
    team: d.team,
    teamColor: d.teamColor,
    seat: d.seat,
    name: d.name,
    number: d.number,
    nationality: d.nationality,
    ratings: { ...d.ratings },
  }))

  function buildDefaultCalendar() {
    return tracks
      .filter((t) => t.round != null)
      .sort((a, b) => a.round - b.round)
      .map((t, index) => ({
        id: `cal-${t.folder}-${index + 1}`,
        round: index + 1,
        trackFolder: t.folder,
        name: t.name,
        country: t.country,
        location: t.location,
        date: t.date || 'TBD',
        sprint: Boolean(t.sprint),
        laps: t.laps || 55,
        rainMin: t.rain?.min_percent ?? 10,
        rainMax: t.rain?.max_percent ?? 20,
        homologationPending: Boolean(t.homologationPending),
      }))
  }

  const calendar = ref(buildDefaultCalendar())
  const activeRoundIndex = ref(0)
  const calendarConfigured = ref(false)
  const sessionType = ref(calendar.value[0]?.sprint ? 'SPRINT' : 'GP') // SPRINT | GP
  const selectedTrackFolder = ref(calendar.value[0]?.trackFolder || tracks[0]?.folder || 'Bahrain')
  const playerTeamId = ref('oracle_red_bull_racing')
  const autoPitStrategy = ref(true)
  const liveryAngle = ref('right') // front | left | right
  const simSpeed = ref(1) // 0.5 | 1 | 2 | 4

  // Persistent team engineering state across the championship
  const teamStates = reactive({})
  for (const t of rawTeams) {
    teamStates[t.id] = {
      ...t,
      car: { ...t.car },
      engineHealth: 100,
      enginesUsed: 1,
      durability: 50, // 0 = ~8.5% wear/race, 100 = ~11.5% wear/race (more durability = more wear; ~7-8 optimal races per PU)
      points: 0,
      lastRaceWear: 0,
    }
  }

  // Persistent driver career/season state + live race state
  const driverStates = ref(
    rawDrivers.map((d, idx) => ({
      ...d,
      styleOverride: 'auto',
      style: classifyDriverStyle(d.ratings, 'auto'),
      seasonPoints: 0,
      wins: 0,
      podiums: 0,
      injured: false,
      injuryNote: '',
      // Live race fields
      gridPos: idx + 1,
      position: idx + 1,
      normalTire: 'medium',
      wetTire: 'intermediate',
      tire: 'medium',
      tireWear: 0,
      stintLaps: 0,
      progress: 0, // laps completed (float)
      speedKmh: 0,
      gapSec: 0,
      status: 'READY', // READY | RACING | PIT | DRS | INJURED | DSQ | DNF | FINISHED
      drsActive: false,
      pitTimer: 0,
      raceEngineWear: 0,
      finishedLapTime: 0,
      queuedPitTire: null,
      currentRate: 0.04,
      lateralOffset: 0,
      targetLateral: 0,
      yawWiggle: 0,
      frontWingDamage: false,
      damagedLapsRemaining: 0,
      trackLimitWarnings: 0,
      penaltySec: 0,
      enginesUsed: 1,
      pendingGridPenalty: 0,
      gridPenaltyApplied: 0,
      ersBattery: 100,
      ersMode: 'balanced',
      manualErsOverride: false,
      inScTrain: false,
      scGapCarLengths: 0,
      restartBoost: 1.0,
      scPenaltyCooldownSec: -10,
      blueFlagActive: false,
      blueFlagBy: '',
      blueFlagTimerSec: 0,
      blueFlagPenaltyCooldownSec: -10,
      blueFlagViolations: 0,
      illegalOvertakeWarnings: 0,
      slowYellowCooldownSec: -30,
      tireTempC: 86,
      fuelKg: 104,
      sectors: [null, null, null],
      bestSectors: [null, null, null],
      sectorColors: ['grey', 'grey', 'grey'],
      lastLapSec: null,
      bestLapSec: null,
      bestLapNumber: null,
      hasFastestLap: false,
      drsUsedOnLap: false,
      _timingLap: 0,
      _timingNextSector: 1,
      _sectorStartRaceSec: 0,
      _lapStartRaceSec: 0,
      _lapSectorTimes: [null, null, null],
      _lapSectorsValid: [false, false, false],
      telemetry: {
        speedKmh: 0,
        gear: 1,
        rpm: 4800,
        throttlePct: 0,
        brakePct: 0,
        ersPct: 100,
        ersMode: 'balanced',
        tireTempC: 86,
        fuelKg: 104,
        latG: 0,
        longG: 0,
        downforceN: 0,
        massKg: F1_DRY_MASS_KG + 104,
        entryKmh: 0,
        apexKmh: 0,
        exitKmh: 0,
        peakSpeedKmh: 0,
        cornerPhase: 'STRAIGHT',
      },
    })),
  )

  const raceState = reactive({
    running: false,
    paused: false,
    finished: false,
    elapsedSec: 0,
    currentLap: 0,
    trackWetness: 0, // 0..100
    rainTarget: 0,
    weatherLabel: 'Dry',
    trackRubberGrip: 0.985,
    safetyCar: false,
    safetyCarLapsLeft: 0,
    safetyCarReason: '',
    safetyCarBrand: SAFETY_CAR_FLEET[0].brand,
    safetyCarMake: SAFETY_CAR_FLEET[0].make,
    safetyCarPhase: 'IDLE', // IDLE | PIT_EXIT | ON_TRACK | PIT_IN
    safetyCarProgress: 0,
    safetyCarLateral: 0,
    safetyCarSpeedKmh: 0,
    safetyCarLeaderCaughtUp: false,
    vsc: false,
    vscTimerSec: 0,
    vscReason: '',
    scRestartUntilSec: -10,
    extremeRainScSec: 0,
    concludedUnderSC: false,
    postponed: false,
    postponedReason: '',
    flagStatus: 'GREEN', // GREEN | YELLOW | RED
    flagReason: '',
    flagTimerSec: 0,
    flagSector: 0,
    flagZoneLapFrac: null,
    flagHazardKind: '',
    blueFlagCount: 0,
    maxDnfs: MAX_RACE_DNF_LIMIT,
    sessionBestSectors: [null, null, null],
    sessionBestSectorDrivers: [null, null, null],
    fastestLap: null,
    fastestLapHistory: [],
  })

  const weekendState = reactive({
    stage: calendar.value[0]?.sprint ? 'SPRINT' : 'GP',
    completed: {},
    sprintGrid: null,
    qualiGrid: null,
    lastSessionReport: null,
  })

  const raceLog = ref([])
  const commentaryFeed = ref([])
  let logSeq = 1
  let commentarySeq = 1
  let lastOvertakeCommentarySec = -10
  let lastRecoveryCommentarySec = -10
  let lastDefenseCommentarySec = -10
  let lastSafetyCarTriggeredSec = -120
  let lastSafetyCarClearedSec = -120
  let lastVscTriggeredSec = -90
  let lastGiveBackLogSec = -10
  let lastFastestLapCommentarySec = -20
  const pairPassCooldown = new Map()
  let timerId = null

  const currentTrack = computed(
    () => tracks.find((t) => t.folder === selectedTrackFolder.value) || tracks[0],
  )

  // DEFERRED FEATURE NOTE: top4CarTeamIds (top 4 teams sorted by car avg) was used to gate
  // full Max Verstappen wet-weather P22->P1 Rain Master bonuses to competitive Top 3-4 cars.
  // const top4CarTeamIds = computed(() => { ... })

  const activeCircuitTires = computed(() => {
    const folder = currentTrack.value?.folder
    const map = {}
    for (const [id, base] of Object.entries(TIRES)) {
      const prof = getCircuitTireProfile(folder, id)
      map[id] = {
        ...base,
        wearPerLap: prof.wearPerLap ?? base.wearPerLap,
        expectedLaps: prof.expectedLaps ?? 25,
      }
    }
    return map
  })

  const currentCalendarEntry = computed(() => {
    const byIdx = calendar.value[activeRoundIndex.value]
    if (byIdx && byIdx.trackFolder === selectedTrackFolder.value) return byIdx
    return calendar.value.find((c) => c.trackFolder === selectedTrackFolder.value) || null
  })

  const isSprintWeekend = computed(() => Boolean(currentCalendarEntry.value?.sprint))

  const weekendSchedule = computed(() =>
    isSprintWeekend.value
      ? ['FP1', 'SQ', 'SPRINT', 'QUALI', 'GP']
      : ['FP1', 'FP2', 'FP3', 'QUALI', 'GP'],
  )

  const activeLaps = computed(() => {
    const base = currentCalendarEntry.value?.laps ?? currentTrack.value?.laps ?? 55
    return sessionType.value === 'SPRINT' ? Math.max(10, Math.round(base * 0.34)) : base
  })

  const playerTeam = computed(() => teamStates[playerTeamId.value] || Object.values(teamStates)[0])

  const playerDrivers = computed(() =>
    driverStates.value
      .filter((d) => d.teamId === playerTeam.value?.id)
      .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99)),
  )

  const TIME_SCALE = 5.2

  const sortedStandings = computed(() => {
    const profile = getCircuitProfile(currentTrack.value?.folder)
    const realLapSec = (profile.lengthKm / Math.max(120, profile.avgSpeedKmh)) * 3600
    return [...driverStates.value].sort((a, b) => {
      const inactive = (s) => s === 'DNF' || s === 'DSQ'
      if (inactive(a.status) !== inactive(b.status)) {
        return inactive(a.status) ? 1 : -1
      }
      const aFin = a.status === 'FINISHED'
      const bFin = b.status === 'FINISHED'
      if (aFin && bFin) {
        const tA = (a.finishedLapTime || 0) * TIME_SCALE + (a.penaltySec || 0)
        const tB = (b.finishedLapTime || 0) * TIME_SCALE + (b.penaltySec || 0)
        if (tA !== tB) return tA - tB
        return a.gridPos - b.gridPos
      }
      if (aFin !== bFin) {
        return aFin ? -1 : 1
      }
      const adjA = a.progress - (a.penaltySec || 0) / realLapSec
      const adjB = b.progress - (b.penaltySec || 0) / realLapSec
      if (adjB !== adjA) return adjB - adjA
      return a.gridPos - b.gridPos
    })
  })

  const raceLeader = computed(() => sortedStandings.value[0] || null)

  const constructorStandings = computed(() =>
    Object.values(teamStates).sort((a, b) => b.points - a.points || b.car.avg - a.car.avg),
  )

  const seasonDriverStandings = computed(() =>
    [...driverStates.value].sort(
      (a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins || (b.ratings?.overall || 0) - (a.ratings?.overall || 0),
    ),
  )

  const circuitSampler = ref(null)
  const circuit3dModel = computed(() => buildCircuit3DModel(currentTrack.value))
  let cannonWorld = null

  const safetyCarOverlay = computed(() => {
    if (!raceState.safetyCar && raceState.safetyCarPhase === 'IDLE') return null
    const fleetSpec =
      SAFETY_CAR_FLEET.find((f) => f.make === raceState.safetyCarMake) || SAFETY_CAR_FLEET[0]
    return {
      active: raceState.safetyCar || raceState.safetyCarPhase !== 'IDLE',
      brand: fleetSpec.brand,
      make: fleetSpec.make,
      shortLabel: fleetSpec.shortLabel,
      phase: raceState.safetyCarPhase,
      progress: raceState.safetyCarProgress,
      lateralWorld: Math.max(
        -MAX_CAR_LATERAL_WORLD,
        Math.min(MAX_CAR_LATERAL_WORLD, raceState.safetyCarLateral || 0),
      ),
      speedKmh: Math.round(raceState.safetyCarSpeedKmh || 0),
      color: fleetSpec.color,
      accent: fleetSpec.accent,
      leaderCaughtUp: raceState.safetyCarLeaderCaughtUp,
    }
  })

  const trackCarsOverlay = computed(() => {
    const model3d = circuit3dModel.value
    // Render P22 -> P1 so leader P1 is always layered cleanly on top
    return [...driverStates.value]
      .sort((a, b) => b.position - a.position)
      .map((d) => {
        const clampedLat = Math.max(
          -MAX_CAR_LATERAL_WORLD,
          Math.min(MAX_CAR_LATERAL_WORLD, Number.isFinite(d.lateralOffset) ? d.lateralOffset : 0),
        )
        const pt = sample3DCircuitPoint(model3d, d.progress, clampedLat)
        return {
          id: d.id,
          teamId: d.teamId,
          teamName: d.team || '',
          topImage: teamStates[d.teamId]?.liveries?.top || '',
          frontImage: teamStates[d.teamId]?.liveries?.front || '',
          seat: d.seat || 1,
          number: d.number,
          name: d.name,
          shortName: d.name.split(' ').pop().slice(0, 3).toUpperCase(),
          x: pt.wx,
          y: pt.wy,
          wx: pt.wx,
          wy: pt.wy,
          wz: pt.wz,
          tx: pt.tx,
          ty: pt.ty,
          lateralWorld: clampedLat,
          progress: d.progress,
          elevM: pt.elevM,
          angle: pt.angleDeg + (d.yawWiggle || 0),
          color: d.teamColor,
          textColor: TEAM_TEXT_COLORS[d.teamId] || '#ffffff',
          accent: TEAM_ACCENTS[d.teamId] || '#0b0b0c',
          position: d.position,
          isPlayer: d.teamId === playerTeam.value?.id,
          status: d.status,
          drsActive: d.drsActive,
          injured: d.injured,
          speedKmh: d.telemetry?.speedKmh ?? Math.round(d.speedKmh || 0),
          gear: d.telemetry?.gear ?? 1,
          rpm: d.telemetry?.rpm ?? 4800,
          throttlePct: d.telemetry?.throttlePct ?? 0,
          brakePct: d.telemetry?.brakePct ?? 0,
          ersPct: d.telemetry?.ersPct ?? 100,
          ersMode: d.telemetry?.ersMode ?? d.ersMode ?? 'balanced',
          tireTempC: d.telemetry?.tireTempC ?? Math.round(d.tireTempC || 86),
        }
      })
  })

  function addLog(category, message, lap = raceState.currentLap, code = category) {
    const mins = String(Math.floor(raceState.elapsedSec / 60)).padStart(2, '0')
    const secs = String(Math.floor(raceState.elapsedSec % 60)).padStart(2, '0')
    raceLog.value.unshift({
      id: logSeq++,
      lap,
      time: `${mins}:${secs}`,
      category, // RACE | RAIN | PIT | DRS | ENGINE | INJURY | DNF | DSQ | FINISH
      code,
      message,
    })
    if (raceLog.value.length > 350) {
      raceLog.value.pop()
    }
  }

  function addCommentary(eventType, ctx = {}) {
    if (eventType === 'OVERTAKE') {
      const important = ctx.position <= 5 || ctx.position === 1
      if (!important && raceState.elapsedSec - lastOvertakeCommentarySec < 1.2) return
      if (raceState.elapsedSec - lastOvertakeCommentarySec < 0.5) return
      lastOvertakeCommentarySec = raceState.elapsedSec
    } else if (eventType === 'RECOVERY') {
      if (raceState.elapsedSec - lastRecoveryCommentarySec < 5.0) return
      lastRecoveryCommentarySec = raceState.elapsedSec
    } else if (eventType === 'DEFENSE_HOLD') {
      if (raceState.elapsedSec - lastDefenseCommentarySec < 7.0) return
      lastDefenseCommentarySec = raceState.elapsedSec
    }

    const line = buildCommentaryLine(eventType, {
      trackName: currentTrack.value?.name || 'the circuit',
      totalLaps: activeLaps.value,
      sessionLabel: sessionType.value === 'SPRINT' ? 'SPRINT' : 'GRAND PRIX',
      lap: Math.max(1, raceState.currentLap),
      ...ctx,
    })
    if (!line) return

    const mins = String(Math.floor(raceState.elapsedSec / 60)).padStart(2, '0')
    const secs = String(Math.floor(raceState.elapsedSec % 60)).padStart(2, '0')
    commentaryFeed.value.unshift({
      id: commentarySeq++,
      lap: Math.max(ctx.lap ?? raceState.currentLap, 0),
      time: `${mins}:${secs}`,
      speaker: line.speaker,
      tone: line.tone,
      text: line.text,
    })
    if (commentaryFeed.value.length > 120) {
      commentaryFeed.value.pop()
    }
  }

  function computeInitialWetness(track) {
    const cal = currentCalendarEntry.value
    const minP = cal?.rainMin ?? track?.rain?.min_percent ?? 10
    const maxP = cal?.rainMax ?? track?.rain?.max_percent ?? 10
    const rolled = minP + Math.random() * Math.max(0, maxP - minP)
    // Weather is strictly up to chance based on the circuit rain probability
    if (Math.random() * 100 < rolled) {
      return Math.round(25 + Math.random() * 62)
    }
    return 0
  }

  function weatherLabelFromWetness(w) {
    if (w < 15) return 'Dry'
    if (w < 45) return 'Damp / Slippery'
    if (w < 75) return 'Wet Rain'
    if (w < 92) return 'Heavy Storm'
    return 'Torrential (Standing Water)'
  }

  function smartTireForWetness(w, pref = 'medium') {
    if (w >= 62) return 'wet'
    if (w >= 26) return 'intermediate'
    return pref
  }

  function countRaceDnfs() {
    return driverStates.value.filter((x) => x.status === 'DNF').length
  }

  function canTriggerDnf() {
    return countRaceDnfs() < (raceState.maxDnfs ?? MAX_RACE_DNF_LIMIT)
  }

  function rollSub80RarityForGrid(force = false) {
    for (const d of driverStates.value) {
      const team = teamStates[d.teamId]
      const carAvg = getCarRatingAvg(team?.car)
      if (carAvg < SUB_80_CAR_RATING_THRESHOLD) {
        if (force || typeof d.sub80Breakthrough !== 'boolean') {
          d.sub80Breakthrough = Math.random() < SUB_80_CAR_TOP8_RARITY
        }
      } else {
        d.sub80Breakthrough = false
      }
    }
  }

  function computeQualiRankedDrivers() {
    const ranked = [...driverStates.value].map((d) => {
      const team = teamStates[d.teamId]
      const effEng = calculateEffectiveEngine(team.car.engine, team.durability, team.engineHealth)
      const carAvg = getCarRatingAvg(team.car)
      const isSub80 = carAvg < SUB_80_CAR_RATING_THRESHOLD
      const sub80Adjust = isSub80
        ? d.sub80Breakthrough
          ? 3.5
          : -(11.5 + (SUB_80_CAR_RATING_THRESHOLD - carAvg) * 0.55)
        : 0
      const qScore =
        (d.ratings.qualifying_pace || 85) * 0.5 +
        (d.ratings.pace || 85) * 0.15 +
        effEng * 0.14 +
        (team.car.aero || 80) * 0.12 +
        (team.car.chassis || 80) * 0.09 +
        sub80Adjust +
        (Math.random() - 0.5) * 3.0
      return { d, qScore }
    })
    ranked.sort((a, b) => b.qScore - a.qScore)
    return ranked
  }

  function runWeekendSession(stage) {
    if (raceState.running) return null
    const track = currentTrack.value
    const profile = getCircuitProfile(track.folder)
    const isSprint = Boolean(currentCalendarEntry.value?.sprint)

    if (stage === 'SQ' && !isSprint) {
      return null
    }
    if ((stage === 'FP2' || stage === 'FP3') && isSprint) {
      return null
    }

    const baseLapSec = (profile.lengthKm / Math.max(120, profile.avgSpeedKmh)) * 3600
    const isQuali = stage === 'QUALI' || stage === 'SQ'
    if (isQuali) {
      rollSub80RarityForGrid(true)
    }
    const ranked = computeQualiRankedDrivers()
    const topScore = ranked[0]?.qScore || 92

    // DRS is available to ALL drivers during qualifying and practice sessions
    const classification = ranked.map(({ d, qScore }, idx) => {
      const team = teamStates[d.teamId]
      const deltaSec = Math.max(0, (topScore - qScore) * 0.14 + idx * 0.035)
      const lapSec = baseLapSec * (isQuali ? 0.948 : 0.978) + deltaSec
      const aeroBias = (((team?.car?.aero || 82) + (d.ratings.corner_entry || 82)) - 164) * 0.00045
      const powerBias = (((team?.car?.engine || 82) + (d.ratings.late_braking || 82)) - 164) * 0.00045
      const w1 = Math.max(0.29, 0.333 - aeroBias + (Math.random() - 0.5) * 0.012)
      const w2 = Math.max(0.29, 0.334 + (aeroBias - powerBias) * 0.5 + (Math.random() - 0.5) * 0.012)
      const w3 = Math.max(0.29, 0.333 - powerBias + (Math.random() - 0.5) * 0.012)
      const wSum = w1 + w2 + w3
      const sectors = [
        (lapSec * w1) / wSum,
        (lapSec * w2) / wSum,
        (lapSec * w3) / wSum,
      ]
      let segment = stage
      if (isQuali) {
        segment = idx < 10 ? 'Q3' : idx < 17 ? 'Q2 (KO)' : 'Q1 (KO)'
      }
      return {
        pos: idx + 1,
        driverId: d.id,
        name: d.name,
        team: d.team,
        teamColor: d.teamColor,
        lapSec,
        lapTime: formatLapTime(lapSec),
        sectors,
        gap: idx === 0 ? 'POLE' : `+${deltaSec.toFixed(3)}s`,
        segment,
        drsOpen: true,
        isFastestLap: idx === 0,
      }
    })

    const sessionBestSectors = [0, 1, 2].map((sIdx) =>
      Math.min(...classification.map((c) => c.sectors[sIdx])),
    )
    for (const row of classification) {
      row.sectorColors = [0, 1, 2].map((sIdx) =>
        getSectorColor(row.sectors[sIdx], row.sectors[sIdx], sessionBestSectors[sIdx]),
      )
    }

    weekendState.stage = stage
    weekendState.completed[stage] = true
    weekendState.lastSessionReport = {
      stage,
      trackName: track.name,
      drsAllDrivers: true,
      sessionBestSectors,
      fastestLap: classification[0]
        ? {
            driverId: classification[0].driverId,
            driverName: classification[0].name,
            teamColor: classification[0].teamColor,
            lapSec: classification[0].lapSec,
            lapTime: classification[0].lapTime,
            sectors: classification[0].sectors,
            sectorColors: classification[0].sectorColors,
          }
        : null,
      classification,
    }

    const gridIds = classification.map((c) => c.driverId)
    if (stage === 'SQ') {
      weekendState.sprintGrid = gridIds
      sessionType.value = 'SPRINT'
      setupGrid({ preserveQualiGrid: true })
    } else if (stage === 'QUALI') {
      weekendState.qualiGrid = gridIds
      sessionType.value = 'GP'
      setupGrid({ preserveQualiGrid: true })
    }

    const poleDriver = classification[0]
    addLog(
      'RACE',
      `${stage} COMPLETE (${track.name.toUpperCase()}) — P1 ${poleDriver.name.toUpperCase()} (${poleDriver.lapTime})`,
      0,
      stage,
    )
    addCommentary('SESSION', {
      stage,
      poleName: poleDriver.name,
      lap: 0,
    })

    return weekendState.lastSessionReport
  }

  function setupGrid({ preserveQualiGrid = false } = {}) {
    stopLoop()
    const track = currentTrack.value
    const initWet = computeInitialWetness(track)

    // Guard Sprint session strictly to the 10 Sprint calendar rounds
    if (sessionType.value === 'SPRINT' && !currentCalendarEntry.value?.sprint) {
      sessionType.value = 'GP'
    }

    // Build arc-length parameterized circuit sampler & cannon-es rigid-body physics world
    const geom = buildCircuitGeometry(track.route || [], track)
    const initProfile = getCircuitProfile(track.folder)
    circuitSampler.value = buildCircuitArcSampler(geom.groundPathD || geom.pathD, initProfile)
    cannonWorld = createF1CannonWorld(initProfile.lengthKm * 1000, driverStates.value)

    raceState.running = false
    raceState.paused = false
    raceState.finished = false
    raceState.elapsedSec = 0
    raceState.currentLap = 0
    raceState.trackWetness = initWet
    raceState.rainTarget = initWet
    raceState.weatherLabel = weatherLabelFromWetness(initWet)
    raceState.trackRubberGrip = initWet > 20 ? 0.955 : 0.985
    raceState.safetyCar = false
    raceState.safetyCarLapsLeft = 0
    raceState.safetyCarReason = ''
    raceState.safetyCarPhase = 'IDLE'
    raceState.safetyCarProgress = 0
    raceState.safetyCarLateral = 0
    raceState.safetyCarSpeedKmh = 0
    raceState.safetyCarLeaderCaughtUp = false
    raceState.vsc = false
    raceState.vscTimerSec = 0
    raceState.vscReason = ''
    raceState.scRestartUntilSec = -10
    raceState.extremeRainScSec = 0
    raceState.concludedUnderSC = false
    raceState.postponed = false
    raceState.postponedReason = ''
    raceState.flagStatus = 'GREEN'
    raceState.flagReason = ''
    raceState.flagTimerSec = 0
    raceState.flagSector = 0
    raceState.flagZoneLapFrac = null
    raceState.flagHazardKind = ''
    raceState.blueFlagCount = 0
    raceState.sessionBestSectors = [null, null, null]
    raceState.sessionBestSectorDrivers = [null, null, null]
    raceState.fastestLap = null
    raceState.fastestLapHistory = []
    raceState.maxDnfs = Math.random() < 0.5 ? MIN_RACE_DNF_LIMIT : MAX_RACE_DNF_LIMIT
    rollSub80RarityForGrid(!preserveQualiGrid)
    raceLog.value = []
    commentaryFeed.value = []
    lastOvertakeCommentarySec = -10
    lastRecoveryCommentarySec = -10
    lastDefenseCommentarySec = -10
    lastSafetyCarTriggeredSec = -120
    lastSafetyCarClearedSec = -120
    lastVscTriggeredSec = -90
    lastGiveBackLogSec = -10
    lastFastestLapCommentarySec = -20
    pairPassCooldown.clear()
    weekendState.stage = sessionType.value === 'SPRINT' ? 'SPRINT' : 'GP'

    const presetGrid =
      preserveQualiGrid &&
      (sessionType.value === 'SPRINT' ? weekendState.sprintGrid : weekendState.qualiGrid)

    let ranked
    if (Array.isArray(presetGrid) && presetGrid.length === driverStates.value.length) {
      const byId = new Map(driverStates.value.map((d) => [d.id, d]))
      ranked = presetGrid.map((id, idx) => ({ d: byId.get(id), qScore: 100 - idx })).filter((x) => x.d)
    } else if (preserveQualiGrid && driverStates.value.every((d) => Number.isFinite(d.gridPos))) {
      ranked = [...driverStates.value]
        .sort((a, b) => a.gridPos - b.gridPos)
        .map((d, idx) => ({ d, qScore: 100 - idx }))
    } else {
      ranked = computeQualiRankedDrivers()
    }

    // Apply any +15-place Power Unit grid penalties (for exceeding the 3-engine season limit)
    ranked = ranked
      .map((entry, idx) => ({
        ...entry,
        baseIdx: idx,
        effectiveSlot: idx + (entry.d.pendingGridPenalty || 0),
      }))
      .sort(
        (a, b) =>
          a.effectiveSlot - b.effectiveSlot ||
          (a.d.pendingGridPenalty || 0) - (b.d.pendingGridPenalty || 0) ||
          a.baseIdx - b.baseIdx,
      )

    const profile = getCircuitProfile(track.folder)
    const initFuelKg = sessionType.value === 'SPRINT' ? 38 : 104
    ranked.forEach(({ d }, i) => {
      const team = teamStates[d.teamId]
      team.lastRaceWear = 0
      d.gridPenaltyApplied = d.pendingGridPenalty || 0

      // FIX: Reset DSQ/DNF status on race reset or track change
      // This prevents DSQ/DNF from persisting across sessions
      if (d.status === 'DSQ' || d.status === 'DNF') {
        d.status = 'READY'
        d.injured = false
        d.injuryNote = ''
      }

      d.style = classifyDriverStyle(d.ratings, d.styleOverride || 'auto')
      const preview = generateStyleCornerTrace(d.ratings, team.car, profile, d.styleOverride || 'auto')
      d.gridPos = i + 1
      d.position = i + 1
      d.progress = 0
      d.tireWear = 0
      d.stintLaps = 0
      d.speedKmh = 0
      d.gapSec = 0
      d.drsActive = false
      d.pitTimer = 0
      d.raceEngineWear = 0
      d.finishedLapTime = 0
      d.queuedPitTire = null
      d.currentRate = Math.max(0.015, 0.036 - i * 0.0007)
      d.lateralOffset = 0
      d.targetLateral = 0
      d.yawWiggle = 0
      d.frontWingDamage = false
      d.justOvertakenBy = null
      d.overtakeCommitUntilSec = -10
      d.lastMaxDrsDropSec = -99
      d.damagedLapsRemaining = 0
      d.trackLimitWarnings = 0
      d.penaltySec = 0
      d.ersBattery = 100
      d.ersMode = 'balanced'
      d.manualErsOverride = false
      d.inScTrain = false
      d.scGapCarLengths = 0
      d.restartBoost = 1.0
      d.scPenaltyCooldownSec = -10
      d.blueFlagActive = false
      d.blueFlagBy = ''
      d.blueFlagTimerSec = 0
      d.blueFlagPenaltyCooldownSec = -10
      d.blueFlagViolations = 0
      d.illegalOvertakeWarnings = 0
      d.slowYellowCooldownSec = -30
      d.weekendForm = (Math.random() - 0.5) * 0.009 // +/-0.45% setup & weekend form variance
      d.launchSkill = 1.0 - i * 0.006 + (Math.random() - 0.5) * 0.025
      d.rhythmOffset = (Math.random() - 0.5) * 0.014
      d.pitWearOffset = (Math.random() - 0.5) * 7 // natural undercut vs overcut pit window spread
      d.tireTempC = initWet >= 26 ? 68 : 88
      d.fuelKg = initFuelKg
      d.sectors = [null, null, null]
      d.bestSectors = [null, null, null]
      d.sectorColors = ['grey', 'grey', 'grey']
      d.lastLapSec = null
      d.bestLapSec = null
      d.bestLapNumber = null
      d.hasFastestLap = false
      d.drsUsedOnLap = false
      d._timingLap = 0
      d._timingNextSector = 1
      d._sectorStartRaceSec = 0
      d._lapStartRaceSec = 0
      d._lapSectorTimes = [null, null, null]
      d._lapSectorsValid = [false, false, false]
      d.telemetry = {
        speedKmh: 0,
        gear: 1,
        rpm: 4800,
        throttlePct: 0,
        brakePct: 0,
        ersPct: 100,
        ersMode: 'balanced',
        tireTempC: d.tireTempC,
        fuelKg: initFuelKg,
        latG: 0,
        longG: 0,
        downforceN: 0,
        massKg: F1_DRY_MASS_KG + initFuelKg,
        entryKmh: preview.entryKmh,
        apexKmh: preview.apexKmh,
        exitKmh: preview.exitKmh,
        peakSpeedKmh: 0,
        cornerPhase: 'STRAIGHT',
      }

      if (d.injured) {
        d.status = 'DSQ'
        addLog(
          'DSQ',
          `${d.name} (${team.name}) — DNS / MEDICAL DSQ (${d.injuryNote || 'prior injury'})`,
          0,
          'MEDICAL',
        )
      } else {
        d.status = 'READY'
        const isWetStart = initWet >= 26
        const softExpected = getCircuitTireProfile(track.folder, 'soft').expectedLaps
        const strategicDry =
          sessionType.value === 'SPRINT'
            ? activeLaps.value <= 16 && softExpected >= activeLaps.value - 1
              ? 'soft'
              : 'medium'
            : d.normalTire && d.normalTire !== 'medium'
              ? d.normalTire
              : i % 4 === 2
                ? 'hard'
                : 'medium'
        d.tire = isWetStart ? (initWet >= 62 ? 'wet' : d.wetTire || 'intermediate') : strategicDry
      }
    })

    const sessionLabel = sessionType.value === 'SPRINT' ? 'SPRINT' : 'GRAND PRIX'
    const cal = currentCalendarEntry.value
    const forecastTxt = cal ? `${cal.rainMin}-${cal.rainMax}%` : track.rain?.chance || '0%'
    addLog(
      'RACE',
      `${track.name.toUpperCase()} ${sessionLabel} (${activeLaps.value}L) — POLE: ${ranked[0].d.name.toUpperCase()} | TRACK: ${raceState.weatherLabel.toUpperCase()} | RAIN RISK: ${forecastTxt}`,
      0,
      'GRID',
    )
  }

  function setDriverStrategyTires(driverId, { normalTire, wetTire }) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d) return
    if (normalTire && TIRES[normalTire]) {
      d.normalTire = normalTire
    }
    if (wetTire && TIRES[wetTire]) {
      d.wetTire = wetTire
    }
    if (!raceState.running && !raceState.paused) {
      const isWetNow = raceState.trackWetness >= 26
      d.tire = isWetNow ? d.wetTire : d.normalTire
      d.tireWear = 0
    }
  }

  function cycleSpeed() {
    const order = [0.5, 1, 2, 4]
    const idx = order.indexOf(simSpeed.value)
    simSpeed.value = order[(idx + 1) % order.length]
  }

  function setDriverErsMode(driverId, modeId, manual = true) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d) return
    if (modeId === 'auto') {
      d.manualErsOverride = false
      return
    }
    if (!ERS_MODES[modeId]) return
    if (manual && d.manualErsOverride && d.ersMode === modeId) {
      d.manualErsOverride = false
      return
    }
    d.ersMode = modeId
    if (manual) d.manualErsOverride = true
    if (d.telemetry) d.telemetry.ersMode = modeId
  }

  function toggleAutoPitStrategy() {
    autoPitStrategy.value = !autoPitStrategy.value
  }

  function setDriverTire(driverId, tireId, immediatePit = false) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d || !TIRES[tireId]) return
    if (d.status === 'DNF' || d.status === 'DSQ' || d.status === 'FINISHED') return

    if (!immediatePit && !raceState.running && !raceState.paused) {
      d.tire = tireId
      d.tireWear = 0
      addLog('PIT', `${d.name} FITTED ${TIRES[tireId].name.toUpperCase()} (${TIRES[tireId].code})`, 0, 'SETUP')
    } else if (immediatePit || raceState.running || raceState.paused) {
      if (d.status === 'PIT') {
        d.queuedPitTire = tireId
        return
      }
      const wingExtra = d.frontWingDamage ? 0.55 : 0
      d.status = 'PIT'
      d.pitTimer = (raceState.safetyCar ? 1.05 : 1.6) + wingExtra
      d.queuedPitTire = tireId
      addLog(
        'PIT',
        `${d.name} PIT IN${raceState.safetyCar ? ' (SC)' : ''}${d.frontWingDamage ? ' + FRONT WING SWAP' : ''} -> ${TIRES[tireId].name.toUpperCase()} (${TIRES[tireId].code})`,
        raceState.currentLap,
        'PIT',
      )
    }
  }

  function setTeamDurability(teamId, value) {
    const team = teamStates[teamId]
    if (!team) return
    team.durability = Math.max(0, Math.min(100, Number(value)))
  }

  function repairEngine(teamId, { driverId = null, forceReplace = false } = {}) {
    const team = teamStates[teamId]
    if (!team) return
    if (!forceReplace && team.engineHealth >= 99.9) return
    const prev = Math.round(team.engineHealth)
    team.engineHealth = 100
    team.enginesUsed = (team.enginesUsed || 1) + 1
    const affectedDrivers = driverStates.value.filter(
      (d) => d.teamId === teamId && (!driverId || d.id === driverId),
    )
    let penalizedAny = false
    for (const d of affectedDrivers) {
      d.enginesUsed = (d.enginesUsed || 1) + 1
      if (d.enginesUsed > MAX_SEASON_ENGINES) {
        d.pendingGridPenalty = (d.pendingGridPenalty || 0) + EXTRA_ENGINE_GRID_PENALTY
        penalizedAny = true
        addLog(
          'ENGINE',
          `${d.name} +${EXTRA_ENGINE_GRID_PENALTY} GRID PENALTY — EXTRA PU #${d.enginesUsed} (EXCEEDS ${MAX_SEASON_ENGINES}/SEASON)`,
          raceState.currentLap,
          '+15 GRID',
        )
        addCommentary('GRID_PENALTY', {
          driverName: d.name,
          gridDrop: EXTRA_ENGINE_GRID_PENALTY,
          lap: Math.max(1, raceState.currentLap),
        })
      }
    }
    addLog(
      'ENGINE',
      `${team.name} PU REPLACED (${prev}% -> 100%, PU #${team.enginesUsed}/${MAX_SEASON_ENGINES})`,
      raceState.currentLap,
      penalizedAny ? '+15 GRID' : 'PU',
    )
    if (penalizedAny && !raceState.running && !raceState.paused) {
      setupGrid({ preserveQualiGrid: true })
    }
  }

  function healDriver(driverId) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d) return
    d.injured = false
    d.injuryNote = ''
    if (!raceState.running && d.status === 'DSQ') {
      d.status = 'READY'
    }
    addLog(
      'INJURY',
      `${d.name} FIA MEDICAL CLEARANCE: FIT TO RACE`,
      raceState.currentLap,
      'MEDICAL',
    )
  }

  function startRace() {
    if (raceState.finished) {
      setupGrid()
    }
    if (raceState.running && !raceState.paused) return
    if (!raceState.paused) {
      for (const d of driverStates.value) {
        if (d.status === 'READY') d.status = 'RACING'
        d.pendingGridPenalty = 0
      }
      const poleName = sortedStandings.value[0]?.name || 'Pole'
      addLog(
        'RACE',
        `LIGHTS OUT — ${currentTrack.value.name.toUpperCase()} SESSION STARTED (22 CARS)`,
        1,
        'START',
      )
      addCommentary('LIGHTS_OUT', { poleName, lap: 1 })
    } else {
      addLog('RACE', 'SESSION RESUMED', raceState.currentLap, 'GREEN')
    }
    raceState.running = true
    raceState.paused = false
    startLoop()
  }

  function pauseRace() {
    if (!raceState.running) return
    raceState.paused = true
    raceState.running = false
    stopLoop()
    addLog('RACE', 'Session paused by Race Control.', raceState.currentLap)
  }

  let rafId = null
  let lastFrameMs = 0

  function startLoop() {
    stopLoop()
    if (typeof requestAnimationFrame === 'function') {
      lastFrameMs = performance.now()
      const tick = (now) => {
        if (!raceState.running || raceState.finished) return
        const elapsedMs = now - lastFrameMs
        if (elapsedMs >= 30) {
          const realDt = Math.min(0.06, Math.max(0.01, elapsedMs / 1000))
          lastFrameMs = now
          stepSimulation(realDt * simSpeed.value)
        }
        rafId = requestAnimationFrame(tick)
      }
      rafId = requestAnimationFrame(tick)
    } else {
      timerId = setInterval(() => {
        if (!raceState.running || raceState.finished) return
        stepSimulation(0.05 * simSpeed.value)
      }, 50)
    }
  }

  function stopLoop() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    if (timerId !== null) {
      clearInterval(timerId)
      timerId = null
    }
  }

  function sectorFromLapFrac(lapFrac) {
    if (!Number.isFinite(lapFrac)) return 0
    const f = ((lapFrac % 1) + 1) % 1
    return f < SECTOR_SPLIT_FRACS[0] ? 1 : f < SECTOR_SPLIT_FRACS[1] ? 2 : 3
  }

  function refreshAllSectorColorsAndFastestLap() {
    const flDriverId = raceState.fastestLap?.driverId || null
    for (const drv of driverStates.value) {
      drv.sectorColors = [0, 1, 2].map((sIdx) =>
        getSectorColor(
          drv.sectors?.[sIdx] ?? null,
          drv.bestSectors?.[sIdx] ?? null,
          raceState.sessionBestSectors[sIdx] ?? null,
        ),
      )
      drv.hasFastestLap = Boolean(flDriverId && drv.id === flDriverId)
    }
    if (raceState.fastestLap) {
      const holder = driverStates.value.find((drv) => drv.id === raceState.fastestLap.driverId)
      if (holder) {
        raceState.fastestLap.sectorColors = [0, 1, 2].map((sIdx) =>
          getSectorColor(
            raceState.fastestLap.sectors?.[sIdx] ?? null,
            holder.bestSectors?.[sIdx] ?? null,
            raceState.sessionBestSectors[sIdx] ?? null,
          ),
        )
      }
    }
  }

  function updateDriverSectorTiming(d, prevProgress, newProgress, tickStartRaceSec, raceDt, realLapSec, totalLaps) {
    if (!Number.isFinite(newProgress) || !Number.isFinite(prevProgress)) return
    if (d.drsActive) {
      d.drsUsedOnLap = true
    }
    const minPlausibleSectorSec = Math.max(4.0, realLapSec * 0.14)
    const span = Math.max(1e-6, newProgress - prevProgress)

    while (d._timingLap < totalLaps) {
      const targetFrac =
        d._timingNextSector === 1
          ? SECTOR_SPLIT_FRACS[0]
          : d._timingNextSector === 2
            ? SECTOR_SPLIT_FRACS[1]
            : 1.0
      const targetProgress = d._timingLap + targetFrac
      if (newProgress < targetProgress) break

      const validCrossing = prevProgress < targetProgress && newProgress > prevProgress
      const frac = validCrossing
        ? Math.min(1, Math.max(0, (targetProgress - prevProgress) / span))
        : 1
      const crossRaceSec = tickStartRaceSec + raceDt * frac
      const rawSectorSec = crossRaceSec - d._sectorStartRaceSec
      const secIdx = d._timingNextSector - 1
      const isValidSector = validCrossing && Number.isFinite(rawSectorSec) && rawSectorSec >= minPlausibleSectorSec

      if (secIdx === 0) {
        // Completing S1 of a new lap clears S2/S3 from the previous lap to grey ("no time set yet" for this lap)
        if (isValidSector) {
          d.sectors = [rawSectorSec, null, null]
          d._lapSectorTimes = [rawSectorSec, null, null]
          d._lapSectorsValid = [true, false, false]
        } else {
          d.sectors = [null, null, null]
          d._lapSectorTimes = [null, null, null]
          d._lapSectorsValid = [false, false, false]
        }
      } else if (secIdx === 1) {
        if (isValidSector) {
          d.sectors = [d.sectors[0], rawSectorSec, null]
          d._lapSectorTimes[1] = rawSectorSec
          d._lapSectorsValid[1] = true
        } else {
          d.sectors = [d.sectors[0], null, null]
          d._lapSectorTimes[1] = null
          d._lapSectorsValid[1] = false
        }
      } else {
        if (isValidSector) {
          d.sectors = [d.sectors[0], d.sectors[1], rawSectorSec]
          d._lapSectorTimes[2] = rawSectorSec
          d._lapSectorsValid[2] = true
        } else {
          d.sectors = [d.sectors[0], d.sectors[1], null]
          d._lapSectorTimes[2] = null
          d._lapSectorsValid[2] = false
        }
      }

      if (isValidSector) {
        if (d.bestSectors[secIdx] === null || rawSectorSec < d.bestSectors[secIdx]) {
          d.bestSectors[secIdx] = rawSectorSec
        }
        if (
          raceState.sessionBestSectors[secIdx] === null ||
          rawSectorSec < raceState.sessionBestSectors[secIdx]
        ) {
          raceState.sessionBestSectors[secIdx] = rawSectorSec
          raceState.sessionBestSectorDrivers[secIdx] = {
            driverId: d.id,
            driverName: d.name,
            teamColor: d.teamColor,
            lap: d._timingLap + 1,
            timeSec: rawSectorSec,
          }
        }
      }

      // Finished full lap (S3 -> Start/Finish line): evaluate personal best lap & session Fastest Lap
      if (secIdx === 2) {
        const completedLapNum = d._timingLap + 1
        if (d._lapSectorsValid[0] && d._lapSectorsValid[1] && d._lapSectorsValid[2]) {
          const lapTimeSec = d._lapSectorTimes[0] + d._lapSectorTimes[1] + d._lapSectorTimes[2]
          d.lastLapSec = lapTimeSec
          if (d.bestLapSec === null || lapTimeSec < d.bestLapSec) {
            d.bestLapSec = lapTimeSec
            d.bestLapNumber = completedLapNum
          }

          const prevFastest = raceState.fastestLap
          if (!prevFastest || lapTimeSec < prevFastest.lapTime - 1e-6) {
            const purpleCount = [0, 1, 2].filter(
              (i) =>
                raceState.sessionBestSectors[i] !== null &&
                d._lapSectorTimes[i] <= raceState.sessionBestSectors[i] + 1e-6,
            ).length
            const flEntry = {
              driverId: d.id,
              driverName: d.name,
              teamId: d.teamId,
              teamColor: d.teamColor,
              lapTime: lapTimeSec,
              lapTimeFormatted: formatLapTime(lapTimeSec),
              lapNumber: completedLapNum,
              sectors: [...d._lapSectorTimes],
              sectorColors: [0, 1, 2].map((i) =>
                getSectorColor(
                  d._lapSectorTimes[i],
                  d.bestSectors[i],
                  raceState.sessionBestSectors[i],
                ),
              ),
              purpleSectorsCount: purpleCount,
              drsUsed: Boolean(d.drsUsedOnLap),
              tire: d.tire,
              freshTire: (d.stintLaps || 0) <= 3.5,
            }
            raceState.fastestLap = flEntry
            raceState.fastestLapHistory.push(flEntry)

            if (completedLapNum >= 2) {
              addLog(
                'TIMING',
                `FASTEST LAP: ${d.name.toUpperCase()} — ${flEntry.lapTimeFormatted} (LAP ${completedLapNum}${flEntry.drsUsed ? ' • DRS' : ''}, ${TIRES[d.tire]?.code || d.tire.toUpperCase()})`,
                completedLapNum,
                'FASTEST LAP',
              )
              if (raceState.elapsedSec - lastFastestLapCommentarySec >= 3.5) {
                lastFastestLapCommentarySec = raceState.elapsedSec
                addCommentary('FASTEST_LAP', {
                  driverName: d.name,
                  lapTime: flEntry.lapTimeFormatted,
                  lap: completedLapNum,
                  drsActive: flEntry.drsUsed,
                  tireName: TIRES[d.tire]?.name || d.tire,
                  freshTire: flEntry.freshTire,
                  purpleCount,
                })
              }
            }
          }
        }
        d._lapStartRaceSec = crossRaceSec
        d.drsUsedOnLap = Boolean(d.drsActive)
      }

      d._sectorStartRaceSec = crossRaceSec
      if (d._timingNextSector < 3) {
        d._timingNextSector += 1
      } else {
        d._timingNextSector = 1
        d._timingLap += 1
      }
    }
  }

  function isProgressInFlagZone(progress) {
    if (raceState.flagStatus === 'RED' || raceState.safetyCar || raceState.vsc) return true
    if (raceState.flagStatus !== 'YELLOW') return false
    if (!Number.isFinite(raceState.flagZoneLapFrac)) return true
    const f = ((progress % 1) + 1) % 1
    const diff = Math.abs(f - raceState.flagZoneLapFrac)
    return Math.min(diff, 1 - diff) <= 0.11
  }

  function triggerYellowFlag(
    reason,
    durationSec = 5.5,
    { lapFrac = null, hazardKind = 'hazard', forceLog = false } = {},
  ) {
    if (raceState.finished || raceState.flagStatus === 'RED') return
    const sector = sectorFromLapFrac(lapFrac)
    const normalizedFrac = Number.isFinite(lapFrac) ? ((lapFrac % 1) + 1) % 1 : null
    const alreadySame = raceState.flagStatus === 'YELLOW' && raceState.flagReason === reason
    raceState.flagStatus = 'YELLOW'
    raceState.flagReason = reason
    raceState.flagSector = sector || raceState.flagSector
    if (normalizedFrac !== null) {
      raceState.flagZoneLapFrac = normalizedFrac
    }
    raceState.flagHazardKind = hazardKind || raceState.flagHazardKind
    raceState.flagTimerSec = Math.max(raceState.flagTimerSec || 0, durationSec)
    if (!alreadySame || forceLog) {
      const secTag = raceState.flagSector ? ` [S${raceState.flagSector}]` : ''
      addLog(
        'RACE',
        `YELLOW FLAG${secTag} — ${reason.toUpperCase()} (NO OVERTAKING • GIVE PLACE BACK)`,
        Math.max(1, raceState.currentLap),
        'YELLOW FLAG',
      )
      addCommentary('YELLOW_FLAG', {
        reason,
        sector: raceState.flagSector || null,
        lap: Math.max(1, raceState.currentLap),
      })
    }
  }

  function triggerVsc(reason = 'Heavy gravel and multi-point track debris', durationSec = 8.0, { force = false } = {}) {
    if (raceState.vsc || raceState.safetyCar || raceState.finished || raceState.flagStatus === 'RED') return
    if (!force && raceState.elapsedSec - lastVscTriggeredSec < 75) return
    lastVscTriggeredSec = raceState.elapsedSec
    raceState.vsc = true
    raceState.vscReason = reason
    raceState.vscTimerSec = Math.max(2.0, durationSec)
    raceState.flagStatus = 'YELLOW'
    raceState.flagReason = reason
    addLog(
      'RACE',
      `VIRTUAL SAFETY CAR (VSC) — ${reason.toUpperCase()} (~60% PACE • NO OVERTAKING)`,
      Math.max(1, raceState.currentLap),
      'VSC',
    )
    addCommentary('VSC', { reason, lap: Math.max(1, raceState.currentLap) })
  }

  function triggerRedFlag(
    reason,
    durationSec = 6.0,
    { lapFrac = null, hazardKind = 'crash_on_track' } = {},
  ) {
    if (raceState.finished) return
    const fleetSpec = SAFETY_CAR_FLEET[Math.floor(Math.random() * SAFETY_CAR_FLEET.length)]
    const leader = sortedStandings.value.find((d) => ['RACING', 'INJURED', 'PIT'].includes(d.status)) || sortedStandings.value[0]
    raceState.flagStatus = 'RED'
    raceState.flagReason = reason
    raceState.flagSector = sectorFromLapFrac(lapFrac)
    raceState.flagZoneLapFrac = Number.isFinite(lapFrac) ? ((lapFrac % 1) + 1) % 1 : null
    raceState.flagHazardKind = hazardKind
    raceState.flagTimerSec = durationSec
    raceState.safetyCar = false
    raceState.safetyCarLapsLeft = 0
    raceState.vsc = false
    raceState.vscTimerSec = 0
    raceState.vscReason = ''
    for (const car of driverStates.value) {
      car.blueFlagActive = false
      car.blueFlagBy = ''
      car.blueFlagTimerSec = 0
    }
    raceState.blueFlagCount = 0
    raceState.safetyCarBrand = fleetSpec.brand
    raceState.safetyCarMake = fleetSpec.make
    raceState.safetyCarPhase = 'PIT_EXIT'
    raceState.safetyCarProgress = (leader?.progress || 0) + 0.015
    raceState.safetyCarLateral = MAX_CAR_LATERAL_WORLD * 0.9
    raceState.safetyCarSpeedKmh = 0
    raceState.safetyCarLeaderCaughtUp = false
    lastSafetyCarClearedSec = raceState.elapsedSec
    addLog(
      'RACE',
      `RED FLAG — SESSION SUSPENDED (${reason.toUpperCase()} — ${fleetSpec.brand.toUpperCase()} SAFETY CAR AT PIT EXIT • NO OVERTAKING)`,
      Math.max(1, raceState.currentLap),
      'RED FLAG',
    )
    addCommentary('RED_FLAG', {
      reason,
      lap: Math.max(1, raceState.currentLap),
      safetyCarBrand: fleetSpec.brand,
    })
  }

  function issueBlackFlag(driver, reason, lapNum = Math.max(1, raceState.currentLap)) {
    if (!driver || driver.status === 'DSQ' || driver.status === 'FINISHED') return
    driver.status = 'DSQ'
    driver.speedKmh = 0
    driver.drsActive = false
    driver.blueFlagActive = false
    driver.blueFlagBy = ''
    driver.blueFlagTimerSec = 0
    addLog(
      'DSQ',
      `${driver.name} BLACK FLAG (DSQ) — ${String(reason || 'disqualified').toUpperCase()}`,
      lapNum,
      'BLACK FLAG',
    )
    addCommentary('DSQ', {
      driverName: driver.name,
      reason,
      lap: lapNum,
    })
  }

  function issueTimePenalty(driver, seconds, reason, lapNum = Math.max(1, raceState.currentLap)) {
    if (!driver || driver.status === 'DSQ' || driver.status === 'FINISHED') return
    driver.penaltySec = (driver.penaltySec || 0) + seconds
    addLog(
      'RACE',
      `${driver.name} +${seconds}s TIME PENALTY — ${String(reason || 'stewards infringement').toUpperCase()}`,
      lapNum,
      `+${seconds}s PEN`,
    )
    addCommentary('PENALTY', {
      driverName: driver.name,
      penaltySec: seconds,
      reason,
      lap: lapNum,
    })
  }

  function issueOffTrackInfringement(
    driver,
    { cornerCut = false, lapNum = Math.max(1, raceState.currentLap) } = {},
  ) {
    if (!driver || driver.status === 'DSQ' || driver.status === 'DNF' || driver.status === 'FINISHED') return
    if (cornerCut) {
      // Cutting a corner off track -> immediate +5s time penalty
      driver.progress = Math.max(0, driver.progress - 0.015)
      issueTimePenalty(driver, 5, 'cutting a corner off track', lapNum)
      return
    }
    // Minor off-track excursion: 1-3 warnings, then +3s penalty from 4th time onward
    driver.trackLimitWarnings = (driver.trackLimitWarnings || 0) + 1
    if (driver.trackLimitWarnings <= 3) {
      addLog(
        'RACE',
        `${driver.name} TRACK LIMITS WARNING (${driver.trackLimitWarnings}/3 — MINOR OFF-TRACK)`,
        lapNum,
        'STEWARDS',
      )
    } else if ((driver.penaltySec || 0) < 18) {
      issueTimePenalty(
        driver,
        3,
        `minor off-track limit exceeded (${driver.trackLimitWarnings}th time)`,
        lapNum,
      )
    } else {
      issueBlackFlag(driver, 'ignoring repeated track-limit penalties & unsafe re-entry', lapNum)
    }
  }

  function triggerBrakeCheckMistake(
    faultDriver,
    trailingCars = [],
    lapNum = Math.max(1, raceState.currentLap),
  ) {
    if (!faultDriver || faultDriver.status !== 'RACING') return 0
    const victims = []
    for (const car of trailingCars) {
      if (victims.length >= 3) break
      if (!car || car.id === faultDriver.id || car.status !== 'RACING') continue
      if (!canTriggerDnf()) break
      car.status = 'DNF'
      car.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 0.35
      victims.push(car)
      addLog(
        'DNF',
        `${car.name} DNF — CRASHED AFTER BRAKE CHECK BY ${faultDriver.name}`,
        lapNum,
        'DNF',
      )
      addCommentary('DNF', {
        driverName: car.name,
        teamName: teamStates[car.teamId]?.name,
        reason: `multi-car pileup triggered by ${faultDriver.name} brake check`,
        lap: lapNum,
      })
    }
    if (victims.length > 0) {
      issueTimePenalty(
        faultDriver,
        10,
        `serious on-track mistake (brake checking caused ${victims.length}-car crash)`,
        lapNum,
      )
      triggerRedFlag(
        `${victims.length}-car crash on track after ${faultDriver.name} brake check`,
        5.5,
        { lapFrac: faultDriver.progress, hazardKind: 'crash_on_track' },
      )
    }
    return victims.length
  }

  function clearFlags() {
    if (raceState.flagStatus === 'GREEN' && !raceState.safetyCar && !raceState.vsc) return
    const wasRed = raceState.flagStatus === 'RED'
    const wasVsc = raceState.vsc
    const wasYellowOnly = raceState.flagStatus === 'YELLOW' && !raceState.safetyCar && !wasVsc
    raceState.flagStatus = 'GREEN'
    raceState.flagReason = ''
    raceState.flagTimerSec = 0
    raceState.flagSector = 0
    raceState.flagZoneLapFrac = null
    raceState.flagHazardKind = ''
    raceState.safetyCar = false
    raceState.safetyCarLapsLeft = 0
    raceState.safetyCarPhase = 'IDLE'
    raceState.safetyCarSpeedKmh = 0
    raceState.safetyCarLeaderCaughtUp = false
    raceState.vsc = false
    raceState.vscTimerSec = 0
    raceState.vscReason = ''
    lastSafetyCarClearedSec = raceState.elapsedSec
    addLog(
      'RACE',
      wasRed
        ? 'RED FLAG CLEARED — GREEN FLAG RESTART'
        : wasVsc
          ? 'VSC ENDING — GREEN FLAG RACING RESUMES'
          : wasYellowOnly
            ? 'GREEN FLAG — HAZARD CLEARED, RACING RESUMES'
            : 'TRACK CLEAR — GREEN FLAG RACING RESUMES',
      Math.max(1, raceState.currentLap),
      'GREEN',
    )
    addCommentary(wasRed ? 'RED_FLAG_RESTART' : wasVsc ? 'VSC_ENDING' : wasYellowOnly ? 'GREEN_FLAG' : 'SC_RESTART', {
      lap: Math.max(1, raceState.currentLap),
    })
  }

  function triggerSafetyCar(reason, laps = 2, { brandIndex = null, fromRedFlag = false } = {}) {
    if (raceState.safetyCar || raceState.finished) return
    if (raceState.flagStatus === 'RED' && !fromRedFlag) return
    if (!fromRedFlag && raceState.elapsedSec - lastSafetyCarTriggeredSec < 90) return
    const totalLaps = activeLaps.value
    if (raceState.currentLap >= totalLaps - 1) return
    lastSafetyCarTriggeredSec = raceState.elapsedSec

    // Upgrade from VSC cleanly if VSC was active
    raceState.vsc = false
    raceState.vscTimerSec = 0
    raceState.vscReason = ''

    const chosenIdx =
      brandIndex !== null && SAFETY_CAR_FLEET[brandIndex]
        ? brandIndex
        : Math.floor(Math.random() * SAFETY_CAR_FLEET.length)
    const fleetSpec = SAFETY_CAR_FLEET[chosenIdx]
    const leader = sortedStandings.value.find((d) => ['RACING', 'INJURED', 'PIT'].includes(d.status)) || sortedStandings.value[0]
    const leaderProg = leader?.progress || 0

    for (const d of driverStates.value) {
      d.inScTrain = false
      d.scGapCarLengths = 0
    }

    raceState.safetyCar = true
    raceState.safetyCarLapsLeft = laps
    raceState.safetyCarReason = reason
    raceState.safetyCarBrand = fleetSpec.brand
    raceState.safetyCarMake = fleetSpec.make
    raceState.safetyCarPhase = 'PIT_EXIT'
    raceState.safetyCarProgress = leaderProg + 0.02
    raceState.safetyCarLateral = MAX_CAR_LATERAL_WORLD * 0.9
    raceState.safetyCarSpeedKmh = 95
    raceState.safetyCarLeaderCaughtUp = false
    raceState.flagStatus = 'YELLOW'
    raceState.flagReason = reason
    addLog(
      'RACE',
      `SAFETY CAR (${fleetSpec.brand.toUpperCase()} ROAD CAR) EXITS PIT LANE — ${reason.toUpperCase()} (${laps.toFixed(1)}L • NO OVERTAKING • 10-CAR LIMIT)`,
      Math.max(1, raceState.currentLap),
      'SAFETY CAR',
    )
    addCommentary('SAFETY_CAR', {
      reason,
      lap: Math.max(1, raceState.currentLap),
      safetyCarBrand: fleetSpec.brand,
    })
  }

  function postponeRace(reason = 'Extreme standing water — track unsafe even for Full Wets') {
    if (raceState.finished || raceState.postponed) return
    raceState.postponed = true
    raceState.postponedReason = reason
    raceState.finished = true
    raceState.running = false
    raceState.paused = false
    raceState.safetyCar = false
    raceState.safetyCarPhase = 'IDLE'
    raceState.safetyCarLapsLeft = 0
    raceState.vsc = false
    raceState.vscTimerSec = 0
    raceState.flagStatus = 'RED'
    raceState.flagReason = reason
    stopLoop()
    for (const d of driverStates.value) {
      d.speedKmh = 0
      d.drsActive = false
      d.telemetry.speedKmh = 0
      d.telemetry.throttlePct = 0
      d.telemetry.brakePct = 0
    }
    addLog(
      'RAIN',
      `RACE POSTPONED — ${reason.toUpperCase()} (NO POINTS AWARDED)`,
      Math.max(1, raceState.currentLap),
      'POSTPONED',
    )
    addCommentary('RACE_POSTPONED', {
      reason,
      lap: Math.max(1, raceState.currentLap),
    })
  }

  function concludeRaceUnderSafetyCar(reason = 'Extreme standing water — race concluded under Safety Car') {
    if (raceState.finished) return
    raceState.concludedUnderSC = true
    const ranked = sortedStandings.value
    const nowTime = raceState.elapsedSec
    ranked.forEach((d, idx) => {
      if (['READY', 'RACING', 'PIT', 'INJURED'].includes(d.status)) {
        d.status = 'FINISHED'
        d.finishedLapTime = nowTime + idx * 0.04
      }
    })
    addLog(
      'FINISH',
      `RACE CONCLUDED UNDER SAFETY CAR — ${reason.toUpperCase()}`,
      Math.max(1, raceState.currentLap),
      'SC FINISH',
    )
    addCommentary('SC_CONCLUDED', {
      driverName: ranked[0]?.name || 'Leader',
      reason,
      lap: Math.max(1, raceState.currentLap),
    })
    finishRace()
  }

  function applySafetyCarRestartLaunch(totalLaps) {
    raceState.scRestartUntilSec = raceState.elapsedSec + 5.5
    const active = sortedStandings.value.filter((d) => d.status === 'RACING' || d.status === 'INJURED')
    active.forEach((d) => {
      const tireGripBonus =
        d.tire === 'soft' ? 0.032 : d.tire === 'medium' ? 0.014 : d.tire === 'intermediate' || d.tire === 'wet' ? 0.018 : 0
      const freshBonus = Math.max(0, (45 - (d.tireWear || 0)) / 100) * 0.025
      const skill =
        ((d.ratings.racecraft || 85) * 0.35 +
          (d.ratings.aggression || 85) * 0.35 +
          (d.ratings.throttle_control || 85) * 0.3 -
          82) /
        420
      const luck = (Math.random() - 0.45) * 0.055
      let boost = Math.max(0.95, Math.min(1.14, 1.0 + tireGripBonus + freshBonus + skill + luck))
      const carAvg = getCarRatingAvg(teamStates[d.teamId]?.car)
      if (carAvg < SUB_80_CAR_RATING_THRESHOLD && !d.sub80Breakthrough) {
        boost = Math.min(1.01, boost)
      }
      d.restartBoost = totalLaps > 0 ? boost : 1.0
      d.inScTrain = false
      d.scGapCarLengths = 0
    })
  }

  function stepSimulation(dtSec) {
    if (raceState.finished || raceState.postponed) return

    const track = currentTrack.value
    const totalLaps = activeLaps.value
    const sampler = circuitSampler.value
    const profile = sampler?.profile || getCircuitProfile(track.folder)
    const trackLengthM = Math.max(500, (profile.lengthKm || 5.4) * 1000)
    const raceDt = dtSec * TIME_SCALE
    const realLapSec = (profile.lengthKm / Math.max(120, profile.avgSpeedKmh)) * 3600

    raceState.elapsedSec += dtSec
    const stepNorm = dtSec / 0.25

    // Handle Red Flag suspension: freeze cars and disallow all overtaking until cleared;
    // when cleared automatically, the staged Aston Martin / Mercedes Safety Car exits pit lane.
    if (raceState.flagStatus === 'RED') {
      raceState.flagTimerSec = Math.max(0, (raceState.flagTimerSec || 0) - dtSec)
      for (const d of driverStates.value) {
        d.drsActive = false
        if (['RACING', 'INJURED', 'PIT'].includes(d.status)) {
          d.speedKmh = 0
          d.telemetry.speedKmh = 0
          d.telemetry.throttlePct = 0
          d.telemetry.brakePct = 0
        }
      }
      if (raceState.flagTimerSec <= 0) {
        const prevReason = raceState.flagReason || 'Red flag track clear'
        const brandIdx = SAFETY_CAR_FLEET.findIndex((f) => f.make === raceState.safetyCarMake)
        clearFlags()
        if (raceState.currentLap < totalLaps - 1 && !raceState.postponed) {
          triggerSafetyCar(`${prevReason} (Red flag restart)`, 2, {
            brandIndex: brandIdx >= 0 ? brandIdx : null,
            fromRedFlag: true,
          })
        }
      }
      return
    }

    // Countdown Virtual Safety Car (VSC)
    if (raceState.vsc) {
      raceState.vscTimerSec = Math.max(0, (raceState.vscTimerSec || 0) - dtSec)
      if (raceState.vscTimerSec <= 0) {
        clearFlags()
      }
    }

    // Countdown standalone Yellow Flag when not driven by Safety Car or VSC
    if (raceState.flagStatus === 'YELLOW' && !raceState.safetyCar && !raceState.vsc) {
      raceState.flagTimerSec = Math.max(0, (raceState.flagTimerSec || 0) - dtSec)
      if (raceState.flagTimerSec <= 0) {
        clearFlags()
      }
    }

    // Chance-driven dynamic weather evolution (not player-controllable)
    if (Math.random() < 0.032 * dtSec) {
      const cal = currentCalendarEntry.value
      const rMin = cal?.rainMin ?? track.rain?.min_percent ?? 10
      const rMax = cal?.rainMax ?? track.rain?.max_percent ?? 10
      const rainChance = Math.max(8, (rMin + rMax) / 2)
      if (Math.random() * 100 < rainChance * 0.8) {
        raceState.rainTarget = Math.min(97, Math.max(28, raceState.rainTarget + (Math.random() * 44 - 8)))
      } else {
        raceState.rainTarget = Math.max(0, raceState.rainTarget - 22)
      }
    }

    const prevLabel = raceState.weatherLabel
    if (raceState.trackWetness < raceState.rainTarget) {
      raceState.trackWetness = Math.min(raceState.rainTarget, raceState.trackWetness + 1.4 * dtSec)
    } else if (raceState.trackWetness > raceState.rainTarget) {
      raceState.trackWetness = Math.max(raceState.rainTarget, raceState.trackWetness - 1.1 * dtSec)
    }
    raceState.weatherLabel = weatherLabelFromWetness(raceState.trackWetness)
    if (raceState.weatherLabel !== prevLabel) {
      const wetPct = Math.round(raceState.trackWetness)
      if (wetPct >= 88) {
        addLog('RAIN', `TORRENTIAL STANDING WATER (${wetPct}% WET) — UNSAFE EVEN FOR FULL WETS`, raceState.currentLap, 'WEATHER')
        addCommentary('RAIN', { reason: `Standing water everywhere at ${track.name} (${wetPct}% wet) — even Full Wets are aquaplaning! Safety Car incoming!` })
      } else if (wetPct >= 70) {
        addLog('RAIN', `HEAVY STORM (${wetPct}% WET) — TRACK LOW GRIP`, raceState.currentLap, 'WEATHER')
        addCommentary('RAIN', { reason: `Heavy rain hitting ${track.name} (${wetPct}% wet) — Full Wets could be needed soon!` })
      } else if (wetPct >= 25) {
        addLog('RAIN', `RAIN DETECTED (${wetPct}% WET) — SURFACE SLIPPERY`, raceState.currentLap, 'WEATHER')
        addCommentary('RAIN', { reason: `Rain starting to fall at ${track.name} (${wetPct}% wet) — Intermediates coming into play!` })
      } else if (prevLabel !== 'Dry') {
        addLog('RAIN', `TRACK DRYING (${wetPct}% WET) — DRY LINE ACTIVE`, raceState.currentLap, 'WEATHER')
        addCommentary('RAIN', { reason: `A dry line is forming around ${track.name} — slick crossover window approaching!` })
      }
    }

    // Extreme rain / standing water Safety Car deployment, conclusion under SC, or postponement
    // (only when standing water exceeds even Full Wet tire capability: >= 92% wetness)
    const preLeaderProg = sortedStandings.value[0]?.progress || 0
    if (raceState.trackWetness >= 92) {
      if (!raceState.safetyCar && raceState.flagStatus !== 'RED' && raceState.currentLap < totalLaps - 1) {
        triggerSafetyCar('Torrential rain & standing water beyond full wet capability', 2, {
          fromRedFlag: true,
        })
      }
      if (raceState.safetyCar && raceState.trackWetness >= 93) {
        raceState.extremeRainScSec += dtSec
        const criticalHoldSec = raceState.trackWetness >= 95 ? 18 : 26
        if (raceState.extremeRainScSec >= criticalHoldSec) {
          if (preLeaderProg < totalLaps * 0.5) {
            postponeRace('Torrential standing water — race postponed for safety')
            return
          } else {
            concludeRaceUnderSafetyCar('Torrential standing water — race concluded under Safety Car')
            return
          }
        }
      }
    } else if (raceState.trackWetness < 86) {
      raceState.extremeRainScSec = Math.max(0, raceState.extremeRainScSec - dtSec * 0.5)
    }

    const prevRanked = sortedStandings.value
    const prevOrder = prevRanked.map((d) => d.id)
    const leaderPrevProg = prevRanked[0]?.progress || 0
    const activeOrder = prevRanked.filter((d) => ['RACING', 'INJURED', 'PIT'].includes(d.status))
    const aheadByDriver = new Map()
    for (let i = 1; i < activeOrder.length; i++) {
      aheadByDriver.set(activeOrder[i].id, activeOrder[i - 1])
    }

    // Physical Safety Car (Aston Martin / Mercedes road car) kinematics on track
    if (raceState.safetyCar) {
      const leadCar = activeOrder.find((d) => d.status === 'RACING' || d.status === 'INJURED') || activeOrder[0]
      const leadProg = leadCar?.progress || 0
      if (raceState.safetyCarLapsLeft <= 0.14) {
        raceState.safetyCarPhase = 'PIT_IN'
        raceState.safetyCarLateral = Math.min(
          MAX_CAR_LATERAL_WORLD * 0.92,
          (raceState.safetyCarLateral || 0) + 1.8 * dtSec,
        )
      } else if (raceState.safetyCarPhase === 'PIT_EXIT') {
        raceState.safetyCarLateral = (raceState.safetyCarLateral || 0) * Math.max(0, 1 - 1.9 * dtSec)
        if (Math.abs(raceState.safetyCarLateral) < 0.14) {
          raceState.safetyCarLateral = 0
          raceState.safetyCarPhase = 'ON_TRACK'
        }
      } else {
        raceState.safetyCarPhase = 'ON_TRACK'
        raceState.safetyCarLateral = 0
      }

      const scLeadGapM = (raceState.safetyCarProgress - leadProg) * trackLengthM
      if (scLeadGapM <= 30) {
        raceState.safetyCarLeaderCaughtUp = true
      }
      const leadKmh = leadCar?.speedKmh || 0
      const targetScSpeedKmh = !raceState.safetyCarLeaderCaughtUp && scLeadGapM > 30
        ? Math.max(55, Math.min(95, leadKmh > 20 ? leadKmh * 0.78 : 65))
        : raceState.trackWetness >= 75
          ? 124
          : 138
      raceState.safetyCarSpeedKmh = targetScSpeedKmh
      raceState.safetyCarProgress += ((targetScSpeedKmh / 3.6) / trackLengthM) * raceDt
      // Keep Safety Car in front of the race leader while deployed on track
      const minAheadProg = leadProg + 12 / trackLengthM
      if (raceState.safetyCarPhase !== 'PIT_IN' && raceState.safetyCarProgress < minAheadProg) {
        raceState.safetyCarProgress = minAheadProg
      }
    }

    const wetNorm = raceState.trackWetness / 100
    // Track rubbering-in on dry track vs water washing rubber on wet track
    if (wetNorm < 0.2) {
      raceState.trackRubberGrip = Math.min(1.022, raceState.trackRubberGrip + 0.00045 * dtSec)
    } else {
      raceState.trackRubberGrip = Math.max(0.94, raceState.trackRubberGrip - 0.0012 * wetNorm * dtSec)
    }

    const initFuelKg = sessionType.value === 'SPRINT' ? 38 : 104
    const fuelBurnPerLap = initFuelKg / Math.max(10, totalLaps)
    const downforceTrim = computeCircuitAeroTrim(profile)

    if (!cannonWorld || cannonWorld.trackLengthM !== Math.max(500, profile.lengthKm * 1000)) {
      cannonWorld = createF1CannonWorld(profile.lengthKm * 1000, driverStates.value)
    }

    const cannonInputs = []
    const activeSimMeta = new Map()
    const pitPrevProgress = new Map()
    const tickStartRaceSec = (raceState.elapsedSec - dtSec) * TIME_SCALE

    for (const d of driverStates.value) {
      if (d.status === 'DNF' || d.status === 'DSQ' || d.status === 'FINISHED') {
        d.speedKmh = 0
        d.drsActive = false
        d.telemetry.speedKmh = 0
        cannonInputs.push({ id: d.id, active: false })
        continue
      }

      if (!d.style) {
        d.style = classifyDriverStyle(d.ratings, d.styleOverride || 'auto')
      }
      const team = teamStates[d.teamId]
      const tireSpec = TIRES[d.tire] || TIRES.medium

      // Handle pit stop countdown inside cannon-es pit lane
      if (d.status === 'PIT') {
        pitPrevProgress.set(d.id, d.progress)
        d.pitTimer -= dtSec
        d.speedKmh = profile.pitLimitKmh || 80
        d.telemetry.speedKmh = Math.round(d.speedKmh)
        d.telemetry.cornerPhase = 'PIT'
        d.drsActive = false
        cannonInputs.push({
          id: d.id,
          active: true,
          status: 'PIT',
          progress: d.progress,
          currentSpeedKmh: d.speedKmh,
          pitLimitKmh: profile.pitLimitKmh || 80,
          targetLateralM: -3.2,
          targetCornerKmh: profile.pitLimitKmh || 80,
          cornerPhase: 'PIT',
          cornerRadiusM: 800,
          downforceTrim,
          fuelKg: d.fuelKg ?? initFuelKg,
          tireId: d.tire,
          tireTempC: d.tireTempC ?? 74,
          ersBattery: d.ersBattery ?? 75,
          ersMode: 'harvest',
          car: team.car,
          ratings: d.ratings,
          effectiveEngine: team.car.engine,
          gripMult: 1.0,
          safetyCar: raceState.safetyCar,
          trackWetness: raceState.trackWetness,
        })
        if (d.pitTimer <= 0) {
          d.tire = d.queuedPitTire || smartTireForWetness(raceState.trackWetness, 'medium')
          d.queuedPitTire = null
          d.tireWear = 0
          d.stintLaps = 0
          d.tireTempC = ['intermediate', 'wet'].includes(d.tire) ? 58 : 74
          const repairedWing = d.frontWingDamage
          d.frontWingDamage = false
      d.justOvertakenBy = null
      d.overtakeCommitUntilSec = -10
      d.lastMaxDrsDropSec = -99
          d.damagedLapsRemaining = 0
          d.status = 'RACING'
          const pitLap = Math.max(1, Math.floor(d.progress) + 1)
          addLog(
            'PIT',
            `${d.name} PIT OUT ON ${TIRES[d.tire].name.toUpperCase()} (${TIRES[d.tire].code})${repairedWing ? ' — FRONT WING REPLACED' : ''}`,
            pitLap,
            'PIT',
          )
          if (repairedWing) {
            addCommentary('WING_REPAIRED', {
              driverName: d.name,
              teamName: team.name,
              tireName: TIRES[d.tire].name,
              lap: pitLap,
            })
          }
        }
        continue
      }

      // Compute grip & tire mismatch on wet/slippery track
      let grip
      if (wetNorm <= 0.18) {
        grip = tireSpec.dryGrip
      } else if (wetNorm <= 0.55) {
        const blend = (wetNorm - 0.18) / 0.37
        grip = tireSpec.dryGrip * (1 - blend) + tireSpec.wetGrip * blend
      } else {
        grip = tireSpec.wetGrip * (d.tire === 'wet' ? 1.03 : 0.92)
      }

      const wearPenalty = d.tireWear > 75 ? (d.tireWear - 75) * 0.008 : 0
      grip = Math.max(0.32, grip - wearPenalty)

      const effEngine = calculateEffectiveEngine(team.car.engine, team.durability, team.engineHealth)
      const lateBraking = (d.ratings.late_braking ?? 82) / 100
      const cornerEntry = (d.ratings.corner_entry ?? 82) / 100
      const tireMgmt = (d.ratings.tire_mgmt ?? 82) / 100

      let arcSample
      if (sampler) {
        arcSample = sampleArcCircuitPoint(sampler, d.progress, d.lateralOffset || 0)
      } else {
        const cf = curvatureSpeedFactor(track.route, d.progress)
        arcSample = {
          targetKmh: profile.avgSpeedKmh * cf,
          cornerFactor: cf,
          cornerPhase: cf < 0.8 ? 'APEX' : 'STRAIGHT',
          cornerLoad: Math.max(0, 1 - cf),
          brakeLoad: 0,
        }
      }

      const targetKmh = computeStyleTargetSpeedKmh({
        arcSample,
        ratings: d.ratings,
        car: team.car,
        effectiveEngine: effEngine,
        style: d.style,
        styleOverride: d.styleOverride || 'auto',
        sub80Breakthrough: Boolean(d.sub80Breakthrough),
      })

      const dynDegradation = computeDynamicPaceDegradation({
        tireWear: d.tireWear,
        engineHealth: team.engineHealth,
        injured: d.injured,
        injurySeverity: d.injurySeverity || 0.45,
        fuelFractionRemaining: Math.max(0, 1 - d.progress / totalLaps),
      })

      const ahead = aheadByDriver.get(d.id) || null
      const gapAheadLaps = ahead ? Math.max(0, ahead.progress - d.progress) : null
      const gapAheadSec = gapAheadLaps !== null ? gapAheadLaps * realLapSec : null

      const lapFrac = ((d.progress % 1) + 1) % 1
      const isFlagNeutralized =
        raceState.safetyCar ||
        raceState.vsc ||
        raceState.flagStatus === 'RED' ||
        (raceState.flagStatus === 'YELLOW' && isProgressInFlagZone(d.progress))
      const inScRestartWindow =
        !isFlagNeutralized && raceState.elapsedSec < (raceState.scRestartUntilSec || -10)

      // Rare Max Goatstappen tactical drop-back from P1 -> P2 within 1s to grab DRS
      if (
        d.id === 'max_verstappen' &&
        !ahead &&
        !isFlagNeutralized &&
        d.progress >= 1.2 &&
        raceState.elapsedSec - (d.lastMaxDrsDropSec || -99) > 45
      ) {
        const p2 = activeOrder[1]
        if (
          p2 &&
          p2.status === 'RACING' &&
          d.progress - p2.progress > 0 &&
          (d.progress - p2.progress) * realLapSec <= 0.45 &&
          ((lapFrac > 0.39 && lapFrac < 0.44) || (lapFrac > 0.91 && lapFrac < 0.96)) &&
          Math.random() < 0.22 * dtSec
        ) {
          d.progress = Math.max(0, p2.progress - 0.28 / realLapSec)
          d.lastMaxDrsDropSec = raceState.elapsedSec
          addLog(
            'DRS',
            `${d.name} DROPS TO P2 WITHIN 1.0s OF ${p2.name} TO CLAIM DRS`,
            Math.max(1, raceState.currentLap),
            'DRS TACTIC',
          )
          addCommentary('MAX_DRS_SWITCHBACK', {
            driverName: d.name,
            passedName: p2.name,
            lap: Math.max(1, raceState.currentLap),
          })
        }
      }

      const inDrsZone =
        track.zones?.length > 0 &&
        wetNorm < 0.45 &&
        (lapFrac < 0.16 ||
          (lapFrac > 0.4 && lapFrac < 0.58) ||
          (track.zones.length >= 2 && lapFrac > 0.72 && lapFrac < 0.85))

      // Race leader (P1, !ahead) can NEVER open DRS; only P2+ within 1.0s under Green Flag
      d.drsActive = Boolean(
        !isFlagNeutralized &&
          ahead &&
          d.position >= 2 &&
          d.progress >= 1.0 &&
          inDrsZone &&
          gapAheadSec !== null &&
          gapAheadSec <= 1.0,
      )
      const drsMult = d.drsActive ? 1.048 : 1.0

      const isSlipstream =
        !isFlagNeutralized &&
        (arcSample.cornerPhase === 'STRAIGHT' || arcSample.cornerPhase === 'EXIT') &&
        gapAheadSec !== null &&
        gapAheadSec > 0.15 &&
        gapAheadSec <= 2.2
      const slipstreamMult = isSlipstream && !d.drsActive ? 1.012 : 1.0
      const isDirtyAir =
        !isFlagNeutralized &&
        (arcSample.cornerPhase === 'APEX' || arcSample.cornerPhase === 'EXIT') &&
        gapAheadSec !== null &&
        gapAheadSec <= 0.75

      if (d.teamId !== playerTeam.value.id || !d.manualErsOverride) {
        if (d.ersBattery < 20) d.ersMode = 'harvest'
        else if (!isFlagNeutralized && gapAheadSec !== null && gapAheadSec <= 1.4 && d.ersBattery > 25) {
          d.ersMode = 'overtake'
        } else {
          d.ersMode = 'balanced'
        }
      }

      let inBattle = false
      let battleCapKmh = profile.topSpeedKmh + 26
      let battleSurge =
        inScRestartWindow
          ? d.restartBoost || 1.0
          : raceState.elapsedSec < (d.overtakeCommitUntilSec || -10)
            ? 1.015
            : 1.0
      if (ahead && gapAheadSec !== null && gapAheadSec <= 1.15) {
        if (isFlagNeutralized) {
          // Strict NO overtaking under Yellow/Red Flags, VSC, or Safety Car
          if (gapAheadLaps < 0.0055) {
            battleCapKmh = Math.min(battleCapKmh, Math.max(90, (ahead.speedKmh || 140) * 0.975))
          }
        } else {
          inBattle = true
          // Faster pace + aggression vs defender's pace + defense
          // (Deferred: wet bonuses can adjust attPower/defPower & collision rainControl when re-enabled)
          const attPower =
            (d.ratings.pace || 85) * 0.45 +
            (d.ratings.aggression || 85) * 0.35 +
            (d.ratings.late_braking ?? 82) * 0.2 +
            (d.style?.overtakeAggression || 1) * 10
          const defPower =
            (ahead.ratings.pace || 85) * 0.42 +
            (ahead.ratings.defense || 85) * 0.4 +
            (ahead.ratings.racecraft || 85) * 0.18 +
            (ahead.style?.defenseStrength || 1) * 10

          // Similar-pace counter-overtake: driver who just got passed can steal the position back once
          const elapsedSincePass = d.justOvertakenBy ? raceState.elapsedSec - d.justOvertakenBy.atElapsedSec : -1
          const canCounterSteal =
            d.justOvertakenBy?.driverId === ahead.id &&
            !d.justOvertakenBy.switchedBack &&
            elapsedSincePass >= 2.2 &&
            elapsedSincePass <= 6.5 &&
            Math.abs((d.ratings.pace || 85) - (ahead.ratings.pace || 85)) <= 4

          const tireAdvantage = (ahead.tireWear || 0) - (d.tireWear || 0) > 8

          // Dual high-aggression crash/DNF risk
          if (
            (d.ratings.aggression || 80) >= 88 &&
            (ahead.ratings.aggression || 80) >= 88 &&
            d.progress >= 0.32 &&
            gapAheadSec <= 0.38
          ) {
            const aggAvg = ((d.ratings.aggression + ahead.ratings.aggression) * 0.5 - 85) / 15
            const crashProb = 0.00035 * (1 + Math.max(0, aggAvg)) * dtSec
            if (Math.random() < crashProb) {
              const victim = Math.random() < 0.5 ? d : ahead
              const rival = victim === d ? ahead : d
              const lapNum = Math.max(1, Math.floor(victim.progress) + 1)
              if (canTriggerDnf()) {
                victim.status = 'DNF'
                const onTrackCrash = Math.abs(victim.lateralOffset || 0) <= 0.78
                if (!onTrackCrash) {
                  victim.lateralOffset = (victim.lateralOffset >= 0 ? 1 : -1) * 1.15
                }
                addLog(
                  'DNF',
                  `${victim.name} DNF — HIGH-AGGRESSION COLLISION WITH ${rival.name}`,
                  lapNum,
                  'DNF',
                )
                addCommentary('AGGRESSION_CRASH', {
                  driverName: victim.name,
                  passedName: rival.name,
                  lap: lapNum,
                })
                if (onTrackCrash && Math.random() < 0.45) {
                  triggerRedFlag(`${victim.name} & ${rival.name} crash on track`, 5.5, {
                    lapFrac: victim.progress,
                    hazardKind: 'crash_on_track',
                  })
                } else {
                  triggerYellowFlag(`${victim.name} & ${rival.name} crash debris`, 5.5, {
                    lapFrac: victim.progress,
                    hazardKind: 'debris',
                  })
                }
                if (victim === d) continue
                issueTimePenalty(rival, 10, `causing serious collision with ${victim.name}`, lapNum)
              } else if (!victim.frontWingDamage) {
                victim.frontWingDamage = true
                victim.damagedLapsRemaining = 2.6
                victim.progress = Math.max(0, victim.progress - 0.03)
                addLog(
                  'PIT',
                  `${victim.name} FRONT WING DAMAGE IN BATTLE WITH ${rival.name}`,
                  lapNum,
                  'FRONT WING',
                )
                addCommentary('FRONT_WING', { driverName: victim.name, lap: lapNum })
                triggerYellowFlag(`Collision debris from ${victim.name} & ${rival.name}`, 4.5, {
                  lapFrac: victim.progress,
                  hazardKind: 'debris',
                })
              }
            }
          }

          const recentlyOvertaken =
            !inScRestartWindow &&
            d.justOvertakenBy?.driverId === ahead.id &&
            elapsedSincePass >= 0 &&
            elapsedSincePass < 2.2

          if (recentlyOvertaken) {
            // Brief settle after being passed so cars don't micro-flicker on the same frame
            battleCapKmh = Math.min(battleCapKmh, (ahead.speedKmh || 240) * 0.99)
          } else if (canCounterSteal) {
            battleSurge = Math.max(battleSurge, 1.022)
          } else if (!inScRestartWindow && !d.drsActive && !tireAdvantage && defPower > attPower + 3.2 && gapAheadSec <= 0.35) {
            // Enough defense and pace holds the position
            battleCapKmh = Math.min(battleCapKmh, (ahead.speedKmh || 240) * 0.992)
            if (gapAheadSec <= 0.25 && Math.random() < 0.08 * dtSec) {
              addCommentary('DEFENSE_HOLD', {
                driverName: ahead.name,
                passedName: d.name,
                position: ahead.position,
                lap: Math.max(1, raceState.currentLap),
              })
            }
          } else {
            battleSurge = Math.max(
              battleSurge,
              d.drsActive ? 1.018 : tireAdvantage ? 1.022 : attPower >= defPower - 1.5 ? 1.014 : 1.006,
            )
          }
        }
      }

      if (raceState.safetyCar) {
        if (!ahead) {
          // Race leader must catch up to the Safety Car, then match its pace
          const scLeadGapM = Math.max(0, (raceState.safetyCarProgress - d.progress) * trackLengthM)
          const leaderScCap =
            !raceState.safetyCarLeaderCaughtUp && scLeadGapM > 22
              ? 154
              : scLeadGapM < 14
                ? Math.max(105, (raceState.safetyCarSpeedKmh || 138) * 0.94)
                : 144
          battleCapKmh = Math.min(battleCapKmh, leaderScCap)
        } else {
          // Trailing pack must close into the 10-car-length train and stay there
          const gapAheadM = Math.max(0, (ahead.progress - d.progress) * trackLengthM)
          const scCap = gapAheadM > 46 ? 185 : gapAheadM > 16 ? 154 : 144
          battleCapKmh = Math.min(battleCapKmh, scCap)
        }
      } else if (raceState.vsc) {
        // Virtual Safety Car: digital delta slows cars down to ~60% speed
        battleCapKmh = Math.min(battleCapKmh, Math.round(profile.topSpeedKmh * 0.6))
      } else if (raceState.flagStatus === 'YELLOW' && isFlagNeutralized) {
        battleCapKmh = Math.min(battleCapKmh, 175)
      }

      // Yellow Flag when a damaged/crippled car ahead is crawling slowly on track
      if (
        !isFlagNeutralized &&
        raceState.flagStatus === 'GREEN' &&
        d.progress > 0.5 &&
        d.speedKmh > 5 &&
        d.speedKmh < profile.avgSpeedKmh * 0.42 &&
        (d.frontWingDamage || d.injured) &&
        raceState.elapsedSec - (d.slowYellowCooldownSec || -25) > 24
      ) {
        d.slowYellowCooldownSec = raceState.elapsedSec
        triggerYellowFlag(`Slow car ahead (${d.name})`, 4.0, {
          lapFrac: d.progress,
          hazardKind: 'slow_car',
        })
      }

      // Blue Flag logic: leading / faster cars approaching back benchers to lap them
      let blueFlagYieldMult = 1.0
      let blueFlagPullLateralM = null
      if (!isFlagNeutralized && raceState.elapsedSec > 8 && d.progress > 0.4) {
        let approachingFastCar = null
        let closestTrackDelta = 99
        for (const candidate of activeOrder) {
          if (candidate.id === d.id || candidate.status !== 'RACING') continue
          // Faster car ahead by >= 0.85 laps (about to lap this backbencher)
          if (candidate.progress - d.progress < 0.85) continue
          const trackDelta = (((d.progress - candidate.progress) % 1) + 1) % 1
          if (trackDelta > 0.0005 && trackDelta <= 0.042 && trackDelta < closestTrackDelta) {
            closestTrackDelta = trackDelta
            approachingFastCar = candidate
          }
        }
        if (approachingFastCar) {
          const wasBlue = Boolean(d.blueFlagActive)
          d.blueFlagActive = true
          d.blueFlagBy = approachingFastCar.name
          d.blueFlagTimerSec = (d.blueFlagTimerSec || 0) + dtSec
          const curLap = Math.max(1, raceState.currentLap)
          if (!wasBlue) {
            addLog(
              'RACE',
              `BLUE FLAG FOR ${d.name} — LEADING CAR ${approachingFastCar.name} APPROACHING`,
              curLap,
              'BLUE FLAG',
            )
            addCommentary('BLUE_FLAG', {
              driverName: d.name,
              passedName: approachingFastCar.name,
              lap: curLap,
            })
          }
          const isStubbornOrObstructing =
            d.styleOverride === 'defensive' ||
            d.style?.id === 'defensive' ||
            ((d.ratings.defense || 80) >= 87 && (d.ratings.aggression || 80) >= 82)
          if (!isStubbornOrObstructing) {
            // Obedient backbencher pulls off the racing line and lifts slightly to let faster car pass
            const fastLatM = (approachingFastCar.lateralOffset || 0) / 0.14
            blueFlagPullLateralM = fastLatM >= 0 ? -5.0 : 5.0
            blueFlagYieldMult = 0.92
          }
          const canPenalizeBlue =
            closestTrackDelta <= 0.028 && raceState.elapsedSec - (d.blueFlagPenaltyCooldownSec || -10) >= 6.5
          const activelyBlockingLine =
            isStubbornOrObstructing &&
            Math.abs((d.lateralOffset || 0) - (approachingFastCar.lateralOffset || 0)) <= 0.42
          if (canPenalizeBlue && activelyBlockingLine && d.blueFlagTimerSec >= 2.2) {
            d.penaltySec = (d.penaltySec || 0) + 10
            d.blueFlagViolations = (d.blueFlagViolations || 0) + 1
            d.blueFlagPenaltyCooldownSec = raceState.elapsedSec
            d.blueFlagTimerSec = 0
            addLog(
              'RACE',
              `${d.name} +10s PENALTY — WILLINGLY OBSTRUCTING LEADING CAR ${approachingFastCar.name} UNDER BLUE FLAG`,
              curLap,
              'PENALTY',
            )
            addCommentary('BLUE_FLAG_PENALTY', {
              driverName: d.name,
              passedName: approachingFastCar.name,
              obstructing: true,
              lap: curLap,
            })
          } else if (canPenalizeBlue && d.blueFlagTimerSec >= 3.8) {
            d.penaltySec = (d.penaltySec || 0) + 5
            d.blueFlagViolations = (d.blueFlagViolations || 0) + 1
            d.blueFlagPenaltyCooldownSec = raceState.elapsedSec
            d.blueFlagTimerSec = 0
            addLog(
              'RACE',
              `${d.name} +5s PENALTY — FAILED TO LET FASTER CAR ${approachingFastCar.name} PASS (BLUE FLAG)`,
              curLap,
              'PENALTY',
            )
            addCommentary('BLUE_FLAG_PENALTY', {
              driverName: d.name,
              passedName: approachingFastCar.name,
              obstructing: false,
              lap: curLap,
            })
          }
          if ((d.blueFlagViolations || 0) >= 3) {
            issueBlackFlag(d, 'persistently ignoring Blue Flags & obstructing leading cars', curLap)
            continue
          }
        } else {
          d.blueFlagActive = false
          d.blueFlagBy = ''
          d.blueFlagTimerSec = 0
        }
      } else {
        d.blueFlagActive = false
        d.blueFlagBy = ''
        d.blueFlagTimerSec = 0
      }

      const prevRhythm = d.rhythmOffset || 0
      const nextRhythm =
        prevRhythm * Math.max(0, 1 - 0.04 * dtSec) +
        (Math.random() - 0.5) * 0.0085 * Math.sqrt(Math.max(0.01, dtSec))
      d.rhythmOffset = Math.max(-0.011, Math.min(0.011, nextRhythm))
      const launchMult = d.progress < 0.035 ? d.launchSkill || 1.0 : 1.0
      const formFactor = (1 + (d.weekendForm || 0) + d.rhythmOffset) * launchMult

      const apexBiasM = (1 - arcSample.cornerFactor) * (d.seat === 1 ? -2.2 : -1.5)
      const idleWeaveM = Math.sin(raceState.elapsedSec * 1.1 + d.gridPos) * 0.75
      let targetLateralM = apexBiasM + idleWeaveM
      if (blueFlagPullLateralM !== null) {
        targetLateralM = blueFlagPullLateralM
      } else if (inBattle && ahead) {
        const aheadLatM = (ahead.lateralOffset || 0) / 0.14
        // Pull cleanly out to the clear passing lane so cannon-es chassis boxes clear cleanly
        targetLateralM = aheadLatM >= 0 ? -4.2 : 4.2
      } else if (d.drsActive) {
        targetLateralM = apexBiasM + (d.position % 2 === 0 ? 3.2 : -3.2)
      }

      // Compound pace differential (Softs faster when fresh) + progressive tire degradation over stint (resets to 1.0 on pit stop)
      const compoundPaceMult = wetNorm <= 0.18 ? 1 + ((tireSpec.dryGrip || 1) - 1) * 0.35 : 1.0
      const disableCollisions =
        isFlagNeutralized || raceState.elapsedSec - lastSafetyCarClearedSec < 6.0 || d.progress < 0.28

      cannonInputs.push({
        id: d.id,
        active: true,
        status: d.status,
        progress: d.progress,
        currentSpeedKmh: d.speedKmh > 0.5 ? d.speedKmh : 0,
        targetCornerKmh:
          targetKmh *
          compoundPaceMult *
          drsMult *
          slipstreamMult *
          battleSurge *
          blueFlagYieldMult *
          formFactor *
          dynDegradation.tireMult *
          dynDegradation.injuryMult *
          dynDegradation.engineMult,
        cornerPhase: arcSample.cornerPhase,
        cornerRadiusM: arcSample.cornerRadiusM || 450,
        downforceTrim,
        fuelKg: d.fuelKg ?? initFuelKg,
        tireId: d.tire,
        tireTempC: d.tireTempC ?? 88,
        tireWear: d.tireWear,
        ersBattery: d.ersBattery ?? 75,
        ersMode: d.ersMode || 'balanced',
        car: team.car,
        ratings: d.ratings,
        effectiveEngine: effEngine,
        gripMult: grip * (raceState.trackRubberGrip || 1.0),
        brakeResponse: d.style.brakeResponse || 1,
        throttleResponse: (d.style.throttleResponse || 1) * (inScRestartWindow ? d.restartBoost || 1 : 1),
        drsActive: d.drsActive,
        slipstream: isSlipstream,
        dirtyAir: isDirtyAir,
        frontWingDamage: d.frontWingDamage,
        trackWetness: raceState.trackWetness,
        safetyCar: raceState.safetyCar,
        vsc: raceState.vsc,
        disableCollisions,
        speedCapKmh: battleCapKmh,
        targetLateralM,
        sub80Breakthrough: Boolean(d.sub80Breakthrough),
      })

      activeSimMeta.set(d.id, {
        team,
        tireSpec,
        arcSample,
        lateBraking,
        cornerEntry,
        tireMgmt,
        prevProgress: d.progress,
      })
    }

    // Step all 22 rigid bodies together inside cannon-es CANNON.World
    const cannonResult = stepF1CannonRaceWorld(cannonWorld, cannonInputs, raceDt)

    // Process real rigid-body car-to-car contact impulses from cannon-es (disabled during SC/VSC/restart grace window)
    if (!raceState.safetyCar && !raceState.vsc && raceState.flagStatus === 'GREEN' && raceState.elapsedSec - lastSafetyCarClearedSec >= 6.0) {
      for (const col of cannonResult.collisions) {
        const dA = driverStates.value.find((x) => x.id === col.driverA)
        const dB = driverStates.value.find((x) => x.id === col.driverB)
        if (!dA || !dB || dA.status !== 'RACING' || dB.status !== 'RACING') continue
        if (Math.min(dA.progress, dB.progress) < 0.28) continue
        const lapNum = Math.max(1, Math.floor(Math.max(dA.progress, dB.progress)) + 1)
        if (col.impactMs >= 26.0 && canTriggerDnf()) {
          const victim = Math.random() < 0.5 ? dA : dB
          const faultDriver = victim === dA ? dB : dA
          const rivalName = faultDriver.name
          const onTrackCrash = Math.abs(victim.lateralOffset || 0) <= 0.78
          victim.status = 'DNF'
          if (!onTrackCrash) {
            victim.lateralOffset = (victim.lateralOffset >= 0 ? 1 : -1) * 1.15
          }
          addLog('DNF', `${victim.name} DNF — WHEEL-TO-WHEEL CRASH WITH ${rivalName}`, lapNum, 'DNF')
          addCommentary('DNF', { driverName: victim.name, teamName: teamStates[victim.teamId]?.name, reason: 'wheel-to-wheel collision', lap: lapNum })
          issueTimePenalty(faultDriver, 10, `at fault for serious crash with ${victim.name}`, lapNum)
          if (onTrackCrash) {
            triggerRedFlag(`${victim.name} serious crash on track with ${rivalName}`, 5.5, {
              lapFrac: victim.progress,
              hazardKind: 'crash_on_track',
            })
          } else {
            triggerYellowFlag(`${victim.name} retired off side after crash`, 5.5, {
              lapFrac: victim.progress,
              hazardKind: 'retired_off_track',
            })
          }
        } else if (col.impactMs >= 14.5) {
          const clipped = dA.progress <= dB.progress ? dA : dB
          const rivalName = clipped === dA ? dB.name : dA.name
          if (!clipped.frontWingDamage) {
            clipped.frontWingDamage = true
            clipped.damagedLapsRemaining = 2.6
            addLog('PIT', `${clipped.name} FRONT WING CLIPPED IN CONTACT WITH ${rivalName}`, lapNum, 'FRONT WING')
            addCommentary('FRONT_WING', { driverName: clipped.name, lap: lapNum })
          }
          triggerYellowFlag(`Collision debris on track (${dA.name} / ${dB.name})`, 5.0, {
            lapFrac: Math.max(dA.progress, dB.progress),
            hazardKind: 'debris',
          })
        }
      }
    }

    // Apply cannon-es physics outputs back to race state & run tire/engine/rules lifecycle
    for (const d of driverStates.value) {
      const meta = activeSimMeta.get(d.id)
      const phys = cannonResult.resultsByDriver.get(d.id)
      if (!meta || !phys) {
        if (phys && pitPrevProgress.has(d.id)) {
          const prevPitProg = pitPrevProgress.get(d.id)
          d.progress = phys.progress
          d.lateralOffset = phys.lateralOffset
          updateDriverSectorTiming(d, prevPitProg, phys.progress, tickStartRaceSec, raceDt, realLapSec, totalLaps)
        }
        continue
      }

      const { team, tireSpec, arcSample, lateBraking, cornerEntry, tireMgmt, prevProgress } = meta
      const prevLapInt = Math.floor(Math.max(0, prevProgress))
      const stepProgress = Math.max(0, phys.progress - prevProgress)

      d.progress = phys.progress
      d.speedKmh = phys.speedKmh
      d.lateralOffset = phys.lateralOffset
      d.yawWiggle = phys.yawWiggle
      d.tireTempC = phys.tireTempC
      d.ersBattery = phys.ersBattery

      const ersFuelMult = d.ersMode === 'overtake' ? 1.04 : d.ersMode === 'harvest' ? 0.96 : 1.0
      d.fuelKg = Math.max(1.2, (d.fuelKg ?? initFuelKg) - fuelBurnPerLap * ersFuelMult * stepProgress)

      const roundedSpd = Math.round(d.speedKmh)
      d.telemetry.speedKmh = roundedSpd
      d.telemetry.gear = phys.gear
      d.telemetry.rpm = phys.rpm
      d.telemetry.throttlePct = phys.throttlePct
      d.telemetry.brakePct = phys.brakePct
      d.telemetry.ersPct = Math.round(phys.ersBattery)
      d.telemetry.ersMode = d.ersMode
      d.telemetry.tireTempC = Math.round(phys.tireTempC)
      d.telemetry.fuelKg = Math.round(d.fuelKg * 10) / 10
      d.telemetry.latG = phys.latG
      d.telemetry.longG = phys.longG
      d.telemetry.downforceN = phys.downforceN
      d.telemetry.massKg = phys.massKg
      d.telemetry.cornerPhase = arcSample.cornerPhase
      d.telemetry.peakSpeedKmh = Math.max(d.telemetry.peakSpeedKmh, roundedSpd)
      if (arcSample.cornerPhase === 'BRAKING') {
        d.telemetry.entryKmh = d.telemetry.entryKmh
          ? Math.round(d.telemetry.entryKmh * 0.8 + roundedSpd * 0.2)
          : roundedSpd
      } else if (arcSample.cornerPhase === 'APEX') {
        d.telemetry.apexKmh = d.telemetry.apexKmh
          ? Math.round(d.telemetry.apexKmh * 0.8 + roundedSpd * 0.2)
          : roundedSpd
      } else if (arcSample.cornerPhase === 'EXIT') {
        d.telemetry.exitKmh = d.telemetry.exitKmh
          ? Math.round(d.telemetry.exitKmh * 0.8 + roundedSpd * 0.2)
          : roundedSpd
      }

      const curLapInt = Math.floor(Math.max(0, d.progress))
      const lapDelta = Math.max(0, stepProgress)

      // Tire wear progression calibrated to circuit compound wear/lap + tire_mgmt + driving style
      const circuitTire = getCircuitTireProfile(track.folder, d.tire)
      const baseWearPerLap = circuitTire.wearPerLap ?? tireSpec.wearPerLap
      const tireMgmtFactor = 1 + (tireMgmt - 0.85) * 0.9
      const styleWearAdjust = Math.max(0.84, (d.style.tireStress || 1) - Math.max(0, tireMgmt - 0.88) * 0.6)
      const dryWetMultiplier =
        wetNorm < 0.15 && (d.tire === 'intermediate' || d.tire === 'wet') ? 2.4 : 1.0
      const scWearScale = raceState.safetyCar ? 0.45 : raceState.vsc ? 0.62 : 1.0
      const tireWearRate =
        baseWearPerLap *
        dryWetMultiplier *
        styleWearAdjust *
        scWearScale *
        (1 / tireMgmtFactor)
      d.tireWear = Math.min(100, d.tireWear + tireWearRate * lapDelta)
      d.stintLaps = (d.stintLaps || 0) + lapDelta

      // Engine damage progression: 8.5-11.5% per full GP race (0.35x for Sprint) -> optimal for 7-8 races per PU!
      const sprintScale = sessionType.value === 'SPRINT' ? 0.35 : 1.0
      const raceTargetWear =
        (expectedRaceEngineWear(team.durability) + (Math.random() - 0.5) * 0.04) * sprintScale
      const stepEngineWear = (raceTargetWear / totalLaps) * lapDelta
      const teamShareWear = stepEngineWear * 0.5
      team.engineHealth = Math.max(0, team.engineHealth - teamShareWear)
      team.lastRaceWear += teamShareWear
      d.raceEngineWear += stepEngineWear

      // Pit strategy (AI + player team when Auto Pit Strategy is active)
      const canAutoPit = d.teamId !== playerTeam.value.id || autoPitStrategy.value
      if (canAutoPit && d.progress > 1.2 && d.progress < totalLaps - 2) {
        const isSprintRace = sessionType.value === 'SPRINT'
        const wrongDryOnWet = wetNorm > 0.34 && !['intermediate', 'wet'].includes(d.tire)
        const wrongWetOnDry = wetNorm < 0.12 && ['intermediate', 'wet'].includes(d.tire)
        const scPitWindow = !isSprintRace && (raceState.safetyCar || raceState.vsc) && d.tireWear > 44
        const expectedLaps = circuitTire.expectedLaps || 24
        const expectedWearTarget = Math.min(78, Math.max(52, baseWearPerLap * expectedLaps))
        const wearLimit = isSprintRace ? 86 : expectedWearTarget + (d.pitWearOffset || 0)
        const stintExceeded = !isSprintRace && d.stintLaps >= expectedLaps + 1
        if (d.frontWingDamage || wrongDryOnWet || wrongWetOnDry || d.tireWear > wearLimit || stintExceeded || scPitWindow) {
          const lapsLeft = totalLaps - d.progress
          const softProfile = getCircuitTireProfile(track.folder, 'soft')
          const medProfile = getCircuitTireProfile(track.folder, 'medium')
          const nextTire =
            wetNorm >= 0.62
              ? 'wet'
              : wetNorm >= 0.26
                ? d.wetTire || 'intermediate'
                : lapsLeft <= softProfile.expectedLaps - 1
                  ? 'soft'
                  : d.tireWear > wearLimit || stintExceeded || scPitWindow
                    ? lapsLeft > medProfile.expectedLaps + 2
                      ? 'hard'
                      : 'medium'
                    : d.normalTire || smartTireForWetness(raceState.trackWetness, 'medium')
          if (d.frontWingDamage || nextTire !== d.tire || d.tireWear > wearLimit || stintExceeded || scPitWindow) {
            setDriverTire(d.id, nextTire, true)
          }
        }
      }

      // Track black-and-orange meatball flag countdown if driving with broken front wing
      if (d.frontWingDamage) {
        d.damagedLapsRemaining = Math.max(0, (d.damagedLapsRemaining || 0) - lapDelta)
        if (d.damagedLapsRemaining <= 0) {
          issueBlackFlag(d, 'ignoring meatball flag for unsafe front wing damage', curLapInt + 1)
          continue
        }
      }

      // Check engine failure when health drops critical -> DNF (mechanical failure)
      const failChance =
        team.engineHealth <= 2
          ? 0.35 * stepNorm
          : team.engineHealth < 20
            ? 0.003 * (0.75 + team.durability / 150) * stepNorm
            : 0
      if (canTriggerDnf() && Math.random() < failChance) {
        d.status = 'DNF'
        const failedOnTrack = Math.abs(d.lateralOffset || 0) <= 0.65 && Math.random() < 0.45
        if (!failedOnTrack) {
          d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 1.15
        }
        addLog(
          'DNF',
          `${d.name} (${team.name}) DNF — POWER UNIT FAILURE (${Math.round(team.engineHealth)}% HEALTH)`,
          curLapInt + 1,
          'DNF',
        )
        addCommentary('DNF', {
          driverName: d.name,
          teamName: team.name,
          reason: failedOnTrack ? 'car stopped on track (PU failure)' : 'power unit failure off side of track',
          lap: curLapInt + 1,
        })
        if (failedOnTrack) {
          triggerRedFlag(`${d.name} car failed on track (PU failure)`, 5.0, {
            lapFrac: d.progress,
            hazardKind: 'car_failed_on_track',
          })
        } else {
          triggerYellowFlag(`${d.name} retired off side of track`, 5.5, {
            lapFrac: d.progress,
            hazardKind: 'retired_off_track',
          })
        }
        continue
      }

      // Realistic F1 incidents:
      // 1) Recoverable off-track/kerb slip (~45%), 2) Minor front-wing damage (~27%),
      // 3) Race-ending DNF crash/spin/mechanical (~24%), 4) Rule warnings / rare DSQ (~4%)
      const slicksOnWet = wetNorm > 0.22 && ['soft', 'medium', 'hard'].includes(d.tire)
      const awarenessFactor = 1.35 - (d.ratings.awareness || 85) / 145
      const aggrFactor = 0.88 + (d.ratings.aggression || 85) / 210
      const riskyDrivingFactor =
        (1 + (lateBraking + cornerEntry) * 0.22) * (d.style.incidentRisk || 1)
      const wearRisk = d.tireWear > 74 ? 0.00028 : 0
      const scIncidentScale = raceState.safetyCar ? 0.12 : 1.0
      const baseIncidentPerSec =
        (0.00012 + wetNorm * 0.00065 + (slicksOnWet ? 0.0012 : 0) + wearRisk) *
        awarenessFactor *
        aggrFactor *
        riskyDrivingFactor *
        scIncidentScale

      if (d.progress > 0.3 && Math.random() < baseIncidentPerSec * dtSec) {
        const roll = Math.random()
        if (roll < 0.45) {
          // Recoverable off-track excursion / kerb snap
          d.progress = Math.max(0, d.progress - 0.04)
          d.speedKmh = Math.max(55, d.speedKmh * 0.65)
          d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 0.88
          d.yawWiggle = (Math.random() < 0.5 ? -1 : 1) * 22
          addLog(
            'RAIN',
            slicksOnWet
              ? `${d.name} OFF-TRACK SLIP & RECOVERY (${d.tire.toUpperCase()} ON WET)`
              : `${d.name} WIDE MOMENT / KERB SNAP — RECOVERED`,
            curLapInt + 1,
            'RECOVERY',
          )
          addCommentary('RECOVERY', { driverName: d.name, lap: curLapInt + 1 })
          // Gravel / debris thrown across track can deploy a Virtual Safety Car (VSC)
          if (
            !raceState.vsc &&
            !raceState.safetyCar &&
            raceState.flagStatus === 'GREEN' &&
            d.progress < totalLaps - 1.5 &&
            Math.random() < 0.18
          ) {
            triggerVsc(`Heavy gravel & debris after ${d.name} off-track excursion`, 7.5)
          } else {
            triggerYellowFlag(`Gravel on track after ${d.name} off-track excursion`, 5.0, {
              lapFrac: d.progress,
              hazardKind: 'gravel',
            })
          }
        } else if (roll < 0.72) {
          // Minor contact -> front wing damage + debris on track (Yellow Flag)
          d.progress = Math.max(0, d.progress - 0.06)
          d.speedKmh = Math.max(50, d.speedKmh * 0.62)
          d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 0.92
          d.yawWiggle = (Math.random() < 0.5 ? -1 : 1) * 24
          if (!d.frontWingDamage) {
            d.frontWingDamage = true
            d.damagedLapsRemaining = 2.6
            addLog(
              'PIT',
              `${d.name} FRONT WING DAMAGE — NEEDS PIT STOP FOR NOSE CONE`,
              curLapInt + 1,
              'FRONT WING',
            )
            addCommentary('FRONT_WING', { driverName: d.name, lap: curLapInt + 1 })
          }
          triggerYellowFlag(`Track debris after ${d.name} barrier/kerb collision`, 5.0, {
            lapFrac: d.progress,
            hazardKind: 'debris',
          })
        } else if (roll < 0.96) {
          if (canTriggerDnf()) {
            // Realistic F1 DNF (serious crash on track, off-track spin-out, or mechanical failure)
            const isMechanical = Math.random() < 0.35
            const seriousOnTrack = !slicksOnWet && Math.random() < (isMechanical ? 0.42 : 0.36)
            const dnfReason = slicksOnWet
              ? 'spun out in wet conditions'
              : isMechanical
                ? seriousOnTrack
                  ? 'gearbox failure stopped on track'
                  : 'gearbox / mechanical failure'
                : seriousOnTrack
                  ? 'serious crash on track'
                  : 'barrier collision after kerb snap'
            d.status = 'DNF'
            if (seriousOnTrack) {
              d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 0.32
            } else {
              // Pulling to the off-side of the track
              d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 1.15
            }
            // Only ultra-rare extreme crashes cause injury (<2% of DNFs)
            if (!isMechanical && Math.random() < 0.02) {
              d.injured = true
              d.injuryNote = 'Precautionary medical check after high-G impact'
            }
            addLog(
              'DNF',
              `${d.name} (${team.name}) DNF — ${dnfReason.toUpperCase()}`,
              curLapInt + 1,
              'DNF',
            )
            addCommentary('DNF', {
              driverName: d.name,
              teamName: team.name,
              reason: dnfReason,
              lap: curLapInt + 1,
            })
            if (seriousOnTrack) {
              triggerRedFlag(`${d.name} ${dnfReason}`, 5.5, {
                lapFrac: d.progress,
                hazardKind: isMechanical ? 'car_failed_on_track' : 'crash_on_track',
              })
            } else {
              triggerYellowFlag(`${d.name} retired off side of track`, 5.5, {
                lapFrac: d.progress,
                hazardKind: 'retired_off_track',
              })
              if (!isMechanical && Math.random() < 0.38) {
                triggerSafetyCar(`${d.name} ${dnfReason}`, 2)
              }
            }
            continue
          } else {
            // DNF cap reached for this race -> driver recovers with time loss instead of retiring
            d.progress = Math.max(0, d.progress - 0.05)
            d.speedKmh = Math.max(55, d.speedKmh * 0.62)
            d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 0.9
            d.yawWiggle = (Math.random() < 0.5 ? -1 : 1) * 24
            addLog(
              'RAIN',
              `${d.name} BIG MOMENT / SPIN — KEPT IT OUT OF THE BARRIER`,
              curLapInt + 1,
              'RECOVERY',
            )
            addCommentary('RECOVERY', { driverName: d.name, lap: curLapInt + 1 })
            triggerYellowFlag(`Gravel on track after ${d.name} spin`, 4.5, {
              lapFrac: d.progress,
              hazardKind: 'gravel',
            })
          }
        } else {
          if (d.progress > 0.5 && d.speedKmh > 165 && canTriggerDnf() && (d.ratings.aggression || 80) >= 85 && Math.random() < 0.00018 * dtSec) {
            const trailingCars = activeOrder.filter(
              (c) => c.id !== d.id && c.status === 'RACING' && d.progress - c.progress > 0.0005 && d.progress - c.progress <= 0.055,
            )
            if (trailingCars.length >= 2) {
              triggerBrakeCheckMistake(d, trailingCars, curLapInt + 1)
              continue
            }
          }
          const isCornerCut =
            arcSample.cornerPhase === 'APEX' || (arcSample.cornerPhase === 'BRAKING' && Math.random() < 0.65)
          issueOffTrackInfringement(d, { cornerCut: isCornerCut, lapNum: curLapInt + 1 })
          if (d.status === 'DSQ') continue
        }
      }

      // Update live S1/S2/S3 sector timing, colors (purple/green/yellow/grey), and Fastest Lap before finish clamp
      updateDriverSectorTiming(d, prevProgress, phys.progress, tickStartRaceSec, raceDt, realLapSec, totalLaps)

      // Checkered flag check (interpolate exact fractional crossing time for sub-frame precision!)
      if (d.progress >= totalLaps) {
        const overshoot = d.progress - totalLaps
        const fracStep = Math.max(0.0001, stepProgress)
        const dtUsed = dtSec * Math.max(0, 1 - overshoot / fracStep)
        d.progress = totalLaps
        d.status = 'FINISHED'
        d.finishedLapTime = raceState.elapsedSec - dtSec + dtUsed
        if (prevLapInt < totalLaps) {
          const finCount = driverStates.value.filter((x) => x.status === 'FINISHED').length
          if (finCount === 1) {
            addLog(
              'FINISH',
              `CHECKERED FLAG — P1 ${d.name.toUpperCase()} (${team.name})`,
              totalLaps,
              'FINISH',
            )
            addCommentary('CHECKERED_FLAG', {
              driverName: d.name,
              teamName: team.name,
              lap: totalLaps,
            })
          }
        }
      }
    }

    refreshAllSectorColorsAndFastestLap()

    // Enforce strict NO-overtaking rule under Yellow Flag (hazard sector), VSC, Safety Car, or Red Flag:
    // if a driver overtakes even accidentally, they MUST give the place back immediately
    if (raceState.safetyCar || raceState.vsc || raceState.flagStatus !== 'GREEN') {
      const fullTrackBan = raceState.safetyCar || raceState.vsc || raceState.flagStatus === 'RED'
      const flagLabel = raceState.flagStatus === 'RED' ? 'RED FLAG' : raceState.vsc ? 'VSC' : raceState.safetyCar ? 'SAFETY CAR' : 'YELLOW FLAG'
      for (let i = 1; i < activeOrder.length; i++) {
        const carAhead = activeOrder[i - 1]
        const carBehind = activeOrder[i]
        if (
          (carAhead.status === 'RACING' || carAhead.status === 'INJURED') &&
          (carBehind.status === 'RACING' || carBehind.status === 'INJURED')
        ) {
          // Cars may pass a stopped or mechanically crippled crawling car on track (not normal hairpin speeds)
          if (!fullTrackBan && carAhead.speedKmh > 0 && (carAhead.speedKmh < 32 || ((carAhead.frontWingDamage || carAhead.injured) && carAhead.speedKmh < 65))) {
            continue
          }
          if (!fullTrackBan && !isProgressInFlagZone(carAhead.progress) && !isProgressInFlagZone(carBehind.progress)) {
            continue
          }
          const accidentallyPassed = carBehind.progress > carAhead.progress
          const maxAllowed = Math.max(0, carAhead.progress - 0.0012)
          if (carBehind.progress > maxAllowed) {
            carBehind.progress = maxAllowed
            if (accidentallyPassed) {
              carBehind.speedKmh = Math.min(carBehind.speedKmh || 120, Math.max(55, (carAhead.speedKmh || 120) * 0.9))
              if (raceState.elapsedSec - lastGiveBackLogSec >= 4.0) {
                lastGiveBackLogSec = raceState.elapsedSec
                addLog(
                  'RACE',
                  `${carBehind.name} GAVE PLACE BACK TO ${carAhead.name} (NO OVERTAKING UNDER ${flagLabel})`,
                  Math.max(1, raceState.currentLap),
                  'GIVE BACK',
                )
                addCommentary('YELLOW_GIVE_BACK', {
                  driverName: carBehind.name,
                  passedName: carAhead.name,
                  flagType: flagLabel,
                  lap: Math.max(1, raceState.currentLap),
                })
              }
            }
          }
        }
      }
    }

    raceState.blueFlagCount = driverStates.value.filter(
      (x) => x.blueFlagActive && (x.status === 'RACING' || x.status === 'INJURED'),
    ).length

    // Enforce Safety Car 10 F1 car-length rule: stay within 10 car lengths (~55m) or lose position
    if (raceState.safetyCar && raceState.flagStatus !== 'RED') {
      const scRacing = sortedStandings.value.filter((d) => d.status === 'RACING' || d.status === 'INJURED')
      for (let i = 1; i < scRacing.length; i++) {
        const carAhead = scRacing[i - 1]
        const car = scRacing[i]
        const gapM = Math.max(0, (carAhead.progress - car.progress) * trackLengthM)
        car.scGapCarLengths = Math.round((gapM / F1_CAR_LENGTH_M) * 10) / 10
        if (gapM <= SC_MAX_CAR_LENGTHS * F1_CAR_LENGTH_M) {
          car.inScTrain = true
        } else if (
          car.inScTrain &&
          gapM > SC_MAX_CAR_LENGTHS * F1_CAR_LENGTH_M &&
          raceState.elapsedSec - (car.scPenaltyCooldownSec || -10) > 4.0
        ) {
          const carBehind = scRacing[i + 1]
          if (carBehind) {
            const targetSwapProg = Math.min(
              Math.max(0, carAhead.progress - 0.0012),
              car.progress + 0.0015,
            )
            if (targetSwapProg > car.progress) {
              carBehind.progress = targetSwapProg
              car.scPenaltyCooldownSec = raceState.elapsedSec
              car.inScTrain = false
              addLog(
                'RACE',
                `${car.name} DROPPED >10 CAR LENGTHS (${car.scGapCarLengths}L) UNDER SC — LOSES POSITION TO ${carBehind.name}`,
                Math.max(1, raceState.currentLap),
                'SC PENALTY',
              )
              addCommentary('SC_TEN_CAR_PENALTY', {
                driverName: car.name,
                passedName: carBehind.name,
                lap: Math.max(1, raceState.currentLap),
              })
            }
          }
        }
      }
    }

    // Update live positions, gaps, and log entries
    const ranked = sortedStandings.value
    const leaderProg = ranked[0]?.progress || 0
    const zoneName = track.zones?.[0] ? `DRS (${track.zones[0].activation})` : 'STRAIGHT'

    // Advance Safety Car countdown by leader lap delta
    if (raceState.safetyCar) {
      const leaderDelta = Math.max(0, leaderProg - leaderPrevProg)
      raceState.safetyCarLapsLeft = Math.max(0, raceState.safetyCarLapsLeft - leaderDelta)
      if (raceState.safetyCarLapsLeft <= 0 && raceState.trackWetness >= 92 && leaderProg < totalLaps - 0.5) {
        // Keep SC out while standing water remains unsafe
        raceState.safetyCarLapsLeft = 0.8
      } else if (raceState.safetyCarLapsLeft <= 0 || leaderProg >= totalLaps - 0.5) {
        if (raceState.trackWetness >= 92 && leaderProg >= totalLaps - 0.5) {
          concludeRaceUnderSafetyCar('Race finished under Safety Car due to standing water')
          return
        }
        raceState.safetyCar = false
        raceState.safetyCarLapsLeft = 0
        raceState.safetyCarReason = ''
        raceState.safetyCarPhase = 'IDLE'
        raceState.safetyCarSpeedKmh = 0
        raceState.safetyCarLeaderCaughtUp = false
        lastSafetyCarClearedSec = raceState.elapsedSec
        if (raceState.flagStatus === 'YELLOW') {
          raceState.flagStatus = 'GREEN'
          raceState.flagReason = ''
          raceState.flagTimerSec = 0
        }
        applySafetyCarRestartLaunch(totalLaps)
        addLog(
          'RACE',
          'SAFETY CAR IN THIS LAP — GREEN FLAG RESTART!',
          Math.max(1, raceState.currentLap),
          'GREEN',
        )
        addCommentary('SC_RESTART', { lap: Math.max(1, raceState.currentLap) })
      }
    }

    const winnerFinishTime = ranked[0]?.status === 'FINISHED' ? ranked[0].finishedLapTime || 0 : null

    // Full-race realistic F1 pack gap discipline (prevents 140s+ runaway gaps for P2..P22)
    const maxP2GapSec = 14.0

    ranked.forEach((d, idx) => {
      const oldPos = d.position
      d.position = idx + 1
      if (idx === 0) {
        d.gapSec = 0
      } else if (d.status === 'FINISHED' && winnerFinishTime !== null) {
        d.gapSec = Math.max(
          0,
          Math.round(((d.finishedLapTime - winnerFinishTime) * TIME_SCALE + (d.penaltySec || 0)) * 10) / 10,
        )
      } else {
        const rawGap = Math.max(
          0,
          Math.round(((leaderProg - d.progress) * realLapSec + (d.penaltySec || 0)) * 10) / 10,
        )
        const maxGapForPosition =
          idx <= 7
            ? maxP2GapSec + (idx - 1) * 6.5 // P2 <= 14s, P5 <= 33.5s, P8 <= 53s
            : maxP2GapSec + 6 * 6.5 + (idx - 7) * 11.0 // Allow realistic midfield & backbencher separation behind P8
        if (
          ['RACING', 'INJURED', 'PIT'].includes(d.status) &&
          !raceState.safetyCar &&
          !raceState.vsc &&
          raceState.flagStatus === 'GREEN' &&
          rawGap > maxGapForPosition
        ) {
          d.gapSec = maxGapForPosition
          d.progress = Math.max(0, leaderProg - maxGapForPosition / realLapSec - (d.penaltySec || 0) / realLapSec)
        } else {
          d.gapSec = rawGap
        }
      }
      if (
        !raceState.safetyCar &&
        !raceState.vsc &&
        raceState.flagStatus === 'GREEN' &&
        raceState.currentLap >= 1 &&
        d.position < oldPos &&
        d.status === 'RACING'
      ) {
        const passed = ranked[idx + 1]
        if (passed && passed.status === 'RACING' && d.progress >= 0.22 && passed.progress >= 0.22) {
          const pairKey = d.id < passed.id ? `${d.id}|${passed.id}` : `${passed.id}|${d.id}`
          const lastSwapSec = pairPassCooldown.get(pairKey) ?? -99
          const inRestartSurge = raceState.elapsedSec < (raceState.scRestartUntilSec || -10)
          const isSwitchback =
            !inRestartSurge &&
            d.justOvertakenBy?.driverId === passed.id &&
            !d.justOvertakenBy.switchedBack &&
            raceState.elapsedSec - d.justOvertakenBy.atElapsedSec >= 2.2 &&
            raceState.elapsedSec - d.justOvertakenBy.atElapsedSec <= 6.5
          if (!inRestartSurge && raceState.elapsedSec - lastSwapSec < 2.8 && !isSwitchback) {
            // Suppress same-frame side-by-side flicker logging
          } else if (isSwitchback) {
            pairPassCooldown.set(pairKey, raceState.elapsedSec)
            d.overtakeCommitUntilSec = raceState.elapsedSec + 1.8
            d.justOvertakenBy = null
            passed.justOvertakenBy = {
              driverId: d.id,
              driverName: d.name,
              atElapsedSec: raceState.elapsedSec,
              switchedBack: true,
            }
            addLog(
              'RACE',
              `${d.name} COUNTER-OVERTAKES ${passed.name} TO STEAL BACK P${d.position}`,
              raceState.currentLap,
              'SWITCHBACK',
            )
            addCommentary('COUNTER_OVERTAKE', {
              driverName: d.name,
              passedName: passed.name,
              position: d.position,
              lap: raceState.currentLap,
            })
          } else {
            pairPassCooldown.set(pairKey, raceState.elapsedSec)
            d.overtakeCommitUntilSec = raceState.elapsedSec + 1.8
            passed.justOvertakenBy = {
              driverId: d.id,
              driverName: d.name,
              atElapsedSec: raceState.elapsedSec,
              switchedBack: false,
            }
            addLog(
              d.drsActive ? 'DRS' : 'RACE',
              `${d.name} [${d.style?.shortLabel || 'PACE'}] PASSED ${passed.name} FOR P${d.position}${d.drsActive ? ` [${zoneName}]` : ''}`,
              raceState.currentLap,
              d.drsActive ? 'DRS' : 'PASS',
            )
            addCommentary('OVERTAKE', {
              driverName: d.name,
              passedName: passed.name,
              position: d.position,
              drsActive: d.drsActive,
              lap: raceState.currentLap,
            })
          }
        }
      }
    })

    const maxLap = Math.min(totalLaps, Math.max(0, Math.floor(leaderProg) + 1))
    if (maxLap > raceState.currentLap) {
      raceState.currentLap = maxLap
      const pTeam = playerTeam.value
      if (maxLap === Math.floor(totalLaps / 2) && pTeam) {
        addLog(
          'ENGINE',
          `${pTeam.name} PU TELEMETRY: ${Math.round(pTeam.engineHealth)}% HEALTH (-${pTeam.lastRaceWear.toFixed(1)}% WEAR)`,
          maxLap,
          'PU',
        )
      }
    }

    // Check if all active cars finished / retired
    const anyActive = driverStates.value.some((d) =>
      ['READY', 'RACING', 'PIT', 'INJURED'].includes(d.status),
    )
    if (!anyActive || (ranked.filter((d) => d.status === 'FINISHED').length >= 1 && prevOrder.length > 0 && driverStates.value.every((d) => ['FINISHED', 'DNF', 'DSQ'].includes(d.status)))) {
      finishRace()
    }
  }

  function finishRace() {
    if (raceState.finished) return
    raceState.finished = true
    raceState.running = false
    raceState.paused = false
    stopLoop()

    const isSprint = sessionType.value === 'SPRINT'
    const pointsTable = isSprint ? SPRINT_POINTS_TABLE : GP_POINTS_TABLE
    const results = sortedStandings.value
    results.forEach((d, idx) => {
      if (d.status === 'FINISHED' && idx < pointsTable.length) {
        const pts = pointsTable[idx]
        d.seasonPoints += pts
        teamStates[d.teamId].points += pts
        if (!isSprint && idx === 0) d.wins += 1
        if (!isSprint && idx < 3) d.podiums += 1
      }
    })

    const pTeam = playerTeam.value
    if (pTeam) {
      addLog(
        'ENGINE',
        `Post-race telemetry: ${pTeam.name} suffered ${pTeam.lastRaceWear.toFixed(1)}% engine wear (PU remaining: ${pTeam.engineHealth.toFixed(1)}%).`,
        activeLaps.value,
      )
    }

    const p1 = results[0]?.name || 'N/A'
    const p2 = results[1]?.name || 'N/A'
    const p3 = results[2]?.name || 'N/A'
    addLog(
      'FINISH',
      `${isSprint ? 'SPRINT PODIUM' : 'PODIUM'}: 1. ${p1} | 2. ${p2} | 3. ${p3}`,
      activeLaps.value,
    )
    if (raceState.fastestLap) {
      addLog(
        'TIMING',
        `DHL FASTEST LAP: ${raceState.fastestLap.driverName.toUpperCase()} — ${raceState.fastestLap.lapTimeFormatted} (LAP ${raceState.fastestLap.lapNumber})`,
        raceState.fastestLap.lapNumber,
        'FASTEST LAP',
      )
    }
  }

  function selectCalendarRound(idx) {
    if (raceState.running) return
    const entry = calendar.value[idx]
    if (!entry) return
    activeRoundIndex.value = idx
    selectedTrackFolder.value = entry.trackFolder
    sessionType.value = entry.sprint ? 'SPRINT' : 'GP'
    weekendState.completed = {}
    weekendState.sprintGrid = null
    weekendState.qualiGrid = null
    weekendState.lastSessionReport = null
    setupGrid()
  }

  function setSessionType(type) {
    if (raceState.running) return
    const allowSprint = Boolean(currentCalendarEntry.value?.sprint)
    sessionType.value = type === 'SPRINT' && allowSprint ? 'SPRINT' : 'GP'
    setupGrid()
  }

  function reindexCalendar() {
    calendar.value.forEach((item, i) => {
      item.round = i + 1
    })
  }

  function updateCalendarRound(idx, patch) {
    const item = calendar.value[idx]
    if (!item) return
    if (patch.date !== undefined) item.date = String(patch.date).trim() || item.date
    if (patch.sprint !== undefined) item.sprint = Boolean(patch.sprint)
    if (patch.homologationPending !== undefined) item.homologationPending = Boolean(patch.homologationPending)
    if (patch.laps !== undefined) item.laps = clampStat(patch.laps, 5, 120)
    if (patch.rainMin !== undefined) item.rainMin = clampStat(patch.rainMin, 0, 100)
    if (patch.rainMax !== undefined) item.rainMax = clampStat(patch.rainMax, item.rainMin, 100)
    if (patch.trackFolder !== undefined) {
      const tr = tracks.find((t) => t.folder === patch.trackFolder)
      if (tr) {
        item.trackFolder = tr.folder
        item.name = tr.name
        item.country = tr.country
        item.location = tr.location
        if (idx === activeRoundIndex.value) {
          selectedTrackFolder.value = tr.folder
        }
      }
    }
    calendarConfigured.value = true
  }

  function moveCalendarRound(idx, dir) {
    const target = idx + dir
    if (target < 0 || target >= calendar.value.length) return
    const next = [...calendar.value]
    const [moved] = next.splice(idx, 1)
    next.splice(target, 0, moved)
    calendar.value = next
    reindexCalendar()
    if (activeRoundIndex.value === idx) activeRoundIndex.value = target
    else if (activeRoundIndex.value === target) activeRoundIndex.value = idx
    calendarConfigured.value = true
  }

  function addCalendarRound(trackFolder) {
    const tr = tracks.find((t) => t.folder === trackFolder) || tracks[0]
    if (!tr) return
    calendar.value.push({
      id: `cal-${tr.folder}-${Date.now()}`,
      round: calendar.value.length + 1,
      trackFolder: tr.folder,
      name: tr.name,
      country: tr.country,
      location: tr.location,
      date: tr.date || 'TBD',
      sprint: Boolean(tr.sprint),
      laps: tr.laps || 55,
      rainMin: tr.rain?.min_percent ?? 10,
      rainMax: tr.rain?.max_percent ?? 20,
      homologationPending: Boolean(tr.homologationPending),
    })
    reindexCalendar()
    calendarConfigured.value = true
  }

  function removeCalendarRound(idx) {
    if (calendar.value.length <= 1) return
    calendar.value.splice(idx, 1)
    reindexCalendar()
    if (activeRoundIndex.value >= calendar.value.length) {
      activeRoundIndex.value = calendar.value.length - 1
    }
    calendarConfigured.value = true
  }

  function resetCalendar2027() {
    calendar.value = buildDefaultCalendar()
    activeRoundIndex.value = 0
    selectedTrackFolder.value = calendar.value[0]?.trackFolder || tracks[0]?.folder
    sessionType.value = calendar.value[0]?.sprint ? 'SPRINT' : 'GP'
    calendarConfigured.value = true
    setupGrid()
  }

  function findTrackFromLine(lineNorm) {
    const aliases = {
      sakhir: 'Bahrain',
      bahrain: 'Bahrain',
      jeddah: 'Saudi_Arabia',
      'saudi arabia': 'Saudi_Arabia',
      melbourne: 'Australia',
      australia: 'Australia',
      suzuka: 'Japan',
      japan: 'Japan',
      shanghai: 'China',
      china: 'China',
      miami: 'Miami',
      montreal: 'Canada',
      canada: 'Canada',
      monaco: 'Monaco',
      portimao: 'Portugal',
      portugal: 'Portugal',
      silverstone: 'Great_Britain',
      'great britain': 'Great_Britain',
      spielberg: 'Austria',
      austria: 'Austria',
      'spa francorchamps': 'Belgium',
      belgium: 'Belgium',
      budapest: 'Hungary',
      hungary: 'Hungary',
      monza: 'Italy',
      italy: 'Italy',
      madrid: 'Madrid',
      spain: 'Spain',
      baku: 'Azerbaijan',
      azerbaijan: 'Azerbaijan',
      istanbul: 'Istanbul',
      turkiye: 'Istanbul',
      turkey: 'Istanbul',
      singapore: 'Singapore',
      austin: 'United_States',
      'united states': 'United_States',
      'mexico city': 'Mexico',
      mexico: 'Mexico',
      'sao paulo': 'Brazil',
      brazil: 'Brazil',
      'las vegas': 'Las_Vegas',
      lusail: 'Qatar',
      qatar: 'Qatar',
      'yas island': 'Abu_Dhabi',
      'abu dhabi': 'Abu_Dhabi',
      imola: 'Emilia_Romagna',
      'emilia romagna': 'Emilia_Romagna',
      india: 'India',
      buddh: 'India',
      malaysia: 'Malaysia',
      sepang: 'Malaysia',
      russia: 'Russia',
      sochi: 'Russia',
    }
    for (const [key, folder] of Object.entries(aliases)) {
      if (lineNorm.includes(key)) {
        const match = tracks.find((t) => t.folder === folder)
        if (match) return match
      }
    }
    return tracks.find(
      (t) =>
        lineNorm.includes(normalizeText(t.name)) ||
        lineNorm.includes(normalizeText(t.country)) ||
        lineNorm.includes(normalizeText(t.location)),
    )
  }

  function importCalendarText(rawText) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const parsed = []
    const skipped = []

    for (const rawLine of lines) {
      const upper = rawLine.toUpperCase()
      if (
        upper.includes('FORMULA 1 WORLD CHAMPIONSHIP') ||
        upper.includes('F1 SPRINT RACE') ||
        upper.includes('SUBJECT TO FIA')
      ) {
        continue
      }
      const tr = findTrackFromLine(normalizeText(rawLine))
      if (!tr) {
        skipped.push(rawLine)
        continue
      }
      const sprint = /^\s*S\b/i.test(rawLine) || /\bS\s*\*?\s*$/.test(rawLine)
      const homologationPending = rawLine.includes('*')
      const dateMatch = rawLine.match(
        /((?:JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER)(?:\s+(?:JANUARY|FEBRUARY|MARCH|APRIL|MAY|JUNE|JULY|AUGUST|SEPTEMBER|OCTOBER|NOVEMBER|DECEMBER))?\s+\d{1,2}-\d{1,2})/i,
      )
      parsed.push({
        id: `cal-${tr.folder}-${parsed.length + 1}`,
        round: parsed.length + 1,
        trackFolder: tr.folder,
        name: tr.name,
        country: tr.country,
        location: tr.location,
        date: dateMatch ? dateMatch[1].toUpperCase() : tr.date || 'TBD',
        sprint,
        laps: tr.laps || 55,
        rainMin: tr.rain?.min_percent ?? 10,
        rainMax: tr.rain?.max_percent ?? 20,
        homologationPending,
      })
    }

    if (parsed.length > 0) {
      calendar.value = parsed
      activeRoundIndex.value = 0
      selectedTrackFolder.value = parsed[0].trackFolder
      sessionType.value = parsed[0].sprint ? 'SPRINT' : 'GP'
      calendarConfigured.value = true
      setupGrid()
    }
    return { count: parsed.length, skipped }
  }

  function confirmCalendar() {
    calendarConfigured.value = true
  }

  function updateCarStat(teamId, key, val) {
    const team = teamStates[teamId]
    if (!team || !['aero', 'engine', 'chassis'].includes(key)) return
    team.car[key] = clampStat(val)
    team.car.avg = Math.round(((team.car.aero + team.car.engine + team.car.chassis) / 3) * 10) / 10
  }

  function updateDriverStat(driverId, key, val) {
    const allowed = [
      'pace',
      'qualifying_pace',
      'racecraft',
      'awareness',
      'experience',
      'aggression',
      'defense',
      'overall',
      'late_braking',
      'corner_entry',
      'tire_mgmt',
    ]
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d || !allowed.includes(key)) return
    d.ratings[key] = clampStat(val)
    d.style = classifyDriverStyle(d.ratings, d.styleOverride || 'auto')
  }

  function setDriverStyleOverride(driverId, styleId) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d) return
    const valid = ['auto', 'aggressive', 'defensive', 'pace'].includes(styleId) ? styleId : 'auto'
    d.styleOverride = valid
    d.style = classifyDriverStyle(d.ratings, valid)
  }

  function getDriverTelemetryPreview(driverId) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d) return null
    const team = teamStates[d.teamId]
    const profile = getCircuitProfile(currentTrack.value?.folder)
    return generateStyleCornerTrace(d.ratings, team?.car || {}, profile, d.styleOverride || 'auto')
  }

  function updateDriverProfile(driverId, patch) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d) return
    if (patch.name !== undefined) {
      const cleaned = String(patch.name).trim()
      if (cleaned) d.name = cleaned
    }
    if (patch.number !== undefined) {
      if (patch.number === '' || patch.number === null) {
        d.number = null
      } else {
        d.number = clampStat(patch.number, 1, 99)
      }
    }
  }

  function swapDriverSeat(driverId, targetTeamId, targetSeat) {
    const d = driverStates.value.find((x) => x.id === driverId)
    const targetTeam = teamStates[targetTeamId]
    if (!d || !targetTeam) return
    const seatNum = Number(targetSeat) === 2 ? 2 : 1
    const occupant = driverStates.value.find(
      (x) => x.teamId === targetTeamId && x.seat === seatNum && x.id !== d.id,
    )

    const oldTeamId = d.teamId
    const oldTeamName = d.team
    const oldTeamColor = d.teamColor
    const oldSeat = d.seat

    d.teamId = targetTeamId
    d.team = targetTeam.name
    d.teamColor = targetTeam.color
    d.seat = seatNum

    if (occupant) {
      occupant.teamId = oldTeamId
      occupant.team = oldTeamName
      occupant.teamColor = oldTeamColor
      occupant.seat = oldSeat
    }

    if (!raceState.running) {
      setupGrid()
    }
  }

  function resetLineupAndStats() {
    for (const snap of initialTeamsSnapshot) {
      const t = teamStates[snap.id]
      if (t) {
        t.car = { ...snap.car }
        t.enginesUsed = 1
        t.engineHealth = 100
      }
    }
    for (const snap of initialDriversSnapshot) {
      const d = driverStates.value.find((x) => x.id === snap.id)
      if (d) {
        d.teamId = snap.teamId
        d.team = snap.team
        d.teamColor = snap.teamColor
        d.seat = snap.seat
        d.name = snap.name
        d.number = snap.number
        d.nationality = snap.nationality
        d.ratings = { ...snap.ratings }
        d.styleOverride = 'auto'
        d.style = classifyDriverStyle(d.ratings, 'auto')
        d.enginesUsed = 1
        d.pendingGridPenalty = 0
        d.gridPenaltyApplied = 0
      }
    }
    if (!raceState.running) {
      setupGrid()
    }
  }

  function nextRound() {
    const cal = currentCalendarEntry.value
    if (cal?.sprint && sessionType.value === 'SPRINT') {
      sessionType.value = 'GP'
      setupGrid()
      return
    }
    if (calendar.value.length > 0) {
      const nextIdx = (activeRoundIndex.value + 1) % calendar.value.length
      selectCalendarRound(nextIdx)
      return
    }
    const idx = tracks.findIndex((t) => t.folder === selectedTrackFolder.value)
    const nextIdx = (idx + 1) % tracks.length
    selectedTrackFolder.value = tracks[nextIdx].folder
    setupGrid()
  }

  // Initialize grid on load
  setupGrid()

  if (getCurrentInstance()) {
    onUnmounted(() => stopLoop())
  }

  return {
    tracks,
    TIRES,
    activeCircuitTires,
    circuit3dModel,
    calendar,
    activeRoundIndex,
    currentCalendarEntry,
    calendarConfigured,
    isSprintWeekend,
    weekendSchedule,
    weekendState,
    sessionType,
    activeLaps,
    selectedTrackFolder,
    currentTrack,
    playerTeamId,
    playerTeam,
    playerDrivers,
    autoPitStrategy,
    toggleAutoPitStrategy,
    liveryAngle,
    simSpeed,
    teamStates,
    driverStates,
    sortedStandings,
    raceLeader,
    constructorStandings,
    seasonDriverStandings,
    trackCarsOverlay,
    safetyCarOverlay,
    raceState,
    raceLog,
    commentaryFeed,
    F1_RULES_EXPLAINED,
    runWeekendSession,
    setupGrid,
    startRace,
    pauseRace,
    nextRound,
    selectCalendarRound,
    setSessionType,
    updateCalendarRound,
    moveCalendarRound,
    addCalendarRound,
    removeCalendarRound,
    resetCalendar2027,
    importCalendarText,
    confirmCalendar,
    updateCarStat,
    updateDriverStat,
    setDriverStyleOverride,
    getDriverTelemetryPreview,
    updateDriverProfile,
    swapDriverSeat,
    resetLineupAndStats,
    setDriverTire,
    setDriverErsMode,
    setDriverStrategyTires,
    ERS_MODES,
    GP_POINTS_TABLE,
    SPRINT_POINTS_TABLE,
    MIN_RACE_DNF_LIMIT,
    MAX_RACE_DNF_LIMIT,
    SUB_80_CAR_RATING_THRESHOLD,
    SUB_80_CAR_TOP8_RARITY,
    MAX_SEASON_ENGINES,
    EXTRA_ENGINE_GRID_PENALTY,
    getCarRatingAvg,
    physicsEngine: 'cannon-es',
    cycleSpeed,
    setTeamDurability,
    repairEngine,
    healDriver,
    triggerYellowFlag,
    triggerRedFlag,
    issueBlackFlag,
    issueTimePenalty,
    issueOffTrackInfringement,
    triggerBrakeCheckMistake,
    clearFlags,
    triggerSafetyCar,
    triggerVsc,
    postponeRace,
    concludeRaceUnderSafetyCar,
    stepSimulation,
    calculateEffectiveEngine,
    expectedRaceEngineWear,
    SECTOR_SPLIT_FRACS,
    getSectorColor,
    formatLapTime,
    formatSectorTime,
  }
}
