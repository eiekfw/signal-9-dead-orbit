const SIM_CALLER_ID = 'browser-simulator-01';

const el = {
  linkBeacon: document.getElementById('linkBeacon'),
  callStatusPill: document.getElementById('callStatusPill'),
  channelPill: document.getElementById('channelPill'),
  channelPillWrap: document.getElementById('channelPillWrap'),
  aiModePill: document.getElementById('aiModePill'),
  phonePill: document.getElementById('phonePill'),
  signalHero: document.getElementById('signalHero'),
  freqTag: document.getElementById('freqTag'),
  stageBadge: document.getElementById('stageBadge'),
  personaTitle: document.getElementById('personaTitle'),
  personaRole: document.getElementById('personaRole'),
  oscilloscope: document.getElementById('oscilloscope'),
  oscCaption: document.getElementById('oscCaption'),
  o2Val: document.getElementById('o2Val'),
  o2Bar: document.getElementById('o2Bar'),
  altVal: document.getElementById('altVal'),
  altBar: document.getElementById('altBar'),
  radarAltText: document.getElementById('radarAltText'),
  radarHullText: document.getElementById('radarHullText'),
  satelliteMarker: document.getElementById('satelliteMarker'),
  satRing: document.getElementById('satRing'),
  busComms: document.getElementById('busComms'),
  busLife: document.getElementById('busLife'),
  busAirlock: document.getElementById('busAirlock'),
  busThrusters: document.getElementById('busThrusters'),
  bhBeta: document.getElementById('bhBeta'),
  aegisLockPill: document.getElementById('aegisLockPill'),
  missionSteps: document.getElementById('missionSteps'),
  schematicId: document.getElementById('schematicId'),
  schematicDiagram: document.getElementById('schematicDiagram'),
  schematicDot: document.getElementById('schematicDot'),
  transcriptFeed: document.getElementById('transcriptFeed'),
  btnToggleAudio: document.getElementById('btnToggleAudio'),
  audioBtnLabel: document.getElementById('audioBtnLabel'),
  btnResetMission: document.getElementById('btnResetMission'),
  btnConnectCall: document.getElementById('btnConnectCall'),
  connectBtnLabel: document.getElementById('connectBtnLabel'),
  btnMic: document.getElementById('btnMic'),
  micBtnLabel: document.getElementById('micBtnLabel'),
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
  frameCountBadge: document.getElementById('frameCountBadge'),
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
let activeCallerId = SIM_CALLER_ID;
let currentVoiceLang = 'en-US';
let currentSpokenBuffer = '';
let spokenCharIndex = 0;
let isAssistantSpeaking = false;
let speechRecognition = null;
let isListening = false;
let audioCtx = null;
let frameTotal = 0;
let speakingPulseTimer = null;

// Standard DTMF dual-tone frequencies for tactile keypad feedback
const DTMF_FREQS = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
};

function setOscillatorState({ live = Boolean(simSocket), speaking = isAssistantSpeaking, aegis = currentVoiceLang === 'en-GB' } = {}) {
  el.oscilloscope.classList.toggle('live', live);
  el.oscilloscope.classList.toggle('speaking', speaking);
  el.oscilloscope.classList.toggle('aegis', aegis);
  if (speaking) {
    el.oscCaption.textContent = aegis ? 'AEGIS-9 TRANSMITTING' : 'MARA TRANSMITTING';
  } else if (live) {
    el.oscCaption.textContent = 'CARRIER LOCKED';
  } else {
    el.oscCaption.textContent = 'CARRIER STANDBY';
  }
}

