import { create } from 'zustand';

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'error' | 'warn';
  title: string;
  text?: string;
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id'>, ms?: number) => void;
  dismiss: (id: number) => void;
}

let n = 0;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t, ms = 4500) => {
    const id = ++n;
    set({ toasts: [...get().toasts, { ...t, id }] });
    setTimeout(() => get().dismiss(id), ms);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

export const toast = {
  info: (title: string, text?: string) => useToasts.getState().push({ tone: 'info', title, text }),
  success: (title: string, text?: string) => useToasts.getState().push({ tone: 'success', title, text }),
  warn: (title: string, text?: string) => useToasts.getState().push({ tone: 'warn', title, text }, 7000),
  error: (title: string, text?: string) => useToasts.getState().push({ tone: 'error', title, text }, 9000),
};
