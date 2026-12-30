import { useEffect, useMemo, useState } from 'react';
import BedtimeIcon from '@mui/icons-material/Bedtime';
import PersonIcon from '@mui/icons-material/Person';
import { Box, Chip, Paper, Stack, Typography } from '@mui/material';
import axios from '@api/api';

type PresenceState = { left?: boolean; right?: boolean; [k: string]: unknown };

export default function PresencePane({ side, firstSampleTs }: { side: 'left' | 'right'; firstSampleTs?: number }) {
  const [presence, setPresence] = useState<PresenceState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const { data } = await axios.get<PresenceState>('/metrics/presence');
        if (!cancelled) setPresence(data);
      } catch { /* keep last known */ }
    };
    poll();
    const timer = setInterval(poll, 5000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const isPresent = presence?.[side] ?? null;
  const since = useMemo(() => {
    if (!firstSampleTs) return null;
    return new Date(firstSampleTs * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }, [firstSampleTs]);

  return (
    <Paper sx={ { p: 2 } }>
      <Stack direction="row" spacing={ 2 } sx={ { alignItems: 'center' } }>
        <Box>{ isPresent ? <BedtimeIcon color="primary" /> : <PersonIcon color="disabled" /> }</Box>
        <Box sx={ { flex: 1 } }>
          <Typography variant="subtitle1">
            { isPresent === null ? 'Presence unknown' : isPresent ? 'In bed' : 'Not present' }
          </Typography>
          { isPresent && since && (
            <Typography variant="caption" color="text.secondary">Vitals since { since } (this session)</Typography>
          ) }
        </Box>
        <Chip
          label={ isPresent ? 'Present' : isPresent === null ? '—' : 'Away' }
          color={ isPresent ? 'primary' : 'default' }
          size="small"
        />
      </Stack>
    </Paper>
  );
}
