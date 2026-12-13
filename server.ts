import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  AuthenticatedRequest,
  issueToken,
  requireAuth,
  requireRoles,
} from './server/auth.ts';
import {
  db,
  getSummaryForModule,
  hashPassword,
  initDatabase,
  mapAlertRow,
  mapCaseRow,
  mapMemberRow,
  mapUserRow,
  verifyPassword,
} from './server/db.ts';
import { runMultimodalDeepfakeAnalysis } from './server/services/aiDetection.ts';
import {
  assertInsideTempDir,
  cleanupTempPaths,
  generateAcousticTestFixture,
  processUploadedMedia,
  UPLOAD_ROOT,
} from './server/services/mediaProcessor.ts';
import type { CaseStatus, ModuleType, UserRole } from './src/types/trustx.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

const allowedOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

// Configure Multer with strict disk confinement and 35MB cap
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_ROOT);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10) || '.bin';
    cb(null, `upload_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 35 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    const ext = path.extname(file.originalname || '').toLowerCase();
    const allowedExts = ['.wav', '.mp3', '.m4a', '.ogg', '.webm', '.mp4', '.mov', '.avi', '.mkv'];
    if (mime.startsWith('audio/') || mime.startsWith('video/') || mime === 'application/octet-stream' || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Please upload audio (WAV, MP3, M4A, WEBM) or video (MP4, WEBM, MOV).'));
    }
  },
});

// Helper to resolve effective module scope for user
function resolveModuleAccess(userRole: UserRole, requestedModule?: string): ModuleType {
  if (userRole === 'family_user') return 'family';
  if (requestedModule === 'family') return 'family';
  return 'bank';
}

function generateCaseCode(moduleType: ModuleType): string {
  const prefix = moduleType === 'family' ? 'TX-FAM' : 'TX-BNK';
  const rand = crypto.randomInt(1000, 9999);
  return `${prefix}-2026-${rand}`;
}

// ---------------------------------------------------------------------------
// Health Check
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    database: 'sqlite',
  });
});

// ---------------------------------------------------------------------------
// Authentication Routes
// ---------------------------------------------------------------------------
app.post('/api/auth/register', (req, res) => {
  const { email, password, name, role, organization, phoneVerifiedNumber } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || typeof name !== 'string') {
    res.status(400).json({ error: 'Name, email, and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  const assignedRole: UserRole =
    role === 'bank_analyst' || role === 'bank_admin' ? role : 'family_user';
  const orgName =
    typeof organization === 'string' && organization.trim()
      ? organization.trim()
      : assignedRole === 'family_user'
        ? `${name.trim().split(' ')[0]} Family Circle`
        : 'Enterprise Financial Security Team';

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const insert = db.prepare(
    `INSERT INTO users (email, name, password_hash, role, organization, phone_verified_number)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  const info = insert.run(
    normalizedEmail,
    name.trim(),
    hashPassword(password),
    assignedRole,
    orgName,
    typeof phoneVerifiedNumber === 'string' ? phoneVerifiedNumber.trim() : null
  );

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  const user = mapUserRow(userRow);
  const token = issueToken(user);
  res.status(201).json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = mapUserRow(row);
  const token = issueToken(user);
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.authUser });
});

// ---------------------------------------------------------------------------
// Family Circle Members
// ---------------------------------------------------------------------------
app.get('/api/family/members', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM family_members WHERE user_id = ? ORDER BY id ASC')
    .all(req.authUser!.id) as Record<string, unknown>[];
  res.json({ members: rows.map(mapMemberRow) });
});

