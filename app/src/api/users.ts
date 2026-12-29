import axios from './api';
import { useQuery } from '@tanstack/react-query';
import { AuthUser } from './auth';

export interface ManagedUser extends AuthUser {
  createdAt: string;
}

export const useUsers = () => useQuery<ManagedUser[]>({
  queryKey: ['useUsers'],
  queryFn: async () => {
    const response = await axios.get<ManagedUser[]>('/users');
    return response.data;
  },
});

export const createUser = (data: { username: string; password: string; role?: string; emailEndpoint?: string }) =>
  axios.post<ManagedUser>('/users', data).then(r => r.data);

export const updateUser = (id: number, data: { username?: string; password?: string; role?: string; emailEndpoint?: string }) =>
  axios.patch<ManagedUser>(`/users/${id}`, data).then(r => r.data);

export const deleteUser = (id: number) => axios.delete(`/users/${id}`);
