# Devpost Submission Draft — SIGNAL-9: Dead Orbit

> Ready-to-paste English submission copy tailored to all 5 equally weighted Twilio Voice AI Hackathon judging criteria (Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation).

---

## Project Title
**SIGNAL-9: Dead Orbit**

## Short Tagline (<= 100 chars)
*A real-time Twilio ConversationRelay orbital survival NPC where your phone keypad is the airlock.*

## Track
**Track 2: The Voice-First NPC**

---

## Inspiration
Most "voice AI" demos are just text chatbots glued to a phone line—long monologues, awkward pauses, zero physical phone interaction, and no reason to ever call back. We wanted to answer Twilio's hackathon challenge literally: ***"Make a voice agent people want to call back."***

When you pick up a phone, you have three superpowers a chat window doesn't: **real-time voice urgency**, **instant barge-in interruptions**, and a **12-key physical DTMF keypad**. What if calling a phone number connected you to a stranded engineer in decaying low-Earth orbit—and your phone dialpad literally controlled her station's airlocks, radio channels, and orbital thrusters?

---

## What It Does
**SIGNAL-9: Dead Orbit** turns any regular phone into an interactive orbital rescue comms link:

1. **Meet Dr. Mara Vance (Live Voice-First Survival)**: Dial our Twilio hotline—or enter your phone number in the Mission Control HUD to trigger an immediate **live outbound distress call**. Dr. Mara Vance answers in a breathless, urgent human voice (`en-US`) from Orbital Station 9 as oxygen ticks down from 24% and orbital altitude decays.
2. **Real Barge-In Interruptions**: When Mara panics and talks fast, interrupt her mid-sentence. Twilio ConversationRelay fires an `interrupt` frame with `utteranceUntilInterrupt`; our server immediately aborts the in-flight **Google Gemini 3.5 Flash-Lite** stream via `AbortController` and prunes unspoken text from LLM history so Mara reacts naturally without repeating herself.
3. **Your Phone Keypad Is the Station Console (`DTMF` + Procedural Audio SFX)**:
   - **Stage 1 (`4-7-2-9-#`)**: Mara beams an encrypted Bulkhead Beta schematic to the live Mission Control Console. Punch `4729#` on your real phone keypad (or speak it aloud)—ConversationRelay sends live `dtmf` frames, our server validates the code, triggers a synthesized **pneumatic airlock unlock WAV (`play` frame)** right over the call, and restores reserve oxygen.
   - **Stage 2 (`*` Channel Switch + `8-0-4-#`)**: The station's cold mainframe AI, **AEGIS-9**, locks auxiliary reactor power under Quarantine Directive 7. Press `*` on your phone keypad (or ask Mara to patch AEGIS)—our server sends a ConversationRelay **`language` switch frame (`en-GB`)** plus a harmonic chime (`play`), seamlessly shifting the call mid-conversation from Mara's urgent American voice to AEGIS-9's clinical British mainframe voice! Override Directive 7 with `804#` to surge reactor power to the thrusters.
   - **Stage 3 (`9-1-1-#`)**: As Station 9 skims the upper atmosphere, dial `911#` (or shout *"Ignition 911"*) to fire the RCS stabilizers (`thruster-ignition.wav`), boost orbit to **402.8 km**, and save Mara!
4. **Caller Memory & "Want to Call Back" Persistence**: Every caller's phone number (`from`) is persisted in SQLite (`node:sqlite`). Hang up halfway through and call back—Mara greets you by callsign and picks up at your exact oxygen level and stage. Finish the mission and your callsign is permanently logged to the **Station 9 Hall of Rescuers**.
5. **Live Orbital Telemetry HUD & Protocol Inspector**: The companion web console streams live orbital decay radar, O₂/power gauges, encrypted schematics, a **one-click Judge Outbound Call Trigger**, a **live ConversationRelay WebSocket JSON Frame Inspector** (`setup`, `prompt`, `interrupt`, `dtmf`, `text`, `play`, `language`), and a built-in Browser Simulator speaking the exact same `/ws/relay` protocol.

---

