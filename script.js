// ===== 0. SUPABASE SETUP =====
const SUPABASE_URL = "https://avfatxjozgiltpmoifhn.supabase.co";
const SUPABASE_KEY = "sb_publishable_G_dH2nIScBKMpaLdACGdrQ_ValoA_SJ";

// If the library didn't load (for example, no internet), db stays null
// and the calendar still works from the local copy.
const db = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// ===== 1. ELEMENTS =====
const totalDaysInput = document.getElementById("totalDays");
const startDateInput = document.getElementById("startDate");
const applyBtn = document.getElementById("applyBtn");
const gridEl = document.getElementById("grid");
const summaryEl = document.getElementById("summary");
const clockEl = document.getElementById("clock");
const loginBox = document.getElementById("loginBox");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const loginBtn = document.getElementById("loginBtn");
const logoutBtn = document.getElementById("logoutBtn");
const cloudStatusEl = document.getElementById("cloudStatus");
// Goals panel (Step A, was missing)
const goalListEl = document.getElementById("goalList");
const goalFormEl = document.getElementById("goalForm");
const goalInputEl = document.getElementById("goalInput");
const goalProgressEl = document.getElementById("goalProgress");
// History (past countdowns)
const finishBtn = document.getElementById("finishBtn");
const viewBanner = document.getElementById("viewBanner");
const viewTitleEl = document.getElementById("viewTitle");
const backBtn = document.getElementById("backBtn");
const historyListEl = document.getElementById("historyList");
const historyEmptyEl = document.getElementById("historyEmpty");

// When you open a saved countdown, it is stored here. null = showing the current one.
let viewing = null;

// ===== 2. NEPALI DATE SUPPORT =====
// CHECK THIS: confirm the month lengths against a real Nepali calendar.
const ANCHOR = {
  english: new Date(2026, 9, 3),
  year: 2083,
  month: 6,
  day: 17
};

const BS_MONTH_DAYS = {
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2084: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31]
};

const NEPALI_MONTHS = ["Bai", "Jesth", "Asa", "Shr", "Bha", "Ash",
                       "Kar", "Man", "Pou", "Mag", "Fal", "Chai"];

function daysBetween(from, to) {
  return Math.round((to - from) / 86400000);
}

function nepaliText(date) {
  let diff = daysBetween(ANCHOR.english, date);
  if (diff < 0) return "";

  let y = ANCHOR.year, m = ANCHOR.month, d = ANCHOR.day;

  while (diff > 0) {
    const monthLength = BS_MONTH_DAYS[y] ? BS_MONTH_DAYS[y][m - 1] : null;
    if (!monthLength) return "";
    d++;
    if (d > monthLength) {
      d = 1;
      m++;
      if (m > 12) { m = 1; y++; }
    }
    diff--;
  }

  return d + " " + NEPALI_MONTHS[m - 1];
}

// ===== 3. ENGLISH DATE HELPERS =====
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                   "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function englishText(date) {
  return date.getDate() + " " + EN_MONTHS[date.getMonth()];
}

function parseInputDate(text) {
  const [y, m, d] = text.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toInputValue(date) {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return date.getFullYear() + "-" + mm + "-" + dd;
}

function todayAtMidnight() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

// ===== 4. LOCAL COPY (localStorage) =====
// The page always reads from here, so it works offline.
function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem("countdownSettings"));
  } catch (error) {
    return null;
  }
}

function saveSettings(total, start) {
  localStorage.setItem("countdownSettings", JSON.stringify({ total, start }));
  pushToCloud();
}

function loadNotes() {
  try {
    return JSON.parse(localStorage.getItem("countdownNotes")) || {};
  } catch (error) {
    return {};
  }
}

function saveNotes(notes) {
  localStorage.setItem("countdownNotes", JSON.stringify(notes));
  pushToCloud();
}

// ===== 5. CLOUD SYNC (Supabase) =====
function setStatus(text) {
  cloudStatusEl.textContent = text;
}

async function getSession() {
  if (!db) return null;
  const { data } = await db.auth.getSession();
  return data.session;
}

