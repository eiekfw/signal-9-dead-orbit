import 'dotenv/config';

export const config = {
  version: '2.0.0',
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),

  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',

  twilioAccountSid: (process.env.TWILIO_ACCOUNT_SID || '').trim(),
  twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN || '').trim(),
  twilioPhoneNumber: (process.env.TWILIO_PHONE_NUMBER || '').trim(),
  twilioValidateSignature: process.env.TWILIO_VALIDATE_SIGNATURE === 'true',
  twilioSmsEnabled: process.env.TWILIO_SMS_ENABLED === 'true',
  outboundTriggerPasskey: (process.env.OUTBOUND_TRIGGER_PASSKEY || '').trim(),
  interruptSensitivity: process.env.INTERRUPT_SENSITIVITY || 'low',

  voices: {
    MARA: {
      code: 'en-US',
      ttsProvider: process.env.MARA_TTS_PROVIDER || 'Google',
      voice: process.env.MARA_VOICE || 'en-US-Chirp3-HD-Aoede',
      label: 'Dr. Mara Vance (Orbital Engineer)',
    },
    AEGIS: {
      code: 'en-GB',
      ttsProvider: process.env.AEGIS_TTS_PROVIDER || 'Google',
      voice: process.env.AEGIS_VOICE || 'en-GB-Chirp3-HD-Charon',
      label: 'AEGIS-9 (Station Mainframe AI)',
    },
  },

  stt: {
    provider: process.env.STT_PROVIDER || 'Deepgram',
    model: process.env.STT_MODEL || 'nova-2-general',
  },
};

export function resolvePublicHttpBase(req) {
  if (config.publicBaseUrl) {
    return config.publicBaseUrl;
  }
  const forwardedProto = req?.headers?.['x-forwarded-proto'];
  const proto = forwardedProto
    ? String(forwardedProto).split(',')[0].trim()
    : 'http';
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host || `localhost:${config.port}`;
  return `${proto}://${host}`;
}

export function httpToWsUrl(httpUrl) {
  return httpUrl.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
}

export function isTwilioConfigured() {
  return Boolean(
    config.twilioAccountSid &&
      config.twilioAuthToken &&
      config.twilioPhoneNumber
  );
}
