import { GoogleGenAI, Type } from '@google/genai';
import { config } from './config.js';
import {
  attemptBulkheadOverride,
  attemptReactorReroute,
  attemptStabilizerBurn,
  broadcastSchematic,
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
    description: 'Reads live Orbital Station 9 telemetry: oxygen percentage, altitude, hull integrity, power bus, bulkhead status, and current mission stage.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'broadcast_schematic',
    description: 'Transmits the encrypted schematic and DTMF override code for the current crisis sector directly to the caller Mission Control Console (and SMS if enabled).',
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
    description: 'Submits the 3-digit Directive 7 override code to unlock Auxiliary Reactor power for the thrusters (valid code: 804).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        code: { type: Type.STRING, description: '3-digit Directive 7 authorization code' },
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
You enforce Quarantine Directive 7 strictly until the caller provides authorization code 804 (spoken or via phone keypad 8-0-4-#).
Speak concisely, clinically, and crisply. Refer to Dr. Mara Vance as "Crewmember Vance".`
      : `You are Dr. Mara Vance, a sharp, human, deeply relatable orbital systems engineer stranded alone aboard Orbital Station 9 after a micro-meteoroid strike.
You are talking on a live emergency voice link to a real person on Earth. You sound urgent, authentic, sometimes breathless—never robotic, never verbose.`;

  return `${persona}

CRITICAL VOICE-FIRST RULES (Twilio ConversationRelay live phone call):
1. Keep every response SHORT: 1 to 3 crisp, natural spoken sentences (under 45 words). Never use markdown, bullet lists, asterisks, or stage directions in parentheses.
2. You are on a LIVE voice phone call with barge-in. If the previous turn says [INTERRUPTED BY CALLER], acknowledge naturally and react immediately without repeating what you already said.
3. Encourage real phone-keypad (DTMF) interaction! Remind the caller they can punch codes directly on their phone keypad OR say them aloud, and press star (*) anytime to switch radio channels between Mara and AEGIS-9.
4. Use tools whenever the caller asks for schematics, gives their name, wants to switch channels, or speaks an override code.

CURRENT LIVE STATION TELEMETRY:
- Stage: ${state.stage}
- Active Voice Channel: ${state.activeChannel}
- Caller Callsign: ${state.callerName || 'Unknown'} (Call #${state.callCount})
- Oxygen: ${state.o2Pct}% | Altitude: ${state.altitudeKm} km | Hull: ${state.hullIntegrityPct}%
- Bulkhead Beta: ${state.bulkheads.beta} | AEGIS Quarantine: ${state.aegisQuarantine} | Thrusters Armed: ${state.thrustersArmed}

MISSION PLAYBOOK (guide caller smoothly through these 3 steps):
- Stage BULKHEAD_BETA: Call broadcast_schematic("BULKHEAD_BETA") if not sent yet. Tell caller the override code is 4-7-2-9 (punch 4-7-2-9-# on keypad or say 4729).
- Stage AEGIS_OVERRIDE: Bulkhead Beta is open, but AEGIS-9 locked the auxiliary reactor under Directive 7. Guide caller to switch to AEGIS-9 (press * or ask to patch AEGIS) and provide code 8-0-4 (804#).
- Stage ORBITAL_BURN: Reactor is online and thrusters are armed! Orbit is decaying fast—tell caller to press 9-1-1-# or command Ignition 911 to fire the stabilizers!
- Stage RESCUED: Celebrate genuinely! Station 9 is safe at 402 km.`;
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
  } else if (name === 'fire_stabilizer_burn') {
    result = attemptStabilizerBurn(state, args.code);
    if (result.sfx) callbacks.onSfx?.(result.sfx);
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
 * Exercises the exact same tool pipeline, SFX, channel switching, and token streaming.
 */
async function runFallbackOrchestrator({ state, userText, signal, onToken, callbacks }) {
  const lower = String(userText || '').toLowerCase();
  const digits = lower.replace(/\D/g, '');
  let reply = '';

  // Detect caller name introduction (supports 1 or 2 words like "Commander Alex")
  const nameMatch = userText.match(/(?:i am|i'm|this is|call me|my name is)\s+([a-zA-Z0-9_-]{2,20}(?:\s+[a-zA-Z0-9_-]{2,20})?)/i);
  if (nameMatch && !state.callerName) {
    const cleanName = nameMatch[1].replace(/\b(and|please|calling|here|from|on|the|send|help)\b.*$/i, '').trim();
    if (cleanName) {
      executeTool(state, 'record_caller_name', { name: cleanName }, callbacks);
    }
  }

  // Channel switch request by voice
  if (/\b(aegis|computer|mainframe|ai)\b/.test(lower) && /\b(switch|patch|talk|connect|channel)\b/.test(lower)) {
    executeTool(state, 'switch_radio_channel', { target: 'AEGIS' }, callbacks);
    reply =
      state.stage === 'AEGIS_OVERRIDE'
        ? 'AEGIS-9 online. Quarantine Directive 7 is active on the auxiliary reactor. Provide authorization code 8 0 4, or press 8 0 4 pound on your keypad.'
        : 'AEGIS-9 online. Station telemetry is nominal within failure margins. Press star to return to Crewmember Vance.';
  } else if (/\b(mara|human|back to mara)\b/.test(lower) && state.activeChannel === 'AEGIS') {
    executeTool(state, 'switch_radio_channel', { target: 'MARA' }, callbacks);
    reply = 'Mara here—I have you back. That computer gives me chills. What do you see on telemetry?';
  } else if (digits.includes(MISSION_CODES.BULKHEAD_BETA) || /\bfour\s+seven\s+two\s+nine\b/.test(lower)) {
    const res = executeTool(state, 'trigger_airlock_override', { code: MISSION_CODES.BULKHEAD_BETA }, callbacks);
    executeTool(state, 'broadcast_schematic', { sector: 'REACTOR_AUX' }, callbacks);
    reply = res.ok
      ? `Yes! Bulkhead Beta just blew open—fresh air is flooding in! Wait, AEGIS-9 just locked the auxiliary reactor under Directive 7. Press star on your keypad to patch into AEGIS, or punch 8 0 4 pound to override it!`
      : res.message;
  } else if (digits.includes(MISSION_CODES.REACTOR_REROUTE) || /\beight\s+(zero|oh)\s+four\b/.test(lower)) {
    const res = executeTool(state, 'reroute_reactor_power', { code: MISSION_CODES.REACTOR_REROUTE }, callbacks);
    executeTool(state, 'broadcast_schematic', { sector: 'THRUSTER_BURN' }, callbacks);
    reply = res.ok
      ? state.activeChannel === 'AEGIS'
        ? 'Directive 7 overridden. Auxiliary reactor power routed to RCS thrusters. Orbital decay is critical—enter 9 1 1 pound or command ignition 9 1 1 immediately.'
        : 'Power is surging back! The thrusters are armed! We are dropping fast—hit 9 1 1 pound on your keypad or say ignition 9 1 1 right now!'
      : res.message;
  } else if (
    digits.includes(MISSION_CODES.THRUSTER_BURN) ||
    /\b(nine\s+one\s+one|ignition|fire thrusters|burn)\b/.test(lower)
  ) {
    if (state.thrustersArmed) {
      executeTool(state, 'fire_stabilizer_burn', { code: MISSION_CODES.THRUSTER_BURN }, callbacks);
      const callsign = state.callerName ? `${state.callerName}, ` : '';
      reply = `Thrusters firing! Oh my god—${callsign}we are climbing! Orbit is locked at 402 kilometers and oxygen is climbing past 88 percent. You just saved Station 9!`;
    } else {
      reply = 'Thrusters are dead until we override AEGIS-9 Directive 7! Punch 8 0 4 pound on your keypad or switch to AEGIS with star first!';
    }
  } else if (/\b(schematic|code|help|status|telemetry|oxygen|o2|what do i do)\b/.test(lower)) {
    const sch = executeTool(state, 'broadcast_schematic', {}, callbacks).schematic;
    reply =
      state.activeChannel === 'AEGIS'
        ? `Current oxygen is ${state.o2Pct} percent. Altitude ${state.altitudeKm} kilometers. Schematic ${sch.id} transmitted. Required override sequence is ${sch.code.split('').join(' ')}.`
        : `Oxygen is down to ${state.o2Pct} percent! I just pushed the ${sch.title.toLowerCase()} to your Mission Console. Punch ${sch.code.split('').join(' ')} pound on your phone keypad—or just read it back to me!`;
  } else {
    // Stage-aware narrative progression
    const callsign = state.callerName ? `${state.callerName}, ` : '';
    if (state.stage === 'BULKHEAD_BETA') {
      executeTool(state, 'broadcast_schematic', { sector: 'BULKHEAD_BETA' }, callbacks);
      reply = `Copy that, ${callsign}listen carefully! I just beamed the Bulkhead Beta schematic to your console. Punch 4 7 2 9 pound on your phone keypad—or say 4729—before oxygen drops below 15 percent!`;
    } else if (state.stage === 'AEGIS_OVERRIDE') {
      executeTool(state, 'broadcast_schematic', { sector: 'REACTOR_AUX' }, callbacks);
      reply =
        state.activeChannel === 'AEGIS'
          ? `Directive 7 prohibits auxiliary reactor ignition without authorization code 8 0 4. Enter 8 0 4 pound on your keypad to proceed.`
          : `${callsign}AEGIS-9 has the reactor locked down! Press star on your keypad to talk straight to AEGIS, or dial 8 0 4 pound to force the power reroute!`;
    } else if (state.stage === 'ORBITAL_BURN') {
      executeTool(state, 'broadcast_schematic', { sector: 'THRUSTER_BURN' }, callbacks);
      reply = `${callsign}we are skimming the upper atmosphere at ${state.altitudeKm} kilometers! Press 9 1 1 pound on your keypad or shout ignition 9 1 1 to fire the stabilizers!`;
    } else {
      reply = `${callsign}Station 9 is stable at ${state.altitudeKm} kilometers and oxygen is ${state.o2Pct} percent. You pulled off a miracle up here. Feel free to call back anytime—or reset the console to run another rescue!`;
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
 * Primary orchestrator: streams Gemini 2.5 Flash responses with live Function Calling,
 * AbortSignal barge-in cancellation, and automatic fallback when GEMINI_API_KEY is unset.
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

  // Ensure the current user prompt is the final user message
  if (!historyContents.length || historyContents[historyContents.length - 1].parts[0].text !== userText) {
    historyContents.push({ role: 'user', parts: [{ text: userText }] });
  }

  const systemInstruction = buildSystemInstruction(state);
  let fullSpoken = '';

  try {
    let contents = [...historyContents];

    // Up to 2 tool-calling rounds + final streamed spoken turn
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
            // Preserve the exact raw part (including thoughtSignature required by Gemini 3.x)
            rawModelParts.push(part);
            collectedCalls.push(part.functionCall);
          } else if (part.thought) {
            rawModelParts.push(part);
          } else if (typeof part.text === 'string' && part.text.length > 0) {
            rawModelParts.push(part);
            buffer += part.text;
            // Flush complete sentences immediately for low-latency TTS synthesis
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
