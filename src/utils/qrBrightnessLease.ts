export type BrightnessBaseline = { kind: 'activity'; value: number } | { kind: 'inherited' };
type Driver = {
  foreground(): boolean;
  read(): Promise<BrightnessBaseline | null>;
  boost(): Promise<void>;
  restore(baseline: BrightnessBaseline): Promise<void>;
};

// All viewers share one queue. There is never a new baseline read while an old write or restore is pending.
export function createQRBrightnessLease(driver: Driver) {
  type Owner = { failed: boolean; onFailure: () => void };
  const owners = new Set<Owner>();
  let tail = Promise.resolve();
  let baseline: BrightnessBaseline | null = null;
  let restoreNeeded = false;

  const wanted = () => driver.foreground() && [...owners].some((owner) => !owner.failed);

  function failOwners() {
    for (const owner of owners) {
      if (owner.failed) continue;
      owner.failed = true;
      owner.onFailure();
    }
  }

  async function restore() {
    if (!baseline) return true;
    restoreNeeded = true;
    try {
      await driver.restore(baseline);
      baseline = null;
      restoreNeeded = false;
      return true;
    } catch {
      // Keep the original value for retry. Never capture the boosted value as a new baseline.
      return false;
    }
  }

  async function reconcile() {
    if (baseline && (restoreNeeded || !wanted()) && !(await restore())) {
      failOwners();
      return;
    }
    if (!wanted() || baseline) return;

    try {
      const previous = await driver.read();
      if (!wanted()) return;
      if (!previous || (previous.kind === 'activity' &&
          (!Number.isFinite(previous.value) || previous.value < 0 || previous.value > 1))) {
        failOwners();
        return;
      }
      baseline = previous;
      // A rejected setter may still have written. Keep the baseline until restoration succeeds.
      await driver.boost();
      if (!wanted()) await restore();
    } catch {
      failOwners();
      if (baseline) await restore();
    }
  }

  function sync() {
    tail = tail.then(reconcile);
    return tail;
  }

  return {
    acquire(onFailure: () => void) {
      const owner = { failed: false, onFailure };
      owners.add(owner);
      void sync();
      return () => { if (owners.delete(owner)) void sync(); };
    },
    sync,
    idle: () => tail,
  };
}
