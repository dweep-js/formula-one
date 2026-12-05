<script setup>
import { computed, ref, watch } from 'vue'
import { TEAM_COLORS, TEAM_TEXT_COLORS, TIRE_LIST } from './data/f1Data.js'
import { buildProjected3DScene } from './data/circuit3d.js'
import { TIRE_THERMAL_WINDOWS } from './physics/f1PhysicsEngine.js'
import { getRegionalBackdrop } from './data/regionalBackdrops.js'
import { useF1Sim } from './composables/useF1Sim.js'

const APP_VERSION = 'v1.2'

const {
  tracks,
  TIRES,
  activeCircuitTires,
  circuit3dModel,
  calendar,
  activeRoundIndex,
  currentCalendarEntry,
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
  cycleSpeed,
  setTeamDurability,
  repairEngine,
  calculateEffectiveEngine,
  expectedRaceEngineWear,
} = useF1Sim()

const ANGLES = ['right', 'front', 'left', 'top']

const CAMERA_MODES = [
  { id: 'broadcast', label: '3D TV', zoomed: false, pitchDeg: 40, yawDeg: -16, camDist: 146, focalLen: 152 },
  { id: 'topdown', label: 'Overhead', zoomed: false, pitchDeg: 86, yawDeg: 0, camDist: 154, focalLen: 162 },
  { id: 'trackside', label: 'Trackside', zoomed: false, pitchDeg: 24, yawDeg: -28, camDist: 138, focalLen: 156 },
  { id: 'heli', label: 'Heli 2.4×', zoomed: true, pitchDeg: 44, yawDeg: -14, camDist: 68, focalLen: 158 },
  { id: 'chase', label: 'Chase 3.6×', zoomed: true, pitchDeg: 26, yawDeg: 0, camDist: 44, focalLen: 164 },
]

const RPM_LEDS = Array.from({ length: 12 }, (_, idx) => ({
  idx,
  color: idx < 4 ? 'green' : idx < 8 ? 'red' : 'blue',
}))

const regionalBg = computed(() => getRegionalBackdrop(currentTrack.value?.folder))

// Tire wear gradient function for visual indicator
function tireWearGradient(wear, tireId) {
  const tire = TIRES[tireId] || TIRES.medium
  const baseColor = tire.color
  if (wear < 30) return `linear-gradient(90deg, ${baseColor} 0%, ${baseColor} 100%)`
  if (wear < 50) return `linear-gradient(90deg, ${baseColor} 0%, #fab387 100%)`
  if (wear < 70) return `linear-gradient(90deg, ${baseColor} 0%, #f9e2af 50%, #f38ba8 100%)`
  // Cliff zone - dramatic red warning
  return `linear-gradient(90deg, #f38ba8 0%, #eba0ac 50%, #f38ba8 100%)`
}

const activeTab = ref('setup') // setup | race | standings
const setupSubTab = ref('team') // team | lineup | calendar
const editTeamId = ref('oracle_red_bull_racing')
const editTarget = ref('car') // car | d1 | d2
const showCalendarImport = ref(false)

const cameraModeId = ref('broadcast')
const activeCameraMode = computed(
  () => CAMERA_MODES.find((c) => c.id === cameraModeId.value) || CAMERA_MODES[0],
)
const mapZoomed = computed(() => activeCameraMode.value.zoomed)
const zoomFollowDriverId = ref(null)
const camCenter = ref({ x: 80, y: 45 })
const teamAngleMap = ref({})
const liveryModalAngle = ref('right')
const inspectModal = ref(null) // { type: 'driver' | 'team' | 'track' | 'tire', ... }
const calendarImportText = ref('')
const calendarImportStatus = ref('')
const newCalendarTrackFolder = ref(tracks[0]?.folder || 'India')

const DRY_TIRES = computed(() =>
  ['soft', 'medium', 'hard'].map((id) => activeCircuitTires.value[id] || TIRES[id]),
)
const WET_TIRES = computed(() =>
  ['intermediate', 'wet'].map((id) => activeCircuitTires.value[id] || TIRES[id]),
)
const CIRCUIT_TIRE_LIST = computed(() => Object.values(activeCircuitTires.value))

const DRIVER_STAT_FIELDS = [
  { key: 'overall', label: 'Overall' },
  { key: 'pace', label: 'Pace' },
  { key: 'qualifying_pace', label: 'Qualifying' },
  { key: 'racecraft', label: 'Racecraft' },
  { key: 'awareness', label: 'Awareness' },
  { key: 'experience', label: 'Experience' },
  { key: 'aggression', label: 'Aggression' },
  { key: 'defense', label: 'Defense' },
  { key: 'late_braking', label: 'Late Braking' },
  { key: 'corner_entry', label: 'Corner Entry' },
  { key: 'tire_mgmt', label: 'Tire Mgmt' },
]

const CAR_STAT_FIELDS = [
  { key: 'aero', label: 'Aero' },
  { key: 'engine', label: 'Engine' },
  { key: 'chassis', label: 'Chassis' },
]

const topThree = computed(() => sortedStandings.value.slice(0, 3))

const editTeam = computed(() => teamStates[editTeamId.value] || Object.values(teamStates)[0])

const editTeamDrivers = computed(() =>
  driverStates.value
    .filter((d) => d.teamId === editTeam.value?.id)
    .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99)),
)

const editSelectedDriver = computed(() => {
  if (editTarget.value === 'd1') return editTeamDrivers.value[0] || null
  if (editTarget.value === 'd2') return editTeamDrivers.value[1] || null
  return null
})

const zoomedTargetCar = computed(() => {
  if (zoomFollowDriverId.value) {
    const picked = trackCarsOverlay.value.find((c) => c.id === zoomFollowDriverId.value)
    if (picked) return picked
  }
  const leaderId = topThree.value[0]?.id
  return (
    trackCarsOverlay.value.find((c) => c.id === leaderId) ||
    trackCarsOverlay.value[0] || {
      x: 80,
      y: 45,
      angle: 0,
      shortName: 'VER',
      number: '1',
      position: 1,
      teamName: '',
      topImage: '',
      frontImage: '',
      color: '#cba6f7',
      speedKmh: 0,
      gear: 1,
      rpm: 4800,
      throttlePct: 0,
      brakePct: 0,
      ersPct: 100,
      ersMode: 'balanced',
      tireTempC: 86,
      drsActive: false,
    }
  )
})

const atSameStartPoint = computed(() => !raceState.running && raceState.elapsedSec === 0)

const visibleMapCars = computed(() => {
  if (atSameStartPoint.value) {
    return trackCarsOverlay.value.slice(-1)
  }
  return trackCarsOverlay.value
})

const cam3dTarget = ref({ x: 0, y: 0, z: 3.5 })
const cam3dYawRad = ref((-16 * Math.PI) / 180)

watch(
  [zoomedTargetCar, mapZoomed, cameraModeId, zoomFollowDriverId],
  ([car, zoomed, modeId, followId]) => {
    const mode = CAMERA_MODES.find((c) => c.id === modeId) || CAMERA_MODES[0]
    const following = zoomed || !!followId
    if (!car || !following) {
      cam3dTarget.value = {
        x: 0,
        y: modeId === 'topdown' ? 0 : -1.5,
        z: modeId === 'trackside' ? 5.2 : 3.6,
      }
      cam3dYawRad.value = (mode.yawDeg * Math.PI) / 180
      return
    }
    const tx = Number.isFinite(car.wx) ? car.wx : 0
    const ty = Number.isFinite(car.wy) ? car.wy : 0
    const tz = Number.isFinite(car.wz) ? car.wz : 3.0
    const alpha = 0.28
    cam3dTarget.value = {
      x: cam3dTarget.value.x + (tx - cam3dTarget.value.x) * alpha,
      y: cam3dTarget.value.y + (ty - cam3dTarget.value.y) * alpha,
      z: cam3dTarget.value.z + (tz - cam3dTarget.value.z) * alpha,
    }
    if (modeId === 'chase' && Number.isFinite(car.tx) && Number.isFinite(car.ty)) {
      const desiredYaw = Math.atan2(car.tx, car.ty)
      let diff = desiredYaw - cam3dYawRad.value
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      cam3dYawRad.value += diff * 0.22
    } else {
      cam3dYawRad.value = (mode.yawDeg * Math.PI) / 180
    }
  },
  { immediate: true },
)

const active3DCamera = computed(() => {
  const mode = activeCameraMode.value
  const following = mapZoomed.value || !!zoomFollowDriverId.value
  const pitchDeg = following && !mode.zoomed ? 42 : mode.pitchDeg
  const camDist = following && !mode.zoomed ? 66 : mode.camDist
  const focalLen = following && !mode.zoomed ? 158 : mode.focalLen
  return {
    targetX: cam3dTarget.value.x,
    targetY: cam3dTarget.value.y,
    targetZ: cam3dTarget.value.z,
    pitchRad: (pitchDeg * Math.PI) / 180,
    yawRad: cam3dYawRad.value,
    camDist,
    focalLen,
  }
})

const scene3d = computed(() =>
  buildProjected3DScene(circuit3dModel.value, active3DCamera.value, visibleMapCars.value, {
    isWet: raceState.trackWetness >= 22,
    atStart: atSameStartPoint.value,
    safetyCar: safetyCarOverlay.value,
  }),
)

const svgViewBox = computed(() => '0 0 160 90')

function isRpmLedActive(ledIdx, rpm) {
  const normalized = Math.max(0, Math.min(1, ((rpm || 4800) - 4200) / 8600))
  return ledIdx < Math.round(normalized * 12)
}

const modalDriver = computed(() => {
  if (!inspectModal.value || !inspectModal.value.driverId) return null
  return driverStates.value.find((d) => d.id === inspectModal.value.driverId) || null
})

const modalTeam = computed(() => {
  if (!inspectModal.value) return null
  const tid = inspectModal.value.teamId || modalDriver.value?.teamId
  return tid ? teamStates[tid] || null : null
})

const modalTire = computed(() => {
  if (!inspectModal.value || inspectModal.value.type !== 'tire') return null
  return activeCircuitTires.value[inspectModal.value.tireId] || TIRES[inspectModal.value.tireId] || TIRES.medium
})

function ordinal(pos) {
  if (pos === 1) return '1st'
  if (pos === 2) return '2nd'
  if (pos === 3) return '3rd'
  return `${pos}th`
}

function getTeamAngle(teamId) {
  return teamAngleMap.value[teamId] || 'right'
}

function cycleTeamAngle(teamId) {
  const cur = getTeamAngle(teamId)
  const next = ANGLES[(ANGLES.indexOf(cur) + 1) % ANGLES.length]
  teamAngleMap.value = { ...teamAngleMap.value, [teamId]: next }
}

function cycleModalAngle() {
  liveryModalAngle.value = ANGLES[(ANGLES.indexOf(liveryModalAngle.value) + 1) % ANGLES.length]
}

function openDriverModal(driverId) {
  inspectModal.value = { type: 'driver', driverId }
}

function openTeamModal(teamId) {
  liveryModalAngle.value = 'right'
  inspectModal.value = { type: 'team', teamId }
}

function openTrackModal() {
  inspectModal.value = { type: 'track' }
}

function openTireModal(tireId, driverId) {
  inspectModal.value = { type: 'tire', tireId, driverId }
}

