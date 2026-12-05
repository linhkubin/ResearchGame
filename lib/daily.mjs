import { openSync, closeSync, statSync, unlinkSync, writeSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { runFetch, progress } from "./fetcher.mjs";
import { runPublisherFetch, pubStatus } from "./publishers.mjs";
import { runNewsFetch } from "./news.mjs";
import { buildDigest } from "./digest.mjs";
import { runNewGamesFetch, newGamesStatus } from "./newgames.mjs";
import { PUBLISH, NEW_GAMES } from "./config.mjs";
import { exportAndPublish, exportStatus } from "./export.mjs";
import { spawn } from "node:child_process";
import { utimesSync } from "node:fs";

// Khoá file: server và Task Scheduler (hai tiến trình khác nhau) không chạy quy trình chồng nhau
const LOCK = join(import.meta.dirname, "..", "data", "daily.lock");
const LOCK_STALE_MS = 60 * 60 * 1000;

function acquireLock() {
  try {
    const fd = openSync(LOCK, "wx");
    writeSync(fd, `${process.pid} ${new Date().toISOString()}`);
    closeSync(fd);
    return true;
  } catch {
    // Khoá cũ quá 60 phút coi như tiến trình trước đã chết
    try {
      if (Date.now() - statSync(LOCK).mtimeMs > LOCK_STALE_MS) {
        unlinkSync(LOCK);
        return acquireLock();
      }
    } catch {}
    return false;
  }
}

// Tab "Trung Quốc" và tab "Steam": chạy china-daily.mjs (lib/china) và steam-daily.mjs (lib/steam) trong tiến trình riêng,
// trước bước "publish", để bản đăng có dữ liệu mới nhất (mỗi bước tự xuất dữ liệu tĩnh vào data/site/china, data/site/steam).
// Tiến trình riêng để tắt được hẳn khi treo: task không có giới hạn thời gian, quá thời hạn thì tắt cả cây tiến trình.
const ROOT = join(import.meta.dirname, "..");
const CHINA_TIMEOUT_MS = 45 * 60 * 1000;
// Steam ~30 giây khi mạng tốt; mạng treo thì mỗi request mất tới ~110 giây trước khi lib/steam/sources.mjs bỏ cuộc
const STEAM_TIMEOUT_MS = 25 * 60 * 1000;
// Các bước này làm quy trình dài thêm (Trung Quốc ~10 phút, Steam ~30 giây): làm mới giờ của file khoá để nó không bị coi là
// khoá chết (quá 60 phút)
const touchLock = () => { try { utimesSync(LOCK, new Date(), new Date()); } catch {} };

function runChild(script, name, timeoutMs) {
  touchLock();
  return new Promise((resolve, reject) => {
    // stdout của tiến trình con vẫn ghi ra log như cũ; dòng cuối dùng làm chi tiết của bước trong file trạng thái
    const child = spawn(process.execPath, [script], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    childLine = "";
    const relay = (out) => (buf) => {
      out.write(buf);
      const lines = String(buf).split(/\r?\n/).map((l) => l.replace(/^\[[^\]]*\]\s*/, "").trim()).filter(Boolean);
      if (lines.length) childLine = lines.at(-1);
    };
    child.stdout.on("data", relay(process.stdout));
    child.stderr.on("data", relay(process.stderr));
    const timer = setTimeout(() => {
      // Windows: taskkill /T /F tắt cả cây tiến trình; nơi khác SIGKILL
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
      else child.kill("SIGKILL");
      reject(new Error(`Bước ${name} chạy quá ${timeoutMs / 60000} phút, đã dừng`));
    }, timeoutMs);
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("exit", (code) => {
      clearTimeout(timer);
      touchLock();
      if (code === 0) resolve();
      else reject(new Error(`Bước ${name} thoát với mã ${code}`));
    });
  });
}
let childLine = "";
const runChinaDaily = () => runChild("china-daily.mjs", "Trung Quốc", CHINA_TIMEOUT_MS);
const runSteamDaily = () => runChild("steam-daily.mjs", "Steam", STEAM_TIMEOUT_MS);

export const dailyStatus = { running: false, step: null, startedAt: null, finishedAt: null, error: null, skipped: false };

const STEPS = [
  ["charts", "Đang lấy bảng xếp hạng", runFetch],
  ["publishers", "Đang lấy game của nhà phát hành", runPublisherFetch],
  ["news", "Đang lấy tin ngành", runNewsFetch],
  ...(NEW_GAMES.daily ? [["newgames", "Đang quét game mới phát hành (5 nước)", runNewGamesFetch]] : []),
  ["china", "Đang lấy dữ liệu thị trường Trung Quốc", runChinaDaily],
  ["steam", "Đang lấy dữ liệu Steam", runSteamDaily],
  ["digest", "Đang tạo tóm tắt", async () => buildDigest()],
  ...(PUBLISH.enabled ? [["publish", "Đang xuất và đăng bản công khai lên GitHub Pages", () => exportAndPublish()]] : []),
];

// File trạng thái data/daily-status.json: quy trình có thể chạy ở tiến trình khác server (Task Scheduler, npm run daily),
// nên server đọc file này để web hiện bước nào đã xong, đang chạy, chưa chạy (GET /api/daily-run, public/app.js).
// durations: số giây mỗi bước ở lần chạy trước, để ước lượng giờ xong.
const STATUS_FILE = join(ROOT, "data", "daily-status.json");
export function readDailyRun() {
  try { return JSON.parse(readFileSync(STATUS_FILE, "utf8")); } catch { return null; }
}
function writeDailyRun(run) {
  try {
    writeFileSync(STATUS_FILE + ".tmp", JSON.stringify(run));
    renameSync(STATUS_FILE + ".tmp", STATUS_FILE);
  } catch {}
}
// Dự phòng khi file trạng thái không thuộc lần chạy gần nhất (lần chạy bằng code cũ, chưa ghi file): dựng lại từ
// data/daily.log theo các dòng "Đang …" của từng bước. pid lấy từ file khoá nếu còn.
const LOG_FILE = join(ROOT, "data", "daily.log");
const logTime = (line) => {
  const m = line.match(/^\[(\d+):(\d+):(\d+) (\d+)\/(\d+)\/(\d+)\]/);
  return m ? new Date(+m[6], m[5] - 1, +m[4], +m[1], +m[2], +m[3]).toISOString() : null;
};
export function runFromLog() {
  let text;
  try { text = readFileSync(LOG_FILE, "utf8"); } catch { return null; }
  const lines = text.split(/\r?\n/);
  const blocks = [];
  lines.forEach((l, i) => { if (l.includes("Bắt đầu quy trình hằng ngày")) blocks.push(i); });
  if (!blocks.length) return null;
  const parse = (from, to) => {
    const steps = STEPS.map(([key, label]) => ({ key, name: stepName(label), label, status: "pending", start: null, end: null, detail: "", error: null }));
    let cur = null, end = null;
    for (const l of lines.slice(from, to)) {
      const t = logTime(l);
      const st = steps.find((x) => l.includes(`] ${x.label}…`));
      if (st) {
        if (cur) { cur.end = t; if (cur.status === "running") cur.status = "done"; }
        Object.assign(st, { status: "running", start: t });
        cur = st;
      } else if (/\] Lỗi ở bước (\w+): (.*)$/.test(l)) {
        const [, key, err] = l.match(/\] Lỗi ở bước (\w+): (.*)$/);
        const x = steps.find((y) => y.key === key);
        if (x) Object.assign(x, { status: "error", error: err });
      } else if (/\] Xong( \(|$)/.test(l) && !l.includes("   ")) {
        end = t;
      }
    }
    // "Xong" của bước con (Trung Quốc, Steam) cũng có dạng này: chỉ coi là hết quy trình khi bước cuối đã chạy
    const finished = end && cur === steps.at(-1);
    if (finished && cur) { cur.end = end; if (cur.status === "running") cur.status = "done"; }
    return { startedAt: logTime(lines[from]), finishedAt: finished ? end : null, steps };
  };
  const last = parse(blocks.at(-1), lines.length);
  // Thời gian mỗi bước: lần gần nhất bước đó chạy xong (xét tối đa 10 lần chạy trước, lần chạy dở bỏ qua bước dở)
  const durations = {};
  for (let b = blocks.length - 2; b >= Math.max(0, blocks.length - 11); b--) {
    for (const st of parse(blocks[b], blocks[b + 1]).steps) {
      if (st.start && st.end && st.status !== "error" && durations[st.key] == null) {
        durations[st.key] = Math.round((Date.parse(st.end) - Date.parse(st.start)) / 1000);
      }
    }
  }
  let pid = null;
  try { pid = Number(readFileSync(LOCK, "utf8").split(" ")[0]) || null; } catch {}
  for (const st of last.steps) { st.typical = durations[st.key] ?? null; delete st.label; }
  return { pid, running: !last.finishedAt && !!pid, startedAt: last.startedAt, finishedAt: last.finishedAt, steps: last.steps, durations, fromLog: true };
}

