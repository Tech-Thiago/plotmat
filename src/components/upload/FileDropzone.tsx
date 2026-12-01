import { FileSpreadsheet, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  readScientificFile,
  SCIENTIFIC_FILE_ACCEPT,
  type RawInput,
} from '../../core/parser/index.ts';
import { SAMPLE_DATASETS, type SampleDatasetPreset } from './sampleDatasets.ts';

export interface FileDropzoneProps {
  activeFileName: string | null;
  activeEncoding: string | null;
  rowCount: number;
  columnCount: number;
  fileSizeBytes: number;
  onFileLoaded: (fileName: string, content: RawInput) => void;
  onSelectSample: (preset: SampleDatasetPreset) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

/**
 * Área de upload por drag-and-drop / seletor local de `.csv`/`.txt`
 * com botões rápidos para carregar conjuntos de dados de exemplo.
 */
export function FileDropzone({
  activeFileName,
  activeEncoding,
  rowCount,
  columnCount,
  fileSizeBytes,
  onFileLoaded,
  onSelectSample,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    const result = await readScientificFile(file);
    onFileLoaded(result.fileName, result.text);
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          1. Arquivo de Dados
        </h2>
      </div>

      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void readFile(e.dataTransfer.files?.[0]);
        }}
        className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed px-3 py-5 text-center transition-colors ${
          isDragging
            ? 'border-blue-500 bg-blue-50/70 dark:border-sky-400 dark:bg-sky-950/30'
            : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/70 dark:border-slate-700 dark:bg-[#1A2234]/60 dark:hover:border-slate-600'
        }`}
      >
        <Upload className="h-5 w-5 text-slate-500 dark:text-slate-300" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-100">
          Arraste um arquivo de equipamento aqui, ou clique para selecionar
        </p>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          CSV, TXT, TSV, DAT, ASC, XY, SP, JCAMP-DX (.jdx/.dx) e Excel (.xlsx/.xls)
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={SCIENTIFIC_FILE_ACCEPT}
          className="hidden"
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      <div className="mt-3">
        <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Carregar exemplo:
        </span>
        <div className="mt-2 flex flex-wrap gap-2">
          {SAMPLE_DATASETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectSample(preset)}
              className={`rounded border px-3 py-1.5 text-sm leading-snug font-medium transition-colors ${
                activeFileName === preset.fileName
                  ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              {preset.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {activeFileName && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#1A2234] dark:text-slate-200">
          <div className="flex min-w-0 items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-300" aria-hidden="true" />
            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
              {activeFileName}
            </span>
          </div>
          <span className="shrink-0 tabular-nums text-slate-600 dark:text-slate-300">
            {rowCount}×{columnCount} · {activeEncoding} · {formatBytes(fileSizeBytes)}
          </span>
        </div>
      )}
    </section>
  );
}
