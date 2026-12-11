export type SecurityMode = 'auto' | 'ssl' | 'starttls' | 'none';

export interface SmtpConfig {
  id: string;
  label: string;
  host: string;
  port: number;
  security: SecurityMode;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
  rejectUnauthorized: boolean;
}

export interface BoostConfig {
  poolEnabled: boolean;
  maxConnections: number;
  concurrency: number;
  delayMs: number;
  maxRetries: number;
  batchSize: number;
  autoGeneratePlainFallback: boolean;
  includeUnsubscribeHeader: boolean;
  unsubscribeUrlOrEmail: string;
}

export type BodyMode = 'plain' | 'html' | 'both';

export interface EmailAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  contentBase64: string;
}

export interface EmailMessageDraft {
  subject: string;
  replyTo: string;
  bodyMode: BodyMode;
  plainBody: string;
  htmlBody: string;
  fallbackName: string;
}

export type RecipientStatus = 'pending' | 'sending' | 'sent' | 'failed';

export interface Recipient {
  id: string;
  email: string;
  name: string;
  status: RecipientStatus;
  error?: string;
  messageId?: string;
  sentAt?: number;
  attempts?: number;
}

export type CampaignState = 'idle' | 'running' | 'paused' | 'stopped' | 'completed';

export type PauseReason = 'manual' | 'network_lost' | null;

export interface SendBatchItemResult {
  id: string;
  email: string;
  status: 'sent' | 'failed';
  messageId?: string;
  response?: string;
  error?: string;
  attempts: number;
}

export interface SavedCampaignHistoryItem {
  id: string;
  timestamp: number;
  subject: string;
  replyTo: string;
  bodyMode: BodyMode;
  total: number;
  sent: number;
  failed: number;
  smtpHost: string;
}
