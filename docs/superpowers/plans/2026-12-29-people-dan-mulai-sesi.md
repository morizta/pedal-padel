# People & Memulai Sesi Implementation Plan (tahap 2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Semua admin melihat dan mengatur orang yang sama, dan memulai sesi berarti mencentang siapa yang hadir, bukan mencoret semua orang di liga.

**Architecture:** Satu fungsi murni menggabungkan akun dan roster lewat ID pemain; layar People dan langkah "Who's playing?" memakai sumber itu. Izin lintas admin (ganti nama, gender, keluarkan) lewat dua RPC security definer. Aturan Matchday tersimpan di `leagues.match_rules`. `CreateScreen` diganti layar dua langkah di file sendiri.

**Tech Stack:** TypeScript, React 18, Vite, Tailwind 4, Supabase/Postgres, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-29-manajemen-liga-sesi-design.md`, bagian 3, 4, "Perubahan database", dan "Tahap".

## Global Constraints

- Identitas pemain selalu ID, bukan nama. Sesi lama tetap menyimpan nama saat itu.
- Nama dibandingkan tanpa membedakan huruf besar/kecil dan spasi tepi (`players.ts`).
- Menghubungkan tamu ke akun tetap khusus superadmin dan tidak tampil di People.
- Teks UI bahasa Inggris, komentar kode bahasa Indonesia, HP dulu, target sentuh minimal 44 piksel. Baca `craft-floor.md` milik Impeccable sebelum mengubah UI.
- Semua kegagalan simpan tampil di dekat aksinya dan isian tetap ada. Gagal memuat tidak boleh terlihat seperti daftar kosong.
- `supabase/schema.sql` aman dijalankan ulang dan hanya diuji di Postgres sementara, tidak pernah di Supabase. Skema dijalankan sebelum aplikasi dirilis.
- Kerja di `feature/divisi-liga`. Commit tanpa trailer Co-Authored-By, tanpa push.
- Di luar tahap ini: tab dan halaman divisi, sesi khusus divisi, riwayat naik/turun, ganti pemain di tengah sesi.

## Review Focus

1. Admin kedua membuka People → melihat semua tamu milik admin lain dan bisa memindahkannya (Task 2, 7).
2. Tamu yang ada di dua liga diganti namanya oleh admin salah satu liga saja → ditolak dengan alasan, nama tidak berubah (Task 1).
3. Akun gabung dengan nama yang sama dengan tamu → keduanya tampil dan ditandai; sesi berisi keduanya tidak bisa dimulai (Task 2, 6).
4. Tamu diganti nama di tengah musim → klasemen tetap satu baris dengan nama baru, termasuk hasil dari sesi lama tanpa ID (Task 3).
5. Aturan Matchday diubah admin lain saat layar mulai sesi masih terbuka → tidak memulai dengan aturan lama (Task 6).

## File

| File | Tanggung jawab |
|---|---|
| `supabase/schema.sql` (bagian 10 baru), `supabase/tests/people.sql` (baru), `run.sh` | Kolom, trigger, dua RPC, dan ujinya |
| `apps/web/src/people.ts` + `.test.ts` (baru) | Gabung orang, filter, nama kembar |
| `apps/web/src/people-panel.tsx` (baru) | Layar People; menggantikan `LeaguePeople` di `App.tsx` |
| `apps/web/src/match-rules.ts` + `.test.ts` (baru) | Bawaan aturan, isian awal, kecocokan format, alasan belum bisa mulai |
| `apps/web/src/new-session.tsx` (baru) | Dua langkah memulai sesi; `CreateScreen`, `PlayerPicker`, dan pembantunya pindah dari `App.tsx` |
| `apps/web/src/divisions.tsx` | Penempatan pemain pindah ke People; aturan Matchday ditambah |
| `apps/web/src/db.ts` | Fungsi data di bawah, klasemen lewat ID |
| `apps/web/src/App.tsx` | Sambungan layar, gender di Profile, tamu saat membuat liga |

---

### Task 1: Database

**Files:** modify `supabase/schema.sql`, `supabase/tests/run.sh`; create `supabase/tests/people.sql`.

**Interfaces — Produces:**
```sql
leagues.match_rules jsonb                       -- null = bawaan
update_league_player(lid uuid, pid uuid, new_name text default null, new_gender text default null) returns void
remove_from_league(lid uuid, pid uuid) returns void
```
Keduanya `security definer`, `search_path = public`, execute hanya untuk `authenticated`. Parameter null = tidak diubah.

Aturan `update_league_player`:
- Pemanggil harus admin `lid`, dan `pid` harus ada di roster `lid` atau milik akun yang aktif di `lid`.
- Tamu (`user_id` null), nama maupun gender: pemanggil pembuatnya (`owner_id`) atau admin di semua liga yang rosternya memuat tamu itu. Superadmin selalu boleh.
- Nama akun tidak bisa diubah. Gender akun hanya bisa diisi bila masih null.
- Nama di-trim, tidak kosong, dan tidak sama dengan pemain roster atau akun aktif lain di satu pun liga tamu itu.

Aturan `remove_from_league`: pemanggil admin `lid`; pemilik liga dan diri sendiri ditolak; hapus baris `league_members` dan `league_users` dalam satu transaksi. `guard_division_member` yang sudah ada menolak pemain berdivisi selama Matchday berjalan.

Trigger `guard_match_rules` (before update on `leagues`): menolak bila `match_rules` berubah dan ada event dengan `division_id` terisi dan `stage = current_stage`.

- [ ] **Step 1: Tulis `people.sql` yang gagal**, dengan pembantu `login`, `u`, `rejects` yang ada, lalu daftarkan di `run.sh`. Kasus:
  - admin kedua mengganti nama tamu milik pemilik liga, dan tamu itu hanya di liga ini → berhasil;
  - tamu juga ada di liga lain yang bukan urusannya → `rejects … 'another league'`, nama tetap;
  - pembuat tamu mengganti nama, tetapi nama itu sudah dipakai di liga kedua → `'already used'`, juga untuk `' BUDI '` lawan `'Budi'`;
  - nama akun → `'Profile'`; gender akun yang kosong → terisi; yang sudah terisi → `'Profile'`;
  - anggota biasa dan orang luar → `'admin'` untuk kedua RPC;
  - `remove_from_league` akun → hilang dari `league_users` dan `league_members`, baris `events` tidak berubah; pemilik → ditolak;
  - pemain berdivisi saat Matchday berjalan → `'matchday has started'`, dan `league_users`-nya tetap ada;
  - `match_rules` bisa diubah sebelum ada sesi Matchday, ditolak sesudahnya, dan bisa lagi setelah `confirm_stage`.
- [ ] **Step 2:** `bash supabase/tests/run.sh` → gagal karena `update_league_player` belum ada.
- [ ] **Step 3: Tulis skemanya.** Pesan (tetap): `Only league admins can manage people.`; `This guest also plays in another league you don't manage. Ask the person who added them to change it.`; `The name "%" is already used in this league.`; `Only the account owner can change this, in Profile.`; `Matchday rules cannot change until promotion is confirmed.`
- [ ] **Step 4:** jalankan lagi, dua kali skema berturut-turut → `SQL tests: OK`.
- [ ] **Step 5: Commit** `feat(db): atur orang liga lintas admin dan aturan Matchday`.

