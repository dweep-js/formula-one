<script setup>
import { computed, ref, watch } from 'vue'
import { TEAM_COLORS, TEAM_TEXT_COLORS, TIRE_LIST, buildCircuitGeometry } from './data/f1Data.js'
import { useF1Sim } from './composables/useF1Sim.js'

const {
  tracks,
  TIRES,
  calendar,
  activeRoundIndex,
  currentCalendarEntry,
  sessionType,
  activeLaps,
  selectedTrackFolder,
  currentTrack,
  playerTeamId,
  playerTeam,
  playerDrivers,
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
  calculateEffectiveEngine,
  expectedRaceEngineWear,
} = useF1Sim()

const ANGLES = ['right', 'front', 'left']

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

const mapZoomed = ref(false)
const zoomFollowDriverId = ref(null)
const camCenter = ref({ x: 80, y: 45 })
const teamAngleMap = ref({})
const liveryModalAngle = ref('right')
const inspectModal = ref(null) // { type: 'driver' | 'team' | 'track' | 'tire', ... }
const calendarImportText = ref('')
const calendarImportStatus = ref('')
const newCalendarTrackFolder = ref(tracks[0]?.folder || 'India')

const DRY_TIRES = TIRE_LIST.filter((t) => ['soft', 'medium', 'hard'].includes(t.id))
const WET_TIRES = TIRE_LIST.filter((t) => ['intermediate', 'wet'].includes(t.id))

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

const circuitGeom = computed(() =>
  buildCircuitGeometry(currentTrack.value?.route || [], currentTrack.value),
)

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
  return trackCarsOverlay.value.find((c) => c.id === leaderId) || trackCarsOverlay.value[0] || { x: 80, y: 45 }
})

const atSameStartPoint = computed(() => !raceState.running && raceState.elapsedSec === 0)

const visibleMapCars = computed(() => {
  if (atSameStartPoint.value) {
    return trackCarsOverlay.value.slice(-1)
  }
  return trackCarsOverlay.value
})

watch(
  [zoomedTargetCar, mapZoomed],
  ([car, zoomed]) => {
    if (!zoomed || !car) {
      camCenter.value = { x: 80, y: 45 }
      return
    }
    const alpha = 0.22
    camCenter.value = {
      x: camCenter.value.x + (car.x - camCenter.value.x) * alpha,
      y: camCenter.value.y + (car.y - camCenter.value.y) * alpha,
    }
  },
  { immediate: true },
)

