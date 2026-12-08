<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { TEAM_COLORS, TEAM_TEXT_COLORS, TEAM_DISPLAY_COLORS, TEAM_LOGOS } from './data/f1Data.js'
import { buildProjected3DScene } from './data/circuit3d.js'
import { TIRE_THERMAL_WINDOWS } from './physics/f1PhysicsEngine.js'
import { getRegionalBackdrop } from './data/regionalBackdrops.js'
import { useF1Sim } from './composables/useF1Sim.js'
import GameSelect from './components/GameSelect.vue'

const APP_VERSION = 'v1.3.1'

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
  MAX_SEASON_ENGINES,
  EXTRA_ENGINE_GRID_PENALTY,
  cycleSpeed,
  setTeamDurability,
  repairEngine,
  calculateEffectiveEngine,
  expectedRaceEngineWear,
  formatLapTime,
  formatSectorTime,
} = useF1Sim()

const ANGLES = ['right', 'front', 'left', 'top']

const CAMERA_MODES = [
  { id: 'broadcast', label: '3D TV', zoomed: false, pitchDeg: 40, yawDeg: -16, camDist: 146, focalLen: 152, mobileCamDist: 58, mobileFocalLen: 265 },
  { id: 'topdown', label: 'Overhead', zoomed: false, pitchDeg: 86, yawDeg: 0, camDist: 154, focalLen: 162, mobileCamDist: 68, mobileFocalLen: 265 },
  { id: 'trackside', label: 'Trackside', zoomed: false, pitchDeg: 24, yawDeg: -28, camDist: 138, focalLen: 156, mobileCamDist: 54, mobileFocalLen: 270 },
  { id: 'heli', label: 'Heli 2.4×', zoomed: true, pitchDeg: 44, yawDeg: -14, camDist: 68, focalLen: 158, mobileCamDist: 46, mobileFocalLen: 280 },
  { id: 'chase', label: 'Chase 3.6×', zoomed: true, pitchDeg: 26, yawDeg: 0, camDist: 44, focalLen: 164, mobileCamDist: 38, mobileFocalLen: 305 },
]

const regionalBg = computed(() => getRegionalBackdrop(currentTrack.value?.folder))

// Tire wear gradient function for visual indicator
function tireWearGradient(wear, tireId) {
  const tire = TIRES[tireId] || TIRES.medium
  const baseColor = tire.color
  if (wear < 30) return `linear-gradient(90deg, ${baseColor} 0%, ${baseColor} 100%)`
  if (wear < 50) return `linear-gradient(90deg, ${baseColor} 0%, #f2a33c 100%)`
  if (wear < 70) return `linear-gradient(90deg, ${baseColor} 0%, #d9a441 50%, #e05252 100%)`
  // Cliff zone - dramatic red warning
  return `linear-gradient(90deg, #e05252 0%, #c46a6a 50%, #e05252 100%)`
}

const SECTOR_COLOR_LABELS = {
  purple: 'PURPLE (Session Fastest)',
  green: 'GREEN (Personal Best)',
  yellow: 'YELLOW (Slower than PB)',
  grey: 'GREY (No Time Set)',
}

function driverSectorTooltip(d) {
  const sectors = d?.sectors || [null, null, null]
  const colors = d?.sectorColors || ['grey', 'grey', 'grey']
  const parts = [0, 1, 2].map((i) => {
    const val = formatSectorTime(sectors[i])
    const lbl = SECTOR_COLOR_LABELS[colors[i]] || 'GREY'
    return `S${i + 1}: ${val}s [${lbl}]`
  })
  const flTag = d?.hasFastestLap ? ' • Fastest lap' : ''
  const bestLapStr = d?.bestLapSec ? ` • Best Lap: ${formatLapTime(d.bestLapSec)}` : ''
  return `${parts.join(' | ')}${bestLapStr}${flTag}`
}

function shortLastName(name) {
  return String(name || '')
    .split(/\s+/)
    .pop()
    .slice(0, 3)
    .toUpperCase()
}

const zoomedDriverState = computed(() =>
  driverStates.value.find((d) => d.id === zoomedTargetCar.value?.id) || null,
)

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
const teamAngleMap = ref({})
const liveryModalAngle = ref('right')
const inspectModal = ref(null) // { type: 'driver' | 'team' | 'track' | 'tire', ... }
const calendarImportText = ref('')
const calendarImportStatus = ref('')
const newCalendarTrackFolder = ref(tracks[0]?.folder || 'India')

const editingStatKey = ref(null)
const editingStatVal = ref('')
const isTrackFullscreen = ref(false)
const trackFullscreenShell = ref(null)
const isMobileViewport = ref(typeof window !== 'undefined' ? window.innerWidth <= 896 : false)

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const calPickerRoundIdx = ref(0)
const calPickerYear = ref(2027)
const calPickerMonth = ref(2) // 0-indexed (2 = March)
const calPickerMode = ref('weekend') // 'weekend' (3-day Fri-Sun) | 'range'
const calPickerStart = ref('2027-03-12')
const calPickerEnd = ref('2027-03-14')
const calPickerAwaitingEnd = ref(false)

