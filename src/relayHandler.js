import { config, isTwilioConfigured } from './config.js';
import { recordCallEnd, recordCallStart, recordRescue, saveMissionState } from './db.js';
import { generateMissionDebrief, generateVoiceTurn } from './llmOrchestrator.js';
import {
  broadcastSchematic,
  getAverageTtftMs,
  getMissionSummary,
  isMissionComplete,
  processDtmfDigit,
  pruneInterruptedAssistantTurn,
  recordTtftSample,
  recordTurn,
  startCallOnMission,
  switchChannel,
  tickOrbitalPhysics,
} from './missionEngine.js';
import { sendSchematicSms, triggerOutboundDistressCall } from './twilioService.js';

const pendingBlackoutTimers = new Map();

export function scheduleOrbitalBlackoutCallback({
  callerId,
  callerName,
  source = 'twilio',
  delaySeconds = 15,
  publicHttpBase,
  eventBus,
  activeSessions,
  state,
}) {
  const safeDelay = Math.min(30, Math.max(8, Math.round(Number(delaySeconds) || 15)));
  const fireAtIso = new Date(Date.now() + safeDelay * 1000).toISOString();

  if (pendingBlackoutTimers.has(callerId)) {
    clearTimeout(pendingBlackoutTimers.get(callerId));
    pendingBlackoutTimers.delete(callerId);
  }

  if (state) {
    state.blackoutCallbackScheduledAt = fireAtIso;
    saveMissionState(callerId, state);
  }

  const isRealPhone = /^\+[1-9]\d{6,14}$/.test(String(callerId || '')) && isTwilioConfigured();

  eventBus.emit('blackout_scheduled', {
    callerId,
    source: isRealPhone ? 'twilio' : source,
    delaySeconds: safeDelay,
    fireAt: fireAtIso,
    willDialRealPhone: isRealPhone,
    ts: new Date().toISOString(),
  });

  if (isRealPhone) {
    const timer = setTimeout(async () => {
      pendingBlackoutTimers.delete(callerId);
      try {
        const res = await triggerOutboundDistressCall({
          to: callerId,
          publicHttpBase,
          callerName,
          mode: 'callback',
        });
        eventBus.emit('system_log', {
          level: 'info',
          callSid: res.callSid,
          message: `Orbital blackout cleared — outbound callback initiated to ${res.to} (${res.callSid})`,
          ts: new Date().toISOString(),
        });
      } catch (err) {
        eventBus.emit('system_log', {
          level: 'error',
          callSid: 'BLACKOUT-CB',
          message: `Blackout callback failed: ${err.message}`,
          ts: new Date().toISOString(),
        });
      }
    }, safeDelay * 1000);
    pendingBlackoutTimers.set(callerId, timer);
  }

  // If an active session exists for this caller, hang up gracefully after a short buffer so the blackout warning finishes
  for (const sess of activeSessions.values()) {
    if (sess.callerId === callerId && typeof sess.sendEndAfterDelay === 'function') {
      sess.sendEndAfterDelay(4200, { reason: 'orbital_blackout', callbackInSeconds: safeDelay });
    }
  }

  return {
    ok: true,
    callerId,
    delaySeconds: safeDelay,
    fireAt: fireAtIso,
    willDialRealPhone: isRealPhone,
    message: isRealPhone
      ? `Solar blackout active. Station 9 will call ${callerId} back in ${safeDelay} seconds.`
      : `Solar blackout active. Mission Console simulator will auto-reconnect in ${safeDelay} seconds.`,
  };
}

