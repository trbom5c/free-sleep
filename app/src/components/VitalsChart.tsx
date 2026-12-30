/* Interactive vitals chart — RootZoneChart pattern from knowdz-cloud.
 * One ComposedChart, three y-axes (heart rate / HRV / breathing rate),
 * window chips, overview brush, synced hover crosshair + tooltip,
 * click legend = solo, shift+click = toggle, stats table on the right.
 * Data is live hardware data: never cached, no SW involvement. */
import { memo, useMemo, useState } from 'react';
import {
  Area, Brush, CartesianGrid, ComposedChart, Line, ReferenceArea,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Box, Chip, Stack, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import { VitalsRecord } from '@api/vitals.ts';
import { CHART_RANGES, useChartViewStore } from '@state/chartViewStore.ts';

type TraceId = 'heart_rate' | 'hrv' | 'breathing_rate';
const TRACES: { id: TraceId; label: string; color: string; unit: string; domain: [number, number] }[] = [
  { id: 'heart_rate', label: 'Heart rate', color: '#ff6b6b', unit: 'bpm', domain: [40, 100] },
  { id: 'hrv', label: 'HRV', color: '#4dd0e1', unit: 'ms', domain: [10, 200] },
  { id: 'breathing_rate', label: 'Breathing', color: '#57ff9a', unit: '/min', domain: [8, 25] },
];

function fmtTime(ts: number): string {
  const d = new Date(ts * 1000);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface VitalsChartProps {
  vitalsRecords?: VitalsRecord[];
  /** Optional [start, end] epoch bounds to shade (selected sleep period). */
  sleepWindow?: [number, number] | null;
}

const VitalsChart = memo(function VitalsChart({ vitalsRecords, sleepWindow }: VitalsChartProps) {
  const rangeMin = useChartViewStore((s) => s.rangeMin);
  const endOffsetMin = useChartViewStore((s) => s.endOffsetMin);
  const lastChip = useChartViewStore((s) => s.lastChip);
  const setRange = useChartViewStore((s) => s.setRange);
  const setWindow = useChartViewStore((s) => s.setWindow);
  const [hidden, setHidden] = useState<Set<TraceId>>(new Set());
  const [solo, setSolo] = useState<TraceId | null>(null);

  const rows = useMemo(() => (vitalsRecords ?? []).map((r) => ({
    t: r.timestamp,
    heart_rate: r.heart_rate ?? null,
    hrv: r.hrv ?? null,
    breathing_rate: r.breathing_rate ?? null,
  })), [vitalsRecords]);

  const windowed = useMemo(() => {
    if (!rows.length) return rows;
    const end = (rows[rows.length - 1]!.t - endOffsetMin * 60);
    const start = end - rangeMin * 60;
    return rows.filter((r) => r.t >= start && r.t <= end);
  }, [rows, rangeMin, endOffsetMin]);

  const toggleTrace = (id: TraceId, shift: boolean) => {
    if (shift) {
      setHidden((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    } else {
      setSolo((prev) => (prev === id ? null : id));
    }
  };

  const stats = useMemo(() => TRACES.map((trace) => {
    const values = windowed.map((r) => r[trace.id]).filter((v): v is number => v != null);
    return {
      ...trace,
      n: values.length,
      max: values.length ? Math.max(...values) : null,
      min: values.length ? Math.min(...values) : null,
      mean: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    };
  }), [windowed]);

  if (!rows.length) {
    return <Typography color="text.secondary">No vitals data in this period yet.</Typography>;
  }

  return (
    <Box>
      <Stack direction="row" spacing={ 1 } sx={ { mb: 1, flexWrap: 'wrap' } } useFlexGap>
        { CHART_RANGES.map((r) => (
          <Chip
            key={ r.min }
            label={ r.label }
            color={ r.min === lastChip ? 'primary' : 'default' }
            variant={ r.min === lastChip ? 'filled' : 'outlined' }
            onClick={ () => setRange(r.min) }
          />
        )) }
      </Stack>
      <Box sx={ { display: 'flex', gap: 2, flexWrap: 'wrap' } }>
        <Box sx={ { flex: '1 1 420px', minWidth: 0 } }>
          <ResponsiveContainer width="100%" height={ 300 }>
            <ComposedChart data={ windowed } margin={ { top: 8, right: 8, bottom: 8, left: 0 } }>
              <CartesianGrid strokeDasharray="3 3" opacity={ 0.3 } />
              <XAxis dataKey="t" type="number" domain={ ['dataMin', 'dataMax'] } tickFormatter={ fmtTime } />
              { TRACES.map((trace, i) => (
                <YAxis
                  key={ trace.id }
                  yAxisId={ trace.id }
                  orientation={ i === 0 ? 'left' : 'right' }
                  domain={ trace.domain }
                  hide={ i > 0 }
                  width={ i === 0 ? 36 : 0 }
                />
              )) }
              <Tooltip
                formatter={ (value: unknown, name: unknown) => {
                  const trace = TRACES.find((t) => t.id === name);
                  return [`${value} ${trace?.unit ?? ''}`, trace?.label ?? String(name)];
                } }
                labelFormatter={ (v: unknown) => fmtTime(Number(v)) }
              />
              { sleepWindow && (
                <ReferenceArea yAxisId="heart_rate" x1={ sleepWindow[0] } x2={ sleepWindow[1] } fill="#ffffff" fillOpacity={ 0.06 } />
              ) }
              { TRACES.map((trace) => (
                <Line
                  key={ trace.id }
                  yAxisId={ trace.id }
                  type="monotone"
                  dataKey={ trace.id }
                  stroke={ trace.color }
                  strokeWidth={ 1.5 }
                  dot={ false }
                  hide={ hidden.has(trace.id) || (solo !== null && solo !== trace.id) }
                  connectNulls
                />
              )) }
            </ComposedChart>
          </ResponsiveContainer>
          <ResponsiveContainer width="100%" height={ 48 }>
            <ComposedChart data={ rows } margin={ { top: 4, right: 0, bottom: 4, left: 0 } }>
              <XAxis dataKey="t" type="number" domain={ ['dataMin', 'dataMax'] } hide />
              <YAxis domain={ [40, 100] } hide />
              <Area dataKey="heart_rate" stroke="#ff6b6b" fill="#ff6b6b" fillOpacity={ 0.25 } />
              <Brush
                dataKey="t"
                height={ 20 }
                stroke="#888"
                travellerWidth={ 8 }
                onDragEnd={ (range: { startIndex?: number; endIndex?: number }) => {
                  if (!range?.startIndex || !range?.endIndex) return;
                  const a = rows[range.startIndex]!.t;
                  const b = rows[range.endIndex]!.t;
                  const end = rows[rows.length - 1]!.t;
                  setWindow({
                    rangeMin: Math.max(15, Math.round((b - a) / 60)),
                    endOffsetMin: Math.round((end - b) / 60),
                  });
                } }
              />
            </ComposedChart>
          </ResponsiveContainer>
        </Box>
        <Box sx={ { flex: '0 0 200px' } }>
          <Stack spacing={ 0.5 }>
            { TRACES.map((trace) => (
              <Chip
                key={ trace.id }
                label={ trace.label }
                size="small"
                variant={ solo === trace.id ? 'filled' : 'outlined' }
                sx={ { justifyContent: 'flex-start', borderColor: trace.color, color: trace.color } }
                onClick={ (e) => toggleTrace(trace.id, e.shiftKey) }
              />
            )) }
          </Stack>
          <Table size="small" sx={ { mt: 1 } }>
            <TableBody>
              { stats.map((s) => (
                <TableRow key={ s.id }>
                  <TableCell sx={ { color: s.color, py: 0.5 } }>{ s.label }</TableCell>
                  <TableCell align="right" sx={ { py: 0.5 } }>{ s.max ?? '—' }</TableCell>
                  <TableCell align="right" sx={ { py: 0.5 } }>{ s.min ?? '—' }</TableCell>
                  <TableCell align="right" sx={ { py: 0.5 } }>{ s.mean != null ? s.mean.toFixed(1) : '—' }</TableCell>
                </TableRow>
              )) }
            </TableBody>
          </Table>
          <Typography variant="caption" color="text.secondary">
            Click a chip to solo a trace; shift-click to toggle.
          </Typography>
        </Box>
      </Box>
    </Box>
  );
});

export default VitalsChart;
