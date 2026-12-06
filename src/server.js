import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import formbody from '@fastify/formbody';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';

import { ensureAudioAssets } from './audioGenerator.js';
import { config, isTwilioConfigured, resolvePublicHttpBase } from './config.js';
import { dbReady, getRecentCallLogs, getRecentRescues, listRecentMissions } from './db.js';
import { broadcastSchematic, getMissionSummary, getOrCreateMission, resetMission } from './missionEngine.js';
import { attachConversationRelayHandler } from './relayHandler.js';
import {
  buildConversationRelayTwiml,
  buildWelcomeGreeting,
  triggerOutboundDistressCall,
  validateTwilioRequest,
} from './twilioService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

export async function createServer() {
  const dbEngine = await dbReady;
  const generatedAudio = ensureAudioAssets();

  const app = Fastify({ logger: false });
  await app.register(formbody);
  await app.register(websocket);
  await app.register(fastifyStatic, {
    root: PUBLIC_DIR,
    prefix: '/',
  });

  const eventBus = new EventEmitter();
  eventBus.setMaxListeners(100);
  const activeSessions = new Map();

  // Keep a small ring buffer of recent events for newly opened Mission Consoles
  const recentEvents = [];
  const sseEventTypes = [
    'call_connected',
    'call_ended',
    'telemetry',
    'transcript',
    'relay_frame',
    'barge_in',
    'dtmf',
    'schematic',
    'tool_call',
    'rescue_logged',
    'system_log',
  ];

  const sseClients = new Set();

  for (const type of sseEventTypes) {
    eventBus.on(type, (payload) => {
      const envelope = { type, ...payload };
      recentEvents.push(envelope);
      if (recentEvents.length > 80) recentEvents.shift();

      const serialized = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
      for (const client of sseClients) {
        try {
          client.write(serialized);
        } catch {
          sseClients.delete(client);
        }
      }
    });
  }

  // Healthcheck
  app.get('/health', async () => ({
    status: 'ok',
    service: 'SIGNAL-9: Dead Orbit',
    dbEngine,
    geminiEnabled: Boolean(config.geminiApiKey),
    geminiModel: config.geminiModel,
    twilioConfigured: isTwilioConfigured(),
    twilioPhoneNumber: config.twilioPhoneNumber || null,
    activeCalls: activeSessions.size,
    generatedAudioCount: generatedAudio.length,
  }));

  // Twilio Voice Webhook -> returns <ConversationRelay> TwiML
  async function handleTwiml(req, reply) {
    const publicHttpBase = resolvePublicHttpBase(req);
    if (req.method === 'POST' && !validateTwilioRequest(req, publicHttpBase)) {
      return reply.code(403).type('text/plain').send('Invalid Twilio signature');
    }

    const body = req.body || {};
    const query = req.query || {};
    const mode = query.mode || 'inbound';
    const callerId = query.caller || body.From || body.To || 'unknown-caller';
    const callSid = body.CallSid || `TW-${Date.now()}`;

    const xml = buildConversationRelayTwiml({
      publicHttpBase,
      callerId,
      callSid,
      mode,
    });

    reply.type('text/xml; charset=utf-8').send(xml);
  }

  app.post('/twiml', handleTwiml);
  app.get('/twiml', handleTwiml);

  // Twilio ConversationRelay WebSocket endpoint (also used directly by Browser Simulator)
  app.get('/ws/relay', { websocket: true }, (socket, req) => {
    const publicHttpBase = resolvePublicHttpBase(req);
    attachConversationRelayHandler({
      socket,
      publicHttpBase,
      eventBus,
      activeSessions,
    });
  });

  // Live SSE feed for Orbital Telemetry Mission Console
  app.get('/api/events', (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });

    const ping = setInterval(() => {
      try {
        reply.raw.write(': keepalive\n\n');
      } catch {
        clearInterval(ping);
      }
    }, 20000);

    sseClients.add(reply.raw);

    // Send initial snapshot of recent events
    reply.raw.write(
      `event: init\ndata: ${JSON.stringify({
        activeCalls: Array.from(activeSessions.values()).map(({ callSid, callerId, source, startedAt }) => ({
          callSid,
          callerId,
          source,
          startedAt,
        })),
        recentEvents: recentEvents.slice(-30),
      })}\n\n`
    );

    req.raw.on('close', () => {
      clearInterval(ping);
      sseClients.delete(reply.raw);
    });
  });

  // Status & metadata API
  app.get('/api/status', async (req) => {
    const publicHttpBase = resolvePublicHttpBase(req);
    return {
      service: 'SIGNAL-9: Dead Orbit',
      publicHttpBase,
      twimlWebhookUrl: `${publicHttpBase}/twiml`,
      geminiEnabled: Boolean(config.geminiApiKey),
      geminiModel: config.geminiModel,
      twilioConfigured: isTwilioConfigured(),
      twilioPhoneNumber: config.twilioPhoneNumber || null,
      smsEnabled: config.twilioSmsEnabled,
      requiresOutboundPasskey: Boolean(config.outboundTriggerPasskey),
      voices: config.voices,
      activeCalls: Array.from(activeSessions.values()).map(({ callSid, callerId, source, startedAt }) => ({
        callSid,
        callerId,
        source,
        startedAt,
      })),
      recentMissions: listRecentMissions(10).map((m) => ({
        callerId: m.callerId,
        updatedAt: m.updatedAt,
        stage: m.state.stage,
        callerName: m.state.callerName,
        callCount: m.state.callCount,
        o2Pct: m.state.o2Pct,
      })),
      recentCallLogs: getRecentCallLogs(10),
      recentRescues: getRecentRescues(10),
    };
  });

  app.get('/api/rescues', async () => ({
    rescues: getRecentRescues(20),
  }));

  // Get or reset mission for a specific caller ID
  app.get('/api/missions/:callerId', async (req) => {
    const callerId = decodeURIComponent(req.params.callerId);
    const state = getOrCreateMission(callerId);
    return {
      summary: getMissionSummary(state),
      welcomeGreeting: buildWelcomeGreeting(callerId, 'inbound'),
      history: state.history,
    };
  });

  app.post('/api/missions/:callerId/reset', async (req) => {
    const callerId = decodeURIComponent(req.params.callerId);
    const fresh = resetMission(callerId);
    eventBus.emit('telemetry', {
      callSid: 'RESET',
      callerId,
      source: 'console',
      summary: getMissionSummary(fresh),
      ts: new Date().toISOString(),
    });
    return { ok: true, summary: getMissionSummary(fresh) };
  });

  app.post('/api/missions/:callerId/schematic', async (req) => {
    const callerId = decodeURIComponent(req.params.callerId);
    const state = getOrCreateMission(callerId);
    const schematic = broadcastSchematic(state, req.body?.sector);
    eventBus.emit('schematic', {
      callSid: 'MANUAL',
      callerId,
      schematic,
      ts: new Date().toISOString(),
    });
    return { ok: true, schematic };
  });

  // Judge Outbound Distress Call Trigger
  app.post('/api/outbound-call', async (req, reply) => {
    const { phoneNumber, callerName, passkey } = req.body || {};
    if (config.outboundTriggerPasskey && passkey !== config.outboundTriggerPasskey) {
      return reply.code(401).send({ ok: false, error: 'Invalid outbound trigger passkey.' });
    }
    try {
      const publicHttpBase = resolvePublicHttpBase(req);
      const res = await triggerOutboundDistressCall({
        to: phoneNumber,
        publicBaseUrl: publicHttpBase,
        publicHttpBase,
        callerName,
      });
      eventBus.emit('system_log', {
        level: 'info',
        callSid: res.callSid,
        message: `Outbound distress call triggered to ${res.to}`,
        ts: new Date().toISOString(),
      });
      return { ok: true, ...res };
    } catch (err) {
      return reply.code(400).send({ ok: false, error: err.message });
    }
  });

  return { app, eventBus, activeSessions };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { app } = await createServer();
  await app.listen({ port: config.port, host: config.host });
  console.log(`\n🛰️  SIGNAL-9: Dead Orbit running at http://localhost:${config.port}`);
  console.log(`   • Mission Console & Simulator : http://localhost:${config.port}/`);
  console.log(`   • Twilio TwiML Webhook        : http://localhost:${config.port}/twiml`);
  console.log(`   • ConversationRelay WebSocket : ws://localhost:${config.port}/ws/relay`);
  console.log(`   • Gemini Live AI              : ${config.geminiApiKey ? `ENABLED (${config.geminiModel})` : 'FALLBACK MODE (set GEMINI_API_KEY in .env)'}`);
  console.log(`   • Twilio Outbound / Phone     : ${isTwilioConfigured() ? config.twilioPhoneNumber : 'PENDING CREDENTIALS (Simulator Ready!)'}\n`);
}
