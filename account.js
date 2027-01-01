"use strict";

/* Accounts and syncing. The app works the same without an account: everything is saved on the
   device, and signing in adds a copy that follows you to your other devices.

   `sync` is saved together with the calendar:
     uid, email  whose account this device is on
     base        the calendar as the account and this device last agreed on it
     rev         which version of the account's copy that was
     out         true after signing out and keeping the calendar here
   Comparing with `base` shows what changed here and what changed elsewhere, so both are kept. */

/* ---------- Putting two copies together ---------- */

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const copyOf = (v) => JSON.parse(JSON.stringify(v));
function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  return isObj(a) && isObj(b) && [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}
const keyOf = (x) => isObj(x) ? x.id ?? x.from : x;   // work rates have no id, only the day they start
// When an event was moved on both devices, one of them decides all of this, so it can't end before it starts
const TIMING = ["date", "start", "end", "allDay", "repeat", "every", "days", "until", "count", "moves"];

// What changed on only one side is kept. If both changed the same thing, this device wins,
// and something deleted on one side but edited on the other stays.
function merge(base, mine, theirs, name = "") {
  if (same(mine, theirs) || same(base, theirs)) return mine;
  if (same(base, mine)) return theirs;
  if (Array.isArray(mine) && Array.isArray(theirs) && name !== "railOrder") {
    const byKey = (list) => new Map((Array.isArray(list) ? list : []).map((x) => [keyOf(x), x]));
    const was = byKey(base), here = byKey(mine), there = byKey(theirs), out = [];
    for (const key of new Set([...there.keys(), ...here.keys()])) {
      if (here.has(key) && there.has(key)) out.push(merge(was.get(key), here.get(key), there.get(key), name));
      else {
        const one = here.has(key) ? here.get(key) : there.get(key);
        if (!was.has(key) || !same(was.get(key), one)) out.push(one);
      }
    }
    return out;
  }
  if (isObj(mine) && isObj(theirs)) {
    const out = {};
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = merge(base?.[key], mine[key], theirs[key], key);
      if (value !== undefined) out[key] = value;
    }
    if (name === "events") {
      const moved = (ev) => TIMING.some((key) => !same(ev[key], base?.[key]));
      if (moved(mine) && moved(theirs)) for (const key of TIMING) { if (mine[key] === undefined) delete out[key]; else out[key] = mine[key]; }
    }
    return out;
  }
  return mine === undefined ? theirs : mine;
}

// Runs something as if `other` were the calendar on screen
function withData(other, run) {
  const keep = data;
  data = other;
  try { return run(); } finally { data = keep; }
}
// The balance is a running total, so what was added and taken off on both sides counts
function mergeAll(base, mine, theirs) {
  const out = merge(base, mine, theirs);
  if (out === mine || out === theirs || !base?.cash || !mine.cash || !theirs.cash) return out;
  const [was, here, there] = [base, mine, theirs].map((d) => withData(d, cashNow));
  const today = withData(out, () => net(moneyMoves(todayKey, todayKey)));
  return { ...out, cash: { amount: here + there - was - today, since: todayKey } };
}

// Changes `into` to match `from` while keeping the same objects, since buttons on the page hold on to them
function patch(into, from) {
  if (Array.isArray(from)) {
    const had = new Map(into.filter(isObj).map((x) => [keyOf(x), x]));
    into.splice(0, into.length, ...from.map((x) => isObj(x) && had.has(keyOf(x)) ? patch(had.get(keyOf(x)), x) : x));
    return into;
  }
  for (const key of Object.keys(into)) if (!(key in from)) delete into[key];
  for (const [key, value] of Object.entries(from)) {
    const both = (isObj(value) && isObj(into[key])) || (Array.isArray(value) && Array.isArray(into[key]));
    into[key] = both ? patch(into[key], value) : value;
  }
  return into;
}

/* ---------- Signing in on a device that already has something on it ---------- */

// A holiday the app put there by itself
const isStarter = (ev) => ev.repeat === "yearly" && ev.allDay && !ev.link && !ev.until && !(ev.skip || []).length
  && HOLIDAYS.some((h) => h.title === ev.title && (h.note || "") === (ev.note || ""));

