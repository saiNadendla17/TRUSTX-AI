import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Mic,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { apiAnalyzeLiveSegment, type LiveSegmentResponse } from '../lib/api';
import type { DetectionCase, ModuleType } from '../types/trustx';

interface LiveStreamAnalyzerProps {
  token: string;
  moduleType: ModuleType;
  defaultSubjectName: string;
  defaultSubjectRole: string;
  trustedPhone?: string | null;
  onCaseSaved?: (saved: DetectionCase) => void;
}

export const LiveStreamAnalyzer: React.FC<LiveStreamAnalyzerProps> = ({
  token,
  moduleType,
  defaultSubjectName,
  defaultSubjectRole,
  trustedPhone,
  onCaseSaved,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcLocalRef = useRef<RTCPeerConnection | null>(null);
  const pcRemoteRef = useRef<RTCPeerConnection | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const loopActiveRef = useRef(false);

  const [consentChecked, setConsentChecked] = useState(false);
  const [subjectName, setSubjectName] = useState(defaultSubjectName);
  const [streaming, setStreaming] = useState(false);
  const [analyzingSegment, setAnalyzingSegment] = useState(false);
  const [webrtcState, setWebrtcState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [segmentCount, setSegmentCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<LiveSegmentResponse['liveAssessment'] | null>(null);
  const [streamMode, setStreamMode] = useState<'camera_mic' | 'audio_only'>('camera_mic');

  useEffect(() => {
    setSubjectName(defaultSubjectName);
  }, [defaultSubjectName]);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  const stopStream = () => {
    loopActiveRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (pcLocalRef.current) {
      pcLocalRef.current.close();
      pcLocalRef.current = null;
    }
    if (pcRemoteRef.current) {
      pcRemoteRef.current.close();
      pcRemoteRef.current = null;
    }
    setStreaming(false);
    setWebrtcState('idle');
  };

  const setupWebRTCLoopback = async (localStream: MediaStream): Promise<MediaStream> => {
    setWebrtcState('connecting');
    const pc1 = new RTCPeerConnection();
    const pc2 = new RTCPeerConnection();
    pcLocalRef.current = pc1;
    pcRemoteRef.current = pc2;

    const remoteStream = new MediaStream();

    pc1.onicecandidate = (e) => {
      if (e.candidate) {
        pc2.addIceCandidate(e.candidate).catch(() => {});
      }
    };
    pc2.onicecandidate = (e) => {
      if (e.candidate) {
        pc1.addIceCandidate(e.candidate).catch(() => {});
      }
    };
    pc2.ontrack = (e) => {
      e.streams[0]?.getTracks().forEach((t) => remoteStream.addTrack(t));
    };

    localStream.getTracks().forEach((track) => pc1.addTrack(track, localStream));

    const offer = await pc1.createOffer();
    await pc1.setLocalDescription(offer);
    await pc2.setRemoteDescription(offer);
    const answer = await pc2.createAnswer();
    await pc2.setLocalDescription(answer);
    await pc1.setRemoteDescription(answer);

    setWebrtcState('connected');
    return remoteStream;
  };

  const captureAndAnalyzeSlice = (stream: MediaStream, saveThisSlice: boolean) => {
    if (!loopActiveRef.current) return;

    const liveAudioTracks = stream.getAudioTracks().filter((t) => t.readyState === 'live');
    const liveVideoTracks = stream.getVideoTracks().filter((t) => t.readyState === 'live');
    if (liveAudioTracks.length === 0 && liveVideoTracks.length === 0) {
      setErrorMsg('No active audio or video tracks found in stream.');
      stopStream();
      return;
    }

    const hasVideo = liveVideoTracks.length > 0;
    const mimeCandidates = hasVideo
      ? ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

    const supportedMime =
      typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
        ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
        : '';

    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    recorderRef.current = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      if (chunks.length === 0) {
        if (loopActiveRef.current) {
          setTimeout(() => captureAndAnalyzeSlice(stream, false), 600);
        }
        return;
      }

      const actualMime = recorder.mimeType || supportedMime || (hasVideo ? 'video/webm' : 'audio/webm');
      const blob = new Blob(chunks, { type: actualMime });

      if (blob.size < 512) {
        setErrorMsg('Captured live segment was too short or empty. Keep microphone active and try again.');
        if (loopActiveRef.current) {
          setTimeout(() => captureAndAnalyzeSlice(stream, false), 1000);
        }
        return;
      }

      const ext = actualMime.includes('mp4')
        ? 'mp4'
        : actualMime.includes('ogg')
          ? 'ogg'
          : 'webm';

      const formData = new FormData();
      formData.append('segment', blob, `live_segment_${Date.now()}.${ext}`);
      formData.append('consentRecorded', 'true');
      formData.append('moduleType', moduleType);
      formData.append('subjectName', subjectName || defaultSubjectName);
      formData.append('subjectRole', defaultSubjectRole);
      if (trustedPhone) formData.append('trustedPhone', trustedPhone);
      if (saveThisSlice) formData.append('saveCase', 'true');

      setAnalyzingSegment(true);
      try {
        const res = await apiAnalyzeLiveSegment(token, formData);
        setLatestResult(res.liveAssessment);
        setSegmentCount((c) => c + 1);
        setErrorMsg(null);
        if (res.savedCase && onCaseSaved) {
          onCaseSaved(res.savedCase);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Segment analysis failed.');
      } finally {
        setAnalyzingSegment(false);
        if (loopActiveRef.current) {
          setTimeout(() => captureAndAnalyzeSlice(stream, false), 600);
        }
      }
    };

    recorder.start(500);
    setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    }, 4500);
  };

  const handleStartLiveStream = async () => {
    setErrorMsg(null);
    if (!consentChecked) {
      setErrorMsg('Please confirm caller/participant recording consent before starting capture.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Browser MediaDevices API is unavailable in this context.');
      return;
    }

    try {
      const constraints =
        streamMode === 'camera_mic'
          ? { audio: true, video: { width: 640, height: 360 } }
          : { audio: true, video: false };

      let mediaStream: MediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        // Fallback to audio-only if camera permission/hardware unavailable
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        setStreamMode('audio_only');
      }

      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }

      await setupWebRTCLoopback(mediaStream);
      loopActiveRef.current = true;
      setStreaming(true);
      setSegmentCount(0);
      captureAndAnalyzeSlice(mediaStream, true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Camera/microphone permission denied or unavailable: ${err.message}`
          : 'Unable to access microphone or camera.'
      );
      stopStream();
    }
  };

  const handleClearSession = () => {
    stopStream();
    setLatestResult(null);
    setSegmentCount(0);
    setErrorMsg(null);
  };

  const riskBadgeClass =
    latestResult?.riskCategory === 'High'
      ? 'text-rose-400 border-rose-800/70 bg-rose-950/30'
      : latestResult?.riskCategory === 'Medium'
        ? 'text-amber-400 border-amber-800/70 bg-amber-950/30'
        : 'text-emerald-400 border-emerald-800/70 bg-emerald-950/30';

  return (
    <div className="space-y-5">
      {/* Scope & Privacy Disclosure */}
      <div className="rounded-xl border border-cyan-900/60 bg-[#0D1628] p-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">
              Authorized In-App WebRTC Stream Inspection
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              Captures authorized in-app camera and microphone segments with explicit consent and inspects rolling
              4.5-second slices via FFmpeg, Python DSP, and Gemini AI. External apps (WhatsApp, Instagram, cellular)
              cannot be intercepted by browsers and require approved enterprise VoIP/SIP bridges.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStreamMode('camera_mic')}
              disabled={streaming}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors min-h-[40px] ${
                streamMode === 'camera_mic'
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              Video + Audio
            </button>
            <button
              type="button"
              onClick={() => setStreamMode('audio_only')}
              disabled={streaming}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors min-h-[40px] ${
                streamMode === 'audio_only'
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              Audio Only
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Live Video Preview & Controls */}
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Radio className="h-4 w-4 text-cyan-400" />
              WebRTC Authorized Media Feed
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-300 font-mono">
              {streaming && (
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
              )}
              <span>
                {webrtcState === 'connected'
                  ? 'WebRTC Connected'
                  : webrtcState === 'connecting'
                    ? 'Connecting...'
                    : 'Standby'}
              </span>
            </div>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950 flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={`h-full w-full object-cover ${streaming && streamMode === 'camera_mic' ? 'block' : 'hidden'}`}
            />
            {(!streaming || streamMode === 'audio_only') && (
              <div className="flex flex-col items-center gap-2 px-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-800 bg-slate-900">
                  {streamMode === 'audio_only' ? (
                    <Volume2 className="h-5 w-5 text-cyan-400" />
                  ) : (
                    <Camera className="h-5 w-5 text-slate-400" />
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {streaming
                    ? 'Audio-only WebRTC stream active — capturing 4.5s speech windows'
                    : 'Grant camera & microphone permission below to begin live inspection'}
                </p>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Caller / Subject Name
            </label>
            <input
              type="text"
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              disabled={streaming}
              placeholder="Enter caller or executive name"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              disabled={streaming}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-cyan-500"
            />
            <span className="text-xs leading-relaxed text-slate-300">
              I confirm all call participants have given explicit authorization to analyze short audio/video segments.
              Media buffers are discarded immediately after risk scoring.
            </span>
          </label>

          {errorMsg && (
            <div className="rounded-lg border border-rose-900/70 bg-rose-950/40 p-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            {!streaming ? (
              <button
                type="button"
                onClick={handleStartLiveStream}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors min-h-[44px]"
              >
                <Radio className="h-4 w-4" />
                Start Authorized Live Stream
              </button>
            ) : (
              <button
                type="button"
                onClick={stopStream}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-500 transition-colors min-h-[44px]"
              >
                <Square className="h-4 w-4" />
                Stop Live Capture
              </button>
            )}
            <button
              type="button"
              onClick={handleClearSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors min-h-[44px]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Buffer
            </button>
          </div>
        </div>

        {/* Right: Real-Time Risk Telemetry */}
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-white">Real-Time Deepfake Telemetry</h4>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                Segments Analyzed: {segmentCount} {analyzingSegment ? '· Analyzing slice...' : ''}
              </span>
            </div>

            {latestResult ? (
              <div className="mt-4 space-y-4">
                <div className={`rounded-xl border p-4 ${riskBadgeClass}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      {latestResult.riskCategory === 'High' ? (
                        <ShieldAlert className="h-5 w-5" />
                      ) : latestResult.riskCategory === 'Medium' ? (
                        <AlertTriangle className="h-5 w-5" />
                      ) : (
                        <ShieldCheck className="h-5 w-5" />
                      )}
                      {latestResult.riskCategory} Risk Detected
                    </div>
                    <span className="font-mono text-2xl font-bold tabular-nums">
                      {latestResult.overallRiskScore}/100
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed opacity-90">
                    {latestResult.explanationSummary}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-slate-400">Voice Risk</div>
                    <div className="mt-1 font-mono text-base font-semibold tabular-nums text-white">
                      {latestResult.voiceResult.score}/100
                    </div>
                    <div className="mt-0.5 truncate text-slate-400">
                      {latestResult.voiceResult.prediction}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-slate-400">Video Risk</div>
                    <div className="mt-1 font-mono text-base font-semibold tabular-nums text-white">
                      {latestResult.videoResult ? `${latestResult.videoResult.score}/100` : 'Audio-Only'}
                    </div>
                    <div className="mt-0.5 truncate text-slate-400">
                      {latestResult.videoResult ? latestResult.videoResult.prediction : 'No video track'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                    <div className="text-slate-400">AV Sync</div>
                    <div className="mt-1 font-mono text-base font-semibold tabular-nums text-white">
                      {latestResult.videoResult ? `${latestResult.avConsistency.score}/100` : 'N/A'}
                    </div>
                    <div className="mt-0.5 truncate text-slate-400">
                      {latestResult.avConsistency.syncStatus}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5">
                  <div className="text-xs font-semibold text-slate-300">Observed Indicators</div>
                  <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                    {[
                      ...latestResult.voiceResult.indicators.slice(0, 2),
                      ...(latestResult.videoResult?.indicators.slice(0, 2) ?? []),
                    ].map((ind, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
                        <span>{ind}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {latestResult.recommendedActions.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5">
                    <div className="text-xs font-semibold text-cyan-300">Immediate Next Step</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-200">
                      {latestResult.recommendedActions[0]}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-6 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-950/40 p-6 text-center">
                <Radio className="h-8 w-8 text-slate-500" />
                <p className="mt-3 text-sm font-medium text-slate-300">
                  {analyzingSegment
                    ? 'Inspecting first live stream segment...'
                    : 'Awaiting live stream capture'}
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500">
                  Once started, TRUSTX AI captures 4.5-second audio/video windows and updates deepfake indicators in real time.
                </p>
              </div>
            )}
          </div>

          <div className="border-t border-slate-800 pt-3 text-xs text-slate-500 flex items-center justify-between">
            <span>Engine: {latestResult?.analysisEngine ?? 'gemini-4-hydrogen + ffmpeg/python-dsp'}</span>
            <span>No raw stream stored</span>
          </div>
        </div>
      </div>
    </div>
  );
};