app.post('/api/family/members', requireAuth, (req: AuthenticatedRequest, res) => {
  const { name, relationship, trustedPhone, verificationCodeword, voiceProfileNote } = req.body ?? {};
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    typeof relationship !== 'string' ||
    !relationship.trim() ||
    typeof trustedPhone !== 'string' ||
    !trustedPhone.trim()
  ) {
    res.status(400).json({ error: 'Name, relationship, and trusted callback phone are required.' });
    return;
  }

  const codeword =
    typeof verificationCodeword === 'string' && verificationCodeword.trim()
      ? verificationCodeword.trim()
      : 'Verify-Callback';

  const info = db
    .prepare(
      `INSERT INTO family_members (user_id, name, relationship, trusted_phone, verification_codeword, voice_profile_note)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.authUser!.id,
      name.trim(),
      relationship.trim(),
      trustedPhone.trim(),
      codeword,
      typeof voiceProfileNote === 'string' ? voiceProfileNote.trim() : ''
    );

  const row = db
    .prepare('SELECT * FROM family_members WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ member: mapMemberRow(row) });
});

app.delete('/api/family/members/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const memberId = Number(req.params.id);
  if (!Number.isInteger(memberId)) {
    res.status(400).json({ error: 'Invalid member ID.' });
    return;
  }
  const existing = db
    .prepare('SELECT id, user_id FROM family_members WHERE id = ?')
    .get(memberId) as { id: number; user_id: number } | undefined;

  if (!existing || existing.user_id !== req.authUser!.id) {
    res.status(404).json({ error: 'Family member not found.' });
    return;
  }
  db.prepare('DELETE FROM family_members WHERE id = ?').run(memberId);
  res.json({ deleted: true });
});

// ---------------------------------------------------------------------------
// Dashboard Summary, Cases & Alerts
// ---------------------------------------------------------------------------
app.get('/api/dashboard/summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const moduleType = resolveModuleAccess(req.authUser!.role, String(req.query.module ?? ''));
  const summary = getSummaryForModule(moduleType, req.authUser!.id, req.authUser!.role);
  res.json({ summary });
});

app.get('/api/cases', requireAuth, (req: AuthenticatedRequest, res) => {
  const moduleType = resolveModuleAccess(req.authUser!.role, String(req.query.module ?? ''));
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'All';
  const riskFilter = typeof req.query.risk === 'string' ? req.query.risk : 'All';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const conditions: string[] = ['module_type = ?'];
  const params: Array<string | number> = [moduleType];

  if (moduleType === 'family') {
    if (req.authUser!.role === 'bank_admin') {
      conditions.push('(user_id = ? OR is_demo_reference = 1)');
      params.push(req.authUser!.id);
    } else {
      conditions.push('user_id = ?');
      params.push(req.authUser!.id);
    }
  }
  if (['Pending', 'Under Review', 'Resolved'].includes(statusFilter)) {
    conditions.push('case_status = ?');
    params.push(statusFilter);
  }
  if (['High', 'Medium', 'Low'].includes(riskFilter)) {
    conditions.push('risk_category = ?');
    params.push(riskFilter);
  }
  if (search) {
    conditions.push('(LOWER(title) LIKE ? OR LOWER(subject_name) LIKE ? OR LOWER(case_code) LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like);
  }

  const rows = db
    .prepare(`SELECT * FROM detection_cases WHERE ${conditions.join(' AND ')} ORDER BY id DESC`)
    .all(...params) as Record<string, unknown>[];

  res.json({ cases: rows.map(mapCaseRow) });
});

app.get('/api/cases/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const caseId = Number(req.params.id);
  if (!Number.isInteger(caseId)) {
    res.status(400).json({ error: 'Invalid case ID.' });
    return;
  }
  const row = db.prepare('SELECT * FROM detection_cases WHERE id = ?').get(caseId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  if (req.authUser!.role === 'family_user' && Number(row.user_id) !== req.authUser!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  res.json({ caseItem: mapCaseRow(row) });
});

app.patch('/api/cases/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const caseId = Number(req.params.id);
  if (!Number.isInteger(caseId)) {
    res.status(400).json({ error: 'Invalid case ID.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM detection_cases WHERE id = ?').get(caseId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  if (req.authUser!.role === 'family_user' && Number(existing.user_id) !== req.authUser!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const { caseStatus, analystNotes } = req.body ?? {};
  const nextStatus: CaseStatus = ['Pending', 'Under Review', 'Resolved'].includes(caseStatus)
    ? caseStatus
    : (existing.case_status as CaseStatus);
  const nextNotes =
    typeof analystNotes === 'string' ? analystNotes : String(existing.analyst_notes ?? '');

  db.prepare(
    `UPDATE detection_cases SET case_status = ?, analyst_notes = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(nextStatus, nextNotes, caseId);

  const updated = db.prepare('SELECT * FROM detection_cases WHERE id = ?').get(caseId) as Record<string, unknown>;
  res.json({ caseItem: mapCaseRow(updated) });
});

