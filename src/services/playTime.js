import { storage } from "./storage";

/*
 * How long each game was played. Stays on this device: it is not in backups
 * or the sync folder.
 *
 * playtime.json has the total per game, and the numbers per day (local time)
 * of the last 5 weeks:
 *   { version: 1, games: { id: ms }, days: { "2026-12-31": { id: ms } } }
 */
const FILE = "playtime.json";
const TEMPORARY = `.${FILE}.tmp`;
const WRITE_AFTER = 60 * 1000;
const DAYS_KEPT = 35;

const empty = () => ({ version: 1, games: {}, days: {} });

/** The local day `back` days before `time`. Noon, so daylight saving cannot skip one. */
function dayKey(time, back = 0) {
  const date = new Date(time);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - back);
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const byTime = (games) =>
  Object.entries(games)
    .map(([id, ms]) => ({ id, ms }))
    .sort((a, b) => b.ms - a.ms || a.id.localeCompare(b.id));

const sum = (values) => values.reduce((total, ms) => total + ms, 0);

function addTo(target, games) {
  for (const [id, ms] of Object.entries(games || {})) {
    if (Number.isFinite(ms) && ms > 0) target[id] = (target[id] || 0) + ms;
  }
}

/** Adds what a file says to `target`. Fails if it is not such a file. */
function merge(target, file) {
  if (file?.version !== 1 || !file.games || !file.days) throw new Error("not a play time file");
  addTo(target.games, file.games);
  for (const [day, games] of Object.entries(file.days)) addTo((target.days[day] ||= {}), games);
}

// what was added since the start is here even before the file was read
let data = empty();
let loading = null;
let dirty = false;
let timer = null;
let writing = Promise.resolve();

async function read() {
  // the temporary file is all there is if the app was closed while replacing
  for (const file of [FILE, TEMPORARY]) {
    if (!(await storage.exists(file))) continue;
    // failing here is not damage: try again later rather than overwrite it
    const text = await storage.readText(file);
    try {
      const found = empty();
      merge(found, JSON.parse(text));
      merge(data, found);
      return;
    } catch (e) {
      console.warn(`[play time] ${file} is damaged`, e);
    }
  }
}

async function write() {
  await playTime.load();
  if (!dirty) return;
  dirty = false;
  const oldest = dayKey(Date.now(), DAYS_KEPT - 1);
  for (const day of Object.keys(data.days)) if (day < oldest) delete data.days[day];
  try {
    await storage.writeText(TEMPORARY, JSON.stringify(data));
    if (await storage.exists(FILE)) await storage.remove(FILE);
    await storage.rename(TEMPORARY, FILE);
  } catch (e) {
    dirty = true;
    throw e;
  }
}

/** "1 h 20 min" */
export function duration(ms) {
  const minutes = Math.floor(ms / 60000);
  if (!minutes) return ms ? "under 1 min" : "0 min";
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(" ");
}

export const playTime = {
  /** Reads the file once. Needed before asking, not before adding. */
  load() {
    loading ??= read().catch((e) => {
      loading = null;
      throw e;
    });
    return loading;
  },

  /** `ms` of play that ended at `now`. Written within a minute. */
  add(gameId, ms, now = Date.now()) {
    if (!gameId || !Number.isFinite(ms) || ms <= 0) return;
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    const today = Math.min(ms, now - midnight);
    for (const [time, part] of [[now, today], [midnight - 1, ms - today]]) {
      if (part > 0) addTo((data.days[dayKey(time)] ||= {}), { [gameId]: part });
    }
    addTo(data.games, { [gameId]: ms });
    dirty = true;
    timer ??= setTimeout(() => this.flush(), WRITE_AFTER);
  },

  /** Writes what is not written yet. Never fails. */
  flush() {
    clearTimeout(timer);
    timer = null;
    writing = writing.then(write).catch((e) => console.error("[play time] could not write", e));
    return writing;
  },

  /** Milliseconds a game was ever played. */
  of: (gameId) => data.games[gameId] || 0,

  /** Every game ever played, longest first: [{ id, ms }]. */
  games: () => byTime(data.games),

  total: () => sum(Object.values(data.games)),

  /** The last seven days, today last: { total, days: [{ day, ms }], games: [{ id, ms }] }. */
  thisWeek(now = Date.now()) {
    const games = {};
    const days = [6, 5, 4, 3, 2, 1, 0].map((back) => {
      const day = dayKey(now, back);
      addTo(games, data.days[day]);
      return { day, ms: sum(Object.values(data.days[day] || {})) };
    });
    return { total: sum(days.map((d) => d.ms)), days, games: byTime(games) };
  },

  async forget(gameId) {
    await this.load();
    delete data.games[gameId];
    for (const games of Object.values(data.days)) delete games[gameId];
    dirty = true;
    await this.flush();
  },

  async reset() {
    // or reading would bring it back
    await this.load();
    data = empty();
    dirty = true;
    await this.flush();
  },
};

const TICK = 1000;
// longer between two ticks means the device slept or the app was stopped
const LONGEST_GAP = 5000;

/**
 * Measures the time a game really runs. Start it when it does, pause it when it
 * does not, stop it for good on leaving.
 *
 * @param {{ onTime: (ms: number, now: number) => void, now?: () => number }} options
 *   `now` must only go forward, unlike the time of day
 */
export function createPlayClock({ onTime, now = () => performance.now() }) {
  let timer = null;
  let last = 0;
  let stopped = false;

  function tick() {
    const time = now();
    const ms = time - last;
    last = time;
    if (ms > 0 && ms <= LONGEST_GAP) onTime(ms, Date.now());
  }

  function pause() {
    if (timer === null) return;
    clearInterval(timer);
    timer = null;
    tick();
  }

  return {
    start() {
      if (stopped || timer !== null) return;
      last = now();
      timer = setInterval(tick, TICK);
    },
    pause,
    stop() {
      pause();
      stopped = true;
    },
  };
}
