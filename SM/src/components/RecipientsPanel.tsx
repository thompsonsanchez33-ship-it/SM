import { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Filter,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  XCircle,
} from 'lucide-react';
import type { CampaignState, Recipient, RecipientStatus } from '../types/mail';
import {
  deduplicateRecipients,
  parsePlainRecipientText,
  parseRecipientFileContent,
} from '../utils/recipientParser';

interface RecipientsPanelProps {
  recipients: Recipient[];
  setRecipients: React.Dispatch<React.SetStateAction<Recipient[]>>;
  campaignState: CampaignState;
}

export function RecipientsPanel({
  recipients,
  setRecipients,
  campaignState,
}: RecipientsPanelProps) {
  const [plainInput, setPlainInput] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RecipientStatus>('all');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isRunning = campaignState === 'running';

  const counts = useMemo(() => {
    let pending = 0;
    let sending = 0;
    let sent = 0;
    let failed = 0;
    for (const r of recipients) {
      if (r.status === 'pending') pending += 1;
      else if (r.status === 'sending') sending += 1;
      else if (r.status === 'sent') sent += 1;
      else if (r.status === 'failed') failed += 1;
    }
    return { total: recipients.length, pending, sending, sent, failed };
  }, [recipients]);

  const filteredRecipients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipients.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.email.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (r.error || '').toLowerCase().includes(q)
      );
    });
  }, [recipients, searchQuery, statusFilter]);

  const handlePlainImport = (mode: 'append' | 'replace') => {
    const { recipients: parsed, invalidLines } = parsePlainRecipientText(plainInput);
    if (parsed.length === 0) {
      setImportFeedback(
        invalidLines.length > 0
          ? `No valid emails found (${invalidLines.length} unrecognized lines).`
          : 'Paste at least one valid email address.'
      );
      return;
    }

    if (mode === 'replace') {
      setRecipients(parsed);
    } else {
      setRecipients((prev) => [...prev, ...parsed]);
    }
    setPlainInput('');
    setImportFeedback(
      `${mode === 'replace' ? 'Loaded' : 'Added'} ${parsed.length} recipient${
        parsed.length === 1 ? '' : 's'
      }${invalidLines.length > 0 ? ` (${invalidLines.length} invalid lines skipped)` : ''}.`
    );
  };

  const handleFileImport = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    let addedTotal = 0;
    let skippedTotal = 0;
    const collected: Recipient[] = [];

    for (const file of Array.from(files)) {
      const text = await file.text();
      const { recipients: parsed, invalidCount } = parseRecipientFileContent(file.name, text);
      collected.push(...parsed);
      addedTotal += parsed.length;
      skippedTotal += invalidCount;
    }

    if (collected.length > 0) {
      setRecipients((prev) => [...prev, ...collected]);
    }

    setImportFeedback(
      `Imported ${addedTotal} recipient${addedTotal === 1 ? '' : 's'} from file${
        skippedTotal > 0 ? ` (${skippedTotal} rows skipped)` : ''
      }.`
    );

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDeleteRecipient = (id: string) => {
    setRecipients((prev) => prev.filter((r) => r.id !== id));
  };

  const handleDeduplicate = () => {
    const { deduped, removedCount } = deduplicateRecipients(recipients);
    setRecipients(deduped);
    setImportFeedback(
      removedCount > 0
        ? `Removed ${removedCount} duplicate email${removedCount === 1 ? '' : 's'}.`
        : 'No duplicate email addresses found.'
    );
  };

  const handleResetStatuses = () => {
    setRecipients((prev) =>
      prev.map((r) => ({ ...r, status: 'pending', error: undefined, messageId: undefined }))
    );
    setImportFeedback('All recipient statuses reset to Pending.');
  };

  const handleClearAll = () => {
    setRecipients([]);
    setImportFeedback('Recipient list cleared. Your subject and message body are still saved.');
  };

  return (
    <div className="space-y-6">
      {/* Top Import Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Plain Text Input */}
        <section className="lg:col-span-7 bg-[#0B2219] border border-[#173B2B] rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-emerald-50">Plain Text Recipient Input</h2>
                <p className="text-sm text-emerald-200/70 mt-0.5">
                  Paste unlimited addresses: <span className="font-mono text-xs text-emerald-300">email</span>,{' '}
                  <span className="font-mono text-xs text-emerald-300">email, Name</span>, or{' '}
                  <span className="font-mono text-xs text-emerald-300">Name &lt;email&gt;</span>
                </p>
              </div>
              <UserPlus className="w-5 h-5 text-emerald-400/75 shrink-0" />
            </div>

            <textarea
              value={plainInput}
              onChange={(e) => setPlainInput(e.target.value)}
              rows={6}
              disabled={isRunning}
              placeholder={`jane@company.com, Jane Doe\nAlex Rivera <alex@studio.io>\nmark@example.org`}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400 disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-emerald-200/65">
              Supports <span className="font-mono text-emerald-300">{'{name}'}</span> personalization per recipient
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isRunning || !plainInput.trim()}
                onClick={() => handlePlainImport('replace')}
                className="px-3.5 py-2 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Replace List
              </button>
              <button
                type="button"
                disabled={isRunning || !plainInput.trim()}
                onClick={() => handlePlainImport('append')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Recipients
              </button>
            </div>
          </div>
        </section>

        {/* File / Attachment Import */}
        <section className="lg:col-span-5 bg-[#0B2219] border border-[#173B2B] rounded-xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-emerald-50">Import Recipient File</h2>
                <p className="text-sm text-emerald-200/70 mt-0.5">
                  Upload CSV, TXT, TSV, or JSON lists with <span className="font-mono text-xs text-emerald-300">email</span> &amp;{' '}
                  <span className="font-mono text-xs text-emerald-300">name</span> columns.
                </p>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-emerald-400/75 shrink-0" />
            </div>

            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!isRunning) void handleFileImport(e.dataTransfer.files);
              }}
              className={`mt-4 flex flex-col items-center justify-center text-center border border-dashed border-[#285E45] rounded-lg p-6 bg-[#071710] hover:bg-[#0E281D] transition-colors ${
                isRunning ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              }`}
            >
              <Upload className="w-6 h-6 text-emerald-400 mb-2" />
              <span className="text-sm font-medium text-emerald-100">
                Choose file or drag &amp; drop here
              </span>
              <span className="text-xs text-emerald-200/60 mt-1">
                .csv · .txt · .tsv · .json (unlimited rows)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.tsv,.json,text/csv,text/plain,application/json"
                multiple
                disabled={isRunning}
                onChange={(e) => void handleFileImport(e.target.files)}
                className="hidden"
              />
            </label>
          </div>

          {importFeedback && (
            <div className="text-xs text-emerald-100 bg-[#102B20] border border-[#22513C] rounded-lg px-3 py-2">
              {importFeedback}
            </div>
          )}
        </section>
      </div>

      {/* Recipient Table */}
      <section className="bg-[#0B2219] border border-[#173B2B] rounded-xl overflow-hidden">
        <div className="p-5 border-b border-[#173B2B] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <h3 className="font-semibold text-emerald-50">Recipient Queue</h3>
            <span className="text-emerald-700">·</span>
            <span className="text-emerald-200/80 font-mono tabular-nums text-xs">
              {counts.total} total
            </span>
            <span className="text-emerald-700">·</span>
            <span className="text-emerald-200/80 font-mono tabular-nums text-xs">
              {counts.pending} pending
            </span>
            <span className="text-emerald-700">·</span>
            <span className="text-emerald-300 font-mono tabular-nums text-xs">
              {counts.sent} sent
            </span>
            {counts.failed > 0 && (
              <>
                <span className="text-emerald-700">·</span>
                <span className="text-red-300 font-mono tabular-nums text-xs">
                  {counts.failed} failed
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRunning || recipients.length === 0}
              onClick={handleDeduplicate}
              className="px-3 py-1.5 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Deduplicate
            </button>
            <button
              type="button"
              disabled={isRunning || recipients.length === 0}
              onClick={handleResetStatuses}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-100 bg-[#113024] hover:bg-[#173E2E] border border-[#22513C] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Pending
            </button>
            <button
              type="button"
              disabled={isRunning || recipients.length === 0}
              onClick={handleClearAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-200 bg-red-950/60 hover:bg-red-900/60 border border-red-800/60 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All
            </button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="px-5 py-3 bg-[#081A13] border-b border-[#173B2B] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#06150F] border border-[#173B2B] rounded-lg">
            {(['all', 'pending', 'sent', 'failed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-emerald-400 text-emerald-950 font-semibold'
                    : 'text-emerald-200/75 hover:text-emerald-50'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-emerald-300/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by email, name, or error..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#071710] text-emerald-50 placeholder:text-emerald-200/35 border border-[#1E4A36] rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-400/20 focus:border-emerald-400"
            />
          </div>
        </div>

        {/* Table Body */}
        {recipients.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <Filter className="w-8 h-8 text-emerald-400/40 mx-auto mb-3" />
            <p className="text-sm font-medium text-emerald-100">No recipients loaded yet</p>
            <p className="text-xs text-emerald-200/65 mt-1 max-w-md mx-auto">
              Paste email addresses above or upload a CSV/TXT file. Your Subject and Message Body are preserved independently across recipient lists.
            </p>
          </div>
        ) : filteredRecipients.length === 0 ? (
          <div className="py-10 px-6 text-center text-sm text-emerald-200/65">
            No recipients match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#081A13] sticky top-0 z-10 border-b border-[#173B2B] text-xs font-medium text-emerald-200/70">
                <tr>
                  <th className="py-2.5 px-5 w-12 font-mono">#</th>
                  <th className="py-2.5 px-4">Email</th>
                  <th className="py-2.5 px-4">Name ({'{name}'})</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right w-24">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#143326] text-sm">
                {filteredRecipients.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-[#0E2B20] transition-colors">
                    <td className="py-2.5 px-5 text-xs font-mono tabular-nums text-emerald-300/50">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-emerald-50">
                      {r.email}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-emerald-100">
                      <input
                        type="text"
                        value={r.name}
                        disabled={isRunning}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRecipients((prev) =>
                            prev.map((item) => (item.id === r.id ? { ...item, name: val } : item))
                          );
                        }}
                        placeholder="—"
                        className="w-full max-w-[200px] px-2 py-1 text-xs text-emerald-50 placeholder:text-emerald-300/35 bg-transparent border border-transparent hover:border-[#24563F] focus:bg-[#071710] focus:border-emerald-400 rounded focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      {r.status === 'sent' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Sent
                        </span>
                      )}
                      {r.status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-200/75">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          Pending
                        </span>
                      )}
                      {r.status === 'sending' && (
                        <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
                          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                          Sending
                        </span>
                      )}
                      {r.status === 'failed' && (
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1.5 text-red-300 font-medium">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            Failed
                          </span>
                          {r.error && (
                            <p className="text-[11px] text-red-300/90 font-mono max-w-xs truncate" title={r.error}>
                              {r.error}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-5 text-right">
                      <button
                        type="button"
                        disabled={isRunning && r.status === 'sending'}
                        onClick={() => handleDeleteRecipient(r.id)}
                        aria-label={`Delete ${r.email}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-300 hover:bg-red-950/60 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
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
    </div>
  );
}
