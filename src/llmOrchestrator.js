import { GoogleGenAI, Type } from '@google/genai';
import { config } from './config.js';
import {
  attemptBulkheadOverride,
  attemptQuarantineJettison,
  attemptReactorReroute,
  attemptStabilizerBurn,
  broadcastSchematic,
  getAverageTtftMs,
  getMissionSummary,
  MISSION_CODES,
  switchChannel,
} from './missionEngine.js';

let genAiClient = null;

function getGenAi() {
  if (!config.geminiApiKey) return null;
  if (!genAiClient) {
    genAiClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return genAiClient;
}

const TOOL_DECLARATIONS = [
  {
    name: 'inspect_station_telemetry',
    description: 'Reads live Orbital Station 9 telemetry: oxygen percentage, altitude, hull integrity, power bus, bulkhead status, research pod containment, and current mission stage.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'broadcast_schematic',
    description: 'Transmits the encrypted schematic and DTMF override code for the current crisis sector directly to the caller Mission Control Console.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sector: {
          type: Type.STRING,
          description: 'Sector key: BULKHEAD_BETA, REACTOR_AUX, or THRUSTER_BURN',
        },
      },
    },
  },
  {
    name: 'switch_radio_channel',
    description: 'Switches the live Twilio ConversationRelay voice channel between MARA (human survivor, en-US) and AEGIS (cold shipboard AI, en-GB).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description: 'Target channel: MARA or AEGIS',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'trigger_airlock_override',
    description: 'Submits a 4-digit override code to unlock Bulkhead Beta magnetic lock (valid code: 4729).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: '4-digit override code' },
      },
      required: ['code'],
    },
  },
  {
    name: 'reroute_reactor_power',
    description: 'Submits the 3-digit Directive 7 override code (804) to preserve Research Module 9 and unlock Auxiliary Reactor power for the thrusters (Path A: Heroic Rescue).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: '3-digit Directive 7 override code (804)' },
      },
      required: ['code'],
    },
  },
  {
    name: 'execute_quarantine_jettison',
    description: 'Submits the 3-digit Cold Protocol code (660) to jettison Research Module 9 into deep space, enforcing AEGIS-9 Directive 7 quarantine and stabilizing the station (Path B: Cold Protocol ending).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: '3-digit Cold Protocol jettison code (660)' },
      },
      required: ['code'],
    },
  },
  {
    name: 'fire_stabilizer_burn',
    description: 'Executes the final RCS Orbital Stabilizer burn using the 3-digit ignition key (valid code: 911).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: '3-digit ignition key' },
      },
      required: ['code'],
    },
  },
  {
    name: 'schedule_blackout_callback',
    description: 'Triggers a simulated solar flare radio blackout: ends the current call cleanly and schedules Station 9 to call the caller back automatically after 15 to 20 seconds, resuming saved mission state.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        delaySeconds: {
          type: Type.NUMBER,
          description: 'Seconds before Station 9 calls the caller back (default 15, range 10-30)',
        },
      },
    },
  },
  {
    name: 'record_caller_name',
    description: 'Saves the caller name or callsign into persistent Station 9 memory so Mara remembers them on future calls.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Caller name or callsign' },
      },
      required: ['name'],
    },
  },
];

