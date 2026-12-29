import { create } from 'zustand';
import {
  AuthUser,
  clearAuth,
  fetchMe,
  getStoredToken,
  getStoredUser,
  login as loginRequest,
  logout as logoutRequest,
  setupOwner as setupOwnerRequest,
  storeAuth,
} from '@api/auth';

type AuthState = {
  token: string | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<void>;
  setupOwner: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  restore: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set) => ({
  token: getStoredToken(),
  user: getStoredUser(),
  isAuthenticated: Boolean(getStoredToken()),
  login: async (username, password) => {
    const { token, user } = await loginRequest(username, password);
    storeAuth(token, user);
    set({ token, user, isAuthenticated: true });
  },
  setupOwner: async (username, password) => {
    const { token, user } = await setupOwnerRequest(username, password);
    storeAuth(token, user);
    set({ token, user, isAuthenticated: true });
  },
  logout: async () => {
    try {
      await logoutRequest();
    } catch {
      // Token may already be invalid; clear locally either way.
    }
    clearAuth();
    set({ token: null, user: null, isAuthenticated: false });
  },
  restore: async () => {
    const token = getStoredToken();
    if (!token) {
      set({ token: null, user: null, isAuthenticated: false });
      return;
    }
    try {
      const user = await fetchMe();
      storeAuth(token, user);
      set({ token, user, isAuthenticated: true });
    } catch {
      clearAuth();
      set({ token: null, user: null, isAuthenticated: false });
    }
  },
}));