function pulseOscillatorBrief(ms = 1400) {
  if (speakingPulseTimer) clearTimeout(speakingPulseTimer);
  setOscillatorState({ live: true, speaking: true });
  speakingPulseTimer = setTimeout(() => {
    if (!isAssistantSpeaking) {
      setOscillatorState({ live: Boolean(simSocket), speaking: false });
    }
  }, ms);
}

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
    // Ignore autoplay restrictions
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
  if (!text.trim()) return;
  pulseOscillatorBrief(1600);
  if (!audioEnabled || !('speechSynthesis' in window)) return;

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
    setOscillatorState({ live: true, speaking: true, aegis: utter.lang === 'en-GB' });
  };
  utter.onboundary = (evt) => {
    if (typeof evt.charIndex === 'number') {
      spokenCharIndex = Math.max(spokenCharIndex, evt.charIndex);
    }
  };
  utter.onend = () => {
    if (!window.speechSynthesis.speaking) {
      isAssistantSpeaking = false;
      setOscillatorState({ live: Boolean(simSocket), speaking: false });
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
  setOscillatorState({ live: Boolean(simSocket), speaking: false });
  el.signalHero.classList.add('breach-flash');
  setTimeout(() => el.signalHero.classList.remove('breach-flash'), 420);
  return partial.trim();
}

function formatStageLabel(stage) {
  const map = {
    BULKHEAD_BETA: 'Stage 1: Bulkhead Beta',
    AEGIS_OVERRIDE: 'Stage 2: AEGIS Directive 7',
    ORBITAL_BURN: 'Stage 3: Orbital Burn',
    RESCUED: 'Rescued · Orbit Locked',
  };
  return map[stage] || stage;
}

function renderTelemetry(summary) {
  if (!summary) return;

  el.o2Val.textContent = `${Number(summary.o2Pct).toFixed(1)}%`;
  el.o2Bar.style.width = `${Math.min(100, Math.max(4, summary.o2Pct))}%`;
  const o2Class = summary.o2Pct < 26 ? 'critical' : summary.o2Pct > 65 ? 'safe' : '';
  el.o2Val.className = `vital-val ${o2Class}`;
  el.o2Bar.className = `bar-fill ${o2Class}`;

  el.altVal.textContent = `${Number(summary.altitudeKm).toFixed(1)} km`;
  const altPct = Math.min(100, Math.max(8, ((summary.altitudeKm - 120) / 300) * 100));
  el.altBar.style.width = `${altPct}%`;
  el.radarAltText.textContent = `ALT ${Number(summary.altitudeKm).toFixed(1)} KM`;
  el.radarHullText.textContent = `Hull ${summary.hullIntegrityPct}%`;

  const satY = Math.max(24, Math.min(96, 96 - ((summary.altitudeKm - 135) / 280) * 70));
  el.satelliteMarker.setAttribute('transform', `translate(140, ${satY.toFixed(1)})`);
  if (el.satRing) {
    el.satRing.setAttribute('fill', summary.stage === 'RESCUED' ? '#34d399' : '#ff4747');
  }

  if (summary.powerBus) {
    el.busComms.textContent = `${summary.powerBus.comms}%`;
    el.busLife.textContent = `${summary.powerBus.lifeSupport}%`;
    el.busAirlock.textContent = `${summary.powerBus.airlock}%`;
    el.busThrusters.textContent = `${summary.powerBus.thrusters}%`;
  }

  if (summary.bulkheads) {
    const betaOpen = summary.bulkheads.beta === 'OPEN';
    el.bhBeta.textContent = betaOpen ? 'Beta: Open' : 'Beta: Locked Fault';
    el.bhBeta.className = `state-chip ${betaOpen ? 'ok' : 'danger'}`;
  }

  el.aegisLockPill.textContent = summary.aegisQuarantine ? 'AEGIS: Directive 7' : 'AEGIS: Overridden';
  el.aegisLockPill.className = `state-chip ${summary.aegisQuarantine ? 'warn' : 'ok'}`;

  const isAegis = summary.activeChannel === 'AEGIS';
  el.channelPill.textContent = isAegis ? 'AEGIS-9 Mainframe (en-GB)' : 'Dr. Mara Vance (en-US)';
  el.channelPillWrap.classList.toggle('aegis', isAegis);
  el.signalHero.classList.toggle('aegis-mode', isAegis);
  el.freqTag.textContent = isAegis ? 'SYS-BUS 02 · CH-2 MAINFRAME' : 'UHF 243.0 MHz · CH-1 VOICE';
  el.personaTitle.textContent = isAegis ? 'AEGIS-9 Mainframe' : 'Dr. Mara Vance';
  el.personaRole.textContent = isAegis
    ? 'Station Autonomous Control AI · Directive 7 · en-GB'
    : 'Systems Engineer · Research Module 9 · en-US';
  setOscillatorState({ aegis: isAegis });

  el.stageBadge.textContent = formatStageLabel(summary.stage);
  el.stageBadge.className = `stage-tag ${summary.stage === 'RESCUED' ? 'rescued' : ''}`;

  if (summary.stage === 'RESCUED') {
    el.rescueBanner.classList.remove('hidden');
    el.rescueBannerStats.textContent = `O₂ ${Number(summary.o2Pct).toFixed(1)}% · Barge-ins ${summary.stats?.bargeIns ?? 0} · DTMF ${summary.stats?.dtmfPresses ?? 0}`;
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
  el.schematicDot.classList.add('has-data');
}

function appendTranscript({ speaker, text, latencyMs, mode, isEvent = false }) {
  const div = document.createElement('div');
  div.className = `bubble ${isEvent ? 'EVENT' : speaker || 'MARA'}`;
  const label =
    speaker === 'CALLER'
      ? 'Ground Caller'
      : speaker === 'AEGIS'
        ? 'AEGIS-9 Mainframe (en-GB)'
        : speaker === 'MARA'
          ? 'Dr. Mara Vance (en-US)'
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

  frameTotal += 1;
  el.frameCountBadge.textContent = String(frameTotal);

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
// TAB SWITCHING FOR ENGINEERING BAY
// ============================================================================
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab-btn').forEach((b) => {
      const active = b === btn;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.tab-panel').forEach((p) => {
      p.classList.toggle('active', p.id === `tab-${target}`);
    });
  });
});

