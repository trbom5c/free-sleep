import { useMemo } from 'react';
import FavoriteIcon from '@mui/icons-material/Favorite';
import { Box, Chip, Grid, Paper, Typography } from '@mui/material';
import Header from '../Header.tsx';
import PageContainer from '../../PageContainer.tsx';
import SideControl from '../../../components/SideControl.tsx';
import VitalsChart from '../../../components/VitalsChart.tsx';
import { useAppStore } from '@state/appStore.tsx';
import { useVitalsStream } from '@api/vitalsStream.ts';

export default function VitalsPage() {
  const { side } = useAppStore();
  const { records, live } = useVitalsStream(side);

  const latest = useMemo(() => records[records.length - 1], [records]);

  return (
    <PageContainer sx={ { mb: 15, gap: 1 } }>
      <Header title="Vitals" icon={ <FavoriteIcon /> } />
      <Box sx={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }>
        <SideControl />
        <Chip
          label={ live ? '● LIVE' : '○ connecting…' }
          color={ live ? 'success' : 'default' }
          size="small"
        />
      </Box>

      <Grid container spacing={ 2 }>
        { [
          { label: 'Heart rate', value: latest?.heart_rate, unit: 'bpm' },
          { label: 'HRV', value: latest?.hrv, unit: 'ms' },
          { label: 'Breathing', value: latest?.breathing_rate, unit: '/min' },
        ].map((m) => (
          <Grid size={ 4 } key={ m.label }>
            <Paper sx={ { p: 2, textAlign: 'center' } }>
              <Typography variant="caption" color="text.secondary">{ m.label }</Typography>
              <Typography variant="h4">{ m.value ?? '—' }</Typography>
              <Typography variant="caption" color="text.secondary">{ m.unit }</Typography>
            </Paper>
          </Grid>
        )) }
      </Grid>

      { records.length > 0
        ? <VitalsChart vitalsRecords={ records } />
        : <Typography color="text.secondary">
            Waiting for live vitals — they appear once the cover detects presence.
        </Typography> }
    </PageContainer>
  );
}