// The account's calendar plus what's only on this device
function addGuest(account, guest) {
  const out = copyOf(account), here = copyOf(guest), ids = new Map();
  const sign = (ev) => JSON.stringify([ev.title.trim().toLowerCase(), ev.date, ev.start, ev.end, !!ev.allDay, ev.repeat || "", ev.every || 1]);
  const known = new Map(out.events.map((ev) => [sign(ev), ev.id])), taken = new Set(out.events.map((ev) => ev.id));
  const events = here.events.filter((ev) => {
    if (isStarter(ev) && out.settings.holidaysAdded) return false;
    if (known.has(sign(ev))) { ids.set(ev.id, known.get(sign(ev))); return false; }
    return !taken.has(ev.id);
  });
  for (const ev of events) {
    // The same color means the same type
    const mine = here.types.find((t) => t.id === ev.type), theirs = mine && out.types.find((t) => t.name === mine.name);
    if (theirs) { ev.type = theirs.id; theirs.label ||= mine.label; }
    if (ids.has(ev.series)) ev.series = ids.get(ev.series);
    out.events.push(ev);
  }

  for (const p of here.projects) {
    const match = out.projects.find((x) => x.id === p.id || sameName(x.name, p.name));
    if (match) ids.set(p.id, match.id); else out.projects.push(p);
  }
  for (const t of here.tasks) {
    const project = ids.get(t.project) ?? t.project;
    if (!out.tasks.some((x) => x.id === t.id || (x.project === project && sameName(x.title, t.title) && (x.due || "") === (t.due || "")))) out.tasks.push({ ...t, project });
  }
  for (const h of here.habits) {
    const match = out.habits.find((x) => x.id === h.id || sameName(x.name, h.name));
    if (match) match.days = [...new Set([...match.days, ...h.days])]; else out.habits.push(h);
  }
  out.habitDays = [...new Set([...out.habitDays, ...here.habitDays])];
  out.debts.push(...here.debts.filter((d) => !out.debts.some((x) => x.id === d.id)));
  out.cash ||= here.cash;
  out.spent = { ...here.spent, ...out.spent };
  if (!out.work.rates.length) out.work.rates = here.work.rates;
  out.work = { ...here.work, ...out.work, days: { ...here.work.days, ...out.work.days }, weeks: { ...here.work.weeks, ...out.work.weeks } };
  out.settings.name ||= here.settings.name;
  return out;
}

// "2 events, 1 project and your balance": what addGuest brought in, or "" for nothing worth asking about
function listAdded(account, all) {
  const more = (key, one) => { const n = all[key].length - account[key].length; return n > 0 ? `${n} ${one}${n === 1 ? "" : "s"}` : ""; };
  const list = [
    more("events", "event"), more("projects", "project"), more("tasks", "task"), more("habits", "habit"),
    !account.cash && all.cash ? "your balance" : "",
    !same({ ...account.work, start: 0 }, { ...all.work, start: 0 }) ? "your work hours" : "",
    same(account.habits, all.habits) || all.habits.length > account.habits.length ? "" : "days you checked off habits",
  ].filter(Boolean);
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0] || "";
}

/* ---------- Syncing ---------- */

let user = null;          // who is signed in
let stopWatching = null;
let pushing = false;
let waiting = null;       // a newer copy from the account that isn't on screen yet
let pushTimer = 0, applyTimer = 0, retryTimer = 0, tries = 0;
let syncState = "saving", syncProblem = "";
let started = null;       // set once Firebase has been asked who is signed in

const active = () => !!user && !!sync && !sync.out && sync.uid === user.uid;
const unsynced = () => !sync?.base || !same(copyOf(data), sync.base);

function setState(state, problem = "") {
  syncState = state;
  syncProblem = problem;
  showStatus();
}
function schedulePush(ms = 1500) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, ms);
}
onSaved = () => { if (active()) schedulePush(); };

const timed = (promise, ms = 20000) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("Took too long"), { code: "unavailable" })), ms))]);
const isOffline = (error) => !navigator.onLine || /unavailable|deadline|network|dynamically imported|import|fetch/i.test(`${error.code || ""} ${error.code ? "" : error.message}`);

