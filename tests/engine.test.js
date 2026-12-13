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
import { buildConversationRelayTwiml } from '../src/twilioService.js';

test('Audio generator synthesizes valid RIFF/WAVE files for all station SFX', () => {
  ensureAudioAssets();
  for (const entry of Object.values(AUDIO_MANIFEST)) {
    const filePath = path.join(AUDIO_DIR, entry.file);
    assert.ok(fs.existsSync(filePath), `Missing audio asset ${entry.file}`);
    const buf = fs.readFileSync(filePath);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
    assert.ok(buf.length > 2000, `WAV too small: ${entry.file}`);
  }
});

test('TwiML builder outputs spec-compliant <ConversationRelay> with dual <Language> profiles', async () => {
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
  assert.match(xml, /interruptible="any"/);
  assert.match(xml, /<Language[\s\S]*code="en-US"/);
  assert.match(xml, /<Language[\s\S]*code="en-GB"/);
});

test('Mission engine handles full DTMF 3-stage rescue, wrong code rejection, channel toggle, and barge-in pruning', async () => {
  await dbReady;
  const caller = 'test-caller-dtmf-01';
  const state = resetMission(caller);

  assert.equal(state.stage, 'BULKHEAD_BETA');
  assert.equal(state.activeChannel, 'MARA');

  // Wrong code should reject cleanly
  for (const d of ['1', '2', '3', '4']) processDtmfDigit(state, d);
  const bad = processDtmfDigit(state, '#');
  assert.equal(bad.ok, false);
  assert.equal(bad.sfx, 'keypad-reject');
  assert.equal(state.stage, 'BULKHEAD_BETA');

  // Valid Bulkhead Beta code 4729 followed by real-phone trailing '#'
  processDtmfDigit(state, '4');
  processDtmfDigit(state, '7');
  processDtmfDigit(state, '2');
  const unlocked = processDtmfDigit(state, '9');
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.sfx, 'airlock-unlock');
  assert.equal(state.stage, 'AEGIS_OVERRIDE');
  assert.equal(state.bulkheads.beta, 'OPEN');
  const trailingPound = processDtmfDigit(state, '#');
  assert.equal(trailingPound.action, 'IGNORED_TRAILING_POUND');
  assert.equal(state.stage, 'AEGIS_OVERRIDE');

  // Star (*) switches live radio channel to AEGIS-9
  const sw = processDtmfDigit(state, '*');
  assert.equal(sw.action, 'CHANNEL_SWITCH');
  assert.equal(sw.activeChannel, 'AEGIS');
  assert.equal(state.activeChannel, 'AEGIS');

  // Valid Directive 7 override 804
  processDtmfDigit(state, '8');
  processDtmfDigit(state, '0');
  const reactor = processDtmfDigit(state, '4');
  assert.equal(reactor.ok, true);
  assert.equal(reactor.sfx, 'power-surge');
  assert.equal(state.stage, 'ORBITAL_BURN');
  assert.equal(state.thrustersArmed, true);

  // Valid Stabilizer Burn 911
  processDtmfDigit(state, '9');
  processDtmfDigit(state, '1');
  const burn = processDtmfDigit(state, '1');
  assert.equal(burn.ok, true);
  assert.equal(burn.sfx, 'thruster-ignition');
  assert.equal(state.stage, 'RESCUED');
  assert.ok(state.altitudeKm > 400);

  // Barge-in pruning test
  recordTurn(state, {
    role: 'assistant',
    speaker: 'MARA',
    text: 'This is a long panicked sentence about the oxygen scrubbers failing in sector two.',
  });
  const pruned = pruneInterruptedAssistantTurn(state, 'This is a long panicked');
  assert.equal(pruned.bargeIns, 1);
  assert.match(state.history.at(-1).text, /INTERRUPTED BY CALLER/);
  assert.equal(state.history.at(-1).interrupted, true);

  // Persistence check
  const reloaded = getOrCreateMission(caller);
  assert.equal(reloaded.stage, 'RESCUED');
  resetMission(caller);
});

test('E2E ConversationRelay WebSocket server handles setup, prompt, interrupt, and DTMF frames', async () => {
  const { app } = await createServer();
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  const wsUrl = address.replace('http://', 'ws://') + '/ws/relay';
  const caller = 'test-ws-caller-01';
  resetMission(caller);

  try {
    // 1. Verify /twiml HTTP endpoint
    const twimlRes = await fetch(`${address}/twiml`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ From: '+14155550101', CallSid: 'CA-TEST-01' }),
    });
    assert.equal(twimlRes.status, 200);
    const twimlBody = await twimlRes.text();
    assert.match(twimlBody, /<ConversationRelay/);

    // 2. Connect real WebSocket client using exact ConversationRelay protocol
    const received = [];
    const ws = new WebSocket(wsUrl);

    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    ws.addEventListener('message', (evt) => {
      received.push(JSON.parse(evt.data.toString()));
    });

    // Send setup
    ws.send(
      JSON.stringify({
        type: 'setup',
        sessionId: 'VX-TEST',
        callSid: 'CA-WS-TEST',
        from: caller,
        to: 'SIGNAL-9',
        customParameters: { callerId: caller, source: 'browser-simulator' },
      })
    );

    // Send voice prompt
    ws.send(
      JSON.stringify({
        type: 'prompt',
        voicePrompt: 'This is Alex, send me the schematic!',
        lang: 'en-US',
        last: true,
      })
    );

    // Wait up to 6s for live Gemini (or instant fallback) to stream a text frame
    const waitFor = async (predicate, timeoutMs = 6000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (predicate()) return true;
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    };

    const gotText = await waitFor(() => received.some((m) => m.type === 'text' && m.token.length > 0));
    assert.ok(gotText, 'Expected streamed text frame');

    // Send barge-in interrupt
    ws.send(
      JSON.stringify({
        type: 'interrupt',
        utteranceUntilInterrupt: 'Copy that, Alex',
      })
    );

    // Send DTMF star (*) to switch live voice to AEGIS-9
    ws.send(JSON.stringify({ type: 'dtmf', digit: '*' }));

    const gotSwitch = await waitFor(
      () =>
        received.some((m) => m.type === 'language' && m.ttsLanguage === 'en-GB') &&
        received.some((m) => m.type === 'play' && m.source.includes('/audio/aegis-chime.wav')),
      2000
    );
    assert.ok(gotSwitch, 'Expected ConversationRelay language switch (en-GB) and aegis-chime play frame');

    // Verify /api/rescues endpoint responds cleanly
    const rescuesRes = await fetch(`${address}/api/rescues`).then((r) => r.json());
    assert.ok(Array.isArray(rescuesRes.rescues), 'Expected rescues array from /api/rescues');

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
  } finally {
    resetMission(caller);
    await app.close();
  }
});
