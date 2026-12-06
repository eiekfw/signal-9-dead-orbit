const SIM_CALLER_ID = 'browser-simulator-01';

const el = {
  linkBeacon: document.getElementById('linkBeacon'),
  callStatusPill: document.getElementById('callStatusPill'),
  channelPill: document.getElementById('channelPill'),
  aiModePill: document.getElementById('aiModePill'),
  phonePill: document.getElementById('phonePill'),
  stageBadge: document.getElementById('stageBadge'),
  o2Val: document.getElementById('o2Val'),
  o2Bar: document.getElementById('o2Bar'),
  altVal: document.getElementById('altVal'),
  altBar: document.getElementById('altBar'),
  radarAltText: document.getElementById('radarAltText'),
  radarHullText: document.getElementById('radarHullText'),
  satelliteMarker: document.getElementById('satelliteMarker'),
  busComms: document.getElementById('busComms'),
  busLife: document.getElementById('busLife'),
  busAirlock: document.getElementById('busAirlock'),
  busThrusters: document.getElementById('busThrusters'),
  bhBeta: document.getElementById('bhBeta'),
  aegisLockPill: document.getElementById('aegisLockPill'),
  missionSteps: document.getElementById('missionSteps'),
  schematicId: document.getElementById('schematicId'),
  schematicDiagram: document.getElementById('schematicDiagram'),
  transcriptFeed: document.getElementById('transcriptFeed'),
  btnToggleAudio: document.getElementById('btnToggleAudio'),
  btnResetMission: document.getElementById('btnResetMission'),
  btnConnectCall: document.getElementById('btnConnectCall'),
  btnMic: document.getElementById('btnMic'),
  btnInterrupt: document.getElementById('btnInterrupt'),
  textPromptForm: document.getElementById('textPromptForm'),
  textPromptInput: document.getElementById('textPromptInput'),
  btnSendText: document.getElementById('btnSendText'),
  dtmfDisplay: document.getElementById('dtmfDisplay'),
  dialpadGrid: document.getElementById('dialpadGrid'),
  outboundForm: document.getElementById('outboundForm'),
  outboundPhone: document.getElementById('outboundPhone'),
  outboundName: document.getElementById('outboundName'),
  passkeyRow: document.getElementById('passkeyRow'),
  outboundPasskey: document.getElementById('outboundPasskey'),
  outboundFeedback: document.getElementById('outboundFeedback'),
  statBargeIns: document.getElementById('statBargeIns'),
  statDtmf: document.getElementById('statDtmf'),
  statSwitches: document.getElementById('statSwitches'),
  statTools: document.getElementById('statTools'),
  frameInspector: document.getElementById('frameInspector'),
  btnClearFrames: document.getElementById('btnClearFrames'),
  rescueBanner: document.getElementById('rescueBanner'),
  rescueBannerStats: document.getElementById('rescueBannerStats'),
  btnOpenGuide: document.getElementById('btnOpenGuide'),
  btnCloseGuide: document.getElementById('btnCloseGuide'),
  guideModal: document.getElementById('guideModal'),
  twimlPreview: document.getElementById('twimlPreview'),
  rescuesList: document.getElementById('rescuesList'),
};

let audioEnabled = true;
let simSocket = null;
let simCallSid = null;
let currentVoiceLang = 'en-US';
let currentSpokenBuffer = '';
let spokenCharIndex = 0;
let isAssistantSpeaking = false;
let speechRecognition = null;
let isListening = false;
let audioCtx = null;

// Standard DTMF dual-tone frequencies for realistic tactile keypad feedback
const DTMF_FREQS = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
};

function playDtmfTone(digit) {
  if (!audioEnabled || !DTMF_FREQS[digit]) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const [f1, f2] = DTMF_FREQS[digit];
    const now = audioCtx.currentTime;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    gain.connect(audioCtx.destination);
    [f1, f2].forEach((f) => {
      const osc = audioCtx.createOscillator();
      osc.frequency.value = f;
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + 0.14);
    });
  } catch {
    // Ignore autoplay errors
  }
}

function playSfxUrl(url) {
  if (!audioEnabled || !url) return;
  try {
    const a = new Audio(url);
    a.volume = 0.7;
    void a.play().catch(() => {});
  } catch {
    // Ignore
  }
}

