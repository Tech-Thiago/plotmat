export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  title?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
}

/**
 * Interruptor acessível (role="switch") padronizado para claro e escuro.
 */
export function Switch({
  checked,
  onChange,
  label,
  title,
  size = 'sm',
  disabled = false,
  className = '',
}: SwitchProps) {
  const trackSize = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const thumbSize = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  const thumbTranslate =
    size === 'sm'
      ? checked
        ? 'translate-x-4.5'
        : 'translate-x-0.5'
      : checked
        ? 'translate-x-5.5'
        : 'translate-x-0.5';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      title={title}
      onClick={() => onChange(!checked)}
      className={`group inline-flex items-center gap-2.5 text-left select-none disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      <span
        className={`relative inline-flex shrink-0 items-center rounded-full transition-colors duration-150 focus-visible:outline-none ${trackSize} ${
          checked
            ? 'bg-blue-600 dark:bg-sky-500'
            : 'bg-slate-300 group-hover:bg-slate-400 dark:bg-slate-700 dark:group-hover:bg-slate-600'
        }`}
      >
        <span
          className={`inline-block rounded-full bg-white shadow-xs transition-transform duration-150 ${thumbSize} ${thumbTranslate}`}
        />
      </span>
      {label && (
        <span className="text-sm leading-snug font-medium text-slate-700 dark:text-slate-200">
          {label}
        </span>
      )}
    </button>
  );
}
