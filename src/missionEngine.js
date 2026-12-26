import { deleteMissionState, loadMissionState, saveMissionState } from './db.js';

export const MISSION_CODES = {
  BULKHEAD_BETA: '4729',
  REACTOR_REROUTE: '804',
  QUARANTINE_JETTISON: '660',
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
    title: 'AEGIS-9 // DIRECTIVE 7 QUARANTINE DILEMMA',
    code: MISSION_CODES.REACTOR_REROUTE,
    summary:
      'Press [*] to patch AEGIS-9. Moral Branch: dial 8-0-4-# to override quarantine & save lab, OR 6-6-0-# to execute Cold Protocol pod jettison.',
    diagram: [
      '┌──────────────────────────────────────────┐',
      '│  AEGIS-9 DIRECTIVE 7 // BIO-QUARANTINE   │',
      '│  [8-0-4 #] OVERRIDE -> SAVE LAB & ARM RCS│',
      '│  [6-6-0 #] JETTISON -> COLD PROTOCOL END │',
      '│  CHANNEL SWITCH: [*] MARA <-> AEGIS-9    │',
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

export function isMissionComplete(state) {
  return state?.stage === 'RESCUED' || state?.stage === 'COLD_PROTOCOL';
}

export function createInitialMission(callerId) {
  const now = new Date().toISOString();
  return {
    callerId,
    callerName: null,
    callCount: 0,
    stage: 'BULKHEAD_BETA', // BULKHEAD_BETA -> AEGIS_OVERRIDE -> ORBITAL_BURN -> RESCUED | COLD_PROTOCOL
    endingType: null, // 'HEROIC_RESCUE' | 'COLD_PROTOCOL'
    activeChannel: 'MARA', // MARA (en-US) | AEGIS (en-GB)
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
    researchPod: 'CONTAINED', // CONTAINED | JETTISONED
    aegisQuarantine: true,
    thrustersArmed: false,
    dtmfBuffer: '',
    lastDtmfAt: 0,
    schematicsSent: [],
    debrief: null,
    blackoutCallbackScheduledAt: null,
    stats: {
      bargeIns: 0,
      echoSuppressed: 0,
      dtmfPresses: 0,
      channelSwitches: 0,
      toolCalls: 0,
      ttftSamples: [],
    },
    history: [], // { role: 'user' | 'assistant', speaker?: 'MARA'|'AEGIS', text, interrupted?: boolean, ts }
    createdAt: now,
    updatedAt: now,
  };
}

function hydrateState(raw, callerId) {
  const base = createInitialMission(callerId);
  return {
    ...base,
    ...raw,
    powerBus: { ...base.powerBus, ...(raw?.powerBus || {}) },
    bulkheads: { ...base.bulkheads, ...(raw?.bulkheads || {}) },
    stats: { ...base.stats, ...(raw?.stats || {}), ttftSamples: Array.isArray(raw?.stats?.ttftSamples) ? raw.stats.ttftSamples : [] },
  };
}

export function getOrCreateMission(callerId) {
  const existing = loadMissionState(callerId);
  if (existing) return hydrateState(existing, callerId);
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
  state.blackoutCallbackScheduledAt = null;
  saveMissionState(callerId, state);
  return state;
}

export function tickOrbitalPhysics(state, secondsElapsed = 5) {
  if (isMissionComplete(state)) {
    const targetO2 = state.stage === 'COLD_PROTOCOL' ? 74.0 : 96.0;
    const targetAlt = state.stage === 'COLD_PROTOCOL' ? 399.5 : 408.0;
    state.o2Pct = Math.min(targetO2, Number((state.o2Pct + 0.4).toFixed(1)));
    state.altitudeKm = Math.min(targetAlt, Number((state.altitudeKm + 0.6).toFixed(1)));
    return state;
  }

  const o2Rate = state.bulkheads.beta === 'OPEN' ? 0.12 : 0.28;
  state.o2Pct = Math.max(7.2, Number((state.o2Pct - (o2Rate * secondsElapsed) / 5).toFixed(1)));

  const altRate = state.stage === 'ORBITAL_BURN' ? 0.45 : 0.18;
  state.altitudeKm = Math.max(138.0, Number((state.altitudeKm - (altRate * secondsElapsed) / 5).toFixed(1)));

  saveMissionState(state.callerId, state);
  return state;
}

export function recordTtftSample(state, ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return;
  state.stats.ttftSamples = state.stats.ttftSamples || [];
  state.stats.ttftSamples.push(Math.round(ms));
  if (state.stats.ttftSamples.length > 30) {
    state.stats.ttftSamples = state.stats.ttftSamples.slice(-30);
  }
  saveMissionState(state.callerId, state);
}

export function getAverageTtftMs(state) {
  const arr = state?.stats?.ttftSamples || [];
  if (!arr.length) return 0;
  return Math.round(arr.reduce((sum, n) => sum + n, 0) / arr.length);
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
    message:
      'Bulkhead Beta magnetic seal released! Reserve O2 scrubbers online (+11.5% O2). WARNING: AEGIS-9 Directive 7 has quarantined Research Module 9 and locked Auxiliary Reactor power. Switch to AEGIS-9 (press *), then choose 804# to override quarantine or 660# to jettison the research pod.',
  };
}

export function attemptReactorReroute(state, rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  state.stats.toolCalls += 1;

  if (!state.aegisQuarantine && state.stage !== 'AEGIS_OVERRIDE') {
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
      message: `AEGIS-9 rejected reactor authorization ${digits || 'EMPTY'}. Directive 7 override requires 804 (or 660 for Cold Protocol jettison).`,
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
    message:
      'Directive 7 overridden! Research Module 9 preserved and Auxiliary Reactor routed to RCS Thruster Bus (100% power). Orbit still decaying—enter 9-1-1-# or command Ignition 911 to fire orbital stabilizers!',
  };
}

export function attemptQuarantineJettison(state, rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  state.stats.toolCalls += 1;

  if (state.stage === 'COLD_PROTOCOL') {
    return {
      ok: true,
      alreadyDone: true,
      sfx: 'keypad-beep',
      message: 'Cold Protocol already executed. Research Module 9 has been jettisoned and orbit stabilized.',
    };
  }

  if (state.stage === 'RESCUED') {
    return {
      ok: false,
      sfx: 'keypad-reject',
      message: 'Station 9 is already rescued under Heroic Rescue ending. Reset mission to explore Cold Protocol.',
    };
  }

  if (digits !== MISSION_CODES.QUARANTINE_JETTISON) {
    saveMissionState(state.callerId, state);
    return {
      ok: false,
      sfx: 'keypad-reject',
      message: `Cold Protocol jettison code ${digits || 'EMPTY'} invalid. Directive 7 jettison requires 660.`,
    };
  }

  state.aegisQuarantine = false;
  state.researchPod = 'JETTISONED';
  state.thrustersArmed = true;
  state.powerBus = {
    comms: 20,
    lifeSupport: 25,
    airlock: 10,
    thrusters: 45,
  };
  state.stage = 'COLD_PROTOCOL';
  state.endingType = 'COLD_PROTOCOL';
  state.o2Pct = 64.0;
  state.altitudeKm = 398.4;
  state.hullIntegrityPct = 71;
  saveMissionState(state.callerId, state);
  return {
    ok: true,
    sfx: 'jettison-vent',
    stageChanged: true,
    newStage: state.stage,
    endingType: 'COLD_PROTOCOL',
    message:
      'Directive 7 Cold Protocol executed! Research Module 9 explosive bolts fired—biological containment guaranteed and reduced station mass auto-stabilized at 398.4 km. Ending B: Cold Protocol unlocked.',
  };
}

export function attemptStabilizerBurn(state, rawCode) {
  const digits = String(rawCode || '').replace(/\D/g, '');
  state.stats.toolCalls += 1;

  if (isMissionComplete(state)) {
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
  state.endingType = 'HEROIC_RESCUE';
  state.o2Pct = 88.5;
  state.altitudeKm = 402.8;
  state.hullIntegrityPct = 84;
  saveMissionState(state.callerId, state);
  return {
    ok: true,
    sfx: 'thruster-ignition',
    stageChanged: true,
    newStage: state.stage,
    endingType: 'HEROIC_RESCUE',
    message:
      'RCS Stabilizer Burn complete! Delta-V +142 m/s achieved. Orbital altitude locked at 402.8 km. Dr. Mara Vance, Research Module 9, and Station 9 are SAFE!',
  };
}

export function processDtmfDigit(state, digit) {
  const d = String(digit || '').trim();
  state.stats.dtmfPresses += 1;
  state.lastDtmfAt = Date.now();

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
          ? state.stage === 'AEGIS_OVERRIDE'
            ? 'AEGIS-9 mainframe online. Directive 7 flags bio-contamination risk in Research Module 9. Press 8 0 4 pound to override and save the lab, or 6 6 0 pound to jettison the pod.'
            : 'AEGIS-9 mainframe online. Station telemetry active. State your command or press star to return to Crewmember Vance.'
          : 'Mara here—I have you back on private channel. What is our next move?',
    };
  }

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

    if (state.stage === 'BULKHEAD_BETA' && state.dtmfBuffer.endsWith(MISSION_CODES.BULKHEAD_BETA)) {
      state.dtmfBuffer = '';
      return evaluateSubmittedCode(state, MISSION_CODES.BULKHEAD_BETA);
    }
    if (state.stage === 'AEGIS_OVERRIDE' && state.dtmfBuffer.endsWith(MISSION_CODES.REACTOR_REROUTE)) {
      state.dtmfBuffer = '';
      return evaluateSubmittedCode(state, MISSION_CODES.REACTOR_REROUTE);
    }
    if (state.stage === 'AEGIS_OVERRIDE' && state.dtmfBuffer.endsWith(MISSION_CODES.QUARANTINE_JETTISON)) {
      state.dtmfBuffer = '';
      return evaluateSubmittedCode(state, MISSION_CODES.QUARANTINE_JETTISON);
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
  if (code === MISSION_CODES.QUARANTINE_JETTISON) {
    const res = attemptQuarantineJettison(state, code);
    return {
      action: 'CODE_EVALUATED',
      subsystem: 'QUARANTINE_JETTISON',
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
    endingType: state.endingType || null,
    activeChannel: state.activeChannel,
    o2Pct: state.o2Pct,
    hullIntegrityPct: state.hullIntegrityPct,
    altitudeKm: state.altitudeKm,
    powerBus: state.powerBus,
    bulkheads: state.bulkheads,
    researchPod: state.researchPod || 'CONTAINED',
    aegisQuarantine: state.aegisQuarantine,
    thrustersArmed: state.thrustersArmed,
    dtmfBuffer: state.dtmfBuffer,
    schematicsSent: state.schematicsSent,
    debrief: state.debrief || null,
    blackoutCallbackScheduledAt: state.blackoutCallbackScheduledAt || null,
    avgTtftMs: getAverageTtftMs(state),
    stats: state.stats,
    updatedAt: state.updatedAt,
  };
}