function openRulesModal() {
  inspectModal.value = { type: 'rules' }
}

function handleWeekendStageClick(stage) {
  if (raceState.running) return
  if (stage === 'SPRINT' || stage === 'GP') {
    setSessionType(stage)
    return
  }
  runWeekendSession(stage)
}

function closeModal() {
  inspectModal.value = null
}

function handleStartRaceClick() {
  closeModal()
  if (activeTab.value === 'setup') {
    confirmCalendar()
    setupGrid()
  }
  activeTab.value = 'race'
  startRace()
}

function prevRound() {
  if (raceState.running || calendar.value.length === 0) return
  const prevIdx = (activeRoundIndex.value - 1 + calendar.value.length) % calendar.value.length
  selectCalendarRound(prevIdx)
}

function handleImportCalendar() {
  const res = importCalendarText(calendarImportText.value)
  calendarImportStatus.value = res.count > 0 ? `Imported ${res.count} rounds.` : 'No valid lines matched.'
}

function setCameraMode(modeId) {
  cameraModeId.value = modeId
}

function spectateDriver(driverId) {
  if (!driverId) return
  zoomFollowDriverId.value = zoomFollowDriverId.value === driverId ? null : driverId
  if (!zoomFollowDriverId.value) {
    cameraModeId.value = 'broadcast'
    return
  }
  if (cameraModeId.value !== 'chase' && cameraModeId.value !== 'heli') {
    cameraModeId.value = 'chase'
  }
}

function toggleMapZoom(carId = null) {
  if (carId) {
    zoomFollowDriverId.value = carId
    cameraModeId.value = cameraModeId.value === 'chase' ? 'chase' : 'heli'
    return
  }
  const order = ['broadcast', 'heli', 'chase', 'topdown', 'trackside']
  const idx = order.indexOf(cameraModeId.value)
  const next = order[(idx + 1) % order.length]
  setCameraMode(next)
}

function getTeamDriversForEditor(teamId) {
  return driverStates.value
    .filter((d) => d.teamId === teamId)
    .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
}

function statusBadgeStyle(status) {
  switch (status) {
    case 'DSQ':
      return { backgroundColor: '#f38ba8', color: '#11111b' }
    case 'INJURED':
      return { backgroundColor: '#fab387', color: '#11111b' }
    case 'DNF':
      return { backgroundColor: '#eba0ac', color: '#11111b' }
    case 'PIT':
      return { backgroundColor: '#f9e2af', color: '#11111b' }
    case 'FINISHED':
      return { backgroundColor: '#a6e3a1', color: '#11111b' }
    default:
      return null
  }
}

function healthColor(val) {
  if (val >= 65) return '#a6e3a1'
  if (val >= 35) return '#f9e2af'
  return '#f38ba8'
}

function roleClass(style) {
  const id = style?.id || 'pace'
  if (id === 'aggressive' || id === 'defensive' || id === 'pace') return id
  return 'pace'
}

