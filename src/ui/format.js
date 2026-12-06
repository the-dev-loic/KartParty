export function fmtTime(s) {
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, '0')}`;
}
export const ordinal = n => (n === 1 ? '1er' : n + 'e');
