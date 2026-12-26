import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { AUDIO_DIR, AUDIO_MANIFEST, ensureAudioAssets } from '../src/audioGenerator.js';
import { dbReady } from '../src/db.js';
import {
  getOrCreateMission,
  processDtmfDigit,
  pruneInterruptedAssistantTurn,
  recordTurn,
  resetMission,
} from '../src/missionEngine.js';
import { createServer } from '../src/server.js';
import { buildConversationRelayTwiml, buildWelcomeGreeting } from '../src/twilioService.js';

test('Audio generator synthesizes valid RIFF/WAVE files for all 10 station SFX (including jettison-vent)', () => {
  ensureAudioAssets();
  assert.ok(AUDIO_MANIFEST['jettison-vent'], 'Expected jettison-vent SFX in manifest');
  for (const entry of Object.values(AUDIO_MANIFEST)) {
    const filePath = path.join(AUDIO_DIR, entry.file);
    assert.ok(fs.existsSync(filePath), `Missing audio asset ${entry.file}`);
    const buf = fs.readFileSync(filePath);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
    assert.ok(buf.length > 2000, `WAV too small: ${entry.file}`);
  }
});

test('TwiML builder outputs Chirp3-HD dual-voice <ConversationRelay> with low interrupt sensitivity & callback greeting', async () => {
  await dbReady;
  const xml = buildConversationRelayTwiml({
    publicHttpBase: 'https://signal9.example.com',
    callerId: '+14155550199',
    callSid: 'CA123456',
    mode: 'inbound',
  });
  assert.match(xml, /<Connect>/);
  assert.match(xml, /<ConversationRelay/);
  assert.match(xml, /url="wss:\/\/signal9\.example\.com\/ws\/relay"/);
  assert.match(xml, /dtmfDetection="true"/);
  assert.match(xml, /interruptSensitivity="low"/);
  assert.match(xml, /Chirp3-HD-Aoede/);
  assert.match(xml, /Chirp3-HD-Charon/);
  assert.match(xml, /<Language[\s\S]*code="en-US"/);
  assert.match(xml, /<Language[\s\S]*code="en-GB"/);

  const cbCaller = 'test-callback-greeting-01';
  const st = resetMission(cbCaller);
  st.callerName = 'Commander Ava';
  st.stage = 'AEGIS_OVERRIDE';
  const cbGreeting = buildWelcomeGreeting(cbCaller, 'callback');
  assert.match(cbGreeting, /Solar interference cleared/);
  resetMission(cbCaller);
});

test('Mission engine handles Ending A (Heroic Rescue 4729 -> 804 -> 911) and Ending B (Cold Protocol 4729 -> 660)', async () => {
  await dbReady;

  // Path A: Heroic Rescue
  const callerA = 'test-caller-ending-a';
  const stateA = resetMission(callerA);
  for (const d of ['1', '2', '3', '4']) processDtmfDigit(stateA, d);
  assert.equal(processDtmfDigit(stateA, '#').ok, false);

  for (const d of ['4', '7', '2']) processDtmfDigit(stateA, d);
  assert.equal(processDtmfDigit(stateA, '9').sfx, 'airlock-unlock');
  assert.equal(processDtmfDigit(stateA, '#').action, 'IGNORED_TRAILING_POUND');
  assert.equal(stateA.stage, 'AEGIS_OVERRIDE');

  assert.equal(processDtmfDigit(stateA, '*').activeChannel, 'AEGIS');
  for (const d of ['8', '0']) processDtmfDigit(stateA, d);
  assert.equal(processDtmfDigit(stateA, '4').sfx, 'power-surge');
  assert.equal(stateA.stage, 'ORBITAL_BURN');

  for (const d of ['9', '1']) processDtmfDigit(stateA, d);
  const burn = processDtmfDigit(stateA, '1');
  assert.equal(burn.ok, true);
  assert.equal(burn.endingType, 'HEROIC_RESCUE');
  assert.equal(stateA.stage, 'RESCUED');
  assert.equal(stateA.researchPod, 'CONTAINED');

  recordTurn(stateA, { role: 'assistant', speaker: 'MARA', text: 'Long speech about scrubbers failing.' });
  const pruned = pruneInterruptedAssistantTurn(stateA, 'Long speech');
  assert.equal(pruned.bargeIns, 1);
  assert.equal(getOrCreateMission(callerA).endingType, 'HEROIC_RESCUE');
  resetMission(callerA);

  // Path B: Cold Protocol Jettison (660#)
  const callerB = 'test-caller-ending-b';
  const stateB = resetMission(callerB);
  for (const d of ['4', '7', '2', '9']) processDtmfDigit(stateB, d);
  assert.equal(stateB.stage, 'AEGIS_OVERRIDE');
  for (const d of ['6', '6']) processDtmfDigit(stateB, d);
  const jettison = processDtmfDigit(stateB, '0');
  assert.equal(jettison.ok, true);
  assert.equal(jettison.sfx, 'jettison-vent');
  assert.equal(jettison.endingType, 'COLD_PROTOCOL');
  assert.equal(stateB.stage, 'COLD_PROTOCOL');
  assert.equal(stateB.researchPod, 'JETTISONED');
  assert.equal(getOrCreateMission(callerB).endingType, 'COLD_PROTOCOL');
  resetMission(callerB);
});

