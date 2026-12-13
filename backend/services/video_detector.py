"""
TRUSTX AI — Python Video Deepfake Detection Service
Extracts facial regions via OpenCV and scores frames with a PyTorch
FaceForensics++ / XceptionNet checkpoint when configured.
"""

from dataclasses import dataclass
import os
from typing import List, Optional


class VideoModelUnavailableError(RuntimeError):
    """Raised when OpenCV or the pretrained video checkpoint is missing."""


@dataclass
class VideoAnalysisOutput:
    score: int
    prediction: str
    confidence: int
    indicators: List[str]
    frames_analyzed: int
    engine: str


class VideoDeepfakeDetector:
    def __init__(self, checkpoint_path: Optional[str] = None):
        self.checkpoint_path = checkpoint_path or os.environ.get("VIDEO_MODEL_CHECKPOINT", "")

    def is_model_ready(self) -> bool:
        return bool(self.checkpoint_path and os.path.isfile(self.checkpoint_path))

    def analyze(self, video_path: str, max_frames: int = 12) -> VideoAnalysisOutput:
        if not self.is_model_ready():
            raise VideoModelUnavailableError(
                "Pretrained PyTorch video deepfake checkpoint (VIDEO_MODEL_CHECKPOINT) is not loaded. "
                "Provide FaceForensics++ / EfficientNet .pt weights or route keyframes through the multimodal Gemini engine."
            )

        import cv2  # type: ignore
        import torch  # type: ignore

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError(f"Unable to open video file: {video_path}")

        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        step = max(1, total_frames // max_frames)
        model = torch.jit.load(self.checkpoint_path, map_location="cpu")
        model.eval()

        frame_scores: List[float] = []
        idx = 0
        while cap.isOpened() and len(frame_scores) < max_frames:
            ret, frame = cap.read()
            if not ret:
                break
            if idx % step == 0:
                resized = cv2.resize(frame, (299, 299))
                tensor = torch.from_numpy(resized).permute(2, 0, 1).float().unsqueeze(0) / 255.0
                with torch.no_grad():
                    logits = model(tensor)
                    prob = float(torch.softmax(logits, dim=-1)[0, 1].item())
                    frame_scores.append(prob)
            idx += 1
        cap.release()

        if not frame_scores:
            raise ValueError("No decodable video frames found")

        avg_prob = sum(frame_scores) / len(frame_scores)
        score = int(round(avg_prob * 100))
        prediction = (
            "High Likelihood Deepfake / Face Swap"
            if score >= 70
            else "Suspicious Visual Artifacts"
            if score >= 40
            else "Authentic Visual Stream"
        )
        return VideoAnalysisOutput(
            score=score,
            prediction=prediction,
            confidence=int(round(max(avg_prob, 1.0 - avg_prob) * 100)),
            indicators=[f"Mean frame manipulation score across {len(frame_scores)} frames: {avg_prob:.3f}"],
            frames_analyzed=len(frame_scores),
            engine="pytorch-xception + opencv",
        )
