import 'dotenv/config';
import express from 'express';
import nodemailer from 'nodemailer';
import type { SendMailOptions, Transporter } from 'nodemailer';
import type SMTPPool from 'nodemailer/lib/smtp-pool';
import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import type {
  BoostConfig,
  EmailAttachment,
  EmailMessageDraft,
  Recipient,
  SendBatchItemResult,
  SmtpConfig,
} from './src/types/mail.ts';

const PORT = Number(process.env.PORT) || 3000;

interface CachedTransport {
  transporter: Transporter<SMTPPool.SentMessageInfo>;
  lastUsed: number;
}

const transportCache = new Map<string, CachedTransport>();

// Clean up idle pooled SMTP transports every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of transportCache.entries()) {
    if (now - entry.lastUsed > 10 * 60 * 1000) {
      try {
        entry.transporter.close();
      } catch {
        // Ignore close errors on stale sockets
      }
      transportCache.delete(key);
    }
  }
}, 5 * 60 * 1000).unref();

function stripHeaderControlChars(value: string): string {
  return value.replace(/[\r\n\0]+/g, ' ').trim();
}

function isValidEmail(email: string): boolean {
  if (!email || email.length > 320) return false;
  return /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/.test(
    email.trim()
  );
}

function isBlockedSmtpHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase();
  if (!host || /[\s/\\]/.test(host)) return true;

  const blockedExact = new Set([
    'localhost',
    'localhost.localdomain',
    'ip6-localhost',
    'ip6-loopback',
    'metadata.google.internal',
    '0.0.0.0',
    '127.0.0.1',
    '::1',
    '169.254.169.254',
  ]);
  if (blockedExact.has(host)) return true;

  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    if (a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }

  if (net.isIPv6(host)) {
    const normalized = host.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd')
    ) {
      return true;
    }
  }

  return false;
}

function validateSmtpConfig(smtp: Partial<SmtpConfig>): string | null {
  if (!smtp || typeof smtp !== 'object') return 'Missing SMTP configuration.';
  if (!smtp.host || typeof smtp.host !== 'string' || !smtp.host.trim()) {
    return 'SMTP host is required.';
  }
  if (isBlockedSmtpHost(smtp.host)) {
    return 'Invalid or restricted SMTP host address.';
  }
  const port = Number(smtp.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return 'SMTP port must be between 1 and 65535.';
  }
  if (smtp.fromEmail && !isValidEmail(smtp.fromEmail)) {
    return 'Sender "From Email" address is not valid.';
  }
  return null;
}

function getTransportKey(smtp: SmtpConfig, boost: BoostConfig): string {
  const hash = crypto.createHash('sha256');
  hash.update(
    JSON.stringify({
      host: smtp.host.trim(),
      port: Number(smtp.port),
      security: smtp.security,
      user: smtp.user,
      pass: smtp.pass,
      rejectUnauthorized: smtp.rejectUnauthorized,
      poolEnabled: boost.poolEnabled,
      maxConnections: boost.maxConnections,
    })
  );
  return hash.digest('hex');
}

function resolveSecureFlags(port: number, security: SmtpConfig['security']) {
  if (security === 'ssl') {
    return { secure: true, requireTLS: false, ignoreTLS: false };
  }
  if (security === 'starttls') {
    return { secure: false, requireTLS: true, ignoreTLS: false };
  }
  if (security === 'none') {
    return { secure: false, requireTLS: false, ignoreTLS: true };
  }
  // Auto-detect based on standard port
  if (port === 465) {
    return { secure: true, requireTLS: false, ignoreTLS: false };
  }
  return { secure: false, requireTLS: false, ignoreTLS: false };
}

function getOrCreateTransporter(
  smtp: SmtpConfig,
  boost: BoostConfig
): Transporter<SMTPPool.SentMessageInfo> {
  const key = getTransportKey(smtp, boost);
  const existing = transportCache.get(key);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.transporter;
  }

  const port = Number(smtp.port);
  const { secure, requireTLS, ignoreTLS } = resolveSecureFlags(port, smtp.security);
  const maxConnections = Math.max(1, Math.min(20, Number(boost.maxConnections) || 5));

  const poolOptions: SMTPPool.Options = {
    pool: boost.poolEnabled !== false,
    maxConnections: boost.poolEnabled !== false ? maxConnections : 1,
    maxMessages: Infinity,
    host: smtp.host.trim(),
    port,
    secure,
    requireTLS,
    ignoreTLS,
    connectionTimeout: 30000,
    greetingTimeout: 30000,
    socketTimeout: 60000,
    tls: {
      rejectUnauthorized: smtp.rejectUnauthorized !== false,
      minVersion: 'TLSv1.2',
    },
    ...(smtp.user || smtp.pass
      ? {
          auth: {
            user: smtp.user,
            pass: smtp.pass,
          },
        }
      : {}),
  };

  const transporter = nodemailer.createTransport(poolOptions);
  transporter.on('error', (err) => {
    console.error('SMTP pooled transport error:', err instanceof Error ? err.message : err);
    transportCache.delete(key);
  });
  transportCache.set(key, { transporter, lastUsed: Date.now() });
  return transporter;
}

