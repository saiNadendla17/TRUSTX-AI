"""
TRUSTX AI — Python FastAPI Backend Reference Application
Mirrors the Express/TypeScript runtime endpoints with SQLite/PostgreSQL
support and explicit PyTorch/OpenCV/Librosa model integration hooks.
"""

from contextlib import contextmanager
import json
import os
import sqlite3
import tempfile
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from services.audio_detector import AudioDeepfakeDetector, ModelWeightsUnavailableError
from services.av_consistency import evaluate_av_consistency
from services.risk_engine import assess_risk
from services.video_detector import VideoDeepfakeDetector, VideoModelUnavailableError
from signal_inspector import analyze_wav

DB_PATH = os.environ.get("TRUSTX_DB_PATH", "trustx.db")

app = FastAPI(
    title="TRUSTX AI Detection Engine",
    version="1.0.0",
    description="Voice & Video Deepfake Fraud Detection Backend (SQLite / PostgreSQL ready)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ.get("APP_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

audio_detector = AudioDeepfakeDetector()
video_detector = VideoDeepfakeDetector()


@contextmanager
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


@app.get("/health")
def health():
    return {
        "status": "ok",
        "database": "sqlite" if not os.environ.get("DATABASE_URL") else "postgresql",
        "pytorch_audio_weights_loaded": audio_detector.is_model_ready(),
        "pytorch_video_weights_loaded": video_detector.is_model_ready(),
    }


@app.post("/api/analyze/audio")
async def analyze_audio_endpoint(
    file: UploadFile = File(...),
    module_type: str = Form("family"),
    subject_name: str = Form("Caller"),
):
    if not file.filename or not file.filename.lower().endswith(".wav"):
        raise HTTPException(status_code=400, detail="WAV file required for direct Python DSP endpoint.")

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp.flush()

        telemetry = analyze_wav(tmp.name)
        try:
            audio_res = audio_detector.analyze(tmp.name)
        except ModelWeightsUnavailableError as exc:
            raise HTTPException(
                status_code=503,
                detail={
                    "error": str(exc),
                    "telemetry": telemetry,
                },
            )

        assessment = assess_risk(
            module_type=module_type,
            voice_score=audio_res.score,
            video_score=None,
            av_sync_score=None,
            subject_name=subject_name,
        )
        return {
            "engine": audio_res.engine,
            "voice": audio_res.__dict__,
            "risk": assessment.__dict__,
        }


@app.post("/api/analyze/video")
async def analyze_video_endpoint(
    file: UploadFile = File(...),
    module_type: str = Form("bank"),
    subject_name: str = Form("Subject"),
):
    with tempfile.NamedTemporaryFile(suffix=".mp4", delete=True) as tmp:
        tmp.write(await file.read())
        tmp.flush()
        try:
            video_res = video_detector.analyze(tmp.name)
        except VideoModelUnavailableError as exc:
            raise HTTPException(status_code=503, detail=str(exc))

        assessment = assess_risk(
            module_type=module_type,
            voice_score=video_res.score,
            video_score=video_res.score,
            av_sync_score=0,
            subject_name=subject_name,
        )
        return {"video": video_res.__dict__, "risk": assessment.__dict__}


@app.get("/api/cases")
def list_cases(module_type: Optional[str] = None):
    if not os.path.exists(DB_PATH):
        return {"cases": []}
    with get_db() as conn:
        if module_type:
            rows = conn.execute(
                "SELECT id, case_code, module_type, title, overall_risk_score, risk_category, case_status, created_at FROM detection_cases WHERE module_type = ? ORDER BY id DESC",
                (module_type,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, case_code, module_type, title, overall_risk_score, risk_category, case_status, created_at FROM detection_cases ORDER BY id DESC"
            ).fetchall()
        return {"cases": [dict(r) for r in rows]}