## How We Built It (Twilio Stack Deep Dive)
- **Twilio ConversationRelay (`<ConversationRelay>` + nested `<Language>`)**: Single bidirectional WebSocket (`/ws/relay`) with Deepgram `nova-2-general` STT, dual Google Journey TTS voices (`en-US-Journey-F` for Dr. Mara Vance and `en-GB-Journey-D` for AEGIS-9), `dtmfDetection="true"`, `interruptible="any"`, and `welcomeGreetingInterruptible="any"`.
- **Twilio Programmable Voice REST API**: Powers the hosted **Judge Outbound Distress Call Trigger** (`POST /api/outbound-call`) and optional `X-Twilio-Signature` request validation.
- **Google Gemini 3.5 Flash-Lite (`@google/genai`)**: Streaming sentence-by-sentence token generation directly into ConversationRelay `{ type: "text", token, last }` frames (~950 ms TTFT even with multi-turn function calling), preserving Gemini 3.x `thoughtSignature` parts across 7 real tools (`inspect_station_telemetry`, `broadcast_schematic`, `switch_radio_channel`, `trigger_airlock_override`, `reroute_reactor_power`, `fire_stabilizer_burn`, `record_caller_name`).
- **Node.js (Fastify + `@fastify/websocket` + `node:sqlite`)**: Zero-dependency procedural 16-bit PCM WAV synthesizer (`src/audioGenerator.js`) generating 9 original copyright-free spacecraft sound effects served directly to Twilio's `{ type: "play", source }` media player.

---

## Challenges We Ran Into
1. **Preventing LLM Context Drift on Barge-In**: Standard voice wrappers leave the full generated paragraph in chat history even when interrupted after 4 words. We solved this by pairing `AbortController` stream cancellation with exact `utteranceUntilInterrupt` history pruning so Mara never hallucinates having finished instructions the caller never heard.
2. **Gemini 3.x `thoughtSignature` Multi-Turn Tool Calling**: When streaming function calls in Gemini 3.5 Flash-Lite, reconstructing tool-call parts drops required `thoughtSignature` metadata. Preserving the raw `candidate.content.parts` array solved this cleanly while maintaining sub-second streaming latency.
3. **Mid-Call Multi-Persona Voice Switching Without Dropping the Call**: Instead of transferring calls or playing pre-recorded clips, we configured dual `<Language>` tags (`en-US` and `en-GB`) inside `<ConversationRelay>` and emit `{ type: "language", ttsLanguage }` alongside a radio chime `play` frame for instant persona switching between Mara and AEGIS-9.
4. **Reliable Cross-Channel Clue Delivery Without US A2P 10DLC Filtering**: Rather than breaking judge demos with carrier-filtered SMS on unverified numbers, schematics work 100% voice-first + live SSE Mission Console (with Twilio SMS supported via `TWILIO_SMS_ENABLED=true`).

---

## Accomplishments That We're Proud Of
- Exercises **nearly every Twilio ConversationRelay primitive** (`setup`, `prompt`, `interrupt`, `dtmf`, `text`, `play`, `language`, `end`) organically in service of gameplay rather than as a sterile tech demo.
- Achieves **< 1 second first-token latency** with live Gemini 3.5 Flash-Lite tool calling AND includes a deterministic offline fallback so callers never experience dead air.
- Ships with **100% original procedurally synthesized spacecraft WAV audio**, automated E2E WebSocket protocol tests (`npm test`), and a zero-friction Judge Testing HUD.

---

## What We Learned
Voice-first design is completely different from text chat: responses must stay under 2–3 crisp spoken sentences, silence feels 5× longer on a phone call, and tactile DTMF keypad presses + sound effects make a voice NPC feel *physically real*.

---

## Testing Instructions for Judges
1. **Option A — Dial Live (Fastest)**: Call our live Twilio hotline at **`+1 (517) 768-4848`** (`+15177684848`, free & available 24/7 through Feb 16, 2027).
2. **Option B — Outbound Distress Call to Your Phone**: Open our hosted Mission Console at **https://signal-9-dead-orbit.onrender.com**, enter your phone number in E.164 format in **Judge Real Phone Trigger**, and click **CALL MY PHONE NOW**.
3. **Option C — Watch Telemetry Live While Calling (or Browser Simulator)**: Keep **https://signal-9-dead-orbit.onrender.com** open while on your phone call to watch real-time orbital decay radar, live schematics, and raw ConversationRelay WebSocket JSON frames (or click **CONNECT COMMS LINK** to run the same `/ws/relay` protocol in-browser).
4. **Public Source Code (MIT License)**: **https://github.com/eiekfw/signal-9-dead-orbit**
5. **Quick Cheat Sheet**:
   - Interrupt Mara mid-sentence to test **Barge-in**.
   - Punch **`4729#`** to unlock Bulkhead Beta.
   - Press **`*`** to switch live voices mid-call to **AEGIS-9 (`en-GB`)**.
   - Punch **`804#`** to override Directive 7, then **`911#`** to fire orbital stabilizers and rescue Station 9!
   - Hang up mid-way and call back to verify **SQLite caller persistence**.