// ============================================================================
// SERVER-SENT EVENTS (LIVE TELEMETRY & TWILIO FRAME INSPECTOR)
// ============================================================================
function connectSse() {
  const es = new EventSource('/api/events');

  es.addEventListener('call_connected', (e) => {
    const data = JSON.parse(e.data);
    if (data.callerId) activeCallerId = data.callerId;
    el.linkBeacon.className = 'beacon live';
    el.callStatusPill.textContent = `Live (${data.source === 'twilio' ? 'Twilio' : 'Simulator'})`;
    renderTelemetry(data.summary);
    setOscillatorState({ live: true });
    appendTranscript({
      isEvent: true,
      text: `LINK ESTABLISHED [${data.source.toUpperCase()}] · CallSid ${data.callSid}`,
    });
  });

  es.addEventListener('call_ended', (e) => {
    const data = JSON.parse(e.data);
    el.linkBeacon.className = 'beacon';
    el.callStatusPill.textContent = 'Standby';
    renderTelemetry(data.summary);
    setOscillatorState({ live: false, speaking: false });
    appendTranscript({
      isEvent: true,
      text: `SIGNAL TERMINATED · Progress saved in SQLite for ${data.callerId}. Redial anytime to continue.`,
    });
  });

  es.addEventListener('telemetry', (e) => {
    const data = JSON.parse(e.data);
    if (data.callerId) activeCallerId = data.callerId;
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
      text: `BARGE-IN INTERRUPT · LLM context pruned at: "${data.utteranceUntilInterrupt}"`,
    });
  });

  es.addEventListener('dtmf', (e) => {
    const data = JSON.parse(e.data);
    if (data.result?.action !== 'BUFFER_DIGIT') {
      appendTranscript({
        isEvent: true,
        text: `DTMF [${data.digit}] -> ${data.result?.action}${data.result?.ok === false ? ' (REJECTED)' : ''}`,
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
      el.rescuesList.textContent = 'No rescues logged yet. Be the first to save Station 9.';
      return;
    }
    el.rescuesList.innerHTML = list
      .map(
        (r) =>
          `<div class="rescue-row"><span>${escapeHtml(r.callsign)}</span><span>O₂ ${Number(r.final_o2).toFixed(1)}% · DTMF ${r.dtmf_presses} · Barge-ins ${r.barge_ins}</span></div>`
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
// BROWSER CONVERSATIONRELAY SIMULATOR (REAL /ws/relay PROTOCOL CLIENT)
// ============================================================================
function setSimUiConnected(connected) {
  el.connectBtnLabel.textContent = connected ? 'Hang Up Link' : 'Connect Comms Link';
  el.btnConnectCall.classList.toggle('connected', connected);
  el.btnMic.disabled = !connected;
  el.btnInterrupt.disabled = !connected;
  el.textPromptInput.disabled = !connected;
  el.btnSendText.disabled = !connected;
  setOscillatorState({ live: connected, speaking: false });
}

async function connectSimulatorCall() {
  if (simSocket) {
    simSocket.close();
    return;
  }

  const missionRes = await fetch(`/api/missions/${encodeURIComponent(SIM_CALLER_ID)}`).then((r) => r.json());
  renderTelemetry(missionRes.summary);

  const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  simCallSid = `SIM-${Date.now().toString().slice(-6)}`;
  const ws = new WebSocket(`${wsProto}//${location.host}/ws/relay`);
  simSocket = ws;

  ws.onopen = () => {
    setSimUiConnected(true);
    currentVoiceLang = missionRes.summary?.activeChannel === 'AEGIS' ? 'en-GB' : 'en-US';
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
      setOscillatorState({ aegis: currentVoiceLang === 'en-GB' });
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
      text: 'Connect Comms Link first to transmit DTMF tones over /ws/relay.',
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
    el.btnMic.title = 'Web Speech Recognition unavailable in this browser; use text input or dial the live hotline.';
    return;
  }
  speechRecognition = new SR();
  speechRecognition.lang = 'en-US';
  speechRecognition.interimResults = false;
  speechRecognition.continuous = false;

  speechRecognition.onstart = () => {
    isListening = true;
    el.micBtnLabel.textContent = 'Listening...';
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
    el.micBtnLabel.textContent = 'Speak to Station';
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
  el.audioBtnLabel.textContent = audioEnabled ? 'Audio On' : 'Audio Off';
  el.btnToggleAudio.setAttribute('aria-pressed', String(audioEnabled));
  if (!audioEnabled && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
});

el.btnResetMission.addEventListener('click', async () => {
  const targets = new Set([SIM_CALLER_ID]);
  if (activeCallerId) targets.add(activeCallerId);
  const typedPhone = el.outboundPhone?.value?.trim();
  if (typedPhone && /^\+[1-9]\d{6,14}$/.test(typedPhone)) targets.add(typedPhone);

  let latestSummary = null;
  for (const id of targets) {
    const res = await fetch(`/api/missions/${encodeURIComponent(id)}/reset`, { method: 'POST' }).then((r) => r.json());
    if (res.summary) latestSummary = res.summary;
  }
  if (latestSummary) renderTelemetry(latestSummary);
  el.schematicId.textContent = 'Reset';
  el.schematicDot.classList.remove('has-data');
  el.schematicDiagram.textContent = 'Mission reset to Stage 1 (Bulkhead Beta). Connect or dial to start fresh.';
  appendTranscript({
    isEvent: true,
    text: `MISSION RESET · Reset ${targets.size} caller profile(s) back to Stage 1 crisis telemetry.`,
  });
});

el.btnClearFrames.addEventListener('click', () => {
  frameTotal = 0;
  el.frameCountBadge.textContent = '0';
  el.frameInspector.innerHTML = '<div class="frame-empty">Frame log cleared. Waiting for next ConversationRelay message.</div>';
});

el.btnOpenGuide.addEventListener('click', () => void openGuideModal());
el.btnCloseGuide.addEventListener('click', () => el.guideModal.classList.add('hidden'));
el.guideModal.addEventListener('click', (evt) => {
  if (evt.target === el.guideModal) el.guideModal.classList.add('hidden');
});
document.addEventListener('keydown', (evt) => {
  if (evt.key === 'Escape' && !el.guideModal.classList.contains('hidden')) {
    el.guideModal.classList.add('hidden');
  }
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
    el.outboundFeedback.textContent = `Distress call initiated · CallSid ${data.callSid}`;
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
    ? status.geminiModel
    : 'Smart Fallback';

  el.phonePill.textContent = status.twilioPhoneNumber
    ? status.twilioPhoneNumber
    : 'Simulator Ready';

  if (status.requiresOutboundPasskey) {
    el.passkeyRow.classList.remove('hidden');
  }

  renderTelemetry(mission.summary);
}

void init();
