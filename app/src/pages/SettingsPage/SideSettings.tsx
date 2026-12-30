import Switch from '@mui/material/Switch';
import { Box, TextField, Typography } from '@mui/material';
import { DeepPartial } from 'ts-essentials';
import { useEffect, useState } from 'react';

import { Settings } from '@api/settingsSchema.ts';
import { Side, useAppStore } from '@state/appStore.tsx';
import SettingToggle from './SettingToggle.tsx';

type AwayModeSwitchProps = {
  side: Side;
  settings?: Settings;
  updateSettings: (settings: DeepPartial<Settings>) => void;
}

export default function SideSettings({ side, settings, updateSettings }: AwayModeSwitchProps) {
  const { isUpdating } = useAppStore();
  const title = side.charAt(0).toUpperCase() + side.slice(1);

  // Local state to manage the text field value
  const [sideName, setSideName] = useState(settings?.[side]?.name || '');
  // Update local state when settings change (e.g., from API)
  useEffect(() => {
    setSideName(settings?.[side]?.name || side);
  }, [settings, side]);

  const handleBlur = () => {
    if (sideName.trim().length === 0) return;
    if (sideName.trim() !== settings?.[side]?.name) {
      updateSettings({ [side]: { name: sideName.trim() } });
    }
  };

  return (
    <Box
      sx={ {
        display: 'flex', flexDirection: 'column', gap: 1.5, p: 2,
        border: '1px solid', borderColor: 'divider', borderRadius: 1, minWidth: 0,
      } }
    >
      <Typography component="h3" variant="h6" sx={ { fontSize: 13 } }>{ title } Side</Typography>
      <TextField
        label="Side Name"
        placeholder="Enter side name"
        value={ sideName }
        onChange={ (e) => setSideName(e.target.value) }
        onBlur={ handleBlur }
        disabled={ isUpdating }
        fullWidth
        slotProps={ {
          htmlInput: { maxLength: 20 }
        } }
      />
      <SettingToggle
        label="Away mode"
        control={
          <Switch
            disabled={ isUpdating }
            checked={ settings?.[side]?.awayMode || false }
            onChange={ (event) => updateSettings({ [side]: { awayMode: event.target.checked } }) }
          />
        }
      />
      <SettingToggle
        label="Nap mode (presence auto on/off)"
        control={
          <Switch
            disabled={ isUpdating }
            checked={ settings?.[side]?.napMode?.enabled || false }
            onChange={ (event) => updateSettings({ [side]: { napMode: { enabled: event.target.checked } } }) }
          />
        }
      />
      <SettingToggle
        label="Ambient compensation (room drift)"
        control={
          <Switch
            disabled={ isUpdating }
            checked={ settings?.[side]?.ambientCompensation?.enabled || false }
            onChange={ (event) => updateSettings({ [side]: { ambientCompensation: { enabled: event.target.checked } } }) }
          />
        }
      />
      { settings?.[side]?.napMode?.enabled && (
        <Box sx={ { display: 'flex', gap: 1, flexWrap: 'wrap' } }>
          <TextField
            label="Nap temp (°F)"
            type="number"
            size="small"
            disabled={ isUpdating }
            value={ settings[side]?.napMode?.temperatureF ?? 68 }
            onChange={ (e) => updateSettings({ [side]: { napMode: { temperatureF: Number(e.target.value) } } }) }
            sx={ { width: 110 } }
          />
          <TextField
            label="On after (sec)"
            type="number"
            size="small"
            disabled={ isUpdating }
            value={ settings[side]?.napMode?.activateAfterSec ?? 120 }
            onChange={ (e) => updateSettings({ [side]: { napMode: { activateAfterSec: Number(e.target.value) } } }) }
            sx={ { width: 110 } }
          />
          <TextField
            label="Off after (sec)"
            type="number"
            size="small"
            disabled={ isUpdating }
            value={ settings[side]?.napMode?.deactivateAfterSec ?? 300 }
            onChange={ (e) => updateSettings({ [side]: { napMode: { deactivateAfterSec: Number(e.target.value) } } }) }
            sx={ { width: 110 } }
          />
        </Box>
      ) }
    </Box>
  );
}
