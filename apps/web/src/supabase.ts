/**
 * Client Supabase tunggal untuk seluruh app.
 *
 * Sengaja diisolasi di file ini supaya bagian lain (UI/data layer) tidak
 * bergantung langsung ke Supabase — memudahkan ganti backend nanti.
 */
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Logout yang tidak dijawab server dibatalkan, lalu signOut mengeluarkan akunnya di HP ini saja. */
export const limitLogout =
  (f: typeof fetch, ms = 4000): typeof fetch =>
  (input, init) =>
    String(input).includes("/auth/v1/logout")
      ? f(input, { ...init, signal: AbortSignal.timeout?.(ms) })
      : f(input, init);

/** true bila kredensial tersedia (kalau tidak, app jalan mode localStorage saja). */
export const supabaseEnabled = Boolean(url && anonKey);

export const supabase = supabaseEnabled
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true },
      global: { fetch: limitLogout((...a) => fetch(...a)) },
    })
  : null;
