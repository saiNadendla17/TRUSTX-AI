import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AvConsistencyResult,
  ModalityResult,
  ModuleType,
  RiskCategory,
  SignalTelemetry,
} from '../../src/types/trustx.ts';
import type { ExtractedMediaArtifacts } from './mediaProcessor.ts';

export interface ForensicAnalysisResult {
  overallRiskScore: number;
  riskCategory: RiskCategory;
  voiceResult: ModalityResult;
  videoResult: ModalityResult | null;
  avConsistency: AvConsistencyResult;
  explanationSummary: string;
  recommendedActions: string[];
  analysisEngine: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please set a valid Gemini API key in Settings > Secrets to run live AI deepfake analysis.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function categorizeScore(score: number): RiskCategory {
  if (score >= 70) return 'High';
  if (score >= 38) return 'Medium';
  return 'Low';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractRawErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return 'Unknown AI service error.';
  }
}

function isTransientError(rawMsg: string): boolean {
  const lower = rawMsg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('429') ||
    lower.includes('temporarily') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  );
}

function formatCleanErrorMessage(rawMsg: string): string {
  let extracted = rawMsg;
  let code: number | undefined;
  try {
    const parsed = JSON.parse(rawMsg) as { error?: { code?: number; message?: string; status?: string } };
    if (parsed?.error?.message) {
      extracted = parsed.error.message;
      code = parsed.error.code;
    }
  } catch {
    // rawMsg is not pure JSON; check for embedded JSON
    const jsonStart = rawMsg.indexOf('{"error"');
    if (jsonStart !== -1) {
      try {
        const parsed = JSON.parse(rawMsg.slice(jsonStart)) as { error?: { code?: number; message?: string } };
        if (parsed?.error?.message) {
          extracted = parsed.error.message;
          code = parsed.error.code;
        }
      } catch {
        // keep rawMsg
      }
    }
  }

  if (code === 503 || extracted.toLowerCase().includes('high demand') || rawMsg.includes('UNAVAILABLE')) {
    return 'AI analysis models are temporarily experiencing high demand (503). Please wait a few seconds and try uploading again.';
  }
  if (code === 403 || code === 400 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
    return 'Gemini API key permission or validation error. Please verify GEMINI_API_KEY in Settings > Secrets.';
  }
  return extracted;
}