// Send the local copy to the cloud
async function pushToCloud() {
  try {
    const session = await getSession();
    if (!session) return;

    const { error } = await db.from("calendar_data").upsert({
      user_id: session.user.id,
      settings: loadSettings() || {},
      notes: loadNotes(),
      updated_at: new Date().toISOString()
    });

    setStatus(error ? "Not saved to cloud" : "Saved to cloud ✓");
  } catch (error) {
    setStatus("Not saved to cloud (offline?)");
  }
}

// Get the cloud copy. The cloud copy wins over the local copy.
async function pullFromCloud() {
  try {
    const session = await getSession();
    if (!session) return;

    const { data: row, error } = await db
      .from("calendar_data")
      .select("settings, notes")
      .eq("user_id", session.user.id)
      .maybeSingle();

    if (error) {
      setStatus("Offline, showing saved copy");
      return;
    }

    if (row) {
      if (row.settings && row.settings.total) {
        localStorage.setItem("countdownSettings", JSON.stringify(row.settings));
        totalDaysInput.value = row.settings.total;
        startDateInput.value = row.settings.start;
      }
      localStorage.setItem("countdownNotes", JSON.stringify(row.notes || {}));
      render();
      setStatus("Synced ✓");
    } else {
      await pushToCloud();
    }
  } catch (error) {
    setStatus("Offline, showing saved copy");
  }
}

async function updateLoginUI() {
  const session = await getSession();
  loginBox.hidden = !!session || !db;
  logoutBtn.hidden = !session;
  if (!db) setStatus("Cloud not available, using saved copy");
  else if (!session) setStatus("Log in to sync across devices");
}

loginBtn.addEventListener("click", async () => {
  if (!db) return;
  setStatus("Logging in...");
  const { error } = await db.auth.signInWithPassword({
    email: emailInput.value.trim(),
    password: passwordInput.value
  });
  if (error) {
    setStatus("Login failed: " + error.message);
    return;
  }
  passwordInput.value = "";
  await updateLoginUI();
  await pullFromCloud();
});

logoutBtn.addEventListener("click", async () => {
  await db.auth.signOut();
  await updateLoginUI();
});

// ===== GOALS (to finish before the countdown ends) =====
// Stored inside the notes object under the key "__goals", so they sync
// with Supabase automatically. Date keys never clash with this name.
function loadGoals() {
  const goals = loadNotes().__goals;
  return Array.isArray(goals) ? goals : [];
}

function saveGoals(goals) {
  const all = loadNotes();
  all.__goals = goals;
  saveNotes(all);   // saves locally and to the cloud
}

function renderGoals() {
  // A saved countdown shows its own goals, read-only
  const readOnly = !!viewing;
  const goals = readOnly ? (viewing.goals || []) : loadGoals();
  goalListEl.innerHTML = "";   // safe: only emptying, text is added with textContent

  goals.forEach((goal, index) => {
    const li = document.createElement("li");
    if (goal.done) li.classList.add("done-goal");

    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = goal.done;
    box.disabled = readOnly;

    const label = document.createElement("span");
    label.textContent = goal.text;

    if (readOnly) {
      li.append(box, label);
      goalListEl.appendChild(li);
      return;
    }

    box.addEventListener("change", () => {
      const list = loadGoals();
      list[index].done = box.checked;
      saveGoals(list);
      renderGoals();
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "goal-del";
    del.textContent = "✕";
    del.addEventListener("click", () => {
      const list = loadGoals();
      list.splice(index, 1);
      saveGoals(list);
      renderGoals();
    });

    li.append(box, label, del);
    goalListEl.appendChild(li);
  });

  const doneCount = goals.filter(g => g.done).length;
  goalProgressEl.textContent = goals.length
    ? doneCount + " of " + goals.length + " done"
    : "No goals yet";
}

goalFormEl.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = goalInputEl.value.trim();
  if (!text) return;
  const list = loadGoals();
  list.push({ text, done: false });
  saveGoals(list);
  goalInputEl.value = "";
  renderGoals();
});

// ===== HISTORY (past countdowns) =====
// Stored inside the notes object under "__history", so it syncs with
// Supabase like everything else. No database change is needed.
function loadHistory() {
  const list = loadNotes().__history;
  return Array.isArray(list) ? list : [];
}

