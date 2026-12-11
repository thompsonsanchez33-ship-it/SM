import type {
  BoostConfig,
  EmailMessageDraft,
  Recipient,
  SavedCampaignHistoryItem,
  SmtpConfig,
} from '../types/mail';

const KEYS = {
  MESSAGE_DRAFT: 'mailcraft_message_draft_v1',
  SAVED_TEMPLATES: 'mailcraft_saved_templates_v1',
  SMTP_PROFILES: 'mailcraft_smtp_profiles_v1',
  ACTIVE_SMTP_ID: 'mailcraft_active_smtp_id_v1',
  BOOST_CONFIG: 'mailcraft_boost_config_v1',
  RECIPIENTS: 'mailcraft_recipients_v1',
  HISTORY: 'mailcraft_campaign_history_v1',
};

export interface SavedTemplateSnapshot {
  id: string;
  savedAt: number;
  subject: string;
  replyTo: string;
  bodyMode: EmailMessageDraft['bodyMode'];
  plainBody: string;
  htmlBody: string;
  fallbackName: string;
}

export const DEFAULT_MESSAGE_DRAFT: EmailMessageDraft = {
  subject: 'Hello {name}, important update inside',
  replyTo: '',
  bodyMode: 'both',
  plainBody:
    'Hi {name},\n\nWe wanted to share an important update with you in full detail.\n\nIf you have any questions, simply reply directly to this email.\n\nBest regards,\nThe Team',
  htmlBody: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 640px; margin: 0 auto; color: #0f172a; line-height: 1.65; padding: 24px;">
  <h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 600; color: #0f172a;">Hi {name},</h2>
  <p style="margin: 0 0 16px; font-size: 15px; color: #334155;">
    We wanted to share an important update with you in full detail. Every section of this message is formatted cleanly for direct inbox delivery.
  </p>
  <p style="margin: 0 0 24px; font-size: 15px; color: #334155;">
    If you have any questions, simply reply directly to this message.
  </p>
  <p style="margin: 0; font-size: 14px; color: #64748b;">
    Best regards,<br />
    <strong>Your Dispatch Team</strong>
  </p>
</div>`,
  fallbackName: 'there',
};

export const DEFAULT_BOOST_CONFIG: BoostConfig = {
  poolEnabled: true,
  maxConnections: 8,
  concurrency: 4,
  delayMs: 25,
  maxRetries: 2,
  batchSize: 12,
  autoGeneratePlainFallback: true,
  includeUnsubscribeHeader: false,
  unsubscribeUrlOrEmail: '',
};

export function createDefaultSmtpProfile(): SmtpConfig {
  return {
    id: 'smtp_default',
    label: 'Primary SMTP Server',
    host: '',
    port: 587,
    security: 'auto',
    user: '',
    pass: '',
    fromName: '',
    fromEmail: '',
    rejectUnauthorized: true,
  };
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMessageDraft(): EmailMessageDraft {
  const saved = safeReadJson<Partial<EmailMessageDraft> | null>(KEYS.MESSAGE_DRAFT, null);
  if (!saved) return DEFAULT_MESSAGE_DRAFT;
  return {
    ...DEFAULT_MESSAGE_DRAFT,
    ...saved,
  };
}

export function saveMessageDraft(draft: EmailMessageDraft): void {
  safeWriteJson(KEYS.MESSAGE_DRAFT, draft);
}

export function loadSavedTemplates(): SavedTemplateSnapshot[] {
  return safeReadJson<SavedTemplateSnapshot[]>(KEYS.SAVED_TEMPLATES, []);
}

export function saveTemplateSnapshot(draft: EmailMessageDraft): SavedTemplateSnapshot[] {
  const existing = loadSavedTemplates();
  const isDuplicateOfLatest =
    existing.length > 0 &&
    existing[0].subject === draft.subject &&
    existing[0].plainBody === draft.plainBody &&
    existing[0].htmlBody === draft.htmlBody &&
    existing[0].replyTo === draft.replyTo;

  if (isDuplicateOfLatest) {
    return existing;
  }

  const next: SavedTemplateSnapshot[] = [
    {
      id: `tpl_${Date.now()}`,
      savedAt: Date.now(),
      subject: draft.subject,
      replyTo: draft.replyTo,
      bodyMode: draft.bodyMode,
      plainBody: draft.plainBody,
      htmlBody: draft.htmlBody,
      fallbackName: draft.fallbackName,
    },
    ...existing,
  ].slice(0, 15);

  safeWriteJson(KEYS.SAVED_TEMPLATES, next);
  return next;
}

// Store SMTP profile metadata (without passwords) in localStorage so passwords stay in memory
export function loadSmtpProfiles(): SmtpConfig[] {
  const saved = safeReadJson<Omit<SmtpConfig, 'pass'>[] | null>(KEYS.SMTP_PROFILES, null);
  if (!saved || saved.length === 0) {
    return [createDefaultSmtpProfile()];
  }
  return saved.map((item) => ({
    ...createDefaultSmtpProfile(),
    ...item,
    pass: '',
  }));
}

export function saveSmtpProfiles(profiles: SmtpConfig[]): void {
  const sanitized = profiles.map(({ pass: _omit, ...rest }) => rest);
  safeWriteJson(KEYS.SMTP_PROFILES, sanitized);
}

export function loadActiveSmtpId(): string {
  return localStorage.getItem(KEYS.ACTIVE_SMTP_ID) || 'smtp_default';
}

export function saveActiveSmtpId(id: string): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_SMTP_ID, id);
  } catch {
    // Ignore storage errors
  }
}

export function loadBoostConfig(): BoostConfig {
  const saved = safeReadJson<Partial<BoostConfig> | null>(KEYS.BOOST_CONFIG, null);
  return { ...DEFAULT_BOOST_CONFIG, ...saved };
}

export function saveBoostConfig(config: BoostConfig): void {
  safeWriteJson(KEYS.BOOST_CONFIG, config);
}

export function loadRecipients(): Recipient[] {
  const saved = safeReadJson<Recipient[]>(KEYS.RECIPIENTS, []);
  // Recover any interrupted 'sending' items back to 'pending' on reload
  return saved.map((r) => (r.status === 'sending' ? { ...r, status: 'pending' } : r));
}

export function saveRecipients(recipients: Recipient[]): void {
  safeWriteJson(KEYS.RECIPIENTS, recipients);
}

export function loadCampaignHistory(): SavedCampaignHistoryItem[] {
  return safeReadJson<SavedCampaignHistoryItem[]>(KEYS.HISTORY, []);
}

export function appendCampaignHistory(item: SavedCampaignHistoryItem): SavedCampaignHistoryItem[] {
  const existing = loadCampaignHistory();
  const next = [item, ...existing].slice(0, 30);
  safeWriteJson(KEYS.HISTORY, next);
  return next;
}