function speakTextChunk(text, lang) {
  if (!audioEnabled || !('speechSynthesis' in window) || !text.trim()) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang || currentVoiceLang;
  const voices = window.speechSynthesis.getVoices();
  const preferred =
    utter.lang === 'en-GB'
      ? voices.find((v) => /en-GB/i.test(v.lang) && /male|george|daniel|google uk english male/i.test(v.name)) ||
        voices.find((v) => /en-GB/i.test(v.lang))
      : voices.find((v) => /en-US/i.test(v.lang) && /female|samantha|aria|zira|google us english/i.test(v.name)) ||
        voices.find((v) => /en-US/i.test(v.lang));
  if (preferred) utter.voice = preferred;
  utter.rate = utter.lang === 'en-GB' ? 0.96 : 1.08;
  utter.pitch = utter.lang === 'en-GB' ? 0.85 : 1.05;

  utter.onstart = () => {
    isAssistantSpeaking = true;
    el.btnInterrupt.disabled = !simSocket;
  };
  utter.onboundary = (evt) => {
    if (typeof evt.charIndex === 'number') {
      spokenCharIndex = Math.max(spokenCharIndex, evt.charIndex);
    }
  };
  utter.onend = () => {
    if (!window.speechSynthesis.speaking) {
      isAssistantSpeaking = false;
    }
  };
  window.speechSynthesis.speak(utter);
}

function stopSpeechForBargeIn() {
  const partial =
    spokenCharIndex > 0
      ? currentSpokenBuffer.slice(0, Math.min(currentSpokenBuffer.length, spokenCharIndex + 12))
      : currentSpokenBuffer.slice(0, Math.ceil(currentSpokenBuffer.length * 0.45));

  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  isAssistantSpeaking = false;
  return partial.trim();
}

function renderTelemetry(summary) {
  if (!summary) return;

  el.o2Val.textContent = `${Number(summary.o2Pct).toFixed(1)}%`;
  el.o2Bar.style.width = `${Math.min(100, Math.max(4, summary.o2Pct))}%`;
  const o2Class = summary.o2Pct < 26 ? 'critical' : summary.o2Pct > 65 ? 'safe' : '';
  el.o2Val.className = `metric-val ${o2Class}`;
  el.o2Bar.className = `bar-fill ${o2Class}`;

  el.altVal.textContent = `${Number(summary.altitudeKm).toFixed(1)} km`;
  const altPct = Math.min(100, Math.max(8, ((summary.altitudeKm - 120) / 300) * 100));
  el.altBar.style.width = `${altPct}%`;
  el.radarAltText.textContent = `ALT: ${Number(summary.altitudeKm).toFixed(1)} KM`;
  el.radarHullText.textContent = `HULL: ${summary.hullIntegrityPct}%`;

  const satY = Math.max(20, Math.min(92, 92 - ((summary.altitudeKm - 135) / 280) * 68));
  el.satelliteMarker.setAttribute('transform', `translate(120, ${satY.toFixed(1)})`);

  if (summary.powerBus) {
    el.busComms.textContent = `${summary.powerBus.comms}%`;
    el.busLife.textContent = `${summary.powerBus.lifeSupport}%`;
    el.busAirlock.textContent = `${summary.powerBus.airlock}%`;
    el.busThrusters.textContent = `${summary.powerBus.thrusters}%`;
  }

  if (summary.bulkheads) {
    const betaOpen = summary.bulkheads.beta === 'OPEN';
    el.bhBeta.textContent = `BETA: ${summary.bulkheads.beta}`;
    el.bhBeta.className = `bh-pill ${betaOpen ? 'ok' : 'danger'}`;
  }

  el.aegisLockPill.textContent = summary.aegisQuarantine ? 'AEGIS: DIRECTIVE 7' : 'AEGIS: OVERRIDDEN';
  el.aegisLockPill.className = `bh-pill ${summary.aegisQuarantine ? 'warn' : 'ok'}`;

  const isAegis = summary.activeChannel === 'AEGIS';
  el.channelPill.textContent = isAegis
    ? 'CH-2: AEGIS-9 MAINFRAME (en-GB)'
    : 'CH-1: DR. MARA VANCE (en-US)';
  el.channelPill.className = `pill pill-channel ${isAegis ? 'aegis' : ''}`;

  el.stageBadge.textContent = `STAGE: ${summary.stage.replace('_', ' ')}`;
  el.stageBadge.className = `badge ${summary.stage === 'RESCUED' ? 'rescued' : ''}`;

  if (summary.stage === 'RESCUED') {
    el.rescueBanner.classList.remove('hidden');
    el.rescueBannerStats.textContent = `O₂ ${Number(summary.o2Pct).toFixed(1)}% · Barge-ins: ${summary.stats?.bargeIns ?? 0} · DTMF: ${summary.stats?.dtmfPresses ?? 0}`;
  } else {
    el.rescueBanner.classList.add('hidden');
  }

  el.dtmfDisplay.textContent = summary.dtmfBuffer ? summary.dtmfBuffer : 'READY';

  const stageOrder = ['BULKHEAD_BETA', 'AEGIS_OVERRIDE', 'ORBITAL_BURN', 'RESCUED'];
  const currentIdx = stageOrder.indexOf(summary.stage);
  el.missionSteps.querySelectorAll('li').forEach((li) => {
    const idx = stageOrder.indexOf(li.dataset.stage);
    li.classList.remove('active', 'done');
    if (idx < currentIdx || (summary.stage === 'RESCUED' && idx <= currentIdx)) {
      li.classList.add('done');
    } else if (idx === currentIdx) {
      li.classList.add('active');
    }
  });

  if (summary.stats) {
    el.statBargeIns.textContent = summary.stats.bargeIns;
    el.statDtmf.textContent = summary.stats.dtmfPresses;
    el.statSwitches.textContent = summary.stats.channelSwitches;
    el.statTools.textContent = summary.stats.toolCalls;
  }

  if (summary.schematicsSent && summary.schematicsSent.length > 0) {
    renderSchematic(summary.schematicsSent[summary.schematicsSent.length - 1]);
  }
}

