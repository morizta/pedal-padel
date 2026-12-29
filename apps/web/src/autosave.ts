/** Simpan-otomatis: gabungkan perubahan beruntun, satu simpanan pada satu waktu. */
export type SaveStatus = "saved" | "saving" | "error";

export interface Autosave<T> {
  push(value: T): void;
  /** Simpan sekarang juga. false = gagal; nilainya tetap ditahan. */
  flush(): Promise<boolean>;
  discard(): void;
  unsaved(): boolean;
}

export function createAutosave<T>(
  save: (value: T) => Promise<void>,
  onStatus: (status: SaveStatus, error?: unknown) => void,
  delay = 600
): Autosave<T> {
  let pending: { value: T } | null = null;
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Berurutan: simpanan lama yang lambat tak boleh menimpa yang lebih baru.
  async function drain(): Promise<boolean> {
    while (pending) {
      const job: { value: T } = pending;
      pending = null;
      try {
        await save(job.value);
      } catch (e) {
        pending ??= job;
        onStatus("error", e);
        return false;
      }
    }
    onStatus("saved");
    return true;
  }

  function flush(): Promise<boolean> {
    clearTimeout(timer);
    if (!running && !pending) return Promise.resolve(true);
    running ??= drain().finally(() => (running = null));
    return running;
  }

  return {
    push(value) {
      pending = { value };
      onStatus("saving");
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
    discard() {
      clearTimeout(timer);
      pending = null;
    },
    unsaved: () => pending !== null || running !== null,
  };
}

/** Simpan dulu sebelum pindah layar. Gagal → `ask`; setuju pergi = perubahannya dibuang. */
export async function saveBeforeLeaving<T>(
  autosave: Autosave<T>,
  ask: () => Promise<boolean>
): Promise<boolean> {
  if (await autosave.flush()) return true;
  if (!(await ask())) return false;
  autosave.discard();
  return true;
}