const svgViewBox = computed(() => {
  if (!mapZoomed.value) return '0 0 160 90'
  const vw = 68
  const vh = 38.25
  const vx = Math.max(0, Math.min(160 - vw, camCenter.value.x - vw / 2))
  const vy = Math.max(0, Math.min(90 - vh, camCenter.value.y - vh / 2))
  return `${vx.toFixed(2)} ${vy.toFixed(2)} ${vw} ${vh}`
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
  return TIRES[inspectModal.value.tireId] || TIRES.medium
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

function toggleMapZoom(carId = null) {
  if (carId) {
    zoomFollowDriverId.value = carId
    mapZoomed.value = true
    return
  }
  mapZoomed.value = !mapZoomed.value
  if (!mapZoomed.value) {
    zoomFollowDriverId.value = null
  }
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

          <span class="mono ctp-muted" style="font-size: 0.78rem;">
            L{{ raceState.currentLap }}/{{ activeLaps }} • {{ raceState.weatherLabel }}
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
                    <div class="mono" style="font-size: 0.75rem; color: var(--ctp-rosewater); margin-bottom: 0.5rem;">
                      OVR {{ d.ratings.overall }}
                    </div>

                    <div class="ctp-muted" style="font-size: 0.7rem; margin-bottom: 0.25rem;">Normal Tire</div>
                    <div class="row wrap" style="gap: 0.35rem; margin-bottom: 0.5rem;">
                      <button
                        v-for="tire in DRY_TIRES"
                        :key="tire.id"
                        type="button"
                        class="tire-wheel-btn"
                        :class="{ active: d.normalTire === tire.id }"
                        :title="tire.name"
                        @click="setDriverStrategyTires(d.id, { normalTire: tire.id })"
                      >
                        <img :src="tire.image" :alt="tire.name" />
                      </button>
                    </div>

                    <div class="ctp-muted" style="font-size: 0.7rem; margin-bottom: 0.25rem;">Rain Tire</div>
                    <div class="row wrap" style="gap: 0.35rem;">
                      <button
                        v-for="tire in WET_TIRES"
                        :key="tire.id"
                        type="button"
                        class="tire-wheel-btn"
                        :class="{ active: d.wetTire === tire.id }"
                        :title="tire.name"
                        @click="setDriverStrategyTires(d.id, { wetTire: tire.id })"
                      >
                        <img :src="tire.image" :alt="tire.name" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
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

        <!-- 3D CIRCUIT MAP + 22 GRID ORDER -->
        <div class="f1-race-split">
          <div
            class="track-stage"
            :class="{ wet: raceState.trackWetness >= 22, zoomed: mapZoomed }"
            title="Click track map to toggle camera zoom"
            @click="toggleMapZoom()"
          >
            <svg class="track-overlay-3d" :viewBox="svgViewBox" preserveAspectRatio="xMidYMid meet">
              <defs>
                <pattern id="trackGrid3d" width="10" height="10" patternUnits="userSpaceOnUse">
                  <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#1e1928" stroke-width="0.25" />
                </pattern>
                <radialGradient id="circuitGroundGlow" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stop-color="#2a2030" stop-opacity="0.55" />
                  <stop offset="65%" stop-color="#15121d" stop-opacity="0.3" />
                  <stop offset="100%" stop-color="#0b0b12" stop-opacity="0" />
                </radialGradient>
                <filter id="carShadow" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow dx="0.3" dy="0.7" stdDeviation="0.4" flood-color="#000000" flood-opacity="0.75" />
                </filter>
              </defs>

              <rect x="0" y="0" width="160" height="90" fill="url(#trackGrid3d)" />
              <ellipse cx="80" cy="45" rx="72" ry="38" fill="url(#circuitGroundGlow)" />
              <ellipse cx="80" cy="45" rx="64" ry="33" fill="none" stroke="#2c2233" stroke-width="0.35" stroke-dasharray="2 2" />
              <ellipse cx="80" cy="45" rx="46" ry="23" fill="none" stroke="#271f2f" stroke-width="0.3" />
              <line x1="80" y1="4" x2="80" y2="86" stroke="#231c29" stroke-width="0.25" />
              <line x1="8" y1="45" x2="152" y2="45" stroke="#231c29" stroke-width="0.25" />

              <polyline
                v-if="circuitGeom.paddockPoints"
                :points="circuitGeom.paddockPoints"
                fill="none"
                stroke="#31293c"
                stroke-width="2.4"
                stroke-linecap="square"
              />
              <polyline
                v-if="circuitGeom.grandstandPoints"
                :points="circuitGeom.grandstandPoints"
                fill="none"
                stroke="#3f2735"
                stroke-width="2.2"
                stroke-dasharray="2.4 0.8"
              />
              <polyline
                v-if="circuitGeom.pitLanePoints"
                :points="circuitGeom.pitLanePoints"
                fill="none"
                stroke="#585b70"
                stroke-width="0.95"
                stroke-dasharray="1.2 0.8"
              />

              <path
                v-if="circuitGeom.pathD"
                :d="circuitGeom.pathD"
                transform="translate(0, 3.3)"
                fill="none"
                stroke="#07070c"
                stroke-width="4.9"
                stroke-linejoin="round"
                stroke-linecap="round"
              />
              <path
                v-if="circuitGeom.pathD"
                :d="circuitGeom.pathD"
                transform="translate(0, 1.7)"
                fill="none"
                stroke="#362430"
                stroke-width="4.5"
                stroke-linejoin="round"
                stroke-linecap="round"
              />
              <path
                v-if="circuitGeom.pathD"
                :d="circuitGeom.pathD"
                fill="none"
                stroke="#f38ba8"
                stroke-opacity="0.65"
                stroke-width="4.4"
                stroke-dasharray="1.5 1.5"
                stroke-linejoin="round"
              />
              <path
                v-if="circuitGeom.pathD"
                :d="circuitGeom.pathD"
                fill="none"
                stroke="#45475a"
                stroke-width="4.0"
                stroke-linejoin="round"
                stroke-linecap="round"
              />
              <path
                v-if="circuitGeom.pathD"
                :d="circuitGeom.pathD"
                fill="none"
                :stroke="raceState.trackWetness >= 22 ? '#23314d' : '#252738'"
                stroke-width="2.9"
                stroke-linejoin="round"
                stroke-linecap="round"
              />

              <polyline
                v-for="seg in circuitGeom.drsSegments"
                :key="`drs-${seg.zone}`"
                :points="seg.points"
                fill="none"
                stroke="#a6e3a1"
                stroke-opacity="0.9"
                stroke-width="0.95"
                stroke-linecap="round"
              />

              <g v-for="sec in circuitGeom.sectorMarkers" :key="sec.label">
                <line :x1="sec.x1" :y1="sec.y1" :x2="sec.x2" :y2="sec.y2" stroke="#f9e2af" stroke-width="0.55" stroke-opacity="0.8" />
                <text :x="sec.lx" :y="sec.ly" fill="#f9e2af" font-size="2.2" font-weight="700" text-anchor="middle">
                  {{ sec.label }}
                </text>
              </g>

              <g v-for="det in circuitGeom.drsDetections" :key="`det-${det.zone}`">
                <line :x1="det.x" :y1="det.y" :x2="det.ox" :y2="det.oy" stroke="#a6e3a1" stroke-width="0.35" />
                <circle :cx="det.x" :cy="det.y" r="0.9" fill="#a6e3a1" stroke="#11111b" stroke-width="0.25" />
                <text :x="det.ox" :y="det.oy" fill="#a6e3a1" font-size="2.1" font-weight="700" text-anchor="middle">
                  DRS{{ det.zone }}
                </text>
              </g>

              <g v-if="circuitGeom.speedTrap">
                <line
                  :x1="circuitGeom.speedTrap.gx1"
                  :y1="circuitGeom.speedTrap.gy1"
                  :x2="circuitGeom.speedTrap.gx2"
                  :y2="circuitGeom.speedTrap.gy2"
                  stroke="#f38ba8"
                  stroke-width="0.7"
                />
                <circle :cx="circuitGeom.speedTrap.x" :cy="circuitGeom.speedTrap.y" r="1.0" fill="#f38ba8" stroke="#11111b" stroke-width="0.3" />
                <text :x="circuitGeom.speedTrap.ox" :y="circuitGeom.speedTrap.oy" fill="#f38ba8" font-size="2.2" font-weight="700" text-anchor="middle">
                  ST
                </text>
              </g>

              <line
                v-if="circuitGeom.startLine"
                :x1="circuitGeom.startLine.x1"
                :y1="circuitGeom.startLine.y1"
                :x2="circuitGeom.startLine.x2"
                :y2="circuitGeom.startLine.y2"
                stroke="#f5e0dc"
                stroke-width="0.95"
                stroke-linecap="round"
              />

              <!-- Cars at Start/Finish (single clean marker when all 22 sit at 0.0, all 22 spread cleanly after start!) -->
              <g
                v-for="car in visibleMapCars"
                :key="car.id"
                :opacity="car.status === 'DNF' || car.status === 'DSQ' ? 0.35 : 1"
                @click.stop="toggleMapZoom(car.id)"
              >
                <rect
                  v-if="car.injured && car.status !== 'DSQ'"
                  :x="car.x - 3.9"
                  :y="car.y - 2.0"
                  width="7.8"
                  height="4.0"
                  rx="0.7"
                  fill="none"
                  stroke="#fab387"
                  stroke-width="0.45"
                  stroke-dasharray="1.0 0.6"
                />
                <g
                  :transform="`translate(${car.x.toFixed(2)}, ${car.y.toFixed(2)})`"
                  filter="url(#carShadow)"
                >
                  <rect
                    x="-3.3"
                    y="-1.5"
                    width="6.6"
                    height="3.0"
                    rx="0.45"
                    :fill="car.status === 'DNF' || car.status === 'DSQ' ? '#45475a' : car.color"
                    stroke="#11111b"
                    stroke-width="0.35"
                  />
                  <rect
                    v-if="car.seat === 2"
                    x="-3.3"
                    y="-1.5"
                    width="0.95"
                    height="3.0"
                    rx="0.2"
                    :fill="car.accent"
                  />
                  <text
                    x="0.2"
                    y="0.72"
                    :fill="car.status === 'DNF' || car.status === 'DSQ' ? '#cdd6f4' : car.textColor"
                    font-size="2.0"
                    font-weight="800"
                    font-family="'Chakra Petch', ui-monospace, monospace"
                    text-anchor="middle"
                  >
                    {{ car.shortName }}
                  </text>
                </g>
                <text
                  v-if="atSameStartPoint"
                  :x="car.x + 4.4"
                  :y="car.y + 0.7"
                  fill="#f5e0dc"
                  font-size="1.9"
                  font-weight="700"
                >
                  22 GRID
                </text>
              </g>
            </svg>

            <div class="track-hud-bar mono">
              <span>
                <i class="tiny" style="color: var(--ctp-red);">{{ mapZoomed ? 'zoom_out' : 'zoom_in' }}</i>
                {{ mapZoomed ? `2.4× (${zoomedTargetCar.shortName})` : 'Click map to zoom 3D' }}
              </span>
              <button type="button" class="small border" style="padding: 0 0.45rem;" @click.stop="openTrackModal">
                <i class="tiny">info</i> Track
              </button>
            </div>
          </div>

          <div class="timing-aside">
            <div class="row middle-align" style="justify-content: space-between; padding: 0.1rem 0.3rem 0.35rem;">
              <strong class="f1-display" style="font-size: 0.84rem; color: var(--ctp-rosewater);">22 Grid Order</strong>
              <span class="ctp-muted" style="font-size: 0.7rem;">Click car or driver</span>
            </div>

            <div
              v-for="d in sortedStandings"
              :key="d.id"
              class="timing-item"
              :style="d.teamId === playerTeamId ? { backgroundColor: 'rgba(243, 139, 168, 0.1)' } : {}"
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
                  @click="openTeamModal(d.teamId)"
                >
                  {{ d.name.split(/\s+/).pop().slice(0, 3).toUpperCase() }}
                </span>
                <span
                  style="font-size: 0.8rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 118px; min-width: 0; cursor: pointer;"
                  @click="openDriverModal(d.id)"
                >
                  {{ d.name }}
                </span>
              </div>

              <div class="row middle-align" style="gap: 0.3rem; flex-shrink: 0;">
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

        <!-- RACE CONTROL EVENT LOG -->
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
                    entry.category === 'DSQ' || entry.category === 'INJURY'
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
                  <div class="mono" style="color: var(--ctp-red); font-size: 0.78rem;">OVR {{ d.ratings.overall }}</div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </template>
    </main>

    <!-- READ-ONLY VERTICAL-STACK INSPECTION MODALS -->
    <dialog v-if="inspectModal" open class="ctp-dialog" @keydown.esc="closeModal">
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
              <span class="ctp-muted">Position</span>
              <strong class="mono">{{ ordinal(modalDriver.position) }}</strong>
            </div>
            <div class="stat-row">
              <span class="ctp-muted">Status</span>
              <strong class="mono" :style="{ color: modalDriver.injured ? 'var(--ctp-red)' : 'var(--ctp-text)' }">
                {{ modalDriver.status }}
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
            <span class="ctp-muted">Wear / Lap</span>
            <strong class="mono">{{ modalTire.wearPerLap }}%</strong>
          </div>
        </div>

        <div v-if="modalDriver" class="small-margin" style="margin-inline: 0 !important;">
          <div class="ctp-muted" style="font-size: 0.76rem; margin-bottom: 0.35rem;">
            Switch tire for <strong>{{ modalDriver.name }}</strong>:
          </div>
          <div class="row wrap" style="gap: 0.45rem;">
            <button
              v-for="tire in TIRE_LIST"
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
    </dialog>
  </div>
</template>
