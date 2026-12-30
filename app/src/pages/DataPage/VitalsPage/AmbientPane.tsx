import { useEffect, useState } from 'react';
import ThermostatIcon from '@mui/icons-material/Thermostat';
import { Box, Grid, Paper, Stack, Typography } from '@mui/material';
import axios from '@api/api';

type AmbientReading = {
  timestamp: number;
  amb: number | null;
  hs: number | null;
  left: number | null;
  right: number | null;
};

const toF = (c: number | null) => (c == null ? '—' : `${Math.round(c * 9 / 5 + 32)}°F`);
const toC = (c: number | null) => (c == null ? '—' : `${c.toFixed(1)}°C`);

export default function AmbientPane() {
  const [reading, setReading] = useState<AmbientReading | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const { data } = await axios.get<AmbientReading | null>('/metrics/ambient/latest');
        if (!cancelled) setReading(data);
      } catch { /* keep last known */ }
    };
    poll();
    const timer = setInterval(poll, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const cells: { label: string; value: number | null }[] = [
    { label: 'Room (ambient)', value: reading?.amb ?? null },
    { label: 'Heat sink', value: reading?.hs ?? null },
    { label: 'Left mattress', value: reading?.left ?? null },
    { label: 'Right mattress', value: reading?.right ?? null },
  ];

  return (
    <Paper sx={ { p: 2 } }>
      <Stack direction="row" spacing={ 1 } sx={ { alignItems: 'center', mb: 1 } }>
        <ThermostatIcon color="primary" />
        <Typography variant="subtitle1">Environment &amp; thermal</Typography>
      </Stack>
      <Grid container spacing={ 2 }>
        { cells.map((c) => (
          <Grid size={ 3 } key={ c.label }>
            <Box sx={ { textAlign: 'center' } }>
              <Typography variant="caption" color="text.secondary">{ c.label }</Typography>
              <Typography variant="h6">{ toF(c.value) }</Typography>
              <Typography variant="caption" color="text.secondary">{ toC(c.value) }</Typography>
            </Box>
          </Grid>
        )) }
      </Grid>
    </Paper>
  );
}