export async function runMultimodalDeepfakeAnalysis(params: {
  artifacts: ExtractedMediaArtifacts;
  moduleType: ModuleType;
  subjectName: string;
  subjectRole: string;
  trustedPhone?: string | null;
  contextNote?: string;
}): Promise<ForensicAnalysisResult> {
  const { artifacts, moduleType, subjectName, subjectRole, trustedPhone, contextNote } = params;
  const ai = getGeminiClient();

  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];

  if (artifacts.wavBase64) {
    parts.push({
      inlineData: {
        mimeType: 'audio/wav',
        data: artifacts.wavBase64,
      },
    });
  }

  for (const frameB64 of artifacts.framesBase64) {
    parts.push({
      inlineData: {
        mimeType: 'image/png',
        data: frameB64,
      },
    });
  }

  const telemetrySummary: SignalTelemetry = artifacts.telemetry;
  const domainContext =
    moduleType === 'family'
      ? `Family Protection context: Evaluating communication purporting to be ${subjectName} (${subjectRole}). Trusted callback on file: ${trustedPhone || 'Not specified'}.`
      : `Banking Security Operations context: Evaluating suspicious customer/executive communication involving ${subjectName} (${subjectRole}).`;

  const promptText = `
You are TRUSTX AI's forensic audio-visual deepfake analyst.
Carefully listen to the attached audio (and inspect any attached video PNG keyframes) alongside the measured DSP telemetry below to accurately distinguish **Authentic Human Speech** from **AI-Generated / Cloned Voices** or **Non-Speech Synthetic Signals**.

${domainContext}
${contextNote ? `Additional context from operator: ${contextNote}` : ''}

Measured FFmpeg + Python DSP Signal Telemetry:
- Duration: ${telemetrySummary.durationSec}s
- Has Audio: ${telemetrySummary.hasAudio} (Sample Rate: ${telemetrySummary.sampleRateHz} Hz, RMS: ${telemetrySummary.rmsDb} dBFS, Peak: ${telemetrySummary.peakAmplitude}, Crest Factor: ${telemetrySummary.crestFactor})
- Fundamental Pitch (F0): Mean ${telemetrySummary.f0MeanHz ?? 0} Hz, StdDev ${telemetrySummary.f0StdDevHz ?? 0} Hz, Pitch Jitter ${telemetrySummary.pitchJitterPercent ?? 0}%
- Zero-Crossing Rate: ${telemetrySummary.zeroCrossingRate} (Variance: ${telemetrySummary.zcrVariance})
- Silence Ratio: ${telemetrySummary.silenceRatio}, Near-Zero Digital Silence Ratio (< -62 dBFS): ${telemetrySummary.digitalSilenceRatio ?? 0}
- High-Freq Energy Ratio: ${telemetrySummary.highFreqEnergyRatio ?? 0}, Spectral Centroid Proxy: ${telemetrySummary.spectralCentroidProxyHz} Hz
- Has Video: ${telemetrySummary.hasVideo} (Resolution: ${telemetrySummary.videoResolution ?? 'N/A'}, FPS: ${telemetrySummary.videoFps ?? 'N/A'}, Keyframes Attached: ${telemetrySummary.extractedFrameCount})

Forensic Classification Rubric (CRITICAL — avoid both false positives on real humans and false negatives on AI voices):
1. **Authentic Human Speech (Risk Score 5–34, Prediction: "Authentic Human Speech")**:
   - Exhibits natural conversational prosody, imperfect micro-pauses, audible inhalation/exhalation breaths, emotional inflection, organic pitch variation (typically F0 StdDev > 8 Hz in expressive speech), and continuous natural ambient room/microphone noise across pauses (low digitalSilenceRatio).
   - IMPORTANT: Standard phone/laptop microphone noise, room echo, low volume, or MP3/WebM/Opus call compression are NORMAL in real human calls and must NOT be penalized as AI cloning!
2. **Suspicious / Possible Synthetic Voice (Risk Score 38–69, Prediction: "Suspicious / Possible Synthetic Voice")**:
   - Shows noticeable splicing, unnatural pitch flattening, or partial neural resynthesis artifacts, though not conclusive.
3. **AI-Generated / Cloned Voice (Risk Score 70–98, Prediction: "AI-Generated / Cloned Voice")**:
   - Exhibits telltale neural TTS or voice-cloning signatures: overly smooth/uniform syllable cadence, robotic or metallic vocoder shimmer in fricatives (/s/, /f/), missing organic breath intakes, abrupt drops to pure digital silence between clauses (high digitalSilenceRatio), unnaturally repetitive pitch reset per sentence, or cloned phrasing stiffness.
4. **Non-Speech Synthetic / Test Signal (Risk Score 85–100, Prediction: "Non-Speech Synthetic Signal")**:
   - Pure tones, sine/square carriers, or generated non-speech waveforms lacking human formants.
5. **Video & Audio-Video Consistency**:
   - Only evaluate video if keyframes are attached (otherwise set videoAnalyzed = false and avSyncStatus = "Audio-Only (N/A)").
   - When video keyframes are attached, inspect skin texture, lighting alignment, face boundary continuity, and whether facial emotion/lip posture matches the spoken audio.

Return calibrated JSON with concrete, audible/visual observations specific to THIS recording and tailored verification advice for ${moduleType === 'family' ? 'a family member' : 'a bank fraud analyst'}.
`.trim();

  parts.push({ text: promptText });

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      voiceScore: { type: Type.INTEGER, description: '0-100 risk score for synthetic/cloned audio' },
      voicePrediction: {
        type: Type.STRING,
        description:
          'One of: Authentic Human Speech, Suspicious / Possible Synthetic Voice, AI-Generated / Cloned Voice, Non-Speech Synthetic Signal',
      },
      voiceConfidence: { type: Type.INTEGER, description: '0-100 confidence' },
      voiceIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
      videoAnalyzed: { type: Type.BOOLEAN },
      videoScore: { type: Type.INTEGER, description: '0-100 risk score for visual manipulation' },
      videoPrediction: { type: Type.STRING },
      videoConfidence: { type: Type.INTEGER },
      videoIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
      avSyncScore: { type: Type.INTEGER, description: '0-100 mismatch risk' },
      avSyncStatus: {
        type: Type.STRING,
        description:
          'One of: Synchronized, Minor Offset Detected, Desynchronized / Lip-Sync Mismatch, Audio-Only (N/A)',
      },
      avSyncIndicators: { type: Type.ARRAY, items: { type: Type.STRING } },
      overallRiskScore: { type: Type.INTEGER, description: '0-100 calibrated composite risk score' },
      explanationSummary: { type: Type.STRING },
      recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
    },
    required: [
      'voiceScore',
      'voicePrediction',
      'voiceConfidence',
      'voiceIndicators',
      'videoAnalyzed',
      'avSyncScore',
      'avSyncStatus',
      'avSyncIndicators',
      'overallRiskScore',
      'explanationSummary',
      'recommendedActions',
    ],
  };

  // Attempt primary model once with a fast 10s timeout, then fail over immediately to gemini-3.5-flash-lite
  const attempts: Array<{ model: string; delayBeforeMs: number; timeoutMs: number; useLowThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', delayBeforeMs: 0, timeoutMs: 10000, useLowThinking: true },
    { model: 'gemini-3.5-flash-lite', delayBeforeMs: 250, timeoutMs: 14000, useLowThinking: false },
    { model: 'gemini-3.5-flash-lite', delayBeforeMs: 1000, timeoutMs: 14000, useLowThinking: false },
  ];

  let responseText = '';
  let succeededModel = 'gemini-4-hydrogen';
  let lastError: unknown = null;

  for (const attempt of attempts) {
    if (attempt.delayBeforeMs > 0) {
      await sleep(attempt.delayBeforeMs);
    }

    try {
      const timeoutPromise = new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error('Request timed out (503 high demand fallback)')), attempt.timeoutMs)
      );
      const response = await Promise.race([
        ai.models.generateContent({
          model: attempt.model,
          contents: { parts },
          config: {
            systemInstruction:
              'You are a calibrated forensic audio-visual deepfake analyst. Accurately distinguish real human speech (including imperfect microphone recordings with room noise) from AI-generated/cloned speech and synthetic signals. Never invent visual observations if no video frames were provided.',
            responseMimeType: 'application/json',
            responseSchema,
            ...(attempt.useLowThinking
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        }),
        timeoutPromise,
      ]);
      responseText = (response.text ?? '').trim();
      if (responseText) {
        succeededModel = attempt.model;
        lastError = null;
        break;
      }
    } catch (err) {
      lastError = err;
      const raw = extractRawErrorMessage(err);
      if (!isTransientError(raw)) {
        throw new Error(formatCleanErrorMessage(raw));
      }
      // Transient 503/overload: continue to next retry/fallback attempt
    }
  }

  if (lastError || !responseText) {
    const raw = extractRawErrorMessage(lastError ?? 'Empty response from AI engine.');
    throw new Error(formatCleanErrorMessage(raw));
  }

  let parsed: {
    voiceScore: number;
    voicePrediction: string;
    voiceConfidence: number;
    voiceIndicators: string[];
    videoAnalyzed: boolean;
    videoScore?: number;
    videoPrediction?: string;
    videoConfidence?: number;
    videoIndicators?: string[];
    avSyncScore: number;
    avSyncStatus: AvConsistencyResult['syncStatus'];
    avSyncIndicators: string[];
    overallRiskScore: number;
    explanationSummary: string;
    recommendedActions: string[];
  };

  try {
    parsed = JSON.parse(responseText);
  } catch {
    throw new Error('Failed to parse structured forensic response from Gemini AI.');
  }

  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const overall = clamp(parsed.overallRiskScore);

  const hasVideo = artifacts.telemetry.hasVideo && parsed.videoAnalyzed;

  return {
    overallRiskScore: overall,
    riskCategory: categorizeScore(overall),
    voiceResult: {
      score: clamp(parsed.voiceScore),
      prediction: parsed.voicePrediction || 'Analyzed',
      confidence: clamp(parsed.voiceConfidence),
      indicators: Array.isArray(parsed.voiceIndicators) ? parsed.voiceIndicators : [],
    },
    videoResult: hasVideo
      ? {
          score: clamp(parsed.videoScore ?? 0),
          prediction: parsed.videoPrediction || 'Analyzed',
          confidence: clamp(parsed.videoConfidence ?? 0),
          indicators: Array.isArray(parsed.videoIndicators) ? parsed.videoIndicators : [],
        }
      : null,
    avConsistency: {
      score: hasVideo ? clamp(parsed.avSyncScore) : 0,
      syncStatus: hasVideo ? parsed.avSyncStatus || 'Synchronized' : 'Audio-Only (N/A)',
      indicators: Array.isArray(parsed.avSyncIndicators)
        ? parsed.avSyncIndicators
        : ['Audio-only media; visual lip-sync verification not applicable.'],
    },
    explanationSummary: parsed.explanationSummary,
    recommendedActions: Array.isArray(parsed.recommendedActions) ? parsed.recommendedActions : [],
    analysisEngine: `${succeededModel} + ffmpeg/python-dsp`,
  };
}
