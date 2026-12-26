# SIGNAL-9: Dead Orbit — Design & Development Report (v2.0)

## 1. Visual Identity & Design System

Grounded in real Low Earth Orbit (LEO) spacecraft avionics rather than generic SaaS dashboards, SIGNAL-9 uses an **Orbital Avionics Flight-Deck** aesthetic designed for immediate judge comprehension during live voice calls:

- **No Generic AI Templates**: Zero purple gradients, zero glassmorphism blobs, zero placeholder cards. Every visual element encodes live telemetry state.
- **Color Palette (Semantic Signal Discipline)**:
  - `--bg-void`: `#07090D` (OLED obsidian flight-deck void)
  - `--surface-chassis`: `#0E1219` (anodized instrument chassis)
  - `--surface-bay`: `#131923` (recessed telemetry bay)
  - `--signal-o2`: `#2CE5D0` (cabin life support & **Dr. Mara Vance `en-US`** active channel)
  - `--signal-aegis`: `#F5A623` (Directive 7 warning & **AEGIS-9 `en-GB`** mainframe channel)
  - `--signal-breach`: `#FF4747` (critical O2, locked bulkheads, barge-in cut)
  - `--signal-stable`: `#34D399` (stabilized 402.8 km orbit, unlocked bulkheads, preserved lab)
  - `--signal-twilio`: `#F22F46` (Twilio Programmable Voice outbound trigger)
- **Typography**:
  - **UI & Headings**: `Space Grotesk` (geometric precision, crisp hierarchy, sentence-case copy)
  - **Telemetry, DTMF, & Protocol Frames**: `IBM Plex Mono` with `font-variant-numeric: tabular-nums` so falling O2% and altitude numbers never jitter horizontally.
- **Spatial Layout**:
  - **Sticky Flight Director Bar**: Live carrier beacon, active persona chip, Gemini engine badge, Twilio hotline number, Audio toggle, `Blackout Callback`, `Judge Guide & TwiML`, and `Reset Mission`.
  - **Asymmetric 60/40 Flight Deck**: Left primary comms stage (Oscilloscope Hero, Black Box Debrief Card, Flight Recorder Transcript, Voice/Barge-In/Text controls + tactile 12-key DTMF pad); Right instrumentation deck (Orbital Decay Radar SVG, Animated Station 9 Cutaway SVG + Subsystems, and 3-tab Auto-Follow Engineering Bay).

---

## 2. Core Features Implemented (v2.0)

| Module | Key Implementation Details |
| :--- | :--- |
| **Dual Google Chirp3-HD Voices** (`src/config.js`, `src/twilioService.js`) | `en-US-Chirp3-HD-Aoede` (Dr. Mara Vance) and `en-GB-Chirp3-HD-Charon` (AEGIS-9) configured inside `<ConversationRelay>` `<Language>` blocks, switchable mid-call via `{ type: "language" }`. |
| **Echo-Resistant Barge-In** (`src/relayHandler.js`) | TwiML sets `interruptSensitivity="low"`. Server suppresses post-DTMF acoustic echo (`< 800ms`) and micro speakerphone bleed (`< 900ms` & `< 8 chars`), logging filtered spikes to `Echo Guard` while preserving instant real voice barge-in + `AbortController` stream cancellation + context pruning. |
| **Branching Moral Dilemma & Dual Endings** (`src/missionEngine.js`, `src/llmOrchestrator.js`) | Stage 2 reveals AEGIS-9 Directive 7 quarantine over mutated Specimen 9-B in Research Module 9: dial **`804#` → `911#`** for **Ending A (Heroic Rescue)** or **`660#`** for **Ending B (Cold Protocol Pod Jettison)** with newly synthesized `jettison-vent.wav`. |
| **Automatic AEGIS → Mara Climax Handoff** (`src/relayHandler.js`) | Firing `911#` while on `AEGIS-9 (en-GB)` lets AEGIS confirm apogee clinically, then automatically transmits `mara-comms.wav` + `{ type: "language", ttsLanguage: "en-US" }` and hands the mic to Mara for the emotional rescue payoff. |
| **Scheduled Orbital Blackout Callback** (`src/relayHandler.js`, `src/server.js`) | Exposed both as a Gemini voice tool (`schedule_blackout_callback`) and HUD button (`POST /api/missions/:callerId/blackout-callback`). Gracefully ends the call during a simulated solar flare and dials the caller back after 15 seconds via Twilio Outbound API (`mode=callback`), resuming SQLite state. |
| **Live Twilio Oscilloscope & Auto-Follow Bay** (`public/app.js`) | SSE `relay_frame` (`OUTBOUND text/play`, `INBOUND prompt`) drives the 24-bar waveform live during real PSTN phone calls. On Twilio `call_connected`, the Engineering Bay auto-switches away from `Real Phone` to `Relay Frames` and masks phone numbers in JSON frames for privacy. |
| **Interactive Station 9 Cutaway SVG** (`public/index.html`, `public/styles.css`) | Real-time SVG floorplan animates Bulkhead Beta opening (`4729#`), Aux Reactor power conduit flowing cyan (`804#`), Research Module 9 physically detaching on `660#`, and RCS thruster plumes firing on `911#`. |
| **Post-Call Black Box Mission Debrief** (`src/llmOrchestrator.js`, `src/db.js`) | Auto-generates a 2-sentence Gemini epilogue + telemetry scorecard (O2%, altitude, avg TTFT ms, DTMF count, barge-ins, ending badge) persisted to SQLite Hall of Rescuers. |

