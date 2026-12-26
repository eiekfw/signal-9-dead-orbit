# SIGNAL-9: Dead Orbit (v2.0)

[![CI](https://github.com/eiekfw/signal-9-dead-orbit/actions/workflows/ci.yml/badge.svg)](https://github.com/eiekfw/signal-9-dead-orbit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-38bdf8.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live%20HUD-signal--9--dead--orbit.onrender.com-22c55e)](https://signal-9-dead-orbit.onrender.com)

**A real-time, voice-first interactive orbital survival NPC with branching moral endings, live dual-voice switching, echo-resistant barge-in, and scheduled solar blackout callbacks — built on Twilio ConversationRelay & Google Gemini 3.5 Flash-Lite.**

> *Built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com/) — Track 2: The Voice-First NPC.*
>
> **Dial Live Hotline**: **`+1 (517) 768-4848`** (`+15177684848`)
> **Live Mission Control HUD & Outbound Trigger**: **[https://signal-9-dead-orbit.onrender.com](https://signal-9-dead-orbit.onrender.com)**

![SIGNAL-9: Dead Orbit Cover](./docs/cover.png)

When you dial **SIGNAL-9** (or trigger a live distress call to your phone from the Mission Console), your telephone becomes an emergency ground-control radio linked to **Dr. Mara Vance** (`en-US-Chirp3-HD-Aoede`) aboard decaying **Orbital Station 9**. Oxygen is falling, Bulkhead Beta is magnetically jammed, and the ship's cold mainframe AI (**AEGIS-9**, `en-GB-Chirp3-HD-Charon`) has locked auxiliary reactor power under **Quarantine Directive 7** over a mutated biological specimen inside Research Module 9.

You don't just chat—you **interrupt Mara mid-sentence** (echo-resistant ConversationRelay barge-in with LLM context pruning), **punch real override codes directly on your phone keypad** (`4729#`, `*`, `804#`, `660#`, `911#`), **toggle live Google Chirp3-HD voices mid-call** between Dr. Mara Vance (`en-US`) and AEGIS-9 (`en-GB`), decide between **two distinct endings** (**Ending A: Heroic Rescue** with automatic `AEGIS → Mara` voice handoff vs **Ending B: Cold Protocol** pod jettison), trigger **15-second Orbital Blackout Callbacks**, and receive a personalized Gemini-authored **Black Box Mission Debrief**.

![SIGNAL-9: Dead Orbit v2.0 Live HUD](./docs/hud-live-demo.png)

---

## Architecture

![SIGNAL-9: Dead Orbit Architecture](./docs/architecture.png)

```mermaid
flowchart LR
    Caller["Real Phone / Judge<br/>(Voice + DTMF Keypad)"] <-->|"PSTN Voice + DTMF"| Twilio["Twilio Programmable Voice<br/>& ConversationRelay"]
    Twilio -->|"POST /twiml<br/>(Chirp3-HD Dual Profiles)"| Server["SIGNAL-9 Fastify Server<br/>(Node.js + WebSocket)"]
    Twilio <-->|"WSS /ws/relay<br/>setup, prompt, interrupt, dtmf<br/>text, play, language, end"| Server
    Server <-->|"Streaming + 9 Tools<br/>+ AbortController Barge-In"| Gemini["Google Gemini 3.5 Flash-Lite<br/>(@google/genai)"]
    Server <-->|"Caller Memory, Endings & Debriefs"| DB[("SQLite<br/>(node:sqlite)")]
    Server -->|"SSE Live Oscilloscope, Cutaway SVG<br/>& Auto-Follow Frame Inspector"| HUD["Orbital Mission Control HUD<br/>& Browser Simulator"]
    HUD -.->|"POST /api/outbound-call &<br/>15s Blackout Callback"| Twilio
```

---

## Deep Twilio ConversationRelay Implementation (v2.0)

| Twilio Primitive | How SIGNAL-9 v2.0 Uses It |
| :--- | :--- |
| **`<ConversationRelay>` + `<Language>`** | Configures dual Google **Chirp3-HD** neural voices (`en-US-Chirp3-HD-Aoede` for **Dr. Mara Vance**, `en-GB-Chirp3-HD-Charon` for **AEGIS-9**), Deepgram `nova-2-general` STT, `dtmfDetection="true"`, and `interruptSensitivity="low"`. |
| **Streaming `text` tokens** | Streams Gemini 3.5 Flash-Lite sentence chunks directly into `{ type: "text", token, last }` frames for sub-second time-to-first-speech, tracking live TTFT latency for the post-call debrief. |
| **Echo-Resistant Barge-In (`interrupt`)** | Immediately aborts active Gemini generation via `AbortController` and prunes unspoken assistant turns to `utteranceUntilInterrupt`—while server-side **Echo Guard** suppresses accidental post-DTMF (`<800ms`) and speakerphone micro-echoes. |
| **Branching Physical Keypad (`dtmf`)** | Turns the caller's phone keypad into a spacecraft console: `4729#` unlocks Bulkhead Beta, `*` toggles Mara ↔ AEGIS-9, **`804#`** overrides Directive 7 to save Research Module 9 (→ `911#` **Ending A: Heroic Rescue**), **`660#`** executes **Ending B: Cold Protocol** pod jettison, and `0` broadcasts schematics. |
| **Dynamic Voice Switching + Auto-Handoff (`language`)** | Emits `{ type: "language", ttsLanguage: "en-GB" / "en-US" }` mid-call without dropping audio. Firing `911#` while on AEGIS automatically plays AEGIS's clinical confirmation, triggers `mara-comms.wav`, switches back to `en-US`, and lets Dr. Mara Vance deliver the emotional rescue speech. |
| **Procedural In-Call Audio Cues (`play`)** | Streams 10 zero-dependency synthesized 16-bit PCM WAV spacecraft SFX (`alarm`, `airlock-unlock`, `power-surge`, `aegis-chime`, `mara-comms`, `thruster-ignition`, `jettison-vent`, `keypad-beep`, `keypad-reject`, `radio-static`). |
| **Outbound Distress & 15s Blackout Callback** | Judges can trigger an instant outbound call from the HUD, or test **Orbital Blackout Callback** (`schedule_blackout_callback` tool or HUD button) where Station 9 hangs up during a solar flare and dials back 15 seconds later resuming persisted SQLite state. |

---

## Project Documentation

- [Project Proposal & Ideation Matrix](./docs/01_project_proposal.md)
- [Design System, Architecture & 4-Viewport QA Report](./docs/02_design_and_development.md)

---

## Quick Start (Local Development & Browser Simulator)

```bash
# 1. Install dependencies (Node.js >= 20, recommended Node 22+)
npm install

# 2. Copy environment template
cp .env.example .env
# Optional: Add GEMINI_API_KEY (https://aistudio.google.com/apikey)
# Optional: Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER

# 3. Start SIGNAL-9 v2.0 server
npm start
```

Open **http://localhost:3000** in your browser:
- Click **Connect Comms Link** to run an interactive voice + DTMF call directly over `/ws/relay` using the **exact same Twilio ConversationRelay JSON protocol** with live WebSocket Frame Inspector and animated Station 9 Cutaway SVG.
- Even without a `GEMINI_API_KEY`, SIGNAL-9 includes a deterministic voice-orchestrator fallback so every tool call, branching ending, channel switch, and barge-in works immediately.

---

## Running Automated Tests

```bash
npm test
```

Runs unit and full end-to-end WebSocket protocol tests covering all 10 procedural WAV assets, Chirp3-HD `<ConversationRelay>` TwiML, both branching endings (`HEROIC_RESCUE` and `COLD_PROTOCOL`), automatic `AEGIS → Mara` climax handoff, post-DTMF Echo Guard filtering, Black Box debrief persistence, and Blackout Callback scheduling.

---

## License

MIT License — see [LICENSE](./LICENSE).
