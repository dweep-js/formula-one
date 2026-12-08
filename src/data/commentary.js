/**
 * Live F1 Broadcast Commentary Engine
 * Lead: David Croft (Crofty)
 * Guest / Co-Commentators: Anthony Davidson (Ant), Martin Brundle (Brundle), Karun Chandhok (Karun)
 */

export const COMMENTATORS = {
  crofty: { id: 'crofty', name: 'David Croft', tag: 'Crofty', color: '#e05252' },
  ant: { id: 'ant', name: 'Anthony Davidson', tag: 'Ant', color: '#6fa8d6' },
  brundle: { id: 'brundle', name: 'Martin Brundle', tag: 'Brundle', color: '#d9a441' },
  karun: { id: 'karun', name: 'Karun Chandhok', tag: 'Karun', color: '#4cc38a' },
}

export const F1_RULES_EXPLAINED = [
  {
    title: 'Grand Prix Weekend Structure (14 Rounds)',
    body: 'Standard weekends follow 5 sessions: Free Practice 1 (FP1), Free Practice 2 (FP2), Free Practice 3 (FP3), Qualifying (Q1/Q2/Q3), and the full-distance Sunday Grand Prix.',
  },
  {
    title: 'Sprint Weekend Structure (10 Sprint Rounds Only)',
    body: 'Only the 10 designated Sprint circuits run the Sprint format: FP1 (single practice), Sprint Qualifying (SQ shootout), the Sprint Race (top 8 score 8-7-6-5-4-3-2-1 pts), Grand Prix Qualifying (QUALI), and the Sunday Grand Prix (top 10 score 25-18-15-12-10-8-6-4-2-1 pts).',
  },
  {
    title: 'Qualifying Knockout Format (Q1 / Q2 / Q3)',
    body: '22 cars enter Q1; the slowest 5 are eliminated (P18–P22). 17 advance to Q2; the slowest 7 are eliminated (P11–P17). The top 10 fight for Pole Position in Q3.',
  },
  {
    title: 'DNF vs DSQ (Black Flag)',
    body: 'DNF (Did Not Finish) happens frequently in F1 from rain spin-outs, kerb crashes, barrier collisions, or mechanical failures. DSQ (Disqualification / Black Flag) is rare and issued by Race Control only for serious rule violations such as ignoring repeated track-limit penalties or driving an unsafe car.',
  },
  {
    title: 'Track Recovery & Front Wing Damage',
    body: 'Drivers who slip off-track or ride a kerb without a terminal impact recover and rejoin the race. Minor contact can damage the front wing (~9% pace loss), which mechanics replace during a pit stop (+3.5s) to restore full downforce.',
  },
  {
    title: 'DRS: Practice/Quali vs Race Leader Rule',
    body: 'DRS is available to ALL drivers during Free Practice (FP1/FP2/FP3) and Qualifying (SQ/QUALI). In Sprint & Grand Prix races, DRS is disabled for the P1 race leader — they can only get DRS by dropping back to P2 and staying within 1.0s of the new leader.',
  },
  {
    title: 'Track Limits, Corner Cutting & Penalties (+3s / +5s / +10s / +15 Grid)',
    body: 'Minor off-track excursions receive 3 warnings before a +3s penalty on the 4th infringement. Cutting a corner incurs an immediate +5s penalty. Serious on-track mistakes at fault (such as brake-checking causing multi-car crashes) incur a +10s penalty. Replacing a Power Unit beyond the 3-engine season limit gives a +15-place grid penalty.',
  },
  {
    title: 'FIA Race Flags: Green, Yellow, Red, Blue & Black',
    body: 'GREEN FLAG: Hazard cleared, racing continues. YELLOW FLAG: Minor local hazard (gravel on track, collision/barrier debris, car retired off the side, or slow car ahead) — NO overtaking, and any accidental pass MUST be given back. RED FLAG: Serious crash ON track or car stopped/failed ON track — session paused with Safety Car staged and NO overtaking (give back any accidental pass). BLUE FLAG: Shown to backmarkers as faster/leading cars approach to lap them — +5s penalty for failing to yield, +10s penalty if willingly obstructing the faster car. BLACK FLAG: Immediate disqualification (DSQ) from the session.',
  },
  {
    title: 'Safety Car, VSC, Restarts & Extreme Rain',
    body: 'NO overtaking is permitted under Yellow Flags, VSC, Safety Car, or Red Flags. The Safety Car (an Aston Martin Vantage or Mercedes-AMG GT road car) exits the pit lane for ~2 laps: the leader must catch up and every car must stay within 10 F1 car lengths (~55m) or lose their position. Virtual Safety Car (VSC) slows cars to ~60% pace for gravel/multi-point debris. When the Safety Car pits, restarts allow big multi-place jumps (e.g. P4 to P1). Under torrential standing water unsafe even for Full Wets, the Safety Car deploys and the race may be concluded under Safety Car or postponed.',
  },
  {
    title: 'Pace, Aggression, Defense & Switchbacks',
    body: 'Drivers with superior Pace and Aggression can overtake rivals with lower Pace and Defense, while strong Defense + Pace holds position. If both battling drivers have high Aggression, they carry a small crash/DNF risk. Rivals with similar Pace can immediately steal the position back.',
  },
  {
    title: 'Track Sectors (Purple / Green / Yellow / Grey) & Fastest Lap',
    body: 'Every circuit has three sectors (S1, S2, S3). PURPLE = fastest time in that sector by ANY driver in the session; GREEN = driver\'s personal best in that sector; YELLOW = slower than the driver\'s personal best; GREY = no time set yet. Fastest Lap goes to the fastest full lap (S1 + S2 + S3) in the session — a driver does NOT need all three purple sectors to set Fastest Lap, and it can change hands repeatedly (often aided by DRS and fresh tires).',
  },
]

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)]
}

