import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

const DARK_MODE_KEY = 'milad_dark_mode';

function getInitialDarkMode() {
  try {
    return localStorage.getItem(DARK_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

function applyDarkMode(enabled) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', Boolean(enabled));
  }
  try {
    localStorage.setItem(DARK_MODE_KEY, String(Boolean(enabled)));
  } catch {
    // ignore storage errors
  }
}

export const useAuthStore = create((set, get) => ({
  session: null,
  user: null,
  profile: null,
  roleCode: null,
  assignments: [],
  loading: true,
  initialized: false,
  error: null,
  darkMode: getInitialDarkMode(),
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

  setOnline: (isOnline) => set({ isOnline }),

  toggleDarkMode: () => {
    const next = !get().darkMode;
    applyDarkMode(next);
    set({ darkMode: next });
  },

  initTheme: () => {
    applyDarkMode(get().darkMode);
  },

  initialize: async () => {
    if (get().initialized) return;
    get().initTheme();

    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr) {
      set({ loading: false, initialized: true, error: sessionErr.message });
      return;
    }

    if (sessionData?.session) {
      await get().loadProfile(sessionData.session);
    } else {
      set({ loading: false, initialized: true });
    }

    supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (newSession) {
        await get().loadProfile(newSession);
      } else {
        set({
          session: null,
          user: null,
          profile: null,
          roleCode: null,
          assignments: [],
          loading: false,
        });
      }
    });

    set({ initialized: true });
  },

  loadProfile: async (session) => {
    set({ loading: true, error: null });
    try {
      const userId = session.user.id;
      const { data: profile, error: profErr } = await supabase
        .from('profiles')
        .select('*, roles(id, code, name, description)')
        .eq('id', userId)
        .single();

      if (profErr) throw profErr;
      if (!profile.is_active) {
        await supabase.auth.signOut();
        throw new Error('Akun Anda sedang dinonaktifkan oleh Super Admin.');
      }

      const { data: assignments } = await supabase
        .from('user_event_assignments')
        .select('id, event_id, location_id, is_active, events(id, name, code, status), checkin_locations(id, name, code)')
        .eq('user_id', userId)
        .eq('is_active', true);

      set({
        session,
        user: session.user,
        profile,
        roleCode: profile?.roles?.code || null,
        assignments: assignments || [],
        loading: false,
        error: null,
      });
    } catch (err) {
      set({
        session: null,
        user: null,
        profile: null,
        roleCode: null,
        assignments: [],
        loading: false,
        error: err.message,
      });
    }
  },

  signIn: async (email, password) => {
    set({ loading: true, error: null });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      await get().loadProfile(data.session);
      return { ok: true };
    } catch (err) {
      set({ loading: false, error: err.message || 'Gagal masuk' });
      return { ok: false, error: err.message };
    }
  },

  signOut: async () => {
    await supabase.auth.signOut();
    set({
      session: null,
      user: null,
      profile: null,
      roleCode: null,
      assignments: [],
      error: null,
    });
  },
}));