### Task 2: Daftar orang

**Files:** create `apps/web/src/people.ts`, `people.test.ts`; modify `db.ts`.

**Interfaces — Produces:**
```ts
// people.ts
export interface Person {
  playerId: string; userId: string | null; name: string; username: string | null;
  role: "owner" | "admin" | "member" | null;   // null = tanpa akun aktif di liga
  gender: Gender | null; divisionId: string | null;
}
export function mergePeople(accounts: LeagueMember[], players: Player[],
  userOf: Record<string, string | null>, league: League): Person[];
export function sameName(people: readonly { playerId: string; name: string }[]): Record<string, string>; // playerId → nama kembarannya
export type PeopleFilter = "all" | "none" | "guests" | { division: string };
export function filterPeople(people: Person[], filter: PeopleFilter, query: string): Person[];

// db.ts
export async function leaguePeople(league: League): Promise<Person[]>;
export async function movePlayers(leagueId: string, playerIds: string[], divisionId: string | null): Promise<void>; // satu upsert
export async function updateLeaguePlayer(leagueId: string, playerId: string, patch: { name?: string; gender?: Gender }): Promise<void>;
export async function removeFromLeague(leagueId: string, playerId: string): Promise<void>;
export async function findMyPlayer(name: string): Promise<Player | null>;
```
Tipe anggota memakai yang sudah dikembalikan `listLeagueMembers`. Perubahan lain di `db.ts`:
- `createPlayer` selalu membuat baris baru; pencarian nama lama pindah ke `findMyPlayer`. `%`, `_`, dan `\` di nama di-escape sebelum `ilike`; sekarang "A_i" cocok dengan "Adi".
- `setPlayerGender` melempar error bila tidak ada baris yang berubah.
- `placeablePlayers` dan `placePlayer` dihapus bersama pemakainya di Task 4.

- [ ] **Step 1: Tulis tes yang gagal**
  - `akun yang juga di roster tampil sekali`, dengan peran dan divisinya;
  - `akun yang belum di roster tetap tampil`, `divisionId` null;
  - `akun dan tamu bernama sama tampil dua baris`, dan `sameName` menandai keduanya ("Budi" lawan " budi");
  - `akun pending tidak ikut`;
  - `akun yang sudah keluar tetapi masih di roster` tampil dengan `role` null dan `userId` terisi;
  - `filterPeople`: tiap filter; pencarian mencocokkan nama dan @username;
  - urutan: pemilik, admin, lalu nama.
- [ ] **Step 2:** `npm test -w @pedal/web` → gagal karena modul belum ada.
- [ ] **Step 3: Implementasikan.** `leaguePeople` memuat akun, pemain milik akun itu, dan `playersByIds(memberIds)`; tidak memakai `listPlayers()`.
- [ ] **Step 4:** tes dan typecheck lolos.
- [ ] **Step 5: Commit** `feat(liga): satu daftar orang untuk semua admin`.

### Task 3: Klasemen lewat ID

**Files:** modify `apps/web/src/db.ts`, pemakai `leagueStandings` di `App.tsx`; create `apps/web/src/standings-by-id.ts` + `.test.ts`.

**Interfaces — Produces:**
```ts
/** Ganti nama (sesi lama tanpa ID) dengan ID bila tepat satu pemain liga bernama itu. */
export function resolveNames(results: MatchResult[], names: Record<string, string>): MatchResult[];
```
`leagueStandings` memakai `eventResultsById` untuk semua liga, dan `names` selalu terisi dengan nama terbaru dari `playersByIds` atas semua ID yang muncul. Nama yang cocok dengan dua ID dibiarkan sebagai nama, tidak ditebak.

- [ ] **Step 1: Tes yang gagal:** `nama tunggal menjadi ID`; `nama milik dua ID tetap nama`; `ID tidak diubah`; `hasil sesi lama dan baru satu orang menjadi satu baris` (lewat `computeStandings`).
- [ ] **Step 2:** jalankan → gagal.
- [ ] **Step 3: Implementasikan**, lalu telusuri semua pemakai klasemen liga (tabel, Share, tautan profil) agar menampilkan `names[id] ?? id`.
- [ ] **Step 4:** tes, typecheck, dan build lolos.
- [ ] **Step 5: Commit** `fix(liga): klasemen dihitung lewat ID pemain`.

### Task 4: Layar People

**Files:** create `apps/web/src/people-panel.tsx`; modify `App.tsx` (hapus `LeaguePeople`; Profile; `CreateLeagueScreen`), `divisions.tsx`, `db.ts`.

**Interfaces — Consumes:** Task 1, 2. **Produces:**
```tsx
export function PeoplePanel(props: { league: League; isAdmin: boolean; onChanged: () => void }): JSX.Element;
/** Tanya dulu bila admin sudah punya tamu bernama sama. null = dibatalkan. */
export async function pickGuest(name: string, taken: readonly string[]): Promise<Player | null>;
```

Perilaku:
- Urutan layar: permintaan gabung (Approve/Decline), kotak Add, pencarian dan filter, daftar. Non-admin hanya melihat pencarian, filter, dan daftar.
- Kotak Add mencari akun mulai 3 huruf dan selalu menawarkan `Add "X" as a guest`. Nama yang sudah ada di liga: `"Budi" is already in this league. Try "Budi 2".`, angka naik sampai bebas.
- `pickGuest`: `You already have a guest named Budi from another league. Is this the same person?` dengan **Same person** dan **Someone else**. Pilihan kedua mengembalikan null dan meminta nama lain di kotak yang sama.
- Mode pilih: centang beberapa orang, lalu bilah bawah `3 selected · Move to…` berisi tiap divisi dan **No division**. Hanya untuk liga berdivisi. Bila Matchday berjalan sudah punya sesi, bilah mati dengan teks `Matchday N has started. Players can move after you confirm promotion.` Pemindahan yang membuat dua nama sama berdivisi ditolak memakai `placementClash`.
- Menu orang: Rename (tamu), Gender (tamu, atau akun yang kosong), Make/Remove admin, Remove from league. Aksi yang tidak berlaku tidak ditampilkan. Remove meminta konfirmasi, menyebut divisinya, dan bahwa hasil lama tetap ada.
- Baris bernama kembar: `Same name as another player. They can't play in the same session.`
- `ManageDivisions` bagian "2. Players" dihapus, diganti jumlah pemain tiap divisi dan tombol **Place players** yang menutup jendela lalu menggulir ke People.
- Profile: isian Gender (Male, Female) memakai `setPlayerGender` pada `myPlayerId()`.
- `CreateLeagueScreen` memakai `pickGuest` saat nama tamu ditambahkan, bukan diam-diam saat menyimpan.