const stepName = (label) => label.replace(/^Đang /, "").replace(/^./, (c) => c.toUpperCase());
// Chi tiết bước đang chạy (số bảng đã lấy, nước đang quét…)
function stepDetail(key) {
  if (key === "charts") return progress.total ? `${progress.done}/${progress.total} bảng` : "";
  if (key === "publishers") return pubStatus.total ? `${pubStatus.done}/${pubStatus.total} nhà phát hành` : "";
  if (key === "newgames") return [newGamesStatus.step, newGamesStatus.total ? `${newGamesStatus.done}/${newGamesStatus.total}` : ""].filter(Boolean).join(" · ");
  if (key === "china" || key === "steam") return childLine;
  if (key === "publish") return exportStatus.files || exportStatus.icons
    ? `${exportStatus.step ? `${exportStatus.step} · ` : ""}${exportStatus.files} file, ${exportStatus.icons} icon` : "";
  return "";
}

// Giữ máy không tự ngủ khi quy trình đang chạy (5/12/2026 máy ngủ lúc 08:39 giữa bước game mới, quy trình chết).
// Windows: tiến trình PowerShell ẩn gọi SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) rồi chờ tiến trình
// này thoát; nó thoát (kể cả khi quy trình chết bất thường) thì Windows lại được ngủ như bình thường. Chỉ chặn ngủ do
// không dùng máy; gập máy hay bấm Sleep vẫn ngủ. Màn hình vẫn tắt được.
function keepAwake() {
  if (process.platform !== "win32") return () => {};
  const ps = `Add-Type -Name P -Namespace W -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);';`
    + `[W.P]::SetThreadExecutionState([uint32]2147483649) | Out-Null; Wait-Process -Id ${process.pid} -ErrorAction SilentlyContinue`;
  try {
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", ps],
      { stdio: "ignore", windowsHide: true });
    child.on("error", () => {});
    child.unref();
    return () => { try { child.kill(); } catch {} };
  } catch { return () => {}; }
}

