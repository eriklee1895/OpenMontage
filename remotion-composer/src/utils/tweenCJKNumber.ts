/**
 * tweenCJKNumber — count-up helper for CJK-formatted numeric strings.
 *
 * Animates only the FIRST numeric run found in the string, leaving currency
 * prefixes (¥/$/RMB/€/£), CJK units (亿/万/辆/座/年/台/倍), and suffixes (%)
 * in place. Also supports a single range form ("110k–115k" with en-dash/tilde/
 * hyphen between two numeric runs) by tweening both endpoints from 0.
 *
 * The caller provides `progress` (0..1) already eased — use Remotion's spring()
 * or interpolate() to produce it.
 *
 * Examples at progress=1 (output equals input):
 *   tweenCJKNumber("¥255.3 亿", 0.0) -> "¥0.0 亿"
 *   tweenCJKNumber("83,465 辆", 1.0) -> "83,465 辆"
 *   tweenCJKNumber("-¥40 亿",  1.0) -> "-¥40 亿"
 *   tweenCJKNumber("110k–115k", 1.0) -> "110k–115k"
 *   tweenCJKNumber("18.8%",    1.0) -> "18.8%"
 *   tweenCJKNumber("+112.2%",  0.5) -> "+56.1%"
 *   tweenCJKNumber("4,124 座", 1.0) -> "4,124 座"
 */

// Numeric run: optional leading sign, optional currency symbol with optional space,
// then digits with optional commas + optional decimal, then optional short suffix
const NUM_RUN = /([-+]?)([¥$€£￥]\s*)(\d[\d,]*(\.\d+)?)(\s*(?:k|K|M|万|亿))?/g;
const RANGE_SPLIT = /^\s*[–~～〜-]\s*$/;

interface NumRun {
  match: string;
  index: number;
  signChar: string;   // "+" or "-" or ""
  currency: string;   // "¥" / "$" / "" etc, including trailing space if present
  numStr: string;     // "83,465" / "255.3"
  suffix: string;     // " 万" / "k" / "" (preserves leading space from source)
  isFloat: boolean;
  decimals: number;
  rawValue: number;   // parsed absolute value * sign from signChar
}

function parseRun(match: RegExpExecArray): NumRun {
  const [full, sign, currency, numStr, frac, suffix] = match;
  const isFloat = !!frac;
  const decimals = isFloat ? frac.length - 1 : 0;
  const clean = numStr.replace(/,/g, "");
  const absVal = parseFloat(clean);
  return {
    match: full,
    index: match.index,
    signChar: sign || "",
    currency: currency || "",
    numStr,
    suffix: suffix || "",
    isFloat,
    decimals,
    rawValue: sign === "-" ? -absVal : absVal,
  };
}

function findAllRuns(str: string): NumRun[] {
  const runs: NumRun[] = [];
  const re = new RegExp(NUM_RUN.source, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(str)) !== null) {
    runs.push(parseRun(m));
    if (m.index === re.lastIndex) re.lastIndex++; // guard zero-width
  }
  return runs;
}

function formatNum(absValue: number, run: NumRun): string {
  let out: string;
  if (run.isFloat) {
    out = absValue.toFixed(run.decimals);
  } else {
    out = Math.round(absValue).toString();
  }
  // Restore thousands separators if source used them
  if (run.numStr.includes(",")) {
    const parts = out.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    out = parts.join(".");
  }
  return out;
}

function buildRun(run: NumRun, currentValue: number): string {
  const sign = currentValue < 0 ? "-" : run.signChar === "+" ? "+" : "";
  const num = formatNum(Math.abs(currentValue), run);
  return `${sign}${run.currency}${num}${run.suffix}`;
}

export interface TweenOptions {
  /** Override decimal places (defaults to whatever the source string uses). */
  decimals?: number;
}

export function tweenCJKNumber(
  str: string,
  progress: number,
  _opts: TweenOptions = {}
): string {
  const p = Math.max(0, Math.min(1, progress));

  const runs = findAllRuns(str);
  if (runs.length === 0) return str;

  // Range form: exactly two runs separated by a range delimiter (–/~/- with optional ws)
  if (runs.length === 2) {
    const [a, b] = runs;
    const between = str.slice(a.index + a.match.length, b.index);
    if (RANGE_SPLIT.test(between)) {
      const curA = a.rawValue * p;
      const curB = b.rawValue * p;
      return (
        str.slice(0, a.index) +
        buildRun(a, curA) +
        between +
        buildRun(b, curB) +
        str.slice(b.index + b.match.length)
      );
    }
  }

  // Default: animate only the first numeric run from 0 to its value
  const run = runs[0];
  const current = run.rawValue * p;
  return (
    str.slice(0, run.index) +
    buildRun(run, current) +
    str.slice(run.index + run.match.length)
  );
}
