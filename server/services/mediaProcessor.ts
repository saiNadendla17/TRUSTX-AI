import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import type { SignalTelemetry } from '../../src/types/trustx.ts';

const execFileAsync = promisify(execFile);
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function resolveUploadRoot(): string {
  const preferred = path.resolve(PROJECT_ROOT, '.tmp_trustx_media');
  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'trustx_media');
    if (!fs.existsSync(fallback)) {
      fs.mkdirSync(fallback, { recursive: true });
    }
    return fallback;
  }
}

export const UPLOAD_ROOT = resolveUploadRoot();

export function assertInsideTempDir(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  if (!resolved.startsWith(UPLOAD_ROOT + path.sep)) {
    throw new Error('Unsafe path access denied');
  }
  return resolved;
}

export interface ExtractedMediaArtifacts {
  workDir: string;
  wavPath: string | null;
  wavBase64: string | null;
  framePaths: string[];
  framesBase64: string[];
  telemetry: SignalTelemetry;
}

interface FfprobeStream {
  codec_type?: string;
  sample_rate?: string;
  channels?: number;
  width?: number;
  height?: number;
  r_frame_rate?: string;
}

interface FfprobeResult {
  streams?: FfprobeStream[];
  format?: {
    duration?: string;
  };
}

export async function processUploadedMedia(
  inputFilePath: string,
  originalMimeType: string
): Promise<ExtractedMediaArtifacts> {
  const safeInput = assertInsideTempDir(inputFilePath);
  const jobId = crypto.randomBytes(8).toString('hex');
  const workDir = assertInsideTempDir(path.join(UPLOAD_ROOT, `job_${jobId}`));
  fs.mkdirSync(workDir, { recursive: true });

  const fileStat = fs.statSync(safeInput);
  if (fileStat.size < 128) {
    throw new Error('Uploaded audio/video segment is empty. Please ensure microphone or camera is capturing data.');
  }

  // 1. Inspect media streams using ffprobe (no shell interpolation), with remux fallback for streaming WebM
  let probeTarget = safeInput;
  let probeData: FfprobeResult = {};
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-analyzeduration',
      '10000000',
      '-probesize',
      '10000000',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      probeTarget,
    ]);
    probeData = JSON.parse(stdout) as FfprobeResult;
  } catch {
    // Attempt container remux/repair for streaming MediaRecorder blobs
    const repairedPath = assertInsideTempDir(path.join(workDir, 'repaired.mkv'));
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-fflags',
        '+genpts+igndts',
        '-err_detect',
        'ignore_err',
        '-i',
        safeInput,
        '-c',
        'copy',
        repairedPath,
      ]);
      const { stdout } = await execFileAsync('ffprobe', [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        repairedPath,
      ]);
      probeData = JSON.parse(stdout) as FfprobeResult;
      probeTarget = repairedPath;
    } catch {
      throw new Error(
        `Unsupported or corrupted media file (${path.extname(safeInput) || originalMimeType || 'unknown'}). Unable to decode audio/video streams.`
      );
    }
  }

  const streams = probeData.streams ?? [];
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const videoStream = streams.find((s) => s.codec_type === 'video');

  if (!audioStream && !videoStream) {
    throw new Error('No readable audio or video track found in uploaded file.');
  }

  let videoFps: number | null = null;
  if (videoStream?.r_frame_rate && videoStream.r_frame_rate.includes('/')) {
    const [numStr, denStr] = videoStream.r_frame_rate.split('/');
    const num = Number(numStr);
    const den = Number(denStr);
    if (den > 0 && Number.isFinite(num / den)) {
      videoFps = Math.round((num / den) * 10) / 10;
    }
  }

  const durationRaw = Number(probeData.format?.duration ?? 0);
  const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw * 100) / 100 : 0;

  let wavPath: string | null = null;
  let wavBase64: string | null = null;
  let pythonMetrics: Record<string, unknown> = {};

  // 2. Extract 24kHz mono PCM WAV (up to 20 seconds) to preserve high-frequency vocoder cues
  if (audioStream) {
    wavPath = assertInsideTempDir(path.join(workDir, 'normalized.wav'));
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      probeTarget,
      '-t',
      '20',
      '-vn',
      '-acodec',
      'pcm_s16le',
      '-ar',
      '24000',
      '-ac',
      '1',
      wavPath,
    ]);

    const { stdout: pyOut } = await execFileAsync('python3', [
      path.resolve(PROJECT_ROOT, 'backend/signal_inspector.py'),
      wavPath,
    ]);
    pythonMetrics = JSON.parse(pyOut) as Record<string, unknown>;
    wavBase64 = fs.readFileSync(wavPath).toString('base64');
  }

  // 3. Extract up to 6 representative PNG keyframes if video stream exists
  const framePaths: string[] = [];
  const framesBase64: string[] = [];
  if (videoStream) {
    const targetDuration = Math.max(durationSec, 2);
    const fpsFilter = Math.min(2, Math.max(0.2, 6 / targetDuration)).toFixed(3);
    const framePattern = assertInsideTempDir(path.join(workDir, 'frame_%02d.png'));

    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      probeTarget,
      '-t',
      '45',
      '-vf',
      `fps=${fpsFilter},scale=640:-2`,
      '-frames:v',
      '6',
      framePattern,
    ]);

    const files = fs
      .readdirSync(workDir)
      .filter((f) => f.startsWith('frame_') && f.endsWith('.png'))
      .sort()
      .slice(0, 6);

    for (const fname of files) {
      const fp = assertInsideTempDir(path.join(workDir, fname));
      framePaths.push(fp);
      framesBase64.push(fs.readFileSync(fp).toString('base64'));
    }
  }

  const telemetry: SignalTelemetry = {
    durationSec: Number(pythonMetrics.durationSec ?? durationSec ?? 0),
    sampleRateHz: Number(pythonMetrics.sampleRateHz ?? (audioStream?.sample_rate ? Number(audioStream.sample_rate) : 24000)),
    channels: Number(pythonMetrics.channels ?? audioStream?.channels ?? 1),
    hasAudio: Boolean(audioStream),
    hasVideo: Boolean(videoStream),
    videoResolution: videoStream?.width && videoStream?.height ? `${videoStream.width}x${videoStream.height}` : null,
    videoFps,
    extractedFrameCount: framesBase64.length,
    rmsDb: Number(pythonMetrics.rmsDb ?? -60),
    peakAmplitude: Number(pythonMetrics.peakAmplitude ?? 0),
    crestFactor: Number(pythonMetrics.crestFactor ?? 0),
    zeroCrossingRate: Number(pythonMetrics.zeroCrossingRate ?? 0),
    zcrVariance: Number(pythonMetrics.zcrVariance ?? 0),
    silenceRatio: Number(pythonMetrics.silenceRatio ?? 0),
    digitalSilenceRatio: Number(pythonMetrics.digitalSilenceRatio ?? 0),
    highFreqEnergyRatio: Number(pythonMetrics.highFreqEnergyRatio ?? 0),
    f0MeanHz: Number(pythonMetrics.f0MeanHz ?? 0),
    f0StdDevHz: Number(pythonMetrics.f0StdDevHz ?? 0),
    pitchJitterPercent: Number(pythonMetrics.pitchJitterPercent ?? 0),
    spectralCentroidProxyHz: Number(pythonMetrics.spectralCentroidProxyHz ?? 0),
    energyEnvelope: Array.isArray(pythonMetrics.energyEnvelope)
      ? (pythonMetrics.energyEnvelope as number[])
      : [],
  };

  void originalMimeType;
  return {
    workDir,
    wavPath,
    wavBase64,
    framePaths,
    framesBase64,
    telemetry,
  };
}

