// Small number helpers.
export function sum(xs) {
  return xs.reduce((a, b) => a + b, 0);
}

export function average(xs) {
  return sum(xs) / xs.length;
}

export function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
