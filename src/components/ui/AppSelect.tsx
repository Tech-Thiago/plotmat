import {
  Children,
  Fragment,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface AppSelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
  group?: string;
}

export interface AppSelectChangeEvent {
  target: { value: string };
  currentTarget: { value: string };
}

export interface AppSelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: AppSelectChangeEvent) => void;
  onValueChange?: (value: string) => void;
  options?: readonly AppSelectOption[];
  children?: ReactNode;
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  title?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
}

interface NormalizedOption {
  value: string;
  label: string;
  disabled: boolean;
  group?: string;
}

function extractText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function parseChildrenOptions(
  children: ReactNode,
  group?: string,
): NormalizedOption[] {
  const result: NormalizedOption[] = [];

  Children.forEach(children, (child) => {
    if (!isValidElement<Record<string, unknown>>(child)) return;

    if (child.type === Fragment) {
      result.push(
        ...parseChildrenOptions(child.props.children as ReactNode, group),
      );
      return;
    }

    if (child.type === 'optgroup') {
      const groupLabel =
        typeof child.props.label === 'string' ? child.props.label : undefined;
      result.push(
        ...parseChildrenOptions(child.props.children as ReactNode, groupLabel),
      );
      return;
    }

    if (child.type === 'option') {
      const label = extractText(child.props.children as ReactNode).trim();
      const rawVal = child.props.value;
      const value =
        rawVal !== undefined && rawVal !== null ? String(rawVal) : label;
      result.push({
        value,
        label: label || value,
        disabled: Boolean(child.props.disabled),
        group,
      });
    }
  });

  return result;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  openUpward: boolean;
}

/**
 * Dropdown acessível renderizado via Portal (`document.body`), imune ao bug de
 * fonte minúscula do `<select>` nativo no Chrome/Edge do Windows sob zoom.
 */
