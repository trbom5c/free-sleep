import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import NightsStayOutlinedIcon from '@mui/icons-material/NightsStayOutlined';
import { useSetupNeeded } from '@api/auth';
import { useAuthStore } from '@state/authStore.tsx';

export default function LoginPage() {
  const navigate = useNavigate();
  const { login, setupOwner, isAuthenticated } = useAuthStore();
  const [setupNeeded, setSetupNeeded] = useState<boolean | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { replace: true });
      return;
    }
    useSetupNeeded()
      .then(res => setSetupNeeded(res.data.setupNeeded))
      .catch(() => setSetupNeeded(false));
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (setupNeeded) {
        await setupOwner(username, password);
      } else {
        await login(username, password);
      }
      navigate('/', { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.error?.message ?? 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={ {
        minHeight: '100dvh', display: 'grid', placeItems: 'center', p: 2,
        bgcolor: 'background.default',
      } }
    >
      <Card sx={ { width: '100%', maxWidth: 380 } }>
        <CardContent sx={ { p: 3 } }>
          <Stack spacing={ 2 }>
            <Box sx={ { display: 'flex', alignItems: 'center', gap: 1.25 } }>
              <NightsStayOutlinedIcon sx={ { color: 'primary.main', fontSize: 26 } } />
              <Typography variant="h6" sx={ { fontWeight: 600 } }>free sleep</Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              { setupNeeded === null
                ? 'Checking setup…'
                : setupNeeded
                  ? 'First run — create the owner account.'
                  : 'Sign in to continue.' }
            </Typography>
            { error && <Alert severity="error">{ error }</Alert> }
            <form onSubmit={ handleSubmit }>
              <Stack spacing={ 2 }>
                <TextField
                  label="Username"
                  value={ username }
                  onChange={ e => setUsername(e.target.value) }
                  autoComplete="username"
                  autoFocus
                  required
                  fullWidth
                />
                <TextField
                  label="Password"
                  type="password"
                  value={ password }
                  onChange={ e => setPassword(e.target.value) }
                  autoComplete={ setupNeeded ? 'new-password' : 'current-password' }
                  required
                  fullWidth
                />
                <Button
                  type="submit"
                  variant="contained"
                  fullWidth
                  disabled={ submitting || setupNeeded === null }
                  startIcon={ submitting ? <CircularProgress size={ 18 } /> : undefined }
                >
                  { setupNeeded ? 'Create owner account' : 'Sign in' }
                </Button>
              </Stack>
            </form>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
