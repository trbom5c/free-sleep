import { useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';
import { useAuthStore } from '@state/authStore.tsx';

export default function RequireAuth() {
  const { isAuthenticated, restore } = useAuthStore();
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    restore().finally(() => setRestored(true));
  }, [restore]);

  if (!restored) {
    return (
      <Box sx={ { minHeight: '100dvh', display: 'grid', placeItems: 'center' } }>
        <CircularProgress />
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
