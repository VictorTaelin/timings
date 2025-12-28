// src/app.ts
var WAVE_START_SEC = 65;
var WAVE_INTERVAL_SEC = 30;
var matchTimeEl = document.getElementById("matchTime");
var statusEl = document.getElementById("status");
var localTimeEl = document.getElementById("localTime");
var idealCsEl = document.getElementById("idealCs");
var idealLevelEl = document.getElementById("idealLevel");
var togglesEl = document.getElementById("alarmToggles");
var startBtn = document.getElementById("startBtn");
var stopBtn = document.getElementById("stopBtn");
var resetBtn = document.getElementById("resetBtn");
var back10Btn = document.getElementById("back10Btn");
var back1Btn = document.getElementById("back1Btn");
var forward1Btn = document.getElementById("forward1Btn");
var forward10Btn = document.getElementById("forward10Btn");
var alarms = [];
var levelTable = [];
var enabledCategories = new Map;
var CATEGORIES = [
  "waves",
  "levels",
  "scuttle",
  "dragon",
  "honeyfruit",
  "void-grubs",
  "plates",
  "herald",
  "atakhan",
  "baron"
];
function getCategories(label) {
  const cats = [];
  if (/wave/.test(label))
    cats.push("waves");
  if (/level/.test(label))
    cats.push("levels");
  if (/scuttle/.test(label))
    cats.push("scuttle");
  if (/dragon/.test(label))
    cats.push("dragon");
  if (/honeyfruit/.test(label))
    cats.push("honeyfruit");
  if (/void-grubs/.test(label))
    cats.push("void-grubs");
  if (/plates/.test(label))
    cats.push("plates");
  if (/herald/.test(label))
    cats.push("herald");
  if (/atakhan/.test(label))
    cats.push("atakhan");
  if (/baron/.test(label))
    cats.push("baron");
  return cats;
}
var running = false;
var startedAt = 0;
var elapsedBefore = 0;
var tickHandle = null;
var nextAlarmIndex = 0;
var clockHandle = null;
function parseTime(value) {
  const parts = value.split(":").map((part) => part.trim());
  if (parts.length < 2 || parts.length > 3)
    return null;
  const nums = parts.map((part) => Number(part));
  if (nums.some((n) => Number.isNaN(n)))
    return null;
  if (parts.length === 2) {
    const [mm2, ss2] = nums;
    if (ss2 < 0 || ss2 > 59 || mm2 < 0)
      return null;
    return mm2 * 60 + ss2;
  }
  const [hh, mm, ss] = nums;
  if (mm < 0 || mm > 59 || ss < 0 || ss > 59 || hh < 0)
    return null;
  return hh * 3600 + mm * 60 + ss;
}
function parseAlarmLines(text) {
  const events = [];
  for (const rawLine of text.split(`
`)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#"))
      continue;
    const hashIndex = line.indexOf("#");
    if (hashIndex <= 0)
      continue;
    const timeSpec = line.slice(0, hashIndex).trim();
    const label = line.slice(hashIndex + 1).trim();
    if (!timeSpec || !label)
      continue;
    const timeSec = parseTime(timeSpec);
    if (timeSec === null)
      continue;
    events.push({ timeSec, label });
  }
  return events.sort((a, b) => a.timeSec - b.timeSec);
}
function parseLevels(text) {
  const levels = [];
  for (const rawLine of text.split(`
`)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#"))
      continue;
    const [timeSpec, levelSpec] = line.split(/\s+/);
    if (!timeSpec || !levelSpec)
      continue;
    const time = parseTime(timeSpec);
    const level = Number(levelSpec);
    if (time === null || Number.isNaN(level))
      continue;
    levels.push({ timeSec: time, level });
  }
  return levels.sort((a, b) => a.timeSec - b.timeSec);
}
function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
function formatClock(date) {
  return date.toLocaleTimeString([], { hour12: false });
}
function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
function renderToggles() {
  togglesEl.innerHTML = "";
  CATEGORIES.forEach((cat) => {
    const id = `alarm-${slugify(cat)}`;
    const wrapper = document.createElement("label");
    wrapper.className = "toggle";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.checked = true;
    const text = document.createElement("span");
    text.textContent = cat;
    input.addEventListener("change", () => {
      enabledCategories.set(cat, input.checked);
    });
    enabledCategories.set(cat, true);
    wrapper.appendChild(input);
    wrapper.appendChild(text);
    togglesEl.appendChild(wrapper);
  });
}
function speak(text) {
  if (!("speechSynthesis" in window))
    return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.rate = 1;
  utter.pitch = 1;
  speechSynthesis.speak(utter);
}
function getElapsedMs() {
  if (!running)
    return elapsedBefore;
  return elapsedBefore + (performance.now() - startedAt);
}
function getIdealCs(elapsedSec) {
  if (elapsedSec < WAVE_START_SEC)
    return 0;
  const waveCount = Math.floor((elapsedSec - WAVE_START_SEC) / WAVE_INTERVAL_SEC) + 1;
  let total = 0;
  for (let i = 0;i < waveCount; i += 1) {
    const cannon = isCannonWave(i);
    total += cannon ? 7 : 6;
  }
  return total;
}
function isCannonWave(index) {
  if (index <= 37) {
    return index % 3 === 2;
  }
  if (index <= 67) {
    return index % 2 === 0;
  }
  return true;
}
function getIdealLevel(elapsedSec) {
  if (levelTable.length === 0) {
    return Math.min(18, Math.max(1, Math.floor(elapsedSec / 120) + 1));
  }
  let current = 1;
  for (const entry of levelTable) {
    if (elapsedSec >= entry.timeSec) {
      current = entry.level;
    } else {
      break;
    }
  }
  return current;
}
function updateStatus() {
  statusEl.textContent = running ? "running" : "stopped";
  statusEl.classList.toggle("running", running);
}
function tick() {
  const elapsedSec = Math.floor(getElapsedMs() / 1000);
  matchTimeEl.textContent = formatTime(elapsedSec);
  idealCsEl.textContent = String(getIdealCs(elapsedSec));
  idealLevelEl.textContent = String(getIdealLevel(elapsedSec));
  if (running) {
    while (nextAlarmIndex < alarms.length && alarms[nextAlarmIndex].timeSec <= elapsedSec) {
      const alarm = alarms[nextAlarmIndex];
      const cats = getCategories(alarm.label);
      const enabled = cats.length === 0 || cats.some((c) => enabledCategories.get(c));
      if (enabled) {
        speak(alarm.label);
      }
      nextAlarmIndex += 1;
    }
  }
}
function syncAlarmIndex(elapsedSec) {
  const nextIndex = alarms.findIndex((alarm) => alarm.timeSec >= elapsedSec);
  nextAlarmIndex = nextIndex === -1 ? alarms.length : nextIndex;
}
function start() {
  if (running)
    return;
  running = true;
  startedAt = performance.now();
  syncAlarmIndex(Math.floor(getElapsedMs() / 1000));
  updateStatus();
  tick();
  tickHandle = window.setInterval(tick, 250);
}
function stop() {
  if (!running)
    return;
  running = false;
  elapsedBefore = getElapsedMs();
  updateStatus();
  if (tickHandle !== null) {
    window.clearInterval(tickHandle);
    tickHandle = null;
  }
}
function reset() {
  running = false;
  elapsedBefore = 0;
  startedAt = performance.now();
  syncAlarmIndex(0);
  updateStatus();
  if (tickHandle !== null) {
    window.clearInterval(tickHandle);
    tickHandle = null;
  }
  if ("speechSynthesis" in window) {
    speechSynthesis.cancel();
  }
  tick();
}
function adjust(secondsDelta) {
  const currentMs = getElapsedMs();
  const nextMs = Math.max(0, currentMs + secondsDelta * 1000);
  elapsedBefore = nextMs;
  if (running) {
    startedAt = performance.now();
  }
  syncAlarmIndex(Math.floor(nextMs / 1000));
  tick();
}
async function loadConfig() {
  const [alarmText, levelText] = await Promise.all([
    fetch("/config/alarms").then((res) => res.text()),
    fetch("/config/levels").then((res) => res.text()).catch(() => "")
  ]);
  levelTable = parseLevels(levelText);
  alarms = parseAlarmLines(alarmText);
  renderToggles();
  syncAlarmIndex(Math.floor(getElapsedMs() / 1000));
  tick();
  if (clockHandle === null) {
    localTimeEl.textContent = formatClock(new Date);
    clockHandle = window.setInterval(() => {
      localTimeEl.textContent = formatClock(new Date);
    }, 1000);
  }
}
startBtn.addEventListener("click", start);
stopBtn.addEventListener("click", stop);
resetBtn.addEventListener("click", reset);
back10Btn.addEventListener("click", () => adjust(-10));
back1Btn.addEventListener("click", () => adjust(-1));
forward1Btn.addEventListener("click", () => adjust(1));
forward10Btn.addEventListener("click", () => adjust(10));
updateStatus();
loadConfig();
