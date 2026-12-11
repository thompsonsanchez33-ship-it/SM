import { useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Code2,
  Eye,
  FileText,
  Paperclip,
  Trash2,
} from 'lucide-react';
import type {
  BodyMode,
  EmailAttachment,
  EmailMessageDraft,
  Recipient,
} from '../types/mail';
import { previewPersonalization } from '../utils/recipientParser';
import type { SavedTemplateSnapshot } from '../utils/storage';

interface ComposerPanelProps {
  message: EmailMessageDraft;
  setMessage: React.Dispatch<React.SetStateAction<EmailMessageDraft>>;
  attachments: EmailAttachment[];
  setAttachments: React.Dispatch<React.SetStateAction<EmailAttachment[]>>;
  recipients: Recipient[];
  savedTemplates: SavedTemplateSnapshot[];
  onSaveSnapshot: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ComposerPanel({
  message,
  setMessage,
  attachments,
  setAttachments,
  recipients,
  savedTemplates,
  onSaveSnapshot,
}: ComposerPanelProps) {
  const [showPreview, setShowPreview] = useState(true);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [snapshotNotice, setSnapshotNotice] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const plainRef = useRef<HTMLTextAreaElement | null>(null);
  const htmlRef = useRef<HTMLTextAreaElement | null>(null);
  const subjectRef = useRef<HTMLInputElement | null>(null);

  const sampleRecipient = useMemo(() => {
    const first = recipients[0];
    return {
      name: first?.name || 'Alex Rivera',
      email: first?.email || 'alex@example.com',
    };
  }, [recipients]);

  const previewSubject = useMemo(
    () =>
      previewPersonalization(
        message.subject,
        sampleRecipient.name,
        sampleRecipient.email,
        message.fallbackName
      ),
    [message.subject, message.fallbackName, sampleRecipient]
  );

  const previewPlain = useMemo(
    () =>
      previewPersonalization(
        message.plainBody,
        sampleRecipient.name,
        sampleRecipient.email,
        message.fallbackName
      ),
    [message.plainBody, message.fallbackName, sampleRecipient]
  );

  const previewHtml = useMemo(
    () =>
      previewPersonalization(
        message.htmlBody,
        sampleRecipient.name,
        sampleRecipient.email,
        message.fallbackName
      ),
    [message.htmlBody, message.fallbackName, sampleRecipient]
  );

  const insertToken = (
    target: 'subject' | 'plain' | 'html',
    token: '{name}' | '{first_name}' | '{email}'
  ) => {
    if (target === 'subject') {
      const el = subjectRef.current;
      if (!el) {
        setMessage((prev) => ({ ...prev, subject: `${prev.subject}${token}` }));
        return;
      }
      const start = el.selectionStart ?? message.subject.length;
      const end = el.selectionEnd ?? message.subject.length;
      const next = message.subject.slice(0, start) + token + message.subject.slice(end);
      setMessage((prev) => ({ ...prev, subject: next }));
      return;
    }

    const el = target === 'plain' ? plainRef.current : htmlRef.current;
    const field = target === 'plain' ? 'plainBody' : 'htmlBody';
    const current = message[field];
    if (!el) {
      setMessage((prev) => ({ ...prev, [field]: `${current}${token}` }));
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    setMessage((prev) => ({ ...prev, [field]: next }));
  };

  const handleAttachmentUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const loaded: EmailAttachment[] = [];
    for (const file of Array.from(files)) {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });

      loaded.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        contentBase64: base64,
      });
    }

    setAttachments((prev) => [...prev, ...loaded]);
    if (attachmentInputRef.current) {
      attachmentInputRef.current.value = '';
    }
  };

  const handleApplySnapshot = (snapshotId: string) => {
    const found = savedTemplates.find((t) => t.id === snapshotId);
    if (!found) return;
    setMessage({
      subject: found.subject,
      replyTo: found.replyTo,
      bodyMode: found.bodyMode,
      plainBody: found.plainBody,
      htmlBody: found.htmlBody,
      fallbackName: found.fallbackName,
    });
    setSnapshotNotice('Loaded saved subject & message body.');
  };

  return (
    <div className="space-y-6">
      {/* Persistence & Saved Templates Bar */}
      <div className="bg-[#0B2219] border border-[#173B2B] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs text-emerald-100/85">
          <BookmarkCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Subject, Reply-To, and full message body are automatically preserved after every send for your next recipient list.
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {savedTemplates.length > 0 && (
            <select
              aria-label="Restore saved message"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) handleApplySnapshot(e.target.value);
              }}
              className="px-3 py-1.5 text-xs bg-[#071710] border border-[#1E4A36] rounded-lg text-emerald-100 focus:outline-none focus:border-emerald-400 max-w-[240px]"
            >
              <option value="" disabled className="bg-[#0B2219] text-emerald-200">
                Restore previous message ({savedTemplates.length})
              </option>
              {savedTemplates.map((tpl) => (
                <option key={tpl.id} value={tpl.id} className="bg-[#0B2219] text-emerald-50">
                  {tpl.subject.slice(0, 40) || '(No Subject)'} ·{' '}
                  {new Date(tpl.savedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => {
              onSaveSnapshot();
              setSnapshotNotice('Saved current subject & body snapshot.');
            }}
            className="px-3 py-1.5 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Save Snapshot
          </button>
          {snapshotNotice && (
            <span className="text-xs text-emerald-300 font-medium">{snapshotNotice}</span>
          )}
        </div>
      </div>

      {/* Main Composer Grid */}
      <div className={`grid grid-cols-1 ${showPreview ? 'xl:grid-cols-12' : ''} gap-6 items-start`}>
        {/* Editor Column */}
        <section
          className={`${
            showPreview ? 'xl:col-span-7' : 'w-full'
          } bg-[#0B2219] border border-[#173B2B] rounded-xl p-6 space-y-5`}
        >
          {/* Headers: Subject, Reply-To, Fallback Name */}
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-medium text-emerald-200/85">
                  Email Subject <span className="text-red-400">*</span>
                </label>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-emerald-200/50">Insert:</span>
                  {(['{name}', '{first_name}', '{email}'] as const).map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertToken('subject', token)}
                      className="px-1.5 py-0.5 font-mono bg-[#102B20] hover:bg-[#173E2E] text-emerald-300 border border-[#1E4A36] rounded cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>
              </div>
              <input
                ref={subjectRef}
                type="text"
                value={message.subject}
                onChange={(e) => setMessage((prev) => ({ ...prev, subject: e.target.value }))}
                placeholder="Enter full email subject..."
                className="w-full px-3.5 py-2 text-sm bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                  Reply-To Address
                </label>
                <input
                  type="text"
                  value={message.replyTo}
                  onChange={(e) => setMessage((prev) => ({ ...prev, replyTo: e.target.value }))}
                  placeholder="reply@yourdomain.com or Support <reply@...>"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-200/85 mb-1.5">
                  Fallback when {'{name}'} is empty
                </label>
                <input
                  type="text"
                  value={message.fallbackName}
                  onChange={(e) =>
                    setMessage((prev) => ({ ...prev, fallbackName: e.target.value }))
                  }
                  placeholder="e.g. there or Valued Partner"
                  className="w-full px-3.5 py-2 text-sm bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
                />
              </div>
            </div>
          </div>

          {/* Format Mode Selector + Preview Toggle */}
          <div className="pt-2 border-t border-[#173B2B] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#071710] border border-[#173B2B] rounded-lg">
              {(
                [
                  { id: 'both', label: 'Plain + HTML' },
                  { id: 'html', label: 'HTML Only' },
                  { id: 'plain', label: 'Plain Text' },
                ] as Array<{ id: BodyMode; label: string }>
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setMessage((prev) => ({ ...prev, bodyMode: mode.id }))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    message.bodyMode === mode.id
                      ? 'bg-emerald-400 text-emerald-950 font-semibold'
                      : 'text-emerald-200/75 hover:text-emerald-50'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-emerald-300" />
              {showPreview ? 'Hide Preview' : 'Show Live Preview'}
            </button>
          </div>

          {/* HTML Editor */}
          {(message.bodyMode === 'html' || message.bodyMode === 'both') && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-200/90">
                  <Code2 className="w-4 h-4 text-emerald-400" />
                  <span>Full-Length HTML Message Body</span>
                  <span className="text-emerald-300/60 font-mono tabular-nums">
                    ({message.htmlBody.length.toLocaleString()} chars)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-emerald-200/50">Insert:</span>
                  {(['{name}', '{first_name}', '{email}'] as const).map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertToken('html', token)}
                      className="px-1.5 py-0.5 font-mono bg-[#102B20] hover:bg-[#173E2E] text-emerald-300 border border-[#1E4A36] rounded cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                ref={htmlRef}
                value={message.htmlBody}
                onChange={(e) => setMessage((prev) => ({ ...prev, htmlBody: e.target.value }))}
                rows={message.bodyMode === 'both' ? 11 : 16}
                placeholder="Paste any complete HTML email document or markup..."
                className="w-full px-3.5 py-3 text-xs font-mono leading-relaxed bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>
          )}

          {/* Plain Text Editor */}
          {(message.bodyMode === 'plain' || message.bodyMode === 'both') && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-200/90">
                  <FileText className="w-4 h-4 text-emerald-300" />
                  <span>Full-Length Plain Text Body</span>
                  <span className="text-emerald-300/60 font-mono tabular-nums">
                    ({message.plainBody.length.toLocaleString()} chars)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-emerald-200/50">Insert:</span>
                  {(['{name}', '{first_name}', '{email}'] as const).map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => insertToken('plain', token)}
                      className="px-1.5 py-0.5 font-mono bg-[#102B20] hover:bg-[#173E2E] text-emerald-300 border border-[#1E4A36] rounded cursor-pointer"
                    >
                      {token}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                ref={plainRef}
                value={message.plainBody}
                onChange={(e) => setMessage((prev) => ({ ...prev, plainBody: e.target.value }))}
                rows={message.bodyMode === 'both' ? 7 : 16}
                placeholder="Write your full-length plain text message..."
                className="w-full px-3.5 py-3 text-sm leading-relaxed bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
              />
            </div>
          )}

          {/* File Attachments */}
          <div className="pt-3 border-t border-[#173B2B] space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="text-xs font-medium text-emerald-200/90 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-emerald-400" />
                Email File Attachments ({attachments.length})
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0">
                <Paperclip className="w-3.5 h-3.5 text-emerald-300" />
                Attach Files
                <input
                  ref={attachmentInputRef}
                  type="file"
                  multiple
                  onChange={(e) => void handleAttachmentUpload(e.target.files)}
                  className="hidden"
                />
              </label>
            </div>

            {attachments.length > 0 && (
              <div className="divide-y divide-[#173B2B] border border-[#1E4A36] bg-[#071710] rounded-lg">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 truncate font-medium text-emerald-100">
                      {att.filename}
                      <span className="ml-2 font-mono text-emerald-300/60">
                        {formatBytes(att.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      className="text-red-300 hover:text-red-200 p-1 cursor-pointer shrink-0"
                      aria-label={`Remove attachment ${att.filename}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Live Sandboxed Preview Column */}
        {showPreview && (
          <section className="xl:col-span-5 bg-[#0B2219] border border-[#173B2B] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#173B2B] bg-[#081A13] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-emerald-50">Inbox Preview</h3>
                <p className="text-[11px] text-emerald-200/65">
                  Sample: {sampleRecipient.name} ({sampleRecipient.email})
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 bg-[#06150F] border border-[#173B2B] rounded-md">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    previewDevice === 'desktop'
                      ? 'bg-emerald-400 text-emerald-950 font-semibold'
                      : 'text-emerald-200/75'
                  }`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    previewDevice === 'mobile'
                      ? 'bg-emerald-400 text-emerald-950 font-semibold'
                      : 'text-emerald-200/75'
                  }`}
                >
                  Mobile
                </button>
              </div>
            </div>

            {/* Envelope Header Summary */}
            <div className="px-5 py-3 border-b border-[#173B2B] text-xs space-y-1 bg-[#0B2219]">
              <div className="flex gap-2">
                <span className="text-emerald-300/60 w-16 shrink-0">Subject:</span>
                <span className="font-semibold text-emerald-50 break-words">
                  {previewSubject || '(No Subject)'}
                </span>
              </div>
              {message.replyTo.trim() && (
                <div className="flex gap-2">
                  <span className="text-emerald-300/60 w-16 shrink-0">Reply-To:</span>
                  <span className="font-mono text-emerald-200 break-all">{message.replyTo}</span>
                </div>
              )}
              <div className="flex gap-2">
                <span className="text-emerald-300/60 w-16 shrink-0">Format:</span>
                <span className="text-emerald-200/80">
                  {message.bodyMode === 'both'
                    ? 'Multipart (Plain + HTML)'
                    : message.bodyMode === 'html'
                    ? 'HTML (+ Auto Plain Fallback)'
                    : 'Plain Text'}
                </span>
              </div>
            </div>

            <div className="p-4 bg-[#071710] flex justify-center">
              {message.bodyMode === 'plain' ? (
                <div
                  className={`bg-white border border-[#1E4A36] rounded-lg p-5 text-sm text-slate-900 whitespace-pre-wrap break-words min-h-[380px] max-h-[560px] overflow-y-auto ${
                    previewDevice === 'mobile' ? 'w-[340px]' : 'w-full'
                  }`}
                >
                  {previewPlain || <span className="text-slate-400">Empty plain text body</span>}
                </div>
              ) : (
                <iframe
                  title="HTML Email Preview"
                  sandbox=""
                  srcDoc={previewHtml}
                  className={`bg-white border border-[#1E4A36] rounded-lg min-h-[420px] h-[520px] transition-all ${
                    previewDevice === 'mobile' ? 'w-[360px]' : 'w-full'
                  }`}
                />
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
