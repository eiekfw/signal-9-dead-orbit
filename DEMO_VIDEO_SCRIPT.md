# SIGNAL-9: Dead Orbit — YouTube Demo Video Script (< 2:35)

> **Official Devpost Golden Rules Applied**:
> - Show a **live working phone call in the first 10–15 seconds**.
> - Strictly **under 3 minutes** (target: **2:25 – 2:35**).
> - Zero setup screens, zero dead air, zero copyrighted music.
> - Split-screen layout: **Left = Real Smartphone on Speakerphone + Keypad**, **Right = Live Orbital Mission Control HUD (with ConversationRelay JSON Frame Inspector visible!)**.

---

## Scene-by-Scene Shot List & Narration

### [0:00 – 0:15] COLD OPEN — LIVE PHONE CALL IMMEDIATELY! (No logo splash!)
- **Visual**: Split-screen already live. Smartphone rings/connects to our Twilio hotline (or receives outbound distress call from Station 9). Right side shows `LINK: LIVE (TWILIO)` lighting up green + Orbital Radar pulsing red at `24.0% O₂`.
- **Live Call Audio (Dr. Mara Vance via Twilio ConversationRelay `en-US`)**:
  > *"Static cleared—finally, a live ground link! This is Doctor Mara Vance on Orbital Station 9! Oxygen is at 24 percent and Bulkhead Beta is locked out! Stay on the line—"*
- **Caller (You, interrupting Mara MID-SENTENCE!)**:
  > *"Mara! Hold on—this is Eason! Send me the schematic right now!"*
- **On-Screen Callout (subtle lower-third)**: `⚡ Real Twilio ConversationRelay Barge-In (interrupt frame + LLM context pruned)`
- **Live Call Audio (Mara reacts instantaneously without repeating herself)**:
  > *"Eason! Thank god you're there. I just beamed the schematic to your console—punch 4-7-2-9 pound on your keypad!"*

### [0:15 – 0:45] PHYSICAL PHONE KEYPAD (DTMF) + PROCEDURAL AUDIO SFX
- **Visual**: Close-up zoom on your thumb pressing **`4 - 7 - 2 - 9 - #`** on the real smartphone dialpad. Simultaneously on the right HUD:
  - `INBOUND dtmf` frames flash in the ConversationRelay Inspector.
  - `OUTBOUND play` fires `/audio/airlock-unlock.wav`.
  - **Pneumatic airlock bolt + hiss plays directly through the phone speaker!**
  - Bulkhead Beta flips from red `LOCKED_FAULT` → green `OPEN`, O₂ jumps up!
- **Live Call Audio (Mara)**:
  > *"Yes! Bulkhead Beta just hissed open! Wait—AEGIS-9 just locked the auxiliary reactor under Directive 7. Press star on your keypad to talk straight to AEGIS!"*

### [0:45 – 1:18] LIVE MID-CALL VOICE SWITCHING (MARA ↔ AEGIS-9) & FINAL THRUSTER BURN
- **Visual**: Press **`*`** on the real phone dialpad.
  - Right HUD shows `OUTBOUND language` (`{"type":"language","ttsLanguage":"en-GB","transcriptionLanguage":"en-US"}`) + `OUTBOUND play` (`aegis-chime.wav`).
  - Channel pill turns amber: `CH-2: AEGIS-9 MAINFRAME (en-GB)`.
- **Live Call Audio (AEGIS-9 cold British male voice via Google Journey `en-GB`)**:
  > *"AEGIS-9 mainframe online. State your Directive 7 authorization code or press 8-0-4 pound."*
- **Visual**: Press **`8 - 0 - 4`** → reactor surge WAV plays → thrusters armed! Immediately press **`9 - 1 - 1`** → thruster ignition roar plays through the phone speaker!
  - HUD radar climbs smoothly to **`402.8 KM`**, O₂ shoots to **`88.5%`**, green **MISSION ACCOMPLISHED** banner appears!
- **Live Call Audio (AEGIS-9 / Mara celebration)**:
  > *"Stabilizers firing! Eason, we are climbing back to safe orbit—402 kilometers and holding! You actually saved Station 9!"*

### [1:18 – 1:35] CALLER MEMORY ("MAKE A VOICE AGENT PEOPLE WANT TO CALL BACK")
- **Visual**: Hang up the phone, wait 2 seconds, redial the exact same Twilio number (or show returning-caller clip).
- **Live Call Audio (Mara greets you by name & remembers the rescue!)**:
  > *"Eason, you actually called back! Station 9 is holding steady at 402 kilometers thanks to you..."*
- **Narrator VO (crisp, confident)**:
  > *"Because SIGNAL-9 persists mission state per caller phone number in SQLite, every hang-up and callback continues your exact crisis."*

### [1:35 – 2:10] ARCHITECTURE & HOW TWILIO POWERS IT
- **Visual**: Show [docs/architecture.svg](./docs/architecture.svg) full-screen for 10 seconds, then quick 5-second pans of:
  1. `JUDGE GUIDE & TWIML` modal showing the live `<ConversationRelay>` XML with dual `<Language>` tags.
  2. ConversationRelay Frame Inspector showing real `setup`, `prompt`, `interrupt`, `dtmf`, `text`, `play`, and `language` frames.
- **Narrator VO**:
  > *"Under the hood, SIGNAL-9 runs on Twilio ConversationRelay over a single Fastify WebSocket paired with Google Gemini 3.5 Flash-Lite streaming and function calling. Every time you interrupt Mara, an AbortController cancels the Gemini stream and prunes unspoken tokens using ConversationRelay's `utteranceUntilInterrupt`. Real phone keypad digits drive our orbital physics state machine, trigger original procedurally synthesized WAV sound effects via `play` frames, and switch voices mid-call via `language` frames without ever dropping the line."*

### [2:10 – 2:30] CALL TO ACTION FOR JUDGES
- **Visual**: Highlight the **Judge Real Phone Trigger** card (`CALL MY PHONE NOW`) + live Twilio hotline number + MIT open-source GitHub repo URL.
- **Narrator VO**:
  > *"Judges—dial our live Twilio hotline right now, or enter your phone number on our Mission Console to receive an immediate distress call from Station 9. Can you save Dr. Mara Vance before oxygen runs out? Full MIT open-source code is linked below. Thanks for watching!"*

---

## Pre-Recording Checklist
- [ ] Record at 1080p 60fps (OBS Studio) with real smartphone on speakerphone near mic so PSTN voice + DTMF tones + WAV SFX come through crystal clear.
- [ ] Reset mission (`POST /api/missions/<your-phone>/reset`) right before recording Take 1 so O₂ starts cleanly at `24.0%`.
- [ ] Upload to YouTube as **Public** (or Unlisted if preferred—note rules say **publicly visible on YouTube**, so use **Public**!).
- [ ] Verify total runtime is strictly **< 3:00**.
