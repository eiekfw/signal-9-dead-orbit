import { deleteMissionState, loadMissionState, saveMissionState } from './db.js';

export const MISSION_CODES = {
  BULKHEAD_BETA: '4729',
  REACTOR_REROUTE: '804',
  THRUSTER_BURN: '911',
};

export const SCHEMATICS = {
  BULKHEAD_BETA: {
    id: 'SCHEM-BETA-09',
    sector: 'BULKHEAD_BETA',
    title: 'SECTOR B // AIRLOCK OVERRIDE SCHEMATIC',
    code: MISSION_CODES.BULKHEAD_BETA,
    summary: 'Relay bus J-4 shorted. Bypass magnetic seal via phone keypad DTMF: 4-7-2-9-# (or speak "4729").',
    diagram: [
      '┌──────────────────────────────────────────┐',
      '│  BULKHEAD BETA MAG-SEAL // FAULT 0x47    │',
      '│  [O2 SCRUBBER] ──╳── [MAG-LOCK COIL]     │',
      '│  MANUAL DTMF OVERRIDE:  4 - 7 - 2 - 9 #  │',
      '└──────────────────────────────────────────┘',
    ].join('\n'),
  },
  REACTOR_AUX: {
    id: 'SCHEM-AUX-804',
    sector: 'REACTOR_AUX',
    title: 'AEGIS-9 // AUXILIARY REACTOR BUS REROUTE',
    code: MISSION_CODES.REACTOR_REROUTE,
    summary: 'Directive 7 holds Aux Reactor at 0%. Press * to patch AEGIS-9, then dial 8-0-4-# (or authorize override).',
    diagram: [
      '┌──────────────────────────────────────────┐',
      '│  AEGIS-9 DIRECTIVE 7 // POWER QUARANTINE │',
      '│  AUX CORE [LOCKED] ──▶ THRUSTER BUS      │',
      '│  CHANNEL SWITCH: [*]  OVERRIDE: 8-0-4 #  │',
      '└──────────────────────────────────────────┘',
    ].join('\n'),
  },
  THRUSTER_BURN: {
    id: 'SCHEM-BURN-911',
    sector: 'THRUSTER_BURN',
    title: 'ORBITAL STABILIZER // APOGEE IGNITION KEY',
    code: MISSION_CODES.THRUSTER_BURN,
    summary: 'Orbit decaying below 165 km. Arm and fire RCS stabilizers via DTMF 9-1-1-# (or command "Ignition 911").',
    diagram: [
      '┌──────────────────────────────────────────┐',
      '│  PERIGEE ALERT // ALTITUDE DECAY ACTIVE  │',
      '│  RCS QUADS [ARMED] ──▶ Δv +142 m/s       │',
      '│  IGNITION AUTH CODE:     9 - 1 - 1 #     │',
      '└──────────────────────────────────────────┘',
    ].join('\n'),
  },
};

export function createInitialMission(callerId) {
  const now = new Date().toISOString();
  return {
    callerId,
    callerName: null,
    callCount: 0,
    stage: 'BULKHEAD_BETA', // BULKHEAD_BETA -> AEGIS_OVERRIDE -> ORBITAL_BURN -> RESCUED
    activeChannel: 'MARA',  // MARA (en-US) | AEGIS (en-GB)
    o2Pct: 24.0,
    hullIntegrityPct: 68,
    altitudeKm: 176.4,
    powerBus: {
      comms: 35,
      lifeSupport: 20,
      airlock: 0,
      thrusters: 15,
    },
    bulkheads: {
      alpha: 'SEALED',
      beta: 'LOCKED_FAULT',
      gamma: 'DEPRESSURIZED',
    },
    aegisQuarantine: true,
    thrustersArmed: false,
    dtmfBuffer: '',
    schematicsSent: [],
    stats: {
      bargeIns: 0,
      dtmfPresses: 0,
      channelSwitches: 0,
      toolCalls: 0,
    },
    history: [], // { role: 'user' | 'assistant', speaker?: 'MARA'|'AEGIS', text, interrupted?: boolean, ts }
    createdAt: now,
    updatedAt: now,
  };
}

export function getOrCreateMission(callerId) {
  const existing = loadMissionState(callerId);
  if (existing) return existing;
  const fresh = createInitialMission(callerId);
  saveMissionState(callerId, fresh);
  return fresh;
}

