import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Download,
  FileCode2,
  FolderOpen,
  Layers,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  exportNotebookToCsv,
  exportNotebookToLatex,
  exportNotebookToTsv,
  parseSessionFile,
  serializeSessionFile,
  type NotebookEntry,
  type SessionImportMode,
} from '../../core/session/sessionNotebook.ts';

export interface SessionNotebookDrawerProps {
  open: boolean;
  onClose: () => void;
  entries: readonly NotebookEntry[];
  storageError: string | null;
  onUpdateEntry: (id: string, patch: { sampleName?: string; notes?: string }) => void;
  onRemoveEntry: (id: string) => void;
  onClearAll: () => void;
  onImportEntries: (
    entries: readonly NotebookEntry[],
    mode: SessionImportMode,
  ) => void;
}

function triggerTextDownload(
  content: string,
  fileName: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function formatDateBadge(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function SessionNotebookDrawer({
  open,
  onClose,
  entries,
  storageError,
  onUpdateEntry,
  onRemoveEntry,
  onClearAll,
  onImportEntries,
}: SessionNotebookDrawerProps) {
  const [selectedSample, setSelectedSample] = useState<string>('__all__');
  const [searchQuery, setSearchQuery] = useState('');
  const [groupBySample, setGroupBySample] = useState(true);
  const [copiedTarget, setCopiedTarget] = useState<'tsv' | 'latex' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<NotebookEntry[] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const uniqueSampleNames = useMemo(() => {
    const names = new Set<string>();
    for (const entry of entries) {
      names.add(entry.sampleName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedSample !== '__all__' && entry.sampleName !== selectedSample) {
        return false;
      }
      if (!q) return true;
      const metricsText = Object.entries(entry.summaryMetrics)
        .map(([k, v]) => `${k} ${v}`)
        .join(' ')
        .toLowerCase();
      return (
        entry.sampleName.toLowerCase().includes(q) ||
        entry.techniqueLabel.toLowerCase().includes(q) ||
        (entry.notes?.toLowerCase().includes(q) ?? false) ||
        metricsText.includes(q)
      );
    });
  }, [entries, selectedSample, searchQuery]);

  const groupedEntries = useMemo(() => {
    const groups = new Map<string, NotebookEntry[]>();
    for (const entry of filteredEntries) {
      const list = groups.get(entry.sampleName) ?? [];
      list.push(entry);
      groups.set(entry.sampleName, list);
    }
    return Array.from(groups.entries());
  }, [filteredEntries]);

  if (!open) return null;

  const handleCopy = async (kind: 'tsv' | 'latex') => {
    if (filteredEntries.length === 0) return;
    const text =
      kind === 'tsv'
        ? exportNotebookToTsv(filteredEntries)
        : exportNotebookToLatex(filteredEntries);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(kind);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      setImportError('Não foi possível acessar a área de transferência do navegador.');
    }
  };

  const handleDownloadCsv = () => {
    if (filteredEntries.length === 0) return;
    const csv = exportNotebookToCsv(filteredEntries);
    triggerTextDownload(
      `\uFEFF${csv}`,
      `plotmat-caderno-${todayStamp()}.csv`,
      'text/csv;charset=utf-8',
    );
  };

  const handleSaveSession = () => {
    const json = serializeSessionFile(entries);
    triggerTextDownload(
      json,
      `plotmat-sessao-${todayStamp()}.plotmat.json`,
      'application/json;charset=utf-8',
    );
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportError(null);
    setPendingImport(null);

    try {
      const text = await file.text();
      const parsed = parseSessionFile(text);
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }

      if (entries.length === 0) {
        onImportEntries(parsed.file.entries, 'replace');
      } else {
        setPendingImport(parsed.file.entries);
      }
    } catch {
      setImportError('Erro ao ler o arquivo selecionado.');
    }
  };

  const renderEntryCard = (entry: NotebookEntry) => (
    <article
      key={entry.id}
      className="rounded-lg border border-slate-200/90 bg-white p-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
              {entry.techniqueLabel}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {formatDateBadge(entry.timestamp)}
            </span>
          </div>
          <input
            type="text"
            value={entry.sampleName}
            onChange={(e) =>
              onUpdateEntry(entry.id, { sampleName: e.target.value })
            }
            aria-label="Nome da amostra"
            className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold text-slate-900 transition-colors hover:border-slate-200 focus:border-blue-400 focus:bg-slate-50 focus:outline-none dark:text-slate-100 dark:hover:border-slate-700 dark:focus:border-sky-500 dark:focus:bg-[#1A2234]"
          />
        </div>

        <button
          type="button"
          onClick={() => onRemoveEntry(entry.id)}
          title="Remover registro"
          aria-label="Remover registro"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-md bg-slate-50/90 p-2 text-xs sm:grid-cols-3 dark:bg-[#0B0F19]/70">
        {Object.entries(entry.summaryMetrics).map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {k}
            </dt>
            <dd className="truncate font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
              {v}
            </dd>
          </div>
        ))}
      </dl>

      <input
        type="text"
        value={entry.notes ?? ''}
        onChange={(e) => onUpdateEntry(entry.id, { notes: e.target.value })}
        placeholder="Adicionar nota experimental (opcional)..."
        aria-label="Notas do registro"
        className="mt-2 w-full rounded-md border border-slate-200/80 bg-slate-50/60 px-2.5 py-1 text-xs text-slate-700 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-[#1A2234]/60 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:border-sky-500 dark:focus:bg-[#1A2234]"
      />
    </article>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-[2px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-notebook-title"
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-800 dark:bg-[#0B0F19]"
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-[#111827]">
          <div>
            <h2
              id="session-notebook-title"
              className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
            >
              Caderno de Resumo da Sessão
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {entries.length}{' '}
              {entries.length === 1 ? 'registro salvo' : 'registros salvos'} ·
              Persistido localmente no navegador
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Caderno de Resumo"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Barra de ações e exportação */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-white/80 px-5 py-2.5 dark:border-slate-800 dark:bg-[#111827]/70">
          <button
            type="button"
            disabled={filteredEntries.length === 0}
            onClick={() => {
              void handleCopy('tsv');
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedTarget === 'tsv' ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            ) : (
              <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedTarget === 'tsv' ? 'Copiado!' : 'Copiar TSV'}
          </button>

          <button
            type="button"
            disabled={filteredEntries.length === 0}
            onClick={() => {
              void handleCopy('latex');
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedTarget === 'latex' ? (
              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copiedTarget === 'latex' ? 'Copiado!' : 'Copiar LaTeX'}
          </button>

          <button
            type="button"
            disabled={filteredEntries.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Baixar CSV
          </button>

          <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-700" />

          <button
            type="button"
            onClick={handleSaveSession}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            Salvar sessão (.plotmat.json)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Abrir sessão
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.plotmat.json,application/json"
            onChange={(e) => {
              void handleFileChange(e);
            }}
            className="hidden"
          />

          {entries.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Limpar
            </button>
          )}
        </div>

        {/* Confirmações e alertas */}
        {(storageError || importError || confirmClear || pendingImport) && (
          <div className="space-y-2 border-b border-slate-200 bg-white px-5 py-2.5 text-xs dark:border-slate-800 dark:bg-[#111827]">
            {storageError && (
              <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Aviso de armazenamento local: {storageError}</span>
              </div>
            )}
            {importError && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                <span>{importError}</span>
                <button
                  type="button"
                  onClick={() => setImportError(null)}
                  className="font-semibold underline"
                >
                  Fechar
                </button>
              </div>
            )}
            {confirmClear && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50/70 px-3 py-2 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
                <span>Remover todos os {entries.length} registros do caderno?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setConfirmClear(false);
                    }}
                    className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700"
                  >
                    Confirmar limpeza
                  </button>
                </div>
              </div>
            )}
            {pendingImport && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 text-blue-900 dark:border-sky-500/30 dark:bg-sky-950/30 dark:text-sky-200">
                <span>
                  Sessão válida com {pendingImport.length}{' '}
                  {pendingImport.length === 1 ? 'registro' : 'registros'}. Como deseja importar?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onImportEntries(pendingImport, 'merge');
                      setPendingImport(null);
                    }}
                    className="rounded bg-blue-600 px-2.5 py-1 font-medium text-white hover:bg-blue-700"
                  >
                    Mesclar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onImportEntries(pendingImport, 'replace');
                      setPendingImport(null);
                    }}
                    className="rounded border border-blue-300 bg-white px-2.5 py-1 font-medium text-blue-700 hover:bg-blue-50 dark:border-sky-500/40 dark:bg-[#1A2234] dark:text-sky-300"
                  >
                    Substituir
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="px-1.5 py-1 text-slate-500 hover:text-slate-800 dark:text-slate-400"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Filtros */}
        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-100/70 px-5 py-2.5 dark:border-slate-800 dark:bg-[#111827]/40">
            <div className="relative min-w-[160px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar por amostra, técnica ou métrica..."
                className="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:focus:border-sky-500"
              />
            </div>

            <select
              value={selectedSample}
              onChange={(e) => setSelectedSample(e.target.value)}
              aria-label="Filtrar por amostra"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-400 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
            >
              <option value="__all__">Todas as amostras</option>
              {uniqueSampleNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setGroupBySample((prev) => !prev)}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                groupBySample
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Agrupar por amostra
            </button>
          </div>
        )}

        {/* Lista de entradas */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {entries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-slate-800 dark:bg-[#111827]/40">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Nenhum resultado registrado ainda
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Carregue uma amostra em qualquer técnica e clique em{' '}
                <strong className="font-semibold text-slate-800 dark:text-slate-200">
                  Registrar no resumo
                </strong>{' '}
                para cruzar resultados entre ensaios, exportar em TSV/CSV/LaTeX ou salvar sua sessão em{' '}
                <code>.plotmat.json</code>.
              </p>
            </div>
          ) : filteredEntries.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Nenhum registro corresponde aos filtros atuais.
            </p>
          ) : groupBySample ? (
            groupedEntries.map(([sampleName, groupItems]) => (
              <section key={sampleName} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                    {sampleName}
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {groupItems.length}{' '}
                    {groupItems.length === 1 ? 'técnica' : 'técnicas'}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {groupItems.map(renderEntryCard)}
                </div>
              </section>
            ))
          ) : (
            <div className="space-y-2.5">
              {filteredEntries.map(renderEntryCard)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
