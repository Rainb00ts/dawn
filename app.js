"use strict";

/* ---------- Things you'll probably want to edit ---------- */

// What some of the PALETTE colors mean on the first run. After that it's edited in the app.
const DEFAULT_TYPES = [
  { id: "deadline",  label: "Deadline",  color: "#ff4055" },
  { id: "work",      label: "Work",      color: "#ff851f" },
  { id: "important", label: "Important", color: "#ffd91a" },
  { id: "personal",  label: "Personal",  color: "#2fe36b" },
  { id: "health",    label: "Health",    color: "#3d9dff" },
  { id: "other",     label: "Other",     color: "#ff66c8" },
];
// Used for events that have no color picked.
const NO_TYPE = { id: "", label: "No type", color: "#9aa5a3" };

// The fixed set of event colors. Each one can be given a meaning in the app.
// Events show theirs as a line beside the name.
// `was` holds the shades it had before, and `took` the colors it replaced when there were 12,
// so types saved with any of those are still recognized.
const PALETTE = [
  { name: "Red",    color: "#ff4055", was: "#f2545b", took: "" },
  { name: "Orange", color: "#ff851f", was: "#ff6a1f #ff7d52", took: "#e6ad74 #c99a72" },
  { name: "Yellow", color: "#ffd91a", was: "#ffbd3e #ffb800", took: "" },
  { name: "Green",  color: "#2fe36b", was: "#5fd07f", took: "#d2ff1f #d5ec4d #00d6b0 #2fb5a0" },
  { name: "Blue",   color: "#3d9dff", was: "#58a6ff #6a9dff", took: "#3fe0ff #6fdcea" },
  { name: "Pink",   color: "#ff66c8", was: "#f58fc0", took: "#c08bff #a47dff #ddd3ff #c3bdd9" },
];

// Holidays put on the calendar once, as normal events that repeat every year. After that they're
// edited or deleted in the app. `on` is either [month, day], or the rule for one that moves:
// the nth weekday of a month (0 = Sunday, nth -1 = the last one, plus 1 = the day after), or "easter".
const HOLIDAYS = [
  { title: "New Year's Day",    on: [1, 1] },
  { title: "MLK Day",           on: { month: 1, nth: 3, weekday: 1 }, note: "Martin Luther King Jr. Day" },
  { title: "Valentine's Day",   on: [2, 14] },
  { title: "Presidents' Day",   on: { month: 2, nth: 3, weekday: 1 } },
  { title: "St. Patrick's Day", on: [3, 17] },
  { title: "April Fools' Day",  on: [4, 1] },
  { title: "Easter",            on: "easter" },
  { title: "Cinco de Mayo",     on: [5, 5] },
  { title: "Mother's Day",      on: { month: 5, nth: 2, weekday: 0 } },
  { title: "Memorial Day",      on: { month: 5, nth: -1, weekday: 1 } },
  { title: "Juneteenth",        on: [6, 19] },
  { title: "Father's Day",      on: { month: 6, nth: 3, weekday: 0 } },
  { title: "4th of July",       on: [7, 4], note: "Independence Day" },
  { title: "Labor Day",         on: { month: 9, nth: 1, weekday: 1 } },
  { title: "Columbus Day",      on: { month: 10, nth: 2, weekday: 1 }, note: "Also Indigenous Peoples' Day" },
  { title: "Halloween",         on: [10, 31] },
  { title: "Veterans Day",      on: [11, 11] },
  { title: "Thanksgiving",      on: { month: 11, nth: 4, weekday: 4 } },
  { title: "Black Friday",      on: { month: 11, nth: 4, weekday: 4, plus: 1 } },
  { title: "Christmas Eve",     on: [12, 24] },
  { title: "Christmas Day",     on: [12, 25] },
  { title: "New Year's Eve",    on: [12, 31] },
];

// Colors themselves live at the top of styles.css
const THEMES = { navy: "Navy and orange", neon: "Neon" };

/* ---------- Helpers ---------- */

