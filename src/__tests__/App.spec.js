import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../App.vue'
import { parseToon } from '../utils/toon.js'
import {
  calculateEffectiveEngine,
  expectedRaceEngineWear,
  clampStat,
  getSectorColor,
  GP_POINTS_TABLE,
  SPRINT_POINTS_TABLE,
  useF1Sim,
} from '../composables/useF1Sim.js'
import {
  computeGearAndRpm,
  createF1CannonWorld,
  stepF1CannonRaceWorld,
  stepF1VehiclePhysics,
  stepTireThermalModel,
} from '../physics/f1PhysicsEngine.js'
import {
  CIRCUIT_TIRE_DEGRADATION,
  classifyDriverStyle,
  generateStyleCornerTrace,
  getCircuitProfile,
  getCircuitTireProfile,
} from '../data/circuitPhysics.js'
import { buildCommentaryLine } from '../data/commentary.js'
import { getRegionalBackdrop, getTrackElevationAt } from '../data/regionalBackdrops.js'
import { MAX_CAR_LATERAL_WORLD, sample3DCircuitPoint } from '../data/circuit3d.js'

describe('TOON parser', () => {
  it('parses nested objects, lists, and tabular arrays', () => {
    const parsed = parseToon(`
id: bahrain
turns: 15
rain:
  chance: "Near 0, under 5%"
  min_percent: 0
  max_percent: 5
drivers[2]:
  - Max_Verstappen
  - Lee_Hyun_Seo
sectors[2]{sector,color,turns}:
  1,red,T01-T04
  2,blue,T05-T11
`)
    expect(parsed.id).toBe('bahrain')
    expect(parsed.turns).toBe(15)
    expect(parsed.rain.chance).toBe('Near 0, under 5%')
    expect(parsed.drivers).toEqual(['Max_Verstappen', 'Lee_Hyun_Seo'])
    expect(parsed.sectors).toHaveLength(2)
    expect(parsed.sectors[1].color).toBe('blue')
  })
})

describe('Engine durability trade-off', () => {
  it('keeps optimal engine performance for 7-8 races while scaling race wear upward with durability', () => {
    const lowDurPower = calculateEffectiveEngine(94, 0, 100)
    const highDurPower = calculateEffectiveEngine(94, 100, 100)
    expect(highDurPower).toBeLessThan(lowDurPower)
    expect(expectedRaceEngineWear(0)).toBe(8.5)
    expect(expectedRaceEngineWear(100)).toBe(11.5)
    expect(expectedRaceEngineWear(100)).toBeGreaterThan(expectedRaceEngineWear(0))
    // After 7-8 races at default 50% durability (~10%/race -> ~20-30% health), power remains >=98.5% optimal
    const after7RacesHealth = 100 - expectedRaceEngineWear(50) * 7
    const after8RacesHealth = 100 - expectedRaceEngineWear(50) * 8
    expect(after7RacesHealth).toBeGreaterThanOrEqual(20)
    expect(after8RacesHealth).toBeGreaterThanOrEqual(20)
    expect(calculateEffectiveEngine(94, 50, after8RacesHealth)).toBeGreaterThanOrEqual(
      calculateEffectiveEngine(94, 50, 100) * 0.985,
    )
  })
})

describe('2027 Calendar & Editable Line-Up / Stats', () => {
  it('loads 24 rounds from 2027 calendar with Sprint weekends and homologation flag', () => {
    const sim = useF1Sim()
    expect(sim.calendar.value).toHaveLength(24)
    expect(sim.calendar.value[0].trackFolder).toBe('Bahrain')
    expect(sim.calendar.value[0].sprint).toBe(true)
    expect(sim.calendar.value[0].date).toBe('2027-03-12 to 2027-03-14')
    expect(sim.calendar.value[1].sprint).toBe(false)
    expect(sim.calendar.value[16].trackFolder).toBe('Istanbul')
    expect(sim.calendar.value[16].homologationPending).toBe(true)
    expect(sim.calendar.value[23].trackFolder).toBe('Abu_Dhabi')
    expect(sim.calendar.value[23].sprint).toBe(true)

    expect(sim.sessionType.value).toBe('SPRINT')
    sim.nextRound()
    expect(sim.activeRoundIndex.value).toBe(0)
    expect(sim.sessionType.value).toBe('GP')
    sim.nextRound()
    expect(sim.activeRoundIndex.value).toBe(1)
    expect(sim.sessionType.value).toBe('GP')
  })

  it('imports custom calendar text and allows adding/reordering rounds', () => {
    const sim = useF1Sim()
    const res = sim.importCalendarText(`
      S 01 APRIL 02-04 ROUND 1 MELBOURNE AUSTRALIA
      02 SEPTEMBER 03-05 ROUND 2 MONZA ITALY S
    `)
    expect(res.count).toBe(2)
    expect(sim.calendar.value).toHaveLength(2)
    expect(sim.calendar.value[0].trackFolder).toBe('Australia')
    expect(sim.calendar.value[0].sprint).toBe(true)
    expect(sim.calendar.value[1].trackFolder).toBe('Italy')
    expect(sim.calendar.value[1].sprint).toBe(true)
  })

  it('matches default 2027 line-up, clamps editable stats to max 100, and swaps seats', () => {
    const sim = useF1Sim()
    const mercDrivers = sim.driverStates.value
      .filter((d) => d.teamId === 'mercedes_amg_petronas')
      .sort((a, b) => a.seat - b.seat)
    expect(mercDrivers.map((d) => [d.seat, d.name, d.number])).toEqual([
      [1, 'Lewis Hamilton', 44],
      [2, 'Zacharie Gauthier', 8],
    ])
    const ferDrivers = sim.driverStates.value
      .filter((d) => d.teamId === 'scuderia_ferrari')
      .sort((a, b) => a.seat - b.seat)
    expect(ferDrivers.map((d) => [d.seat, d.name, d.number])).toEqual([
      [1, 'Charles Leclerc', 16],
      [2, 'Isabella Ferrari', 41],
    ])

    expect(clampStat(150)).toBe(100)
    expect(clampStat(-5)).toBe(1)

    sim.updateCarStat('mercedes_amg_petronas', 'aero', 140)
    expect(sim.teamStates.mercedes_amg_petronas.car.aero).toBe(100)

    const lewis = mercDrivers[0]
    sim.updateDriverStat(lewis.id, 'pace', 125)
    expect(lewis.ratings.pace).toBe(100)

    sim.swapDriverSeat(lewis.id, 'scuderia_ferrari', 1)
    expect(lewis.teamId).toBe('scuderia_ferrari')
    expect(lewis.seat).toBe(1)

    sim.resetLineupAndStats()
    expect(lewis.teamId).toBe('mercedes_amg_petronas')
    expect(lewis.seat).toBe(1)
  })

  it('starts all 22 cars at the exact same Start/Finish line point (0.0)', () => {
    const sim = useF1Sim()
    expect(sim.driverStates.value.every((d) => d.progress === 0)).toBe(true)
  })
})