function renderSchematic(schematic) {
  if (!schematic) return;
  el.schematicId.textContent = schematic.id;
  el.schematicDiagram.textContent = `${schematic.title}\n${schematic.diagram}\n${schematic.summary}`;
}

function appendTranscript({ speaker, text, latencyMs, mode, isEvent = false }) {
  const div = document.createElement('div');
  div.className = `bubble ${isEvent ? 'EVENT' : speaker || 'MARA'}`;
  const label =
    speaker === 'CALLER'
      ? 'GROUND CALLER'
      : speaker === 'AEGIS'
        ? 'AEGIS-9 MAINFRAME (en-GB)'
        : speaker === 'MARA'
          ? 'DR. MARA VANCE (en-US)'
          : speaker;

  const metaRight = [
    latencyMs != null ? `${latencyMs}ms TTFT` : '',
    mode ? mode.toUpperCase() : '',
    new Date().toLocaleTimeString(),
  ]
    .filter(Boolean)
    .join(' · ');

  if (isEvent) {
    div.textContent = text;
  } else {
    div.innerHTML = `<div class="bubble-meta"><span>${escapeHtml(label)}</span><span>${escapeHtml(metaRight)}</span></div><div>${escapeHtml(text)}</div>`;
  }

  el.transcriptFeed.appendChild(div);
  el.transcriptFeed.scrollTop = el.transcriptFeed.scrollHeight;
}

