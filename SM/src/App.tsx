import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Pause,
  Play,
  Send,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ComposerPanel } from './components/ComposerPanel';
import { DeliveryPanel } from './components/DeliveryPanel';
import { RecipientsPanel } from './components/RecipientsPanel';
import { SmtpPanel } from './components/SmtpPanel';
import { useCampaignRunner } from './hooks/useCampaignRunner';
import type {
  BoostConfig,
  EmailAttachment,
  EmailMessageDraft,
  Recipient,
  SavedCampaignHistoryItem,
  SmtpConfig,
} from './types/mail';
import {
  appendCampaignHistory,
  loadActiveSmtpId,
  loadBoostConfig,
  loadCampaignHistory,
  loadMessageDraft,
  loadRecipients,
  loadSavedTemplates,
  loadSmtpProfiles,
  saveActiveSmtpId,
  saveBoostConfig,
  saveMessageDraft,
  saveRecipients,
  saveSmtpProfiles,
  saveTemplateSnapshot,
  type SavedTemplateSnapshot,
} from './utils/storage';

type WorkspaceTab = 'compose' | 'recipients' | 'smtp' | 'delivery';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('compose');
  const [smtpProfiles, setSmtpProfiles] = useState<SmtpConfig[]>(() => loadSmtpProfiles());
  const [activeSmtpId, setActiveSmtpId] = useState<string>(() => loadActiveSmtpId());
  const [rotateSmtps, setRotateSmtps] = useState<boolean>(false);
  const [boost, setBoost] = useState<BoostConfig>(() => loadBoostConfig());
  const [message, setMessage] = useState<EmailMessageDraft>(() => loadMessageDraft());
  const [attachments, setAttachments] = useState<EmailAttachment[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>(() => loadRecipients());
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplateSnapshot[]>(() =>
    loadSavedTemplates()
  );
  const [history, setHistory] = useState<SavedCampaignHistoryItem[]>(() =>
    loadCampaignHistory()
  );
  const [actionAlert, setActionAlert] = useState<string | null>(null);

  // Persist message body, subject, replyTo automatically after every edit
  useEffect(() => {
    saveMessageDraft(message);
  }, [message]);

  // Persist SMTP profile metadata (passwords excluded) & active ID
  useEffect(() => {
    saveSmtpProfiles(smtpProfiles);
  }, [smtpProfiles]);

  useEffect(() => {
    saveActiveSmtpId(activeSmtpId);
  }, [activeSmtpId]);

  useEffect(() => {
    saveBoostConfig(boost);
  }, [boost]);

  useEffect(() => {
    saveRecipients(recipients);
  }, [recipients]);

  const activeSmtp = useMemo(
    () => smtpProfiles.find((p) => p.id === activeSmtpId) || smtpProfiles[0],
    [smtpProfiles, activeSmtpId]
  );

  const handleCampaignSaved = useCallback(
    (summary: { total: number; sent: number; failed: number; smtpHost: string }) => {
      // Explicitly snapshot message body and subject after each recipient list send
      saveMessageDraft(message);
      const updatedSnapshots = saveTemplateSnapshot(message);
      setSavedTemplates(updatedSnapshots);

      const updatedHistory = appendCampaignHistory({
        id: `hist_${Date.now()}`,
        timestamp: Date.now(),
        subject: message.subject,
        replyTo: message.replyTo,
        bodyMode: message.bodyMode,
        total: summary.total,
        sent: summary.sent,
        failed: summary.failed,
        smtpHost: summary.smtpHost,
      });
      setHistory(updatedHistory);
    },
    [message]
  );

  const runner = useCampaignRunner({
    recipients,
    setRecipients,
    smtpProfiles,
    activeSmtpId,
    rotateSmtps,
    boost,
    message,
    attachments,
    onCampaignSaved: handleCampaignSaved,
  });

  const stats = useMemo(() => {
    const total = recipients.length;
    const sent = recipients.filter((r) => r.status === 'sent').length;
    const failed = recipients.filter((r) => r.status === 'failed').length;
    const pending = recipients.filter((r) => r.status === 'pending' || r.status === 'sending').length;
    return { total, sent, failed, pending };
  }, [recipients]);

  const handlePrimaryDispatch = () => {
    setActionAlert(null);

    if (runner.campaignState === 'running') {
      runner.pauseCampaign();
      return;
    }

    if (runner.campaignState === 'paused') {
      setActiveTab('delivery');
      runner.startOrResume();
      return;
    }

    // Validate prerequisites before launching send
    if (!activeSmtp || !activeSmtp.host.trim()) {
      setActiveTab('smtp');
      setActionAlert('Enter your SMTP host and credentials before sending.');
      return;
    }

    if (!activeSmtp.fromEmail.trim() && !activeSmtp.user.includes('@')) {
      setActiveTab('smtp');
      setActionAlert('Provide a valid Sender From Email address in SMTP settings.');
      return;
    }

    if (recipients.length === 0) {
      setActiveTab('recipients');
      setActionAlert('Add at least one recipient before starting a send.');
      return;
    }

    if (stats.pending === 0) {
      setActiveTab('recipients');
      setActionAlert(
        'All current recipients are already processed. Add new recipients or reset statuses to Pending.'
      );
      return;
    }

    if (!message.subject.trim()) {
      setActiveTab('compose');
      setActionAlert('Please enter an email subject before sending.');
      return;
    }

    setActiveTab('delivery');
    runner.startOrResume();
  };

  const handleNextRecipientList = () => {
    // Keep subject, replyTo, plainBody, htmlBody, attachments, and SMTP intact; clear only recipient queue
    saveMessageDraft(message);
    setRecipients([]);
    runner.resetCampaignState();
    setActionAlert(null);
    setActiveTab('recipients');
  };

  const primaryCtaLabel =
    runner.campaignState === 'running'
      ? 'Pause Send'
      : runner.campaignState === 'paused'
      ? 'Resume Send'
      : 'Send Campaign';

  return (
    <div className="min-h-screen flex flex-col bg-[#06150F] text-emerald-50">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[#081C14] border-b border-[#173B2B] px-6 py-3.5 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('compose')}
          className="text-lg font-bold tracking-tight text-emerald-300 hover:text-emerald-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Jay's Blaster
        </button>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {(
            [
              { id: 'compose', label: 'Compose' },
              { id: 'recipients', label: 'Recipients' },
              { id: 'smtp', label: 'SMTP & Boost' },
              { id: 'delivery', label: 'Delivery Log' },
            ] as Array<{ id: WorkspaceTab; label: string }>
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActionAlert(null);
                  setActiveTab(item.id);
                }}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-emerald-400 text-emerald-50'
                    : 'border-transparent text-emerald-200/70 hover:text-emerald-50'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handlePrimaryDispatch}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              runner.campaignState === 'running'
                ? 'bg-amber-300 text-amber-950 hover:bg-amber-200'
                : 'bg-emerald-400 text-emerald-950 hover:bg-emerald-300'
            }`}
          >
            {runner.campaignState === 'running' ? (
              <Pause className="w-3.5 h-3.5" />
            ) : runner.campaignState === 'paused' ? (
              <Play className="w-3.5 h-3.5" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            {primaryCtaLabel}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <div className="md:hidden bg-[#081C14] border-b border-[#173B2B] px-4 py-2 flex items-center gap-2 overflow-x-auto">
        {(
          [
            { id: 'compose', label: 'Compose' },
            { id: 'recipients', label: 'Recipients' },
            { id: 'smtp', label: 'SMTP & Boost' },
            { id: 'delivery', label: 'Delivery Log' },
          ] as Array<{ id: WorkspaceTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              activeTab === item.id
                ? 'bg-emerald-400 text-emerald-950'
                : 'text-emerald-200/80 hover:bg-[#102B20]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Workspace: Sidebar + Content Viewport */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="lg:w-[264px] shrink-0 lg:border-r border-b lg:border-b-0 border-[#173B2B] bg-[#081A13] p-6 space-y-6">
          <div className="space-y-2">
            <div className="text-xs font-medium text-emerald-300/75">Workflow Sections</div>
            <div className="space-y-1">
              {(
                [
                  { id: 'smtp', label: '01. SMTP & Boost', meta: activeSmtp?.host || 'Not set' },
                  {
                    id: 'recipients',
                    label: '02. Recipients',
                    meta: `${stats.total} loaded`,
                  },
                  {
                    id: 'compose',
                    label: '03. Message Composer',
                    meta: message.bodyMode === 'both' ? 'Plain + HTML' : message.bodyMode.toUpperCase(),
                  },
                  {
                    id: 'delivery',
                    label: '04. Delivery Queue',
                    meta: `${stats.sent}/${stats.total} sent`,
                  },
                ] as Array<{ id: WorkspaceTab; label: string; meta: string }>
              ).map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setActionAlert(null);
                    setActiveTab(step.id);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    activeTab === step.id
                      ? 'bg-[#0E291E] border-emerald-400/50 text-emerald-50'
                      : 'bg-transparent border-transparent text-emerald-200/75 hover:bg-[#0D241B]'
                  }`}
                >
                  <div className="text-xs font-semibold">{step.label}</div>
                  <div className="text-[11px] text-emerald-300/65 truncate mt-0.5 font-mono">
                    {step.meta}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-5 border-t border-[#173B2B] space-y-3">
            <div className="text-xs font-medium text-emerald-300/75">Queue Summary</div>
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-emerald-200/70">Network</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium">
                  {runner.isOnline ? (
                    <>
                      <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Online</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3.5 h-3.5 text-amber-300" />
                      <span className="text-amber-300">Offline</span>
                    </>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-emerald-200/70">Boost Workers</dt>
                <dd className="font-mono tabular-nums text-emerald-100">
                  {boost.concurrency}x · {boost.maxConnections} conn
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-emerald-200/70">Pending</dt>
                <dd className="font-mono tabular-nums text-emerald-100">{stats.pending}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-emerald-200/70">Sent</dt>
                <dd className="font-mono tabular-nums text-emerald-300">{stats.sent}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-emerald-200/70">Failed</dt>
                <dd className="font-mono tabular-nums text-red-300">{stats.failed}</dd>
              </div>
            </dl>
          </div>

          {/* Persistent Controls inside Sidebar when active */}
          {(runner.campaignState === 'running' || runner.campaignState === 'paused') && (
            <div className="pt-5 border-t border-[#173B2B] space-y-2">
              <div className="text-xs font-medium text-emerald-300/75">Active Dispatch Controls</div>
              <div className="flex flex-col gap-2">
                {runner.campaignState === 'running' ? (
                  <button
                    type="button"
                    onClick={runner.pauseCampaign}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-950 bg-amber-300 hover:bg-amber-200 rounded-lg cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause Sending
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={runner.startOrResume}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume Sending
                  </button>
                )}
                <button
                  type="button"
                  onClick={runner.stopCampaign}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-red-200 bg-red-950/60 hover:bg-red-900/60 border border-red-700/60 rounded-lg cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  Stop Campaign
                </button>
              </div>
            </div>
          )}

          {(runner.campaignState === 'completed' || runner.campaignState === 'stopped') && (
            <div className="pt-5 border-t border-[#173B2B]">
              <button
                type="button"
                onClick={handleNextRecipientList}
                className="w-full px-3 py-2 text-xs font-medium text-emerald-100 bg-[#102B20] hover:bg-[#163A2B] border border-[#23533D] rounded-lg transition-colors cursor-pointer"
              >
                Input Next Recipient List
              </button>
            </div>
          )}
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 p-6 space-y-6">
          {/* Global Inline Alert / Network Pause Banner */}
          {(actionAlert || runner.pauseReason === 'network_lost' || !runner.isOnline) && (
            <div className="flex items-start justify-between gap-4 p-4 rounded-xl border border-amber-500/40 bg-amber-950/40 text-amber-100 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">
                    {!runner.isOnline || runner.pauseReason === 'network_lost'
                      ? 'Network connection lost — delivery paused automatically'
                      : 'Action required'}
                  </p>
                  <p className="text-xs text-amber-200/85 mt-0.5">
                    {actionAlert ||
                      runner.statusNotice ||
                      'Remaining recipients are safely queued until connection returns.'}
                  </p>
                </div>
              </div>
              {actionAlert && (
                <button
                  type="button"
                  onClick={() => setActionAlert(null)}
                  className="text-xs font-medium text-amber-200 hover:underline shrink-0 cursor-pointer"
                >
                  Dismiss
                </button>
              )}
            </div>
          )}

          {runner.campaignState === 'completed' && runner.statusNotice && activeTab !== 'delivery' && (
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-emerald-500/40 bg-[#0D281D] text-emerald-100 text-sm">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-medium">{runner.statusNotice}</span>
              </div>
              <button
                type="button"
                onClick={handleNextRecipientList}
                className="px-3 py-1.5 text-xs font-semibold bg-emerald-400 text-emerald-950 hover:bg-emerald-300 rounded-lg cursor-pointer"
              >
                Input Next Recipient List
              </button>
            </div>
          )}

          {activeTab === 'compose' && (
            <ComposerPanel
              message={message}
              setMessage={setMessage}
              attachments={attachments}
              setAttachments={setAttachments}
              recipients={recipients}
              savedTemplates={savedTemplates}
              onSaveSnapshot={() => {
                const updated = saveTemplateSnapshot(message);
                setSavedTemplates(updated);
              }}
            />
          )}

          {activeTab === 'recipients' && (
            <RecipientsPanel
              recipients={recipients}
              setRecipients={setRecipients}
              campaignState={runner.campaignState}
            />
          )}

          {activeTab === 'smtp' && (
            <SmtpPanel
              profiles={smtpProfiles}
              setProfiles={setSmtpProfiles}
              activeId={activeSmtpId}
              setActiveId={setActiveSmtpId}
              rotateSmtps={rotateSmtps}
              setRotateSmtps={setRotateSmtps}
              boost={boost}
              setBoost={setBoost}
            />
          )}

          {activeTab === 'delivery' && (
            <DeliveryPanel
              recipients={recipients}
              setRecipients={setRecipients}
              campaignState={runner.campaignState}
              pauseReason={runner.pauseReason}
              isOnline={runner.isOnline}
              autoResumeOnNetwork={runner.autoResumeOnNetwork}
              setAutoResumeOnNetwork={runner.setAutoResumeOnNetwork}
              statusNotice={runner.statusNotice}
              onStartOrResume={runner.startOrResume}
              onPause={runner.pauseCampaign}
              onStop={runner.stopCampaign}
              onRetryFailed={runner.retryFailed}
              onNextRecipientList={handleNextRecipientList}
              history={history}
            />
          )}
        </main>
      </div>
    </div>
  );
}