export function AppSelect({
  value,
  defaultValue,
  onChange,
  onValueChange,
  options,
  children,
  placeholder = 'Selecione...',
  disabled = false,
  id,
  name,
  title,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  className = '',
}: AppSelectProps) {
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue !== undefined ? String(defaultValue) : '',
  );
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const normalizedOptions = useMemo<NormalizedOption[]>(() => {
    if (options && options.length > 0) {
      return options.map((opt) => ({
        value: String(opt.value),
        label: opt.label,
        disabled: Boolean(opt.disabled),
        group: opt.group,
      }));
    }
    return parseChildrenOptions(children);
  }, [options, children]);

  const isControlled = value !== undefined;
  const currentValue = isControlled ? String(value) : internalValue;

  const selectedIndex = useMemo(
    () => normalizedOptions.findIndex((opt) => opt.value === currentValue),
    [normalizedOptions, currentValue],
  );

  const selectedOption =
    selectedIndex >= 0 ? normalizedOptions[selectedIndex] : null;

  const findNextEnabledIndex = useCallback(
    (startIndex: number, delta: 1 | -1): number => {
      const len = normalizedOptions.length;
      if (len === 0) return -1;
      for (let step = 1; step <= len; step += 1) {
        const idx = (startIndex + delta * step + len) % len;
        if (!normalizedOptions[idx].disabled) return idx;
      }
      return -1;
    },
    [normalizedOptions],
  );

  const computeCoords = useCallback((): MenuCoords | null => {
    const trigger = triggerRef.current;
    if (!trigger) return null;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 4;
    const edgeMargin = 8;
    const maxMenuH = 256; // max-h-64

    const estimatedH = Math.min(
      maxMenuH,
      Math.max(44, normalizedOptions.length * 40 + 12),
    );
    const spaceBelow = vh - rect.bottom - gap - edgeMargin;
    const spaceAbove = rect.top - gap - edgeMargin;
    const openUpward = spaceBelow < estimatedH && spaceAbove > spaceBelow;

    const minWidth = Math.min(rect.width, vw - edgeMargin * 2);
    const maxWidth = Math.min(
      Math.max(rect.width + 140, 320),
      vw - edgeMargin * 2,
    );
    const left = Math.max(
      edgeMargin,
      Math.min(rect.left, vw - minWidth - edgeMargin),
    );

    if (openUpward) {
      return {
        bottom: vh - rect.top + gap,
        left,
        minWidth,
        maxWidth,
        maxHeight: Math.max(0, Math.min(maxMenuH, Math.floor(spaceAbove))),
        openUpward: true,
      };
    }

    return {
      top: rect.bottom + gap,
      left,
      minWidth,
      maxWidth,
      maxHeight: Math.max(0, Math.min(maxMenuH, Math.floor(spaceBelow))),
      openUpward: false,
    };
  }, [normalizedOptions.length]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    setHighlightedIndex(-1);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled || normalizedOptions.length === 0) return;
    const nextCoords = computeCoords();
    setCoords(nextCoords);
    const initialIdx =
      selectedIndex >= 0 && !normalizedOptions[selectedIndex]?.disabled
        ? selectedIndex
        : findNextEnabledIndex(-1, 1);
    setHighlightedIndex(initialIdx);
    setOpen(true);
  }, [
    disabled,
    normalizedOptions,
    computeCoords,
    selectedIndex,
    findNextEnabledIndex,
  ]);

  const commitSelection = useCallback(
    (opt: NormalizedOption) => {
      if (opt.disabled) return;
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      if (opt.value !== currentValue) {
        const syntheticEvent: AppSelectChangeEvent = {
          target: { value: opt.value },
          currentTarget: { value: opt.value },
        };
        onChange?.(syntheticEvent);
        onValueChange?.(opt.value);
      }
      closeMenu(true);
    },
    [isControlled, currentValue, onChange, onValueChange, closeMenu],
  );

  // Ajusta left se o menu expandido ultrapassar a borda direita da viewport
  useLayoutEffect(() => {
    if (!open || !menuRef.current || !coords) return;
    const menuRect = menuRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const edgeMargin = 8;
    if (menuRect.right > vw - edgeMargin) {
      const adjustedLeft = Math.max(
        edgeMargin,
        vw - menuRect.width - edgeMargin,
      );
      if (Math.abs(adjustedLeft - coords.left) > 1) {
        setCoords((prev) => (prev ? { ...prev, left: adjustedLeft } : prev));
      }
    }
  }, [open, coords]);

  // Mantém a opção destacada visível ao navegar com o teclado
  useEffect(() => {
    if (!open || highlightedIndex < 0 || !menuRef.current) return;
    const el = menuRef.current.querySelector<HTMLElement>(
      `[data-option-index="${highlightedIndex}"]`,
    );
    el?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIndex]);

  // Fecha ao clicar fora, pressionar Escape, rolar (fora do menu) ou redimensionar
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };

    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      closeMenu(false);
    };

    const handleResize = () => {
      closeMenu(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', handleResize);
    };
  }, [open, closeMenu]);

  const handleTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setHighlightedIndex((prev) => findNextEnabledIndex(prev, 1));
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setHighlightedIndex((prev) =>
          findNextEnabledIndex(
            prev < 0 ? normalizedOptions.length : prev,
            -1,
          ),
        );
      }
      return;
    }

    if (e.key === 'Home' && open) {
      e.preventDefault();
      setHighlightedIndex(findNextEnabledIndex(-1, 1));
      return;
    }

    if (e.key === 'End' && open) {
      e.preventDefault();
      setHighlightedIndex(findNextEnabledIndex(0, -1));
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else if (
        highlightedIndex >= 0 &&
        normalizedOptions[highlightedIndex] &&
        !normalizedOptions[highlightedIndex].disabled
      ) {
        commitSelection(normalizedOptions[highlightedIndex]);
      } else {
        closeMenu(true);
      }
      return;
    }

    if (e.key === 'Tab' && open) {
      closeMenu(false);
    }
  };

  const displayLabel = selectedOption?.label ?? placeholder;
  const triggerTitle = title ?? displayLabel;
  const layoutClass = className.includes('w-full') ? 'flex' : 'inline-flex';

  // Renderização agrupada quando existem <optgroup>
  const renderedItems = useMemo(() => {
    const items: ReactNode[] = [];
    let lastGroup: string | undefined;

    normalizedOptions.forEach((opt, idx) => {
      if (opt.group && opt.group !== lastGroup) {
        lastGroup = opt.group;
        items.push(
          <div
            key={`group-${opt.group}-${idx}`}
            className="px-3 pt-2 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase select-none dark:text-slate-400"
          >
            {opt.group}
          </div>,
        );
      }

      const isSelected = opt.value === currentValue;
      const isHighlighted = idx === highlightedIndex;

      items.push(
        <button
          key={`${opt.value}-${idx}`}
          type="button"
          role="option"
          aria-selected={isSelected}
          disabled={opt.disabled}
          data-option-index={idx}
          title={opt.label}
          onMouseEnter={() => {
            if (!opt.disabled) setHighlightedIndex(idx);
          }}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commitSelection(opt);
          }}
          className={`flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-sm leading-snug transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
            isSelected
              ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-sky-500/20 dark:text-sky-200'
              : isHighlighted
                ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-50'
                : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <span className="min-w-0 flex-1 break-words">{opt.label}</span>
          {isSelected && (
            <Check
              className="h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400"
              aria-hidden="true"
            />
          )}
        </button>,
      );
    });

    return items;
  }, [normalizedOptions, currentValue, highlightedIndex, commitSelection]);

  return (
    <>
      {name && <input type="hidden" name={name} value={currentValue} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        title={triggerTitle}
        onClick={(e) => {
          e.preventDefault();
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`${layoutClass} items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-left text-sm leading-snug text-slate-800 transition-colors hover:border-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:border-slate-600 dark:focus:border-sky-500 dark:focus:ring-sky-500/20 ${className}`}
      >
        <span className="min-w-0 flex-1 truncate text-sm leading-snug">
          {displayLabel}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform duration-150 dark:text-slate-400 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: coords.maxWidth,
              maxHeight: coords.maxHeight,
              zIndex: 9999,
            }}
            className="overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl ring-1 ring-slate-900/5 dark:border-slate-700 dark:bg-[#111827] dark:ring-white/10"
          >
            {renderedItems}
          </div>,
          document.body,
        )}
    </>
  );
}