function saveHistory(list) {
  const all = loadNotes();
  all.__history = list;
  saveNotes(all);
}

// The date keys ("2026-12-19") that belong to a countdown
function dateKeys(total, startText) {
  const start = parseInputDate(startText);
  const keys = [];
  for (let i = 0; i < Number(total); i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    keys.push(toInputValue(d));
  }
  return keys;
}

function lastDateText(total, startText) {
  const keys = dateKeys(total, startText);
  return englishText(parseInputDate(keys[keys.length - 1]));
}

// Does the current countdown have anything worth saving?
function currentHasData() {
  const s = loadSettings();
  if (!s || !s.start) return false;
  const notes = loadNotes();
  return loadGoals().length > 0 || dateKeys(s.total, s.start).some(k => notes[k]);
}

// Copy the current countdown into history, then clear its reminders and goals
function archiveCurrent() {
  const s = loadSettings();
  if (!s || !s.start) return false;

  const name = prompt(
    "Name for this countdown (so you can find it later):",
    "Countdown " + englishText(parseInputDate(s.start)) + " – " + lastDateText(s.total, s.start)
  );
  if (name === null) return false;   // cancelled

  const all = loadNotes();
  const keys = dateKeys(s.total, s.start);
  const savedNotes = {};
  keys.forEach(k => {
    if (all[k]) {
      savedNotes[k] = all[k];
      delete all[k];
    }
  });

  const history = Array.isArray(all.__history) ? all.__history : [];
  history.unshift({
    id: Date.now(),
    name: name.trim() || "Countdown",
    total: Number(s.total),
    start: s.start,
    notes: savedNotes,
    goals: Array.isArray(all.__goals) ? all.__goals : [],
    savedAt: new Date().toISOString()
  });

  all.__history = history;
  all.__goals = [];
  saveNotes(all);   // one save, locally and to the cloud
  return true;
}

