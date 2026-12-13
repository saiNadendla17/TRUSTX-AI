import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AuthUser,
  AvConsistencyResult,
  CaseStatus,
  DashboardSummary,
  DetectionCase,
  FamilyMember,
  ModalityResult,
  ModuleType,
  RiskCategory,
  SecurityAlert,
  SignalTelemetry,
  UserRole,
} from '../src/types/trustx.ts';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveDbPath(): string {
  if (process.env.TRUSTX_DB_PATH && process.env.TRUSTX_DB_PATH.trim()) {
    return path.resolve(process.env.TRUSTX_DB_PATH.trim());
  }
  const projectDbPath = path.resolve(PROJECT_ROOT, 'trustx.db');
  try {
    fs.accessSync(PROJECT_ROOT, fs.constants.W_OK);
    return projectDbPath;
  } catch {
    return path.join(os.tmpdir(), 'trustx.db');
  }
}

const DB_PATH = resolveDbPath();
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('family_user', 'bank_analyst', 'bank_admin')),
      organization TEXT NOT NULL,
      phone_verified_number TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS family_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      relationship TEXT NOT NULL,
      trusted_phone TEXT NOT NULL,
      verification_codeword TEXT NOT NULL,
      avatar_url TEXT,
      voice_profile_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS detection_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      module_type TEXT NOT NULL CHECK (module_type IN ('family', 'bank')),
      case_code TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      subject_role TEXT NOT NULL,
      subject_avatar_url TEXT,
      channel_source TEXT NOT NULL,
      media_type TEXT NOT NULL CHECK (media_type IN ('audio', 'video', 'audiovisual', 'live_stream')),
      is_demo_reference INTEGER NOT NULL DEFAULT 0,
      analysis_engine TEXT NOT NULL,
      overall_risk_score INTEGER NOT NULL,
      risk_category TEXT NOT NULL CHECK (risk_category IN ('Low', 'Medium', 'High')),
      voice_score INTEGER NOT NULL,
      voice_prediction TEXT NOT NULL,
      voice_confidence INTEGER NOT NULL,
      voice_indicators_json TEXT NOT NULL DEFAULT '[]',
      video_score INTEGER,
      video_prediction TEXT,
      video_confidence INTEGER,
      video_indicators_json TEXT,
      av_sync_score INTEGER NOT NULL,
      av_sync_status TEXT NOT NULL,
      av_sync_indicators_json TEXT NOT NULL DEFAULT '[]',
      explanation_summary TEXT NOT NULL,
      recommended_actions_json TEXT NOT NULL DEFAULT '[]',
      signal_telemetry_json TEXT,
      case_status TEXT NOT NULL DEFAULT 'Pending' CHECK (case_status IN ('Pending', 'Under Review', 'Resolved')),
      analyst_notes TEXT NOT NULL DEFAULT '',
      consent_recorded INTEGER NOT NULL DEFAULT 1,
      store_media_flag INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      case_id INTEGER NOT NULL REFERENCES detection_cases(id) ON DELETE CASCADE,
      module_type TEXT NOT NULL CHECK (module_type IN ('family', 'bank')),
      severity TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      acknowledged INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData();
  ensurePrimaryOperatorAccount();
}