function appendFrameCard(kind, title, payload) {
  const empty = el.frameInspector.querySelector('.frame-empty');
  if (empty) empty.remove();

  const card = document.createElement('div');
  card.className = `frame-card ${kind}`;
  const time = new Date().toLocaleTimeString();
  card.innerHTML = `<div class="frame-head"><span>${escapeHtml(kind)} · ${escapeHtml(title)}</span><span>${time}</span></div><div class="frame-body">${escapeHtml(JSON.stringify(payload))}</div>`;
  el.frameInspector.prepend(card);

  while (el.frameInspector.children.length > 45) {
    el.frameInspector.lastElementChild.remove();
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ============================================================================
// SERVER-SENT EVENTS (LIVE TELEMETRY & TWILIO FRAME INSPECTOR)
// ============================================================================
function connectSse() {
  const es = new EventSource('/api/events');

  es.addEventListener('call_connected', (e) => {
    const data = JSON.parse(e.data);
    el.linkBeacon.className = 'beacon live';
    el.callStatusPill.textContent = `LINK: LIVE (${data.source.toUpperCase()})`;
    renderTelemetry(data.summary);
    appendTranscript({
      isEvent: true,
      text: `LIVE LINK ESTABLISHED [${data.source.toUpperCase()}] — CallSid: ${data.callSid}`,
    });
  });

  es.addEventListener('call_ended', (e) => {
    const data = JSON.parse(e.data);
    el.linkBeacon.className = 'beacon';
    el.callStatusPill.textContent = 'LINK: STANDBY';
    renderTelemetry(data.summary);
    appendTranscript({
      isEvent: true,
      text: `SIGNAL TERMINATED — Progress persisted in SQLite for ${data.callerId}. Call back anytime to resume!`,
    });
  });

  es.addEventListener('telemetry', (e) => {
    const data = JSON.parse(e.data);
    renderTelemetry(data.summary);
  });

  es.addEventListener('transcript', (e) => {
    const data = JSON.parse(e.data);
    appendTranscript(data);
  });

  es.addEventListener('schematic', (e) => {
    const data = JSON.parse(e.data);
    renderSchematic(data.schematic);
  });

  es.addEventListener('barge_in', (e) => {
    const data = JSON.parse(e.data);
    appendTranscript({
      isEvent: true,
      text: `⚡ BARGE-IN INTERRUPT — LLM context pruned at: "${data.utteranceUntilInterrupt}"`,
    });
  });

  es.addEventListener('dtmf', (e) => {
    const data = JSON.parse(e.data);
    if (data.result?.action !== 'BUFFER_DIGIT') {
      appendTranscript({
        isEvent: true,
        text: `☎️ DTMF [${data.digit}] → ${data.result?.action} ${data.result?.ok === false ? '(REJECTED)' : ''}`,
      });
    }
  });

  es.addEventListener('tool_call', (e) => {
    const data = JSON.parse(e.data);
    appendFrameCard('TOOL', data.name, { args: data.args, ok: data.result?.ok ?? true });
  });

  es.addEventListener('relay_frame', (e) => {
    const data = JSON.parse(e.data);
    appendFrameCard(data.direction, data.frame?.type || 'frame', data.frame);
  });

  es.addEventListener('rescue_logged', () => {
    void refreshRescues();
  });
}

async function refreshRescues() {
  try {
    const data = await fetch('/api/rescues').then((r) => r.json());
    const list = data.rescues || [];
    if (!list.length) {
      el.rescuesList.textContent = 'No rescues logged yet. Be the first to save Station 9!';
      return;
    }
    el.rescuesList.innerHTML = list
      .map(
        (r) =>
          `<div class="rescue-row"><span>🛰️ ${escapeHtml(r.callsign)}</span><span>O₂ ${Number(r.final_o2).toFixed(1)}% · DTMF ${r.dtmf_presses} · Barge-ins ${r.barge_ins}</span></div>`
      )
      .join('');
  } catch {
    // Ignore transient errors
  }
}

async function openGuideModal() {
  el.guideModal.classList.remove('hidden');
  void refreshRescues();
  try {
    const xml = await fetch('/twiml?caller=%2B14155550199').then((r) => r.text());
    el.twimlPreview.textContent = xml;
  } catch (err) {
    el.twimlPreview.textContent = `Unable to load TwiML preview: ${err.message}`;
  }
}

// ============================================================================
// BROWSER CONVERSATIONRELAY SIMULATOR (REAL /ws/relay PROTOCOL CLIENT!)
// ============================================================================
function setSimUiConnected(connected) {
  el.btnConnectCall.textContent = connected ? 'HANG UP LINK' : 'CONNECT COMMS LINK';
  el.btnConnectCall.classList.toggle('connected', connected);
  el.btnMic.disabled = !connected;
  el.btnInterrupt.disabled = !connected;
  el.textPromptInput.disabled = !connected;
  el.btnSendText.disabled = !connected;
}

async function connectSimulatorCall() {
  if (simSocket) {
    simSocket.close();
    return;
  }

  // Fetch personalized welcome greeting for this caller
  const missionRes = await fetch(`/api/missions/${encodeURIComponent(SIM_CALLER_ID)}`).then((r) => r.json());
  renderTelemetry(missionRes.summary);

  const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  simCallSid = `SIM-${Date.now().toString().slice(-6)}`;
  const ws = new WebSocket(`${wsProto}//${location.host}/ws/relay`);
  simSocket = ws;

  ws.onopen = () => {
    setSimUiConnected(true);
    currentVoiceLang = missionRes.summary?.activeChannel === 'AEGIS' ? 'en-GB' : 'en-US';
    // Send authentic Twilio ConversationRelay `setup` frame
    ws.send(
      JSON.stringify({
        type: 'setup',
        sessionId: `VX-SIM-${Date.now()}`,
        callSid: simCallSid,
        from: SIM_CALLER_ID,
        to: 'SIGNAL-9-HOTLINE',
        customParameters: {
          callerId: SIM_CALLER_ID,
          source: 'browser-simulator',
          mode: 'inbound',
        },
      })
    );

    // Play incoming station alarm cue & welcome greeting just like <ConversationRelay welcomeGreeting="..."/>
    playSfxUrl('/audio/radio-static.wav');
    currentSpokenBuffer = missionRes.welcomeGreeting;
    spokenCharIndex = 0;
    appendTranscript({
      speaker: missionRes.summary?.activeChannel || 'MARA',
      text: missionRes.welcomeGreeting,
    });
    speakTextChunk(missionRes.welcomeGreeting, currentVoiceLang);
  };

  ws.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }

    if (msg.type === 'language') {
      currentVoiceLang = msg.ttsLanguage || 'en-US';
    } else if (msg.type === 'play') {
      playSfxUrl(msg.source);
    } else if (msg.type === 'text') {
      if (msg.token) {
        if (!isAssistantSpeaking) {
          currentSpokenBuffer = '';
          spokenCharIndex = 0;
        }
        currentSpokenBuffer += msg.token;
        speakTextChunk(msg.token, msg.lang || currentVoiceLang);
      }
    } else if (msg.type === 'end') {
      ws.close();
    }
  };

  ws.onclose = () => {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    simSocket = null;
    setSimUiConnected(false);
  };
}