function buildTelemetryChart(driverId) {
  const trace = getDriverTelemetryPreview(driverId)
  if (!trace || !trace.points.length) return null
  const pts = trace.points
  const w = 240
  const h = 76
  const padX = 8
  const padY = 8
  const allKmh = pts.flatMap((p) => [p.baseKmh, p.driverKmh])
  const minV = Math.min(...allKmh) - 10
  const maxV = Math.max(...allKmh) + 10
  const spanV = Math.max(1, maxV - minV)

  const toCoords = (key) =>
    pts
      .map((p, idx) => {
        const x = padX + (idx / Math.max(1, pts.length - 1)) * (w - padX * 2)
        const y = padY + (1 - (p[key] - minV) / spanV) * (h - padY * 2)
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')

  return {
    trace,
    basePoints: toCoords('baseKmh'),
    driverPoints: toCoords('driverKmh'),
    strokeColor:
      trace.style.id === 'aggressive'
        ? '#f38ba8'
        : trace.style.id === 'defensive'
          ? '#89dceb'
          : '#cba6f7',
  }
}

const editDriverPreview = computed(() =>
  editSelectedDriver.value ? getDriverTelemetryPreview(editSelectedDriver.value.id) : null,
)

const modalDriverChart = computed(() =>
  modalDriver.value ? buildTelemetryChart(modalDriver.value.id) : null,
)

watch(selectedTrackFolder, () => {
  if (!raceState.running) {
    setupGrid()
  }
})
</script>

<template>
  <div class="app-shell">
    <!-- MOBILE-RESPONSIVE HEADER -->
    <header class="f1-header">
      <div class="f1-header-inner">
        <div class="f1-header-group">
          <button
            type="button"
            class="small border"
            title="Previous Round"
            :disabled="raceState.running"
            @click="prevRound"
          >
            <i class="tiny">chevron_left</i>
          </button>

          <button
            type="button"
            class="small border mono"
            title="Track Info & Speed Trap"
            @click="openTrackModal"
            style="flex: 1; min-width: 0;"
          >
            <i class="tiny" style="color: var(--ctp-red);">location_on</i>
            <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              {{ currentCalendarEntry ? `Round ${String(currentCalendarEntry.round).padStart(2, '0')}` : 'Special' }}
              • {{ currentTrack.name }} ({{ sessionType }})
            </span>
          </button>

          <button
            type="button"
            class="small border"
            title="Next Round"
            :disabled="raceState.running"
            @click="nextRound"
          >
            <i class="tiny">chevron_right</i>
          </button>

          <span class="lap-counter-pill" title="Race Leader Lap Counter">
            LAP {{ raceState.currentLap }} / {{ activeLaps }}
            <span v-if="raceLeader && raceState.currentLap > 0" class="ctp-muted" style="font-weight: 600;">
              • {{ raceLeader.name.split(' ').pop().toUpperCase() }}
            </span>
          </span>
          <span class="mono ctp-muted" style="font-size: 0.78rem;">
            {{ raceState.weatherLabel }}
          </span>
          <span v-if="raceState.postponed" class="safety-car-pill" style="background: #f38ba8; color: #11111b;">
            RACE POSTPONED • EXTREME RAIN
          </span>
          <span v-else-if="raceState.concludedUnderSC" class="safety-car-pill" style="background: #fab387; color: #11111b;">
            CONCLUDED UNDER SAFETY CAR
          </span>
          <span v-else-if="raceState.flagStatus === 'RED'" class="safety-car-pill" style="background: #f38ba8; color: #11111b;">
            RED FLAG • NO OVERTAKING
          </span>
          <span v-else-if="raceState.safetyCar" class="safety-car-pill">
            SAFETY CAR ({{ raceState.safetyCarMake === 'MERC' ? 'MERCEDES-AMG' : 'ASTON MARTIN' }}) • {{ raceState.safetyCarLapsLeft.toFixed(1) }}L • NO PASS
          </span>
          <span v-else-if="raceState.vsc" class="safety-car-pill" style="background: #fab387; color: #11111b;">
            VSC • ~60% PACE • NO OVERTAKING
          </span>
          <span v-else-if="raceState.flagStatus === 'YELLOW'" class="safety-car-pill" style="background: #f9e2af; color: #11111b;">
            YELLOW FLAG • NO OVERTAKING
          </span>
        </div>

        <div class="f1-header-group">
          <button
            v-if="!raceState.running"
            type="button"
            class="small primary"
            @click="handleStartRaceClick"
          >
            <i class="tiny">play_arrow</i>
            <span>{{ raceState.paused ? 'Resume' : 'Start Race' }}</span>
          </button>
          <button v-else type="button" class="small secondary" @click="pauseRace">
            <i class="tiny">pause</i>
            <span>Pause</span>
          </button>

          <button type="button" class="small border" title="Reset Grid" @click="setupGrid">
            <i class="tiny">restart_alt</i>
          </button>

          <button
            type="button"
            class="small border mono"
            title="Click to cycle simulation speed"
            @click="cycleSpeed"
          >
            <i class="tiny" style="color: var(--ctp-red);">speed</i>
            <span>{{ simSpeed }}×</span>
          </button>

          <button
            type="button"
            class="small"
            :class="activeTab === 'setup' ? 'primary' : 'border'"
            @click="activeTab = 'setup'"
          >
            <i class="tiny">tune</i>
            <span>Setup</span>
          </button>
          <button
            type="button"
            class="small"
            :class="activeTab === 'race' ? 'primary' : 'border'"
            @click="activeTab = 'race'"
          >
            <i class="tiny">flag</i>
            <span>Race</span>
          </button>
          <button
            type="button"
            class="small"
            :class="activeTab === 'standings' ? 'primary' : 'border'"
            title="Standings"
            @click="activeTab = 'standings'"
          >
            <i class="tiny">leaderboard</i>
            <span>Standings</span>
          </button>
          <button
            type="button"
            class="small border"
            title="F1 Rules & Weekend Guide"
            @click="openRulesModal"
          >
            <i class="tiny">menu_book</i>
            <span>Rules</span>
          </button>
          <span
            class="mono ctp-muted"
            title="Application Version"
            style="font-size: 0.72rem; padding: 0.16rem 0.45rem; border: 1px solid rgba(255,255,255,0.12); border-radius: 6px; font-weight: 700;"
          >
            {{ APP_VERSION }}
          </span>
        </div>
      </div>
    </header>

    <main class="f1-main">
      <!-- LAUNCH / START SCREEN -->
      <template v-if="activeTab === 'setup'">
        <!-- F1 Weekend Launch Hero -->
        <section class="f1-hero-banner">
          <div>
            <div class="mono" style="font-size: 0.72rem; color: var(--ctp-red); letter-spacing: 0.08em;">
              NEXT SESSION • {{ sessionType }} • {{ currentCalendarEntry ? currentCalendarEntry.date : 'EXHIBITION' }}
            </div>
            <h5 class="f1-display no-margin" style="color: var(--ctp-rosewater); margin-top: 0.15rem !important;">
              {{ currentCalendarEntry ? `Round ${String(currentCalendarEntry.round).padStart(2, '0')} — ` : '' }}{{ currentTrack.name }}
            </h5>
            <div class="ctp-muted mono" style="font-size: 0.78rem; margin-top: 0.2rem;">
              {{ currentTrack.location }}, {{ currentTrack.country }} • {{ activeLaps }} Laps • Rain Risk
              {{ currentCalendarEntry ? `${currentCalendarEntry.rainMin}–${currentCalendarEntry.rainMax}%` : currentTrack.rain.chance }}
            </div>
          </div>

          <div class="f1-header-group">
            <button
              type="button"
              class="small"
              :class="setupSubTab === 'team' ? 'secondary' : 'border'"
              @click="setupSubTab = 'team'"
            >
              Team &amp; Tires
            </button>
            <button
              type="button"
              class="small"
              :class="setupSubTab === 'lineup' ? 'secondary' : 'border'"
              @click="setupSubTab = 'lineup'"
            >
              Edit Ratings &amp; Line-Up
            </button>
            <button
              type="button"
              class="small"
              :class="setupSubTab === 'calendar' ? 'secondary' : 'border'"
              @click="setupSubTab = 'calendar'"
            >
              Calendar ({{ calendar.length }}R)
            </button>
            <button type="button" class="primary" @click="handleStartRaceClick">
              <i class="tiny">play_arrow</i>
              <span>Start Race</span>
            </button>
          </div>
        </section>

        <!-- NORMAL GP vs SPRINT WEEKEND STRUCTURE (SPRINT ONLY ON 10 DESIGNATED ROUNDS) -->
        <section class="weekend-bar">
          <div class="row middle-align" style="gap: 0.45rem;">
            <strong class="f1-display" style="font-size: 0.8rem; color: var(--ctp-rosewater);">
              {{ isSprintWeekend ? 'Sprint Weekend (10-Round Format)' : 'Grand Prix Weekend Format' }}
            </strong>
            <span class="ctp-muted mono" style="font-size: 0.7rem;">
              {{ weekendSchedule.join(' → ') }}
            </span>
          </div>
          <div class="row wrap" style="gap: 0.3rem;">
            <button
              v-for="stage in weekendSchedule"
              :key="stage"
              type="button"
              class="small"
              :class="
                weekendState.stage === stage || sessionType === stage
                  ? 'primary'
                  : weekendState.completed[stage]
                    ? 'secondary'
                    : 'border'
              "
              style="padding: 0 0.5rem;"
              @click="handleWeekendStageClick(stage)"
            >
              {{ stage }}{{ weekendState.completed[stage] ? ' ✓' : '' }}
            </button>
          </div>
        </section>

        <article v-if="weekendState.lastSessionReport" class="ctp-card small-padding">
          <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.35rem;">
            <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.84rem;">
              {{ weekendState.lastSessionReport.stage }} Classification — {{ weekendState.lastSessionReport.trackName }}
            </strong>
            <span class="ctp-muted mono" style="font-size: 0.72rem;">
              {{ weekendState.lastSessionReport.drsAllDrivers ? 'DRS: Open (All Drivers) • ' : '' }}{{ weekendState.lastSessionReport.stage === 'QUALI' || weekendState.lastSessionReport.stage === 'SQ' ? 'Grid Applied' : 'Practice Telemetry Logged' }}
            </span>
          </div>
          <div class="row wrap" style="gap: 0.35rem;">
            <span
              v-for="row in weekendState.lastSessionReport.classification.slice(0, 6)"
              :key="row.driverId"
              class="status-badge mono"
              style="background: var(--ctp-crust); border: 1px solid var(--ctp-surface1); color: var(--ctp-text);"
            >
              P{{ row.pos }} {{ row.name.split(' ').pop() }} ({{ row.lapTime }})
            </span>
          </div>
        </article>

        <!-- SETUP TAB 1: CONSTRUCTOR GRID SELECTOR + FULL-BODY DRIVERS + CIRCULAR TIRES -->
        <template v-if="setupSubTab === 'team' && playerTeam">
          <div class="f1-team-grid">
            <button
              v-for="team in Object.values(teamStates)"
              :key="team.id"
              type="button"
              class="f1-team-chip"
              :class="{ active: playerTeamId === team.id }"
              :style="{ borderTop: `3px solid ${team.color}` }"
              @click="playerTeamId = team.id"
            >
              <span>{{ team.name.replace(/ F1 Team| Formula One Team/gi, '') }}</span>
              <span class="mono ctp-muted" style="font-size: 0.72rem;">{{ team.car.avg }}</span>
            </button>
          </div>

          <div class="f1-setup-split">
            <article class="ctp-card small-padding">
              <div class="f1-display" :style="{ color: playerTeam.color, fontWeight: 700, fontSize: '0.98rem' }">
                {{ playerTeam.name }}
              </div>
              <div
                class="car-livery-stage small-margin clickable-img"
                style="margin-inline: 0 !important;"
                title="Click image to rotate car angle"
                @click="cycleTeamAngle(playerTeam.id)"
              >
                <img
                  :src="playerTeam.liveries[getTeamAngle(playerTeam.id)] || playerTeam.liveries.right"
                  :alt="playerTeam.name"
                />
              </div>

              <div class="slider-field">
                <div class="slider-field-head">
                  <span>PU Durability</span>
                  <strong class="mono">{{ playerTeam.durability }}% (~{{ expectedRaceEngineWear(playerTeam.durability) }}% wear)</strong>
                </div>
                <input
                  type="range"
                  class="f1-slider"
                  min="0"
                  max="100"
                  step="5"
                  :value="playerTeam.durability"
                  :style="{ '--pct': `${playerTeam.durability}%` }"
                  @input="setTeamDurability(playerTeam.id, $event.target.value)"
                />
              </div>
            </article>

            <article class="ctp-card small-padding">
              <div class="f1-drivers-pair">
                <div v-for="d in playerDrivers" :key="d.id" class="f1-driver-card">
                  <img :src="d.image" :alt="d.name" class="driver-fullbody-md" />
                  <div style="flex: 1; min-width: 0;">
                    <div class="ctp-muted mono" style="font-size: 0.7rem;">Driver {{ d.seat }}</div>
                    <div style="font-weight: 700; font-size: 0.92rem; margin-bottom: 0.15rem;">{{ d.name }}</div>
                    <div class="mono" style="font-size: 0.75rem; color: var(--ctp-rosewater); margin-bottom: 0.25rem;">
                      OVR {{ d.ratings.overall }}
                    </div>
                    <div style="margin-bottom: 0.45rem;">
                      <span
                        class="role-badge"
                        :class="roleClass(d.style)"
                        :title="d.style?.summary"
                      >
                        {{ d.style?.label || 'Pace' }} • {{ d.style?.tier || 'Mid' }}
                      </span>
                    </div>

                    <div class="ctp-muted" style="font-size: 0.7rem; margin-bottom: 0.25rem;">Normal Tire</div>
                    <div class="row wrap" style="gap: 0.35rem; margin-bottom: 0.25rem;">
                      <button
                        v-for="tire in DRY_TIRES"
                        :key="tire.id"
                        type="button"
                        class="tire-wheel-btn"
                        :class="{ active: d.normalTire === tire.id }"
                        :title="`${tire.name}: ${tire.dryGrip}× Dry • ${tire.wearPerLap}%/L (~${tire.expectedLaps}L)`"
                        @click="setDriverStrategyTires(d.id, { normalTire: tire.id })"
                      >
                        <img :src="tire.image" :alt="tire.name" />
                      </button>
                    </div>
                    <div class="mono ctp-muted" style="font-size: 0.66rem; margin-bottom: 0.45rem;">
                      <strong :style="{ color: activeCircuitTires[d.normalTire]?.color }">{{ activeCircuitTires[d.normalTire]?.name }}</strong>:
                      {{ activeCircuitTires[d.normalTire]?.dryGrip }}× grip • {{ activeCircuitTires[d.normalTire]?.wearPerLap }}%/L (~{{ activeCircuitTires[d.normalTire]?.expectedLaps }}L) •
                      {{ TIRE_THERMAL_WINDOWS[d.normalTire]?.optMin }}–{{ TIRE_THERMAL_WINDOWS[d.normalTire]?.optMax }}°C
                    </div>

                    <div class="ctp-muted" style="font-size: 0.7rem; margin-bottom: 0.25rem;">Rain Tire</div>
                    <div class="row wrap" style="gap: 0.35rem; margin-bottom: 0.25rem;">
                      <button
                        v-for="tire in WET_TIRES"
                        :key="tire.id"
                        type="button"
                        class="tire-wheel-btn"
                        :class="{ active: d.wetTire === tire.id }"
                        :title="`${tire.name}: ${tire.wetGrip}× Wet • ${tire.wearPerLap}%/L wear`"
                        @click="setDriverStrategyTires(d.id, { wetTire: tire.id })"
                      >
                        <img :src="tire.image" :alt="tire.name" />
                      </button>
                    </div>
                    <div class="mono ctp-muted" style="font-size: 0.66rem;">
                      <strong :style="{ color: TIRES[d.wetTire]?.color }">{{ TIRES[d.wetTire]?.name }}</strong>:
                      {{ TIRES[d.wetTire]?.wetGrip }}× wet • {{ TIRES[d.wetTire]?.wearPerLap }}%/L •
                      {{ TIRE_THERMAL_WINDOWS[d.wetTire]?.optMin }}–{{ TIRE_THERMAL_WINDOWS[d.wetTire]?.optMax }}°C
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <article class="ctp-card small-padding">
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.4rem;">
              <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.82rem;">
                Pirelli Compound Specifications — {{ currentTrack.country }}
              </strong>
              <span class="ctp-muted mono" style="font-size: 0.7rem;">Grip • Wear/Lap • Stint Life • Optimal Temp</span>
            </div>
            <div class="row wrap" style="gap: 0.5rem;">
              <div
                v-for="t in CIRCUIT_TIRE_LIST"
                :key="`spec-${t.id}`"
                class="ctp-crust"
                style="flex: 1; min-width: 170px; padding: 0.45rem 0.6rem; display: flex; align-items: center; gap: 0.5rem;"
              >
                <img :src="t.image" :alt="t.name" style="width: 28px; height: 28px; object-fit: contain;" />
                <div style="min-width: 0;">
                  <div style="font-weight: 700; font-size: 0.78rem;" :style="{ color: t.color }">
                    {{ t.name }} ({{ t.condition }})
                  </div>
                  <div class="mono ctp-muted" style="font-size: 0.68rem;">
                    Dry {{ t.dryGrip }}× • Wet {{ t.wetGrip }}× • {{ t.wearPerLap }}%/L (~{{ t.expectedLaps }}L)
                  </div>
                  <div class="mono ctp-muted" style="font-size: 0.66rem;">
                    Window: {{ TIRE_THERMAL_WINDOWS[t.id]?.optMin }}–{{ TIRE_THERMAL_WINDOWS[t.id]?.optMax }}°C
                  </div>
                </div>
              </div>
            </div>
          </article>
        </template>

        <!-- SETUP TAB 2: FIRST PICK TEAM -> PICK CAR OR DRIVER -> CLEAN SLIDERS -->
        <template v-else-if="setupSubTab === 'lineup'">
          <div class="row wrap middle-align" style="justify-content: space-between; gap: 0.5rem;">
            <div class="row wrap" style="gap: 0.3rem;">
              <button
                v-for="team in Object.values(teamStates)"
                :key="team.id"
                type="button"
                class="small"
                :class="editTeamId === team.id ? 'primary' : 'border'"
                style="padding: 0 0.55rem;"
                @click="editTeamId = team.id"
              >
                {{ team.name.replace(/ F1 Team| Formula One Team/gi, '') }}
              </button>
            </div>
            <button type="button" class="small border" @click="resetLineupAndStats">Reset Defaults</button>
          </div>

          <article v-if="editTeam" class="ctp-card">
            <div class="row wrap" style="gap: 0.4rem; margin-bottom: 0.9rem;">
              <button
                type="button"
                class="small"
                :class="editTarget === 'car' ? 'secondary' : 'border'"
                @click="editTarget = 'car'"
              >
                Car Specs
              </button>
              <button
                v-for="(d, idx) in editTeamDrivers"
                :key="d.id"
                type="button"
                class="small"
                :class="editTarget === (idx === 0 ? 'd1' : 'd2') ? 'secondary' : 'border'"
                @click="editTarget = idx === 0 ? 'd1' : 'd2'"
              >
                D{{ d.seat }}: {{ d.name }}
              </button>
            </div>

            <div v-if="editTarget === 'car'" class="f1-setup-split" style="align-items: center;">
              <div
                class="car-livery-stage clickable-img"
                title="Click image to rotate car angle"
                @click="cycleTeamAngle(editTeam.id)"
              >
                <img :src="editTeam.liveries[getTeamAngle(editTeam.id)] || editTeam.liveries.right" :alt="editTeam.name" />
              </div>
              <div>
                <div v-for="cf in CAR_STAT_FIELDS" :key="cf.key" class="slider-field">
                  <div class="slider-field-head">
                    <span>{{ cf.label }}</span>
                    <strong class="mono">{{ editTeam.car[cf.key] }}</strong>
                  </div>
                  <input
                    type="range"
                    class="f1-slider"
                    min="1"
                    max="100"
                    :value="editTeam.car[cf.key]"
                    :style="{ '--pct': `${editTeam.car[cf.key]}%` }"
                    @input="updateCarStat(editTeam.id, cf.key, $event.target.value)"
                  />
                </div>
              </div>
            </div>

            <div v-else-if="editSelectedDriver" class="f1-setup-split" style="align-items: flex-start;">
              <div style="text-align: center;">
                <img :src="editSelectedDriver.image" :alt="editSelectedDriver.name" class="driver-fullbody-lg" />
                <div style="margin-top: 0.5rem;">
                  <span class="role-badge" :class="roleClass(editSelectedDriver.style)">
                    {{ editSelectedDriver.style?.label || 'Pace' }} • {{ editSelectedDriver.style?.tier || 'Mid' }}
                  </span>
                </div>
                <div class="ctp-muted" style="font-size: 0.7rem; margin-top: 0.3rem; line-height: 1.3;">
                  {{ editSelectedDriver.style?.summary }}
                </div>
                <div v-if="editDriverPreview" class="mono ctp-muted" style="font-size: 0.7rem; margin-top: 0.4rem;">
                  Entry {{ editDriverPreview.entryKmh }} • Apex {{ editDriverPreview.apexKmh }} • Exit {{ editDriverPreview.exitKmh }} km/h
                </div>
              </div>
              <div>
                <div class="f1-sliders-2col" style="margin-bottom: 0.75rem;">
                  <div>
                    <label class="ctp-muted" style="font-size: 0.72rem; display: block;">Assign Seat Driver</label>
                    <select
                      :value="editSelectedDriver.id"
                      aria-label="Assign Driver to Seat"
                      style="width: 100%; background: var(--ctp-crust); color: var(--ctp-text); border: 1px solid var(--ctp-surface1); padding: 0.35rem 0.5rem;"
                      @change="swapDriverSeat($event.target.value, editTeam.id, editSelectedDriver.seat)"
                    >
                      <option v-for="cand in driverStates" :key="cand.id" :value="cand.id">
                        {{ cand.name }} ({{ cand.team }})
                      </option>
                    </select>
                  </div>
                  <div class="row" style="gap: 0.4rem;">
                    <div style="flex: 1;">
                      <label class="ctp-muted" style="font-size: 0.72rem; display: block;">Name</label>
                      <input
                        type="text"
                        :value="editSelectedDriver.name"
                        aria-label="Driver Name"
                        style="width: 100%; background: var(--ctp-crust); color: var(--ctp-text); border: 1px solid var(--ctp-surface1); padding: 0.35rem 0.5rem;"
                        @change="updateDriverProfile(editSelectedDriver.id, { name: $event.target.value })"
                      />
                    </div>
                    <div style="width: 60px;">
                      <label class="ctp-muted" style="font-size: 0.72rem; display: block;">#</label>
                      <input
                        type="number"
                        min="1"
                        max="99"
                        :value="editSelectedDriver.number ?? ''"
                        aria-label="Driver Number"
                        style="width: 100%; background: var(--ctp-crust); color: var(--ctp-text); border: 1px solid var(--ctp-surface1); padding: 0.35rem 0.5rem;"
                        @change="updateDriverProfile(editSelectedDriver.id, { number: $event.target.value })"
                      />
                    </div>
                  </div>
                </div>

                <div style="margin-bottom: 0.75rem;">
                  <label class="ctp-muted" style="font-size: 0.72rem; display: block;">Driving Style Role</label>
                  <select
                    :value="editSelectedDriver.styleOverride || 'auto'"
                    aria-label="Driver Style Role"
                    style="width: 100%; background: var(--ctp-crust); color: var(--ctp-text); border: 1px solid var(--ctp-surface1); padding: 0.35rem 0.5rem;"
                    @change="setDriverStyleOverride(editSelectedDriver.id, $event.target.value)"
                  >
                    <option value="auto">Auto (From Stats: {{ editSelectedDriver.style?.label }})</option>
                    <option value="aggressive">Aggressive (Late Braking / High Attack)</option>
                    <option value="defensive">Defensive / Smooth (Apex &amp; Tire Save)</option>
                    <option value="pace">Pace (Optimal Qualifying / Exit Flow)</option>
                  </select>
                </div>

                <div class="f1-sliders-2col">
                  <div v-for="sf in DRIVER_STAT_FIELDS" :key="sf.key" class="slider-field">
                    <div class="slider-field-head">
                      <span>{{ sf.label }}</span>
                      <strong class="mono">{{ editSelectedDriver.ratings[sf.key] }}</strong>
                    </div>
                    <input
                      type="range"
                      class="f1-slider"
                      min="1"
                      max="100"
                      :value="editSelectedDriver.ratings[sf.key]"
                      :style="{ '--pct': `${editSelectedDriver.ratings[sf.key]}%` }"
                      @input="updateDriverStat(editSelectedDriver.id, sf.key, $event.target.value)"
                    />
                  </div>
                </div>
              </div>
            </div>
          </article>
        </template>

        <!-- SETUP TAB 3: COMPACT 2027 CALENDAR -->
        <article v-else class="ctp-card">
          <div class="row wrap middle-align" style="justify-content: space-between; gap: 0.5rem; margin-bottom: 0.65rem;">
            <strong class="f1-display" style="color: var(--ctp-rosewater);">2027 FIA Calendar</strong>
            <div class="row wrap" style="gap: 0.35rem;">
              <button type="button" class="small border" @click="showCalendarImport = !showCalendarImport">
                Paste Schedule
              </button>
              <button type="button" class="small border" @click="resetCalendar2027">Reset 2027</button>
            </div>
          </div>

          <div v-if="showCalendarImport" class="small-margin" style="margin-inline: 0 !important;">
            <div class="field textarea border small" style="margin: 0 0 0.4rem;">
              <textarea
                v-model="calendarImportText"
                rows="3"
                placeholder="S 01 MARCH 12-14 ROUND 1 SAKHIR BAHRAIN"
              />
            </div>
            <div class="row middle-align" style="gap: 0.5rem;">
              <button type="button" class="small secondary" @click="handleImportCalendar">Apply Schedule</button>
              <span v-if="calendarImportStatus" class="mono" style="font-size: 0.76rem; color: var(--ctp-green);">
                {{ calendarImportStatus }}
              </span>
            </div>
          </div>

          <div class="row wrap middle-align" style="gap: 0.4rem; margin-bottom: 0.6rem;">
            <div class="field border small" style="min-width: 170px; margin: 0;">
              <select v-model="newCalendarTrackFolder" aria-label="Circuit to Add">
                <option v-for="t in tracks" :key="t.folder" :value="t.folder">{{ t.name }}</option>
              </select>
            </div>
            <button type="button" class="small border" @click="addCalendarRound(newCalendarTrackFolder)">+ Add</button>
          </div>

          <div style="overflow-x: auto; max-height: 360px;">
            <table class="border no-space" style="font-size: 0.78rem;">
              <thead>
                <tr>
                  <th>Rnd</th>
                  <th>Dates</th>
                  <th>Circuit</th>
                  <th>S</th>
                  <th>Laps</th>
                  <th>Rain</th>
                  <th>Move</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(item, idx) in calendar"
                  :key="item.id"
                  :style="idx === activeRoundIndex ? { backgroundColor: 'rgba(243, 139, 168, 0.12)' } : {}"
                >
                  <td class="mono">{{ String(item.round).padStart(2, '0') }}</td>
                  <td>
                    <input
                      type="text"
                      :value="item.date"
                      style="width: 120px; background: var(--ctp-crust); color: var(--ctp-text); border: 1px solid var(--ctp-surface1); padding: 0.2rem;"
                      @change="updateCalendarRound(idx, { date: $event.target.value })"
                    />
                  </td>
                  <td>{{ item.name }}<span v-if="item.homologationPending" style="color: var(--ctp-peach);">*</span></td>
                  <td>
                    <input type="checkbox" :checked="item.sprint" @change="updateCalendarRound(idx, { sprint: $event.target.checked })" />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="5"
                      max="120"
                      :value="item.laps"
                      style="width: 50px; background: var(--ctp-crust); color: var(--ctp-text); border: 1px solid var(--ctp-surface1); padding: 0.2rem;"
                      @change="updateCalendarRound(idx, { laps: $event.target.value })"
                    />
                  </td>
                  <td class="mono">{{ item.rainMin }}–{{ item.rainMax }}%</td>
                  <td>
                    <div class="row" style="gap: 0.2rem;">
                      <button type="button" class="small border" style="padding: 0 0.35rem;" :disabled="idx === 0" @click="moveCalendarRound(idx, -1)">↑</button>
                      <button type="button" class="small border" style="padding: 0 0.35rem;" :disabled="idx === calendar.length - 1" @click="moveCalendarRound(idx, 1)">↓</button>
                      <button type="button" class="small primary" style="padding: 0 0.45rem;" @click="selectCalendarRound(idx); activeTab = 'race'">Select</button>
                      <button type="button" class="small border" style="padding: 0 0.35rem; color: var(--ctp-red);" :disabled="calendar.length <= 1" @click="removeCalendarRound(idx)">✕</button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </template>

      <!-- RESPONSIVE RACE BROADCAST VIEW -->
      <template v-else-if="activeTab === 'race'">
        <!-- 1st, 2nd, 3rd FULL-BODY PODIUM STRIP -->
        <div class="f1-podium-grid">
          <div v-for="(d, idx) in topThree" :key="d.id" class="podium-pill" style="justify-content: space-between;">
            <div class="row middle-align" style="gap: 0.5rem; min-width: 0;">
              <strong
                class="f1-display"
                :style="{
                  color: idx === 0 ? '#f9e2af' : idx === 1 ? '#f5e0dc' : '#fab387',
                  fontSize: '0.92rem',
                }"
              >
                {{ ordinal(d.position) }}
              </strong>
              <img
                :src="d.image"
                :alt="d.name"
                class="driver-fullbody-sm clickable-img"
                @click="openDriverModal(d.id)"
              />
              <div style="min-width: 0; max-width: 100px;">
                <div style="font-weight: 700; font-size: 0.84rem; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  {{ d.name }}
                </div>
                <div class="ctp-muted mono" style="font-size: 0.7rem;">
                  {{ d.position === 1 ? 'LEADER' : `+${d.gapSec.toFixed(1)}s` }}
                </div>
                <div class="role-subline" :class="roleClass(d.style)">
                  <span>{{ d.style?.label || 'Pace' }}</span>
                </div>
              </div>
            </div>
            <img
              :src="TIRES[d.tire]?.image"
              :alt="TIRES[d.tire]?.name"
              class="tire-icon-sm clickable-img"
              @click="openTireModal(d.tire, d.id)"
            />
          </div>
        </div>

        <!-- PLAYER PIT WALL LIVE VEHICLE TELEMETRY & ERS STRATEGY -->
        <div v-if="playerDrivers.length > 0" class="f1-pitwall-grid">
          <div
            v-for="pd in playerDrivers"
            :key="`pw-${pd.id}`"
            class="pitwall-card"
            :style="{ borderLeftColor: pd.teamColor }"
          >
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.35rem;">
              <div class="row middle-align" style="gap: 0.4rem;">
                <strong style="font-size: 0.82rem;">{{ pd.name }}</strong>
                <span class="mono ctp-muted" style="font-size: 0.72rem;">P{{ pd.position }}</span>
                <span v-if="pd.drsActive" class="status-badge" style="background: #a6e3a1; color: #11111b;">DRS</span>
                <span v-if="pd.frontWingDamage" class="status-badge" style="background: #fab387; color: #11111b;">WING DMG</span>
              </div>
              <div class="mono" style="font-size: 0.76rem; color: var(--ctp-rosewater);">
                <strong>{{ Math.round(pd.speedKmh) }} km/h</strong>
                <span class="ctp-muted"> • G{{ pd.telemetry?.gear || 1 }} • {{ pd.telemetry?.rpm || 4800 }} RPM</span>
              </div>
            </div>

            <div class="row middle-align" style="gap: 0.6rem; margin-bottom: 0.35rem; font-size: 0.68rem;">
              <div style="flex: 1;">
                <div class="row" style="justify-content: space-between;">
                  <span class="ctp-muted">THR {{ pd.telemetry?.throttlePct || 0 }}%</span>
                  <span style="color: #f38ba8;">BRK {{ pd.telemetry?.brakePct || 0 }}%</span>
                </div>
                <div class="tele-bar-track" style="display: flex;">
                  <div :style="{ width: `${pd.telemetry?.throttlePct || 0}%`, background: '#a6e3a1', height: '100%' }" />
                  <div :style="{ width: `${pd.telemetry?.brakePct || 0}%`, background: '#f38ba8', height: '100%' }" />
                </div>
              </div>
              <div style="flex: 1;">
                <div class="row" style="justify-content: space-between;">
                  <span class="ctp-muted">ERS {{ pd.telemetry?.ersPct ?? 100 }}%</span>
                  <span class="mono">{{ pd.telemetry?.tireTempC ?? 86 }}°C • {{ pd.telemetry?.fuelKg ?? 104 }}kg</span>
                </div>
                <div class="tele-bar-track">
                  <div :style="{ width: `${pd.telemetry?.ersPct ?? 100}%`, background: '#89b4fa', height: '100%' }" />
                </div>
              </div>
            </div>

            <div class="row middle-align" style="justify-content: space-between; gap: 0.35rem;">
              <span class="mono ctp-muted" style="font-size: 0.66rem;">
                Lat {{ pd.telemetry?.latG ?? 0 }}G • Long {{ pd.telemetry?.longG ?? 0 }}G • DF {{ pd.telemetry?.downforceN ?? 0 }}N
              </span>
              <div class="row" style="gap: 0.22rem;">
                <button
                  type="button"
                  class="small"
                  :class="autoPitStrategy ? 'secondary' : 'border'"
                  style="padding: 0 0.38rem; font-size: 0.64rem; min-height: 22px;"
                  title="Toggle automatic pit wall tire & wing stops"
                  @click="toggleAutoPitStrategy"
                >
                  {{ autoPitStrategy ? 'AUTO PIT' : 'MANUAL PIT' }}
                </button>
                <button
                  type="button"
                  class="small"
                  :class="!pd.manualErsOverride ? 'secondary' : 'border'"
                  style="padding: 0 0.38rem; font-size: 0.64rem; min-height: 22px;"
                  title="Automatic ERS switching (click after manual override to resume auto)"
                  @click="setDriverErsMode(pd.id, 'auto')"
                >
                  AUTO ERS
                </button>
                <button
                  v-for="mode in Object.values(ERS_MODES)"
                  :key="mode.id"
                  type="button"
                  class="small"
                  :class="pd.ersMode === mode.id ? 'primary' : 'border'"
                  style="padding: 0 0.38rem; font-size: 0.64rem; min-height: 22px;"
                  @click="setDriverErsMode(pd.id, mode.id)"
                >
                  {{ mode.label }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 3D CIRCUIT MAP + 22 GRID ORDER -->
        <div class="f1-race-split">
          <div
            class="track-stage"
            :class="[`cam-${cameraModeId}`, { wet: raceState.trackWetness >= 22, zoomed: mapZoomed }]"
            title="Click track map to cycle 3D camera angle"
            @click="toggleMapZoom()"
          >
            <div class="regional-banner regional-badge mono">
              <div class="regional-banner-left">
                <span class="regional-badge-dot" :style="{ backgroundColor: '#f38ba8' }"></span>
                <strong>{{ currentTrack?.name?.toUpperCase() }}</strong>
                <span class="regional-badge-sub">• {{ currentTrack?.location }}, {{ currentTrack?.country }}</span>
              </div>
              <div class="regional-banner-right">
                <span class="regional-elev-pill">
                  3D ELV {{ regionalBg.elevMin }}–{{ regionalBg.elevMax }}m (Δ{{ regionalBg.elevDelta }}m)
                </span>
                <span
                  class="cockpit-drs-pill"
                  :class="{ active: raceState.trackWetness < 22 }"
                >
                  {{ raceState.trackWetness >= 22 ? `WET ${Math.round(raceState.trackWetness)}%` : 'DRY TRACK' }}
                </span>
              </div>
            </div>

            <div
              v-if="zoomFollowDriverId"
              class="spectate-telemetry mono"
            >
              <strong :style="{ color: zoomedTargetCar.color }">{{ zoomedTargetCar.shortName }}</strong>
              <span>P{{ zoomedTargetCar.position }}</span>
              <span>{{ Math.round(zoomedTargetCar.speedKmh || 0) }} KM/H</span>
              <span>G{{ zoomedTargetCar.gear || 1 }}</span>
              <span>THR {{ zoomedTargetCar.throttlePct || 0 }}%</span>
              <span>BRK {{ zoomedTargetCar.brakePct || 0 }}%</span>
              <span :class="{ 'drs-on': zoomedTargetCar.drsActive }">{{ zoomedTargetCar.drsActive ? 'DRS' : 'DRS -' }}</span>
            </div>

            <svg
              class="track-overlay-3d"
              :viewBox="svgViewBox"
              preserveAspectRatio="xMidYMid meet"
            >
              <defs>
                <filter id="carShadow" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow dx="0.25" dy="0.55" stdDeviation="0.35" flood-color="#000000" flood-opacity="0.85" />
                </filter>
              </defs>

              <!-- Pure black background + 3D perspective telemetry grid on z = 0 -->
              <rect x="0" y="0" width="160" height="90" fill="#06070c" />
              <g class="black-grid-3d">
                <line
                  v-for="gl in scene3d.gridLines"
                  :key="gl.key"
                  :x1="gl.x1"
                  :y1="gl.y1"
                  :x2="gl.x2"
                  :y2="gl.y2"
                  :stroke="gl.major ? '#1e2436' : '#12151f'"
                  :stroke-width="gl.major ? '0.28' : '0.18'"
                />
              </g>

              <!-- Track footprint shadow on the black grid floor (z = 0) -->
              <path
                v-if="scene3d.groundShadowD"
                :d="scene3d.groundShadowD"
                fill="none"
                stroke="#020306"
                stroke-opacity="0.88"
                stroke-width="4.4"
                stroke-linejoin="round"
                stroke-linecap="round"
              />

              <!-- Pit lane bypass ribbon -->
              <polyline
                v-if="scene3d.pitPointsStr"
                :points="scene3d.pitPointsStr"
                fill="none"
                stroke="#585b70"
                stroke-width="0.9"
                stroke-dasharray="1.2 0.8"
              />

              <!-- Depth-sorted 3D geometry: viaduct pillars, side walls, kerbs, asphalt, DRS, gantry, and cars -->
              <template v-for="item in scene3d.items" :key="item.key">
                <line
                  v-if="item.kind === 'pillar'"
                  :x1="item.x1"
                  :y1="item.y1"
                  :x2="item.x2"
                  :y2="item.y2"
                  stroke="#32374d"
                  stroke-opacity="0.72"
                  :stroke-width="item.w"
                  stroke-linecap="round"
                />
                <g v-else-if="item.kind === 'segment'">
                  <polygon :points="item.wallLPoints" :fill="item.wallLFill" :stroke="item.wallLFill" stroke-width="0.2" stroke-linejoin="round" />
                  <polygon :points="item.wallRPoints" :fill="item.wallRFill" :stroke="item.wallRFill" stroke-width="0.2" stroke-linejoin="round" />
                  <polygon :points="item.kerbPoints" fill="#2c3144" stroke="#2c3144" stroke-width="0.28" stroke-linejoin="round" />
                  <polygon :points="item.roadPoints" :fill="item.roadFill" :stroke="item.roadFill" stroke-width="0.34" stroke-linejoin="round" />
                  <line
                    v-if="item.apexKerb"
                    :x1="item.apexKerb.x1"
                    :y1="item.apexKerb.y1"
                    :x2="item.apexKerb.x2"
                    :y2="item.apexKerb.y2"
                    :stroke="item.apexKerb.color"
                    :stroke-width="item.apexKerb.w"
                    stroke-linecap="round"
                  />
                  <line
                    v-if="item.centerLine"
                    :x1="item.centerLine.x1"
                    :y1="item.centerLine.y1"
                    :x2="item.centerLine.x2"
                    :y2="item.centerLine.y2"
                    :stroke="item.centerLine.stroke"
                    :stroke-width="item.centerLine.w"
                    :stroke-opacity="item.centerLine.opacity"
                    stroke-linecap="round"
                  />
                </g>
                <line
                  v-else-if="item.kind === 'line'"
                  :x1="item.x1"
                  :y1="item.y1"
                  :x2="item.x2"
                  :y2="item.y2"
                  :stroke="item.stroke"
                  :stroke-width="item.strokeWidth"
                  :stroke-opacity="item.opacity"
                  stroke-linecap="round"
                />
                <g v-else-if="item.kind === 'gantry'">
                  <line :x1="item.lx1" :y1="item.ly1" :x2="item.lx2" :y2="item.ly2" stroke="#9399b2" stroke-width="0.35" />
                  <line :x1="item.rx1" :y1="item.ry1" :x2="item.rx2" :y2="item.ry2" stroke="#9399b2" stroke-width="0.35" />
                  <g :transform="`translate(${item.cx}, ${item.cy}) rotate(${item.angleDeg}) scale(${item.scale})`">
                    <rect x="-4.4" y="-0.95" width="8.8" height="1.9" rx="0.3" fill="#13141f" stroke="#f38ba8" stroke-width="0.26" />
                    <text x="0" y="0.46" fill="#f5e0dc" font-size="1.32" font-weight="800" font-family="'Chakra Petch', ui-monospace, monospace" text-anchor="middle">
                      {{ item.label }}
                    </text>
                  </g>
                </g>
                <g
                  v-else-if="item.kind === 'safetyCar'"
                >
                  <ellipse
                    :cx="item.shadowSx.toFixed(2)"
                    :cy="item.shadowSy.toFixed(2)"
                    :rx="(2.8 * item.scale).toFixed(2)"
                    :ry="(1.3 * item.scale).toFixed(2)"
                    fill="#000000"
                    fill-opacity="0.65"
                  />
                  <g
                    :transform="`translate(${item.sx.toFixed(2)}, ${item.sy.toFixed(2)}) scale(${item.scale.toFixed(3)})`"
                    filter="url(#carShadow)"
                  >
                    <!-- GT Road Car body (wider coupe chassis, NOT an F1 car) -->
                    <rect
                      x="-2.9"
                      y="-1.42"
                      width="5.8"
                      height="2.84"
                      rx="0.72"
                      :fill="item.safetyCar.color"
                      stroke="#11111b"
                      stroke-width="0.34"
                    />
                    <!-- Road car cabin / windshield -->
                    <rect
                      x="-1.1"
                      y="-1.05"
                      width="2.6"
                      height="2.1"
                      rx="0.45"
                      fill="#1e1e2e"
                      fill-opacity="0.78"
                    />
                    <!-- Roof lightbar (amber/green) -->
                    <rect
                      x="-0.4"
                      y="-0.85"
                      width="0.75"
                      height="1.7"
                      rx="0.2"
                      :fill="item.safetyCar.accent"
                    />
                    <text
                      x="0.1"
                      y="0.52"
                      fill="#ffffff"
                      font-size="1.28"
                      font-weight="800"
                      font-family="'Chakra Petch', ui-monospace, monospace"
                      text-anchor="middle"
                    >
                      {{ item.safetyCar.shortLabel }}
                    </text>
                  </g>
                </g>
                <g
                  v-else-if="item.kind === 'car'"
                  :opacity="item.car.status === 'DNF' || item.car.status === 'DSQ' ? 0.35 : 1"
                  @click.stop="toggleMapZoom(item.car.id)"
                >
                  <ellipse
                    :cx="item.shadowSx.toFixed(2)"
                    :cy="item.shadowSy.toFixed(2)"
                    :rx="(2.4 * item.scale).toFixed(2)"
                    :ry="(1.05 * item.scale).toFixed(2)"
                    fill="#000000"
                    fill-opacity="0.55"
                  />
                  <g
                    :transform="`translate(${item.sx.toFixed(2)}, ${item.sy.toFixed(2)}) scale(${item.scale.toFixed(3)})`"
                    filter="url(#carShadow)"
                  >
                    <rect
                      v-if="item.car.injured && item.car.status !== 'DSQ'"
                      x="-3.1"
                      y="-1.55"
                      width="6.2"
                      height="3.1"
                      rx="0.55"
                      fill="none"
                      stroke="#fab387"
                      stroke-width="0.38"
                      stroke-dasharray="0.9 0.5"
                    />
                    <rect
                      x="-2.6"
                      y="-1.18"
                      width="5.2"
                      height="2.36"
                      rx="0.4"
                      :fill="item.car.status === 'DNF' || item.car.status === 'DSQ' ? '#45475a' : item.car.color"
                      stroke="#11111b"
                      stroke-width="0.32"
                    />
                    <rect
                      v-if="item.car.seat === 2"
                      x="-2.6"
                      y="-1.18"
                      width="0.78"
                      height="2.36"
                      rx="0.18"
                      :fill="item.car.accent"
                    />
                    <text
                      x="0.15"
                      y="0.58"
                      :fill="item.car.status === 'DNF' || item.car.status === 'DSQ' ? '#cdd6f4' : item.car.textColor"
                      font-size="1.62"
                      font-weight="800"
                      font-family="'Chakra Petch', ui-monospace, monospace"
                      text-anchor="middle"
                    >
                      {{ item.car.shortName }}
                    </text>
                  </g>
                  <text
                    v-if="item.atStart"
                    :x="(item.sx + 3.4 * item.scale).toFixed(2)"
                    :y="(item.sy + 0.6).toFixed(2)"
                    fill="#f5e0dc"
                    font-size="1.8"
                    font-weight="700"
                  >
                    22 GRID
                  </text>
                </g>
              </template>

              <!-- 3D High & Low Elevation Pins -->
              <g v-if="scene3d.highPin">
                <circle :cx="scene3d.highPin.x" :cy="scene3d.highPin.y" r="0.95" fill="#f38ba8" stroke="#11111b" stroke-width="0.28" />
                <text
                  :x="scene3d.highPin.x"
                  :y="scene3d.highPin.y - 1.8"
                  fill="#f38ba8"
                  font-size="1.5"
                  font-weight="800"
                  text-anchor="middle"
                  paint-order="stroke"
                  stroke="#06070c"
                  stroke-width="0.5"
                >
                  ▲ {{ scene3d.highPin.elevM }}m
                </text>
              </g>
              <g v-if="scene3d.lowPin">
                <circle :cx="scene3d.lowPin.x" :cy="scene3d.lowPin.y" r="0.88" fill="#89b4fa" stroke="#11111b" stroke-width="0.28" />
                <text
                  :x="scene3d.lowPin.x"
                  :y="scene3d.lowPin.y + 2.8"
                  fill="#89b4fa"
                  font-size="1.5"
                  font-weight="800"
                  text-anchor="middle"
                  paint-order="stroke"
                  stroke="#06070c"
                  stroke-width="0.5"
                >
                  ▼ {{ scene3d.lowPin.elevM }}m
                </text>
              </g>
            </svg>

            <div class="track-hud-bar mono">
              <div class="row wrap" style="gap: 0.35rem; align-items: center;">
                <button
                  type="button"
                  class="small border cam-cycle-btn"
                  style="padding: 0 0.45rem; font-size: 0.68rem; min-height: 22px;"
                  title="Click to cycle 3D camera angle"
                  @click.stop="toggleMapZoom()"
                >
                  <i class="tiny" style="color: var(--ctp-red);">{{ mapZoomed ? 'zoom_out' : 'videocam' }}</i>
                  <span>{{ mapZoomed ? `${activeCameraMode.label} (${zoomedTargetCar.shortName})` : activeCameraMode.label }}</span>
                </button>
                <span v-if="raceState.postponed" class="safety-car-pill" style="background: #f38ba8; color: #11111b;">
                  POSTPONED (RAIN)
                </span>
                <span v-else-if="raceState.concludedUnderSC" class="safety-car-pill" style="background: #fab387; color: #11111b;">
                  FINISHED UNDER SC
                </span>
                <span v-else-if="raceState.flagStatus === 'RED'" class="safety-car-pill" style="background: #f38ba8; color: #11111b;">
                  RED FLAG (NO PASS)
                </span>
                <span v-else-if="raceState.safetyCar" class="safety-car-pill">
                  SC: {{ raceState.safetyCarBrand.toUpperCase() }} ({{ raceState.safetyCarPhase === 'PIT_EXIT' ? 'PIT EXIT' : '10-CAR TRAIN' }})
                </span>
                <span v-else-if="raceState.vsc" class="safety-car-pill" style="background: #fab387; color: #11111b;">
                  VSC (~60% PACE • NO PASS)
                </span>
                <span v-else-if="raceState.flagStatus === 'YELLOW'" class="safety-car-pill" style="background: #f9e2af; color: #11111b;">
                  YELLOW FLAG (NO PASS)
                </span>
              </div>
              <div class="row wrap" style="gap: 0.22rem; align-items: center;">
                <button type="button" class="small border" style="padding: 0 0.45rem; min-height: 22px;" @click.stop="openTrackModal">
                  <i class="tiny">info</i> Track
                </button>
              </div>
            </div>
          </div>

          <div class="timing-aside">
            <div class="row middle-align" style="justify-content: space-between; padding: 0.1rem 0.3rem 0.35rem;">
              <strong class="f1-display" style="font-size: 0.84rem; color: var(--ctp-rosewater);">22 Grid Order</strong>
              <span class="ctp-muted" style="font-size: 0.7rem;">Click driver to spectate</span>
            </div>

            <div
              v-for="d in sortedStandings"
              :key="d.id"
              class="timing-item spectate-row"
              :class="{ spectating: zoomFollowDriverId === d.id }"
              :style="d.teamId === playerTeamId ? { backgroundColor: 'rgba(243, 139, 168, 0.1)' } : {}"
              :title="`Spectate ${d.name} from every camera angle`"
              @click="spectateDriver(d.id)"
            >
              <div class="row middle-align" style="gap: 0.38rem; min-width: 0;">
                <span class="mono ctp-muted" style="width: 26px; font-size: 0.74rem; font-weight: 700;">
                  {{ ordinal(d.position) }}
                </span>
                <span
                  class="team-tla-badge"
                  :class="{ seat2: d.seat === 2 }"
                  :style="{
                    backgroundColor: TEAM_COLORS[d.teamId] || '#585b70',
                    color: TEAM_TEXT_COLORS[d.teamId] || '#ffffff',
                    opacity: d.status === 'DNF' || d.status === 'DSQ' ? 0.35 : 1,
                  }"
                  :title="`${d.team} (Click for Car Info)`"
                  @click.stop="openTeamModal(d.teamId)"
                >
                  {{ d.name.split(/\s+/).pop().slice(0, 3).toUpperCase() }}
                </span>
                <div style="display: flex; flex-direction: column; min-width: 0; max-width: 122px;">
                  <span
                    style="font-size: 0.8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0;"
                  >
                    {{ d.name }}
                  </span>
                  <span class="role-subline" :class="roleClass(d.style)">
                    <span>{{ d.style?.label || 'Pace' }}</span>
                    <span v-if="d.speedKmh > 0" class="ctp-muted">• {{ Math.round(d.speedKmh) }} km/h</span>
                  </span>
                </div>
              </div>

              <div class="row middle-align" style="gap: 0.3rem; flex-shrink: 0;">
                <span
                  v-if="d.frontWingDamage && d.status !== 'DNF' && d.status !== 'DSQ'"
                  class="status-badge"
                  style="background: #fab387; color: #11111b;"
                  title="Front wing damaged — pit to replace nose cone"
                >
                  WING
                </span>
                <span
                  v-if="d.penaltySec > 0 && d.status !== 'DSQ'"
                  class="status-badge"
                  style="background: #f9e2af; color: #11111b;"
                  title="Stewards time penalty"
                >
                  +{{ d.penaltySec }}s
                </span>
                <span v-if="statusBadgeStyle(d.status)" class="status-badge" :style="statusBadgeStyle(d.status)">
                  {{ d.status }}
                </span>
                <span v-else class="mono ctp-muted" style="font-size: 0.72rem;">
                  {{ d.position === 1 ? 'P1' : `+${d.gapSec.toFixed(1)}s` }}
                </span>

                <!-- Tire wear indicator bar - PROMINENT with cliff warning -->
                <div
                  class="tire-wear-indicator"
                  style="position: relative; width: 56px; height: 12px; margin-right: 0.35rem;"
                  :title="`${d.tire.toUpperCase()} • ${Math.round(d.tireWear)}% wear ${d.tireWear > 70 ? '⚠ CLIFF' : ''}`"
                >
                  <div
                    class="tire-wear-bg"
                    style="width: 100%; height: 100%; background: var(--ctp-surface1); border-radius: 4px; overflow: hidden; border: 1px solid var(--ctp-surface2); box-shadow: inset 0 1px 2px rgba(0,0,0,0.3);"
                  >
                    <div
                      class="tire-wear-fill"
                      :style="{
                        width: `${Math.min(100, d.tireWear)}%`,
                        height: '100%',
                        background: tireWearGradient(d.tireWear, d.tire),
                        borderRadius: '3px',
                        transition: 'width 0.3s ease-out',
                      }"
                    />
                  </div>
                  <!-- Cliff warning pulse -->
                  <div
                    v-if="d.tireWear > 70"
                    style="position: absolute; top: -2px; left: -2px; right: -2px; bottom: -2px; border-radius: 5px; border: 1.5px solid #f38ba8; animation: tireCliffPulse 0.8s ease-in-out infinite; pointer-events: none;"
                  />
                  <span class="tire-age-badge" style="position: absolute; right: -26px; top: -2px; font-size: 0.62rem; color: var(--ctp-subtext1); font-family: 'Chakra Petch', monospace; white-space: nowrap;">
                    L{{ Math.floor(d.progress) || 1 }}
                  </span>
                </div>

                <img
                  :src="TIRES[d.tire]?.image"
                  :alt="d.tire"
                  class="tire-icon-sm clickable-img"
                  style="width: 17px; height: 17px;"
                  @click="openTireModal(d.tire, d.id)"
                />
              </div>
            </div>
          </div>
        </div>

        <!-- BROADCAST COMMENTARY (CROFTY & GUESTS) + RACE CONTROL LOG -->
        <div class="f1-logs-split">
          <article class="ctp-card small-padding">
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.35rem;">
              <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.88rem;">
                <i class="tiny" style="color: var(--ctp-red);">mic</i> Live Commentary (Crofty &amp; Guests)
              </strong>
              <div class="row middle-align" style="gap: 0.35rem;">
                <span class="lap-counter-pill" style="font-size: 0.68rem;">
                  LEADER LAP {{ raceState.currentLap }}/{{ activeLaps }}
                </span>
              </div>
            </div>

            <div class="race-log-box">
              <div v-if="commentaryFeed.length === 0" class="ctp-muted">
                CROFTY &amp; ANT IN THE BOX — PRESS START RACE FOR LIGHTS OUT.
              </div>
              <div v-for="item in commentaryFeed" :key="item.id" class="log-row">
                <span class="ctp-muted" style="font-size: 0.72rem; flex-shrink: 0;">L{{ String(item.lap).padStart(2, '0') }}</span>
                <strong
                  style="font-size: 0.74rem; min-width: 58px; flex-shrink: 0;"
                  :style="{ color: item.speaker?.color || '#f38ba8' }"
                >
                  [{{ item.speaker?.tag || 'Crofty' }}]
                </strong>
                <span style="font-weight: 600;">{{ item.text }}</span>
              </div>
            </div>
          </article>

          <article class="ctp-card small-padding">
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.35rem;">
              <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.88rem;">
                <i class="tiny" style="color: var(--ctp-red);">terminal</i> Race Control Log
              </strong>
              <span class="ctp-muted mono" style="font-size: 0.74rem;">
                {{ currentTrack.name }} • {{ raceState.weatherLabel }}
              </span>
            </div>

            <div class="race-log-box">
              <div v-if="raceLog.length === 0" class="ctp-muted">
                READY — PRESS START RACE.
              </div>
              <div v-for="entry in raceLog" :key="entry.id" class="log-row">
                <span class="ctp-muted" style="font-size: 0.72rem; flex-shrink: 0;">[{{ entry.time }}]</span>
                <strong style="font-size: 0.74rem; flex-shrink: 0; color: var(--ctp-rosewater);">L{{ String(entry.lap).padStart(2, '0') }}</strong>
                <strong
                  style="font-size: 0.74rem; min-width: 72px; flex-shrink: 0;"
                  :style="{
                    color:
                      entry.category === 'DSQ' || entry.category === 'DNF' || entry.category === 'INJURY'
                        ? '#f38ba8'
                        : entry.category === 'RAIN'
                          ? '#89b4fa'
                          : entry.category === 'FINISH'
                            ? '#a6e3a1'
                            : 'var(--ctp-peach)',
                  }"
                >
                  {{ entry.code || entry.category }}
                </strong>
                <span style="font-weight: 600;">{{ entry.message }}</span>
              </div>
            </div>
          </article>
        </div>
      </template>

      <!-- RESPONSIVE STANDINGS & GARAGE -->
      <template v-else>
        <div class="f1-standings-split">
          <article class="ctp-card">
            <h6 class="f1-display no-margin" style="margin-bottom: 0.6rem; color: var(--ctp-rosewater);">
              Constructors Championship
            </h6>
            <table class="border no-space" style="font-size: 0.82rem;">
              <thead>
                <tr>
                  <th>Pos</th>
                  <th>Team</th>
                  <th>Avg</th>
                  <th>PU</th>
                  <th>Pts</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(t, idx) in constructorStandings" :key="t.id">
                  <td class="mono">{{ idx + 1 }}</td>
                  <td :style="{ color: t.color, fontWeight: 700, cursor: 'pointer' }" @click="openTeamModal(t.id)">
                    {{ t.name }}
                  </td>
                  <td class="mono">{{ t.car.avg }}</td>
                  <td class="mono" :style="{ color: healthColor(t.engineHealth) }">{{ t.engineHealth.toFixed(1) }}%</td>
                  <td class="mono" style="font-weight: 700;">{{ t.points }}</td>
                </tr>
              </tbody>
            </table>
          </article>

          <article class="ctp-card">
            <h6 class="f1-display no-margin" style="margin-bottom: 0.6rem; color: var(--ctp-rosewater);">
              Drivers Championship
            </h6>
            <div style="max-height: 360px; overflow-y: auto;">
              <table class="border no-space" style="font-size: 0.82rem;">
                <thead>
                  <tr>
                    <th>Pos</th>
                    <th>Driver</th>
                    <th>OVR</th>
                    <th>Status</th>
                    <th>Pts</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(d, idx) in seasonDriverStandings" :key="d.id">
                    <td class="mono">{{ idx + 1 }}</td>
                    <td style="cursor: pointer;" @click="openDriverModal(d.id)">
                      {{ d.name }} <span class="ctp-muted">({{ d.team }})</span>
                    </td>
                    <td class="mono">{{ d.ratings.overall }}</td>
                    <td>
                      <span v-if="d.injured" class="status-badge" style="background: #f38ba8; color: #11111b;">INJURED</span>
                      <span v-else class="status-badge" style="background: #a6e3a1; color: #11111b;">FIT</span>
                    </td>
                    <td class="mono" style="font-weight: 700;">{{ d.seasonPoints }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>
        </div>

        <!-- OFFICIAL FIA GRAND PRIX & SPRINT POINTS TABLES -->
        <article class="ctp-card small-padding">
          <div class="row wrap middle-align" style="justify-content: space-between; gap: 0.5rem;">
            <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.86rem;">
              Official Championship Points System
            </strong>
            <span class="ctp-muted mono" style="font-size: 0.72rem;">
              GP (P11–22: 0 pts) • Sprint (P9–22: 0 pts)
            </span>
          </div>
          <div class="f1-standings-split" style="margin-top: 0.45rem;">
            <div class="ctp-crust" style="padding: 0.45rem 0.6rem;">
              <div style="font-weight: 700; font-size: 0.76rem; color: var(--ctp-red); margin-bottom: 0.25rem;">
                Grand Prix (Sunday Race)
              </div>
              <div class="row wrap mono" style="gap: 0.35rem; font-size: 0.72rem;">
                <span v-for="(pts, idx) in GP_POINTS_TABLE" :key="`gp-pt-${idx}`">
                  P{{ idx + 1 }}: <strong>{{ pts }}</strong>
                </span>
              </div>
            </div>
            <div class="ctp-crust" style="padding: 0.45rem 0.6rem;">
              <div style="font-weight: 700; font-size: 0.76rem; color: var(--ctp-peach); margin-bottom: 0.25rem;">
                Sprint (Saturday Race — 10 Sprint Rounds)
              </div>
              <div class="row wrap mono" style="gap: 0.35rem; font-size: 0.72rem;">
                <span v-for="(pts, idx) in SPRINT_POINTS_TABLE" :key="`sp-pt-${idx}`">
                  P{{ idx + 1 }}: <strong>{{ pts }}</strong>
                </span>
              </div>
            </div>
          </div>
        </article>

        <div class="f1-standings-split">
          <article v-for="t in constructorStandings" :key="t.id" class="ctp-card">
            <div class="row middle-align" style="justify-content: space-between;">
              <h6 class="f1-display no-margin" :style="{ color: t.color }">{{ t.name }}</h6>
              <span class="ctp-muted" style="font-size: 0.72rem;">Click car to rotate</span>
            </div>

            <div
              class="car-livery-stage small-margin clickable-img"
              style="margin-inline: 0 !important;"
              title="Click car to cycle angle"
              @click="cycleTeamAngle(t.id)"
            >
              <img :src="t.liveries[getTeamAngle(t.id)] || t.liveries.right" :alt="t.name" />
            </div>

            <div class="f1-drivers-pair" style="height: auto;">
              <div v-for="d in getTeamDriversForEditor(t.id)" :key="d.id" class="f1-driver-card">
                <img :src="d.image" :alt="d.name" class="driver-fullbody-md clickable-img" @click="openDriverModal(d.id)" />
                <div>
                  <div style="font-weight: 700;">{{ d.name }}</div>
                  <div class="mono" style="color: var(--ctp-red); font-size: 0.78rem; margin-bottom: 0.2rem;">OVR {{ d.ratings.overall }}</div>
                  <span class="role-badge" :class="roleClass(d.style)">
                    {{ d.style?.label || 'Pace' }}
                  </span>
                </div>
              </div>
            </div>
          </article>
        </div>
      </template>
    </main>

    <footer
      class="mono ctp-muted"
      style="text-align: center; font-size: 0.72rem; padding: 0.55rem 1rem 0.9rem; opacity: 0.85;"
    >
      2027 Formula 1 Strategy &amp; Telemetry Simulator • Build {{ APP_VERSION }}
    </footer>

    <!-- READ-ONLY VERTICAL-STACK INSPECTION MODALS -->
    <div v-if="inspectModal" class="ctp-modal-backdrop" @click.self="closeModal">
      <dialog open class="ctp-dialog" @keydown.esc="closeModal">
      <!-- READ-ONLY FULL-BODY DRIVER TELEMETRY (UP-TO-DOWN STATS LIST) -->
      <div v-if="inspectModal.type === 'driver' && modalDriver">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.6rem;">
          <div>
            <h6 class="f1-display no-margin">{{ modalDriver.name }}</h6>
            <div
              class="ctp-muted"
              style="font-size: 0.8rem; cursor: pointer;"
              @click="openTeamModal(modalDriver.teamId)"
            >
              D{{ modalDriver.seat }} • <span :style="{ color: modalDriver.teamColor, fontWeight: 700 }">{{ modalDriver.team }}</span>
            </div>
          </div>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>

        <div class="modal-driver-layout">
          <img :src="modalDriver.image" :alt="modalDriver.name" class="driver-fullbody-lg" />

          <div class="stat-stack">
            <div class="stat-row">
              <span class="ctp-muted">Role / Style</span>
              <span class="role-badge" :class="roleClass(modalDriver.style)">
                {{ modalDriver.style?.label || 'Pace' }} • {{ modalDriver.style?.tier || 'Mid' }}
              </span>
            </div>
            <div class="stat-row">
              <span class="ctp-muted">Position</span>
              <strong class="mono">{{ ordinal(modalDriver.position) }}</strong>
            </div>
            <div class="stat-row">
              <span class="ctp-muted">Status</span>
              <strong class="mono" :style="{ color: modalDriver.injured ? 'var(--ctp-red)' : 'var(--ctp-text)' }">
                {{ modalDriver.status }}
              </strong>
            </div>
            <div v-if="modalDriver.telemetry" class="stat-row">
              <span class="ctp-muted">Corner Speeds</span>
              <strong class="mono" style="font-size: 0.76rem;">
                E {{ modalDriver.telemetry.entryKmh }} / A {{ modalDriver.telemetry.apexKmh }} / X {{ modalDriver.telemetry.exitKmh }} km/h
              </strong>
            </div>
            <div v-if="modalDriver.telemetry" class="stat-row">
              <span class="ctp-muted">Powertrain / ERS</span>
              <strong class="mono" style="font-size: 0.76rem;">
                G{{ modalDriver.telemetry.gear || 1 }} • {{ modalDriver.telemetry.rpm || 4800 }} RPM • ERS {{ modalDriver.telemetry.ersPct ?? 100 }}%
              </strong>
            </div>
            <div v-if="modalDriver.telemetry" class="stat-row">
              <span class="ctp-muted">Thermals / Mass</span>
              <strong class="mono" style="font-size: 0.76rem;">
                {{ modalDriver.telemetry.tireTempC ?? 86 }}°C • {{ modalDriver.telemetry.fuelKg ?? 104 }}kg • {{ modalDriver.telemetry.latG ?? 0 }}G
              </strong>
            </div>
            <div v-if="modalDriver.injured" class="stat-row">
              <span class="ctp-muted">Injury</span>
              <strong style="color: var(--ctp-red); font-size: 0.78rem;">{{ modalDriver.injuryNote }}</strong>
            </div>
            <div v-for="sf in DRIVER_STAT_FIELDS" :key="sf.key" class="stat-row">
              <span class="ctp-muted">{{ sf.label }}</span>
              <strong class="mono">{{ modalDriver.ratings[sf.key] }}</strong>
            </div>
          </div>
        </div>

        <div v-if="modalDriverChart" class="telemetry-chart-box">
          <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.25rem;">
            <span class="ctp-muted mono" style="font-size: 0.7rem;">
              {{ currentTrack.name }} Corner Telemetry Trace (Entry → Apex → Exit)
            </span>
            <span class="mono" style="font-size: 0.68rem; color: var(--ctp-rosewater);">
              Top {{ modalDriverChart.trace.topKmh }} • Apex {{ modalDriverChart.trace.apexKmh }} km/h
            </span>
          </div>
          <svg viewBox="0 0 240 76" width="100%" height="76" style="display: block;">
            <polyline
              :points="modalDriverChart.basePoints"
              fill="none"
              stroke="#585b70"
              stroke-width="1.4"
              stroke-dasharray="3 2"
            />
            <polyline
              :points="modalDriverChart.driverPoints"
              fill="none"
              :stroke="modalDriverChart.strokeColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <div class="ctp-muted" style="font-size: 0.68rem; margin-top: 0.2rem;">
            {{ modalDriver.style?.summary }}
          </div>
        </div>
      </div>

      <!-- READ-ONLY TEAM CAR MODAL (CLICK CAR IMAGE TO ROTATE + VERTICAL STATS LIST) -->
      <div v-else-if="inspectModal.type === 'team' && modalTeam">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.5rem;">
          <div>
            <h6 class="f1-display no-margin" :style="{ color: modalTeam.color }">{{ modalTeam.name }}</h6>
            <span class="ctp-muted" style="font-size: 0.72rem;">Click car image to change angle ({{ liveryModalAngle }})</span>
          </div>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>

        <div
          class="car-livery-stage small-margin clickable-img"
          style="margin-inline: 0 !important;"
          title="Click car image to change view"
          @click="cycleModalAngle"
        >
          <img :src="modalTeam.liveries[liveryModalAngle] || modalTeam.liveries.right" :alt="modalTeam.name" />
        </div>

        <div class="stat-stack">
          <div v-for="cf in CAR_STAT_FIELDS" :key="cf.key" class="stat-row">
            <span class="ctp-muted">{{ cf.label }}</span>
            <strong class="mono">{{ modalTeam.car[cf.key] }}</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Power Unit Health</span>
            <strong class="mono">{{ modalTeam.engineHealth.toFixed(1) }}%</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Durability</span>
            <strong class="mono">{{ modalTeam.durability }}% (~{{ expectedRaceEngineWear(modalTeam.durability) }}% wear)</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Effective Engine</span>
            <strong class="mono">{{ calculateEffectiveEngine(modalTeam.car.engine, modalTeam.durability, modalTeam.engineHealth) }}</strong>
          </div>
        </div>

        <div class="row tiny-margin" style="justify-content: flex-end; margin-inline: 0 !important;">
          <button
            type="button"
            class="small border"
            :disabled="raceState.running || modalTeam.engineHealth >= 99.9"
            @click="repairEngine(modalTeam.id)"
          >
            Repair PU
          </button>
        </div>
      </div>

      <!-- CIRCUIT FEATURES MODAL (VERTICAL STACK) -->
      <div v-else-if="inspectModal.type === 'track'">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.5rem;">
          <div>
            <h6 class="f1-display no-margin">{{ currentTrack.name }}</h6>
            <div class="ctp-muted" style="font-size: 0.78rem;">{{ currentTrack.location }}, {{ currentTrack.country }}</div>
          </div>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>

        <div class="stat-stack">
          <div v-if="currentCalendarEntry" class="stat-row">
            <span class="ctp-muted">Dates</span>
            <strong class="mono">{{ currentCalendarEntry.date }}</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Session</span>
            <strong class="mono">{{ activeLaps }} Laps ({{ sessionType }})</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Layout</span>
            <strong class="mono">{{ currentTrack.turns }} Turns ({{ currentTrack.direction }})</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Rain Chance</span>
            <strong class="mono">{{ currentCalendarEntry ? `${currentCalendarEntry.rainMin}-${currentCalendarEntry.rainMax}%` : currentTrack.rain.chance }}</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted" style="color: var(--ctp-red);">Speed Trap (ST)</span>
            <strong class="mono">{{ currentTrack.speedTrap }}</strong>
          </div>
          <div v-for="z in currentTrack.zones" :key="z.zone" class="stat-row">
            <span class="ctp-muted" style="color: var(--ctp-green);">DRS Zone {{ z.zone }}</span>
            <strong class="mono">{{ z.activation }}</strong>
          </div>
          <div v-for="dt in DRY_TIRES" :key="`tr-tire-${dt.id}`" class="stat-row">
            <span class="ctp-muted" :style="{ color: dt.color }">{{ dt.name }} Degradation</span>
            <strong class="mono">{{ dt.wearPerLap }}%/L (~{{ dt.expectedLaps }} laps)</strong>
          </div>
        </div>

        <div class="row wrap tiny-margin" style="justify-content: space-between; gap: 0.4rem; margin-inline: 0 !important;">
          <button
            v-if="currentCalendarEntry?.sprint"
            type="button"
            class="small secondary"
            :disabled="raceState.running"
            @click="setSessionType(sessionType === 'SPRINT' ? 'GP' : 'SPRINT')"
          >
            {{ sessionType === 'SPRINT' ? 'Switch to Grand Prix' : 'Switch to Sprint' }}
          </button>
          <button type="button" class="small border" @click="closeModal(); activeTab = 'setup'; setupSubTab = 'calendar'">
            Calendar Setup
          </button>
        </div>
      </div>

      <!-- TIRE COMPOUND MODAL (VERTICAL STACK) -->
      <div v-else-if="inspectModal.type === 'tire' && modalTire">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.5rem;">
          <div class="row middle-align" style="gap: 0.55rem;">
            <img :src="modalTire.image" :alt="modalTire.name" style="width: 40px; height: 40px; object-fit: contain;" />
            <h6 class="f1-display no-margin" :style="{ color: modalTire.color }">Pirelli {{ modalTire.name }}</h6>
          </div>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>

        <div class="stat-stack">
          <div class="stat-row">
            <span class="ctp-muted">Condition</span>
            <strong class="mono">{{ modalTire.condition }}</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Dry Grip</span>
            <strong class="mono">{{ modalTire.dryGrip }}×</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Wet Grip</span>
            <strong class="mono">{{ modalTire.wetGrip }}×</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Wear / Lap ({{ currentTrack.country }})</span>
            <strong class="mono">{{ modalTire.wearPerLap }}% (~{{ modalTire.expectedLaps }} laps)</strong>
          </div>
          <div class="stat-row">
            <span class="ctp-muted">Optimal Temp Window</span>
            <strong class="mono">
              {{ TIRE_THERMAL_WINDOWS[modalTire.id]?.optMin }}–{{ TIRE_THERMAL_WINDOWS[modalTire.id]?.optMax }}°C
            </strong>
          </div>
          <div v-if="modalDriver" class="stat-row">
            <span class="ctp-muted">Driver Tire Status</span>
            <strong class="mono">
              {{ Math.round(modalDriver.tireWear) }}% wear • {{ Math.round(modalDriver.tireTempC ?? 86) }}°C
            </strong>
          </div>
        </div>

        <div v-if="modalDriver" class="small-margin" style="margin-inline: 0 !important;">
          <div class="ctp-muted" style="font-size: 0.76rem; margin-bottom: 0.35rem;">
            Switch tire for <strong>{{ modalDriver.name }}</strong>{{ modalDriver.frontWingDamage ? ' (Also replaces damaged Front Wing)' : '' }}:
          </div>
          <div class="row wrap" style="gap: 0.45rem;">
            <button
              v-for="tire in CIRCUIT_TIRE_LIST"
              :key="tire.id"
              type="button"
              class="tire-wheel-btn"
              :class="{ active: modalDriver.tire === tire.id }"
              :title="tire.name"
              @click="setDriverTire(modalDriver.id, tire.id, raceState.running); inspectModal.tireId = tire.id"
            >
              <img :src="tire.image" :alt="tire.name" />
            </button>
          </div>
        </div>
      </div>

      <!-- F1 RULES & WEEKEND EXPLAINED MODAL -->
      <div v-else-if="inspectModal.type === 'rules'">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 0.6rem;">
          <h6 class="f1-display no-margin" style="color: var(--ctp-rosewater);">F1 Explained — Rules &amp; Weekend Format</h6>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>
        <div class="stat-stack" style="gap: 0.55rem;">
          <div
            v-for="rule in F1_RULES_EXPLAINED"
            :key="rule.title"
            class="ctp-crust"
            style="padding: 0.55rem 0.65rem;"
          >
            <div style="font-weight: 700; font-size: 0.82rem; color: var(--ctp-red); margin-bottom: 0.2rem;">
              {{ rule.title }}
            </div>
            <div class="ctp-muted" style="font-size: 0.76rem; line-height: 1.4;">
              {{ rule.body }}
            </div>
          </div>
        </div>
      </div>
    </dialog>
    </div>
  </div>
</template>
