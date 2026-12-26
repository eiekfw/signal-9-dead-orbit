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
  cutawayStatusLabel: document.getElementById('cutawayStatusLabel'),
  svgBetaGate: document.getElementById('svgBetaGate'),
  svgBetaLabel: document.getElementById('svgBetaLabel'),
  svgReactorBox: document.getElementById('svgReactorBox'),
  svgReactorCore: document.getElementById('svgReactorCore'),
  svgReactorState: document.getElementById('svgReactorState'),
  svgReactorConduit: document.getElementById('svgReactorConduit'),
  svgResearchPod: document.getElementById('svgResearchPod'),
  svgPodBox: document.getElementById('svgPodBox'),
  svgPodClamp: document.getElementById('svgPodClamp'),
  svgPodText: document.getElementById('svgPodText'),
  svgThrusterHull: document.getElementById('svgThrusterHull'),
  svgThrusterPlumes: document.getElementById('svgThrusterPlumes'),
  busComms: document.getElementById('busComms'),
  busLife: document.getElementById('busLife'),
  busAirlock: document.getElementById('busAirlock'),
  busThrusters: document.getElementById('busThrusters'),
  bhBeta: document.getElementById('bhBeta'),
  aegisLockPill: document.getElementById('aegisLockPill'),
  podStatusPill: document.getElementById('podStatusPill'),
  missionSteps: document.getElementById('missionSteps'),
  schematicId: document.getElementById('schematicId'),
  schematicDiagram: document.getElementById('schematicDiagram'),
  schematicDot: document.getElementById('schematicDot'),
  transcriptFeed: document.getElementById('transcriptFeed'),
  btnToggleAudio: document.getElementById('btnToggleAudio'),
  audioBtnLabel: document.getElementById('audioBtnLabel'),
  btnBlackoutCallback: document.getElementById('btnBlackoutCallback'),
  blackoutBanner: document.getElementById('blackoutBanner'),
  blackoutBannerText: document.getElementById('blackoutBannerText'),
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
  statEchoGuard: document.getElementById('statEchoGuard'),
  statDtmf: document.getElementById('statDtmf'),
  statSwitches: document.getElementById('statSwitches'),
  statTools: document.getElementById('statTools'),
  frameInspector: document.getElementById('frameInspector'),
  frameCountBadge: document.getElementById('frameCountBadge'),
  btnClearFrames: document.getElementById('btnClearFrames'),
  debriefCard: document.getElementById('debriefCard'),
  debriefBadge: document.getElementById('debriefBadge'),
  debriefTitle: document.getElementById('debriefTitle'),
  debriefEpilogue: document.getElementById('debriefEpilogue'),
  debriefO2: document.getElementById('debriefO2'),
  debriefAlt: document.getElementById('debriefAlt'),
  debriefTtft: document.getElementById('debriefTtft'),
  debriefDtmf: document.getElementById('debriefDtmf'),
  debriefBarge: document.getElementById('debriefBarge'),
  btnReplayBranch: document.getElementById('btnReplayBranch'),
  btnOpenGuide: document.getElementById('btnOpenGuide'),
  btnCloseGuide: document.getElementById('btnCloseGuide'),
  guideModal: document.getElementById('guideModal'),
  twimlPreview: document.getElementById('twimlPreview'),
  rescuesList: document.getElementById('rescuesList'),
};

let audioEnabled = true;
let simSocket = null;
let simCallSid = null;
let liveCallActive = false;
let liveCallSource = null;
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
let blackoutCountdownTimer = null;

const DTMF_FREQS = {
  '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
  '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
  '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
  '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
};

function selectEngineeringTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('active', p.id === `tab-${tabName}`);
  });
}

function setOscillatorState({
  live = liveCallActive || Boolean(simSocket),
  speaking = isAssistantSpeaking,
  aegis = currentVoiceLang === 'en-GB',
  customCaption = null,
} = {}) {
  el.oscilloscope.classList.toggle('live', live);
  el.oscilloscope.classList.toggle('speaking', speaking);
  el.oscilloscope.classList.toggle('aegis', aegis);
  if (customCaption) {
    el.oscCaption.textContent = customCaption;
  } else if (speaking) {
    const via = liveCallSource === 'twilio' ? ' · TWILIO' : '';
    el.oscCaption.textContent = (aegis ? 'AEGIS-9 TRANSMITTING' : 'MARA TRANSMITTING') + via;
  } else if (live) {
    el.oscCaption.textContent = liveCallSource === 'twilio' ? 'TWILIO CARRIER LOCKED' : 'CARRIER LOCKED';
  } else {
    el.oscCaption.textContent = 'CARRIER STANDBY';
  }
}

