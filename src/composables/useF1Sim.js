import { computed, getCurrentInstance, onUnmounted, reactive, ref } from 'vue'
import {
  TEAM_ACCENTS,
  TEAM_TEXT_COLORS,
  TIRES,
  curvatureSpeedFactor,
  interpolateCircuitPoint,
  loadTeamsAndDrivers,
  loadTracks,
  buildCircuitGeometry,
} from '../data/f1Data.js'
import {
  computeDynamicPaceDegradation,
  buildCircuitArcSampler,
  sampleArcCircuitPoint,
  getCircuitProfile,
} from '../data/circuitPhysics.js'

const GP_POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1]
const SPRINT_POINTS_TABLE = [8, 7, 6, 5, 4, 3, 2, 1]
export const MAX_STAT = 100
export const MIN_STAT = 1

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
  const healthFactor = 0.58 + 0.42 * (Math.max(0, health) / 100)
  return Math.max(30, Math.round((baseEngine + durabilityDelta) * healthFactor * 10) / 10)
}

export function expectedRaceEngineWear(durability) {
  // 20% wear at 0% durability down to 15% wear at 100% durability
  return Math.round((20 - (durability / 100) * 5) * 10) / 10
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
  const liveryAngle = ref('right') // front | left | right
  const simSpeed = ref(1) // 0.5 | 1 | 2 | 4

  // Persistent team engineering state across the championship
  const teamStates = reactive({})
  for (const t of rawTeams) {
    teamStates[t.id] = {
      ...t,
      car: { ...t.car },
      engineHealth: 100,
      durability: 50, // 0 = max attack (~20% wear), 100 = max durability (~15% wear, weaker engine)
      points: 0,
      lastRaceWear: 0,
    }
  }

  // Persistent driver career/season state + live race state
  const driverStates = ref(
    rawDrivers.map((d, idx) => ({
      ...d,
      seasonPoints: 0,
      wins: 0,
      podiums: 0,
      injured: false,
      injuryNote: '',
      // Live race fields
      gridPos: idx + 1,
      position: idx + 1,
      normalTire: ['soft', 'medium', 'hard'][idx % 3],
      wetTire: 'intermediate',
      tire: 'medium',
      tireWear: 0,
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
    safetyCar: false,
  })

  const raceLog = ref([])
  let logSeq = 1
  let timerId = null

  const currentTrack = computed(
    () => tracks.find((t) => t.folder === selectedTrackFolder.value) || tracks[0],
  )

  const currentCalendarEntry = computed(() => {
    const byIdx = calendar.value[activeRoundIndex.value]
    if (byIdx && byIdx.trackFolder === selectedTrackFolder.value) return byIdx
    return calendar.value.find((c) => c.trackFolder === selectedTrackFolder.value) || null
  })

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

  const sortedStandings = computed(() =>
    [...driverStates.value].sort((a, b) => {
      const inactive = (s) => s === 'DNF' || s === 'DSQ'
      if (inactive(a.status) !== inactive(b.status)) {
        return inactive(a.status) ? 1 : -1
      }
      if (b.progress !== a.progress) return b.progress - a.progress
      return a.gridPos - b.gridPos
    }),
  )

  const constructorStandings = computed(() =>
    Object.values(teamStates).sort((a, b) => b.points - a.points || b.car.avg - a.car.avg),
  )

  const seasonDriverStandings = computed(() =>
    [...driverStates.value].sort(
      (a, b) => b.seasonPoints - a.seasonPoints || b.wins - a.wins || (b.ratings?.overall || 0) - (a.ratings?.overall || 0),
    ),
  )

  const circuitSampler = ref(null)

  const trackCarsOverlay = computed(() => {
    const sampler = circuitSampler.value
    // Render P22 -> P1 so leader P1 is always layered cleanly on top
    return [...driverStates.value]
      .sort((a, b) => b.position - a.position)
      .map((d) => {
        let pt
        if (sampler) {
          pt = sampleArcCircuitPoint(sampler, d.progress, d.lateralOffset || 0)
        } else {
          const route = currentTrack.value?.route || []
          pt = interpolateCircuitPoint(route, d.progress, d.lateralOffset || 0)
        }
        return {
          id: d.id,
          teamId: d.teamId,
          seat: d.seat || 1,
          number: d.number,
          name: d.name,
          shortName: d.name.split(' ').pop().slice(0, 3).toUpperCase(),
          x: pt.x,
          y: pt.y,
          angle: pt.angle + (d.yawWiggle || 0),
          color: d.teamColor,
          textColor: TEAM_TEXT_COLORS[d.teamId] || '#ffffff',
          accent: TEAM_ACCENTS[d.teamId] || '#11111b',
          position: d.position,
          isPlayer: d.teamId === playerTeam.value?.id,
          status: d.status,
          drsActive: d.drsActive,
          injured: d.injured,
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
      category, // RACE | RAIN | PIT | DRS | ENGINE | INJURY | DSQ | FINISH
      code,
      message,
    })
    if (raceLog.value.length > 350) {
      raceLog.value.pop()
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
    return 'Heavy Storm'
  }

  function smartTireForWetness(w, pref = 'medium') {
    if (w >= 62) return 'wet'
    if (w >= 26) return 'intermediate'
    return pref
  }

  function setupGrid() {
    stopLoop()
    const track = currentTrack.value
    const initWet = computeInitialWetness(track)

    // Build arc-length parameterized circuit sampler for this track
    const geom = buildCircuitGeometry(track.route || [], track)
    circuitSampler.value = buildCircuitArcSampler(geom.pathD, getCircuitProfile(track.folder))

    raceState.running = false
    raceState.paused = false
    raceState.finished = false
    raceState.elapsedSec = 0
    raceState.currentLap = 0
    raceState.trackWetness = initWet
    raceState.rainTarget = initWet
    raceState.weatherLabel = weatherLabelFromWetness(initWet)
    raceState.safetyCar = false
    raceLog.value = []

    // Qualifying order weighted by qualifying_pace + effective engine + aero + slight randomness
    const ranked = [...driverStates.value].map((d) => {
      const team = teamStates[d.teamId]
      const effEng = calculateEffectiveEngine(team.car.engine, team.durability, team.engineHealth)
      const qScore =
        (d.ratings.qualifying_pace || 85) * 0.55 +
        effEng * 0.2 +
        (team.car.aero || 80) * 0.15 +
        (team.car.chassis || 80) * 0.1 +
        (Math.random() - 0.5) * 6
      return { d, qScore }
    })
    ranked.sort((a, b) => b.qScore - a.qScore)

    ranked.forEach(({ d }, i) => {
      const team = teamStates[d.teamId]
      team.lastRaceWear = 0
      d.gridPos = i + 1
      d.position = i + 1
      d.progress = 0
      d.tireWear = 0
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
        d.tire = isWetStart ? (initWet >= 62 ? 'wet' : d.wetTire || 'intermediate') : d.normalTire || 'medium'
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

  function setDriverTire(driverId, tireId, immediatePit = false) {
    const d = driverStates.value.find((x) => x.id === driverId)
    if (!d || !TIRES[tireId]) return
    if (d.status === 'DNF' || d.status === 'DSQ' || d.status === 'FINISHED') return

    if (!raceState.running && !raceState.paused) {
      d.tire = tireId
      d.tireWear = 0
      addLog('PIT', `${d.name} FITTED ${TIRES[tireId].name.toUpperCase()} (${TIRES[tireId].code})`, 0, 'SETUP')
    } else if (immediatePit || raceState.running || raceState.paused) {
      if (d.status === 'PIT') {
        d.queuedPitTire = tireId
        return
      }
      d.status = 'PIT'
      d.pitTimer = 1.6
      d.queuedPitTire = tireId
      addLog(
        'PIT',
        `${d.name} PIT IN -> ${TIRES[tireId].name.toUpperCase()} (${TIRES[tireId].code})`,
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

  function repairEngine(teamId) {
    const team = teamStates[teamId]
    if (!team) return
    const prev = Math.round(team.engineHealth)
    team.engineHealth = 100
    addLog(
      'ENGINE',
      `${team.name} PU REPLACED (${prev}% -> 100%)`,
      raceState.currentLap,
      'PU',
    )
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
      }
      addLog(
        'RACE',
        `LIGHTS OUT — ${currentTrack.value.name.toUpperCase()} SESSION STARTED (22 CARS)`,
        1,
        'START',
      )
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
        const realDt = Math.min(0.05, Math.max(0.005, (now - lastFrameMs) / 1000))
        lastFrameMs = now
        stepSimulation(realDt * simSpeed.value)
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

  function stepSimulation(dtSec) {
    const track = currentTrack.value
    const totalLaps = activeLaps.value
    raceState.elapsedSec += dtSec
    const stepNorm = dtSec / 0.25

    // Chance-driven dynamic weather evolution (not player-controllable)
    if (Math.random() < 0.032 * dtSec) {
      const cal = currentCalendarEntry.value
      const rMin = cal?.rainMin ?? track.rain?.min_percent ?? 10
      const rMax = cal?.rainMax ?? track.rain?.max_percent ?? 10
      const rainChance = Math.max(8, (rMin + rMax) / 2)
      if (Math.random() * 100 < rainChance * 0.8) {
        raceState.rainTarget = Math.min(95, Math.max(28, raceState.rainTarget + (Math.random() * 44 - 8)))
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
      if (wetPct >= 70) {
        addLog('RAIN', `HEAVY STORM (${wetPct}% WET) — TRACK LOW GRIP`, raceState.currentLap, 'WEATHER')
      } else if (wetPct >= 25) {
        addLog('RAIN', `RAIN DETECTED (${wetPct}% WET) — SURFACE SLIPPERY`, raceState.currentLap, 'WEATHER')
      } else if (prevLabel !== 'Dry') {
        addLog('RAIN', `TRACK DRYING (${wetPct}% WET) — DRY LINE ACTIVE`, raceState.currentLap, 'WEATHER')
      }
    }

    const prevOrder = sortedStandings.value.map((d) => d.id)
    const wetNorm = raceState.trackWetness / 100
    const sampler = circuitSampler.value

    for (const d of driverStates.value) {
      if (d.status === 'DNF' || d.status === 'DSQ' || d.status === 'FINISHED') {
        d.speedKmh = 0
        d.drsActive = false
        continue
      }

      const team = teamStates[d.teamId]
      const tireSpec = TIRES[d.tire] || TIRES.medium

      // Handle pit stop countdown with realistic pit-lane steer-in
      if (d.status === 'PIT') {
        d.pitTimer -= dtSec
        d.speedKmh = 80
        d.drsActive = false
        d.lateralOffset += (-3.1 - d.lateralOffset) * Math.min(1, 5.5 * dtSec)
        d.yawWiggle *= Math.max(0, 1 - 6 * dtSec)
        if (d.pitTimer <= 0) {
          d.tire = d.queuedPitTire || smartTireForWetness(raceState.trackWetness, 'medium')
          d.queuedPitTire = null
          d.tireWear = 0
          d.status = 'RACING'
          addLog(
            'PIT',
            `${d.name} PIT OUT ON ${TIRES[d.tire].name.toUpperCase()} (${TIRES[d.tire].code})`,
            Math.max(1, Math.floor(d.progress) + 1),
            'PIT',
          )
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

      // Tire wear penalty
      const wearPenalty = d.tireWear > 75 ? (d.tireWear - 75) * 0.008 : 0
      grip = Math.max(0.28, grip - wearPenalty)

      // Engine effective power & durability trade-off
      const effEngine = calculateEffectiveEngine(team.car.engine, team.durability, team.engineHealth)

      // Driver personality traits - make them VERY impactful (Max Verstappen effect)
      // late_braking: how late they brake - massive corner speed advantage
      // corner_entry: aggressive turn-in speed - faster apex but higher risk
      // tire_mgmt: multiplies tire life significantly
      // defense: makes them harder to pass
      // aggression: increases overtaking attempts and incident risk
      const lateBraking = (d.ratings.late_braking || 50) / 100 // 0..1
      const cornerEntry = (d.ratings.corner_entry || 50) / 100
      const tireMgmt = (d.ratings.tire_mgmt || 50) / 100
      const defense = (d.ratings.defense || 50) / 100
      const aggression = (d.ratings.aggression || 50) / 100

      // Base driver pace - heavily weight pace and qualifying_pace for Verstappen-like drivers
      const driverPace =
        (d.ratings.pace || 85) * 0.4 +
        (d.ratings.qualifying_pace || 85) * 0.25 +
        (d.ratings.racecraft || 85) * 0.2 +
        (d.ratings.experience || 80) * 0.05 +
        effEngine * 0.06 +
        (team.car.aero || 80) * 0.04

      // DRS boost on straights (disabled in heavy rain)
      const lapFrac = ((d.progress % 1) + 1) % 1
      const inDrsZone = track.zones?.length > 0 && wetNorm < 0.5 && (lapFrac < 0.14 || (lapFrac > 0.45 && lapFrac < 0.57))
      d.drsActive = inDrsZone && d.position > 1 && Math.random() < 0.45
      const drsBonus = d.drsActive ? 1.045 : 1.0

      // Injured driver struggles with pace & risks disqualification
      const injuryFactor = d.injured ? 0.75 : 1.0

      // Use circuit physics arc sampler for precise corner-by-corner target speeds
      let curveFactor = 1
      let targetKmh = 280
      if (sampler) {
        const arcSample = sampleArcCircuitPoint(sampler, d.progress, d.lateralOffset || 0)
        targetKmh = arcSample.targetKmh
        curveFactor = arcSample.cornerFactor
      } else {
        curveFactor = curvatureSpeedFactor(track.route, d.progress)
      }

      // Verstappen-style: Late braking allows carrying SIGNIFICANTLY more speed into corners
      // Up to +12% corner speed at max late_braking (100)
      const lateBrakingBonus = 1 + lateBraking * 0.12

      // Aggressive corner entry - faster apex but higher incident risk
      // Up to +8% corner entry speed at max corner_entry
      const cornerEntryBonus = 1 + cornerEntry * 0.08

      // Tire management - MASSIVE effect on tire longevity
      // Up to +40% tire life at max tire_mgmt (Verstappen/Perez level)
      const tireMgmtFactor = 1 + tireMgmt * 0.4

      // Defense makes you harder to pass - reduces overtaking success against you
      // Not directly in pace calc but used in overtaking logic

      // Aggression increases overtaking attempts and slightly higher corner speeds
      const aggressionBonus = 1 + aggression * 0.03

      // Dynamic pace degradation (tire cliff, engine derate, injury, fuel)
      const dynDegradation = computeDynamicPaceDegradation({
        tireWear: d.tireWear,
        engineHealth: team.engineHealth,
        injured: d.injured,
        injurySeverity: d.injurySeverity || 0.45,
        fuelFractionRemaining: Math.max(0, 1 - d.progress / totalLaps),
      })

      // Smooth momentum acceleration / braking + human lateral racing line & overtaking weave
      const baseLapRate = 0.052 + (driverPace - 75) * 0.00055
      const targetLapRate = baseLapRate * curveFactor * grip * drsBonus * injuryFactor * dynDegradation.totalMult * lateBrakingBonus * cornerEntryBonus
      const accelLerp = Math.min(1, 3.6 * dtSec)
      d.currentRate += (targetLapRate - d.currentRate) * accelLerp

      // Apex-hugging racing line + overtakes weave side-to-side when closing on car ahead
      const apexBias = (1 - curveFactor) * (d.seat === 1 ? -1.4 : -0.95)
      const battlePull = d.drsActive ? (d.position % 2 === 0 ? 1.55 : -1.55) : (Math.sin(raceState.elapsedSec * 1.1 + d.gridPos) * 0.35)
      d.targetLateral = apexBias + battlePull
      d.lateralOffset += (d.targetLateral - d.lateralOffset) * Math.min(1, 2.8 * dtSec)
      d.yawWiggle *= Math.max(0, 1 - 4.2 * dtSec)

      const jitter = 1 + (Math.random() - 0.5) * 0.022
      const prevLapInt = Math.floor(Math.max(0, d.progress))
      const stepProgress = Math.max(0.015, d.currentRate * jitter) * dtSec
      d.progress += stepProgress
      d.speedKmh = Math.round(targetKmh * (d.currentRate / baseLapRate) * (0.95 + Math.random() * 0.08))

      const curLapInt = Math.floor(Math.max(0, d.progress))
      const lapDelta = Math.max(0, stepProgress)

      // Tire wear progression with tire management skill (wet tires wear quickly on dry track!)
      const dryWetMultiplier = wetNorm < 0.15 && (d.tire === 'intermediate' || d.tire === 'wet') ? 2.4 : 1.0
      const tireWearRate = tireSpec.wearPerLap * dryWetMultiplier * (1 / tireMgmtFactor)
      d.tireWear = Math.min(100, d.tireWear + tireWearRate * lapDelta)

      // Engine damage progression: 15-20% per full GP race (0.35x for Sprint) scaled by durability!
      const sprintScale = sessionType.value === 'SPRINT' ? 0.35 : 1.0
      const raceTargetWear = (expectedRaceEngineWear(team.durability) + (Math.random() - 0.5) * 0.04) * sprintScale
      const stepEngineWear = (raceTargetWear / totalLaps) * lapDelta
      const teamShareWear = stepEngineWear * 0.5
      team.engineHealth = Math.max(0, team.engineHealth - teamShareWear)
      team.lastRaceWear += teamShareWear
      d.raceEngineWear += stepEngineWear

      // Check AI pit strategy (switches between configured normalTire & wetTire)
      if (d.teamId !== playerTeam.value.id && d.progress > 1.2 && d.progress < totalLaps - 2) {
        const wrongDryOnWet = wetNorm > 0.34 && !['intermediate', 'wet'].includes(d.tire)
        const wrongWetOnDry = wetNorm < 0.12 && ['intermediate', 'wet'].includes(d.tire)
        if (wrongDryOnWet || wrongWetOnDry || d.tireWear > 76) {
          const nextTire =
            wetNorm >= 0.62
              ? 'wet'
              : wetNorm >= 0.26
                ? d.wetTire || 'intermediate'
                : d.tireWear > 76
                  ? 'hard'
                  : d.normalTire || smartTireForWetness(raceState.trackWetness, 'medium')
          if (nextTire !== d.tire || d.tireWear > 76) {
            setDriverTire(d.id, nextTire, true)
          }
        }
      }

      // Check engine failure when health drops critical
      const failChance =
        team.engineHealth <= 2
          ? 0.35 * stepNorm
          : team.engineHealth < 20
            ? 0.003 * (1.4 - team.durability / 150) * stepNorm
            : 0
      if (Math.random() < failChance) {
        d.status = 'DNF'
        addLog(
          'ENGINE',
          `${d.name} (${team.name}) DNF — POWER UNIT FAILURE (${Math.round(team.engineHealth)}% HEALTH)`,
          curLapInt + 1,
          'PU FAIL',
        )
        continue
      }

      // Racing incidents, wet-weather shunts, injuries & steward disqualifications (scaled cleanly by dtSec)
      const slicksOnWet = wetNorm > 0.22 && ['soft', 'medium', 'hard'].includes(d.tire)
      const awarenessFactor = 1.4 - (d.ratings.awareness || 85) / 145
      const aggrFactor = 0.85 + (d.ratings.aggression || 85) / 195
      // Verstappen-style: high late_braking and corner_entry increases incident risk in corners
      const riskyDrivingFactor = 1 + (lateBraking + cornerEntry) * 0.4 // up to +80% incident risk for max aggression
      const wearRisk = d.tireWear > 72 ? 0.0035 : 0
      const baseIncidentPerSec = (0.002 + wetNorm * 0.0085 + (slicksOnWet ? 0.012 : 0) + wearRisk) * awarenessFactor * aggrFactor * riskyDrivingFactor

      if (d.progress > 0.3 && Math.random() < baseIncidentPerSec * dtSec) {
        const severity = Math.random()
        if (severity < 0.35) {
          d.progress = Math.max(0, d.progress - 0.05)
          d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 2.2
          d.yawWiggle = (Math.random() < 0.5 ? -1 : 1) * 24
          addLog(
            'RAIN',
            slicksOnWet
              ? `${d.name} OFF-TRACK SLIP (${d.tire.toUpperCase()} ON WET)`
              : `${d.name} KERB IMPACT / WIDE MOMENT`,
            curLapInt + 1,
            'INCIDENT',
          )
        } else if (severity < 0.74) {
          d.progress = Math.max(0, d.progress - 0.14)
          d.lateralOffset = (Math.random() < 0.5 ? -1 : 1) * 2.5
          d.yawWiggle = (Math.random() < 0.5 ? -1 : 1) * 32
          d.injured = true
          d.injuryNote = 'Wrist & rib bruise from barrier impact'
          d.status = 'INJURED'
          addLog(
            'INJURY',
            `${d.name} BARRIER COLLISION — DRIVER INJURED (${d.injuryNote})`,
            curLapInt + 1,
            'INJURY',
          )
        } else if (severity < 0.9) {
          d.injured = true
          d.injuryNote = 'Heavy collision impact'
          d.status = 'DSQ'
          addLog(
            'DSQ',
            `${d.name} HEAVY CRASH & INJURY — DISQUALIFIED (DSQ)`,
            curLapInt + 1,
            'BLACK FLAG',
          )
          continue
        } else {
          d.status = 'DSQ'
          addLog(
            'DSQ',
            `${d.name} DISQUALIFIED (DSQ) — TRACK LIMITS & UNSAFE RE-ENTRY`,
            curLapInt + 1,
            'STEWARDS',
          )
          continue
        }
      }

      // Injured drivers risk medical black-flag disqualification while limping on track
      if (d.injured && d.status === 'INJURED' && Math.random() < 0.065 * dtSec) {
        d.status = 'DSQ'
        addLog(
          'DSQ',
          `${d.name} DISQUALIFIED (DSQ) — FIA MEDICAL DELEGATE BLACK FLAG`,
          curLapInt + 1,
          'BLACK FLAG',
        )
        continue
      }

      // Checkered flag check
      if (d.progress >= totalLaps) {
        d.progress = totalLaps
        d.status = 'FINISHED'
        d.finishedLapTime = raceState.elapsedSec
        if (prevLapInt < totalLaps) {
          const finCount = driverStates.value.filter((x) => x.status === 'FINISHED').length
          if (finCount === 1) {
            addLog(
              'FINISH',
              `CHECKERED FLAG — P1 ${d.name.toUpperCase()} (${team.name})`,
              totalLaps,
              'FINISH',
            )
          }
        }
      }
    }

    // Update live positions, gaps, and log entries
    const ranked = sortedStandings.value
    const leaderProg = ranked[0]?.progress || 0
    const zoneName = track.zones?.[0] ? `DRS (${track.zones[0].activation})` : 'STRAIGHT'

    ranked.forEach((d, idx) => {
      const oldPos = d.position
      d.position = idx + 1
      d.gapSec = idx === 0 ? 0 : Math.max(0, Math.round((leaderProg - d.progress) * 86 * 10) / 10)
      if (
        raceState.currentLap >= 1 &&
        d.position < oldPos &&
        d.status === 'RACING' &&
        Math.random() < 0.28
      ) {
        const passed = ranked[idx + 1]
        if (passed && passed.status === 'RACING') {
          addLog(
            d.drsActive ? 'DRS' : 'RACE',
            `${d.name} PASSED ${passed.name} FOR P${d.position}${d.drsActive ? ` [${zoneName}]` : ''}`,
            raceState.currentLap,
            d.drsActive ? 'DRS' : 'PASS',
          )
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
  }

  function selectCalendarRound(idx) {
    if (raceState.running) return
    const entry = calendar.value[idx]
    if (!entry) return
    activeRoundIndex.value = idx
    selectedTrackFolder.value = entry.trackFolder
    sessionType.value = entry.sprint ? 'SPRINT' : 'GP'
    setupGrid()
  }

  function setSessionType(type) {
    if (raceState.running) return
    sessionType.value = type === 'SPRINT' ? 'SPRINT' : 'GP'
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
    calendar,
    activeRoundIndex,
    currentCalendarEntry,
    calendarConfigured,
    sessionType,
    activeLaps,
    selectedTrackFolder,
    currentTrack,
    playerTeamId,
    playerTeam,
    playerDrivers,
    liveryAngle,
    simSpeed,
    teamStates,
    driverStates,
    sortedStandings,
    constructorStandings,
    seasonDriverStandings,
    trackCarsOverlay,
    raceState,
    raceLog,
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
    updateDriverProfile,
    swapDriverSeat,
    resetLineupAndStats,
    setDriverTire,
    setDriverStrategyTires,
    cycleSpeed,
    setTeamDurability,
    repairEngine,
    healDriver,
    calculateEffectiveEngine,
    expectedRaceEngineWear,
  }
}
