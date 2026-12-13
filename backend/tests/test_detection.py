import math
import os
import struct
import sys
import tempfile
import unittest
import wave

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from signal_inspector import analyze_wav
from services.av_consistency import evaluate_av_consistency
from services.risk_engine import assess_risk, categorize_risk
from services.audio_detector import AudioDeepfakeDetector, ModelWeightsUnavailableError


def create_test_sine_wav(path: str, freq: float = 440.0, duration: float = 1.0, sr: int = 16000):
    n_samples = int(sr * duration)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for i in range(n_samples):
            val = int(14000 * math.sin(2 * math.pi * freq * i / sr))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))


class TrustxDetectionTests(unittest.TestCase):
    def test_signal_inspector_extracts_real_wav_metrics(self):
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            path = tmp.name
        try:
            create_test_sine_wav(path, freq=440.0, duration=1.0)
            metrics = analyze_wav(path)
            self.assertEqual(metrics["sampleRateHz"], 16000)
            self.assertAlmostEqual(metrics["durationSec"], 1.0, places=1)
            self.assertEqual(len(metrics["energyEnvelope"]), 24)
            self.assertGreater(metrics["zeroCrossingRate"], 0.04)
            self.assertLess(metrics["rmsDb"], 0.0)
        finally:
            if os.path.exists(path):
                os.remove(path)

    def test_av_consistency_detects_sync_and_mismatch(self):
        audio = [10, 45, 70, 30, 85, 20, 65]
        lip_synced = [12, 44, 68, 32, 82, 22, 64]
        lip_desync = [80, 15, 10, 75, 12, 70, 15]

        res_ok = evaluate_av_consistency(audio, lip_synced)
        res_bad = evaluate_av_consistency(audio, lip_desync)
        self.assertEqual(res_ok.sync_status, "Synchronized")
        self.assertEqual(res_bad.sync_status, "Desynchronized / Lip-Sync Mismatch")
        self.assertGreater(res_bad.score, res_ok.score)

    def test_risk_engine_family_and_bank_playbooks(self):
        self.assertEqual(categorize_risk(85), "High")
        self.assertEqual(categorize_risk(50), "Medium")
        self.assertEqual(categorize_risk(15), "Low")

        fam = assess_risk("family", voice_score=84, video_score=78, av_sync_score=72, subject_name="Father", trusted_phone="+1-555-0192")
        self.assertEqual(fam.risk_category, "High")
        self.assertTrue(any("+1-555-0192" in a for a in fam.recommended_actions))

        bank = assess_risk("bank", voice_score=88, video_score=82, av_sync_score=75, subject_name="CFO")
        self.assertEqual(bank.risk_category, "High")
        self.assertTrue(any("hold" in a.lower() for a in bank.recommended_actions))

    def test_audio_detector_refuses_fake_scores_without_weights(self):
        detector = AudioDeepfakeDetector(checkpoint_path="/nonexistent/aasist.pt")
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            path = tmp.name
        try:
            create_test_sine_wav(path)
            with self.assertRaises(ModelWeightsUnavailableError):
                detector.analyze(path)
        finally:
            if os.path.exists(path):
                os.remove(path)


if __name__ == "__main__":
    unittest.main()