export function resetMission(callerId) {
  deleteMissionState(callerId);
  const fresh = createInitialMission(callerId);
  saveMissionState(callerId, fresh);
  return fresh;
}

export function startCallOnMission(callerId) {
  const state = getOrCreateMission(callerId);
  state.callCount += 1;
  state.dtmfBuffer = '';
  saveMissionState(callerId, state);
  return state;
}

export function tickOrbitalPhysics(state, secondsElapsed = 5) {
  if (state.stage === 'RESCUED') {
    state.o2Pct = Math.min(96.0, Number((state.o2Pct + 0.4).toFixed(1)));
    state.altitudeKm = Math.min(408.0, Number((state.altitudeKm + 0.6).toFixed(1)));
    return state;
  }

  // Dramatic but fair decay curves so judges feel real urgency without unfair early game-over
  const o2Rate = state.bulkheads.beta === 'OPEN' ? 0.12 : 0.28;
  state.o2Pct = Math.max(7.2, Number((state.o2Pct - (o2Rate * secondsElapsed) / 5).toFixed(1)));

  const altRate = state.stage === 'ORBITAL_BURN' ? 0.45 : 0.18;
  state.altitudeKm = Math.max(138.0, Number((state.altitudeKm - (altRate * secondsElapsed) / 5).toFixed(1)));

  saveMissionState(state.callerId, state);
  return state;
}

export function recordTurn(state, { role, speaker, text, interrupted = false }) {
  state.history.push({
    role,
    speaker: speaker || (role === 'user' ? 'CALLER' : state.activeChannel),
    text,
    interrupted,
    ts: new Date().toISOString(),
  });
  if (state.history.length > 36) {
    state.history = state.history.slice(-36);
  }
  saveMissionState(state.callerId, state);
}

export function pruneInterruptedAssistantTurn(state, utteranceUntilInterrupt) {
  state.stats.bargeIns += 1;
  const cleanCut = (utteranceUntilInterrupt || '').trim();
  for (let i = state.history.length - 1; i >= 0; i--) {
    if (state.history[i].role === 'assistant') {
      state.history[i].text = cleanCut
        ? `${cleanCut}... [INTERRUPTED BY CALLER]`
        : '[INTERRUPTED BEFORE SPEAKING]';
      state.history[i].interrupted = true;
      break;
    }
  }
  saveMissionState(state.callerId, state);
  return {
    bargeIns: state.stats.bargeIns,
    prunedTo: cleanCut,
  };
}

export function switchChannel(state, target) {
  const normalized = String(target || '').toUpperCase().includes('AEGIS') ? 'AEGIS' : 'MARA';
  const changed = state.activeChannel !== normalized;
  state.activeChannel = normalized;
  if (changed) {
    state.stats.channelSwitches += 1;
  }
  saveMissionState(state.callerId, state);
  return {
    changed,
    activeChannel: normalized,
    sfx: normalized === 'AEGIS' ? 'aegis-chime' : 'mara-comms',
  };
}

export function broadcastSchematic(state, sectorKey) {
  let key = String(sectorKey || '').toUpperCase();
  if (!SCHEMATICS[key]) {
    if (state.stage === 'BULKHEAD_BETA') key = 'BULKHEAD_BETA';
    else if (state.stage === 'AEGIS_OVERRIDE') key = 'REACTOR_AUX';
    else key = 'THRUSTER_BURN';
  }
  const schematic = SCHEMATICS[key];
  if (!state.schematicsSent.some((s) => s.id === schematic.id)) {
    state.schematicsSent.push({ ...schematic, sentAt: new Date().toISOString() });
  }
  state.stats.toolCalls += 1;
  saveMissionState(state.callerId, state);
  return schematic;
}