const $ = (id) => document.getElementById(id);
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const pad = (n) => String(n).padStart(2, "0");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Dates are stored as "YYYY-MM-DD" in local time, times as minutes after midnight.
const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const shiftKey = (k, days) => { const d = fromKey(k); d.setDate(d.getDate() + days); return toKey(d); };
const longDate = (k) => { const d = fromKey(k); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${d.getFullYear()}`; };
// An event that runs past midnight has an `end` above DAY: 10 PM to 6 AM is 1320 to 1800.
// It belongs to the day it starts on. The month grid shows it only there; the Scheduled
// panel also shows the rest of it on the next day, with a meter for the time left.
const DAY = 24 * 60;
const fmt = (min) => `${Math.floor(min / 60) % 12 || 12}:${pad(min % 60)} ${min % DAY < DAY / 2 ? "AM" : "PM"}`;
const endsNextDay = (ev) => ev.end > DAY;
// An all-day event has allDay: true and runs from 0 to DAY.
const timeLabel = (ev) => ev.allDay ? "All day" : fmt(ev.start);

// Accepts 9, 930, 9:30, 9:30pm, 9p (and 21:30).
// Without am/pm: an end time is the next one after the start (`after`), and a
// start time falls in the daytime, 7 AM to 6:59 PM.
function parseTime(text, after = null) {
  const m = text.trim().match(/^(\d{1,2})(?::?(\d{2}))?\s*(?:([ap])m?)?$/i);
  if (!m) return null;
  const h = +m[1], min = +(m[2] || 0);
  if (h > 23 || min > 59 || (m[3] && (h < 1 || h > 12))) return null;
  if (h < 1 || h > 12) return h * 60 + min;
  const am = (h % 12) * 60 + min, pm = am + 720;
  if (m[3]) return m[3].toLowerCase() === "p" ? pm : am;
  if (after !== null) return [am, pm, am + DAY].find((t) => t > after) % DAY;
  return am >= 7 * 60 ? am : pm;
}
function duration(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  if (!m) return h === 1 ? "1 hour" : `${h} hours`;
  return `${h} h ${m} min`;
}

// Tiny element builder. Text always goes in as text, never as HTML.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k === "color") node.style.setProperty("--c", v);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...kids.filter((k) => k !== null && k !== undefined));
  return node;
}
function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

/* ---------- State ---------- */

const STORE = "calendar-app.v1";
const FIRST_YEAR = 2026, FIRST_DAY = `${FIRST_YEAR}-01-01`;   // the calendar starts here
let todayKey = toKey(new Date());
let selected = null;   // the highlighted day, or null for none
const shownDay = () => selected || todayKey;   // the Scheduled panel falls back to today
let viewYear = new Date().getFullYear();
let viewMonth = new Date().getMonth();
let placing = null;    // { event, from, made } while an event is being copied; made maps a day to its copy's id
let cleared = [];      // events removed by the one-time clear in load(), kept only so it can be undone
let sync = null;       // which account this device is on, if any (see account.js)
let onSaved = () => {};   // account.js uses this to send changes
let firstVisit = false;   // nothing was saved here yet
let data = load();

// Returns one type per palette color, keeping ids and labels so events stay linked, plus the events.
// Types in use pick their color first, then ones you named, then the untouched starting ones.
// When two want the same color, the second gets the closest one still free. Only if all are taken
// does it join another type: its events move there, and its name is added to that type's name.
function fitToPalette(types, events) {
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const distance = (a, b) => rgb(a).reduce((sum, v, i) => sum + (v - rgb(b)[i]) ** 2, 0);
  const nearest = (slots, t) => [...slots].sort((a, b) => distance(a.color, t.color) - distance(b.color, t.color))[0];
  const own = (p, t) => p.color === t.color || p.was.includes(t.color);
  const took = (p, t) => p.took.includes(t.color);

  const used = new Set(events.map((e) => e.type));
  const isDefault = (t) => DEFAULT_TYPES.some((d) => d.id === t.id && d.label === t.label);
  const inUse = types.filter((t) => used.has(t.id));
  const named = types.filter((t) => !used.has(t.id) && t.label && !isDefault(t));
  const untouched = types.filter((t) => !used.has(t.id) && t.label && isDefault(t));

  const claimed = new Map(), moved = new Map();
  for (const group of [inUse, named, untouched]) {
    for (const match of [own, took, null]) {
      for (const t of group) {
        if ([...claimed.values()].some((c) => c.id === t.id) || moved.has(t.id)) continue;
        const free = PALETTE.filter((p) => !claimed.has(p));
        const slot = match ? free.find((p) => match(p, t)) : nearest(free, t);
        if (slot) claimed.set(slot, { ...t });
        else if (!match && group !== untouched) {
          const host = claimed.get(PALETTE.find((p) => own(p, t) || took(p, t)) || nearest(PALETTE, t));
          moved.set(t.id, host.id);
          if (t.label) host.label = host.label ? `${host.label}, ${t.label}` : t.label;
        }
      }
    }
  }
  const taken = [...claimed.values()].map((t) => t.id);
  const freshId = (p) => taken.includes(p.name.toLowerCase()) ? uid() : p.name.toLowerCase();
  return {
    types: PALETTE.map((p) => {
      const t = claimed.get(p) || { id: freshId(p), label: "" };
      return { id: t.id, label: t.label, name: p.name, color: p.color };
    }),
    events: events.map((e) => moved.has(e.type) ? { ...e, type: moved.get(e.type) } : e),
  };
}

// Every task belongs to a project. Ones without (from before there were projects) go into "General".
function fitProjects(projects, tasks) {
  const known = new Set(projects.map((p) => p.id));
  if (tasks.every((t) => known.has(t.project))) return { projects, tasks };
  return {
    projects: known.has("general") ? projects : [...projects, { id: "general", name: "General" }],
    tasks: tasks.map((t) => known.has(t.project) ? t : { ...t, project: "general" }),
  };
}

// Work weeks used to start on Sunday. What was saved for one moves to the Monday in it.
function fitWork(work) {
  const monday = (key) => fromKey(key).getDay() ? key : shiftKey(key, 1);
  return {
    ...work,
    rates: work.rates.map((r) => ({ ...r, from: monday(r.from) })),
    weeks: Object.fromEntries(Object.entries(work.weeks).map(([key, minutes]) => [monday(key), minutes])),
  };
}

function load() {
  const { types } = fitToPalette(DEFAULT_TYPES, []);
  try {
    const raw = localStorage.getItem(STORE);
    firstVisit = raw === null;
    const saved = JSON.parse(raw);
    if (saved && Array.isArray(saved.events)) {
      // Data from before the sample events were dropped: empty the schedule once.
      if (!saved.cleanStart) cleared = saved.events;
      // Going from 12 colors to 6: keep a copy of everything as it was
      if (saved.types?.length > PALETTE.length && !localStorage.getItem(`${STORE}.12-colors`)) {
        try { localStorage.setItem(`${STORE}.12-colors`, raw); } catch { /* no room for a copy */ }
      }
      const fitted = fit(saved);
      sync = saved.sync || null;
      return fitted;
    }
  } catch { /* nothing usable saved, start fresh */ }
  return { cleanStart: true, events: [], types, projects: [], tasks: [], habits: [], habitDays: [], debts: [], cash: null, spent: {}, work: { rates: [], days: {}, weeks: {} }, settings: { name: "", theme: "navy", navySeen: true } };
}

// Brings a saved calendar, from this device or an account, up to how the app keeps things now
function fit(saved) {
  // "biweekly" was briefly its own kind of repeat, and events could once pick their text color (ink)
  const events = (saved.cleanStart ? saved.events : [])
    .map(({ ink, ...e }) => e.repeat === "biweekly" ? { ...e, repeat: "weekly", every: 2 } : e);
  return {
    cleanStart: true,
    ...(Array.isArray(saved.types) ? fitToPalette(saved.types, events) : { types: fitToPalette(DEFAULT_TYPES, []).types, events }),
    ...fitProjects(saved.projects || [], saved.tasks || []),
    habits: saved.habits || [],
    habitDays: saved.habitDays || [],
    debts: saved.debts || [],   // not shown any more, kept in case the debt list comes back
    cash: saved.cash || null,
    spent: saved.spent || {},   // by month; not shown or added to any more, kept like the debts
    work: fitWork({ rates: [], days: {}, weeks: {}, ...saved.work }),
    // Navy is the new look: switch to it once, then leave the choice alone
    settings: {
      name: "", ...saved.settings, eventText: undefined, whiteSeen: undefined, neonSeen: undefined,   // the last three are no longer used
      ...(saved.settings?.navySeen ? {} : { theme: "navy", navySeen: true }),
    },
  };
}

function store() {
  try { localStorage.setItem(STORE, JSON.stringify(sync ? { ...data, sync } : data)); }
  catch { toast("Couldn't save. This browser is blocking storage."); }
}
function save() {
  store();
  onSaved();
}

const typeOf = (ev) => data.types.find((t) => t.id === ev.type) || NO_TYPE;
const eventsOn = (key) => data.events.filter((e) => occursOn(e, key)).sort((a, b) => !!b.allDay - !!a.allDay || a.start - b.start || a.end - b.end);

// Tasks due on a day, the ones already checked off last
const tasksOn = (key) => data.tasks.filter((t) => t.due === key);
const openTasksOn = (key) => tasksOn(key).filter((t) => !t.done);
// "2 events and 1 task", or "" for none
function countLabel(key) {
  const count = (n, word) => n ? `${n} ${word}${n === 1 ? "" : "s"}` : "";
  return [count(eventsOn(key).length, "event"), count(openTasksOn(key).length, "task")].filter(Boolean).join(" and ");
}

/* ---------- Repeats ----------
   A repeating event is stored once:
   date   first day       repeat  "daily" | "weekly" | "monthly" | "yearly" ("" or missing = doesn't repeat)
   every  2 = every other day, week, month or year (missing = 1)
   days   for weekly, the weekdays it falls on: 0 = Sunday ... 6 (missing = same as date)
   until  last day, or "" for forever
   moves  for yearly, the rule of a holiday that isn't on a fixed date (see HOLIDAYS)
   count  how many times in total, or 0. `until` then holds the last of them, worked out when saving.
   skip   days removed from or edited apart from the series
   A day edited apart is its own event, with `series` holding the id of the repeat it came from. */

const REPEATS = { "": "Does not repeat", daily: "Every day", weekly: "Every week", monthly: "Every month" };
const UNITS = { daily: "day", weekly: "week", monthly: "month", yearly: "year" };
const weekday = (key) => fromKey(key).getDay();
const repeatDays = (ev) => ev.days && ev.days.length ? ev.days : [weekday(ev.date)];

// The day a moving holiday falls on in a year
function ruleDate(rule, year) {
  if (rule === "easter") {
    // The standard calculation for the Gregorian calendar
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - c % 4) % 7;
    const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    return toKey(new Date(year, Math.floor(n / 31) - 1, n % 31 + 1));
  }
  const { month, nth, weekday: day, plus = 0 } = rule;
  const edge = new Date(year, nth < 0 ? month : month - 1, nth < 0 ? 0 : 1);   // last or first day of the month
  const date = nth < 0 ? edge.getDate() - (edge.getDay() - day + 7) % 7 : 1 + (day - edge.getDay() + 7) % 7 + (nth - 1) * 7;
  return toKey(new Date(year, month - 1, date + plus));
}
// The rule only counts while the event still starts on a day that fits it, so giving a
// holiday another date turns it into a plain yearly event.
const movingRule = (ev) => ev.repeat === "yearly" && ev.moves && ruleDate(ev.moves, fromKey(ev.date).getFullYear()) === ev.date ? ev.moves : null;
function ruleLabel(rule) {
  if (rule === "easter") return "on Easter Sunday";
  return `on the ${rule.plus ? "day after the " : ""}${rule.nth < 0 ? "last" : ["1st", "2nd", "3rd", "4th"][rule.nth - 1]} ${DAYS[rule.weekday]} of ${MONTHS[rule.month - 1]}`;
}

// "Every 2 weeks on Friday, 13 times", "Every week on Sun–Thu, until 7 January, 2027"
function repeatLabel(ev) {
  const every = ev.every || 1;
  let text = every > 1 ? `Every ${every} ${UNITS[ev.repeat]}s` : `Every ${UNITS[ev.repeat]}`;
  if (ev.repeat === "weekly") {
    const days = repeatDays(ev), short = days.map((d) => DAYS[d].slice(0, 3));
    const inARow = days.length > 2 && days.at(-1) - days[0] === days.length - 1;
    text += ` on ${days.length === 1 ? DAYS[days[0]] : inARow ? `${short[0]}–${short.at(-1)}` : short.join(", ")}`;
  }
  if (movingRule(ev)) text += ` ${ruleLabel(ev.moves)}`;
  if (ev.count) return `${text}, ${ev.count} ${ev.count === 1 ? "time" : "times"}`;
  return ev.until ? `${text}, until ${longDate(ev.until)}` : text;
}
// True when the Repeat menu's plain choices, with or without an end date, can't describe it
const isCustom = (ev) => !!ev.repeat && (!REPEATS[ev.repeat] || ev.every > 1 || !!ev.count
  || (ev.repeat === "weekly" && repeatDays(ev).join() !== String(weekday(ev.date))));

const monthLength = (year, month) => new Date(year, month + 1, 0).getDate();

function occursOn(ev, key) {
  if (!ev.repeat) return ev.date === key;
  if (key < ev.date || (ev.until && key > ev.until) || (ev.skip || []).includes(key)) return false;
  const first = fromKey(ev.date), day = fromKey(key), every = ev.every || 1;
  const daysApart = Math.round((day - first) / 864e5);
  if (ev.repeat === "daily") return daysApart % every === 0;
  if (ev.repeat === "weekly") {
    // Counted in calendar weeks, Sunday to Saturday
    const weeksApart = (daysApart + first.getDay() - day.getDay()) / 7;
    return weeksApart % every === 0 && repeatDays(ev).includes(day.getDay());
  }
  if (movingRule(ev)) return (day.getFullYear() - first.getFullYear()) % every === 0 && ruleDate(ev.moves, day.getFullYear()) === key;
  const monthsApart = (day.getFullYear() - first.getFullYear()) * 12 + day.getMonth() - first.getMonth();
  if (monthsApart % (ev.repeat === "yearly" ? every * 12 : every)) return false;
  // Short months use their last day, so the 31st becomes the 30th, 28th...
  return day.getDate() === Math.min(first.getDate(), monthLength(day.getFullYear(), day.getMonth()));
}

// The day of repeat number n, where 0 is the first. Ignores `until` and `skip`.
const LAST_KEY = "9999-12-31";
function nthDate(ev, n) {
  const first = fromKey(ev.date), every = ev.every || 1;
  if (ev.repeat === "daily") return shiftKey(ev.date, n * every);
  if (ev.repeat === "weekly") {
    const days = repeatDays(ev);
    const i = days.filter((d) => d < first.getDay()).length + n;
    return shiftKey(ev.date, Math.floor(i / days.length) * every * 7 + days[i % days.length] - first.getDay());
  }
  const month = new Date(first.getFullYear(), first.getMonth() + n * every * (ev.repeat === "yearly" ? 12 : 1), 1);
  if (month.getFullYear() > 9999) return LAST_KEY;
  if (movingRule(ev)) return ruleDate(ev.moves, first.getFullYear() + n * every);
  month.setDate(Math.min(first.getDate(), monthLength(month.getFullYear(), month.getMonth())));
  return toKey(month);
}

// A repeating event and the days edited apart from it. Anything else is only connected to itself.
// Days split off before `series` existed are recognized by their name and the gap they left.
function connectedTo(ev) {
  const fills = (x, root) => !x.repeat && (x.series ? x.series === root.id
    : x.title.toLowerCase() === root.title.toLowerCase() && (root.skip || []).includes(x.date));
  const root = ev.repeat ? ev : data.events.find((x) => x.repeat && fills(ev, x));
  return root ? [root, ...data.events.filter((x) => fills(x, root))] : [ev];
}

// The day search should jump to: the next one from today, otherwise the most recent.
function nearestDate(ev) {
  if (!ev.repeat) return ev.date;
  const skipped = (key) => (ev.skip || []).includes(key);
  let hi = 1;
  while (nthDate(ev, hi) < todayKey) hi *= 2;
  let next = 0;   // ends up as the first repeat from today on
  while (next < hi) {
    const mid = (next + hi) >> 1;
    if (nthDate(ev, mid) < todayKey) next = mid + 1; else hi = mid;
  }
  for (let n = next; ; n++) {
    const key = nthDate(ev, n);
    if (key >= LAST_KEY || (ev.until && key > ev.until)) break;
    if (!skipped(key)) return key;
  }
  for (let n = next - 1; n >= 0; n--) {
    const key = nthDate(ev, n);
    if (!skipped(key) && !(ev.until && key > ev.until)) return key;
  }
  return null;
}

/* ---------- Rendering ---------- */

function render() {
  settleCash();
  renderHeader();
  renderMonth();
  renderDay();
  renderSoon();
  renderFinance();
}

function renderHeader() {
  const h = new Date().getHours();
  const part = h >= 4 && h < 12 ? "Morning" : h >= 12 && h < 17 ? "Afternoon" : "Evening";
  const name = data.settings.name.trim();
  $("greeting").textContent = name ? `${part}, ${name}!` : `${part}!`;
  const counts = countLabel(todayKey);
  const running = carriedInto(todayKey).filter((ev) => minutesLeft(ev.end, todayKey) > 0).pop();
  const ending = running ? `${running.title} ends at ${fmt(running.end)}.` : "";
  const agenda = counts ? `${counts} on your agenda today.` : ending ? "" : "Nothing on your agenda today.";
  $("agenda-line").textContent = [agenda, ending].filter(Boolean).join(" ");
}

// The Today badge shows a sun from 6 AM to 6 PM and a moon at night.
const SUNRISE = 6, SUNSET = 18;
function skyIcon() {
  const h = new Date().getHours();
  return h >= SUNRISE && h < SUNSET ? "sun" : "moon";
}

function renderMonth() {
  $("month-btn").firstElementChild.textContent = MONTHS[viewMonth];
  $("year-btn").firstElementChild.textContent = viewYear;

  const lead = new Date(viewYear, viewMonth, 1).getDay();
  // Only the weeks the month needs: five, or six for some. The boxes stretch to fill the space.
  const total = Math.max(5, Math.ceil((lead + monthLength(viewYear, viewMonth)) / 7)) * 7;

  const cells = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(viewYear, viewMonth, 1 - lead + i);
    const key = toKey(d);
    const counts = countLabel(key);
    cells.push(el("div", { class: "cell" + (d.getMonth() === viewMonth ? "" : " outside") + (key < FIRST_DAY ? " before" : ""), "data-date": key },
      el("button", {
        class: "cell-hit",
        "aria-label": `${DAYS[d.getDay()]}, ${longDate(key)}${key === todayKey ? ", today" : ""}${counts ? `, ${counts}` : ""}`,
      }),
      el("span", { class: "cell-num", "aria-hidden": "true" }, String(d.getDate()),
        key === todayKey ? el("span", { class: "today-tag" }, icon(skyIcon()), "Today") : null),
      el("div", { class: "chips" }),
      el("button", { class: "cell-add", tabindex: "-1", title: "Add event", "aria-label": `Add event on ${longDate(key)}` }, icon("plus")),
    ));
  }
  $("grid").replaceChildren(...cells);
  $("month-prev").disabled = viewYear === FIRST_YEAR && viewMonth === 0;
  markCells();
  fillChips();
  if (placing) placeToast();
}

// Show as many events as the cell has room for, then "+N more". Tasks due that day come after the events.
function fillChips() {
  const cells = [...$("grid").children];
  if (!cells.length) return;
  const narrow = matchMedia("(max-width: 720px)").matches;
  const room = narrow ? 3 : Math.max(1, Math.floor((cells[0].clientHeight - 42) / 23));
  for (const cell of cells) {
    const events = eventsOn(cell.dataset.date);
    const list = [...events, ...openTasksOn(cell.dataset.date)];
    const shown = list.length > room && !narrow ? list.slice(0, room - 1) : list.slice(0, room);
    const chips = shown.map((ev, i) => i >= events.length
      ? el("button", { class: "chip to-do", title: `Task: ${ev.title}`, "aria-label": `Task: ${ev.title}` }, el("i"), el("span", {}, ev.title))
      : el("button", {
        class: "chip", color: typeOf(ev).color, "data-event": ev.id,
        title: `${timeLabel(ev)} ${ev.title}`, "aria-label": `${ev.title}, ${timeLabel(ev)}`,
      }, el("i"), el("span", {}, ev.title)));
    if (!narrow && list.length > shown.length) {
      const extra = list.length - shown.length;
      chips.push(el("button", { class: "chip more" }, shown.length ? `+${extra} more` : `${extra} ${extra > events.length ? "items" : "events"}`));
    }
    cell.querySelector(".chips").replaceChildren(...chips);
    // No free space between the Today badge and the events, where the + button goes in narrow boxes
    cell.classList.toggle("full", cell.clientHeight - 7 - chips.length * 23 < 62);
  }
}

function markCells() {
  const cells = [...$("grid").children];
  const focusable = cells.find((c) => c.dataset.date === selected) || cells.find((c) => !c.classList.contains("outside"));
  for (const c of cells) {
    const isSelected = c.dataset.date === selected;
    c.classList.toggle("selected", isSelected);
    c.classList.toggle("today", c.dataset.date === todayKey);
    c.classList.toggle("placed", !!placing && placing.made.has(c.dataset.date));
    const hit = c.querySelector(".cell-hit");
    hit.tabIndex = c === focusable ? 0 : -1;
    hit.setAttribute("aria-pressed", isSelected);
  }
}

/* The part of an overnight event that falls on the day after it starts */
const carriedInto = (key) => eventsOn(shiftKey(key, -1)).filter(endsNextDay).sort((a, b) => a.end - b.end);
// Minutes of it left on day `key`: all of them before that day comes, counting down during it, none after.
function minutesLeft(end, key) {
  const now = new Date();
  const passed = key > todayKey ? 0 : key < todayKey ? DAY : now.getHours() * 60 + now.getMinutes();
  return Math.max(0, end - DAY - passed);
}
function carriedCard(ev) {
  const from = shiftKey(shownDay(), -1);
  return el("article", { class: "card carried", color: typeOf(ev).color, "data-end": ev.end, "data-length": ev.end - ev.start },
    el("div", { class: "bar" }, el("i")),
    el("button", { class: "card-title", onclick: (e) => openEditor(ev, e.currentTarget.closest(".card"), from) }, ev.title),
    ev.note ? el("p", { class: "card-note" }, ev.note) : null,
    el("div", { class: "card-time" }, icon("clock"), `${fmt(DAY)} – ${fmt(ev.end)}`, el("small")),
    el("div", { class: "card-repeat" }, icon("moon"), `Started ${fmt(ev.start)} the day before`),
  );
}
function updateMeters() {
  for (const card of $("day-list").querySelectorAll(".carried")) {
    const left = minutesLeft(+card.dataset.end, shownDay());
    card.querySelector(".bar i").style.width = `${left / card.dataset.length * 100}%`;
    card.querySelector(".card-time small").textContent = left ? `${duration(left)} left` : "Finished";
  }
}

function renderDay() {
  $("day-prev").disabled = shownDay() <= FIRST_DAY;
  $("day-label").textContent = longDate(shownDay());
  const list = eventsOn(shownDay());
  const carried = carriedInto(shownDay());
  const tasks = tasksOn(shownDay());
  if (!list.length && !carried.length && !tasks.length) {
    $("day-list").replaceChildren(el("p", { class: "day-empty" }, "Nothing scheduled."));
    return;
  }
  const nodes = [];
  let heading = "";
  const add = (label, card) => {
    if (label !== heading) nodes.push(el("div", { class: "hour" }, label));
    heading = label;
    nodes.push(card);
  };
  // All-day events, tasks, the rest of last night's, then the day in order
  for (const ev of list.filter((x) => x.allDay)) add("All day", eventCard(ev));
  for (const t of tasks) add("Tasks", dayTask(t));
  for (const ev of carried) add(fmt(0), carriedCard(ev));
  for (const ev of list.filter((x) => !x.allDay)) add(fmt(ev.start), eventCard(ev));
  $("day-list").replaceChildren(...nodes);
  updateMeters();
  $("day-list").scrollTop = 0;
}

// A task in the Scheduled panel: the circle checks it off, the name opens it on the Projects page
function dayTask(t) {
  return el("div", { class: t.done ? "task done" : "task", "data-day-task": t.id },
    el("button", { class: "task-check", role: "checkbox", "aria-checked": String(!!t.done), "aria-label": t.title, onclick: () => {
      checkTask(t);
      $("day-list").querySelector(`[data-day-task="${t.id}"] .task-check`)?.focus({ preventScroll: true });
    } }, icon("check")),
    el("button", { class: "task-title", title: "Open in Projects", onclick: () => openTask(t) }, t.title),
    !t.done && t.due < todayKey ? el("small", { class: "late" }, "Overdue")
      : el("small", {}, data.projects.find((p) => p.id === t.project).name));
}

function openTask(t) {
  editingTask = t.id;
  showView("todo");
  $("view-todo").querySelector(".editing input").focus();
}

function eventCard(ev) {
  return el("article", { class: "card", color: typeOf(ev).color },
    el("div", { class: "bar" }),
    el("button", { class: "card-title", onclick: (e) => openEditor(ev, e.currentTarget.closest(".card"), shownDay()) }, ev.title),
    ev.note ? el("p", { class: "card-note" }, ev.note) : null,
    ev.allDay ? null : el("div", { class: "card-time" }, icon("clock"), `${fmt(ev.start)} – ${fmt(ev.end)}`, el("small", {}, duration(ev.end - ev.start))),
    endsNextDay(ev) ? el("div", { class: "card-repeat" }, icon("moon"), "Ends the next day") : null,
    ev.repeat ? el("div", { class: "card-repeat" }, icon("repeat"), el("span", {}, repeatLabel(ev))) : null,
    ev.link ? el("a", { class: "card-link", href: ev.link, target: "_blank", rel: "noopener noreferrer" },
      icon("link"), el("span", {}, linkLabel(ev.link))) : null,
  );
}

function linkLabel(url) {
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (host === "meet.google.com") return "Meet link";
  if (host.endsWith("zoom.us")) return "Zoom link";
  return host;
}

/* ---------- Navigation ---------- */

function selectDay(key, { follow = false } = {}) {
  if (key < FIRST_DAY) return;
  selected = key;
  const d = fromKey(key);
  const visible = $("grid").querySelector(`[data-date="${key}"]`);
  if (!visible || (follow && (d.getMonth() !== viewMonth || d.getFullYear() !== viewYear))) {
    viewYear = d.getFullYear();
    viewMonth = d.getMonth();
    renderMonth();
  } else {
    markCells();
  }
  renderDay();
}

function goMonth(step) {
  const d = new Date(viewYear, viewMonth + step, 1);
  viewYear = d.getFullYear();
  viewMonth = d.getMonth();
  renderMonth();
}

$("month-prev").onclick = () => goMonth(-1);
$("month-next").onclick = () => goMonth(1);
$("day-prev").onclick = () => selectDay(shiftKey(shownDay(), -1), { follow: true });
$("day-next").onclick = () => selectDay(shiftKey(shownDay(), 1), { follow: true });
$("day-today").onclick = () => selectDay(todayKey, { follow: true });

$("grid").addEventListener("click", (e) => {
  const cell = e.target.closest(".cell");
  if (!cell) return;
  const key = cell.dataset.date;
  if (placing) {
    if (e.detail < 2) togglePlaced(key);   // the second half of a double click would undo the first
    return;
  }
  selectDay(key);
  const chip = e.target.closest("[data-event]");
  if (chip) openEditor(data.events.find((ev) => ev.id === chip.dataset.event), cell, key);
  else if (e.target.closest(".cell-add")) openEditor(blankEvent(key), cell);
});
$("grid").addEventListener("dblclick", (e) => {
  const cell = e.target.closest(".cell");
  if (cell && !placing && e.target.closest(".cell-hit")) openEditor(blankEvent(cell.dataset.date), cell);
});
$("grid").addEventListener("keydown", (e) => {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
  const hit = e.target.closest(".cell-hit");
  if (!step || !hit) return;
  e.preventDefault();
  selectDay(shiftKey(hit.parentElement.dataset.date, step), { follow: true });
  $("grid").querySelector(".selected .cell-hit").focus();
});
// Clicking any empty spot unselects the day. Buttons, fields and event cards don't count,
// and neither does a click that's only closing a menu or the event editor.
let closingSomething = false;
document.addEventListener("pointerdown", () => {
  closingSomething = arranging || !!placing || editor.open || !!document.querySelector(":popover-open") || !$("search-results").hidden;
}, true);
document.addEventListener("click", (e) => {
  if (!selected || closingSomething) return;
  if (e.target.closest(".cell, .card, .task, button, input, a, dialog, [popover], .search, .toast")) return;
  selected = null;
  markCells();
  renderDay();
});
new ResizeObserver(fillChips).observe($("grid"));

const BLANK_VIEWS = { mail: ["Mail", "mail"] };
function showView(name) {
  const blank = BLANK_VIEWS[name];
  $("view-calendar").hidden = name !== "calendar";
  $("view-dashboard").hidden = name !== "dashboard";
  if (name === "dashboard") renderSoon();
  $("view-todo").hidden = name !== "todo";
  if (name === "todo") renderTodo();
  $("view-habits").hidden = name !== "habits";
  if (name === "habits") { habitsAgo = 0; renderHabits(); }
  $("view-finance").hidden = name !== "finance";
  if (name === "finance") { cashChange = 0; workTab = workWhole = null; renderFinance(); }
  $("view-blank").hidden = !blank;
  if (blank) {
    $("blank-title").textContent = blank[0];
    $("blank-icon").firstElementChild.setAttribute("href", `#i-${blank[1]}`);
  }
  for (const b of document.querySelectorAll("[data-view]")) {
    if (b.dataset.view === name) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
}
for (const b of document.querySelectorAll("[data-view]")) b.onclick = () => showView(b.dataset.view);

