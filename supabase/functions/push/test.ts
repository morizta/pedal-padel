// Jalankan: npx deno@2 test -A supabase/functions/push/
import { Buffer } from "node:buffer";
import crypto from "node:crypto";
import { drain } from "./index.ts";

const eq = (a: unknown, b: unknown, msg = "") => {
  const [x, y] = [JSON.stringify(a), JSON.stringify(b)];
  if (x !== y) throw new Error(`${msg}: ${x} bukan ${y}`);
};
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/** HP tiruan: kuncinya asli, jadi isi yang terkirim bisa dibuka (RFC 8291). */
function phone(n: number) {
  const ecdh = crypto.createECDH("prime256v1");
  const pub = ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  const open = (body: Uint8Array) => {
    const b = Buffer.from(body);
    const [salt, idl] = [b.subarray(0, 16), b[20]];
    const [srv, ct] = [b.subarray(21, 21 + idl), b.subarray(21 + idl)];
    const hkdf = (s: Uint8Array, k: Uint8Array, i: Uint8Array | string, len: number) =>
      Buffer.from(crypto.hkdfSync("sha256", k, s, i, len));
    const ikm = hkdf(auth, ecdh.computeSecret(srv), Buffer.concat([Buffer.from("WebPush: info\0"), pub, srv]), 32);
    const d = crypto.createDecipheriv("aes-128-gcm", hkdf(salt, ikm, "Content-Encoding: aes128gcm\0", 16),
      hkdf(salt, ikm, "Content-Encoding: nonce\0", 12));
    d.setAuthTag(ct.subarray(-16));
    const plain = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]).toString();
    return JSON.parse(plain.replace(/\x02\0*$/, ""));
  };
  return {
    open,
    row: {
      notification_id: "n" + n, device_id: "d" + n, endpoint: `https://push.example.com/${n}`,
      p256dh: b64(pub), auth: b64(auth), ttl: 7200, payload: { kind: "reminder", data: { name: `Sesi ${n} é` } },
    },
  };
}

function server(batches: unknown[][]) {
  let keys: { public_key: string; private_key: string } | null = null;
  const done: { n: string; d: string; r: string }[] = [];
  const made: string[] = [];
  return {
    done, made,
    rpc: (fn: string, args?: Record<string, unknown>) => {
      if (fn === "push_keys") {
        made.push(args!.new_public as string);
        keys ??= { public_key: args!.new_public as string, private_key: args!.new_private as string };
        return Promise.resolve([keys]);
      }
      if (fn === "push_take") return Promise.resolve(batches.shift() ?? []);
      if (fn === "push_done") return Promise.resolve(void done.push(...(args!.sent as typeof done)));
      throw new Error("fungsi tidak dikenal " + fn);
    },
  };
}

Deno.test("isi, header, dan kunci", async () => {
  const [a, b] = [phone(1), phone(2)];
  const s = server([[a.row], [b.row]]);
  const seen: { url: string; h: Headers; body: unknown }[] = [];
  const send = ((url: string, init: RequestInit) => {
    seen.push({ url, h: new Headers(init.headers), body: (seen.length ? b : a).open(init.body as Uint8Array) });
    return Promise.resolve(new Response(null, { status: 201 }));
  }) as typeof fetch;
  eq(await drain(s.rpc, send), 2, "terkirim");
  eq(seen.map((x) => x.body), [a.row.payload, b.row.payload], "isi");
  eq([seen[0].h.get("ttl"), seen[0].h.get("urgency")], ["7200", "high"], "header");
  const vapid = seen[0].h.get("authorization")!;
  eq(vapid.includes("k=" + s.made[0]), true, "kunci yang tersimpan");
  const claims = JSON.parse(Buffer.from(vapid.match(/t=[^.]+\.([^.]+)/)![1], "base64url").toString());
  eq([claims.aud, claims.sub], ["https://push.example.com", "https://sicopa.cloud"], "vapid");
  eq(s.done.map((d) => d.r), ["ok", "ok"]);
});

Deno.test("jawaban layanan push", async () => {
  const codes = [201, 404, 410, 429, 503, 400, 403, 413, 0];
  const s = server([codes.map((_, i) => phone(i).row)]);
  const send = ((url: string) => {
    const c = codes[Number(url.split("/").pop())];
    return c ? Promise.resolve(new Response(null, { status: c })) : Promise.reject(new TypeError("jaringan"));
  }) as typeof fetch;
  eq(await drain(s.rpc, send), 1);
  s.done.sort((x, y) => x.d.localeCompare(y.d));
  eq(s.done.map((d) => d.r), ["ok", "gone", "gone", "retry", "retry", "retry", "retry", "retry", "retry"]);
});

Deno.test("alamat atau kunci HP yang rusak tidak menahan yang lain", async () => {
  const bad = { ...phone(1).row, p256dh: "rusak" };
  const s = server([[bad, phone(2).row]]);
  eq(await drain(s.rpc, (() => Promise.resolve(new Response(null, { status: 201 }))) as typeof fetch), 1);
  eq(s.done.map((d) => d.r).sort(), ["ok", "retry"]);
});

Deno.test("HP yang macet dihentikan dan tidak menahan yang lain", async () => {
  const s = server([[phone(1).row, phone(2).row]]);
  const send = ((url: string, init: RequestInit) =>
    url.endsWith("/2") ? Promise.resolve(new Response(null, { status: 201 }))
      : new Promise((_, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason)))) as typeof fetch;
  eq(await drain(s.rpc, send, { timeout: 50 }), 1);
  eq(s.done.map((d) => d.r).sort(), ["ok", "retry"]);
});

Deno.test("berhenti setelah batas waktunya", async () => {
  let n = 0;
  const s = server([]);
  const rpc = (fn: string, args?: Record<string, unknown>) =>
    fn === "push_take" ? (n++, Promise.resolve([phone(n).row])) : s.rpc(fn, args);
  const send = (() => new Promise((ok) => setTimeout(() => ok(new Response(null, { status: 201 })), 20))) as typeof fetch;
  await drain(rpc, send, { budget: 100 });
  eq(n > 1 && n < 10, true, "putaran " + n);
});
