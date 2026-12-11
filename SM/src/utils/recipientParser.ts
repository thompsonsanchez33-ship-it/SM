import type { Recipient } from '../types/mail';

const EMAIL_REGEX = /^[^\s@<>()[\]\\,;:\s"]+@[^\s@<>()[\]\\,;:\s"]+\.[^\s@<>()[\]\\,;:\s"]{2,}$/;

export function isValidEmailAddress(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function createRecipientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNameAndEmailToken(token: string): { email: string; name: string } | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  // Format: "Jane Doe" <jane@example.com> or Jane Doe <jane@example.com>
  const angleMatch = trimmed.match(/^(.*?)\s*<([^<>]+)>\s*$/);
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim();
    if (isValidEmailAddress(email)) {
      return { email, name };
    }
  }

  // Plain email only
  if (isValidEmailAddress(trimmed)) {
    return { email: trimmed, name: '' };
  }

  return null;
}

export function parsePlainRecipientText(rawText: string): {
  recipients: Recipient[];
  invalidLines: string[];
} {
  const recipients: Recipient[] = [];
  const invalidLines: string[] = [];

  if (!rawText.trim()) {
    return { recipients, invalidLines };
  }

  const lines = rawText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Check if line contains tab or pipe or comma separating email and name
    // Case 1: multiple emails separated by comma/semicolon without names, e.g. "a@x.com, b@y.com"
    if (line.includes(';') || (line.includes(',') && !line.includes('<'))) {
      const delimiter = line.includes(';') ? ';' : ',';
      const parts = splitCsvLine(line, delimiter).filter(Boolean);

      // If all parts are valid emails, treat as list of emails
      if (parts.length > 1 && parts.every((p) => isValidEmailAddress(p))) {
        for (const p of parts) {
          recipients.push({
            id: createRecipientId(),
            email: p.trim(),
            name: '',
            status: 'pending',
          });
        }
        continue;
      }

      // If 2+ parts where one is an email and another is a name (e.g. "jane@x.com, Jane Doe" or "Jane Doe, jane@x.com")
      if (parts.length >= 2) {
        const emailIdx = parts.findIndex((p) => isValidEmailAddress(p));
        if (emailIdx !== -1) {
          const email = parts[emailIdx].trim();
          const nameParts = parts.filter((_, idx) => idx !== emailIdx);
          const name = nameParts[0]?.replace(/^["']|["']$/g, '').trim() || '';
          recipients.push({
            id: createRecipientId(),
            email,
            name,
            status: 'pending',
          });
          continue;
        }
      }
    }

    // Tab-separated: email\tname or name\temail
    if (line.includes('\t')) {
      const parts = line.split('\t').map((p) => p.trim());
      const emailIdx = parts.findIndex((p) => isValidEmailAddress(p));
      if (emailIdx !== -1) {
        const email = parts[emailIdx];
        const name = parts.find((_, idx) => idx !== emailIdx) || '';
        recipients.push({
          id: createRecipientId(),
          email,
          name,
          status: 'pending',
        });
        continue;
      }
    }

    // Single token: "Name <email>" or "email"
    const parsed = parseNameAndEmailToken(line);
    if (parsed) {
      recipients.push({
        id: createRecipientId(),
        email: parsed.email,
        name: parsed.name,
        status: 'pending',
      });
    } else {
      invalidLines.push(line);
    }
  }

  return { recipients, invalidLines };
}

export function parseRecipientFileContent(
  fileName: string,
  content: string
): {
  recipients: Recipient[];
  invalidCount: number;
} {
  const lower = fileName.toLowerCase();
  const recipients: Recipient[] = [];
  let invalidCount = 0;

  if (lower.endsWith('.json')) {
    try {
      const parsed = JSON.parse(content);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.recipients) ? parsed.recipients : [];
      for (const item of list) {
        if (typeof item === 'string') {
          const token = parseNameAndEmailToken(item);
          if (token) {
            recipients.push({
              id: createRecipientId(),
              email: token.email,
              name: token.name,
              status: 'pending',
            });
          } else {
            invalidCount += 1;
          }
        } else if (item && typeof item === 'object') {
          const rawEmail = String(item.email || item.Email || item.address || '').trim();
          const rawName = String(
            item.name || item.Name || item.fullName || item.full_name || item.firstName || ''
          ).trim();
          if (isValidEmailAddress(rawEmail)) {
            recipients.push({
              id: createRecipientId(),
              email: rawEmail,
              name: rawName,
              status: 'pending',
            });
          } else {
            invalidCount += 1;
          }
        }
      }
      return { recipients, invalidCount };
    } catch {
      // Fall back to plain parser if invalid JSON
    }
  }

  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) return { recipients, invalidCount };

    const delimiter = lower.endsWith('.tsv') ? '\t' : lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
    const firstCols = splitCsvLine(lines[0], delimiter).map((c) => c.toLowerCase().replace(/[^a-z0-9_]/g, ''));

    const hasHeader =
      firstCols.some((c) => c === 'email' || c === 'emailaddress' || c === 'mail') ||
      firstCols.some((c) => c === 'name' || c === 'fullname' || c === 'firstname');

    let emailCol = firstCols.findIndex((c) => c === 'email' || c === 'emailaddress' || c === 'mail');
    let nameCol = firstCols.findIndex((c) => c === 'name' || c === 'fullname' || c === 'recipientname');
    if (nameCol === -1) {
      nameCol = firstCols.findIndex((c) => c === 'firstname' || c === 'first');
    }

    const startIdx = hasHeader ? 1 : 0;

    for (let i = startIdx; i < lines.length; i += 1) {
      const cols = splitCsvLine(lines[i], delimiter);
      if (cols.length === 0) continue;

      let email = '';
      let name = '';

      if (hasHeader && emailCol !== -1) {
        email = (cols[emailCol] || '').trim();
        name = nameCol !== -1 ? (cols[nameCol] || '').trim() : '';
      } else {
        const foundEmailIdx = cols.findIndex((c) => isValidEmailAddress(c));
        if (foundEmailIdx !== -1) {
          email = cols[foundEmailIdx].trim();
          const otherIdx = cols.findIndex((_, idx) => idx !== foundEmailIdx);
          name = otherIdx !== -1 ? cols[otherIdx].trim() : '';
        } else if (cols.length === 1) {
          const token = parseNameAndEmailToken(cols[0]);
          if (token) {
            email = token.email;
            name = token.name;
          }
        }
      }

      if (isValidEmailAddress(email)) {
        recipients.push({
          id: createRecipientId(),
          email,
          name,
          status: 'pending',
        });
      } else {
        invalidCount += 1;
      }
    }

    return { recipients, invalidCount };
  }

  // Plain .txt or unknown text format
  const plainResult = parsePlainRecipientText(content);
  return {
    recipients: plainResult.recipients,
    invalidCount: plainResult.invalidLines.length,
  };
}

export function deduplicateRecipients(list: Recipient[]): {
  deduped: Recipient[];
  removedCount: number;
} {
  const seen = new Set<string>();
  const deduped: Recipient[] = [];
  let removedCount = 0;

  for (const r of list) {
    const key = r.email.trim().toLowerCase();
    if (seen.has(key)) {
      removedCount += 1;
      continue;
    }
    seen.add(key);
    deduped.push(r);
  }

  return { deduped, removedCount };
}

export function previewPersonalization(
  template: string,
  name: string,
  email: string,
  fallbackName: string
): string {
  const effectiveName = name.trim() || fallbackName.trim();
  const firstName = effectiveName ? effectiveName.split(/\s+/)[0] : '';

  return template
    .replace(/\{\{\s*name\s*\}\}|\{\s*name\s*\}/gi, effectiveName)
    .replace(/\{\{\s*first_?name\s*\}\}|\{\s*first_?name\s*\}/gi, firstName)
    .replace(/\{\{\s*email\s*\}\}|\{\s*email\s*\}/gi, email);
}