// Sends what changed here, on top of whatever the account has by now
async function push() {
  clearTimeout(pushTimer);
  if (!active()) return;
  if (pushing) return schedulePush(400);
  if (!unsynced()) { if (!waiting) setState("synced"); return; }
  if (!navigator.onLine) return setState("offline");
  const uid = user.uid, mine = copyOf(data), base = sync.base;
  pushing = true;
  setState("saving");
  try {
    const doc = await timed(cloud.update(uid, (now) => {
      if (!now) { if (base) throw Object.assign(new Error("No copy in the account"), { code: "gone" }); return JSON.stringify(mine); }
      const raw = JSON.parse(now.data), theirs = fit(raw), next = mergeAll(base || undefined, mine, theirs);
      // raw first, so anything saved by a newer version of the app isn't lost
      return same(next, theirs) ? null : JSON.stringify({ ...raw, ...copyOf(next) });
    }));
    pushing = false;
    tries = 0;
    if (!active() || user.uid !== uid) return;
    // The account now includes everything that was here when this started
    sync.base = mine;
    sync.rev = doc.rev - 1;
    take(doc);
  } catch (error) {
    pushing = false;
    syncFailed(error);
  }
}

function syncFailed(error) {
  if (!active()) return;
  if (error.code === "gone") return accountGone();
  clearTimeout(retryTimer);
  retryTimer = setTimeout(push, Math.min(60000, 5000 * 2 ** tries++));
  if (isOffline(error)) return setState("offline");
  console.warn("Sync:", error);
  setState("problem", /invalid-argument|too big|exceeds/i.test(`${error.code} ${error.message}`)
    ? "Your calendar has gotten too big to sync. It's still saved on this device."
    : "Syncing isn't working right now. Your changes are saved on this device. If this stays, sign out and back in.");
}

// A copy from the account arrived
function take(doc) {
  if (!active()) return;
  if (!doc) { if (sync.rev > 0) accountGone(); return; }
  if (doc.rev > sync.rev && (!waiting || doc.rev >= waiting.rev)) waiting = doc;
  applyWaiting();
}

// Don't change the page under someone who's typing or has a window open
const KEEPS_FOCUS = ["search", "set-name", "project-name", "habit-name"];   // these stay as they are when the page is redrawn
function inTheMiddle() {
  if (placing || arranging || drag || editor.open || custom.open) return true;
  const box = document.activeElement;
  if (!box?.matches("input:not([type=checkbox], [type=radio]), textarea, select") || box.closest("#account")) return false;
  return !KEEPS_FOCUS.includes(box.id) && !(box.closest(".todo-add") && !box.value);
}

function applyWaiting() {
  clearTimeout(applyTimer);
  if (!active() || pushing) return;
  if (!waiting) { if (!unsynced()) setState("synced"); return; }
  if (inTheMiddle()) { applyTimer = setTimeout(applyWaiting, 800); return; }
  const theirs = fit(JSON.parse(waiting.data)), mine = copyOf(data), next = mergeAll(sync.base || undefined, mine, theirs);
  sync.base = copyOf(theirs);
  sync.rev = waiting.rev;
  waiting = null;
  if (same(mine, next)) store(); else show(next);
  if (unsynced()) schedulePush(300); else setState("synced");
}

// Puts a calendar on the screen and saves it here
function show(next) {
  patch(data, copyOf(next));
  store();
  const adding = document.activeElement?.closest(".todo-add[data-project]")?.dataset.project;
  applySettings();
  applyRailOrder();
  if (document.activeElement !== $("set-name")) $("set-name").value = data.settings.name;
  render();
  if (!$("view-todo").hidden) { renderTodo(); if (adding) $("projects").querySelector(`form[data-project="${adding}"] input`)?.focus(); }
  if (!$("view-habits").hidden) renderHabits();
  if ($("types").matches(":popover-open") && !document.activeElement.closest("#types input")) renderTypes();
}

// The account's copy is missing. Another device may be deleting the account right now, so wait a little first.
let goneTimer = 0;
function accountGone() {
  clearTimeout(goneTimer);
  goneTimer = setTimeout(async () => {
    if (!active()) return;
    try {
      if (await cloud.stillThere()) { sync.base = null; sync.rev = 0; waiting = null; return push(); }
      sync = null;
      store();
      await cloud.signOut();
      toast("This account was deleted. Your calendar is still on this device.");
    } catch (error) { syncFailed(error); }
  }, 10000);
}