- [ ] **Step 1: Tes yang gagal** untuk fungsi murni `freeName(name: string, taken: readonly string[]): string` di `people.ts`: "Budi" → "Budi 2"; bila " budi 2" terpakai → "Budi 3".
- [ ] **Step 2:** jalankan → gagal. Implementasikan → lolos.
- [ ] **Step 3: Bangun layarnya** dan sambungkan. Hapus kode lama yang tidak lagi dipakai.
- [ ] **Step 4:** typecheck, tes, dan build lolos.
- [ ] **Step 5: Commit** `feat(liga): layar People`.

### Task 5: Aturan pertandingan

**Files:** create `apps/web/src/match-rules.ts`, `match-rules.test.ts`; modify `db.ts`, `divisions.tsx`.

**Interfaces — Produces:**
```ts
export interface MatchRules {
  format: Format; scoring: ScoringConfig;
  standingsSort: SortBy; tiebreak: RankMode; compensate: boolean;
}
export const DEFAULT_RULES: MatchRules; // americano, point 24, points, unique, true
export function initialSettings(events: DbEvent[]): MatchRules & { courts: number; randomize: boolean };
/** Alasan format tidak bisa dipakai, atau null. */
export function formatProblem(format: Format, players: { gender: Gender | null }[]): string | null;
export function startProblem(input: { players: { playerId: string; name: string; gender: Gender | null }[];
  format: Format; teamsReady: boolean; startMode: "now" | "schedule"; startAt: string }): string | null;
// db.ts: League.matchRules: MatchRules | null; LeaguePatch.matchRules?: MatchRules
```
`League.matchRules` dibaca dari `match_rules`; field yang hilang diisi dari `DEFAULT_RULES`.

