# TRUSTX AI — Voice & Video Deepfake Fraud Detection System

**DETECT -> ANALYZE -> EXPLAIN -> ALERT -> VERIFY**

TRUSTX AI is a full-stack AI-powered fraud prevention platform designed to help **Families** and **Banking Security Teams** detect synthetic voice cloning, facial deepfake impersonation, and audio-video synchronization anomalies during suspicious communications.

---

## Key Modules & Capabilities

### 1. Module A — Family Protection Application
- **Role-gated login & registration** (`family_user`)
- **Family Shield Overview**: Summary metrics, suspicious communication alerts, and quick trusted callback directory
- **Voice & Video Upload Analyzer**: Upload `WAV`, `MP3`, `M4A`, `OGG`, `WEBM`, `MP4`, or `MOV` files with explicit participant consent
- **Authorized Live WebRTC Stream**: Consent-first browser camera & microphone inspection capturing rolling 4.5-second slices in real time
- **Family Circle Manager**: Manage trusted family phone numbers, secret verification codewords, and voice baseline notes
- **Detection History & Privacy Controls**: Detailed forensic reports, export (`.txt`, `.json`, print), single-case delete, and full history purge

### 2. Module B — Bank Security Operations Dashboard
- **Role-gated login & registration** (`bank_analyst` / `bank_admin`)
- **SOC Overview**: Total analyzed cases, High/Medium/Low risk distribution charts (`Recharts`), and workflow status breakdown
- **Case Investigation Queue**: Searchable and filterable by status (`Pending`, `Under Review`, `Resolved`) and risk severity
- **Forensic Investigation View**: Overall risk gauge (`0–100`), Voice analysis, Video analysis, Audio-Video consistency, FFmpeg + Python DSP acoustic envelope telemetry, analyst disposition notes, and downloadable investigation reports
- **Authorized Live VoIP/WebRTC Monitor**: Real-time consent-based stream inspection for executive or customer verification

---

## Architecture

```
├── server.ts                        # Express + Vite runtime server (Port 3000)
├── server/
│   ├── auth.ts                      # scrypt password verification & HMAC Bearer sessions
│   ├── db.ts                        # SQLite (trustx.db) schema, parameterized queries & reference seed
│   └── services/
│       ├── mediaProcessor.ts        # FFmpeg/FFprobe + Python DSP extraction & safe temp cleanup
│       └── aiDetection.ts           # Server-side @google/genai (gemini-4-hydrogen) multimodal analysis
├── backend/                         # Python FastAPI + PyTorch/OpenCV/Librosa reference backend
│   ├── main.py                      # FastAPI REST endpoints
│   ├── signal_inspector.py          # Live Python WAV DSP telemetry script (executed by server.ts)
│   ├── postgres_schema.sql          # Production PostgreSQL migration DDL
│   ├── requirements.txt             # Python dependencies
│   ├── services/
│   │   ├── audio_detector.py        # PyTorch AASIST/RawNet2 checkpoint interface
│   │   ├── video_detector.py        # OpenCV + PyTorch FaceForensics++ checkpoint interface
│   │   ├── av_consistency.py        # Audio-lip energy correlation engine
│   │   └── risk_engine.py           # Explainable risk fusion & verification playbooks
│   └── tests/
│       └── test_detection.py        # Python unit test suite
└── src/
    ├── App.tsx                      # Portal landing & role-based auth gate
    ├── lib/api.ts                   # Typed frontend REST client
    ├── types/trustx.ts              # Shared TypeScript domain interfaces
    └── components/
        ├── FamilyApp.tsx            # Mobile-first + desktop Family Protection portal
        ├── BankDashboard.tsx        # Enterprise Bank Security Operations dashboard
        ├── ForensicReportView.tsx   # Explainable 3-modality report & Recharts DSP telemetry
        ├── MediaUploadAnalyzer.tsx  # Media upload + server-generated WAV pipeline test runner
        └── LiveStreamAnalyzer.tsx   # Authorized WebRTC + MediaRecorder live stream analyzer
```

---

## Technical Honesty & Scope Boundaries

1. **No Covert Call Interception**: Operating systems and third-party apps (WhatsApp, Instagram, standard cellular calls) prohibit web apps from intercepting call audio/video. TRUSTX AI strictly analyzes user-uploaded media and explicit consent-authorized in-app WebRTC streams.
2. **Real Analysis vs. Reference Scenarios**: Pre-seeded demonstration scenarios (such as the Father urgent bailout call and Executive CFO wire transfer) are explicitly labeled **`Sample Reference Case`** in the UI and database (`is_demo_reference = 1`). All user uploads, live WebRTC segments, and generated test-signal checks run the real **FFmpeg + Python DSP + Gemini AI** pipeline.
3. **Python PyTorch Hooks**: In `backend/services/`, PyTorch audio/video detectors explicitly check for provisioned `.pt` checkpoints (`AUDIO_MODEL_CHECKPOINT`, `VIDEO_MODEL_CHECKPOINT`) and refuse to emit fabricated scores if checkpoints are absent.

---

## Sample Demo Credentials

- **Family Protection User**: `maya.chen@familymail.org` / `TrustxFamily2026!`
- **Bank Security Analyst**: `elena.vance@meridianbank.com` / `TrustxBank2026!`

*(Quick-fill buttons are also available on the sign-in card, or you can register a new account.)*

---

## Local Setup & Execution

### Prerequisites
- Node.js 20+
- Python 3.10+
- `ffmpeg` and `ffprobe` on `PATH`
- `GEMINI_API_KEY` configured in environment secrets

### Run Full-Stack App (Port 3000)
```bash
npm install
npm run dev
```

### Run Python Unit Tests
```bash
python3 -m unittest backend/tests/test_detection.py -v
```

### Production Build & Start
```bash
npm run build
npm run start
```