function sendVoicePrompt(text) {
  const clean = String(text || '').trim();
  if (!clean || !simSocket || simSocket.readyState !== 1) return;

  // If caller speaks while assistant is still talking, send real ConversationRelay `interrupt` first!
  if (isAssistantSpeaking) {
    const partial = stopSpeechForBargeIn();
    simSocket.send(
      JSON.stringify({
        type: 'interrupt',
        utteranceUntilInterrupt: partial,
      })
    );
  }

  simSocket.send(
    JSON.stringify({
      type: 'prompt',
      voicePrompt: clean,
      lang: 'en-US',
      last: true,
    })
  );
}

function sendDtmf(digit) {
  playDtmfTone(digit);
  if (!simSocket || simSocket.readyState !== 1) {
    appendTranscript({
      isEvent: true,
      text: 'Connect the Comms Link first to send DTMF tones over /ws/relay!',
    });
    return;
  }
  if (isAssistantSpeaking) {
    stopSpeechForBargeIn();
  }
  simSocket.send(JSON.stringify({ type: 'dtmf', digit }));
}

function setupBrowserMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    el.btnMic.title = 'Web Speech Recognition not supported in this browser; use text input or real phone call.';
    return;
  }
  speechRecognition = new SR();
  speechRecognition.lang = 'en-US';
  speechRecognition.interimResults = false;
  speechRecognition.continuous = false;

  speechRecognition.onstart = () => {
    isListening = true;
    el.btnMic.textContent = 'LISTENING...';
    el.btnMic.classList.add('listening');
    if (isAssistantSpeaking && simSocket) {
      const partial = stopSpeechForBargeIn();
      simSocket.send(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: partial }));
    }
  };

  speechRecognition.onresult = (evt) => {
    const transcript = evt.results?.[0]?.[0]?.transcript;
    if (transcript) {
      sendVoicePrompt(transcript);
    }
  };

  speechRecognition.onend = () => {
    isListening = false;
    el.btnMic.textContent = 'HOLD / CLICK TO SPEAK';
    el.btnMic.classList.remove('listening');
  };
}

