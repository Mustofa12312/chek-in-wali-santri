import { create } from 'zustand';

let nextId = 1;

export const useToastStore = create((set) => ({
  toasts: [],
  push: ({ type = 'info', title, message, duration = 4500 }) => {
    const id = nextId++;
    set((s) => ({
      toasts: [...s.toasts, { id, type, title, message }],
    }));
    if (duration > 0) {
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, duration);
    }
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (title, message) => useToastStore.getState().push({ type: 'success', title, message }),
  error: (title, message) => useToastStore.getState().push({ type: 'error', title, message, duration: 6000 }),
  warning: (title, message) => useToastStore.getState().push({ type: 'warning', title, message, duration: 5500 }),
  info: (title, message) => useToastStore.getState().push({ type: 'info', title, message }),
};