async function watch() {
  stopWatching?.();
  stopWatching = null;
  const uid = user.uid;
  try {
    const stop = await cloud.watch(uid, take, syncFailed);
    if (active() && user.uid === uid && !stopWatching) stopWatching = stop; else stop();
  } catch (error) { syncFailed(error); }
}

/* ---------- Signing in and out ---------- */

// Firebase says who is signed in
async function onUser(now) {
  stopWatching?.();
  stopWatching = null;
  waiting = null;
  user = now;
  if (!user) {
    if (sync && !sync.out) { sync.out = true; store(); }
    return showStatus();
  }
  if (sync?.uid === user.uid) {
    sync.out = false;
    sync.email = user.email;
    store();
    setState(navigator.onLine ? "saving" : "offline");
    push();   // anything changed here while it was closed or offline
    watch();
    if (box.open) openAccount("me");
    return;
  }
  // First time this account is used here
  setState("saving");
  let doc;
  try { doc = await timed(cloud.read(user.uid)); }
  catch {
    await cloud.signOut().catch(() => {});
    return openAccount("in", "Couldn't reach your account. Check your internet and try again.");
  }
  if (!user || user.uid !== now.uid) return;
  if (!doc) {   // a new account starts with what's on this device
    joinAccount(null, data);
    openAccount("me");
    return toast("Your account is ready, and your calendar is in it.");
  }
  const theirs = fit(JSON.parse(doc.data)), all = addGuest(theirs, data), added = listAdded(theirs, all);
  if (added) return openAccount("join", "", { doc, theirs, all, added });
  joinAccount(doc, theirs);
  openAccount("me");
}
function joinAccount(doc, next) {
  sync = { uid: user.uid, email: user.email, rev: doc ? doc.rev : 0, base: doc ? fit(JSON.parse(doc.data)) : null, out: false };
  show(next);
  setState("saving");
  push();
  watch();
}

// Ask Firebase who is signed in, only once and only when it's needed
const startCloud = () => started ||= cloud.start(onUser).catch((error) => { started = null; throw error; });
function startIfSignedIn() {
  if (!sync || sync.out || started) return;
  startCloud().catch(() => setState("offline"));
}

async function signOut(remove) {
  if (unsynced()) {
    for (let i = 0; i < 20 && navigator.onLine && unsynced(); i++) { if (!pushing) await push(); await new Promise((done) => setTimeout(done, 250)); }
    if (remove && unsynced()) throw Object.assign(new Error(), { text: "Some changes haven't synced yet. Check your internet and try again, so they aren't lost." });
  }
  stopWatching?.();
  stopWatching = null;
  if (remove) {
    sync = null;
    await cloud.signOut();
    forget();
    return;
  }
  sync.out = true;
  store();
  await cloud.signOut();
}
// Clears this device and starts over as a new guest
function forget() {
  store = () => {};
  for (const key of Object.keys(localStorage)) if (key.startsWith(STORE)) localStorage.removeItem(key);
  location.reload();
}
// Another tab cleared the device
addEventListener("storage", (e) => { if (e.key === STORE && e.newValue === null) { store = () => {}; location.reload(); } });

async function deleteAccount(password) {
  await cloud.checkPassword(password);
  stopWatching?.();
  stopWatching = null;
  const was = sync;
  sync = null;
  try { await cloud.deleteAccount(); store(); }
  catch (error) { sync = { ...was, base: null, rev: 0 }; store(); push(); watch(); throw error; }
}

/* ---------- The account window ---------- */

const box = $("account");
const PROBLEMS = [
  [/email-already-in-use/, "That email already has an account. Sign in instead."],
  [/invalid-credential|invalid-login|wrong-password|user-not-found/, "That email and password don't match."],
  [/invalid-email|missing-email/, "Type your full email, like name@example.com."],
  [/missing-password/, "Type your password."],
  [/weak-password|password-does-not/, "Pick a longer password, at least 8 characters."],
  [/too-many-requests/, "Too many tries. Wait a few minutes, then try again."],
  [/user-disabled/, "This account has been turned off."],
];
const explain = (error) => error.text || PROBLEMS.find(([code]) => code.test(error.code))?.[1]
  || (isOffline(error) ? "Can't connect. Check your internet and try again." : "Something went wrong. Try again in a moment.");

