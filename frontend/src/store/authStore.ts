import { create } from 'zustand';
import type { User } from '../types';

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (user: User, token: string) => void;
  logout: () => void;
  setUser: (user: User) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: (() => {
    try {
      const stored = localStorage.getItem('mlops_user');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  })(),
  token: localStorage.getItem('mlops_token'),
  isAuthenticated: !!localStorage.getItem('mlops_token'),

  login: (user: User, token: string) => {
    localStorage.setItem('mlops_token', token);
    localStorage.setItem('mlops_user', JSON.stringify(user));
    set({ user, token, isAuthenticated: true });
  },

  logout: () => {
    localStorage.removeItem('mlops_token');
    localStorage.removeItem('mlops_user');
    set({ user: null, token: null, isAuthenticated: false });
  },

  setUser: (user: User) => {
    localStorage.setItem('mlops_user', JSON.stringify(user));
    set({ user });
  },
}));
