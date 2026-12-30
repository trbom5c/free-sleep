import { useEffect, useState } from 'react';
import DevicesIcon from '@mui/icons-material/Devices';
import { Box, Button, Grid, Paper, Slider, Stack, Typography } from '@mui/material';
import Header from '../DataPage/Header.tsx';
import PageContainer from '../PageContainer.tsx';
import SideControl from '../../components/SideControl.tsx';
import axios from '@api/api';
import { useAppStore } from '@state/appStore.tsx';

type SideStatus = { currentTemperatureF: number; targetTemperatureF: number; secondsRemaining: number; isOn: boolean; isAlarmVibrating: boolean };
type DeviceStatus = {
  left: SideStatus; right: SideStatus;
  waterLevel: string; isPriming: boolean; wifiStrength: number;
  coverVersion: string; hubVersion: string;
};

const toF = (c: number | null | undefined) => (c == null ? '—' : `${Math.round(c * 9 / 5 + 32)}°F`);

export default function DevicePage() {
  const { side, setIsUpdating } = useAppStore();
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [ambient, setAmbient] = useState<{ amb: number | null; hs: number | null } | null>(null);
  const [bed, setBed] = useState<Record<string, number | null> | null>(null);
  const [health, setHealth] = useState<Record<string, number | string | null> | null>(null);
  const [cmd, setCmd] = useState('PRIME');
  const [arg, setArg] = useState('');
  const [faults, setFaults] = useState<{ id: string; side: string; message: string; since: string; detail: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const [s, a, b, h, f] = await Promise.all([
          axios.get<DeviceStatus>('/deviceStatus'),
          axios.get('/metrics/ambient/latest'),
          axios.get('/metrics/bedtemps/latest'),
          axios.get('/metrics/health/latest'),
          axios.get('/metrics/faults'),
        ]);
        if (cancelled) return;
        setStatus(s.data); setAmbient(a.data); setBed(b.data); setHealth(h.data); setFaults(f.data);
      } catch { /* keep last known */ }
    };
    poll();
    const timer = setInterval(poll, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const s = status?.[side];
  const updateSide = async (patch: Partial<SideStatus>) => {
    setIsUpdating(true);
    try { await axios.post('/deviceStatus', { [side]: patch }); } catch { /* poll refreshes */ }
    finally { setIsUpdating(false); }
  };

  const sensors: { label: string; value: string }[] = [
    { label: 'Room ambient', value: toF(ambient?.amb ?? null) },
    { label: 'Heat sink', value: toF(ambient?.hs ?? null) },
    { label: `${side} mattress (hub)`, value: s ? `${Math.round(s.currentTemperatureF)}°F` : '—' },
    { label: `${side} outer`, value: toF(bed?.[`${side}_out`] ?? null) },
    { label: `${side} center`, value: toF(bed?.[`${side}_cen`] ?? null) },
    { label: `${side} inner`, value: toF(bed?.[`${side}_in`] ?? null) },
    { label: 'Heater unit', value: toF(bed?.hu ?? null) },
    { label: 'MCU temp', value: toF(bed?.mcu ?? null) },
    { label: 'Top fan', value: health?.fan_top_rpm != null ? `${health.fan_top_rpm} rpm` : '—' },
    { label: 'Bottom fan', value: health?.fan_bottom_rpm != null ? `${health.fan_bottom_rpm} rpm` : '—' },
    { label: `${side} pump`, value: health ? `${health[`${side}_pump_mode`] ?? '—'} · ${health[`${side}_pump_voltage`] ?? '—'}V · ${health[`${side}_pump_current`] ?? '—'}A · flow ${health[`${side}_flowrate`] ?? '—'}` : '—' },
    { label: `${side} TEC current`, value: health?.[`${side}_tec_current`] != null ? `${health[`${side}_tec_current`]}A` : '—' },
    { label: 'Wi-Fi', value: status ? `${status.wifiStrength}` : '—' },
    { label: 'Water', value: status?.waterLevel === 'true' ? 'OK' : status?.waterLevel === 'false' ? 'LOW' : '—' },
    { label: 'Priming', value: status?.isPriming ? 'yes' : 'no' },
    { label: 'Alarm vibrating', value: s?.isAlarmVibrating ? 'yes' : 'no' },
  ];

  return (
    <PageContainer sx={ { mb: 15, gap: 1 } }>
      <Header title="Device" icon={ <DevicesIcon /> } />
      <SideControl />

      <Paper sx={ { p: 2 } }>
        <Typography variant="subtitle1" sx={ { mb: 1 } }>Live hub heuristics</Typography>
        <Grid container spacing={ 2 }>
          { sensors.map((row) => (
            <Grid size={ 3 } key={ row.label }>
              <Box sx={ { textAlign: 'center' } }>
                <Typography variant="caption" color="text.secondary">{ row.label }</Typography>
                <Typography variant="h6">{ row.value }</Typography>
              </Box>
            </Grid>
          )) }
        </Grid>
        <Typography variant="caption" color="text.secondary">
          Cover { status?.coverVersion ?? '—' } · Hub { status?.hubVersion ?? '—' } · polls every 5s
        </Typography>
      </Paper>

      <Paper sx={ { p: 2, border: faults.length ? '1px solid' : undefined, borderColor: faults.length ? 'error.main' : undefined } }>
        <Typography variant="subtitle1" sx={ { mb: 1 } }>State faults</Typography>
        { faults.length === 0
          ? <Typography color="text.secondary">No active faults.</Typography>
          : faults.map((fault) => (
            <Box key={ fault.id } sx={ { mb: 1 } }>
              <Typography color="error">{ fault.message }</Typography>
              <Typography variant="caption" color="text.secondary">{ fault.detail } · since { fault.since }</Typography>
            </Box>
          )) }
      </Paper>

      <Paper sx={ { p: 2 } }>
        <Typography variant="subtitle1" sx={ { mb: 1 } }>Manual controls — { side } side (test / override)</Typography>
        <Stack spacing={ 2 }>
          <Box sx={ { display: 'flex', gap: 2, alignItems: 'center' } }>
            <Button variant="contained" color={ s?.isOn ? 'error' : 'primary' } onClick={ () => updateSide({ isOn: !s?.isOn }) }>
              { s?.isOn ? 'Power OFF' : 'Power ON' }
            </Button>
            <Button variant="outlined" onClick={ async () => { setIsUpdating(true); try { await axios.post('/deviceStatus', { isPriming: true }); } finally { setIsUpdating(false); } } }>
              Prime
            </Button>
            <Button variant="outlined" onClick={ async () => { setIsUpdating(true); try { await axios.post('/deviceStatus', { [side]: { isAlarmVibrating: false } }); } finally { setIsUpdating(false); } } }>
              Clear alarm
            </Button>
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">Target temperature: { s?.targetTemperatureF ?? '—' }°F</Typography>
            <Slider
              value={ s?.targetTemperatureF ?? 68 }
              min={ 55 }
              max={ 110 }
              step={ 1 }
              onChange={ (_, v) => updateSide({ targetTemperatureF: v as number }) }
            />
          </Box>
          <Box>
            <Typography variant="caption" color="text.secondary">Raw Franken command (test)</Typography>
            <Stack direction="row" spacing={ 1 } sx={ { mt: 1 } }>
              <select value={ cmd } onChange={ (e) => setCmd(e.target.value) } style={ { padding: 8, background: '#0b0e11', color: '#e6f2ff' } }>
                { ['PRIME', 'ALARM_CLEAR', 'SET_TEMP', 'LEFT_TEMP_DURATION', 'RIGHT_TEMP_DURATION', 'TEMP_LEVEL_LEFT', 'TEMP_LEVEL_RIGHT', 'DEVICE_STATUS', 'HELLO'].map((c) => <option key={ c }>{ c }</option>) }
              </select>
              <input value={ arg } onChange={ (e) => setArg(e.target.value) } placeholder="arg (hex / value)" style={ { flex: 1, padding: 8, background: '#0b0e11', color: '#e6f2ff', border: '1px solid #233242', borderRadius: 6 } } />
              <Button variant="outlined" onClick={ async () => { setIsUpdating(true); try { await axios.post('/execute', { command: cmd, arg }); } finally { setIsUpdating(false); } } }>
                Execute
              </Button>
            </Stack>
          </Box>
        </Stack>
      </Paper>
    </PageContainer>
  );
}