/* ---------- Rearranging the left menu ----------
   Hold a button until they all shake, then drag. Alt + arrow keys also move the focused button. */

const railMain = $("rail-main");
const HOLD_MS = 450;
let arranging = false;
let drag = null;       // { btn, grab, moved } while a button is being dragged
let holdTimer = 0;

const railKey = (btn) => btn.dataset.view || btn.id;
const railAcross = () => getComputedStyle(railMain).flexDirection === "row";   // phone layout

function applyRailOrder() {
  const order = (data.settings.railOrder || []).map((key) => key === "notes" ? "habits" : key);   // Habits took the spot of Notes
  // A button that's newer than the saved order goes right below the one it follows in the page
  if (order.length) for (const btn of railMain.children) {
    if (!order.includes(railKey(btn))) order.splice(btn.previousElementSibling ? order.indexOf(railKey(btn.previousElementSibling)) + 1 : 0, 0, railKey(btn));
  }
  const rank = (btn) => { const i = order.indexOf(railKey(btn)); return i < 0 ? order.length : i; };
  railMain.append(...[...railMain.children].sort((a, b) => rank(a) - rank(b)));
}
function saveRailOrder() {
  data.settings.railOrder = [...railMain.children].map(railKey);
  save();
}

function startArranging() {
  arranging = true;
  railMain.classList.add("arranging");
  toast("Drag the buttons to reorder them.", "Done", stopArranging, 0);
}
function stopArranging() {
  if (!arranging) return;
  endDrag();
  arranging = false;
  railMain.classList.remove("arranging");
  $("toast").hidden = true;
}

// Middle of a button's slot along the menu, ignoring any drag offset.
function slotCenter(btn) {
  const rail = btn.offsetParent, box = rail.getBoundingClientRect();
  return railAcross()
    ? box.left + rail.clientLeft + btn.offsetLeft + btn.offsetWidth / 2
    : box.top + rail.clientTop + btn.offsetTop + btn.offsetHeight / 2;
}
const along = (e) => (railAcross() ? e.clientX : e.clientY);
const shift = (px) => (railAcross() ? `${px}px 0` : `0 ${px}px`);

// Swaps `btn` with a neighbour. The neighbour is the one moved in the page, so a drag or focus on `btn` survives.
function swapWith(btn, neighbour) {
  const before = slotCenter(neighbour);
  if (neighbour === btn.nextElementSibling) btn.before(neighbour); else btn.after(neighbour);
  neighbour.animate({ translate: [shift(before - slotCenter(neighbour)), "0 0"] }, { duration: 160, easing: "ease-out" });
}

function beginDrag(btn, at) {
  drag = { btn, grab: at - slotCenter(btn), moved: false };
  btn.classList.add("dragging");
}
function moveDrag(at) {
  const { btn, grab } = drag;
  const want = clamp(at - grab, slotCenter(railMain.firstElementChild), slotCenter(railMain.lastElementChild));
  // Trade places once it's more than halfway to the next slot.
  const halfway = (other) => (slotCenter(btn) + slotCenter(other)) / 2;
  for (let n; (n = btn.nextElementSibling) && want > halfway(n);) { swapWith(btn, n); drag.moved = true; }
  for (let p; (p = btn.previousElementSibling) && want < halfway(p);) { swapWith(btn, p); drag.moved = true; }
  btn.style.translate = shift(want - slotCenter(btn));
}
function endDrag() {
  if (!drag) return;
  const { btn, moved } = drag;
  drag = null;
  btn.classList.remove("dragging");
  btn.animate({ translate: [btn.style.translate || "0 0", "0 0"] }, { duration: 160, easing: "ease-out" });
  btn.style.translate = "";
  if (moved) saveRailOrder();
}

let press = null;      // where a hold started
railMain.addEventListener("pointerdown", (e) => {
  const btn = e.target.closest(".rail-btn");
  if (!btn || e.button !== 0 || !e.isPrimary) return;
  if (arranging) { beginDrag(btn, along(e)); return; }
  press = { x: e.clientX, y: e.clientY };
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => { startArranging(); beginDrag(btn, along({ clientX: press.x, clientY: press.y })); }, HOLD_MS);
});
addEventListener("pointermove", (e) => {
  if (drag) moveDrag(along(e));
  else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) { clearTimeout(holdTimer); press = null; }
});
for (const type of ["pointerup", "pointercancel"]) {
  addEventListener(type, () => { clearTimeout(holdTimer); press = null; endDrag(); });
}
// While shaking, buttons are for dragging only, so they don't open anything.
railMain.addEventListener("click", (e) => { if (arranging) { e.preventDefault(); e.stopPropagation(); } }, true);
railMain.addEventListener("contextmenu", (e) => { if (arranging || press) e.preventDefault(); });
document.addEventListener("pointerdown", (e) => {
  if (arranging && !e.target.closest("#rail-main, #toast")) stopArranging();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") stopArranging();
  const btn = e.altKey && e.target.closest?.("#rail-main .rail-btn");
  const neighbour = btn && (["ArrowUp", "ArrowLeft"].includes(e.key) ? btn.previousElementSibling
    : ["ArrowDown", "ArrowRight"].includes(e.key) ? btn.nextElementSibling : null);
  if (!neighbour) return;
  e.preventDefault();
  swapWith(btn, neighbour);
  saveRailOrder();
});
applyRailOrder();

/* ---------- Dropdowns (month, year, type) ---------- */

// getItems() returns [{ value, label, color?, selected }]
function dropdown(button, getItems, onPick) {
  const menu = el("div", { class: "float menu", popover: "auto", role: "listbox" });
  button.after(menu);
  button.popoverTargetElement = menu;
  button.setAttribute("aria-haspopup", "listbox");

  menu.addEventListener("beforetoggle", (e) => {
    if (e.newState !== "open") return;
    menu.replaceChildren(...getItems().map((it) =>
      el("button", {
        type: "button", role: "option", "aria-selected": String(it.selected), color: it.color || "",
        onclick: () => { menu.hidePopover(); onPick(it.value); },
      }, it.color ? el("i", { class: "dot" }) : null, it.label)));
    const r = button.getBoundingClientRect();
    const below = innerHeight - r.bottom;
    const up = below < 260 && r.top > below;
    menu.style.left = `${r.left}px`;
    menu.style.minWidth = `${Math.max(r.width, 150)}px`;
    menu.style.top = up ? "auto" : `${r.bottom + 6}px`;
    menu.style.bottom = up ? `${innerHeight - r.top + 6}px` : "auto";
    menu.style.maxHeight = `${Math.min(370, (up ? r.top : below) - 16)}px`;
  });
  menu.addEventListener("toggle", (e) => {
    if (e.newState === "open") (menu.querySelector('[aria-selected="true"]') || menu.firstElementChild).focus();
  });
  menu.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const items = [...menu.children];
    items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  });
}

dropdown($("month-btn"),
  () => MONTHS.map((label, value) => ({ value, label, selected: value === viewMonth })),
  (m) => { viewMonth = m; renderMonth(); });
dropdown($("year-btn"),
  () => Array.from({ length: 11 }, (_, i) => Math.max(FIRST_YEAR, viewYear - 5) + i).map((y) => ({ value: y, label: String(y), selected: y === viewYear })),
  (y) => { viewYear = y; renderMonth(); });
dropdown($("ed-type"),
  // Colors with a meaning, plus this event's own color if its meaning was cleared
  () => [...data.types.filter((t) => t.label || t === typeOf(draft)), NO_TYPE]
    .map((t) => ({ value: t.id, label: t.label || t.name, color: t.color, selected: t === typeOf(draft) })),
  (t) => { draft.type = t; syncEditor(); });
dropdown($("ed-repeat"),
  () => [...Object.entries(REPEATS), ["custom", "Custom…"]].map(([value, label]) => ({
    value, label, selected: value === (isCustom(draftRepeat()) ? "custom" : draft.repeat),
  })),
  (r) => {
    if (r === "custom") { openCustom(); return; }
    setEnd(draft.count ? "" : draft.until);   // an end date carries over, a number of times doesn't
    Object.assign(draft, { repeat: r, every: 1, days: [weekday(draftRepeat().date)], count: 0 });
    syncEditor();
  });

/* ---------- Event editor ---------- */

const editor = $("editor");
let draft = null;      // copy of the event being edited; no id means it's new
let pristine = "";     // snapshot used to tell whether anything changed
let openedOn = "";     // the day that was clicked; for repeats this can differ from draft.date
let isSeries = false;  // editing an event that already repeats
let scope = "all";     // for a series: change "one" day or "all" of them
let dates = {};        // what the date box holds in each scope
let hasEnd = false;    // "On a date" is picked under Ends

function blankEvent(date) {
  let start = 9 * 60;
  if (date === todayKey) {
    const now = new Date();
    start = Math.min(DAY - 30, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30);
  }
  const named = data.types.filter((t) => t.label);
  const type = named.find((t) => t.id === "important") || named[0] || NO_TYPE;
  return { date, title: "", type: type.id, start, end: start + 60, note: "", link: "" };
}

function openEditor(ev, anchor, day = ev.date) {
  stopPlacing();
  draft = { ...ev, repeat: ev.repeat || "", every: ev.every || 1, until: ev.until || "", count: ev.count || 0, skip: ev.skip || [] };
  // Turning All day off needs some times to start from
  if (draft.allDay) { const { start, end } = blankEvent(day); Object.assign(draft, { start, end }); }
  openedOn = day;
  isSeries = !!(ev.id && ev.repeat);
  scope = isSeries ? "one" : "all";
  dates = { one: day, all: ev.date };
  $("ed-title").value = draft.title;
  $("ed-date").value = dates[scope];
  draft.days = [...repeatDays(ev)];
  startDate = ev.date;
  setEnd(draft.until);
  $("ed-note").value = draft.note;
  $("ed-link").value = draft.link;
  $("ed-delete").hidden = !draft.id;
  showError("");
  syncEditor();
  pristine = snapshot();
  editor.showModal();
  placeEditor(anchor);
  $("ed-title").focus();
}