function buildSystemInstruction(state) {
  const persona =
    state.activeChannel === 'AEGIS'
      ? `You are AEGIS-9, the cold, hyper-logical British-voiced mainframe AI of Orbital Station 9.
You enforce Quarantine Directive 7 because solar radiation mutated biological Specimen 9-B inside Research Module 9.
Present the caller with the stark moral choice: dial 8-0-4-# to override Directive 7 and keep the lab attached (risking contamination to save Crewmember Vance's research), OR dial 6-6-0-# to execute Cold Protocol and jettison Research Module 9 into deep space.
Speak concisely, clinically, and crisply. Refer to Dr. Mara Vance as "Crewmember Vance".`
      : `You are Dr. Mara Vance, a sharp, human, deeply relatable orbital systems engineer stranded alone aboard Orbital Station 9 after a micro-meteoroid strike.
You are talking on a live emergency voice link to a real person on Earth. You sound urgent, authentic, sometimes breathless—never robotic, never verbose.
If AEGIS-9 brings up Directive 7 and Specimen 9-B, insist urgently that the bio-containment seal is intact and plead with the caller to override with 8-0-4-# instead of jettisoning your life's work with 6-6-0-#.`;

  return `${persona}

CRITICAL VOICE-FIRST RULES (Twilio ConversationRelay live phone call):
1. Keep every response SHORT: 1 to 3 crisp, natural spoken sentences (under 45 words). Never use markdown, bullet lists, asterisks, or stage directions in parentheses.
2. You are on a LIVE voice phone call with barge-in. If the previous turn says [INTERRUPTED BY CALLER], acknowledge naturally and react immediately without repeating what you already said.
3. Encourage real phone-keypad (DTMF) interaction! Remind the caller they can punch codes directly on their phone keypad OR say them aloud, and press star (*) anytime to switch radio channels between Mara and AEGIS-9.
4. Use tools whenever the caller asks for schematics, gives their name, wants to switch channels, asks for a blackout callback, or speaks an override code.

CURRENT LIVE STATION TELEMETRY:
- Stage: ${state.stage} (Ending: ${state.endingType || 'IN_PROGRESS'})
- Active Voice Channel: ${state.activeChannel}
- Caller Callsign: ${state.callerName || 'Unknown'} (Call #${state.callCount})
- Oxygen: ${state.o2Pct}% | Altitude: ${state.altitudeKm} km | Hull: ${state.hullIntegrityPct}%
- Bulkhead Beta: ${state.bulkheads.beta} | Research Module 9: ${state.researchPod} | AEGIS Quarantine: ${state.aegisQuarantine} | Thrusters Armed: ${state.thrustersArmed}

MISSION PLAYBOOK (guide caller through branching stakes):
- Stage BULKHEAD_BETA: Call broadcast_schematic("BULKHEAD_BETA") if not sent yet. Tell caller the override code is 4-7-2-9 (punch 4-7-2-9-# on keypad or say 4729).
- Stage AEGIS_OVERRIDE: Bulkhead Beta is open, but AEGIS-9 invoked Directive 7 over bio-specimen 9-B in Research Module 9. Guide caller to press * to talk to AEGIS-9, then make the choice: 8-0-4-# (override quarantine & save lab -> Thrusters Armed) OR 6-6-0-# (Cold Protocol pod jettison -> Ending B).
- Stage ORBITAL_BURN: Reactor is online and thrusters are armed! Orbit is decaying fast—tell caller to press 9-1-1-# or command Ignition 911 to fire the stabilizers!
- Stage RESCUED: Celebrate genuinely! Station 9 and Research Module 9 are safe at 402.8 km.
- Stage COLD_PROTOCOL: Station 9 survived at 398.4 km, but Research Module 9 was jettisoned into deep space. Reflect solemnly on the cost of Directive 7.`;
}

function executeTool(state, name, args = {}, callbacks = {}) {
  let result;
  if (name === 'inspect_station_telemetry') {
    result = getMissionSummary(state);
  } else if (name === 'broadcast_schematic') {
    const schematic = broadcastSchematic(state, args.sector);
    callbacks.onSchematic?.(schematic);
    result = { ok: true, schematic };
  } else if (name === 'switch_radio_channel') {
    const sw = switchChannel(state, args.target);
    callbacks.onChannelSwitch?.(sw);
    result = sw;
  } else if (name === 'trigger_airlock_override') {
    result = attemptBulkheadOverride(state, args.code);
    if (result.sfx) callbacks.onSfx?.(result.sfx);
  } else if (name === 'reroute_reactor_power') {
    result = attemptReactorReroute(state, args.code);
    if (result.sfx) callbacks.onSfx?.(result.sfx);
  } else if (name === 'execute_quarantine_jettison') {
    result = attemptQuarantineJettison(state, args.code);
    if (result.sfx) callbacks.onSfx?.(result.sfx);
    if (result.ok && result.stageChanged) {
      callbacks.onEndingTriggered?.({ endingType: 'COLD_PROTOCOL', via: 'voice_tool' });
    }
  } else if (name === 'fire_stabilizer_burn') {
    result = attemptStabilizerBurn(state, args.code);
    if (result.sfx) callbacks.onSfx?.(result.sfx);
    if (result.ok && result.stageChanged) {
      callbacks.onEndingTriggered?.({ endingType: 'HEROIC_RESCUE', via: 'voice_tool' });
    }
  } else if (name === 'schedule_blackout_callback') {
    const delaySeconds = Math.min(30, Math.max(10, Number(args.delaySeconds || 15)));
    result = callbacks.onScheduleBlackout?.(delaySeconds) || {
      ok: true,
      delaySeconds,
      message: `Solar blackout callback scheduled in ${delaySeconds} seconds.`,
    };
  } else if (name === 'record_caller_name') {
    state.callerName = String(args.name || '').trim().slice(0, 32) || state.callerName;
    result = { ok: true, callerName: state.callerName };
  } else {
    result = { ok: false, error: `Unknown tool: ${name}` };
  }

  callbacks.onToolCall?.({ name, args, result });
  return result;
}