export function attemptBulkheadOverride(state, rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  state.stats.toolCalls += 1;

  if (state.bulkheads.beta === 'OPEN') {
    return {
      ok: true,
      alreadyDone: true,
      sfx: 'keypad-beep',
      message: 'Bulkhead Beta is already unlocked and O2 scrubbers are online.',
    };
  }

  if (digits !== MISSION_CODES.BULKHEAD_BETA) {
    saveMissionState(state.callerId, state);
    return {
      ok: false,
      sfx: 'keypad-reject',
      message: `Override code ${digits || 'EMPTY'} rejected by Bulkhead Beta magnetic lock. Expected 4-digit bypass key (4729).`,
    };
  }

  state.bulkheads.beta = 'OPEN';
  state.powerBus.airlock = 15;
  state.powerBus.lifeSupport = 35;
  state.o2Pct = Math.min(48.0, Number((state.o2Pct + 11.5).toFixed(1)));
  state.stage = 'AEGIS_OVERRIDE';
  saveMissionState(state.callerId, state);
  return {
    ok: true,
    sfx: 'airlock-unlock',
    stageChanged: true,
    newStage: state.stage,
    message: 'Bulkhead Beta magnetic seal released! Reserve O2 scrubbers online (+11.5% O2). WARNING: AEGIS-9 Directive 7 has locked Auxiliary Reactor power. Switch to AEGIS-9 (press * or ask to patch AEGIS) and authorize code 804.',
  };
}

export function attemptReactorReroute(state, rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  state.stats.toolCalls += 1;

  if (!state.aegisQuarantine) {
    return {
      ok: true,
      alreadyDone: true,
      sfx: 'keypad-beep',
      message: 'Auxiliary Reactor is already online and thrusters are armed.',
    };
  }

  if (digits !== MISSION_CODES.REACTOR_REROUTE) {
    saveMissionState(state.callerId, state);
    return {
      ok: false,
      sfx: 'keypad-reject',
      message: `AEGIS-9 rejected reactor authorization ${digits || 'EMPTY'}. Directive 7 requires code 804.`,
    };
  }

  state.aegisQuarantine = false;
  state.thrustersArmed = true;
  state.powerBus = {
    comms: 25,
    lifeSupport: 30,
    airlock: 15,
    thrusters: 30,
  };
  state.o2Pct = Math.min(64.0, Number((state.o2Pct + 8.0).toFixed(1)));
  state.stage = 'ORBITAL_BURN';
  saveMissionState(state.callerId, state);
  return {
    ok: true,
    sfx: 'power-surge',
    stageChanged: true,
    newStage: state.stage,
    message: 'Directive 7 overridden! Auxiliary Reactor routed to RCS Thruster Bus (100% power). Orbit still decaying—enter 9-1-1-# or command Ignition 911 to fire orbital stabilizers!',
  };
}

export function attemptStabilizerBurn(state, rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  state.stats.toolCalls += 1;

  if (state.stage === 'RESCUED') {
    return {
      ok: true,
      alreadyDone: true,
      sfx: 'keypad-beep',
      message: 'Station 9 orbit is already stabilized at safe altitude.',
    };
  }

  if (!state.thrustersArmed) {
    return {
      ok: false,
      sfx: 'keypad-reject',
      message: 'Cannot ignite thrusters: Auxiliary Reactor is still locked under AEGIS-9 Directive 7 (code 804 required first).',
    };
  }

  if (digits !== MISSION_CODES.THRUSTER_BURN) {
    saveMissionState(state.callerId, state);
    return {
      ok: false,
      sfx: 'keypad-reject',
      message: `Ignition key ${digits || 'EMPTY'} invalid. Stabilizer burn requires authorization 911.`,
    };
  }

  state.stage = 'RESCUED';
  state.o2Pct = 88.5;
  state.altitudeKm = 402.8;
  state.hullIntegrityPct = 84;
  saveMissionState(state.callerId, state);
  return {
    ok: true,
    sfx: 'thruster-ignition',
    stageChanged: true,
    newStage: state.stage,
    message: 'RCS Stabilizer Burn complete! Delta-V +142 m/s achieved. Orbital altitude locked at 402.8 km. Dr. Mara Vance and Station 9 are SAFE!',
  };
}

