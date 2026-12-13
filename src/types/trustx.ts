export type UserRole = 'family_user' | 'bank_analyst' | 'bank_admin';

export type ModuleType = 'family' | 'bank';

export type RiskCategory = 'Low' | 'Medium' | 'High';

export type CaseStatus = 'Pending' | 'Under Review' | 'Resolved';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  organization: string;
  phoneVerifiedNumber?: string | null;
  createdAt: string;
}

export interface FamilyMember {
  id: number;
  userId: number;
  name: string;
  relationship: string;
  trustedPhone: string;
  verificationCodeword: string;
  avatarUrl?: string | null;
  voiceProfileNote: string;
  createdAt: string;
}

export interface SignalTelemetry {
  durationSec: number;
  sampleRateHz: number;
  channels: number;
  hasAudio: boolean;
  hasVideo: boolean;
  videoResolution?: string | null;
  videoFps?: number | null;
  extractedFrameCount: number;
  rmsDb: number;
  peakAmplitude: number;
  crestFactor: number;
  zeroCrossingRate: number;
  zcrVariance: number;
  silenceRatio: number;
  digitalSilenceRatio?: number;
  highFreqEnergyRatio?: number;
  f0MeanHz?: number;
  f0StdDevHz?: number;
  pitchJitterPercent?: number;
  spectralCentroidProxyHz: number;
  energyEnvelope: number[];
}

export interface ModalityResult {
  score: number;
  prediction: string;
  confidence: number;
  indicators: string[];
}

export interface AvConsistencyResult {
  score: number;
  syncStatus: 'Synchronized' | 'Minor Offset Detected' | 'Desynchronized / Lip-Sync Mismatch' | 'Audio-Only (N/A)';
  indicators: string[];
}

export interface DetectionCase {
  id: number;
  userId: number;
  moduleType: ModuleType;
  caseCode: string;
  title: string;
  subjectName: string;
  subjectRole: string;
  subjectAvatarUrl?: string | null;
  channelSource: string;
  mediaType: 'audio' | 'video' | 'audiovisual' | 'live_stream';
  isDemoReference: boolean;
  analysisEngine: string;
  overallRiskScore: number;
  riskCategory: RiskCategory;
  voiceResult: ModalityResult;
  videoResult: ModalityResult | null;
  avConsistency: AvConsistencyResult;
  explanationSummary: string;
  recommendedActions: string[];
  signalTelemetry: SignalTelemetry | null;
  caseStatus: CaseStatus;
  analystNotes: string;
  consentRecorded: boolean;
  storeMediaFlag: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityAlert {
  id: number;
  userId: number;
  caseId: number;
  caseCode?: string;
  moduleType: ModuleType;
  severity: RiskCategory;
  title: string;
  message: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface DashboardSummary {
  totalCases: number;
  highRiskCases: number;
  mediumRiskCases: number;
  lowRiskCases: number;
  pendingCases: number;
  underReviewCases: number;
  resolvedCases: number;
  unacknowledgedAlerts: number;
  averageRiskScore: number;
}