export function buildCommentaryLine(eventType, ctx = {}) {
  const {
    driverName = 'Driver',
    passedName = 'rival',
    teamName = 'the team',
    trackName = 'the circuit',
    position = 1,
    lap = 1,
    totalLaps = 55,
    drsActive = false,
    reason = '',
    tireName = 'Medium',
    sessionLabel = 'GRAND PRIX',
    stage = 'GP',
    poleName = driverName,
    safetyCarBrand = 'Aston Martin Vantage',
    lapTime = '',
    freshTire = false,
    purpleCount = 0,
  } = ctx

  switch (eventType) {
    case 'LIGHTS_OUT': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: `It's lights out and away we go at ${trackName}! ${poleName} leads the 22-car field into Turn 1 for the ${sessionLabel}!`,
      }
    }

    case 'OVERTAKE': {
      if (position === 1) {
        return {
          speaker: COMMENTATORS.crofty,
          tone: 'hype',
          text: pick([
            `AND ${driverName.toUpperCase()} TAKES THE LEAD! Past ${passedName} on Lap ${lap}${drsActive ? ' with DRS wide open' : ''} — what a move!`,
            `Change for P1! ${driverName} dives past ${passedName} into the braking zone and leads the ${trackName} ${sessionLabel}!`,
          ]),
        }
      }
      if (drsActive) {
        return {
          speaker: Math.random() < 0.65 ? COMMENTATORS.crofty : COMMENTATORS.brundle,
          tone: 'action',
          text: pick([
            `${driverName} opens the rear wing, gets the tow, and breezes past ${passedName} for P${position}!`,
            `Clinical DRS overtake from ${driverName} — sweeps around ${passedName} to claim P${position}.`,
          ]),
        }
      }
      return {
        speaker: Math.random() < 0.55 ? COMMENTATORS.crofty : COMMENTATORS.ant,
        tone: 'action',
        text: pick([
          `Great racecraft from ${driverName}, committing late on the brakes to pass ${passedName} for P${position}.`,
          `${driverName} sells the dummy and gets it done on ${passedName} — up into P${position}!`,
          `Ant's eye on that move: ${driverName} carried superior exit traction past ${passedName} for P${position}.`,
        ]),
      }
    }

    case 'COUNTER_OVERTAKE': {
      return {
        speaker: Math.random() < 0.6 ? COMMENTATORS.crofty : COMMENTATORS.brundle,
        tone: 'hype',
        text: pick([
          `UNBELIEVABLE SWITCHBACK! With matching pace, ${driverName} refuses to yield and STEALS P${position} straight back from ${passedName}!`,
          `Back and forth they go! ${driverName} cuts underneath ${passedName} on the exit and reclaims P${position}!`,
        ]),
      }
    }

    case 'DEFENSE_HOLD': {
      return {
        speaker: Math.random() < 0.5 ? COMMENTATORS.brundle : COMMENTATORS.karun,
        tone: 'info',
        text: pick([
          `Textbook defensive driving from ${driverName} — enough pace and defense to shut the door on ${passedName} and hold P${position}!`,
          `${passedName} tries everything into the braking zone, but ${driverName} positions the car brilliantly to keep P${position}!`,
        ]),
      }
    }

    case 'AGGRESSION_CRASH': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'critical',
        text: `WHEEL-TO-WHEEL CONTACT! Both ${driverName} and ${passedName} refused to give an inch — high aggression boils over and ${driverName} is OUT (DNF) on Lap ${lap}!`,
      }
    }

    case 'MAX_DRS_SWITCHBACK': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: `UNBELIEVABLE TACTICAL MOVE! ${driverName} deliberately lifts out of P1 before DRS detection, tucks within 1 second of ${passedName} in P2, opens DRS, and blasts right back into the lead!`,
      }
    }

    case 'RECOVERY': {
      return {
        speaker: COMMENTATORS.ant,
        tone: 'info',
        text: pick([
          `Big snap for ${driverName} off the kerb! Great car control to catch the slide and recover back onto the racing line.`,
          `${driverName} runs wide through the gravel trap, keeps it out of the wall, and rejoins cleanly — minor time lost.`,
        ]),
      }
    }

    case 'FRONT_WING': {
      return {
        speaker: COMMENTATORS.brundle,
        tone: 'warn',
        text: pick([
          `Light contact for ${driverName}! Front wing endplate is hanging off — losing downforce until they box for a new nose.`,
          `${driverName} clips the kerb/barrier and damages the front wing. Mechanics will have a fresh nose ready in the pit lane.`,
        ]),
      }
    }

    case 'WING_REPAIRED': {
      return {
        speaker: COMMENTATORS.karun,
        tone: 'info',
        text: `Smart stop by ${teamName} — fresh ${tireName}s fitted AND a clean front wing swap for ${driverName}! Back at full aero.`,
      }
    }

    case 'DNF': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'alert',
        text: pick([
          `OH NO! Trouble for ${driverName}! ${reason || 'Out of the race'} — that is a bitter DNF on Lap ${lap}!`,
          `Yellow flags! ${driverName} is out of the ${trackName} ${sessionLabel} (${reason || 'DNF'}).`,
          `Heartbreak for ${teamName} — ${driverName} retires from the race on Lap ${lap} (${reason || 'DNF'}).`,
        ]),
      }
    }

    case 'DSQ': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'critical',
        text: `BLACK FLAG! Race Control has DISQUALIFIED ${driverName} (${reason || 'serious rule breach'}) — you rarely ever see a DSQ in Formula 1!`,
      }
    }

    case 'PENALTY': {
      const pen = ctx.penaltySec || 5
      return {
        speaker: COMMENTATORS.karun,
        tone: 'warn',
        text: `Stewards verdict: ${driverName} handed a +${pen}s time penalty for ${reason || 'repeated track limits'}.`,
      }
    }

    case 'GRID_PENALTY': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'warn',
        text: `Grid penalty confirmed: ${driverName} takes a +${ctx.gridDrop || 15}-place grid drop for exceeding the 3-engine season limit!`,
      }
    }

    case 'SAFETY_CAR': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'warn',
        text: `SAFETY CAR DEPLOYED! The ${safetyCarBrand} exits the pit lane on Lap ${lap}${reason ? ` (${reason})` : ''} — leader must catch up, NO overtaking, stay within 10 car lengths!`,
      }
    }

    case 'VSC': {
      return {
        speaker: COMMENTATORS.brundle,
        tone: 'warn',
        text: `VIRTUAL SAFETY CAR! ${reason ? `${reason} — ` : ''}Cars slowed to ~60% delta speed across the circuit on Lap ${lap}, NO overtaking allowed!`,
      }
    }

    case 'VSC_ENDING': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: `VSC ENDING! Green flag panels illuminate at ${trackName} — back to full racing speed!`,
      }
    }

    case 'SC_TEN_CAR_PENALTY': {
      return {
        speaker: COMMENTATORS.karun,
        tone: 'warn',
        text: `${driverName} fell more than 10 F1 car lengths behind under the Safety Car and loses position to ${passedName}!`,
      }
    }

    case 'SC_CONCLUDED': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'critical',
        text: `RACE CONCLUDED UNDER THE SAFETY CAR! ${reason ? `${reason} — ` : ''}${driverName} leads the field across the line to take victory on Lap ${lap}!`,
      }
    }

    case 'RACE_POSTPONED': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'critical',
        text: `RACE POSTPONED on Lap ${lap}! ${reason || 'Standing water is far too heavy even for Full Wet tires — unsafe to continue.'}`,
      }
    }

    case 'YELLOW_FLAG': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'warn',
        text: `YELLOW FLAG OUT${ctx.sector ? ` IN SECTOR ${ctx.sector}` : ''}! ${reason ? `${reason} — ` : ''}Drivers must lift, NO overtaking — any accidental pass MUST be given back!`,
      }
    }

    case 'YELLOW_GIVE_BACK': {
      return {
        speaker: COMMENTATORS.karun,
        tone: 'warn',
        text: `No passing under the ${ctx.flagType || 'YELLOW'} flag! ${driverName} had to lift and give the place straight back to ${passedName}!`,
      }
    }

    case 'GREEN_FLAG': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: `GREEN FLAG! The hazard at ${trackName} is cleared and the race goes back to full racing speed!`,
      }
    }

    case 'BLUE_FLAG': {
      return {
        speaker: COMMENTATORS.brundle,
        tone: 'info',
        text: `Blue flags waving for ${driverName} — leading car ${passedName} is closing fast to put them a lap down.`,
      }
    }

    case 'BLUE_FLAG_PENALTY': {
      return {
        speaker: COMMENTATORS.karun,
        tone: 'warn',
        text: ctx.obstructing
          ? `STEWARDS PENALTY! +10 SECONDS for ${driverName} for WILLINGLY OBSTRUCTING ${passedName} under Blue Flags!`
          : `Stewards penalty: +5 seconds for ${driverName} after ignoring Blue Flags and failing to let ${passedName} pass!`,
      }
    }

    case 'RED_FLAG': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'critical',
        text: `RED FLAG! Serious incident ON TRACK on Lap ${lap} (${reason || 'accident/car stopped on track'}) — NO overtaking allowed, Safety Car readying at pit exit!`,
      }
    }

    case 'RED_FLAG_RESTART': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: `Track is clear — GREEN FLAG RESTART at ${trackName}! Racing resumes!`,
      }
    }

    case 'SC_RESTART': {
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: `Safety Car in this lap! Leader controls the pace... GREEN FLAG! We're back racing at ${trackName}!`,
      }
    }

    case 'RAIN': {
      return {
        speaker: COMMENTATORS.ant,
        tone: 'info',
        text: reason || `Conditions shifting at ${trackName} — pit wall watching the radar closely!`,
      }
    }

    case 'FASTEST_LAP': {
      const aidTag = drsActive && freshTire
        ? 'aided by DRS and fresh rubber'
        : drsActive
          ? 'with DRS wide open'
          : freshTire
            ? `on fresh ${tireName} tires`
            : `on ${tireName} tires`
      const sectorNote =
        purpleCount === 3
          ? ' — three purple sectors across the board!'
          : purpleCount === 0
            ? ' — without a single purple sector, combining clean pace across all three sectors!'
            : ` (${purpleCount} purple sector${purpleCount > 1 ? 's' : ''})!`
      return {
        speaker: purpleCount === 0 ? COMMENTATORS.brundle : COMMENTATORS.crofty,
        tone: 'hype',
        text: `PURPLE TIME! ${driverName} clocks a new Fastest Lap of ${lapTime} on Lap ${lap} ${aidTag}${sectorNote}`,
      }
    }

    case 'CHECKERED_FLAG': {
      if (
        driverName.toLowerCase().includes('leclerc') &&
        trackName.toLowerCase().includes('monaco')
      ) {
        return {
          speaker: COMMENTATORS.crofty,
          tone: 'hype',
          text: `The grandstands he saw built as a child NOW RISE FOR HIM! CHARLES LECLERC WINS THE MONACO GRAND PRIX!`,
        }
      }
      return {
        speaker: COMMENTATORS.crofty,
        tone: 'hype',
        text: pick([
          `CHECKERED FLAG! ${driverName.toUpperCase()} WINS THE ${trackName.toUpperCase()} ${sessionLabel} FOR ${teamName.toUpperCase()}!`,
          `After ${totalLaps} intense laps, ${driverName.toUpperCase()} takes the checkered flag and wins at ${trackName}!`,
        ]),
      }
    }

    case 'SESSION': {
      return {
        speaker: stage === 'QUALI' || stage === 'SQ' ? COMMENTATORS.crofty : COMMENTATORS.ant,
        tone: 'info',
        text:
          stage === 'QUALI' || stage === 'SQ'
            ? `${stage} complete at ${trackName} (DRS open for all drivers)! ${poleName} storms to Pole Position ahead of the ${sessionLabel}!`
            : `${stage} wraps up at ${trackName} with DRS open for all drivers — ${poleName} tops the timesheets as teams dial in setup.`,
      }
    }

    default:
      return null
  }
}
