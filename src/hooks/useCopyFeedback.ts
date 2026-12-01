import { useCallback, useEffect, useRef, useState } from 'react';
import { copyTextToClipboard } from '../core/export/index.ts';

/**
 * Gerencia cópia para área de transferência com feedback visual temporário (`2000ms`)
 * e limpeza automática do timer ao desmontar o componente.
 */
export function useCopyFeedback<TKey extends string>(durationMs = 2000) {
  const [copiedKey, setCopiedKey] = useState<TKey | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyWithKey = useCallback(
    async (key: TKey, text: string): Promise<boolean> => {
      const ok = await copyTextToClipboard(text);
      if (!ok) return false;
      setCopiedKey(key);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
        timerRef.current = null;
      }, durationMs);
      return true;
    },
    [durationMs],
  );

  return { copiedKey, copyWithKey };
}
