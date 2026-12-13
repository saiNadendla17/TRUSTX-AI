import type {
  AuthUser,
  CaseStatus,
  DashboardSummary,
  DetectionCase,
  FamilyMember,
  ModuleType,
  SecurityAlert,
  SignalTelemetry,
  UserRole,
} from '../types/trustx';

export interface LiveSegmentResponse {
  liveAssessment: {
    overallRiskScore: number;
    riskCategory: 'Low' | 'Medium' | 'High';
    voiceResult: DetectionCase['voiceResult'];
    videoResult: DetectionCase['videoResult'];
    avConsistency: DetectionCase['avConsistency'];
    explanationSummary: string;
    recommendedActions: string[];
    analysisEngine: string;
    telemetry: SignalTelemetry;
    analyzedAt: string;
  };
  savedCase: DetectionCase | null;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

function apiUrl(endpoint: string): string {
  return `${API_BASE}${endpoint}`;
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      const stripped = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const preview = stripped.slice(0, 140);
      if (res.status === 404 || res.status === 405) {
        throw new Error(
          `Backend API unreachable (${res.status}). Host TRUSTX AI on a full-stack Node.js server running "npm start" (node server.ts), not static-only file hosting.`
        );
      }
      throw new Error(
        res.ok
          ? `Unexpected non-JSON server response (${res.status}): ${preview || 'Empty body'}`
          : `Server error (${res.status}): ${preview || 'Request failed'}`
      );
    }
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

function authHeaders(token: string | null): HeadersInit {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiLogin(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(apiUrl('/api/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseApiResponse(res);
}

export async function apiRegister(payload: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  organization: string;
  phoneVerifiedNumber?: string;
}): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(apiUrl('/api/auth/register'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseApiResponse(res);
}

export async function apiGetSummary(token: string, moduleType: ModuleType): Promise<DashboardSummary> {
  const res = await fetch(apiUrl(`/api/dashboard/summary?module=${encodeURIComponent(moduleType)}`), {
    headers: authHeaders(token),
  });
  const data = await parseApiResponse<{ summary: DashboardSummary }>(res);
  return data.summary;
}

export async function apiGetCases(
  token: string,
  moduleType: ModuleType,
  filters?: { status?: string; risk?: string; q?: string }
): Promise<DetectionCase[]> {
  const params = new URLSearchParams({ module: moduleType });
  if (filters?.status && filters.status !== 'All') params.set('status', filters.status);
  if (filters?.risk && filters.risk !== 'All') params.set('risk', filters.risk);
  if (filters?.q) params.set('q', filters.q);

  const res = await fetch(apiUrl(`/api/cases?${params.toString()}`), {
    headers: authHeaders(token),
  });
  const data = await parseApiResponse<{ cases: DetectionCase[] }>(res);
  return data.cases;
}

export async function apiUpdateCase(
  token: string,
  caseId: number,
  updates: { caseStatus?: CaseStatus; analystNotes?: string }
): Promise<DetectionCase> {
  const res = await fetch(apiUrl(`/api/cases/${caseId}`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(token),
    },
    body: JSON.stringify(updates),
  });
  const data = await parseApiResponse<{ caseItem: DetectionCase }>(res);
  return data.caseItem;
}

export async function apiDeleteCase(token: string, caseId: number): Promise<void> {
  const res = await fetch(apiUrl(`/api/cases/${caseId}`), {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export async function apiPurgeAnalyzedHistory(token: string): Promise<void> {
  const res = await fetch(apiUrl('/api/account/analyzed-history'), {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await parseApiResponse<{ purged: boolean }>(res);
}

export async function apiGetAlerts(token: string, moduleType: ModuleType): Promise<SecurityAlert[]> {
  const res = await fetch(apiUrl(`/api/alerts?module=${encodeURIComponent(moduleType)}`), {
    headers: authHeaders(token),
  });
  const data = await parseApiResponse<{ alerts: SecurityAlert[] }>(res);
  return data.alerts;
}

export async function apiAckAlert(token: string, alertId: number): Promise<void> {
  const res = await fetch(apiUrl(`/api/alerts/${alertId}/ack`), {
    method: 'PATCH',
    headers: authHeaders(token),
  });
  await parseApiResponse<{ acknowledged: boolean }>(res);
}

export async function apiGetFamilyMembers(token: string): Promise<FamilyMember[]> {
  const res = await fetch(apiUrl('/api/family/members'), {
    headers: authHeaders(token),
  });
  const data = await parseApiResponse<{ members: FamilyMember[] }>(res);
  return data.members;
}

export async function apiAddFamilyMember(
  token: string,
  payload: {
    name: string;
    relationship: string;
    trustedPhone: string;
    verificationCodeword: string;
    voiceProfileNote: string;
  }
): Promise<FamilyMember> {
  const res = await fetch(apiUrl('/api/family/members'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(token),
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ member: FamilyMember }>(res);
  return data.member;
}

export async function apiDeleteFamilyMember(token: string, memberId: number): Promise<void> {
  const res = await fetch(apiUrl(`/api/family/members/${memberId}`), {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await parseApiResponse<{ deleted: boolean }>(res);
}

export async function apiAnalyzeMediaFile(
  token: string,
  formData: FormData
): Promise<DetectionCase> {
  const res = await fetch(apiUrl('/api/analyze/media'), {
    method: 'POST',
    headers: authHeaders(token),
    body: formData,
  });
  const data = await parseApiResponse<{ caseItem: DetectionCase }>(res);
  return data.caseItem;
}

export async function apiAnalyzeLiveSegment(
  token: string,
  formData: FormData
): Promise<LiveSegmentResponse> {
  const res = await fetch(apiUrl('/api/analyze/live-segment'), {
    method: 'POST',
    headers: authHeaders(token),
    body: formData,
  });
  return parseApiResponse<LiveSegmentResponse>(res);
}

export async function apiAnalyzeSampleFixture(
  token: string,
  payload: {
    preset: 'synthetic_harmonic' | 'natural_modulated';
    moduleType: ModuleType;
    subjectName?: string;
    subjectRole?: string;
    trustedPhone?: string;
  }
): Promise<DetectionCase> {
  const res = await fetch(apiUrl('/api/analyze/sample-fixture'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(token),
    },
    body: JSON.stringify(payload),
  });
  const data = await parseApiResponse<{ caseItem: DetectionCase }>(res);
  return data.caseItem;
}

export async function apiDownloadReport(
  token: string,
  caseId: number,
  caseCode: string,
  format: 'txt' | 'json'
): Promise<void> {
  const res = await fetch(apiUrl(`/api/cases/${caseId}/report?format=${format}`), {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to download report' }));
    throw new Error(err.error || 'Failed to download report');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${caseCode}_forensic_report.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
