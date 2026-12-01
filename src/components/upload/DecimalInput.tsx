import { useEffect, useState } from 'react';
import { formatDecimalPtBr, parseLocaleNumber } from './localeNumber.ts';

export interface DecimalInputProps {
  id?: string;
  value: number | null;
  onValueChange: (nextValue: number) => void;
  onClear?: () => void;
  decimals?: number;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Campo numérico controlado compatível com vírgula e ponto decimal (pt-BR / EN),
 * utilizando Inter tabular para alinhamento numérico consistente.
 */
export function DecimalInput({
  id,
  value,
  onValueChange,
  onClear,
  decimals = 4,
  placeholder,
  disabled = false,
  ariaLabel,
  className = '',
}: DecimalInputProps) {
  const [draft, setDraft] = useState<string>(() =>
    value !== null ? formatDecimalPtBr(value, decimals) : '',
  );
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value !== null ? formatDecimalPtBr(value, decimals) : '');
    }
  }, [value, decimals, focused]);

  const handleChange = (nextRaw: string) => {
    setDraft(nextRaw);
    if (nextRaw.trim() === '') {
      onClear?.();
      return;
    }
    const parsed = parseLocaleNumber(nextRaw);
    if (parsed !== null) {
      onValueChange(parsed);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (draft.trim() === '' && onClear) {
      onClear();
      setDraft('');
      return;
    }
    const parsed = parseLocaleNumber(draft);
    if (parsed !== null) {
      onValueChange(parsed);
      setDraft(formatDecimalPtBr(parsed, decimals));
    } else {
      setDraft(value !== null ? formatDecimalPtBr(value, decimals) : '');
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      value={draft}
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onChange={(e) => handleChange(e.target.value)}
      className={`tabular-nums rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-snug text-slate-900 transition-colors focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400 dark:focus:ring-sky-400/20 dark:disabled:bg-slate-900 dark:disabled:text-slate-500 ${className}`}
    />
  );
}
