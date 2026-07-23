import type { DecimalString } from './types.js';

const SCALE = 12n;
const FACTOR = 10n ** SCALE;

function parse(value: string | number): bigint {
  const source = typeof value === 'number' ? value.toFixed(Number(SCALE)) : value;
  const negative = source.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? source.slice(1) : source).split('.');
  const normalized = `${whole}${(fraction + '0'.repeat(Number(SCALE))).slice(0, Number(SCALE))}`;
  return (negative ? -1n : 1n) * BigInt(normalized);
}

function format(value: bigint): DecimalString {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(Number(SCALE) + 1, '0');
  const whole = digits.slice(0, -Number(SCALE));
  const fraction = digits.slice(-Number(SCALE)).replace(/0+$/, '');
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
}

export const decimal = {
  add: (a: string, b: string): DecimalString => format(parse(a) + parse(b)),
  sub: (a: string, b: string): DecimalString => format(parse(a) - parse(b)),
  mul: (a: string, b: string): DecimalString => format((parse(a) * parse(b)) / FACTOR),
  div: (a: string, b: string): DecimalString | null => {
    const divisor = parse(b);
    return divisor === 0n ? null : format((parse(a) * FACTOR) / divisor);
  },
  abs: (a: string): DecimalString => format(parse(a) < 0n ? -parse(a) : parse(a)),
  compare: (a: string, b: string): number =>
    Number(parse(a) > parse(b)) - Number(parse(a) < parse(b)),
  min: (values: string[]): DecimalString | null =>
    values.length ? format(values.map(parse).reduce((a, b) => (a < b ? a : b))) : null,
  max: (values: string[]): DecimalString | null =>
    values.length ? format(values.map(parse).reduce((a, b) => (a > b ? a : b))) : null,
  toNumber: (a: string): number => Number(parse(a)) / Number(FACTOR),
  fromNumber: (a: number): DecimalString => format(parse(a)),
};