export function attachConversationRelayHandler({ socket, publicHttpBase, eventBus, activeSessions }) {
  let state = null;
  let callSid = `SIM-${Date.now()}`;
  let callerId = 'simulator-local';
  let source = 'twilio';
  let callLogId = 0;
  let currentAbort = null;
  let physicsTimer = null;
  let endCallTimer = null;
  let lastStreamedAssistantText = '';
  let lastAssistantSpeakAt = 0;
  let criticalAlarmPlayed = false;
  let debriefLoggedThisCall = false;

  async function finalizeMissionDebrief() {
    if (!state || !isMissionComplete(state) || debriefLoggedThisCall) return;
    debriefLoggedThisCall = true;

    const debrief = await generateMissionDebrief(state);
    state.debrief = debrief;
    saveMissionState(callerId, state);

    recordRescue({
      callerId,
      callsign: debrief.callsign,
      finalO2: state.o2Pct,
      finalAltitude: state.altitudeKm,
      bargeIns: state.stats.bargeIns,
      dtmfPresses: state.stats.dtmfPresses,
      channelSwitches: state.stats.channelSwitches,
      endingType: debrief.endingType,
      avgTtftMs: getAverageTtftMs(state),
      epilogue: debrief.epilogue,
    });

    eventBus.emit('rescue_logged', {
      callSid,
      callerId,
      callsign: debrief.callsign,
      endingType: debrief.endingType,
      debrief,
      summary: getMissionSummary(state),
      ts: new Date().toISOString(),
    });
    eventBus.emit('debrief_ready', {
      callSid,
      callerId,
      debrief,
      summary: getMissionSummary(state),
      ts: new Date().toISOString(),
    });
    emitTelemetry();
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

  function speakDirect(text, { interruptible = true, channelOverride } = {}) {
    if (!text) return;
    const speakerKey = channelOverride || state?.activeChannel || 'MARA';
    const voiceCfg = config.voices[speakerKey] || config.voices.MARA;
    lastStreamedAssistantText = text;
    lastAssistantSpeakAt = Date.now();
    recordTurn(state, { role: 'assistant', speaker: speakerKey, text });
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
      speaker: speakerKey,
      text,
      ts: new Date().toISOString(),
    });
  }

  /**
   * Dramatic Auto-Handoff Ending:
   * - HEROIC_RESCUE (911#): If caller is currently on AEGIS-9 (en-GB), AEGIS confirms orbit clinically,
   *   then server automatically switches voice back to Dr. Mara Vance (en-US) + mara-comms.wav for emotional rescue!
   * - COLD_PROTOCOL (660#): AEGIS-9 (en-GB) confirms Research Module 9 jettison, then hands back to Mara (en-US)
   *   for a haunting sign-off!
   */
  function performAutoHandoffEnding(endingType) {
    const callsign = state.callerName ? `${state.callerName}, ` : '';
    if (endingType === 'HEROIC_RESCUE') {
      if (state.activeChannel === 'AEGIS') {
        speakDirect(
          'Stabilizer burn confirmed. Delta-V plus 142 meters per second achieved. Apogee locked at 402.8 kilometers. Restoring private crew channel to Doctor Mara Vance.',
          { interruptible: false, channelOverride: 'AEGIS' }
        );
        const sw = switchChannel(state, 'MARA');
        sendSfx(sw.sfx, { preemptible: false, interruptible: false });
        sendLanguageSwitch('MARA');
        emitTelemetry();
      }
      speakDirect(
        `${callsign}oh my god—we are climbing! Orbit is locked at 402.8 kilometers, Research Module 9 is intact, and oxygen is surging past 88 percent. You actually saved Station 9! Thank you!`,
        { interruptible: true, channelOverride: 'MARA' }
      );
      void finalizeMissionDebrief();
      return;
    }

    if (endingType === 'COLD_PROTOCOL') {
      if (state.activeChannel !== 'AEGIS') {
        const swAegis = switchChannel(state, 'AEGIS');
        sendSfx(swAegis.sfx, { preemptible: false, interruptible: false });
        sendLanguageSwitch('AEGIS');
        emitTelemetry();
      }
      speakDirect(
        'Directive 7 Cold Protocol executed. Research Module 9 explosive bolts fired. Bio-containment secured and reduced station mass stabilized at 398.4 kilometers. Restoring crew channel.',
        { interruptible: false, channelOverride: 'AEGIS' }
      );
      const swMara = switchChannel(state, 'MARA');
      sendSfx(swMara.sfx, { preemptible: false, interruptible: false });
      sendLanguageSwitch('MARA');
      emitTelemetry();
      speakDirect(
        `${callsign}it is gone... Research Module 9 just drifted out of the viewport. I am alive at 398 kilometers, and Earth is safe—I just hope we made the right call.`,
        { interruptible: true, channelOverride: 'MARA' }
      );
      void finalizeMissionDebrief();
    }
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
    let voiceEndingHandled = false;
    lastStreamedAssistantText = '';

    const result = await generateVoiceTurn({
      state,
      userText,
      signal: turnAbort.signal,
      onToken: (token, isLast) => {
        if (turnAbort.signal.aborted || voiceEndingHandled) return;
        if (firstTokenMs === null) {
          firstTokenMs = Date.now() - startedAt;
          recordTtftSample(state, firstTokenMs);
        }
        accumulated += token;
        lastStreamedAssistantText = accumulated.trim();
        lastAssistantSpeakAt = Date.now();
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
        onEndingTriggered: ({ endingType }) => {
          // Ensure voice-triggered endings also deliver the full AEGIS -> Mara auto-handoff climax
          voiceEndingHandled = true;
          performAutoHandoffEnding(endingType);
        },
        onScheduleBlackout: (delaySeconds) =>
          scheduleOrbitalBlackoutCallback({
            callerId,
            callerName: state.callerName,
            source,
            delaySeconds,
            publicHttpBase,
            eventBus,
            activeSessions,
            state,
          }),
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

    if (!turnAbort.signal.aborted && !voiceEndingHandled && result.fullText) {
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

    if (isMissionComplete(state)) {
      void finalizeMissionDebrief();
    }
    emitTelemetry();
  }

  function handleInterruptMessage(msg) {
    if (!state) return;
    const now = Date.now();
    const rawCut = String(msg.utteranceUntilInterrupt || '').trim();

    // Echo-Resistant Barge-In Filtering:
    // 1. Suppress accidental post-DTMF acoustic echo (< 800ms after pressing a phone key)
    // 2. Suppress tiny initial speakerphone echo (< 900ms into assistant utterance with < 8 chars) on real Twilio calls
    const msSinceDtmf = now - (state.lastDtmfAt || 0);
    const msSinceSpeak = now - lastAssistantSpeakAt;
    const isPostDtmfEcho = msSinceDtmf < 800;
    const isSpeakerphoneBleed = source === 'twilio' && msSinceSpeak < 900 && rawCut.length < 8;

    if (isPostDtmfEcho || isSpeakerphoneBleed) {
      state.stats.echoSuppressed = (state.stats.echoSuppressed || 0) + 1;
      saveMissionState(callerId, state);
      eventBus.emit('echo_suppressed', {
        callSid,
        callerId,
        reason: isPostDtmfEcho ? 'post_dtmf_debounce' : 'speakerphone_micro_echo',
        msSinceDtmf,
        utteranceLength: rawCut.length,
        echoSuppressed: state.stats.echoSuppressed,
        ts: new Date().toISOString(),
      });
      emitTelemetry();
      return;
    }

    const wasGenerating = Boolean(currentAbort);
    cancelActiveGeneration();

    const heardSoFar = rawCut || lastStreamedAssistantText.slice(0, 60);
    if (wasGenerating && lastStreamedAssistantText) {
      recordTurn(state, {
        role: 'assistant',
        speaker: state.activeChannel,
        text: `${heardSoFar}... [INTERRUPTED BY CALLER]`,
        interrupted: true,
      });
      state.stats.bargeIns += 1;
      saveMissionState(callerId, state);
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
            'Yes! Bulkhead Beta just hissed open—oxygen is recovering! Wait—AEGIS-9 just triggered Directive 7 over bio-specimen 9-B in Research Module 9! Press star to talk to AEGIS, then choose 8 0 4 pound to save the lab, or 6 6 0 pound to jettison it!'
          );
        } else if (res.newStage === 'ORBITAL_BURN') {
          const nextSch = broadcastSchematic(state, 'THRUSTER_BURN');
          void handleSchematicDispatch(nextSch);
          const msgText =
            state.activeChannel === 'AEGIS'
              ? 'Directive 7 overridden. Research Module 9 remains attached and auxiliary reactor power is routed to thrusters. Orbital decay is critical—enter 9 1 1 pound immediately to fire stabilizers.'
              : 'Power surge confirmed—thrusters are armed and the lab is safe! We are skimming the atmosphere! Punch 9 1 1 pound right now to fire the stabilizers!';
          speakDirect(msgText);
        } else if (res.newStage === 'RESCUED') {
          performAutoHandoffEnding('HEROIC_RESCUE');
        } else if (res.newStage === 'COLD_PROTOCOL') {
          performAutoHandoffEnding('COLD_PROTOCOL');
        }
      } else if (!res.ok) {
        speakDirect(
          state.activeChannel === 'AEGIS'
            ? `Authorization sequence rejected. ${res.message}`
            : 'Negative—that code buzzed red! Check the schematic or press zero on your keypad and I will re-send it!'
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
    const mode = custom.mode || 'inbound';

    state = startCallOnMission(callerId);
    callLogId = recordCallStart({ callSid, callerId, source });

    activeSessions.set(callSid, {
      callSid,
      callerId,
      source,
      startedAt: new Date().toISOString(),
      resetState: (freshState) => {
        cancelActiveGeneration();
        state = freshState;
        state.callCount = Math.max(1, state.callCount || 1);
        debriefLoggedThisCall = false;
        criticalAlarmPlayed = false;
        lastStreamedAssistantText = '';
        sendLanguageSwitch('MARA');
      },
      sendEnd: (handoff = {}) => sendFrame({ type: 'end', handoffData: JSON.stringify({ stage: state.stage, ...handoff }) }),
      sendEndAfterDelay: (ms, handoff = {}) => {
        if (endCallTimer) clearTimeout(endCallTimer);
        endCallTimer = setTimeout(() => {
          sendFrame({ type: 'end', handoffData: JSON.stringify({ stage: state?.stage, ...handoff }) });
        }, ms);
      },
    });

    if (state.stage === 'BULKHEAD_BETA') {
      const sch = broadcastSchematic(state, 'BULKHEAD_BETA');
      void handleSchematicDispatch(sch);
    }

    physicsTimer = setInterval(() => {
      if (!state) return;
      tickOrbitalPhysics(state, 5);
      if (!isMissionComplete(state) && state.o2Pct < 19.0 && !criticalAlarmPlayed) {
        criticalAlarmPlayed = true;
        sendSfx('alarm', { preemptible: true, interruptible: true });
      }
      emitTelemetry();
    }, 5000);

    eventBus.emit('call_connected', {
      callSid,
      callerId,
      source,
      mode,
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
    if (endCallTimer) {
      clearTimeout(endCallTimer);
      endCallTimer = null;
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
