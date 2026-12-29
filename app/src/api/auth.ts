import axios from './api';

export type Role = 'owner' | 'partner';

export interface AuthUser {
  id: number;
  username: string;
  role: Role;
  emailEndpoint: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export const TOKEN_KEY = 'free_sleep_auth_token';
export const USER_KEY = 'free_sleep_auth_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function storeAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) as AuthUser : null;
  } catch {
    return null;
  }
}

export const useSetupNeeded = () => {
  // Synchronous-ish check used by the login page; kept as a plain promise
  // helper so the auth gate can await it once on boot.
  return axios.get<{ setupNeeded: boolean }>('/auth/setup-needed');
};

export const setupOwner = (username: string, password: string) =>
  axios.post<AuthResponse>('/auth/setup', { username, password }).then(r => r.data);

export const login = (username: string, password: string) =>
  axios.post<AuthResponse>('/auth/login', { username, password }).then(r => r.data);

export const logout = () => axios.post('/auth/logout');

export const fetchMe = () => axios.get<{ user: AuthUser }>('/auth/me').then(r => r.data.user);

// Attach the stored token to every request; bounce to /login on 401.
axios.interceptors.request.use(config => {
  const token = getStoredToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

axios.interceptors.response.use(
  response => response,
  error => {
    if (error?.response?.status === 401 && window.location.pathname !== '/login') {
      clearAuth();
      window.location.assign('/login');
    }
    return Promise.reject(error);
  },
);