export function getOrCreateSigningSecret(): string {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  const existing = db
    .prepare('SELECT value FROM system_config WHERE key = ?')
    .get('session_secret') as { value: string } | undefined;
  if (existing && existing.value.length >= 32) {
    return existing.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT OR REPLACE INTO system_config (key, value) VALUES (?, ?)').run('session_secret', generated);
  return generated;
}

function ensurePrimaryOperatorAccount() {
  const targetEmail = 'nadendlasai@gmail.com';
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(targetEmail) as
    | { id: number }
    | undefined;

  let userId: number;
  if (!existing) {
    const info = db
      .prepare(
        `INSERT INTO users (email, name, password_hash, role, organization, phone_verified_number)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        targetEmail,
        'Nadendla Sai',
        hashPassword('nadendla'),
        'bank_admin',
        'TRUSTX AI Administration',
        '+1 (555) 318-7741'
      );
    userId = Number(info.lastInsertRowid);
  } else {
    userId = existing.id;
  }

  const seededFlag = db
    .prepare('SELECT value FROM system_config WHERE key = ?')
    .get('primary_family_circle_seeded_v2') as { value: string } | undefined;

  if (!seededFlag) {
    const existingNames = new Set(
      (
        db.prepare('SELECT name FROM family_members WHERE user_id = ?').all(userId) as Array<{ name: string }>
      ).map((r) => r.name)
    );

    const insertMember = db.prepare(
      `INSERT INTO family_members (user_id, name, relationship, trusted_phone, verification_codeword, avatar_url, voice_profile_note)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    if (!existingNames.has('Robert Chen')) {
      insertMember.run(
        userId,
        'Robert Chen',
        'Father',
        '+1 (555) 318-7741',
        'Cedar-Harbor-49',
        '/src/assets/images/family_father_portrait_1797139302094.jpg',
        'Calm mid-baritone cadence; always confirms urgent financial requests via private codeword.'
      );
    }

    if (!existingNames.has('Grace Chen')) {
      insertMember.run(
        userId,
        'Grace Chen',
        'Mother',
        '+1 (555) 318-7742',
        'Bluebell-Tea-18',
        null,
        'Verifies all medical or travel emergencies through pre-agreed callback.'
      );
    }

    db.prepare('INSERT OR REPLACE INTO system_config (key, value) VALUES (?, ?)').run(
      'primary_family_circle_seeded_v2',
      '1'
    );
  }
}

function seedInitialData() {
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount > 0) return;

  const insertUser = db.prepare(
    `INSERT INTO users (email, name, password_hash, role, organization, phone_verified_number)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const famRes = insertUser.run(
    'maya.chen@familymail.org',
    'Maya Chen',
    hashPassword('TrustxFamily2026!'),
    'family_user',
    'Chen Family Circle',
    '+1 (555) 204-8812'
  );
  const bankRes = insertUser.run(
    'elena.vance@meridianbank.com',
    'Elena Vance',
    hashPassword('TrustxBank2026!'),
    'bank_analyst',
    'Meridian Commercial Bank — Fraud SOC',
    '+1 (555) 890-4400'
  );

  const familyUserId = Number(famRes.lastInsertRowid);
  const bankUserId = Number(bankRes.lastInsertRowid);

  // Seed trusted family circle members
  const insertMember = db.prepare(
    `INSERT INTO family_members (user_id, name, relationship, trusted_phone, verification_codeword, avatar_url, voice_profile_note)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  insertMember.run(
    familyUserId,
    'Robert Chen',
    'Father',
    '+1 (555) 318-7741',
    'Cedar-Harbor-49',
    '/src/assets/images/family_father_portrait_1797139302094.jpg',
    'Calm mid-baritone cadence; slight Chicago inflection; always uses family codeword for urgent requests.'
  );
  insertMember.run(
    familyUserId,
    'Grace Chen',
    'Mother',
    '+1 (555) 318-7742',
    'Bluebell-Tea-18',
    null,
    'Verifies all medical or travel emergencies through pre-agreed callback.'
  );

  const insertCase = db.prepare(
    `INSERT INTO detection_cases (
      user_id, module_type, case_code, title, subject_name, subject_role, subject_avatar_url,
      channel_source, media_type, is_demo_reference, analysis_engine,
      overall_risk_score, risk_category,
      voice_score, voice_prediction, voice_confidence, voice_indicators_json,
      video_score, video_prediction, video_confidence, video_indicators_json,
      av_sync_score, av_sync_status, av_sync_indicators_json,
      explanation_summary, recommended_actions_json, signal_telemetry_json,
      case_status, analyst_notes, consent_recorded, store_media_flag
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const insertAlert = db.prepare(
    `INSERT INTO alerts (user_id, case_id, module_type, severity, title, message, acknowledged)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  // Reference Case 1: Family Father Emergency Impersonation
  const famCase1 = insertCase.run(
    familyUserId,
    'family',
    'TX-FAM-2026-0104',
    'Urgent Travel Bailout Video Call — Father Impersonation',
    'Robert Chen',
    'Father (Family Circle)',
    '/src/assets/images/family_father_portrait_1797139302094.jpg',
    'Sample Reference Case (Authorized In-App Playback)',
    'audiovisual',
    1,
    'Sample Reference Scenario (Pre-seeded Baseline)',
    86,
    'High',
    89,
    'High Likelihood Synthetic / Cloned Voice',
    92,
    JSON.stringify([
      'High-frequency neural vocoder smoothing detected above 6.4 kHz.',
      'Uniform pitch contour with missing natural micro-tremor during urgent speech.',
      'Abrupt noise-floor drop between clauses consistent with stitched TTS synthesis.',
    ]),
    81,
    'High Likelihood Deepfake / Face Swap',
    88,
    JSON.stringify([
      'Jawline and ear-edge blending halo visible under lateral head rotation.',
      'Specular reflection mismatch between facial skin and indoor room lighting.',
      'Reduced blink cadence (1.8 blinks/min) during continuous spoken plea.',
    ]),
    84,
    'Desynchronized / Lip-Sync Mismatch',
    JSON.stringify([
      '140ms phoneme-to-viseme lag on bilabial plosives (/p/, /b/, /m/).',
      'Lower-face motion blur does not match static background compression grid.',
    ]),
    'This reference scenario demonstrates an emergency impersonation attack claiming to be Robert Chen requesting an immediate $4,800 transfer. Multi-modal telemetry flags neural voice cloning and face-swap boundary artifacts paired with lip-sync drift.',
    JSON.stringify([
      'Hang up immediately and call Robert Chen at his saved trusted number +1 (555) 318-7741.',
      'Do NOT send wire transfers, Zelle payments, or gift cards.',
      'Request the private family codeword ("Cedar-Harbor-49") during your verified callback.',
    ]),
    JSON.stringify({
      durationSec: 18.4,
      sampleRateHz: 16000,
      channels: 1,
      hasAudio: true,
      hasVideo: true,
      videoResolution: '1280x720',
      videoFps: 30,
      extractedFrameCount: 6,
      rmsDb: -16.2,
      peakAmplitude: 0.78,
      crestFactor: 5.1,
      zeroCrossingRate: 0.084,
      zcrVariance: 0.00041,
      silenceRatio: 0.14,
      spectralCentroidProxyHz: 1344,
      energyEnvelope: [22, 48, 65, 70, 31, 14, 62, 74, 68, 59, 25, 18, 72, 80, 66, 44, 21, 58, 73, 64, 52, 29, 41, 19],
    }),
    'Pending',
    'Pre-seeded reference demonstration scenario illustrating the Family Protection workflow.',
    1,
    0
  );

  insertAlert.run(
    familyUserId,
    Number(famCase1.lastInsertRowid),
    'family',
    'High',
    'High-Risk Impersonation Flagged: Robert Chen (Sample)',
    'Score 86/100 — Possible voice clone and lip-sync drift detected on urgent money request. Verify via +1 (555) 318-7741.',
    0
  );

  // Reference Case 2: Family Verified Routine Call
  insertCase.run(
    familyUserId,
    'family',
    'TX-FAM-2026-0098',
    'Weekend Check-In Audio Verification — Grace Chen',
    'Grace Chen',
    'Mother (Family Circle)',
    null,
    'Sample Reference Case (Authorized Audio)',
    'audio',
    1,
    'Sample Reference Scenario (Pre-seeded Baseline)',
    14,
    'Low',
    14,
    'Authentic Human Speech',
    94,
    JSON.stringify([
      'Natural respiratory pauses and organic room reverberation continuity.',
      'Consistent glottal harmonic structure across full 16kHz bandwidth.',
    ]),
    null,
    null,
    null,
    null,
    0,
    'Audio-Only (N/A)',
    JSON.stringify(['Audio-only check; visual lip-sync check not applicable.']),
    'Reference baseline showing authentic human speech characteristics with natural breath cadence and consistent ambient acoustic noise floor.',
    JSON.stringify([
      'No deepfake indicators detected. Standard awareness still advised for financial requests.',
    ]),
    JSON.stringify({
      durationSec: 12.0,
      sampleRateHz: 16000,
      channels: 1,
      hasAudio: true,
      hasVideo: false,
      extractedFrameCount: 0,
      rmsDb: -19.5,
      peakAmplitude: 0.64,
      crestFactor: 6.0,
      zeroCrossingRate: 0.068,
      zcrVariance: 0.00125,
      silenceRatio: 0.22,
      spectralCentroidProxyHz: 1088,
      energyEnvelope: [18, 35, 52, 44, 15, 28, 60, 54, 38, 12, 41, 58, 62, 49, 20, 14, 46, 55, 42, 30, 19, 38, 45, 24],
    }),
    'Resolved',
    'Baseline authentic audio reference.',
    1,
    0
  );

  // Reference Case 3: Bank Executive CFO Wire Fraud Impersonation
  const bankCase1 = insertCase.run(
    bankUserId,
    'bank',
    'TX-BNK-2026-4419',
    'Executive Wire Authorization Request — $285,000 Urgent Transfer',
    'Arthur Sterling',
    'Chief Financial Officer (Impersonated)',
    '/src/assets/images/bank_executive_portrait_1797139300593.jpg',
    'Sample Reference Case (Executive VoIP + Video Bridge)',
    'audiovisual',
    1,
    'Sample Reference Scenario (Pre-seeded Baseline)',
    91,
    'High',
    93,
    'High Likelihood Synthetic / Cloned Voice',
    95,
    JSON.stringify([
      'Zero-crossing variance is unnaturally flat (0.00031), characteristic of neural voice conversion.',
      'Missing sub-glottal formants and clipped high-frequency fricative energy.',
      'Background acoustic floor shifts abruptly on unvoiced segments.',
    ]),
    88,
    'High Likelihood Deepfake / Face Swap',
    90,
    JSON.stringify([
      'Temporal texture jitter around glasses bridge and nasolabial fold across frames.',
      'Color temperature mismatch between foreground face mask and office backdrop.',
      'Rigid upper-eyelid pose under rapid head tilt.',
    ]),
    90,
    'Desynchronized / Lip-Sync Mismatch',
    JSON.stringify([
      'Sustained 165ms audio-lead offset between vocal plosives and lip closure.',
      'Micro-expression valence diverges from urgent vocal prosody.',
    ]),
    'Reference executive BEC / deepfake incident: an impersonator posing as CFO Arthur Sterling initiated an authorized video bridge requesting an urgent $285,000 vendor wire bypass. Acoustic and facial boundary telemetry indicate real-time voice cloning paired with face-swap overlay.',
    JSON.stringify([
      'Place immediate hold on $285,000 wire order #WR-88421.',
      'Contact Arthur Sterling via verified internal corporate extension (Ext. 4010) and hardware-token challenge.',
      'Escalate incident package to Financial Crime & Cyber Threat Intelligence.',
    ]),
    JSON.stringify({
      durationSec: 24.6,
      sampleRateHz: 16000,
      channels: 1,
      hasAudio: true,
      hasVideo: true,
      videoResolution: '1920x1080',
      videoFps: 30,
      extractedFrameCount: 6,
      rmsDb: -14.8,
      peakAmplitude: 0.86,
      crestFactor: 4.7,
      zeroCrossingRate: 0.092,
      zcrVariance: 0.00031,
      silenceRatio: 0.11,
      spectralCentroidProxyHz: 1472,
      energyEnvelope: [32, 64, 78, 82, 74, 29, 76, 84, 79, 68, 42, 71, 86, 80, 72, 35, 67, 81, 77, 63, 49, 70, 74, 38],
    }),
    'Under Review',
    'Wire held in Treasury Ops queue pending out-of-band hardware token verification with CFO.',
    1,
    0
  );

  insertAlert.run(
    bankUserId,
    Number(bankCase1.lastInsertRowid),
    'bank',
    'High',
    'Executive Wire Deepfake Alert: Arthur Sterling ($285k)',
    'Score 91/100 — Severe voice cloning and face-swap anomalies detected on wire authorization call.',
    0
  );

  // Reference Case 4: Medium-Risk Corporate Treasury Verification
  const bankCase2 = insertCase.run(
    bankUserId,
    'bank',
    'TX-BNK-2026-4412',
    'Corporate Account Beneficiary Change — Meridian Logistics LLC',
    'David Morales',
    'Commercial Client Signatory',
    null,
    'Sample Reference Case (Client Verification Audio)',
    'audio',
    1,
    'Sample Reference Scenario (Pre-seeded Baseline)',
    54,
    'Medium',
    54,
    'Suspicious / Possible Synthetic Voice',
    76,
    JSON.stringify([
      'Codec-compressed bandpass artifacting between 3.8 kHz and 5.2 kHz.',
      'Slightly compressed dynamic crest factor (4.2) warrants secondary verification.',
    ]),
    null,
    null,
    null,
    null,
    0,
    'Audio-Only (N/A)',
    JSON.stringify(['No video stream provided; visual consistency check unavailable.']),
    'Moderate acoustic anomalies observed during beneficiary change request. Could stem from heavy VoIP compression or partial speech synthesis; step-up verification advised.',
    JSON.stringify([
      'Perform step-up callback to registered corporate signatory phone on file.',
      'Require dual-authorization form before updating ACH beneficiary routing.',
    ]),
    JSON.stringify({
      durationSec: 15.2,
      sampleRateHz: 16000,
      channels: 1,
      hasAudio: true,
      hasVideo: false,
      extractedFrameCount: 0,
      rmsDb: -21.0,
      peakAmplitude: 0.52,
      crestFactor: 4.2,
      zeroCrossingRate: 0.075,
      zcrVariance: 0.00072,
      silenceRatio: 0.18,
      spectralCentroidProxyHz: 1200,
      energyEnvelope: [20, 42, 55, 48, 30, 18, 49, 58, 52, 34, 21, 47, 61, 53, 39, 24, 44, 57, 46, 29, 18, 36, 48, 22],
    }),
    'Pending',
    'Queued for commercial banking callback verification.',
    1,
    0
  );

  insertAlert.run(
    bankUserId,
    Number(bankCase2.lastInsertRowid),
    'bank',
    'Medium',
    'Step-Up Verification Required: Meridian Logistics LLC',
    'Score 54/100 — Moderate acoustic anomalies detected on ACH beneficiary change call.',
    0
  );

  // Reference Case 5: Low-Risk Resolved Bank Case
  insertCase.run(
    bankUserId,
    'bank',
    'TX-BNK-2026-4405',
    'Private Wealth Custody Confirmation — Priya Nair',
    'Priya Nair',
    'Private Banking Client',
    null,
    'Sample Reference Case (Authorized In-App Video)',
    'audiovisual',
    1,
    'Sample Reference Scenario (Pre-seeded Baseline)',
    18,
    'Low',
    16,
    'Authentic Human Speech',
    93,
    JSON.stringify([
      'Organic pitch micro-modulations and natural inhalation transients.',
    ]),
    19,
    'Authentic Visual Stream',
    91,
    JSON.stringify([
      'Consistent ambient illumination across facial planes and background.',
      'Natural eye saccades and micro-expressions matching spoken emphasis.',
    ]),
    15,
    'Synchronized',
    JSON.stringify([
      'Lip articulation tightly aligned with vocal acoustic bursts.',
    ]),
    'Routine high-value custody confirmation cleared with authentic multi-modal biometric consistency.',
    JSON.stringify([
      'Approved under standard KYC/voice-verification log.',
    ]),
    JSON.stringify({
      durationSec: 14.0,
      sampleRateHz: 16000,
      channels: 1,
      hasAudio: true,
      hasVideo: true,
      videoResolution: '1280x720',
      videoFps: 30,
      extractedFrameCount: 6,
      rmsDb: -18.4,
      peakAmplitude: 0.69,
      crestFactor: 5.8,
      zeroCrossingRate: 0.064,
      zcrVariance: 0.00142,
      silenceRatio: 0.24,
      spectralCentroidProxyHz: 1024,
      energyEnvelope: [15, 39, 54, 48, 21, 14, 52, 63, 47, 29, 17, 45, 59, 51, 33, 18, 49, 57, 43, 25, 16, 40, 44, 19],
    }),
    'Resolved',
    'Verified via synchronized video + hardware MFA.',
    1,
    0
  );
}

export function mapUserRow(row: Record<string, unknown>): AuthUser {
  return {
    id: Number(row.id),
    email: String(row.email),
    name: String(row.name),
    role: row.role as UserRole,
    organization: String(row.organization),
    phoneVerifiedNumber: row.phone_verified_number ? String(row.phone_verified_number) : null,
    createdAt: String(row.created_at),
  };
}

export function mapMemberRow(row: Record<string, unknown>): FamilyMember {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    name: String(row.name),
    relationship: String(row.relationship),
    trustedPhone: String(row.trusted_phone),
    verificationCodeword: String(row.verification_codeword),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    voiceProfileNote: String(row.voice_profile_note ?? ''),
    createdAt: String(row.created_at),
  };
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function mapCaseRow(row: Record<string, unknown>): DetectionCase {
  const voiceResult: ModalityResult = {
    score: Number(row.voice_score ?? 0),
    prediction: String(row.voice_prediction ?? 'Unknown'),
    confidence: Number(row.voice_confidence ?? 0),
    indicators: safeParseJson<string[]>(row.voice_indicators_json, []),
  };

  const hasVideo = row.video_score !== null && row.video_score !== undefined;
  const videoResult: ModalityResult | null = hasVideo
    ? {
        score: Number(row.video_score),
        prediction: String(row.video_prediction ?? 'Unknown'),
        confidence: Number(row.video_confidence ?? 0),
        indicators: safeParseJson<string[]>(row.video_indicators_json, []),
      }
    : null;

  const avConsistency: AvConsistencyResult = {
    score: Number(row.av_sync_score ?? 0),
    syncStatus: String(row.av_sync_status ?? 'Audio-Only (N/A)') as AvConsistencyResult['syncStatus'],
    indicators: safeParseJson<string[]>(row.av_sync_indicators_json, []),
  };

  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    moduleType: row.module_type as ModuleType,
    caseCode: String(row.case_code),
    title: String(row.title),
    subjectName: String(row.subject_name),
    subjectRole: String(row.subject_role),
    subjectAvatarUrl: row.subject_avatar_url ? String(row.subject_avatar_url) : null,
    channelSource: String(row.channel_source),
    mediaType: row.media_type as DetectionCase['mediaType'],
    isDemoReference: Boolean(row.is_demo_reference),
    analysisEngine: String(row.analysis_engine),
    overallRiskScore: Number(row.overall_risk_score),
    riskCategory: row.risk_category as RiskCategory,
    voiceResult,
    videoResult,
    avConsistency,
    explanationSummary: String(row.explanation_summary),
    recommendedActions: safeParseJson<string[]>(row.recommended_actions_json, []),
    signalTelemetry: safeParseJson<SignalTelemetry | null>(row.signal_telemetry_json, null),
    caseStatus: row.case_status as CaseStatus,
    analystNotes: String(row.analyst_notes ?? ''),
    consentRecorded: Boolean(row.consent_recorded),
    storeMediaFlag: Boolean(row.store_media_flag),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapAlertRow(row: Record<string, unknown>): SecurityAlert {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    caseId: Number(row.case_id),
    caseCode: row.case_code ? String(row.case_code) : undefined,
    moduleType: row.module_type as ModuleType,
    severity: row.severity as RiskCategory,
    title: String(row.title),
    message: String(row.message),
    acknowledged: Boolean(row.acknowledged),
    createdAt: String(row.created_at),
  };
}

export function getSummaryForModule(
  moduleType: ModuleType,
  userId?: number,
  userRole?: UserRole
): DashboardSummary {
  const isFamilyScoped = moduleType === 'family' && userId;
  const whereClause = isFamilyScoped
    ? userRole === 'bank_admin'
      ? 'WHERE module_type = ? AND (user_id = ? OR is_demo_reference = 1)'
      : 'WHERE module_type = ? AND user_id = ?'
    : 'WHERE module_type = ?';
  const params = isFamilyScoped ? [moduleType, userId] : [moduleType];

  const row = db
    .prepare(
      `SELECT
        COUNT(*) as totalCases,
        SUM(CASE WHEN risk_category = 'High' THEN 1 ELSE 0 END) as highRiskCases,
        SUM(CASE WHEN risk_category = 'Medium' THEN 1 ELSE 0 END) as mediumRiskCases,
        SUM(CASE WHEN risk_category = 'Low' THEN 1 ELSE 0 END) as lowRiskCases,
        SUM(CASE WHEN case_status = 'Pending' THEN 1 ELSE 0 END) as pendingCases,
        SUM(CASE WHEN case_status = 'Under Review' THEN 1 ELSE 0 END) as underReviewCases,
        SUM(CASE WHEN case_status = 'Resolved' THEN 1 ELSE 0 END) as resolvedCases,
        ROUND(COALESCE(AVG(overall_risk_score), 0)) as averageRiskScore
      FROM detection_cases ${whereClause}`
    )
    .get(...params) as Record<string, number | null>;

  const alertWhere = isFamilyScoped
    ? userRole === 'bank_admin'
      ? 'WHERE module_type = ? AND acknowledged = 0'
      : 'WHERE module_type = ? AND user_id = ? AND acknowledged = 0'
    : 'WHERE module_type = ? AND acknowledged = 0';
  const alertParams =
    isFamilyScoped && userRole !== 'bank_admin' ? [moduleType, userId] : [moduleType];
  const alertRow = db.prepare(`SELECT COUNT(*) as cnt FROM alerts ${alertWhere}`).get(...alertParams) as { cnt: number };

  return {
    totalCases: Number(row?.totalCases ?? 0),
    highRiskCases: Number(row?.highRiskCases ?? 0),
    mediumRiskCases: Number(row?.mediumRiskCases ?? 0),
    lowRiskCases: Number(row?.lowRiskCases ?? 0),
    pendingCases: Number(row?.pendingCases ?? 0),
    underReviewCases: Number(row?.underReviewCases ?? 0),
    resolvedCases: Number(row?.resolvedCases ?? 0),
    unacknowledgedAlerts: Number(alertRow?.cnt ?? 0),
    averageRiskScore: Number(row?.averageRiskScore ?? 0),
  };
}