function createVerificationTransporter(smtp: SmtpConfig): Transporter {
  const port = Number(smtp.port);
  const { secure, requireTLS, ignoreTLS } = resolveSecureFlags(port, smtp.security);

  const transporter = nodemailer.createTransport({
    pool: false,
    host: smtp.host.trim(),
    port,
    secure,
    requireTLS,
    ignoreTLS,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
    tls: {
      rejectUnauthorized: smtp.rejectUnauthorized !== false,
      minVersion: 'TLSv1.2',
    },
    ...(smtp.user || smtp.pass
      ? {
          auth: {
            user: smtp.user,
            pass: smtp.pass,
          },
        }
      : {}),
  });

  transporter.on('error', (err) => {
    console.error('SMTP verification transport error:', err instanceof Error ? err.message : err);
  });

  return transporter;
}

function applyPersonalization(
  template: string,
  recipient: { email: string; name: string },
  fallbackName: string
): string {
  const effectiveName = (recipient.name || '').trim() || (fallbackName || '').trim();
  const firstName = effectiveName ? effectiveName.split(/\s+/)[0] : '';

  return template
    .replace(/\{\{\s*name\s*\}\}|\{\s*name\s*\}/gi, effectiveName)
    .replace(/\{\{\s*first_?name\s*\}\}|\{\s*first_?name\s*\}/gi, firstName)
    .replace(/\{\{\s*email\s*\}\}|\{\s*email\s*\}/gi, recipient.email);
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isTransientSmtpError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { responseCode?: number; code?: string; message?: string };
  if (e.responseCode && [421, 450, 451, 452, 454].includes(e.responseCode)) {
    return true;
  }
  const transientCodes = new Set([
    'ECONNECTION',
    'ECONNRESET',
    'ETIMEDOUT',
    'ESOCKET',
    'EPIPE',
    'EAGAIN',
    'ENOTFOUND',
  ]);
  if (e.code && transientCodes.has(e.code)) return true;
  const msg = (e.message || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('try again') ||
    msg.includes('too many') ||
    msg.includes('rate limit') ||
    msg.includes('socket close')
  );
}

