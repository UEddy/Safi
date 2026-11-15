// Demo mode window (SPEC.md 16; THREAT-MODEL.md, demo admin exception). Demo people may act on a freeze or an
// alarm only while demo mode is on, and only on one created while it was on. Demo mode ends for good after the
// first real import, so "on now" also means "never ended".
import { getControl, setControl } from './store.js';

export async function demoWindow(db) {
  const mode = await getControl(db, 'demo_mode');
  if (mode?.value !== 'ON') return { on: false, since: null };
  const since = Number((await getControl(db, 'demo_mode_since'))?.value ?? mode.updatedAt);
  return { on: true, since };
}

/** Recorded once, the first time demo mode turns on; reloading demo data never moves it. */
export async function markDemoModeSince(db, now) {
  if (!(await getControl(db, 'demo_mode_since'))) await setControl(db, 'demo_mode_since', String(now), now);
}

/** Was this freeze or alarm created inside the demo window? */
export const insideDemoWindow = (w, createdAt) => w.on && Number.isFinite(Number(createdAt)) && Number(createdAt) >= w.since;
