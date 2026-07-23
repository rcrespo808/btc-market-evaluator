/**
 * Decimal-safe helpers for financial values.
 * Persist and compute using strings / integer-scaled arithmetic — never IEEE floats for money.
 */

export type DecimalString = string;

const SCALE = 1_000_000_000_000n; // 12 decimal places internal scale

function toScaled(value: DecimalString | number): bigint {
  const s = typeof value === 'number' ? value.toFixed(12) : value;
  const neg = s.startsWith('-');
  const raw = neg ? s.slice(1) : s;
  const [whole = '0', frac = ''] = raw.split('.');
  const fracPadded = (frac + '000000000000').slice(0, 12);
  const scaled = BigInt(whole) * SCALE + BigInt(fracPadded);
  return neg ? -scaled : scaled;
}

function fromScaled(scaled: bigint): DecimalString {
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(12, '0').replace(/0+$/, '') || '0';
  const result = frac === '0' ? whole.toString() : `${whole}.${frac}`;
  return neg ? `-${result}` : result;
}

export function dAdd(a: DecimalString, b: DecimalString): DecimalString {
  return fromScaled(toScaled(a) + toScaled(b));
}

export function dSub(a: DecimalString, b: DecimalString): DecimalString {
  return fromScaled(toScaled(a) - toScaled(b));
}

export function dMul(a: DecimalString, b: DecimalString): DecimalString {
  return fromScaled((toScaled(a) * toScaled(b)) / SCALE);
}

export function dDiv(a: DecimalString, b: DecimalString): DecimalString {
  const denom = toScaled(b);
  if (denom === 0n) throw new Error('Division by zero');
  return fromScaled((toScaled(a) * SCALE) / denom);
}

export function dCmp(a: DecimalString, b: DecimalString): -1 | 0 | 1 {
  const diff = toScaled(a) - toScaled(b);
  if (diff < 0n) return -1;
  if (diff > 0n) return 1;
  return 0;
}

export function dAbs(a: DecimalString): DecimalString {
  return a.startsWith('-') ? a.slice(1) : a;
}

export function dNeg(a: DecimalString): DecimalString {
  if (a === '0' || a === '0.0') return '0';
  return a.startsWith('-') ? a.slice(1) : `-${a}`;
}

export function dBps(numerator: DecimalString, denominator: DecimalString): DecimalString {
  if (dCmp(denominator, '0') === 0) return '0';
  return dMul(dDiv(numerator, denominator), '10000');
}

export function dToNumber(a: DecimalString): number {
  // Only for non-persistent display / charting where precision loss is acceptable
  return Number(a);
}

export function dFromNumber(n: number, decimals = 8): DecimalString {
  if (!Number.isFinite(n)) throw new Error('Non-finite number');
  return n.toFixed(decimals).replace(/\.?0+$/, '') || '0';
}

export function dMean(values: DecimalString[]): DecimalString {
  if (values.length === 0) return '0';
  let sum = 0n;
  for (const v of values) sum += toScaled(v);
  return fromScaled(sum / BigInt(values.length));
}

export function dStdDev(values: DecimalString[]): DecimalString {
  if (values.length < 2) return '0';
  const mean = toScaled(dMean(values));
  let acc = 0n;
  for (const v of values) {
    const diff = toScaled(v) - mean;
    acc += (diff * diff) / SCALE;
  }
  const variance = acc / BigInt(values.length - 1);
  // Integer sqrt approximation
  let x = variance;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + variance / x) / 2n;
  }
  return fromScaled(x);
}

export function dPercentile(sortedAsc: DecimalString[], percentile: number): DecimalString {
  if (sortedAsc.length === 0) return '0';
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sortedAsc.length) - 1),
  );
  return sortedAsc[idx] ?? '0';
}

export function dZScore(value: DecimalString, mean: DecimalString, std: DecimalString): DecimalString {
  if (dCmp(std, '0') === 0) return '0';
  return dDiv(dSub(value, mean), std);
}