function openSaved(id) {
  viewing = loadHistory().find(h => h.id === id) || null;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function closeSaved() {
  viewing = null;
  render();
}

function renderHistory() {
  const history = loadHistory();
  historyListEl.innerHTML = "";
  historyEmptyEl.hidden = history.length > 0;

  history.forEach(h => {
    const li = document.createElement("li");
    if (viewing && viewing.id === h.id) li.classList.add("active");

    const info = document.createElement("div");
    info.className = "h-info";

    const title = document.createElement("strong");
    title.textContent = h.name;

    const meta = document.createElement("small");
    const goals = h.goals || [];
    const done = goals.filter(g => g.done).length;
    const reminders = Object.keys(h.notes || {}).length;
    meta.textContent =
      englishText(parseInputDate(h.start)) + " – " + lastDateText(h.total, h.start) +
      " · " + h.total + " days · " +
      done + "/" + goals.length + " goals · " +
      reminders + " days with reminders";

    info.append(title, meta);

    const view = document.createElement("button");
    view.type = "button";
    view.textContent = "View";
    view.addEventListener("click", () => openSaved(h.id));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "goal-del";
    del.textContent = "✕";
    del.title = "Delete";
    del.addEventListener("click", () => {
      if (!confirm('Delete "' + h.name + '" for good?')) return;
      saveHistory(loadHistory().filter(x => x.id !== h.id));
      if (viewing && viewing.id === h.id) viewing = null;
      render();
    });

    li.append(info, view, del);
    historyListEl.appendChild(li);
  });
}

finishBtn.addEventListener("click", () => {
  if (!archiveCurrent()) return;
  // Start a fresh countdown from today with the same length
  startDateInput.value = toInputValue(todayAtMidnight());
  saveSettings(totalDaysInput.value, startDateInput.value);
  render();
  alert("Saved to Past countdowns. Set the new total days and start date, then press Apply.");
});

backBtn.addEventListener("click", closeSaved);

// ===== 6. DRAW THE CALENDAR =====
function render() {
  // Showing a saved countdown, or the current one?
  const readOnly = !!viewing;
  const total = readOnly ? Number(viewing.total) : Number(totalDaysInput.value);
  const start = parseInputDate(readOnly ? viewing.start : startDateInput.value);
  const today = todayAtMidnight();

  document.body.classList.toggle("viewing", readOnly);
  viewBanner.hidden = !readOnly;
  if (readOnly) viewTitleEl.textContent = "Viewing: " + viewing.name;

  // The last day (Saturday) of the current week
  const weekEnd = new Date(today);
  weekEnd.setDate(today.getDate() + (6 - today.getDay()));

  gridEl.innerHTML = "";
  let passed = 0;
  const notes = readOnly ? (viewing.notes || {}) : loadNotes();

  for (let i = 0; i < total; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);

    const circle = document.createElement("div");
    circle.className = "day";

    const num = document.createElement("span");
    num.className = "num";
    num.textContent = total - i;

    const en = document.createElement("span");
    en.className = "en";
    en.textContent = englishText(date);

    const np = document.createElement("span");
    np.className = "np";
    np.textContent = nepaliText(date);

    const wd = document.createElement("span");
    wd.className = "wd";
    wd.textContent = WEEKDAYS[date.getDay()];

    circle.append(num, en, wd, np);

    const key = toInputValue(date);

    const items = notes[key]
      ? notes[key].split(";").map(item => item.trim()).filter(Boolean)
      : [];

    if (items.length > 0) {
      const dots = document.createElement("div");
      dots.className = "dots";
      for (let n = 0; n < items.length; n++) {
        const dot = document.createElement("span");
        dot.className = "dot";
        dots.appendChild(dot);
      }
      circle.appendChild(dots);

      const tip = document.createElement("div");
      tip.className = "tip";
      tip.textContent = items.map(item => "• " + item).join("\n");
      circle.appendChild(tip);
    }

    circle.addEventListener("click", () => {
      if (viewing) return;   // saved countdowns can't be edited
      const text = prompt(
        "Reminder for " + englishText(date) + " (use ; between items, empty to delete):",
        loadNotes()[key] || ""
      );
      if (text === null) return;

      const all = loadNotes();
      if (text.trim()) {
        all[key] = text.trim();
      } else {
        delete all[key];
      }
      saveNotes(all);
      render();
    });

    if (date <= today) {
      circle.classList.add("done");
      passed++;
    }
    if (date.getTime() === today.getTime()) {
      circle.classList.add("today");
    }
    if (date > today && date <= weekEnd) {
      circle.classList.add("this-week");
    }

    gridEl.appendChild(circle);
  }

  const left = Math.max(total - passed, 0);
  summaryEl.textContent = readOnly
    ? "Saved countdown · " + total + " days"
    : passed + " days done, " + left + " days left";

  renderGoals();   // Step C, was missing
  renderHistory();
}

// ===== 7. START =====
applyBtn.addEventListener("click", () => {
  if (!startDateInput.value || Number(totalDaysInput.value) < 1) return;

  // Changing the dates? Offer to save the old countdown first so nothing is lost
  const s = loadSettings();
  const changed = s && (s.start !== startDateInput.value || String(s.total) !== String(totalDaysInput.value));
  if (changed && currentHasData() &&
      confirm("Save your current countdown to Past countdowns before changing it?")) {
    const newTotal = totalDaysInput.value, newStart = startDateInput.value;
    archiveCurrent();
    totalDaysInput.value = newTotal;
    startDateInput.value = newStart;
  }

  saveSettings(totalDaysInput.value, startDateInput.value);
  render();
});

// 1) Show the local copy immediately (works offline)
const saved = loadSettings();
totalDaysInput.value = saved ? saved.total : 40;
startDateInput.value = saved ? saved.start : toInputValue(todayAtMidnight());
render();

// 2) Then update from the cloud if possible
updateLoginUI().then(pullFromCloud);

// ===== 8. AUTO-UPDATE WHEN A NEW DAY STARTS =====
let lastDay = todayAtMidnight().getTime();

function checkNewDay() {
  const nowDay = todayAtMidnight().getTime();
  if (nowDay !== lastDay) {
    lastDay = nowDay;
    render();
  }
}

// ===== 9. LIVE CLOCK =====
function updateClock() {
  const now = new Date();
  clockEl.textContent = now.toLocaleTimeString("en-US");
  checkNewDay();
}

updateClock();
setInterval(updateClock, 1000);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateClock();
});
