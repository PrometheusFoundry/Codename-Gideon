// Text formatting helpers.
export function pad(s, n) {
  return String(s).padStart(n, " ");
}

export function title(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