app.delete('/api/cases/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const caseId = Number(req.params.id);
  if (!Number.isInteger(caseId)) {
    res.status(400).json({ error: 'Invalid case ID.' });
    return;
  }
  const existing = db.prepare('SELECT id, user_id FROM detection_cases WHERE id = ?').get(caseId) as
    | { id: number; user_id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  if (req.authUser!.role === 'family_user' && existing.user_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare('DELETE FROM detection_cases WHERE id = ?').run(caseId);
  res.json({ deleted: true });
});

app.get('/api/alerts', requireAuth, (req: AuthenticatedRequest, res) => {
  const moduleType = resolveModuleAccess(req.authUser!.role, String(req.query.module ?? ''));
  const where =
    moduleType === 'family'
      ? req.authUser!.role === 'bank_admin'
        ? 'a.module_type = ?'
        : 'a.module_type = ? AND a.user_id = ?'
      : 'a.module_type = ?';
  const params =
    moduleType === 'family' && req.authUser!.role !== 'bank_admin'
      ? [moduleType, req.authUser!.id]
      : [moduleType];

  const rows = db
    .prepare(
      `SELECT a.*, c.case_code
       FROM alerts a
       LEFT JOIN detection_cases c ON c.id = a.case_id
       WHERE ${where}
       ORDER BY a.id DESC`
    )
    .all(...params) as Record<string, unknown>[];

  res.json({ alerts: rows.map(mapAlertRow) });
});

app.patch('/api/alerts/:id/ack', requireAuth, (req: AuthenticatedRequest, res) => {
  const alertId = Number(req.params.id);
  if (!Number.isInteger(alertId)) {
    res.status(400).json({ error: 'Invalid alert ID.' });
    return;
  }
  const existing = db.prepare('SELECT id, user_id FROM alerts WHERE id = ?').get(alertId) as
    | { id: number; user_id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  if (req.authUser!.role === 'family_user' && existing.user_id !== req.authUser!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare('UPDATE alerts SET acknowledged = 1 WHERE id = ?').run(alertId);
  res.json({ acknowledged: true });
});

// ---------------------------------------------------------------------------
// AI Deepfake Analysis Pipeline (Uploaded Media, Live Stream Segment, Sample Fixture)
// ---------------------------------------------------------------------------
function persistAnalysisRecord(params: {
  userId: number;
  moduleType: ModuleType;
  title: string;
  subjectName: string;
  subjectRole: string;
  channelSource: string;
  mediaType: 'audio' | 'video' | 'audiovisual' | 'live_stream';
  consentRecorded: boolean;
  storeMediaFlag: boolean;
  telemetry: ReturnType<typeof Object> | null;
  analysis: Awaited<ReturnType<typeof runMultimodalDeepfakeAnalysis>>;
}) {
  const {
    userId,
    moduleType,
    title,
    subjectName,
    subjectRole,
    channelSource,
    mediaType,
    consentRecorded,
    storeMediaFlag,
    telemetry,
    analysis,
  } = params;

  const caseCode = generateCaseCode(moduleType);
  const info = db
    .prepare(
      `INSERT INTO detection_cases (
        user_id, module_type, case_code, title, subject_name, subject_role,
        channel_source, media_type, is_demo_reference, analysis_engine,
        overall_risk_score, risk_category,
        voice_score, voice_prediction, voice_confidence, voice_indicators_json,
        video_score, video_prediction, video_confidence, video_indicators_json,
        av_sync_score, av_sync_status, av_sync_indicators_json,
        explanation_summary, recommended_actions_json, signal_telemetry_json,
        case_status, analyst_notes, consent_recorded, store_media_flag
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', '', ?, ?)`
    )
    .run(
      userId,
      moduleType,
      caseCode,
      title,
      subjectName,
      subjectRole,
      channelSource,
      mediaType,
      analysis.analysisEngine,
      analysis.overallRiskScore,
      analysis.riskCategory,
      analysis.voiceResult.score,
      analysis.voiceResult.prediction,
      analysis.voiceResult.confidence,
      JSON.stringify(analysis.voiceResult.indicators),
      analysis.videoResult ? analysis.videoResult.score : null,
      analysis.videoResult ? analysis.videoResult.prediction : null,
      analysis.videoResult ? analysis.videoResult.confidence : null,
      analysis.videoResult ? JSON.stringify(analysis.videoResult.indicators) : null,
      analysis.avConsistency.score,
      analysis.avConsistency.syncStatus,
      JSON.stringify(analysis.avConsistency.indicators),
      analysis.explanationSummary,
      JSON.stringify(analysis.recommendedActions),
      telemetry ? JSON.stringify(telemetry) : null,
      consentRecorded ? 1 : 0,
      storeMediaFlag ? 1 : 0
    );

  const caseId = Number(info.lastInsertRowid);

  if (analysis.overallRiskScore >= 38) {
    db.prepare(
      `INSERT INTO alerts (user_id, case_id, module_type, severity, title, message, acknowledged)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    ).run(
      userId,
      caseId,
      moduleType,
      analysis.riskCategory,
      `${analysis.riskCategory}-Risk Alert: ${subjectName}`,
      `Score ${analysis.overallRiskScore}/100 (${analysis.voiceResult.prediction}). ${analysis.recommendedActions[0] ?? 'Verify identity before taking action.'}`
    );
  }

  const row = db.prepare('SELECT * FROM detection_cases WHERE id = ?').get(caseId) as Record<string, unknown>;
  return mapCaseRow(row);
}

app.post('/api/analyze/media', requireAuth, upload.single('media'), async (req: AuthenticatedRequest, res) => {
  const uploadedPath = req.file?.path;
  let workDir: string | null = null;

  try {
    if (!req.file || !uploadedPath) {
      res.status(400).json({ error: 'Please select an audio or video file to analyze.' });
      return;
    }

    const consentRecorded = req.body.consentRecorded === 'true' || req.body.consentRecorded === true;
    if (!consentRecorded) {
      res.status(400).json({ error: 'Explicit authorization and recording consent must be confirmed prior to analysis.' });
      return;
    }

    const moduleType = resolveModuleAccess(req.authUser!.role, String(req.body.moduleType ?? ''));
    const subjectName = String(req.body.subjectName ?? 'Unknown Caller').trim() || 'Unknown Caller';
    const subjectRole = String(req.body.subjectRole ?? (moduleType === 'family' ? 'Family Contact' : 'Corporate Signatory')).trim();
    const title =
      String(req.body.title ?? '').trim() ||
      `${req.file.originalname} — ${subjectName}`;
    const trustedPhone = typeof req.body.trustedPhone === 'string' ? req.body.trustedPhone.trim() : null;
    const contextNote = typeof req.body.contextNote === 'string' ? req.body.contextNote.trim() : undefined;

    const artifacts = await processUploadedMedia(uploadedPath, req.file.mimetype);
    workDir = artifacts.workDir;

    const analysis = await runMultimodalDeepfakeAnalysis({
      artifacts,
      moduleType,
      subjectName,
      subjectRole,
      trustedPhone,
      contextNote,
    });

    const mediaType =
      artifacts.telemetry.hasAudio && artifacts.telemetry.hasVideo
        ? 'audiovisual'
        : artifacts.telemetry.hasVideo
          ? 'video'
          : 'audio';

    const savedCase = persistAnalysisRecord({
      userId: req.authUser!.id,
      moduleType,
      title,
      subjectName,
      subjectRole,
      channelSource: `Uploaded Media (${req.file.originalname})`,
      mediaType,
      consentRecorded: true,
      storeMediaFlag: false, // Privacy-by-default: raw media purged immediately
      telemetry: artifacts.telemetry,
      analysis,
    });

    res.status(201).json({ caseItem: savedCase });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Media analysis failed.';
    const status = message.includes('GEMINI_API_KEY') || message.includes('503') ? 503 : 422;
    res.status(status).json({ error: message });
  } finally {
    cleanupTempPaths([uploadedPath, workDir]);
  }
});

app.post('/api/analyze/live-segment', requireAuth, upload.single('segment'), async (req: AuthenticatedRequest, res) => {
  const uploadedPath = req.file?.path;
  let workDir: string | null = null;

  try {
    if (!req.file || !uploadedPath) {
      res.status(400).json({ error: 'No media stream segment received.' });
      return;
    }

    const consentRecorded = req.body.consentRecorded === 'true' || req.body.consentRecorded === true;
    if (!consentRecorded) {
      res.status(400).json({ error: 'Live capture consent is required.' });
      return;
    }

    const moduleType = resolveModuleAccess(req.authUser!.role, String(req.body.moduleType ?? ''));
    const subjectName = String(req.body.subjectName ?? 'Live Stream Participant').trim() || 'Live Stream Participant';
    const subjectRole = String(req.body.subjectRole ?? 'Authorized In-App WebRTC Caller').trim();
    const trustedPhone = typeof req.body.trustedPhone === 'string' ? req.body.trustedPhone.trim() : null;
    const saveCase = req.body.saveCase === 'true' || req.body.saveCase === true;

    const artifacts = await processUploadedMedia(uploadedPath, req.file.mimetype);
    workDir = artifacts.workDir;

    const analysis = await runMultimodalDeepfakeAnalysis({
      artifacts,
      moduleType,
      subjectName,
      subjectRole,
      trustedPhone,
      contextNote: 'Live authorized WebRTC/MediaStream capture segment.',
    });

    let savedCase = null;
    if (saveCase || analysis.overallRiskScore >= 38) {
      savedCase = persistAnalysisRecord({
        userId: req.authUser!.id,
        moduleType,
        title: `Live In-App Stream Inspection — ${subjectName}`,
        subjectName,
        subjectRole,
        channelSource: 'Authorized In-App WebRTC Stream',
        mediaType: 'live_stream',
        consentRecorded: true,
        storeMediaFlag: false,
        telemetry: artifacts.telemetry,
        analysis,
      });
    }

    res.json({
      liveAssessment: {
        ...analysis,
        telemetry: artifacts.telemetry,
        analyzedAt: new Date().toISOString(),
      },
      savedCase,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Live stream segment analysis failed.';
    const status = message.includes('GEMINI_API_KEY') || message.includes('503') ? 503 : 422;
    res.status(status).json({ error: message });
  } finally {
    cleanupTempPaths([uploadedPath, workDir]);
  }
});

app.post('/api/analyze/sample-fixture', requireAuth, async (req: AuthenticatedRequest, res) => {
  let fixturePath: string | null = null;
  let workDir: string | null = null;

  try {
    const { preset, moduleType: reqModule, subjectName, subjectRole, trustedPhone } = req.body ?? {};
    const selectedPreset = preset === 'natural_modulated' ? 'natural_modulated' : 'synthetic_harmonic';
    const moduleType = resolveModuleAccess(req.authUser!.role, String(reqModule ?? ''));

    fixturePath = await generateAcousticTestFixture(selectedPreset);
    const artifacts = await processUploadedMedia(fixturePath, 'audio/wav');
    workDir = artifacts.workDir;

    const analysis = await runMultimodalDeepfakeAnalysis({
      artifacts,
      moduleType,
      subjectName:
        typeof subjectName === 'string' && subjectName.trim()
          ? subjectName.trim()
          : selectedPreset === 'synthetic_harmonic'
            ? 'Unverified Caller (Synthetic Test Signal)'
            : 'Verified Contact (Modulated Test Signal)',
      subjectRole:
        typeof subjectRole === 'string' && subjectRole.trim()
          ? subjectRole.trim()
          : 'Live Pipeline Verification Fixture',
      trustedPhone: typeof trustedPhone === 'string' ? trustedPhone : null,
      contextNote:
        selectedPreset === 'synthetic_harmonic'
          ? 'Generated synthetic fixed-pitch harmonic WAV fixture testing vocoder-like regularity detection.'
          : 'Generated natural-modulated WAV fixture with pitch jitter and breath noise floor.',
    });

    const savedCase = persistAnalysisRecord({
      userId: req.authUser!.id,
      moduleType,
      title:
        selectedPreset === 'synthetic_harmonic'
          ? 'Live Pipeline Verification — Synthetic Harmonic Carrier'
          : 'Live Pipeline Verification — Modulated Acoustic Signal',
      subjectName:
        typeof subjectName === 'string' && subjectName.trim()
          ? subjectName.trim()
          : selectedPreset === 'synthetic_harmonic'
            ? 'Unverified Caller (Test Fixture)'
            : 'Verified Contact (Test Fixture)',
      subjectRole: typeof subjectRole === 'string' && subjectRole.trim() ? subjectRole.trim() : 'Test Signal',
      channelSource: 'Generated WAV Fixture (Real FFmpeg + Python + Gemini Run)',
      mediaType: 'audio',
      consentRecorded: true,
      storeMediaFlag: false,
      telemetry: artifacts.telemetry,
      analysis,
    });

    res.status(201).json({ caseItem: savedCase });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sample fixture analysis failed.';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  } finally {
    cleanupTempPaths([fixturePath, workDir]);
  }
});

// ---------------------------------------------------------------------------
// Downloadable Forensic Report
// ---------------------------------------------------------------------------
app.get('/api/cases/:id/report', requireAuth, (req: AuthenticatedRequest, res) => {
  const caseId = Number(req.params.id);
  if (!Number.isInteger(caseId)) {
    res.status(400).json({ error: 'Invalid case ID.' });
    return;
  }
  const row = db.prepare('SELECT * FROM detection_cases WHERE id = ?').get(caseId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Case not found.' });
    return;
  }
  if (req.authUser!.role === 'family_user' && Number(row.user_id) !== req.authUser!.id) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const c = mapCaseRow(row);
  const format = req.query.format === 'json' ? 'json' : 'txt';
  if (format === 'json') {
    res.setHeader('Content-Disposition', `attachment; filename="${c.caseCode}_forensic_report.json"`);
    res.json(c);
    return;
  }

  const lines = [
    '====================================================================',
    'TRUSTX AI — FORENSIC DEEPFAKE FRAUD INVESTIGATION REPORT',
    '====================================================================',
    `Case ID:          ${c.caseCode}`,
    `Module:           ${c.moduleType === 'bank' ? 'Bank Security Operations' : 'Family Protection'}`,
    `Status:           ${c.caseStatus}`,
    `Created:          ${c.createdAt}`,
    `Subject:          ${c.subjectName} (${c.subjectRole})`,
    `Channel Source:   ${c.channelSource}`,
    `Analysis Engine:  ${c.analysisEngine}`,
    `Data Origin:      ${c.isDemoReference ? 'Sample Reference Scenario' : 'Live Analyzed Submission'}`,
    '',
    '--- OVERALL RISK ASSESSMENT ---',
    `Overall Risk Score: ${c.overallRiskScore} / 100`,
    `Risk Category:      ${c.riskCategory}`,
    `Summary:            ${c.explanationSummary}`,
    '',
    '--- VOICE DEEPFAKE ANALYSIS ---',
    `Score:       ${c.voiceResult.score}/100`,
    `Prediction:  ${c.voiceResult.prediction}`,
    `Confidence:  ${c.voiceResult.confidence}%`,
    ...c.voiceResult.indicators.map((ind) => `  • ${ind}`),
    '',
    '--- VIDEO DEEPFAKE ANALYSIS ---',
    c.videoResult
      ? [
          `Score:       ${c.videoResult.score}/100`,
          `Prediction:  ${c.videoResult.prediction}`,
          `Confidence:  ${c.videoResult.confidence}%`,
          ...c.videoResult.indicators.map((ind) => `  • ${ind}`),
        ].join('\n')
      : 'Not applicable (audio-only submission)',
    '',
    '--- AUDIO-VIDEO CONSISTENCY ---',
    `Sync Status: ${c.avConsistency.syncStatus} (Mismatch Score: ${c.avConsistency.score}/100)`,
    ...c.avConsistency.indicators.map((ind) => `  • ${ind}`),
    '',
    '--- RECOMMENDED VERIFICATION ACTIONS ---',
    ...c.recommendedActions.map((act, idx) => `  ${idx + 1}. ${act}`),
    '',
    `Analyst Notes: ${c.analystNotes || 'None recorded'}`,
    '====================================================================',
  ];

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${c.caseCode}_forensic_report.txt"`);
  res.send(lines.join('\n'));
});

// Privacy purge endpoint for user's non-reference records
app.delete('/api/account/analyzed-history', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM detection_cases WHERE user_id = ? AND is_demo_reference = 0').run(req.authUser!.id);
  res.json({ purged: true });
});

// Keep Bank role guard helper referenced for future admin-only endpoints
void requireRoles;

// Explicit JSON 404 guard so unmatched /api/* requests never fall through to SPA HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Global error handler for Multer / JSON errors
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: `Upload error: ${err.message}` });
    return;
  }
  if (err instanceof Error) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
});

const PROJECT_ROOT = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const distDir = path.resolve(PROJECT_ROOT, 'dist');
  const serveBuiltDist =
    fs.existsSync(distDir) &&
    (process.env.NODE_ENV === 'production' ||
      (process.env.DISABLE_HMR !== 'true' && process.env.NODE_ENV !== 'development'));

  if (!serveBuiltDist) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TRUSTX AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