test('E2E ConversationRelay WebSocket handles Auto-Handoff Ending (AEGIS -> Mara on 911#), post-DTMF echo debounce, and Blackout Callback API', async () => {
  const { app } = await createServer();
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  const wsUrl = address.replace('http://', 'ws://') + '/ws/relay';
  const caller = 'test-ws-v2-caller';
  resetMission(caller);

  try {
    const received = [];
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    ws.addEventListener('message', (evt) => received.push(JSON.parse(evt.data.toString())));

    const waitFor = async (predicate, timeoutMs = 4000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (predicate()) return true;
        await new Promise((r) => setTimeout(r, 40));
      }
      return false;
    };

    ws.send(
      JSON.stringify({
        type: 'setup',
        sessionId: 'VX-V2-TEST',
        callSid: 'CA-V2-TEST',
        from: caller,
        to: 'SIGNAL-9',
        customParameters: { callerId: caller, source: 'browser-simulator' },
      })
    );
    await new Promise((r) => setTimeout(r, 80));

    // Unlock Bulkhead Beta -> switch to AEGIS (en-GB) -> override 804 -> fire 911 while STILL on AEGIS!
    for (const d of ['4', '7', '2', '9']) ws.send(JSON.stringify({ type: 'dtmf', digit: d }));
    // Immediately send an accidental post-DTMF echo interrupt (< 800ms) -> should be suppressed (bargeIns stays 0)
    ws.send(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: 'Yes' }));

    ws.send(JSON.stringify({ type: 'dtmf', digit: '*' }));
    for (const d of ['8', '0', '4']) ws.send(JSON.stringify({ type: 'dtmf', digit: d }));
    for (const d of ['9', '1', '1']) ws.send(JSON.stringify({ type: 'dtmf', digit: d }));

    // Verify Auto-Handoff: AEGIS speaks en-GB confirmation, THEN server sends mara-comms.wav + language en-US + Mara rescue speech!
    const gotAutoHandoff = await waitFor(
      () =>
        received.some((m) => m.type === 'play' && m.source.includes('/audio/thruster-ignition.wav')) &&
        received.some((m) => m.type === 'play' && m.source.includes('/audio/mara-comms.wav')) &&
        received.some((m) => m.type === 'language' && m.ttsLanguage === 'en-US') &&
        received.some((m) => m.type === 'text' && m.lang === 'en-US' && /saved Station 9/i.test(m.token)),
      3500
    );
    assert.ok(gotAutoHandoff, 'Expected automatic AEGIS (en-GB) -> Mara (en-US) handoff on 911#');

    // Verify post-DTMF echo was suppressed and debrief was generated
    const missionRes = await fetch(`${address}/api/missions/${encodeURIComponent(caller)}`).then((r) => r.json());
    assert.equal(missionRes.summary.stats.bargeIns, 0, 'Post-DTMF echo interrupt should be suppressed');
    assert.ok(missionRes.summary.stats.echoSuppressed >= 1, 'Expected echoSuppressed counter >= 1');

    const gotDebrief = await waitFor(async () => {
      const m = await fetch(`${address}/api/missions/${encodeURIComponent(caller)}`).then((r) => r.json());
      return Boolean(m.summary.debrief && m.summary.debrief.endingType === 'HEROIC_RESCUE');
    }, 4500);
    assert.ok(gotDebrief, 'Expected Black Box Mission Debrief to be persisted');

    // Verify Blackout Callback endpoint
    const cbRes = await fetch(`${address}/api/missions/${encodeURIComponent(caller)}/blackout-callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ delaySeconds: 12 }),
    }).then((r) => r.json());
    assert.equal(cbRes.ok, true);
    assert.equal(cbRes.delaySeconds, 12);

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  } finally {
    resetMission(caller);
    await app.close();
  }
});
