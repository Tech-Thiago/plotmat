import type { SVGProps } from 'react';

export type SciTextScript = 'normal' | 'sub' | 'sup';

export interface SciTextToken {
  text: string;
  script: SciTextScript;
}

const SUB_IDENT_RE = /^[A-Za-zÀ-ÿ0-9]+/;
const SUP_IDENT_RE = /^[+-]?[A-Za-zÀ-ÿ0-9*]+/;
/**
 * Matches a short scientific base symbol immediately before `_`:
 * optional `Δ`/`δ` prefix + single Latin/Greek letter + optional prime(s) (`'`, `′`, `″`),
 * not preceded by a letter, digit, or `_` (so `snake_case` words are ignored).
 */
const SHORT_SCI_BASE_RE = /(?:^|[^A-Za-zÀ-ÿ0-9α-ωΑ-Ω_])[Δδ]?[A-Za-zÀ-ÿα-ωΑ-Ω]['′″]{0,2}$/;

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '-': '⁻',
  '+': '⁺',
};

/**
 * Parses scientific text containing subscript (`_` / `_{...}`) and superscript
 * (`^` / `^{...}`) notation into structured tokens without leaving raw `_` or
 * `^` delimiters behind.
 */
export function parseScientificText(text: string): SciTextToken[] {
  if (!text) return [];

  const tokens: SciTextToken[] = [];
  let normalBuf = '';
  let i = 0;

  const flushNormal = (): void => {
    if (normalBuf.length > 0) {
      tokens.push({ text: normalBuf, script: 'normal' });
      normalBuf = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    if (ch === '_' || ch === '^') {
      const script: SciTextScript = ch === '_' ? 'sub' : 'sup';
      const next = text[i + 1];

      if (next === '{') {
        const closeIdx = text.indexOf('}', i + 2);
        if (closeIdx > i + 2) {
          flushNormal();
          tokens.push({
            text: text.slice(i + 2, closeIdx),
            script,
          });
          i = closeIdx + 1;
          continue;
        }
      } else if (next !== undefined) {
        const rest = text.slice(i + 1);
        const match = (script === 'sub' ? SUB_IDENT_RE : SUP_IDENT_RE).exec(rest);
        if (match && match[0].length > 0) {
          const isValidSub =
            script !== 'sub' ||
            (SHORT_SCI_BASE_RE.test(text.slice(0, i)) &&
              text[i + 1 + match[0].length] !== '_');

          if (isValidSub) {
            flushNormal();
            tokens.push({
              text: match[0],
              script,
            });
            i += 1 + match[0].length;
            continue;
          }
        }
      }
    }

    normalBuf += ch;
    i += 1;
  }

  flushNormal();
  return tokens;
}

export interface SciTextProps extends Omit<SVGProps<SVGTextElement>, 'children'> {
  text: string;
}

const SCRIPT_SCALE = 0.72;
const SUB_OFFSET_PARENT_EM = 0.22;
const SUP_OFFSET_PARENT_EM = -0.32;

/**
 * Renders scientific text in SVG using real `<tspan>` elements for subscripts
 * and superscripts with compensated `dy` offsets, compatible with browser SVG,
 * PNG canvas rasterization, and `svg2pdf.js`.
 */
export function SciText({ text, ...svgTextProps }: SciTextProps) {
  const tokens = parseScientificText(text);
  const hasScripts = tokens.some((t) => t.script !== 'normal');

  if (!hasScripts) {
    return <text {...svgTextProps}>{text}</text>;
  }

  let currentOffsetParentEm = 0;

  return (
    <text {...svgTextProps}>
      {tokens.map((token, idx) => {
        const targetOffset =
          token.script === 'sub'
            ? SUB_OFFSET_PARENT_EM
            : token.script === 'sup'
              ? SUP_OFFSET_PARENT_EM
              : 0;
        const deltaParentEm = targetOffset - currentOffsetParentEm;
        const scale = token.script === 'normal' ? 1 : SCRIPT_SCALE;
        const dyEm = deltaParentEm / scale;
        currentOffsetParentEm = targetOffset;

        const dyAttr =
          Math.abs(dyEm) > 1e-4 ? `${Number(dyEm.toFixed(3))}em` : undefined;

        if (token.script === 'normal') {
          return (
            <tspan key={idx} dy={dyAttr}>
              {token.text}
            </tspan>
          );
        }

        return (
          <tspan key={idx} fontSize="72%" dy={dyAttr}>
            {token.text}
          </tspan>
        );
      })}
    </text>
  );
}

export interface LabelPillProps {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeWidth?: number;
}

/**
 * Renders a subtle translucent white pill behind SVG labels in dense areas.
 * Avoids `paintOrder: 'stroke'` so rendering stays consistent across SVG, PNG,
 * and `svg2pdf.js`.
 */
export function LabelPill({
  x,
  y,
  width,
  height,
  rx = 2.5,
  fill = '#ffffff',
  fillOpacity = 0.88,
  stroke = 'none',
  strokeWidth = 0,
}: LabelPillProps) {
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={rx}
      ry={rx}
      fill={fill}
      fillOpacity={fillOpacity}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
}

function toUnicodeSuperscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
    .join('');
}

/**
 * Formats logarithmic axis ticks cleanly in PT-BR style:
 * `10⁻²`, `0,1`, `1`, `10`, `10²`, `10³`, etc.
 */
export function formatLogTickSci(value: number): string {
  if (!Number.isFinite(value)) return '';
  if (value === 0) return '0';

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const exp = Math.round(Math.log10(abs));
  const pow10 = Math.pow(10, exp);
  const isPowerOfTen = Math.abs(abs / pow10 - 1) < 1e-6;

  if (isPowerOfTen) {
    if (exp === 0) return `${sign}1`;
    if (exp === 1) return `${sign}10`;
    if (exp === -1) return `${sign}0,1`;
    return `${sign}10${toUnicodeSuperscript(exp)}`;
  }

  if (abs >= 0.01 && abs < 1000) {
    const formatted = Number(abs.toPrecision(3)).toString().replace('.', ',');
    return `${sign}${formatted}`;
  }

  const mantissa = abs / pow10;
  const mantissaStr = Number(mantissa.toPrecision(2)).toString().replace('.', ',');
  return `${sign}${mantissaStr}×10${toUnicodeSuperscript(exp)}`;
}
