import React, { useRef, useState } from 'react';
import {
  FileAudio,
  FileVideo,
  FlaskConical,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiAnalyzeMediaFile, apiAnalyzeSampleFixture } from '../lib/api';
import type { DetectionCase, FamilyMember, ModuleType } from '../types/trustx';

interface MediaUploadAnalyzerProps {
  token: string;
  moduleType: ModuleType;
  familyMembers?: FamilyMember[];
  onAnalysisComplete: (result: DetectionCase) => void;
}

export const MediaUploadAnalyzer: React.FC<MediaUploadAnalyzerProps> = ({
  token,
  moduleType,
  familyMembers = [],
  onAnalysisComplete,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [subjectName, setSubjectName] = useState(
    moduleType === 'family' ? (familyMembers[0]?.name ?? 'Robert Chen') : 'Arthur Sterling'
  );
  const [subjectRole, setSubjectRole] = useState(
    moduleType === 'family' ? (familyMembers[0]?.relationship ?? 'Father') : 'Chief Financial Officer'
  );
  const [trustedPhone, setTrustedPhone] = useState(
    moduleType === 'family' ? (familyMembers[0]?.trustedPhone ?? '+1 (555) 318-7741') : ''
  );
  const [contextNote, setContextNote] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [runningFixture, setRunningFixture] = useState<'synthetic_harmonic' | 'natural_modulated' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSelectFamilyMember = (memberIdStr: string) => {
    const member = familyMembers.find((m) => String(m.id) === memberIdStr);
    if (!member) return;
    setSubjectName(member.name);
    setSubjectRole(member.relationship);
    setTrustedPhone(member.trustedPhone);
  };

  const handleSubmitFile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedFile) {
      setErrorMsg('Please select an audio (WAV, MP3, M4A, WEBM) or video (MP4, WEBM, MOV) file.');
      return;
    }
    if (!consentChecked) {
      setErrorMsg('Explicit authorization and consent must be confirmed before uploading media.');
      return;
    }

    const formData = new FormData();
    formData.append('media', selectedFile);
    formData.append('moduleType', moduleType);
    formData.append('subjectName', subjectName.trim() || 'Unknown Caller');
    formData.append('subjectRole', subjectRole.trim() || 'Caller');
    if (trustedPhone.trim()) formData.append('trustedPhone', trustedPhone.trim());
    if (contextNote.trim()) formData.append('contextNote', contextNote.trim());
    formData.append('consentRecorded', 'true');

    setLoading(true);
    try {
      const created = await apiAnalyzeMediaFile(token, formData);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      onAnalysisComplete(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete media analysis.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunTestFixture = async (preset: 'synthetic_harmonic' | 'natural_modulated') => {
    setErrorMsg(null);
    setRunningFixture(preset);
    try {
      const created = await apiAnalyzeSampleFixture(token, {
        preset,
        moduleType,
        subjectName: subjectName.trim() || undefined,
        subjectRole: subjectRole.trim() || undefined,
        trustedPhone: trustedPhone.trim() || undefined,
      });
      onAnalysisComplete(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Test fixture analysis failed.');
    } finally {
      setRunningFixture(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <form
        onSubmit={handleSubmitFile}
        className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 md:p-6 space-y-5 lg:col-span-8"
      >
        <div>
          <h3 className="text-base font-semibold text-white">
            {moduleType === 'family'
              ? 'Analyze Suspicious Voice or Video Message'
              : 'Submit Suspicious Executive or Customer Recording'}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Supports WAV, MP3, M4A, OGG, WEBM, MP4, and MOV (max 35 MB). Uploaded media is analyzed via FFmpeg, Python
            acoustic DSP, and Gemini AI, then immediately discarded from temporary disk storage.
          </p>
        </div>

        {moduleType === 'family' && familyMembers.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Select Impersonated Family Member
            </label>
            <select
              onChange={(e) => handleSelectFamilyMember(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
              defaultValue={String(familyMembers[0].id)}
            >
              {familyMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.relationship}) — Trusted: {m.trustedPhone}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {moduleType === 'family' ? 'Claimed Caller Name' : 'Subject / Executive Name'}
            </label>
            <input
              type="text"
              required
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {moduleType === 'family' ? 'Relationship' : 'Role / Account Context'}
            </label>
            <input
              type="text"
              required
              value={subjectRole}
              onChange={(e) => setSubjectRole(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Trusted Callback Number (Optional)
            </label>
            <input
              type="text"
              value={trustedPhone}
              onChange={(e) => setTrustedPhone(e.target.value)}
              placeholder="+1 (555) 000-0000"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Context / Request Summary
            </label>
            <input
              type="text"
              value={contextNote}
              onChange={(e) => setContextNote(e.target.value)}
              placeholder={
                moduleType === 'family'
                  ? 'e.g., Urgent $4,800 transfer request'
                  : 'e.g., $285k wire override request'
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {/* File Drop Input */}
        <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/60 px-6 py-8 text-center cursor-pointer hover:border-cyan-500/70 transition-colors">
          <div className="flex items-center gap-3 text-slate-300">
            <FileAudio className="h-6 w-6 text-cyan-400" />
            <FileVideo className="h-6 w-6 text-blue-400" />
          </div>
          <span className="mt-3 text-sm font-medium text-white">
            {selectedFile ? selectedFile.name : 'Choose audio or video recording'}
          </span>
          <span className="mt-1 text-xs text-slate-400">
            {selectedFile
              ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Ready for inspection`
              : 'WAV, MP3, M4A, WEBM, MP4, or MOV'}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.wav,.mp3,.m4a,.ogg,.webm,.mp4,.mov"
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
        </label>

        <label className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 cursor-pointer">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-blue-600 focus:ring-cyan-500"
          />
          <span className="text-xs leading-relaxed text-slate-300">
            I confirm this recording was obtained legally with appropriate participant authorization. TRUSTX AI will not
            retain raw media files after generating the risk report.
          </span>
        </label>

        {errorMsg && (
          <div className="rounded-lg border border-rose-900/70 bg-rose-950/40 p-3 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors min-h-[44px]"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Running Audio, Video &amp; Sync Forensics...
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" />
              Run Deepfake Analysis
            </>
          )}
        </button>
      </form>

      {/* Right Column: Real Pipeline Verification Fixtures */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 md:p-6 space-y-5 lg:col-span-4 flex flex-col justify-between">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FlaskConical className="h-4 w-4 text-cyan-400" />
            Live Pipeline Test Signals
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Need to verify the real end-to-end backend right now without a local file? Generate a real PCM WAV acoustic
            signal on the server and run it through FFmpeg, Python DSP, and Gemini AI.
          </p>

          <div className="space-y-3">
            <button
              type="button"
              disabled={runningFixture !== null || loading}
              onClick={() => handleRunTestFixture('synthetic_harmonic')}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-left hover:bg-slate-800 transition-colors disabled:opacity-60"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                <span>Test Synthetic Harmonic Signal</span>
                {runningFixture === 'synthetic_harmonic' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Generates a quantized fixed-pitch carrier WAV to test synthetic artifact scoring.
              </p>
            </button>

            <button
              type="button"
              disabled={runningFixture !== null || loading}
              onClick={() => handleRunTestFixture('natural_modulated')}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-left hover:bg-slate-800 transition-colors disabled:opacity-60"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-cyan-300">
                <span>Test Modulated Acoustic Signal</span>
                {runningFixture === 'natural_modulated' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Generates an organically modulated frequency contour with broadband noise floor.
              </p>
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-xs text-slate-400 space-y-1.5">
          <div className="flex items-center gap-1.5 font-medium text-slate-200">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Privacy-First Processing
          </div>
          <p className="leading-relaxed">
            Media files are processed in an isolated temporary directory and purged automatically as soon as the
            forensic scorecard is saved.
          </p>
        </div>
      </div>
    </div>
  );
};
