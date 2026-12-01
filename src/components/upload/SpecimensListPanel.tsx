import { Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { SCIENTIFIC_FILE_ACCEPT } from '../../core/parser/index.ts';

export interface SpecimenListItem {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  includeInStats: boolean;
}

export interface SpecimensListPanelProps {
  specimens: readonly SpecimenListItem[];
  activeSpecimenId: string | null;
  onSelect: (id: string) => void;
  onAddFiles: (files: File[]) => void;
  onCycleColor: (id: string) => void;
  onRename: (id: string, nextName: string) => void;
  onToggleVisible: (id: string) => void;
  onToggleIncludeInStats: (id: string) => void;
  onRemove: (id: string) => void;
  onClearAll?: () => void;
}

/**
 * Painel gerenciador de corpos de prova na sidebar esquerda:
 * seleção ativa, paleta de cores, edição rápida de nome, visibilidade,
 * inclusão na estatística de réplicas e adição em lote.
 */
export function SpecimensListPanel({
  specimens,
  activeSpecimenId,
  onSelect,
  onAddFiles,
  onCycleColor,
  onRename,
  onToggleVisible,
  onToggleIncludeInStats,
  onRemove,
  onClearAll,
}: SpecimensListPanelProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const startEditing = (specimen: SpecimenListItem) => {
    setEditingId(specimen.id);
    setDraftName(specimen.name);
  };

  const commitRename = (id: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRename(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <section className="rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 px-3.5 py-2.5 dark:border-slate-800">
        <h2 className="tabular-nums text-sm font-semibold tracking-tight text-slate-800 dark:text-slate-100">
          Amostras carregadas ({specimens.length})
        </h2>
        <div className="flex shrink-0 items-center gap-1.5">
          {onClearAll && specimens.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              title="Remover todas as amostras e voltar ao início"
              aria-label="Remover todas as amostras e voltar ao início"
              className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/40 dark:hover:text-red-300"
            >
              Limpar
            </button>
          )}
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            title="Adicionar um ou mais arquivos (.csv, .txt, .dat, .jdx, .xlsx, ...) à sessão"
            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/80 px-2.5 py-1 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar
          </button>
        </div>
        <input
          ref={addInputRef}
          type="file"
          multiple
          accept={SCIENTIFIC_FILE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onAddFiles(Array.from(e.target.files));
            }
            e.target.value = '';
          }}
        />
      </div>

      <div className="max-h-64 space-y-1.5 overflow-y-auto p-2.5">
        {specimens.map((specimen) => {
          const isActive = specimen.id === activeSpecimenId;
          const isEditing = editingId === specimen.id;

          return (
            <div
              key={specimen.id}
              onClick={() => onSelect(specimen.id)}
              className={`group flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 transition-colors ${
                isActive
                  ? 'border-blue-500/70 bg-blue-50/60 dark:border-sky-400/70 dark:bg-sky-950/30'
                  : 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-[#1A2234]/50 dark:hover:border-slate-700 dark:hover:bg-[#1A2234]'
              }`}
            >
              {/* Bolinha de cor clicável */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCycleColor(specimen.id);
                }}
                title="Alternar cor da série"
                aria-label={`Alterar cor da amostra ${specimen.name}`}
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/80 shadow-xs transition-transform hover:scale-110 dark:border-slate-900"
                style={{ backgroundColor: specimen.color }}
              />

              {/* Nome editável */}
              <div
                className="min-w-0 flex-1"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  startEditing(specimen);
                }}
              >
                {isEditing ? (
                  <input
                    type="text"
                    autoFocus
                    value={draftName}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftName(e.target.value)}
                    onBlur={() => commitRename(specimen.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        commitRename(specimen.id);
                      } else if (e.key === 'Escape') {
                        setEditingId(null);
                      }
                    }}
                    className="w-full rounded border border-blue-500 bg-white px-1.5 py-0.5 text-xs font-medium text-slate-900 focus:outline-none dark:border-sky-400 dark:bg-[#111827] dark:text-slate-100"
                  />
                ) : (
                  <div className="flex items-center gap-1">
                    <span
                      className={`truncate text-xs font-medium ${
                        specimen.visible
                          ? 'text-slate-800 dark:text-slate-100'
                          : 'text-slate-400 line-through dark:text-slate-500'
                      }`}
                      title={specimen.name}
                    >
                      {specimen.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startEditing(specimen);
                      }}
                      title="Renomear amostra"
                      aria-label={`Renomear ${specimen.name}`}
                      className="shrink-0 rounded p-0.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              {/* Ações compactas */}
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleVisible(specimen.id);
                  }}
                  title={
                    specimen.visible
                      ? 'Ocultar curva no gráfico'
                      : 'Mostrar curva no gráfico'
                  }
                  aria-label={
                    specimen.visible
                      ? `Ocultar ${specimen.name}`
                      : `Exibir ${specimen.name}`
                  }
                  className={`rounded p-1 transition-colors ${
                    specimen.visible
                      ? 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700'
                      : 'text-slate-400 hover:bg-slate-200/70 dark:text-slate-500 dark:hover:bg-slate-700'
                  }`}
                >
                  {specimen.visible ? (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  aria-pressed={specimen.includeInStats}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleIncludeInStats(specimen.id);
                  }}
                  title="Incluir na estatística de réplicas"
                  className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold transition-colors ${
                    specimen.includeInStats
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-500 dark:hover:text-slate-300'
                  }`}
                >
                  Est.
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(specimen.id);
                  }}
                  title="Remover amostra"
                  aria-label={`Remover ${specimen.name}`}
                  className="rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
