import twilio from 'twilio';
import { config, httpToWsUrl, isTwilioConfigured } from './config.js';
import { loadMissionState } from './db.js';

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildWelcomeGreeting(callerId, mode = 'inbound') {
  const existing = callerId ? loadMissionState(callerId) : null;
  const name = existing?.callerName ? `${existing.callerName}, ` : '';

  if (mode === 'callback' && existing) {
    const stageText = String(existing.stage || 'BULKHEAD_BETA').replace(/_/g, ' ').toLowerCase();
    return `Solar interference cleared—we are back on line! ${name}this is Doctor Mara Vance calling you back from Orbital Station 9. Oxygen is at ${existing.o2Pct} percent and we are resuming right at ${stageText}. Are you still with me?`;
  }
  if (existing && existing.stage === 'RESCUED') {
    return `${name}you actually called back! Station 9 is holding steady at 402 kilometers with Research Module 9 intact thanks to you. Want to review the black box debrief, or reset and test the alternate Cold Protocol branch?`;
  }
  if (existing && existing.stage === 'COLD_PROTOCOL') {
    return `${name}link restored. Station 9 is stabilized at 398 kilometers under Cold Protocol—Research Module 9 is gone, though Mara survived. Want to review the black box log, or reset to try saving the lab?`;
  }
  if (existing && existing.callCount >= 1) {
    return `Wait—${name}thank god you called back! This is Mara on Station 9. Oxygen is at ${existing.o2Pct} percent and we are still on stage ${existing.stage.replace(/_/g, ' ').toLowerCase()}. Talk to me—are you ready to finish this?`;
  }
  if (mode === 'outbound') {
    return 'Mayday, mayday! Thank god you answered! This is Doctor Mara Vance aboard Orbital Station 9! A micro-meteoroid just ruptured Sector Gamma, oxygen is down to 24 percent, and Bulkhead Beta is jammed shut! Can you hear me—what is your callsign?';
  }
  return 'Static cleared—finally, a live ground link! This is Doctor Mara Vance on Orbital Station 9! Oxygen is at 24 percent and Bulkhead Beta is locked out! Stay on the line—I need your help to unlock it with your phone keypad. Who am I talking to?';
}

export function buildConversationRelayTwiml({
  publicHttpBase,
  callerId = 'unknown',
  callSid = '',
  mode = 'inbound',
}) {
  const wsUrl = `${httpToWsUrl(publicHttpBase)}/ws/relay`;
  const greeting = buildWelcomeGreeting(callerId, mode);

  const mara = config.voices.MARA;
  const aegis = config.voices.AEGIS;

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay
      url="${escapeXml(wsUrl)}"
      welcomeGreeting="${escapeXml(greeting)}"
      welcomeGreetingInterruptible="any"
      dtmfDetection="true"
      interruptible="any"
      interruptSensitivity="${escapeXml(config.interruptSensitivity)}"
      preemptible="true"
      ttsProvider="${escapeXml(mara.ttsProvider)}"
      voice="${escapeXml(mara.voice)}"
      transcriptionProvider="${escapeXml(config.stt.provider)}"
      speechModel="${escapeXml(config.stt.model)}">
      <Language
        code="${escapeXml(mara.code)}"
        ttsProvider="${escapeXml(mara.ttsProvider)}"
        voice="${escapeXml(mara.voice)}"
        transcriptionProvider="${escapeXml(config.stt.provider)}"
        speechModel="${escapeXml(config.stt.model)}" />
      <Language
        code="${escapeXml(aegis.code)}"
        ttsProvider="${escapeXml(aegis.ttsProvider)}"
        voice="${escapeXml(aegis.voice)}"
        transcriptionProvider="${escapeXml(config.stt.provider)}"
        speechModel="${escapeXml(config.stt.model)}" />
      <Parameter name="callerId" value="${escapeXml(callerId)}" />
      <Parameter name="mode" value="${escapeXml(mode)}" />
      <Parameter name="initialCallSid" value="${escapeXml(callSid)}" />
    </ConversationRelay>
  </Connect>
</Response>`;
}

export function validateTwilioRequest(req, publicHttpBase) {
  if (!config.twilioValidateSignature || !config.twilioAuthToken) {
    return true;
  }
  const signature = req.headers['x-twilio-signature'];
  if (!signature) return false;
  const fullUrl = `${publicHttpBase}${req.url}`;
  return twilio.validateRequest(
    config.twilioAuthToken,
    String(signature),
    fullUrl,
    req.body || {}
  );
}

export async function triggerOutboundDistressCall({ to, publicHttpBase, callerName, mode = 'outbound' }) {
  if (!isTwilioConfigured()) {
    throw new Error(
      'Twilio credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER) are not configured yet. Use the built-in Browser Voice Simulator or add credentials to .env.'
    );
  }
  const cleanedTo = String(to || '').trim();
  if (!/^\+[1-9]\d{6,14}$/.test(cleanedTo)) {
    throw new Error('Phone number must be in E.164 format (for example: +14155551234 or +886912345678).');
  }

  const client = twilio(config.twilioAccountSid, config.twilioAuthToken);
  const query = new URLSearchParams({
    mode: mode === 'callback' ? 'callback' : 'outbound',
    caller: cleanedTo,
    ...(callerName ? { name: callerName } : {}),
  });

  const call = await client.calls.create({
    to: cleanedTo,
    from: config.twilioPhoneNumber,
    url: `${publicHttpBase}/twiml?${query.toString()}`,
    method: 'POST',
  });

  return {
    callSid: call.sid,
    to: cleanedTo,
    from: config.twilioPhoneNumber,
    mode: mode === 'callback' ? 'callback' : 'outbound',
    status: call.status,
  };
}

export async function sendSchematicSms({ to, schematic }) {
  if (!config.twilioSmsEnabled || !isTwilioConfigured()) {
    return { sent: false, reason: 'SMS disabled (using Live Telemetry Console SSE)' };
  }
  if (!/^\+[1-9]\d{6,14}$/.test(String(to || ''))) {
    return { sent: false, reason: 'Caller is not an E.164 phone number' };
  }

  try {
    const client = twilio(config.twilioAccountSid, config.twilioAuthToken);
    const msg = await client.messages.create({
      to,
      from: config.twilioPhoneNumber,
      body: `[SIGNAL-9 TELEMETRY] ${schematic.title}\n${schematic.summary}`,
    });
    return { sent: true, sid: msg.sid };
  } catch (err) {
    return { sent: false, reason: err.message };
  }
}