describe('App', () => {
  it('renders mobile-responsive hero start screen, square tire selectors with details, and same-point start', async () => {
    const wrapper = mount(App)
    expect(wrapper.text()).not.toContain('F1 2027')
    expect(wrapper.find('.f1-hero-banner').exists()).toBe(true)
    expect(wrapper.find('.f1-team-grid').exists()).toBe(true)
    expect(wrapper.findAll('button.tire-wheel-btn').length).toBeGreaterThanOrEqual(10)
    expect(wrapper.text()).toContain('Pirelli Compound Specifications')
    expect(wrapper.text()).toContain('88–108°C')
    expect(wrapper.findAll('input.f1-slider')).toHaveLength(1)
    expect(wrapper.findAll('img.driver-fullbody-md')).toHaveLength(2)

    // Selector-first sliders: pick Edit Ratings & Line-Up -> only selected target sliders appear
    const editBtn = wrapper.findAll('button').find((b) => b.text().includes('Edit Ratings & Line-Up'))
    await editBtn.trigger('click')
    expect(wrapper.findAll('input.f1-slider')).toHaveLength(3)

    // Clicking Start Race directly inside Setup sends user straight to live Race view
    const startBtn = wrapper.findAll('button').find((b) => b.text().includes('Start Race'))
    await startBtn.trigger('click')
    expect(wrapper.find('header select').exists()).toBe(false)
    expect(wrapper.find('.f1-race-split').exists()).toBe(true)
    expect(wrapper.text()).toContain('Race Control Log')
    expect(wrapper.text()).toContain('LIGHTS OUT')
    expect(wrapper.findAll('.team-tla-badge')).toHaveLength(22)

    // Pause race & reset grid -> single clean starting marker at 0.0 (22 GRID)
    const pauseBtn = wrapper.findAll('button').find((b) => b.text().includes('Pause'))
    await pauseBtn.trigger('click')
    await wrapper.find('button[title="Reset Grid"]').trigger('click')
    expect(wrapper.text()).toContain('22 GRID')

    // Single speed selector cycles cleanly
    const speedBtn = wrapper.find('button[title="Click to cycle simulation speed"]')
    expect(speedBtn.text()).toContain('1×')
    await speedBtn.trigger('click')
    expect(speedBtn.text()).toContain('2×')

    // Clicking the 3D track map or bottom-left camera icon cycles camera angles without showing the current camera angle text
    expect(wrapper.find('svg.track-overlay-3d').attributes('viewBox')).toBe('0 0 160 90')
    const camCycleBtn = wrapper.find('.track-hud-bar .cam-cycle-btn')
    expect(camCycleBtn.exists()).toBe(true)
    expect(camCycleBtn.text()).not.toContain('3D TV')
    expect(camCycleBtn.text()).not.toContain('Overhead')
    expect(wrapper.findAll('.track-hud-bar button')).toHaveLength(1) // cam-cycle-btn only (Track info button removed)
    await camCycleBtn.trigger('click')
    expect(wrapper.find('.track-stage.zoomed').exists()).toBe(true)
    expect(camCycleBtn.text()).not.toContain('Heli')
    await camCycleBtn.trigger('click')
    expect(wrapper.find('.track-stage.cam-chase').exists()).toBe(true)
    expect(camCycleBtn.text()).not.toContain('Chase')
    await camCycleBtn.trigger('click')
    expect(wrapper.find('.track-stage.cam-topdown').exists()).toBe(true)
    await camCycleBtn.trigger('click')
    expect(wrapper.find('.track-stage.cam-trackside').exists()).toBe(true)

    // Clicking TLA rectangle opens Team modal starting on (right) & rotates through front -> left -> top
    await wrapper.find('.team-tla-badge').trigger('click')
    expect(wrapper.find('dialog.ctp-dialog').exists()).toBe(true)
    expect(wrapper.text()).toContain('(right)')
    await wrapper.find('dialog .car-livery-stage').trigger('click')
    expect(wrapper.text()).toContain('(front)')
    await wrapper.find('dialog .car-livery-stage').trigger('click')
    expect(wrapper.text()).toContain('(left)')
    await wrapper.find('dialog .car-livery-stage').trigger('click')
    expect(wrapper.text()).toContain('(top)')
    expect(wrapper.findAll('dialog .stat-row').length).toBeGreaterThanOrEqual(5)

    // Clicking a grid-order row selects that driver and spectates them in every camera angle
    await wrapper.find('dialog button').trigger('click')
    expect(wrapper.find('dialog').exists()).toBe(false)
    const spectateRow = wrapper.find('.timing-item.spectate-row')
    await spectateRow.trigger('click')
    expect(spectateRow.classes()).toContain('spectating')
    expect(wrapper.find('.track-stage').classes()).toContain('cam-chase')
    expect(wrapper.find('.spectate-telemetry').exists()).toBe(true)
    await wrapper.find('.track-hud-bar .cam-cycle-btn').trigger('click')
    expect(wrapper.find('.track-stage.cam-topdown').exists()).toBe(true)
    expect(wrapper.find('.spectate-telemetry').exists()).toBe(true)
    wrapper.unmount()
  })
})