- [ ] **Step 1: Tes yang gagal**
  - `initialSettings` mengambil sesi terbaru tanpa `stage`, mengabaikan Matchday yang lebih baru; daftar kosong → bawaan, 1 lapangan;
  - `formatProblem`: kurang dari 4; format tim berjumlah ganjil; Mix kurang dari 2 pria atau 2 wanita; Mix dengan satu gender kosong → `Set everyone's gender first.` (juga menutup tombol Add 1 round yang diam pada Mix); selain itu null;
  - `startProblem`: nama kembar; "schedule" tanpa tanggal → `Pick a start date first.`; pasangan belum lengkap; beres → null.
- [ ] **Step 2:** jalankan → gagal. **Step 3:** implementasikan → lolos.
- [ ] **Step 4: Tambah "Matchday rules" di Manage divisions:** format, skor, dan Ranking rules yang dilipat. Terkunci dengan alasan saat Matchday berjalan sudah punya sesi. Format tim memberi peringatan `Partners always finish level, so promotion ties are common.`
- [ ] **Step 5: Commit** `feat(liga): aturan Matchday diatur sekali di liga`.

### Task 6: Memulai sesi dalam dua langkah

**Files:** create `apps/web/src/new-session.tsx`; modify `App.tsx`.

**Interfaces — Consumes:** `leaguePeople`, `pickGuest`, `filterPeople`, `sameName`, `updateLeaguePlayer` (Task 2, 4), semua dari Task 5. **Produces:** `NewSessionScreen` dengan props yang sama seperti `CreateScreen`.

