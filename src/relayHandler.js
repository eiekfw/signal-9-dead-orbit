import { config } from './config.js';
import { recordCallEnd, recordCallStart, recordRescue } from './db.js';
import { generateVoiceTurn } from './llmOrchestrator.js';
import {
  broadcastSchematic,
  getMissionSummary,
  processDtmfDigit,
  pruneInterruptedAssistantTurn,
  recordTurn,
  startCallOnMission,
  tickOrbitalPhysics,
} from './missionEngine.js';
import { sendSchematicSms } from './twilioService.js';

export function attachConversationRelayHandler({ socket, publicHttpBase, eventBus, activeSessions }) {
  let state = null;
  let callSid = `SIM-${Date.now()}`;
  let callerId = 'simulator-local';
  let source = 'twilio';
  let callLogId = 0;
  let currentAbort = null;
  let physicsTimer = null;
  let lastStreamedAssistantText = '';
  let criticalAlarmPlayed = false;
  let rescueLoggedThisCall = false;

  function maybeLogRescue() {
    if (!state || state.stage !== 'RESCUED' || rescueLoggedThisCall) return;
    rescueLoggedThisCall = true;
    recordRescue({
      callerId,
      callsign: state.callerName || (callerId.startsWith('+') ? `CALLER-${callerId.slice(-4)}` : 'GROUND-CTRL'),
      finalO2: state.o2Pct,
      finalAltitude: state.altitudeKm,
      bargeIns: state.stats.bargeIns,
      dtmfPresses: state.stats.dtmfPresses,
      channelSwitches: state.stats.channelSwitches,
    });
    eventBus.emit('rescue_logged', {
      callSid,
      callerId,
      callsign: state.callerName || 'GROUND-CTRL',
      summary: getMissionSummary(state),
      ts: new Date().toISOString(),
    });
  }

  function sendFrame(frame) {
    if (socket.readyState !== 1) return;
    socket.send(JSON.stringify(frame));
    eventBus.emit('relay_frame', {
      direction: 'OUTBOUND',
      callSid,
      callerId,
      ts: new Date().toISOString(),
      frame,
    });
  }

  function sendSfx(sfxKey, { preemptible = false, interruptible = true } = {}) {
    if (!sfxKey) return;
    const url = `${publicHttpBase}/audio/${sfxKey}.wav`;
    sendFrame({
      type: 'play',
      source: url,
      loop: 1,
      preemptible,
      interruptible,
    });
  }

  function sendLanguageSwitch(channelKey) {
    const voiceCfg = config.voices[channelKey] || config.voices.MARA;
    sendFrame({
      type: 'language',
      ttsLanguage: voiceCfg.code,
      transcriptionLanguage: 'en-US',
    });
  }

  function speakDirect(text, { interruptible = true } = {}) {
    if (!text) return;
    const voiceCfg = config.voices[state?.activeChannel || 'MARA'] || config.voices.MARA;
    lastStreamedAssistantText = text;
    recordTurn(state, { role: 'assistant', speaker: state.activeChannel, text });
    sendFrame({
      type: 'text',
      token: text,
      last: true,
      lang: voiceCfg.code,
      interruptible,
    });
    eventBus.emit('transcript', {
      callSid,
      callerId,
      role: 'assistant',
      speaker: state.activeChannel,
      text,
      ts: new Date().toISOString(),
    });
  }

  function emitTelemetry() {
    if (!state) return;
    eventBus.emit('telemetry', {
      callSid,
      callerId,
      source,
      summary: getMissionSummary(state),
      ts: new Date().toISOString(),
    });
  }

  async function handleSchematicDispatch(schematic) {
    eventBus.emit('schematic', {
      callSid,
      callerId,
      schematic,
      ts: new Date().toISOString(),
    });
    if (source === 'twilio' && callerId.startsWith('+')) {
      const smsRes = await sendSchematicSms({ to: callerId, schematic });
      eventBus.emit('tool_call', {
        callSid,
        callerId,
        name: 'twilio_sms_sidechannel',
        args: { to: callerId, schematicId: schematic.id },
        result: smsRes,
        ts: new Date().toISOString(),
      });
    }
  }

  function cancelActiveGeneration() {
    if (currentAbort) {
      currentAbort.abort();
      currentAbort = null;
    }
  }

  async function handlePromptMessage(msg) {
    if (!state) return;
    // Ignore non-final interim chunks if Twilio sends partial prompts
    if (msg.last === false) return;
    const userText = String(msg.voicePrompt || '').trim();
    if (!userText) return;

    cancelActiveGeneration();
    const turnAbort = new AbortController();
    currentAbort = turnAbort;

    recordTurn(state, { role: 'user', speaker: 'CALLER', text: userText });
    eventBus.emit('transcript', {
      callSid,
      callerId,
      role: 'user',
      speaker: 'CALLER',
      text: userText,
      ts: new Date().toISOString(),
    });

    const startedAt = Date.now();
    let firstTokenMs = null;
    let accumulated = '';
    lastStreamedAssistantText = '';

    const result = await generateVoiceTurn({
      state,
      userText,
      signal: turnAbort.signal,
      onToken: (token, isLast) => {
        if (turnAbort.signal.aborted) return;
        if (firstTokenMs === null) {
          firstTokenMs = Date.now() - startedAt;
        }
        accumulated += token;
        lastStreamedAssistantText = accumulated.trim();
        const voiceCfg = config.voices[state.activeChannel] || config.voices.MARA;
        sendFrame({
          type: 'text',
          token,
          last: Boolean(isLast),
          lang: voiceCfg.code,
          interruptible: true,
        });
      },
      callbacks: {
        onSfx: (sfxKey) => sendSfx(sfxKey),
        onChannelSwitch: (sw) => {
          sendSfx(sw.sfx);
          sendLanguageSwitch(sw.activeChannel);
          emitTelemetry();
        },
        onSchematic: (schematic) => {
          void handleSchematicDispatch(schematic);
          emitTelemetry();
        },
        onToolCall: (evt) => {
          eventBus.emit('tool_call', {
            callSid,
            callerId,
            ...evt,
            ts: new Date().toISOString(),
          });
          emitTelemetry();
        },
        onError: (err) => {
          eventBus.emit('system_log', {
            level: 'warn',
            callSid,
            message: `Gemini fallback triggered: ${err.message}`,
            ts: new Date().toISOString(),
          });
        },
      },
    });

    if (currentAbort === turnAbort) {
      currentAbort = null;
    }

    if (!turnAbort.signal.aborted && result.fullText) {
      recordTurn(state, {
        role: 'assistant',
        speaker: state.activeChannel,
        text: result.fullText,
      });
      eventBus.emit('transcript', {
        callSid,
        callerId,
        role: 'assistant',
        speaker: state.activeChannel,
        text: result.fullText,
        latencyMs: firstTokenMs,
        mode: result.mode,
        ts: new Date().toISOString(),
      });
    }

    maybeLogRescue();
    emitTelemetry();
  }

  function handleInterruptMessage(msg) {
    if (!state) return;
    const wasGenerating = Boolean(currentAbort);
    cancelActiveGeneration();

    const heardSoFar = msg.utteranceUntilInterrupt || lastStreamedAssistantText.slice(0, 60);
    // If assistant was mid-stream and hadn't saved its turn yet, save the pruned turn so LLM remembers exact interruption point
    if (wasGenerating && lastStreamedAssistantText) {
      recordTurn(state, {
        role: 'assistant',
        speaker: state.activeChannel,
        text: `${heardSoFar}... [INTERRUPTED BY CALLER]`,
        interrupted: true,
      });
      state.stats.bargeIns += 1;
    } else {
      pruneInterruptedAssistantTurn(state, heardSoFar);
    }

    eventBus.emit('barge_in', {
      callSid,
      callerId,
      utteranceUntilInterrupt: heardSoFar,
      bargeIns: state.stats.bargeIns,
      ts: new Date().toISOString(),
    });
    emitTelemetry();
  }

  function handleDtmfMessage(msg) {
    if (!state) return;
    const digit = String(msg.digit || '').trim();
    if (!digit) return;

    cancelActiveGeneration();
    const res = processDtmfDigit(state, digit);

    eventBus.emit('dtmf', {
      callSid,
      callerId,
      digit,
      result: res,
      ts: new Date().toISOString(),
    });

    if (res.action === 'CHANNEL_SWITCH') {
      sendSfx(res.sfx);
      sendLanguageSwitch(res.activeChannel);
      speakDirect(res.spokenPrompt);
    } else if (res.action === 'SCHEMATIC_SENT') {
      sendSfx(res.sfx);
      void handleSchematicDispatch(res.schematic);
      speakDirect(res.spokenPrompt);
    } else if (res.action === 'BUFFER_DIGIT') {
      sendSfx('keypad-beep', { preemptible: true });
    } else if (res.action === 'CODE_EVALUATED') {
      sendSfx(res.sfx);
      if (res.ok && res.stageChanged) {
        if (res.newStage === 'AEGIS_OVERRIDE') {
          const nextSch = broadcastSchematic(state, 'REACTOR_AUX');
          void handleSchematicDispatch(nextSch);
          speakDirect(
            'Yes! Bulkhead Beta just hissed open—oxygen is recovering! Wait—AEGIS-9 just locked the auxiliary reactor under Directive 7. Press star on your keypad to talk to AEGIS, or punch 8 0 4 pound to override it!'
          );
        } else if (res.newStage === 'ORBITAL_BURN') {
          const nextSch = broadcastSchematic(state, 'THRUSTER_BURN');
          void handleSchematicDispatch(nextSch);
          const msgText =
            state.activeChannel === 'AEGIS'
              ? 'Directive 7 overridden. Auxiliary reactor power routed to thrusters. Orbital decay is critical—enter 9 1 1 pound immediately to fire stabilizers.'
              : 'Power surge confirmed—thrusters are armed! We are skimming the atmosphere! Punch 9 1 1 pound right now to fire the stabilizers!';
          speakDirect(msgText);
        } else if (res.newStage === 'RESCUED') {
          maybeLogRescue();
          const callsign = state.callerName ? `${state.callerName}, ` : '';
          speakDirect(
            `Stabilizers firing! ${callsign}we are climbing back to safe orbit—402 kilometers and holding! Oxygen is climbing past 88 percent. You actually saved Station 9! Thank you!`
          );
        }
      } else if (!res.ok) {
        speakDirect(
          state.activeChannel === 'AEGIS'
            ? `Authorization sequence rejected. ${res.message}`
            : `Negative—that code buzzed red! Check the schematic or press zero on your keypad and I will re-send it!`
        );
      } else if (res.alreadyDone) {
        speakDirect(res.message);
      }
    }

    emitTelemetry();
  }

  function handleSetupMessage(msg) {
    const custom = msg.customParameters || {};
    callSid = msg.callSid || custom.initialCallSid || `SIM-${Date.now()}`;
    callerId = custom.callerId || msg.from || 'simulator-local';
    source = custom.source === 'browser-simulator' ? 'browser-simulator' : 'twilio';

    state = startCallOnMission(callerId);
    callLogId = recordCallStart({ callSid, callerId, source });

    activeSessions.set(callSid, {
      callSid,
      callerId,
      source,
      startedAt: new Date().toISOString(),
      sendEnd: () => sendFrame({ type: 'end', handoffData: JSON.stringify({ stage: state.stage }) }),
    });

    // If first time in BULKHEAD_BETA, push initial alarm cue and schematic to Mission Console
    if (state.stage === 'BULKHEAD_BETA') {
      const sch = broadcastSchematic(state, 'BULKHEAD_BETA');
      void handleSchematicDispatch(sch);
    }

    // Real-time orbital physics tick every 5 seconds during live call
    physicsTimer = setInterval(() => {
      if (!state) return;
      tickOrbitalPhysics(state, 5);
      if (state.stage !== 'RESCUED' && state.o2Pct < 19.0 && !criticalAlarmPlayed) {
        criticalAlarmPlayed = true;
        sendSfx('alarm', { preemptible: true, interruptible: true });
      }
      emitTelemetry();
    }, 5000);

    eventBus.emit('call_connected', {
      callSid,
      callerId,
      source,
      from: msg.from || callerId,
      to: msg.to || config.twilioPhoneNumber || 'SIGNAL-9',
      summary: getMissionSummary(state),
      ts: new Date().toISOString(),
    });
    emitTelemetry();
  }

  socket.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    eventBus.emit('relay_frame', {
      direction: 'INBOUND',
      callSid,
      callerId,
      ts: new Date().toISOString(),
      frame: msg,
    });

    if (msg.type === 'setup') {
      handleSetupMessage(msg);
    } else if (msg.type === 'prompt') {
      await handlePromptMessage(msg);
    } else if (msg.type === 'interrupt') {
      handleInterruptMessage(msg);
    } else if (msg.type === 'dtmf') {
      handleDtmfMessage(msg);
    } else if (msg.type === 'error') {
      eventBus.emit('system_log', {
        level: 'error',
        callSid,
        message: `Twilio ConversationRelay error: ${msg.description || JSON.stringify(msg)}`,
        ts: new Date().toISOString(),
      });
    }
  });

  socket.on('close', () => {
    cancelActiveGeneration();
    if (physicsTimer) {
      clearInterval(physicsTimer);
      physicsTimer = null;
    }
    activeSessions.delete(callSid);
    if (state) {
      recordCallEnd(callLogId, {
        bargeIns: state.stats.bargeIns,
        dtmfPresses: state.stats.dtmfPresses,
        channelSwitches: state.stats.channelSwitches,
        finalStage: state.stage,
      });
      eventBus.emit('call_ended', {
        callSid,
        callerId,
        source,
        summary: getMissionSummary(state),
        ts: new Date().toISOString(),
      });
    }
  });
}