describe('Driver Styles, Telemetry Curves & Safety Car Physics', () => {
  it('classifies drivers realistically into Aggressive, Defensive / Smooth, and Pace with complete ratings', () => {
    const sim = useF1Sim()
    for (const d of sim.driverStates.value) {
      expect(d.ratings.late_braking).toBeGreaterThanOrEqual(1)
      expect(d.ratings.corner_entry).toBeGreaterThanOrEqual(1)
      expect(d.ratings.tire_mgmt).toBeGreaterThanOrEqual(1)
      expect(['aggressive', 'defensive', 'pace']).toContain(d.style.id)
    }

    const max = sim.driverStates.value.find((d) => d.id === 'max_verstappen')
    const perez = sim.driverStates.value.find((d) => d.id === 'sergio_perez')
    const hamilton = sim.driverStates.value.find((d) => d.id === 'lewis_hamilton')
    const leclerc = sim.driverStates.value.find((d) => d.id === 'charles_leclerc')

    expect(max.style.id).toBe('aggressive')
    expect(max.style.tier).toBe('High')
    expect(perez.style.id).toBe('defensive')
    expect(hamilton.style.id).toBe('defensive')
    expect(leclerc.style.id).toBe('pace')

    // Editing stats updates role & telemetry dynamically; override works too
    const oc = sim.driverStates.value.find((d) => d.id === 'lee_hyun_seo')
    sim.setDriverStyleOverride(oc.id, 'aggressive')
    expect(oc.style.id).toBe('aggressive')
    sim.setDriverStyleOverride(oc.id, 'auto')
    expect(classifyDriverStyle(oc.ratings).id).toBe(oc.style.id)

    const trace = generateStyleCornerTrace(max.ratings, sim.teamStates[max.teamId].car, getCircuitProfile('Bahrain'))
    expect(trace.apexKmh).toBeLessThan(trace.entryKmh)
    expect(trace.entryKmh).toBeLessThan(trace.topKmh)
  })

  it('integrates smooth longitudinal braking/acceleration without instant speed jumps and enforces Safety Car', () => {
    const sim = useF1Sim()
    sim.startRace()

    // First small step from standstill should accelerate smoothly (not jump straight to 325 km/h)
    sim.stepSimulation(0.05)
    const max = sim.driverStates.value.find((d) => d.id === 'max_verstappen')
    expect(max.speedKmh).toBeGreaterThan(0)
    expect(max.speedKmh).toBeLessThan(120)

    // Step across ~25 seconds of sim time (~130s race time) and verify realistic speed envelope
    let peakObservedKmh = 0
    for (let i = 0; i < 500; i++) {
      sim.stepSimulation(0.05)
      for (const d of sim.driverStates.value) {
        if (d.status === 'RACING') {
          peakObservedKmh = Math.max(peakObservedKmh, d.speedKmh)
        }
      }
    }
    expect(peakObservedKmh).toBeGreaterThan(200)
    expect(peakObservedKmh).toBeLessThanOrEqual(375)

    // Trigger Safety Car and verify pace governance & DRS disabled
    sim.triggerSafetyCar('Test barrier debris', 1.5)
    expect(sim.raceState.safetyCar).toBe(true)
    for (let i = 0; i < 40; i++) {
      sim.stepSimulation(0.05)
    }
    const racingLeader = sim.sortedStandings.value.find((d) => d.status === 'RACING')
    expect(racingLeader.drsActive).toBe(false)
    expect(racingLeader.speedKmh).toBeLessThanOrEqual(160)
    expect(sim.raceLog.value.some((l) => l.code === 'SAFETY CAR')).toBe(true)
    sim.pauseRace()
  })

  it('enforces Sprint weekend ONLY on 10 Sprint rounds, runs Practice/Quali, commentary, and front wing repairs', () => {
    const sim = useF1Sim()
    const sprintRounds = sim.calendar.value.filter((c) => c.sprint)
    expect(sprintRounds).toHaveLength(10)

    // Round 0 (Bahrain) is a Sprint weekend
    expect(sim.isSprintWeekend.value).toBe(true)
    expect(sim.weekendSchedule.value).toEqual(['FP1', 'SQ', 'SPRINT', 'QUALI', 'GP'])
    const sqReport = sim.runWeekendSession('SQ')
    expect(sqReport.stage).toBe('SQ')
    expect(sqReport.classification).toHaveLength(22)
    expect(sim.commentaryFeed.value[0].speaker.tag).toBe('Crofty')

    // Round 1 (Saudi Arabia) is a Normal GP weekend -> SQ and SPRINT must NOT run
    sim.selectCalendarRound(1)
    expect(sim.isSprintWeekend.value).toBe(false)
    expect(sim.weekendSchedule.value).toEqual(['FP1', 'FP2', 'FP3', 'QUALI', 'GP'])
    expect(sim.runWeekendSession('SQ')).toBeNull()
    sim.setSessionType('SPRINT')
    expect(sim.sessionType.value).toBe('GP')

    const fp2 = sim.runWeekendSession('FP2')
    expect(fp2.stage).toBe('FP2')
    const quali = sim.runWeekendSession('QUALI')
    expect(quali.stage).toBe('QUALI')
    expect(quali.classification[0].segment).toBe('Q3')

    // Race start triggers Crofty Lights Out commentary & Leader Lap Counter updates
    sim.startRace()
    expect(sim.commentaryFeed.value.some((c) => c.text.includes('lights out'))).toBe(true)

    // Front wing damage repairs during pit stop
    const leclerc = sim.driverStates.value.find((d) => d.id === 'charles_leclerc')
    leclerc.frontWingDamage = true
    leclerc.damagedLapsRemaining = 2.5
    sim.setDriverTire(leclerc.id, 'hard', true)
    expect(leclerc.status).toBe('PIT')
    for (let i = 0; i < 45; i++) {
      sim.stepSimulation(0.05)
    }
    expect(leclerc.frontWingDamage).toBe(false)
    expect(sim.raceState.currentLap).toBeGreaterThanOrEqual(1)
    sim.pauseRace()

    // Special Leclerc Monaco commentary check
    const monacoCall = buildCommentaryLine('CHECKERED_FLAG', {
      driverName: 'Charles Leclerc',
      trackName: 'Circuit de Monaco',
      teamName: 'Scuderia Ferrari',
    })
    expect(monacoCall.text).toContain('CHARLES LECLERC WINS THE MONACO GRAND PRIX')
  })

  it('renders Live Commentary, Leader Lap Counter, Weekend Schedule Bar, and Rules Modal', async () => {
    const wrapper = mount(App)
    expect(wrapper.find('.weekend-bar').exists()).toBe(true)
    expect(wrapper.find('.lap-counter-pill').exists()).toBe(true)

    // Open Rules modal
    const rulesBtn = wrapper.find('button[title="F1 Rules & Weekend Guide"]')
    await rulesBtn.trigger('click')
    expect(wrapper.text()).toContain('F1 Explained')
    expect(wrapper.text()).toContain('DNF vs DSQ')
    await wrapper.find('dialog button').trigger('click')

    // Start race -> verify Live Commentary, Leader Lap Counter, & Pit Wall Telemetry render
    const startBtn = wrapper.findAll('button').find((b) => b.text().includes('Start Race'))
    await startBtn.trigger('click')
    expect(wrapper.text()).toContain('Live Commentary (Crofty & Guests)')
    expect(wrapper.text()).toContain('lights out')
    expect(wrapper.text()).toContain('Leader lap')
    expect(wrapper.find('.f1-pitwall-grid').exists()).toBe(true)
    expect(wrapper.text()).toContain('OVERTAKE')
    const pauseBtn = wrapper.findAll('button').find((b) => b.text().includes('Pause'))
    await pauseBtn.trigger('click')
    wrapper.unmount()
  })

  it('models F1 rigid-body physics (ERS, fuel inertia, tire thermals, DRS drag, gears) and exact GP/Sprint points', () => {
    expect(GP_POINTS_TABLE).toEqual([25, 18, 15, 12, 10, 8, 6, 4, 2, 1])
    expect(SPRINT_POINTS_TABLE).toEqual([8, 7, 6, 5, 4, 3, 2, 1])

    expect(computeGearAndRpm(0).gear).toBe(1)
    expect(computeGearAndRpm(330).gear).toBe(8)

    // Light fuel car accelerates faster than heavy 104 kg fuel load car
    const lightCar = stepF1VehiclePhysics({
      currentSpeedKmh: 120,
      targetCornerKmh: 330,
      fuelKg: 5,
      dtRaceSec: 0.5,
    })
    const heavyCar = stepF1VehiclePhysics({
      currentSpeedKmh: 120,
      targetCornerKmh: 330,
      fuelKg: 104,
      dtRaceSec: 0.5,
    })
    expect(lightCar.speedKmh).toBeGreaterThan(heavyCar.speedKmh)
    expect(lightCar.massKg).toBeLessThan(heavyCar.massKg)

    // ERS harvests under braking and deploys in overtake mode on straight
    const regen = stepF1VehiclePhysics({
      currentSpeedKmh: 310,
      targetCornerKmh: 70,
      cornerPhase: 'BRAKING',
      ersBattery: 50,
      ersMode: 'harvest',
      dtRaceSec: 0.5,
    })
    expect(regen.ersBattery).toBeGreaterThan(50)
    expect(regen.longG).toBeLessThan(0)

    const deploy = stepF1VehiclePhysics({
      currentSpeedKmh: 220,
      targetCornerKmh: 335,
      cornerPhase: 'STRAIGHT',
      ersBattery: 80,
      ersMode: 'overtake',
      drsActive: true,
      dtRaceSec: 0.5,
    })
    expect(deploy.ersBattery).toBeLessThan(80)
    expect(deploy.ersPowerW).toBeGreaterThan(0)

    // Tire thermal window: optimal Soft (~98C) has higher thermal grip than cold Soft (~55C)
    const warmSoft = stepTireThermalModel({ tireId: 'soft', currentTempC: 98, dtRaceSec: 0.1 })
    const coldSoft = stepTireThermalModel({ tireId: 'soft', currentTempC: 55, dtRaceSec: 0.1 })
    expect(warmSoft.thermalGripMult).toBeGreaterThan(coldSoft.thermalGripMult)

    // Verify exact Sprint & GP points distribution for P1..P22
    const sim = useF1Sim()
    sim.setSessionType('SPRINT')
    sim.startRace()
    const totalSprintLaps = sim.activeLaps.value
    sim.sortedStandings.value.forEach((d, idx) => {
      d.progress = totalSprintLaps + (22 - idx) * 0.001
      d.status = 'FINISHED'
    })
    sim.stepSimulation(0.05)
    const sprintResults = sim.sortedStandings.value
    expect(sprintResults[0].seasonPoints).toBe(8)
    expect(sprintResults[7].seasonPoints).toBe(1)
    expect(sprintResults[8].seasonPoints).toBe(0)
    expect(sprintResults[21].seasonPoints).toBe(0)

    // Reset points & verify GP scoring (25..1 for P1..P10, 0 for P11..P22)
    sim.driverStates.value.forEach((d) => {
      d.seasonPoints = 0
    })
    sim.setSessionType('GP')
    sim.startRace()
    const totalGpLaps = sim.activeLaps.value
    sim.sortedStandings.value.forEach((d, idx) => {
      d.progress = totalGpLaps + (22 - idx) * 0.001
      d.status = 'FINISHED'
    })
    sim.stepSimulation(0.05)
    const gpResults = sim.sortedStandings.value
    expect(gpResults[0].seasonPoints).toBe(25)
    expect(gpResults[1].seasonPoints).toBe(18)
    expect(gpResults[2].seasonPoints).toBe(15)
    expect(gpResults[9].seasonPoints).toBe(1)
    expect(gpResults[10].seasonPoints).toBe(0)
    expect(gpResults[21].seasonPoints).toBe(0)
  })

  it('keeps Max Verstappen competitive for P1/podiums without stat changes and auto-pits player team', () => {
    const sim = useF1Sim()
    expect(sim.autoPitStrategy.value).toBe(true)

    // Verify Max's original stats in .toon were NOT altered
    const max = sim.driverStates.value.find((d) => d.id === 'max_verstappen')
    expect(max.ratings.overall).toBe(95)
    expect(max.ratings.pace).toBe(97)

    // Simulate 8 Sprint races across diverse circuits (Bahrain, Australia, Canada, Monaco, Great Britain, Italy, Brazil, Abu Dhabi)
    // Verify realistic IRL parity: multiple contenders win (>=3 winners) and Max does not sweep every race
    let maxPodiums = 0
    let maxWins = 0
    const winners = new Set()
    const sprintRounds = [0, 2, 6, 7, 9, 13, 20, 23]
    for (const rIdx of sprintRounds) {
      sim.selectCalendarRound(rIdx)
      sim.setSessionType('SPRINT')
      sim.startRace()
      sim.pauseRace()
      sim.raceState.paused = false
      let steps = 0
      while (!sim.raceState.finished && steps < 3000) {
        sim.stepSimulation(0.35)
        steps++
      }
      const p1 = sim.sortedStandings.value[0]
      winners.add(p1.id)
      if (p1.id === 'max_verstappen') maxWins++
      const maxRes = sim.sortedStandings.value.find((d) => d.id === 'max_verstappen')
      if (maxRes.status === 'FINISHED' && maxRes.position <= 3) maxPodiums++
    }
    expect(maxPodiums).toBeGreaterThanOrEqual(2)
    expect(maxWins).toBeLessThanOrEqual(5)
    expect(winners.size).toBeGreaterThanOrEqual(3)

    // Verify Auto Pit Strategy executes pit stop for player car when tire wear exceeds limit
    sim.selectCalendarRound(1)
    sim.startRace()
    sim.pauseRace()
    max.progress = 3.0
    max.tire = 'soft'
    max.tireWear = 72
    sim.stepSimulation(0.05)
    expect(max.status).toBe('PIT')
    expect(sim.physicsEngine).toBe('cannon-es')

    // Verify cannon-es rigid-body world simulates forces and real car-to-car contact impulses
    const worldState = createF1CannonWorld(5412, [
      { id: 'car_a', fuelKg: 50 },
      { id: 'car_b', fuelKg: 50 },
    ])
    expect(worldState.engine).toBe('cannon-es')
    const bodyA = worldState.bodies.get('car_a')
    const bodyB = worldState.bodies.get('car_b')
    bodyA.position.set(1000, 0, 0.45)
    bodyA.velocity.set(85, 0, 0)
    bodyA.lastSimProgress = 1000 / 5412
    bodyB.position.set(1006.5, 0, 0.45)
    bodyB.velocity.set(55, 0, 0)
    bodyB.lastSimProgress = 1006.5 / 5412
    const stepRes = stepF1CannonRaceWorld(
      worldState,
      [
        { id: 'car_a', active: true, status: 'RACING', progress: 1000 / 5412, targetCornerKmh: 310 },
        { id: 'car_b', active: true, status: 'RACING', progress: 1006.5 / 5412, targetCornerKmh: 200 },
      ],
      0.25,
    )
    expect(stepRes.collisions.length).toBeGreaterThanOrEqual(1)
    expect(stepRes.collisions[0].impactMs).toBeGreaterThan(1)
  }, 60000)

  it('configures per-circuit tire degradation, black 3D grid backdrop, true 3D tracks, and keeps cars strictly on track', async () => {
    const sim = useF1Sim()
    expect(sim.tracks.length).toBe(28)

    // Verify exact 24 calendar circuit tire degradation & expected lap life specs
    expect(Object.keys(CIRCUIT_TIRE_DEGRADATION).length).toBeGreaterThanOrEqual(24)
    expect(getCircuitTireProfile('Bahrain', 'soft')).toEqual({ wearPerLap: 3.3, expectedLaps: 18 })
    expect(getCircuitTireProfile('Bahrain', 'medium')).toEqual({ wearPerLap: 2.4, expectedLaps: 25 })
    expect(getCircuitTireProfile('Bahrain', 'hard')).toEqual({ wearPerLap: 1.8, expectedLaps: 33 })
    expect(getCircuitTireProfile('Saudi_Arabia', 'soft')).toEqual({ wearPerLap: 3.6, expectedLaps: 15 })
    expect(getCircuitTireProfile('Australia', 'soft')).toEqual({ wearPerLap: 5.0, expectedLaps: 12 })
    expect(getCircuitTireProfile('Canada', 'hard')).toEqual({ wearPerLap: 1.5, expectedLaps: 40 })
    expect(getCircuitTireProfile('Belgium', 'hard')).toEqual({ wearPerLap: 3.7, expectedLaps: 29 })
    expect(getCircuitTireProfile('Hungary', 'soft')).toEqual({ wearPerLap: 5.0, expectedLaps: 12 })
    expect(getCircuitTireProfile('Madring', 'hard')).toEqual({ wearPerLap: 2.0, expectedLaps: 28 })
    expect(getCircuitTireProfile('Istanbul', 'soft')).toEqual({ wearPerLap: 3.0, expectedLaps: 17 })
    expect(getCircuitTireProfile('USA', 'medium')).toEqual({ wearPerLap: 3.0, expectedLaps: 23 })
    expect(getCircuitTireProfile('Abu_Dhabi', 'soft')).toEqual({ wearPerLap: 3.5, expectedLaps: 13 })

    // Verify all 28 tracks have valid elevation profiles & black grid backdrop (no image bg)
    for (const track of sim.tracks) {
      const bg = getRegionalBackdrop(track.folder)
      expect(bg.stageCss).toBe('#06070c')
      expect(bg.stageCss).not.toContain('url(')
      const elev = getTrackElevationAt(track.folder, 0.35)
      expect(elev.normZ).toBeGreaterThanOrEqual(0)
      expect(elev.normZ).toBeLessThanOrEqual(1)
    }

    // Verify all 22 cars remain strictly on the 3D track path during racing & incidents
    sim.startRace()
    for (let i = 0; i < 120; i++) {
      sim.stepSimulation(0.2)
    }
    const model3d = sim.circuit3dModel.value
    expect(model3d.samples.length).toBeGreaterThan(100)
    for (const car of sim.trackCarsOverlay.value) {
      expect(Math.abs(car.lateralWorld)).toBeLessThanOrEqual(MAX_CAR_LATERAL_WORLD)
      const centerPt = sample3DCircuitPoint(model3d, car.progress, 0)
      const distFromCenterline = Math.hypot(car.wx - centerPt.wx, car.wy - centerPt.wy)
      expect(distFromCenterline).toBeLessThanOrEqual(MAX_CAR_LATERAL_WORLD + 0.05)
      expect(Math.abs(car.wz - centerPt.wz)).toBeLessThan(0.01)
    }
    sim.pauseRace()

    // Verify black 3D grid & true 3D polygon track rendering in DOM
    const wrapper = mount(App)
    expect(wrapper.text()).toContain('v1.4')
    expect(wrapper.text()).toContain('3.3%/L (~18L)')
    const raceBtn = wrapper.findAll('button').find((b) => b.text().includes('Race'))
    await raceBtn.trigger('click')

    const stage = wrapper.find('.track-stage')
    expect(stage.exists()).toBe(true)
    expect(stage.attributes('style') || '').not.toContain('gargantua')
    expect(wrapper.find('.black-grid-3d').exists()).toBe(true)
    expect(wrapper.findAll('.track-overlay-3d polygon').length).toBeGreaterThan(100)
    expect(wrapper.findAll('.track-overlay-3d image')).toHaveLength(0)
    expect(wrapper.find('.commentary-audio-btn').exists()).toBe(false)
    wrapper.unmount()
  })

  it('enforces DRS rules and no overtaking under yellow/red flags', () => {
    // 1. DRS is available to ALL drivers in Practice and Qualifying
    const sim = useF1Sim()
    const fp1 = sim.runWeekendSession('FP1')
    expect(fp1.drsAllDrivers).toBe(true)
    expect(fp1.classification.every((c) => c.drsOpen)).toBe(true)
    const quali = sim.runWeekendSession('QUALI')
    expect(quali.drsAllDrivers).toBe(true)
    expect(quali.classification.every((c) => c.drsOpen)).toBe(true)

    // 3. Race leader (P1) NEVER has DRS active; P2 within 1.0s in DRS zone CAN have DRS
    sim.startRace()
    sim.raceState.trackWetness = 0
    const p1 = sim.sortedStandings.value[0]
    const p2 = sim.sortedStandings.value[1]
    p1.progress = 2.05
    p1.speedKmh = 310
    p2.progress = 2.045 // ~0.4s behind P1 in DRS zone
    p2.speedKmh = 310
    sim.stepSimulation(0.05)
    expect(p1.drsActive).toBe(false)
    expect(p2.drsActive).toBe(true)

    // 4. NO overtaking under Yellow Flag or Red Flag
    const lockedOrderBefore = sim.sortedStandings.value.slice(0, 5).map((d) => d.id)
    sim.triggerYellowFlag('Sector 2 debris', 4.0)
    expect(sim.raceState.flagStatus).toBe('YELLOW')
    p2.speedKmh = 340
    p1.speedKmh = 120
    for (let i = 0; i < 20; i++) {
      sim.stepSimulation(0.05)
    }
    expect(p1.drsActive).toBe(false)
    expect(p2.drsActive).toBe(false)
    expect(sim.sortedStandings.value.slice(0, 5).map((d) => d.id)).toEqual(lockedOrderBefore)

    sim.triggerRedFlag('Heavy barrier impact', 4.0)
    expect(sim.raceState.flagStatus).toBe('RED')
    for (let i = 0; i < 10; i++) {
      sim.stepSimulation(0.05)
    }
    expect(sim.sortedStandings.value.slice(0, 5).map((d) => d.id)).toEqual(lockedOrderBefore)
    sim.clearFlags()
    expect(sim.raceState.flagStatus).toBe('GREEN')
    sim.pauseRace()
  })

  it('degrades pace over laps, resets pace after pit stop, keeps P1-P5 gaps realistic, and generates overtakes', () => {
    const sim = useF1Sim()
    sim.selectCalendarRound(0)
    sim.setSessionType('GP')
    sim.startRace()
    sim.raceState.trackWetness = 0

    // Compare straight-line speed at 0% vs 65% tire wear, then after pit reset
    const car = sim.driverStates.value[0]
    car.progress = 3.05
    car.tire = 'soft'
    car.tireWear = 0
    car.speedKmh = 290
    sim.stepSimulation(0.25)
    const freshKmh = car.speedKmh

    car.progress = 3.05
    car.tireWear = 68
    car.speedKmh = 290
    sim.stepSimulation(0.25)
    const wornKmh = car.speedKmh
    expect(wornKmh).toBeLessThan(freshKmh)

    // Pit stop resets tireWear to 0 and restores fresh pace
    sim.setDriverTire(car.id, 'soft', true)
    for (let i = 0; i < 12; i++) sim.stepSimulation(0.2)
    expect(car.status).toBe('RACING')
    expect(car.tireWear).toBeLessThan(5)

    // Simulate clean 120s GP start and verify realistic P1-P5 gaps (< 42s) and frequent overtakes (>= 15)
    sim.pauseRace()
    sim.setupGrid()
    sim.startRace()
    sim.raceState.trackWetness = 0
    for (let i = 0; i < 600; i++) {
      sim.stepSimulation(0.2)
    }
    const p5 = sim.sortedStandings.value[4]
    expect(p5.gapSec).toBeLessThanOrEqual(42)
    const passLogs = sim.raceLog.value.filter((l) => l.code === 'PASS' || l.code === 'DRS' || l.code === 'SWITCHBACK')
    expect(passLogs.length).toBeGreaterThanOrEqual(15)
    sim.pauseRace()
  })

  it('restores automatic ERS switching after manual override via auto button or re-click', () => {
    const sim = useF1Sim()
    sim.startRace()
    const pd = sim.playerDrivers.value[0]
    expect(pd.manualErsOverride).toBe(false)

    // Player switches from overtake -> balanced manually
    sim.setDriverErsMode(pd.id, 'balanced')
    expect(pd.manualErsOverride).toBe(true)
    expect(pd.ersMode).toBe('balanced')

    // Re-enabling via 'auto' restores automatic ERS control
    sim.setDriverErsMode(pd.id, 'auto')
    expect(pd.manualErsOverride).toBe(false)

    // With low battery, automatic control switches back to 'harvest' on step
    pd.ersBattery = 12
    sim.stepSimulation(0.05)
    expect(pd.ersMode).toBe('harvest')

    // Re-clicking an already-active manual mode also unlocks back to auto
    sim.setDriverErsMode(pd.id, 'balanced')
    expect(pd.manualErsOverride).toBe(true)
    sim.setDriverErsMode(pd.id, 'balanced')
    expect(pd.manualErsOverride).toBe(false)
    sim.pauseRace()
  })

  it('deploys Aston Martin / Mercedes Safety Car from pit lane, enforces 10-car-length rule, VSC ~60% speed, SC restarts, and extreme rain rules', () => {
    const sim = useF1Sim()
    sim.selectCalendarRound(0)
    sim.setSessionType('GP')
    sim.startRace()
    sim.raceState.trackWetness = 0

    // Advance into Lap 2 so cars are racing cleanly
    for (let i = 0; i < 40; i++) sim.stepSimulation(0.25)

    // 1. VSC slows cars to ~60% speed and disables overtaking / DRS
    sim.clearFlags()
    const orderBeforeVsc = sim.sortedStandings.value.slice(0, 5).map((d) => d.id)
    sim.triggerVsc('Heavy gravel & debris across Sector 2', 5.0, { force: true })
    expect(sim.raceState.vsc).toBe(true)
    for (let i = 0; i < 20; i++) sim.stepSimulation(0.15)
    const vscLeader = sim.sortedStandings.value[0]
    expect(vscLeader.drsActive).toBe(false)
    expect(vscLeader.speedKmh).toBeLessThanOrEqual(215)
    expect(sim.sortedStandings.value.slice(0, 5).map((d) => d.id)).toEqual(orderBeforeVsc)
    sim.clearFlags()
    expect(sim.raceState.vsc).toBe(false)

    // 2. Physical Safety Car (Aston Martin / Mercedes road car) exits pit lane & leader catches up
    sim.triggerSafetyCar('Debris on main straight', 2, { brandIndex: 0 })
    expect(sim.raceState.safetyCar).toBe(true)
    expect(sim.raceState.safetyCarBrand).toBe('Aston Martin Vantage')
    expect(sim.raceState.safetyCarPhase).toBe('PIT_EXIT')
    expect(sim.safetyCarOverlay.value?.active).toBe(true)
    for (let i = 0; i < 25; i++) sim.stepSimulation(0.2)
    expect(['PIT_EXIT', 'ON_TRACK']).toContain(sim.raceState.safetyCarPhase)
    expect(sim.raceState.safetyCarLeaderCaughtUp).toBe(true)

    // 3. 10 F1 car-length rule: driver who joined train and falls >10 car lengths (~55m) behind loses position
    const scOrder = sim.sortedStandings.value.filter((d) => d.status === 'RACING' || d.status === 'INJURED')
    const p1 = scOrder[0]
    const p2 = scOrder[1]
    const p3 = scOrder[2]
    p2.inScTrain = true
    p2.progress = p1.progress - 0.015 // > 80m (> 10 car lengths on 5.4km track)
    scOrder.slice(2).forEach((d, idx) => {
      d.progress = p2.progress - 0.002 * (idx + 1)
    })
    sim.stepSimulation(0.1)
    expect(sim.sortedStandings.value[1].id).toBe(p3.id)
    expect(sim.raceLog.value.some((l) => l.code === 'SC PENALTY')).toBe(true)

    // 4. Safety Car restart clears SC and opens restart surge window
    sim.raceState.safetyCarLapsLeft = 0.005
    sim.stepSimulation(0.25)
    expect(sim.raceState.safetyCar).toBe(false)
    expect(sim.raceState.flagStatus).toBe('GREEN')
    expect(sim.raceState.scRestartUntilSec).toBeGreaterThan(sim.raceState.elapsedSec)

    // 5. Red Flag stages Safety Car at pit exit and deploys it on automatic Red Flag clearance
    sim.triggerRedFlag('Heavy barrier repair', 0.4)
    expect(sim.raceState.flagStatus).toBe('RED')
    expect(sim.raceState.safetyCarPhase).toBe('PIT_EXIT')
    sim.stepSimulation(0.5)
    expect(sim.raceState.flagStatus).toBe('YELLOW')
    expect(sim.raceState.safetyCar).toBe(true)

    // 6. Heavy standing water (>= 92% wet) deploys SC and postpones race if < 50% distance
    sim.clearFlags()
    sim.raceState.trackWetness = 95
    for (let i = 0; i < 100; i++) {
      sim.raceState.rainTarget = 96
      sim.stepSimulation(0.25)
      if (sim.raceState.postponed) break
    }
    expect(sim.raceState.postponed).toBe(true)
    expect(sim.raceState.finished).toBe(true)
    expect(sim.driverStates.value.every((d) => d.seasonPoints === 0)).toBe(true)

    // 7. Heavy standing water after >= 50% distance concludes race under Safety Car with points
    sim.setupGrid()
    sim.startRace()
    const halfDist = sim.activeLaps.value * 0.6
    sim.sortedStandings.value.forEach((d, idx) => {
      d.progress = halfDist - idx * 0.002
      d.status = 'RACING'
    })
    sim.raceState.currentLap = Math.floor(halfDist) + 1
    sim.raceState.trackWetness = 95
    for (let i = 0; i < 100; i++) {
      sim.raceState.rainTarget = 96
      sim.stepSimulation(0.25)
      if (sim.raceState.finished) break
    }
    expect(sim.raceState.concludedUnderSC).toBe(true)
    expect(sim.raceState.postponed).toBe(false)
    expect(sim.sortedStandings.value[0].seasonPoints).toBe(25)
    sim.pauseRace()
  })

  it('caps race DNFs to 4 or 5 per race and makes Top 8 rare for sub-80 rating cars', () => {
    const sim = useF1Sim()
    expect(sim.MIN_RACE_DNF_LIMIT).toBe(4)
    expect(sim.MAX_RACE_DNF_LIMIT).toBe(5)
    expect(sim.SUB_80_CAR_RATING_THRESHOLD).toBe(80)
    expect(sim.SUB_80_CAR_TOP8_RARITY).toBeGreaterThan(0)
    expect(sim.SUB_80_CAR_TOP8_RARITY).toBeLessThan(0.05)

    // Verify per-race maxDnfs is 4 or 5 and never exceeded even under extreme PU wear / wet slicks
    sim.startRace()
    expect([4, 5]).toContain(sim.raceState.maxDnfs)
    Object.values(sim.teamStates).forEach((t) => {
      t.engineHealth = 1
    })
    sim.raceState.trackWetness = 85
    sim.raceState.rainTarget = 85
    sim.driverStates.value.forEach((d) => {
      d.progress = 1.5
      d.tire = 'soft'
    })
    for (let i = 0; i < 80; i++) {
      sim.stepSimulation(0.25)
    }
    const dnfCount = sim.driverStates.value.filter((d) => d.status === 'DNF').length
    expect(dnfCount).toBeLessThanOrEqual(sim.raceState.maxDnfs)
    expect(dnfCount).toBeLessThanOrEqual(5)
    sim.pauseRace()

    // Under normal circumstances (no rare breakthrough), sub-80 cars do not qualify in Top 8
    sim.setupGrid()
    sim.driverStates.value.forEach((d) => {
      d.sub80Breakthrough = false
    })
    const quali = sim.runWeekendSession('QUALI')
    const sub80Ids = new Set(['audi_revolut', 'cadillac', 'tgr_haas', 'aston_martin_aramco'])
    const nonRareTop8 = quali.classification.slice(0, 8).filter((row) => {
      const drv = sim.driverStates.value.find((d) => d.id === row.driverId)
      return sub80Ids.has(drv?.teamId) && !drv?.sub80Breakthrough
    })
    expect(nonRareTop8).toHaveLength(0)
  })

  it('supports calendar dropdowns, clickable stat edits, and fullscreen track mode with only commentator and grid order', async () => {
    const wrapper = mount(App)

    // Calendar settings use dropdowns for dates, circuits, and format
    const editBtn = wrapper.findAll('button').find((b) => b.text().includes('Edit Ratings & Line-Up'))
    await editBtn.trigger('click')

    // Clickable slider stat number opens inline numeric input
    const statBtn = wrapper.find('.stat-num-btn')
    expect(statBtn.exists()).toBe(true)
    await statBtn.trigger('click')
    const statInput = wrapper.find('input.stat-num-input')
    expect(statInput.exists()).toBe(true)
    await statInput.setValue('88')
    await statInput.trigger('keydown.enter')
    expect(wrapper.find('input.stat-num-input').exists()).toBe(false)

    const calBtn = wrapper.findAll('button').find((b) => b.text().trim() === 'Calendar')
    await calBtn.trigger('click')
    expect(wrapper.findAll('.cal-rounds-list .cal-round-card').length).toBeGreaterThanOrEqual(1)
    expect(wrapper.findAll('.game-select-trigger').length).toBeGreaterThanOrEqual(2)
    const calDateBtn = wrapper.find('.cal-date-btn')
    expect(calDateBtn.exists()).toBe(true)
    await calDateBtn.trigger('click')
    expect(wrapper.find('.cal-grid-days').exists()).toBe(true)
    expect(wrapper.findAll('.cal-grid-days .cal-day-btn').length).toBeGreaterThanOrEqual(28)
    await wrapper.find('.cal-grid-days .cal-day-btn').trigger('click')
    await wrapper.find('dialog button[class*="primary"]').trigger('click')

    // Start race and toggle fullscreen -> only track, Live Commentary, and 22 Grid Order visible
    const startBtn = wrapper.findAll('button').find((b) => b.text().includes('Start Race'))
    await startBtn.trigger('click')
    const fsBtn = wrapper.find('.track-fullscreen-btn')
    expect(fsBtn.exists()).toBe(true)
    await fsBtn.trigger('click')

    expect(wrapper.find('.f1-race-fullscreen-shell.is-fullscreen').exists()).toBe(true)
    expect(wrapper.find('header.f1-header').exists()).toBe(false)
    expect(wrapper.find('.f1-podium-grid').exists()).toBe(false)
    expect(wrapper.find('.f1-pitwall-grid').exists()).toBe(false)
    expect(wrapper.find('.track-hud-bar').text()).not.toContain('Track')
    expect(wrapper.findAll('.track-hud-bar button')).toHaveLength(1) // only cam-cycle-btn; Track info button removed in fullscreen
    expect(wrapper.text()).toContain('Live Commentary (Crofty & Guests)')
    expect(wrapper.text()).toContain('Grid order')
    expect(wrapper.text()).not.toContain('Race Control Log')
    wrapper.unmount()

    // Mobile viewports zoom the 3D track much closer instead of showing the entire track
    const origInnerWidth = window.innerWidth
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 })
      window.dispatchEvent(new Event('resize'))
      const mobileWrapper = mount(App)
      const mStartBtn = mobileWrapper.findAll('button').find((b) => b.text().includes('Start Race'))
      await mStartBtn.trigger('click')
      const mobileFirstSeg = mobileWrapper.find('svg.track-overlay-3d polygon')
      const pts = (mobileFirstSeg.attributes('points') || '')
        .trim()
        .split(/\s+/)
        .map((p) => p.split(',').map(Number))
      const segSpan =
        pts.length >= 2
          ? Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])
          : 0
      // On 390px mobile, zoomed broadcast projection makes road width ~16 SVG units (vs ~3.6 on desktop)
      expect(segSpan).toBeGreaterThan(8)
      mobileWrapper.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: origInnerWidth })
      window.dispatchEvent(new Event('resize'))
    }
  })

  it('enforces Yellow, Red, Green, Black, and Blue Flag rules including give-place-back and +5s/+10s backmarker penalties', () => {
    const sim = useF1Sim()
    sim.setupGrid()
    sim.driverStates.value.forEach((d) => {
      d.status = 'RACING'
    })

    // Yellow flag with sector + accidental overtake must give the place back
    sim.triggerYellowFlag('Gravel on track', 5.0, { lapFrac: 0.45, hazardKind: 'gravel' })
    expect(sim.raceState.flagStatus).toBe('YELLOW')
    expect(sim.raceState.flagSector).toBe(2)
    const p1 = sim.driverStates.value[0]
    const p2 = sim.driverStates.value[1]
    p1.progress = 2.45
    p1.speedKmh = 95
    p2.progress = 2.4496 // fast car right behind in the S2 Yellow Flag zone when Yellow falls
    p2.speedKmh = 330
    sim.stepSimulation(0.25)
    expect(p2.progress).toBeLessThan(p1.progress)

    // Green flag clears hazard
    sim.clearFlags()
    expect(sim.raceState.flagStatus).toBe('GREEN')

    // Red flag pauses racing, stages Safety Car, forbids overtaking, and resumes via SC
    sim.triggerRedFlag('Serious crash on track', 1.0, { lapFrac: 0.15, hazardKind: 'crash_on_track' })
    expect(sim.raceState.flagStatus).toBe('RED')
    sim.stepSimulation(0.2)
    expect(p1.speedKmh).toBe(0)
    sim.clearFlags()

    // Black flag disqualifies driver
    const targetBlack = sim.driverStates.value[2]
    sim.issueBlackFlag(targetBlack, 'unsafe car violation', 3)
    expect(targetBlack.status).toBe('DSQ')

    // Blue flag: leading faster car approaching backbencher -> +5s ignore or +10s willful obstruction
    sim.raceState.elapsedSec = 20
    const leaderCar = sim.driverStates.value[0]
    const lappedDef = sim.driverStates.value[20]
    leaderCar.progress = 3.01
    lappedDef.progress = 2.03
    lappedDef.styleOverride = 'defensive'
    lappedDef.style = { ...lappedDef.style, id: 'defensive' }
    lappedDef.lateralOffset = leaderCar.lateralOffset
    lappedDef.penaltySec = 0
    for (let i = 0; i < 12; i++) {
      lappedDef.progress = 2.025
      leaderCar.progress = 3.01
      lappedDef.lateralOffset = leaderCar.lateralOffset
      sim.stepSimulation(0.25)
    }
    expect(lappedDef.penaltySec).toBeGreaterThanOrEqual(10)
  })

  it('enforces off-track warnings (3 -> +3s on 4th), +5s corner cutting, +10s brake-check crash penalty, and +15 grid penalty beyond 3 engines', () => {
    const sim = useF1Sim()
    sim.setupGrid()
    sim.driverStates.value.forEach((d) => {
      d.status = 'RACING'
    })

    // 1-3 minor off-track warnings -> 0s; 4th -> +3s
    const dOff = sim.driverStates.value[0]
    sim.issueOffTrackInfringement(dOff, { cornerCut: false, lapNum: 2 })
    sim.issueOffTrackInfringement(dOff, { cornerCut: false, lapNum: 3 })
    sim.issueOffTrackInfringement(dOff, { cornerCut: false, lapNum: 4 })
    expect(dOff.trackLimitWarnings).toBe(3)
    expect(dOff.penaltySec).toBe(0)
    sim.issueOffTrackInfringement(dOff, { cornerCut: false, lapNum: 5 })
    expect(dOff.penaltySec).toBe(3)

    // Corner cutting -> +5s immediately
    const dCut = sim.driverStates.value[1]
    dCut.progress = 2.0
    sim.issueOffTrackInfringement(dCut, { cornerCut: true, lapNum: 3 })
    expect(dCut.penaltySec).toBe(5)

    // Brake check mistake causing 3 cars to crash & retire -> +10s penalty + 3 DNFs + Red Flag
    const faultCar = sim.driverStates.value[2]
    const trailing = [sim.driverStates.value[3], sim.driverStates.value[4], sim.driverStates.value[5]]
    const crashed = sim.triggerBrakeCheckMistake(faultCar, trailing, 6)
    expect(crashed).toBe(3)
    expect(faultCar.penaltySec).toBe(10)
    expect(trailing.every((x) => x.status === 'DNF')).toBe(true)
    expect(sim.raceState.flagStatus).toBe('RED')

    // Extra engine beyond 3 per season -> +15 place grid penalty
    sim.runWeekendSession('QUALI')
    const poleCar = sim.sortedStandings.value[0]
    const poleTeamId = poleCar.teamId
    for (let pu = 2; pu <= 4; pu++) {
      sim.teamStates[poleTeamId].engineHealth = 40
      sim.repairEngine(poleTeamId, { driverId: poleCar.id })
    }
    const newGridPos = sim.driverStates.value.find((x) => x.id === poleCar.id).gridPos
    expect(newGridPos).toBe(16)
  })

  it('tracks F1 sector colors (purple, green, yellow, grey) and Fastest Lap without requiring 3 purple sectors', async () => {
    // 1) Pure color-rule unit assertions
    expect(getSectorColor(null, null, null)).toBe('grey')
    expect(getSectorColor(undefined, 28.5, 28.2)).toBe('grey')
    expect(getSectorColor(28.2, 28.2, 28.2)).toBe('purple') // session fastest (and PB)
    expect(getSectorColor(28.4, 28.4, 28.2)).toBe('green') // driver's own PB, not session fastest
    expect(getSectorColor(28.7, 28.4, 28.2)).toBe('yellow') // slower than driver's own PB

    // 2) Driver D wins Fastest Lap with 0 purple sectors (Driver A/B/C hold purple S1/S2/S3)
    const laps = [
      { id: 'A', s: [28.0, 34.5, 30.5] }, // 93.0s, purple S1
      { id: 'B', s: [28.4, 34.0, 30.5] }, // 92.9s, purple S2
      { id: 'C', s: [28.4, 34.4, 30.0] }, // 92.8s, purple S3
      { id: 'D', s: [28.1, 34.1, 30.1] }, // 92.3s, 0 purple sectors -> Fastest Lap!
    ]
    const sessionBest = [0, 1, 2].map((i) => Math.min(...laps.map((l) => l.s[i])))
    const dLap = laps[3]
    const dColors = [0, 1, 2].map((i) => getSectorColor(dLap.s[i], dLap.s[i], sessionBest[i]))
    expect(dColors).toEqual(['green', 'green', 'green'])
    const totalTimes = laps.map((l) => ({ id: l.id, total: l.s[0] + l.s[1] + l.s[2] }))
    totalTimes.sort((x, y) => x.total - y.total)
    expect(totalTimes[0].id).toBe('D')

    // 3) Live race simulation: grey -> S1 -> S2 -> S3 -> Lap 2 reset + Fastest Lap progression
    const sim = useF1Sim()
    sim.setupGrid()
    sim.driverStates.value.forEach((d) => {
      d.status = 'RACING'
      expect(d.sectorColors).toEqual(['grey', 'grey', 'grey'])
    })

    // Step until leader crosses S1 (~0.333 lap)
    let safetyCounter = 0
    while ((sim.raceLeader.value?.progress || 0) < 0.36 && safetyCounter < 120) {
      sim.stepSimulation(0.25)
      safetyCounter++
    }
    const leaderAfterS1 = sim.raceLeader.value
    expect(leaderAfterS1.sectors[0]).toBeGreaterThan(5)
    expect(leaderAfterS1.sectors[1]).toBeNull()
    expect(leaderAfterS1.sectors[2]).toBeNull()
    expect(['purple', 'green']).toContain(leaderAfterS1.sectorColors[0])
    expect(leaderAfterS1.sectorColors[1]).toBe('grey')
    expect(leaderAfterS1.sectorColors[2]).toBe('grey')

    // Step across 2+ full laps so standing-start Lap 1 is beaten by flying Lap 2
    while ((sim.raceLeader.value?.progress || 0) < 2.25 && safetyCounter < 450) {
      sim.stepSimulation(0.25)
      safetyCounter++
    }
    expect(sim.raceState.sessionBestSectors.every((s) => Number.isFinite(s) && s > 5)).toBe(true)
    expect(sim.raceState.fastestLap).not.toBeNull()
    expect(sim.raceState.fastestLap.lapTime).toBeGreaterThan(20)
    expect(sim.raceState.fastestLapHistory.length).toBeGreaterThanOrEqual(2)
    const flHolders = sim.driverStates.value.filter((d) => d.hasFastestLap)
    expect(flHolders).toHaveLength(1)
    expect(flHolders[0].id).toBe(sim.raceState.fastestLap.driverId)

    // 4) Weekend QUALI report also populates S1/S2/S3 sector colors and Fastest Lap
    const qualiReport = sim.runWeekendSession('QUALI')
    expect(qualiReport.sessionBestSectors).toHaveLength(3)
    expect(qualiReport.fastestLap?.driverId).toBe(qualiReport.classification[0].driverId)
    expect(qualiReport.classification[0].isFastestLap).toBe(true)
    expect(qualiReport.classification[0].sectorColors).toHaveLength(3)

    // 5) UI renders Fastest Lap banner, pitwall sector strip & sector micro-bars on timing tower
    const wrapper = mount(App)
    const startBtn = wrapper.findAll('button').find((b) => b.text().includes('Start Race'))
    await startBtn.trigger('click')
    const pauseBtn = wrapper.findAll('button').find((b) => b.text().includes('Pause'))
    await pauseBtn.trigger('click')
    await wrapper.find('button[title="Reset Grid"]').trigger('click')
    expect(wrapper.find('.timing-fastest-bar').exists()).toBe(true)
    expect(wrapper.find('.timing-fastest-bar').text()).toContain('NO LAP SET')
    expect(wrapper.findAll('.pitwall-sector-strip')).toHaveLength(2)
    expect(wrapper.findAll('.timing-item .sector-bars')).toHaveLength(22)
    expect(wrapper.findAll('.timing-item .sector-bar.sec-grey').length).toBe(66)
    wrapper.unmount()
  })
})