function statusText() {
  return { saving: "Syncing…", synced: "Synced. Changes show up on your other devices.", problem: syncProblem,
    offline: "You're offline. Changes are saved here and sync when you're back online." }[syncState];
}
function showStatus() {
  const signedIn = !!sync && !sync.out;
  const line = $("account-status");
  if (line) line.textContent = statusText();
  $("set-account").replaceChildren(
    el("span", {}, signedIn ? sync.email : "Sign in or create account"),
    el("small", {}, !signedIn ? "See your calendar on all your devices" : { saving: "Syncing…", synced: "Synced", offline: "Offline", problem: "Not syncing" }[syncState]));
  const label = signedIn ? "Sign out" : "Sign in";
  $("signout-btn").title = label;
  $("signout-btn").setAttribute("aria-label", label);
  $("avatar-btn").title = signedIn ? sync.email : "Account";
}

// Runs what a button or form does, with its errors shown in the window
async function attempt(button, run) {
  const error = $("account-error"), text = button.textContent;
  error.hidden = true;
  button.disabled = true;
  button.textContent = "One moment…";
  try { await run(); }
  catch (problem) { error.textContent = explain(problem); error.hidden = false; }
  button.disabled = false;
  button.textContent = text;
}

let typedEmail = "";
const emailBox = () => {
  const input = el("input", { class: "field", type: "email", id: "ac-email", name: "email", autocomplete: "username", autocapitalize: "none", spellcheck: "false", oninput: () => { typedEmail = input.value.trim(); } });
  input.value = typedEmail;
  return el("div", {}, el("label", { for: "ac-email" }, "Email"), input);
};
const passwordBox = (fresh) => {
  const input = el("input", { class: "field", type: "password", id: "ac-password", name: "password", autocomplete: fresh ? "new-password" : "current-password" });
  const peek = el("button", { type: "button", class: "ac-peek", onclick: () => {
    input.type = input.type === "password" ? "text" : "password";
    peek.textContent = input.type === "password" ? "Show" : "Hide";
  } }, "Show");
  return el("div", {}, el("label", { for: "ac-password" }, "Password"), el("div", { class: "ac-password" }, input, peek), fresh ? el("small", { class: "hint" }, "At least 8 characters") : null);
};
const link = (text, view) => el("button", { type: "button", class: "ac-link", onclick: () => typeof view === "string" ? openAccount(view) : view() }, text);
const form = (label, run, ...kids) => {
  const go = el("button", { class: "primary", type: "submit" }, label);
  return el("form", { novalidate: true, onsubmit: (e) => { e.preventDefault(); if (!go.disabled) attempt(go, run); } }, ...kids, go);
};
const act = (label, kind, run) => { const b = el("button", { type: "button", class: kind, onclick: () => attempt(b, run) }, label); return b; };
const typed = (id) => $(id).value;
function need(email, password) {
  if (!/^\S+@\S+\.\S+$/.test(email)) throw { code: "invalid-email" };
  if (!password) throw { code: "missing-password" };
}

// Keeps the button busy until the calendar is in and the window has moved on
async function arrived() {
  const view = accountView;
  for (let i = 0; i < 100 && accountView === view && box.open; i++) await new Promise((done) => setTimeout(done, 200));
}

