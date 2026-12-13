import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  apiUpdateCase,
} from '../lib/api';
import type {
  AuthUser,
  CaseStatus,
  DashboardSummary,
  DetectionCase,
  FamilyMember,
  SecurityAlert,
} from '../types/trustx';
import { FamilyCirclePanel } from './FamilyCirclePanel';
import { ForensicReportView } from './ForensicReportView';
import { LiveStreamAnalyzer } from './LiveStreamAnalyzer';
import { MediaUploadAnalyzer } from './MediaUploadAnalyzer';

interface BankDashboardProps {
  user: AuthUser;
  token: string;
  onLogout: () => void;
  onSwitchPortal?: () => void;
}

type BankNav = 'overview' | 'cases' | 'analyze' | 'live' | 'alerts' | 'family_circle';

export const BankDashboard: React.FC<BankDashboardProps> = ({ user, token, onLogout, onSwitchPortal }) => {
  const [activeNav, setActiveNav] = useState<BankNav>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [cases, setCases] = useState<DetectionCase[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [selectedCase, setSelectedCase] = useState<DetectionCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [riskFilter, setRiskFilter] = useState<string>('All');

  // Investigation edits
  const [editStatus, setEditStatus] = useState<CaseStatus>('Pending');
  const [editNotes, setEditNotes] = useState('');
  const [savingCase, setSavingCase] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sum, caseList, alertList, memberList] = await Promise.all([
        apiGetSummary(token, 'bank'),
        apiGetCases(token, 'bank'),
        apiGetAlerts(token, 'bank'),
        apiGetFamilyMembers(token),
      ]);
      setSummary(sum);
      setCases(caseList);
      setAlerts(alertList);
      setFamilyMembers(memberList);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Bank Security Operations data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [token]);

  useEffect(() => {
    if (selectedCase) {
      setEditStatus(selectedCase.caseStatus);
      setEditNotes(selectedCase.analystNotes);
      setSaveSuccessMsg(null);
    }
  }, [selectedCase]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      if (statusFilter !== 'All' && c.caseStatus !== statusFilter) return false;
      if (riskFilter !== 'All' && c.riskCategory !== riskFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${c.caseCode} ${c.title} ${c.subjectName} ${c.subjectRole}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cases, statusFilter, riskFilter, searchQuery]);

  const riskChartData = [
    { name: 'High Risk', count: summary?.highRiskCases ?? 0, fill: '#F43F5E' },
    { name: 'Medium Risk', count: summary?.mediumRiskCases ?? 0, fill: '#F59E0B' },
    { name: 'Low Risk', count: summary?.lowRiskCases ?? 0, fill: '#10B981' },
  ];

  const statusChartData = [
    { name: 'Pending', count: summary?.pendingCases ?? 0, fill: '#38BDF8' },
    { name: 'Under Review', count: summary?.underReviewCases ?? 0, fill: '#3B82F6' },
    { name: 'Resolved', count: summary?.resolvedCases ?? 0, fill: '#10B981' },
  ];

  const handleSaveCaseWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase) return;
    setSavingCase(true);
    setSaveSuccessMsg(null);
    try {
      const updated = await apiUpdateCase(token, selectedCase.id, {
        caseStatus: editStatus,
        analystNotes: editNotes,
      });
      setSelectedCase(updated);
      setSaveSuccessMsg('Case status and investigation notes saved.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update case.');
    } finally {
      setSavingCase(false);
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

  const handleAckAlert = async (alertId: number) => {
    try {
      await apiAckAlert(token, alertId);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to acknowledge alert.');
    }
  };

  const handleCaseCreated = (created: DetectionCase) => {
    setSelectedCase(created);
    setActiveNav('cases');
    loadData();
  };

  const handleAddFamilyMember = async (payload: {
    name: string;
    relationship: string;
    trustedPhone: string;
    verificationCodeword: string;
    voiceProfileNote: string;
  }) => {
    setErrorMsg(null);
    try {
      await apiAddFamilyMember(token, payload);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add family member.');
      throw err;
    }
  };

  const handleDeleteFamilyMember = async (memberId: number) => {
    try {
      await apiDeleteFamilyMember(token, memberId);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove family member.');
    }
  };

  const navItems: Array<{
    id: BankNav;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }> = [
    { id: 'overview', label: 'SOC Overview', icon: LayoutDashboard },
    { id: 'cases', label: 'Case Queue', icon: FileSearch },
    { id: 'analyze', label: 'Analyze Media', icon: Upload },
    { id: 'live', label: 'Live VoIP Monitor', icon: Radio },
    {
      id: 'alerts',
      label: 'Fraud Alerts',
      icon: Bell,
      badgeCount: summary?.unacknowledgedAlerts ?? 0,
    },
    {
      id: 'family_circle',
      label: 'Family Circle',
      icon: Users,
      badgeCount: familyMembers.length,
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="px-2">
          <div className="font-display text-lg font-bold tracking-tight text-white">TRUSTX AI</div>
          <div className="text-xs text-cyan-400">Bank Fraud Operations</div>
        </div>

        <nav className="mt-8 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                  if (item.id !== 'cases') setSelectedCase(null);
                }}
                className={`w-full flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors min-h-[42px] whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/20 text-cyan-300 border border-blue-500/30'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badgeCount && item.badgeCount > 0 ? (
                  <span className="font-mono text-xs font-semibold tabular-nums text-rose-400">
                    {item.badgeCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-800 pt-4 space-y-2.5">
        <div className="px-2 text-xs">
          <div className="font-medium text-white truncate">{user.name}</div>
          <div className="text-slate-400 truncate">{user.organization}</div>
        </div>
        {onSwitchPortal && (
          <button
            type="button"
            onClick={onSwitchPortal}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20 transition-colors min-h-[40px]"
          >
            <Users className="h-3.5 w-3.5" />
            Switch to Family Portal
          </button>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors min-h-[40px]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#070D19] text-slate-100 flex">
      {/* Desktop Fixed-Width Sidebar (256px) */}
      <aside className="hidden lg:block w-64 border-r border-slate-800 bg-[#0A1120] p-5 shrink-0 no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div className="w-64 bg-[#0A1120] border-r border-slate-800 p-5 relative">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-4 rounded-lg p-2 text-slate-400 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent()}
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb left, 1 Primary CTA right */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-800 bg-[#0A1120]/95 px-4 md:px-6 backdrop-blur-md no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-400 truncate">
              <span className="font-medium text-slate-200">Bank Fraud SOC</span>
              <span aria-hidden="true">/</span>
              <span className="truncate text-cyan-400">
                {activeNav === 'overview' && 'Executive Overview'}
                {activeNav === 'cases' && (selectedCase ? selectedCase.caseCode : 'Case Investigation Queue')}
                {activeNav === 'analyze' && 'Media Forensics Upload'}
                {activeNav === 'live' && 'Authorized Live VoIP Stream'}
                {activeNav === 'alerts' && 'Alert Triage'}
                {activeNav === 'family_circle' && 'Family Circle Directory'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setSelectedCase(null);
              setActiveNav('analyze');
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Upload className="h-3.5 w-3.5" />
            Analyze Call
          </button>
        </header>

        <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-[1400px] w-full mx-auto space-y-6">
          {errorMsg && (
            <div className="rounded-xl border border-rose-900/70 bg-rose-950/40 p-4 text-sm text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* OVERVIEW */}
          {activeNav === 'overview' && (
            <div className="space-y-6">
              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
                  <div className="text-xs font-medium text-slate-400">Total Analyzed Cases</div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-white">
                    {summary?.totalCases ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 tabular-nums">
                    Avg risk score: {summary?.averageRiskScore ?? 0}/100
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
                  <div className="text-xs font-medium text-slate-400">High-Risk Cases</div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-rose-400">
                    {summary?.highRiskCases ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-rose-300/80">Immediate wire hold advised</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
                  <div className="text-xs font-medium text-slate-400">Medium-Risk Cases</div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-amber-400">
                    {summary?.mediumRiskCases ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-amber-300/80">Step-up callback required</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
                  <div className="text-xs font-medium text-slate-400">Low-Risk Verified</div>
                  <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-emerald-400">
                    {summary?.lowRiskCases ?? 0}
                  </div>
                  <div className="mt-1 text-xs text-emerald-300/80">Within normal baselines</div>
                </div>
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
                  <h2 className="text-sm font-semibold text-white">Cases by Risk Severity</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Distribution across analyzed voice and video cases</p>
                  <div className="mt-4 h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={riskChartData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
                        <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0F172A',
                            borderColor: '#334155',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                          {riskChartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5">
                  <h2 className="text-sm font-semibold text-white">Investigation Workflow Status</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Pending triage, active review, and resolved incidents</p>
                  <div className="mt-4 h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={statusChartData} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                        <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} />
                        <YAxis stroke="#94A3B8" fontSize={12} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0F172A',
                            borderColor: '#334155',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                          {statusChartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Priority Cases Table Preview */}
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-white">Recent Suspicious Communications</h2>
                    <p className="text-xs text-slate-400">Select any case to inspect multi-modal deepfake indicators</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav('cases')}
                    className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
                  >
                    View All Cases
                  </button>
                </div>

                {loading ? (
                  <div className="h-32 rounded-lg bg-slate-900 animate-pulse" />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-800 text-xs text-slate-400">
                        <tr>
                          <th className="py-2.5 pr-4 font-medium">Case ID</th>
                          <th className="py-2.5 pr-4 font-medium">Subject &amp; Incident</th>
                          <th className="py-2.5 pr-4 font-medium">Origin</th>
                          <th className="py-2.5 pr-4 font-medium">Status</th>
                          <th className="py-2.5 text-right font-medium">Risk Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {cases.slice(0, 5).map((c) => (
                          <tr
                            key={c.id}
                            onClick={() => {
                              setSelectedCase(c);
                              setActiveNav('cases');
                            }}
                            className="cursor-pointer hover:bg-slate-900/60 transition-colors"
                          >
                            <td className="py-3 pr-4 font-mono text-xs text-cyan-400 whitespace-nowrap">
                              {c.caseCode}
                            </td>
                            <td className="py-3 pr-4">
                              <div className="font-medium text-white">{c.subjectName}</div>
                              <div className="text-xs text-slate-400 truncate max-w-md">{c.title}</div>
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-400 whitespace-nowrap">
                              {c.isDemoReference ? 'Sample Reference' : 'Live AI Analyzed'}
                            </td>
                            <td className="py-3 pr-4 text-xs text-slate-200 whitespace-nowrap">
                              {c.caseStatus}
                            </td>
                            <td className="py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                              <span
                                className={
                                  c.riskCategory === 'High'
                                    ? 'text-rose-400'
                                    : c.riskCategory === 'Medium'
                                      ? 'text-amber-400'
                                      : 'text-emerald-400'
                                }
                              >
                                {c.overallRiskScore}/100 ({c.riskCategory})
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CASES & INVESTIGATION */}
          {activeNav === 'cases' && (
            <div className="space-y-5">
              {selectedCase ? (
                <div className="space-y-6">
                  <button
                    type="button"
                    onClick={() => setSelectedCase(null)}
                    className="inline-flex items-center gap-2 text-sm font-medium text-cyan-400 hover:text-cyan-300 no-print"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Back to Case Queue
                  </button>

                  <ForensicReportView
                    caseItem={selectedCase}
                    onDownloadReport={async (fmt) => {
                      try {
                        await apiDownloadReport(token, selectedCase.id, selectedCase.caseCode, fmt);
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Failed to download report.');
                      }
                    }}
                    onDeleteCase={() => handleDeleteCase(selectedCase.id)}
                  />

                  {/* Analyst Case Status & Investigation Notes */}
                  <form
                    onSubmit={handleSaveCaseWorkflow}
                    className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 md:p-6 space-y-4 no-print"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-white">SOC Analyst Investigation Disposition</h3>
                        <p className="text-xs text-slate-400">
                          Update workflow status and document verification steps before authorizing any bank transaction.
                        </p>
                      </div>
                      <span className="font-mono text-xs text-slate-400">
                        Last updated: {new Date(selectedCase.updatedAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">Case Status</label>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as CaseStatus)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Under Review">Under Review</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          Investigation Notes &amp; Callback Audit Trail
                        </label>
                        <textarea
                          rows={3}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Record out-of-band callback outcome, wire hold reference ID, or escalation ticket..."
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {saveSuccessMsg && (
                      <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/30 p-3 text-xs text-emerald-300">
                        {saveSuccessMsg}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingCase}
                        className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors min-h-[42px]"
                      >
                        {savingCase ? 'Saving...' : 'Save Investigation Update'}
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Search & Filter Toolbar */}
                  <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="relative flex-1 max-w-md">
                      <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search case ID, executive, or title..."
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                        {['All', 'Pending', 'Under Review', 'Resolved'].map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatusFilter(st)}
                            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              statusFilter === st
                                ? 'bg-blue-600 text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                        {['All', 'High', 'Medium', 'Low'].map((rk) => (
                          <button
                            key={rk}
                            type="button"
                            onClick={() => setRiskFilter(rk)}
                            className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              riskFilter === rk
                                ? 'bg-slate-800 text-cyan-300'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {rk === 'All' ? 'All Risk' : rk}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Cases Table */}
                  <div className="rounded-xl border border-slate-800 bg-[#0D1628] overflow-hidden">
                    {filteredCases.length === 0 ? (
                      <div className="p-10 text-center text-sm text-slate-400">
                        No cases match the active filters.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="border-b border-slate-800 bg-slate-950/60 text-xs text-slate-400">
                            <tr>
                              <th className="px-4 py-3 font-medium">Case ID</th>
                              <th className="px-4 py-3 font-medium">Subject &amp; Incident</th>
                              <th className="px-4 py-3 font-medium">Modality</th>
                              <th className="px-4 py-3 font-medium">Status</th>
                              <th className="px-4 py-3 font-medium">Origin</th>
                              <th className="px-4 py-3 text-right font-medium">Overall Risk</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {filteredCases.map((c) => (
                              <tr
                                key={c.id}
                                onClick={() => setSelectedCase(c)}
                                className="cursor-pointer hover:bg-slate-900/60 transition-colors"
                              >
                                <td className="px-4 py-3.5 font-mono text-xs text-cyan-400 whitespace-nowrap">
                                  {c.caseCode}
                                </td>
                                <td className="px-4 py-3.5">
                                  <div className="font-medium text-white">{c.subjectName}</div>
                                  <div className="text-xs text-slate-400 truncate max-w-sm">{c.title}</div>
                                </td>
                                <td className="px-4 py-3.5 text-xs text-slate-300 whitespace-nowrap">
                                  {c.mediaType === 'audiovisual'
                                    ? 'Audio + Video'
                                    : c.mediaType === 'live_stream'
                                      ? 'Live WebRTC'
                                      : c.mediaType === 'video'
                                        ? 'Video'
                                        : 'Audio'}
                                </td>
                                <td className="px-4 py-3.5 text-xs font-medium text-slate-200 whitespace-nowrap">
                                  {c.caseStatus}
                                </td>
                                <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                                  {c.isDemoReference ? 'Sample Reference' : 'Live AI'}
                                </td>
                                <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1.5 ${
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
                                      <ShieldCheck className="h-4 w-4" />
                                    )}
                                    {c.overallRiskScore}/100 ({c.riskCategory})
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ANALYZE */}
          {activeNav === 'analyze' && (
            <MediaUploadAnalyzer
              token={token}
              moduleType="bank"
              familyMembers={familyMembers}
              onAnalysisComplete={handleCaseCreated}
            />
          )}

          {/* LIVE STREAM */}
          {activeNav === 'live' && (
            <LiveStreamAnalyzer
              token={token}
              moduleType="bank"
              defaultSubjectName="Arthur Sterling"
              defaultSubjectRole="Senior Executive (Authorized VoIP Bridge)"
              onCaseSaved={() => loadData()}
            />
          )}

          {/* ALERTS */}
          {activeNav === 'alerts' && (
            <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Fraud Alert Queue</h2>
                <p className="text-xs text-slate-400">
                  Escalated executive impersonation and suspicious voice/video alerts
                </p>
              </div>
              {alerts.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-400">No active alerts.</div>
              ) : (
                <div className="space-y-3">
                  {alerts.map((alert) => {
                    const linked = cases.find((c) => c.id === alert.caseId);
                    return (
                      <div
                        key={alert.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-sm font-semibold text-white">
                            {alert.severity === 'High' ? (
                              <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                            )}
                            <span>{alert.title}</span>
                            <span className="font-mono text-xs text-cyan-400">{alert.caseCode}</span>
                          </div>
                          <p className="text-xs text-slate-300">{alert.message}</p>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {new Date(alert.createdAt).toLocaleString()}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {linked && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCase(linked);
                                setActiveNav('cases');
                              }}
                              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-slate-800 min-h-[38px]"
                            >
                              Open Investigation
                            </button>
                          )}
                          {!alert.acknowledged ? (
                            <button
                              type="button"
                              onClick={() => handleAckAlert(alert.id)}
                              className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500 min-h-[38px]"
                            >
                              Acknowledge
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 px-2">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Acknowledged
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {/* FAMILY CIRCLE */}
          {activeNav === 'family_circle' && (
            <FamilyCirclePanel
              members={familyMembers}
              onAddMember={handleAddFamilyMember}
              onDeleteMember={handleDeleteFamilyMember}
            />
          )}
        </main>
      </div>
    </div>
  );
};
