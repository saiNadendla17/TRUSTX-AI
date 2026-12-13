"""
TRUSTX AI — Explainable Risk Assessment Engine
Combines voice, video, and audio-video consistency signals into a calibrated
0-100 risk score, risk category, and domain-specific verification playbook.
"""

from dataclasses import dataclass
from typing import List, Optional


@dataclass
class RiskAssessment:
    overall_score: int
    risk_category: str
    explanation: str
    recommended_actions: List[str]


def categorize_risk(score: int) -> str:
    if score >= 70:
        return "High"
    if score >= 38:
        return "Medium"
    return "Low"


def assess_risk(
    module_type: str,
    voice_score: int,
    video_score: Optional[int],
    av_sync_score: Optional[int],
    subject_name: str = "Caller",
    trusted_phone: Optional[str] = None,
) -> RiskAssessment:
    if video_score is not None and av_sync_score is not None:
        overall = int(round(0.42 * voice_score + 0.38 * video_score + 0.20 * av_sync_score))
        peak_signal = max(voice_score, video_score, av_sync_score)
        if peak_signal >= 80:
            overall = max(overall, int(round(0.75 * peak_signal + 0.25 * overall)))
    else:
        overall = int(voice_score)

    overall = max(0, min(100, overall))
    category = categorize_risk(overall)

    if module_type == "family":
        callback_hint = (
            f"Hang up and call {subject_name} on their saved trusted phone number ({trusted_phone})."
            if trusted_phone
            else f"Hang up and call {subject_name} directly via their previously saved phone number."
        )
        if category == "High":
            actions = [
                callback_hint,
                "Do NOT transfer money, share banking OTPs, or send gift cards/crypto.",
                "Ask for your shared private family codeword before taking any action.",
                "Notify other members of your Family Circle about this impersonation attempt.",
            ]
            explanation = (
                f"High fraud risk ({overall}/100) detected in communication purporting to be {subject_name}. "
                "Strong synthetic artifacts or audio-visual inconsistencies warrant immediate out-of-band verification."
            )
        elif category == "Medium":
            actions = [
                callback_hint,
                "Verify any urgent financial or personal request using your family codeword.",
                "Watch for pressure tactics or insistence on secrecy.",
            ]
            explanation = (
                f"Moderate anomalies ({overall}/100) detected. Verify {subject_name}'s identity on a trusted channel before proceeding."
            )
        else:
            actions = [
                "No strong synthetic indicators observed, yet always verify urgent money requests independently.",
                "Keep your trusted family callback numbers up to date.",
            ]
            explanation = f"Low deepfake risk ({overall}/100). Acoustic and visual cues appear consistent with natural communication."
    else:
        if category == "High":
            actions = [
                "Place an immediate temporary hold on the requested wire/payment authorization.",
                f"Escalate to Tier-2 Fraud Operations and verify {subject_name}'s request via registered corporate callback directory.",
                "Preserve session telemetry and attach downloadable forensic report to the incident ticket.",
                "Trigger dual-custody sign-off requirement prior to any fund release.",
            ]
            explanation = (
                f"Critical executive/customer impersonation indicators ({overall}/100). "
                "Multi-modal synthetic patterns exceed bank threshold; halt transaction pending out-of-band verification."
            )
        elif category == "Medium":
            actions = [
                "Flag case as Under Review and initiate step-up multi-factor callback verification.",
                "Cross-check caller metadata against known corporate VoIP endpoints.",
                "Require secondary approver confirmation.",
            ]
            explanation = (
                f"Elevated risk ({overall}/100) detected. Secondary identity confirmation required before transaction processing."
            )
        else:
            actions = [
                "Log routine verification record and proceed under standard banking SLA.",
                "Maintain audit trail if transaction exceeds institutional threshold.",
            ]
            explanation = f"Low impersonation risk ({overall}/100). Signals remain within normal human variance."

    return RiskAssessment(
        overall_score=overall,
        risk_category=category,
        explanation=explanation,
        recommended_actions=actions,
    )
