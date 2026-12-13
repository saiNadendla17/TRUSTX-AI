#!/usr/bin/env python3
"""
TRUSTX AI — Python Acoustic Signal Telemetry Extractor
Analyzes normalized mono PCM WAV audio using Python standard library to extract
deterministic forensic speech/vocoder metrics: RMS dB, crest factor, ZCR variance,
digital silence ratio, high-frequency energy ratio, and autocorrelation pitch (F0)
variation & jitter.
"""

import json
import math
import struct
import sys
import wave


def estimate_f0_autocorr(frame: list[float], sample_rate: int) -> float | None:
    n = len(frame)
    if n < 160:
        return None
    rms = math.sqrt(sum(x * x for x in frame) / n)
    if rms < 0.02:
        return None

    min_lag = max(1, int(sample_rate / 360.0))  # up to 360 Hz
    max_lag = min(n // 2, int(sample_rate / 65.0))  # down to 65 Hz
    if max_lag <= min_lag:
        return None

    energy0 = sum(x * x for x in frame)
    if energy0 <= 1e-9:
        return None

    best_lag = -1
    best_corr = 0.0
    # Step by 2 samples on high sample rates for fast O(N*L) performance
    step = 2 if sample_rate >= 20000 else 1
    for lag in range(min_lag, max_lag, step):
        dot = 0.0
        for i in range(0, n - lag, step):
            dot += frame[i] * frame[i + lag]
        norm_corr = (dot * step) / energy0
        if norm_corr > best_corr:
            best_corr = norm_corr
            best_lag = lag

    if best_corr >= 0.48 and best_lag > 0:
        return sample_rate / float(best_lag)
    return None


def analyze_wav(wav_path: str) -> dict:
    with wave.open(wav_path, "rb") as wf:
        channels = wf.getnchannels()
        sample_width = wf.getsampwidth()
        sample_rate = wf.getframerate()
        n_frames = wf.getnframes()
        raw_bytes = wf.readframes(n_frames)

    if sample_width != 2:
        raise ValueError(f"Expected 16-bit PCM WAV, got {sample_width * 8}-bit")

    total_samples = len(raw_bytes) // 2
    if total_samples == 0:
        raise ValueError("Audio stream contains zero samples")

    samples_raw = struct.unpack(f"<{total_samples}h", raw_bytes)
    if channels > 1:
        samples = [
            sum(samples_raw[i : i + channels]) / (channels * 32768.0)
            for i in range(0, total_samples, channels)
        ]
    else:
        samples = [s / 32768.0 for s in samples_raw]

    n = len(samples)
    duration_sec = round(n / float(sample_rate), 2)

    sum_sq = sum(x * x for x in samples)
    rms = math.sqrt(sum_sq / n) if n > 0 else 0.0
    rms_db = round(20.0 * math.log10(max(rms, 1e-9)), 2)
    peak = max(abs(x) for x in samples)
    crest_factor = round(peak / max(rms, 1e-9), 2)

    # First-difference energy ratio (high-frequency content proxy)
    diff_sq = 0.0
    for i in range(1, n):
        d = samples[i] - samples[i - 1]
        diff_sq += d * d
    high_freq_ratio = round(math.sqrt(diff_sq / max(1, n - 1)) / max(rms, 1e-9), 3)

    # Silence & near-zero digital silence checks
    silent_samples = 0
    digital_silent_samples = 0
    for x in samples:
        ax = abs(x)
        if ax < 0.015:
            silent_samples += 1
        if ax < 0.0008:
            digital_silent_samples += 1

    # Windowed ZCR and energy envelope (24 buckets)
    num_buckets = 24
    bucket_size = max(1, n // num_buckets)
    envelope = []
    zcr_windows = []

    for b in range(num_buckets):
        start = b * bucket_size
        end = min(n, start + bucket_size)
        chunk = samples[start:end]
        if not chunk:
            envelope.append(0.0)
            zcr_windows.append(0.0)
            continue

        chunk_rms = math.sqrt(sum(s * s for s in chunk) / len(chunk))
        envelope.append(round(min(100.0, chunk_rms * 250.0), 1))

        crossings = 0
        for i in range(1, len(chunk)):
            if (chunk[i - 1] >= 0 > chunk[i]) or (chunk[i - 1] < 0 <= chunk[i]):
                crossings += 1
        zcr = crossings / max(1, len(chunk) - 1)
        zcr_windows.append(zcr)

    mean_zcr = sum(zcr_windows) / max(1, len(zcr_windows))
    zcr_var = sum((z - mean_zcr) ** 2 for z in zcr_windows) / max(1, len(zcr_windows))
    spectral_centroid_proxy_hz = round(mean_zcr * (sample_rate / 2.0), 1)
    silence_ratio = round(silent_samples / max(1, n), 3)
    digital_silence_ratio = round(digital_silent_samples / max(1, n), 3)

    # Pitch (F0) contour & jitter across 40ms frames (capped at first 15s for speed)
    frame_len = max(160, int(sample_rate * 0.04))
    max_samples_f0 = min(n, sample_rate * 15)
    f0_values: list[float] = []
    for pos in range(0, max_samples_f0 - frame_len, frame_len):
        f0 = estimate_f0_autocorr(samples[pos : pos + frame_len], sample_rate)
        if f0 is not None:
            f0_values.append(f0)

    if f0_values:
        f0_mean = sum(f0_values) / len(f0_values)
        f0_std = math.sqrt(sum((v - f0_mean) ** 2 for v in f0_values) / len(f0_values))
        if len(f0_values) > 1:
            diffs = [abs(f0_values[i] - f0_values[i - 1]) for i in range(1, len(f0_values))]
            jitter_pct = (sum(diffs) / len(diffs)) / max(1.0, f0_mean) * 100.0
        else:
            jitter_pct = 0.0
    else:
        f0_mean = 0.0
        f0_std = 0.0
        jitter_pct = 0.0

    return {
        "durationSec": duration_sec,
        "sampleRateHz": sample_rate,
        "channels": channels,
        "rmsDb": rms_db,
        "peakAmplitude": round(peak, 4),
        "crestFactor": crest_factor,
        "zeroCrossingRate": round(mean_zcr, 4),
        "zcrVariance": round(zcr_var, 6),
        "silenceRatio": silence_ratio,
        "digitalSilenceRatio": digital_silence_ratio,
        "highFreqEnergyRatio": high_freq_ratio,
        "f0MeanHz": round(f0_mean, 1),
        "f0StdDevHz": round(f0_std, 1),
        "pitchJitterPercent": round(jitter_pct, 2),
        "spectralCentroidProxyHz": spectral_centroid_proxy_hz,
        "energyEnvelope": envelope,
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing wav_path argument"}))
        sys.exit(1)
    try:
        metrics = analyze_wav(sys.argv[1])
        print(json.dumps(metrics))
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(2)