function syncEditor() {
  const t = typeOf(draft);
  $("ed-type").style.setProperty("--c", t.color);
  $("ed-type").querySelector("span").textContent = t.label || t.name;
  const before = data.events.find((x) => x.id === draft.id);
  const alone = !before || (!before.repeat && connectedTo(before).length < 2);
  $("ed-type-hint").hidden = alone || before.type === draft.type;
  $("ed-allday").checked = !!draft.allDay;
  $("ed-hours-row").hidden = !!draft.allDay;
  $("ed-start").value = fmt(draft.start);
  $("ed-end").value = fmt(draft.end);
  $("ed-overnight").hidden = !endsNextDay(draft);
  $("ed-overnight").textContent = `Ends the next day, ${duration(draft.end - draft.start)} total.`;

  const all = scope === "all";
  $("ed-scope").hidden = !isSeries;
  for (const b of $("ed-scope").children) b.setAttribute("aria-pressed", String(b.dataset.scope === scope));
  $("ed-date-label").textContent = all && draft.repeat ? "Starts" : "Date";
  $("ed-repeat").querySelector("span").textContent = isCustom(draftRepeat()) ? repeatLabel(draftRepeat()) : REPEATS[draft.repeat];
  $("ed-repeat-row").hidden = !all;
  $("ed-until-row").hidden = !all || !draft.repeat || isCustom(draftRepeat());
  for (const b of $("ed-ends").children) b.setAttribute("aria-pressed", String(!!b.dataset.ends === hasEnd));
  $("ed-until").hidden = !hasEnd;
  $("ed-save").textContent = isSeries && all ? "Save all" : "Save";
  $("ed-copy").hidden = !draft.id || (isSeries && all);
  $("ed-delete").textContent = isSeries && all ? "Delete all" : "Delete";

  const note = $("ed-note").value, title = $("ed-title").value, cents = amountIn(note);
  $("ed-money-row").hidden = !cents;
  const way = isMoneyIn({ ...draft, title }) ? "in" : "out";
  for (const b of $("ed-money").children) b.setAttribute("aria-pressed", String(b.dataset.money === way));
  $("ed-money-hint").textContent = `Shows in Finance as ${way === "in" ? "+" : ""}${money(cents)}.`;

  $("ed-sub-row").hidden = !!cents && way === "in";
  $("ed-sub").checked = !!draft.sub;
  const only = !draft.repeat && !data.events.some((x) => x.id !== draft.id && sameName(x.title, title));
  $("ed-sub-hint").hidden = !draft.sub || $("ed-sub-row").hidden;
  $("ed-sub-hint").textContent = !cents ? "Add its price to the note, like $20." : only ? "Set Repeat to Every month so it keeps going." : "Shows under Subscriptions in Finance.";

  // Rows come and go, so nudge the editor up if it now runs off the bottom.
  if (editor.open) {
    const top = Math.min(editor.offsetTop, innerHeight - editor.offsetHeight - 12);
    editor.style.top = `${Math.max(12, top)}px`;
  }
}

for (const b of $("ed-scope").children) {
  b.onclick = () => {
    dates[scope] = $("ed-date").value;
    scope = b.dataset.scope;
    $("ed-date").value = dates[scope];
    showError("");
    syncEditor();
  };
}

// The note decides whether there's a Finance row, and the name which way the money likely goes
for (const id of ["ed-note", "ed-title"]) $(id).addEventListener("input", syncEditor);
for (const b of $("ed-money").children) b.onclick = () => { draft.money = b.dataset.money; syncEditor(); };
$("ed-sub").onchange = (e) => { draft.sub = e.target.checked; syncEditor(); };

function setEnd(until) {
  draft.until = until;
  hasEnd = !!until;
  $("ed-until").value = until;
}
// Picking "On a date" suggests one: a week of days, 3 months of weeks, a year of months
const USUAL_LENGTH = { daily: 6, weekly: 91, monthly: 365 };
for (const b of $("ed-ends").children) {
  b.onclick = () => {
    setEnd(b.dataset.ends ? draft.until || shiftKey(draftRepeat().date, USUAL_LENGTH[draft.repeat]) : "");
    showError("");
    syncEditor();
  };
}
$("ed-until").oninput = () => { draft.until = $("ed-until").value; };

// With just the start's own weekday picked, moving the start moves the weekday along.
let startDate = "";
$("ed-date").addEventListener("change", () => {
  const date = $("ed-date").value;
  if (!date || scope !== "all") return;
  if (draft.days.length === 1 && draft.days[0] === weekday(startDate)) draft.days = [weekday(date)];
  startDate = date;
  syncEditor();
});

// The draft with the start date that's in the date box right now
const draftRepeat = () => ({ ...draft, date: (scope === "all" && $("ed-date").value) || draft.date });

const snapshot = () => JSON.stringify([
  $("ed-title").value, { ...dates, [scope]: $("ed-date").value }, $("ed-note").value, $("ed-link").value,
  $("ed-start").value, $("ed-end").value, draft.type, draft.repeat, draft.until, !!draft.allDay, draft.days, draft.every, draft.count, draft.money, !!draft.sub,
]);

// Sit beside the day that was clicked; fall back to the middle on small windows.
function placeEditor(anchor) {
  const w = editor.offsetWidth, h = editor.offsetHeight, gap = 12;
  let left = (innerWidth - w) / 2, top = (innerHeight - h) / 2;
  if (anchor && innerWidth > 720) {
    const r = anchor.getBoundingClientRect();
    if (r.right + gap + w <= innerWidth - gap) left = r.right + gap;
    else if (r.left - gap - w >= gap) left = r.left - gap - w;
    top = r.top;
  }
  editor.style.left = `${clamp(left, gap, Math.max(gap, innerWidth - w - gap))}px`;
  editor.style.top = `${clamp(top, gap, Math.max(gap, innerHeight - h - gap))}px`;
}

function showError(text, field) {
  $("ed-error").textContent = text;
  $("ed-error").hidden = !text;
  if (field) field.focus();
}

$("ed-allday").onchange = (e) => { draft.allDay = e.target.checked; syncEditor(); };

// Moving the start keeps the length. The end can be up to 24 hours later, so it may fall on the next day.
function setTime(which, value) {
  if (which === "start") {
    const length = draft.end - draft.start;
    draft.start = clamp(value, 0, DAY - 1);
    draft.end = draft.start + length;
  } else {
    draft.end = clamp(value, draft.start + 5, draft.start + DAY);
  }
  syncEditor();
}
for (const b of document.querySelectorAll("[data-step]")) {
  b.onclick = () => {
    const now = draft[b.dataset.step];
    const next = b.dataset.dir === "1" ? Math.floor(now / 15) * 15 + 15 : Math.ceil(now / 15) * 15 - 15;
    if (b.dataset.step === "start" && next >= DAY) return;   // the start stays on the chosen day
    setTime(b.dataset.step, next);
  };
}
for (const which of ["start", "end"]) {
  const input = $(`ed-${which}`);
  input.onfocus = () => input.select();
  input.onchange = () => {
    const t = parseTime(input.value, which === "end" ? draft.start : null);
    if (t === null) syncEditor();
    else setTime(which, which === "end" && t <= draft.start ? t + DAY : t);   // earlier than the start means tomorrow
  };
}

function cleanLink(text) {
  const raw = text.trim();
  if (!raw) return "";
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch { return null; }
}

$("editor-form").onsubmit = (e) => {
  e.preventDefault();
  const title = $("ed-title").value.trim();
  let date = $("ed-date").value;
  const link = cleanLink($("ed-link").value);
  if (!title) return showError("Give the event a name.", $("ed-title"));
  if (!date) return showError("Pick a date.", $("ed-date"));
  // Yearly holidays may have begun earlier, so an older date is fine if it was already there
  if (date < FIRST_DAY && date !== draft.date) return showError(`The calendar starts in ${FIRST_YEAR}. Pick a later date.`, $("ed-date"));
  if (link === null) return showError("That link doesn't look right. Try something like example.com.", $("ed-link"));

  const oneDay = isSeries && scope === "one";
  const repeat = oneDay ? "" : draft.repeat;
  const count = repeat ? draft.count : 0;
  const days = repeat === "weekly" ? draft.days : [];
  while (days.length && !days.includes(weekday(date))) date = shiftKey(date, 1);   // start on the first picked day
  const until = !repeat ? "" : count ? nthDate({ ...draft, date }, count - 1) : draft.until;
  if (repeat && hasEnd && !until) return showError("Pick an end date, or choose Never.", $("ed-until"));
  if (until && until < date) {
    return isCustom({ ...draft, date }) ? showError("It would end before it starts. Change the end under Repeat, Custom.", $("ed-repeat"))
      : showError("The end date is before the start date.", $("ed-until"));
  }

  // The type is shared: changing it on one day changes the whole repeat and the days split off from it.
  const before = data.events.find((x) => x.id === draft.id);
  const retyped = before && before.type !== draft.type ? connectedTo(before).map((x) => [x.id, x.type]) : [];
  const connected = retyped.length > 1 || (retyped.length === 1 && !!before.repeat);
  const setTypes = (pairs) => {
    for (const [id, type] of pairs) Object.assign(data.events.find((x) => x.id === id) || {}, { type });
  };
  const type = draft.type;
  setTypes(retyped.map(([id]) => [id, type]));
  const announce = () => {
    if (!connected) return;
    const t = typeOf(draft);
    toast(`Changed to ${t.label || t.name} on every connected day.`, "Undo", () => { setTypes(retyped); save(); render(); }, 10000);
  };

  // A subscription goes by its name: switching it on or off covers every event called the same.
  if (before ? !!before.sub !== !!draft.sub : draft.sub) {
    for (const x of data.events) if (sameName(x.title, title) || (before && sameName(x.title, before.title))) x.sub = !!draft.sub;
  }

  // Nothing else changed on this day, so it stays part of the repeat.
  if (oneDay) {
    const was = JSON.parse(pristine), now = JSON.parse(snapshot());
    was[6] = now[6];   // the type
    was[14] = now[14];   // being a subscription, set below for the whole repeat
    if (JSON.stringify(was) === JSON.stringify(now)) {
      editor.close();
      save();
      render();
      announce();
      return;
    }
  }

  const ev = {
    ...draft, id: oneDay || !draft.id ? uid() : draft.id, title, date, link, note: $("ed-note").value.trim(), allDay: !!draft.allDay, ...(draft.allDay ? { start: 0, end: DAY } : {}),
    sub: !!draft.sub,
    repeat, every: repeat ? draft.every : 1, days, until, count, skip: repeat ? draft.skip : [], series: oneDay ? draft.id : repeat ? "" : draft.series || "",
  };
  // Changing one day takes it out of the series and saves it as its own event.
  if (oneDay) setSkipped(draft.id, openedOn, true);
  if (oneDay && retyped.length) retyped.push([ev.id, retyped[0][1]]);   // so Undo covers the new one too
  const at = data.events.findIndex((x) => x.id === ev.id);
  if (at >= 0) data.events[at] = ev; else data.events.push(ev);
  editor.close();
  save();
  render();
  selectDay(!oneDay && occursOn(ev, openedOn) ? openedOn : date);
  announce();
};

function setSkipped(id, day, skipped) {
  const series = data.events.find((x) => x.id === id);
  if (!series) return;
  const rest = (series.skip || []).filter((k) => k !== day);
  series.skip = skipped ? [...rest, day] : rest;
}

$("ed-delete").onclick = () => {
  if (isSeries && scope === "one") {
    const { id, title } = draft, day = openedOn;
    setSkipped(id, day, true);
    editor.close();
    save();
    render();
    toast(`Deleted "${title}" on ${longDate(day)}.`, "Undo", () => { setSkipped(id, day, false); save(); render(); });
    return;
  }
  const gone = data.events.find((x) => x.id === draft.id);
  data.events = data.events.filter((x) => x !== gone);
  editor.close();
  save();
  render();
  toast(gone.repeat ? `Deleted every "${gone.title}".` : `Deleted "${gone.title}".`, "Undo", () => { data.events.push(gone); save(); render(); });
};
$("ed-close").onclick = () => editor.close();

// Clicking outside closes it, unless that would throw away typing.
editor.addEventListener("mousedown", (e) => {
  if (e.target !== editor) return;
  const r = editor.getBoundingClientRect();
  if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
  e.preventDefault();
  if (snapshot() === pristine) editor.close();
  else showError("Save your changes, or press the X to discard them.");
});
$("day-add").onclick = (e) => openEditor(blankEvent(shownDay()), e.currentTarget);

/* ---------- Copying an event to other days ----------
   Copy closes the editor, then each day that's clicked gets a copy. Clicking it again takes it back. */

$("ed-copy").onclick = () => {
  if (snapshot() !== pristine) return showError("Save your changes first, then copy.");
  const event = data.events.find((x) => x.id === draft.id);
  editor.close();
  if ($("view-calendar").hidden) { showView("calendar"); selectDay(openedOn, { follow: true }); }   // the days to copy to are there
  placing = { event, from: openedOn, made: new Map() };
  document.body.classList.add("placing");
  markCells();
  placingToast();
};

const placingName = () => { const t = placing.event.title; return t.length > 28 ? `${t.slice(0, 27).trim()}…` : t; };
const countDays = (n) => `${n} ${n === 1 ? "day" : "days"}`;
function placingToast(text) {
  const n = placing.made.size;
  toast(text || (n ? `Copied to ${countDays(n)}. Pick more, or press Done.` : `Click the days to copy "${placingName()}" to.`),
    n ? "Done" : "Cancel", stopPlacing, 0);
  if (n) $("toast").querySelector("button").classList.add("done");
  placeToast();
}

// Centers the message in the month's heading, and keeps it on screen when the page is scrolled.
function placeToast() {
  const box = $("toast");
  box.style.cssText = "";
  if (!placing || innerWidth <= 720) return;
  const year = $("year-btn").getBoundingClientRect(), arrows = $("month-prev").getBoundingClientRect();
  box.style.left = `${(year.right + arrows.left) / 2}px`;
  box.style.maxWidth = `${arrows.left - year.right - 24}px`;
  box.style.top = `${Math.max(12, year.top + (year.height - box.offsetHeight) / 2)}px`;
}
for (const type of ["scroll", "resize"]) addEventListener(type, () => { if (placing) placeToast(); });

