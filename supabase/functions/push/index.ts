/**
 * Fungsi server `push`: mengirim antrean notifikasi (push_jobs) ke HP.
 * Dibangunkan database (kick_push) dan tidak menerima isi apa pun: memanggilnya
 * hanya mengirim yang memang sudah waktunya. Satu file, supaya bisa ditempel di
 * Supabase → Edge Functions → Deploy a new function → Via Editor.
 */
import webpush from "npm:web-push@3.6.7";

// deno-lint-ignore no-explicit-any
type Rpc = (fn: string, args?: Record<string, unknown>) => Promise<any>;
interface Job {
  notification_id: string;
  device_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  payload: unknown;
  ttl: number;
}

/** Kirim semua antrean yang waktunya tiba. Hasil: jumlah yang diterima layanan push. */
export async function drain(
  rpc: Rpc,
  send: typeof fetch,
  { timeout = 10_000, budget = 100_000 } = {}
): Promise<number> {
  const end = Date.now() + budget;
  // Kunci pertama yang tersimpan yang dipakai; yang baru dibuat ini dibuang bila sudah ada.
  const made = webpush.generateVAPIDKeys();
  const [keys] = await rpc("push_keys", { new_public: made.publicKey, new_private: made.privateKey });
  const vapidDetails = {
    subject: "https://sicopa.cloud",
    publicKey: keys.public_key,
    privateKey: keys.private_key,
  };

  const one = async (j: Job): Promise<"ok" | "gone" | "retry"> => {
    try {
      const r = webpush.generateRequestDetails(
        { endpoint: j.endpoint, keys: { p256dh: j.p256dh, auth: j.auth } },
        JSON.stringify(j.payload),
        { TTL: j.ttl, urgency: "high", vapidDetails }
      );
      const { "Content-Length": _, ...headers } = r.headers;
      const res = await send(j.endpoint, {
        method: "POST",
        headers,
        body: r.body,
        redirect: "manual",
        signal: AbortSignal.timeout(timeout),
      });
      await res.body?.cancel();
      if (res.ok) return "ok";
      if (res.status === 404 || res.status === 410) return "gone";
      console.warn("push ditolak", res.status, new URL(j.endpoint).host);
    } catch (e) {
      console.warn("push gagal", (e as Error).name);
    }
    return "retry";
  };

  let sent = 0;
  while (Date.now() < end) {
    const jobs: Job[] = await rpc("push_take");
    if (!jobs.length) break;
    const done = await Promise.all(
      jobs.map(async (j) => ({ n: j.notification_id, d: j.device_id, r: await one(j) }))
    );
    await rpc("push_done", { sent: done });
    sent += done.filter((d) => d.r === "ok").length;
  }
  return sent;
}

if (import.meta.main) {
  const env = (k: string) => Deno.env.get(k);
  const key = env("SUPABASE_SERVICE_ROLE_KEY") ?? JSON.parse(env("SUPABASE_SECRET_KEYS") ?? "{}").default;
  const rpc: Rpc = async (fn, args = {}) => {
    const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  Deno.serve(async (req) => {
    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": req.headers.get("access-control-request-headers") ?? "*",
      "Content-Type": "application/json",
    };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      return new Response(JSON.stringify({ sent: await drain(rpc, fetch) }), { headers });
    } catch (e) {
      console.error(e);
      return new Response(JSON.stringify({ error: "Could not send. See the function logs." }), { status: 500, headers });
    }
  });
}