export function processDtmfDigit(state, digit) {
  const d = String(digit || '').trim();
  state.stats.dtmfPresses += 1;

  // Star (*) immediately toggles live voice channel between Dr. Mara Vance and AEGIS-9
  if (d === '*') {
    state.dtmfBuffer = '';
    const next = state.activeChannel === 'MARA' ? 'AEGIS' : 'MARA';
    const res = switchChannel(state, next);
    return {
      action: 'CHANNEL_SWITCH',
      digit: d,
      ...res,
      spokenPrompt:
        next === 'AEGIS'
          ? 'AEGIS-9 mainframe online. State your Directive 7 authorization code or press 8-0-4 pound.'
          : 'Mara here—I have you back on private channel. What is our next move?',
    };
  }

  // Zero (0) when buffer is empty immediately pushes the current stage schematic
  if (d === '0' && state.dtmfBuffer.length === 0) {
    const schematic = broadcastSchematic(state);
    return {
      action: 'SCHEMATIC_SENT',
      digit: d,
      sfx: 'keypad-beep',
      schematic,
      spokenPrompt:
        state.activeChannel === 'AEGIS'
          ? `Telemetry schematic ${schematic.id} transmitted to ground console. Required override sequence: ${schematic.code.split('').join(' ')}.`
          : `I just beamed the ${schematic.title.toLowerCase()} to your console! Try punching ${schematic.code.split('').join(' ')} pound on your keypad!`,
    };
  }

  // Pound (#) submits the buffered code (ignore trailing # right after an auto-triggered code cleared the buffer)
  if (d === '#') {
    const code = state.dtmfBuffer;
    state.dtmfBuffer = '';
    if (!code) {
      saveMissionState(state.callerId, state);
      return { action: 'IGNORED_TRAILING_POUND', digit: d };
    }
    return evaluateSubmittedCode(state, code);
  }

  if (/^[0-9]$/.test(d)) {
    state.dtmfBuffer = (state.dtmfBuffer + d).slice(-6);
    saveMissionState(state.callerId, state);

    // Auto-trigger if caller typed the exact valid code for the current stage even without pressing #
    if (state.stage === 'BULKHEAD_BETA' && state.dtmfBuffer.endsWith(MISSION_CODES.BULKHEAD_BETA)) {
      state.dtmfBuffer = '';
      return evaluateSubmittedCode(state, MISSION_CODES.BULKHEAD_BETA);
    }
    if (state.stage === 'AEGIS_OVERRIDE' && state.dtmfBuffer.endsWith(MISSION_CODES.REACTOR_REROUTE)) {
      state.dtmfBuffer = '';
      return evaluateSubmittedCode(state, MISSION_CODES.REACTOR_REROUTE);
    }
    if (state.stage === 'ORBITAL_BURN' && state.dtmfBuffer.endsWith(MISSION_CODES.THRUSTER_BURN)) {
      state.dtmfBuffer = '';
      return evaluateSubmittedCode(state, MISSION_CODES.THRUSTER_BURN);
    }

    return {
      action: 'BUFFER_DIGIT',
      digit: d,
      buffer: state.dtmfBuffer,
      sfx: 'keypad-beep',
    };
  }

  saveMissionState(state.callerId, state);
  return { action: 'IGNORED', digit: d };
}

function evaluateSubmittedCode(state, code) {
  if (code === MISSION_CODES.BULKHEAD_BETA || state.stage === 'BULKHEAD_BETA') {
    const res = attemptBulkheadOverride(state, code);
    return {
      action: 'CODE_EVALUATED',
      subsystem: 'BULKHEAD_BETA',
      code,
      ...res,
    };
  }
  if (code === MISSION_CODES.REACTOR_REROUTE || state.stage === 'AEGIS_OVERRIDE') {
    const res = attemptReactorReroute(state, code);
    return {
      action: 'CODE_EVALUATED',
      subsystem: 'REACTOR_AUX',
      code,
      ...res,
    };
  }
  const res = attemptStabilizerBurn(state, code);
  return {
    action: 'CODE_EVALUATED',
    subsystem: 'THRUSTER_BURN',
    code,
    ...res,
  };
}

export function getMissionSummary(state) {
  return {
    callerId: state.callerId,
    callerName: state.callerName,
    callCount: state.callCount,
    stage: state.stage,
    activeChannel: state.activeChannel,
    o2Pct: state.o2Pct,
    hullIntegrityPct: state.hullIntegrityPct,
    altitudeKm: state.altitudeKm,
    powerBus: state.powerBus,
    bulkheads: state.bulkheads,
    aegisQuarantine: state.aegisQuarantine,
    thrustersArmed: state.thrustersArmed,
    dtmfBuffer: state.dtmfBuffer,
    schematicsSent: state.schematicsSent,
    stats: state.stats,
    updatedAt: state.updatedAt,
  };
}