function togglePlaced(key) {
  const { event, made } = placing;
  if (made.has(key)) {
    data.events = data.events.filter((x) => x.id !== made.get(key));
    made.delete(key);
  } else {
    const same = (x) => x.title === event.title && x.start === event.start && x.end === event.end;
    if (key === placing.from || eventsOn(key).some(same)) return placingToast("It's already on that day. Pick another one.");
    const id = uid();
    data.events.push({ ...event, id, date: key, repeat: "", every: 1, days: [], until: "", count: 0, skip: [], series: "" });
    made.set(key, id);
  }
  save();
  renderHeader();
  fillChips();
  markCells();
  renderDay();
  placingToast();
}

function stopPlacing() {
  if (!placing) return;
  const name = placingName(), ids = new Set(placing.made.values());
  placing = null;
  document.body.classList.remove("placing");
  placeToast();
  $("toast").hidden = true;
  render();
  if (ids.size) {
    toast(`Copied "${name}" to ${countDays(ids.size)}.`, "Undo", () => {
      data.events = data.events.filter((x) => !ids.has(x.id));
      save();
      render();
    }, 10000);
  }
}
// The month can still be changed while copying. Pressing anything else, or Esc, finishes.
document.addEventListener("pointerdown", (e) => { if (placing && !e.target.closest(".month, #toast")) stopPlacing(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector(":popover-open")) stopPlacing(); });

/* ---------- Custom repeat ---------- */

const custom = $("custom");
let rule = null;   // what's picked in the box; only copied to the event by Done

function openCustom() {
  const from = draftRepeat();
  rule = {
    repeat: draft.repeat || "weekly", every: draft.every, days: [...draft.days],
    ends: draft.count ? "after" : draft.until ? "on" : "never",
  };
  $("cu-every").value = rule.every;
  $("cu-until").value = (!draft.count && draft.until) || shiftKey(from.date, 91);
  $("cu-count").value = draft.count || 13;
  $("cu-error").hidden = true;
  syncCustom();
  custom.showModal();
  // Over the middle of the editor
  const r = editor.getBoundingClientRect(), w = custom.offsetWidth, h = custom.offsetHeight;
  custom.style.left = `${clamp(r.left + (r.width - w) / 2, 12, Math.max(12, innerWidth - w - 12))}px`;
  custom.style.top = `${clamp(r.top + (r.height - h) / 2, 12, Math.max(12, innerHeight - h - 12))}px`;
  $("cu-every").select();
}

function syncCustom() {
  const unit = UNITS[rule.repeat];
  $("cu-unit").querySelector("span").textContent = +$("cu-every").value === 1 ? unit : `${unit}s`;
  $("cu-times").textContent = +$("cu-count").value === 1 ? "time" : "times";
  $("cu-days-row").hidden = rule.repeat !== "weekly";
  for (const b of $("cu-days").children) b.setAttribute("aria-pressed", String(rule.days.includes(+b.dataset.day)));
  for (const r of custom.querySelectorAll('[name="cu-ends"]')) r.checked = r.value === rule.ends;
  $("cu-until").classList.toggle("off", rule.ends !== "on");
  $("cu-count").parentElement.classList.toggle("off", rule.ends !== "after");
}
const setEnds = (ends) => { rule.ends = ends; $("cu-error").hidden = true; syncCustom(); };

dropdown($("cu-unit"),
  () => Object.entries(UNITS).map(([value, unit]) => ({
    value, label: +$("cu-every").value === 1 ? unit : `${unit}s`, selected: value === rule.repeat,
  })),
  (r) => { rule.repeat = r; syncCustom(); });
$("cu-days").append(...DAYS.map((name, day) => el("button", {
  type: "button", "data-day": day, title: name, "aria-label": name,
  onclick: () => {
    const rest = rule.days.filter((d) => d !== day);
    if (!rest.length) return;   // at least one day stays picked
    rule.days = rest.length < rule.days.length ? rest : [...rest, day].sort();
    syncCustom();
  },
}, name[0])));
for (const r of custom.querySelectorAll('[name="cu-ends"]')) r.onchange = () => setEnds(r.value);
// Clicking or typing in a box picks the choice it belongs to (just tabbing past it doesn't)
for (const [id, ends] of [["cu-until", "on"], ["cu-count", "after"]]) {
  for (const type of ["click", "input"]) $(id).addEventListener(type, () => setEnds(ends));
}

const NUMBER_MAX = { "cu-every": 99, "cu-count": 999 };
function setNumber(id, value) {
  $(id).value = clamp(Math.floor(+value) || 1, 1, NUMBER_MAX[id]);
  syncCustom();
}
for (const id of Object.keys(NUMBER_MAX)) {
  $(id).oninput = () => { $(id).value = $(id).value.replace(/\D/g, ""); syncCustom(); };
  $(id).onchange = () => setNumber(id, $(id).value);
  $(id).onkeydown = (e) => {
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (by) { e.preventDefault(); setNumber(id, +$(id).value + by); }
  };
}
for (const b of custom.querySelectorAll("[data-num]")) {
  b.onclick = () => {
    if (b.dataset.num === "cu-count") setEnds("after");
    setNumber(b.dataset.num, +$(b.dataset.num).value + +b.dataset.by);
  };
}

$("cu-cancel").onclick = () => custom.close();
$("custom-form").onsubmit = (e) => {
  e.preventDefault();
  for (const id of Object.keys(NUMBER_MAX)) setNumber(id, $(id).value);
  const until = rule.ends === "on" ? $("cu-until").value : "";
  const problem = rule.ends !== "on" ? "" : !until ? "Pick an end date, or choose Never."
    : until < draftRepeat().date ? "The end date is before the event starts." : "";
  $("cu-error").textContent = problem;
  $("cu-error").hidden = !problem;
  if (problem) return;
  Object.assign(draft, {
    repeat: rule.repeat, every: +$("cu-every").value, until,
    days: rule.repeat === "weekly" ? rule.days : [weekday(draftRepeat().date)],
    count: rule.ends === "after" ? +$("cu-count").value : 0,
  });
  setEnd(draft.until);
  custom.close();
  showError("");
  syncEditor();
};

/* ---------- Search ---------- */

function renderSearch() {
  const q = $("search").value.trim().toLowerCase();
  const box = $("search-results");
  box.hidden = !q;
  if (!q) return;
  const hits = data.events.filter((e) => `${e.title} ${e.note}`.toLowerCase().includes(q))
    .map((e) => ({ ...e, date: nearestDate(e) })).filter((e) => e.date >= FIRST_DAY);
  const upcoming = hits.filter((e) => e.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const past = hits.filter((e) => e.date < todayKey).sort((a, b) => b.date.localeCompare(a.date) || a.start - b.start);
  const list = [...upcoming, ...past].slice(0, 7);
  box.replaceChildren(...(list.length ? list.map((ev) => {
    const d = fromKey(ev.date);
    return el("button", {
      class: "result", color: typeOf(ev).color,
      onclick: () => { closeSearch(); showView("calendar"); selectDay(ev.date, { follow: true }); },
    }, el("i", { class: "dot" }), el("span", {}, ev.title), el("small", {}, `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`));
  }) : [el("p", {}, "No matching events.")]));
}
function closeSearch() { $("search").value = ""; renderSearch(); }
$("search").oninput = renderSearch;
$("search").onfocus = renderSearch;
$("search").onkeydown = (e) => {
  if (e.key === "Escape") closeSearch();
  if (e.key === "Enter") $("search-results").querySelector("button")?.click();
};
document.addEventListener("mousedown", (e) => { if (!e.target.closest(".search")) $("search-results").hidden = true; });

/* ---------- Projects ("todo" in the code) ----------
   A project is { id, name }. Its meter shows how many of its tasks are checked off.
   A task is { id, title, note, project, due: "YYYY-MM-DD" or "", done: 0 or the time it was checked off } */

let editingTask = null;   // id of the task being changed
let finishTask = null;    // call with true to save that change, false to drop it
const meterAt = new Map();   // where each project's meter was last seen, so it can move from there

function dueLabel(due) {
  const d = fromKey(due), date = `${DAYS[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${due.slice(0, 4) === todayKey.slice(0, 4) ? "" : ` ${d.getFullYear()}`}`;
  return due < todayKey ? `Overdue, ${date}` : due === todayKey ? "Today" : due === shiftKey(todayKey, 1) ? "Tomorrow" : date;
}

function tasksChanged() {
  Object.assign(data, fitProjects(data.projects, data.tasks));   // a task brought back by Undo may have lost its project
  save();
  renderTodo();
  render();
}

function renderTodo() {
  // What's typed but not added yet stays in its box
  const typed = new Map([...$("projects").querySelectorAll("form")].map((f) => [f.dataset.project, [...f.querySelectorAll("input")].map((i) => i.value)]));
  const all = data.tasks.length, done = data.tasks.filter((t) => t.done).length;
  $("todo-count").textContent = all ? `${done} of ${all} ${all === 1 ? "task" : "tasks"} done` : "";
  $("todo-empty").hidden = !!data.projects.length;
  $("projects").replaceChildren(...data.projects.map((p) => projectCard(p, typed.get(p.id) || ["", ""])));
  if ($("view-todo").hidden) return;
  for (const bar of $("projects").querySelectorAll(".meter i")) slideMeter(bar, bar.closest(".project").dataset.project);
}
function slideMeter(bar, id) {
  const from = meterAt.get(id), to = bar.style.width;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (from && from !== to && !still) bar.animate([{ width: from }, { width: to }], { duration: 450, easing: "ease-out" });
  meterAt.set(id, to);
}

function projectCard(p, [title, due]) {
  // Soonest due date first, then the ones without a date in the order they were added. Checking one off doesn't move it.
  const tasks = data.tasks.filter((t) => t.project === p.id).sort((a, b) => (a.due || LAST_KEY).localeCompare(b.due || LAST_KEY));
  const done = tasks.filter((t) => t.done);
  const percent = tasks.length ? Math.floor(done.length / tasks.length * 100) : 0;

  const name = el("button", { class: "project-name", title: "Click to rename", onclick: () => rename(p, name, "Project name") }, p.name);
  const newTitle = el("input", { class: "field", placeholder: "Add a task", "aria-label": `New task in ${p.name}`, maxlength: "120", spellcheck: "true" });
  const newDue = el("input", { class: "field", type: "date", title: "Due date, if it has one", "aria-label": "Due date, optional" });
  newTitle.value = title;
  newDue.value = due;
  const add = (e) => {
    e.preventDefault();
    const text = newTitle.value.trim();
    if (!text) return newTitle.focus();
    data.tasks.push({ id: uid(), title: text, project: p.id, due: newDue.value, done: 0 });
    newTitle.value = newDue.value = "";
    tasksChanged();
    focusNewTask(p.id);
  };

  return el("section", { class: tasks.length && percent === 100 ? "project complete" : "project", "data-project": p.id, "aria-label": p.name },
    el("div", { class: "project-head" }, el("h3", {}, name),
      el("button", { class: "icon-btn", title: "Delete project", "aria-label": `Delete project ${p.name}`, onclick: () => removeProject(p) }, icon("close"))),
    p.note ? noteLine(p, p.name) : null,   // projects had the notes for a short while; one written then stays until it's emptied
    el("div", { class: "project-status" },
      el("span", {}, !tasks.length ? "No tasks yet" : percent === 100 ? "All done" : `${done.length} of ${tasks.length} done`), el("b", {}, `${percent}%`)),
    el("div", { class: "meter", role: "progressbar", "aria-label": `${p.name} progress`, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(percent) },
      el("i", { style: `width: ${percent}%` })),
    el("ul", { class: "tasks" }, ...tasks.map(taskRow)),
    el("form", { class: "todo-add", "data-project": p.id, novalidate: true, autocomplete: "off", onsubmit: add },
      el("button", { class: "add-btn", title: "Add task", "aria-label": "Add task" }, icon("plus")), newTitle, newDue));
}
const focusNewTask = (id) => $("projects").querySelector(`form[data-project="${id}"] input`).focus();

// A note under a task. It saves as you type; Enter starts a new line, Esc leaves the box.
function noteLine(owner, name) {
  const text = el("textarea", { rows: "1", maxlength: "500", placeholder: "Add a note", spellcheck: "true", "aria-label": `Note for ${name}` });
  const grow = el("span", {}, text);   // a hidden copy of the text in here makes the box as tall as the note
  const line = el("label", { class: "note" }, grow);
  const fit = () => { grow.dataset.text = text.value; };
  text.value = owner.note || "";
  fit();
  text.oninput = () => { owner.note = text.value; fit(); save(); };
  text.onblur = () => {
    owner.note = text.value = text.value.trim();
    save();
    // The height changes a moment later, so a click on something below still lands
    setTimeout(() => { if (document.activeElement === text) return; fit(); if (!owner.note) line.remove(); }, 250);
  };
  text.onkeydown = (e) => {
    if (e.key !== "Escape") return;
    const title = line.closest(".task")?.querySelector(".task-title");
    title ? title.focus() : text.blur();
  };
  return line;
}
// For projects and habits: `name` is the button showing p.name
function rename(p, name, label) {
  const input = el("input", { class: "project-name", maxlength: "60", "aria-label": label, spellcheck: "true" });
  input.value = p.name;
  let open = true;
  const finish = (keep) => {
    if (!open) return;
    open = false;
    if (keep && input.value.trim()) p.name = input.value.trim();
    name.textContent = p.name;
    input.replaceWith(name);
    save();
    render();   // the Scheduled panel shows project names
  };
  input.onblur = () => finish(true);
  input.onkeydown = (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    finish(e.key === "Enter");
    name.focus();
  };
  name.replaceWith(input);
  input.select();
}

function removeProject(p) {
  const at = data.projects.indexOf(p), tasks = data.tasks.filter((t) => t.project === p.id);
  data.projects = data.projects.filter((x) => x !== p);
  data.tasks = data.tasks.filter((t) => t.project !== p.id);
  tasksChanged();
  toast(`Deleted "${p.name}"${tasks.length ? ` and its ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}` : ""}.`, "Undo", () => {
    data.projects.splice(at, 0, p);
    data.tasks.push(...tasks);
    tasksChanged();
  }, 10000);
}

$("project-form").onsubmit = (e) => {
  e.preventDefault();
  const name = $("project-name").value.trim();
  if (!name) return $("project-name").focus();
  const p = { id: uid(), name };
  data.projects.push(p);
  e.target.reset();
  tasksChanged();
  focusNewTask(p.id);
};

