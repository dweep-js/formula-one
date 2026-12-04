import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import App from '../App.vue'
import { parseToon } from '../utils/toon.js'
import {
  calculateEffectiveEngine,
  expectedRaceEngineWear,
  clampStat,
  useF1Sim,
} from '../composables/useF1Sim.js'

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
  it('reduces engine power at high durability and keeps race wear within 15-20%', () => {
    const lowDurPower = calculateEffectiveEngine(94, 0, 100)
    const highDurPower = calculateEffectiveEngine(94, 100, 100)
    expect(highDurPower).toBeLessThan(lowDurPower)
    expect(expectedRaceEngineWear(0)).toBe(20)
    expect(expectedRaceEngineWear(100)).toBe(15)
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
  it('renders mobile-responsive hero start screen, strictly circular tire wheels, and same-point start', async () => {
    const wrapper = mount(App)
    expect(wrapper.text()).not.toContain('F1 2027')
    expect(wrapper.find('.f1-hero-banner').exists()).toBe(true)
    expect(wrapper.find('.f1-team-grid').exists()).toBe(true)
    expect(wrapper.findAll('button.tire-wheel-btn').length).toBeGreaterThanOrEqual(10)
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

    // Clicking the 3D track map toggles camera zoom
    expect(wrapper.find('svg.track-overlay-3d').attributes('viewBox')).toBe('0 0 160 90')
    await wrapper.find('.track-stage').trigger('click')
    expect(wrapper.find('.track-stage.zoomed').exists()).toBe(true)

    // Clicking TLA rectangle opens Team modal starting on (right) & rotates on click
    await wrapper.find('.team-tla-badge').trigger('click')
    expect(wrapper.find('dialog.ctp-dialog').exists()).toBe(true)
    expect(wrapper.text()).toContain('(right)')
    await wrapper.find('dialog .car-livery-stage').trigger('click')
    expect(wrapper.text()).toContain('(front)')
    expect(wrapper.findAll('dialog .stat-row').length).toBeGreaterThanOrEqual(5)

    // Clicking driver name opens READ-ONLY full-body modal with vertical stat rows (zero sliders)
    await wrapper.find('.timing-item span[style*="cursor: pointer"]').trigger('click')
    expect(wrapper.find('dialog img.driver-fullbody-lg').exists()).toBe(true)
    expect(wrapper.findAll('dialog .stat-row').length).toBeGreaterThanOrEqual(9)
    expect(wrapper.findAll('dialog input.f1-slider')).toHaveLength(0)
    wrapper.unmount()
  })
})
