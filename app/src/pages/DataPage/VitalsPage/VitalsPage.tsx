import { useMemo } from 'react';
import FavoriteIcon from '@mui/icons-material/Favorite';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingFlatIcon from '@mui/icons-material/TrendingFlat';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { Box, Chip, Grid, Paper, Stack, Typography } from '@mui/material';
import Header from '../Header.tsx';
import PageContainer from '../../PageContainer.tsx';
import SideControl from '../../../components/SideControl.tsx';
import VitalsChart from '../../../components/VitalsChart.tsx';
import PresencePane from './PresencePane.tsx';
import AmbientPane from './AmbientPane.tsx';
import ThermalPane from './ThermalPane.tsx';
import { useAppStore } from '@state/appStore.tsx';
import { useVitalsStream } from '@api/vitalsStream.ts';

type MetricKey = 'heart_rate' | 'hrv' | 'breathing_rate';
type Sample = { timestamp: number; heart_rate: number | null; hrv: number | null; breathing_rate: number | null };

// Trend vs the mean of the previous ~5 minutes of samples.
function trend(records: Sample[], key: MetricKey) {
  const latest = records[records.length - 1];
  if (latest?.[key] == null || records.length < 2) return null;
  const cutoff = latest.timestamp - 300;
  const prior = records.filter((r) => r.timestamp <= cutoff && r[key] != null);
  if (!prior.length) return null;
  const mean = prior.reduce((sum, r) => sum + (r[key] ?? 0), 0) / prior.length;
  const delta = (latest[key] ?? 0) - mean;
  if (Math.abs(delta) < 0.5) return { icon: TrendingFlatIcon, text: 'steady', delta };
  return delta > 0
    ? { icon: TrendingUpIcon, text: `+${delta.toFixed(1)} vs 5m`, delta }
    : { icon: TrendingDownIcon, text: `${delta.toFixed(1)} vs 5m`, delta };
}

function Sparkline({ records, metricKey, color }: { records: Sample[]; metricKey: MetricKey; color: string }) {
  const data = useMemo(
    () => records.slice(-60).map((r) => ({ t: r.timestamp, v: r[metricKey] ?? null })),
    [records, metricKey],
  );
  return (
    <ResponsiveContainer width="100%" height={ 48 }>
      <AreaChart data={ data } margin={ { top: 4, right: 4, bottom: 4, left: 4 } }>
        <Area type="monotone" dataKey="v" stroke={ color } fill={ color } fillOpacity={ 0.25 } strokeWidth={ 1.5 } dot={ false } connectNulls />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export default function VitalsPage() {
  const { side } = useAppStore();
  const { records, live } = useVitalsStream(side);

  const latest = useMemo(() => records[records.length - 1], [records]);
  const sessionStats = useMemo(() => {
    const stats: Record<MetricKey, { min: number; max: number; avg: number } | null> = {
      heart_rate: null, hrv: null, breathing_rate: null,
    };
    for (const key of Object.keys(stats) as MetricKey[]) {
      const values = records.map((r) => r[key]).filter((v): v is number => v != null);
      if (values.length) {
        stats[key] = {
          min: Math.min(...values),
          max: Math.max(...values),
          avg: values.reduce((a, b) => a + b, 0) / values.length,
        };
      }
    }
    return stats;
  }, [records]);

  const metrics: { key: MetricKey; label: string; unit: string; color: string }[] = [
    { key: 'heart_rate', label: 'Heart rate', unit: 'bpm', color: '#ff6b6b' },
    { key: 'hrv', label: 'HRV', unit: 'ms', color: '#4dd0e1' },
    { key: 'breathing_rate', label: 'Breathing', unit: '/min', color: '#57ff9a' },
  ];

  return (
    <PageContainer sx={ { mb: 15, gap: 1 } }>
      <Header title="Vitals" icon={ <FavoriteIcon /> } />
      <Box sx={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }>
        <SideControl />
        <Chip label={ live ? '● LIVE' : '○ connecting…' } color={ live ? 'success' : 'default' } size="small" />
      </Box>

      <PresencePane side={ side } firstSampleTs={ records[0]?.timestamp } />
      <AmbientPane />
      <ThermalPane side={ side } />

      <Grid container spacing={ 2 }>
        { metrics.map((m) => {
          const t = trend(records, m.key);
          const Icon = t?.icon;
          return (
            <Grid size={ 4 } key={ m.key }>
              <Paper sx={ { p: 2, textAlign: 'center' } }>
                <Typography variant="caption" color="text.secondary">{ m.label }</Typography>
                <Typography variant="h4">
                  { latest?.[m.key] ?? '—' } <Typography component="span" variant="body2" color="text.secondary">{ m.unit }</Typography>
                </Typography>
                { Icon && t && (
                  <Stack direction="row" spacing={ 0.5 } sx={ { justifyContent: 'center', alignItems: 'center' } }>
                    <Icon fontSize="small" color={ t.delta > 0 ? 'warning' : t.delta < 0 ? 'success' : 'disabled' } />
                    <Typography variant="caption" color="text.secondary">{ t.text }</Typography>
                  </Stack>
                ) }
                <Sparkline records={ records } metricKey={ m.key } color={ m.color } />
                { sessionStats[m.key] && (
                  <Typography variant="caption" color="text.secondary">
                    session { sessionStats[m.key]!.min }–{ sessionStats[m.key]!.max } · avg { sessionStats[m.key]!.avg.toFixed(1) }
                  </Typography>
                ) }
              </Paper>
            </Grid>
          );
        }) }
      </Grid>

      { records.length > 0
        ? <VitalsChart vitalsRecords={ records } />
        : (
          <Typography color="text.secondary">
            Waiting for live vitals — they appear once the cover detects presence.
          </Typography>
        ) }
    </PageContainer>
  );
}
