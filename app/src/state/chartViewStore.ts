// Shared, persisted chart window (mirrors knowdz-cloud chartViewStore).
// One window for every chart on the page: range chips + overview drag
// (endOffsetMin). Persisted to localStorage; dial a window in on one
// chart and the next chart you scroll to already shows it.
import { create } from 'zustand';

export const CHART_RANGES: { min: number; label: string }[] = [
  { min: 60, label: '1h' }, { min: 360, label: '6h' }, { min: 720, label: '12h' },
  { min: 1440, label: '24h' }, { min: 2880, label: '48h' }, { min: 4320, label: '3d' },
  { min: 7200, label: '5d' },
];

interface ChartViewStore {
  rangeMin: number;
  endOffsetMin: number;
  lastChip: number;
  setRange: (min: number) => void;
  setWindow: (next: { rangeMin: number; endOffsetMin: number }) => void;
  reset: () => void;
}

function hydrate(): { rangeMin: number; endOffsetMin: number; lastChip: number } {
  try {
    const raw = localStorage.getItem('fs-chart-view');
    if (raw) {
      const v = JSON.parse(raw);
      if (typeof v.rangeMin === 'number') {
        return {
          rangeMin: Math.min(7200, Math.max(15, v.rangeMin)),
          endOffsetMin: typeof v.endOffsetMin === 'number' ? Math.max(0, v.endOffsetMin) : 0,
          lastChip: typeof v.lastChip === 'number' ? v.lastChip : 1440,
        };
      }
    }
  } catch { /* defaults below */ }
  return { rangeMin: 1440, endOffsetMin: 0, lastChip: 1440 };
}

function persist(state: ChartViewStore): void {
  localStorage.setItem('fs-chart-view', JSON.stringify({
    rangeMin: state.rangeMin, endOffsetMin: state.endOffsetMin, lastChip: state.lastChip,
  }));
}

export const useChartViewStore = create<ChartViewStore>((set, get) => ({
  ...hydrate(),
  setRange: (min) => {
    set({ rangeMin: min, endOffsetMin: 0, lastChip: min });
    persist(get());
  },
  setWindow: (next) => {
    set({ rangeMin: Math.max(15, next.rangeMin), endOffsetMin: Math.max(0, next.endOffsetMin) });
    persist(get());
  },
  reset: () => {
    set({ rangeMin: 1440, endOffsetMin: 0, lastChip: 1440 });
    localStorage.removeItem('fs-chart-view');
  },
}));
