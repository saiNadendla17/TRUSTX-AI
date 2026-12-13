import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  PhoneCall,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Video,
  Volume2,
  Waves,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DetectionCase } from '../types/trustx';

interface ForensicReportViewProps {
  caseItem: DetectionCase;
  onDownloadReport: (format: 'txt' | 'json') => void;
  onDeleteCase?: () => void;
  trustedCallbackPhone?: string | null;
}

export const ForensicReportView: React.FC<ForensicReportViewProps> = ({
  caseItem,
  onDownloadReport,
  onDeleteCase,
  trustedCallbackPhone,
}) => {
  const riskColorClass =
    caseItem.riskCategory === 'High'
      ? 'text-rose-400'
      : caseItem.riskCategory === 'Medium'
        ? 'text-amber-400'
        : 'text-emerald-400';

  const riskBarColor =
    caseItem.riskCategory === 'High'
      ? 'bg-rose-500'
      : caseItem.riskCategory === 'Medium'
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  const envelopeData = (caseItem.signalTelemetry?.energyEnvelope ?? []).map((val, idx) => ({
    segment: `${idx + 1}`,
    energy: val,
  }));

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono text-cyan-400">{caseItem.caseCode}</span>
              <span aria-hidden="true">·</span>
              <span>{caseItem.isDemoReference ? 'Sample Reference Case' : 'Live AI Analyzed'}</span>
              <span aria-hidden="true">·</span>
              <span>{caseItem.analysisEngine}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{new Date(caseItem.createdAt).toLocaleString()}</span>
            </div>
            <h2 className="text-xl font-semibold text-white text-balance">{caseItem.title}</h2>
            <p className="text-sm text-slate-300">
              Subject: <span className="font-medium text-white">{caseItem.subjectName}</span> ({caseItem.subjectRole})
              {' · '}Source: {caseItem.channelSource}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
            <button
              type="button"
              onClick={() => onDownloadReport('txt')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export Report (.txt)
            </button>
            <button
              type="button"
              onClick={() => onDownloadReport('json')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5 text-blue-400" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors min-h-[40px] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 text-slate-300" />
              Print
            </button>
            {onDeleteCase && (
              <button
                type="button"
                onClick={onDeleteCase}
                title="Delete analysis record"
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-900/40 transition-colors min-h-[40px] whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>
        </div>

        {/* Overall Risk Score Strip */}
        <div className="mt-6 grid grid-cols-1 gap-5 border-t border-slate-800/80 pt-5 lg:grid-cols-3">
          <div className="flex items-center gap-4">
            {caseItem.subjectAvatarUrl && (
              <img
                src={caseItem.subjectAvatarUrl}
                alt={caseItem.subjectName}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-xl object-cover border border-slate-700 shrink-0"
              />
            )}
            <div>
              <div className="text-xs font-medium text-slate-400">Overall Fraud Risk Score</div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className={`text-3xl font-bold font-mono tabular-nums ${riskColorClass}`}>
                  {caseItem.overallRiskScore}
                </span>
                <span className="text-sm text-slate-500 font-mono">/ 100</span>
                <span className={`inline-flex items-center gap-1 text-sm font-semibold ${riskColorClass}`}>
                  {caseItem.riskCategory === 'High' ? (
                    <ShieldAlert className="h-4 w-4" />
                  ) : caseItem.riskCategory === 'Medium' ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {caseItem.riskCategory} Risk
                </span>
              </div>
              <div className="mt-2 h-2 w-48 overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-300 ${riskBarColor}`}
                  style={{ width: `${caseItem.overallRiskScore}%` }}
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-2">
            <div className="text-xs font-medium text-slate-400">Explainable Assessment Summary</div>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-200">{caseItem.explanationSummary}</p>
          </div>
        </div>
      </div>

      {/* Three-Modality Forensic Breakdown */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Voice Analysis */}
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Volume2 className="h-4 w-4 text-cyan-400" />
              Voice Deepfake Analysis
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-cyan-300">
              {caseItem.voiceResult.score}/100
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Verdict: <span className="text-slate-200 font-medium">{caseItem.voiceResult.prediction}</span>
            {' · '}Confidence <span className="font-mono tabular-nums">{caseItem.voiceResult.confidence}%</span>
          </div>
          <ul className="mt-4 space-y-2 border-t border-slate-800/80 pt-3 text-xs leading-relaxed text-slate-300">
            {caseItem.voiceResult.indicators.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Video Analysis */}
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Video className="h-4 w-4 text-blue-400" />
              Video Deepfake Analysis
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-blue-300">
              {caseItem.videoResult ? `${caseItem.videoResult.score}/100` : 'N/A'}
            </span>
          </div>
          {caseItem.videoResult ? (
            <>
              <div className="mt-2 text-xs text-slate-400">
                Verdict: <span className="text-slate-200 font-medium">{caseItem.videoResult.prediction}</span>
                {' · '}Confidence <span className="font-mono tabular-nums">{caseItem.videoResult.confidence}%</span>
              </div>
              <ul className="mt-4 space-y-2 border-t border-slate-800/80 pt-3 text-xs leading-relaxed text-slate-300">
                {caseItem.videoResult.indicators.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-4 text-xs leading-relaxed text-slate-400">
              Audio-only submission. Upload an MP4/WebM video file or start an authorized video call stream to inspect facial landmarks and frame blending.
            </p>
          )}
        </div>

        {/* Audio-Video Consistency */}
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Waves className="h-4 w-4 text-indigo-400" />
              Audio-Video Consistency
            </div>
            <span className="font-mono text-sm font-semibold tabular-nums text-indigo-300">
              {caseItem.videoResult ? `${caseItem.avConsistency.score}/100` : 'N/A'}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-400">
            Sync Status: <span className="text-slate-200 font-medium">{caseItem.avConsistency.syncStatus}</span>
          </div>
          <ul className="mt-4 space-y-2 border-t border-slate-800/80 pt-3 text-xs leading-relaxed text-slate-300">
            {caseItem.avConsistency.indicators.map((item, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-indigo-400 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Signal Telemetry Chart & Recommended Verification Steps */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Acoustic Energy Envelope &amp; DSP Telemetry</h3>
              <p className="text-xs text-slate-400">
                Extracted via FFmpeg + Python WAV signal inspector
              </p>
            </div>
            {caseItem.signalTelemetry && (
              <div className="flex flex-wrap gap-3 text-xs font-mono tabular-nums text-slate-300">
                <span>{caseItem.signalTelemetry.durationSec}s</span>
                <span>{caseItem.signalTelemetry.rmsDb} dBFS</span>
                <span>ZCR {caseItem.signalTelemetry.zeroCrossingRate}</span>
                <span>{caseItem.signalTelemetry.spectralCentroidProxyHz} Hz</span>
              </div>
            )}
          </div>

          {envelopeData.length > 0 ? (
            <div className="mt-4 h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={envelopeData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="trustxEnergyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.45} />
                      <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="segment" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="energy"
                    stroke="#22D3EE"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#trustxEnergyGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-4 flex h-40 items-center justify-center rounded-lg border border-slate-800/80 bg-slate-950/40 text-xs text-slate-400">
              No acoustic envelope telemetry recorded for this case.
            </div>
          )}

          {caseItem.signalTelemetry && (
            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-slate-400">F0 Pitch (Mean / SD)</div>
                <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                  {caseItem.signalTelemetry.f0MeanHz ?? 0} / {caseItem.signalTelemetry.f0StdDevHz ?? 0} Hz
                </div>
              </div>
              <div>
                <div className="text-slate-400">Pitch Jitter / Crest</div>
                <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                  {caseItem.signalTelemetry.pitchJitterPercent ?? 0}% / {caseItem.signalTelemetry.crestFactor}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Digital Silence Floor</div>
                <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                  {((caseItem.signalTelemetry.digitalSilenceRatio ?? 0) * 100).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-400">Keyframes Checked</div>
                <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                  {caseItem.signalTelemetry.extractedFrameCount}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Recommended Verification Steps */}
        <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Recommended Verification Protocol</h3>
            <p className="mt-1 text-xs text-slate-400">
              Out-of-band identity steps before approving any transfer or sensitive request.
            </p>
            <ol className="mt-4 space-y-3">
              {caseItem.recommendedActions.map((step, idx) => (
                <li key={idx} className="flex items-start gap-3 text-sm text-slate-200">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-blue-600/20 font-mono text-xs font-semibold text-cyan-300">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {trustedCallbackPhone && (
            <div className="mt-5 rounded-lg border border-cyan-900/60 bg-cyan-950/30 p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                <PhoneCall className="h-4 w-4" />
                Saved Trusted Callback Number
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-white tabular-nums">
                  {trustedCallbackPhone}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Pre-verified
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