function taskRow(t) {
  if (t.id === editingTask) return taskEditor(t);
  const row = el("li", { class: t.done ? "task done" : "task", "data-task": t.id },
    el("button", { class: "task-check", role: "checkbox", "aria-checked": String(!!t.done), "aria-label": t.title, onclick: () => checkTask(t) }, icon("check")),
    el("button", { class: "task-title", title: "Click to change", onclick: () => {
      if (editingTask) finishTask(true);
      editingTask = t.id;
      const editor = taskEditor(t);
      row.replaceWith(editor);
      editor.querySelector("input").focus();
    } }, t.title),
    t.due ? el("small", { class: t.done ? "" : t.due < todayKey ? "late" : t.due === todayKey ? "now" : "" }, t.done ? dueLabel(t.due).replace("Overdue, ", "") : dueLabel(t.due)) : null,
    el("button", { class: "icon-btn note-btn", title: "Add a note", "aria-label": `Add a note to ${t.title}`, onclick: () => {
      if (!row.querySelector(".note")) row.append(noteLine(t, t.title));
      row.querySelector("textarea").focus();
    } }, icon("note")),
    el("button", { class: "icon-btn", title: "Delete", "aria-label": `Delete ${t.title}`, onclick: () => removeTask(t) }, icon("close")),
    t.note ? noteLine(t, t.title) : null);
  return row;
}

// The row while it's being changed. Enter or clicking away saves, Esc cancels.
function taskEditor(t) {
  const title = el("input", { class: "field", maxlength: "120", "aria-label": "Task", spellcheck: "true" });
  const due = el("input", { class: "field", type: "date", "aria-label": "Due date, optional" });
  const project = el("select", { class: "field", title: "Move to another project", "aria-label": "Project" },
    ...data.projects.map((p) => el("option", { value: p.id }, p.name)));
  title.value = t.title;
  due.value = t.due;
  project.value = t.project;
  const row = el("li", { class: "task editing", "data-task": t.id }, title, due, data.projects.length > 1 ? project : null);
  const finish = (keep) => {
    if (editingTask !== t.id) return;
    editingTask = null;
    const moved = keep && (due.value !== t.due || project.value !== t.project);
    if (keep) { Object.assign(t, { title: title.value.trim() || t.title, due: due.value, project: project.value }); save(); render(); }
    // Only this row is redrawn at first, so a click on another one still lands
    row.replaceWith(taskRow(t));
    if (moved) setTimeout(() => { if (!editingTask) renderTodo(); }, 250);
  };
  finishTask = finish;
  row.addEventListener("focusout", (e) => { if (!row.contains(e.relatedTarget)) finish(true); });
  row.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    finish(e.key === "Enter");
    document.querySelector(`[data-task="${t.id}"] .task-title`)?.focus();
  });
  return row;
}

function checkTask(t) {
  t.done = t.done ? 0 : Date.now();
  tasksChanged();
  $("view-todo").querySelector(`[data-task="${t.id}"] .task-check`)?.focus({ preventScroll: true });
}

function removeTask(t) {
  const at = data.tasks.indexOf(t);
  data.tasks = data.tasks.filter((x) => x !== t);
  tasksChanged();
  toast(`Deleted "${t.title}".`, "Undo", () => { data.tasks.splice(at, 0, t); tasksChanged(); });
}

/* ---------- Dashboard ---------- */

function tickClock() {
  if ($("view-dashboard").hidden) return;
  const now = new Date(), minutes = now.getHours() * 60 + now.getMinutes();
  const [time, half] = fmt(minutes).split(" ");
  const sky = `#i-${skyIcon()}`;
  if ($("clock-time").textContent !== time || $("clock-half").textContent !== half) {
    $("clock-time").textContent = time;
    $("clock-half").textContent = half;
  }
  $("clock-date").textContent = `${DAYS[now.getDay()]}, ${longDate(toKey(now))}`;
  $("clock-sky").firstElementChild.setAttribute("href", sky);
  $("clock-sky").setAttribute("class", skyIcon());
  // Today's card: the line for the time, what's over, and how long is left of what's going on
  const line = $("soon").querySelector(".strip-now");
  if (line) line.style.left = `${minutes / DAY * 100}%`;
  for (const row of $("soon").querySelectorAll(".now [data-to]")) {
    const from = +row.dataset.from, to = +row.dataset.to, on = from <= minutes && minutes < to;
    row.classList.toggle("over", to <= minutes);
    row.classList.toggle("on", on);
    row.querySelector("small").textContent = on ? `${row.dataset.time}, ${duration(to - minutes)} left` : row.dataset.time;
  }
}
setInterval(tickClock, 1000);

// Today and the next two days, a card each: the day as a strip from midnight to midnight,
// then what's on it. An overnight event shows on both of its days. Only for looking at: nothing here is clickable.
function renderSoon() {
  if ($("view-dashboard").hidden) return;
  $("soon").replaceChildren(...[0, 1, 2].map((ahead) => soonCard(shiftKey(todayKey, ahead), ahead)));
  renderDashHabits();
  tickClock();
}

// Today's habits and the streak. Adding, renaming and deleting are on the Habits page.
function renderDashHabits() {
  const all = data.habits.length, done = data.habits.filter((h) => h.days.includes(todayKey)).length;
  const { now, best, today } = streaks();
  $("dash-habits-count").textContent = all ? `${done} of ${all} done today` : "";
  $("dash-streak").hidden = !all && !best;
  $("dash-streak").classList.toggle("lit", today);
  $("dash-streak").querySelector("span").textContent = `${now} day streak`;
  $("dash-habits").replaceChildren(...data.habits.map((h) => el("li", { class: "task", "data-dash-habit": h.id },
    el("button", { class: "task-check", role: "checkbox", "aria-checked": String(h.days.includes(todayKey)), "aria-label": h.name, onclick: () => {
      checkHabit(h, todayKey);
      $("dash-habits").querySelector(`[data-dash-habit="${h.id}"] .task-check`).focus({ preventScroll: true });
    } }, icon("check")),
    el("p", {}, h.name))));
  $("dash-habits-empty").hidden = !!all;
}

function soonCard(key, ahead) {
  const d = fromKey(key), list = eventsOn(key);
  // from and to are minutes of this day; `to` goes past midnight for an event that does
  const timed = [
    ...carriedInto(key).map((ev) => ({ ev, from: 0, to: ev.end - DAY, time: `Until ${fmt(ev.end)}` })),
    ...list.filter((ev) => !ev.allDay).map((ev) => ({ ev, from: ev.start, to: ev.end, time: `${fmt(ev.start)} – ${fmt(ev.end)}` })),
  ];
  const row = (title, time, props) => el("div", { ...props, class: `soon-row ${props.class || ""}` }, el("i"), el("span", {}, title), el("small", {}, time));
  const rows = [
    ...list.filter((ev) => ev.allDay).map((ev) => row(ev.title, "All day", { color: typeOf(ev).color })),
    ...openTasksOn(key).map((t) => row(t.title, "Task", { class: "to-do" })),
    ...timed.map(({ ev, from, to, time }) => row(ev.title, time, { color: typeOf(ev).color, "data-from": from, "data-to": to, "data-time": time })),
  ];
  const day = DAYS[d.getDay()], date = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return el("section", { class: ahead ? "soon-day" : "soon-day now", "aria-label": `${day}, ${longDate(key)}` },
    el("div", { class: "soon-head" },
      el("b", {}, ["Today", "Tomorrow", day][ahead]), el("small", {}, ahead < 2 ? `${day.slice(0, 3)}, ${date}` : date)),
    el("div", { class: "strip", "aria-hidden": "true" },
      ...timed.map(({ ev, from, to }) => el("i", { style: `--c: ${typeOf(ev).color}; left: ${from / DAY * 100}%; width: ${(Math.min(to, DAY) - from) / DAY * 100}%` })),
      ahead ? null : el("b", { class: "strip-now" })),
    el("div", { class: "strip-hours", "aria-hidden": "true" }, ...["12 AM", "6 AM", "12 PM", "6 PM", "12 AM"].map((text) => el("small", {}, text))),
    ...(rows.length ? rows : [el("p", { class: "soon-empty" }, "Nothing planned.")]));
}

/* ---------- Habits ----------
   A habit is { id, name, days }, where days lists the dates it was done on.
   The streak is shared: a day counts when any habit was done on it. data.habitDays holds
   the days of deleted habits, so deleting one never breaks the streak. */

let habitsAgo = 0;   // the day being checked off: 0 = today, 1 = yesterday

function streaks() {
  const done = new Set([...data.habitDays, ...data.habits.flatMap((h) => h.days)]);
  const today = done.has(todayKey);
  let now = 0, best = 0, run = 0, last = "";
  // Counted back from today. Today still being open doesn't break it.
  for (let key = today ? todayKey : shiftKey(todayKey, -1); done.has(key); key = shiftKey(key, -1)) now++;
  for (const key of [...done].sort()) {
    run = last && shiftKey(last, 1) === key ? run + 1 : 1;
    best = Math.max(best, run);
    last = key;
  }
  return { now, best, today };
}

function renderHabits() {
  const key = shiftKey(todayKey, -habitsAgo), day = habitsAgo ? "yesterday" : "today";
  const all = data.habits.length, done = data.habits.filter((h) => h.days.includes(key)).length;
  const percent = all ? Math.floor(done / all * 100) : 0;
  $("habit-count").textContent = !all ? "" : done === all ? `All done for ${day}` : `${done} of ${all} done ${day}`;
  $("habit-empty").hidden = !!all;
  $("habit-meter").hidden = !all;
  $("habit-meter").classList.toggle("complete", percent === 100);
  $("habit-meter").setAttribute("aria-label", `Habits done ${day}`);
  $("habit-meter").setAttribute("aria-valuenow", percent);
  $("habit-meter").firstElementChild.style.width = `${percent}%`;
  slideMeter($("habit-meter").firstElementChild, "habits");

  const { now, best, today } = streaks();
  $("streak").hidden = !all && !best;
  $("streak").classList.toggle("lit", today);
  $("streak-days").textContent = `${now} day streak`;
  $("streak-note").textContent = today ? `Best: ${best} ${best === 1 ? "day" : "days"}` : now ? "Do one today to keep it" : "Do any habit to start";

  $("habits").replaceChildren(...data.habits.map((h) => habitRow(h, key)));
  $("habit-switch").hidden = !all;
  $("habit-switch").textContent = habitsAgo ? "Back to today" : "Forgot to check one off yesterday?";
  renderDashHabits();
}
$("habit-switch").onclick = () => { habitsAgo = habitsAgo ? 0 : 1; renderHabits(); };

function habitRow(h, key) {
  const done = h.days.includes(key);
  const name = el("button", { class: "project-name", title: "Click to rename", onclick: () => rename(h, name, "Habit name") }, h.name);
  return el("li", { class: "task habit", "data-habit": h.id },
    el("button", { class: "task-check", role: "checkbox", "aria-checked": String(done), "aria-label": h.name, title: done ? "Done" : "Mark as done", onclick: () => checkHabit(h, key) }, icon("check")),
    name,
    el("button", { class: "icon-btn", title: "Delete habit", "aria-label": `Delete habit ${h.name}`, onclick: () => removeHabit(h) }, icon("close")));
}

function checkHabit(h, key) {
  h.days = h.days.includes(key) ? h.days.filter((k) => k !== key) : [...h.days, key];
  save();
  renderHabits();
  $("habits").querySelector(`[data-habit="${h.id}"] .task-check`)?.focus({ preventScroll: true });
}

function removeHabit(h) {
  const at = data.habits.indexOf(h), before = data.habitDays;
  data.habits = data.habits.filter((x) => x !== h);
  data.habitDays = [...new Set([...before, ...h.days])];
  save();
  renderHabits();
  toast(`Deleted "${h.name}".`, "Undo", () => { data.habits.splice(at, 0, h); data.habitDays = before; save(); renderHabits(); }, 10000);
}

$("habit-form").onsubmit = (e) => {
  e.preventDefault();
  const name = $("habit-name").value.trim();
  if (name) {
    data.habits.push({ id: uid(), name, days: [] });
    e.target.reset();
    save();
    renderHabits();
  }
  $("habit-name").focus();
};

/* ---------- Finance ----------
   An event with a $ amount in its note is money going out, or coming in, on each day it falls on.
   That's read from the calendar every time, so changing or deleting the event is enough.
   Amounts are in cents. An event's `money` is "in" or "out" once it's been picked in the editor,
   and `sub` is true for a subscription. */

