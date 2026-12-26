import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const DB_PATH = path.join(DATA_DIR, 'signal9.db');
const JSON_FALLBACK_PATH = path.join(DATA_DIR, 'signal9-store.json');

let sqliteDb = null;
let fallbackStore = null;

function ensureColumn(db, table, colDef) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
  } catch {
    // Column already exists
  }
}

async function initBackend() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const { DatabaseSync } = await import('node:sqlite');
    sqliteDb = new DatabaseSync(DB_PATH);
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS missions (
        caller_id TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS call_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        call_sid TEXT NOT NULL,
        caller_id TEXT NOT NULL,
        source TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        barge_ins INTEGER DEFAULT 0,
        dtmf_presses INTEGER DEFAULT 0,
        channel_switches INTEGER DEFAULT 0,
        final_stage TEXT
      );
      CREATE TABLE IF NOT EXISTS rescues (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        caller_id TEXT NOT NULL,
        callsign TEXT NOT NULL,
        final_o2 REAL NOT NULL,
        final_altitude REAL NOT NULL,
        barge_ins INTEGER DEFAULT 0,
        dtmf_presses INTEGER DEFAULT 0,
        channel_switches INTEGER DEFAULT 0,
        ending_type TEXT DEFAULT 'HEROIC_RESCUE',
        avg_ttft_ms INTEGER DEFAULT 0,
        epilogue TEXT DEFAULT '',
        rescued_at TEXT NOT NULL
      );
    `);
    ensureColumn(sqliteDb, 'rescues', "ending_type TEXT DEFAULT 'HEROIC_RESCUE'");
    ensureColumn(sqliteDb, 'rescues', 'avg_ttft_ms INTEGER DEFAULT 0');
    ensureColumn(sqliteDb, 'rescues', "epilogue TEXT DEFAULT ''");
    return 'sqlite';
  } catch {
    if (fs.existsSync(JSON_FALLBACK_PATH)) {
      try {
        fallbackStore = JSON.parse(fs.readFileSync(JSON_FALLBACK_PATH, 'utf8'));
      } catch {
        fallbackStore = { missions: {}, call_logs: [], rescues: [] };
      }
    } else {
      fallbackStore = { missions: {}, call_logs: [], rescues: [] };
    }
    return 'json';
  }
}

export const dbReady = initBackend();

function persistFallback() {
  if (fallbackStore) {
    fs.writeFileSync(JSON_FALLBACK_PATH, JSON.stringify(fallbackStore, null, 2));
  }
}

export function loadMissionState(callerId) {
  if (sqliteDb) {
    const row = sqliteDb
      .prepare('SELECT state_json FROM missions WHERE caller_id = ?')
      .get(callerId);
    return row ? JSON.parse(row.state_json) : null;
  }
  return fallbackStore?.missions?.[callerId]
    ? structuredClone(fallbackStore.missions[callerId])
    : null;
}

export function saveMissionState(callerId, state) {
  const now = new Date().toISOString();
  state.updatedAt = now;
  if (sqliteDb) {
    sqliteDb
      .prepare(
        `INSERT INTO missions (caller_id, state_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(caller_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
      )
      .run(callerId, JSON.stringify(state), now);
    return;
  }
  if (fallbackStore) {
    fallbackStore.missions[callerId] = structuredClone(state);
    persistFallback();
  }
}

export function deleteMissionState(callerId) {
  if (sqliteDb) {
    sqliteDb.prepare('DELETE FROM missions WHERE caller_id = ?').run(callerId);
    return;
  }
  if (fallbackStore) {
    delete fallbackStore.missions[callerId];
    persistFallback();
  }
}

export function listRecentMissions(limit = 15) {
  if (sqliteDb) {
    const rows = sqliteDb
      .prepare('SELECT caller_id, state_json, updated_at FROM missions ORDER BY updated_at DESC LIMIT ?')
      .all(limit);
    return rows.map((r) => ({
      callerId: r.caller_id,
      updatedAt: r.updated_at,
      state: JSON.parse(r.state_json),
    }));
  }
  if (!fallbackStore) return [];
  return Object.entries(fallbackStore.missions)
    .map(([callerId, state]) => ({ callerId, updatedAt: state.updatedAt || '', state }))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, limit);
}

