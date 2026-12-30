import { useEffect, useState } from 'react';
import BuildIcon from '@mui/icons-material/Build';
import { Box, Chip, Grid, Paper, Stack, Typography } from '@mui/material';
import Header from '../Header.tsx';
import PageContainer from '../../PageContainer.tsx';
import SideControl from '../../../components/SideControl.tsx';
import axios from '@api/api';
import { useAppStore } from '@state/appStore.tsx';

type DeviceStatus = {
  left: { currentTemperatureF: number; targetTemperatureF: number; secondsRemaining: number; isOn: boolean };
  right: { currentTemperatureF: number; targetTemperatureF: number; secondsRemaining: number; isOn: boolean };
  waterLevel: string; isPriming: boolean; wifiStrength: number;
  coverVersion: string; hubVersion: string;
};

const toF = (c: number | null | undefined) => (c == null ? '—' : `${Math.round(c * 9 / 5 + 32)}°F`);
const mmss = (s: number) => `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;

export default function DiagnosticsPage() {
  const { side } = useAppStore();
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [ambient, setAmbient] = useState<{ amb: number | null; hs: number | null } | null>(null);
  const [bed, setBed] = useState<{ left_cen: number | null; right_cen: number | null; hu: number | null } | null>(null);
  const [presence, setPresence] = useState<Record<string, { present: boolean }> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const [s, a, b, p] = await Promise.all([
          axios.get<DeviceStatus>('/deviceStatus'),
          axios.get('/metrics/ambient/latest'),
          axios.get('/metrics/bedtemps/latest'),
          axios.get('/metrics/presence'),
        ]);
        if (cancelled) return;
        setStatus(s.data); setAmbient(a.data); setBed(b.data); setPresence(p.data);
        setError('');
      } catch {
        if (!cancelled) setError('Diagnostics poll failed — check connection.');
      }
    };
    poll();
    const timer = setInterval(poll, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const s = status?.[side];
  const center = side === 'left' ? bed?.left_cen : bed?.right_cen;
  const lag = center != null && s ? center * 9 / 5 + 32 - s.targetTemperatureF : null;

  return (
    <PageContainer sx={ { mb: 15, gap: 1 } }>
      <Header title="Diagnostics" icon={ <BuildIcon /> } />
      <Box sx={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }>
        <SideControl />
        <Chip label="● live · 5s" color="success" size="small" />
      </Box>
      { error && <Typography color="error">{ error }</Typography> }

      <Grid container spacing={ 2 }>
        <Grid size={ 6 }>
          <Paper sx={ { p: 2 } }>
            <Typography variant="subtitle1">{ side === 'left' ? 'Left' : 'Right' } side</Typography>
            <Stack spacing={ 0.5 }>
              <Typography>Power: { s?.isOn ? 'ON' : 'OFF' }</Typography>
              <Typography>Target: { s ? `${Math.round(s.targetTemperatureF)}°F` : '—' }</Typography>
              <Typography>Current (hub): { s ? `${Math.round(s.currentTemperatureF)}°F` : '—' }</Typography>
              <Typography>Surface (center): { toF(center ?? null) }{ lag != null && ` · lag ${lag.toFixed(1)}°F` }</Typography>
              <Typography>Remaining: { s ? mmss(s.secondsRemaining) : '—' }</Typography>
              <Typography>Present: { presence?.[side]?.present ? 'yes' : 'no' }</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={ 6 }>
          <Paper sx={ { p: 2 } }>
            <Typography variant="subtitle1">Environment</Typography>
            <Stack spacing={ 0.5 }>
              <Typography>Room ambient: { toF(ambient?.amb ?? null) }</Typography>
              <Typography>Heat sink: { toF(ambient?.hs ?? null) }</Typography>
              <Typography>Heater unit: { toF(bed?.hu ?? null) }</Typography>
              <Typography>Wi-Fi: { status?.wifiStrength ?? '—' }</Typography>
              <Typography>Water: { status?.waterLevel === 'true' ? 'OK' : status?.waterLevel === 'false' ? 'LOW — priming' : '—' }</Typography>
              <Typography>Priming: { status?.isPriming ? 'yes' : 'no' }</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={ 12 }>
          <Paper sx={ { p: 2 } }>
            <Typography variant="subtitle1">Firmware</Typography>
            <Typography variant="body2" color="text.secondary">
              Cover { status?.coverVersion ?? '—' } · Hub { status?.hubVersion ?? '—' }
            </Typography>
          </Paper>
        </Grid>
      </Grid>
    </PageContainer>
  );
}