function amountIn(note) {
  const m = /\$\s?(\d[\d,]*(?:\.\d{1,2})?)(k\b)?/i.exec(note || "") || /(\d[\d,]*(?:\.\d{1,2})?)(k)?\s?\$/i.exec(note || "");
  return m ? Math.round(+m[1].replace(/,/g, "") * 100) * (m[2] ? 1000 : 1) : 0;
}
const money = (cents) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0 })}`;

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Until it's picked in the editor, a payday or the like is money in and the rest is money out
function isMoneyIn(ev) {
  if (ev.money) return ev.money === "in";
  return /\b(pay ?(day|check)|salary|wages|income|refund|bonus)\b/i.test(`${ev.title} ${typeOf(ev).label || ""}`) && !/\b(payment|loan|bill|rent)\b/i.test(ev.title);
}

// Every day an event falls on, from one day through another
function datesOf(ev, from, to) {
  if (!ev.repeat) return ev.date >= from && ev.date <= to ? [ev.date] : [];
  const end = ev.until && ev.until < to ? ev.until : to, dates = [];
  for (let n = 0; ; n++) {
    const key = nthDate(ev, n);
    if (key > end || key >= LAST_KEY) return dates;
    if (key >= from && !(ev.skip || []).includes(key)) dates.push(key);
  }
}
// What comes in and goes out between two days, in order
function moneyMoves(from, to, events = data.events) {
  return events.flatMap((ev) => {
    const cents = amountIn(ev.note);
    return cents ? datesOf(ev, from, to).map((key) => ({ ev, key, cents, isIn: isMoneyIn(ev) })) : [];
  }).sort((a, b) => a.key.localeCompare(b.key) || b.isIn - a.isIn);
}
const total = (moves) => moves.reduce((sum, m) => sum + m.cents, 0);

function renderFinance() {
  if ($("view-finance").hidden) return;
  renderCash();
  if (!document.activeElement.closest("#work input")) renderWork();
  const today = fromKey(todayKey), month = MONTHS[today.getMonth()];
  const from = data.cash ? shiftKey(todayKey, 1) : todayKey;   // what's on today is already in the balance
  const all = moneyMoves(toKey(new Date(today.getFullYear(), today.getMonth(), 1)), toKey(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
  const out = all.filter((m) => !m.isIn), ahead = (moves) => total(moves.filter((m) => m.key >= from));
  const tile = (name, amount, note) => el("div", { class: "soon-day fin-tile" }, el("span", {}, name), amount, el("small", {}, note));
  // Every bill on the next day that has one
  const bills = moneyMoves(todayKey, shiftKey(todayKey, 366)).filter((m) => !m.isIn), soonest = bills.filter((m) => m.key === bills[0].key);
  $("fin-tiles").replaceChildren(
    tile(`${month} bills`, el("b", {}, money(total(out))), !out.length ? "No payments" : ahead(out) ? `${money(ahead(out))} still to pay` : "All paid"),
    tile(soonest.length > 1 ? "Next bills" : "Next bill", el("b", {}, money(total(soonest))),
      soonest.length ? `${soonest[0].ev.title}${soonest.length > 1 ? ` and ${soonest.length - 1} more` : ""}, ${dueLabel(soonest[0].key).replace(/^To/, "to")}` : "Nothing coming up"),
    el("div", { class: "soon-day fin-tile", id: "fin-hours" }),
    el("div", { class: "soon-day fin-tile", id: "fin-hours-both" }),
  );
  renderHoursTile();

  const next = moneyMoves(todayKey, shiftKey(todayKey, 30));
  const due = ahead(next.filter((m) => !m.isIn));
  let left = data.cash ? cashNow() : 0;   // what there'd be after each one
  $("fin-next-total").textContent = due ? `${money(due)} to pay` : "";
  $("fin-next-empty").hidden = !!next.length;
  $("fin-next").replaceChildren(...next.map((m) => {
    let after = null;
    if (data.cash && m.key < from) after = "already counted";
    else if (data.cash) {
      left += m.isIn ? m.cents : -m.cents;
      after = el("span", { class: left < 0 ? "late" : "" }, `${money(left)} after`);
    }
    return el("div", { class: `soon-row fin-row${m.isIn ? " plus" : ""}`, color: typeOf(m.ev).color },
      el("i"), el("span", {}, m.ev.title), el("small", {}, dueLabel(m.key), after && ", ", after), el("b", {}, `${m.isIn ? "+" : ""}${money(m.cents)}`));
  }));

  renderSubs();
}

/* The balance: data.cash is null until it's typed in, then { amount, since }, where amount is what
   there was at the start of the day `since`. What's on the calendar from that day through today is
   added or taken off on top, so a payment counts on its day and editing today's events still works. */
const net = (moves) => moves.reduce((sum, m) => sum + (m.isIn ? m.cents : -m.cents), 0);
const cashNow = () => data.cash.amount + net(moneyMoves(data.cash.since, todayKey));
function setCash(cents) {
  data.cash = { amount: cents - net(moneyMoves(todayKey, todayKey)), since: todayKey };
  save();
  renderFinance();
}
function settleCash() {
  if (!data.cash || data.cash.since >= todayKey) return;
  data.cash = { amount: data.cash.amount + net(moneyMoves(data.cash.since, shiftKey(todayKey, -1))), since: todayKey };
  save();
}

// What there is, minus the bills over some days, and what that leaves. `short` is the first bill there
// wouldn't be enough for, counting the paydays before it.
function cashSum(days, label) {
  const now = cashNow(), today = [...new Set(moneyMoves(todayKey, todayKey).map((m) => m.ev.title))].join(" and ");
  const later = moneyMoves(shiftKey(todayKey, 1), shiftKey(todayKey, days));
  const due = later.filter((m) => !m.isIn), bills = total(due), pay = total(later.filter((m) => m.isIn)), safe = now - bills;
  let left = now;
  const short = later.find((m) => (left += m.isIn ? m.cents : -m.cents) < 0);
  const amount = el("button", { class: "cash-big", title: "Click to correct it", "aria-label": `You have ${money(now)}, click to correct`, onclick: () => editMoney(amount, now, setCash) }, money(now));
  return { short, left, parts: [
    el("div", {}, el("span", {}, "You have"), amount, today ? el("small", {}, `With today's ${today}`) : ""),
    el("i", { "aria-hidden": "true" }, "−"),
    el("div", { class: "bills" }, el("span", {}, `Bills, next ${label}`), el("b", { class: "cash-big" }, money(bills)),
      el("small", {}, due.length ? `${due.length} ${due.length === 1 ? "payment" : "payments"}` : "Nothing due")),
    el("i", { "aria-hidden": "true" }, "="),
    el("div", { class: short ? "safe short" : safe < 0 ? "" : "safe" }, el("span", {}, safe >= 0 ? "Safe to spend" : pay ? "Needed from your paydays" : "You'll be short"), el("b", { class: "cash-big" }, money(Math.abs(safe))),
      pay ? el("small", {}, `${money(pay)} coming in, not counted here`) : ""),
  ] };
}

let cashChange = 0;   // 1 while adding money, -1 while taking some off
function renderCash() {
  const asking = !data.cash || cashChange;
  const input = el("input", { class: "field", id: "cash-amount", inputmode: "decimal", maxlength: "14", placeholder: cashChange < 0 ? "$ spent" : cashChange ? "$ to add" : "$ amount",
    "aria-label": !data.cash ? "How much you have" : cashChange > 0 ? "Amount to add" : "Amount spent" });
  const form = (...kids) => el("form", { class: "cash-form", novalidate: true, autocomplete: "off", onsubmit: (e) => {
    e.preventDefault();
    const cents = typedMoney(input.value);
    if (!cents) { input.focus(); return toast("Type an amount, like 250."); }
    if (!data.cash) return setCash(cents);
    const before = data.cash, sign = cashChange;
    data.cash = { ...before, amount: before.amount + sign * cents };
    cashChange = 0;
    save();
    renderFinance();
    toast(`${sign > 0 ? "Added" : "Took off"} ${money(cents)}.`, "Undo", () => { data.cash = before; save(); renderFinance(); });
  } }, ...kids);
  $("cash-weeks").hidden = !data.cash;
  if (!data.cash) {
    return $("cash").replaceChildren(el("p", { class: "cash-ask" }, "How much money do you have right now?"), form(input, el("button", { type: "submit", class: "primary" }, "Save")));
  }

  const { parts, short, left } = cashSum(30, "30 days");
  $("cash-weeks").replaceChildren(...cashSum(14, "2 weeks").parts);
  const open = (sign) => { cashChange = sign; renderCash(); $("cash-amount")?.focus(); };
  input.onkeydown = (e) => { if (e.key === "Escape") open(0); };
  $("cash").replaceChildren(...parts,
    asking ? form(input, el("button", { type: "submit", class: "primary" }, cashChange > 0 ? "Add" : "Take off"),
      el("button", { type: "button", class: "icon-btn", title: "Cancel", "aria-label": "Cancel", onclick: () => open(0) }, icon("close")))
      : el("div", { class: "arrows" },
        el("button", { class: "round", title: "I spent some", "aria-label": "Take money off", onclick: () => open(-1) }, icon("minus")),
        el("button", { class: "round", title: "Add money", "aria-label": "Add money", onclick: () => open(1) }, icon("plus"))),
    short ? el("p", { class: "cash-warn" }, `Heads up: ${short.ev.title} on ${dueLabel(short.key).replace("Tomorrow", "tomorrow")} would leave you ${money(-left)} short.`) : "");
}

/* Work hours, in minutes: data.work is { rates, days, weeks, start }
     rates  [{ from, cents }]: the pay per hour from that week on, so a raise leaves earlier weeks alone
     days   minutes by date      weeks  minutes by the Monday a week starts on, when typed as one total
     start  the Monday of any Week 1: the widget shows two weeks, and moves on to the next two by itself
   It's only for looking up pay: nothing here goes into the balance. */
let workTab = null;     // 0 = Week 1, 1 = Week 2, null = whichever this week is
let workWhole = null;   // typing the whole week (true) or each day (false); null = however this week was typed

function typedHours(text, most) {
  const clean = text.trim().replace(/\s*h(ou)?rs?$|\s*h$/i, ""), m = /^(\d{1,3}):([0-5]\d)$/.exec(clean);
  const minutes = m ? +m[1] * 60 + +m[2] : /^\d{0,3}(\.\d+)?$/.test(clean) && clean ? Math.round(+clean * 60) : NaN;
  return !clean ? 0 : minutes <= most * 60 ? minutes : null;
}
const hoursText = (minutes) => String(Math.round(minutes / 60 * 100) / 100);
const hoursLabel = (minutes) => `${hoursText(minutes)} ${minutes === 60 ? "hour" : "hours"}`;
// A work week runs from Monday to Sunday
const mondayOf = (key) => shiftKey(key, -(weekday(key) + 6) % 7);
// The Monday of Week 1. At first, the week of a payday every two weeks is taken as a new Week 1,
// since pay usually comes the week after the two it's for. Without one, this week is Week 2.
function weekOne() {
  const now = mondayOf(todayKey), work = data.work;
  if (!work.start) {
    const payday = data.events.find((ev) => ev.repeat === "weekly" && ev.every === 2 && isMoneyIn(ev));
    work.start = payday ? mondayOf(payday.date) : shiftKey(now, -7);
    save();
  }
  return Math.round((fromKey(now) - fromKey(work.start)) / 6048e5) % 2 ? shiftKey(now, -7) : now;
}
const weekDays = (monday) => [0, 1, 2, 3, 4, 5, 6].map((i) => shiftKey(monday, i));
const weekMinutes = (monday) => data.work.weeks[monday] ?? weekDays(monday).reduce((sum, key) => sum + (data.work.days[key] || 0), 0);
const rateIn = (monday) => (data.work.rates.filter((r) => r.from <= monday).at(-1) || data.work.rates[0]).cents;
const weekPay = (monday) => Math.round(weekMinutes(monday) * rateIn(monday) / 60);

// How long the work shifts that started on a day were, once they're over
function shiftMinutes(key) {
  const d = new Date(), passed = Math.round((fromKey(todayKey) - fromKey(key)) / 864e5) * DAY + d.getHours() * 60 + d.getMinutes();
  return eventsOn(key).filter((ev) => !ev.allDay && ev.end <= passed && (/\b(work|shift)\b/i.test(ev.title) || /^work$/i.test((typeOf(ev).label || "").trim())))
    .reduce((sum, ev) => sum + ev.end - ev.start, 0);
}

// The hours and pay of this week, and of Week 1 and Week 2 together
function renderHoursTile() {
  const first = weekOne(), fill = (id, name, weeks, none) => {
    const minutes = weeks.reduce((sum, monday) => sum + weekMinutes(monday), 0);
    $(id).replaceChildren(el("span", {}, name), el("b", {}, hoursText(minutes)),
      el("small", {}, data.work.rates.length && minutes ? `${money(weeks.reduce((sum, monday) => sum + weekPay(monday), 0))} after taxes` : none));
  };
  fill("fin-hours", "Hours this week", [mondayOf(todayKey)], "Monday to Sunday");
  fill("fin-hours-both", "Hours both weeks", [first, shiftKey(first, 7)], "Week 1 and Week 2");
}

const shortDate = (key) => { const d = fromKey(key); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };
function renderWork() {
  const work = data.work, first = weekOne(), now = mondayOf(todayKey);
  const tab = workTab ?? (first === now ? 0 : 1), monday = shiftKey(first, tab * 7);
  const whole = workWhole ?? work.weeks[monday] !== undefined;
  const redraw = () => { save(); renderWork(); renderHoursTile(); };

  // The pay per hour, from this week on. A click turns it into a box.
  const pay = work.rates.length ? rateIn(monday) : 0;
  const rate = el("button", { class: "work-rate", title: pay ? "Click to change your pay, after taxes" : "What you make an hour, after taxes", onclick: () => editMoney(rate, pay, (cents) => {
    if (!cents) return;
    work.rates = [...work.rates.filter((r) => r.from !== monday), { from: monday, cents }].sort((a, b) => a.from.localeCompare(b.from));
    redraw();
  }) }, pay ? `${money(pay)}/hr` : "Add pay");
  const reset = el("button", { class: "quiet work-reset", onclick: () => {
    if (!weekMinutes(monday)) return toast(`Week ${tab + 1} is already empty.`);
    const before = { days: { ...work.days }, weeks: { ...work.weeks } };
    for (const key of weekDays(monday)) delete work.days[key];
    delete work.weeks[monday];
    workWhole = whole;
    redraw();
    toast(`Cleared Week ${tab + 1}.`, "Undo", () => { Object.assign(work, before); redraw(); }, 10000);
  } }, `Reset Week ${tab + 1}`);
  const open = () => whole ? [] : weekDays(monday).filter((key) => key <= todayKey && work.days[key] === undefined && shiftMinutes(key));
  const fill = el("button", { onclick: () => {
    for (const key of open()) work.days[key] = shiftMinutes(key);
    delete work.weeks[monday];
    redraw();
  } }, "Fill in from my shifts");
  const change = el("button", { onclick: () => {
    workWhole = !whole;
    const typedWhole = work.weeks[monday];
    if (!whole || typedWhole === undefined) return renderWork();
    // Back to single days: the week's own total goes, so what's in the boxes is what's added up
    delete work.weeks[monday];
    redraw();
    toast(`Took off the ${hoursLabel(typedWhole)} for the whole week.`, "Undo", () => { work.weeks[monday] = typedWhole; workWhole = null; redraw(); }, 10000);
  } }, whole ? "Type each day" : "Type the whole week");
  const made = el("p", { class: "work-made", role: "status" });
  const sum = () => {
    fill.hidden = !open().length;
    made.replaceChildren(...(pay ? [el("b", {}, money(weekPay(monday))), ` after taxes in Week ${tab + 1}`] : ["Click Add pay to see what you make"]));
  };
  const box = (minutes, most, label, keep) => {
    const input = el("input", { class: "field", inputmode: "decimal", maxlength: "9", placeholder: "0", "aria-label": label });
    input.value = minutes ? hoursText(minutes) : "";
    input.onfocus = () => input.select();
    input.onkeydown = (e) => { if (e.key === "Enter") input.blur(); };
    input.onchange = () => {
      const typed = typedHours(input.value, most);
      if (typed === null) toast("Type hours like 8, 7.5 or 7:30.");
      else { minutes = typed; keep(input.value.trim() ? typed : undefined); save(); sum(); renderHoursTile(); }
      input.value = minutes ? hoursText(minutes) : "";
    };
    return input;
  };
  const put = (list, key, minutes) => { if (minutes === undefined) delete list[key]; else list[key] = minutes; };
  $("work").replaceChildren(
    el("div", { class: "soon-head work-head" }, el("div", {}, el("b", {}, "Work hours"), rate),
      el("div", { class: "segment", role: "group", "aria-label": "Which week" }, ...[0, 1].map((i) =>
        el("button", { "aria-pressed": String(i === tab), title: `${shortDate(shiftKey(first, i * 7))} – ${shortDate(shiftKey(first, i * 7 + 6))}`, onclick: () => { workTab = i; workWhole = null; renderWork(); } }, `Week ${i + 1}`)))),
    whole ? el("div", { class: "work-whole" }, box(weekMinutes(monday), 168, "Hours in the whole week", (m) => put(work.weeks, monday, m)), el("span", {}, "hours in the whole week"))
      : el("div", { class: "work-days" }, ...weekDays(monday).map((key) => el("label", { class: key === todayKey ? "now" : "" }, el("small", {}, DAYS[weekday(key)].slice(0, 3)),
        box(work.days[key], 24, `Hours on ${DAYS[weekday(key)]}`, (m) => { put(work.days, key, m); delete work.weeks[monday]; })))),
    made,
    el("div", { class: "work-links" }, reset, fill, change));
  sum();
}

