import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  History,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type {
  CampaignState,
  PauseReason,
  Recipient,
  SavedCampaignHistoryItem,
} from '../types/mail';

interface DeliveryPanelProps {
  recipients: Recipient[];
  setRecipients: React.Dispatch<React.SetStateAction<Recipient[]>>;
  campaignState: CampaignState;
  pauseReason: PauseReason;
  isOnline: boolean;
  autoResumeOnNetwork: boolean;
  setAutoResumeOnNetwork: (val: boolean) => void;
  statusNotice: string | null;
  onStartOrResume: () => void;
  onPause: () => void;
  onStop: () => void;
  onRetryFailed: () => void;
  onNextRecipientList: () => void;
  history: SavedCampaignHistoryItem[];
}

export function DeliveryPanel({
  recipients,
  setRecipients,
  campaignState,
  pauseReason,
  isOnline,
  autoResumeOnNetwork,
  setAutoResumeOnNetwork,
  statusNotice,
  onStartOrResume,
  onPause,
  onStop,
  onRetryFailed,
  onNextRecipientList,
  history,
}: DeliveryPanelProps) {
  const stats = useMemo(() => {
    const total = recipients.length;
    const sent = recipients.filter((r) => r.status === 'sent').length;
    const failed = recipients.filter((r) => r.status === 'failed').length;
    const sending = recipients.filter((r) => r.status === 'sending').length;
    const pending = recipients.filter((r) => r.status === 'pending').length;
    const processed = sent + failed;
    const pct = total > 0 ? Math.round((processed / total) * 100) : 0;
    return { total, sent, failed, sending, pending, processed, pct };
  }, [recipients]);

  const exportCsv = () => {
    const header = 'email,name,status,attempts,messageId,error\n';
    const rows = recipients
      .map((r) =>
        [
          r.email,
          r.name,
          r.status,
          String(r.attempts ?? 0),
          r.messageId || '',
          r.error || '',
        ]
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `delivery-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Control & Network Resilience Card */}
      <section className="bg-[#0B2219] border border-[#173B2B] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-emerald-50">Campaign Dispatch & Queue</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-200/70 mt-1">
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-100">
                {isOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    Network Online
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-300" />
                    Network Offline
                  </>
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span>Auto-pause on network loss active</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {campaignState !== 'running' ? (
              <button
                type="button"
                onClick={onStartOrResume}
                disabled={stats.pending === 0 && stats.sending === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                {campaignState === 'paused' ? 'Resume Send' : 'Start Send'}
              </button>
            ) : (
              <button
                type="button"
                onClick={onPause}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-950 bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pause className="w-4 h-4" />
                Pause
              </button>
            )}

            {(campaignState === 'running' || campaignState === 'paused') && (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-red-200 bg-red-950/60 hover:bg-red-900/60 border border-red-800/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-4 h-4" />
                Stop
              </button>
            )}

            {stats.failed > 0 && campaignState !== 'running' && (
              <button
                type="button"
                onClick={onRetryFailed}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry Failed ({stats.failed})
              </button>
            )}

            {(campaignState === 'completed' || campaignState === 'stopped') && (
              <button
                type="button"
                onClick={onNextRecipientList}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Input Next Recipient List
              </button>
            )}
          </div>
        </div>

        {/* Auto-resume preference */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#173B2B]">
          <label className="inline-flex items-center gap-2 text-xs text-emerald-100/85 cursor-pointer">
            <input
              type="checkbox"
              checked={autoResumeOnNetwork}
              onChange={(e) => setAutoResumeOnNetwork(e.target.checked)}
              className="rounded border-[#285E45] bg-[#071710] text-emerald-400 focus:ring-emerald-400/30"
            />
            Automatically resume sending when network connection is restored
          </label>

          <span className="text-xs font-mono tabular-nums text-emerald-300">
            {stats.pct}% ({stats.processed}/{stats.total})
          </span>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2.5 bg-[#071710] border border-[#173B2B] rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-200 ${
              campaignState === 'paused'
                ? 'bg-amber-400'
                : stats.failed > 0 && stats.sent === 0
                ? 'bg-red-400'
                : 'bg-emerald-400'
            }`}
            style={{ width: `${stats.pct}%` }}
          />
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
          <div className="p-3.5 bg-[#071710] border border-[#173B2B] rounded-lg">
            <div className="text-xs text-emerald-200/65">Total Recipients</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-50 mt-1">
              {stats.total}
            </div>
          </div>
          <div className="p-3.5 bg-[#071710] border border-[#173B2B] rounded-lg">
            <div className="text-xs text-emerald-200/65">Delivered</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-300 mt-1">
              {stats.sent}
            </div>
          </div>
          <div className="p-3.5 bg-[#071710] border border-[#173B2B] rounded-lg">
            <div className="text-xs text-emerald-200/65">Remaining</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-50 mt-1">
              {stats.pending + stats.sending}
            </div>
          </div>
          <div className="p-3.5 bg-[#071710] border border-[#173B2B] rounded-lg">
            <div className="text-xs text-emerald-200/65">Failed</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-red-300 mt-1">
              {stats.failed}
            </div>
          </div>
        </div>

        {/* Network / Status Notice */}
        {(pauseReason === 'network_lost' || statusNotice) && (
          <div
            className={`flex items-start gap-2.5 p-3.5 rounded-lg border text-xs ${
              pauseReason === 'network_lost'
                ? 'bg-amber-950/50 border-amber-500/40 text-amber-100'
                : 'bg-[#071710] border-[#1E4A36] text-emerald-100'
            }`}
          >
            {pauseReason === 'network_lost' ? (
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span>{statusNotice}</span>
          </div>
        )}
      </section>

      {/* Per-Recipient Delivery Log */}
      <section className="bg-[#0B2219] border border-[#173B2B] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#173B2B] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-emerald-50">Live Delivery Log</h3>
          <button
            type="button"
            disabled={recipients.length === 0}
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-300" />
            Export Log CSV
          </button>
        </div>

        {recipients.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-emerald-200/65">
            Add recipients to start tracking real-time SMTP delivery results.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#081A13] sticky top-0 border-b border-[#173B2B] text-xs font-medium text-emerald-200/70">
                <tr>
                  <th className="py-2.5 px-5">Recipient</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">SMTP Message-ID / Response</th>
                  <th className="py-2.5 px-5 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#143326] text-xs">
                {recipients.map((r) => (
                  <tr key={r.id} className="hover:bg-[#0E2B20]">
                    <td className="py-2.5 px-5">
                      <div className="font-mono text-emerald-50">{r.email}</div>
                      {r.name && <div className="text-emerald-200/65">{r.name}</div>}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {r.status === 'sent' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Delivered
                        </span>
                      )}
                      {r.status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-200/70">
                          <Clock className="w-3.5 h-3.5" />
                          Queued
                        </span>
                      )}
                      {r.status === 'sending' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Dispatching
                        </span>
                      )}
                      {r.status === 'failed' && (
                        <span className="inline-flex items-center gap-1.5 text-red-300 font-medium">
                          <XCircle className="w-3.5 h-3.5" />
                          Failed
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-emerald-200/70 max-w-md truncate">
                      {r.error ? (
                        <span className="text-red-300" title={r.error}>
                          {r.error}
                        </span>
                      ) : r.messageId ? (
                        <span title={r.messageId}>{r.messageId}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      <button
                        type="button"
                        disabled={campaignState === 'running' && r.status === 'sending'}
                        onClick={() =>
                          setRecipients((prev) => prev.filter((item) => item.id !== r.id))
                        }
                        aria-label={`Delete ${r.email}`}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs text-red-300 hover:bg-red-950/60 disabled:opacity-40 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Previous Sends History */}
      {history.length > 0 && (
        <section className="bg-[#0B2219] border border-[#173B2B] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#173B2B] flex items-center gap-2">
            <History className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-emerald-50">Recent Recipient List Sends</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#081A13] border-b border-[#173B2B] text-emerald-200/70">
                <tr>
                  <th className="py-2.5 px-5">Subject</th>
                  <th className="py-2.5 px-4">SMTP Host</th>
                  <th className="py-2.5 px-4 text-right">Sent / Total</th>
                  <th className="py-2.5 px-5 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#143326]">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-5 font-medium text-emerald-50 max-w-xs truncate">
                      {item.subject || '(No Subject)'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-200/75">{item.smtpHost}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-200">
                      {item.sent} / {item.total}
                      {item.failed > 0 && (
                        <span className="text-red-300 ml-1">({item.failed} failed)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono tabular-nums text-emerald-300/65">
                      {new Date(item.timestamp).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
