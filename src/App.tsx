import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Loader2,
  Lock,
  Radio,
  ShieldCheck,
  Users,
  Waves,
} from 'lucide-react';
import { BankDashboard } from './components/BankDashboard';
import { FamilyApp } from './components/FamilyApp';
import { apiLogin, apiRegister } from './lib/api';
import type { AuthUser, UserRole } from './types/trustx';

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [portalView, setPortalView] = useState<'bank' | 'family'>('bank');

  // Auth form state
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('maya.chen@familymail.org');
  const [password, setPassword] = useState('TrustxFamily2026!');
  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [registerRole, setRegisterRole] = useState<UserRole>('family_user');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await apiLogin(email.trim(), password);
      setToken(res.token);
      setUser(res.user);
      setPortalView(res.user.role === 'family_user' ? 'family' : 'bank');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const res = await apiRegister({
        name: name.trim(),
        email: email.trim(),
        password,
        role: registerRole,
        organization:
          organization.trim() ||
          (registerRole === 'family_user' ? `${name.trim().split(' ')[0]} Family Circle` : 'Enterprise Bank SOC'),
      });
      setToken(res.token);
      setUser(res.user);
      setPortalView(res.user.role === 'family_user' ? 'family' : 'bank');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setAuthError(null);
  };

  const fillDemoAccount = (portal: 'family' | 'bank') => {
    setAuthMode('login');
    setAuthError(null);
    if (portal === 'family') {
      setEmail('maya.chen@familymail.org');
      setPassword('TrustxFamily2026!');
    } else {
      setEmail('elena.vance@meridianbank.com');
      setPassword('TrustxBank2026!');
    }
  };

  if (token && user) {
    if (user.role === 'family_user') {
      return <FamilyApp user={user} token={token} onLogout={handleLogout} />;
    }
    if (user.role === 'bank_admin' && portalView === 'family') {
      return (
        <FamilyApp
          user={user}
          token={token}
          onLogout={handleLogout}
          onSwitchPortal={() => setPortalView('bank')}
        />
      );
    }
    return (
      <BankDashboard
        user={user}
        token={token}
        onLogout={handleLogout}
        onSwitchPortal={user.role === 'bank_admin' ? () => setPortalView('family') : undefined}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#070D19] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-800/80 bg-[#0A1120]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            TRUSTX AI
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a href="#capabilities" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#privacy" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Privacy Scope
            </a>
            <a href="#modules" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Portals
            </a>
          </nav>

          <div className="shrink-0">
            <a
              href="#auth-panel"
              className="inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              Access Portal
            </a>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero + Auth Split */}
        <section className="mx-auto max-w-7xl px-6 py-10 lg:py-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-stretch">
            {/* Left Value & Architecture Brief */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <div className="text-xs font-medium text-cyan-400">
                  Voice &amp; Video Deepfake Fraud Prevention
                </div>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white leading-[1.12] text-balance">
                  Verify who is really on the call before money moves.
                </h1>
                <p className="max-w-2xl text-base leading-relaxed text-slate-300">
                  TRUSTX AI analyzes suspicious audio, video, and authorized live WebRTC streams to uncover synthetic
                  voice cloning, facial deepfake artifacts, and audio-video lip-sync drift—delivering explainable
                  risk scores for both families and bank fraud teams.
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0D1628]">
                <img
                  src="/src/assets/images/trustx_security_prism_1797139301810.jpg"
                  alt="Precision optical and acoustic verification sensors"
                  referrerPolicy="no-referrer"
                  className="h-52 w-full object-cover"
                />
                <div className="grid grid-cols-5 divide-x divide-slate-800 border-t border-slate-800 text-center py-3 text-xs font-medium text-slate-300">
                  <span>01. Detect</span>
                  <span>02. Analyze</span>
                  <span>03. Explain</span>
                  <span>04. Alert</span>
                  <span>05. Verify</span>
                </div>
              </div>
            </div>

            {/* Right Auth Panel */}
            <div
              id="auth-panel"
              className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0D1628] p-6 md:p-7 flex flex-col justify-between"
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-semibold text-white">
                    {authMode === 'login' ? 'Sign In to TRUSTX AI' : 'Create Protected Account'}
                  </h2>
                  <div className="flex items-center gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        authMode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('register');
                        setAuthError(null);
                      }}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        authMode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                {/* Quick-Fill Demo Portal Selectors */}
                <div className="space-y-2">
                  <div className="text-xs text-slate-400">Quick-fill sample account credentials:</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => fillDemoAccount('family')}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-slate-800 transition-colors min-h-[40px]"
                    >
                      <Users className="h-3.5 w-3.5 shrink-0" />
                      Family Demo
                    </button>
                    <button
                      type="button"
                      onClick={() => fillDemoAccount('bank')}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-blue-300 hover:bg-slate-800 transition-colors min-h-[40px]"
                    >
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      Bank SOC Demo
                    </button>
                  </div>
                </div>

                {authMode === 'login' ? (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">Password</label>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>

                    {authError && (
                      <div className="rounded-lg border border-rose-900/70 bg-rose-950/40 p-3 text-xs text-rose-200">
                        {authError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors min-h-[44px]"
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                      Sign In
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleRegister} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Account Type</label>
                      <select
                        value={registerRole}
                        onChange={(e) => setRegisterRole(e.target.value as UserRole)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-cyan-500 focus:outline-none"
                      >
                        <option value="family_user">Family Protection User</option>
                        <option value="bank_analyst">Bank Security Analyst</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        {registerRole === 'family_user' ? 'Family Circle Name' : 'Bank / Institution Name'}
                      </label>
                      <input
                        type="text"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder={registerRole === 'family_user' ? 'Rivera Family' : 'Atlantic Trust Bank'}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">Password (8+ chars)</label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    {authError && (
                      <div className="rounded-lg border border-rose-900/70 bg-rose-950/40 p-3 text-xs text-rose-200">
                        {authError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-60 transition-colors min-h-[44px]"
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                      Create Account
                    </button>
                  </form>
                )}
              </div>

              <div className="mt-5 border-t border-slate-800 pt-4 text-xs text-slate-400 leading-relaxed">
                Passwords are salted and hashed with scrypt on the server. Session tokens remain strictly in memory.
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Strip */}
        <section id="capabilities" className="border-t border-slate-800/80 bg-[#0A1120]/60 py-12">
          <div className="mx-auto max-w-7xl px-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 space-y-2">
                <Waves className="h-5 w-5 text-cyan-400" />
                <h3 className="text-base font-semibold text-white">01. AI Voice Cloning Detection</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Extracts 16kHz PCM waveforms via FFmpeg and Python DSP (RMS, crest factor, zero-crossing variance) and
                  evaluates vocoder artifacts with Gemini multimodal analysis.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 space-y-2">
                <ShieldCheck className="h-5 w-5 text-blue-400" />
                <h3 className="text-base font-semibold text-white">02. Video &amp; Lip-Sync Consistency</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Extracts representative video keyframes to detect face-swap boundary blending, lighting mismatches,
                  and audio-visual articulation drift.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-5 space-y-2">
                <Radio className="h-5 w-5 text-emerald-400" />
                <h3 className="text-base font-semibold text-white">03. Authorized Live WebRTC Stream</h3>
                <p className="text-sm text-slate-400 leading-relaxed">
                  Consent-first in-app camera and microphone inspection captures rolling 4.5-second segments with live
                  risk scoring and zero covert call interception.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Two Portals & Privacy Scope */}
        <section id="modules" className="mx-auto max-w-7xl px-6 py-12 space-y-8">
          <div id="workflow" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-6 space-y-3">
              <div className="text-xs font-medium text-cyan-400">Module A</div>
              <h3 className="text-xl font-semibold text-white">Family Protection Application</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Designed for everyday mobile and desktop use when a relative calls urgently asking for funds. Features
                trusted family callback directories, secret codewords, live call checks, and clear action guidance.
              </p>
              <ul className="space-y-1.5 text-xs text-slate-400 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  Pre-seeded Father impersonation reference scenario + live upload &amp; WebRTC checks
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  Family Circle with saved callback numbers and private verification codewords
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0D1628] p-6 space-y-3">
              <div className="text-xs font-medium text-blue-400">Module B</div>
              <h3 className="text-xl font-semibold text-white">Bank Security Operations Dashboard</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Built for financial fraud analysts investigating suspicious customer or executive wire authorization
                calls. Includes case triage queues, severity analytics, and downloadable forensic investigation reports.
              </p>
              <ul className="space-y-1.5 text-xs text-slate-400 pt-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                  Searchable case queue with Pending, Under Review, and Resolved workflows
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-400 shrink-0" />
                  Exportable forensic reports (.txt / .json / Print) for compliance audit trails
                </li>
              </ul>
            </div>
          </div>

          <div id="privacy" className="rounded-xl border border-slate-800 bg-[#0D1628] p-6">
            <h3 className="text-base font-semibold text-white">Technical Scope &amp; Privacy Boundaries</h3>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Operating systems and third-party messengers (WhatsApp, Instagram, standard cellular telephony) prohibit
              browsers and third-party web apps from silently tapping external call audio. TRUSTX AI operates strictly
              on user-uploaded recordings and explicit consent-authorized in-app WebRTC streams, with future integration
              hooks prepared for approved institutional VoIP/SIP recording bridges. Temporary media files are purged
              immediately after analysis.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
