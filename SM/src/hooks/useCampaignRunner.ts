import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BoostConfig,
  CampaignState,
  EmailAttachment,
  EmailMessageDraft,
  PauseReason,
  Recipient,
  SendBatchItemResult,
  SmtpConfig,
} from '../types/mail';

interface UseCampaignRunnerOptions {
  recipients: Recipient[];
  setRecipients: React.Dispatch<React.SetStateAction<Recipient[]>>;
  smtpProfiles: SmtpConfig[];
  activeSmtpId: string;
  rotateSmtps: boolean;
  boost: BoostConfig;
  message: EmailMessageDraft;
  attachments: EmailAttachment[];
  onCampaignSaved?: (summary: { total: number; sent: number; failed: number; smtpHost: string }) => void;
}

export function useCampaignRunner({
  recipients,
  setRecipients,
  smtpProfiles,
  activeSmtpId,
  rotateSmtps,
  boost,
  message,
  attachments,
  onCampaignSaved,
}: UseCampaignRunnerOptions) {
  const [campaignState, setCampaignState] = useState<CampaignState>('idle');
  const [pauseReason, setPauseReason] = useState<PauseReason>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [autoResumeOnNetwork, setAutoResumeOnNetwork] = useState<boolean>(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const stateRef = useRef<CampaignState>('idle');
  const abortControllerRef = useRef<AbortController | null>(null);
  const recipientsRef = useRef<Recipient[]>(recipients);
  const smtpProfilesRef = useRef<SmtpConfig[]>(smtpProfiles);
  const activeSmtpIdRef = useRef<string>(activeSmtpId);
  const rotateSmtpsRef = useRef<boolean>(rotateSmtps);
  const boostRef = useRef<BoostConfig>(boost);
  const messageRef = useRef<EmailMessageDraft>(message);
  const attachmentsRef = useRef<EmailAttachment[]>(attachments);
  const rotationIndexRef = useRef<number>(0);

  recipientsRef.current = recipients;
  smtpProfilesRef.current = smtpProfiles;
  activeSmtpIdRef.current = activeSmtpId;
  rotateSmtpsRef.current = rotateSmtps;
  boostRef.current = boost;
  messageRef.current = message;
  attachmentsRef.current = attachments;

  const updateState = useCallback((next: CampaignState, reason: PauseReason = null) => {
    stateRef.current = next;
    setCampaignState(next);
    setPauseReason(reason);
  }, []);

  const getEligibleSmtps = useCallback((): SmtpConfig[] => {
    const configured = smtpProfilesRef.current.filter((p) => p.host.trim().length > 0);
    if (rotateSmtpsRef.current && configured.length > 1) {
      return configured;
    }
    const active = smtpProfilesRef.current.find((p) => p.id === activeSmtpIdRef.current);
    return active ? [active] : configured.slice(0, 1);
  }, []);

  const pauseForNetworkLoss = useCallback(() => {
    if (stateRef.current !== 'running') return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    // Revert any 'sending' rows back to 'pending' so nothing is skipped
    setRecipients((prev) =>
      prev.map((r) => (r.status === 'sending' ? { ...r, status: 'pending' } : r))
    );
    updateState('paused', 'network_lost');
    setStatusNotice(
      'Network connection lost. Campaign paused automatically — remaining recipients are preserved.'
    );
  }, [setRecipients, updateState]);

  const dispatchLoop = useCallback(async () => {
    if (stateRef.current !== 'running') return;

    const eligibleSmtps = getEligibleSmtps();
    if (eligibleSmtps.length === 0 || !eligibleSmtps[0]?.host.trim()) {
      updateState('paused', 'manual');
      setStatusNotice('Configure a valid SMTP host before sending.');
      return;
    }

    while (stateRef.current === 'running') {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        pauseForNetworkLoss();
        return;
      }

      const pendingBatch = recipientsRef.current
        .filter((r) => r.status === 'pending')
        .slice(0, Math.max(1, Math.min(50, boostRef.current.batchSize || 10)));

      if (pendingBatch.length === 0) {
        updateState('completed', null);
        const all = recipientsRef.current;
        const sent = all.filter((r) => r.status === 'sent').length;
        const failed = all.filter((r) => r.status === 'failed').length;
        setStatusNotice(
          `Finished sending ${sent} of ${all.length} recipients. Subject and message body saved for your next recipient list.`
        );
        onCampaignSaved?.({
          total: all.length,
          sent,
          failed,
          smtpHost: eligibleSmtps.map((s) => s.host).join(', '),
        });
        return;
      }

      const batchIds = new Set(pendingBatch.map((r) => r.id));

      // Mark current batch as sending
      setRecipients((prev) =>
        prev.map((r) => (batchIds.has(r.id) ? { ...r, status: 'sending', error: undefined } : r))
      );

      const selectedSmtp =
        eligibleSmtps[rotationIndexRef.current % eligibleSmtps.length] || eligibleSmtps[0];
      rotationIndexRef.current += 1;

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch('/api/smtp/send-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            smtp: selectedSmtp,
            boost: boostRef.current,
            message: messageRef.current,
            recipients: pendingBatch,
            attachments: attachmentsRef.current,
          }),
        });

        // If user paused or stopped while request was in flight
        if (stateRef.current !== 'running') {
          setRecipients((prev) =>
            prev.map((r) =>
              batchIds.has(r.id) && r.status === 'sending' ? { ...r, status: 'pending' } : r
            )
          );
          return;
        }

        const data = (await res.json()) as {
          ok: boolean;
          results?: SendBatchItemResult[];
          error?: string;
        };

        if (!res.ok || !data.ok || !Array.isArray(data.results)) {
          // Server-side validation or SMTP config error
          const errMsg = data.error || `Server error (${res.status})`;
          setRecipients((prev) =>
            prev.map((r) =>
              batchIds.has(r.id) ? { ...r, status: 'failed', error: errMsg } : r
            )
          );
          if (res.status === 400) {
            updateState('paused', 'manual');
            setStatusNotice(`Paused due to configuration error: ${errMsg}`);
            return;
          }
          continue;
        }

        const resultMap = new Map<string, SendBatchItemResult>();
        for (const item of data.results) {
          resultMap.set(item.id, item);
        }

        setRecipients((prev) =>
          prev.map((r) => {
            const match = resultMap.get(r.id);
            if (!match) return r;
            return {
              ...r,
              status: match.status,
              messageId: match.messageId,
              error: match.error,
              attempts: match.attempts,
              sentAt: match.status === 'sent' ? Date.now() : r.sentAt,
            };
          })
        );
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        if (isAbort) {
          setRecipients((prev) =>
            prev.map((r) =>
              batchIds.has(r.id) && r.status === 'sending' ? { ...r, status: 'pending' } : r
            )
          );
          return;
        }

        // Network failure during active dispatch -> auto-pause
        pauseForNetworkLoss();
        return;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    }
  }, [getEligibleSmtps, onCampaignSaved, pauseForNetworkLoss, setRecipients, updateState]);

  const startOrResume = useCallback(() => {
    if (stateRef.current === 'running') return;
    if (!isOnline) {
      setStatusNotice('Cannot start while offline. Waiting for network connection.');
      return;
    }

    const pendingCount = recipientsRef.current.filter(
      (r) => r.status === 'pending' || r.status === 'sending'
    ).length;

    if (pendingCount === 0) {
      setStatusNotice('No pending recipients in queue. Add recipients or reset failed ones.');
      return;
    }

    setRecipients((prev) =>
      prev.map((r) => (r.status === 'sending' ? { ...r, status: 'pending' } : r))
    );

    if (!startedAt) {
      setStartedAt(Date.now());
    }
    setStatusNotice(null);
    updateState('running', null);
    void dispatchLoop();
  }, [dispatchLoop, isOnline, setRecipients, startedAt, updateState]);

  const pauseCampaign = useCallback(() => {
    if (stateRef.current !== 'running') return;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setRecipients((prev) =>
      prev.map((r) => (r.status === 'sending' ? { ...r, status: 'pending' } : r))
    );
    updateState('paused', 'manual');
    setStatusNotice('Campaign paused. Click Resume to continue from remaining recipients.');
  }, [setRecipients, updateState]);

  const stopCampaign = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setRecipients((prev) =>
      prev.map((r) => (r.status === 'sending' ? { ...r, status: 'pending' } : r))
    );
    updateState('stopped', null);
    const all = recipientsRef.current;
    const sent = all.filter((r) => r.status === 'sent').length;
    const failed = all.filter((r) => r.status === 'failed').length;
    const eligibleSmtps = getEligibleSmtps();
    if (sent > 0 || failed > 0) {
      onCampaignSaved?.({
        total: all.length,
        sent,
        failed,
        smtpHost: eligibleSmtps.map((s) => s.host).join(', ') || 'SMTP',
      });
    }
    setStatusNotice(
      'Campaign stopped. Your message body and subject remain saved for your next recipient list.'
    );
  }, [getEligibleSmtps, onCampaignSaved, setRecipients, updateState]);

  const retryFailed = useCallback(() => {
    setRecipients((prev) =>
      prev.map((r) => (r.status === 'failed' ? { ...r, status: 'pending', error: undefined } : r))
    );
    setStatusNotice('Failed recipients reset to pending. Click Resume or Start Send to retry.');
  }, [setRecipients]);

  // Monitor browser online/offline transitions
  useEffect(() => {
    const handleOffline = () => {
      setIsOnline(false);
      if (stateRef.current === 'running') {
        pauseForNetworkLoss();
      }
    };

    const handleOnline = async () => {
      setIsOnline(true);
      if (stateRef.current === 'paused' && pauseReason === 'network_lost') {
        try {
          const health = await fetch('/api/health');
          if (!health.ok) return;
          if (autoResumeOnNetwork) {
            setStatusNotice('Network restored — resuming delivery automatically.');
            startOrResume();
          } else {
            setStatusNotice('Network restored. Click Resume to continue sending.');
          }
        } catch {
          // Server still unreachable
        }
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [autoResumeOnNetwork, pauseForNetworkLoss, pauseReason, startOrResume]);

  // Periodic health check if paused due to network loss (handles server drop while navigator.onLine stayed true)
  useEffect(() => {
    if (campaignState !== 'paused' || pauseReason !== 'network_lost') return;

    const timer = setInterval(async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const res = await fetch('/api/health');
        if (res.ok) {
          setIsOnline(true);
          if (autoResumeOnNetwork) {
            setStatusNotice('Connection restored — resuming delivery automatically.');
            startOrResume();
          } else {
            setStatusNotice('Connection restored. Click Resume to continue sending.');
          }
        }
      } catch {
        // Still disconnected
      }
    }, 4000);

    return () => clearInterval(timer);
  }, [autoResumeOnNetwork, campaignState, pauseReason, startOrResume]);

  return {
    campaignState,
    pauseReason,
    isOnline,
    autoResumeOnNetwork,
    setAutoResumeOnNetwork,
    statusNotice,
    setStatusNotice,
    startedAt,
    startOrResume,
    pauseCampaign,
    stopCampaign,
    retryFailed,
    resetCampaignState: () => {
      updateState('idle', null);
      setStartedAt(null);
      setStatusNotice(null);
    },
  };
}