---

## 3. Automated & Real Browser Verification Results

### Automated Unit & E2E Tests (`npm test`)
All **4/4 test suites passing** (`node --test tests/*.test.js`):
1. `Audio generator synthesizes valid RIFF/WAVE files for all 10 station SFX (including jettison-vent)` — **PASS**
2. `TwiML builder outputs Chirp3-HD dual-voice <ConversationRelay> with low interrupt sensitivity & callback greeting` — **PASS**
3. `Mission engine handles Ending A (Heroic Rescue 4729 -> 804 -> 911) and Ending B (Cold Protocol 4729 -> 660)` — **PASS**
4. `E2E ConversationRelay WebSocket handles Auto-Handoff Ending (AEGIS -> Mara on 911#), post-DTMF echo debounce, and Blackout Callback API` — **PASS**

### Real Browser Multi-Viewport QA (`http://localhost:3099/`)
Verified in a live Chromium browser across **4 viewports** with **0 console errors** and **0 failed network requests**:

| Viewport | Layout Check | Overflow (`scrollWidth <= innerWidth`) | Status |
| :--- | :--- | :--- | :--- |
| **1440 × 900** (Desktop Wide) | 2-column Flight Deck, Cutaway SVG, Debrief Card, Live Relay Frames | `1424.8px <= 1440px` (0 overflow) | **PASS** |
| **1280 × 800** (Desktop Laptop) | 2-column Flight Deck, crisp keypad & scope proportions | `1264.8px <= 1280px` (0 overflow) | **PASS** |
| **768 × 1024** (Tablet) | Clean single-column stacked instruments, full touch targets | `752.8px <= 768px` (0 overflow) | **PASS** |
| **375 × 812** (Mobile) | Stacked header readouts, 2x2 bus grid, zero clipped text | `360px <= 375px` (0 overflow) | **PASS** |

---

## 4. Real Bugs Discovered & Resolved During Development

1. **Gemini 3.x `thoughtSignature` 400 Error on Multi-Turn Tool Calling**: Fixed in `src/llmOrchestrator.js` by preserving exact raw `candidate.content.parts` (including `thoughtSignature`) when appending `functionResponse` turns.
2. **Real-Phone Trailing `#` False Rejection**: When a caller punched `4729#` quickly on a mobile keypad, auto-trigger fired on `9` and the trailing `#` triggered a false rejection buzz. Fixed via `IGNORED_TRAILING_POUND` in `src/missionEngine.js` with regression test coverage.
3. **Speakerphone Echo Inflating Barge-In Count**: During live v1.0 PSTN testing on speakerphone, 7 false barge-ins fired at `interruptSensitivity="medium"`. Fixed in v2.0 by switching TwiML to `interruptSensitivity="low"` + adding server-side `Echo Guard` post-DTMF (`< 800ms`) and micro-echo (`< 900ms`) filtering.
4. **Live Twilio Oscilloscope Variable ReferenceError (`public/app.js:661`)**: Caught during v2.0 browser QA (`pulseOscillatorBrief(dur, { aegis })` instead of `{ aegis: isAegis }`). Fixed immediately and verified with `0 console errors`.
5. **Mid-Call Reset Desync on Live WebSocket**: Caught during v2.0 browser QA when clicking `Replay Other Ending` while a simulator call was still connected—SQLite reset, but the in-memory `state` closure inside `relayHandler.js` stayed on Ending A. Fixed by registering `resetState(freshState)` on `activeSessions` so `POST /api/missions/:callerId/reset` synchronously resets live sessions without requiring a hangup.
