import { Box, Slider, Typography } from '@mui/material';
import { useScheduleStore } from '../scheduleStore.tsx';
import { useAppStore } from '@state/appStore.tsx';
import { useTheme } from '@mui/material/styles';

export default function AlarmVibrationSlider() {
  const { isUpdating } = useAppStore();
  const { selectedSchedule, updateSelectedSchedule } = useScheduleStore();
  const theme = useTheme();

  // Ramp: intensity steps from start to end over the alarm duration.
  // vibrationIntensity mirrors the start value for legacy/test paths.
  const start = selectedSchedule?.alarm?.vibrationStartIntensity ?? selectedSchedule?.alarm?.vibrationIntensity ?? 50;
  const end = selectedSchedule?.alarm?.vibrationEndIntensity ?? selectedSchedule?.alarm?.vibrationIntensity ?? 50;

  const setStart = (newValue: number) => updateSelectedSchedule({
    alarm: {
      // @ts-ignore
      vibrationStartIntensity: newValue,
      vibrationIntensity: newValue,
    },
  });
  const setEnd = (newValue: number) => updateSelectedSchedule({
    alarm: {
      // @ts-ignore
      vibrationEndIntensity: newValue,
    },
  });

  return (
    <Box sx={ { display: 'flex', flexDirection: 'column', gap: 1, flex: 1, pr: 1 } }>
      <Typography sx={ { textAlign: 'center' } } variant="body2" color={ theme.palette.grey[200] }>
        { `Vibration ${start}% → ${end}%` }
      </Typography>
      <Typography variant="caption" color="text.secondary">Start</Typography>
      <Slider
        value={ start }
        onChange={ (_, newValue) => setStart(newValue) }
        min={ 1 }
        max={ 100 }
        step={ 1 }
        disabled={ isUpdating }
        sx={ { width: '100%' } }
      />
      <Typography variant="caption" color="text.secondary">End</Typography>
      <Slider
        value={ end }
        onChange={ (_, newValue) => setEnd(newValue) }
        min={ 1 }
        max={ 100 }
        step={ 1 }
        disabled={ isUpdating }
        sx={ { width: '100%' } }
      />
    </Box>
  );
}
