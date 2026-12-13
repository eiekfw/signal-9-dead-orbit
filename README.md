# SIGNAL-9: Dead Orbit

[![CI](https://github.com/eiekfw/signal-9-dead-orbit/actions/workflows/ci.yml/badge.svg)](https://github.com/eiekfw/signal-9-dead-orbit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20HUD-signal--9--dead--orbit.onrender.com-22c55e)](https://signal-9-dead-orbit.onrender.com)

**A real-time, voice-first interactive orbital survival NPC built on Twilio ConversationRelay & Google Gemini 3.5 Flash-Lite.**

> *Built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/) — Track 2: The Voice-First NPC.*
>
> **Dial Live Hotline**: **`+1 (517) 768-4848`** (`+15177684848`)
> **Live Mission Control HUD & Outbound Trigger**: **[https://signal-9-dead-orbit.onrender.com](https://signal-9-dead-orbit.onrender.com)**

![SIGNAL-9: Dead Orbit Cover](./docs/cover.png)

When you dial **SIGNAL-9** (or trigger a live distress call to your phone from the Mission Console), your phone becomes an orbital rescue comms terminal linked to **Dr. Mara Vance**, a stranded systems engineer aboard decaying **Orbital Station 9**. Oxygen is falling, Bulkhead Beta is magnetically jammed, and the ship's cold mainframe AI (**AEGIS-9**) has locked auxiliary reactor power under Quarantine Directive 7.

You don't just talk—you **interrupt Mara mid-sentence** (true ConversationRelay barge-in with LLM context pruning), **punch real override codes directly on your phone keypad** (`4729#`, `804#`, `911#` via live `dtmf` frames), **toggle live voices mid-call** between Dr. Mara Vance (`en-US`) and AEGIS-9 (`en-GB`) by pressing `*`, hear **procedural spacecraft audio cues** (`play` frames), and watch your caller-persisted station telemetry update live on the Mission Control HUD.

---

## Architecture

![SIGNAL-9: Dead Orbit Architecture](./docs/architecture.svg)

```mermaid
flowchart LR
    Caller["Real Phone / Judge<br/>(Voice + DTMF Keypad)"] <-->|"PSTN Voice + DTMF"| Twilio["Twilio Programmable Voice<br/>& ConversationRelay"]
    Twilio -->|"POST /twiml"| Server["SIGNAL-9 Fastify Server<br/>(Node.js + WebSocket)"]
    Twilio <-->|"WSS /ws/relay<br/>setup, prompt, interrupt, dtmf<br/>text, play, language, end"| Server
    Server <-->|"Streaming + Tool Calling<br/>+ AbortController Barge-In"| Gemini["Google Gemini 3.5 Flash-Lite<br/>(@google/genai)"]
    Server <-->|"Caller Memory & Physics"| DB[("SQLite<br/>(node:sqlite)")]
    Server -->|"SSE Live Telemetry &<br/>Raw Relay Frame Inspector"| HUD["Orbital Mission Control HUD<br/>& Browser Simulator"]
    HUD -.->|"POST /api/outbound-call"| Twilio
```

---

## Deep Twilio ConversationRelay Implementation

| Twilio Primitive | How SIGNAL-9 Uses It |
| :--- | :--- |
| **`<ConversationRelay>` + `<Language>`** | Defines dual TTS voice profiles (`en-US` Google Journey Female for **Dr. Mara Vance**, `en-GB` Google Journey Male for **AEGIS-9**) with Deepgram `nova-2-general` STT and `dtmfDetection="true"`. |
| **Streaming `text` tokens** | Streams Gemini 3.5 Flash-Lite sentence chunks directly into `{ type: "text", token, last }` frames for sub-second time-to-first-speech. |
| **True Barge-In (`interrupt`)** | Immediately aborts the active Gemini stream via `AbortController` and prunes the interrupted assistant turn to `utteranceUntilInterrupt` in conversation memory. |
| **Physical Phone Keypad (`dtmf`)** | Turns the caller's phone dialpad into an orbital control panel: `*` switches live voices, `0` broadcasts schematics, `4729#` unlocks Bulkhead Beta, `804#` overrides AEGIS-9, `911#` fires RCS thrusters. |
| **Dynamic Voice Switching (`language`)** | Sends `{ type: "language", ttsLanguage: "en-GB", transcriptionLanguage: "en-US" }` mid-call to patch seamlessly between Mara and AEGIS-9 without dropping the call. |
| **In-Call Audio Cues (`play`)** | Sends `{ type: "play", source: "https://.../audio/<sfx>.wav" }` using original synthesized PCM WAV spacecraft alarms, pneumatic airlock releases, reactor surges, and thruster ignition roars. |
| **Outbound Distress Call Trigger** | Judges can enter their own E.164 phone number on the Mission Console to receive an immediate live distress call via Twilio Programmable Voice REST API. |
| **Caller Persistence** | Every caller's phone number (`from`) maps to a persistent SQLite mission record—hang up and call back, and Mara remembers your callsign and exact crisis progress. |

---

## Quick Start (Local Development & Browser Simulator)

```bash
# 1. Install dependencies (Node.js >= 20, recommended Node 22+)
npm install

# 2. Copy environment template
cp .env.example .env
# Optional: Add GEMINI_API_KEY (from https://aistudio.google.com/apikey)
# Optional: Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER

# 3. Start SIGNAL-9 server
npm start
```

Open **http://localhost:3000** in your browser:
- Click **CONNECT COMMS LINK** to run an interactive voice + DTMF call directly over `/ws/relay` using the **exact same Twilio ConversationRelay JSON protocol** (complete with live WebSocket Frame Inspector!).
- Even without a `GEMINI_API_KEY`, SIGNAL-9 includes a deterministic voice-orchestrator fallback so every tool call, DTMF override, channel switch, and barge-in works immediately.

### Connect to a Live Twilio Phone Number

1. Deploy this repository (e.g., to Render via `render.yaml`, Fly.io via `Dockerfile`, or expose locally with `cloudflared` / `ngrok`).
2. Set `PUBLIC_BASE_URL`, `GEMINI_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_PHONE_NUMBER` in your environment.
3. In **Twilio Console → Phone Numbers → Active Numbers → [Your Number] → Voice Configuration**, set **A call comes in** to Webhook `https://<your-domain>/twiml` (`HTTP POST`).
4. Dial your Twilio phone number and rescue Station 9!

---

## Running Automated Tests

```bash
npm test
```

Runs unit and full end-to-end WebSocket protocol tests covering procedural WAV synthesis, TwiML `<ConversationRelay>` generation, DTMF 3-stage rescue progression, barge-in context pruning, and live `/ws/relay` frame exchange.

---

## License

MIT License — see [LICENSE](./LICENSE).