/**
 * Generates a real acoustic WAV fixture on disk using Python stdlib wave/struct
 * so users can run the full FFmpeg -> Python DSP -> Gemini pipeline on a test
 * synthetic harmonic signal or speech-like modulated tone without needing an external file.
 */
export async function generateAcousticTestFixture(
  preset: 'synthetic_harmonic' | 'natural_modulated'
): Promise<string> {
  const filename = `fixture_${preset}_${crypto.randomBytes(4).toString('hex')}.wav`;
  const outPath = assertInsideTempDir(path.join(UPLOAD_ROOT, filename));

  const script =
    preset === 'synthetic_harmonic'
      ? `
import math, struct, wave
sr = 16000
dur = 4.0
frames = bytearray()
for i in range(int(sr * dur)):
    t = i / sr
    # Unnaturally steady pitch carrier + abrupt quantized envelope mimicking flat vocoder output
    gate = 1.0 if int(t * 3) % 2 == 0 else 0.05
    val = gate * (0.55 * math.sin(2*math.pi*165.0*t) + 0.25 * math.sin(2*math.pi*330.0*t) + 0.12 * math.sin(2*math.pi*495.0*t))
    frames.extend(struct.pack('<h', max(-32767, min(32767, int(val * 22000)))))
with wave.open(${JSON.stringify(outPath)}, 'wb') as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(bytes(frames))
`
      : `
import math, random, struct, wave
sr = 16000
dur = 4.0
random.seed(42)
frames = bytearray()
for i in range(int(sr * dur)):
    t = i / sr
    # Organic frequency jitter, breath pauses, and broadband aspiration noise
    f0 = 138.0 + 18.0 * math.sin(2*math.pi*1.3*t) + 4.0 * math.sin(2*math.pi*5.2*t)
    env = max(0.0, math.sin(2*math.pi*0.7*t))
    breath = random.uniform(-0.04, 0.04)
    val = env * (0.45 * math.sin(2*math.pi*f0*t) + 0.2 * math.sin(2*math.pi*2*f0*t)) + breath
    frames.extend(struct.pack('<h', max(-32767, min(32767, int(val * 20000)))))
with wave.open(${JSON.stringify(outPath)}, 'wb') as wf:
    wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr); wf.writeframes(bytes(frames))
`;

  await execFileAsync('python3', ['-c', script]);
  return outPath;
}

export function cleanupTempPaths(paths: Array<string | null | undefined>) {
  for (const p of paths) {
    if (!p) continue;
    try {
      const safe = assertInsideTempDir(p);
      if (fs.existsSync(safe)) {
        fs.rmSync(safe, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