function formatSmtpError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Unknown SMTP delivery error';
  const e = err as { response?: string; responseCode?: number; code?: string; message?: string };
  if (e.response) return e.response;
  if (e.message) return e.message;
  if (e.code) return `SMTP error (${e.code})`;
  return 'Unknown SMTP delivery error';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendSingleEmailWithRetry(
  transporter: Transporter<SMTPPool.SentMessageInfo>,
  smtp: SmtpConfig,
  boost: BoostConfig,
  message: EmailMessageDraft,
  recipient: Recipient,
  attachments: EmailAttachment[]
): Promise<SendBatchItemResult> {
  const cleanEmail = stripHeaderControlChars(recipient.email);
  if (!isValidEmail(cleanEmail)) {
    return {
      id: recipient.id,
      email: recipient.email,
      status: 'failed',
      error: 'Invalid recipient email address',
      attempts: 0,
    };
  }

  const fromEmail = stripHeaderControlChars(smtp.fromEmail || smtp.user || '');
  if (!isValidEmail(fromEmail)) {
    return {
      id: recipient.id,
      email: recipient.email,
      status: 'failed',
      error: 'Valid Sender From Email or SMTP Username email is required.',
      attempts: 0,
    };
  }

  const fromName = stripHeaderControlChars(smtp.fromName || '');
  const formattedFrom = fromName ? `"${fromName.replace(/"/g, '\\"')}" <${fromEmail}>` : fromEmail;

  const recipientName = stripHeaderControlChars(recipient.name || '');
  const formattedTo = recipientName
    ? `"${recipientName.replace(/"/g, '\\"')}" <${cleanEmail}>`
    : cleanEmail;

  const personalizedSubject = stripHeaderControlChars(
    applyPersonalization(message.subject || '(No Subject)', recipient, message.fallbackName || '')
  );

  const personalizedPlain = applyPersonalization(
    message.plainBody || '',
    recipient,
    message.fallbackName || ''
  );
  const personalizedHtml = applyPersonalization(
    message.htmlBody || '',
    recipient,
    message.fallbackName || ''
  );

  let textPart: string | undefined;
  let htmlPart: string | undefined;

  if (message.bodyMode === 'plain') {
    textPart = personalizedPlain;
  } else if (message.bodyMode === 'html') {
    htmlPart = personalizedHtml;
    if (boost.autoGeneratePlainFallback !== false && personalizedHtml.trim()) {
      textPart = htmlToPlainText(personalizedHtml);
    }
  } else {
    textPart = personalizedPlain;
    htmlPart = personalizedHtml;
  }

  const domainPart = fromEmail.split('@')[1] || 'mail.local';
  const generatedMessageId = `<${crypto.randomUUID()}@${domainPart}>`;

  const headers: Record<string, string> = {
    'X-Auto-Response-Suppress': 'OOF, AutoReply',
  };

  if (boost.includeUnsubscribeHeader && boost.unsubscribeUrlOrEmail?.trim()) {
    const unsub = stripHeaderControlChars(boost.unsubscribeUrlOrEmail);
    headers['List-Unsubscribe'] = unsub.includes('@') && !unsub.startsWith('http')
      ? `<mailto:${unsub}>`
      : `<${unsub}>`;
  }

  const cleanReplyTo = message.replyTo ? stripHeaderControlChars(message.replyTo) : '';

  const mailOptions: SendMailOptions = {
    from: formattedFrom,
    to: formattedTo,
    subject: personalizedSubject,
    messageId: generatedMessageId,
    ...(cleanReplyTo ? { replyTo: cleanReplyTo } : {}),
    ...(textPart !== undefined ? { text: textPart } : {}),
    ...(htmlPart !== undefined ? { html: htmlPart } : {}),
    headers,
    attachments: attachments.map((att) => ({
      filename: stripHeaderControlChars(att.filename || 'attachment'),
      content: Buffer.from(att.contentBase64, 'base64'),
      contentType: att.contentType || 'application/octet-stream',
    })),
  };

  const maxRetries = Math.max(0, Math.min(3, Number(boost.maxRetries) ?? 2));
  let attempts = 0;

  while (attempts <= maxRetries) {
    attempts += 1;
    try {
      const info = await transporter.sendMail(mailOptions);
      return {
        id: recipient.id,
        email: recipient.email,
        status: 'sent',
        messageId: info.messageId,
        response: info.response,
        attempts,
      };
    } catch (err) {
      if (attempts <= maxRetries && isTransientSmtpError(err)) {
        await sleep(600 * attempts);
        continue;
      }
      return {
        id: recipient.id,
        email: recipient.email,
        status: 'failed',
        error: formatSmtpError(err),
        attempts,
      };
    }
  }

  return {
    id: recipient.id,
    email: recipient.email,
    status: 'failed',
    error: 'Max retry attempts reached',
    attempts,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  app.post('/api/smtp/verify', async (req, res) => {
    let transporter: Transporter | null = null;
    try {
      const { smtp } = req.body as { smtp: SmtpConfig; boost?: BoostConfig };
      const validationError = validateSmtpConfig(smtp);
      if (validationError) {
        res.status(400).json({ ok: false, error: validationError });
        return;
      }

      transporter = createVerificationTransporter(smtp);
      await transporter.verify();

      if (!res.headersSent) {
        res.json({
          ok: true,
          message: `Connected and authenticated with ${smtp.host}:${smtp.port}`,
        });
      }
    } catch (err) {
      if (!res.headersSent) {
        res.status(400).json({
          ok: false,
          error: formatSmtpError(err),
        });
      }
    } finally {
      if (transporter) {
        try {
          transporter.close();
        } catch {
          // Ignore close errors
        }
      }
    }
  });

  app.post('/api/smtp/send-batch', async (req, res) => {
    try {
      const { smtp, boost, message, recipients, attachments } = req.body as {
        smtp: SmtpConfig;
        boost: BoostConfig;
        message: EmailMessageDraft;
        recipients: Recipient[];
        attachments?: EmailAttachment[];
      };

      const validationError = validateSmtpConfig(smtp);
      if (validationError) {
        res.status(400).json({ ok: false, error: validationError });
        return;
      }

      if (!Array.isArray(recipients) || recipients.length === 0) {
        res.status(400).json({ ok: false, error: 'Recipient batch cannot be empty.' });
        return;
      }

      if (!message || typeof message !== 'object') {
        res.status(400).json({ ok: false, error: 'Missing email message content.' });
        return;
      }

      const safeAttachments = Array.isArray(attachments) ? attachments : [];
      const transporter = getOrCreateTransporter(smtp, boost);

      const concurrency = Math.max(1, Math.min(15, Number(boost.concurrency) || 3));
      const delayMs = Math.max(0, Math.min(10000, Number(boost.delayMs) || 0));

      const results: SendBatchItemResult[] = new Array(recipients.length);
      let cursor = 0;

      async function worker() {
        while (cursor < recipients.length) {
          const index = cursor;
          cursor += 1;
          const recipient = recipients[index];
          if (!recipient) continue;

          results[index] = await sendSingleEmailWithRetry(
            transporter,
            smtp,
            boost,
            message,
            recipient,
            safeAttachments
          );

          if (delayMs > 0 && cursor < recipients.length) {
            await sleep(delayMs);
          }
        }
      }

      const workerCount = Math.min(concurrency, recipients.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      res.json({
        ok: true,
        results,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: formatSmtpError(err),
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Jay's Blaster server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
