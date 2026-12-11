import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Gauge,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { BoostConfig, SecurityMode, SmtpConfig } from '../types/mail';
import { createDefaultSmtpProfile } from '../utils/storage';

interface SmtpPanelProps {
  profiles: SmtpConfig[];
  setProfiles: React.Dispatch<React.SetStateAction<SmtpConfig[]>>;
  activeId: string;
  setActiveId: (id: string) => void;
  rotateSmtps: boolean;
  setRotateSmtps: (val: boolean) => void;
  boost: BoostConfig;
  setBoost: React.Dispatch<React.SetStateAction<BoostConfig>>;
}

const BOOST_PRESETS: Array<{
  label: string;
  summary: string;
  patch: Partial<BoostConfig>;
}> = [
  {
    label: 'Standard 1x',
    summary: '1 conn · 1 worker · 250ms delay',
    patch: { poolEnabled: true, maxConnections: 1, concurrency: 1, delayMs: 250, maxRetries: 2, batchSize: 5 },
  },
  {
    label: 'Boosted 4x',
    summary: '8 conn · 4 workers · 25ms delay',
    patch: { poolEnabled: true, maxConnections: 8, concurrency: 4, delayMs: 25, maxRetries: 2, batchSize: 12 },
  },
  {
    label: 'Turbo 8x',
    summary: '12 conn · 8 workers · 0ms delay',
    patch: { poolEnabled: true, maxConnections: 12, concurrency: 8, delayMs: 0, maxRetries: 3, batchSize: 20 },
  },
  {
    label: 'Max Boost 15x',
    summary: '20 conn · 15 workers · 0ms delay',
    patch: { poolEnabled: true, maxConnections: 20, concurrency: 15, delayMs: 0, maxRetries: 3, batchSize: 30 },
  },
];

