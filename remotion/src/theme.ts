export function hexToRgb(hex: string) {
  let h = (hex || "#1FA34A").replace("#", "").trim();
  if (h.length === 3)
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  const n = parseInt(h, 16);
  if (Number.isNaN(n)) return { r: 31, g: 163, b: 74 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgba(hex: string, a: number) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function darken(hex: string, t: number) {
  const { r, g, b } = hexToRgb(hex);
  const f = (x: number) => Math.max(0, Math.round(x * (1 - t)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

export function lighten(hex: string, t: number) {
  const { r, g, b } = hexToRgb(hex);
  const f = (x: number) => Math.min(255, Math.round(x + (255 - x) * t));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

// Pick black or white text for best contrast against the accent.
export function readableOn(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.6 ? "#0B0B0F" : "#FFFFFF";
}