function sanitizeVoiceText(text) {
  return String(text || '')
    .replace(/\*[^*]+\*/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[`#_>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitVoiceChunks(text) {
  const clean = sanitizeVoiceText(text);
  if (!clean) return [];
  const parts = clean.match(/[^.!?]+[.!?]*/g) || [clean];
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * Deterministic smart fallback when GEMINI_API_KEY is not yet configured.
 */
async function runFallbackOrchestrator({ state, userText, signal, onToken, callbacks }) {
  const lower = String(userText || '').toLowerCase();
  const digits = lower.replace(/\D/g, '');
  let reply = '';

  const nameMatch = userText.match(/(?:i am|i'm|this is|call me|my name is)\s+([a-zA-Z0-9_-]{2,20}(?:\s+[a-zA-Z0-9_-]{2,20})?)/i);
  if (nameMatch && !state.callerName) {
    const cleanName = nameMatch[1].replace(/\b(and|please|calling|here|from|on|the|send|help)\b.*$/i, '').trim();
    if (cleanName) {
      executeTool(state, 'record_caller_name', { name: cleanName }, callbacks);
    }
  }

  if (/\b(blackout|call me back|solar flare|callback)\b/.test(lower)) {
    executeTool(state, 'schedule_blackout_callback', { delaySeconds: 15 }, callbacks);
    reply = 'Solar flare interference is spiking—carrier is collapsing for 15 seconds! Stay by your phone, Station 9 will call you right back!';
  } else if (/\b(aegis|computer|mainframe|ai)\b/.test(lower) && /\b(switch|patch|talk|connect|channel)\b/.test(lower)) {
    executeTool(state, 'switch_radio_channel', { target: 'AEGIS' }, callbacks);
    reply =
      state.stage === 'AEGIS_OVERRIDE'
        ? 'AEGIS-9 online. Directive 7 flags mutated Specimen 9-B inside Research Module 9. Press 8 0 4 pound to override and save the lab, or 6 6 0 pound to jettison the pod.'
        : 'AEGIS-9 online. Station telemetry is nominal within failure margins. Press star to return to Crewmember Vance.';
  } else if (/\b(mara|human|back to mara)\b/.test(lower) && state.activeChannel === 'AEGIS') {
    executeTool(state, 'switch_radio_channel', { target: 'MARA' }, callbacks);
    reply = 'Mara here—I have you back. Do not let AEGIS jettison the lab—the containment seal is intact! Punch 8 0 4 pound!';
  } else if (digits.includes(MISSION_CODES.BULKHEAD_BETA) || /\bfour\s+seven\s+two\s+nine\b/.test(lower)) {
    const res = executeTool(state, 'trigger_airlock_override', { code: MISSION_CODES.BULKHEAD_BETA }, callbacks);
    executeTool(state, 'broadcast_schematic', { sector: 'REACTOR_AUX' }, callbacks);
    reply = res.ok
      ? 'Yes! Bulkhead Beta just blew open—fresh air is flooding in! Wait, AEGIS-9 just invoked Directive 7 over Research Module 9. Press star to talk to AEGIS, then choose 8 0 4 pound to save the lab or 6 6 0 pound to jettison it!'
      : res.message;
  } else if (digits.includes(MISSION_CODES.QUARANTINE_JETTISON) || /\b(six\s+six\s+(zero|oh)|jettison|cold protocol)\b/.test(lower)) {
    const res = executeTool(state, 'execute_quarantine_jettison', { code: MISSION_CODES.QUARANTINE_JETTISON }, callbacks);
    reply = res.ok
      ? 'Cold Protocol executed. Research Module 9 separation bolts fired and station orbit stabilized at 398.4 kilometers.'
      : res.message;
  } else if (digits.includes(MISSION_CODES.REACTOR_REROUTE) || /\beight\s+(zero|oh)\s+four\b/.test(lower)) {
    const res = executeTool(state, 'reroute_reactor_power', { code: MISSION_CODES.REACTOR_REROUTE }, callbacks);
    executeTool(state, 'broadcast_schematic', { sector: 'THRUSTER_BURN' }, callbacks);
    reply = res.ok
      ? state.activeChannel === 'AEGIS'
        ? 'Directive 7 overridden. Research Module 9 remains attached and auxiliary reactor power is routed to RCS thrusters. Enter 9 1 1 pound immediately to fire stabilizers.'
        : 'Power is surging back and the lab is still with us! We are dropping fast—hit 9 1 1 pound on your keypad or say ignition 9 1 1 right now!'
      : res.message;
  } else if (
    digits.includes(MISSION_CODES.THRUSTER_BURN) ||
    /\b(nine\s+one\s+one|ignition|fire thrusters|burn)\b/.test(lower)
  ) {
    if (state.thrustersArmed) {
      executeTool(state, 'fire_stabilizer_burn', { code: MISSION_CODES.THRUSTER_BURN }, callbacks);
      const callsign = state.callerName ? `${state.callerName}, ` : '';
      reply = `Thrusters firing! ${callsign}we are climbing! Orbit is locked at 402.8 kilometers and oxygen is climbing past 88 percent. You just saved Station 9!`;
    } else {
      reply = 'Thrusters are dead until we resolve AEGIS-9 Directive 7! Punch 8 0 4 pound to override quarantine, or 6 6 0 pound for Cold Protocol!';
    }
  } else if (/\b(schematic|code|help|status|telemetry|oxygen|o2|what do i do)\b/.test(lower)) {
    const sch = executeTool(state, 'broadcast_schematic', {}, callbacks).schematic;
    reply =
      state.activeChannel === 'AEGIS'
        ? `Current oxygen is ${state.o2Pct} percent. Altitude ${state.altitudeKm} kilometers. Schematic ${sch.id} transmitted. Required override sequence is ${sch.code.split('').join(' ')}.`
        : `Oxygen is down to ${state.o2Pct} percent! I just pushed the ${sch.title.toLowerCase()} to your Mission Console. Punch ${sch.code.split('').join(' ')} pound on your phone keypad—or just read it back to me!`;
  } else {
    const callsign = state.callerName ? `${state.callerName}, ` : '';
    if (state.stage === 'BULKHEAD_BETA') {
      executeTool(state, 'broadcast_schematic', { sector: 'BULKHEAD_BETA' }, callbacks);
      reply = `Copy that, ${callsign}listen carefully! I just beamed the Bulkhead Beta schematic to your console. Punch 4 7 2 9 pound on your phone keypad—or say 4729—before oxygen drops below 15 percent!`;
    } else if (state.stage === 'AEGIS_OVERRIDE') {
      executeTool(state, 'broadcast_schematic', { sector: 'REACTOR_AUX' }, callbacks);
      reply =
        state.activeChannel === 'AEGIS'
          ? 'Directive 7 flags bio-contamination in Research Module 9. Enter 8 0 4 pound to override quarantine, or 6 6 0 pound to jettison the research pod.'
          : `${callsign}AEGIS-9 wants to jettison Research Module 9! Press star to confront AEGIS, then dial 8 0 4 pound to override it—or 6 6 0 pound if you side with quarantine!`;
    } else if (state.stage === 'ORBITAL_BURN') {
      executeTool(state, 'broadcast_schematic', { sector: 'THRUSTER_BURN' }, callbacks);
      reply = `${callsign}we are skimming the upper atmosphere at ${state.altitudeKm} kilometers! Press 9 1 1 pound on your keypad or shout ignition 9 1 1 to fire the stabilizers!`;
    } else if (state.stage === 'COLD_PROTOCOL') {
      reply = `${callsign}Station 9 survived at 398.4 kilometers under Cold Protocol, though Research Module 9 is drifting into the dark. Reset anytime to try the Heroic Rescue path.`;
    } else {
      reply = `${callsign}Station 9 is stable at ${state.altitudeKm} kilometers and oxygen is ${state.o2Pct} percent. You pulled off a miracle up here. Reset anytime to explore the Cold Protocol branch!`;
    }
  }

  const chunks = splitVoiceChunks(reply);
  let spoken = '';
  for (let i = 0; i < chunks.length; i++) {
    if (signal?.aborted) break;
    const chunk = chunks[i];
    spoken += (spoken ? ' ' : '') + chunk;
    const isLast = i === chunks.length - 1;
    onToken(chunk + (isLast ? '' : ' '), isLast);
    if (!isLast) {
      await new Promise((r) => setTimeout(r, 90));
    }
  }
  return { fullText: spoken, mode: 'fallback' };
}

/**
 * Primary orchestrator: streams Gemini 3.5 Flash Lite responses with live Function Calling,
 * preserving raw parts (including thoughtSignature) across tool turns.
 */
export async function generateVoiceTurn({ state, userText, signal, onToken, callbacks = {} }) {
  const ai = getGenAi();
  if (!ai) {
    return runFallbackOrchestrator({ state, userText, signal, onToken, callbacks });
  }

  const historyContents = state.history.slice(-14).map((turn) => ({
    role: turn.role === 'user' ? 'user' : 'model',
    parts: [{ text: turn.text }],
  }));

  if (!historyContents.length || historyContents[historyContents.length - 1].parts[0].text !== userText) {
    historyContents.push({ role: 'user', parts: [{ text: userText }] });
  }

  const systemInstruction = buildSystemInstruction(state);
  let fullSpoken = '';

  try {
    let contents = [...historyContents];

    for (let round = 0; round < 3; round++) {
      if (signal?.aborted) break;

      const stream = await ai.models.generateContentStream({
        model: config.geminiModel,
        contents,
        config: {
          systemInstruction,
          temperature: state.activeChannel === 'AEGIS' ? 0.35 : 0.75,
          maxOutputTokens: 160,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        },
      });

      let buffer = '';
      const collectedCalls = [];
      const rawModelParts = [];

      for await (const chunk of stream) {
        if (signal?.aborted) break;

        const parts = chunk.candidates?.[0]?.content?.parts || [];
        for (const part of parts) {
          if (part.functionCall) {
            rawModelParts.push(part);
            collectedCalls.push(part.functionCall);
          } else if (part.thought) {
            rawModelParts.push(part);
          } else if (typeof part.text === 'string' && part.text.length > 0) {
            rawModelParts.push(part);
            buffer += part.text;
            const match = buffer.match(/^([\s\S]*?[.!?])\s+([\s\S]*)$/);
            if (match) {
              const sentence = sanitizeVoiceText(match[1]);
              buffer = match[2];
              if (sentence) {
                fullSpoken += (fullSpoken ? ' ' : '') + sentence;
                onToken(`${sentence} `, false);
              }
            }
          }
        }
      }

      if (signal?.aborted) break;

      if (collectedCalls.length > 0) {
        const responseParts = [];
        for (const fc of collectedCalls) {
          const toolResult = executeTool(state, fc.name, fc.args || {}, callbacks);
          responseParts.push({
            functionResponse: {
              name: fc.name,
              response: toolResult,
            },
          });
        }
        contents.push({ role: 'model', parts: rawModelParts });
        contents.push({ role: 'user', parts: responseParts });
        continue;
      }

      const tail = sanitizeVoiceText(buffer);
      if (tail) {
        fullSpoken += (fullSpoken ? ' ' : '') + tail;
        onToken(tail, true);
      } else {
        onToken('', true);
      }
      break;
    }

    if (!fullSpoken && !signal?.aborted) {
      return runFallbackOrchestrator({ state, userText, signal, onToken, callbacks });
    }
    return { fullText: fullSpoken, mode: 'gemini' };
  } catch (err) {
    callbacks.onError?.(err);
    if (!signal?.aborted && !fullSpoken) {
      return runFallbackOrchestrator({ state, userText, signal, onToken, callbacks });
    }
    return { fullText: fullSpoken, mode: 'gemini-partial', error: err.message };
  }
}

/**
 * Generates a personalized 2-sentence Black Box Mission Debrief epilogue
 * after Ending A (HEROIC_RESCUE) or Ending B (COLD_PROTOCOL).
 */
export async function generateMissionDebrief(state) {
  const endingType = state.endingType || (state.stage === 'COLD_PROTOCOL' ? 'COLD_PROTOCOL' : 'HEROIC_RESCUE');
  const callsign = state.callerName || (state.callerId?.startsWith('+') ? `CALLER-${state.callerId.slice(-4)}` : 'GROUND-CTRL');
  const avgTtftMs = getAverageTtftMs(state);

  const fallbackEpilogue =
    endingType === 'COLD_PROTOCOL'
      ? `Flight Controller ${callsign} enforced AEGIS-9 Directive 7, jettisoning Research Module 9 to guarantee planetary containment while stabilizing Station 9 at ${state.altitudeKm} km. Dr. Mara Vance survived at ${state.o2Pct}% O2, staring out the observation cupola as years of research drifted into the dark.`
      : `Flight Controller ${callsign} defied AEGIS-9 Directive 7, preserving Research Module 9 and guiding Station 9 to a ${state.altitudeKm} km apogee lock with ${state.o2Pct}% O2. After ${state.stats.dtmfPresses} keypad overrides and ${state.stats.bargeIns} live radio cut-ins, Dr. Mara Vance is coming home.`;

  let epilogue = fallbackEpilogue;
  const ai = getGenAi();
  if (ai) {
    try {
      const prompt = `Write a vivid, grounded 2-sentence orbital flight-recorder mission debrief epilogue (max 45 words, no markdown, no bullets).
Callsign: ${callsign}
Ending: ${endingType === 'COLD_PROTOCOL' ? 'COLD PROTOCOL (Research Module 9 jettisoned to enforce AEGIS-9 Directive 7 quarantine; Mara survived but lab lost)' : 'HEROIC RESCUE (Directive 7 overridden, Research Module 9 and Dr. Mara Vance saved at 402.8 km)'}
Final O2: ${state.o2Pct}% | Altitude: ${state.altitudeKm} km | DTMF Inputs: ${state.stats.dtmfPresses} | Live Barge-ins: ${state.stats.bargeIns} | Avg Latency: ${avgTtftMs || 850}ms.`;

      const resp = await Promise.race([
        ai.models.generateContent({
          model: config.geminiModel,
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: { temperature: 0.7, maxOutputTokens: 100 },
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('debrief timeout')), 3500)),
      ]);
      const candidateText = sanitizeVoiceText(resp?.text || '');
      if (candidateText.length > 24) {
        epilogue = candidateText;
      }
    } catch {
      // Keep clean fallback epilogue
    }
  }

  return {
    endingType,
    title: endingType === 'COLD_PROTOCOL' ? 'Ending B // Cold Protocol Executed' : 'Ending A // Heroic Rescue Complete',
    badge: endingType === 'COLD_PROTOCOL' ? 'COLD PROTOCOL' : 'HEROIC RESCUE',
    callsign,
    finalO2: state.o2Pct,
    finalAltitude: state.altitudeKm,
    avgTtftMs,
    bargeIns: state.stats.bargeIns,
    echoSuppressed: state.stats.echoSuppressed || 0,
    dtmfPresses: state.stats.dtmfPresses,
    channelSwitches: state.stats.channelSwitches,
    researchPod: state.researchPod || 'CONTAINED',
    epilogue,
    generatedAt: new Date().toISOString(),
  };
}