export function recordCallStart({ callSid, callerId, source }) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    const res = sqliteDb
      .prepare('INSERT INTO call_logs (call_sid, caller_id, source, started_at) VALUES (?, ?, ?, ?)')
      .run(callSid, callerId, source, now);
    return Number(res.lastInsertRowid);
  }
  if (fallbackStore) {
    const id = fallbackStore.call_logs.length + 1;
    fallbackStore.call_logs.push({
      id,
      call_sid: callSid,
      caller_id: callerId,
      source,
      started_at: now,
      ended_at: null,
      barge_ins: 0,
      dtmf_presses: 0,
      channel_switches: 0,
      final_stage: null,
    });
    persistFallback();
    return id;
  }
  return 0;
}

export function recordCallEnd(logId, { bargeIns, dtmfPresses, channelSwitches, finalStage }) {
  const now = new Date().toISOString();
  if (sqliteDb && logId) {
    sqliteDb
      .prepare(
        `UPDATE call_logs
         SET ended_at = ?, barge_ins = ?, dtmf_presses = ?, channel_switches = ?, final_stage = ?
         WHERE id = ?`
      )
      .run(now, bargeIns, dtmfPresses, channelSwitches, finalStage, logId);
    return;
  }
  if (fallbackStore && logId) {
    const item = fallbackStore.call_logs.find((c) => c.id === logId);
    if (item) {
      item.ended_at = now;
      item.barge_ins = bargeIns;
      item.dtmf_presses = dtmfPresses;
      item.channel_switches = channelSwitches;
      item.final_stage = finalStage;
      persistFallback();
    }
  }
}

export function getRecentCallLogs(limit = 20) {
  if (sqliteDb) {
    return sqliteDb
      .prepare('SELECT * FROM call_logs ORDER BY id DESC LIMIT ?')
      .all(limit);
  }
  return fallbackStore ? [...fallbackStore.call_logs].reverse().slice(0, limit) : [];
}

export function recordRescue({
  callerId,
  callsign,
  finalO2,
  finalAltitude,
  bargeIns,
  dtmfPresses,
  channelSwitches,
  endingType = 'HEROIC_RESCUE',
  avgTtftMs = 0,
  epilogue = '',
}) {
  const now = new Date().toISOString();
  const safeCallsign = String(callsign || 'GROUND-CTRL').slice(0, 32);
  const safeEnding = String(endingType || 'HEROIC_RESCUE').slice(0, 32);
  const safeEpilogue = String(epilogue || '').slice(0, 500);
  if (sqliteDb) {
    sqliteDb
      .prepare(
        `INSERT INTO rescues (caller_id, callsign, final_o2, final_altitude, barge_ins, dtmf_presses, channel_switches, ending_type, avg_ttft_ms, epilogue, rescued_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        callerId,
        safeCallsign,
        Number(finalO2 || 88.5),
        Number(finalAltitude || 402.8),
        Number(bargeIns || 0),
        Number(dtmfPresses || 0),
        Number(channelSwitches || 0),
        safeEnding,
        Number(avgTtftMs || 0),
        safeEpilogue,
        now
      );
    return;
  }
  if (fallbackStore) {
    fallbackStore.rescues = fallbackStore.rescues || [];
    fallbackStore.rescues.push({
      id: fallbackStore.rescues.length + 1,
      caller_id: callerId,
      callsign: safeCallsign,
      final_o2: Number(finalO2 || 88.5),
      final_altitude: Number(finalAltitude || 402.8),
      barge_ins: Number(bargeIns || 0),
      dtmf_presses: Number(dtmfPresses || 0),
      channel_switches: Number(channelSwitches || 0),
      ending_type: safeEnding,
      avg_ttft_ms: Number(avgTtftMs || 0),
      epilogue: safeEpilogue,
      rescued_at: now,
    });
    persistFallback();
  }
}

export function getRecentRescues(limit = 15) {
  if (sqliteDb) {
    return sqliteDb
      .prepare('SELECT * FROM rescues ORDER BY id DESC LIMIT ?')
      .all(limit);
  }
  return fallbackStore?.rescues ? [...fallbackStore.rescues].reverse().slice(0, limit) : [];
}
