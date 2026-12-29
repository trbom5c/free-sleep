import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import Section from './Section.tsx';
import PeopleIcon from '@mui/icons-material/People';
import { useUsers, createUser, deleteUser } from '@api/users';
import { useAuthStore } from '@state/authStore.tsx';

export default function UsersSection() {
  const { user: currentUser } = useAuthStore();
  const { data: users, refetch, isError } = useUsers();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('partner');
  const [emailEndpoint, setEmailEndpoint] = useState('arguello');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (currentUser?.role !== 'owner') {
    return null;
  }

  const handleCreate = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await createUser({ username, password, role, emailEndpoint });
      setUsername('');
      setPassword('');
      setDialogOpen(false);
      refetch();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message ?? 'Failed to create user');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Delete this user? Their sessions will be revoked.')) return;
    try {
      await deleteUser(id);
      refetch();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message ?? 'Failed to delete user');
    }
  };

  return (
    <Section title="Users" icon={ <PeopleIcon/> }>
      <Stack spacing={ 2 }>
        { isError && <Alert severity="error">Failed to load users</Alert> }
        { error && <Alert severity="error" onClose={ () => setError(null) }>{ error }</Alert> }
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Username</TableCell>
              <TableCell>Role</TableCell>
              <TableCell>Email endpoint</TableCell>
              <TableCell align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            { (users ?? []).map(u => (
              <TableRow key={ u.id }>
                <TableCell>{ u.username }</TableCell>
                <TableCell>
                  <Chip label={ u.role } size="small" color={ u.role === 'owner' ? 'primary' : 'default' } />
                </TableCell>
                <TableCell>{ u.emailEndpoint }</TableCell>
                <TableCell align="right">
                  <IconButton
                    aria-label={ `Delete ${u.username}` }
                    disabled={ currentUser?.id === u.id }
                    onClick={ () => handleDelete(u.id) }
                  >
                    <DeleteIcon />
                  </IconButton>
                </TableCell>
              </TableRow>
            )) }
          </TableBody>
        </Table>
        <Box>
          <Button variant="outlined" startIcon={ <PersonAddIcon/> } onClick={ () => setDialogOpen(true) }>
            Add user
          </Button>
        </Box>
      </Stack>
      <Dialog open={ dialogOpen } onClose={ () => setDialogOpen(false) } fullWidth maxWidth="sm">
        <DialogTitle>Add user</DialogTitle>
        <DialogContent>
          <Stack spacing={ 2 } sx={ { mt: 1 } }>
            <TextField label="Username" value={ username } onChange={ e => setUsername(e.target.value) } fullWidth />
            <TextField
              label="Password (min 8 characters)"
              type="password"
              value={ password }
              onChange={ e => setPassword(e.target.value) }
              fullWidth
            />
            <Select value={ role } onChange={ e => setRole(e.target.value) } fullWidth>
              <MenuItem value="partner">Partner</MenuItem>
              <MenuItem value="owner">Owner</MenuItem>
            </Select>
            <Select value={ emailEndpoint } onChange={ e => setEmailEndpoint(e.target.value) } fullWidth>
              <MenuItem value="arguello">arguello.email</MenuItem>
              <MenuItem value="cardinale">cardinale.email</MenuItem>
            </Select>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={ () => setDialogOpen(false) }>Cancel</Button>
          <Button variant="contained" disabled={ submitting || !username || !password } onClick={ handleCreate }>
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Section>
  );
}