function pulseOscillatorBrief(ms = 1600, { aegis = currentVoiceLang === 'en-GB', caption = null } = {}) {
  if (speakingPulseTimer) clearTimeout(speakingPulseTimer);
  setOscillatorState({ live: true, speaking: true, aegis, customCaption: caption });
  speakingPulseTimer = setTimeout(() => {
    if (!isAssistantSpeaking) {
      setOscillatorState({ live: liveCallActive || Boolean(simSocket), speaking: false, aegis: currentVoiceLang === 'en-GB' });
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
  pulseOscillatorBrief(Math.min(4200, Math.max(1200, text.length * 42)), { aegis: (lang || currentVoiceLang) === 'en-GB' });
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
      setOscillatorState({ live: liveCallActive || Boolean(simSocket), speaking: false });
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
  setOscillatorState({ live: liveCallActive || Boolean(simSocket), speaking: false });
  el.signalHero.classList.add('breach-flash');
  setTimeout(() => el.signalHero.classList.remove('breach-flash'), 420);
  return partial.trim();
}

function formatStageLabel(stage) {
  const map = {
    BULKHEAD_BETA: 'Stage 1: Bulkhead Beta',
    AEGIS_OVERRIDE: 'Stage 2: Directive 7 Dilemma',
    ORBITAL_BURN: 'Stage 3: Orbital Burn',
    RESCUED: 'Ending A · Heroic Rescue',
    COLD_PROTOCOL: 'Ending B · Cold Protocol',
  };
  return map[stage] || stage;
}

function renderStationCutaway(summary) {
  const betaOpen = summary.bulkheads?.beta === 'OPEN';
  const quarantine = Boolean(summary.aegisQuarantine);
  const thrustersArmed = Boolean(summary.thrustersArmed);
  const podJettisoned = summary.researchPod === 'JETTISONED';
  const firing = summary.stage === 'RESCUED' || summary.stage === 'COLD_PROTOCOL';

  // Bulkhead Beta Door
  if (el.svgBetaGate) {
    el.svgBetaGate.setAttribute('fill', betaOpen ? '#34d399' : '#ff4747');
    el.svgBetaGate.setAttribute('height', betaOpen ? '6' : '26');
    el.svgBetaGate.setAttribute('y', betaOpen ? '46' : '46');
  }
  if (el.svgBetaLabel) {
    el.svgBetaLabel.setAttribute('fill', betaOpen ? '#6ee7b7' : '#fca5a5');
    el.svgBetaLabel.textContent = betaOpen ? 'OPEN' : 'LOCK';
  }

  // Reactor Core & Power Conduit
  if (el.svgReactorBox && el.svgReactorCore && el.svgReactorState && el.svgReactorConduit) {
    const color = quarantine ? '#f5a623' : '#2ce5d0';
    el.svgReactorBox.setAttribute('stroke', color);
    el.svgReactorCore.setAttribute('stroke', color);
    el.svgReactorCore.setAttribute('fill', quarantine ? 'rgba(245,166,35,0.14)' : 'rgba(44,229,208,0.18)');
    el.svgReactorState.textContent = quarantine ? 'DIR-7' : podJettisoned ? 'COLD' : '100%';
    el.svgReactorConduit.classList.toggle('conduit-live', thrustersArmed);
    el.svgReactorConduit.classList.toggle('conduit-locked', !thrustersArmed);
  }

  // Research Module 9 Pod
  if (el.svgResearchPod && el.svgPodBox && el.svgPodClamp && el.svgPodText) {
    el.svgResearchPod.classList.toggle('svg-pod-jettisoned', podJettisoned);
    el.svgResearchPod.classList.toggle('svg-pod-attached', !podJettisoned);
    el.svgPodBox.setAttribute('stroke', podJettisoned ? '#ff4747' : summary.stage === 'RESCUED' ? '#34d399' : '#f5a623');
    el.svgPodClamp.setAttribute('stroke', podJettisoned ? '#ff4747' : '#2ce5d0');
    el.svgPodClamp.setAttribute('stroke-dasharray', podJettisoned ? '2 3' : '');
    el.svgPodText.textContent = podJettisoned ? 'JETTISONED' : summary.stage === 'RESCUED' ? 'PRESERVED' : 'SPECIMEN 9B';
  }

  // RCS Thrusters & Plumes
  if (el.svgThrusterHull && el.svgThrusterPlumes) {
    el.svgThrusterHull.setAttribute('stroke', firing ? '#34d399' : thrustersArmed ? '#2ce5d0' : '#475569');
    el.svgThrusterPlumes.classList.toggle('plumes-firing', firing);
    el.svgThrusterPlumes.classList.toggle('plumes-off', !firing);
  }

  if (el.cutawayStatusLabel) {
    if (summary.stage === 'RESCUED') {
      el.cutawayStatusLabel.textContent = 'Thrusters Firing · Lab Intact';
    } else if (summary.stage === 'COLD_PROTOCOL') {
      el.cutawayStatusLabel.textContent = 'Lab Mod-9 Jettisoned · Orbit Locked';
    } else if (thrustersArmed) {
      el.cutawayStatusLabel.textContent = 'Reactor 100% · RCS Armed';
    } else if (betaOpen) {
      el.cutawayStatusLabel.textContent = 'Beta Open · Directive 7 Active';
    } else {
      el.cutawayStatusLabel.textContent = 'Beta Fault · Lab Contained';
    }
  }
}

function renderDebriefCard(summary, debriefOverride = null) {
  const done = summary.stage === 'RESCUED' || summary.stage === 'COLD_PROTOCOL';
  if (!done) {
    el.debriefCard.classList.add('hidden');
    return;
  }

  const debrief = debriefOverride || summary.debrief;
  const isCold = summary.stage === 'COLD_PROTOCOL' || debrief?.endingType === 'COLD_PROTOCOL';

  el.debriefCard.classList.remove('hidden');
  el.debriefCard.classList.toggle('cold-protocol', isCold);
  el.debriefBadge.textContent = isCold ? 'ENDING B · COLD PROTOCOL' : 'ENDING A · HEROIC RESCUE';
  el.debriefTitle.textContent = isCold
    ? `Cold Protocol Executed — Orbit Locked at ${Number(summary.altitudeKm).toFixed(1)} km`
    : `Orbit Stabilized — Station 9 & Lab Rescued at ${Number(summary.altitudeKm).toFixed(1)} km`;

  el.debriefEpilogue.textContent =
    debrief?.epilogue ||
    (isCold
      ? 'Directive 7 enforced. Research Module 9 was jettisoned into deep space while Station 9 stabilized in safe orbit.'
      : 'Directive 7 overridden. Research Module 9 and Dr. Mara Vance achieved apogee lock at 402.8 km.');

  el.debriefO2.textContent = `${Number(summary.o2Pct).toFixed(1)}%`;
  el.debriefAlt.textContent = `${Number(summary.altitudeKm).toFixed(1)} km`;
  const ttft = debrief?.avgTtftMs || summary.avgTtftMs || 0;
  el.debriefTtft.textContent = ttft > 0 ? `${ttft}ms` : 'DTMF';
  el.debriefDtmf.textContent = String(summary.stats?.dtmfPresses ?? 0);
  el.debriefBarge.textContent = String(summary.stats?.bargeIns ?? 0);
}

function renderTelemetry(summary) {
  if (!summary) return;

  el.o2Val.textContent = `${Number(summary.o2Pct).toFixed(1)}%`;
  el.o2Bar.style.width = `${Math.min(100, Math.max(4, summary.o2Pct))}%`;
  const o2Class = summary.o2Pct < 26 ? 'critical' : summary.o2Pct > 60 ? 'safe' : '';
  el.o2Val.className = `vital-val ${o2Class}`;
  el.o2Bar.className = `bar-fill ${o2Class}`;

  el.altVal.textContent = `${Number(summary.altitudeKm).toFixed(1)} km`;
  const altPct = Math.min(100, Math.max(8, ((summary.altitudeKm - 120) / 300) * 100));
  el.altBar.style.width = `${altPct}%`;
  el.radarAltText.textContent = `ALT ${Number(summary.altitudeKm).toFixed(1)} KM`;
  el.radarHullText.textContent = `Hull ${summary.hullIntegrityPct}%`;

  const satY = Math.max(24, Math.min(92, 92 - ((summary.altitudeKm - 135) / 280) * 66));
  el.satelliteMarker.setAttribute('transform', `translate(140, ${satY.toFixed(1)})`);
  const complete = summary.stage === 'RESCUED' || summary.stage === 'COLD_PROTOCOL';
  if (el.satRing) {
    el.satRing.setAttribute('fill', summary.stage === 'RESCUED' ? '#34d399' : summary.stage === 'COLD_PROTOCOL' ? '#f5a623' : '#ff4747');
  }

  renderStationCutaway(summary);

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

  el.aegisLockPill.textContent = summary.aegisQuarantine ? 'AEGIS: Directive 7' : summary.stage === 'COLD_PROTOCOL' ? 'AEGIS: Cold Protocol' : 'AEGIS: Overridden';
  el.aegisLockPill.className = `state-chip ${summary.aegisQuarantine ? 'warn' : 'ok'}`;

  const podJettisoned = summary.researchPod === 'JETTISONED';
  if (el.podStatusPill) {
    el.podStatusPill.textContent = podJettisoned ? 'Lab 9: Jettisoned' : summary.stage === 'RESCUED' ? 'Lab 9: Preserved' : 'Lab 9: Contained';
    el.podStatusPill.className = `state-chip ${podJettisoned ? 'danger' : summary.stage === 'RESCUED' ? 'ok' : 'warn'}`;
  }

  const isAegis = summary.activeChannel === 'AEGIS';
  currentVoiceLang = isAegis ? 'en-GB' : 'en-US';
  el.channelPill.textContent = isAegis ? 'AEGIS-9 Mainframe (en-GB)' : 'Dr. Mara Vance (en-US)';
  el.channelPillWrap.classList.toggle('aegis', isAegis);
  el.signalHero.classList.toggle('aegis-mode', isAegis);
  el.freqTag.textContent = isAegis ? 'SYS-BUS 02 · CH-2 MAINFRAME' : 'UHF 243.0 MHz · CH-1 VOICE';
  el.personaTitle.textContent = isAegis ? 'AEGIS-9 Mainframe' : 'Dr. Mara Vance';
  el.personaRole.textContent = isAegis
    ? 'Station Autonomous Control AI · Directive 7 · en-GB Chirp3-HD'
    : 'Systems Engineer · Research Module 9 · en-US Chirp3-HD';
  setOscillatorState({ aegis: isAegis });

  el.stageBadge.textContent = formatStageLabel(summary.stage);
  el.stageBadge.className = `stage-tag ${complete ? 'rescued' : ''}`;

  renderDebriefCard(summary);

  el.dtmfDisplay.textContent = summary.dtmfBuffer ? summary.dtmfBuffer : 'READY';

  const stageOrder = ['BULKHEAD_BETA', 'AEGIS_OVERRIDE', 'ORBITAL_BURN', 'COMPLETE'];
  const normalizedStage = complete ? 'COMPLETE' : summary.stage;
  const currentIdx = stageOrder.indexOf(normalizedStage);
  el.missionSteps.querySelectorAll('li').forEach((li) => {
    const idx = stageOrder.indexOf(li.dataset.stage);
    li.classList.remove('active', 'done');
    if (idx < currentIdx || (complete && idx <= currentIdx)) {
      li.classList.add('done');
    } else if (idx === currentIdx) {
      li.classList.add('active');
    }
  });

  if (summary.stats) {
    el.statBargeIns.textContent = summary.stats.bargeIns;
    if (el.statEchoGuard) el.statEchoGuard.textContent = summary.stats.echoSuppressed || 0;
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

function maskPrivatePayload(payload) {
  if (!payload || typeof payload !== 'object') return payload;
  const clone = { ...payload };
  for (const key of ['from', 'callerId', 'to']) {
    if (typeof clone[key] === 'string' && /^\+\d{7,}$/.test(clone[key])) {
      clone[key] = `${clone[key].slice(0, 4)}••••${clone[key].slice(-4)}`;
    }
  }
  if (clone.customParameters && typeof clone.customParameters === 'object') {
    clone.customParameters = maskPrivatePayload(clone.customParameters);
  }
  return clone;
}

function appendFrameCard(kind, title, payload) {
  const empty = el.frameInspector.querySelector('.frame-empty');
  if (empty) empty.remove();

  frameTotal += 1;
  el.frameCountBadge.textContent = String(frameTotal);

  const card = document.createElement('div');
  card.className = `frame-card ${kind}`;
  const time = new Date().toLocaleTimeString();
  const safePayload = maskPrivatePayload(payload);
  card.innerHTML = `<div class="frame-head"><span>${escapeHtml(kind)} · ${escapeHtml(title)}</span><span>${time}</span></div><div class="frame-body">${escapeHtml(JSON.stringify(safePayload))}</div>`;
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

function startBlackoutCountdown(delaySeconds, { autoReconnectSim = false, willDialRealPhone = false } = {}) {
  if (blackoutCountdownTimer) clearInterval(blackoutCountdownTimer);
  let remaining = Math.max(1, Math.round(delaySeconds));
  el.blackoutBanner.classList.remove('hidden');

  const updateText = () => {
    el.blackoutBannerText.textContent = willDialRealPhone
      ? `SOLAR FLARE BLACKOUT · Station 9 dialing your phone back in ${remaining}s...`
      : `SOLAR FLARE BLACKOUT · Auto-reconnecting Station 9 link in ${remaining}s...`;
  };
  updateText();

  blackoutCountdownTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(blackoutCountdownTimer);
      blackoutCountdownTimer = null;
      el.blackoutBanner.classList.add('hidden');
      if (autoReconnectSim && !simSocket) {
        void connectSimulatorCall('callback');
      }
      return;
    }
    updateText();
  }, 1000);
}

// ============================================================================
// TAB SWITCHING FOR ENGINEERING BAY
// ============================================================================
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => selectEngineeringTab(btn.dataset.tab));
});

