# SIGNAL-9: Dead Orbit — Hackathon Project Proposal

**Competition**: [Twilio Voice AI Hackathon](https://twilio.devpost.com/) (Devpost)  
**Target Track**: Track 2 — *The Voice-First NPC* ($7,500 1st Place / $3,000 2nd Place)  
**Submission Deadline**: January 25, 2027 @ 5:00pm PST  
**Final Product Name**: **SIGNAL-9: Dead Orbit** (`v2.0.0`)

---

## 1. Official Rules & Judging Alignment Audit

Per `HACKATHON_BRIEF.md` and `twilio.devpost.com/rules`, Track 2 entries are evaluated across **5 equally weighted criteria (20% each)**:

1. **Technological Implementation**: Deep usage of Twilio ConversationRelay, real-time low-latency speech, true barge-in interruption handling, and live tool execution.
2. **Design**: Natural call pacing, crisp turn-taking, believable voice personas, and graceful error handling.
3. **Potential Impact**: A memorable, replayable *"want to call back"* voice-first experience.
4. **Innovation / Idea**: Original concept far beyond a generic IVR menu or standard phone chatbot.
5. **Presentation**: End-to-end working phone call shown upfront in the first 10–15 seconds, clear story, and transparent Twilio architecture.

**Mandatory Deliverables**:
- Real-time voice AI built on **Twilio ConversationRelay** (`<ConversationRelay>` TwiML + `/ws/relay` WebSocket)
- Live dial-in Twilio phone number (`+1 (517) 768-4848`) and/or hosted outbound call trigger remaining online through Feb 16, 2027
- Public open-source GitHub repository (`eiekfw/signal-9-dead-orbit`) with top-level `MIT LICENSE`
- Public YouTube demo video (< 3 minutes) showing a real live call immediately

---

## 2. Ideation & Selection Matrix (5 Candidate Concepts Evaluated)

We systematically brainstormed and scored 5 distinct Track 2 concepts against the 5 judging criteria, explicitly rejecting passive chatbots and CRUD wrappers:

| # | Candidate Concept | Core Mechanic | Deep Twilio Usage | Replayability ("Want to Call Back") | 2-Min Demo Clarity | Verdict |
| :- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **1924 Speakeasy Doorman** | Bluff your way past a Prohibition-era bouncer by phone | Single voice + basic STT/TTS | Low — one-shot password riddle | Medium | Rejected (shallow protocol depth) |
| 2 | **911 Time-Loop Operator** | Guide a detective through a repeating crime scene | Barge-in + memory | Medium — linear puzzle | Hard to visually demonstrate quickly | Rejected (no natural phone-keypad mechanic) |
| 3 | **Haunted Payphone Confession** | Paranormal entity whispers clues over static | Audio `play` cues | Medium — passive listening | Medium | Rejected (low agency/interactivity) |
| 4 | **Interstellar Auction House** | Voice-only alien artifact bidding war | Multi-voice + rapid barge-in | Medium — fun novelty, thin emotional arc | Chaotic to follow in 2 min | Rejected (high audio overlap risk) |
| **5** | **SIGNAL-9: Dead Orbit** *(SELECTED)* | **Real-time orbital rescue thriller where your phone keypad physically unlocks airlocks, switches live radio channels between two AI personas (`en-US` ↔ `en-GB`), and resolves a branching bio-quarantine moral dilemma** | **ALL 7 ConversationRelay primitives** (`text`, `interrupt`, `dtmf`, `language`, `play`, `end`, Outbound Callback API) | **Very High** — 2 distinct endings (`Heroic Rescue` vs `Cold Protocol`), persistent SQLite caller memory, & scheduled solar blackout callbacks | **Immediate hook** — live crisis call + animated spacecraft HUD + raw WebSocket frames visible simultaneously | **WINNER** |

---

## 3. Final Decision: Why **SIGNAL-9: Dead Orbit** Wins Track 2

### Product Vision & Target Audience
- **Problem**: Most voice AI demos are indistinguishable from customer-support bots—monotonous single-voice Q&A where phone keypads are ignored, interruptions break context, and callers never have a reason to redial.
- **Solution**: **SIGNAL-9: Dead Orbit** turns any standard telephone into an emergency orbital ground-control radio linked to **Dr. Mara Vance** (`en-US` Google Chirp3-HD) aboard decaying **Orbital Station 9** and the station's cold mainframe AI **AEGIS-9** (`en-GB` Google Chirp3-HD).
- **Target Audience**: Interactive audio drama players, voice-first gaming enthusiasts, and hackathon judges looking for the definitive technical showcase of Twilio ConversationRelay.

### Unfair Differentiation & Judge Alignment
- **Technological Implementation (20%)**: Exercises every ConversationRelay message frame in a single 60-second call:
  - Token-streamed `text` from **Gemini 3.5 Flash-Lite** (`@google/genai`) preserving `thoughtSignature` across multi-turn function calls
  - Echo-resistant **barge-in** (`interruptSensitivity="low"` + post-DTMF debounce + `AbortController` stream cancellation + LLM context pruning to `utteranceUntilInterrupt`)
  - Physical phone-keypad **`dtmf`** overrides (`4729#`, `*`, `804#`, `660#`, `911#`, `0`)
  - Live mid-call **`language`** voice switching (`en-US-Chirp3-HD-Aoede` ↔ `en-GB-Chirp3-HD-Charon`) including **automatic climax handoff** when `911#` fires while on AEGIS-9
  - 10 custom-synthesized 16-bit PCM WAV spacecraft SFX played inline via **`play`** frames
  - Real **Twilio Outbound API** distress calls + **Scheduled 15-Second Orbital Blackout Callback**
- **Design (20%)**: Dedicated *Orbital Avionics Flight-Deck HUD* synced via SSE, with a live Twilio-driven 24-bar oscilloscope, animated Station 9 structural cutaway SVG, auto-following Engineering Bay (preventing personal phone leaks), and clean 1–3 sentence spoken pacing.
- **Potential Impact & Replayability (20%)**: Genuine branching moral dilemma in Stage 2 (AEGIS-9 Directive 7 over mutated Specimen 9-B in Research Module 9) leads to **Ending A: Heroic Rescue** (`804#` → `911#`) or **Ending B: Cold Protocol** (`660#` pod jettison), each culminating in a personalized Gemini-authored **Black Box Mission Debrief** persisted in SQLite.

---

## 4. Technical Stack & System Architecture

- **Telecom & Voice Layer**: Twilio Programmable Voice + `<ConversationRelay>` TwiML (`Deepgram nova-2-general` STT, `Google Chirp3-HD` dual TTS)
- **Backend Server**: Node.js 22+ ESM + Fastify 5 + `@fastify/websocket` + Server-Sent Events (`/api/events`)
- **AI Orchestration**: Google Gemini 3.5 Flash-Lite (`@google/genai`) with 9 live tools + deterministic zero-key fallback
- **Persistence**: Built-in `node:sqlite` (`missions`, `call_logs`, `rescues` tables keyed by caller E.164 phone number)
- **Procedural Audio**: Zero-dependency PCM WAV synthesizer (`src/audioGenerator.js` generating 10 spacecraft cues)
- **Frontend HUD**: Vanilla HTML/CSS/JS Orbital Avionics terminal (`Space Grotesk` + `IBM Plex Mono`, `#07090D` OLED chassis)
- **Deployment**: Render (`render.yaml`) + GitHub Actions CI & 5-minute keep-warm monitor

---

## 5. Development Roadmap & Optimal 60-Second Judge Flow

### Scope Prioritization
- **MVP Core**: `/twiml`, `/ws/relay`, Gemini tool calling, DTMF 3-stage mission, SQLite persistence, procedural WAV SFX, Browser Simulator, Render cloud deployment.
- **v2.0 Championship Upgrades (Completed)**:
  1. Google Chirp3-HD dual voices + `interruptSensitivity="low"` + Echo Guard debounce
  2. Moral dilemma branching (`804#` Heroic Rescue vs `660#` Cold Protocol) with `jettison-vent.wav`
  3. Automatic AEGIS-9 → Dr. Mara Vance climax handoff on `911#`
  4. Scheduled 15s Orbital Blackout Callback via Twilio Outbound API
  5. Live Twilio-driven 24-bar oscilloscope + Auto-Follow Engineering Bay
  6. Interactive animated Station 9 Cutaway SVG + Post-Call Black Box Mission Debrief

### Optimal Demo Walkthrough (60 Seconds)
1. **0:00–0:12**: Dial `+1 (517) 768-4848` (or click *Call My Phone Now*); HUD switches automatically to *Relay Frames* and oscilloscope pulses live with Mara's distress call.
2. **0:12–0:25**: Interrupt Mara mid-sentence (barge-in pruning visible live) and punch **`4729#`** on the phone keypad → pneumatic airlock WAV plays, Bulkhead Beta opens on cutaway SVG.
3. **0:25–0:42**: Press **`*`** → live voice switches mid-call to British **AEGIS-9 (`en-GB`)** revealing the Directive 7 bio-quarantine dilemma (`804#` vs `660#`). Punch **`804#`** → reactor conduit surges cyan to thrusters.
4. **0:42–0:60**: Punch **`911#`** while still on AEGIS → thruster ignition roars, AEGIS confirms orbit clinically, then **automatically hands back to Mara (`en-US`)** for the emotional rescue + Gemini Black Box Mission Debrief!