// Quy trình hằng ngày: chart -> nhà phát hành -> tin -> game mới -> Trung Quốc -> Steam -> tóm tắt -> đăng web
export async function runDaily(log = () => {}) {
  if (dailyStatus.running) return false;
  if (!acquireLock()) {
    dailyStatus.skipped = true;
    log("Quy trình đang chạy ở tiến trình khác, bỏ qua.");
    return false;
  }
  Object.assign(dailyStatus, { running: true, step: null, startedAt: new Date().toISOString(), error: null, skipped: false });
  // Quy trình có thể dài hơn LOCK_STALE_MS (23/11 mất ~60 phút): làm mới khoá định kỳ để nó không bị coi là khoá chết
  const releaseAwake = keepAwake();
  const heartbeat = setInterval(touchLock, 5 * 60 * 1000);
  heartbeat.unref();
  const prev = readDailyRun();
  const durations = { ...(prev?.durations ?? {}) };
  const run = {
    pid: process.pid, running: true, startedAt: dailyStatus.startedAt, finishedAt: null,
    steps: STEPS.map(([key, label]) => ({ key, name: stepName(label), status: "pending", start: null, end: null,
      detail: "", error: null, typical: durations[key] ?? null })),
    durations,
  };
  const save = () => {
    const cur = run.steps.find((x) => x.status === "running");
    if (cur) cur.detail = stepDetail(cur.key) || cur.detail;
    writeDailyRun(run);
  };
  save();
  const ticker = setInterval(save, 3000);
  ticker.unref();
  try {
    for (const [i, [key, label, fn]] of STEPS.entries()) {
      const st = run.steps[i];
      Object.assign(st, { status: "running", start: new Date().toISOString() });
      save();
      dailyStatus.step = key;
      log(`${label}…`);
      try {
        await fn();
        st.status = "done";
      } catch (e) {
        // Một bước lỗi không chặn các bước sau
        dailyStatus.error = `${key}: ${e.message ?? e}`;
        Object.assign(st, { status: "error", error: String(e.message ?? e) });
        log(`Lỗi ở bước ${key}: ${e.message ?? e}`);
      }
      st.end = new Date().toISOString();
      if (key === "china" || key === "steam") st.detail = childLine || st.detail;
      durations[key] = Math.round((Date.parse(st.end) - Date.parse(st.start)) / 1000);
      save();
    }
  } finally {
    clearInterval(heartbeat);
    clearInterval(ticker);
    releaseAwake();
    Object.assign(dailyStatus, { running: false, step: null, finishedAt: new Date().toISOString() });
    Object.assign(run, { running: false, finishedAt: dailyStatus.finishedAt });
    for (const st of run.steps) if (st.status === "running" || st.status === "pending") st.status = "skipped";
    writeDailyRun(run);
    try { unlinkSync(LOCK); } catch {}
  }
  return true;
}
