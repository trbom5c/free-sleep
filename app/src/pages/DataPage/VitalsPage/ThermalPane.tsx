import { useEffect, useState } from 'react';
import DeviceThermostatIcon from '@mui/icons-material/DeviceThermostat';
import { Box, Grid, Paper, Stack, Typography } from '@mui/material';
import axios from '@api/api';

type BedTempReading = {
  timestamp: number;
  amb: number | null;
  mcu: number | null;
  hu: number | null;
  left_out: number | null;
  left_cen: number | null;
  left_in: number | null;
  right_out: number | null;
  right_cen: number | null;
  right_in: number | null;
};

const toF = (c: number | null) => (c == null ? '—' : `${Math.round(c * 9 / 5 + 32)}°F`);

export default function ThermalPane({ side }: { side: 'left' | 'right' }) {
  const [reading, setReading] = useState<BedTempReading | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const { data } = await axios.get<BedTempReading | null>('/metrics/bedtemps/latest');
        if (!cancelled) setReading(data);
      } catch { /* keep last known */ }
    };
    poll();
    const timer = setInterval(poll, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const prefix = side === 'left' ? 'left_' : 'right_';
  const zones: { label: string; value: number | null }[] = [
    { label: 'Outer', value: reading?.[`${prefix}out` as keyof BedTempReading] as number | null },
    { label: 'Center', value: reading?.[`${prefix}cen` as keyof BedTempReading] as number | null },
    { label: 'Inner', value: reading?.[`${prefix}in` as keyof BedTempReading] as number | null },
    { label: 'Heater unit', value: reading?.hu ?? null },
    { label: 'MCU', value: reading?.mcu ?? null },
  ];

  return (
    <Paper sx={ { p: 2 } }>
      <Stack direction="row" spacing={ 1 } sx={ { alignItems: 'center', mb: 1 } }>
        <DeviceThermostatIcon color="primary" />
        <Typography variant="subtitle1">{ side === 'left' ? 'Left' : 'Right' } mattress — per-zone surface temps</Typography>
      </Stack>
      <Grid container spacing={ 2 }>
        { zones.map((z) => (
          <Grid size={ 2.4 } key={ z.label }>
            <Box sx={ { textAlign: 'center' } }>
              <Typography variant="caption" color="text.secondary">{ z.label }</Typography>
              <Typography variant="h6">{ toF(z.value) }</Typography>
            </Box>
          </Grid>
        )) }
      </Grid>
    </Paper>
  );
}
