"""
TRUSTX AI — Audio-Video Consistency Service
Evaluates synchronization between speech energy envelopes and visual facial/lip motion
series using normalized Pearson correlation.
"""

from dataclasses import dataclass
import math
from typing import List


@dataclass
class AvSyncOutput:
    score: int
    sync_status: str
    correlation: float
    indicators: List[str]


def compute_pearson_correlation(series_a: List[float], series_b: List[float]) -> float:
    n = min(len(series_a), len(series_b))
    if n < 3:
        return 0.0
    a = series_a[:n]
    b = series_b[:n]
    mean_a = sum(a) / n
    mean_b = sum(b) / n
    num = sum((x - mean_a) * (y - mean_b) for x, y in zip(a, b))
    den_a = math.sqrt(sum((x - mean_a) ** 2 for x in a))
    den_b = math.sqrt(sum((y - mean_b) ** 2 for y in b))
    if den_a == 0 or den_b == 0:
        return 0.0
    return max(-1.0, min(1.0, num / (den_a * den_b)))


def evaluate_av_consistency(audio_energy: List[float], lip_motion: List[float]) -> AvSyncOutput:
    if not audio_energy or not lip_motion:
        return AvSyncOutput(
            score=0,
            sync_status="Audio-Only (N/A)",
            correlation=0.0,
            indicators=["Visual stream unavailable; audio-video lip synchronization skipped."],
        )

    corr = compute_pearson_correlation(audio_energy, lip_motion)
    # Higher correlation -> lower mismatch risk score
    mismatch_risk = int(round(max(0.0, min(100.0, (1.0 - max(0.0, corr)) * 100.0))))

    if mismatch_risk >= 65:
        status = "Desynchronized / Lip-Sync Mismatch"
        indicators = [
            f"Low audio-lip motion correlation (r={corr:.2f}) indicates possible dubbing or lip-reanimation."
        ]
    elif mismatch_risk >= 35:
        status = "Minor Offset Detected"
        indicators = [
            f"Moderate audio-visual cadence drift observed (r={corr:.2f}); inspect network jitter vs. manipulation."
        ]
    else:
        status = "Synchronized"
        indicators = [
            f"Speech energy envelope aligns cleanly with facial articulation cadence (r={corr:.2f})."
        ]

    return AvSyncOutput(
        score=mismatch_risk,
        sync_status=status,
        correlation=round(corr, 3),
        indicators=indicators,
    )
