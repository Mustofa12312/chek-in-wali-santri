import axios from 'axios';
import { supabase, getSupabaseFunctionsUrl } from './supabase';

const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * Axios client dedicated to calling Supabase Edge Functions (/functions/v1/*)
 * per PRD Section 3 ("Axios digunakan untuk memanggil API internal dan Edge Functions").
 */
export const functionsApi = axios.create({
  baseURL: getSupabaseFunctionsUrl(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    apikey: anonKey,
  },
});

functionsApi.interceptors.request.use(async (config) => {
  const { data } = await supabase.auth.getSession();
  const accessToken = data?.session?.access_token;
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  } else if (anonKey) {
    config.headers.Authorization = `Bearer ${anonKey}`;
  }
  return config;
});

functionsApi.interceptors.response.use(
  (response) => response,
  (error) => {
    const serverMessage =
      error?.response?.data?.error ||
      error?.response?.data?.message ||
      error?.message ||
      'Terjadi kesalahan jaringan ke server';

    const enriched = new Error(serverMessage);
    enriched.status = error?.response?.status;
    enriched.code = error?.response?.data?.code;
    enriched.details = error?.response?.data;
    enriched.isNetworkError = !error?.response;
    return Promise.reject(enriched);
  }
);