function toIsoDate(year, monthIdx, day) {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function addDaysIso(iso, deltaDays) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays))
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`
}

function parseWeekendDateRange(dateStr) {
  const isoMatches = String(dateStr || '').match(/\d{4}-\d{2}-\d{2}/g)
  if (isoMatches && isoMatches.length >= 2) {
    return { start: isoMatches[0], end: isoMatches[1] }
  }
  if (isoMatches && isoMatches.length === 1) {
    return { start: isoMatches[0], end: addDaysIso(isoMatches[0], 2) }
  }
  return { start: '2027-03-12', end: '2027-03-14' }
}

function openCalendarDateModal(idx) {
  const item = calendar.value[idx]
  if (!item) return
  const { start, end } = parseWeekendDateRange(item.date)
  const [y, m] = start.split('-').map(Number)
  calPickerRoundIdx.value = idx
  calPickerStart.value = start
  calPickerEnd.value = end
  calPickerYear.value = Number.isFinite(y) ? y : 2027
  calPickerMonth.value = Number.isFinite(m) ? Math.max(0, Math.min(11, m - 1)) : 2
  calPickerAwaitingEnd.value = false
  inspectModal.value = { type: 'calendarDate', roundIdx: idx }
}

function shiftCalendarMonth(delta) {
  let m = calPickerMonth.value + delta
  let y = calPickerYear.value
  while (m < 0) {
    m += 12
    y -= 1
  }
  while (m > 11) {
    m -= 12
    y += 1
  }
  calPickerMonth.value = m
  calPickerYear.value = y
}

function commitCalendarDateRange(start, end) {
  const ordered = start <= end ? [start, end] : [end, start]
  calPickerStart.value = ordered[0]
  calPickerEnd.value = ordered[1]
  updateCalendarRound(calPickerRoundIdx.value, {
    date: `${ordered[0]} to ${ordered[1]}`,
  })
}

function handleCalendarDayClick(iso) {
  if (calPickerMode.value === 'weekend') {
    calPickerAwaitingEnd.value = false
    commitCalendarDateRange(iso, addDaysIso(iso, 2))
    return
  }
  if (!calPickerAwaitingEnd.value) {
    calPickerStart.value = iso
    calPickerEnd.value = iso
    calPickerAwaitingEnd.value = true
  } else {
    calPickerAwaitingEnd.value = false
    commitCalendarDateRange(calPickerStart.value, iso)
  }
}

const calendarScheduledByDay = computed(() => {
  const map = new Map()
  calendar.value.forEach((item, idx) => {
    if (idx === calPickerRoundIdx.value) return
    const { start, end } = parseWeekendDateRange(item.date)
    let cur = start
    for (let k = 0; k < 10 && cur <= end; k++) {
      map.set(cur, `R${String(item.round).padStart(2, '0')}`)
      cur = addDaysIso(cur, 1)
    }
  })
  return map
})

const calendarGridCells = computed(() => {
  const year = calPickerYear.value
  const month = calPickerMonth.value
  const firstDow = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7 // 0=Mon..6=Sun
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells = []
  for (let i = 0; i < firstDow; i++) {
    cells.push({ empty: true, key: `pad-${i}` })
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = toIsoDate(year, month, day)
    const dow = (firstDow + day - 1) % 7
    const isStart = iso === calPickerStart.value
    const isEnd = iso === calPickerEnd.value
    const inRange = iso >= calPickerStart.value && iso <= calPickerEnd.value
    cells.push({
      empty: false,
      key: iso,
      iso,
      day,
      isWeekendDay: dow >= 4, // Fri, Sat, Sun
      isStart,
      isEnd,
      inRange,
      otherRound: calendarScheduledByDay.value.get(iso) || null,
    })
  }
  return cells
})

const activePickerRound = computed(() => calendar.value[calPickerRoundIdx.value] || null)

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function formatCalendarDateBadge(dateStr) {
  const { start, end } = parseWeekendDateRange(dateStr)
  const [sy, sm, sd] = start.split('-').map(Number)
  const [ey, em, ed] = end.split('-').map(Number)
  if (!sy || !sm || !sd) return String(dateStr || 'TBD')
  const smLabel = MONTH_SHORT[(sm - 1) % 12] || ''
  const emLabel = MONTH_SHORT[(em - 1) % 12] || ''
  if (sy === ey && sm === em) {
    return sd === ed ? `${sd} ${smLabel} ${sy}` : `${sd}–${ed} ${smLabel} ${sy}`
  }
  return `${sd} ${smLabel} – ${ed} ${emLabel} ${ey}`
}

const trackSelectOptions = computed(() =>
  tracks.map((t) => ({
    value: t.folder,
    label: t.name + (t.homologationPending ? ' *' : ''),
    sublabel: `${t.country} • ${t.turns}T`,
    badge: `${t.laps}L`,
  })),
)

const driverSeatOptions = computed(() =>
  driverStates.value.map((cand) => ({
    value: cand.id,
    label: cand.name,
    sublabel: cand.team,
    color: cand.teamColor,
    badge: `OVR ${cand.ratings.overall}`,
  })),
)

const styleRoleOptions = computed(() => [
  {
    value: 'auto',
    label: `Auto (${editSelectedDriver.value?.style?.label || 'Pace'})`,
    sublabel: 'Derived from driver stats',
    badge: 'AUTO',
  },
  {
    value: 'aggressive',
    label: 'Aggressive',
    sublabel: 'Late Braking / High Attack',
    color: '#e05252',
    badge: 'AGG',
  },
  {
    value: 'defensive',
    label: 'Defensive / Smooth',
    sublabel: 'Apex & Tire Save',
    color: '#6fa8d6',
    badge: 'DEF',
  },
  {
    value: 'pace',
    label: 'Pace',
    sublabel: 'Optimal Qualifying / Exit Flow',
    color: '#b48ef0',
    badge: 'PACE',
  },
])

const monthSelectOptions = MONTH_NAMES.map((mName, mIdx) => ({
  value: mIdx,
  label: mName,
}))

const yearSelectOptions = [2026, 2027, 2028, 2029, 2030].map((yr) => ({
  value: yr,
  label: String(yr),
}))

async function startStatEdit(key, currentVal) {
  editingStatKey.value = key
  editingStatVal.value = String(currentVal ?? '')
  await nextTick()
  const el = document.querySelector(`input.stat-num-input[data-stat-key="${key}"]`)
  if (el) {
    el.focus()
    el.select()
  }
}

function previewStatEdit(onCommit, min = 1, max = 100) {
  if (!editingStatKey.value) return
  const parsed = Number(editingStatVal.value)
  if (Number.isFinite(parsed) && editingStatVal.value !== '') {
    onCommit(Math.max(min, Math.min(max, Math.round(parsed))))
  }
}

function commitStatEdit(onCommit, min = 1, max = 100) {
  if (!editingStatKey.value) return
  const parsed = Number(editingStatVal.value)
  if (Number.isFinite(parsed) && editingStatVal.value !== '') {
    const clamped = Math.max(min, Math.min(max, Math.round(parsed)))
    onCommit(clamped)
  }
  editingStatKey.value = null
}

function cancelStatEdit() {
  editingStatKey.value = null
}

async function toggleTrackFullscreen() {
  const next = !isTrackFullscreen.value
  isTrackFullscreen.value = next
  try {
    if (next && trackFullscreenShell.value?.requestFullscreen && !document.fullscreenElement) {
      await trackFullscreenShell.value.requestFullscreen()
    } else if (!next && document.fullscreenElement && document.exitFullscreen) {
      await document.exitFullscreen()
    }
  } catch {
    // Graceful CSS fixed-viewport fallback when browser Fullscreen API is unavailable
  }
}

function exitTrackFullscreen() {
  isTrackFullscreen.value = false
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen()
    }
  } catch {
    // ignore
  }
}

function handleFullscreenChange() {
  if (!document.fullscreenElement) {
    isTrackFullscreen.value = false
  }
}

function handleGlobalKeydown(e) {
  if (e.key === 'Escape' && isTrackFullscreen.value) {
    exitTrackFullscreen()
    return
  }
  // Keyboard shortcut: Space toggles race pause/start when in race view
  if (e.code === 'Space' && activeTab.value === 'race' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT' && e.target.tagName !== 'TEXTAREA') {
    e.preventDefault()
    if (raceState.running) {
      pauseRace()
    } else {
      startRace()
    }
  }
}

function handleViewportResize() {
  isMobileViewport.value = window.innerWidth <= 896
}

onMounted(() => {
  handleViewportResize()
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  window.addEventListener('keydown', handleGlobalKeydown)
  window.addEventListener('resize', handleViewportResize)
})

onUnmounted(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  window.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('resize', handleViewportResize)
})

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
      color: '#b48ef0',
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
  [zoomedTargetCar, mapZoomed, cameraModeId, zoomFollowDriverId, isMobileViewport],
  ([car, zoomed, modeId, followId, mobile]) => {
    const mode = CAMERA_MODES.find((c) => c.id === modeId) || CAMERA_MODES[0]
    const following = zoomed || !!followId || mobile
    if (!car || !following) {
      const targetY = modeId === 'topdown' ? 0 : -1.5
      const targetZ = modeId === 'trackside' ? 5.2 : 3.6
      const targetYaw = (mode.yawDeg * Math.PI) / 180
      if (
        cam3dTarget.value.x !== 0 ||
        cam3dTarget.value.y !== targetY ||
        cam3dTarget.value.z !== targetZ
      ) {
        cam3dTarget.value = { x: 0, y: targetY, z: targetZ }
      }
      if (cam3dYawRad.value !== targetYaw) {
        cam3dYawRad.value = targetYaw
      }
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
  const mobile = isMobileViewport.value
  const following = mapZoomed.value || !!zoomFollowDriverId.value || mobile
  const pitchDeg = mobile ? mode.pitchDeg : following && !mode.zoomed ? 42 : mode.pitchDeg
  const camDist = mobile ? mode.mobileCamDist : following && !mode.zoomed ? 66 : mode.camDist
  const focalLen = mobile ? mode.mobileFocalLen : following && !mode.zoomed ? 158 : mode.focalLen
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
    flagZone:
      raceState.flagStatus === 'YELLOW' || raceState.flagStatus === 'RED'
        ? { status: raceState.flagStatus, lapFrac: raceState.flagZoneLapFrac }
        : null,
  }),
)

const svgViewBox = computed(() => '0 0 160 90')

const raceFlagDisplay = computed(() => {
  if (raceState.postponed) {
    return {
      tone: 'red',
      label: 'RAIN HOLD',
      title: 'Race Postponed • Extreme Rain',
    }
  }
  if (raceState.concludedUnderSC) {
    return {
      tone: 'peach',
      label: 'SC FINISH',
      title: 'Concluded Under Safety Car',
    }
  }
  if (raceState.flagStatus === 'RED') {
    return {
      tone: 'red',
      label: 'RED FLAG',
      title: 'Red Flag • No Overtaking • Give Place Back',
    }
  }
  if (raceState.safetyCar) {
    const make = raceState.safetyCarMake === 'MERC' ? 'Mercedes-AMG' : 'Aston Martin'
    const phase = raceState.safetyCarPhase === 'PIT_EXIT' ? 'Pit Exit' : '10-Car Train'
    return {
      tone: 'yellow',
      label: `SC ${raceState.safetyCarLapsLeft.toFixed(1)}L`,
      title: `Safety Car (${make}) • ${phase} • No Passing`,
    }
  }
  if (raceState.vsc) {
    return {
      tone: 'peach',
      label: 'VSC',
      title: 'Virtual Safety Car • ~60% Pace • No Passing',
    }
  }
  if (raceState.flagStatus === 'YELLOW') {
    return {
      tone: 'yellow',
      label: raceState.flagSector ? `YELLOW S${raceState.flagSector}` : 'YELLOW',
      title: 'Yellow Flag • No Overtaking',
    }
  }
  if (raceState.running) {
    return {
      tone: 'green',
      label: 'GREEN',
      title: 'Green Flag • Track Clear',
    }
  }
  return {
    tone: 'standby',
    label: raceState.paused ? 'PAUSED' : 'STANDBY',
    title: raceState.paused ? 'Session Paused' : 'Track Standby • Ready for Lights Out',
  }
})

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

function healthColor(val) {
  if (val >= 35) return '#4cc38a'
  if (val >= 20) return '#d9a441'
  return '#e05252'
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
        ? '#e05252'
        : trace.style.id === 'defensive'
          ? '#6fa8d6'
          : '#b48ef0',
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
    <header v-if="!isTrackFullscreen" class="f1-header">
      <div class="f1-header-inner">
        <div class="f1-header-group f1-header-meta">
          <div class="f1-header-round-nav">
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
              class="small border mono f1-track-nav-btn"
              title="Track Info & Speed Trap"
              @click="openTrackModal"
              style="flex: 1; min-width: 0;"
            >
              <i class="tiny">location_on</i>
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
          </div>

          <div class="f1-header-status">
            <span class="lap-counter-pill" title="Race Leader Lap Counter">
              LAP {{ raceState.currentLap }} / {{ activeLaps }}
              <span v-if="raceLeader && raceState.currentLap > 0" class="lap-leader-tag ctp-muted" style="font-weight: 600;">
                • {{ raceLeader.name.split(' ').pop().toUpperCase() }}
              </span>
            </span>
            <span class="mono ctp-muted f1-weather-pill" style="font-size: 0.875rem; white-space: nowrap;">
              {{ raceState.weatherLabel }}
            </span>
            <span
              class="race-flag-pill"
              :class="`tone-${raceFlagDisplay.tone}`"
              :title="raceFlagDisplay.title"
            >
              <i class="tiny">flag</i>
              <span>{{ raceFlagDisplay.label }}</span>
            </span>
            <span
              class="race-blue-pill"
              :class="{ active: raceState.blueFlagCount > 0 }"
              :title="raceState.blueFlagCount > 0 ? `Blue Flag active for ${raceState.blueFlagCount} car(s)` : 'No Blue Flags'"
            >
              <i class="tiny">outlined_flag</i>
              <span>{{ raceState.blueFlagCount }}</span>
            </span>
          </div>
        </div>

        <div class="f1-header-group f1-header-nav">
          <div class="f1-header-actions">
            <button
              v-if="!raceState.running"
              type="button"
              class="small primary f1-play-btn"
              @click="handleStartRaceClick"
            >
              <i class="tiny">play_arrow</i>
              <span>{{ raceState.paused ? 'Resume' : 'Start Race' }}</span>
            </button>
            <button v-else type="button" class="small secondary f1-play-btn" @click="pauseRace">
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
              <i class="tiny">speed</i>
              <span>{{ simSpeed }}×</span>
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
              class="mono ctp-muted f1-version-pill"
              title="Application Version"
              style="font-size: 0.875rem; padding: 2px 8px; border: 1px solid rgba(255,255,255,0.12); border-radius: 6px; font-weight: 600;"
            >
              {{ APP_VERSION }}
            </span>
          </div>

          <div class="f1-header-tabs">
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
          </div>
        </div>
      </div>
    </header>

    <main class="f1-main">
      <!-- LAUNCH / START SCREEN -->
      <template v-if="activeTab === 'setup'">
        <!-- F1 Weekend Launch Hero -->
        <section class="f1-hero-banner">
          <div>
            <div class="mono" style="font-size: 0.875rem; color: var(--ctp-red); letter-spacing: 0.02em;">
              NEXT SESSION • {{ sessionType }} • {{ currentCalendarEntry ? currentCalendarEntry.date : 'EXHIBITION' }}
            </div>
            <h1 class="f1-display no-margin f1-hero-title" style="color: var(--ctp-rosewater); margin-top: 2px !important;">
              {{ currentCalendarEntry ? `Round ${String(currentCalendarEntry.round).padStart(2, '0')} — ` : '' }}{{ currentTrack.name }}
            </h1>
            <div class="ctp-muted mono" style="font-size: 0.875rem; margin-top: 4px;">
              {{ currentTrack.location }}, {{ currentTrack.country }} • {{ activeLaps }} Laps • Rain Risk
              {{ currentCalendarEntry ? `${currentCalendarEntry.rainMin}–${currentCalendarEntry.rainMax}%` : currentTrack.rain.chance }}
            </div>
          </div>

          <div class="f1-header-group f1-hero-actions">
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
              Calendar
            </button>
            <button type="button" class="primary" @click="handleStartRaceClick">
              <i class="tiny">play_arrow</i>
              <span>Start Race</span>
            </button>
          </div>
        </section>

        <!-- NORMAL GP vs SPRINT WEEKEND STRUCTURE (SPRINT ONLY ON 10 DESIGNATED ROUNDS) -->
        <section class="weekend-bar">
          <div class="weekend-bar-title">
            <strong class="f1-display" style="font-size: 0.875rem; color: var(--ctp-rosewater);">
              {{ isSprintWeekend ? 'Sprint Weekend (10-Round Format)' : 'Grand Prix Weekend Format' }}
            </strong>
            <span class="ctp-muted mono" style="font-size: 0.875rem;">
              {{ weekendSchedule.join(' → ') }}
            </span>
          </div>
          <div class="weekend-bar-stages">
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
              style="padding: 0 8px;"
              @click="handleWeekendStageClick(stage)"
            >
              {{ stage }}<i v-if="weekendState.completed[stage]" class="tiny" style="margin-left: 4px; vertical-align: middle;">check</i>
            </button>
          </div>
        </section>

        <article v-if="weekendState.lastSessionReport" class="ctp-card small-padding">
          <div class="row middle-align" style="justify-content: space-between; margin-bottom: 6px;">
            <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.875rem;">
              {{ weekendState.lastSessionReport.stage }} Classification — {{ weekendState.lastSessionReport.trackName }}
            </strong>
            <span class="ctp-muted mono" style="font-size: 0.875rem;">
              {{ weekendState.lastSessionReport.drsAllDrivers ? 'DRS: Open (All Drivers) • ' : '' }}{{ weekendState.lastSessionReport.stage === 'QUALI' || weekendState.lastSessionReport.stage === 'SQ' ? 'Grid Applied' : 'Practice Telemetry Logged' }}
            </span>
          </div>
          <div class="row wrap" style="gap: 6px;">
            <span
              v-for="row in weekendState.lastSessionReport.classification.slice(0, 6)"
              :key="row.driverId"
              class="status-badge mono"
              :class="{ 'fastest-lap-report-pill': row.isFastestLap }"
              :style="
                row.isFastestLap
                  ? 'background: rgba(180, 142, 240, 0.14); border: 1px solid rgba(180, 142, 240, 0.45); color: var(--ctp-text); display: inline-flex; align-items: center; gap: 6px;'
                  : 'background: var(--ctp-crust); border: 1px solid var(--ctp-surface1); color: var(--ctp-text); display: inline-flex; align-items: center; gap: 6px;'
              "
              :title="
                row.sectors
                  ? `S1 ${formatSectorTime(row.sectors[0])}s • S2 ${formatSectorTime(row.sectors[1])}s • S3 ${formatSectorTime(row.sectors[2])}s`
                  : row.lapTime
              "
            >
              <span v-if="row.isFastestLap" class="fastest-lap-badge">FL</span>
              <span>P{{ row.pos }} {{ row.name.split(' ').pop() }} ({{ row.lapTime }})</span>
              <span v-if="row.sectorColors" class="sector-bars" aria-label="Sector colors">
                <span
                  v-for="(c, idx) in row.sectorColors"
                  :key="`rep-sec-${row.driverId}-${idx}`"
                  class="sector-bar"
                  :class="`sec-${c}`"
                />
              </span>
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
              <span class="mono ctp-muted" style="font-size: 0.875rem;">{{ team.car.avg }}</span>
            </button>
          </div>

          <div class="f1-setup-split">
            <article class="ctp-card small-padding">
              <div class="f1-display" :style="{ color: TEAM_DISPLAY_COLORS[playerTeam.id] || playerTeam.color, fontWeight: 700, fontSize: '0.98rem' }">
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
                  <div class="row middle-align" style="gap: 6px;">
                    <input
                      v-if="editingStatKey === 'pu-durability'"
                      data-stat-key="pu-durability"
                      v-model="editingStatVal"
                      type="number"
                      class="stat-num-input mono"
                      min="0"
                      max="100"
                      step="5"
                      @input="previewStatEdit((v) => setTeamDurability(playerTeam.id, v), 0, 100)"
                      @blur="commitStatEdit((v) => setTeamDurability(playerTeam.id, v), 0, 100)"
                      @keydown.enter.prevent="commitStatEdit((v) => setTeamDurability(playerTeam.id, v), 0, 100)"
                      @keydown.esc.prevent="cancelStatEdit"
                    />
                    <button
                      v-else
                      type="button"
                      class="stat-num-btn mono"
                      title="Click to edit PU durability number"
                      @click="startStatEdit('pu-durability', playerTeam.durability)"
                    >
                      {{ playerTeam.durability }}%
                    </button>
                    <span class="mono ctp-muted" style="font-size: 0.875rem;">(~{{ expectedRaceEngineWear(playerTeam.durability) }}% wear • PU {{ playerTeam.enginesUsed || 1 }}/{{ MAX_SEASON_ENGINES }})</span>
                  </div>
                </div>
                <input
                  type="range"
                  class="f1-slider"
                  aria-label="PU Durability"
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
                    <div class="ctp-muted mono" style="font-size: 0.875rem;">Driver {{ d.seat }}</div>
                    <div style="font-weight: 600; font-size: 0.875rem; margin-bottom: 2px;">{{ d.name }}</div>
                    <div class="mono" style="font-size: 0.875rem; color: var(--ctp-rosewater); margin-bottom: 4px;">
                      OVR {{ d.ratings.overall }}
                    </div>
                    <div style="margin-bottom: 8px;">
                      <span
                        class="role-badge"
                        :class="roleClass(d.style)"
                        :title="d.style?.summary"
                      >
                        {{ d.style?.label || 'Pace' }} • {{ d.style?.tier || 'Mid' }}
                      </span>
                    </div>

                    <div class="ctp-muted" style="font-size: 0.875rem; margin-bottom: 4px;">Normal Tire</div>
                    <div class="row wrap" style="gap: 6px; margin-bottom: 4px;">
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
                    <div class="mono ctp-muted" style="font-size: 0.875rem; margin-bottom: 8px;">
                      <strong :style="{ color: activeCircuitTires[d.normalTire]?.color }">{{ activeCircuitTires[d.normalTire]?.name }}</strong>:
                      {{ activeCircuitTires[d.normalTire]?.dryGrip }}× grip • {{ activeCircuitTires[d.normalTire]?.wearPerLap }}%/L (~{{ activeCircuitTires[d.normalTire]?.expectedLaps }}L) •
                      {{ TIRE_THERMAL_WINDOWS[d.normalTire]?.optMin }}–{{ TIRE_THERMAL_WINDOWS[d.normalTire]?.optMax }}°C
                    </div>

                    <div class="ctp-muted" style="font-size: 0.875rem; margin-bottom: 4px;">Rain Tire</div>
                    <div class="row wrap" style="gap: 6px; margin-bottom: 4px;">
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
                    <div class="mono ctp-muted" style="font-size: 0.875rem;">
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
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 6px;">
              <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.875rem;">
                Pirelli Compound Specifications — {{ currentTrack.country }}
              </strong>
              <span class="ctp-muted mono" style="font-size: 0.875rem;">Grip • Wear/Lap • Stint Life • Optimal Temp</span>
            </div>
            <div class="tire-specs-grid">
              <div
                v-for="t in CIRCUIT_TIRE_LIST"
                :key="`spec-${t.id}`"
                class="ctp-crust tire-spec-card"
              >
                <img :src="t.image" :alt="t.name" style="width: 28px; height: 28px; object-fit: contain;" />
                <div style="min-width: 0;">
                  <div style="font-weight: 600; font-size: 0.875rem;" :style="{ color: t.color }">
                    {{ t.name }} ({{ t.condition }})
                  </div>
                  <div class="mono ctp-muted" style="font-size: 0.875rem;">
                    Dry {{ t.dryGrip }}× • Wet {{ t.wetGrip }}× • {{ t.wearPerLap }}%/L (~{{ t.expectedLaps }}L)
                  </div>
                  <div class="mono ctp-muted" style="font-size: 0.875rem;">
                    Window: {{ TIRE_THERMAL_WINDOWS[t.id]?.optMin }}–{{ TIRE_THERMAL_WINDOWS[t.id]?.optMax }}°C
                  </div>
                </div>
              </div>
            </div>
          </article>
        </template>

        <!-- SETUP TAB 2: FIRST PICK TEAM -> PICK CAR OR DRIVER -> CLEAN SLIDERS -->
        <template v-else-if="setupSubTab === 'lineup'">
          <div class="lineup-team-toolbar">
            <div class="lineup-team-chips">
              <button
                v-for="team in Object.values(teamStates)"
                :key="team.id"
                type="button"
                class="small"
                :class="editTeamId === team.id ? 'primary' : 'border'"
                style="padding: 0 8px;"
                @click="editTeamId = team.id"
              >
                {{ team.name.replace(/ F1 Team| Formula One Team/gi, '') }}
              </button>
            </div>
            <button type="button" class="small border lineup-reset-btn" @click="resetLineupAndStats">Reset Defaults</button>
          </div>

          <article v-if="editTeam" class="ctp-card">
            <div class="lineup-target-tabs" style="margin-bottom: 16px;">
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
                    <input
                      v-if="editingStatKey === `car-${cf.key}`"
                      :data-stat-key="`car-${cf.key}`"
                      v-model="editingStatVal"
                      type="number"
                      class="stat-num-input mono"
                      min="1"
                      max="100"
                      @input="previewStatEdit((v) => updateCarStat(editTeam.id, cf.key, v), 1, 100)"
                      @blur="commitStatEdit((v) => updateCarStat(editTeam.id, cf.key, v), 1, 100)"
                      @keydown.enter.prevent="commitStatEdit((v) => updateCarStat(editTeam.id, cf.key, v), 1, 100)"
                      @keydown.esc.prevent="cancelStatEdit"
                    />
                    <button
                      v-else
                      type="button"
                      class="stat-num-btn mono"
                      title="Click to edit stat number"
                      @click="startStatEdit(`car-${cf.key}`, editTeam.car[cf.key])"
                    >
                      {{ editTeam.car[cf.key] }}
                    </button>
                  </div>
                  <input
                    type="range"
                    class="f1-slider"
                    :aria-label="cf.label"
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
                <div style="margin-top: 8px;">
                  <span class="role-badge" :class="roleClass(editSelectedDriver.style)">
                    {{ editSelectedDriver.style?.label || 'Pace' }} • {{ editSelectedDriver.style?.tier || 'Mid' }}
                  </span>
                </div>
                <div class="ctp-muted" style="font-size: 0.875rem; margin-top: 4px; line-height: 1.3;">
                  {{ editSelectedDriver.style?.summary }}
                </div>
                <div v-if="editDriverPreview" class="mono ctp-muted" style="font-size: 0.875rem; margin-top: 6px;">
                  Entry {{ editDriverPreview.entryKmh }} • Apex {{ editDriverPreview.apexKmh }} • Exit {{ editDriverPreview.exitKmh }} km/h
                </div>
              </div>
              <div>
                <div class="f1-sliders-2col" style="margin-bottom: 12px;">
                  <div>
                    <label class="ctp-muted" style="font-size: 0.875rem; display: block; margin-bottom: 4px;">Assign Seat Driver</label>
                    <GameSelect
                      :model-value="editSelectedDriver.id"
                      :options="driverSeatOptions"
                      aria-label="Assign Driver to Seat"
                      @update:model-value="(val) => swapDriverSeat(val, editTeam.id, editSelectedDriver.seat)"
                    />
                  </div>
                  <div class="row" style="gap: 6px;">
                    <div style="flex: 1;">
                      <label class="ctp-muted" style="font-size: 0.875rem; display: block; margin-bottom: 4px;">Name</label>
                      <input
                        type="text"
                        :value="editSelectedDriver.name"
                        aria-label="Driver Name"
                        class="f1-text-input"
                        @change="updateDriverProfile(editSelectedDriver.id, { name: $event.target.value })"
                      />
                    </div>
                    <div style="width: 64px;">
                      <label class="ctp-muted" style="font-size: 0.875rem; display: block; margin-bottom: 4px;">#</label>
                      <input
                        type="number"
                        min="1"
                        max="99"
                        :value="editSelectedDriver.number ?? ''"
                        aria-label="Driver Number"
                        class="f1-text-input mono"
                        @change="updateDriverProfile(editSelectedDriver.id, { number: $event.target.value })"
                      />
                    </div>
                  </div>
                </div>

                <div style="margin-bottom: 12px;">
                  <label class="ctp-muted" style="font-size: 0.875rem; display: block; margin-bottom: 4px;">Driving Style Role</label>
                  <GameSelect
                    :model-value="editSelectedDriver.styleOverride || 'auto'"
                    :options="styleRoleOptions"
                    aria-label="Driver Style Role"
                    @update:model-value="(val) => setDriverStyleOverride(editSelectedDriver.id, val)"
                  />
                </div>

                <div class="f1-sliders-2col">
                  <div v-for="sf in DRIVER_STAT_FIELDS" :key="sf.key" class="slider-field">
                    <div class="slider-field-head">
                      <span>{{ sf.label }}</span>
                      <input
                        v-if="editingStatKey === `drv-${sf.key}`"
                        :data-stat-key="`drv-${sf.key}`"
                        v-model="editingStatVal"
                        type="number"
                        class="stat-num-input mono"
                        min="1"
                        max="100"
                        @input="previewStatEdit((v) => updateDriverStat(editSelectedDriver.id, sf.key, v), 1, 100)"
                        @blur="commitStatEdit((v) => updateDriverStat(editSelectedDriver.id, sf.key, v), 1, 100)"
                        @keydown.enter.prevent="commitStatEdit((v) => updateDriverStat(editSelectedDriver.id, sf.key, v), 1, 100)"
                        @keydown.esc.prevent="cancelStatEdit"
                      />
                      <button
                        v-else
                        type="button"
                        class="stat-num-btn mono"
                        title="Click to edit stat number"
                        @click="startStatEdit(`drv-${sf.key}`, editSelectedDriver.ratings[sf.key])"
                      >
                        {{ editSelectedDriver.ratings[sf.key] }}
                      </button>
                    </div>
                    <input
                      type="range"
                      class="f1-slider"
                      :aria-label="sf.label"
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

        <!-- SETUP TAB 3: MATERIAL UI 2027 CALENDAR -->
        <article v-else class="ctp-card">
          <div class="cal-header-bar">
            <div class="cal-header-title">
              <h2 class="f1-display no-margin f1-section-h2" style="color: var(--ctp-rosewater);">2027 FIA Calendar</h2>
              <span class="ctp-muted mono" style="font-size: 0.875rem;">{{ calendar.length }} Rounds</span>
            </div>
            <div class="cal-header-actions">
              <button type="button" class="small border cal-ctrl-btn" @click="showCalendarImport = !showCalendarImport">
                <i class="tiny">content_paste</i>
                <span>Paste Schedule</span>
              </button>
              <button type="button" class="small border cal-ctrl-btn" @click="resetCalendar2027">
                <i class="tiny">restart_alt</i>
                <span>Reset 2027</span>
              </button>
            </div>
          </div>

          <div v-if="showCalendarImport" class="cal-import-box">
            <div class="field textarea border small" style="margin: 0 0 8px;">
              <textarea
                v-model="calendarImportText"
                rows="3"
                placeholder="S 01 MARCH 12-14 ROUND 1 SAKHIR BAHRAIN"
              />
            </div>
            <div class="cal-import-actions">
              <button type="button" class="small secondary cal-ctrl-btn" @click="handleImportCalendar">Apply Schedule</button>
              <span v-if="calendarImportStatus" class="mono" style="font-size: 0.875rem; color: var(--ctp-green);">
                {{ calendarImportStatus }}
              </span>
            </div>
          </div>

          <div class="cal-add-bar">
            <div style="flex: 1; min-width: 0;">
              <GameSelect
                v-model="newCalendarTrackFolder"
                :options="trackSelectOptions"
                aria-label="Circuit to Add"
              />
            </div>
            <button type="button" class="small secondary cal-ctrl-btn" @click="addCalendarRound(newCalendarTrackFolder)">
              <i class="tiny">add</i>
              <span>Add Round</span>
            </button>
          </div>

          <div class="cal-list-header ctp-muted mono">
            <span>Rd</span>
            <span>Circuit</span>
            <span>Format</span>
            <span>Weekend Dates</span>
            <span>Laps</span>
            <span>Rain</span>
            <span style="text-align: right;">Actions</span>
          </div>

          <div class="cal-rounds-list">
            <div
              v-for="(item, idx) in calendar"
              :key="item.id"
              class="cal-round-card"
              :class="{ active: idx === activeRoundIndex }"
            >
              <div class="cal-round-top">
                <span class="cal-round-num mono">{{ String(item.round).padStart(2, '0') }}</span>
                <div class="cal-round-circuit">
                  <GameSelect
                    :model-value="item.trackFolder"
                    :options="trackSelectOptions"
                    aria-label="Round Circuit"
                    compact
                    @update:model-value="(val) => updateCalendarRound(idx, { trackFolder: val })"
                  />
                </div>
                <button
                  type="button"
                  class="small cal-format-pill mono"
                  :class="item.sprint ? 'secondary' : 'border'"
                  title="Click to toggle GP / Sprint weekend format"
                  @click="updateCalendarRound(idx, { sprint: !item.sprint })"
                >
                  {{ item.sprint ? 'Sprint' : 'GP' }}
                </button>
              </div>

              <div class="cal-round-bottom">
                <button
                  type="button"
                  class="small border cal-date-btn mono"
                  title="Pick dates on calendar"
                  @click="openCalendarDateModal(idx)"
                >
                  <i class="tiny">calendar_month</i>
                  <span>{{ formatCalendarDateBadge(item.date) }}</span>
                </button>

                <label class="cal-laps-pill mono" title="Race Laps">
                  <input
                    type="number"
                    min="5"
                    max="120"
                    :value="item.laps"
                    class="cal-laps-input mono"
                    @change="updateCalendarRound(idx, { laps: $event.target.value })"
                  />
                  <span class="ctp-muted">L</span>
                </label>

                <span class="cal-rain-pill mono" title="Rain probability">
                  <i class="tiny">water_drop</i>
                  {{ item.rainMin }}–{{ item.rainMax }}%
                </span>

                <div class="cal-round-actions">
                  <button
                    type="button"
                    class="small border cal-icon-btn"
                    title="Move Up"
                    aria-label="Move Round Up"
                    :disabled="idx === 0"
                    @click="moveCalendarRound(idx, -1)"
                  >
                    <i class="tiny">arrow_upward</i>
                  </button>
                  <button
                    type="button"
                    class="small border cal-icon-btn"
                    title="Move Down"
                    aria-label="Move Round Down"
                    :disabled="idx === calendar.length - 1"
                    @click="moveCalendarRound(idx, 1)"
                  >
                    <i class="tiny">arrow_downward</i>
                  </button>
                  <button
                    type="button"
                    class="small cal-race-btn"
                    :class="idx === activeRoundIndex ? 'primary' : 'border'"
                    @click="selectCalendarRound(idx); activeTab = 'race'"
                  >
                    {{ idx === activeRoundIndex ? 'Active' : 'Race' }}
                  </button>
                  <button
                    type="button"
                    class="small border cal-icon-btn danger"
                    title="Remove Round"
                    aria-label="Remove Round"
                    :disabled="calendar.length <= 1"
                    @click="removeCalendarRound(idx)"
                  >
                    <i class="tiny">close</i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </article>
      </template>

      <!-- RESPONSIVE RACE BROADCAST VIEW -->
      <template v-else-if="activeTab === 'race'">
        <div class="f1-race-view">
          <h1 class="sr-only">{{ currentTrack.name }} — Live Race Control</h1>
        <!-- 1st, 2nd, 3rd FULL-BODY PODIUM STRIP -->
        <div v-if="!isTrackFullscreen" class="f1-podium-grid">
          <div v-for="(d, idx) in topThree" :key="d.id" class="podium-pill" style="justify-content: space-between;">
            <div class="row middle-align" style="gap: 8px; min-width: 0;">
              <strong
                class="f1-display"
                :style="{
                  color: idx === 0 ? '#d9a441' : idx === 1 ? '#eaeaeb' : '#f2a33c',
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
              <div class="podium-driver-meta" style="min-width: 0; flex: 1;">
                <div style="font-weight: 600; font-size: 0.875rem; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  {{ d.name }}
                </div>
                <div class="ctp-muted mono" style="font-size: 0.875rem;">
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
        <div v-if="!isTrackFullscreen && playerDrivers.length > 0" class="f1-pitwall-grid">
          <div
            v-for="pd in playerDrivers"
            :key="`pw-${pd.id}`"
            class="pitwall-card"
            :style="{ borderLeftColor: pd.teamColor }"
          >
            <div class="row middle-align pitwall-card-head" style="justify-content: space-between; margin-bottom: 6px;">
              <div class="row wrap middle-align" style="gap: 6px;">
                <strong style="font-size: 0.875rem;">{{ pd.name }}</strong>
                <span class="mono ctp-muted" style="font-size: 0.875rem;">P{{ pd.position }}</span>
                <span v-if="pd.hasFastestLap" class="fastest-lap-badge" title="Current Fastest Lap in Session">FL</span>
                <span v-if="pd.drsActive" class="status-badge" style="background: #4cc38a; color: #0b0b0c;">DRS</span>
                <span v-if="pd.frontWingDamage" class="status-badge" style="background: #f2a33c; color: #0b0b0c;">Wing</span>
              </div>
              <div class="mono" style="font-size: 0.875rem; color: var(--ctp-rosewater);">
                <strong>{{ Math.round(pd.speedKmh) }} km/h</strong>
                <span class="ctp-muted"> • G{{ pd.telemetry?.gear || 1 }} • {{ pd.telemetry?.rpm || 4800 }} RPM</span>
              </div>
            </div>

            <div class="row middle-align" style="gap: 8px; margin-bottom: 6px; font-size: 0.875rem;">
              <div style="flex: 1;">
                <div class="row" style="justify-content: space-between;">
                  <span class="ctp-muted">THR {{ pd.telemetry?.throttlePct || 0 }}%</span>
                  <span style="color: #e05252;">BRK {{ pd.telemetry?.brakePct || 0 }}%</span>
                </div>
                <div class="tele-bar-track" style="display: flex;">
                  <div :style="{ width: `${pd.telemetry?.throttlePct || 0}%`, background: '#4cc38a', height: '100%' }" />
                  <div :style="{ width: `${pd.telemetry?.brakePct || 0}%`, background: '#e05252', height: '100%' }" />
                </div>
              </div>
              <div style="flex: 1;">
                <div class="row" style="justify-content: space-between;">
                  <span class="ctp-muted">ERS {{ pd.telemetry?.ersPct ?? 100 }}%</span>
                  <span class="mono">{{ pd.telemetry?.tireTempC ?? 86 }}°C • {{ pd.telemetry?.fuelKg ?? 104 }}kg</span>
                </div>
                <div class="tele-bar-track">
                  <div :style="{ width: `${pd.telemetry?.ersPct ?? 100}%`, background: '#5b9dd9', height: '100%' }" />
                </div>
              </div>
            </div>

            <div class="pitwall-sector-strip mono" :title="driverSectorTooltip(pd)">
              <div class="pitwall-sectors-group">
                <span
                  v-for="sIdx in [0, 1, 2]"
                  :key="`pw-sec-${pd.id}-${sIdx}`"
                  class="pitwall-sector-pill"
                  :class="`sec-${(pd.sectorColors && pd.sectorColors[sIdx]) || 'grey'}`"
                >
                  S{{ sIdx + 1 }} {{ formatSectorTime(pd.sectors?.[sIdx]) }}
                </span>
              </div>
              <div class="pitwall-lap-times">
                <span class="ctp-muted">LAST {{ formatLapTime(pd.lastLapSec) }}</span>
                <span :class="{ 'fastest-lap-text': pd.hasFastestLap }">
                  BEST {{ formatLapTime(pd.bestLapSec) }}
                </span>
              </div>
            </div>

            <div class="row middle-align pitwall-card-foot" style="justify-content: space-between; gap: 6px;">
              <span class="mono ctp-muted pitwall-tele-stats" style="font-size: 0.875rem;">
                Lat {{ pd.telemetry?.latG ?? 0 }}G • Long {{ pd.telemetry?.longG ?? 0 }}G • DF {{ pd.telemetry?.downforceN ?? 0 }}N
              </span>
              <div class="row wrap pitwall-btn-group" style="gap: 4px;">
                <button
                  type="button"
                  class="small pitwall-ctrl-btn"
                  :class="autoPitStrategy ? 'secondary' : 'border'"
                  style="padding: 0 6px; font-size: 0.875rem; min-height: 22px;"
                  title="Toggle automatic pit wall tire & wing stops"
                  @click="toggleAutoPitStrategy"
                >
                  {{ autoPitStrategy ? 'AUTO PIT' : 'MANUAL PIT' }}
                </button>
                <button
                  type="button"
                  class="small pitwall-ctrl-btn"
                  :class="!pd.manualErsOverride ? 'secondary' : 'border'"
                  style="padding: 0 6px; font-size: 0.875rem; min-height: 22px;"
                  title="Automatic ERS switching (click after manual override to resume auto)"
                  @click="setDriverErsMode(pd.id, 'auto')"
                >
                  AUTO ERS
                </button>
                <button
                  v-for="mode in Object.values(ERS_MODES)"
                  :key="mode.id"
                  type="button"
                  class="small pitwall-ctrl-btn"
                  :class="pd.ersMode === mode.id ? 'primary' : 'border'"
                  style="padding: 0 6px; font-size: 0.875rem; min-height: 22px;"
                  @click="setDriverErsMode(pd.id, mode.id)"
                >
                  {{ mode.label }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 3D CIRCUIT MAP + 22 GRID ORDER + COMMENTATOR (FULLSCREEN-CAPABLE SHELL) -->
        <div
          ref="trackFullscreenShell"
          class="f1-race-fullscreen-shell"
          :class="{ 'is-fullscreen': isTrackFullscreen }"
        >
        <div class="f1-race-split">
          <div
            class="track-stage"
            :class="[`cam-${cameraModeId}`, { wet: raceState.trackWetness >= 22, zoomed: mapZoomed }]"
            title="Click track map to cycle 3D camera angle"
            @click="toggleMapZoom()"
          >
            <!-- STAGE CONTENT ... -->
            <div v-if="!isTrackFullscreen" class="regional-banner regional-badge mono">
              <div class="regional-banner-left">
                <span class="regional-badge-dot" :style="{ backgroundColor: '#e05252' }"></span>
                <strong
                  class="regional-track-link"
                  title="Click for Track Info"
                  @click.stop="openTrackModal"
                >{{ currentTrack?.name?.toUpperCase() }}</strong>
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

            <button
              type="button"
              class="track-fullscreen-btn small border"
              :aria-label="isTrackFullscreen ? 'Exit Fullscreen' : 'Fullscreen Track'"
              :title="isTrackFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen Track (Commentator + Grid Order)'"
              @click.stop="toggleTrackFullscreen"
            >
              <i class="tiny">{{ isTrackFullscreen ? 'fullscreen_exit' : 'fullscreen' }}</i>
            </button>

            <!-- TELEMETRY, SVG, HUD ... -->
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
              <span v-if="zoomedDriverState" class="sector-bars" :title="driverSectorTooltip(zoomedDriverState)">
                <span
                  v-for="(c, idx) in zoomedDriverState.sectorColors || ['grey', 'grey', 'grey']"
                  :key="`spec-sec-${idx}`"
                  class="sector-bar"
                  :class="`sec-${c}`"
                />
              </span>
              <span v-if="zoomedDriverState?.hasFastestLap" class="fastest-lap-badge">FL</span>
            </div>

            <svg
              class="track-overlay-3d"
              :viewBox="svgViewBox"
              preserveAspectRatio="xMidYMid meet"
            >
              <!-- SVG CONTENT -->
              <defs>
                <radialGradient id="floorGlow" cx="50%" cy="54%" r="55%">
                  <stop offset="0%" stop-color="#191c30" stop-opacity="0.55" />
                  <stop offset="60%" stop-color="#0b0e18" stop-opacity="0.28" />
                  <stop offset="100%" stop-color="#06070c" stop-opacity="0" />
                </radialGradient>
              </defs>
              <rect x="0" y="0" width="160" height="90" fill="#06070c" />
              <rect x="0" y="0" width="160" height="90" fill="url(#floorGlow)" />
              <g class="black-grid-3d">
                <line
                  v-for="gl in scene3d.gridLines"
                  :key="gl.key"
                  :x1="gl.x1"
                  :y1="gl.y1"
                  :x2="gl.x2"
                  :y2="gl.y2"
                  :stroke="gl.major ? '#20263b' : '#121521'"
                  :stroke-width="gl.major ? '0.28' : '0.18'"
                />
              </g>

              <path
                v-if="scene3d.groundShadowD"
                :d="scene3d.groundShadowD"
                fill="none"
                stroke="#020306"
                stroke-opacity="0.9"
                stroke-width="4.4"
                stroke-linejoin="round"
                stroke-linecap="round"
              />

              <polyline
                v-if="scene3d.pitPointsStr"
                :points="scene3d.pitPointsStr"
                fill="none"
                stroke="#282f44"
                stroke-width="1.85"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <polyline
                v-if="scene3d.pitPointsStr"
                :points="scene3d.pitPointsStr"
                fill="none"
                stroke="#d9a441"
                stroke-opacity="0.72"
                stroke-width="0.52"
                stroke-dasharray="1.0 0.75"
              />
              <text
                v-if="scene3d.pitLabelPt"
                :x="scene3d.pitLabelPt.x.toFixed(2)"
                :y="scene3d.pitLabelPt.y.toFixed(2)"
                fill="#d9a441"
                font-size="1.25"
                font-weight="800"
                text-anchor="middle"
                paint-order="stroke"
                stroke="#06070c"
                stroke-width="0.5"
              >PIT</text>

              <!-- Depth-sorted 3D geometry: viaduct pillars, side walls, kerbs, asphalt, DRS, gantry, and cars -->
              <template v-for="item in scene3d.items" :key="item.key">
                <g v-if="item.kind === 'pillar'">
                  <ellipse
                    :cx="item.x2"
                    :cy="item.y2"
                    :rx="item.footRx"
                    :ry="item.footRy"
                    fill="#181c2c"
                    fill-opacity="0.75"
                  />
                  <line
                    :x1="item.x1"
                    :y1="item.y1"
                    :x2="item.x2"
                    :y2="item.y2"
                    stroke="#363d58"
                    stroke-opacity="0.75"
                    :stroke-width="item.w"
                    stroke-linecap="round"
                  />
                </g>
                <g v-else-if="item.kind === 'segment'">
                  <polygon :points="item.wallLPoints" :fill="item.wallLFill" :stroke="item.wallLFill" stroke-width="0.2" stroke-linejoin="round" />
                  <polygon :points="item.wallRPoints" :fill="item.wallRFill" :stroke="item.wallRFill" stroke-width="0.2" stroke-linejoin="round" />
                  <polygon :points="item.kerbPoints" fill="#3a425e" stroke="#3a425e" stroke-width="0.28" stroke-linejoin="round" />
                  <polygon :points="item.roadPoints" :fill="item.roadFill" :stroke="item.roadFill" stroke-width="0.34" stroke-linejoin="round" />
                  <polygon
                    v-if="item.isYellowZone"
                    :points="item.roadPoints"
                    fill="#d9a441"
                    fill-opacity="0.18"
                  />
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
                    v-if="item.centerLine && item.isDrs"
                    :x1="item.centerLine.x1"
                    :y1="item.centerLine.y1"
                    :x2="item.centerLine.x2"
                    :y2="item.centerLine.y2"
                    stroke="#4cc38a"
                    stroke-width="1.2"
                    stroke-opacity="0.22"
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
                  <line :x1="item.lx1" :y1="item.ly1" :x2="item.lx2" :y2="item.ly2" stroke="#7a7a80" stroke-width="0.42" />
                  <line :x1="item.rx1" :y1="item.ry1" :x2="item.rx2" :y2="item.ry2" stroke="#7a7a80" stroke-width="0.42" />
                  <g :transform="`translate(${item.cx}, ${item.cy}) rotate(${item.angleDeg}) scale(${item.scale})`">
                    <rect x="-4.8" y="-1.15" width="9.6" height="2.3" rx="0.35" fill="#13141f" stroke="#e05252" stroke-width="0.28" />
                    <circle
                      v-for="li in 5"
                      :key="`glight-${li}`"
                      :cx="(-2.4 + (li - 1) * 1.2).toFixed(1)"
                      cy="-0.72"
                      r="0.22"
                      :fill="raceState.flagStatus === 'RED' || atSameStartPoint ? '#e05252' : raceState.safetyCar || raceState.vsc || raceState.flagStatus === 'YELLOW' ? '#d9a441' : '#4cc38a'"
                    />
                    <text x="0" y="0.58" fill="#eaeaeb" font-size="1.26" font-weight="800" font-family="'Chakra Petch', ui-monospace, monospace" text-anchor="middle">
                      {{ item.label }}
                    </text>
                  </g>
                </g>
                <g v-else-if="item.kind === 'safetyCar'">
                  <ellipse
                    :cx="item.shadowSx.toFixed(2)"
                    :cy="item.shadowSy.toFixed(2)"
                    :rx="(3.1 * item.scale).toFixed(2)"
                    :ry="(1.4 * item.scale).toFixed(2)"
                    fill="#000000"
                    fill-opacity="0.68"
                  />
                  <g :transform="`translate(${item.sx.toFixed(2)}, ${item.sy.toFixed(2)}) scale(${item.scale.toFixed(3)})`">
                    <!-- GT Road Car chassis (Aston Martin Vantage / Mercedes-AMG GT) -->
                    <rect
                      x="-3.1"
                      y="-1.52"
                      width="6.2"
                      height="3.04"
                      rx="0.82"
                      :fill="item.safetyCar.color"
                      stroke="#0b0b0c"
                      stroke-width="0.34"
                    />
                    <!-- GT Road car glasshouse / cabin -->
                    <rect x="-1.25" y="-1.12" width="2.7" height="2.24" rx="0.5" fill="#101011" fill-opacity="0.84" />
                    <!-- Twin headlights -->
                    <circle cx="2.75" cy="-0.95" r="0.26" fill="#d9a441" />
                    <circle cx="2.75" cy="0.95" r="0.26" fill="#d9a441" />
                    <!-- Flashing roof lightbar -->
                    <rect x="-0.45" y="-0.92" width="0.82" height="1.84" rx="0.22" :fill="item.safetyCar.accent" />
                    <text
                      x="0.1"
                      y="0.5"
                      fill="#ffffff"
                      font-size="1.22"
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
                  <g :transform="`translate(${item.sx.toFixed(2)}, ${item.sy.toFixed(2)}) scale(${item.scale.toFixed(3)})`">
                    <rect
                      v-if="item.car.injured && item.car.status !== 'DSQ'"
                      x="-3.1"
                      y="-1.55"
                      width="6.2"
                      height="3.1"
                      rx="0.55"
                      fill="none"
                      stroke="#f2a33c"
                      stroke-width="0.38"
                      stroke-dasharray="0.9 0.5"
                    />
                    <rect
                      x="-2.6"
                      y="-1.18"
                      width="5.2"
                      height="2.36"
                      rx="0.4"
                      :fill="item.car.status === 'DNF' || item.car.status === 'DSQ' ? '#28282b' : item.car.color"
                      stroke="#0b0b0c"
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
                      :fill="item.car.status === 'DNF' || item.car.status === 'DSQ' ? '#eaeaeb' : item.car.textColor"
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
                    fill="#eaeaeb"
                    font-size="1.8"
                    font-weight="700"
                  >
                    22 GRID
                  </text>
                </g>
              </template>

              <!-- 3D High & Low Elevation Pins, Sector Pins & Speed Trap -->
              <g v-for="sp in scene3d.sectorPins || []" :key="`pin-${sp.label}`">
                <text
                  :x="sp.x.toFixed(2)"
                  :y="sp.y.toFixed(2)"
                  fill="#d9a441"
                  font-size="1.2"
                  font-weight="800"
                  text-anchor="middle"
                  font-family="'Chakra Petch', ui-monospace, monospace"
                  paint-order="stroke"
                  stroke="#06070c"
                  stroke-width="0.45"
                >
                  {{ sp.label }}
                </text>
              </g>
              <g v-if="scene3d.speedTrapPin">
                <rect
                  :x="scene3d.speedTrapPin.x - 1.3"
                  :y="scene3d.speedTrapPin.y - 0.8"
                  width="2.6"
                  height="1.45"
                  rx="0.3"
                  fill="#0b0b0c"
                  fill-opacity="0.88"
                  stroke="#e05252"
                  stroke-width="0.22"
                />
                <text
                  :x="scene3d.speedTrapPin.x"
                  :y="scene3d.speedTrapPin.y + 0.25"
                  fill="#e05252"
                  font-size="1.05"
                  font-weight="800"
                  text-anchor="middle"
                  font-family="'Chakra Petch', ui-monospace, monospace"
                >
                  ST
                </text>
              </g>
              <g v-if="scene3d.highPin">
                <circle :cx="scene3d.highPin.x" :cy="scene3d.highPin.y" r="0.95" fill="#e05252" stroke="#0b0b0c" stroke-width="0.28" />
                <text
                  :x="scene3d.highPin.x"
                  :y="scene3d.highPin.y - 1.8"
                  fill="#e05252"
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
                <circle :cx="scene3d.lowPin.x" :cy="scene3d.lowPin.y" r="0.88" fill="#5b9dd9" stroke="#0b0b0c" stroke-width="0.28" />
                <text
                  :x="scene3d.lowPin.x"
                  :y="scene3d.lowPin.y + 2.8"
                  fill="#5b9dd9"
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
              <div class="track-hud-group">
                <button
                  type="button"
                  class="small border cam-cycle-btn"
                  style="padding: 0 6px; min-height: 24px;"
                  aria-label="Cycle 3D camera angle"
                  title="Click to cycle 3D camera angle"
                  @click.stop="toggleMapZoom()"
                >
                  <i class="tiny">videocam</i>
                </button>
                <span
                  class="race-flag-pill"
                  :class="`tone-${raceFlagDisplay.tone}`"
                  :title="raceFlagDisplay.title"
                >
                  <i class="tiny">flag</i>
                  <span>{{ raceFlagDisplay.label }}</span>
                </span>
                <span
                  class="race-blue-pill"
                  :class="{ active: raceState.blueFlagCount > 0 }"
                  :title="raceState.blueFlagCount > 0 ? `Blue Flag active for ${raceState.blueFlagCount} car(s)` : 'No Blue Flags'"
                >
                  <i class="tiny">outlined_flag</i>
                  <span>{{ raceState.blueFlagCount }}</span>
                </span>
              </div>
            </div>
          </div>

          <div class="timing-aside" style="position: relative;">
            <div class="timing-aside-head">
              <div class="timing-aside-title-group">
                <strong class="f1-display" style="font-size: 0.875rem; color: var(--ctp-rosewater);">Grid order</strong>
                <span class="ctp-muted timing-aside-hint" style="font-size: 0.875rem;">Tap driver to spectate</span>
              </div>
              <div class="lap-counter-overlay">
                <span class="lap-counter-pill" style="font-size: 0.875rem;">
                  Leader lap {{ raceState.currentLap }}/{{ activeLaps }}
                </span>
              </div>
            </div>

            <div class="timing-fastest-bar mono">
              <div
                class="timing-fl-left"
                :title="
                  raceState.fastestLap
                    ? `Fastest Lap: ${raceState.fastestLap.driverName} — ${raceState.fastestLap.lapTimeFormatted} on Lap ${raceState.fastestLap.lapNumber} (${raceState.fastestLap.purpleSectorsCount}/3 purple sectors${raceState.fastestLap.drsUsed ? ', DRS' : ''})`
                    : 'Fastest Lap: No full lap completed yet'
                "
              >
                <span class="fastest-lap-badge">FL</span>
                <span v-if="raceState.fastestLap" class="fastest-lap-text">
                  {{ shortLastName(raceState.fastestLap.driverName) }} {{ raceState.fastestLap.lapTimeFormatted }} (L{{ raceState.fastestLap.lapNumber }})
                </span>
                <span v-else class="ctp-muted">NO LAP SET</span>
              </div>
              <div class="timing-purple-sectors">
                <span
                  v-for="sIdx in [0, 1, 2]"
                  :key="`pb-sec-${sIdx}`"
                  class="timing-purple-chip"
                  :class="{ active: raceState.sessionBestSectors?.[sIdx] != null }"
                  :title="
                    raceState.sessionBestSectorDrivers?.[sIdx]
                      ? `Purple S${sIdx + 1}: ${raceState.sessionBestSectorDrivers[sIdx].driverName} — ${formatSectorTime(raceState.sessionBestSectors[sIdx])}s (Lap ${raceState.sessionBestSectorDrivers[sIdx].lap})`
                      : `Sector ${sIdx + 1}: No time set yet`
                  "
                >
                  S{{ sIdx + 1 }} {{ raceState.sessionBestSectors?.[sIdx] != null ? formatSectorTime(raceState.sessionBestSectors[sIdx]) : '--' }}
                </span>
              </div>
            </div>

            <div class="standings-scroll" tabindex="0" aria-label="22 Grid Order Standings">
              <div
                v-for="d in sortedStandings"
                :key="d.id"
                class="timing-item spectate-row"
                :class="{ spectating: zoomFollowDriverId === d.id }"
                :style="d.teamId === playerTeamId ? { backgroundColor: 'rgba(224, 82, 82, 0.1)' } : {}"
                :title="`Spectate ${d.name} from every camera angle`"
                @click="spectateDriver(d.id)"
              >
                <div class="timing-item-left">
                  <span class="position-badge mono" style="font-weight: 600; color: var(--ctp-rosewater); min-width: 2.2rem; text-align: right; margin-right: 8px;">
                    {{ ordinal(d.position) }}
                  </span>
                  <span
                    class="team-tla-badge"
                    :class="{ seat2: d.seat === 2 }"
                    :style="{
                      backgroundColor: TEAM_COLORS[d.teamId] || '#38383c',
                      color: TEAM_TEXT_COLORS[d.teamId] || '#ffffff',
                      opacity: d.status === 'DNF' || d.status === 'DSQ' ? 0.35 : 1,
                    }"
                    :title="`${d.team} (Click for Car Info)`"
                    @click.stop="openTeamModal(d.teamId)"
                  >
                    {{ d.name.split(/\s+/).pop().slice(0, 3).toUpperCase() }}
                  </span>
                  <img
                    v-if="TEAM_LOGOS[d.teamId]"
                    :src="TEAM_LOGOS[d.teamId]"
                    :alt="d.team"
                    class="team-logo-inline"
                  />
                  <span class="timing-driver-name" style="font-weight: 600; color: var(--ctp-text);">
                    {{ d.name }}
                    <span class="driver-number" style="margin-left: 8px; font-weight: 400; color: var(--ctp-subtext1); font-size: 0.85em;">#{{ d.number }}</span>
                  </span>
                </div>

                <div class="timing-item-right">
                  <!-- Fastest Lap Purple Badge -->
                  <span
                    v-if="d.hasFastestLap"
                    class="fastest-lap-badge"
                    :title="`Fastest Lap: ${formatLapTime(raceState.fastestLap?.lapTime)} (Lap ${raceState.fastestLap?.lapNumber})`"
                  >
                    FL
                  </span>

                  <!-- Live S1 / S2 / S3 Sector Timing Micro-Bars -->
                  <div
                    class="sector-bars"
                    :title="driverSectorTooltip(d)"
                    :aria-label="`${d.name} sector colors`"
                  >
                    <span
                      v-for="sIdx in [0, 1, 2]"
                      :key="`row-sec-${d.id}-${sIdx}`"
                      class="sector-bar"
                      :class="`sec-${(d.sectorColors && d.sectorColors[sIdx]) || 'grey'}`"
                    />
                  </div>

                  <!-- Grid Penalty - Enhanced Visibility -->
                  <span
                    v-if="d.gridPenaltyApplied > 0 && !raceState.running && raceState.currentLap === 0"
                    class="status-badge penalty-badge grid-penalty"
                    :title="`+${d.gridPenaltyApplied}-place Power Unit grid penalty applied`"
                  >
                    <i class="tiny" style="margin-right: 4px;">warning</i>+{{ d.gridPenaltyApplied }} GRID
                  </span>

                  <!-- Blue Flag Indicator -->
                  <span
                    class="timing-blue-dot"
                    :class="{ active: d.blueFlagActive && (d.status === 'RACING' || d.status === 'INJURED') }"
                    :title="
                      d.blueFlagActive && (d.status === 'RACING' || d.status === 'INJURED')
                        ? `Blue Flag — must let leading car ${d.blueFlagBy || ''} pass (+5s ignore / +10s obstruct)`
                        : 'Track Clear'
                    "
                  />

                  <!-- Front Wing Damage -->
                  <span
                    v-if="d.frontWingDamage && d.status !== 'DNF' && d.status !== 'DSQ'"
                    class="status-badge penalty-badge wing-damage"
                    title="Front wing damaged — pit to replace nose cone"
                  >
                    <i class="tiny" style="margin-right: 4px;">build</i>WING
                  </span>

                  <!-- Track Limits Warnings (1-3 before the +3s penalty) -->
                  <span
                    v-if="d.trackLimitWarnings > 0 && d.trackLimitWarnings <= 3 && d.status !== 'DSQ' && d.status !== 'DNF'"
                    class="status-badge penalty-badge track-warning"
                    :title="`Track limits warning ${d.trackLimitWarnings}/3 — 4th off-track is a +3s penalty`"
                  >
                    <i class="tiny" style="margin-right: 4px;">warning</i>{{ d.trackLimitWarnings }}/3
                  </span>

                  <!-- Time Penalty - Enhanced Visibility -->
                  <span
                    v-if="d.penaltySec > 0 && d.status !== 'DSQ'"
                    class="status-badge penalty-badge time-penalty"
                    title="Stewards time penalty"
                  >
                    <i class="tiny" style="margin-right: 4px;">timer</i>+{{ d.penaltySec }}s
                  </span>

                  <!-- Status Badges (DSQ, DNF, INJURED, etc.) -->
                  <span
                    v-if="d.status === 'DSQ'"
                    class="status-badge penalty-badge status-flag dsq"
                    title="Black Flag — Disqualified from session"
                  >
                    <i class="tiny" style="margin-right: 4px;">flag</i>BLACK • DSQ
                  </span>
                  <span
                    v-else-if="d.status === 'DNF'"
                    class="status-badge penalty-badge status-flag dnf"
                    title="Did Not Finish"
                  >
                    <i class="tiny" style="margin-right: 4px;">error</i>DNF
                  </span>
                  <span
                    v-else-if="d.status === 'INJURED'"
                    class="status-badge penalty-badge status-flag injured"
                    title="Driver Injured"
                  >
                    <i class="tiny" style="margin-right: 4px;">medical_services</i>Injured
                  </span>

                  <!-- Gap Time -->
                  <span v-else class="timing-gap mono ctp-muted">
                    {{ d.position === 1 ? 'P1' : `+${d.gapSec.toFixed(1)}s` }}
                  </span>

                  <!-- Tire wear indicator bar -->
                  <div class="timing-tire-group">
                    <div
                      class="tire-wear-indicator"
                      style="position: relative; width: 42px; height: 10px;"
                      :title="`${d.tire.toUpperCase()} • ${Math.round(d.tireWear)}% wear ${d.tireWear > 70 ? '· tire cliff' : ''}`"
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
                          }"
                        />
                      </div>
                      <div
                        v-if="d.tireWear > 70"
                        style="position: absolute; top: -2px; left: -2px; right: -2px; bottom: -2px; border-radius: 4px; border: 1px solid var(--ctp-red); pointer-events: none;"
                      />
                    </div>
                    <img
                      :src="TIRES[d.tire]?.image"
                      :alt="d.tire"
                      class="tire-icon-sm clickable-img"
                      style="width: 15px; height: 15px; flex-shrink: 0;"
                      @click="openTireModal(d.tire, d.id)"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- BROADCAST COMMENTARY (CROFTY & GUESTS) + RACE CONTROL LOG -->
        <div class="f1-logs-split">
          <article class="ctp-card small-padding f1-commentary-card">
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 6px;">
              <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.875rem;">
                <i class="tiny">mic</i> Live Commentary (Crofty &amp; Guests)
              </strong>
            </div>

            <div class="race-log-box" tabindex="0" aria-label="Live Commentary Feed">
              <div v-if="commentaryFeed.length === 0" class="ctp-muted">
                CROFTY &amp; ANT IN THE BOX — PRESS START RACE FOR LIGHTS OUT.
              </div>
              <div v-for="item in commentaryFeed" :key="item.id" class="log-row">
                <span class="ctp-muted" style="font-size: 0.875rem; flex-shrink: 0;">L{{ String(item.lap).padStart(2, '0') }}</span>
                <strong
                  style="font-size: 0.875rem; min-width: 58px; flex-shrink: 0;"
                  :style="{ color: item.speaker?.color || '#e05252' }"
                >
                  [{{ item.speaker?.tag || 'Crofty' }}]
                </strong>
                <span style="font-weight: 600;">{{ item.text }}</span>
              </div>
            </div>
          </article>

          <article v-if="!isTrackFullscreen" class="ctp-card small-padding">
            <div class="row middle-align" style="justify-content: space-between; margin-bottom: 6px;">
              <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.875rem;">
                <i class="tiny">terminal</i> Race Control Log
              </strong>
              <span class="ctp-muted mono" style="font-size: 0.875rem;">
                {{ currentTrack.name }} • {{ raceState.weatherLabel }}
              </span>
            </div>

            <div class="race-log-box" tabindex="0" aria-label="Race Control Log">
              <div v-if="raceLog.length === 0" class="ctp-muted">
                READY — PRESS START RACE.
              </div>
              <div v-for="entry in raceLog" :key="entry.id" class="log-row">
                <span class="ctp-muted" style="font-size: 0.875rem; flex-shrink: 0;">[{{ entry.time }}]</span>
                <strong style="font-size: 0.875rem; flex-shrink: 0; color: var(--ctp-rosewater);">L{{ String(entry.lap).padStart(2, '0') }}</strong>
                <strong
                  style="font-size: 0.875rem; min-width: 72px; flex-shrink: 0;"
                  :style="{
                    color:
                      entry.category === 'DSQ' || entry.category === 'DNF' || entry.category === 'INJURY'
                        ? '#e05252'
                        : entry.category === 'RAIN'
                          ? '#5b9dd9'
                          : entry.category === 'FINISH'
                            ? '#4cc38a'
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
        </div>
        </div>
      </template>

      <!-- RESPONSIVE STANDINGS & GARAGE -->
      <template v-else>
        <h1 class="sr-only">2027 Formula 1 Constructors &amp; Drivers Standings</h1>
        <div class="f1-standings-split">
          <article class="ctp-card">
            <h2 class="f1-display no-margin f1-section-h2" style="margin-bottom: 8px; color: var(--ctp-rosewater);">
              Constructors Championship
            </h2>
            <div class="standings-table-wrap">
              <table class="border no-space standings-table" style="font-size: 0.875rem;">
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
                    <td :style="{ color: TEAM_DISPLAY_COLORS[t.id] || t.color, fontWeight: 700, cursor: 'pointer' }" @click="openTeamModal(t.id)">
                      {{ t.name }}
                    </td>
                    <td class="mono">{{ t.car.avg }}</td>
                    <td class="mono" :style="{ color: healthColor(t.engineHealth) }">{{ t.engineHealth.toFixed(1) }}%</td>
                    <td class="mono" style="font-weight: 600;">{{ t.points }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>

          <article class="ctp-card">
            <h2 class="f1-display no-margin f1-section-h2" style="margin-bottom: 8px; color: var(--ctp-rosewater);">
              Drivers Championship
            </h2>
            <div class="standings-table-wrap" tabindex="0" aria-label="Drivers Championship Standings" style="max-height: 360px; overflow-y: auto;">
              <table class="border no-space standings-table" style="font-size: 0.875rem;">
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
                      <span v-if="d.injured" class="status-badge" style="background: #e05252; color: #0b0b0c;">Injured</span>
                      <span v-else class="status-badge" style="background: #4cc38a; color: #0b0b0c;">FIT</span>
                    </td>
                    <td class="mono" style="font-weight: 600;">{{ d.seasonPoints }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>
        </div>

        <!-- OFFICIAL FIA GRAND PRIX & SPRINT POINTS TABLES -->
        <article class="ctp-card small-padding">
          <div class="row wrap middle-align" style="justify-content: space-between; gap: 8px;">
            <strong class="f1-display" style="color: var(--ctp-rosewater); font-size: 0.875rem;">
              Official Championship Points System
            </strong>
            <span class="ctp-muted mono" style="font-size: 0.875rem;">
              GP (P11–22: 0 pts) • Sprint (P9–22: 0 pts)
            </span>
          </div>
          <div class="f1-standings-split" style="margin-top: 8px;">
            <div class="ctp-crust" style="padding: 8px 8px;">
              <div style="font-weight: 600; font-size: 0.875rem; color: var(--ctp-red); margin-bottom: 4px;">
                Grand Prix (Sunday Race)
              </div>
              <div class="row wrap mono" style="gap: 6px; font-size: 0.875rem;">
                <span v-for="(pts, idx) in GP_POINTS_TABLE" :key="`gp-pt-${idx}`">
                  P{{ idx + 1 }}: <strong>{{ pts }}</strong>
                </span>
              </div>
            </div>
            <div class="ctp-crust" style="padding: 8px 8px;">
              <div style="font-weight: 600; font-size: 0.875rem; color: var(--ctp-peach); margin-bottom: 4px;">
                Sprint (Saturday Race — 10 Sprint Rounds)
              </div>
              <div class="row wrap mono" style="gap: 6px; font-size: 0.875rem;">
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
              <h2 class="f1-display no-margin f1-section-h2" :style="{ color: TEAM_DISPLAY_COLORS[t.id] || t.color }">{{ t.name }}</h2>
              <span class="ctp-muted" style="font-size: 0.875rem;">Click car to rotate</span>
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
                  <div style="font-weight: 600;">{{ d.name }}</div>
                  <div class="mono" style="color: var(--ctp-red); font-size: 0.875rem; margin-bottom: 4px;">OVR {{ d.ratings.overall }}</div>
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
      v-if="!isTrackFullscreen"
      class="mono ctp-muted"
      style="text-align: center; font-size: 0.875rem; padding: 8px 16px 16px; opacity: 0.85;"
    >
      2027 Formula 1 Strategy &amp; Telemetry Simulator • Build {{ APP_VERSION }}
    </footer>

    <!-- READ-ONLY VERTICAL-STACK INSPECTION MODALS -->
    <div v-if="inspectModal" class="ctp-modal-backdrop" @click.self="closeModal">
      <dialog open class="ctp-dialog" @keydown.esc="closeModal">
      <!-- READ-ONLY FULL-BODY DRIVER TELEMETRY (UP-TO-DOWN STATS LIST) -->
      <div v-if="inspectModal.type === 'driver' && modalDriver">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 8px;">
          <div>
            <h2 class="f1-display no-margin f1-section-h2">{{ modalDriver.name }}</h2>
            <div
              class="ctp-muted"
              style="font-size: 0.875rem; cursor: pointer;"
              @click="openTeamModal(modalDriver.teamId)"
            >
              D{{ modalDriver.seat }} • <span :style="{ color: TEAM_DISPLAY_COLORS[modalDriver.teamId] || modalDriver.teamColor, fontWeight: 700 }">{{ modalDriver.team }}</span>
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
              <strong class="mono" style="font-size: 0.875rem;">
                E {{ modalDriver.telemetry.entryKmh }} / A {{ modalDriver.telemetry.apexKmh }} / X {{ modalDriver.telemetry.exitKmh }} km/h
              </strong>
            </div>
            <div v-if="modalDriver.telemetry" class="stat-row">
              <span class="ctp-muted">Powertrain / ERS</span>
              <strong class="mono" style="font-size: 0.875rem;">
                G{{ modalDriver.telemetry.gear || 1 }} • {{ modalDriver.telemetry.rpm || 4800 }} RPM • ERS {{ modalDriver.telemetry.ersPct ?? 100 }}%
              </strong>
            </div>
            <div v-if="modalDriver.telemetry" class="stat-row">
              <span class="ctp-muted">Thermals / Mass</span>
              <strong class="mono" style="font-size: 0.875rem;">
                {{ modalDriver.telemetry.tireTempC ?? 86 }}°C • {{ modalDriver.telemetry.fuelKg ?? 104 }}kg • {{ modalDriver.telemetry.latG ?? 0 }}G
              </strong>
            </div>
            <div v-if="modalDriver.injured" class="stat-row">
              <span class="ctp-muted">Injury</span>
              <strong style="color: var(--ctp-red); font-size: 0.875rem;">{{ modalDriver.injuryNote }}</strong>
            </div>
            <div v-for="sf in DRIVER_STAT_FIELDS" :key="sf.key" class="stat-row">
              <span class="ctp-muted">{{ sf.label }}</span>
              <strong class="mono">{{ modalDriver.ratings[sf.key] }}</strong>
            </div>
          </div>
        </div>

        <div v-if="modalDriverChart" class="telemetry-chart-box">
          <div class="row middle-align" style="justify-content: space-between; margin-bottom: 4px;">
            <span class="ctp-muted mono" style="font-size: 0.875rem;">
              {{ currentTrack.name }} Corner Telemetry Trace (Entry → Apex → Exit)
            </span>
            <span class="mono" style="font-size: 0.875rem; color: var(--ctp-rosewater);">
              Top {{ modalDriverChart.trace.topKmh }} • Apex {{ modalDriverChart.trace.apexKmh }} km/h
            </span>
          </div>
          <svg viewBox="0 0 240 76" width="100%" height="76" style="display: block;">
            <polyline
              :points="modalDriverChart.basePoints"
              fill="none"
              stroke="#38383c"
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
          <div class="ctp-muted" style="font-size: 0.875rem; margin-top: 4px;">
            {{ modalDriver.style?.summary }}
          </div>
        </div>
      </div>

      <!-- READ-ONLY TEAM CAR MODAL (CLICK CAR IMAGE TO ROTATE + VERTICAL STATS LIST) -->
      <div v-else-if="inspectModal.type === 'team' && modalTeam">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 8px;">
          <div>
            <h2 class="f1-display no-margin f1-section-h2" :style="{ color: TEAM_DISPLAY_COLORS[modalTeam.id] || modalTeam.color }">{{ modalTeam.name }}</h2>
            <span class="ctp-muted" style="font-size: 0.875rem;">Click car image to change angle ({{ liveryModalAngle }})</span>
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
            <strong class="mono">
              {{ modalTeam.engineHealth.toFixed(1) }}% • PU #{{ modalTeam.enginesUsed || 1 }}/{{ MAX_SEASON_ENGINES }}
            </strong>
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
            {{ (modalTeam.enginesUsed || 1) >= MAX_SEASON_ENGINES ? `Replace PU (+${EXTRA_ENGINE_GRID_PENALTY} Grid)` : 'Repair PU' }}
          </button>
        </div>
      </div>

      <!-- CIRCUIT FEATURES MODAL (VERTICAL STACK) -->
      <div v-else-if="inspectModal.type === 'track'">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 8px;">
          <div>
            <h2 class="f1-display no-margin f1-section-h2">{{ currentTrack.name }}</h2>
            <div class="ctp-muted" style="font-size: 0.875rem;">{{ currentTrack.location }}, {{ currentTrack.country }}</div>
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

        <div class="row wrap tiny-margin" style="justify-content: space-between; gap: 6px; margin-inline: 0 !important;">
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
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 8px;">
          <div class="row middle-align" style="gap: 8px;">
            <img :src="modalTire.image" :alt="modalTire.name" style="width: 40px; height: 40px; object-fit: contain;" />
            <h2 class="f1-display no-margin f1-section-h2" :style="{ color: modalTire.color }">Pirelli {{ modalTire.name }}</h2>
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
          <div class="ctp-muted" style="font-size: 0.875rem; margin-bottom: 6px;">
            Switch tire for <strong>{{ modalDriver.name }}</strong>{{ modalDriver.frontWingDamage ? ' (Also replaces damaged Front Wing)' : '' }}:
          </div>
          <div class="row wrap" style="gap: 8px;">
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

      <!-- INTERACTIVE VISUAL CALENDAR DATE-RANGE PICKER MODAL -->
      <div v-else-if="inspectModal.type === 'calendarDate' && activePickerRound">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 8px;">
          <div>
            <h2 class="f1-display no-margin f1-section-h2" style="color: var(--ctp-rosewater);">
              R{{ String(activePickerRound.round).padStart(2, '0') }} • {{ activePickerRound.name }}
            </h2>
            <div class="mono ctp-muted" style="font-size: 0.875rem;">
              Selected: <strong style="color: var(--ctp-text);">{{ calPickerStart }}</strong> to <strong style="color: var(--ctp-text);">{{ calPickerEnd }}</strong>
            </div>
          </div>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>

        <div class="row wrap middle-align" style="justify-content: space-between; gap: 6px; margin-bottom: 8px;">
          <div class="row" style="gap: 4px;">
            <button
              type="button"
              class="small"
              :class="calPickerMode === 'weekend' ? 'primary' : 'border'"
              style="padding: 0 8px; font-size: 0.875rem;"
              @click="calPickerMode = 'weekend'; calPickerAwaitingEnd = false"
            >
              3-Day GP (Fri–Sun)
            </button>
            <button
              type="button"
              class="small"
              :class="calPickerMode === 'range' ? 'primary' : 'border'"
              style="padding: 0 8px; font-size: 0.875rem;"
              @click="calPickerMode = 'range'; calPickerAwaitingEnd = false"
            >
              Custom Range
            </button>
          </div>
          <span v-if="calPickerMode === 'range' && calPickerAwaitingEnd" class="mono" style="font-size: 0.875rem; color: var(--ctp-yellow);">
            Click end date...
          </span>
        </div>

        <div class="cal-nav-bar">
          <button type="button" class="small border" style="padding: 0 8px;" aria-label="Previous Month" @click="shiftCalendarMonth(-1)">
            <i class="tiny">chevron_left</i>
          </button>
          <div class="cal-nav-selects">
            <div class="cal-nav-month">
              <GameSelect
                v-model="calPickerMonth"
                :options="monthSelectOptions"
                aria-label="Calendar Month"
                compact
              />
            </div>
            <div class="cal-nav-year">
              <GameSelect
                v-model="calPickerYear"
                :options="yearSelectOptions"
                aria-label="Calendar Year"
                compact
              />
            </div>
          </div>
          <button type="button" class="small border" style="padding: 0 8px;" aria-label="Next Month" @click="shiftCalendarMonth(1)">
            <i class="tiny">chevron_right</i>
          </button>
        </div>

        <div class="cal-grid-weekdays mono">
          <span>Mon</span>
          <span>Tue</span>
          <span>Wed</span>
          <span>Thu</span>
          <span class="wknd">Fri</span>
          <span class="wknd">Sat</span>
          <span class="wknd">Sun</span>
        </div>

        <div class="cal-grid-days">
          <template v-for="cell in calendarGridCells" :key="cell.key">
            <span v-if="cell.empty" class="cal-day-pad" />
            <button
              v-else
              type="button"
              class="cal-day-btn mono"
              :class="{
                weekend: cell.isWeekendDay,
                'in-range': cell.inRange,
                'is-start': cell.isStart,
                'is-end': cell.isEnd,
                occupied: Boolean(cell.otherRound),
              }"
              :title="cell.otherRound ? `${cell.iso} (${cell.otherRound})` : cell.iso"
              @click="handleCalendarDayClick(cell.iso)"
            >
              <span>{{ cell.day }}</span>
              <span v-if="cell.otherRound" class="cal-day-tag">{{ cell.otherRound }}</span>
            </button>
          </template>
        </div>

        <div class="cal-modal-footer">
          <div class="cal-modal-dates">
            <input
              type="date"
              :value="calPickerStart"
              aria-label="Start Date"
              class="cal-iso-input mono"
              @change="commitCalendarDateRange($event.target.value, calPickerEnd)"
            />
            <span class="ctp-muted" style="font-size: 0.875rem;">to</span>
            <input
              type="date"
              :value="calPickerEnd"
              aria-label="End Date"
              class="cal-iso-input mono"
              @change="commitCalendarDateRange(calPickerStart, $event.target.value)"
            />
          </div>
          <button type="button" class="small primary" @click="closeModal">Done</button>
        </div>
      </div>

      <!-- F1 RULES & WEEKEND EXPLAINED MODAL -->
      <div v-else-if="inspectModal.type === 'rules'">
        <div class="row middle-align" style="justify-content: space-between; margin-bottom: 8px;">
          <h2 class="f1-display no-margin f1-section-h2" style="color: var(--ctp-rosewater);">F1 Explained — Rules &amp; Weekend Format</h2>
          <button type="button" class="small border" @click="closeModal"><i class="tiny">close</i></button>
        </div>
        <div class="stat-stack" style="gap: 8px;">
          <div
            v-for="rule in F1_RULES_EXPLAINED"
            :key="rule.title"
            class="ctp-crust"
            style="padding: 8px 12px;"
          >
            <div style="font-weight: 600; font-size: 0.875rem; color: var(--ctp-red); margin-bottom: 4px;">
              {{ rule.title }}
            </div>
            <div class="ctp-muted" style="font-size: 0.875rem; line-height: 1.4;">
              {{ rule.body }}
            </div>
          </div>
        </div>
      </div>
    </dialog>
    </div>
  </div>
</template>