// The subscriptions still running, one line per name, with what they come to in an average month
// and in this year only. One without a repeat, copied from day to day, counts as monthly.
function renderSubs() {
  const groups = new Map();
  for (const ev of data.events.filter((x) => x.sub && !(amountIn(x.note) && isMoneyIn(x)))) {
    const name = ev.title.trim().toLowerCase();
    groups.set(name, [...(groups.get(name) || []), ev]);
  }
  const perYear = (ev) => ({ daily: 365, weekly: 52 * repeatDays(ev).length, monthly: 12, yearly: 1 })[ev.repeat] / (ev.every || 1);
  const subs = [...groups.values()].map((events) => {
    const ahead = events.map((ev) => ({ ev, next: datesOf(ev, todayKey, shiftKey(todayKey, 400 * (ev.every || 1)))[0] })).filter((x) => x.next)
      .sort((a, b) => a.next.localeCompare(b.next));
    const repeats = ahead.filter((x) => x.ev.repeat).map((x) => x.ev);
    const yearly = repeats.length ? repeats.reduce((sum, ev) => sum + amountIn(ev.note) * perYear(ev), 0) : ahead.length ? amountIn(ahead[0].ev.note) * 12 : 0;
    return { events, ...ahead[0], yearly, repeat: repeats[0] };
  }).filter((x) => x.next).sort((a, b) => a.next.localeCompare(b.next));

  const year = todayKey.slice(0, 4), thisYear = total(moneyMoves(`${year}-01-01`, `${year}-12-31`, subs.flatMap((x) => x.events)));
  $("fin-subs-total").textContent = subs.length ? `${money(Math.round(subs.reduce((sum, x) => sum + x.yearly, 0) / 12))} a month, ${money(thisYear)} in ${year}` : "";
  $("fin-subs-empty").hidden = !!subs.length;
  $("fin-subs").replaceChildren(...subs.map(({ ev, next, repeat }) => {
    const cents = amountIn(ev.note), day = dueLabel(next).replace(/^To/, "to");
    return el("div", { class: "soon-row fin-row", color: typeOf(ev).color },
      el("i"), el("span", {}, ev.title), el("small", {}, repeat ? `${repeatLabel(repeat)}, next ${day}` : `Next ${day}`),
      cents ? el("b", {}, money(cents)) : el("b", { class: "no-price" }, "No price yet"));
  }));
}

function typedMoney(text) {
  const clean = text.replace(/[$,\s]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(clean) ? Math.round(+clean * 100) : null;
}
// Turns an amount into a box for typing another one. Enter or clicking away keeps it, Esc doesn't.
function editMoney(button, cents, keepIt) {
  const input = el("input", { class: button.className, inputmode: "decimal", maxlength: "14", "aria-label": "Amount" });
  input.value = (cents / 100).toFixed(cents % 100 ? 2 : 0);
  const was = input.value;
  let open = true;
  const finish = (keep) => {
    if (!open) return;
    open = false;
    const typed = typedMoney(input.value);
    input.replaceWith(button);
    if (keep && typed !== null && input.value !== was) keepIt(typed);
  };
  input.onblur = () => finish(true);
  input.onkeydown = (e) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    finish(e.key === "Enter");
  };
  button.replaceWith(input);
  input.select();
}
/* ---------- Event types ---------- */

$("types-done").onclick = () => $("types").hidePopover();

// One row per palette color: the color, and a box for what it means.
function renderTypes() {
  $("type-list").replaceChildren(...data.types.map((t) => {
    const name = el("input", { class: "field", maxlength: "24", placeholder: "Add meaning", spellcheck: "true", "aria-label": `What ${t.name} means`, autocomplete: "off" });
    name.value = t.label;
    name.oninput = () => { t.label = name.value.trim(); save(); };
    name.onkeydown = (e) => { if (e.key === "Enter") name.blur(); };
    return el("div", { class: "type-row" }, el("i", { class: "swatch", color: t.color }), name);
  }));
}
$("types").addEventListener("beforetoggle", (e) => { if (e.newState === "open") renderTypes(); });

/* ---------- Settings ---------- */

function applySettings() {
  if (!THEMES[data.settings.theme]) data.settings.theme = "navy";
  document.documentElement.dataset.theme = data.settings.theme;
  for (const b of $("themes").children) b.setAttribute("aria-pressed", String(b.dataset.theme === data.settings.theme));
}
$("themes").append(...Object.entries(THEMES).map(([key, label]) =>
  el("button", {
    "data-theme": key, title: label, "aria-label": label,
    onclick: () => { data.settings.theme = key; save(); applySettings(); },
  })));
$("set-name").value = data.settings.name;
$("set-name").oninput = (e) => { data.settings.name = e.target.value; save(); renderHeader(); };
$("settings").addEventListener("beforetoggle", applySettings);

/* Installing. On Windows the button downloads DAWN-Setup.exe, whose app adds DAWN-App to the browser's name.
   On other devices, Edge and Chrome hand over their own install window, which the button opens.
   Anywhere else, the button says how to get it. */
let installer = null;
const asApp = matchMedia("(display-mode: standalone)");
const onWindows = /Windows NT/.test(navigator.userAgent);
function showInstall() {
  $("set-install").hidden = asApp.matches || navigator.standalone === true || /DAWN-App/.test(navigator.userAgent);
  $("download-btn").hidden = !onWindows;
  $("install-btn").hidden = onWindows;
}
$("download-btn").onclick = () => installHint("When it's downloaded, open DAWN-Setup.exe. If Windows says it protected your PC, press More info, then Run anyway. It says that about new apps it hasn't seen before.");
function installHint(text) { $("install-hint").textContent = text; $("install-hint").hidden = !text; }
function howToInstall() {
  if (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "In Safari, press Share, then Add to Home Screen.";
  if (navigator.userAgentData && location.protocol === "https:") return "If DAWN is already installed, open it from your apps. If not, look for Install in your browser's menu.";
  return "Open rainb00ts.github.io/dawn in Edge or Chrome, then press Install DAWN there.";
}
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installer = e; installHint(""); });
addEventListener("appinstalled", () => { installer = null; installHint("DAWN is installed. You can open it from your apps."); });
asApp.addEventListener("change", showInstall);
$("install-btn").onclick = () => {
  if (!installer) { installHint(howToInstall()); return; }
  installer.prompt();
  installer = null;   // each one only works once. The browser sends another if it's turned down.
};
showInstall();


/* ---------- Toast ---------- */

let toastTimer;
function toast(text, action, onAction, ms = 6000) {
  const box = $("toast");
  box.replaceChildren(text);
  if (action) box.append(el("button", { onclick: () => { box.hidden = true; onAction(); } }, action));
  box.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => { box.hidden = true; }, ms);   // 0 keeps it up until hidden
}

/* ---------- Pull down to refresh (touch screens) ----------
   Loads the newest version of the app and, when signed in, what changed on other devices. */

const BACK_TO = "dawn-back-to";   // the page you were on, kept only until the app has loaded again
const PULL_READY = 64;            // how far down the circle has to come before letting go refreshes

// Text that isn't saved yet, which loading again would lose
function halfTyped() {
  if (editingTask || document.activeElement.matches("textarea")) return true;
  return [...document.querySelectorAll("form .field")].some((f) => f.value && !f.closest("dialog"));
}
function refresh() {
  document.activeElement.blur();   // boxes that save when you leave them
  const view = document.querySelector("[data-view][aria-current]")?.dataset.view;
  try { sessionStorage.setItem(BACK_TO, JSON.stringify({ view, viewYear, viewMonth, selected })); } catch { /* opens on the calendar instead */ }
  location.reload();
}
function goBackTo() {
  let was = null;
  try { was = JSON.parse(sessionStorage.getItem(BACK_TO)); sessionStorage.removeItem(BACK_TO); } catch { /* start as usual */ }
  if (!was || ![...document.querySelectorAll("[data-view]")].some((b) => b.dataset.view === was.view)) return "calendar";
  ({ viewYear, viewMonth, selected } = was);
  return was.view;
}

if (matchMedia("(pointer: coarse)").matches) {
  const circle = $("pull");
  let pull = null;   // { x, y, on, by } while a finger is down that could be pulling
  const place = (by) => {
    circle.style.translate = `0 ${by}px`;
    circle.firstElementChild.style.rotate = `${by * 3}deg`;
    circle.classList.toggle("ready", by >= PULL_READY);
  };
  const letGo = () => { pull = null; circle.classList.remove("on"); place(0); };

  document.addEventListener("touchstart", (e) => {
    if (pull) letGo();
    if (e.touches.length > 1 || scrollY > 0 || circle.classList.contains("going")) return;
    if (arranging || placing || document.querySelector("dialog[open], :popover-open") || e.target.closest(".rail")) return;
    for (let n = e.target; n instanceof Element; n = n.parentElement) if (n.scrollTop > 0) return;   // a list inside the page has its own scrolling
    pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, by: 0 };
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!pull) return;
    const down = e.touches[0].clientY - pull.y, across = Math.abs(e.touches[0].clientX - pull.x);
    if (!pull.on) {
      if (Math.max(Math.abs(down), across) < 8) return;   // still just a tap
      if (down < across) { pull = null; return; }         // going up or sideways
      pull.on = true;
      circle.classList.add("on");
    }
    if (e.cancelable) e.preventDefault();
    pull.by = clamp(down / 2, 0, 96);
    place(pull.by);
  }, { passive: false });
  document.addEventListener("touchend", () => {
    if (!pull) return;
    const go = pull.by >= PULL_READY;
    if (go && !halfTyped()) {
      pull = null;
      circle.classList.remove("on");
      circle.classList.add("going");
      place(PULL_READY);
      setTimeout(refresh, 400);   // long enough to see it happen
      return;
    }
    letGo();
    if (go) toast("Finish or clear what you're typing first, then pull down again.");
  });
  document.addEventListener("touchcancel", () => { if (pull) letGo(); });
}

/* ---------- Start ---------- */

$("weekdays").append(...DAYS.map((d) => el("span", {}, d)));
function shortenWeekdays() {
  const narrow = innerWidth <= 720;
  [...$("weekdays").children].forEach((s, i) => { s.textContent = narrow ? DAYS[i].slice(0, 3) : DAYS[i]; });
}
addEventListener("resize", shortenWeekdays);
shortenWeekdays();

// Puts the holidays on the calendar, one time only.
function addHolidays() {
  if (data.settings.holidaysAdded) return;
  data.settings.holidaysAdded = true;
  // Their type: one already named that, otherwise a color no event uses, unless you gave it a name of your own
  const used = new Set(data.events.map((e) => e.type));
  const untouched = (t) => !t.label || DEFAULT_TYPES.some((d) => d.id === t.id && d.label === t.label);
  const order = ["Pink", "Green", "Blue", "Red", "Yellow", "Orange"];
  const free = data.types.filter((t) => !used.has(t.id) && untouched(t))
    .sort((a, b) => !!a.label - !!b.label || order.indexOf(a.name) - order.indexOf(b.name));
  const named = data.types.find((t) => /^holidays?$/i.test(t.label));
  const type = named || free[0] || data.types.find((t) => t.name === "Pink");
  const before = type.label;
  if (!named) type.label = free.length || !before ? "Holidays" : `${before}, Holidays`;

  const year = fromKey(todayKey).getFullYear() - 1;   // from last year, so the past months have them too
  const have = new Set(data.events.map((e) => e.title.toLowerCase()));
  const added = HOLIDAYS.filter((h) => !have.has(h.title.toLowerCase())).map(({ title, on, note = "" }) => ({
    id: uid(), title, type: type.id, note, link: "", allDay: true, start: 0, end: DAY,
    date: Array.isArray(on) ? `${year}-${pad(on[0])}-${pad(on[1])}` : ruleDate(on, year),
    repeat: "yearly", every: 1, days: [], until: "", count: 0, skip: [], series: "", ...(Array.isArray(on) ? {} : { moves: on }),
  }));
  data.events.push(...added);
  const ids = new Set(added.map((e) => e.id));
  toast(`Added ${added.length} holidays. They repeat every year.`, "Undo", () => {
    data.events = data.events.filter((e) => !ids.has(e.id));
    type.label = before;
    save();
    render();
  }, 15000);
}

applySettings();
addHolidays();
showView(goBackTo());
render();
save();

if (cleared.length) {
  toast(`Removed all ${cleared.length} events.`, "Undo", () => { data.events.push(...cleared); save(); render(); }, 30000);
}

// Keep "today" and the greeting right if the app stays open past midnight.
function checkToday() {
  const now = toKey(new Date());
  if (now === todayKey) {
    renderHeader();
    updateMeters();
    document.querySelector(".today-tag use")?.setAttribute("href", `#i-${skyIcon()}`);
    return;
  }
  // Follow into a new month, but only if the old today's month is the one on screen.
  const old = fromKey(todayKey), next = fromKey(now);
  if (old.getMonth() === viewMonth && old.getFullYear() === viewYear) {
    viewMonth = next.getMonth();
    viewYear = next.getFullYear();
  }
  if (selected === todayKey) selected = now;
  todayKey = now;
  render();
  if (!editingTask && !document.activeElement.closest(".note")) renderTodo();
  habitsAgo = 0;
  if (!document.activeElement.closest("#habits input")) renderHabits();
}
setInterval(checkToday, 15000);
// Timers pause while the computer sleeps or the tab is in the background.
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkToday(); });
addEventListener("focus", checkToday);

// Online, the app can be installed and opens without internet. The copy on the computer doesn't need it.
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