export function SmtpPanel({
  profiles,
  setProfiles,
  activeId,
  setActiveId,
  rotateSmtps,
  setRotateSmtps,
  boost,
  setBoost,
}: SmtpPanelProps) {
  const [showPass, setShowPass] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{ ok: boolean; message: string } | null>(null);

  const activeProfile = profiles.find((p) => p.id === activeId) || profiles[0];

  const updateActive = (patch: Partial<SmtpConfig>) => {
    setVerifyResult(null);
    setProfiles((prev) =>
      prev.map((p) => (p.id === activeProfile.id ? { ...p, ...patch } : p))
    );
  };

  const addProfile = () => {
    const newProfile: SmtpConfig = {
      ...createDefaultSmtpProfile(),
      id: `smtp_${Date.now()}`,
      label: `SMTP Server ${profiles.length + 1}`,
    };
    setProfiles((prev) => [...prev, newProfile]);
    setActiveId(newProfile.id);
    setVerifyResult(null);
  };

  const deleteProfile = (id: string) => {
    if (profiles.length <= 1) return;
    const remaining = profiles.filter((p) => p.id !== id);
    setProfiles(remaining);
    if (activeId === id && remaining[0]) {
      setActiveId(remaining[0].id);
    }
    setVerifyResult(null);
  };

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);

    const attemptVerify = async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000);
      try {
        const res = await fetch('/api/smtp/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
          body: JSON.stringify({ smtp: activeProfile, boost }),
        });
        const data = (await res.json()) as { ok: boolean; message?: string; error?: string };
        return { res, data };
      } finally {
        clearTimeout(timeoutId);
      }
    };

    try {
      let outcome: { res: Response; data: { ok: boolean; message?: string; error?: string } };
      try {
        outcome = await attemptVerify();
      } catch (firstErr) {
        // Retry once if a transient network/proxy hiccup interrupted the initial fetch
        const isAbort = firstErr instanceof DOMException && firstErr.name === 'AbortError';
        if (isAbort) {
          throw new Error('Verification timed out after 25 seconds. Check SMTP host, port, and encryption mode.');
        }
        await new Promise((resolve) => setTimeout(resolve, 600));
        outcome = await attemptVerify();
      }

      if (outcome.res.ok && outcome.data.ok) {
        setVerifyResult({
          ok: true,
          message: outcome.data.message || 'SMTP connection verified and ready.',
        });
      } else {
        setVerifyResult({
          ok: false,
          message: outcome.data.error || 'Failed to verify SMTP connection.',
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message !== 'Failed to fetch'
          ? err.message
          : 'Unable to reach the app server (/api/smtp/verify). Ensure the server is running and try again.';
      setVerifyResult({
        ok: false,
        message: msg,
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: SMTP Profiles & Credentials */}
        <section className="lg:col-span-7 bg-[#0B2219] border border-[#173B2B] rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#173B2B]">
            <div>
              <h2 className="text-lg font-semibold text-emerald-50">SMTP Server Configuration</h2>
              <p className="text-sm text-emerald-200/70 mt-0.5">
                Connect any valid SMTP relay, custom Postfix/Exim server, or transactional provider.
              </p>
            </div>
            <button
              type="button"
              onClick={addProfile}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#163D2E] border border-[#22513C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-300" />
              Add SMTP Profile
            </button>
          </div>

          {/* Profile Switcher */}
          {profiles.length > 1 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-emerald-200/80">Configured SMTP Profiles</span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-emerald-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rotateSmtps}
                    onChange={(e) => setRotateSmtps(e.target.checked)}
                    className="rounded border-[#285E45] bg-[#071710] text-emerald-400 focus:ring-emerald-400/30"
                  />
                  Rotate & boost across all {profiles.length} SMTP servers
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {profiles.map((prof) => {
                  const isActive = prof.id === activeProfile.id;
                  return (
                    <div
                      key={prof.id}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-emerald-400 text-emerald-950 border-emerald-300'
                          : 'bg-[#071710] text-emerald-100 border-[#1E4A36] hover:bg-[#102B20]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveId(prof.id);
                          setVerifyResult(null);
                        }}
                        className="whitespace-nowrap cursor-pointer"
                      >
                        {prof.label || prof.host || 'Untitled SMTP'}
                      </button>
                      {profiles.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteProfile(prof.id)}
                          aria-label={`Delete ${prof.label}`}
                          className={`p-0.5 rounded hover:bg-black/15 cursor-pointer ${
                            isActive ? 'text-emerald-950' : 'text-emerald-300/70 hover:text-red-300'
                          }`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                Profile Name
              </label>
              <input
                type="text"
                value={activeProfile.label}
                onChange={(e) => updateActive({ label: e.target.value })}
                placeholder="e.g. Primary Dedicated Relay"
                className="w-full px-3 py-2 text-sm bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                SMTP Host <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={activeProfile.host}
                onChange={(e) => updateActive({ host: e.target.value })}
                placeholder="smtp.yourdomain.com"
                className="w-full px-3 py-2 text-sm font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                  Port <span className="text-red-400">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={activeProfile.port}
                  onChange={(e) => updateActive({ port: Number(e.target.value) || 587 })}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                  Encryption
                </label>
                <select
                  value={activeProfile.security}
                  onChange={(e) => updateActive({ security: e.target.value as SecurityMode })}
                  className="w-full px-3 py-2 text-sm bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
                >
                  <option value="auto" className="bg-[#0B2219] text-emerald-50">Auto (465 SSL / 587 TLS)</option>
                  <option value="starttls" className="bg-[#0B2219] text-emerald-50">STARTTLS (587)</option>
                  <option value="ssl" className="bg-[#0B2219] text-emerald-50">SSL / TLS (465)</option>
                  <option value="none" className="bg-[#0B2219] text-emerald-50">Plain / Unencrypted (25)</option>
                </select>
              </div>
            </div>

            {/* Quick Port Helpers */}
            <div className="sm:col-span-2 flex flex-wrap items-center gap-2 text-xs text-emerald-200/65">
              <span>Quick ports:</span>
              {[
                { port: 587, sec: 'starttls' as SecurityMode, label: '587 STARTTLS' },
                { port: 465, sec: 'ssl' as SecurityMode, label: '465 SSL' },
                { port: 2525, sec: 'starttls' as SecurityMode, label: '2525 Relay' },
                { port: 25, sec: 'auto' as SecurityMode, label: '25 Standard' },
              ].map((preset) => (
                <button
                  key={preset.port}
                  type="button"
                  onClick={() => updateActive({ port: preset.port, security: preset.sec })}
                  className="px-2 py-1 bg-[#102B20] hover:bg-[#173E2E] text-emerald-200 border border-[#1E4A36] rounded text-xs font-mono tabular-nums transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                SMTP Username
              </label>
              <input
                type="text"
                value={activeProfile.user}
                onChange={(e) => updateActive({ user: e.target.value })}
                placeholder="sender@yourdomain.com or apikey"
                autoComplete="off"
                className="w-full px-3 py-2 text-sm font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                SMTP Password / App Key
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={activeProfile.pass}
                  onChange={(e) => updateActive({ pass: e.target.value })}
                  placeholder="Enter SMTP password or app key"
                  autoComplete="new-password"
                  className="w-full pl-3 pr-10 py-2 text-sm font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-300/60 hover:text-emerald-100 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                Sender From Name
              </label>
              <input
                type="text"
                value={activeProfile.fromName}
                onChange={(e) => updateActive({ fromName: e.target.value })}
                placeholder="e.g. Jay's Team"
                className="w-full px-3 py-2 text-sm bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                Sender From Email
              </label>
              <input
                type="email"
                value={activeProfile.fromEmail}
                onChange={(e) => updateActive({ fromEmail: e.target.value })}
                placeholder="Defaults to SMTP Username if email"
                className="w-full px-3 py-2 text-sm font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#173B2B]">
            <label className="inline-flex items-center gap-2 text-xs text-emerald-200/75 cursor-pointer">
              <input
                type="checkbox"
                checked={activeProfile.rejectUnauthorized}
                onChange={(e) => updateActive({ rejectUnauthorized: e.target.checked })}
                className="rounded border-[#285E45] bg-[#071710] text-emerald-400 focus:ring-emerald-400/30"
              />
              Verify TLS certificate strictly (uncheck only for self-signed relays)
            </label>

            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying || !activeProfile.host.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${verifying ? 'animate-spin' : ''}`} />
              {verifying ? 'Testing Connection...' : 'Test & Verify SMTP'}
            </button>
          </div>

          {verifyResult && (
            <div
              className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-sm ${
                verifyResult.ok
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-100'
                  : 'bg-red-950/50 border-red-500/40 text-red-100'
              }`}
            >
              {verifyResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 break-words">
                <p className="font-medium">{verifyResult.ok ? 'SMTP Verified' : 'Connection Failed'}</p>
                <p className="text-xs mt-0.5 opacity-90 font-mono">{verifyResult.message}</p>
              </div>
            </div>
          )}

          <p className="text-xs text-emerald-200/60">
            Security note: SMTP passwords remain strictly in active session memory and are never written to browser storage or server disk.
          </p>
        </section>

        {/* Right: SMTP Boost & Deliverability Engine */}
        <section className="lg:col-span-5 bg-[#0B2219] border border-[#173B2B] rounded-xl p-6 space-y-6">
          <div className="pb-4 border-b border-[#173B2B]">
            <div className="flex items-center gap-2">
              <Gauge className="w-5 h-5 text-emerald-400" />
              <h2 className="text-lg font-semibold text-emerald-50">SMTP Boost & Deliverability</h2>
            </div>
            <p className="text-sm text-emerald-200/70 mt-0.5">
              Keep SMTP sockets pooled, multiply concurrent throughput, and optimize inbox headers.
            </p>
          </div>

          {/* Speed Presets */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-emerald-200/85">Throughput Boost Profile</span>
            <div className="grid grid-cols-2 gap-2">
              {BOOST_PRESETS.map((preset) => {
                const isSelected =
                  boost.concurrency === preset.patch.concurrency &&
                  boost.maxConnections === preset.patch.maxConnections &&
                  boost.delayMs === preset.patch.delayMs;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setBoost((prev) => ({ ...prev, ...preset.patch }))}
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-400/15 border-emerald-400 text-emerald-50'
                        : 'bg-[#071710] border-[#1E4A36] text-emerald-200 hover:bg-[#102B20]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-emerald-100">{preset.label}</div>
                    <div className="text-[11px] text-emerald-300/75 mt-0.5 font-mono tabular-nums">
                      {preset.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Granular Controls */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1">
                Pooled Connections (1–20)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={boost.maxConnections}
                onChange={(e) =>
                  setBoost((prev) => ({
                    ...prev,
                    maxConnections: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1">
                Concurrent Workers (1–15)
              </label>
              <input
                type="number"
                min={1}
                max={15}
                value={boost.concurrency}
                onChange={(e) =>
                  setBoost((prev) => ({
                    ...prev,
                    concurrency: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1">
                Batch Size (1–50)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={boost.batchSize}
                onChange={(e) =>
                  setBoost((prev) => ({
                    ...prev,
                    batchSize: Math.max(1, Math.min(50, Number(e.target.value) || 10)),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-emerald-200/85 mb-1">
                Throttle Delay (ms)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                step={25}
                value={boost.delayMs}
                onChange={(e) =>
                  setBoost((prev) => ({
                    ...prev,
                    delayMs: Math.max(0, Math.min(10000, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div className="col-span-2">
              <label className="block text-xs font-medium text-emerald-200/85 mb-1">
                Auto-Retry Attempts on Transient Throttling (0–3)
              </label>
              <input
                type="number"
                min={0}
                max={3}
                value={boost.maxRetries}
                onChange={(e) =>
                  setBoost((prev) => ({
                    ...prev,
                    maxRetries: Math.max(0, Math.min(3, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#071710] text-emerald-50 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>
          </div>

          {/* Inbox Deliverability Options */}
          <div className="pt-4 border-t border-[#173B2B] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Inbox Placement Optimization
            </div>

            <label className="flex items-start gap-2.5 text-xs text-emerald-100/85 cursor-pointer">
              <input
                type="checkbox"
                checked={boost.poolEnabled}
                onChange={(e) => setBoost((prev) => ({ ...prev, poolEnabled: e.target.checked }))}
                className="mt-0.5 rounded border-[#285E45] bg-[#071710] text-emerald-400 focus:ring-emerald-400/30"
              />
              <span>
                <strong className="text-emerald-50">Persistent Connection Pooling</strong> — keeps authenticated TLS sessions open for unlimited messages without handshake overhead.
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-emerald-100/85 cursor-pointer">
              <input
                type="checkbox"
                checked={boost.autoGeneratePlainFallback}
                onChange={(e) =>
                  setBoost((prev) => ({ ...prev, autoGeneratePlainFallback: e.target.checked }))
                }
                className="mt-0.5 rounded border-[#285E45] bg-[#071710] text-emerald-400 focus:ring-emerald-400/30"
              />
              <span>
                <strong className="text-emerald-50">Multipart Plain-Text Pairing</strong> — automatically pairs HTML emails with a clean plain-text MIME part for primary inbox placement.
              </span>
            </label>

            <div className="space-y-2">
              <label className="flex items-start gap-2.5 text-xs text-emerald-100/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={boost.includeUnsubscribeHeader}
                  onChange={(e) =>
                    setBoost((prev) => ({ ...prev, includeUnsubscribeHeader: e.target.checked }))
                  }
                  className="mt-0.5 rounded border-[#285E45] bg-[#071710] text-emerald-400 focus:ring-emerald-400/30"
                />
                <span>
                  <strong className="text-emerald-50">Include List-Unsubscribe Header</strong> — recommended for bulk inbox compliance.
                </span>
              </label>

              {boost.includeUnsubscribeHeader && (
                <input
                  type="text"
                  value={boost.unsubscribeUrlOrEmail}
                  onChange={(e) =>
                    setBoost((prev) => ({ ...prev, unsubscribeUrlOrEmail: e.target.value }))
                  }
                  placeholder="https://yourdomain.com/unsubscribe or unsubscribe@yourdomain.com"
                  className="w-full px-3 py-2 text-xs font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
                />
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
