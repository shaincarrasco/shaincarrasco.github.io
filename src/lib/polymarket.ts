import live from '../data/live.json';

export type Polymarket = {
  asOf: string;
  url: string;
  username: string;
  joined: string | null;
  pnl: { text: string; direction: string } | null;
  volume: string | null;
  week: { pnl: { text: string; direction: string } | null; trend: { at: number; pnl: number }[]; bestDay: { date: string; pnl: string } | null } | null;
  openPositions: number | null;
};

/** Public stats from polymarket.us/profile/@chic, refreshed by scripts/refresh-live.mjs before each build. */
export const polymarket = (live as { polymarket?: Polymarket }).polymarket ?? null;

/** SVG path for the 7-day trend, scaled into a w×h box. */
export function sparkPath(trend: { at: number; pnl: number }[], w: number, h: number): string {
  if (trend.length < 2) return '';
  const xs = trend.map((p) => p.at), ys = trend.map((p) => p.pnl);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = (x: number) => ((x - x0) / (x1 - x0 || 1)) * w;
  const sy = (y: number) => h - 2 - ((y - y0) / (y1 - y0 || 1)) * (h - 4);
  return trend.map((p, i) => `${i ? 'L' : 'M'}${sx(p.at).toFixed(1)} ${sy(p.pnl).toFixed(1)}`).join(' ');
}