- [ ] **Step 1: Pindahkan** `CreateScreen`, `PlayerPicker`, dan pembantu yang hanya mereka pakai tanpa mengubah perilaku. Typecheck dan build lolos. Commit `refactor(sesi): layar mulai sesi ke file sendiri`.
- [ ] **Step 2: Langkah 1, "Who's playing?"**
  - Liga memakai `leaguePeople`. Matchday: anggota divisi tercentang. Selain itu kosong. Sesi di luar liga tetap memakai `PlayerPicker`.
  - Filter divisi, **Select all shown**, **Clear**, jumlah terpilih, tambah tamu di tempat (sekaligus masuk roster).
  - Matchday: anggota yang tidak dicentang `Absent, stays in the division`; orang luar yang dicentang `Substitute, can't go up or down`.
  - Baris terpilih bernama kembar ditandai; bila tamu ada tombol **Rename**. **Next** mati selama kurang dari 4 orang atau ada nama kembar, dengan alasannya tertulis.
- [ ] **Step 3: Langkah 2, "Match settings"**
  - Tampil: format, lapangan, skor, pasangan (tim), gender (Mix). Dilipat dengan ringkasan: **Ranking rules** dan **Name, date and details**. **Simulate** tetap ada. Back mempertahankan pilihan.
  - Gender di liga lewat `updateLeaguePlayer`, di luar liga lewat `setPlayerGender`; kegagalan mengembalikan pilihan dan menampilkan alasannya.
  - Matchday: aturan liga hanya tampil, dengan `Set in Manage divisions`. Bila `formatProblem` terisi, format bisa diganti untuk sesi ini saja; skor tetap.
  - Menekan Start pada Matchday memuat ulang liga. Bila aturan atau `currentStage` berubah, sesi tidak dibuat, nilai baru ditampilkan, dan muncul `The league's rules changed. Check them, then start again.`
- [ ] **Step 4:** hapus `defaultSelected` dan sisa lama; typecheck, tes, dan build lolos.
- [ ] **Step 5: Commit** `feat(sesi): pilih siapa yang main, lalu atur pertandingan`.

### Task 7: Uji alur dan dokumentasi

**Files:** modify `docs/architecture.md`.

- [ ] **Step 1: Browser** dengan Postgres dan API lokal sementara, dua login (pemilik dan admin kedua), pada 320, 360, dan 1280 piksel:
  - admin kedua melihat jumlah orang yang sama, mengganti nama tamu pemilik, dan memindahkan 3 orang sekaligus;
  - Matchday dengan satu absen dan satu pengganti sampai konfirmasi: yang absen tetap di divisinya, pengganti tidak ikut naik/turun;
  - liga biasa: mulai dari kosong, pilih 5 orang, dan setelan mengikuti sesi sebelumnya;
  - keenam format bisa dimulai; Mix dengan gender kosong tertahan lalu bisa;
  - Review Focus 1, 3, 4, dan 5;
  - permintaan gagal: pesan tampil dan isian tetap ada.
- [ ] **Step 2:** perbarui `docs/architecture.md` (People, RPC, aturan Matchday).
- [ ] **Step 3:** seluruh tes engine, web, SQL, typecheck, dan build lolos.
- [ ] **Step 4: Commit** `docs: People dan memulai sesi`, lalu satu review akhir.
