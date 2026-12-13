"""
TRUSTX AI — Python Audio Deepfake Detection Service
Integrates Librosa acoustic feature extraction and PyTorch spoofing detection
(e.g., AASIST / RawNet2 checkpoints). Explicitly reports when pretrained
PyTorch weights are not provisioned rather than emitting simulated scores.
"""

from dataclasses import dataclass
import os
from typing import List, Optional

from signal_inspector import analyze_wav


class ModelWeightsUnavailableError(RuntimeError):
    """Raised when a pretrained PyTorch checkpoint is not configured on disk."""


@dataclass
class AudioAnalysisOutput:
    score: int
    prediction: str
    confidence: int
    indicators: List[str]
    telemetry: dict
    engine: str


class AudioDeepfakeDetector:
    def __init__(self, checkpoint_path: Optional[str] = None):
        self.checkpoint_path = checkpoint_path or os.environ.get("AUDIO_MODEL_CHECKPOINT", "")

    def is_model_ready(self) -> bool:
        return bool(self.checkpoint_path and os.path.isfile(self.checkpoint_path))

    def analyze(self, wav_path: str) -> AudioAnalysisOutput:
        telemetry = analyze_wav(wav_path)

        if not self.is_model_ready():
            raise ModelWeightsUnavailableError(
                "Pretrained PyTorch audio spoofing checkpoint (AUDIO_MODEL_CHECKPOINT) is not loaded. "
                "Provide AASIST/RawNet2 .pt weights or route inference through the multimodal Gemini engine."
            )

        # Production inference path when PyTorch & Librosa checkpoint is provisioned:
        import librosa  # type: ignore
        import torch  # type: ignore

        waveform, sr = librosa.load(wav_path, sr=16000, mono=True)
        tensor = torch.tensor(waveform).unsqueeze(0)
        model = torch.jit.load(self.checkpoint_path, map_location="cpu")
        model.eval()
        with torch.no_grad():
            logits = model(tensor)
            spoof_prob = float(torch.softmax(logits, dim=-1)[0, 1].item())

        score = int(round(spoof_prob * 100))
        prediction = (
            "High Likelihood Synthetic / Cloned Voice"
            if score >= 70
            else "Suspicious / Possible Synthetic Voice"
            if score >= 40
            else "Authentic Human Speech"
        )
        return AudioAnalysisOutput(
            score=score,
            prediction=prediction,
            confidence=int(round(max(spoof_prob, 1.0 - spoof_prob) * 100)),
            indicators=[f"PyTorch AASIST spoof probability: {spoof_prob:.3f}"],
            telemetry=telemetry,
            engine="pytorch-aasist + librosa",
        )