const VIEWS = {
  welcome: () => ["Welcome to Dawn",
    el("p", {}, "Create an account to see the same calendar on your phone and computer. You can also use it without one."),
    el("button", { type: "button", class: "primary", onclick: () => openAccount("up") }, "Create account"),
    el("button", { type: "button", class: "quiet", onclick: () => openAccount("in") }, "Sign in"),
    link("Continue as guest", () => box.close())],
  in: () => ["Sign in",
    form("Sign in", async () => {
      need(typedEmail, typed("ac-password"));
      await startCloud();
      await timed(cloud.signIn(typedEmail, typed("ac-password")));
      await arrived();
    }, emailBox(), passwordBox(false)),
    el("div", { class: "ac-links" }, link("Create account", "up"), link("Forgot password?", "forgot"))],
  up: () => ["Create account",
    el("p", {}, "What's on this device goes into your account."),
    form("Create account", async () => {
      need(typedEmail, typed("ac-password"));
      if (typed("ac-password").length < 8) throw { code: "weak-password" };
      await startCloud();
      await timed(cloud.signUp(typedEmail, typed("ac-password")));
      await arrived();
    }, emailBox(), passwordBox(true)),
    el("div", { class: "ac-links" }, link("I already have an account", "in"))],
  forgot: () => ["Forgot password",
    el("p", {}, "You'll get an email with a link to pick a new one."),
    form("Send the link", async () => {
      need(typedEmail, "-");
      await timed(cloud.reset(typedEmail));
      openAccount("sent");
    }, emailBox()),
    el("div", { class: "ac-links" }, link("Back to sign in", "in"))],
  sent: () => ["Check your email",
    el("p", {}, `If ${typedEmail} has an account, a link is on its way. It can land in spam.`),
    el("button", { type: "button", class: "primary", onclick: () => openAccount("in") }, "Back to sign in")],
  me: () => ["Your account",
    el("p", { class: "ac-email" }, sync.email),
    el("p", { id: "account-status", role: "status" }, statusText()),
    el("button", { type: "button", class: "primary", onclick: () => box.close() }, "Done"),
    el("div", { class: "ac-links" }, link("Sign out", "out"), link("Delete account", "delete"))],
  out: () => ["Sign out",
    el("p", {}, "Your calendar stays in your account either way."),
    act("Keep it on this device too", "primary", async () => { await signOut(false); box.close(); toast("Signed out. Your calendar is still on this device."); }),
    act("Remove it from this device", "quiet", () => signOut(true)),
    el("small", { class: "hint" }, "Pick remove if other people use this device.")],
  delete: () => ["Delete account",
    el("p", {}, "This deletes your account and the calendar in it. It can't be undone. This device and any others keep what's on them."),
    form("Delete my account", async () => {
      need(sync.email, typed("ac-password"));
      await deleteAccount(typed("ac-password"));
      box.close();
      toast("Your account was deleted. Your calendar is still on this device.");
    }, passwordBox(false)),
    el("div", { class: "ac-links" }, link("Keep my account", "me"))],
  join: ({ doc, theirs, all, added }) => ["Add what's on this device?",
    el("p", {}, `This device has ${added} that your account doesn't.`),
    act("Add to my account", "primary", () => { joinAccount(doc, all); openAccount("me"); }),
    act("Leave it out", "quiet", () => { joinAccount(doc, theirs); openAccount("me"); }),
    el("small", { class: "hint" }, "Leaving it out removes it from this device."),
    link("Cancel and stay signed out", async () => { await cloud.signOut(); box.close(); })],
};
let accountView = "";
function openAccount(view, problem = "", details) {
  accountView = view;
  const [title, ...rest] = VIEWS[view](details);
  box.replaceChildren(
    el("div", { class: "ac-head" }, el("h2", { id: "account-title", tabindex: "-1" }, title),
      el("button", { type: "button", class: "icon-btn", title: "Close", "aria-label": "Close", onclick: () => closeAccount() }, icon("close"))),
    ...rest, el("p", { class: "error", id: "account-error", role: "alert", hidden: !problem }, problem));
  if (!box.open) box.showModal();
  (box.querySelector("form input") || $("account-title")).focus();
}
// Closing the question about what to add means not signing in yet
function closeAccount() {
  if (accountView === "join") cloud.signOut().catch(() => {});
  box.close();
}
box.addEventListener("cancel", (e) => { e.preventDefault(); closeAccount(); });
// A click beside the window closes it, unless something is typed in it
box.addEventListener("pointerdown", (e) => { if (e.target === box && accountView !== "join" && !$("ac-password")?.value) { const r = box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeAccount(); } });

const signedInHere = () => !!sync && !sync.out;
$("set-account").onclick = () => openAccount(signedInHere() ? "me" : "in");
$("avatar-btn").onclick = () => openAccount(signedInHere() ? "me" : "in");
$("signout-btn").onclick = () => openAccount(signedInHere() ? "out" : "in");

/* ---------- Start ---------- */

if (sync?.email) typedEmail = sync.email;
if (sync && !sync.out) setState(navigator.onLine ? "saving" : "offline"); else showStatus();
startIfSignedIn();
if (firstVisit) openAccount("welcome");

addEventListener("online", () => { tries = 0; startIfSignedIn(); if (active()) push(); });
addEventListener("offline", () => { if (active()) setState("offline"); });
// Send changes right away when the app is put away, since a phone may stop it
document.addEventListener("visibilitychange", () => { if (document.hidden && active()) push(); else startIfSignedIn(); });