// ============================================================================
// EVENT LISTENERS & BOOTSTRAP
// ============================================================================
el.btnConnectCall.addEventListener('click', () => void connectSimulatorCall());

el.btnMic.addEventListener('click', () => {
  if (!speechRecognition) {
    el.textPromptInput.focus();
    return;
  }
  if (isListening) {
    speechRecognition.stop();
  } else {
    speechRecognition.start();
  }
});

el.btnInterrupt.addEventListener('click', () => {
  if (!simSocket || simSocket.readyState !== 1) return;
  const partial = stopSpeechForBargeIn();
  simSocket.send(
    JSON.stringify({
      type: 'interrupt',
      utteranceUntilInterrupt: partial || 'Oxygen is at...',
    })
  );
});

el.textPromptForm.addEventListener('submit', (evt) => {
  evt.preventDefault();
  const val = el.textPromptInput.value.trim();
  if (!val) return;
  el.textPromptInput.value = '';
  sendVoicePrompt(val);
});

el.dialpadGrid.addEventListener('click', (evt) => {
  const btn = evt.target.closest('button[data-digit]');
  if (!btn) return;
  sendDtmf(btn.dataset.digit);
});

el.btnToggleAudio.addEventListener('click', () => {
  audioEnabled = !audioEnabled;
  el.btnToggleAudio.textContent = `AUDIO: ${audioEnabled ? 'ON' : 'OFF'}`;
  if (!audioEnabled && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
});

el.btnResetMission.addEventListener('click', async () => {
  const res = await fetch(`/api/missions/${encodeURIComponent(SIM_CALLER_ID)}/reset`, { method: 'POST' }).then((r) => r.json());
  renderTelemetry(res.summary);
  el.schematicId.textContent = 'RESET';
  el.schematicDiagram.textContent = 'Mission reset to Stage 1 (Bulkhead Beta). Connect or dial to start fresh!';
  appendTranscript({ isEvent: true, text: 'MISSION RESET — Orbital Station 9 returned to Stage 1 crisis state.' });
});

el.btnClearFrames.addEventListener('click', () => {
  el.frameInspector.innerHTML = '<div class="frame-empty">Frame log cleared. Waiting for next ConversationRelay message...</div>';
});

el.btnOpenGuide.addEventListener('click', () => void openGuideModal());
el.btnCloseGuide.addEventListener('click', () => el.guideModal.classList.add('hidden'));
el.guideModal.addEventListener('click', (evt) => {
  if (evt.target === el.guideModal) el.guideModal.classList.add('hidden');
});

el.outboundForm.addEventListener('submit', async (evt) => {
  evt.preventDefault();
  el.outboundFeedback.textContent = 'Dialing via Twilio Programmable Voice...';
  el.outboundFeedback.classList.remove('error');

  try {
    const res = await fetch('/api/outbound-call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumber: el.outboundPhone.value.trim(),
        callerName: el.outboundName.value.trim(),
        passkey: el.outboundPasskey.value.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to initiate call');
    }
    el.outboundFeedback.textContent = `Distress call initiated! CallSid: ${data.callSid}`;
  } catch (err) {
    el.outboundFeedback.textContent = err.message;
    el.outboundFeedback.classList.add('error');
  }
});

async function init() {
  setupBrowserMic();
  connectSse();

  const [status, mission] = await Promise.all([
    fetch('/api/status').then((r) => r.json()),
    fetch(`/api/missions/${encodeURIComponent(SIM_CALLER_ID)}`).then((r) => r.json()),
  ]);

  el.aiModePill.textContent = status.geminiEnabled
    ? `AI: ${status.geminiModel.toUpperCase()}`
    : 'AI: SMART FALLBACK (ADD GEMINI KEY)';

  el.phonePill.textContent = status.twilioPhoneNumber
    ? `DIAL LIVE: ${status.twilioPhoneNumber}`
    : 'HOTLINE: SIMULATOR READY';

  if (status.requiresOutboundPasskey) {
    el.passkeyRow.classList.remove('hidden');
  }

  renderTelemetry(mission.summary);
}

void init();
