import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  History,
  Home,
  LogOut,
  PhoneCall,
  Plus,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  apiAckAlert,
  apiAddFamilyMember,
  apiDeleteCase,
  apiDeleteFamilyMember,
  apiDownloadReport,
  apiGetAlerts,
  apiGetCases,
  apiGetFamilyMembers,
  apiGetSummary,
  apiPurgeAnalyzedHistory,
} from '../lib/api';
import type {
  AuthUser,
  DashboardSummary,
  DetectionCase,
  FamilyMember,
  SecurityAlert,
} from '../types/trustx';
import { ForensicReportView } from './ForensicReportView';
import { LiveStreamAnalyzer } from './LiveStreamAnalyzer';
import { MediaUploadAnalyzer } from './MediaUploadAnalyzer';

interface FamilyAppProps {
  user: AuthUser;
  token: string;
  onLogout: () => void;
}

type FamilyTab = 'home' | 'analyze' | 'live' | 'circle' | 'history';

export const FamilyApp: React.FC<FamilyAppProps> = ({ user, token, onLogout }) => {
  const [activeTab, setActiveTab] = useState<FamilyTab>('home');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [cases, setCases] = useState<DetectionCase[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [selectedCase, setSelectedCase] = useState<DetectionCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add Family Member form state
  const [memberName, setMemberName] = useState('');
  const [memberRel, setMemberRel] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberCodeword, setMemberCodeword] = useState('');
  const [memberNote, setMemberNote] = useState('');
  const [savingMember, setSavingMember] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sum, caseList, alertList, memberList] = await Promise.all([
        apiGetSummary(token, 'family'),
        apiGetCases(token, 'family'),
        apiGetAlerts(token, 'family'),
        apiGetFamilyMembers(token),
      ]);
      setSummary(sum);
      setCases(caseList);
      setAlerts(alertList);
      setMembers(memberList);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Family Protection data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const handleCaseCreated = (created: DetectionCase) => {
    setSelectedCase(created);
    setActiveTab('history');
    loadData();
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMember(true);
    setErrorMsg(null);
    try {
      await apiAddFamilyMember(token, {
        name: memberName,
        relationship: memberRel,
        trustedPhone: memberPhone,
        verificationCodeword: memberCodeword,
        voiceProfileNote: memberNote,
      });
      setMemberName('');
      setMemberRel('');
      setMemberPhone('');
      setMemberCodeword('');
      setMemberNote('');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add family member.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleDeleteMember = async (id: number) => {
    try {
      await apiDeleteFamilyMember(token, id);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove family member.');
    }
  };

  const handleAckAlert = async (alertId: number) => {
    try {
      await apiAckAlert(token, alertId);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to acknowledge alert.');
    }
  };

  const handleDeleteCase = async (caseId: number) => {
    try {
      await apiDeleteCase(token, caseId);
      setSelectedCase(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete case.');
    }
  };

  const handlePurgeHistory = async () => {
    try {
      await apiPurgeAnalyzedHistory(token);
      setSelectedCase(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to purge analyzed history.');
    }
  };

  const findTrustedPhoneForSubject = (subjectName: string) => {
    const match = members.find((m) => m.name.toLowerCase() === subjectName.toLowerCase());
    return match?.trustedPhone ?? null;
  };

  const navItems: Array<{ id: FamilyTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'analyze', label: 'Analyze', icon: Upload },
    { id: 'live', label: 'Live Call', icon: Radio },
    { id: 'circle', label: 'Family', icon: Users },
    { id: 'history', label: 'Reports', icon: History },
  ];

  return (
    <div className="min-h-screen bg-[#070D19] text-slate-100 pb-20 lg:pb-0 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-800 lg:bg-[#0A1120] lg:p-5 shrink-0 no-print">
        <div className="flex items-center justify-between">
          <div>
            <div className="font-display text-lg font-bold tracking-tight text-white">TRUSTX AI</div>
            <div className="text-xs text-cyan-400">Family Protection</div>
          </div>
        </div>

        <nav className="mt-8 space-y-1.5 flex-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'history') setSelectedCase(null);
                }}
                className={`w-full flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors min-h-[44px] whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/20 text-cyan-300 border border-blue-500/30'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 pt-4 space-y-3">
          <div className="text-xs">
            <div className="font-medium text-white truncate">{user.name}</div>
            <div className="text-slate-400 truncate">{user.organization}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors min-h-[40px]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header (<= 56px) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-800 bg-[#0A1120]/95 px-4 backdrop-blur-md lg:hidden no-print">
        <div className="font-display text-base font-bold tracking-tight text-white">TRUSTX AI</div>
        <div className="text-xs font-medium text-cyan-400 truncate max-w-[140px]">Family Circle</div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Sign out"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl mx-auto w-full space-y-6">
        {/* Desktop Top Header */}
        <div className="hidden lg:flex items-center justify-between border-b border-slate-800/80 pb-4 no-print">
          <div>
            <h1 className="text-2xl font-bold text-white">
              {activeTab === 'home' && 'Family Shield Overview'}
              {activeTab === 'analyze' && 'Analyze Voice & Video Recording'}
              {activeTab === 'live' && 'Live Authorized Call Inspection'}
              {activeTab === 'circle' && 'Trusted Family Circle'}
              {activeTab === 'history' && (selectedCase ? 'Forensic Detection Report' : 'Detection History & Reports')}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Detect AI voice cloning and video impersonation before sending money or sharing private codes
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedCase(null);
              setActiveTab('analyze');
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors min-h-[40px] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Check Suspicious Call
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-900/70 bg-rose-950/40 p-4 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* TAB: HOME */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            {/* Summary KPI Row */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-4">
                <div className="text-xs text-slate-400">Protected Members</div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                  {members.length}
                </div>
                <div className="mt-1 text-xs text-cyan-400">Verified callbacks set</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-4">
                <div className="text-xs text-slate-400">Total Checks Run</div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                  {summary?.totalCases ?? 0}
                </div>
                <div className="mt-1 text-xs text-slate-400">Audio &amp; video scans</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-4">
                <div className="text-xs text-slate-400">High-Risk Alerts</div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-rose-400">
                  {summary?.highRiskCases ?? 0}
                </div>
                <div className="mt-1 text-xs text-rose-300/80">Impersonation warnings</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-4">
                <div className="text-xs text-slate-400">Unread Alerts</div>
                <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-amber-400">
                  {summary?.unacknowledgedAlerts ?? 0}
                </div>
                <div className="mt-1 text-xs text-slate-400">Requires callback check</div>
              </div>
            </div>

            {/* Active Alerts & Quick Actions */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <Bell className="h-4 w-4 text-cyan-400" />
                    Suspicious Communication Alerts
                  </h2>
                </div>

                {loading ? (
                  <div className="space-y-3">
                    <div className="h-20 rounded-lg bg-slate-900 animate-pulse" />
                    <div className="h-20 rounded-lg bg-slate-900 animate-pulse" />
                  </div>
                ) : alerts.length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-6 text-center text-sm text-slate-400">
                    No suspicious alerts at this time. Use Analyze or Live Call to check a communication.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {alerts.map((alert) => {
                      const linkedCase = cases.find((c) => c.id === alert.caseId);
                      return (
                        <div
                          key={alert.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-white">
                              {alert.severity === 'High' ? (
                                <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                              ) : (
                                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                              )}
                              <span>{alert.title}</span>
                            </div>
                            <span className="font-mono text-xs text-slate-400 shrink-0">
                              {alert.caseCode}
                            </span>
                          </div>
                          <p className="text-xs leading-relaxed text-slate-300">{alert.message}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-slate-500 tabular-nums">
                              {new Date(alert.createdAt).toLocaleString()}
                            </span>
                            <div className="flex items-center gap-2">
                              {linkedCase && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCase(linkedCase);
                                    setActiveTab('history');
                                  }}
                                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-slate-800 min-h-[36px]"
                                >
                                  Inspect Report
                                </button>
                              )}
                              {!alert.acknowledged && (
                                <button
                                  type="button"
                                  onClick={() => handleAckAlert(alert.id)}
                                  className="rounded-lg bg-blue-600/20 border border-blue-500/40 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-600/30 min-h-[36px]"
                                >
                                  Mark Verified
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Quick Family Callback Directory */}
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">Safe Callback Directory</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('circle')}
                    className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    Manage Circle
                  </button>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  If someone calls urgently asking for money, hang up and dial their trusted number below and ask for
                  your family codeword.
                </p>

                <div className="space-y-3">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {m.avatarUrl ? (
                          <img
                            src={m.avatarUrl}
                            alt={m.name}
                            referrerPolicy="no-referrer"
                            className="h-11 w-11 rounded-xl object-cover border border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 font-display text-sm font-semibold text-cyan-300 shrink-0">
                            {m.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">{m.name}</div>
                          <div className="text-xs text-slate-400 truncate">
                            {m.relationship} · Codeword: <span className="text-cyan-300 font-mono">{m.verificationCodeword}</span>
                          </div>
                        </div>
                      </div>
                      <a
                        href={`tel:${m.trustedPhone.replace(/[^+\d]/g, '')}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-800/70 bg-cyan-950/40 px-3 py-2 text-xs font-mono text-cyan-200 hover:bg-cyan-900/50 shrink-0 min-h-[40px]"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{m.trustedPhone}</span>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB: ANALYZE UPLOAD */}
        {activeTab === 'analyze' && (
          <MediaUploadAnalyzer
            token={token}
            moduleType="family"
            familyMembers={members}
            onAnalysisComplete={handleCaseCreated}
          />
        )}

        {/* TAB: LIVE STREAM */}
        {activeTab === 'live' && (
          <LiveStreamAnalyzer
            token={token}
            moduleType="family"
            defaultSubjectName={members[0]?.name ?? 'Robert Chen'}
            defaultSubjectRole={members[0]?.relationship ?? 'Father'}
            trustedPhone={members[0]?.trustedPhone ?? '+1 (555) 318-7741'}
            onCaseSaved={() => loadData()}
          />
        )}

        {/* TAB: FAMILY CIRCLE */}
        {activeTab === 'circle' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-7 space-y-4">
              <h2 className="text-base font-semibold text-white">Protected Family Members</h2>
              {members.length === 0 ? (
                <p className="text-sm text-slate-400">No family members registered yet.</p>
              ) : (
                <div className="space-y-3">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3">
                        {m.avatarUrl ? (
                          <img
                            src={m.avatarUrl}
                            alt={m.name}
                            referrerPolicy="no-referrer"
                            className="h-12 w-12 rounded-xl object-cover border border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 font-display text-sm font-semibold text-cyan-300 shrink-0">
                            {m.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="text-sm font-semibold text-white">
                            {m.name} <span className="text-xs font-normal text-slate-400">· {m.relationship}</span>
                          </div>
                          <div className="mt-1 text-xs font-mono text-cyan-300">
                            Trusted Phone: {m.trustedPhone} · Codeword: {m.verificationCodeword}
                          </div>
                          {m.voiceProfileNote && (
                            <p className="mt-1.5 text-xs text-slate-400">{m.voiceProfileNote}</p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteMember(m.id)}
                        className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-rose-300 hover:bg-rose-950/40 min-h-[40px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleAddMember}
              className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 lg:col-span-5 space-y-4"
            >
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-cyan-400" />
                Add Family Member
              </h3>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  placeholder="e.g., David Chen"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Relationship</label>
                  <input
                    type="text"
                    required
                    value={memberRel}
                    onChange={(e) => setMemberRel(e.target.value)}
                    placeholder="Brother"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Codeword</label>
                  <input
                    type="text"
                    required
                    value={memberCodeword}
                    onChange={(e) => setMemberCodeword(e.target.value)}
                    placeholder="Maple-Ridge-72"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Verified Callback Phone</label>
                <input
                  type="text"
                  required
                  value={memberPhone}
                  onChange={(e) => setMemberPhone(e.target.value)}
                  placeholder="+1 (555) 489-1120"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Voice / Verification Note</label>
                <textarea
                  rows={2}
                  value={memberNote}
                  onChange={(e) => setMemberNote(e.target.value)}
                  placeholder="Optional baseline speech cues or callback rule"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingMember}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors min-h-[44px]"
              >
                {savingMember ? 'Saving...' : 'Save to Family Circle'}
              </button>
            </form>
          </div>
        )}

        {/* TAB: HISTORY & REPORTS */}
        {activeTab === 'history' && (
          <div className="space-y-5">
            {selectedCase ? (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setSelectedCase(null)}
                  className="inline-flex items-center gap-2 text-sm font-medium text-cyan-400 hover:text-cyan-300 no-print"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to Detection History
                </button>
                <ForensicReportView
                  caseItem={selectedCase}
                  trustedCallbackPhone={findTrustedPhoneForSubject(selectedCase.subjectName)}
                  onDownloadReport={async (fmt) => {
                    try {
                      await apiDownloadReport(token, selectedCase.id, selectedCase.caseCode, fmt);
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Failed to download report.');
                    }
                  }}
                  onDeleteCase={() => handleDeleteCase(selectedCase.id)}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Detection History</h2>
                    <p className="text-xs text-slate-400">
                      Review previous analyses or clear non-reference submissions for privacy.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePurgeHistory}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 min-h-[40px]"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    Purge My Uploaded History
                  </button>
                </div>

                {cases.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    No detection records yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/80">
                    {cases.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCase(c)}
                        className="w-full py-4 text-left flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-900/50 px-2 rounded-lg transition-colors"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span className="font-mono text-cyan-400">{c.caseCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{c.isDemoReference ? 'Sample Reference' : 'Live Analyzed'}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{new Date(c.createdAt).toLocaleDateString()}</span>
                          </div>
                          <div className="text-sm font-semibold text-white truncate">{c.title}</div>
                          <div className="text-xs text-slate-400">
                            {c.subjectName} · {c.voiceResult.prediction}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums ${
                              c.riskCategory === 'High'
                                ? 'text-rose-400'
                                : c.riskCategory === 'Medium'
                                  ? 'text-amber-400'
                                  : 'text-emerald-400'
                            }`}
                          >
                            {c.riskCategory === 'High' ? (
                              <ShieldAlert className="h-4 w-4" />
                            ) : c.riskCategory === 'Medium' ? (
                              <AlertTriangle className="h-4 w-4" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4" />
                            )}
                            {c.overallRiskScore}/100 ({c.riskCategory})
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Mobile Fixed Bottom Thumb Navigation Bar (5 destinations, >=44px hitboxes) */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-800 bg-[#0A1120]/95 backdrop-blur-md lg:hidden no-print">
        <div className="grid grid-cols-5 h-16 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'history') setSelectedCase(null);
                }}
                className={`flex flex-col items-center justify-center min-h-[44px] ${
                  active ? 'text-cyan-400' : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="mt-1 text-[10px] font-medium tracking-tight">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
