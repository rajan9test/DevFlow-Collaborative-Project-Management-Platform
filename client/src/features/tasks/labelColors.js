export const LABEL_COLOR_PRESETS = [
  '#38bdf8',
  '#a78bfa',
  '#f472b6',
  '#f87171',
  '#34d399',
  '#fbbf24',
  '#7397ff',
  '#2dd4bf'
];

/**
 * Converts a 6-digit hex color to an rgba string for subtle badge backgrounds.
 */
export function hexToRgba(hex, alpha = 0.16) {
  const clean = (hex || '#7397ff').replace('#', '');
  if (clean.length !== 6) return `rgba(115, 151, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