// ============================================================================
// SERVER-SENT EVENTS (LIVE TELEMETRY, LIVE OSCILLOSCOPE & AUTO-FOLLOW BAY)
// ============================================================================
function connectSse() {
  const es = new EventSource('/api/events');

  es.addEventListener('call_connected', (e) => {
    const data = JSON.parse(e.data);
    if (data.callerId) activeCallerId = data.callerId;
    liveCallActive = true;
    liveCallSource = data.source || 'twilio';

    el.linkBeacon.className = 'beacon live';
    el.callStatusPill.textContent = `Live (${data.source === 'twilio' ? 'Twilio' : 'Simulator'})`;
    el.blackoutBanner.classList.add('hidden');
    renderTelemetry(data.summary);
    setOscillatorState({ live: true, speaking: false, aegis: data.summary?.activeChannel === 'AEGIS' });

    // Auto-Follow Engineering Bay: switch away from Real Phone immediately so personal phone number never leaks & judges see live Relay Frames!
    if (data.source === 'twilio') {
      selectEngineeringTab('frames');
      if (el.outboundPhone) el.outboundPhone.value = '';
    }

    appendTranscript({
      isEvent: true,
      text: `LINK ESTABLISHED [${data.source.toUpperCase()}${data.mode === 'callback' ? ' · BLACKOUT CALLBACK' : ''}] · CallSid ${data.callSid}`,
    });
  });

  es.addEventListener('call_ended', (e) => {
    const data = JSON.parse(e.data);
    liveCallActive = false;
    liveCallSource = null;
    el.linkBeacon.className = 'beacon';
    el.callStatusPill.textContent = 'Standby';
    renderTelemetry(data.summary);
    setOscillatorState({ live: false, speaking: false });
    appendTranscript({
      isEvent: true,
      text: 'SIGNAL TERMINATED · Mission state saved in SQLite. Redial anytime to resume.',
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
    // Drive live oscilloscope during real Twilio calls when assistant speaks!
    if (data.role === 'assistant' && liveCallSource === 'twilio') {
      const durationMs = Math.min(4800, Math.max(1500, String(data.text || '').length * 42));
      pulseOscillatorBrief(durationMs, { aegis: data.speaker === 'AEGIS' });
    }
  });

  es.addEventListener('schematic', (e) => {
    const data = JSON.parse(e.data);
    renderSchematic(data.schematic);
  });

  es.addEventListener('barge_in', (e) => {
    const data = JSON.parse(e.data);
    el.signalHero.classList.add('breach-flash');
    setTimeout(() => el.signalHero.classList.remove('breach-flash'), 420);
    pulseOscillatorBrief(900, { caption: 'BARGE-IN DETECTED' });
    appendTranscript({
      isEvent: true,
      text: `BARGE-IN INTERRUPT · LLM context pruned at: "${data.utteranceUntilInterrupt}"`,
    });
  });

  es.addEventListener('echo_suppressed', (e) => {
    const data = JSON.parse(e.data);
    if (el.statEchoGuard) el.statEchoGuard.textContent = String(data.echoSuppressed || 0);
    appendFrameCard('TOOL', 'echo_guard_filtered', { reason: data.reason, msSinceDtmf: data.msSinceDtmf });
  });

  es.addEventListener('dtmf', (e) => {
    const data = JSON.parse(e.data);
    if (data.result?.action !== 'BUFFER_DIGIT' && data.result?.action !== 'IGNORED_TRAILING_POUND') {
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
    const frame = data.frame || {};
    appendFrameCard(data.direction, frame.type || 'frame', frame);

    // Live Twilio-driven oscilloscope animation straight from ConversationRelay WebSocket traffic!
    if (liveCallActive) {
      if (data.direction === 'OUTBOUND' && (frame.type === 'text' || frame.type === 'play')) {
        const isAegis = frame.lang === 'en-GB' || currentVoiceLang === 'en-GB';
        const dur = frame.type === 'play' ? 1800 : Math.min(4500, Math.max(1400, String(frame.token || '').length * 45));
        pulseOscillatorBrief(dur, { aegis: isAegis });
      } else if (data.direction === 'INBOUND' && frame.type === 'prompt') {
        pulseOscillatorBrief(1100, { aegis: false, caption: 'CALLER SPEECH RECEIVED' });
      } else if (data.direction === 'OUTBOUND' && frame.type === 'language') {
        currentVoiceLang = frame.ttsLanguage || 'en-US';
        setOscillatorState({ live: true, speaking: false, aegis: currentVoiceLang === 'en-GB' });
      }
    }
  });

  es.addEventListener('debrief_ready', (e) => {
    const data = JSON.parse(e.data);
    renderDebriefCard(data.summary, data.debrief);
    void refreshRescues();
  });

  es.addEventListener('blackout_scheduled', (e) => {
    const data = JSON.parse(e.data);
    startBlackoutCountdown(data.delaySeconds || 15, {
      autoReconnectSim: !data.willDialRealPhone,
      willDialRealPhone: Boolean(data.willDialRealPhone),
    });
    appendTranscript({
      isEvent: true,
      text: `SOLAR BLACKOUT SCHEDULED · Station 9 callback armed for T-${data.delaySeconds}s.`,
    });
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
      el.rescuesList.textContent = 'No missions logged yet. Be the first to save Station 9.';
      return;
    }
    el.rescuesList.innerHTML = list
      .map((r) => {
        const isCold = r.ending_type === 'COLD_PROTOCOL';
        const badge = `<span class="rescue-ending-tag ${isCold ? 'cold' : ''}">${isCold ? 'COLD PROTOCOL' : 'HEROIC'}</span>`;
        return `<div class="rescue-row"><span>${badge}${escapeHtml(r.callsign)}</span><span>O₂ ${Number(r.final_o2).toFixed(1)}% · DTMF ${r.dtmf_presses} · Barge-ins ${r.barge_ins}</span></div>`;
      })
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
  setOscillatorState({ live: connected || liveCallActive, speaking: false });
}

async function connectSimulatorCall(mode = 'inbound') {
  if (simSocket) {
    simSocket.close();
    return;
  }

  const missionRes = await fetch(
    `/api/missions/${encodeURIComponent(SIM_CALLER_ID)}?mode=${encodeURIComponent(mode)}`
  ).then((r) => r.json());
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
          mode,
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
      setOscillatorState({ live: true, aegis: currentVoiceLang === 'en-GB' });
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

async function resetAllActiveMissions() {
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
}

// ============================================================================
// EVENT LISTENERS & BOOTSTRAP
// ============================================================================
el.btnConnectCall.addEventListener('click', () => void connectSimulatorCall('inbound'));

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

el.btnBlackoutCallback.addEventListener('click', async () => {
  const targetCaller = activeCallerId || SIM_CALLER_ID;
  try {
    const res = await fetch(`/api/missions/${encodeURIComponent(targetCaller)}/blackout-callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        delaySeconds: 15,
        passkey: el.outboundPasskey?.value?.trim() || '',
      }),
    }).then((r) => r.json());
    if (!res.ok) {
      appendTranscript({ isEvent: true, text: `BLACKOUT CALLBACK ERROR · ${res.error || 'Failed'}` });
    }
  } catch (err) {
    appendTranscript({ isEvent: true, text: `BLACKOUT CALLBACK ERROR · ${err.message}` });
  }
});

el.btnResetMission.addEventListener('click', () => void resetAllActiveMissions());
el.btnReplayBranch.addEventListener('click', () => void resetAllActiveMissions());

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
