/* Sutra · desktop runtime. Bundle with npm run build.
 * Frame:
 *   LEFT   roots (Routine · Goals (optional) · Journal · Work · Academics) | context zone (plan explorer / KB tree) | graph or plan identity
 *   CENTRE one canvas: root surface, plan detail, shared list editor, activity log, or a note in the centre editor; floating + menu
 *   RIGHT  clock + pomodoro · calendar · task list · ▾ deadlines · ♪ player
 * Research can also open PDFs in native tabs and windows. No points, no levels, no close-day.
 * Meaningful writes append to the Activity log (90 System/Activity/<day>.md) and copy into each linked Goal/Project ## Log.
 */
const { Plugin, ItemView, Menu, Modal, Component, FuzzySuggestModal, Notice, moment, normalizePath, MarkdownRenderer, setIcon,
  PluginSettingTab, Setting, AbstractInputSuggest, TFile, TFolder, Platform, requestUrl } = require("obsidian");

function requirePassingEvidence(outcome){
  if(outcome!=='Pass')throw Error('Pass evidence required. Record unsuccessful runs under Evidence.');
}
const VIEW = "sutra-view";
const DEFAULTS = {
  paths: {
    pillars: "10 Compass/Pillars.md", rules: "10 Compass/Rules.md", purpose: "10 Compass/Purpose.md", goals: "10 Compass/Goals",
    habits: "20 Rhythm/Habits.md", work: "30 Work", areas: "30 Work/Areas", projects: "30 Work/Projects", deadlines: "30 Work/Deadlines", calendar: "40 Calendar",
    daily: "50 Journal/Daily", weekly: "50 Journal/Weekly", monthly: "50 Journal/Monthly", reflect: "50 Journal/Reflect",
    problems: "60 Mind/Problems", scripts: "60 Mind/Scripts.md", method: "60 Mind/Problem Solving.md", newme: "60 Mind/Me.md",
    kb: "70 Knowledge", knowledge: "70 Knowledge/Course Lectures", resources: "70 Knowledge/Resources",
    templates: "90 System/Templates", ambience: "90 System/Ambience", activity: "90 System/Activity", inbox: "Inbox.md", inboxNotes: "Inbox", home: "Home.md",
  },
  /* file names inside paths.daily/weekly/monthly (moment formats, same syntax as Periodic Notes); "" template = built-in */
  journal: { dailyFormat: "YYYY-MM-DD", weeklyFormat: "GGGG-[W]WW", monthlyFormat: "YYYY-MM", dailyTemplate: "" },
  skip: ["70 Knowledge", "80 Future", "90 System"],
  shape: structuredClone(require("./adapt.cjs").DAY_ONE), /* the same for everyone on day one; changed in Shape Sutra or by an accepted proposal */
  learn: { on: true, days: {}, answers: {}, last: "", applied: [], since: "" }, /* counts per day, kept six weeks; no text */
  focusRecent: [], trackDeclined: [],
  focusMin: 50, focusPresets: [25, 50, 60], contract: true, lastStop: null, sitePermissions: false, phoneLab: false,
  openOnStartup: true, reminders: false, systemNotify: false, ambVolume: 0.4,
  choreAreas: ["chore", "home"], studyArea: "academic", habitAreas: ["chore", "study", "work"],
  /* ♪ music. library/libraryAt/lastYT are remembered state, kept by the reset buttons */
  music: { playlistsNote: "90 System/Ambience/Playlists.md", localFolders: ["90 System/Ambience"], volume: 70, autostartYT: false,
    tab: "playlists", active: "yt", localShuffle: false, localRepeat: "all", library: [], libraryAt: 0, lastYT: null },
  /* graph controls (same set as Obsidian's native graph); adjusted live from the ⚙ on any graph */
  graph: { search: "", orphans: true, arrows: false, textFade: 0.5, nodeSize: 1, linkWidth: 1, center: 1, repel: 1, linkForce: 1, linkDist: 1 },
  ngraph: {}, /* native graph options per scope (all · kb:<folder> · plan:<note>); never written to the vault's graph.json */
  voice: { read: "supertonic/F1", speed: 1, hear: "moonshine" }, /* model/voice for reading aloud, model for dictation (voice-packs.json) */
  alarms: [], /* [{ at: "HH:mm", label, on, rep: daily|weekdays|weekends|days|once, days: [1–7], date }] while Obsidian is open */
  resourceGraph: { enabled: true, mode: "domain", colors: {}, autoTag: false },
  layouts: [],
  weekBudget: null,
  dismissedNotices: [], recovery: false,
    proposalReviews: {}, statementLinks: {}, alertLog: [],
  paperBindings: [],
  expenses: { currency: "₹", categories: ["Food", "Transport", "Lab/Study", "Bills", "Shopping", "Health", "Fun", "Other"], budget: null },
  toolFolders: [], /* folders with programs that are not on PATH (Devspace) */
  resFocusCollapsed: false, /* Resources tab: focus graph panel collapsed (C16) */
  goals: false, /* Settings → Sections: the Goals root and every goal-specific view */
  wikiFolders: [], /* extra wiki folders shown with the Knowledge tree and KB graph (e.g. Pi5 wikis synced into the vault) */
};
const GROUPS = ["paths", "journal", "music", "graph", "expenses", "resourceGraph", "voice", "shape", "learn"]; /* nested objects: merged key by key */
const MUSIC_KEEP = ["library", "libraryAt", "lastYT"];
/* Obsidian's debounce() schedules on activeWindow. Settings (1.13+) is its own window: a timer set while it is
   focused dies when it closes, and the debouncer then only moves its deadline, so every later save is lost for the
   session. Saves and refreshes therefore always schedule on the main window. */
function mainDebounce(fn, ms) {
  let t = null;
  const d = () => { window.clearTimeout(t); t = window.setTimeout(() => { t = null; fn(); }, ms); };
  d.run = () => { if (t === null) return; window.clearTimeout(t); t = null; return fn(); };
  d.cancel = () => { window.clearTimeout(t); t = null; };
  return d;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* keys no longer in DEFAULTS (0.5 points, tabs, nav, closeHour …) are dropped on load */
function mergeCfg(saved = {}) {
  const known = Object.fromEntries(Object.entries(saved).filter(([k]) => k in DEFAULTS));
  const c = { ...structuredClone(DEFAULTS), ...known };
  GROUPS.forEach((g) => (c[g] = { ...structuredClone(DEFAULTS[g]), ...(known[g] || {}) }));
  return c;
}
/* data.json keeps only what differs from DEFAULTS, so later default changes still reach untouched settings */
function diffCfg(c) {
  const o = {};
  Object.keys(c).forEach((k) => {
    if (GROUPS.includes(k)) { const s = {}; Object.keys(c[k] || {}).forEach((k2) => !same(c[k][k2], DEFAULTS[k][k2]) && (s[k2] = c[k][k2])); if (Object.keys(s).length) o[k] = s; }
    else if (!same(c[k], DEFAULTS[k])) o[k] = c[k];
  });
  return o;
}
/* {{date}} {{date:FMT}} {{time}} {{title}} {{yesterday}} {{tomorrow}} (core Templates / Periodic Notes syntax) */
function fillTemplate(src, m, title) {
  return src.replace(/{{\s*(date|time|title|yesterday|tomorrow)\s*(?::\s*([^}]+?))?\s*}}/gi, (_, k, f) => {
    k = k.toLowerCase();
    if (k === "title") return title;
    if (k === "time") return moment().format(f || "HH:mm");
    if (k === "yesterday") return m.clone().subtract(1, "day").format(f || "YYYY-MM-DD");
    if (k === "tomorrow") return m.clone().add(1, "day").format(f || "YYYY-MM-DD");
    return m.format(f || "YYYY-MM-DD");
  });
}
const TASK_RE = /^(\s*)- \[( |x|X)\] (.*)$/;
const DAY = "YYYY-MM-DD", UNSAVED = "sutra-unsaved-note";
/* strict date: frontmatter/milestone values that are not a real calendar day become null (never "Invalid date" or NaN positions) */
const isoDay = (v) => { if (v == null || v === "") return null; const m = moment(v instanceof Date ? v : String(v).slice(0, 10), DAY, true); return m.isValid() ? m.format(DAY) : null; };
const DATE_RE = (e) => new RegExp(`${e}\\s*(\\d{4}-\\d{2}-\\d{2})`, "u");
const { mask, outside } = require("./textsafe.cjs");
const habitAt = (hs, h) => { const x = hs[h.idx]; if (x?.name !== h.name) throw Error("the habits note changed. Look again first"); return x; };
const HABIT_STAMP = /\s*✅\s*(\d{4}-\d{2}-\d{2})\s*$/u; /* only at the end of a habit row */
const REPEATS = [null, "every day", "every 3 days", "every week", "every month"];
/* sorting labels only (never workflow state); fixed order, Unknown last */
const SORTS = ["urgent", "normal", "planned", "unknown"];
const SORT_RE = /\[sort::\s*(urgent|normal|planned|unknown)\s*\]/iu;
const RANK_RE = /\[rank::\s*(\d+)\s*\]/iu; /* Priority list position (C12): smaller = higher, ordered inside its sort group */
const REC_CAP = /\bevery\s+(?:day|week|month|year|weekday|\d+\s+(?:days?|weeks?|months?|years?)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?:\s+on the \d+(?:st|nd|rd|th)?)?\b/i;
const tkey = (t) => JSON.stringify([t.file.path,t.line,t.text]); /* same title may occur on different rows */
const ROOTS = [["dailies", "Routine"], ["goals", "Goals"], ["journal", "Journal"], ["work", "Work"], ["academics", "Academics"]];
/* plan card extras (row 3), chosen per card from the Views menu and saved in frontmatter `tools`; "timeline" there = row 2 shows Timeline */
const VIEWS = [["artifacts", "Artifacts"], ["log", "Log"], ["kanban", "Kanban"], ["gantt", "Gantt"], ["nnl", "Now · Next · Later"]];
/* body sections the plan panels already render: left out of the Notes panel */
const PLAN_SECT = /^(tasks|steps|milestones|resources|artifacts|log|what works|what doesn)/;
const planNotes = (src) => { let skip = false; return src.replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n").filter((l) => {
  const h = l.match(/^##\s+(.*)/); if (h) skip = PLAN_SECT.test(h[1].replace(/^[^\p{L}]+/u, "").toLowerCase()); return !skip && !/^#\s/.test(l); }).join("\n").trim(); };
/* ⚑ / ▲ were the plugin's own default symbols: those (and none) show the Lucide icon; a symbol typed by hand stays */
const planSym = (p) => { const s = String(p.symbol ?? "").trim(); return s && s !== "⚑" && s !== "▲" ? s : null; };
const PLAN_ICO = { goal: ["flag", 38], project: ["briefcase", 205] };
/* Resources tab: frontmatter type → tab label + icon */
const RES_TYPES = [["repository", "Repositories", "folder-git-2"], ["software-resource", "Software", "package"], ["link", "Links", "link"], ["video", "Videos", "video"]];
const JTABS = [["navy", "Me"], /* shown under the name of its note */ ["daily", "Daily"], ["reflect", "Data drop"], ["mind", "Mind"], ["problems", "Problems"]];
/* Journal colour + icon: one hue per tab, one per landing section by meaning (title words decide; unknown titles stay neutral) */
const JTONE = { navy: [38, "user-round"], daily: [205, "sun"], reflect: [175, "droplets"], mind: [270, "brain"], problems: [12, "puzzle"] };
const jTone = (title = "") => [[/purpose/i, 38, "target"], [/doubt/i, 175, "compass"], [/learning/i, 50, "lightbulb"], [/prevent/i, 140, "shield-check"],
  [/visuali[sz]/i, 290, "sparkles"], [/script|mess up/i, 12, "life-buoy"], [/problem.solv|method/i, 25, "search"], [/rule|read every|default code/i, 215, "book-open"]].find(([re]) => re.test(title))?.slice(1) || [null, "bookmark"];
const inTime = (m) => { const min = Math.max(0, Math.ceil(m.diff(moment(), "minutes", true))), h = Math.floor(min / 60); return min < 1 ? "now" : `in ${h ? h + " h " : ""}${min % 60} min`; };
const KANBAN_BOARD = "---\n\nkanban-plugin: board\n\n---\n\n## To do\n\n\n\n## Doing\n\n\n\n## Done\n\n**Complete**\n\n\n\n%% kanban:settings\n```\n{\"kanban-plugin\":\"board\"}\n```\n%%\n";
/* alarm repeat: daily (default) · weekdays · weekends · days (a.days = ISO weekdays 1–7) · once (a.date). Every caller asks alarmOn. */
const REPEAT_ALARM = [["daily", "Daily"], ["weekdays", "Weekdays"], ["weekends", "Weekends"], ["days", "Chosen days"], ["once", "Once"]];
const alarmOn = (a, m) => {
  if (a.on === false || !/^\d\d:\d\d$/.test(a.at || "")) return false;
  const d = moment(m).isoWeekday();
  switch (a.rep || "daily") {
    case "weekdays": return d <= 5;
    case "weekends": return d >= 6;
    case "days": return (a.days || []).includes(d);
    case "once": return moment(m).format(DAY) === a.date;
    default: return true;
  }
};
const repLabel = (a) => a.rep === "days" ? (a.days || []).sort().map((d) => moment().isoWeekday(d).format("dd")).join(" ") || "no days" : a.rep === "once" ? (a.date ? moment(a.date).format("D MMM") : "once") : (REPEAT_ALARM.find((r) => r[0] === (a.rep || "daily")) || [])[1];
/* icons instead of words: one pass after each render. Each rule: [selector, label regex, lucide icon, hue, mode].
   mode "icon" = icon only (the word stays as tooltip + aria-label + screen-reader text; a trailing count stays as a badge);
   mode "lead" = a leading glyph/word becomes the icon, the rest of the text stays. Hue null = theme muted. */
const ROOT_ICO = { dailies: ["repeat-2", 140], goals: ["flag", 38], journal: ["notebook-pen", 270], work: ["briefcase", 205], academics: ["graduation-cap", 290] };
const RTAB_ICO = { prio: ["list-ordered", 38], today: ["sun", 38], week: ["calendar-range", 205], month: ["calendar-days", 270], later: ["calendar-clock", 175], undated: ["circle-dashed", 0] };
const IC = [
  [".atd-cmode", /^Pomodoro$/, "timer", 0, "icon"], [".atd-cmode", /^Timer$/, "hourglass", 38, "icon"], [".atd-cmode", /^Stopwatch$/, "watch", 205, "icon"], [".atd-cmode", /^Alarm$/, "alarm-clock", 270, "icon"],
  [".atd-tool", /^Task list$/, "list-checks", 205, "icon"], [".atd-tool", /^Milestones$/, "milestone", 270, "icon"], [".atd-tool", /^(?:Artifacts|Resources)$/, "package-check", 140, "icon"],
  [".atd-tool", /^Log$/, "scroll-text", null, "icon"], [".atd-tool", /^Kanban$/, "square-kanban", 175, "icon"], [".atd-tool", /^Gantt$/, "chart-gantt", 38, "icon"],
  [".atd-tool", /^Now · Next · Later$/, "columns-3", 12, "icon"], [".atd-tool", /^Timeline$/, "git-commit-horizontal", 290, "icon"],
  [".atd-tool", /^All (\d+)$/, "layers", null, "icon"], [".atd-tool", /^Today (\d+)$/, "sun", 38, "icon"], [".atd-tool", /^This week (\d+)$/, "calendar-range", 205, "icon"],
  [".atd-tool", /^This month (\d+)$/, "calendar-days", 270, "icon"], [".atd-tool", /^Coming up (\d+)$/, "calendar-clock", 175, "icon"], [".atd-tool", /^Undated (\d+)$/, "circle-dashed", null, "icon"],
  [".atd-tool", /^Week$/, "calendar-range", 205, "icon"], [".atd-tool", /^Month$/, "calendar-days", 270, "icon"], [".atd-tool", /^14 weeks$/, "calendar", 38, "icon"],
  [".atd-seg button", /^Work$/, "briefcase", 205, "lead"], [".atd-seg button", /^Month$/, "calendar-days", 270, "icon"], [".atd-seg button", /^Year$/, "calendar", 38, "icon"],
  [".atd-seg button", /^open$/, "circle-dot", 12, "icon"], [".atd-seg button", /^working$/, "loader", 38, "icon"], [".atd-seg button", /^solved$/, "circle-check", 140, "icon"],
  [".atd-hbtn", /^Edit note$/, "pencil", null, "icon"], [".atd-hbtn", /^New in Tasks dialog$/, "square-plus", 205, "icon"], [".atd-hbtn", /^New problem$/, "puzzle", 12, "icon"], [".atd-hbtn", /^Today$/, "locate-fixed", 38, "icon"],
  [".atd-rb", /^Add alarm$/, "alarm-clock-plus", 270, "icon"],
  [".atd-cycle", /^urgent$/, "flame", 0, "icon"], [".atd-cycle", /^normal$/, "circle", 205, "icon"], [".atd-cycle", /^planned$/, "calendar-check", 38, "icon"], [".atd-cycle", /^(?:unknown|unset)$/, "circle-help", null, "icon"],
  [".atd-cycle, .atd-kind", /^↻\s*/, "repeat", 175, "lead"], [".atd-pick", /^⏰\s*/, "alarm-clock", 270, "lead"], [".atd-pick, .atd-chip", /^⌛\s*/, "hourglass", null, "lead"], [".atd-pick", /^📅\s*/, "calendar-plus", 205, "lead"],
  [".atd-chip", /^🖼\s*(?:add )?cover$/, "image", 290, "icon"], [".atd-chip", /^⋯$/, "ellipsis", null, "icon"], [".atd-chip", /^exam\s+/, "file-pen-line", 12, "lead"],
  [".atd-kind", /^habit\b\s*·?\s*/, "sprout", 140, "lead"], [".atd-kind", /^chore\b\s*·?\s*/, "brush", 175, "lead"],
  [".atd-link", /^periodic ⚙$/, "settings-2", null, "icon"], [".atd-link", /^[Oo]pen note ✎$/, "file-pen", null, "icon"], [".atd-link", /^✎$/, "pencil", null, "icon"],
  [".atd-link.atd-sub", /^Log$/, "scroll-text", null, "icon"], [".atd-link", /^board note ✎$/, "file-pen", null, "icon"], [".atd-link", /^syllabus ↗$/, "scroll-text", 290, "icon"],
  [".atd-chip", /^◐\s*/, "circle-dot", 140, "lead"], [".atd-chip", /^✓\s*/, "check", 140, "lead"], [".atd-chip", /^⏰\s*/, "alarm-clock", 270, "lead"], [".atd-chip", /^↻\s*/, "repeat", 175, "lead"],
  [".atd-type", /^●\s*/, "calendar", 205, "lead"], [".atd-tline span", /^●\s*/, "repeat-2", 140, "lead"], [".atd-tline span", /^◷\s*/, "timer", 38, "lead"], [".atd-tline span", /^✓\s*/, "check", 140, "lead"],
  [".atd-mdi", /^⏳\s*/, "hourglass", 0, "lead"], [".atd-mdi", /^☐\s*/, "square", 38, "lead"], [".atd-mdi, .atd-mdal", /^⏰\s*/, "alarm-clock", 270, "lead"], [".atd-mdd", /^◐\s*/, "circle-dot", 140, "lead"],
];
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}` : `${m} min`);
const LEGACY_NAVY = "60 Mind/NEW ME.md"; /* pre-0.6 name of the landing note */
const IMG_RE = /^(png|jpe?g|gif|webp|svg|avif|bmp)$/i;
const hslInt = (h, s, l) => { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return (f(0) << 16) + (f(8) << 8) + f(4); };
const LIST_LABEL = { tracker: "Tracker", tasks: "Tasks", deadlines: "Deadlines", month: "Calendar", clock: "Clock", inbox: "Quick notes" };
const fmtSW = (ms) => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return `${h ? h + ":" : ""}${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(Math.floor(ms / 10) % 100).padStart(2, "0")}`; };
const reflectBody = (m) => `---\ntype: reflect\ncreated: ${m.format("YYYY-MM-DD HH:mm")}\n---\n# Data drop · ${m.format("ddd D MMM, HH:mm")}\n\n## Data drop\n\n\n## How is it affecting me\n\n## Specific moments · events · people\n\n## Thought record\n- Situation: \n- Automatic thought: \n- Evidence for: \n- Evidence against: \n- Balanced thought: \n\n## Next action\n`;
/* clicks on these never expand the surrounding card */
const EXPAND_SKIP = "button,input,select,textarea,a,canvas,label,.atd-link,.atd-chip,.atd-row,.atd-ie,.atd-ie-input,.atd-cb,.atd-md,.atd-hrow2,.atd-trow,.atd-topic,.atd-x,.clickable-icon,.atd-gpanel,.atd-mus,.atd-amb-row,.atd-dot2,.atd-add,.atd-tadd,.atd-more,.atd-slot,.atd-mh,.atd-clock-modes,.atd-alarm,.atd-sep,.atd-logrow,.atd-sub-chip,.atd-tile,.atd-timer-c,.atd-repeat";
/* Kanban = Kanban plugin board (needs obsidian-kanban); Gantt: shortcut: time scale not defined yet (design P2), enable when specified */
let LATER_TOOLS = ["kanban"];

/* ---------------- parsing ---------------- */
// Visibility starts on the earlier date. Only the deadline determines lateness when both exist.
const actionDay = t => t.sched && (!t.due || t.sched < t.due) ? t.sched : t.due;
function parseTask(body) {
  const fields = mask(body), tags = (fields.match(/(?<!\S)#[\p{L}\d_\/-]+/gu) || []).map((t) => t.slice(1));
  const g = (re) => { const m = fields.match(re); return m ? m[1] : null; };
  const text = outside([/[📅⏳✅➕🛫]\s*\d{4}-\d{2}-\d{2}/gu, /⏰\s*\d{1,2}:\d{2}/gu, SORT_RE, RANK_RE, /🔁[^📅⏳✅➕🛫⏰🔺⏫🔼🔽⏬\[#]*/gu, /[⏫🔺🔼🔽⏬]/gu, /(?<!\S)#[\p{L}\d_\/-]+/gu].reduce((s, re) => outside(s, re), body), /\s+/g, " ").trim();
  return {
    text, tags, area: tags[0] ? tags[0].toLowerCase() : null,
    due: g(DATE_RE("📅")), sched: g(DATE_RE("⏳")), done: g(DATE_RE("✅")), created: g(DATE_RE("➕")), start: g(DATE_RE("🛫")), mark: g(/([🔺⏫🔼🔽⏬])/u), at: g(/⏰\s*(\d{1,2}:\d{2})/u),
    rec: (fields.match(/🔁\s*([^📅⏳✅➕🛫⏰🔺⏫🔼🔽⏬\[#]+)/u) || [])[1]?.trim() || null,
    prio: fields.includes("🔺") ? 2 : fields.includes("⏫") ? 1 : 0,
    sort: (fields.match(SORT_RE) || [])[1]?.toLowerCase() || null,
    rank: +(fields.match(RANK_RE) || [])[1] || null,
    linktexts: [...body.matchAll(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g)].map((m) => m[1]),
  };
}
/* takes the one completion date off a line; two of them cannot be told apart */
function unstamp(ln) {
  const re = /\s*✅\s*\d{4}-\d{2}-\d{2}/gu;
  if ([...mask(ln).matchAll(re)].length > 1) throw Error("Two completion dates on this line. Edit in source.");
  return outside(ln, re);
}
function editTask(t, patch) {
  let raw=t.raw.replace(/\r$/,'');
  const refuse=()=>{throw Error('Ambiguous task. Edit in source.')};
  const fields={at:[/⏰\s*\d{1,2}:\d{2}/u,'⏰ '],due:[DATE_RE('📅'),'📅 '],sched:[DATE_RE('⏳'),'⏳ '],
    rank:[RANK_RE,'[rank:: ',']'],sort:[SORT_RE,'[sort:: ',']'],rec:[/🔁\s*[^📅⏳✅➕🛫⏰🔺⏫🔼🔽⏬\[#]+/u,'🔁 ']};
  for(const [key,value] of Object.entries(patch)){
    if(key==='prio')continue; // legacy priority is independent of the explicit sort override
    if(/[\r\n]/.test(String(value)))refuse();
    const shown=mask(raw);
    if(key==='text'){
      const i=raw.indexOf(t.text,raw.indexOf('] ')+2);
      if(!t.text||i<0||i!==raw.lastIndexOf(t.text)||parseTask(value).text!==value)refuse();
      raw=raw.slice(0,i)+value+raw.slice(i+t.text.length);continue;
    }
    if(key==='tags'){
      const tags=[...shown.matchAll(/(?<!\S)#[\p{L}\d_\/-]+/gu)];
      if(!value[0]||tags.length!==t.tags.length)refuse();
      const keep=[...value.slice(1)];
      for(const hit of tags.slice(1).reverse()){
        const i=keep.indexOf(hit[0].slice(1));if(i>=0)keep.splice(i,1);
        else raw=raw.slice(0,hit.index)+raw.slice(hit.index+hit[0].length);
      }
      if(keep.length)refuse();
      if(tags.length){const h=tags[0];raw=raw.slice(0,h.index)+'#'+value[0]+raw.slice(h.index+h[0].length);continue;}
    }
    const [re,prefix,end]=fields[key]||[null,'#'];
    const hits=re?[...shown.matchAll(new RegExp(re.source,re.flags+'g'))]:[];
    if(hits.length>1)refuse();
    const token=value?prefix+(key==='tags'?value[0]:value)+(end||''):'';
    if(hits.length){
      const i=hits[0].index,match=hits[0][0].trimEnd();
      if(raw.slice(i,i+match.length)!==match||key==='rec'&&!/^🔁\s*every (day|3 days|week|month)$/u.test(match))refuse();
      raw=raw.slice(0,i)+token+raw.slice(i+match.length);
    }else if(token){
      const i=shown.search(/\s+(?=[🔺⏫🔼🔽⏬📅⏳✅➕🛫🔁])/u);
      raw=i<0?raw+' '+token:raw.slice(0,i)+' '+token+raw.slice(i);
    }
  }
  return raw;
}
function serializeTask(t) {
  /* ⏰ and [sort::] go before the Tasks-plugin emoji fields: Tasks only parses a trailing run of its own fields */
  return `${t.indent || ""}- [${t.checked ? "x" : " "}] ${t.text}${(t.tags || []).map((x) => ` #${x}`).join("")}${t.at ? ` ⏰ ${t.at}` : ""}${t.sort ? ` [sort:: ${t.sort}]` : ""}${t.rank ? ` [rank:: ${t.rank}]` : ""}`
    + `${t.mark ? ` ${t.mark}` : ""}${t.rec ? ` 🔁 ${t.rec}` : ""}${t.due ? ` 📅 ${t.due}` : ""}${t.sched ? ` ⏳ ${t.sched}` : ""}`
    + `${t.start ? ` 🛫 ${t.start}` : ""}${t.created ? ` ➕ ${t.created}` : ""}${t.checked && t.done ? ` ✅ ${t.done}` : ""}`;
}
/* legacy ⏫/🔺 (and "!" capture) read as Urgent; no label = Unknown */
const sortOf = (t) => t.sort || (t.prio ? "urgent" : "unknown");
const sortRank = (t) => SORTS.indexOf(sortOf(t));
function nextDate(rec,from){
  const next=require('./recur.cjs').nextDate(rec,from);
  if(!next||next<=from||!moment(next,DAY,true).isValid())throw Error('Unsupported repeat. Check the rule in source.');
  return moment(next,DAY,true);
}
/* "Call bank #errand @fri @11:00 ! every week" -> text #errand ⏰ 11:00 [sort:: urgent] 🔁 every week 📅 date */
function expandCapture(raw) {
  let s = raw.trim(), due = null, at = null, sort = "", rec = null;
  if (!mask(s).includes("🔁")) s = outside(s, REC_CAP, (m) => { rec = m.toLowerCase().replace(/\s+/g, " "); return ""; }); /* repeat only when typed (C10) */
  s = outside(s, /@(\d{1,2}:\d{2})\b/, (_, t) => { at = t; return ""; });
  s = outside(s, /@(today|tomorrow|mon|tue|wed|thu|fri|sat|sun|\d{4}-\d{2}-\d{2})\b/i, (_, w) => {
    const k = w.toLowerCase();
    if (k === "today") due = moment(); else if (k === "tomorrow") due = moment().add(1, "day");
    else if (/^\d{4}/.test(k)) due = moment(k, DAY);
    else { due = moment().add(1, "day"); while (due.format("ddd").toLowerCase() !== k) due.add(1, "day"); }
    return "";
  });
  if (/!\s*$/.test(mask(s))) { sort = " [sort:: urgent]"; s = s.replace(/!\s*$/, ""); }
  s = outside(s, /\s+/g, " ").trim();
  return `${s}${at ? ` ⏰ ${at}` : ""}${sort}${rec ? ` 🔁 ${rec}` : ""}${due ? ` 📅 ${due.format(DAY)}` : ""}`;
}
function hue(name) { let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
const NAMED = { red: 0, orange: 30, amber: 40, yellow: 55, green: 130, teal: 175, cyan: 190, blue: 215, purple: 270, pink: 320 };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const safeName = (s) => s.replace(/[\\/:*?"<>|#^[\]]/g, "").trim().slice(0, 80) || "Untitled";
/* Study: remark kinds under a practice answer, stored as "    - #kind text" (tags = colour in notes and graph search) */
const STUDY_TAGS = [["syllabus", 280], ["course", 35], ["topic", 210], ["subtopic", 170]];
const REMARKS = ["learning", "trap", "pattern"], REMARK_RE = /^\s{2,}- #(learning|trap|pattern)\b\s*(.*)$/;
const courseBody = () => "---\ncode: \nexam: \ncover: \ntags:\n  - study/course\n---\n## Introduction\n";
const daysTo = (d) => moment(d).startOf("day").diff(moment().startOf("day"), "days");
const relDay = (d) => { const n = daysTo(d); return n < 0 ? `${-n}d late` : n === 0 ? "Today" : n === 1 ? "Tmrw" : n < 7 ? moment(d).format("ddd D") : moment(d).format("D MMM"); };
const ago = (ms) => { const n = moment().startOf("day").diff(moment(ms).startOf("day"), "days"); return n <= 0 ? "today" : n === 1 ? "1d ago" : `${n}d ago`; };
const flat = (v) => (v === undefined || v === null || v === "" ? "∅" : String(v).replace(/\s+/g, " "));
const short = (v) => flat(v).slice(0, 60);
/* 0.10.1 sub-projects: frontmatter `parent:` → link text. Accepts "[[Note]]", "[[path/Note|alias]]", "Note", "path/Note.md"
   and an unquoted [[Note]] that YAML reads as a nested list. "" = no parent. */
const parentLinktext = (v) => { while (Array.isArray(v)) v = v[0]; if (v == null || typeof v === "object") return "";
  return String(v).trim().replace(/^!?\[\[/, "").replace(/\]\]$/, "").split("|")[0].split("#")[0].trim().replace(/\.md$/i, ""); };
const byDeadline = (a, b) => String(a.deadline || "9").localeCompare(String(b.deadline || "9")); /* plan tiles: nearest deadline first, undated last */
const DOWS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/* ---------------- data store ---------------- */
/* ---------- T3/T4 Track kinds: daily ## Track lines; values stay private in the daily note ---------- */
const TRACK_KINDS = { sleep: "Sleep", cook: "Cooking", clean: "Cleaning", laundry: "Laundry", workout: "Workout", organize: "Organizing", med: "Med", read: "Reading", study: "Study" };
const TRACK_HABITS = { workout: /^workout\b/i, clean: /^cleaning\b/i, organize: /^cleaning\b/i, read: /^read\b/i, study: /^study block\b/i };
function trackInput(raw) {
  const t = String(raw || "").replace(/[\r\n]/g, " ").trim().split(/\s+/).filter(Boolean), kind = (t.shift() || "").toLowerCase();
  if (!Object.hasOwn(TRACK_KINDS, kind)) throw new Error(`Start with one of: ${Object.keys(TRACK_KINDS).join(", ")}.`);
  if (t.some((w) => /[[\]]/.test(w))) throw new Error("Type plain values; the dashboard writes the fields.");
  if (kind === "sleep") {
    const h = Number(t[0]), q = t.length > 1 ? Number(t[1]) : null;
    if (t.length > 2 || !/^\d{1,2}(?:\.\d{1,2})?$/.test(t[0] || "") || !(h > 0 && h <= 24)) throw new Error("Sleep: hours (0–24), then optional quality 1–5, e.g. sleep 7.5 4.");
    if (q != null && !(Number.isInteger(q) && q >= 1 && q <= 5)) throw new Error("Sleep quality is a whole number 1–5.");
    return { kind, label: "", h, q, min: null };
  }
  let min = null; if (t.length && /^\d+$/.test(t[t.length - 1])) min = Number(t.pop());
  if (min != null && !(min >= 1 && min <= 1440)) throw new Error("Minutes must be 1–1440.");
  const label = t.join(" ");
  if (kind === "med" && (!label || min != null)) throw new Error("Med: name only, e.g. med vitamin-d.");
  if ((kind === "read" || kind === "study") && (!label || min == null)) throw new Error(`${TRACK_KINDS[kind]}: title, then minutes, e.g. ${kind === "read" ? "read Attention paper 25" : "study Signals 50"}.`);
  if (kind === "workout" && min == null) throw new Error("Workout: type, then minutes, e.g. workout calisthenics 30.");
  return { kind, label, h: null, q: null, min };
}
function trackLine(x, at) { return `- ${x.kind}${x.label ? " " + x.label : ""}${x.h != null ? ` [h:: ${x.h}]` : ""}${x.q != null ? ` [q:: ${x.q}]` : ""}${x.min != null ? ` [min:: ${x.min}]` : ""} ${at}`; }
function parseMetricLine(line) {
  const m = line.match(/^\s*- (?!\[[ xX]\] )([a-z]+)(.*?)\s(\d{2}:\d{2})$/); if (!m || !Object.hasOwn(TRACK_KINDS, m[1])) return null;
  const f = {}, label = m[2].replace(/\s\[(h|q|min):: (\d+(?:\.\d+)?)\]/g, (_, k, v) => { f[k] = Number(v); return ""; }).trim();
  const x = { kind: m[1], label, h: f.h ?? null, q: f.q ?? null, min: f.min ?? null, at: m[3] };
  if (x.kind === "sleep" ? !(x.h > 0 && x.h <= 24) : (x.min != null && !(x.min >= 1 && x.min <= 1440))) return null;
  return x;
}
/* ---------- end Track kinds ---------- */
/* ---------- focus attribution: daily Log is canonical; Activity is an audit mirror ---------- */
function parseFocusLine(line) {
  const m = line.match(/^- (\d{1,2}:\d{2}) · (\d+) min focus(?: · (.*))?$/); if (!m) return null;
  let label = m[3] || "", target = "", id = "";
  label = label.replace(/\s*\[focus-id:: ([a-z0-9-]+)\]$/, (_, s) => { id = s; return ""; });
  label = label.replace(/\s*\[for:: \[\[(.*?)\]\]\]$/, (_, s) => { target = s; return ""; });
  return { at: m[1], min: Number(m[2]), label: label.trim(), target, id };
}
function focusTotals(entries, from, to) {
  const seen = new Set(), groups = new Map();
  entries.forEach((x) => { if (x.day < from || x.day > to || !Number.isFinite(x.min) || x.min <= 0 || x.id && seen.has(x.id)) return;
    if (x.id) seen.add(x.id); const key = x.target || ""; groups.set(key, (groups.get(key) || 0) + x.min); });
  return [...groups].map(([target, min]) => ({ target, min })).sort((a, b) => b.min - a.min);
}
/* ---------- end focus attribution ---------- */
/* ---------- ResourceGraphPolicy: classification / colour policy, independent of graph renderers ---------- */
const ResourceGraphPolicy = (() => {
  const types = { repository: "#80a9e6", "software-resource": "#b49bda", link: "#d58cba", video: "#73b9bb" };
  const states = { new: "#88a8db", reviewing: "#baa0d7", using: "#6ebbb1", reference: "#aeb989", archived: "#979da8" };
  const palette = ["#86afe8", "#c994c6", "#70b9b3", "#de9e80", "#afa0dc", "#adc58b", "#df939c", "#8ebecb"];
  const domains = { biomedical: "#d396b3", "signal-processing": "#88b9d9", electronics: "#dba277", embedded: "#99b487", "tablet-eink": "#af9dcf", "ai-models": "#a39bdf", "ai-agents": "#80afdb", "generative-media": "#d08cbd", "knowledge-pkm": "#73b8b2", "game-dev": "#b3bf81", "systems-infra": "#83a5c4", "desktop-tools": "#c4a47d", "web-ui-design": "#c794d2", learning: "#a6ba81", robotics: "#d99890", "ai-news": "#91b3ca", "science-math": "#aaabda" };
  const slug = (s) => String(s || "").toLowerCase().trim().replace(/^#/, "").replace(/[^a-z0-9/-]+/g, "-").replace(/^-+|-+$/g, "");
  const tags = (value) => (Array.isArray(value) ? value : typeof value === "string" ? value.split(/[\s,]+/) : []).filter((s) => typeof s === "string");
  const list = (v) => Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  const hash = (s) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0);
  function classify(fm, path, root) {
    if (!path.startsWith(root + "/") || !path.endsWith(".md")) return null;
    const rel = path.slice(root.length + 1), inferred = /^Repositories\//i.test(rel) ? "repository" : /^Software\//i.test(rel) ? "software-resource" : /^Links\//i.test(rel) ? "link" : /^Media\//i.test(rel) ? "video" : "";
    const type = typeof fm.type === "string" ? fm.type : fm.type == null ? inferred : ""; if (!Object.hasOwn(types, type)) return null;
    const ts = tags(fm.tags), domainTags = ts.map((t) => slug(t)).filter((t) => t.startsWith("domain/")).map((t) => t.slice(7));
    const ds = [...new Set([...list(fm.domains).map(slug), ...domainTags].filter((d) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d)))].sort();
    const requested = slug(fm.primary_domain), primary = ds.includes(requested) ? requested : ds[0] || "unclassified";
    const stateTags = ts.map((t) => slug(t)).filter((t) => t.startsWith("resource/")).map((t) => t.slice(9));
    const status = Object.hasOwn(states, fm.resource_status) ? fm.resource_status : Object.keys(states).find((s) => stateTags.includes(s)) || "new";
    return { type, domains: ds, primary, status, tags: ts };
  }
  function style(meta, cfg = {}) {
    const mode = ["domain", "type", "status"].includes(cfg.mode) ? cfg.mode : "domain", key = mode === "domain" ? meta.primary : mode === "type" ? meta.type : meta.status;
    const base = mode === "type" ? types[key] : mode === "status" ? states[key] : key === "unclassified" ? "#9da4b0" : domains[key] || palette[hash(key) % palette.length];
    const override = cfg.colors?.[mode + ":" + key], color = typeof override === "string" && /^#[\da-f]{6}$/i.test(override) ? override : base;
    return { mode, key, color, label: key === "unclassified" ? "Unclassified" : key.replace(/-/g, " "), rgb: parseInt(color.slice(1), 16) };
  }
  function patchTags(fm, meta) {
    const original = tags(fm.tags), keep = original.filter((t) => { const s = slug(t); return !s.startsWith("resource/") || !Object.hasOwn(states, s.slice(9)) || s === `resource/${meta.status}`; }), present = new Set(keep.map(slug)), wanted = [`ref/${meta.type}`, ...meta.domains.map((d) => `domain/${d}`), `resource/${meta.status}`];
    const added = wanted.filter((t) => !present.has(t));
    return { tags: [...keep, ...added], added, type: meta.type, status: meta.status, changed: added.length > 0 || keep.length !== original.length || fm.type == null || fm.resource_status !== meta.status };
  }
  function nativeGroups(records, root, cfg) {
    if (cfg.enabled === false) return [];
    const groups = new Map(), quote = (s) => JSON.stringify(s);
    records.forEach(({ path, meta }) => { const s = style(meta, cfg); if (!groups.has(s.key)) groups.set(s.key, { s, paths: [] }); groups.get(s.key).paths.push(path); });
    const out = [...groups.values()].sort((a, b) => a.s.key.localeCompare(b.s.key)).map(({ s, paths }) => ({ query: `path:${quote(root)} (${paths.sort().map((p) => `path:${quote(p)}`).join(" OR ")})`, color: { a: 1, rgb: s.rgb } }));
    out.push({ query: `path:${quote(root)}`, color: { a: 1, rgb: 0x9da4b0 } }); return out;
  }
  return { classify, style, patchTags, nativeGroups, states, tags };
})();
/* ---------- end ResourceGraphPolicy ---------- */

/* ---------- expenses: integer minor units; pure helpers also exercised by tools/test_expenses.cjs ---------- */
function expenseCents(value, allowZero = false) {
  const s = String(value).trim();
  if (!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/.test(s)) throw new Error("Use an amount with up to two decimals, e.g. 250 or 250.50.");
  const [whole, frac = ""] = s.split("."), cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!allowZero && !cents) throw new Error("Amount must be greater than zero.");
  return cents;
}
function expenseAmount(cents) { return (cents / 100).toFixed(2).replace(/\.00$/, ""); }
function expenseInput(raw, cfg) {
  let s = String(raw).trim(); if (/[\r\n]/.test(s)) throw new Error("Use one line per expense.");
  if (s.startsWith("₹")) s = s.slice(1).trimStart(); else if (s.startsWith(cfg.currency)) s = s.slice(cfg.currency.length).trimStart();
  const m = s.match(/^(\S+)(?:\s+([\s\S]*))?$/); if (!m) throw new Error("Enter an amount, category and optional note: 250 food lunch.");
  const cents = expenseCents(m[1]); let rest = (m[2] || "").trim(), category = "Other";
  const cat = [...cfg.categories].sort((a, b) => b.length - a.length).find((c) => rest.toLowerCase() === c.toLowerCase() || rest.toLowerCase().startsWith(c.toLowerCase() + " "));
  if (cat) { category = cat; rest = rest.slice(cat.length).trim(); }
  return { cents, category, note: rest };
}
function parseTrackLine(line, cfg) {
  const m = line.match(/^\s*- (?!\[[ xX]\] )(.+)$/); if (!m) return null;
  let raw = m[1], at = (raw.match(/\s(\d{2}:\d{2})$/) || [])[1] || "", pay = (raw.match(/\s\[pay:: (upi|card|cash)\]/) || [])[1] || "";
  if (!raw.startsWith("₹") && !raw.startsWith(cfg.currency) && !/^\d+(?:\.\d{1,2})?\s/.test(raw)) return null; /* other Track kinds stay private and untouched */
  raw = raw.replace(/\s\d{2}:\d{2}$/, "").replace(/\s\[pay:: (upi|card|cash)\]/, "");
  try { return { kind: "expense", ...expenseInput(raw, cfg), at, pay }; } catch (_) { return null; }
}
function appendExpense(src, line) {
  const {fenceInside,linesOf,rejoin}=require('./textsafe.cjs'),L=linesOf(src),mask=fenceInside(L);
  let start=-1,end=L.length;
  for (let i = 0; i < L.length; i++) {
    if (mask[i]) continue;
    if (start < 0 && /^##\s+Track\s*$/i.test(L[i])) start = i;
    else if (start >= 0 && /^#{1,2}\s/.test(L[i])) { end = i; break; }
  }
  if (start < 0) { while (L.length && !L[L.length - 1].trim()) L.pop(); L.push("", "## Track", line, ""); return rejoin(src, L); }
  while (end > start + 1 && !L[end - 1].trim()) end--;
  L.splice(end, 0, line); return rejoin(src, L);
}
function expenseSummary(entries, month) {
  const rows = entries.filter((x) => x.day.slice(0, 7) === month).sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at) || b.line - a.line);
  const categories = new Map(); let cents = 0;
  rows.forEach((x) => { cents += x.cents; categories.set(x.category, (categories.get(x.category) || 0) + x.cents); });
  if (!Number.isSafeInteger(cents)) throw new Error("Expense total is too large to display safely.");
  return { rows, cents, categories: [...categories].sort((a, b) => b[1] - a[1]) };
}
/* ---------- end expense helpers ---------- */
class Store {
  constructor(plugin) { this.plugin = plugin; this.app = plugin.app; }
  change(file,fn,guard){return require('./recovery.cjs').change(this,file,fn,guard)}
  get cfg() { return this.plugin.cfg; }
  get P() { return this.cfg.paths; }
  today() { return moment().format(DAY); }
  file(p) { return this.app.vault.getAbstractFileByPath(normalizePath(p)); }
  fm(p) { const f = typeof p === "string" ? this.file(p) : p; return f ? this.app.metadataCache.getFileCache(f)?.frontmatter || {} : {}; }
  inDir(f, dir) { return f.path.startsWith(dir + "/"); }
  /* journal notes: <paths.daily|weekly|monthly>/<moment(format)>.md; formats may contain "/" (nested folders) */
  cad(c) { return c === "weekly" || c === "monthly" ? c : "daily"; }
  fmt(c) { c = this.cad(c); return this.cfg.journal[c + "Format"] || DEFAULTS.journal[c + "Format"]; }
  periodPath(cadence, m = moment()) { const c = this.cad(cadence); return normalizePath(`${this.P[c]}/${moment(m).format(this.fmt(c))}.md`); }
  relName(f, c) { return f.path.slice(this.P[c].length + 1).replace(/\.md$/i, ""); }
  /* YYYY-MM-DD the note stands for (period start for weekly/monthly); daily falls back to the file name */
  periodDay(f, c) { const m = moment(this.relName(f, c), this.fmt(c), true); return m.isValid() ? m.format(DAY) : c === "daily" ? f.basename : null; }
  /* D.log key: daily = YYYY-MM-DD, weekly/monthly = "w:"/"m:" + formatted name, so formats never collide */
  habitKey(h, m = moment()) { const c = this.cad(h.cadence); return c === "daily" ? moment(m).format(DAY) : `${c[0]}:${moment(m).format(this.fmt(c))}`; }
  /* Notes inside a project's linked code folder are its sheets, not more projects. */
  codeDirs() { return this.app.vault.getMarkdownFiles().filter((f) => this.inDir(f, this.P.projects)).map((f) => this.fm(f).code_folder).filter((x) => typeof x === "string" && x.trim()).map((x) => normalizePath(x) + "/"); }
  planKind(f) { if (f && (this.codeFolders ||= this.codeDirs()).some((d) => f.path.startsWith(d))) return null; return this.inDir(f, this.P.goals) ? "goal" : this.inDir(f, this.P.projects) ? "project" : null; }

  /* the index is rebuilt only when the vault, cfg or day changed; navigation and ticks reuse it */
  async load() {
    /* only settings that shape the index count: player, graph, timer and alarm state never force a vault pass */
    const { music, voice, ngraph, lastStop, alarms, ambVolume, focusMin, focusPresets, contract, sitePermissions, openOnStartup, reminders, systemNotify, ...ix } = this.plugin.cfg;
    const key = this.today() + JSON.stringify(ix);
    if (this.loading) return this.loading; /* one pass at a time: concurrent renders share it */
    if (this.data && !this.dirty && key === this.key) return this.data;
    this.dirty = false; /* cleared before the pass: an edit during it marks dirty again */
    this.loading = this.reindex().then((d) => { this.key = key;  return d; }, (e) => { this.dirty = true; throw e; }).finally(() => { this.loading = null; });
    return this.loading;
  }
  async reindex() {
    const { vault } = this.app, P = this.P, today = this.today(), navy = this.navyPath(); this.codeFolders = this.codeDirs();
    const pillars = {}; (this.fm(P.pillars).pillars || []).forEach((p) => (pillars[p.name] = { ...p, h: NAMED[p.color] ?? hue(p.name) }));
    const habits = (this.fm(P.habits).habits || []).map((h, idx) => ({ cadence: "daily", ...h, idx }));
    const D = { navy: [], pillars, habits, tasks: [], plan: [], events: [], deadlines: [], badDates: [], plans: [], rules: [], problems: [], courses: {}, subNotes: {},
      log: {}, days: {}, focus: [], expenses: [], metrics: [], areaFiles: {}, journalAt: 0 };
    for (const f of vault.getMarkdownFiles()) {
      const fm = this.fm(f);
      if (fm["kanban-plugin"]) continue; /* Kanban boards: their cards are board items, not tasks, and the note is not a plan */
      if (this.inDir(f, P.knowledge)) { await this.loadTopic(D, f, fm); await this.courseTasks(D, f); continue; }
      if (f.path.startsWith("60 Mind/") || f.path === P.rules || f.path === P.purpose || f.path === navy) D.journalAt = Math.max(D.journalAt, f.stat.mtime);
      if (this.cfg.skip.some((s) => f.path.startsWith(s + "/")) || f.path.includes("/Recovered drafts/") || f.path === P.habits || f.path === P.pillars) continue;
      if (this.inDir(f, P.calendar)) { D.events.push({ ...fm, file: f }); continue; }
      if (this.inDir(f, P.deadlines)) { if (fm.due) { const due = isoDay(fm.due); if (due) D.deadlines.push({ ...fm, due, file: f }); else D.badDates.push(f.path); } continue; }
      const kind=this.planKind(f),isDaily=this.inDir(f,P.daily);
      const cad=isDaily?'daily':this.inDir(f,P.weekly)?'weekly':this.inDir(f,P.monthly)?'monthly':null;
      const isJournal=!!cad,isProblem=this.inDir(f,P.problems);
      if(this.inDir(f,P.areas)&&!isProblem&&f.path!==P.rules)D.areaFiles[f.basename.toLowerCase()]=f;
      if(!isJournal&&!kind&&!isProblem&&f.path!==navy&&f.path!==P.rules&&f.path!==P.inbox&&!this.inDir(f,P.work))continue;
      const source = await vault.cachedRead(f), lines = source.split(/\r?\n/);
      let sourceRevision;
      if (f.path === navy) D.navy = this.parseNavy(lines);
      if (f.path === P.rules) { lines.forEach((l, i) => { const m = l.match(/^- (?!\[[ xX]\] )(.+)$/); if (m) D.rules.push({ text: m[1], raw: l, line: i }); }); continue; }
      if (isProblem) { D.problems.push(this.parseQA(f, fm, lines)); continue; }
      const plan = kind ? { ...fm, kind, file: f, title: fm.title || f.basename, archived: fm.status === "archived" || fm.status === "done",
        works: [], doesnt: [], milestones: [], artifacts: [], logLines: [], engineering: [] } : null;
      if (plan) D.plans.push(plan);
      const dkey = isDaily ? this.periodDay(f, "daily") : null;
      if (!isJournal && f.path !== P.inbox && !this.inDir(f, P.work) && !plan) continue;
      /* two notes for one day (e.g. after a format change): the one at the format's exact path wins */
      const exact = isDaily && this.periodPath("daily", moment(dkey, DAY)) === f.path;
      if (isDaily && (exact || !D.days[dkey]?.exact)) D.days[dkey] = { fm, file: f, exact };
      let section = "";
      const mask=require('./textsafe.cjs').fenceInside(lines,true);
      lines.forEach((ln, i) => {
        if(mask[i])return;
        if ((isDaily||plan) && /^#\s/.test(ln)) { section = ""; return; }
        const h = ln.match(/^##\s+(.*)/); if (h) { section = h[1].trim().toLowerCase(); return; }
        if(isDaily && section==='budget entries' && D.days[dkey]?.file===f){
          const match=ln.match(/^- (Allowance|Refund|Transfer|Commitment) · (\S+) · (.+)$/);
          if(match){
            const day=D.days[dkey];
            try{(day.adjustments ||= []).push({kind:match[1],cents:expenseCents(match[2]),reference:match[3],day:dkey})}
            catch{day.invalidBudget=true}
          }else if(ln.startsWith('- '))D.days[dkey].invalidBudget=true;
          return;
        }
        if(isDaily && section==='day review' && D.days[dkey]?.file===f && ln.startsWith('- **Review** · ')){
          (D.days[dkey].reviews ||= []).push(ln.slice(15));return;
        }
        if (plan) {
          if(section==='engineering log'){
            const entry=ln.match(/^- \*\*(.+?)\*\* · (.*?) · (.*)$/);
            if(entry)plan.engineering.push(entry.slice(1));
            return;
          }
          if (/what works|what doesn/.test(section)) { const m = ln.match(/^- (?!\[[ xX]\] )(.+)$/); if (m) plan[section.includes("works") ? "works" : "doesnt"].push({ text: m[1], raw: ln, line: i }); return; }
          if (section === "milestones") {
            ln = ln.replace(/\r$/, '');
            const m = ln.match(/^- \[( |x|X)\] (.*)$/);
            if (m) {
              const label=kind==='project'?require('./planning.cjs').phaseLabel(m[2]):{body:m[2]};
              plan.milestones.push({ ...parseTask(label.body), phase:label.name, phaseError:label.invalid, checked: m[1] !== " ", raw: ln, line: i, sourceRevision: sourceRevision ||= require("./planning.cjs").revision(f.path,source), history: [] });
            }
            else { const hm = ln.match(/^\s{2,}- (.+)$/); if (hm && plan.milestones.length) plan.milestones[plan.milestones.length - 1].history.push(hm[1]); }
            return;
          }
          if (section === "artifacts" || section === "resources") { const m = ln.match(/^- (?!\[[ xX]\] )(.+)$/); if (m) plan.artifacts.push({ text: m[1], raw: ln, line: i }); return; }
          if (section === "log") { const m = ln.match(/^- (.+)$/); if (m) plan.logLines.push(m[1]); return; }
        }
        if (isDaily && section === "track") { const x = parseTrackLine(ln, this.cfg.expenses); if (x) D.expenses.push({ ...x, day: dkey, file: f, line: i }); else { const y = parseMetricLine(ln); if (y) D.metrics.push({ ...y, day: dkey, file: f }); } return; }
        if (isDaily && section === "log") { const x = parseFocusLine(ln); if (x) D.focus.push({ ...x, day: dkey, file: f }); return; }
        const m = ln.match(TASK_RE); if (!m) return;
        const checked = m[2] !== " ";
        if (isJournal && section === "habits") {
          if (!checked) return;
          const dd = (m[3].match(HABIT_STAMP) || [])[1], name = m[3].replace(HABIT_STAMP, "").trim();
          const key = isDaily ? dkey : `${cad[0]}:${this.relName(f, cad)}`;
          (D.log[key] ||= {})[name] = dd || (isDaily ? dkey : this.periodDay(f, cad));
          return;
        }
        if (isJournal && section !== "plan") return;
        const t = { ...parseTask(m[3]), indent: m[1], checked, file: f, line: i, raw: ln, sourceRevision: sourceRevision ||= require("./planning.cjs").revision(f.path,source) };
        t.links = t.linktexts.map((lt) => this.app.metadataCache.getFirstLinkpathDest(lt, f.path)?.path).filter(Boolean);
        if (isDaily && section === "plan") { t.plan = true; t.day = dkey; if (checked && !t.done) t.done = dkey; if (dkey === today) D.plan.push(t); }
        if (!t.area) t.area = f.path === P.inbox ? "inbox" : t.plan ? "plan" : plan ? plan.kind : f.basename.toLowerCase();
        D.tasks.push(t);
      });
    }
    D.focus = D.focus.filter((x) => D.days[x.day]?.file === x.file);
    D.metrics = D.metrics.filter((x) => D.days[x.day]?.file === x.file);
    /* habit link: a Track line ticks a daily habit carrying `track: <kind>`; read-side only, no second write */
    D.metrics.forEach((x) => D.habits.forEach((h) => { if (this.cad(h.cadence) === "daily" && [].concat(h.track || []).includes(x.kind)) (D.log[x.day] ||= {})[h.name] ||= x.day; }));
    D.expenses = D.expenses.filter((x) => D.days[x.day]?.file === x.file);
    const tf = D.days[today]?.file; D.plan = D.plan.filter((t) => t.file === tf);
    /* topic order: the course note's `order:` list (drag), unlisted topics after it in the order they were added */
    Object.values(D.courses).forEach((c) => { const o = c.order || [], rank = (t) => { const i = o.indexOf(t.file.basename); return i < 0 ? 1e15 + t.file.stat.ctime : i; }; c.topics.sort((a, b) => rank(a) - rank(b)); });
    const byPath = Object.fromEntries(D.plans.map((p) => [p.file.path, p]));
    /* many-to-many: a task belongs to the plan note it sits in and to every plan it [[links]] */
    D.tasks.forEach((t) => (t.ctx = [...new Set([t.file.path, ...t.links].filter((p) => byPath[p]))]));
    D.byPath = byPath;
    this.linkParents(D);
    this.data = D; return D;
  }
  /* 0.10.1 sub-projects (docs/spec-0.10.1-subprojects.md): a project note's `parent:` links another project note.
     p.parentRef = resolved parent path · p.parentPath = valid parent (null = top-level) · p.parentErr = why the link is ignored
     (not found / not a project / self-link / cycle; warned once) · p.children = valid direct sub-projects. Goals are untouched. */
  linkParents(D) {
    const projects = D.plans.filter((p) => p.kind === "project"), mc = this.app.metadataCache, low = (s) => String(s).toLowerCase();
    const byName = (lt) => { const k = low(lt); return projects.filter((q) => low(q.title) === k || [].concat(q.aliases || q.alias || []).some((a) => low(a) === k)); };
    projects.forEach((p) => {
      Object.assign(p, { children: [], parentRef: null, parentPath: null, parentErr: null });
      const lt = parentLinktext(p.parent); if (!lt) return;
      const f = mc.getFirstLinkpathDest(lt, p.file.path), matches = f ? [D.byPath[f.path]] : byName(lt);
      if(matches.length>1){p.parentErr='ambiguous title or alias';return;}
      const q=matches[0];
      p.parentErr = !q ? "not found" : q.kind !== "project" ? "not a project" : q === p ? "self-link" : null;
      if (!p.parentErr) p.parentRef = q.file.path;
    });
    /* a note whose parent chain comes back to itself sits on a cycle: every note of the cycle is top-level */
    projects.forEach((p) => { let cur = p.parentRef, n = 0;
      while (cur && n++ <= projects.length) { if (cur === p.file.path) { p.parentErr = "cycle"; break; } cur = D.byPath[cur]?.parentRef; } });
    projects.forEach((p) => { if (p.parentErr) return; if (p.parentRef) { p.parentPath = p.parentRef; D.byPath[p.parentRef].children.push(p); } });
    const seen = (this.parentWarned ||= new Set());
    projects.forEach((p) => { if (!p.parentErr) return; const k = `${p.file.path}|${p.parentErr}|${flat(p.parent)}`; if (seen.has(k)) return; seen.add(k);
      console.warn(`Sutra: parent of "${p.file.path}" ignored (${p.parentErr}: ${flat(p.parent)}); shown as a top-level project`); });
  }
  /* valid sub-project tree below p (depth unlimited) */
  descendants(p, out = []) { (p.children || []).forEach((c) => { if (!out.includes(c)) { out.push(c); this.descendants(c, out); } }); return out; }
  /* paths whose resolved parent chain reaches p, cycles included: never offered as p's parent */
  descendantPaths(D, p) {
    const out = new Set(); D.plans.forEach((q) => { if (q.kind !== "project" || q.file.path === p.file.path) return; let cur = q.parentRef, n = 0;
      while (cur && n++ <= D.plans.length) { if (cur === p.file.path) { out.add(q.file.path); break; } cur = D.byPath[cur]?.parentRef; } }); return out;
  }
  /* course tasks: open or done `- [ ]` lines under a heading exactly "## Tasks" in any note inside <Courses>/<Course>/ (course note,
     topic and subtopic notes). Subtopics, Practice and "Tasks / Research / Inference" are study items, never counted here. */
  async courseTasks(D, f) {
    const parts = f.path.slice(this.P.knowledge.length + 1).split("/"); if (parts.length < 2 || f.basename === "Syllabus") return;
    const source=await this.app.vault.cachedRead(f);
    let sourceRevision;
    require('./revision.cjs').courseTasks(source).forEach(({body, indent, checked, raw, line}) => {
      const t = { ...parseTask(body), indent, checked, file: f, line, raw, course: parts[0], sourceRevision: sourceRevision ||= require("./planning.cjs").revision(f.path,source) };
      t.links = t.linktexts.map((lt) => this.app.metadataCache.getFirstLinkpathDest(lt, f.path)?.path).filter(Boolean);
      if (!t.area) t.area = this.cfg.studyArea; D.tasks.push(t);
    });
  }
  async loadTopic(D, f, fm) {
    /* <Course>/<Topic>.md = topic; <Course>/<Topic>/<Subtopic>.md = subtopic note (parsed for its practice), never a topic */
    const parts = f.path.slice(this.P.knowledge.length + 1).split("/");
    if (parts.length === 3) { D.subNotes[f.path] = await this.parseStudy(f); return; }
    if (parts.length !== 2 || f.basename === "Syllabus") return;
    const cname = parts[0], c = (D.courses[cname] ||= { name: cname, topics: [], exam: null, file: null });
    if (f.basename === cname) { c.file = f; c.exam = fm.exam ? moment(fm.exam).format(DAY) : null; c.code = fm.code; c.cover = fm.cover; c.order = [].concat(fm.order || []).map(String); return; }
    const tp = { ...(await this.parseStudy(f)), name: fm.title || f.basename, course: cname };
    tp.progress = tp.subs.length ? tp.subs.filter((s) => s.checked).length / tp.subs.length : 0;
    c.topics.push(tp);
  }
  /* one parser for topic and subtopic notes: sections by "## " heading; practice answers = indented lines, remarks = "    - #kind text" */
  async parseStudy(f) {
    const tp = { file: f, essentials: [], formula: [], subs: [], practice: [], learnings: [], future: [] };
    let sec = "";
    (await this.app.vault.cachedRead(f)).split(/\r?\n/).forEach((ln, i) => {
      const h = ln.match(/^##\s+(.*)/); if (h) { sec = h[1].trim().toLowerCase(); return; }
      const done = (ln.match(DATE_RE("✅")) || [])[1], strip = (s) => s.replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/u, "").trim();
      if (sec === "essentials" || sec === "formula") { if (ln.trim()) tp[sec].push(ln); return; }
      if (sec === "subtopics") { const m = ln.match(TASK_RE); if (m) tp.subs.push({ text: strip(m[3]), checked: m[2] !== " ", done, line: i, raw: ln }); return; }
      if (sec.startsWith("practice")) {
        const m = ln.match(/^- \[( |x|X)\] (.*)$/);
        const q = tp.practice[tp.practice.length - 1], r = ln.match(REMARK_RE);
        if (m) tp.practice.push({ text: strip(m[2]), checked: m[1] !== " ", done, line: i, raw: ln, answer: [], remarks: [] });
        else if (r && q) q.remarks.push({ kind: r[1], text: r[2].trim(), raw: ln });
        else if (/^\s{2,}\S/.test(ln) && q) q.answer.push(ln.trim());
        return;
      }
      if (sec.startsWith("tasks")) { const m = ln.match(/^- (?:\[( |x|X)\] )?(.+)$/); if (m && !(m[1] && m[1] !== " ")) tp.future.push(strip(m[2])); return; }
      if (sec === "learnings") { const m = ln.match(/^- (\d{4}-\d{2}-\d{2}) · (.*)$/); if (m) tp.learnings.push({ date: m[1], text: m[2] }); }
    });
    return tp;
  }
  navyName() { return this.navyPath().split("/").pop().replace(/\.md$/, ""); }
  navyPath() { const p = this.P.newme; return !this.file(p) && this.file(LEGACY_NAVY) ? LEGACY_NAVY : p; }
  /* Landing note = callout blocks. Each block: title (first heading), first line, kind purpose · read · skip (problems / data drop / behaviour live in their own tabs) */
  parseNavy(lines) {
    const HEAD = /^(>\s*)*#{2,6}\s+/, out = []; let i0 = lines[0] === "---" ? lines.indexOf("---", 1) + 1 : 0, cur = null;
    for (let i = i0; i < lines.length; i++) {
      const l = lines[i];
      if (/^#\s/.test(l)) continue;
      if (/^\s*---\s*$/.test(l)) { cur = null; continue; }
      if (/^>\s*\[!/.test(l) || !cur) { if (!l.trim()) continue; cur = { line: i, lines: [], title: null }; out.push(cur); }
      cur.lines.push(l);
      if (!cur.title && HEAD.test(l)) { cur.title = l.replace(HEAD, "").replace(/\*\*/g, "").replace(/:\s*$/, "").trim(); cur.line = i; }
    }
    const blocks = []; out.forEach((b) => (b.title || !blocks.length ? blocks.push(b) : blocks[blocks.length - 1].lines.push("", ...b.lines)));
    return blocks.filter((b) => b.title).map((b) => {
      const kind = /purpose/i.test(b.title) ? "purpose" : /problem|data drop|behaviou?r/i.test(b.title) ? "skip" : "read";
      let L = b.lines; const cut = L.findIndex((x) => /\*\*\s*data drop/i.test(x)); if (cut > 0) L = L.slice(0, cut);
      const md = L.map((x) => x.replace(/^>\s?/, "")).filter((x) => !/^\[!\w+\]/.test(x) && !/^#{2,6}\s/.test(x)).join("\n").trim();
      return { title: b.title, line: b.line, kind, md };
    });
  }
  parseQA(f, fm, lines) {
    const h1 = lines.find((l) => /^# /.test(l));
    const qa = []; lines.forEach((l, i) => { const m = l.match(/^- \*\*(.+?)\*\*\s*(.*)$/); if (m) qa.push({ label: m[1], value: m[2], raw: l, line: i }); });
    return { ...fm, file: f, title: h1 ? h1.slice(2).trim() : f.basename, qa };
  }

  /* ---------- progress (done vs remaining; no points) ---------- */
  isHabitDone(h, m = moment()) { return !!this.data.log[this.habitKey(h, m)]?.[h.name]; }
  /* periodic Daily due on this day: daily cadence (optional `days: [Mon, Sat]`), weekly/monthly while open in their period */
  periodicDue(h, m = moment()) {
    const dow = moment(m).format("ddd").toLowerCase();
    if (h.days && ![].concat(h.days).some((x) => String(x).toLowerCase().slice(0, 3) === dow)) return false;
    if (this.cad(h.cadence) === "daily") return true;
    const d = this.data.log[this.habitKey(h, m)]?.[h.name]; return !d || d === moment(m).format(DAY);
  }
  daily() { return this.data.habits.filter((h) => h.cadence === "daily"); }
  dayStats(m) { const hs = this.daily(), done = hs.filter((h) => this.isHabitDone(h, m)).length; return { done, total: hs.length }; }
  weekStats(m = moment()) {
    const start = moment(m).startOf("isoWeek"); let done = 0, total = 0; const days = [];
    for (let i = 0; i < 7; i++) { const d = start.clone().add(i, "day"), s = this.dayStats(d); done += s.done; total += s.total; days.push({ d, ...s }); }
    return { done, total, pct: total ? done / total : 0, days };
  }
  courseProgress(c) { const subs = c.topics.flatMap((t) => t.subs); return subs.length ? subs.filter((s) => s.checked).length / subs.length : 0; }
  /* shortcut: the subtopic note is found by the checklist text; renaming the line in Markdown orphans the note, upgrade to a [[link]] in the line when the Domain tree lands */
  subPath(tp, s) { return normalizePath(`${tp.file.parent.path}/${tp.file.basename}/${safeName(s.text)}.md`); }
  subNote(tp, s) {
    return this.ensure(this.subPath(tp, s), `---\ncourse: ${tp.course}\ntopic: "[[${tp.file.path.replace(/\.md$/, "")}|${tp.name}]]"\ntags:\n  - study/subtopic\n---\n## Note\n\n## Doubts / Questions\n\n## Practice\n\n## Artifacts\n\n## Tasks / Research / Inference\n`);
  }
  /* topic drag: the course note's `order:` holds every topic basename in the new order */
  async moveTopic(c, from, to) {
    const names = c.topics.map((t) => t.file.basename), [m] = names.splice(from, 1); names.splice(to, 0, m);
    const f = c.file || await this.ensure(`${this.P.knowledge}/${c.name}/${c.name}.md`, courseBody());
    await this.setFm(f, { order: names });
  }
  /* subtopic drag: move the checklist line (with any indented lines under it) inside ## Subtopics */
  async moveSub(tp, from, to) {
    await this.editSection(tp.file, "Subtopics", (b) => {
      const head = [], blocks = []; b.forEach((l) => (TASK_RE.test(l) ? blocks.push([l]) : (blocks.length ? blocks[blocks.length - 1] : head).push(l)));
      if (from >= blocks.length || to >= blocks.length) return b;
      const [m] = blocks.splice(from, 1); blocks.splice(to, 0, m); return [...head, ...blocks.flat()];
    });
  }
  /* the question block = its line + every indented line under it (answer, remarks) */
  async editQ(file, q, fn) {
    await this.editSection(file, "Practice", (b) => {
      const i = b.indexOf(q.raw); if (i < 0) throw Error("the question changed. Open it again"); if (i !== b.lastIndexOf(q.raw)) throw Error("two questions read the same. Edit them in the note"); let e = i + 1; while (e < b.length && /^\s{2,}\S/.test(b[e])) e++;
      b.splice(i, e - i, ...fn(b.slice(i, e))); return b;
    });
  }
  delQ(file, q) { return this.editQ(file, q, () => []); }
  addRemark(file, q, kind, text) { return this.editQ(file, q, (bl) => [...bl, `    - #${kind} ${text.trim()}`]); }
  delRemark(file, q, m) { return this.editQ(file, q, (bl) => { const k = bl.indexOf(m.raw); if (k > 0) bl.splice(k, 1); return bl; }); }
  // Derive on demand. Neither indexing nor opening a course may rewrite authored notes.
  courseIndex(D,c) {
    const K = this.P.knowledge, L = (p, n) => `[[${p.replace(/\.md$/, "")}|${n}]]`;
    const dir = normalizePath(`${K}/${c.name}`), root = this.file(dir); if (!(root instanceof TFolder)) throw Error('Course folder unavailable.');
    const syl = `${dir}/Syllabus.md`, all = [], walk = (fo) => fo.children.forEach((x) => (x instanceof TFolder ? walk(x) : all.push(x))); walk(root);
    const used = new Set([syl, c.file?.path]), future = [];
    const out = ["---", "tags:", "  - study/syllabus", ...(c.file ? [`course: "${L(c.file.path, c.name)}"`] : []), "---", `# ${c.name} · Syllabus`, "",
      "%% Course snapshot. Open the course index for current progress. %%", "", "## Topics"];
    for (const [i, t] of c.topics.entries()) {
      used.add(t.file.path);
      out.push(`${i + 1}. ${L(t.file.path, t.name)} · ${t.subs.filter((s) => s.checked).length}/${t.subs.length} subtopics · ${t.practice.filter((q) => q.checked).length}/${t.practice.length} practice`);
      t.future.forEach((x) => future.push(`- ○ ${x} · ${L(t.file.path, t.name)}`));
      for (const s of t.subs) {
        const sp = this.subPath(t, s), sf = this.file(sp), sn = D.subNotes[sp];
        if (sf) used.add(sp);
        out.push(`    - ${s.checked ? "✓" : "○"} ${sf ? L(sp, s.text) : s.text}${sn?.practice.length ? ` · ${sn.practice.filter((q) => q.checked).length}/${sn.practice.length} practice` : ""}`);
        (sn?.future || []).forEach((x) => future.push(`- ○ ${x} · ${L(sp, s.text)}`));
      }
    }
    if (!c.topics.length) out.push("- none yet");
    const notes = all.filter((f) => f.extension === "md" && !used.has(f.path)).sort((a, b) => a.path.localeCompare(b.path));
    const linked = all.filter((f) => f.extension === "md").flatMap((f) => Object.keys(this.app.metadataCache.resolvedLinks[f.path] || {})).filter((p) => !p.endsWith(".md"));
    const assets = [...new Set([...all.filter((f) => f.extension !== "md").map((f) => f.path), ...linked])].sort();
    out.push("", "## Notes", ...(notes.length ? notes.map((f) => `- ${L(f.path, f.basename)}`) : ["- none"]));
    out.push("", "## Assets", ...(assets.length ? assets.map((p) => `- [[${p}|${p.split("/").pop()}]]`) : ["- none"]));
    out.push("", "## Future work", ...(future.length ? future : ["- none"]), "");
    return {path:syl,text:out.join('\n')};
  }

  /* ---------- activity log: append-only, one note per day; copies into linked plan notes keep the same event ID ---------- */
  /* full text in the stored line (display truncates); x.replace = ID of an earlier line today to rewrite in place (coalesced clicks) */
  /* Runs after the edit it describes: its own failure is said, never thrown, or the edit would look unsaved and be made twice. */
  async log(action, obj, x) { try { return await this.writeLog(action, obj, x); } catch (e) { new Notice(`Saved, but its Activity entry failed: ${e.message}`); } }
  async writeLog(action, obj, x = {}) {
    const today = this.today(), id = x.replace || `ev-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const ctx = [...new Set((x.ctx || []).filter(Boolean))];
    const parts = [moment().format("HH:mm:ss"), id, action, flat(obj)];
    if ("old" in x || "new" in x) parts.push(`${flat(x.old)} → ${flat(x.new)}`);
    if (x.reason) parts.push(`why: ${flat(x.reason)}`);
    if (ctx.length) parts.push("ctx: " + ctx.map((p) => p.split("/").pop().replace(/\.md$/, "")).join(", "));
    const line = parts.join(" · ").replace(/\[\[|\]\]|%%|<!--/g, ""), sent = (this.sent ||= new Map()), last = sent.get(id); sent.set(id, line);
    const swap = (s, next) => {
      if (!x.replace) return null;
      const lines = s.split("\n");
      const i = lines.findIndex((l) => [`- ${last}`, `- ${today} ${last}`].includes(l.replace(/\r$/, ""))); /* a row with your own words added stays */
      if (i < 0) return null;
      lines[i] = next + (lines[i].endsWith("\r") ? "\r" : "");
      return lines.join("\n");
    };
    const f = await this.ensure(`${this.P.activity}/${today}.md`, `# Activity ${today}\n\nAppend-only timeline written by Sutra. Do not edit.\n\n`);
    await this.change(f, (s) => swap(s, `- ${line}`) ?? require("./textsafe.cjs").appendLines(s, [`- ${line}`]));
    for (const p of ctx) { const g = this.file(p); if (!(g instanceof TFile)) continue;
      let done = false; if (x.replace) await this.change(g, (s) => { const n = swap(s, `- ${today} ${line}`); done = n !== null; return n ?? s; });
      if (!done) await this.editSection(g, "Log", (b) => [...b, `- ${today} ${line}`]); }
    return id;
  }
  async readLog(day) { const f = this.file(`${this.P.activity}/${day}.md`); return f ? (await this.app.vault.cachedRead(f)).split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2)) : []; }

  /* ---------- generic writes ---------- */
  /* body: string, or a (async) function called only when the note has to be created */
  async ensure(path, body) {
    const { vault } = this.app; path = normalizePath(path); const f = this.file(path); if (f) return f;
    // One in-flight create per path: concurrent callers (log + today note) share it instead of racing to "already exists".
    const busy = (this._ensuring ??= new Map()); if (busy.has(path)) return busy.get(path);
    const job = (async () => {
      const dir = path.split("/").slice(0, -1).join("/");
      if (dir && !this.file(dir)) await vault.createFolder(dir).catch(() => {});
      const text = typeof body === "function" ? await body() : body;
      // Folder creation and template expansion can yield to another writer.
      const existing = this.file(path);
      if (existing) return existing;
      try { return await vault.create(path, text); }
      catch (e) { const won = this.file(path); if (won) return won; throw e; } // created elsewhere meanwhile: keep theirs, never overwrite
    })();
    busy.set(path, job);
    try { return await job; } finally { busy.delete(path); }
  }
  async dailyBody(d) {
    const m = moment(d, DAY), title = m.format(this.fmt("daily")).split("/").pop(), tp = (this.cfg.journal.dailyTemplate || "").trim();
    const tf = tp && (this.file(tp) || this.file(tp + ".md"));
    if (tf instanceof TFile) return fillTemplate(await this.app.vault.read(tf), m, title);
    return `---\ndate: ${d}\n---\n# ${m.format("dddd, D MMMM YYYY")}\n\n## Plan\n\n## Habits\n\n## Log\n\n## Notes\n`;
  }
  todayFile() { const t = this.today(); return this.ensure(this.periodPath("daily"), () => this.dailyBody(t)); }
  /* Never fall back to the first matching line: a template may repeat it. */
  async replaceLine(file, raw, line, next, sourceRevision) {
    const vault=this.app.vault;
    try {
      await this.change(file,src=>require('./planning.cjs').changeLine(vault,{file,raw,line,sourceRevision},src,()=>next));
      return true;
    } catch(e) {
      this.dirty=true;new Notice(e.message);return false;
    }
  }
  async toggleLine(file, raw, line, stamp = true, sourceRevision) {
    const m = raw.match(/^(\s*)- \[( |x|X)\] (.*)$/); if (!m) return;
    const on = m[2] === " ", body = unstamp(m[3]);
    return this.replaceLine(file, raw, line, `${m[1]}- [${on ? "x" : " "}] ${body}${on && stamp ? ` ✅ ${this.today()}` : ""}`, sourceRevision);
  }
  /* rewrite the body of a "## heading" section (created at the end when missing) */
  async editSection(file, heading, fn) {
    await this.change(file, (src) => require("./textsafe.cjs").editSection(src, heading, fn)); /* EOL + fence aware (E-wiring r1) */
  }
  async setFm(file, patch) { await require('./workflow.cjs').update(this,file, (fm) => Object.entries(patch).forEach(([k, v]) => (v === null ? delete fm[k] : (fm[k] = v)))); }
  /* the one delete path: always the vault's own .trash (travels with the vault and its backups; never the OS
     recycle bin, whose periodic cleanup loses notes). The log entry is written only after the move succeeded. */
  async trash(file, kind, title) { const name = title || file.basename; await this.app.vault.trash(file, false); if (kind) await this.log(`${kind}.delete`, name); }
  /* frontmatter edit of a Goal/Project/Deadline with old → new audit (reason optional) */
  async setParam(file, key, value, reason) {
    const old = this.fm(file)[key]; if (same(old ?? null, value ?? null)) return;
    await this.setFm(file, { [key]: value });
    const kind = this.planKind(file);
    await this.log(`${kind || "note"}.${key}`, file.basename, { old, new: value, reason, ctx: kind ? [file.path] : [] });
  }

  /* ---------- tasks ---------- */
  async toggleTask(t) {
    const today = this.today();
    const vault=this.app.vault;
    await this.change(t.file,src=>require('./planning.cjs').changeLine(vault,t,src,ln=>{
      const tk=!t.plan && this.tasksApi();
      if(tk)return tk.executeToggleTaskDoneCommand(ln,t.file.path);
      if(t.checked)return unstamp(ln).replace(/- \[[xX]\]/,'- [ ]');
      const open=t.plan?ln:unstamp(ln),done=open.replace('- [ ]','- [x]')+(t.plan?'':` ✅ ${today}`);
      if(!t.rec)return done;
      if(t.due&&t.sched)throw Error('Repeat has both scheduled and due dates. Edit in source to preserve the gap.');
      if(!t.due&&!t.sched)throw Error('Add a due or scheduled date to repeat this task.');
      const n=nextDate(t.rec,require('./planning.cjs').anchor(src,t));
      return editTask({...t,raw:open},{[t.due?'due':'sched']:n.format(DAY)})+'\n'+done;
    }));
    await this.log(t.checked ? "task.reopen" : "task.done", `${t.text} (${t.file.basename})`, { ctx: t.ctx });
  }
  tasksApi() { return this.app.plugins.plugins["obsidian-tasks-plugin"]?.apiV1 || null; }
  /* edit one task line in the Tasks plugin dialog; the line keeps its place */
  async editInTasks(t) {
    const api = this.tasksApi(); if (!api) return;
    const nl = await api.editTaskLineModal(t.raw); if (!nl || nl === t.raw) return;
    if (!await this.replaceLine(t.file, t.raw, t.line, nl, t.sourceRevision)) return false;
    await this.log("task.edit", `${t.text} (${t.file.basename})`, { old: t.raw.trim(), new: nl.trim(), ctx: t.ctx });
  }
  async updateTask(t, patch) {
    if (!await this.replaceLine(t.file, t.raw, t.line, patch === null ? null : editTask(t,patch), t.sourceRevision)) return false;
    if (patch === null) return this.log("task.delete", `${t.text} (${t.file.basename})`, { ctx: t.ctx });
    for (const [k, v] of Object.entries(patch)) {
      if (same(t[k] ?? null, v ?? null)) continue;
      /* sort / repeat clicked again on the same task within 30 s: one Activity line, first → last value */
      const obj = `${t.text} (${t.file.basename})`, key = (k === "sort" || k === "rec") && `${t.file.path}|${t.text}|${k}`, L = this.lastCo, now = Date.now();
      if (key && L?.key === key && L.day === this.today() && now - L.at < 30000) { L.at = now; await this.log(`task.${k}`, obj, { old: L.old, new: v, ctx: t.ctx, replace: L.id }); continue; }
      const id = await this.log(`task.${k}`, obj, { old: t[k], new: v, ctx: t.ctx });
      if (key) this.lastCo = { key, id, at: now, old: t[k], day: this.today() };
    }
  }
  /* Priority move: `order` = the tasks of sort group g in their new order (includes t). The group's existing rank values are
     reassigned in that order, so only lines whose rank (or t's sort) changed are rewritten; one task.rank line (+ task.sort if g changed). */
  async rankMove(t, g, order) {
    const ranks = order.map((x) => x.rank).sort((a, b) => a - b);
    for (let i = 1; i < ranks.length; i++) if (ranks[i] <= ranks[i - 1]) ranks[i] = ranks[i - 1] + 1;
    const was = sortOf(t), sortCh = was !== g, sort = g === "unknown" ? null : g;
    const groups=new Map();
    for(const [i,x] of order.entries())if(x.rank!==ranks[i]||x===t&&sortCh){
      if(!x.sourceRevision)throw Error('Refresh before reordering.');
      if(!groups.has(x.file))groups.set(x.file,[]);
      groups.get(x.file).push([x,editTask(x,{rank:ranks[i],...(x===t&&sortCh?{sort:sort||(x.prio?'unknown':null)}:{})})]);
    }
    let committed=0;
    try{
      for(const [file,rows] of groups){
        await this.change(file,src=>{
          const lines=src.split('\n');
          for(const [row,next] of rows){
            require('./planning.cjs').changeLine(this.app.vault,row,src,()=>next);
            lines[row.line]=next+(lines[row.line].endsWith('\r')?'\r':'');
          }
          return lines.join('\n');
        });committed++;
      }
    }catch(e){this.dirty=true;throw Error(`Reorder stopped after ${committed} notes. Refresh before retrying. ${e.message}`)}
    const obj = `${t.text} (${t.file.basename})`;
    await this.log("task.rank", obj, { old: t.rank, new: ranks[order.indexOf(t)], ctx: t.ctx });
    if (sortCh) await this.log("task.sort", obj, { old: was === "unknown" ? null : was, new: sort, ctx: t.ctx });
    this.dirty = true;
  }
  areaFile(area) {
    const a = (area || "").toLowerCase(), D = this.data;
    if (D.areaFiles[a]) return D.areaFiles[a];
    const alias = { chore: "home", errand: "errands", academic: "academic", work: "work", extras: "extras" }[a];
    return alias && D.areaFiles[alias] ? D.areaFiles[alias] : null;
  }
  /* next Priority rank: bottom of the list (max open rank + 1); remembered so fast adds before a reindex never collide */
  nextRank() { const hi = Math.max(0, ...(this.data?.tasks || []).filter((t) => !t.checked && t.rank).map((t) => t.rank)); return (this.rankHi = Math.max(this.rankHi || 0, hi) + 1); }
  /* new task: line already expanded; repeat only from typed "every …" (rec param kept for callers that pass one).
     Every task created here joins the bottom of Priority (C12). */
  async writeTask(file, heading, line, rec, ctx = []) {
    const pt = parseTask(line.trim()), fields = mask(line); rec = rec || pt.rec;
    for (const [re, what] of [[/📅/gu, "due dates"], [/⏳/gu, "scheduled dates"], [/🛫/gu, "start dates"], [/➕/gu, "created dates"], [/⏰/gu, "times"], [/🔁/gu, "repeats"], [/[🔺⏫🔼🔽⏬]/gu, "priority marks"]])
      if ((fields.match(re) || []).length > 1) throw Error(`Two ${what} in one task. Keep one.`);
    if (/✅\s*\d{4}-\d{2}-\d{2}/u.test(fields)) throw Error("A new task cannot have a completion date.");
    const full = serializeTask({ ...pt, rec, rank: pt.rank || this.nextRank(), created: pt.created || this.today() }); /* Tasks-compatible field order */
    if (heading) await this.editSection(file, heading, (b) => [...b, full]);
    else await this.change(file, (s) => require("./textsafe.cjs").appendLines(s, [full]));
    await this.log("task.add", `${parseTask(line).text} (${file.basename})`, { new: rec ? `🔁 ${rec}` : undefined, ctx });
  }
  async addTask(raw, area, rec) {
    let line = expandCapture(raw); if (area && !/#[\p{L}\d]/u.test(raw)) line = line.replace(/^([^📅⏰\[]*?)(\s*[📅⏰\[]|$)/u, `$1 #${area}$2`);
    const f = (area && this.areaFile(area)) || await this.ensure(this.P.inbox, "# Inbox\n");
    await this.writeTask(f, null, line, rec);
  }
  async addTrack(raw) {
    const x = trackInput(raw), line = trackLine(x, moment().format("HH:mm"));
    const write = async () => { const f = await this.todayFile(); await this.change(f, (src) => appendExpense(src, line)); this.dirty = true; };
    this.trackWrite = (this.trackWrite || Promise.resolve()).catch(() => {}).then(write); await this.trackWrite; if ((await this.load().catch(() => null))?.habits.some((h) => [].concat(h.track || []).length)) await this.ledger("Track line saved"); return x; /* private: no Activity line */
  }
  async addExpense(raw, pay = "") {
    const x = expenseInput(raw, this.cfg.expenses); if (pay && !["upi", "card", "cash"].includes(pay)) throw new Error("Choose UPI, card or cash.");
    if (/\[pay::|\s\d{2}:\d{2}$/.test(x.note)) throw new Error("Use the payment field; leave timestamps to the dashboard.");
    const note = x.note && !/\s/.test(x.note) && !x.note.startsWith("#") ? "#" + x.note : x.note;
    const line = `- ₹${expenseAmount(x.cents)} ${x.category}${note ? " " + note : ""}${pay ? ` [pay:: ${pay}]` : ""} ${moment().format("HH:mm")}`;
    const write = async () => {
      const f = await this.todayFile();
      await this.change(f, (src) => appendExpense(src, line));
      this.dirty = true;
      try { await this.log("expense.add", `${this.cfg.expenses.currency}${expenseAmount(x.cents)} ${x.category}`); }
      catch (e) { new Notice("Expense saved, but its Activity entry failed: " + e.message); }
      return line;
    };
    /* serialize rapid captures: creating today's note twice must never lose a record */
    const job = (this.expenseWrite || Promise.resolve()).catch(() => {}).then(write); this.expenseWrite = job; return job;
  }
  async moveTask(t, area) {
    const a = area.toLowerCase().replace(/^#/, ""), tags = [a, ...(t.tags || []).filter((x) => x.toLowerCase() !== a && x.toLowerCase() !== t.area)];
    let f = this.areaFile(a); if (!f) f = await this.ensure(`${this.P.areas}/${cap(a)}.md`, `# ${cap(a)}\n\n`);
    if (f === t.file) return this.updateTask(t, { tags });
    await this.change(f, (s) => require("./textsafe.cjs").appendLines(s, [editTask(t,{tags}).trimStart()])); /* destination first: a failure leaves a duplicate, never a lost task */
    if (!(await this.replaceLine(t.file, t.raw, t.line, null, t.sourceRevision))) { /* source edited meanwhile: keep both, say so, never log a move */
      new Notice(`Task changed in ${t.file.basename} before the move: a copy is in ${f.basename}, the original stays. Delete the one you do not want.`, 0);
      await this.log("task.copy", t.text, { old: t.file.basename, new: f.basename, ctx: t.ctx }); return false; }
    await this.log("task.move", t.text, { old: t.file.basename, new: f.basename, ctx: t.ctx }); return true;
  }

  /* ---------- habits (periodic Dailies) ---------- */
  async toggleHabit(h) {
    const path = this.periodPath(h.cadence), today = this.today();
    const f = await this.ensure(path, this.cad(h.cadence) === "daily" ? () => this.dailyBody(today) : `# ${path.split("/").pop().slice(0, -3)}\n\n## Habits\n\n## Review\n`);
    const done = this.isHabitDone(h), stamp = HABIT_STAMP;
    await this.editSection(f, "Habits", (b) => {
      const shown = require("./textsafe.cjs").fenceInside(["", ...b], true).slice(1); /* rows inside a code block are examples */
      const mine = b.flatMap((l, i) => !shown[i] && l.match(TASK_RE)?.[3].replace(stamp, "").trim() === h.name ? [i] : []);
      if (done && !mine.some((i) => /- \[[xX]\]/.test(b[i]))) throw Error(`“${h.name}” has no ticked row to clear. If a Track line ticks it, change that line.`);
      const set = (l) => l.replace(/- \[[ xX]\]/, done ? "- [ ]" : "- [x]").replace(stamp, "").trimEnd() + (done ? "" : ` ✅ ${today}`);
      if (!mine.length) b.push(set(`- [ ] ${h.name}`)); else (done ? mine : mine.slice(0, 1)).forEach((i) => (b[i] = set(b[i])));
      return b;
    });
    await this.log(done ? "daily.uncheck" : "daily.check", h.name);
    if (this.cad(h.cadence) === "daily") await this.ledger("Habit saved");
  }
  /* habits / habits_total in today's properties, for Bases and Dataview; a refusal never hides the saved line */
  async ledger(what) {
    /* a pass that started before the write would count without it */
    try { while (this.loading) await this.loading.catch(() => {}); this.dirty = true; await this.load(); await this.syncLedger(); }
    catch (e) { new Notice(`${what}. Its counters in today's properties were not updated: ${e.message}`); }
  }
  async editHabits(fn, what) { const f = this.file(this.P.habits); if (f) { await require('./workflow.cjs').update(this,f, (fm) => { fm.habits = fn(fm.habits || []); }); await this.log("daily.edit", what || "periodic Dailies"); } }

  /* ---------- journal ---------- */
  async logBlock(kind, label, fields, defs, extra = "") {
    const f = await this.todayFile(), rows = defs.filter(([k]) => fields[k]).map(([k, l]) => `  - ${l}: ${fields[k].replace(/\n/g, " ")}`);
    await this.editSection(f, "Work blocks", (b) => [...b, `- ${moment().format("HH:mm")} · ${label || "pomodoro"} · ${kind}${extra}`, ...rows]);
  }
  async logFocus(min, label, target = "", id = "") {
    if (!Number.isInteger(min) || min <= 0) return;
    const safeLabel = String(label || "").replace(/[\r\n]/g, " "), safeTarget = String(target || "").replace(/[\r\n]/g, " ");
    const line = `- ${moment().format("HH:mm")} · ${min} min focus · ${safeLabel}${safeTarget ? ` [for:: [[${safeTarget}]]]` : ""}${id ? ` [focus-id:: ${id}]` : ""}`;
    const write = async () => { const f = await this.todayFile(); await this.editSection(f, "Log", (b) => id && b.some((l) => l.includes(`[focus-id:: ${id}]`)) ? b : [...b, line]); this.dirty = true; };
    this.focusWrite = (this.focusWrite || Promise.resolve()).catch(() => {}).then(write); return this.focusWrite;
  }
  async syncLedger() {
    const t = this.today(), d = this.data.days[t]; if (!d) return;
    const s = this.dayStats(moment()), counter = (v) => v == null || typeof v === "number";
    /* a list or text under one of these names is the reader's own property: leave both alone */
    await require('./workflow.cjs').update(this,d.file, (x) => { if (counter(x.habits) && counter(x.habits_total)) { x.habits = s.done; x.habits_total = s.total; } });
  }

  /* ---------- study ---------- */
  async addLine(file, heading, line) { await this.editSection(file, heading, (b) => [...b, line]); }
  async setAnswer(tp, q, text) {
    /* remarks stay under the answer */
    const answer = text.split("\n").map((x) => x.trim()).filter(Boolean);
    await this.editQ(tp.file, q, (bl) => {
      const old = bl.slice(1).filter((x) => !REMARK_RE.test(x)).map((x) => x.trim());
      if (old.join("\n") !== q.answer.join("\n")) throw Error("the answer in the note changed meanwhile");
      return [bl[0], ...answer.map((x) => "    " + x), ...bl.slice(1).filter((x) => REMARK_RE.test(x))];
    });
    q.answer = answer;
  }

  /* ---------- plans (Goal / Project): manual archive, milestones ---------- */
  async archivePlan(p, on) {
    await this.setFm(p.file, { status: on ? "archived" : "active", archived_on: on ? this.today() : null });
    await this.log(`${p.kind}.${on ? "archive" : "restore"}`, p.title, { old: p.status || "active", new: on ? "archived" : "active", ctx: [p.file.path] });
  }
  /* Plans may be deleted (after confirm); the note goes to the vault's .trash, the event stays in the log */
  async deletePlan(p) {
    await this.app.vault.trash(p.file, false);
    await this.log(`${p.kind}.delete`, p.title, { old: p.status || "active", new: "trashed" });
  }
  /* 0.10.1: parent link of a project; parent = plan object, or null to remove the key. One project Log event, old → new title */
  async setParent(p, parent) {
    const resolve=item=>{
      const live=this.data?.byPath[item.file.path];
      if(live?.kind!=='project'||live.file!==item.file||this.app.vault.getAbstractFileByPath(item.file.path)!==item.file)throw Error('Project changed. Reopen the parent picker.');
      return live;
    };
    const original=p;p=resolve(p);
    if(JSON.stringify(original.parent)!==JSON.stringify(p.parent))throw Error('Parent changed. Reopen the parent picker.');
    if(parent){
      parent=resolve(parent);
      const seen=new Set([p]);
      for(let q=parent;q;q=this.data.byPath[q.parentRef]){
        if(seen.has(q))throw Error('That parent would create a cycle.');
        seen.add(q);
      }
    }
    const had = parentLinktext(p.parent), cur = p.parentPath && this.data?.byPath[p.parentPath], old = cur ? cur.title : had || null;
    if (!parent && (p.parent == null || p.parent === "")) return false; /* nothing to remove */
    if (parent && parent.file.path === p.parentPath) return false; /* already its parent */
    const link = parent ? `[[${this.app.metadataCache.fileToLinktext(parent.file, p.file.path, true)}]]` : null;
    await this.setFm(p.file, { parent: link });
    await this.log(`${p.kind}.parent`, p.title, { old, new: parent ? parent.title : null, ctx: [p.file.path] });
    this.dirty = true; return true;
  }
  async toggleMilestone(p, ms) {
    if (!await this.toggleLine(p.file, ms.raw, ms.line, true, ms.sourceRevision)) return false;
    await this.log(ms.checked ? "milestone.reopen" : "milestone.done", ms.text, { ctx: [p.file.path] });
  }
  async milestoneNote(p, ms, note) {
    if (/[\r\n]/.test(note)) throw Error('Use a single status line.');
    await this.change(p.file, src => {
      const { linesOf, rejoin } = require('./textsafe.cjs'), rows = linesOf(src);
      let end = ms.line + 1;
      while (end < rows.length && /^\s{2,}\S/.test(rows[end])) end++;
      require('./planning.cjs').changeLine(this.app.vault, {...ms, file:p.file}, src, raw => raw);
      rows.splice(end, 0, `  - ${this.today()} · ${note}`);
      return rejoin(src, rows);
    });
    await this.log("milestone.status", ms.text, { new: note, ctx: [p.file.path] });
  }

  /* ---------- notes from templates ---------- */
  async createNote(dir, title, body) {
    /* always a new file: a taken name gets the next number, so two notes with one title never share text */
    const { vault } = this.app, base = normalizePath(`${dir}/${safeName(title)}`), folder = base.split("/").slice(0, -1).join("/"), held = (this._creating ??= new Set());
    if (folder && !this.file(folder)) await vault.createFolder(folder).catch(() => {});
    const text = typeof body === "function" ? await body() : body;
    for (let n = 1, failed = 0; ; n++) {
      const path = n === 1 ? `${base}.md` : `${base} ${n}.md`;
      if (this.file(path) || held.has(path) || this._ensuring?.has(path)) continue;
      held.add(path);
      try { return await vault.create(path, text); }
      catch (e) { if (++failed > 9 || !this.file(path) && !(await vault.adapter.exists(path))) throw e; }
      finally { held.delete(path); }
    }
  }
  async fromTemplate(tpl, dir, title, fm = {}) {
    const t = this.file(`${this.P.templates}/${tpl}.md`);
    const body = fillTemplate(t ? await this.app.vault.read(t) : `# {{title}}\n`, moment(), title);
    const f = await this.createNote(dir, title, body); if (Object.keys(fm).length) await this.setFm(f, fm); return f;
  }
  eventsOn(day) {
    const d = moment(day, DAY), dow = d.format("ddd").toLowerCase();
    return this.data.events.filter((e) => {
      if (e.repeat === "yearly" && e.date) return moment(e.date).format("MM-DD") === d.format("MM-DD");
      if (e.date && moment(e.date).format(DAY) === day) return true;
      const r = e.repeat; if (!r) return false;
      return (Array.isArray(r) ? r : String(r).split(/[ ,]+/)).some((x) => String(x).toLowerCase().slice(0, 3) === dow);
    });
  }
  /* open tasks by horizon (right-pane Task list + centre list editor) */
  horizon(t) {
    const d = actionDay(t), today = this.today(); if (!d) return "undated";
    if (d <= today) return "today";
    if (d <= moment().endOf("isoWeek").format(DAY)) return "week";
    if (d <= moment().endOf("month").format(DAY)) return "month";
    return "later";
  }
}
const KEYS = [
  ["Inside the dashboard", [["n", "focus the add box"], ["↑ ↓ j k", "move the selection through task rows"], ["Space x", "done / undone"], ["Alt+↑ Alt+↓", "move up / down in Priority"],
    ["p", "add to / remove from Priority"], ["d t", "set date / time"], ["e", "edit the text"], ["Delete", "delete (press twice)"], ["1 2 3 4 5", "Routine · Goals · Journal · Work · Academics"],
    ["g", "expand graph"], ["Esc", "back one level"], ["?", "this help"]]],
  ["Anywhere in Obsidian", [["Ctrl+Shift+A", "quick add task"], ["Ctrl+Shift+D", "dashboard, Priority list"], ["Ctrl+Shift+P", "start / pause pomodoro"],
    ["Ctrl+Shift+Space", "music play / pause"], ["Ctrl+Shift+→ Ctrl+Shift+←", "music next / previous"]]],
];
const HORIZONS = [["today", "Today"], ["week", "This week"], ["month", "This month"], ["later", "Coming up"], ["undated", "Undated"]];

/* ---------------- graph / mindmap ---------------- */
/* scope: null = whole Dashboard · { kb: folder } = knowledge subtree · { plan: path } = one Goal/Project and its link neighbourhood */
/* graph controls mirror Obsidian's native graph: Filters · Display · Forces */
const GRAPH_CTL = [
  ["Filters"], ["search", "Search", "text"], ["orphans", "Orphans (no note links)", "toggle"],
  ["Display"], ["arrows", "Arrows", "toggle"], ["textFade", "Text fade threshold", 0, 1, 0.05], ["nodeSize", "Node size", 0.3, 3, 0.1], ["linkWidth", "Link thickness", 0.2, 4, 0.1],
  ["Forces"], ["center", "Center force", 0, 3, 0.1], ["repel", "Repel force", 0, 4, 0.1], ["linkForce", "Link force", 0, 3, 0.1], ["linkDist", "Link distance", 0.3, 3, 0.1],
];
const FORCE_KEYS = ["center", "repel", "linkForce", "linkDist"];
class MiniGraph {
  constructor(view, box, expanded, scope = null) {
    this.view = view; this.box = box; this.expanded = expanded; this.scope = scope; this.zoom = 1; this.pan = { x: 0, y: 0 }; this.hover = null;
    this.canvas = box.createEl("canvas", { cls: "atd-canvas" }); this.ctx = this.canvas.getContext("2d");
    this.rebuild(); this.bind();
  }
  get g() { return this.view.plugin.cfg.graph; }
  get key() { return this.scope ? JSON.stringify(this.scope) : "all"; }
  rebuild() { this.build(this.view.S.data); this.filter(); this.layout(); }
  /* force change: drop cached positions so the new forces settle from scratch */
  relayout() { delete this.view.plugin.graphPos[this.key]; this.layout(); this.draw(); }
  filter() {
    const q = (this.g.search || "").trim().toLowerCase(); let N = this.nodes, E = this.edges;
    const keep = () => { const ids = new Set(N.map((n) => n.id)); E = E.filter((e) => ids.has(e.a.id) && ids.has(e.b.id)); };
    if (q) { N = N.filter((n) => n.hub || n.label.toLowerCase().includes(q)); keep(); }
    if (!this.g.orphans) { const deg = new Set(E.filter((e) => e.link).flatMap((e) => [e.a.id, e.b.id])); N = N.filter((n) => n.hub || deg.has(n.id)); keep(); }
    this.nodes = N; this.edges = E;
  }
  build(D) {
    const S = this.view.S, P = S.P, nodes = new Map(), edges = [], add = (id, o) => { if (!nodes.has(id)) nodes.set(id, { id, ...o }); return id; };
    const rl = this.view.app.metadataCache.resolvedLinks || {};
    if (this.scope?.kb) {
      const roots = this.view.kbRoots(this.scope.kb);
      roots.forEach((root, ri) => {
        const files = this.view.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(root + "/")), h = ri ? 175 : 320;
        add(root, { label: root.split("/").pop(), hub: ri ? 1 : 2, h }); if (ri) edges.push([roots[0], root]);
        files.forEach((f) => {
          let parent = root; f.path.slice(root.length + 1).split("/").slice(0, -1).forEach((part) => {
            const id = `${parent}/${part}`; add(id, { label: part, hub: 1, h }); if (!edges.some((e) => e[1] === id)) edges.push([parent, id]); parent = id; });
          add(f.path, { label: f.basename, h, path: f.path }); edges.push([parent, f.path]);
        });
      });
    } else if (this.scope?.plan) {
      const c = this.scope.plan, f = S.file(c); if (f) add(c, { label: f.basename, hub: 2, h: 40, path: c });
      const near = new Set([...Object.keys(rl[c] || {}), ...Object.entries(rl).filter(([, d]) => d[c]).map(([s]) => s)]);
      near.forEach((p) => { if (p.endsWith(".md") && !p.startsWith(P.activity + "/")) { add(p, { label: p.split("/").pop().replace(/\.md$/, ""), h: hue(p.split("/")[0]), path: p }); edges.push([c, p]); } });
      (D.tasks || []).filter((t) => t.ctx.includes(c) && t.file.path !== c).forEach((t) => { add(t.file.path, { label: t.file.basename, h: 215, path: t.file.path }); edges.push([c, t.file.path]); });
    } else {
      const goals = this.view.plugin.cfg.goals;
      const HUBS = [...(goals ? [["compass", "Goals", 40, { root: "goals" }]] : []), ["rhythm", "Routine", 130, { root: "dailies" }], ["work", "Work", 215, { root: "work" }],
        ["calendar", "Calendar", 175, { list: { kind: "day", day: S.today() } }], ["journal", "Journal", 30, { root: "journal" }], ["knowledge", "Academics", 320, { root: "academics" }]];
      add("home", { label: "Dashboard", hub: 2, h: 40, act: { root: "dailies" } });
      HUBS.forEach(([id, label, h, act]) => { add(id, { label, hub: 1, h, act }); edges.push(["home", id]); });
      const leaf = (hub, f, label, state) => { add(f.path, { label, h: nodes.get(hub).h, state, path: f.path }); edges.push([hub, f.path]); };
      D.plans.filter((p) => !p.archived && (goals || p.kind !== "goal")).forEach((p) => leaf(p.kind === "goal" ? "compass" : "work", p.file, p.title, "goal"));
      [S.P.pillars, S.P.rules, S.P.purpose].forEach((k) => { const f = S.file(k); if (f) leaf(k === S.P.pillars && goals ? "compass" : "journal", f, f.basename); });
      const hf = S.file(P.habits); if (hf) leaf("rhythm", hf, "Habits");
      Object.values(D.areaFiles).forEach((f) => leaf("work", f, f.basename));
      D.deadlines.forEach((d) => leaf("calendar", d.file, d.title || d.file.basename, d.done ? "done" : d.due < S.today() ? "late" : "open"));
      D.events.forEach((e) => leaf("calendar", e.file, e.title || e.file.basename));
      Object.keys(D.days).sort().slice(-7).forEach((k) => leaf("rhythm", D.days[k].file, moment(k).format("ddd D"), k === S.today() ? "today" : "open"));
      D.problems.forEach((p) => leaf("journal", p.file, p.title, p.status === "solved" ? "done" : "open"));
      const sf = S.file(P.scripts); if (sf) leaf("journal", sf, "Scripts");
      Object.values(D.courses).forEach((c) => {
        const cid = add("course:" + c.name, { label: c.name, hub: 1, h: 320, act: { root: "academics", courseOpen: c.name, topic: null, sub: null } }); edges.push(["knowledge", cid]);
        c.topics.forEach((t) => { add(t.file.path, { label: t.name, h: 320, act: { root: "academics", course: c.name, topic: t.file.path }, progress: t.progress, path: t.file.path }); edges.push([cid, t.file.path]); });
      });
    }
    Object.entries(rl).forEach(([src, dst]) => nodes.has(src) && Object.keys(dst).forEach((d) => nodes.has(d) && d !== src && edges.push([src, d, 1])));
    this.nodes = [...nodes.values()]; this.edges = edges.map(([a, b, link]) => ({ a: nodes.get(a), b: nodes.get(b), link })).filter((e) => e.a && e.b);
  }
  layout() {
    const G = this.g, cache = (this.view.plugin.graphPos[this.key] ||= {}), N = this.nodes; let fresh = 0;
    const rep = 1400 * G.repel, cf = 0.01 * G.center, lf = G.linkForce, ld = G.linkDist;
    N.forEach((n, i) => { const c = cache[n.id]; if (c) { n.x = c.x; n.y = c.y; } else { fresh++; const a = i * 2.4; n.x = Math.cos(a) * (40 + i * 3); n.y = Math.sin(a) * (40 + i * 3); } n.vx = 0; n.vy = 0; });
    const iters = fresh > N.length / 3 ? 320 : fresh ? 80 : 0, center = N.find((n) => n.hub === 2);
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
        const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y; const d2 = Math.max(dx * dx + dy * dy, 30), f = rep / d2;
        const d = Math.sqrt(d2); dx /= d; dy /= d; a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      this.edges.forEach(({ a, b, link }) => { const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1, L = (link ? 90 : a.hub || b.hub ? 46 : 60) * ld, f = (d - L) * (link ? 0.01 : 0.05) * lf;
        a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f; });
      N.forEach((n) => { n.vx -= n.x * cf; n.vy -= n.y * cf; if (n === center) { n.vx = 0; n.vy = 0; n.x = 0; n.y = 0; }
        n.x += Math.max(-20, Math.min(20, n.vx)); n.y += Math.max(-20, Math.min(20, n.vy)); n.vx *= 0.6; n.vy *= 0.6; });
    }
    N.forEach((n) => (cache[n.id] = { x: n.x, y: n.y }));
  }
  fit() {
    const w = this.box.clientWidth, h = this.box.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h || !this.nodes.length) return false;
    this.canvas.width = w * dpr; this.canvas.height = h * dpr; this.canvas.style.width = w + "px"; this.canvas.style.height = h + "px";
    const xs = this.nodes.map((n) => n.x), ys = this.nodes.map((n) => n.y), pad = this.expanded ? 60 : 18;
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    this.base = Math.min((w - pad * 2) / (maxx - minx || 1), (h - pad * 2) / (maxy - miny || 1), 3);
    this.cx = (minx + maxx) / 2; this.cy = (miny + maxy) / 2; this.w = w; this.h = h; this.dpr = dpr; return true;
  }
  toScreen(n) { const s = this.base * this.zoom; return [(n.x - this.cx) * s + this.w / 2 + this.pan.x, (n.y - this.cy) * s + this.h / 2 + this.pan.y]; }
  draw() {
    if (!this.fit()) return; const c = this.ctx, css = getComputedStyle(this.box), G = this.g;
    const fg = css.getPropertyValue("--text-normal") || "#ddd", muted = css.getPropertyValue("--text-faint") || "#777";
    const leafLabels = this.zoom * (this.expanded ? 2 : 1) >= G.textFade * 4, rad = (n) => (n.hub === 2 ? 7 : n.hub ? 5.5 : 3.5) * G.nodeSize;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.w, this.h);
    c.lineWidth = G.linkWidth;
    this.edges.forEach(({ a, b, link }) => { const [x1, y1] = this.toScreen(a), [x2, y2] = this.toScreen(b);
      c.strokeStyle = c.fillStyle = link ? "rgba(200,147,63,.45)" : "rgba(128,128,128,.32)"; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      if (G.arrows) { const ang = Math.atan2(y2 - y1, x2 - x1), r = rad(b) + 2, tx = x2 - Math.cos(ang) * r, ty = y2 - Math.sin(ang) * r, s = 4 + G.linkWidth * 1.5;
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(tx - s * Math.cos(ang - 0.45), ty - s * Math.sin(ang - 0.45)); c.lineTo(tx - s * Math.cos(ang + 0.45), ty - s * Math.sin(ang + 0.45)); c.fill(); } });
    this.nodes.forEach((n) => {
      const [x, y] = this.toScreen(n), r = rad(n), hi = this.hover === n;
      const meta = n.path && ResourceGraphPolicy.classify(this.view.S.fm(n.path), n.path, this.view.S.P.resources), resourceColor = meta && ResourceGraphPolicy.style(meta, this.view.plugin.cfg.resourceGraph).color;
      c.fillStyle = resourceColor || (n.state === "late" ? "hsl(0 70% 58%)" : n.state === "done" ? muted : n.state === "today" || n.state === "goal" ? "#c8933f" : `hsl(${n.h} 50% ${n.hub ? 60 : 52}%)`);
      c.beginPath(); c.arc(x, y, hi ? r + 2 : r, 0, Math.PI * 2); c.fill();
      if (n.progress !== undefined) { c.strokeStyle = "hsl(130 50% 55%)"; c.lineWidth = 2; c.beginPath(); c.arc(x, y, r + 2.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * n.progress); c.stroke(); c.lineWidth = G.linkWidth; }
      if (n.hub || hi || leafLabels) { c.fillStyle = n.hub ? fg : muted; c.font = `${n.hub ? 600 : 400} ${this.expanded ? 11 : 10}px var(--font-interface, sans-serif)`; c.textAlign = "center"; c.fillText(n.label.slice(0, 26), x, y - r - 4); }
    });
  }
  pick(ev) { const r = this.canvas.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
    let best = null, bd = 12 * 12; this.nodes.forEach((n) => { const [x, y] = this.toScreen(n), d = (x - mx) ** 2 + (y - my) ** 2; if (d < bd) { bd = d; best = n; } }); return best; }
  bind() {
    let drag = null;
    this.canvas.addEventListener("mousemove", (e) => {
      if (drag) { this.pan.x = drag.px + e.clientX - drag.x; this.pan.y = drag.py + e.clientY - drag.y; drag.moved = true; this.draw(); return; }
      const n = this.pick(e); if (n !== this.hover) { this.hover = n; this.canvas.style.cursor = n ? "pointer" : this.expanded ? "grab" : "default"; this.canvas.title = n ? n.label : ""; this.draw(); }
    });
    if (this.expanded) {
      this.canvas.addEventListener("mousedown", (e) => { drag = { x: e.clientX, y: e.clientY, px: this.pan.x, py: this.pan.y }; });
      window.addEventListener("mouseup", () => setTimeout(() => (drag = null), 0));
      this.canvas.addEventListener("wheel", (e) => { e.preventDefault(); this.zoom = Math.max(0.4, Math.min(4, this.zoom * (e.deltaY < 0 ? 1.15 : 0.87))); this.draw(); }, { passive: false });
    }
    /* node = open it; empty canvas in a small graph = expand it */
    this.canvas.addEventListener("click", (e) => { if (drag?.moved) return; const n = this.pick(e); if (n) this.view.graphGo(n); else if (!this.expanded) this.view.go({ graphOpen: this.scope?.kb ? "kb" : this.scope?.plan ? "plan" : true }); });
  }
}

/* ---------------- view ---------------- */
/* ui keys that replace the centre: changing any of them closes a note shown there */
/* C15b morph: segmented controls that get a sliding selection indicator, and bodies that cross-fade when their card's selected tab / month changes */
const M_EASE = "cubic-bezier(.2,.7,.3,1)", M_SEG = ".atd-seg, .atd-rtabs, .atd-clock-modes, .atd-roots";
const M_X = ".atd-timer, .atd-month, .atd-cal .atd-mtitle, .atd-tl > .atd-rlist, .atd-graph-full > .atd-ch ~ *, .atd-prow2 > .atd-ch ~ *";
const RIGHT_KEYS = ["rTab", "calMonth", "clockMode", "dlOpen"]; /* state that only the right pane shows */
const CENTRE_KEYS = ["root", "plan", "archive", "list", "log", "detail", "topic", "sub", "course", "courseOpen", "q", "problem", "graphOpen", "jTab", "maxTool"];
class DashView extends ItemView {
  /* navigation = true: workspace.getLeaf(false) may reuse this leaf, so explorer clicks and wikilinks reach openFile below */
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.navigation = true; this.ui = { ...plugin.ui }; /* each pane has its own place; a new one starts where the last closed one was */ }
  getViewType() { return VIEW; }
  getDisplayText() { return "Sutra"; }
  getIcon() { return "layout-dashboard"; }
  get S() { return this.plugin.store; }
  active() { return this.contentEl.ownerDocument.activeElement; } /* a pane may live in its own window */
  async onOpen() {
    this.contentEl.addClass("atd");
    this.ro = new ResizeObserver(mainDebounce(() => this.fitAll(), 80)); this.ro.observe(this.contentEl);
    this.registerEvent(this.app.workspace.on("resize", mainDebounce(() => this.fitAll(), 80)));
    this.registerInterval(window.setInterval(() => this.tick(), 1000));
    let focusTimer;
    this.registerDomEvent(this.contentEl,'focusout',()=>{
      clearTimeout(focusTimer);
      focusTimer=setTimeout(()=>this.pending&&!this.editing()&&this.render(),50);
    });
    this.register(()=>clearTimeout(focusTimer));
    this.registerDomEvent(this.contentEl,"keydown", (e) => { if (e.key === "Escape" && this.fab) { e.preventDefault(); this.fabClose(); } });
    /* C13: one handler for the in-view keys; the view itself takes focus so keys work without a text field */
    this.contentEl.setAttr("tabindex", "-1"); this.registerDomEvent(this.contentEl,"keydown", (e) => this.onKey(e));
    this.registerEvent(this.app.workspace.on("active-leaf-change", (l) => { if (l === this.leaf && !this.typing()) this.contentEl.focus({ preventScroll: true }); }));
    const leaf = this.leaf, orig = leaf.openFile;
    const prior=Object.getOwnPropertyDescriptor(leaf,'openFile');
    let owner=this;
    const route=(file,...args)=>owner&&file?.extension==='md'&&leaf.view===owner?owner.showNote(file):orig.call(leaf,file,...args);
    leaf.openFile=route;
    this.register(()=>{
      owner=null;
      if(leaf.openFile!==route)return;
      if(prior)Object.defineProperty(leaf,'openFile',prior);else delete leaf.openFile;
    });
    this.offMusic = this.plugin.music?.on((n) => this.updateMusic(n));
    this.registerDomEvent(this.contentEl, "pointerdown", (e) => require("./today.cjs").touch(this, e), true);
    const start = require("./today.cjs").begin(this);
    await this.render(); this.offerDraft(); await start?.();
  }
  async onClose() { this.releasePaper(); this.plugin.ui = { ...this.ui }; await this.closeNote(); this.ro?.disconnect(); this.offMusic?.(); Object.values(this.ng || {}).forEach((l) => l.detach()); this.ng = {}; }

  /* ---------- note in the centre: Obsidian's markdown embed, editable (spike 002) ---------- */
  async showNote(file) { if (this.ui.note !== file.path) await this.closeNote(); this.ui.note = file.path; await this.render(); this.app.workspace.setActiveLeaf(this.leaf, { focus: true }); }
  async closeNote() {
    if(this.closingNote)return this.closingNote;
    const e=this.noteEmbed;if(!e)return;
    this.closingNote=(async()=>{
    await this.editorReady;
    if(this.noteEmbed!==e)return;
    const f = e.atdFile, txt = e.editMode?.editor?.getValue();
    e.requestSave?.cancel?.();

      if(f && txt!=null && txt!==e.lastSavedData){
        this.keepDraft(e,txt); // before the write, so a window that closes halfway still has it
        let conflict=this.S.file(f.path)!==f;
        if(!conflict)await this.app.vault.process(f,current=>{
          if(this.S.file(f.path)===f && (current===txt||current===e.lastSavedData))return txt;
          conflict=true;return current;
        });
        if(conflict){
          const draft=await this.S.createNote(this.S.P.templates.split('/').slice(0,-1).concat('Recovered drafts').join('/'),moment().format('YYYYMMDD-HHmmss-SSS')+' '+f.basename,txt);
          new Notice(`Note changed elsewhere. Compare your draft at ${draft.path}`,12000);
        }
      }
      if(e.editMode?.editor?.getValue()!==txt)throw Error('Draft changed during save. Retry.');
      this.noteEmbed=null;this.noteHost=null;this.editorReady=null;this.removeChild(e);
      if(e.draftId)this.dropDraft(e.draftId);
    })();
    try{await this.closingNote}catch(err){
      this.ui.note=e.atdFile.path;this.keepDraft(e,e.editMode?.editor?.getValue());new Notice('Draft still open. Copy your text or retry before closing: '+err.message,0);throw err;
    }finally{this.closingNote=null}
  }
  /* Unsaved text on this device: [{id, path, text}]. One entry per open editor; it goes only when its own text is in a note. */
  drafts() { const d = this.app.loadLocalStorage(UNSAVED); return Array.isArray(d) ? d : d?.text ? [{ id: "earlier", ...d }] : []; }
  keepDraft(e, text) {
    if (!text) return; e.draftId ??= crypto.randomUUID();
    try { this.app.saveLocalStorage(UNSAVED, [...this.drafts().filter((d) => d.id !== e.draftId), { id: e.draftId, path: e.atdFile.path, text }]); }
    catch (err) { console.error("Sutra: no local copy", err); } /* storage full: the note itself is still being saved */
  }
  dropDraft(id) { const left = this.drafts().filter((d) => d.id !== id); this.app.saveLocalStorage(UNSAVED, left.length ? left : null); }
  async offerDraft() {
    for (const { id, path } of this.drafts()) {
      const now = () => this.drafts().find((d) => d.id === id)?.text, f = this.S.file(path), lf = (s) => s?.replace(/\r\n/g, "\n");
      const disk = f instanceof TFile ? await this.app.vault.read(f).catch(() => null) : null;
      if (now() === undefined) continue;
      if (disk !== null && lf(disk) === lf(now())) { this.dropDraft(id); continue; } /* the save did finish */
      const n = new Notice(`Text from ${path} could not be saved last time. Select this message to save it as a new note.`, 0);
      n.noticeEl.addEventListener("click", async () => { const text = now(); if (text === undefined) return new Notice("This text was already saved."); try {
        const made = await this.S.createNote(this.S.P.templates.split("/").slice(0, -1).concat("Recovered drafts").join("/"), `${moment().format("YYYYMMDD-HHmmss-SSS")} ${path.split("/").pop().replace(/\.md$/, "")}`, text);
        if (now() === text) this.dropDraft(id); new Notice("Saved " + made.path);
      } catch (e) { new Notice(`Still not saved, the text is kept: ${e.message}`, 0); } });
    }
  }
  editor() { return this.noteEmbed?.editMode?.editor || null; }
  renderNote(el, focus = true) {
    const f = this.S.file(this.ui.note);
    if (!(f instanceof TFile)) { this.ui.note = null; return false; }
    const card = el.createDiv("atd-card atd-note"), box = card.createDiv("atd-note-body");
    if (this.noteEmbed?.atdFile === f) { box.appendChild(this.noteHost); return true; }
    const host = box.createDiv("atd-note-host");
    const fallback = (err) => { /* internal editor API gone or failed: open the note in a normal tab instead of a dead centre */
      if(this.ui.root==='work' && this.ui.section==='Research'){
        this.noteEmbed=null;this.noteHost=null;card.setText('Editor unavailable. Use Back to return to the reader.');return;
      }
      console.error("Sutra: centre editor failed", err); new Notice(`Centre editor unavailable (${err?.message || err}); opened ${f.basename} in a tab.`);
      this.ui.note = null; this.noteEmbed = null; card.remove(); this.app.workspace.getLeaf("tab").openFile(f); };
    let e; try { e = this.app.embedRegistry.embedByExtension.md({ app: this.app, containerEl: host, state: {} }, f, ""); if (!e?.loadFile) throw new Error("no markdown embed"); }
    catch (err) { fallback(err); return false; }
    /* shortcut: embedRegistry is internal (Canvas uses it); upgrade if Obsidian exposes an embeddable editor */
    e.editable = true; e.atdFile = f; this.addChild(e);
    const cur = this.pendingCursor; this.pendingCursor = null;
    this.editorReady = e.loadFile(f).then(() => { e.showEditor(); const ed = e.editMode?.editor; if (ed) { if (cur) ed.setCursor(cur); if (focus) ed.focus(); else if (host.contains(this.active())) this.active().blur(); } return ed; })
      .catch((err) => { this.removeChild(e); fallback(err); return null; });
    this.noteEmbed = e; this.noteHost = host; return true;
  }
  typing() { const a = this.active(); return a && this.contentEl.contains(a) && (a.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== "range"); }
  /* a redraw waits while an inline edit / note editor has focus; an add box (.atd-add) never holds it:
     adder() keeps its text, render() puts focus and cursor back (Product principle 4: capture never loses text) */
  editing() { return this.typing() && !this.isAdd(this.active()); }
  isAdd(a) { return !!a?.matches?.("input.atd-add") && this.contentEl.contains(a); }
  requestRender() { if (this.editing()) { this.pending = true; return; } if (Date.now() < (this.scopeUntil || 0)) return this.renderScoped(); this.render(); }
  go(patch) { if(patch.plan || patch.archive)patch.section=null; if (!("note" in patch) && CENTRE_KEYS.some((k) => k in patch)) this.ui.note = null; Object.assign(this.ui, patch);
    const ks = Object.keys(patch); if (ks.length && ks.every((k) => RIGHT_KEYS.includes(k)) && !["clock", "month"].includes(this.ui.list?.kind)) return this.renderRightOnly(); this.render(); }
  /* R2-B2: redraw only the right pane (its tabs, clock mode, calendar month); left and centre keep their nodes */
  async renderRightOnly(D) {
    D = D || await this.S.load(); const old = this.contentEl.querySelector(":scope > .atd-right"); if (!old) return this.render();
    const ms = this.mSnap(), n = createDiv("atd-right"); this.fitters = this.fitP.right = []; this.renderRight(n, D); old.replaceWith(n); this.iconify(n); this.fitP.right.forEach((f) => f()); this.fitters = this.fitP.center;
    this.tick(); this.mInd(n); this.mPlay(ms); /* tick now: the new pane was built detached, its digits would wait for the next second */
  }
  /* after a check: patch the task's rows in place everywhere, redraw only the right pane and the roots card (badges) */
  async checkTask(t) {
    t = this.fresh(t); const k = tkey(t), on = !t.checked;
    this.contentEl.querySelectorAll(`.atd-row[data-tk="${CSS.escape(k)}"]`).forEach((r) => { r.toggleClass("is-done", on); const c = r.querySelector(".atd-cb"); c?.toggleClass("is-on", on); c?.setAttr("aria-checked", String(on)); });
    const leave = on && !this.still() ? [...this.contentEl.querySelectorAll(`.atd-right .atd-row[data-tk="${CSS.escape(k)}"]`)].map((r) => r.closest(".atd-pitem") || r) : [];
    this.scopeUntil = Date.now() + 2000;
    try {
      await Promise.all([this.S.toggleTask(t), ...(leave.length ? [new Promise(r=>setTimeout(r,140))] : [])]);
    } catch(e) {
      this.scopeUntil=0; this.S.dirty=true; new Notice(e.message); return this.render();
    }
    if (!leave.length) { this.S.dirty = true; return this.renderScoped(); }
    this.S.dirty = true; const Dp = this.S.load(); /* the next state loads while the row folds away: no empty slot before the redraw */
    await Promise.all(leave.map((r) => { r.style.overflow = "hidden"; return this.mA(r, [{ height: r.offsetHeight + "px", opacity: 1 }, { height: "0px", opacity: 0 }], { duration: 160, fill: "forwards" }).finished.catch(() => {}); }));
    await this.renderScoped(await Dp);
  }
  async renderScoped(D) {
    D = D || await this.S.load(); await this.renderRightOnly(D);
    const oc = this.contentEl.querySelector(".atd-left .atd-roots"); if (oc) { const tmp = createDiv(); this.rootsCard(tmp, D); oc.replaceWith(tmp.firstChild); this.iconify(this.contentEl.querySelector(".atd-left")); }
    require("./today.cjs").refresh(this, D);
  }
  /* timer / countdown / stopwatch / alarm state: a change must rebuild the right pane (clock card) on the next render */
  clockSig() { const P = this.plugin, T = P.timer; return JSON.stringify([T.end, T.dur, T.left, T.started, P.cd, P.sw?.start, P.sw?.acc, P.sw?.laps?.length, P.cfg.alarms, P.cfg.focusPresets]); }
  fresh(t) { const k = tkey(t); return this.S.data?.tasks.find((x) => tkey(x) === k) || t; } /* rows patched in place keep working after the line changed */
  goRoot(root, extra = {}) { require("./today.cjs").went(this, { root, section: extra.section }); if (root === "journal" && !Object.keys(extra).length) return this.goJournal(); this.go({ root, section: null, plan: null, archive: false, list: null, log: null, detail: null, graphOpen: false, maxTool: null, courseOpen: null, topic: null, sub: null, ...extra }); }
  /* one level up: note → list/log/detail → maximised panel → plan → topic → course → archive. A Journal tab's note is its surface, not a level */
  back() {
    const u = this.ui;
    if (u.note && !this.noteSurface()) return this.go({ note: null });
    if (u.list?.from) return this.go({ list: { kind: u.list.from } });
    if (u.list || u.log || u.detail) return this.go({ list: null, log: null, detail: null });
    if (u.maxTool) return this.go({ maxTool: null });
    if (u.plan) return this.go({ plan: this.S.data?.byPath[u.plan]?.parentPath || null }); /* a sub-project's level up is its parent */
    if (u.sub) return this.go({ sub: null, q: null });
    if (u.topic) return this.go({ topic: null, q: null });
    if (u.courseOpen) return this.go({ courseOpen: null });
    if (u.archive) return this.go({ archive: false });
  }
  /* the centre note IS the page: Journal tab item, or the Study course/topic/subtopic note (any other note opened from Study is a level) */
  noteSurface() { return this.journalSurface() || (this.studyPage() && (!this.ui.note || this.ui.note === this.studyNotePath(this.S.data))); }
  journalSurface() { const u = this.ui; return u.root === "journal" && !u.list && !u.log && !["problems", "navy"].includes(u.jTab || "navy"); }
  /* click on a card's empty area (not a control or row) expands it */
  expandable(card, fn) {
    card.addClass("is-expandable");
    card.addEventListener("click", (e) => { if (e.target.closest(EXPAND_SKIP) || Date.now() - (this.dragEnd || 0) < 400) return; fn(); }); /* the click a drag's release produces is not an expand */
  }
  ico(parent, name, title, fn, cls = "") { /* not "icon": ItemView owns that field */
    const b = parent.createSpan({ cls: `atd-expand clickable-icon ${cls}`, attr: { title, "aria-label": title, tabindex: "0", role: "button" } }); setIcon(b, name);
    b.onclick = (e) => { e.stopPropagation(); fn(); }; b.onkeydown = (e) => e.key === "Enter" && fn(); return b;
  }
  tick() {
    const P = this.plugin, T = P.timer, el = this.contentEl;
    if (this.day && this.day !== this.S.today()) { this.render(); return; } /* automatic day rollover */
    const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    el.querySelectorAll(".atd-clock").forEach((x) => x.setText(moment().format("HH:mm")));
    el.querySelectorAll(".atd-clock-s").forEach((x) => x.setText(moment().format(":ss")));
    const left = T.end ? Math.max(0, Math.round((T.end - Date.now()) / 1000)) : T.left;
    el.querySelectorAll(".atd-timer-t").forEach((x) => x.setText(mmss(left)));
    el.querySelectorAll(".atd-cd-t").forEach((x) => x.setText(mmss(P.cdLeft())));
    el.querySelectorAll(".atd-tprog > i").forEach((x) => { const cd = x.parentElement.dataset.k === "cd", dur = cd ? P.cd.dur : T.dur, l = cd ? P.cdLeft() : left; /* attribute patch; CSS eases it between ticks */
      x.style.transform = `scaleX(${dur ? Math.min(1, Math.max(0, 1 - l / dur)) : 0})`; x.parentElement.toggleClass("is-live", !!(cd ? P.cd.end : T.end)); });
    const na = P.nextAlarm(); el.querySelectorAll(".atd-next-in").forEach((x) => x.setText(na ? inTime(na.at) : ""));
    el.querySelectorAll(".atd-sw-t").forEach((x) => x.setText(fmtSW(P.swMs())));
    if (T.end && left === 0) P.completeTimer();
    if (moment().second() !== 0 || !P.cfg.reminders) return;
    const now = moment().format("HH:mm"), today = this.S.today();
    (this.S.data?.tasks || []).forEach((t) => {
      const key = `${today} ${t.at} ${t.text}`;
      if (!t.checked && t.at === now && (t.plan ? t.day === today : (t.due || today) === today) && !P.fired.has(key)) {
        P.fired.add(key);require('./workflow.cjs').remember(P,'Task reminder',key); new Notice(`⏰ ${t.text}`, 0);
        if (P.cfg.systemNotify) try { new window.Notification("⏰ " + t.text); } catch (e) {}
      }
    });
  }

  async render() {
    this.pending = false;
    if (this.noteEmbed && this.noteEmbed.atdFile.path !== this.ui.note) await this.closeNote(); /* flush + unload a note the centre no longer shows */
    const S = this.S, D = await S.load();  this.day = S.today();
    /* the right pane is rebuilt only when what it shows changed: tasks, deadlines, dailies, the day (R2-B2) */
    const rsig = [this.day, ...D.tasks.map((t) => t.raw), ...D.deadlines.map((d) => `${d.due}${d.done}${d.text}`), ...Object.entries(D.days || {}).map(([k, d]) => `${k}:${Object.keys(d || {}).length}`), ...D.habits.map((h) => `${h.name}${S.isHabitDone(h)}`), this.clockSig(), JSON.stringify(this.plugin.cfg.shape)].join("\n"), dataChanged = rsig !== this.rsig || !this.fitP; this.rsig = rsig;
    if (this.ui.plan && !D.byPath[this.ui.plan]) this.ui.plan = null;
    if (!this.plugin.cfg.goals && (this.ui.root === "goals" || D.byPath[this.ui.plan]?.kind === "goal")) Object.assign(this.ui, { root: "dailies", plan: null, archive: false }); /* Goals section off */
    this.flipNext = false; this.rowT = new Map();
    const ms = this.mSnap(), fa = this.active(), keep = this.isAdd(fa) ? { key: fa.addKey, s: fa.selectionStart, e: fa.selectionEnd } : null;
    require("./today.cjs").dress(this);
    const root = this.contentEl, keepR = !dataChanged && root.querySelector(":scope > .atd-right"); /* navigation never rebuilds the right pane (R2-B2) */
    root.empty(); this.graphs = []; this.ngUsed = new Set(); const fr = keepR ? this.fitP.right : []; this.fitP = { right: fr };
    const left = root.createDiv("atd-left"), center = root.createDiv("atd-center");
    this.noticeIndex=null;this.rails(root);
    this.fitters = this.fitP.left = []; this.renderLeft(left, D); this.fitters = this.fitP.center = []; this.renderCenter(center, D);
    if (keepR) root.append(keepR); else { const right = root.createDiv("atd-right"); this.fitters = this.fitP.right = []; this.renderRight(right, D); }
    this.fitters = this.fitP.center; /* later pushes (fitList "more", partial redraws) belong to the centre */
    if (this.ui.graphOpen) { const ov = root.createDiv("atd-graph-full" + (this.wasOpen ? "" : " is-enter")); this.renderGraph(ov, true, this.graphScope()); }
    this.wasOpen = !!this.ui.graphOpen;
    Object.keys(this.ng || {}).forEach((k) => { if (!this.ngUsed.has(k)) { this.ng[k].detach(); delete this.ng[k]; } });
    /* entry animation only when the surface changes, never on a re-render of the same surface (ticks, edits) */
    const u = this.ui, sk = JSON.stringify([u.root, u.section, u.paper, u.jTab, u.plan, u.list, u.log, u.detail, u.note, u.topic, u.sub, u.courseOpen, u.archive, u.maxTool, u.calView, u.calMonth, u.clockMode]);
    const lk = JSON.stringify([u.root, u.section, u.plan, u.jTab, u.pin, u.idGraph]);
    if (this.lastSurface !== undefined && sk !== this.lastSurface) center.querySelector(".atd-cbody")?.addClass("is-enter");
    if (this.lastLeft !== undefined && lk !== this.lastLeft) left.addClass("is-enter");
    const skip = new Set([sk !== this.lastSurface && "atd-center", lk !== this.lastLeft && "atd-left", root.querySelector(".atd-graph-full.is-enter") && "atd-graph-full"].filter(Boolean));
    this.lastSurface = sk; this.lastLeft = lk;
    this.iconify(root);
    if (keep) { const n = this.adds.get(keep.key);
      if (n?.isConnected) { n.focus(); try { n.setSelectionRange(keep.s, keep.e); } catch (e) {} } }
    if (!this.actOn) { this.actOn = true; this.mMenus(); /* C15b: what counts as a user action, and input cancels running motion */
      ["pointerdown", "keydown", "click", "contextmenu"].forEach((t) => this.registerDomEvent(this.contentEl, t, (e) => { this.mAct = performance.now();
        if (e.clientX != null) this.mPt = { x: e.clientX, y: e.clientY };
        if (t === "pointerdown") { const c = e.target.closest?.(".atd-left .atd-card, .atd-right .atd-card"); this.mSrc = c ? { r: c.getBoundingClientRect(), t: performance.now() } : null; this.mStop(); }
        if (t === "keydown" && !this.typing()) this.mStop(); }, { capture: true })); }
    if (!this.icoObs) { /* partial redraws (list sections, chip cycles) add nodes outside render(): iconify them on the next frame */
      let q = false; this.icoObs = new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; this.iconify(this.contentEl); }); });
      this.icoObs.observe(root, { childList: true, subtree: true }); this.register(() => this.icoObs.disconnect()); }
    this.fitAll(); this.mPlay(ms, skip, center);
    if (this.moved) { root.querySelector(`.atd-pitem[data-tk="${CSS.escape(this.moved)}"]`)?.addClass("is-settle"); this.moved = null; }
    if (this.keysHelp) this.keysOverlay(root);
    if (this.arrive) { root.querySelectorAll(".atd-row .atd-tx").forEach((x) => x.textContent === this.arrive && x.closest(".atd-row").addClass("is-arrive")); this.arrive = null; } /* captured task arriving (C15) */
    if (!this.typing() && (!this.active() || this.active() === this.contentEl.ownerDocument.body) && this.app.workspace.getActiveViewOfType(DashView) === this) this.contentEl.focus({ preventScroll: true });
  }
  /* ---------- C15b morph: one mechanism for every redraw the user caused ----------
     mSnap() before a rebuild records keyed elements (cards, rows, segment indicators, swap bodies, icon buttons); mPlay() after it
     FLIPs rows and indicators (transform), morphs card-shell height, cross-fades swapped bodies (old one as a ghost), swaps icons,
     fades new cards/rows in and lets a closed overlay fade out. Store-driven redraws (no pointer/key in the last 0.9 s) never animate;
     a new pointer/key input finishes every running animation at once. Reduced motion: no movement, fades of 100 ms or less. */
  still() { return matchMedia("(prefers-reduced-motion: reduce)").matches; }
  mStop() { (this.mAnims || []).slice().forEach((a) => { try { a.finish(); } catch (e) {} }); this.mAnims = []; this.contentEl.querySelectorAll(".atd-ghost").forEach((g) => g.remove()); }
  mA(e, kf, o = {}) { const { end, ...opt } = o, a = e.animate(kf, { duration: 180, easing: M_EASE, ...opt }); (this.mAnims ||= []).push(a);
    const done = () => { this.mAnims = (this.mAnims || []).filter((x) => x !== a); end?.(); }; a.onfinish = done; a.oncancel = done; return a; }
  xSig(e) { return e.closest(".atd-card, .atd-graph-full")?.querySelector("[role=tab].is-active, .atd-mtitle")?.textContent || ""; }
  mKeys(root) {
    const out = new Map(), sig = (e) => [...e.classList].filter((c) => !c.startsWith("is-") && c !== "atd-card" && c !== "has-ind").sort().join(".");
    root.querySelectorAll(":scope > .atd-left, :scope > .atd-center, :scope > .atd-right, :scope > .atd-graph-full:not(.atd-ghost)").forEach((p) => {
      const pane = p.classList[0], n = {}, add = (e, kind, s) => { const k = `${pane}|${kind}|${s}`; n[k] = (n[k] || 0) + 1; out.set(`${k}|${n[k]}`, e); };
      p.querySelectorAll(".atd-card").forEach((e) => add(e, "card", sig(e)));
      p.querySelectorAll(M_SEG).forEach((c) => { const i = c.querySelector(":scope > .atd-ind"); if (i) add(i, "ind", sig(c)); });
      p.querySelectorAll(M_X).forEach((e) => !e.matches(".atd-ghost") && add(e, "x", sig(e.parentElement))); /* by position in its card: a Milestones list and the Timeline that replaces it share a key */
      p.querySelectorAll("[data-mi]").forEach((e) => add(e, "mi", sig(e)));
      p.querySelectorAll(".atd-card .atd-more-n").forEach((e) => add(e, "mv", sig(e.closest(".atd-card")))); /* list footers slide with the rows above them */
      p.querySelectorAll(".atd-row[data-tk]").forEach((e) => { const k = `${pane}|row|${e.dataset.tk}`; if (!out.has(k)) out.set(k, e.closest(".atd-pitem") || e); });
    });
    return out;
  }
  mSnap() {
    if (performance.now() - (this.mAct || -1e9) > 900 || !this.contentEl.isConnected) return null; /* no mStop here: an echo redraw re-targets from the mid-animation rects */
    const m = new Map(), rel = (e) => { const r = e.getBoundingClientRect(), c = (e.matches(".atd-ind") ? e.parentElement : e.closest(".atd-card, .atd-graph-full"))?.getBoundingClientRect(); return { r, x: r.left - (c?.left || 0), y: r.top - (c?.top || 0) }; };
    this.mKeys(this.contentEl).forEach((e, k) => { const x = rel(e); if (!x.r.width && !x.r.height) return; /* a row the fitter hid has no place to move from: it fades in where it lands */
      m.set(k, { el: e, ...x, mi: e.dataset?.mi, sig: k.includes("|x|") ? this.xSig(e) : "" }); });
    const ov = this.contentEl.querySelector(":scope > .atd-graph-full"), src = this.mSrc && performance.now() - this.mSrc.t < 900 ? this.mSrc.r : null;
    return { m, rel, ov, src };
  }
  mPlay(S, skip = new Set(), center) {
    if (!S) return; const still = this.still();
    this.mKeys(this.contentEl).forEach((e, k) => {
      const [pane, kind] = k.split("|"), o = S.m.get(k); if ((skip.has(pane) && kind !== "ind") || (o && o.el === e)) return; /* a rebuilt surface still slides its persisting segment pill */ /* kept nodes did not change */
      if (!o) { if (kind === "card" || kind === "row") this.mA(e, [{ opacity: kind === "row" ? 0.3 : 0 }, { opacity: 1 }], { duration: still ? 100 : 140 }); return; }
      const n = S.rel(e);
      if (kind === "card") { const dh = o.r.height - n.r.height; if (still || Math.abs(dh) < 2) return; const ov = e.style.overflow; e.style.overflow = "hidden";
        this.mA(e, [{ height: o.r.height + "px" }, { height: n.r.height + "px" }], { end: () => (e.style.overflow = ov) }); }
      else if (kind === "row" || kind === "ind" || kind === "mv") { if (still) return; const dx = o.x - n.x, dy = o.y - n.y, sx = kind === "ind" ? o.r.width / (n.r.width || 1) : 1, sy = kind === "ind" ? o.r.height / (n.r.height || 1) : 1;
        if (Math.abs(dx) + Math.abs(dy) > 0.5 || Math.abs(sx - 1) > 0.01) this.mA(e, [{ transformOrigin: "0 0", transform: `translate(${dx}px,${dy}px) scale(${sx},${sy})` }, { transformOrigin: "0 0", transform: "none" }],
          kind === "ind" ? { duration: 200, easing: "cubic-bezier(.3,.4,.2,1)" } : {}); } /* the pill travels visibly instead of front-loading the whole move */
      else if (kind === "mi") { if (o.mi === e.dataset.mi) return; const s = e.querySelector("svg") || e;
        this.mA(s, still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(.55) rotate(-45deg)" }, { opacity: 1, transform: "none" }], { duration: still ? 100 : 160 }); }
      else if (kind === "x") { if (o.sig === this.xSig(e)) return; const d = still ? 0 : e.matches(".atd-month, .atd-mtitle") ? 8 * (this.mDir || 0) : 0, p = e.parentElement, g = o.el;
        this.mA(e, [{ opacity: 0, transform: `translateX(${d}px)` }, { opacity: 1, transform: "none" }], { duration: still ? 100 : 160, delay: still ? 0 : 70, fill: "backwards" }); /* old out first, new in: no double image */
        if (!p || g.isConnected) return; const pr = p.getBoundingClientRect(), stat = getComputedStyle(p).position === "static"; if (stat) p.style.position = "relative";
        g.addClass("atd-ghost"); Object.assign(g.style, { position: "absolute", left: o.r.left - pr.left - p.clientLeft + "px", top: o.r.top - pr.top - p.clientTop + "px", width: o.r.width + "px", margin: "0", pointerEvents: "none", zIndex: "2" });
        p.append(g); this.mA(g, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${-d}px)` }], { duration: still ? 60 : 90, easing: "ease-in", fill: "forwards", end: () => { g.remove(); if (stat) p.style.position = ""; } }); }
    });
    this.mDir = 0;
    /* a card expanded into the centre: a shell grows from the card to the centre body while the body fades in */
    const b = center?.querySelector(".atd-cbody"); if (S.src && skip.has("atd-center") && this.ui.list && b) { const r = b.getBoundingClientRect(), s = S.src; b.removeClass("is-enter");
      this.mA(b, still || !r.width ? [{ opacity: 0 }, { opacity: 1 }] : [{ transformOrigin: "0 0", opacity: 0.2, transform: `translate(${s.left - r.left}px,${s.top - r.top}px) scale(${s.width / r.width},${s.height / r.height})` }, { transformOrigin: "0 0", opacity: 1, transform: "none" }], { duration: still ? 100 : 240 });
      if (!skip.has("atd-left")) { const l = this.contentEl.querySelector(":scope > .atd-left"); l && this.mA(l, [{ opacity: 0.55 }, { opacity: 1 }], { duration: still ? 100 : 200 }); } /* the left pane dips while focus moves to the centre */
      if (!still && r.width) { const sh = this.contentEl.createDiv("atd-mshell atd-ghost"); Object.assign(sh.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
        this.mA(sh, [{ transformOrigin: "0 0", opacity: 1, transform: `translate(${s.left - r.left}px,${s.top - r.top}px) scale(${s.width / r.width},${s.height / r.height})` }, { transformOrigin: "0 0", opacity: 0, transform: "none" }], { duration: 240, end: () => sh.remove() }); } }
    /* a closed overlay (expanded graph) fades out instead of vanishing */
    if (S.ov && !this.contentEl.querySelector(":scope > .atd-graph-full:not(.atd-ghost)")) { const g = S.ov; g.addClass("atd-ghost"); g.style.pointerEvents = "none"; this.contentEl.append(g);
      this.mA(g, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: still ? "none" : "scale(.985)" }], { duration: still ? 80 : 120, easing: "ease-in", end: () => g.remove() }); }
  }
  /* sliding selection indicator: one pill per segmented control, placed on the selected item (FLIPped by mPlay when it moves) */
  mInd(root) {
    root.querySelectorAll(M_SEG).forEach((c) => { const a = [...c.children].find((x) => !x.matches(".atd-ind") && x.matches(".is-active, [aria-selected='true']"));
      let i = c.querySelector(":scope > .atd-ind"); if (!a || !a.offsetWidth) { i?.remove(); c.removeClass("has-ind"); return; }
      if (!i) { i = createDiv("atd-ind" + (c.matches(".atd-roots") ? " is-nav" : "")); c.prepend(i); }
      if (!c.hasClass("has-ind")) { c.addClass("atd-noanim", "has-ind"); void c.offsetWidth; c.removeClass("atd-noanim"); }
      Object.assign(i.style, { left: a.offsetLeft + "px", top: a.offsetTop + "px", width: a.offsetWidth + "px", height: a.offsetHeight + "px" }); });
  }
  /* menus opened from the dashboard scale in from the pointer and fade out faster */
  mMenus() {
    if (this.menuObs) return; const seen = new WeakSet(), ghosts = new WeakSet();
    this.menuObs = new MutationObserver((ms) => ms.forEach((m) => {
      m.addedNodes.forEach((n) => { if (!(n instanceof HTMLElement) || !n.matches(".menu") || ghosts.has(n) || performance.now() - (this.mAct || -1e9) > 900) return; seen.add(n);
        const r = n.getBoundingClientRect(), p = this.mPt || { x: r.left, y: r.top }; n.style.transformOrigin = `${Math.max(0, Math.min(r.width, p.x - r.left))}px ${Math.max(0, Math.min(r.height, p.y - r.top))}px`;
        n.animate(this.still() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: this.still() ? 100 : 140, easing: M_EASE }); });
      m.removedNodes.forEach((n) => { if (!seen.has(n) || ghosts.has(n)) return; ghosts.add(n); n.style.pointerEvents = "none"; document.body.append(n);
        const a = n.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: this.still() ? "none" : "scale(.97)" }], { duration: this.still() ? 80 : 100, easing: "ease-in" }); a.onfinish = a.oncancel = () => n.remove(); });
    }));
    this.menuObs.observe(document.body, { childList: true }); this.register(() => this.menuObs.disconnect());
  }
  iconify(root) {
    for (const [sel, re, ico, hue, mode] of IC) root.querySelectorAll(sel).forEach((e) => {
      if (e.dataset.ico) return; const t = (e.dataset.label || e.innerText || "").trim().replace(/\s+/g, " "), m = t.match(re); if (!m) return;
      e.dataset.ico = ico; e.dataset.label = t; e.addClass("atd-ico"); if (hue != null) e.style.setProperty("--ih", hue); else e.addClass("is-mono");
      if (!e.title) e.title = t; e.setAttr("aria-label", t);
      const i = createSpan("atd-icog"); setIcon(i, ico);
      if (mode === "lead") { const rest = t.slice(m[0].length).trim(); e.empty(); e.append(i); if (rest) e.createSpan({ cls: "atd-ict", text: rest }); return; }
      const n = m[1]; e.empty(); e.append(i); e.createSpan({ cls: "atd-sr", text: n ? t.slice(0, -n.length).trim() : t });
      if (n) e.createSpan({ cls: "atd-badge" + (e.dataset.warn ? " is-warn" : ""), text: n });
    });
  }
  fitAll() { this.syncRails?.forEach(sync=>sync()); Object.values(this.fitP || {}).flat().forEach((f) => f()); this.mInd(this.contentEl); (this.graphs || []).forEach((g) => g.draw()); Object.values(this.ng || {}).forEach((l) => l.view?.onResize?.()); }

  /* ---------- inline editing primitives ---------- */
  ie(parent, value, save, { cls = "", ph = "", multiline = false } = {}) {
    const shown = value ? value.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, "$1") : ph; /* [[links]] read as plain text; raw on edit */
    const s = parent.createSpan({ cls: `atd-ie ${cls}${value ? "" : " is-empty"}`, text: shown, attr: { tabindex: "0" } });
    const edit = (e) => {
      e.stopPropagation(); const i = createEl(multiline ? "textarea" : "input", { cls: `atd-ie-input ${cls}` }); i.value = value || ""; s.replaceWith(i); i.focus(); i.select?.();
      let done = false; const fin = async (ok) => { if (done) return; done = true; const v = i.value.trim(); if (ok && v !== (value || "") && (v || value)) await save(v); else { i.replaceWith(s); this.pending && this.render(); } };
      i.onkeydown = (ev) => { if (ev.key === "Enter" && !(multiline && ev.shiftKey)) { ev.preventDefault(); fin(true); } if (ev.key === "Escape") { ev.stopPropagation(); fin(false); } };
      i.onblur = () => fin(true);
    };
    s.onclick = edit; s.onkeydown = (e) => e.key === "Enter" && edit(e);
    return s;
  }
  picker(parent, type, value, label, save, cls = "") {
    const s = parent.createSpan({ cls: `atd-chip atd-pick ${cls}${value ? "" : " is-empty"}`, text: label, attr: { title: `${type === "date" ? "Date" : "Time"}: click to set, right-click to clear` } });
    s.onclick = (e) => { e.stopPropagation(); const i = s.createEl("input", { type, cls: "atd-hidden-input" }); i.value = value || ""; i.onchange = () => i.value && save(i.value); i.onblur = () => i.remove(); try { i.showPicker(); } catch (er) { i.focus(); } };
    s.oncontextmenu = (e) => { e.preventDefault(); if (value) save(null); };
    return s;
  }
  cycle(parent, value, options, label, save, cls = "") {
    const s = parent.createSpan({ cls: `atd-chip atd-cycle ${cls}${value ? "" : " is-empty"}`, text: label(value), attr: { title: "Click to change", tabindex: "0" } });
    const next = (e) => { e.stopPropagation(); const i = options.indexOf(value); save(options[(i + 1) % options.length]); };
    s.onclick = next; s.onkeydown = (e) => e.key === "Enter" && next(e);
    return s;
  }
  del(parent, onDel, title = "Delete") {
    const b = parent.createSpan({ cls: "atd-x", attr: { title, "aria-label": title, role: "button", tabindex: "0" } }); setIcon(b, "x");
    const fire = (e) => { e.stopPropagation(); if (b.hasClass("is-armed")) return onDel(); b.addClass("is-armed"); b.setText("sure?"); b.setAttr("aria-label", "Click again to delete");
      setTimeout(() => { b.removeClass("is-armed"); b.empty(); setIcon(b, "x"); b.setAttr("aria-label", title); }, 2500); };
    b.onclick = fire; b.onkeydown = (e) => e.key === "Enter" && fire(e);
    return b;
  }
  /* An add box keeps its unsent line through every redraw, for its own page and list in this pane.
     A refused line goes back into that box; if the box is gone or in use, it is shown with a copy button. */
  adder(parent, ph, onAdd, cls = "") {
    const i = parent.createEl("input", { cls: `atd-add ${cls}`, attr: { placeholder: ph } }), u = this.ui, adds = (this.adds ||= new Map()), typed = (this.typed ||= new Map());
    const page = i.closest(".atd-right") ? "right" : [u.root, u.section, u.plan, u.jTab, u.courseOpen, u.topic, u.sub, u.qOpen, u.problem, u.detail, u.log, u.list?.kind].join("|");
    const base = `${page}|${i.closest(".atd-card")?.querySelector(".atd-ch .atd-title")?.textContent || ""}|${ph}`; let key = base, was, n = 1;
    while ((was = adds.get(key)) && was.getRootNode() === i.getRootNode()) key = `${base}#${++n}`; /* a twin on the same page; a box from before the redraw has another root */
    const keep = (v) => (v ? typed.set(key, v) : typed.delete(key));
    adds.set(key, i); i.addKey = key; i.value = typed.get(key) || ""; if (was) this.plugin.voice?.moved(was, i);
    i.addEventListener("input", () => keep(i.value));
    i.onkeydown = async (e) => {
      if (e.key === "Enter" && i.value.trim()) {
        const v = i.value.trim(); i.value = ""; keep("");
        try { await onAdd(v); } catch (err) {
          const box = adds.get(key);
          if (box.isConnected && !box.value) { box.value = v; keep(v); new Notice(`Not added: ${err.message}`); }
          else require("./textsafe.cjs").keepText(`Not added: ${err.message}. Your text:`, v);
        }
      }
      if (e.key === "Escape") { e.stopPropagation(); i.blur(); }
    };
    return i;
  }
  /* new task-list item: written at once (C10). Repeat only from typed "every …" or the ↻ chip afterwards; the list redraws at once */
  taskAdder(parent, ph, write, cls = "") {
    const wrap = parent.createDiv("atd-tadd " + cls);
    const box = this.adder(wrap, ph, async (v) => { this.arrive = parseTask(expandCapture(v)).text; await write(v, null); this.S.dirty = true; await this.render().catch((e) => new Notice("Added. The view could not refresh: " + e.message)); });
    this.plugin.voice?.button(wrap, "hear", box); return wrap;
  }
  cb(parent, on, toggle) { const c = parent.createDiv({ cls: "atd-cb" + (on ? " is-on" : ""), attr: { tabindex: "0", role: "checkbox", "aria-checked": String(!!on) } });
    c.onclick = (e) => { e.stopPropagation(); toggle(); }; c.onkeydown = (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); } }; return c; }
  areaChip(parent, area, onSave) {
    const c = parent.createSpan({ cls: "atd-area", text: area }); c.style.setProperty("--h", hue(area));
    if (onSave) { c.title = "Click to move to another area"; c.onclick = (e) => { e.stopPropagation(); const i = createEl("input", { cls: "atd-ie-input atd-area-input" }); i.value = area; c.replaceWith(i); i.focus(); i.select();
      let done = false; const fin = (ok) => { if (done) return; done = true; const v = i.value.trim().replace(/^#/, ""); if (ok && v && v !== area) onSave(v); else i.replaceWith(c); };
      i.onkeydown = (ev) => { if (ev.key === "Enter") fin(true); if (ev.key === "Escape") fin(false); }; i.onblur = () => fin(true); }; }
    return c;
  }
  card(parent, title, cls = "", sub) { const c = parent.createDiv(`atd-card ${cls}`), h = c.createDiv("atd-ch"); h.createSpan({ cls: "atd-title", text: title }); if (sub) h.createSpan({ cls: "atd-sub", text: sub }); return c; }
  link(parent, text, path, cls = "atd-link") { const s = parent.createSpan({ cls, text, attr: { tabindex: "0" } }); s.onclick = () => this.openPath(path); s.onkeydown = (e) => e.key === "Enter" && this.openPath(path); return s; }

  /* rows that do not fit show "+N more"; clicking expands the same box in place (scrolls inside), never a popup */
  fitList(box, items, renderRow, label) {
    if (!box.clientHeight) { this.ro?.observe(box); return; }
    box.empty(); box.removeClass("is-open"); const more = this.ui.more || (this.ui.more = {});
    if (!items.length) { box.createDiv({ cls: "atd-empty", text: `No ${label}.` }); return; }
    if (more[label]) { box.addClass("is-open"); items.forEach((it) => renderRow(box.createDiv("atd-slot"), it)); box.createDiv({ cls: "atd-more", text: "show less" }).onclick = () => { more[label] = false; this.render(); }; return; }
    let shown = 0;
    for (const it of items) { const s = box.createDiv("atd-slot"); renderRow(s, it); if (box.scrollHeight > box.clientHeight + 1) { s.remove(); break; } shown++; }
    if (items.length > shown) {
      if (!shown) { renderRow(box.createDiv("atd-slot"), items[0]); shown = 1; }
      const link = box.createDiv({ cls: "atd-more", text: "+" }), tight = () => box.scrollHeight > box.clientHeight + 1;
      while (shown > 1 && (tight() || items[shown - 1]?.sep)) { link.previousElementSibling.remove(); shown--; }
      if (tight()) box.addClass("is-open"); /* room for less than one row and the link: scroll, never an empty list */
      link.setText(`+${items.slice(shown).filter((x) => !x.sep).length} more ${label}`); link.onclick = () => { more[label] = true; this.render(); };
    }
  }
  list(parent, items, renderRow, label, cls = "") { const box = parent.createDiv(`atd-list ${cls}`); this.fitters.push(() => this.fitList(box, items, renderRow, label)); return box; }

  /* urgent → normal → planned → unset; unset removes [sort:: …] (a legacy `unknown` label reads as unset) */
  sortChip(r, t) {
    const s = sortOf(t), cur = s === "unknown" ? null : s;
    return this.cycle(r, cur, ["urgent", "normal", "planned", null], (v) => v || "unset", (v) => this.S.updateTask(t, { sort: v || (t.prio ? 'unknown' : null) }), `atd-sort is-${s}`);
  }
  /* full row (list editor); compact = Dailies row: no area/repeat/delete chips */
  taskRow(el, t, opts = {}) {
    const S = this.S, today = S.today(), k = tkey(t), r = el.createDiv({ cls: "atd-row" + (t.checked ? " is-done" : "") + (this.sel === k ? " is-kbsel" : ""), attr: { "data-tk": k } });
    (this.rowT ||= new Map()).set(k, t); r.addEventListener("pointerdown", () => this.setSel(k), true);
    if (S.tasksApi()) r.oncontextmenu = (e) => { e.preventDefault(); const m = new Menu();
      m.addItem((i) => i.setTitle("Edit in Tasks…").setIcon("pencil").onClick(() => S.editInTasks(t)));
      m.addItem((i) => i.setTitle("Open note").setIcon("file-text").onClick(() => this.openPath(t.file.path))); m.showAtMouseEvent(e); };
    this.cb(r, t.checked, () => this.checkTask(t));
    this.ie(r, t.text, (v) => S.updateTask(this.fresh(t), { text: v }), { cls: "atd-tx" });
    if (opts.ctxLabel !== false) { const p = t.ctx[0] && S.data.byPath[t.ctx[0]]; if (p && (p.kind !== "goal" || S.cfg.goals)) { const k = r.createSpan({ cls: "atd-kind is-plan", attr: { title: "Linked " + p.kind } }); this.symEl(k, p); k.appendText(" " + p.title); } }
    if(t.tags.includes('sutra-review'))this.action(r,'review-source','book-open',`Open problem and attempts · ${t.course||t.file.basename}`,()=>this.showNote(t.file)).dataset.source=t.file.path;
    if(opts.calendar&&!t.checked&&!t.plan&&!t.rec&&t.sourceRevision&&!S.tasksApi()){
      this.action(r,'calendar-schedule','calendar-clock','Change schedule without changing deadline',()=>{
        const {controls}=this.sheet('Schedule task',[['schedule','Scheduled day','date',t.sched||t.due,true]],'Set schedule',async data=>{
          if(data.schedule<S.today()||S.tasksApi()||!require('./desk.cjs').visible(this,t.file))throw Error('Check the date and task source.');
          await require('./planning.cjs').saveSchedule(this.app.vault,t,data.schedule,S);
          S.dirty=true;await this.render();
        },`${t.text} · ${t.due?'Deadline stays '+t.due:'No deadline'}`);
        controls.schedule.min=S.today();
      });
    }
    const d = t.due || t.sched, late = d && d < today && !t.checked;
    if (opts.compact && t.rec) r.createSpan({ cls: "atd-kind", text: "↻ " + t.rec.replace("every ", "") });
    if(t.sched&&t.due&&t.sched!==t.due)r.createSpan({cls:'atd-sub',text:`⏳ ${relDay(t.sched)}`,attr:{title:`Scheduled ${t.sched} · due ${t.due}`}});
    this.picker(r, "time", t.at, t.at ? `⏰ ${t.at}` : "⏰", (v) => S.updateTask(t, { at: v }), "atd-at");
    if (!opts.compact || (d && d !== today)) this.picker(r, "date", d, d ? (late ? `${-daysTo(d)}d late` : d < today ? moment(d).format("D MMM") : relDay(d)) : "📅", (v) => S.updateTask(t, t.sched && !t.due ? { sched: v } : { due: v }), late ? "is-late" : d === today ? "is-today" : "");
    if (!t.checked) this.sortChip(r, t);
    if (!opts.compact) {
      this.cycle(r, t.rec, REPEATS.includes(t.rec) ? REPEATS : [t.rec, ...REPEATS.slice(1), null], (v) => (v ? "↻ " + v.replace("every ", "") : "↻"), (v) => S.updateTask(t, { rec: v }), "atd-rec");
      if (!opts.noArea) this.areaChip(r, t.area, (a) => S.moveTask(t, a));
      this.del(r, () => S.updateTask(t, null));
    }
  }

  /* ---------- LEFT: roots · context zone · graph / identity ---------- */
  duePer(D) {
    const due = D.tasks.filter((t) => !t.checked && actionDay(t) && actionDay(t) <= this.S.today()); /* due today or late */
    return { work: due.filter((t) => !t.course && (t.area === "work" || t.ctx.some((p) => D.byPath[p]?.kind === "project"))), academics: due.filter((t) => t.course) };
  }
  rootsCard(el, D) {
    const S = this.S, u = this.ui, today = S.today();
    const roots = el.createDiv("atd-card atd-roots");
    const due = this.dailyItems(D), dn = due.filter((x) => x.done).length;
    const goals = D.plans.filter((p) => p.kind === "goal" && !p.archived), near = goals.filter((g) => g.deadline).sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))[0];
    const { work: workT, academics: acadT } = this.duePer(D);
    const work = workT.length, acad = acadT.length, past = (a) => a.some((t) => actionDay(t) < today);
    const badge = { dailies: [`${dn}/${due.length}`, due.length && dn >= due.length], goals: [near ? `${daysTo(near.deadline)}d` : String(goals.length)],
      journal: [D.journalAt ? ago(D.journalAt) : "—"], work: [work ? `${work} open` : "", false, past(workT)], academics: [acad ? `${acad} open` : "", false, past(acadT)] };
    this.roots().forEach(([id, label]) => {
      const [b, ok, warn] = badge[id], on = u.root === id, row = roots.createDiv({ cls: "atd-root" + (on ? " is-active" : ""), attr: { tabindex: "0", role: "button", ...(on ? { "aria-current": "page" } : {}) } });
      const ni = row.createSpan({ cls: "atd-navic atd-icog", attr: { "data-ico": ROOT_ICO[id][0] } }); ni.style.setProperty("--ih", ROOT_ICO[id][1]); setIcon(ni, ROOT_ICO[id][0]); row.createSpan({ cls: "atd-navl", text: label });
      this.countAt(row,id);
      if ((id === "goals" || id === "work") && u.root === id) { const al = id === "goals" ? "Goal archive" : "Project archive";
        const a = row.createSpan({ cls: "atd-arch" + (u.archive ? " is-on" : ""), attr: { title: al, "aria-label": al, tabindex: "0" } }); setIcon(a, "archive");
        a.onclick = (e) => { e.stopPropagation(); this.go({ archive: !u.archive, plan: null }); }; }
      if (b) row.createSpan({ cls: "atd-badge" + (ok ? " is-ok" : "") + (warn ? " is-warn" : ""), text: b });
      const go = () => (id === "journal" ? this.goJournal() : this.goRoot(id)); row.onclick = go; row.onkeydown = (e) => e.key === "Enter" && go();
    });
  }
  renderLeft(el, D) {
    const S = this.S, u = this.ui;
    this.rootsCard(el, D);
    if (u.root === "work" && u.section === "Research") return this.readingTree(el);
    const plan = u.plan && D.byPath[u.plan];
    if (plan) { this.planExplorer(el, D, plan); this.identity(el, plan); return; }
    if (u.root === "journal") return this.journalNav(el, D); /* no graph in Journal */
    if (u.root === "academics") { this.kbTree(el); return this.graphCard(el, { kb: u.pin || S.P.kb }, "KB graph"); }
    this.graphCard(el, null, "Graph");
  }
  roots() { return ROOTS.filter(([id]) => id !== "goals" || this.plugin.cfg.goals); }
  /* KB scope: the knowledge folder plus the extra wiki folders (a pinned sub-folder narrows it to that folder only) */
  kbRoots(kb) { return kb === this.S.P.kb ? [kb, ...(this.plugin.cfg.wikiFolders || []).filter((w) => w && w !== kb && this.S.file(w) instanceof TFolder)] : [kb]; }
  /* plan symbol: the note's own `symbol:` text, else the Lucide goal/project icon */
  symEl(el, p) { const s = planSym(p); if (s) return el.appendText(s); const [n, h] = PLAN_ICO[p.kind] || PLAN_ICO.project, i = el.createSpan("atd-icog atd-symi"); i.style.setProperty("--ih", h); setIcon(i, n); }
  graphScope() { const u = this.ui; return u.graphOpen === "kb" ? { kb: u.pin || this.S.P.kb } : u.graphOpen === "plan" && u.plan ? { plan: u.plan } : null; }
  graphCard(el, scope, title) {
    if (!require("./today.cjs").shape(this).graph) return;
    const g = el.createDiv("atd-card atd-graph"), gh = g.createDiv("atd-ch"), mode = scope?.kb ? "kb" : scope?.plan ? "plan" : true;
    gh.createSpan({ cls: "atd-title", text: title });
    if (!scope) { const l = gh.createSpan({ cls: "atd-link atd-sub", text: "Log", attr: { title: "Activity log (all sections)" } }); l.onclick = () => this.go({ log: this.S.today() }); }
    if (this.plugin.nativeFailed) this.ico(gh, "settings", "Graph settings: filters · display · forces", () => this.go({ gpanel: this.ui.gpanel === "mini" ? null : "mini" }), "atd-gcog" + (this.ui.gpanel === "mini" ? " is-on" : ""));
    this.ico(gh, "maximize-2", "Expand graph", () => this.go({ graphOpen: mode }));
    const box = g.createDiv("atd-graph-box");
    if (this.ui.graphOpen === mode) box.createDiv({ cls: "atd-empty", text: "Graph is open full size." }); else this.renderGraph(box, false, scope);
    this.expandable(g, () => this.go({ graphOpen: mode }));
    return g;
  }
  renderGraph(box, expanded, scope) {
    if (expanded) {
      const h = box.createDiv("atd-ch"), res = this.ui.gTab === "res";
      const tabs = h.createDiv({ cls: "atd-seg atd-gtabs", attr: { role: "tablist" } });
      [["graph", scope?.kb ? "KB graph" : scope?.plan ? "Plan graph" : "Dashboard graph", "git-fork"], ["res", "Resources", "library"]].forEach(([id, l, ic]) => {
        const on = (id === "res") === res, b = tabs.createEl("button", { cls: on ? "is-active" : "", attr: { role: "tab", "aria-selected": String(on) } });
        setIcon(b.createSpan("atd-jico"), ic); b.createSpan({ text: l }); b.onclick = () => this.go({ gTab: id === "res" ? "res" : null }); });
      if (res) { h.createDiv("atd-spacer"); this.ico(h, "x", "Close", () => this.go({ graphOpen: false })); return this.resources(box.createDiv("atd-res")); }
      h.createSpan({ cls: "atd-sub", text: this.plugin.nativeFailed ? "click a node to open it in the centre · drag to pan · wheel to zoom" : "click a node to open it in the centre · gear top-right of the graph: filters, groups, display, forces (saved for this graph only)" });
      if (this.plugin.nativeFailed) this.ico(h, "settings", "Graph settings: filters · display · forces", () => this.go({ gpanel: this.ui.gpanel === "full" ? null : "full" }), "atd-gcog" + (this.ui.gpanel === "full" ? " is-on" : ""));
      this.ico(h, "x", "Close graph", () => this.go({ graphOpen: false }));
      box = box.createDiv("atd-graph-box");
    }
    if (this.nativeGraph(box, scope)) return;
    this.graphs.push(new MiniGraph(this, box, expanded, scope));
    if (this.ui.gpanel === (expanded ? "full" : "mini")) this.graphCtl(box);
  }
  /* Obsidian's own graph ("graph" / "localgraph") in a detached leaf, kept across re-renders so its simulation never restarts.
     shortcut: WorkspaceLeaf construction + view.dataEngine are internal; on any failure the built-in MiniGraph takes over for the session. */
  resourceColourKey() { return JSON.stringify(this.plugin.cfg.resourceGraph) + this.plugin.resourceRecords().map((r) => r.f.path + ":" + r.f.stat.mtime).join("|"); }
  resourceColourGroups() { return ResourceGraphPolicy.nativeGroups(this.plugin.resourceRecords().map((r) => ({ path: r.f.path, meta: r.meta })), this.S.P.resources, this.plugin.cfg.resourceGraph); }
  nativeGraph(box, scope) {
    if (this.plugin.nativeFailed) return false;
    const key = scope?.kb ? "kb:" + scope.kb : scope?.plan ? "plan:" + scope.plan : "all", ng = (this.ng ||= {});
    const fail = (e) => { console.error("Sutra: Obsidian graph unavailable, using the built-in graph", e); this.plugin.nativeFailed = true; Object.values(ng).forEach((l) => l.detach()); this.ng = {}; };
    try {
      let leaf = ng[key];
      if (!leaf) {
        leaf = ng[key] = new (this.leaf.constructor)(this.app); leaf.containerEl.addClass("atd-ngraph");
        leaf.setViewState({ type: scope?.plan ? "localgraph" : "graph", active: false, state: scope?.plan ? { file: scope.plan } : {} }).then(() => {
          const gv = leaf.view, de = gv?.dataEngine; if (!de?.setOptions) throw new Error("graph engine missing");
          gv.onOptionsChange = () => { const opts = de.getOptions(); this.plugin.cfg.ngraph[key] = { ...opts, colorGroups: (opts.colorGroups || []).filter((g) => !leaf.atdManaged?.has(g.query)) }; this.plugin.saveQuiet(); }; /* never the vault's graph.json */
          de.onNodeClick = (e, id, type) => { if (!type && /\.md$/i.test(id)) { this.ui.graphOpen = false; this.openPath(id); } };
          /* C8: a saved option set with an empty or missing colour-group list keeps the default groups; groups set in ⚙ win */
          const saved = { ...(this.plugin.cfg.ngraph[key] || {}) }; if (!saved.colorGroups?.length) delete saved.colorGroups;
          const defaults = this.graphDefaults(scope), resourceGroups = this.resourceColourGroups(); leaf.atdManaged = new Set(resourceGroups.map((g) => g.query));
          de.setOptions({ ...defaults, ...saved, colorGroups: [...resourceGroups, ...(saved.colorGroups || defaults.colorGroups)] }); leaf.atdColourKey = this.resourceColourKey();
          gv.onResize(); this.fitGraph(leaf, 150);
        }).catch((e) => { fail(e); this.render(); });
      } else {
        if (leaf.view?.dataEngine && leaf.atdColourKey !== this.resourceColourKey()) {
          const de = leaf.view.dataEngine, opts = de.getOptions(), keep = (opts.colorGroups || []).filter((g) => !leaf.atdManaged?.has(g.query)), managed = this.resourceColourGroups();
          leaf.atdManaged = new Set(managed.map((g) => g.query)); leaf.atdColourKey = this.resourceColourKey(); de.setOptions({ ...opts, colorGroups: [...managed, ...keep] });
        }
        if (Math.abs((leaf.atdW || 0) - box.clientWidth) > 40) this.fitGraph(leaf, 60);
      } /* moved between card and full size */
      box.appendChild(leaf.containerEl); this.ngUsed.add(key); leaf.atdW = box.clientWidth; return true;
    } catch (e) { fail(e); return false; }
  }
  /* zoom + pan so every node fits the box (Obsidian's graph starts at scale 1 around the origin). Refit while the layout
     settles; the first wheel/drag by the user ends the auto-fit. */
  fitGraph(leaf, delay) {
    const el = leaf.containerEl, stop = () => { leaf.atdFit = (leaf.atdFit || 0) + 1; }, run = ++leaf.atdFit || (leaf.atdFit = 1);
    if (!el.atdFitHook) { el.atdFitHook = true; ["wheel", "pointerdown"].forEach((ev) => el.addEventListener(ev, stop, { capture: true, passive: true })); }
    const fit = () => {
      if (leaf.atdFit !== run) return;
      const r = leaf.view?.renderer, ns = (r?.nodes || []).filter((n) => Number.isFinite(n.x) && Number.isFinite(n.y)); if (!ns.length || !r.width) return;
      const xs = ns.map((n) => n.x), ys = ns.map((n) => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const k = window.devicePixelRatio, W = r.width * k, H = r.height * k; /* renderer pan/scale are in device pixels */
      const sc = Math.max(1 / 64, Math.min(2, 0.72 * Math.min(W / (x1 - x0 + 40), H / (y1 - y0 + 40))));
      r.targetScale = sc; r.setScale(sc); r.setPan(W / 2 - ((x0 + x1) / 2) * sc, H / 2 - ((y0 + y1) / 2) * sc); r.changed?.();
    };
    let last = 0, count = 0, n = 0;
    const tick = () => {
      if (leaf.atdFit !== run || !el.isConnected && n > 2) return;
      leaf.view?.renderer?.onResize?.(); fit();
      const ns = leaf.view?.renderer?.nodes || [], span = ns.reduce((m, q) => Math.max(m, Math.abs(q.x || 0), Math.abs(q.y || 0)), 0);
      if (++n < 34 && (n < 8 || ns.length !== count || Math.abs(span - last) > 0.01 * span)) setTimeout(tick, 400); /* until every node is there and the layout stops spreading (≤ 14 s) */
      last = span; count = ns.length;
    };
    setTimeout(tick, delay);
  }
  /* plan board = a Kanban-plugin note linked by frontmatter `board`; shown in a detached kanban leaf kept across re-renders.
     Cards are the board's own items, not copies of the Task list (two copies of a task would drift). */
  kanbanPanel(c, p) {
    const S = this.S, f = p.file, link = String(p.board || "").replace(/^\[\[|\]\]$/g, "").split("|")[0];
    const bf = link && this.app.metadataCache.getFirstLinkpathDest(link, f.path);
    if (!bf) {
      c.createDiv({ cls: "atd-empty", text: "A board with lanes To do · Doing · Done, saved next to this note." });
      c.createEl("button", { cls: "mod-cta", text: "Create board" }).onclick = async (e) => { e.stopPropagation();
        const path = `${f.parent?.path ? f.parent.path + "/" : ""}${f.basename} board.md`;
        const nf = S.file(path) || await this.app.vault.create(path, KANBAN_BOARD);
        await S.setParam(f, "board", `[[${nf.path.replace(/\.md$/, "")}|board]]`); };
      return;
    }
    const box = c.createDiv("atd-kbox"), key = "board:" + bf.path, ng = (this.ng ||= {});
    box.onclick = (e) => e.stopPropagation(); /* clicks on cards must not maximise the panel */
    try {
      let leaf = ng[key];
      if (!leaf) { leaf = ng[key] = new (this.leaf.constructor)(this.app); leaf.containerEl.addClass("atd-kleaf");
        leaf.setViewState({ type: "kanban", state: { file: bf.path }, active: false }).catch((e) => console.error("Sutra: kanban", e)); }
      box.appendChild(leaf.containerEl); this.ngUsed.add(key);
    } catch (e) { box.createDiv({ cls: "atd-empty", text: "Kanban view unavailable: " + e.message }); }
    this.link(c.querySelector(".atd-ch"), "board note ✎", bf.path, "atd-link atd-sub");
  }
  /* colour groups: Dashboard/plan = top-level folders; KB = sub-folders (deepest first, so a course beats its parent) */
  graphDefaults(scope) {
    const V = this.app.vault, sys = this.S.P.activity.split("/")[0], pal = (i) => hslInt((i * 137.508 + 30) % 360, 62, 60);
    let search = "", dirs;
    if (scope?.kb) {
      const roots = this.kbRoots(scope.kb); search = roots.map((r) => `path:"${r}"`).join(" OR "); dirs = [];
      const walk = (f, d) => f.children.forEach((c) => { if (c instanceof TFolder && d < 3) { dirs.push([c.path, d]); walk(c, d + 1); } });
      roots.forEach((rp, i) => { const r = V.getAbstractFileByPath(rp); if (!(r instanceof TFolder)) return; if (i) dirs.push([rp, 0]); walk(r, 1); }); /* wiki folders: own group */
      dirs = dirs.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    } else {
      if (!scope?.plan) search = `-path:"${sys}"`;
      dirs = V.getRoot().children.filter((c) => c instanceof TFolder && c.path !== sys && !c.name.startsWith("_")).map((c) => c.path);
    }
    /* Study notes first: tag groups beat folder groups (Obsidian applies the first match) */
    const kb = scope?.kb || this.S.P.kb, tags = STUDY_TAGS.map(([t, h]) => ({ query: `path:"${kb}" tag:#study/${t}`, color: { a: 1, rgb: hslInt(h, 62, 60) } }));
    return { search, showOrphans: !scope?.plan, close: true, colorGroups: [...tags, ...dirs.map((d, i) => ({ query: `path:"${d}"`, color: { a: 1, rgb: pal(i) } }))] };
  }
  /* Resources tab (expanded graph): reference notes in the Resources folder, filtered by type tab, domain chips and text */
  resourceColourControls(host, records) {
    const P = this.plugin, cfg = P.cfg.resourceGraph, bar = host.createDiv("atd-rcolour-controls"), label = bar.createEl("label", { text: "Colour by " }), select = label.createEl("select", { attr: { "aria-label": "Resource colour mode" } });
    [["domain", "Domain"], ["type", "Type"], ["status", "Review state"]].forEach(([value, text]) => select.createEl("option", { value, text })); select.value = cfg.mode;
    select.onchange = () => { cfg.mode = select.value; P.saveQuiet(); this.render(); };
    const reset = bar.createEl("button", { text: "Reset colours" }); reset.onclick = () => { cfg.colors = {}; P.saveQuiet(); this.render(); };
    const tags = bar.createEl("button", { text: "Organize tags…", attr: { title: "Preview missing classification tags before writing notes" } }); tags.onclick = () => new ResourceTagsModal(P).open();
    const legend = host.createDiv({ cls: "atd-rcolour-legend", attr: { "aria-label": "Resource colour legend" } }), groups = new Map();
    records.forEach((r) => { const s = ResourceGraphPolicy.style(r.meta, cfg); if (!groups.has(s.key)) groups.set(s.key, { ...s, count: 0 }); groups.get(s.key).count++; });
    [...groups.values()].sort((a, b) => a.label.localeCompare(b.label)).forEach((s) => {
      const l = legend.createEl("label", { cls: "atd-rcolour-key", attr: { title: `${s.label}: ${s.count} notes. Change its colour.` } }), input = l.createEl("input", { type: "color", value: s.color, attr: { "aria-label": `Colour for ${s.label}`, "data-colour-key": s.mode + ":" + s.key } });
      input.onchange = () => { if (/^#[\da-f]{6}$/i.test(input.value)) { cfg.colors[s.mode + ":" + s.key] = input.value; P.saveQuiet(); this.render(); } };
      l.createSpan({ text: `${s.label} ${s.count}` }); });
  }
  resourceStateControl(parent, record) {
    const b = parent.createEl("button", { cls: "atd-resource-state", text: record.meta.status, attr: { "aria-label": `Resource review state: ${record.meta.status}`, title: "Set review state (saved as frontmatter and a tag)" } });
    b.onclick = (e) => { e.stopPropagation(); const menu = new Menu(); Object.keys(ResourceGraphPolicy.states).forEach((status) => menu.addItem((item) => item.setTitle(status).setChecked(status === record.meta.status).onClick(async () => {
      try { await this.plugin.tagResource(record.f, status); this.ui.resSel = record.f.path; await this.render(); } catch (err) { new Notice("Could not save review state: " + err.message); }
    }))); menu.showAtMouseEvent(e); };
  }
  resources(el) {
    const S = this.S, u = this.ui, dir = S.P.resources, f = (u.resF ||= { type: "repository", dom: [], q: "" });
    const all = this.plugin.resourceRecords().map(({ f: x, fm, meta }) => ({ f: x, type: meta.type, title: fm.title || x.basename, desc: fm.description || "", cat: fm.category || "", site: fm.site || fm.platform || "", url: fm.source_url || fm.url || "", doms: meta.domains, meta, style: ResourceGraphPolicy.style(meta, this.plugin.cfg.resourceGraph) }));
    if (!all.length) { el.createDiv({ cls: "atd-empty", text: `No resource notes in ${dir} (frontmatter type: repository, software-resource, link or video). Set the folder in Settings → Paths.` }); return; }
    const bar = el.createDiv("atd-res-bar"), tabs = bar.createDiv({ cls: "atd-seg atd-rtypes", attr: { role: "tablist" } });
    RES_TYPES.forEach(([t, l, ic]) => { const on = f.type === t, b = tabs.createEl("button", { cls: on ? "is-active" : "", attr: { role: "tab", "aria-selected": String(on) } });
      setIcon(b.createSpan("atd-jico"), ic); b.createSpan({ text: `${l} ${all.filter((r) => r.type === t).length}` }); b.onclick = () => { f.type = t; f.dom = []; this.render(); }; });
    const q = bar.createEl("input", { type: "search", cls: "atd-res-q", attr: { placeholder: "search title, description, site", "aria-label": "Search resources" } }); q.value = f.q;
    const ofType = all.filter((r) => r.type === f.type), doms = [...new Set(ofType.flatMap((r) => r.doms))].sort();
    if (doms.length) { const dc = el.createDiv("atd-res-doms"); doms.forEach((d) => { const on = f.dom.includes(d), c = dc.createEl("button", { cls: "atd-chip atd-dom" + (on ? " is-on" : ""), text: d, attr: { "aria-pressed": String(on) } });
      c.onclick = () => { f.dom = on ? f.dom.filter((x) => x !== d) : [...f.dom, d]; this.render(); }; }); }
    this.resourceColourControls(el, ofType);
    const list = el.createDiv("atd-res-list");
    const draw = () => { list.empty(); const s = f.q.toLowerCase();
      const rows = ofType.filter((r) => (!f.dom.length || f.dom.some((d) => r.doms.includes(d))) && (!s || `${r.title} ${r.desc} ${r.site} ${r.cat}`.toLowerCase().includes(s)));
      if (!rows.length) list.createDiv({ cls: "atd-empty", text: "Nothing matches." });
      rows.forEach((r) => { const row = list.createDiv({ cls: "atd-res-row" + (u.resSel === r.f.path ? " is-sel" : ""), attr: { tabindex: "0", role: "button", "data-rp": r.f.path } }), m = row.createDiv("atd-res-m");
        row.dataset.colour = r.style.color; row.dataset.colourKey = r.style.key;
        const marker = m.createSpan({ cls: "atd-resource-marker", attr: { title: `${r.style.label} · ${r.meta.type}`, "aria-label": `${r.style.label} · ${r.meta.type}` } }); marker.style.color = r.style.color; setIcon(marker, RES_TYPES.find(([t]) => t === r.type)[2]);
        row.onmouseenter = () => this.rfLater(r); row.onfocus = () => { u.resSel = r.f.path; this.rf?.show(r); };
        m.createDiv({ cls: "atd-res-t", text: r.title }); if (r.desc) m.createDiv({ cls: "atd-res-d", text: r.desc });
        const meta = m.createDiv("atd-res-meta"); [r.cat, r.site].filter(Boolean).forEach((x) => meta.createSpan({ cls: "atd-sub", text: x }));
        this.resourceStateControl(row, r);
        if (r.url) this.ico(row, "external-link", "Open " + r.url, () => window.open(r.url), "atd-res-out");
        const open = () => { this.ui.graphOpen = false; this.openPath(r.f.path); }; row.onclick = open; row.onkeydown = (e) => e.target === row && e.key === "Enter" && open(); }); };
    q.oninput = () => { f.q = q.value; draw(); }; draw();
    list.onmouseleave = () => this.rfLater(all.find((r) => r.f.path === u.resSel) || null);
    this.resFocus(el, all, ofType.find((r) => r.f.path === u.resSel) || ofType[0]);
  }
  rfLater(r) { clearTimeout(this.rfT); this.rfT = setTimeout(() => r && this.rf?.show(r), 150); } /* hover settles before the focus moves */
  /* C16 focus graph (bottom-right of the Resources tab). World = every resource note + one hub per domain, laid out once and cached;
     the focus camera fits the shown resource's neighbourhood (domains, out-links, backlinks); the overview inset shows the world and
     the camera rectangle, which can be dragged to pan. Hover only moves the camera and redraws canvases: the list is never rebuilt. */
  resFocus(host, all, first) {
    const P = this.plugin, open = !P.cfg.resFocusCollapsed && (host.clientWidth >= 560 || this.ui.resourceFocusExpanded), box = host.createDiv("atd-rfocus" + (open ? "" : " is-collapsed")), mc = this.app.metadataCache;
    const hd = box.createDiv("atd-rf-h"); hd.createSpan({ cls: "atd-sub", text: "Focus" });
    const tg = hd.createEl("button", { cls: "clickable-icon atd-rf-t", attr: { "aria-label": open ? "Collapse focus graph" : "Show focus graph", title: open ? "Collapse" : "Show focus graph", "aria-expanded": String(open) } });
    setIcon(tg, open ? "chevron-down" : "chevron-up");
    tg.onclick = async () => { const from = box.getBoundingClientRect(), still = this.still(); P.cfg.resFocusCollapsed = open; this.ui.resourceFocusExpanded = !open; await P.saveData(diffCfg(P.cfg)); box.remove(); this.rf = null; this.resFocus(host, all, first);
      const nb = host.querySelector(".atd-rfocus"), r = nb?.getBoundingClientRect(); if (!r?.width) return;
      if (open) { /* collapse: the old panel shrinks into the header button and fades; the header fades in under it */
        box.addClass("atd-ghost"); box.style.pointerEvents = "none"; host.append(box);
        this.mA(box, still ? [{ opacity: 1 }, { opacity: 0 }] : [{ transformOrigin: "100% 100%", opacity: 1, transform: "none" }, { transformOrigin: "100% 100%", opacity: 0, transform: `scale(${r.width / from.width},${r.height / from.height})` }], { duration: still ? 80 : 160, easing: M_EASE, fill: "forwards", end: () => box.remove() });
        this.mA(nb, [{ opacity: 0 }, { opacity: 1 }], { duration: 100, delay: still ? 0 : 80, fill: "backwards" }); }
      else this.mA(nb, still ? [{ opacity: 0.4 }, { opacity: 1 }] : [{ transformOrigin: "100% 100%", opacity: 0.6, transform: `scale(${from.width / r.width},${from.height / r.height})` }, { transformOrigin: "100% 100%", opacity: 1, transform: "none" }], { duration: still ? 100 : 180 }); };
    if (!open) { this.rf = null; return; }
    const key = JSON.stringify(P.cfg.resourceGraph) + all.map((r) => r.f.path + r.f.stat.mtime + JSON.stringify(r.meta)).join("|");
    if (this.resWorld?.key !== key) { /* cached world layout: domain hubs on a ring, resources near the mean of their domains */
      const doms = [...new Set(all.flatMap((r) => r.doms))].sort(), N = {}, R = 300;
      doms.forEach((d, i) => { const a = (i / Math.max(1, doms.length)) * Math.PI * 2; N["d:" + d] = { id: "d:" + d, x: Math.cos(a) * R, y: Math.sin(a) * R, label: d, h: hue(d), color: ResourceGraphPolicy.style({ primary: d }, { mode: "domain", colors: P.cfg.resourceGraph.colors }).color, dom: d }; });
      all.forEach((r) => { const ds = r.doms.map((d) => N["d:" + d]).filter(Boolean), j = (hue(r.f.path) / 360) * Math.PI * 2, rr = 22 + (hue(r.f.path + "r") % 40);
        const cx = ds.length ? (ds.reduce((s, n) => s + n.x, 0) / ds.length) * 0.85 : 0, cy = ds.length ? (ds.reduce((s, n) => s + n.y, 0) / ds.length) * 0.85 : 0; /* resources sit close to their domain hubs, so a focus covers part of the world */
        N[r.f.path] = { id: r.f.path, x: cx + Math.cos(j) * rr, y: cy + Math.sin(j) * rr, label: r.title, h: ds[0]?.h ?? 210, color: r.style.color, res: r }; });
      this.resWorld = { key, N, nb: {} };
    }
    const Wd = this.resWorld, cv = box.createEl("canvas", { cls: "atd-rf-c", attr: { "aria-label": "Focus graph: click a note to open it, a domain to filter by it" } });
    const ov = box.createEl("canvas", { cls: "atd-rf-o", attr: { "aria-label": "Overview: drag the rectangle to pan", title: "Overview: drag to pan" } });
    const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches, dpr = window.devicePixelRatio || 1;
    const size = (c) => { const w = c.clientWidth, h = c.clientHeight; c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); return [w, h]; }; /* layout size: a running scale animation must not shrink the bitmap */
    let cam = { x: 0, y: 0, s: 1 }, focus = null, anim = 0;
    const neigh = (r) => { /* domains + out-links + backlinks, cached per note */
      if (Wd.nb[r.f.path]) return Wd.nb[r.f.path]; const RL = mc.resolvedLinks, out = Object.keys(RL[r.f.path] || {}), back = Object.keys(RL).filter((s) => RL[s][r.f.path]);
      const links = [...new Set([...out, ...back])].filter((p) => p !== r.f.path && /\.md$/.test(p)).slice(0, 14), c = Wd.N[r.f.path];
      const extra = links.map((p, i) => Wd.N[p] || { id: p, x: c.x + Math.cos((i / links.length) * 6.283 + 0.4) * 80, y: c.y + Math.sin((i / links.length) * 6.283 + 0.4) * 80, label: p.split("/").pop().replace(/\.md$/, ""), h: 0, link: true });
      return (Wd.nb[r.f.path] = { c, doms: r.doms.map((d) => Wd.N["d:" + d]).filter(Boolean), links: extra });
    };
    const fit = (nb) => { /* fit into the canvas minus the overview inset column (left 104 px) and room for labels on the right */
      /* fit box = the canvas above the overview inset (bottom 72 px), minus room for labels on the right */
      const pts = [nb.c, ...nb.doms, ...nb.links], xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), LB = 110, IH = 72, w = cv.clientWidth - LB - 20, h = cv.clientHeight - IH - 16;
      const s = Math.max(0.2, Math.min(2.2, Math.min(w / Math.max(1, Math.max(...xs) - Math.min(...xs)), h / Math.max(1, Math.max(...ys) - Math.min(...ys)))));
      return { x: (Math.max(...xs) + Math.min(...xs)) / 2 + (LB - 10) / 2 / s, y: (Math.max(...ys) + Math.min(...ys)) / 2 + (IH - 8) / 2 / s, s }; };
    const toS = (p, w, h) => [(p.x - cam.x) * cam.s + w / 2, (p.y - cam.y) * cam.s + h / 2];
    const css = getComputedStyle(this.contentEl), fg = css.getPropertyValue("--text-normal").trim() || "#ddd", mute = css.getPropertyValue("--text-faint").trim() || "#777";
    const draw = () => {
      const [w, h] = size(cv), g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = "11px var(--font-interface, sans-serif)";
      Object.values(Wd.N).forEach((n) => { const [x, y] = toS(n, w, h); g.globalAlpha = 0.25; g.fillStyle = n.color || mute; g.beginPath(); g.arc(x, y, n.dom ? 3 : 2, 0, 7); g.fill(); });
      g.globalAlpha = 1; if (!focus) return; const nb = neigh(focus), [cx, cy] = toS(nb.c, w, h);
      [...nb.doms, ...nb.links].forEach((n) => { const [x, y] = toS(n, w, h); g.strokeStyle = n.dom ? n.color : "rgb(150 150 150 / .45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); });
      const node = (n, r, col, bold) => { const [x, y] = toS(n, w, h); g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = fg; g.font = `${bold ? 600 : 400} 11px sans-serif`;
        const t = n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label; g.fillText(t, Math.min(Math.max(2, x + r + 3), w - g.measureText(t).width - 2), y + 4); n.sx = x; n.sy = y; n.sr = r + 4; };
      nb.links.forEach((n) => node(n, 3.5, n.color || "rgb(160 160 160)")); nb.doms.forEach((n) => node(n, 6, n.color, true)); node(nb.c, 6.5, nb.c.color, true);
      g.strokeStyle = "#c8933f"; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.stroke(); cv.dataset.focusColor = nb.c.color; cv.dataset.focusPath = nb.c.id;
      drawOv();
    };
    const drawOv = () => { const [w, h] = size(ov), g = ov.getContext("2d"), pts = Object.values(Wd.N), xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      /* the overview frames the world and the camera together (5 px margin), so the camera rectangle always sits inside the inset border */
      const vw = cv.clientWidth / cam.s, vh = cv.clientHeight / cam.s, M = 5, X0 = Math.min(...xs, cam.x - vw / 2), X1 = Math.max(...xs, cam.x + vw / 2), Y0 = Math.min(...ys, cam.y - vh / 2), Y1 = Math.max(...ys, cam.y + vh / 2);
      const s = Math.min((w - 2 * M) / (X1 - X0), (h - 2 * M) / (Y1 - Y0)), x0 = (X0 + X1) / 2 - w / 2 / s, y0 = (Y0 + Y1) / 2 - h / 2 / s; ov.map = { x0, y0, s };
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      pts.forEach((n) => { g.fillStyle = n.color || mute; g.fillRect((n.x - x0) * s - 1, (n.y - y0) * s - 1, n.dom ? 3 : 2, n.dom ? 3 : 2); });
      /* camera rectangle: amber 1px, at least 14x10, kept inside the inset */
      let rw = Math.max(14, vw * s), rh = Math.max(10, vh * s), rx = (cam.x - x0) * s - rw / 2, ry = (cam.y - y0) * s - rh / 2;
      rw = Math.min(rw, w - 1); rh = Math.min(rh, h - 1); rx = Math.max(0.5, Math.min(w - rw - 0.5, rx)); ry = Math.max(0.5, Math.min(h - rh - 0.5, ry));
      g.lineWidth = 1; g.strokeStyle = "rgb(200 147 63)"; g.strokeRect(Math.round(rx) + 0.5, Math.round(ry) + 0.5, Math.round(rw) - 1, Math.round(rh) - 1); ov.dataset.rect = [rx, ry, rw, rh].map(Math.round).join(","); ov.dataset.colours = JSON.stringify([...new Set(pts.map((n) => n.color))]); };
    const moveTo = (to) => { cancelAnimationFrame(anim); if (still()) { cam = to; return draw(); }
      const from = { ...cam }, t0 = performance.now(), ease = (k) => 1 - Math.pow(1 - k, 3);
      const step = (now) => { const k = Math.min(1, (now - t0) / 180), e = ease(k); cam = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: from.s + (to.s - from.s) * e }; draw(); if (k < 1) anim = requestAnimationFrame(step); };
      anim = requestAnimationFrame(step); };
    this.rf = { show: (r) => { if (!r || !Wd.N[r.f.path] || focus === r) return; const first = !focus; focus = r;
      host.querySelectorAll(".atd-res-row.is-focus").forEach((x) => x.removeClass("is-focus")); host.querySelector(`.atd-res-row[data-rp="${CSS.escape(r.f.path)}"]`)?.addClass("is-focus");
      const to = fit(neigh(r)); if (first) { cam = to; draw(); } else moveTo(to); } };
    cv.onclick = (e) => { if (!focus) return; const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, nb = neigh(focus);
      const hit = [nb.c, ...nb.doms, ...nb.links].find((n) => n.sx != null && Math.hypot(n.sx - x, n.sy - y) <= n.sr); if (!hit) return;
      if (hit.dom) { const f = this.ui.resF; f.dom = [hit.dom]; this.render(); } else { this.ui.graphOpen = false; this.openPath(hit.id); } };
    cv.onmousemove = (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, nb = focus && neigh(focus);
      cv.style.cursor = nb && [nb.c, ...nb.doms, ...nb.links].some((n) => n.sx != null && Math.hypot(n.sx - x, n.sy - y) <= n.sr) ? "pointer" : "default"; };
    const pan = (e) => { const b = ov.getBoundingClientRect(), m = ov.map; if (!m) return; cancelAnimationFrame(anim); cam = { ...cam, x: (e.clientX - b.left) / m.s + m.x0, y: (e.clientY - b.top) / m.s + m.y0 }; draw(); };
    ov.onpointerdown = (e) => { e.preventDefault(); ov.setPointerCapture(e.pointerId); pan(e); ov.onpointermove = pan; ov.onpointerup = () => (ov.onpointermove = null); };
    requestAnimationFrame(() => first && this.rf?.show(first));
  }
  /* ⚙ panel: display changes redraw, force changes re-settle the layout, filters rebuild; values persist in settings */
  graphCtl(host) {
    const G = this.plugin.cfg.graph, p = host.createDiv("atd-gpanel");
    const apply = (k) => { this.plugin.saveQuiet(); (this.graphs || []).forEach((g) => (k === "search" || k === "orphans" ? (g.rebuild(), g.draw()) : FORCE_KEYS.includes(k) ? g.relayout() : g.draw())); };
    GRAPH_CTL.forEach(([k, label, a, b, step]) => {
      if (!label) return p.createDiv({ cls: "atd-gp-h", text: k });
      const r = p.createDiv("atd-gp-r"); r.createSpan({ text: label });
      if (a === "text") { const i = r.createEl("input", { type: "search", attr: { placeholder: "filter nodes by name" } }); i.value = G[k] || ""; i.oninput = () => { G[k] = i.value; apply(k); }; }
      else if (a === "toggle") { r.addClass("is-toggle"); const c = r.createDiv({ cls: "checkbox-container" + (G[k] ? " is-enabled" : "") }); c.onclick = () => { G[k] = !G[k]; c.toggleClass("is-enabled", G[k]); apply(k); }; }
      else { const i = r.createEl("input", { type: "range", cls: "slider", attr: { min: a, max: b, step, title: String(G[k]) } }); i.value = String(G[k]); i.oninput = () => { G[k] = +i.value; i.title = i.value; apply(k); }; }
    });
    p.createEl("button", { cls: "atd-rb", text: "Restore defaults" }).onclick = () => { this.plugin.cfg.graph = structuredClone(DEFAULTS.graph); this.plugin.graphPos = {}; this.plugin.saveQuiet(); this.render(); };
  }
  graphGo(n) {
    if (n.act) { const a = n.act; return a.root ? this.goRoot(a.root, a) : this.go({ graphOpen: false, ...a }); }
    if (n.path) { this.ui.graphOpen = false; this.openPath(n.path); }
  }
  /* middle zone while a Goal/Project is open: its objects, each opens the matching tool */
  planExplorer(el, D, p) {
    const c = this.card(el, "Explorer", "atd-explorer", p.kind === "goal" ? "goal" : "project"), S = this.S, tools = this.toolsFor(p);
    /* header: Tasks/Milestones are always on the page (click maximises that panel); extras toggle in row 3 like the Views menu */
    const sec = (tool, label, items, row, ico, on, click) => {
      const h = c.createDiv({ cls: "atd-exh" + (on ? " is-on" : ""), text: `${label} · ${items.length}`, attr: { tabindex: "0", role: "button", "aria-pressed": String(on) } }); h.onclick = click; h.onkeydown = (e) => e.key === "Enter" && click();
      items.slice(0, 4).forEach((x) => { const r = c.createDiv("atd-exi"), i = r.createSpan("atd-icog atd-exic"); setIcon(i, ico); row(r, x); });
    };
    const tasks = this.planTasks(D, p).filter((t) => !t.checked), max = (id) => () => this.go({ maxTool: this.ui.maxTool === id ? null : id, note: null });
    sec("milestones", "Milestones", p.milestones.filter((m) => !m.checked), (r, m) => { r.appendText(m.text); r.onclick = max("row2"); }, "diamond", !tools.has("timeline"), () => this.toggleTool(p, "timeline", false));
    sec("tasks", "Tasks", tasks, (r, t) => { r.appendText(t.text); r.onclick = max("tasks"); }, "square", true, max("tasks"));
    sec("artifacts", p.kind === "project" ? "Resources" : "Artifacts", p.artifacts, (r, a) => { r.appendText(a.text.replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, "$1")); r.onclick = () => this.openArtifact(p, a); }, "box", tools.has("artifacts"), () => this.toggleTool(p, "artifacts"));
    sec("log", "Log", [...p.logLines].reverse(), (r, l) => { const t = l.replace(/^(?:\d{4}-\d{2}-\d{2} )?[\d:]+ · ev-\w+ · /, ""); r.appendText(t); r.title = t; }, "scroll-text", tools.has("log"), () => this.toggleTool(p, "log"));
    c.createDiv("atd-spacer"); const on = this.link(c, "Open note", p.file.path, "atd-link atd-sub atd-oplink"); setIcon(on.createSpan({ cls: "atd-icog", prepend: true }), "file-pen");
  }
  /* bottom zone: cover + symbol + title; click morphs into this plan's scoped graph and back */
  identity(el, p) {
    if (this.ui.idGraph) { const g = this.graphCard(el, { plan: p.file.path }, "Plan graph"); el.lastElementChild.addClass("atd-idgraph");
      el.lastElementChild.querySelector(".atd-ch").createSpan({ cls: "atd-link atd-sub", text: "identity" }).onclick = () => this.go({ idGraph: false }); return g; }
    const t = el.createDiv({ cls: "atd-card atd-identity", attr: { tabindex: "0", title: "Click: show this plan's graph" } });
    this.cover(t, p); const o = t.createDiv("atd-id-o"); this.symEl(o.createSpan("atd-sym"), p); o.createSpan({ cls: "atd-title", text: p.title });
    t.onclick = () => this.go({ idGraph: true }); t.onkeydown = (e) => e.key === "Enter" && this.go({ idGraph: true });
  }
  cover(el, p) {
    let c = p.cover ? String(p.cover).replace(/^!?\[\[|\]\]$/g, "").split("|")[0] : null;
    if (c && !/^https?:/.test(c)) { const f = this.app.metadataCache.getFirstLinkpathDest(c, p.file.path) || this.S.file(c); c = f instanceof TFile ? this.app.vault.getResourcePath(f) : null; }
    if (c) el.style.backgroundImage = `url("${c}")`; else { el.addClass("no-cover"); el.style.setProperty("--h", hue(p.title)); }
  }
  /* Academics left zone: KB file tree (+ extra wiki folders as top rows); a pinned folder becomes the root until unpinned */
  kbTree(el) {
    const S = this.S, u = this.ui, rootPath = u.pin || S.P.kb, root = S.file(rootPath), open = (u.open ||= {});
    const c = this.card(el, u.pin ? rootPath.split("/").pop() : "Knowledge", "atd-tree", u.pin ? "pinned" : "pin a folder to focus");
    if (u.pin) { const ch = c.querySelector(".atd-ch"), pi = createSpan("atd-icog atd-tpinned"); setIcon(pi, "pin"); ch.prepend(pi); ch.createSpan({ cls: "atd-link atd-sub", text: "unpin" }).onclick = () => this.go({ pin: null }); }
    const box = c.createDiv("atd-tree-box");
    if (!(root instanceof TFolder)) { box.createDiv({ cls: "atd-empty", text: `No folder ${rootPath}` }); return; }
    const walk = (folder, depth) => {
      const kids = [...folder.children].sort((a, b) => (a instanceof TFolder) === (b instanceof TFolder) ? a.name.localeCompare(b.name) : a instanceof TFolder ? -1 : 1);
      kids.forEach((k) => {
        if (k instanceof TFolder) {
          const r = box.createDiv({ cls: "atd-trow is-dir", attr: { tabindex: "0", role: "treeitem", "aria-expanded": String(!!open[k.path]) } }); r.style.paddingLeft = `${depth * 12}px`;
          setIcon(r.createSpan("atd-tdis"), open[k.path] ? "chevron-down" : "chevron-right"); r.createSpan({ cls: "atd-tname", text: k.name });
          const pin = r.createSpan({ cls: "atd-tpin", attr: { title: "Pin: make this folder the tree root", "aria-label": "Pin " + k.name, role: "button", tabindex: "0" } }); setIcon(pin, "pin");
          pin.onclick = (e) => { e.stopPropagation(); this.go({ pin: k.path }); };
          r.onclick = () => { open[k.path] = !open[k.path]; this.render(); }; r.onkeydown = (e) => e.target === r && e.key === "Enter" && r.onclick();
          if (open[k.path]) walk(k, depth + 1);
        } else if (k instanceof TFile && k.extension === "md") {
          const r = box.createDiv({ cls: "atd-trow" + (u.note === k.path ? " is-sel" : ""), attr: { tabindex: "0" } }); r.style.paddingLeft = `${depth * 12 + 12}px`;
          r.createSpan({ cls: "atd-tname", text: k.basename }); r.onclick = () => this.openPath(k.path);
        }
      });
    };
    walk(root, 0);
    if (!u.pin) this.kbRoots(S.P.kb).slice(1).forEach((w) => walk({ children: [S.file(w)] }, 0)); /* extra wiki folders */
  }

  /* ---------- CENTRE ---------- */
  notices(domain, section) {
    // Notifications are explicit note metadata; reading a PDF never creates a note.
    const valid = {dailies:['Updates','Today','Continuity'],work:['Projects','Research','Development'],academics:['Study','Reference Library']};
    this.noticeIndex ??= this.app.vault.getMarkdownFiles().flatMap(file => {
      const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
      if (!fm || typeof fm.sutra_notice !== 'string' || !Object.hasOwn(valid,fm.domain) || !valid[fm.domain].includes(fm.section)) return [];

      if(fm.private||String(fm.visibility).trim().toLowerCase()==='private')return [];
      const key=require('crypto').createHash('sha256').update(JSON.stringify([file.path,fm.domain,fm.section,fm.sutra_notice,fm.sutra_notice_revision])).digest('hex');
      return [{file,domain:fm.domain,section:fm.section,title:fm.sutra_notice,key}];
    });
    const hidden=new Set(Array.isArray(this.plugin.cfg.dismissedNotices)?this.plugin.cfg.dismissedNotices:[]);
    return this.noticeIndex.filter(n=>!hidden.has(n.key) && (!domain || domain===n.domain) && (!section || section===n.section));
  }
  async setDismissed(n,hide){
    const cfg=this.plugin.cfg,prior=cfg.dismissedNotices;
    const keys=new Set(Array.isArray(prior)?prior:[]);
    if(hide)keys.add(n.key);else keys.delete(n.key);
    cfg.dismissedNotices=[...keys];
    try{await this.plugin.saveSettings()}catch(e){cfg.dismissedNotices=prior;throw e}
    require('./workflow.cjs').remember(this.plugin,hide?'Dismissed':'Restored',n.key);
    await this.render();
  }
  countAt(el, domain, section) {
    const n=this.notices(domain,section).length;
    if(n) el.createSpan({cls:'su-count',text:String(n),attr:{'aria-label':`${n} notifications`}});
  }
  applyLayout(state){
    this.previousPanes=this.panes;
    this.panes=require('./layout.cjs').layout(state);
    this.fitAll();
  }
  layoutDialog(){
    const p=this.panes||{};
    this.sheet('Save pane layout',[
      ['name','Layout name','text','',true],['leftWidth','Navigation width · 180–480 px','number',p.leftWidth||228,true],
      ['rightWidth','Utility width · 180–480 px','number',p.rightWidth||286,true],
      ['leftClosed','Fold navigation on wide screens','checkbox',!!p.leftClosed],['rightClosed','Fold utilities on wide screens','checkbox',!!p.rightClosed]
    ],'Save and apply',async d=>{
      const state={...p,leftClosed:d.leftClosed,rightClosed:d.rightClosed,leftWidth:Number(d.leftWidth),rightWidth:Number(d.rightWidth)};
      if(![state.leftWidth,state.rightWidth].every(n=>Number.isInteger(n)&&n>=180&&n<=480))throw Error('Use whole pixels from 180 to 480.');
      const cfg=this.plugin.cfg,old=cfg.layouts;
      const next=require('./layout.cjs').saveLayout(old,d.name,state);
      if(!next)throw Error('Choose a unique name up to 40 characters. Maximum 12 layouts.');
      cfg.layouts=next;
      try{await this.plugin.saveSettings()}catch(e){cfg.layouts=old;throw e}
      this.applyLayout(state);
    },'Saves pane sizes and fold choices only. The current document stays open. Narrow windows limit pane widths.');
  }
  layoutMenu(e){
    const menu=new Menu();
    const add=(name,fn)=>menu.addItem(i=>i.setTitle(name).onClick(fn));
    add('Shape Sutra…',()=>require('./today.cjs').dialog(this.plugin));
    add('Save pane layout…',()=>this.layoutDialog());
    for(const preset of Array.isArray(this.plugin.cfg.layouts)?this.plugin.cfg.layouts:[]){
      if(typeof preset?.name==='string')add(preset.name,()=>this.applyLayout(preset.state));
    }
    if(this.previousPanes)add('Undo layout',()=>this.applyLayout(this.previousPanes));
    add('Restore responsive defaults',()=>this.applyLayout({}));
    menu.showAtMouseEvent(e);
  }
  rails(root) {
    this.panes ||= {};
    this.syncRails=[];
    for(const side of ['left','right']) {
      const ribbon = root.createDiv('su-ribbon su-'+side), label = side==='left'?'Navigation':'Utilities';
      const b=ribbon.createEl('button',{cls:'clickable-icon'});
      // A native split can be narrow even on a wide desktop. Keep full-width choices intact.
      const compact=()=>root.clientWidth>0 && root.clientWidth<(side==='right'?960:860);
      /* Devspace needs the width: its right pane starts hidden and is remembered separately. */
      const u=this.ui,dev=u.root==='work'&&u.section==='Development'&&!u.plan&&!u.note;
      const key=()=>(dev?'dev-':'')+side+(compact()?'CompactClosed':'Closed');
      const sync=()=>{
        const closed=this.panes[key()]??(compact()||dev&&side==='right');
        const prop=side==='left'?'--sl':'--sr',width=this.panes[side+'Width'];
        if(!closed&&width&&!compact())root.style.setProperty(prop,`min(${width}px, 27%)`);else root.style.removeProperty(prop);
        if(b.getAttribute('aria-expanded')===String(!closed))return;
        setIcon(b,'chevrons-'+((side==='left')!==closed?'left':'right'));
        b.title=`${closed?'Show':'Hide'} ${label.toLowerCase()}`;b.setAttribute('aria-label',b.title);
        root.classList.toggle('su-hide-'+side,closed);b.setAttribute('aria-expanded',String(!closed));
      };
      b.onclick=()=>{this.panes[key()]=b.getAttribute('aria-expanded')==='true';this.fitAll()};
      if(side==='left'){
        const layout=ribbon.createEl('button',{cls:'clickable-icon su-layout',attr:{title:'Pane layouts','aria-label':'Pane layouts','aria-haspopup':'menu'}});
        setIcon(layout,'panels-top-left');layout.onclick=e=>this.layoutMenu(e);
        for(const job of ['hear','say'])this.plugin.voice?.button(ribbon,job);
      }
      this.syncRails.push(sync);sync();
    }
  }

  routes(el) {
    const u=this.ui, names={dailies:['Today','Continuity','Inbox'],work:['Projects','Research','Development'],academics:['Study','Reference Library']}[u.root];
    if(!names||u.note||u.list||u.log||u.plan||u.courseOpen||u.archive)return;
    const bar=el.createDiv('atd-seg su-tabs');
    for(const name of names){const on=(u.section||names[0])===name;
      const b=bar.createEl('button',{text:name==='Development'?'Devspace':name,cls:on?'is-active':'',attr:{'aria-pressed':String(on),'data-section':name}});
      this.countAt(b,u.root,name); b.onclick=()=>this.goRoot(u.root,{section:name});}
  }
  action(parent,cls,icon,label,fn){
    const b=parent.createEl('button',{cls:'clickable-icon su-'+cls,attr:{title:label,'aria-label':label}});
    setIcon(b,icon);b.onclick=async()=>{try{await fn()}catch(e){new Notice(e.message)}};return b;
  }
  sheet(title,fields,submit,save,description=''){
    const m=new Modal(this.app);m.modalEl.addClass('su-dialog');m.titleEl.setText(title);
    const form=m.contentEl.createEl('form',{cls:'su-form'}),controls={};
    if(description)form.createDiv({cls:'su-hint',text:description});
    for(const [key,label,type='text',value='',required=false] of fields){
      const row=form.createEl('label');row.createSpan({text:label});
      const el=controls[key]=row.createEl(Array.isArray(type)?'select':type==='area'?'textarea':'input');el.name=key;
      if(Array.isArray(type))for(const opt of type){const [id,name]=Array.isArray(opt)?opt:[opt,opt];el.createEl('option',{text:name,value:id})}
      else if(type!=='area')el.type=type;
      if(type==='checkbox')el.checked=!!value;else el.value=value;
      el.required=required;
    }
    const error=form.createDiv({cls:'su-error',attr:{role:'alert'}});
    const footer=form.createDiv('su-buttons');footer.createEl('button',{attr:{type:'button'},text:'Cancel'}).onclick=()=>m.close();
    const ok=footer.createEl('button',{attr:{type:'submit'},text:submit,cls:'mod-cta'});
    const shut=m.close.bind(m),wait=on=>{ok.disabled=form.inert=on};m.close=()=>{if(!ok.disabled)shut()}; // nothing can be typed or closed until the save has answered
    form.onsubmit=async e=>{
      e.preventDefault();if(ok.disabled)return;wait(true);
      try{
        const data={};for(const [key,el] of Object.entries(controls)){
          data[key]=el.type==='checkbox'?el.checked:el.value.trim();
          if(el.required&&!data[key]){el.focus();throw Error('Complete the required fields.')}
        }
        await save(data);wait(false);m.close();
      }catch(err){wait(false);error.setText(err.message);if(!form.isConnected)new Notice(err.message,0)}
    };
    m.open();return {m,form,controls,footer};
  }
  pdfPath(f){
    const path=require('path'),fs=require('fs'),root=fs.realpathSync(this.app.vault.adapter.getBasePath());
    const file=path.resolve(root,f.path);
    if(!file.startsWith(root+path.sep)||fs.realpathSync(file)!==file)throw Error('Use a local PDF inside the vault.');
    return file;
  }
  currentPage(f){
    const field=this.pdfHost?.querySelector('.pdf-page-input'),n=field?.valueAsNumber;
    if(this.pdfFile!==f||!Number.isInteger(n)||n<1||!field.max||n>Number(field.max))throw Error('Wait for the PDF page to load.');
    return n;
  }
  annotatePaper(f,undo=false){
    const pdf=require('./pdf.cjs'),file=this.pdfPath(f),page=this.currentPage(f),base=pdf.revision(file);
    if(base!==this.openRevision)throw Error('The paper changed. Reopen it before annotating.');
    const draftKey=f.path+':'+page;
    const {controls}=this.sheet(undo?'Restore previous PDF revision':`Comment · page ${page}`,undo?[]:[['comment','PDF comment','area',this.pdfComments?.get(draftKey)||'',true]],undo?'Restore previous revision':'Save to PDF',async d=>{
      if(file!==this.pdfPath(f)||this.app.workspace.getLeavesOfType('pdf').some(l=>l.view.file===f))throw Error('Close other views of this PDF before saving.');
      if(undo)pdf.restore(file,base);else await pdf.annotate(file,base,page,d.comment);
      if(!undo)this.pdfComments?.delete(draftKey);
      if(this.pdfFile===f){this.releasePaper();this.paperResume={path:f.path,page};await this.render()}
      new Notice(undo?'Previous revision restored':'Comment saved to the PDF');
    },`${f.path} · ${base.slice(0,10)}. Close external editors. This changes the original; the previous revision stays in .sutra-revisions.`);
    if(!undo)controls.comment.oninput=()=>{(this.pdfComments??=new Map()).set(draftKey,controls.comment.value)};
  }
  async saveClaim(f,page,base,d){
    if(require('./pdf.cjs').revision(this.pdfPath(f))!==base)throw Error('PDF changed. Recheck the passage before saving.');
    const path=this.paperNotePath(f),note=this.S.file(path);
    if(note&&this.app.workspace.getLeavesOfType('markdown').some(l=>l.view.file===note))throw Error('Close the other editor first.');
    const link=this.app.fileManager.generateMarkdownLink(f,path,`#page=${page}`,`${f.basename}, p. ${page}`);
    const block=`\n### ${d.claim}\n${link} · revision ${base}\n\n> ${d.passage.replace(/\n/g,'\n> ')}\n\nInterpretation: ${d.inference}\n\nLimitations: ${d.limits}\n`;
    const file=await this.ensurePaper(f);
    await this.S.change(file,s=>{
      const binding=this.plugin.cfg.paperBindings.find(b=>b.pdf===f.path);
      if(!binding||binding.note!==file.path||this.S.file(file.path)!==file||!this.paperIdentity(s,binding.id))throw Error('Linked paper note changed. Reopen before saving.');
      if(require('./pdf.cjs').revision(this.pdfPath(f))!==base)throw Error('PDF changed. Recheck the passage before saving.');
      return require('./textsafe.cjs').appendBlock(s,block,{unlessIncludes:block.trim()});
    });
    new Notice('Claim saved in paper notes');
  }
  paperIdentity(text,id){
    const {getFrontMatterInfo,parseYaml}=require('obsidian');
    const info=getFrontMatterInfo(text);
    return !!id && info.exists && parseYaml(info.frontmatter)?.sutra_id===id;
  }
  async ensurePaper(paper){
    const path=this.paperNotePath(paper),link=this.app.fileManager.generateMarkdownLink(paper,path);
    const bindings=this.plugin.cfg.paperBindings,existing=bindings.find(b=>b.pdf===paper.path);
    if(existing){
      const note=this.S.file(existing.note);
      if(!(note instanceof TFile)||note.extension!=='md'||!this.paperIdentity(await this.app.vault.read(note),existing.id))throw Error('Linked paper note missing or identity changed. Check the note before editing.');
      return note;
    }
    if(this.S.file(path))throw Error('Paper note path occupied. Reopen the paper.');
    const id=crypto.randomUUID();
    const file=await this.S.ensure(path,()=>`---\nsutra_id: ${id}\ntitle: ${JSON.stringify(paper.basename)}\nauthors: []\nyear: \ndoi: \nedition: \nwork_id: \ncitekey: \nproject: \ndomain: \nquestion: \n---\n# ${paper.basename}\n\nSource: ${link}\n\n## Summary\n\n## Inference\n\n## Limitations\n\n## Cited claims and pages\n`);
    if(!this.paperIdentity(await this.app.vault.read(file),id))throw Error('Note path changed during creation. Reopen it.');
    bindings.push({pdf:paper.path,note:file.path,id});await this.plugin.saveSettings();return file;
  }
  captureClaim(f){
    const page=this.currentPage(f),base=this.openRevision;
    if(!base)throw Error('This PDF cannot be revision-checked.');
    const selection=this.pdfHost.ownerDocument.getSelection();
    const text=selection?.anchorNode&&this.pdfHost.contains(selection.anchorNode)?selection.toString():'';
    this.sheet(`Capture claim · p. ${page}`,[['claim','Claim','text','',true],['passage','Supporting passage','area',text,true],['inference','Your interpretation','area'],['limits','Limitations','area']], 'Save claim',d=>this.saveClaim(f,page,base,d),`${f.basename} · confirm page and quotation. Saves to this paper’s notes.`);
  }
  bibEntry(f){
    const fm=this.S.fm(this.paperNotePath(f)),key=String(fm.citekey||f.basename.replace(/[^A-Za-z0-9_-]/g,''));
    if(!/^[A-Za-z0-9_:-]+$/.test(key))throw Error('Use a simple, non-empty citekey in paper properties.');
    const fields={title:fm.title||f.basename,author:[].concat(fm.authors||[]).join(' and '),year:fm.year,doi:fm.doi,note:fm.edition,howpublished:fm.url};
    const escape=v=>String(v).replace(/\s+/g,' ').replace(/[\\{}%&#_$~^]/g,c=>({'\\':'\\textbackslash{}','~':'\\textasciitilde{}','^':'\\textasciicircum{}'}[c]||'\\'+c));
    return `@misc{${key},\n`+Object.entries(fields).filter(([,v])=>v).map(([k,v])=>`  ${k} = {${escape(v)}}`).join(',\n')+'\n}';
  }
  async reviewPapers(f){
    const files=this.readingFiles().filter(g=>g!==f),m=new Modal(this.app);m.modalEl.addClass('su-dialog','su-wide');m.titleEl.setText('Literature review');
    const bar=m.contentEl.createDiv('su-buttons'),pick=bar.createEl('select',{attr:{'aria-label':'Compare with'}});
    pick.createEl('option',{text:'Compare with…',value:''});for(const g of files)pick.createEl('option',{text:g.path,value:g.path});
    bar.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>m.close();
    const grid=m.contentEl.createDiv('su-compare'),preview=m.contentEl.createEl('pre'),status=m.contentEl.createDiv({attr:{role:'status'}});
    const save=bar.createEl('button',{text:'Export BibTeX',cls:'mod-cta'});let renderId=0;
    const draw=async()=>{
      const id=++renderId;grid.empty();preview.empty();status.empty();save.disabled=true;
      const papers=[f,...files.filter(g=>g.path===pick.value)];
      try{
        for(const g of papers){const note=this.S.file(this.paperNotePath(g)),fm=this.S.fm(note);
          const body=note?await this.app.vault.read(note):'No paper notes yet.';if(id!==renderId)return;
          const col=grid.createDiv();col.createEl('strong',{text:fm.title||g.basename});
          col.createDiv({cls:'su-hint',text:[fm.edition,fm.year,fm.project,fm.question].filter(Boolean).join(' · ')||g.path});
          const sections=body.replace(/^---\r?\n[\s\S]*?\n---\r?\n/,'').split(/^## /m);
          const entries=sections.slice(1).map(section=>{const [label,...rest]=section.split('\n');return [label.trim(),rest.join('\n').trim()]}).filter(([,v])=>v);
          if(!entries.length)col.createDiv({cls:'su-prose',text:note?'No authored sections yet.':'No paper notes yet.'});
          for(const [label,value] of entries.sort(([a],[b])=>Number(b.startsWith('Cited'))-Number(a.startsWith('Cited')))){
            const row=col.createDiv('su-prose');row.createEl('b',{text:label});
            row.appendText(value.replace(/^### /gm,'').replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g,'$1').replace(/revision ([a-f0-9]{10})[a-f0-9]{54}/g,'revision $1…'));
          }
          if(note)col.createEl('button',{text:'Open notes'}).onclick=()=>{m.close();this.ui.paper=g.path;this.showNote(note)};
        }
        const entries=papers.map(g=>this.bibEntry(g));
        if(new Set(entries.map(s=>s.split(',')[0].toLowerCase())).size!==entries.length)throw Error('Duplicate citation keys. Set distinct citekeys in paper properties.');
        const text=entries.join('\n\n')+'\n';preview.setText(text);save.disabled=false;
        status.setText('Review the fields above. Missing metadata is omitted, not inferred.');
        save.onclick=async()=>{save.disabled=true;try{
          const dir=this.S.P.work+'/Research';if(!this.S.file(dir))await this.app.vault.createFolder(dir);
          const dest=dir+'/References-'+moment().format('YYYYMMDD-HHmmss-SSS')+'.bib';
          await this.app.vault.create(dest,text);status.setText('Saved '+dest);
        }catch(e){status.setText(e.message);save.disabled=false}};
      }catch(e){status.setText(e.message)}
    };pick.onchange=draw;m.open();await draw();
  }
  paperNotePath(paper){
    const bindings=this.plugin.cfg.paperBindings,known=bindings.find(b=>b.pdf===paper.path);
    if(known)return known.note;
    const base=`${this.S.P.work}/Research/Papers/${paper.path.slice(0,-4)}`;
    let path=base+'.md',i=1;
    while(bindings.some(b=>b.note===path)||this.S.file(path))path=`${base} (${++i}).md`;
    return path;
  }
  paperSearch(paper){
    const note=this.S.file(this.paperNotePath(paper));
    const fm=note instanceof TFile?this.app.metadataCache.getFileCache(note)?.frontmatter:null;
    return [paper.path,...['title','authors','year','doi','edition','work_id','project','domain','question'].map(k=>fm?.[k])].join(' ').toLowerCase();
  }
  pageCitation(paper){
    const input=this.pdfHost?.querySelector('.pdf-page-input');
    const n=input?.valueAsNumber;
    if(this.pdfFile!==paper||!Number.isInteger(n)||n<1||n>Number(input.max)||!input.max)return null;
    return this.app.fileManager.generateMarkdownLink(paper,'',`#page=${n}`,`${paper.basename}, p. ${n}`);
  }
  async researchNote(paper) {
    if(this.openingResearchNote)return;
    this.openingResearchNote=true;
    try {
      const ws=this.app.workspace, dir=this.S.P.work+'/Research';
      const file=paper?await this.ensurePaper(paper):await this.S.ensure(`${dir}/Research notebook.md`,'# Research notebook\n\n## Questions\n\n## Literature review\n\n## Next steps\n');
      if(!(file instanceof TFile))throw Error('A folder occupies this note path.');
      if(ws.getLeavesOfType('markdown').some(l=>l.view.file===file)){
        new Notice('Close the other editor for this note before editing it here.');return;
      }
      if(this.ui.root==='work' && this.ui.section==='Research')await this.showNote(file);
    } catch(err){new Notice(`Could not open research note: ${err.message}`)}
    finally{this.openingResearchNote=false}
  }
  async importPapers(files){
    if(this.plugin.importingPapers)return;
    this.plugin.importingPapers=true;
    const vault=this.app.vault, dir=normalizePath(this.S.P.kb+'/Reading list');
    const results=[];let first;
    try {
      for(const item of files){
        try {
          if(!/^[^\\/:*?"<>|\x00-\x1f]+\.pdf$/i.test(item.name)||item.name!==item.name.trim())throw Error('Choose a PDF with a valid filename');
          const data=await item.arrayBuffer();
          if(new TextDecoder().decode(data.slice(0,5))!=='%PDF-')throw Error('Not a PDF');
          const hash=buf=>crypto.subtle.digest('SHA-256',buf).then(d=>new Uint8Array(d).join(','));
          let match=null, digest;
          for(const f of this.readingFiles())if(f.stat.size===data.byteLength){
            digest??=await hash(data);
            if(await hash(await vault.readBinary(f))===digest){match=f;break}
          }
          const dest=dir+'/'+item.name;
          if(!match){
            if(vault.getAbstractFileByPath(dest)||await vault.adapter.exists(dest))throw Error('Name already used. Rename this edition before adding it');
            if(!vault.getAbstractFileByPath(dir))await vault.createFolder(dir);
          }
          const file=match||await require('./toolshelf.cjs').createFresh(vault,dest,data);
          first??=file;results.push(`${match?'Already in vault':'Added'}: ${file.path}`);
        }catch(err){results.push(`${item.name}: ${err.message}`)}
      }
      if(first&&this.ui.root==='work'&&this.ui.section==='Research'&&!this.ui.note)this.go({paper:first.path});
      if(results.length)new Notice(results.join('\n'),8000);
      return results;
    }finally{this.plugin.importingPapers=false}
  }
  readingFiles(){return this.app.vault.getFiles().filter(f=>f.extension.toLowerCase()==='pdf').sort((a,b)=>a.path.localeCompare(b.path))}
  readingIntake(){
    this.sheet('Save a reading reference',[
      ['title','Title','text','',true],['id','DOI or HTTP(S) URL','text','',true],['project','Project or domain'],['question','Research question']
    ],'Save reference',async d=>{
      let url=d.id;if(/^10\.\d{4,9}\/\S+$/i.test(url))url='https://doi.org/'+url;
      let parsed;try{parsed=new URL(url)}catch{}
      if(!parsed||!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)throw Error('Enter a DOI or public HTTP(S) URL without credentials.');
      const dir=this.S.P.work+'/Research/Reading tray',existing=(this.S.file(dir)?.children||[]).find(f=>f instanceof TFile&&this.S.fm(f).url===parsed.href);
      const file=existing||await this.S.createNote(dir,d.title,`---\nsutra_kind: reference\nurl: ${JSON.stringify(parsed.href)}\nproject: ${JSON.stringify(d.project)}\nquestion: ${JSON.stringify(d.question)}\n---\n# ${d.title}\n\n<${parsed.href}>\n`);
      await this.showNote(file);
    },'Save the reference only. Add the PDF separately when you have it.');
  }
  researchRun(){
    this.sheet('Research run',[['name','Run name','text','',true],['question','Question','area','',true],['method','Method','area'],['inputs','Inputs and versions'],['outputs','Output links'],['interpretation','Interpretation and limitations','area'],['next','Next step']], 'Record run',async d=>{
      const file=await this.S.createNote(this.S.P.work+'/Research/Runs',this.S.today()+' '+d.name,`# ${d.name}\n\n## Question\n${d.question}\n\n## Method\n${d.method}\n\n## Inputs\n${d.inputs}\n\n## Outputs\n${d.outputs}\n\n## Interpretation and limitations\n${d.interpretation}\n\n## Next step\n${d.next}\n`);
      await this.showNote(file);
    });
  }
  readingTree(el){
    const tree=this.card(el,'Reading list','atd-grow su-tree');this.countAt(tree.firstChild,'work','Research');
    const files=this.readingFiles(), selected=files.find(f=>f.path===this.ui.paper)||files[0];
    const picker=tree.createEl('input',{type:'file',attr:{accept:'.pdf,application/pdf',multiple:'','aria-label':'Select local PDFs'}});picker.hidden=true;
    picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';this.importPapers(files)};
    const header=tree.firstChild;
    for(const [cls,label,icon,action] of [['su-add','Add papers','file-plus-2',()=>picker.click()],['su-book','Research notebook','notebook-pen',()=>this.researchNote()]]){
      const b=header.createEl('button',{cls:'clickable-icon '+cls,attr:{title:label,'aria-label':label}});
      setIcon(b,icon);b.onclick=action;
    }
    const search=tree.createEl('input',{type:'search',placeholder:'Title, author, DOI…',attr:{'aria-label':'Find a paper'}});
    const sort=tree.createDiv('su-sort'),by=sort.createEl('select',{cls:'su-group',attr:{'aria-label':'Group papers by'}});
    for(const [id,label] of [['folder','Folders'],['project','Project'],['domain','Domain'],['question','Question'],['work_id','Editions']])by.createEl('option',{value:id,text:label});
    by.value=this.paperGroup||'folder';by.onchange=()=>{this.paperGroup=by.value;this.render()};
    this.action(sort,'intake','link','Save DOI or URL',()=>this.readingIntake());
    this.action(sort,'run','flask-conical','Record research run',()=>this.researchRun());
    const list=tree.createDiv('su-scroll'),groups=new Map();
    for(const dir of ['Reading tray','Runs']){
      const notes=(this.S.file(this.S.P.work+'/Research/'+dir)?.children||[]).filter(n=>n.extension==='md');if(!notes.length)continue;
      const group=list.createEl('details');group.createEl('summary',{text:`${dir} · ${notes.length}`});groups.set(group,group);
      for(const note of notes){const b=group.createEl('button',{cls:'su-file',text:note.basename});b.dataset.search=[note.basename,...Object.values(this.S.fm(note))].join(' ').toLowerCase();b.onclick=()=>this.showNote(note)}
    }
    for(const f of files){
      const field=by.value,meta=this.S.fm(this.paperNotePath(f));
      const keys=field==='folder'?[f.parent?.path||'/']:[].concat(meta[field]||[]).map(String).filter(Boolean);
      for(const folder of new Set(keys.length?keys:['Unassigned'])){let group=groups.get(folder);
      if(!group){group=list.createEl('details');group.open=true;group.createEl('summary',{text:field==='folder'?(f.parent?.name || 'Vault'):folder,attr:{title:folder}});groups.set(folder,group)}
      const row=group.createEl('button',{cls:'su-file',attr:{title:f.path,'aria-current':String(f===selected)}});
      row.dataset.search=this.paperSearch(f);setIcon(row.createSpan(),'file-text');row.createSpan({text:f.basename});row.onclick=()=>this.go({paper:f.path,note:null,list:null,log:null});}}
    search.oninput=()=>{for(const g of groups.values()){for(const b of g.querySelectorAll('button'))b.hidden=!b.dataset.search.includes(search.value.trim().toLowerCase());g.hidden=!g.querySelector('button:not([hidden])')}};
    if(!files.length)list.createDiv({text:'Add a PDF to this vault to start reading.'});
    search.value=this.readingQuery||'';const filter=search.oninput;search.oninput=()=>{this.readingQuery=search.value;filter()};search.oninput();
  }
  releasePaper(){if(this.pdfEmbed){
    try{(this.paperPages??=new WeakMap()).set(this.pdfFile,{page:this.currentPage(this.pdfFile),revision:this.openRevision})}catch{}
    this.removeChild(this.pdfEmbed);this.pdfEmbed=null;this.pdfHost=null}}
  paperView(body){
    const files=this.readingFiles(),f=files.find(f=>f.path===this.ui.paper)||files[0];
    const card=this.card(body,f?.basename||'Reading list','atd-grow su-paper'),head=card.firstChild;
    if(!f){this.releasePaper();card.createDiv({text:'No PDF available.'});return}
    const note=head.createEl('button',{cls:'clickable-icon su-note',attr:{title:'Open paper notes','aria-label':'Open paper notes'}});setIcon(note,'file-pen-line');note.onclick=()=>this.researchNote(f);
    const cite=head.createEl('button',{cls:'clickable-icon su-cite',attr:{title:'Copy current page citation','aria-label':'Copy current page citation'}});
    setIcon(cite,'quote');cite.onclick=async()=>{
      const link=this.pageCitation(f);
      if(!link){new Notice('Wait for the PDF page to load.');return}
      try{await navigator.clipboard.writeText(link);new Notice('Page citation copied')}catch{new Notice('Clipboard unavailable. Focus the reader and retry.')}
    };
    this.plugin.voice?.button(head,'say');
    this.action(head,'annotate','message-square-plus','Comment directly on PDF',()=>this.annotatePaper(f));
    this.action(head,'claim','text-quote','Capture a cited claim',()=>this.captureClaim(f));
    this.action(head,'review','columns-2','Compare papers and export BibTeX',()=>this.reviewPapers(f));
    this.action(head,'study','graduation-cap','Send this page to Study',()=>this.sendToStudy(f));
    this.action(head,'restore','history','Recover previous PDF revision',()=>this.annotatePaper(f,true));
    for (const [where,label,icon] of [['tab','Open in new tab','file-plus'],['window','Open in new window','external-link']]) {
      const b=head.createEl('button',{cls:'clickable-icon',attr:{title:label,'aria-label':label}});setIcon(b,icon);
      b.onclick=async()=>{try{await this.app.workspace.getLeaf(where).openFile(f)}catch{new Notice('Could not open this PDF. Try a new tab.')}};
    }
    if(this.pdfEmbed && this.pdfFile===f){card.append(this.pdfHost);return}
    this.releasePaper();const host=card.createDiv('su-pdf');this.pdfFile=f;this.pdfHost=host;
    try{this.openRevision=require('./pdf.cjs').revision(this.pdfPath(f))}catch{this.openRevision=null}
    const fallback=()=>{if(this.pdfHost===host)host.setText('Inline PDF unavailable. Use Open in new tab.')};
    const prior=this.paperPages?.get(f);
    const resume=this.paperResume?.path===f.path?this.paperResume:prior?.revision===this.openRevision?prior:null;
    try {
      const e=this.app.embedRegistry.embedByExtension.pdf({app:this.app,containerEl:host,state:{}},f,resume?`#page=${resume.page}`:'');
      this.pdfEmbed=e;this.addChild(e);
      Promise.resolve(e.loadFile(f)).then(()=>{if(this.pdfHost===host && resume===this.paperResume)this.paperResume=null}).catch(fallback);
    }catch{fallback()}
  }
  referenceAtlas(card){
    const cache=this.app.metadataCache,{atlas,describe,matches}=require('./atlas.cjs');
    const records=[];
    for(const file of this.app.vault.getMarkdownFiles()){
      const path=file.path,pi=path.startsWith('Pi Wiki/');
      if(!pi&&!path.startsWith('70 Knowledge/')&&!path.startsWith(this.S.P.resources+'/'))continue;
      const meta=cache.getFileCache(file),r=meta&&describe(file,meta.frontmatter,pi);if(r)records.push(r);
    }
    const rows=atlas(records,cache.resolvedLinks),byPath=new Map(rows.map(x=>[x.path,x]));
    const tools=card.createDiv('su-ref-tools'),input=tools.createEl('input',{cls:'su-find-ref',attr:{type:'search',placeholder:'Find title, topic, description or link','aria-label':'Search reference index'}});
    const filters=[['domain','domains'],['category','category'],['type','type'],['source','source']].map(([label,key])=>{
      const select=tools.createEl('select',{attr:{'aria-label':label}});select.createEl('option',{value:'',text:'All · '+label});
      for(const value of [...new Set(rows.flatMap(x=>x[key]))].sort((a,b)=>a.localeCompare(b)))select.createEl('option',{value,text:value});
      return [key,select];
    });
    const shelves=card.createDiv(),status=card.createDiv({cls:'atd-sub',attr:{role:'status'}}),list=card.createDiv('su-ref-results');
    const modes=tools.createEl('select',{attr:{'aria-label':'Reference layout'}});
    for(const name of ['Shelves','Atlas'])modes.createEl('option',{text:name,value:name});
    const open=(parent,r,cls='su-file')=>{parent.createEl('button',{cls,text:r.title,attr:{title:r.path}}).onclick=()=>this.showNote(r.file)};
    /* one shelf per category; a shelf is filled when it is opened, so a large library stays quick */
    const shelf=(name,refs,note)=>{
      const group=shelves.createEl('details');group.createEl('summary',{text:`${name} · ${refs.length}`});if(note)group.createDiv({cls:'atd-sub',text:note});
      const fill=()=>{if(group.open&&!group.querySelector('.su-file'))for(const r of refs)open(group,r)};group.ontoggle=fill;group.open=refs.length<=20;fill();
    };
    const pi=rows.filter(r=>r.path.startsWith('Pi Wiki/')),mine=rows.filter(r=>r.path.startsWith(this.S.P.resources+'/'));
    if(pi.length)shelf('Pi 5 · Reference Hub',pi,'Offline index · no server connection');
    if(!mine.length)shelves.createDiv({text:`No references in ${this.S.P.resources} yet.`});
    for(const name of [...new Set(mine.map(r=>r.category))].sort((a,b)=>a.localeCompare(b)))shelf(name==='Unclassified'?'Local references':name,mine.filter(r=>r.category===name));
    const draw=()=>{
      const q=input.value.trim(),found=rows.filter(r=>filters.every(([k,s])=>!s.value||[].concat(r[k]).includes(s.value))&&matches(r,q));
      shelves.hidden=!!q||modes.value==='Atlas'||filters.some(([,s])=>s.value);list.hidden=status.hidden=!shelves.hidden;
      if(!shelves.hidden){list.empty();return}
      status.setText(`${found.length} reference${found.length===1?'':'s'} · Newest first · Works offline`);list.empty();let cursor=0;
      const more=()=>{
        const batch=found.slice(cursor,cursor+50);cursor+=batch.length;
        for(const r of batch){
          const details=list.createEl('details',{cls:'su-ref-row'}),summary=details.createEl('summary');
          summary.createEl('strong',{text:r.title});summary.createDiv({cls:'atd-sub',text:`${r.date||'Undated'} · ${r.dateKind} · ${r.domains.join(', ')} · ${r.type} · ${r.source}`});
          if(r.about)details.createEl('p',{text:r.about});
          const map=details.createDiv('su-neighborhood');open(map,r);
          for(const path of r.neighbors)open(map,byPath.get(path),'su-file su-neighbor');
          if(r.url)details.createEl('button',{cls:'su-ref-link',text:'Open source',attr:{title:r.url}}).onclick=()=>window.open(r.url);
          details.createDiv({cls:'atd-sub',text:r.path});
          for(const path of r.duplicates){const row=details.createDiv();row.createSpan({text:'Possible match · '});open(row,byPath.get(path))}
        }
        if(cursor<found.length){const next=list.createEl('button',{text:'More references'});next.onclick=()=>{next.remove();more()}}
      };more();
    };
    input.oninput=modes.onchange=draw;for(const [,select] of filters)select.onchange=draw;draw();
  }
  sectionView(body,D){
    const u=this.ui, library=u.root==='academics', title=u.section;
    if(!library){const card=body.createDiv('atd-card atd-grow su-code-card');require('./workbench.cjs').mount(this,card,D);return}
    const card=this.card(body,title,'atd-grow su-scroll');this.countAt(card.firstChild,u.root,title);
    card.createDiv('su-buttons').createEl('button',{cls:'su-open-guide',text:'Sutra guide and tool references'}).onclick=()=>require('./guide.cjs').open(this.plugin);
    require('./toolshelf.cjs').ribbon(this.app,card,true);
    this.referenceAtlas(card);
  }
  updateList(c){
    const entries=this.notices();if(!entries.length)c.createDiv({text:'No new notifications.'});
    for(const n of entries){const row=c.createDiv('su-event');const target=n.domain==='dailies'?'Routine':n.domain==='work'?'Work':'Academics';
      row.createEl('button',{cls:'su-file',text:`${target} / ${n.section} · ${n.title}`}).onclick=()=>{if(n.domain==='dailies')this.showNote(n.file);else this.goRoot(n.domain,{section:n.section})};
      this.action(row,'dismiss','check','Dismiss '+n.title,()=>this.setDismissed(n,true));}
    const hidden=this.noticeIndex.filter(n=>!entries.includes(n));
    if(hidden.length){
      const list=c.createEl('details');list.createEl('summary',{text:`Dismissed · ${hidden.length}`});
      for(const n of hidden){const row=list.createDiv('su-event');row.createSpan({text:n.title});this.action(row,'restore','undo-2','Restore '+n.title,()=>this.setDismissed(n,false))}
    }
  }

  renderCenter(el, D) {
    const u = this.ui, S = this.S, hd = el.createDiv("atd-head"), plan = u.plan && D.byPath[u.plan];
    const crumbs = hd.createDiv("atd-crumbs"), root = ROOTS.find((r) => r[0] === u.root) || ROOTS[0], surf = this.noteSurface();
    const deep = (u.note && !surf) || u.list || u.log || u.detail || plan || u.topic || u.archive || u.courseOpen || u.maxTool;
    if (deep) this.ico(crumbs, "arrow-left", "Back", () => this.back(), "atd-back");
    crumbs.createSpan({ cls: "atd-crumb atd-link", text: root[1] }).onclick = () => this.goRoot(root[0]);
    const add = (t) => { crumbs.createSpan({ cls: "atd-sub", text: "›" }); crumbs.createSpan({ cls: "atd-crumb", text: t }); };
    const seg = (tabs, cur, fn, tone) => { const g = crumbs.createDiv({ cls: "atd-seg" + (tone ? " atd-jseg" : ""), attr: { role: "tablist" } }); tabs.forEach(([id, l]) => {
      const b = g.createEl("button", { cls: cur === id ? "is-active" : "", attr: { role: "tab", "aria-selected": String(cur === id) } });
      if (tone?.[id]) { b.style.setProperty("--jh", tone[id][0]); setIcon(b.createSpan("atd-jico"), tone[id][1]); } b.createSpan({ text: l }); b.onclick = () => fn(id); }); };
    if (u.root === "journal" && !u.list && !u.log) seg(JTABS.map(([id, l]) => [id, id === "navy" ? S.navyName() : l]), u.jTab || "navy", (id) => this.goJournal(id), JTONE);
    if (u.archive && !plan) add("Archive");
    if (plan) add(`${planSym(plan) || ""} ${plan.title}`.trim());
    if (u.root === "academics" && u.courseOpen) add(u.courseOpen);
    if (u.topic && u.root === "academics") add(u.topic.split("/").pop().replace(/\.md$/, ""));
    if (u.sub && u.root === "academics") add(u.sub.split("/").pop().replace(/\.md$/, ""));
    if (u.detail === "periodic") add("Periodic routine");
    if (u.list) add(u.list.kind === "day" ? moment(u.list.day).format("ddd D MMM") : LIST_LABEL[u.list.kind] || "Tasks");
    if (u.log) add(`Log · ${moment(u.log).format("ddd D MMM")}`);
    if (u.note && !surf) add(u.note.split("/").pop().replace(/\.md$/, "")); /* Journal: the left nav already marks the open note */
    hd.createDiv("atd-spacer");
    if (u.note) for (const job of ["hear", "say"]) this.plugin.voice?.button(hd, job);
    const body = el.createDiv("atd-cbody");
    this.fabRender(el);
    this.routes(hd);
    const reading=u.root==='work' && u.section==='Research' && !u.note && !u.list && !u.log && !plan;
    if(reading)return this.paperView(body);
    this.releasePaper();
    if (u.note && u.root !== "journal" && !surf && this.renderNote(body)) return;
    if (u.list) return this.vList(body, D);
    if (u.log) return this.vLog(body, D);
    if (u.root === "goals" && this.plugin.cfg.goals) return plan ? this.vPlan(body, D, plan) : this.vPlans(body, D, "goal");
    if (u.root === "journal") return this.vJournal(body, D, hd);
    if(!plan && ((u.root==='work' && u.section==='Development') || (u.root==='academics' && u.section==='Reference Library')))return this.sectionView(body,D);
    if (u.root === "academics") return this.vStudy(body, D);
    if (u.root === "work") return plan ? this.vPlan(body, D, plan) : this.vPlans(body, D, "project");
    if (u.detail === "periodic") return this.vPeriodic(body, D);
    if(u.root==='dailies'&&u.section==='Inbox')return this.intake(body,D);
    if(u.root==='dailies'&&u.section==='Continuity')return this.continuity(body,D);
    this.vDailies(body, D);
  }

  /* DAILIES: one list composed from what exists today: periodic Dailies (habits + chores), goal tasks, unique daily tasks */
  intake(body,D){
    const {lane,revision}=require('./triage.cjs'),S=this.S,root=body.createDiv('su-continuity');
    const selector=root.createEl('select',{attr:{'aria-label':'Inbox source'}}),list=root.createDiv();
    for(const name of ['All','Tasks','Notes','Proposals'])selector.createEl('option',{text:name,value:name});
    const draw=()=>{
      list.empty();
      for(const file of this.app.vault.getMarkdownFiles()){
        const meta=this.app.metadataCache.getFileCache(file);if(!meta)continue;
        const kind=lane(file.path,meta.frontmatter||{},S.P.inbox,S.P.inboxNotes);
        if(!kind||selector.value!=='All'&&selector.value!==kind)continue;
        if(kind==='Tasks'){
          for(const t of D.tasks.filter(t=>t.file===file&&!t.checked))this.taskRow(list,t);
          continue;
        }
        const row=list.createDiv('su-intake-row su-resume-row');row.createSpan({cls:'atd-sub',text:kind});
        const button=row.createEl('button',{text:file.basename,attr:{title:file.path}});
        if(kind==='Notes'){button.onclick=()=>this.showNote(file);continue}
        const label=row.createSpan({text:'Pending'}),reviews=this.plugin.cfg.proposalReviews||{};
        const prior=reviews[revision(file.path,'')];
        if(prior)this.app.vault.cachedRead(file).then(text=>{if(prior.hash===revision(file.path,text))label.setText(prior.status)}).catch(()=>label.setText('Unavailable'));
        button.onclick=()=>this.reviewProposal(file).catch(e=>new Notice(e.message));
      }
      if(!list.childElementCount)list.createDiv({cls:'atd-empty',text:'Nothing in this inbox.'});
    };selector.onchange=draw;draw();
  }
  async reviewProposal(file){
    const {revision}=require('./triage.cjs'),path=file.path,text=await this.app.vault.read(file),hash=revision(path,text);
    const modal=new Modal(this.app);modal.modalEl.addClass('su-dialog','su-intake-dialog');modal.titleEl.setText(file.basename);
    const root=modal.contentEl;root.createDiv({cls:'su-hint',text:'Review only. Decisions never execute instructions or change the source.'});
    const preview=root.createEl('pre',{text});preview.style.whiteSpace='pre-wrap';preview.style.maxHeight='45vh';preview.style.overflow='auto';
    const error=root.createDiv({attr:{role:'alert'}}),bar=root.createDiv('su-buttons');let busy=false;
    const key=revision(path,''),opened=this.plugin.cfg.proposalReviews[key];
    const choices=[['accept','Accepted'],['defer','Deferred'],['decline','Declined']];
    if(opened?.hash===hash)choices.push(['undo','Pending']);
    for(const [id,status] of choices){
      bar.createEl('button',{cls:'su-'+id,text:id[0].toUpperCase()+id.slice(1)}).onclick=async()=>{
        if(busy)return;busy=true;
        try{
          if(file.path!==path||await this.app.vault.read(file)!==text)throw Error('Proposal changed since opening. Reopen to review.');
          const cfg=this.plugin.cfg,old=cfg.proposalReviews;
          if(old[key]!==opened)throw Error('Decision changed. Reopen to review.');
          cfg.proposalReviews={...old};
          if(id==='undo')delete cfg.proposalReviews[key];else cfg.proposalReviews[key]={hash,status,at:new Date().toISOString()};
          try{await this.plugin.saveSettings()}catch(e){cfg.proposalReviews=old;throw e}
          modal.close();await this.render();
        }catch(e){error.setText(e.message)}finally{busy=false}
      };
    }
    bar.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>modal.close();modal.open();
  }
  monthlyReview(D){
    const S=this.S,today=S.today(),modal=new Modal(this.app);modal.modalEl.addClass('su-dialog','su-monthly');modal.titleEl.setText('Monthly review');
    const root=modal.contentEl,month=root.createEl('input',{attr:{type:'month',max:today.slice(0,7),'aria-label':'Review month'}});
    month.value=moment(today,DAY).subtract(1,'month').format('YYYY-MM');
    const preview=root.createDiv(),bar=root.createDiv('su-buttons'),status=root.createDiv({attr:{role:'status'}});
    const save=bar.createEl('button',{cls:'su-export',text:'Save Markdown snapshot'});
    bar.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>modal.close();
    let report;
    month.onchange=()=>{
      preview.empty();status.empty();save.disabled=true;
      try{
        if(!month.value||month.value>today.slice(0,7))throw Error('Choose a current or past month.');
        const allowed=f=>{const meta=this.app.metadataCache.getFileCache(f);return meta&&!meta.frontmatter?.private&&String(meta.frontmatter?.visibility).trim().toLowerCase()!=='private'};
        const days=new Map();
        for(const [day,d] of Object.entries(D.days))if(day.startsWith(month.value+'-')&&allowed(d.file))days.set(day,{day,reviews:d.reviews?.length||0,tasks:0,focusMinutes:0});
        for(const f of D.focus)if(days.has(f.day))days.get(f.day).focusMinutes+=f.min;
        for(const t of D.tasks)if(t.checked&&days.has(t.done)&&t.file&&allowed(t.file))days.get(t.done).tasks++;
        const r=require('./recap.cjs').recap(month.value,today,[...days.values()]);
        const lines=[`Coverage: ${r.covered} of ${r.elapsed} elapsed days with a visible daily note`, `Ungraded gaps: ${r.missing} days without a visible note`, `Days reviewed: ${r.reviewed}`,`Dated completions on covered days: ${r.completed}`,`Recorded focus: ${r.minutes} min`];
        const label=`${month.value} · ${r.provisional?'Provisional':'Closed period'}`;
        preview.createEl('h3',{text:label});for(const line of lines)preview.createEl('p',{text:line});
        report=`# ${label}\n\n${lines.map(line=>'- '+line).join('\n')}\n\nCounts only. Missing evidence is not a failing grade.\n`;
        save.disabled=false;
      }catch(e){status.setText(e.message)}
    };
    save.onclick=async()=>{
      if(save.disabled)return;save.disabled=month.disabled=true;
      try{const f=await S.createNote(S.P.reflect,month.value+' Review',report);status.setText('Saved '+f.path)}catch(e){status.setText(e.message)}finally{save.disabled=month.disabled=false}
    };
    month.onchange();modal.open();
  }
  continuity(body,D){
    const S=this.S,today=S.today(),items=this.dailyItems(D),root=body.createDiv('su-continuity');
    const bar=root.createDiv('su-buttons');
    bar.createEl('button',{cls:'su-day-review mod-cta',text:'Review day'}).onclick=()=>this.sheet('Day review',[
      ['result','What changed?','area','',true],['resume','Where to resume','area','',true]
    ],'Append to Journal',async ({result,resume})=>{
      if(today!==S.today())throw Error('Day changed. Reopen the review.');
      const line=s=>s.replace(/[\r\n]+/g,' ');
      await S.addLine(await S.todayFile(),'Day review',`- **Review** · ${moment().format('HH:mm')} · ${line(result)} → ${line(resume)}`);
      S.dirty=true;await this.render();
    },'Append to today’s note. No tasks are moved or created.');
    bar.createEl('button',{cls:'su-plan-week',text:'Plan week'}).onclick=()=>require('./planning.cjs').planner(this);
    bar.createEl('button',{cls:'su-period-review',text:'Review period'}).onclick=()=>require('./planning.cjs').review(this);
    bar.createEl('button',{cls:'su-recap',text:'Monthly review'}).onclick=()=>this.monthlyReview(D);
    bar.createEl('button',{text:'Open daily note'}).onclick=()=>this.goJournal('daily',S.periodPath('daily'));
    root.createEl('h3',{text:'Pick up where you left off'});
    const dates=Object.keys(D.days).filter(d=>d<=today&&D.days[d].reviews?.length).sort().reverse();
    if(!dates.length)root.createDiv({cls:'su-hint',text:'Your last day review will appear here.'});
    for(const d of dates.slice(0,3)){
      const day=D.days[d],row=root.createDiv('su-resume-row');
      row.createEl('button',{text:d}).onclick=()=>this.goJournal('daily',day.file.path);
      row.createDiv({text:day.reviews.at(-1)});
    }
    root.createEl('h3',{text:'Projects'});
    const projects=D.plans.filter(p=>p.kind==='project'&&!p.archived&&p.engineering?.length);
    if(!projects.length)root.createDiv({cls:'su-hint',text:'Record a next action or blocker in Work → Projects → Engineering log.'});
    for(const p of projects){
      const row=root.createDiv('su-resume-row'),block=p.engineering.find(([k])=>k==='Blocked'||k==='Resolved');
      row.createEl('button',{cls:'su-continue-project',text:p.title}).onclick=()=>this.goRoot('work',{plan:p.file.path});
      if(block?.[0]==='Blocked')row.createDiv({text:'Blocked · '+block[2]});
      row.createDiv({text:p.engineering.find(([k])=>k==='Next action')?.[2]||p.milestones.find(m=>!m.checked)?.text||'No next action'});
    }
    const open=items.filter(x=>!x.done&&x.kind==='task');
    root.createEl('h3',{text:`Today · ${open.length} open tasks`});
    for(const {t} of open)this.taskRow(root,t);
  }
  dailyItems(D) {
    const S = this.S, today = S.today(), A = S.cfg.choreAreas;
    const periodic = D.habits.filter((h) => S.periodicDue(h)).map((h) => ({ kind: A.includes(h.area) ? "chore" : "habit", h, done: S.isHabitDone(h) }));
    const tasks = D.tasks.filter((t) => {
      const d = actionDay(t);
      if (t.plan) return t.day === today;
      if (t.checked) return t.done === today;
      return d && d <= today;
    }).map((t) => ({ kind: "task", t, done: t.checked }));
    return [...periodic, ...tasks];
  }
  todayHelp() { return { tkey, actionDay, sortOf, sortRank, fmtMin }; }
  vDailies(body, D) { require("./today.cjs").draw(this, body, D); }
  /* ---------- tracker: one data pass, shown as header line (C) + strip (A) on Routine, full view on expand ---------- */
  async refreshExpenses() {
    const D = await this.S.load(), ms = this.mSnap();
    if (this.ui.list?.kind === "tracker" && this.ui.list.tab === "expenses") {
      const body = this.contentEl.querySelector(".atd-cbody"); if (body) { const scroll = body.scrollTop; body.empty(); this.vTracker(body, D); this.iconify(body); body.scrollTop = scroll; }
    } else {
      const strip = this.contentEl.querySelector(".atd-tstrip");
      if (strip) require("./today.cjs").refresh(this, D);
    }
    this.mInd(this.contentEl); this.mPlay(ms);
  }
  money(cents) { return this.plugin.cfg.expenses.currency + (cents / 100).toLocaleString(undefined, { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }); }
  expensesView(body, D, expanded = false) {
    const L = this.ui.list || {}, month = expanded && L.month || moment().format("YYYY-MM"), E = expenseSummary(D.expenses, month), cfg = this.plugin.cfg.expenses;
    const nav = body.createDiv("atd-exp-nav"), heading = nav.createEl("strong", { text: moment(month, "YYYY-MM").format("MMMM YYYY") });
    if (expanded) [ [-1, "chevron-left", "Previous month"], [1, "chevron-right", "Next month"] ].forEach(([n, ic, label]) => this.ico(nav, ic, label, () => this.go({ list: { ...L, month: moment(month, "YYYY-MM").add(n, "month").format("YYYY-MM") } })));
    if (!expanded) this.ico(nav, "maximize-2", "Expand expenses", () => this.go({ list: { kind: "tracker", tab: "expenses", month } }));
    this.ico(nav, "plus", "Add expense", () => new ExpenseModal(this.plugin).open());
    const days=Object.entries(D.days).filter(([date])=>date.startsWith(month+'-')).map(([,day])=>day);
    const entries=days.flatMap(day=>day.adjustments||[]);
    if(month===moment().format('YYYY-MM'))this.action(nav,'adjust','wallet','Record allowance, refund, transfer or commitment',()=>this.sheet('Budget entry',[
      ['kind','Entry',['Allowance','Refund','Transfer','Commitment'],'Allowance',true],['amount','Amount','text','',true],['reference','Source, original receipt or project link','text','',true]
    ],'Record',async ({kind,amount,reference})=>{
      if(month!==moment().format('YYYY-MM'))throw Error('Reopen the current month.');
      const cents=expenseCents(amount);
      await this.S.addLine(await this.S.todayFile(),'Budget entries',`- ${kind} · ${expenseAmount(cents)} · ${reference}`);
      this.S.dirty=true;await this.render();
    },'Allowance adds to the monthly plan. Refunds reduce net spending. Commitments and transfers are informational.'));
    const top=body.createDiv('atd-exp-total su-money');
    let totals;
    try{
      if(days.some(day=>day.invalidBudget))throw Error('Check malformed Budget entries in the daily notes.');
      totals=require('./budget.cjs').budget(cfg.budget==null?null:expenseCents(cfg.budget,true),E.cents,entries);
    }catch(e){top.createSpan({text:e.message});return}
    const {allowance:budget,net,remaining}=totals;
    top.dataset.net=String(net);top.dataset.count=String(entries.length);
    top.createEl('b',{text:this.money(net)});
    if (budget != null) {
      top.createSpan({cls:'atd-sub',text:`${this.money(Math.abs(remaining))} ${remaining>=0?'left':'over budget'} of ${this.money(budget)}`});
      if(budget>0)body.createEl('progress',{cls:'atd-exp-budget',attr:{max:String(budget),value:String(Math.max(0,Math.min(net,budget))),'aria-label':'Monthly expense budget used'}});
    } else top.createSpan({ cls: "atd-sub", text: "No monthly budget set" });
    if(entries.length&&expanded){
      const detail=body.createEl('details');detail.createEl('summary',{text:`Gross ${this.money(E.cents)} · Refunds ${this.money(totals.refunds)} · Transfers ${this.money(totals.transfers)} · Commitments ${this.money(totals.committed)}`});
      for(const x of entries)detail.createDiv({text:`${x.day} · ${x.kind} · ${this.money(x.cents)} · ${x.reference}`});
    }
    const cats = body.createDiv("atd-exp-cats");
    E.categories.forEach(([name, amount]) => { const r = cats.createDiv("atd-exp-row"); r.createSpan({ text: name }); r.createSpan({ text: this.money(amount) }); r.createSpan({ cls: "atd-sub", text: `${Math.round(amount / E.cents * 100)}%` }); });
    const rows = expanded ? E.rows : E.rows.slice(0, 5), list = body.createDiv("atd-exp-list"); let day = null;
    rows.forEach((x) => { if (expanded && day !== x.day) { day = x.day; list.createEl("h3", { text: moment(day).format("ddd D MMM") }); }
      const r = list.createDiv("atd-exp-row"), label = r.createEl("button", { cls: "atd-link atd-exp-note", text: `${expanded ? x.at : moment(x.day).format("D MMM")} · ${x.category}${x.note ? " · " + x.note : ""}`, attr: { title: "Open record in daily note" } });
      label.onclick = () => this.app.workspace.openLinkText(x.file.path, "", false, { eState: { line: x.line } });
      r.createSpan({ text: this.money(x.cents) }); if (x.pay) r.createSpan({ cls: "atd-sub", text: x.pay }); });
    if (!E.rows.length) list.createDiv({ cls: "atd-empty", text: "No expenses this month. Add one: 250 food lunch." });
    if (!expanded && E.rows.length > 5) { const b = list.createEl("button", { cls: "atd-link", text: `All ${E.rows.length} entries` }); b.onclick = () => this.go({ list: { kind: "tracker", tab: "expenses", month } }); }
    body.dataset.totalCents = String(E.cents); if (budget != null) body.dataset.leftCents = String(remaining);
  }
  habitDays(h, n, end = moment()) { const S = this.S, today = S.today(); return Array.from({ length: n }, (_, i) => { const d = moment(end).subtract(n - 1 - i, "day"); return { d, done: S.isHabitDone(h, d), today: d.format(DAY) === today }; }); }
  streak(h) { const S = this.S; let n = 0, d = moment(); if (!S.isHabitDone(h, d)) d.subtract(1, "day"); while (n < 400 && S.isHabitDone(h, d)) { n++; d.subtract(1, "day"); } return n; }
  metricsView(body, D) {
    const days = Array.from({ length: 14 }, (_, i) => moment().subtract(13 - i, "day").format(DAY)), wk = moment().startOf("isoWeek").format(DAY), today = moment().format(DAY);
    const M = D.metrics.filter((x) => x.day >= days[0]), W = D.metrics.filter((x) => x.day >= wk);
    body.createDiv({ cls: "atd-sub", text: "Private: these lines stay in your daily notes. Nothing is copied to Activity, graphs or exports." });
    const grid = body.createDiv("atd-tgrid atd-mgrid");
    const sl = this.card(grid, "Sleep · 14 days", "atd-tg-wide"), sleep = days.map((d) => M.filter((x) => x.kind === "sleep" && x.day === d).pop() || null), got = sleep.filter(Boolean);
    if (got.length) {
      sl.createDiv({ cls: "atd-sub", text: `average ${(got.reduce((a, x) => a + x.h, 0) / got.length).toFixed(1)} h · ${got.length} ${got.length === 1 ? "night" : "nights"} logged` });
      const bars = sl.createDiv("atd-msleep");
      sleep.forEach((x, i) => { const b = bars.createDiv({ cls: "atd-msbar" + (days[i] === today ? " is-t" : ""), attr: { title: `${moment(days[i]).format("ddd D MMM")}: ${x ? `${x.h} h${x.q ? ` · quality ${x.q}/5` : ""}` : "no entry"}` } }); b.createDiv().style.height = x ? `${Math.min(100, (x.h / 10) * 100)}%` : "0"; });
    } else sl.createDiv({ cls: "atd-empty", text: "No sleep lines yet. Ctrl+Alt+T → sleep 7.5 4" });
    const wc = this.card(grid, `This week · from ${moment(wk).format("ddd D")}`);
    [["workout", "Workouts"], ["cook", "Cooking"], ["clean", "Cleaning"], ["laundry", "Laundry"], ["organize", "Organizing"]].forEach(([k, l]) => {
      const xs = W.filter((x) => x.kind === k), min = xs.reduce((a, x) => a + (x.min || 0), 0), r = wc.createDiv("atd-exp-row");
      r.createSpan({ text: l }); r.createSpan({ text: xs.length ? `${xs.length}×${min ? ` · ${fmtMin(min)}` : ""}` : "—" }); });
    const meds = [...new Set(M.filter((x) => x.kind === "med").map((x) => x.label))].sort(), mc = this.card(grid, "Meds · 14 days");
    if (!meds.length) mc.createDiv({ cls: "atd-empty", text: "No med lines. med <name> records a dose taken." });
    meds.forEach((name) => { const r = mc.createDiv("atd-mrow"); r.createSpan({ text: name }); const dots = r.createSpan({ cls: "atd-dots", attr: { "aria-label": `${name}: taken on ${days.filter((d) => M.some((x) => x.kind === "med" && x.label === name && x.day === d)).length} of 14 days` } });
      days.forEach((d) => dots.createEl("i", { cls: (M.some((x) => x.kind === "med" && x.label === name && x.day === d) ? "is-x" : "") + (d === today ? " is-t" : ""), attr: { title: moment(d).format("ddd D MMM") } })); });
    const rc = this.card(grid, "Reading & study · this week", "atd-tg-wide"), rows = new Map();
    W.filter((x) => x.kind === "read" || x.kind === "study").forEach((x) => { const k = `${TRACK_KINDS[x.kind]} · ${x.label}`; rows.set(k, (rows.get(k) || 0) + x.min); });
    const courses = new Set(Object.values(D.courses).map((c) => c.file?.path).filter(Boolean)); /* focus sessions on a course count as study time, once */
    focusTotals(D.focus, wk, today).filter((r) => courses.has(r.target)).forEach((r) => rows.set(`Study (focus) · ${this.S.file(r.target)?.basename || r.target}`, r.min));
    rc.createDiv({ cls: "atd-sub", text: `${fmtMin([...rows.values()].reduce((a, b) => a + b, 0))} this week` });
    [...rows].sort((a, b) => b[1] - a[1]).forEach(([k, m]) => { const r = rc.createDiv("atd-exp-row"); r.createSpan({ text: k }); r.createSpan({ text: fmtMin(m) }); });
    if (!rows.size) rc.createDiv({ cls: "atd-empty", text: "No reading time yet. read <title or link> 25" });
  }
  focusTargetPicker(host, D) {
    const P = this.plugin, T = P.timer, options = [...D.plans.filter((p) => !p.archived).map((p) => [p.file.path, p.title]), ...Object.values(D.courses).filter((c) => c.file).map((c) => [c.file.path, c.name])];
    const u = this.ui, topic = Object.values(D.courses).flatMap((c) => c.topics).find((t) => t.file.path === u.topic), co = topic ? D.courses[topic.course] : D.courses[u.courseOpen];
    const current = u.plan || co?.file?.path || "";
    if (!T.started && !T.target && current) T.target = current;
    const select = host.createEl("select", { cls: "atd-focus-target", attr: { "aria-label": "Focus target", title: "Attribute this session to a project or course" } });
    select.createEl("option", { value: "", text: "Focus: unassigned" });
    const recent = P.cfg.focusRecent || [], sorted = options.sort((a,b) => (recent.includes(a[0]) ? recent.indexOf(a[0]) : 99) - (recent.includes(b[0]) ? recent.indexOf(b[0]) : 99));
    sorted.forEach(([value,text]) => select.createEl("option", { value, text })); select.value = T.target || ""; select.disabled = !!T.started;
    select.onchange = () => { T.target = select.value; };
  }
  focusBreakdown(body, D, target) {
    const now = moment(), start = now.clone().startOf(this.ui.focusPeriod === "month" ? "month" : "isoWeek").format(DAY), end = now.format(DAY), rows = focusTotals(D.focus, start, end);
    if (target) { const min = rows.find((r) => r.target === target)?.min || 0; body.createSpan({ cls: "atd-sub", text: `Focus this ${this.ui.focusPeriod === "month" ? "month" : "week"}: ${fmtMin(min)}` }); return; }
    const bar = body.createDiv("atd-seg"); [["week","Week"],["month","Month"]].forEach(([key,text]) => { const b=bar.createEl("button",{text,cls:(this.ui.focusPeriod||"week")===key?"is-active":""}); b.onclick=()=>{this.ui.focusPeriod=key;this.render();}; });
    const c = this.card(body, "Focus per project / course", ""); c.createDiv({cls:"atd-sub",text:"Daily Log only · audit entries are not counted twice"});
    rows.forEach((r) => { const row=c.createDiv("atd-exp-row"); row.createSpan({text:r.target ? this.S.file(r.target)?.basename || r.target : "Unassigned (including older sessions)"}); row.createSpan({text:fmtMin(r.min)}); });
    if(!rows.length)c.createDiv({cls:"atd-empty",text:"No focus sessions in this period. Choose a target under Pomodoro, then start."});
  }
  trackerData(D, weeks = 14) {
    const S = this.S, today = S.today(), wk0 = moment().startOf("isoWeek").format(DAY), sum = (a) => a.reduce((x, y) => x + y.min, 0);
    const focusOn = (k) => sum(D.focus.filter((f) => f.day === k));
    const week = S.weekStats(), td = S.dayStats(moment());
    const doneIn = (a, b) => D.tasks.filter((t) => t.checked && t.done && t.done >= a && t.done <= b).length;
    const addedIn = (a, b) => D.tasks.filter((t) => t.created && t.created >= a && t.created <= b).length;
    const act = (k) => doneIn(k, k) + S.dayStats(moment(k)).done + D.focus.filter((f) => f.day === k).length; /* evidence events that day */
    const start = moment().startOf("isoWeek").subtract(weeks - 1, "week"), heat = [];
    for (let i = 0; i < weeks * 7; i++) { const d = start.clone().add(i, "day"), k = d.format(DAY); heat.push({ k, n: k > today ? null : act(k) }); }
    const momentum = D.plans.filter((p) => !p.archived).map((p) => {
      const logged = [...p.logLines].map((l) => (l.match(/^(\d{4}-\d{2}-\d{2})/) || [])[1]).filter(Boolean).sort().pop(), last = logged || moment(p.file.stat.mtime).format(DAY);
      const ms = p.milestones.length ? p.milestones.filter((m) => m.checked).length / p.milestones.length : null, next = p.milestones.find((m) => !m.checked);
      return { p, idle: moment(today).diff(moment(last), "days"), src: logged ? "log" : "edit", ms, next }; /* descriptive only: work outside the vault is invisible */
    }).sort((a, b) => b.idle - a.idle);
    const first = Object.keys(D.days || {}).sort()[0] || heat.find((x) => x.n)?.k || today, age = moment(today).diff(moment(first), "days");
    return { today, td, week, age, focusToday: focusOn(today), focusWeek: sum(D.focus.filter((f) => f.day >= wk0)), focusDays: week.days.map((x) => focusOn(x.d.format(DAY))),
      doneWeek: doneIn(wk0, today), addedWeek: addedIn(wk0, today), overdue: D.tasks.filter((t) => !t.checked && !t.plan && (t.due || t.sched) && (t.due || t.sched) < today).length, heat, momentum };
  }
  trackerStrip(body, T) {
    const active = this.ui.trackerTab, c = body.createDiv("atd-card atd-tstrip"); c.hidden = !["expenses", "updates"].includes(active);
    if(active==="updates"){this.updateList(c.createDiv("su-updates su-scroll"));return}
    if (active === "expenses") this.expensesView(c, this.S.data);
  }
  lastLabel(m) { return `last ${m.src === "log" ? "logged" : "edit"}: ${m.idle ? `${m.idle} d` : "today"}`; }
  heatmap(el, heat) {
    const g = el.createDiv("atd-heat"), lv = (n) => (n == null ? "is-f" : n === 0 ? "" : n < 3 ? "l1" : n < 6 ? "l2" : n < 9 ? "l3" : "l4");
    heat.forEach((x) => g.createEl("i", { cls: lv(x.n), attr: { title: x.n == null ? "" : `${moment(x.k).format("ddd D MMM")}: ${x.n}` } }));
  }
  /* expanded tracker: Week · Month · 14 weeks */
  vTracker(body, D) {
    const S = this.S, L = this.ui.list, tab = L.tab || "week", T = this.trackerData(D), today = S.today();
    const bar = body.createDiv("atd-hbar");
    [["week", "Week"], ["month", "Month"], ["weeks", "14 weeks"], ["expenses", "Expenses"], ["focus", "Focus"], ["track", "Track"]].forEach(([id, l]) => { const b = bar.createEl("button", { cls: "atd-tool" + (tab === id ? " is-on" : ""), text: l }); b.onclick = () => this.go({ list: { ...L, tab: id } }); });
    if (tab === "focus") return this.focusBreakdown(body, D);
    if (tab === "track") return this.metricsView(body, D);
    if (tab === "expenses") { const c = this.card(body, "Expenses", "atd-exp-card"); this.expensesView(c, D, true); return; }
    const grid = body.createDiv("atd-tgrid"), hs = S.daily();
    if (tab === "weeks") {
      const c = this.card(grid, "Activity · 14 weeks", "atd-tg-wide", "tasks done + routine ticks + focus sessions per day"); this.heatmap(c, T.heat);
      const w = this.card(grid, "Routine per week", "atd-tg-wide"), rows = w.createDiv("atd-twk");
      for (let i = 13; i >= 0; i--) { const st = S.weekStats(moment().subtract(i, "week")), r = rows.createDiv("atd-tmom");
        r.createSpan({ cls: "atd-tx", text: `W${moment().subtract(i, "week").format("W")}` }); const b = r.createDiv("atd-bar"); b.createDiv("atd-fill").style.width = `${Math.round(st.pct * 100)}%`;
        r.createSpan({ cls: "atd-sub", text: `${Math.round(st.pct * 100)} %` }); }
      return;
    }
    const n = tab === "month" ? moment().date() : moment().isoWeekday(), end = moment();
    const c = this.card(grid, tab === "month" ? `Routine · ${moment().format("MMMM")}` : `Routine · week ${moment().format("W")}`, "atd-tg-wide", `${T.week.done} of ${T.week.total} this week`);
    const tb = c.createEl("table", { cls: "atd-ttab" }), hr = tb.createEl("tr"); hr.createEl("th");
    Array.from({ length: n }, (_, i) => moment(end).subtract(n - 1 - i, "day")).forEach((d) => hr.createEl("th", { text: tab === "month" ? String(d.date()) : d.format("dd") }));
    const runs = T.age >= 28; /* runs need 4 weeks of evidence before they mean anything */
    hr.createEl("th", { text: tab === "month" ? "month" : "week" }); if (runs) hr.createEl("th", { text: "current run" });
    hs.forEach((h) => { const r = tb.createEl("tr"), ev = this.habitDays(h, n); r.createEl("td", { cls: "atd-tx", text: h.name });
      ev.forEach((d) => r.createEl("td").createEl("i", { cls: "atd-tdot" + (d.done ? " is-x" : "") + (d.today ? " is-t" : "") }));
      r.createEl("td", { cls: "atd-sub", text: `${ev.filter((d) => d.done).length}/${n}` }); if (runs) r.createEl("td", { cls: "atd-sub", text: `${this.streak(h)} d` }); });
    if (!runs) c.createDiv({ cls: "atd-sub", text: `Current runs appear after 4 weeks of evidence (${T.age} d so far).` });
    const f = this.card(grid, "Focus", "", `${fmtMin(T.focusWeek)} this week · pomodoro`), sp = f.createDiv("atd-spark"), mx = Math.max(1, ...T.focusDays);
    T.week.days.forEach((x, i) => { const b = sp.createEl("i", { attr: { title: `${x.d.format("ddd")} ${fmtMin(T.focusDays[i])}` } }); b.style.height = `${Math.max(4, (T.focusDays[i] / mx) * 100)}%`; if (x.d.format(DAY) === today) b.addClass("is-t"); });
    const byLabel = {}; D.focus.filter((x) => x.day >= moment().startOf("isoWeek").format(DAY)).forEach((x) => (byLabel[x.label || "unlabelled"] = (byLabel[x.label || "unlabelled"] || 0) + x.min));
    Object.entries(byLabel).sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([l, m]) => { const r = f.createDiv("atd-tmom"); r.createSpan({ cls: "atd-tx", text: l }); r.createSpan({ cls: "atd-sub", text: fmtMin(m) }); });
    const mom = this.plugin.cfg.goals ? T.momentum : []; /* Goals section off: no card */
    const g = mom.length ? this.card(grid, "Goals · last evidence", "", "last logged activity (or note edit) · next milestone; work outside the vault does not show") : null;
    mom.forEach((m) => { const r = g.createDiv({ cls: "atd-tmom", attr: { tabindex: "0", role: "button" } }), tx = r.createSpan("atd-tx"); this.symEl(tx, m.p); tx.appendText(" " + m.p.title);
      if (m.next) r.createSpan({ cls: "atd-sub atd-tnext", text: `next: ${m.next.text}` });
      if (m.ms != null) { const b = r.createDiv("atd-bar"); b.createDiv("atd-fill").style.width = `${Math.round(m.ms * 100)}%`; }
      r.createSpan({ cls: "atd-sub", text: this.lastLabel(m) }); r.onclick = () => this.go({ plan: m.p.file.path, list: null }); });
    if (tab === "week") { const hm = this.card(grid, "Activity · 14 weeks", "", "tasks done + routine ticks + focus sessions per day"); this.heatmap(hm, T.heat); }
    const k = this.card(grid, "Tasks flow", "", "this week"), kr = k.createDiv("atd-tkpi");
    [["done", T.doneWeek, "is-g"], ["added", T.addedWeek, ""], ["overdue", T.overdue, T.overdue ? "is-r" : ""]].forEach(([l, v, cl]) => { const x = kr.createDiv(); x.createDiv({ cls: "atd-sub", text: l }); x.createEl("b", { cls: "atd-tbig " + cl, text: String(v) }); });
  }
  /* periodic Dailies editor (habits + chores merged; `area: chore` labels a chore, `days` limits weekdays) */
  vPeriodic(body, D) {
    const S = this.S, c = this.card(body, "Periodic routine", "atd-grow", "habits + chores · click any field to edit · chip colour = pillar");
    const pill = Object.keys(D.pillars), cads = ["daily", "weekly", "monthly"], dayOpts = [null, "Mon Wed Fri", "Tue Thu", "Sat Sun", "Sat", "Sun"];
    const edit = (h, patch) => S.editHabits((hs) => { const x = habitAt(hs, h); Object.entries(patch).forEach(([k, v]) => (v === null ? delete x[k] : (x[k] = v))); return hs; }, h.name).catch((e) => new Notice("Not changed: " + e.message));
    this.adder(c, "+ new periodic Daily (name)", (v) => S.editHabits((hs) => [...hs, { name: v, short: v.split(" ")[0], cadence: "daily" }], v));
    const head = c.createDiv("atd-row atd-thead"); ["", "Name", "Every", "Days", "Pillar", "Label", ""].forEach((t) => head.createSpan({ text: t }));
    this.list(c, D.habits, (el, h) => {
      const r = el.createDiv("atd-row atd-hrow"); this.cb(r, S.isHabitDone(h), () => S.toggleHabit(h));
      this.ie(r, h.name, (v) => edit(h, { name: v }), { cls: "atd-tx" });
      this.cycle(r, h.cadence, cads, (v) => v, (v) => edit(h, { cadence: v }));
      const dv = h.days ? [].concat(h.days).join(" ") : null;
      this.cycle(r, dayOpts.includes(dv) ? dv : null, dayOpts, (v) => v || "any", (v) => edit(h, { days: v ? v.split(" ") : null }));
      const pc = this.cycle(r, h.pillar || null, [...pill, null], (v) => v || "—", (v) => edit(h, { pillar: v })); if (D.pillars[h.pillar]) { pc.addClass("atd-pill"); pc.style.setProperty("--h", D.pillars[h.pillar].h); }
      this.cycle(r, h.area || null, [null, ...S.cfg.habitAreas], (v) => v || "habit", (v) => edit(h, { area: v }));
      this.del(r, () => S.editHabits((hs) => { const x = habitAt(hs, h); return hs.filter((y) => y !== x); }, `delete ${h.name}`).catch((e) => new Notice("Not deleted: " + e.message)));
    }, "periodic routine");
  }

  /* GOALS / WORK PROJECTS: tiles (cover · symbol · title · essential state); right-click = context menu.
     0.10.1: sub-projects (valid `parent:`) are not top-level tiles; they live in their parent's view */
  vPlans(body, D, kind) {
    const S = this.S, u = this.ui, dir = kind === "goal" ? S.P.goals : S.P.projects;
    const all = D.plans.filter((p) => p.kind === kind && !p.parentPath), shown = all.filter((p) => !!p.archived === !!u.archive);
    const grid = body.createDiv("atd-tiles");
    shown.sort(byDeadline).forEach((p) => this.planTile(grid, D, p));
    if (u.archive) { if (!shown.length) grid.createDiv({ cls: "atd-empty", text: `No archived ${kind}s.` }); return; }
    const n = grid.createDiv("atd-tile atd-tile-new"), step = n.createDiv("atd-tile-o");
    step.createDiv({ cls: "atd-sub", text: kind === "goal" ? "New goal" : "New project" });
    const second = (v) => { ti.hide(); step.createDiv({ cls: "atd-sub", text: v }); this.newPlan = { kind, v }; /* the name survives a redraw until the note is made or Escape */
      const ci = this.adder(step, "done when… (measurable end state), Enter", async (contract) => {
        const f = await S.fromTemplate(kind === "goal" ? "Goal" : "Project", dir, v, { title: v, contract, status: "active" }); /* no symbol: the Lucide icon shows */
        this.newPlan = null; await S.log(`${kind}.create`, v, { new: contract, ctx: [f.path] }); this.go({ plan: f.path });
      }); ci.addEventListener("keydown", (e) => { if (e.key === "Escape") { this.newPlan = null; this.render(); } }); return ci; };
    const ti = this.adder(step, "title, Enter", (v) => second(v).focus()); if (this.newPlan?.kind === kind) second(this.newPlan.v);
    if (kind === "project") require("./today.cjs").dueList(this, body, this.duePer(D).work, "work tasks");
  }
  /* one plan tile, shared by the Goals/Projects grid and a parent's Sub-projects strip */
  planTile(grid, D, p) {
    const t = grid.createDiv({ cls: "atd-tile" + (p.archived ? " is-archived" : ""), attr: { tabindex: "0", role: "button", "data-path": p.file.path } }); this.cover(t, p);
    const o = t.createDiv("atd-tile-o"), top = o.createDiv("atd-tile-top");
    this.symEl(top.createSpan("atd-sym"), p);
    const kids = this.subsShown(p), chips = top.createSpan("atd-tile-chips");
    if (p.children?.length) { const hid = p.children.length - kids.length;
      chips.createSpan({ cls: "atd-chip atd-subchip", text: `${kids.length} sub`, attr: { title: `${kids.length} sub-project${kids.length === 1 ? "" : "s"}${hid ? ` · ${hid} archived (archive toggle shows them)` : ""}` } }); }
    if (p.deadline && !p.archived) chips.createSpan({ cls: "atd-chip atd-dlchip", text: `⌛ ${daysTo(p.deadline)}d`, attr: { title: `deadline ${moment(p.deadline).format("D MMM")}` } }); /* neutral: amber means selected */
    o.createDiv({ cls: "atd-tile-t", text: p.title });
    const r = this.rollup(D, p), st = o.createDiv({ cls: "atd-sub", text: p.archived ? `archived ${p.archived_on || ""}` : `${r.open} open · ${r.ms} milestones${p.contract ? "" : " · no completion contract"}` });
    if (r.n && !p.archived) st.title = `Own + ${r.n} sub-project${r.n === 1 ? "" : "s"} (archived ones not counted). Own: ${r.ownOpen} open · ${r.ownMs} milestones`;
    const openIt = () => this.go({ plan: p.file.path, idGraph: false, maxTool: null }); t.onclick = openIt; t.onkeydown = (e) => e.key === "Enter" && openIt();
    t.oncontextmenu = (e) => { e.preventDefault(); this.planMenu(p).showAtMouseEvent(e); };
    return t;
  }
  /* direct sub-projects the strip shows: archived/done ones only while the archive toggle is on */
  subsShown(p) { return (p.children || []).filter((c) => this.ui.archive || !c.archived); }
  /* roll-up: open tasks (each counted once) and open milestones of p plus every descendant that is not archived/done */
  rollup(D, p) {
    const fam = [p, ...this.S.descendants(p).filter((c) => !c.archived)], tasks = new Set(), openMs = (q) => q.milestones.filter((m) => !m.checked).length;
    fam.forEach((q) => this.planTasks(D, q).forEach((t) => { if (!t.checked) tasks.add(t); }));
    return { open: tasks.size, ms: fam.reduce((n, q) => n + openMs(q), 0), n: fam.length - 1, ownOpen: this.planTasks(D, p).filter((t) => !t.checked).length, ownMs: openMs(p) };
  }
  /* parent view: one row of the direct sub-projects (same tile); the archive icon shows archived/done ones dimmed */
  subStrip(body, D, p) {
    const u = this.ui, kids = this.subsShown(p), hid = p.children.length - kids.length, s = body.createDiv("atd-substrip"), h = s.createDiv("atd-ch");
    h.createSpan({ cls: "atd-title", text: "Sub-projects" }); h.createSpan({ cls: "atd-sub", text: `${kids.length}${hid ? ` · ${hid} archived hidden` : ""}` });
    const al = u.archive ? "Hide archived sub-projects" : "Show archived sub-projects";
    const a = h.createSpan({ cls: "atd-arch" + (u.archive ? " is-on" : ""), attr: { title: al, "aria-label": al, "aria-pressed": String(!!u.archive), role: "button", tabindex: "0" } }); setIcon(a, "archive");
    a.onclick = (e) => { e.stopPropagation(); this.go({ archive: !u.archive }); }; a.onkeydown = (e) => e.key === "Enter" && a.onclick(e);
    const g = s.createDiv("atd-tiles atd-subtiles");
    kids.sort(byDeadline).forEach((c) => this.planTile(g, D, c));
    if (!kids.length) g.createDiv({ cls: "atd-empty", text: "All sub-projects are archived: the archive icon shows them." });
  }
  pickParent(p) {
    const D = this.S.data; p = D.byPath[p.file.path] || p; /* the tile may hold a plan object from an older index */
    const bad = this.S.descendantPaths(D, p), items = D.plans.filter((q) => q.kind === "project" && q.file.path !== p.file.path && !bad.has(q.file.path));
    if (!items.length) return new Notice("No other project can be its parent.");
    new ParentModal(this.app, items, async (q) => { await this.S.setParent(p, q); this.S.dirty = true; await this.render(); }).open();
  }
  planMenu(p) {
    const m = new Menu(), S = this.S;
    m.addItem((i) => i.setTitle("Open").setIcon("arrow-right").onClick(() => this.go({ plan: p.file.path })));
    m.addItem((i) => i.setTitle("Open note").setIcon("pencil").onClick(() => this.openPath(p.file.path)));
    m.addItem((i) => i.setTitle(p.cover ? "Change cover…" : "Add cover…").setIcon("image").onClick(() => this.pickCover(p.file)));
    if (p.kind === "project") { /* 0.10.1 sub-projects */
      m.addItem((i) => i.setTitle("Set parent…").setIcon("corner-left-up").onClick(() => this.pickParent(p)));
      if (p.parent != null && p.parent !== "") m.addItem((i) => i.setTitle("Remove parent").setIcon("unlink").onClick(async () => { await S.setParent(p, null); S.dirty = true; await this.render(); }));
    }
    m.addSeparator();
    if (p.archived) m.addItem((i) => i.setTitle("Restore").setIcon("archive-restore").onClick(() => S.archivePlan(p, false)));
    else m.addItem((i) => i.setTitle("Archive").setIcon("archive").onClick(() => S.archivePlan(p, true)));
    m.addSeparator();
    m.addItem((i) => { i.setTitle(`Delete ${p.kind}…`).setIcon("trash-2").onClick(() => this.confirmDelete(p)); i.setWarning?.(true); });
    return m;
  }
  confirmDelete(p) {
    const S = this.S, n = this.planTasks(S.data, p).filter((t) => t.file !== p.file).length, m = new Modal(this.app);
    m.titleEl.setText(`Delete ${p.kind} “${p.title}”?`);
    m.contentEl.createEl("p", { text: `The note moves to the vault's .trash folder and can be restored from there. The deletion is written to the Activity log.${n ? ` ${n} task(s) in other notes link to it; those links will no longer resolve.` : ""}` });
    const row = m.contentEl.createDiv("modal-button-container");
    if (!p.archived) row.createEl("button", { text: "Archive instead" }).onclick = async () => { m.close(); await S.archivePlan(p, true); };
    row.createEl("button", { text: "Cancel" }).onclick = () => m.close();
    const del = row.createEl("button", { cls: "mod-warning", text: "Delete" });
    del.onclick = async () => { m.close(); await S.deletePlan(p); if (this.ui.plan === p.file.path) this.go({ plan: null, maxTool: null }); };
    m.open(); setTimeout(() => row.querySelector("button:not(.mod-warning)")?.focus(), 0);
  }
  planTasks(D, p) { return D.tasks.filter((t) => t.ctx.includes(p.file.path)); }
  /* ---------- time views: read-only projections of the plan's own dates (no new fields) ---------- */
  ganttRows(D, p) {
    const today = this.S.today(), rows = [];
    p.milestones.filter((m) => isoDay(m.due)).forEach((m) => rows.push({ kind: "ms", text: m.text, a: isoDay(m.due), b: isoDay(m.due), done: m.checked, m }));
    this.planTasks(D, p).filter((t) => isoDay(t.due || t.sched)).forEach((t) => { const b = isoDay(t.due || t.sched), a = [isoDay(t.sched), isoDay(t.created)].filter((x) => x && x <= b).sort()[0] || b;
      rows.push({ kind: "task", text: t.text.replace(/\s*\[\[[^\]]+\]\]/g, (l) => (l.includes(p.file.basename) ? "" : l.replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/, "$1"))).trim(), a, b, done: t.checked, late: !t.checked && b < today, t }); });
    return rows.sort((x, y) => x.b.localeCompare(y.b) || x.a.localeCompare(y.a));
  }
  ganttPanel(c, p, D) {
    const today = this.S.today(), rows = this.ganttRows(D, p), dl = isoDay(p.deadline);
    if (!rows.length) { c.createDiv({ cls: "atd-empty", text: "Nothing dated yet: add 📅 due dates to tasks (@fri) or milestones (@2026-12-20)." }); return; }
    const all = [today, ...rows.flatMap((r) => [r.a, r.b]), ...(dl ? [dl] : [])].sort(), t0 = moment(all[0]).subtract(1, "day"), t1 = moment(all[all.length - 1]).add(2, "day"), span = Math.max(1, t1.diff(t0, "days"));
    const x = (d) => `${(moment(d).diff(t0, "days") / span) * 100}%`, g = c.createDiv("atd-gantt"), axis = g.createDiv("atd-g-axis"), every = Math.max(1, Math.ceil(span / 5));
    for (let i = 1; i * every < span; i++) { const d = t0.clone().add(i * every, "day"), k = axis.createSpan({ cls: "atd-g-tick", text: d.format(span > 150 ? "MMM" : "D MMM") }); k.style.left = x(d); } /* ≤5 ticks fit any panel */
    const body = g.createDiv("atd-g-body"), over = body.createDiv("atd-g-over"), mark = (d, cls, title) => { const l = over.createDiv({ cls: `atd-g-line ${cls}`, attr: { title } }); l.style.left = x(d); };
    mark(today, "is-today", "today"); if (dl) mark(dl, "is-dl", `deadline ${moment(dl).format("D MMM")}`);
    rows.forEach((r) => {
      const row = body.createDiv("atd-g-row" + (r.done ? " is-done" : "")), lab = row.createDiv({ cls: "atd-g-lab", text: r.text, attr: { title: r.text } }), lane = row.createDiv("atd-g-lane");
      const bar = lane.createDiv({ cls: `atd-g-bar is-${r.kind}` + (r.late ? " is-late" : "") + (r.a === r.b ? " is-pt" : ""), attr: { title: `${r.text}\n${r.a === r.b ? moment(r.b).format("ddd D MMM") : `${moment(r.a).format("D MMM")} → ${moment(r.b).format("D MMM")}`}` } });
      bar.style.left = x(r.a); if (r.a !== r.b) bar.style.width = `calc(${x(moment(r.b).add(1, "day"))} - ${x(r.a)})`;
      if (r.kind === "ms") setIcon(lab.createSpan({ cls: "atd-icog atd-msic", prepend: true }), "diamond");
      lab.onclick = (e) => { e.stopPropagation(); if (r.t) this.jumpTo(r.t.file.path, r.t.line); else { this.ui.ms = r.m.raw; this.go({ maxTool: null }); } };
    });
  }
  nnlPanel(c, p, D) {
    const today = this.S.today(), wk = moment().add(7, "day").format(DAY), open = this.planTasks(D, p).filter((t) => !t.checked);
    const col = (t) => { const d = actionDay(t); return (d && d <= today) || t.sort === "urgent" ? "now" : d && d <= wk || t.sort === "planned" ? "next" : "later"; };
    const g = c.createDiv("atd-nnl");
    [["now", "Now", "due today, overdue or urgent"], ["next", "Next", "within 7 days or planned"], ["later", "Later", "after that or undated"]].forEach(([id, l, tip]) => {
      const items = open.filter((t) => col(t) === id).sort((a, b) => sortRank(a) - sortRank(b) || (a.due || "9").localeCompare(b.due || "9")), k = g.createDiv(`atd-nnl-col is-${id}`);
      k.createDiv({ cls: "atd-nnl-h", text: `${l} · ${items.length}`, attr: { title: tip } });
      if (!items.length) k.createDiv({ cls: "atd-empty", text: "—" });
      items.forEach((t) => this.taskRow(k, t, { compact: true, noArea: true, ctxLabel: false }));
    });
  }
  timelinePanel(c, p) {
    const today = this.S.today(), ms = p.milestones.filter((m) => isoDay(m.due)).map((m) => ({ ...m, due: isoDay(m.due) })).sort((a, b) => a.due.localeCompare(b.due)), und = p.milestones.filter((m) => !isoDay(m.due)), dl = isoDay(p.deadline);
    if (!ms.length && !dl) { c.createDiv({ cls: "atd-empty", text: "Give milestones a date (@2026-12-20) or the plan a deadline to see the line." }); return; }
    const pts = [today, ...ms.map((m) => m.due), ...(dl ? [dl] : [])].sort(), t0 = moment(pts[0]), span = Math.max(1, moment(pts[pts.length - 1]).diff(t0, "days"));
    const x = (d) => `${(moment(d).diff(t0, "days") / span) * 100}%`, tl = c.createDiv("atd-tline2"), rail = tl.createDiv("atd-tl-rail");
    const firstOpen=ms.findIndex(m=>!m.checked);
    const done=ms[firstOpen<0?ms.length-1:firstOpen-1]?.due;
    if(done&&done!==ms[firstOpen]?.due)rail.createDiv('atd-tl-fill').style.width=x(done);
    const st = (m) => (m.checked ? "is-done" : m.due < today ? "is-late" : ""), dot = (d, cls, label, title) => { const e = rail.createDiv({ cls: `atd-tl-pt ${cls}`, text: label, attr: { title } }); e.style.left = x(d); };
    dot(today, "is-today", "", `today · ${moment(today).format("D MMM")}`);
    ms.forEach((m, i) => dot(m.due, st(m), String(i + 1), `${i + 1}. ${m.text} · ${moment(m.due).format("ddd D MMM")}`));
    if (dl) { dot(dl, "is-dl", "", `deadline · ${moment(dl).format("D MMM")}`); setIcon(rail.lastElementChild, "hourglass"); }
    const ends = tl.createDiv("atd-tl-ends"); ends.createSpan({ text: t0.format("D MMM") }); ends.createSpan({ text: moment(pts[pts.length - 1]).format("D MMM") });
    const list = c.createDiv("atd-tl-list"); /* labels in a list, numbered like the dots: clustered dates never collide */
    ms.forEach((m, i) => { const r = list.createDiv(`atd-tl-item ${st(m)}`); r.createSpan({ cls: "atd-tl-n", text: String(i + 1) }); r.createSpan({ cls: "atd-tx", text: m.phase?`${m.phase} · ${m.text}`:m.text });
      const last = m.history.length ? m.history[m.history.length - 1].replace(/^\d{4}-\d{2}-\d{2} · /, "") : ""; if (last) r.createSpan({ cls: "atd-sub", text: last });
      r.createSpan({ cls: "atd-chip" + (st(m) === "is-late" ? " is-late" : ""), text: m.checked ? "done" : relDay(m.due) }); });
    if (dl) { const r = list.createDiv("atd-tl-item is-dl"); setIcon(r.createSpan("atd-tl-n"), "hourglass"); r.createSpan({ cls: "atd-tx", text: "deadline" }); r.createSpan({ cls: "atd-chip", text: `${moment(dl).format("D MMM")} · ${daysTo(dl)}d` }); }
    if (und.length) list.createDiv({ cls: "atd-sub", text: `Undated: ${und.map((m) => m.text).join(" · ")}` });
  }
  /* plan card layout (0.9): row 1 Tasks | Notes · row 2 Milestones ⇄ Timeline · row 3 extras from the Views menu.
     Saved per card in frontmatter `tools`: VIEWS ids = extras, "timeline" = row 2 shows Timeline; old tasks/milestones entries are ignored. */
  toolsFor(p) { const T = (this.ui.tools ||= {}), ok = (x) => x === "timeline" || VIEWS.some(([id]) => id === x);
    return (T[p.file.path] ||= new Set(Array.isArray(p.tools) ? p.tools.filter(ok) : [])); }
  /* on: true = add, false = remove, undefined = toggle */
  toggleTool(p, tool, on) { const s = this.toolsFor(p); if (on ?? !s.has(tool)) s.add(tool); else s.delete(tool);
    const v = [...s]; this.toolWrite = (this.toolWrite || Promise.resolve()).then(() => this.S.setFm(p.file, { tools: v })).catch((e) => new Notice("Could not save views: " + e.message)); /* one write at a time, last click wins */
    if (this.ui.maxTool && !["tasks", "notes", "row2"].includes(this.ui.maxTool) && !s.has(this.ui.maxTool)) this.ui.maxTool = null; this.go({ note: null }); }
  viewsMenu(e, p) {
    const m = new Menu(), s = this.toolsFor(p), kb = !!this.app.plugins.plugins["obsidian-kanban"];
    VIEWS.forEach(([id, label]) => m.addItem((i) => { i.setTitle((id === "artifacts" && p.kind === "project" ? "Resources" : label) + (id === "kanban" && !kb ? " (needs the Kanban plugin)" : "")).setChecked(s.has(id));
      if (id === "kanban" && !kb) i.setDisabled(true); else i.onClick(() => this.toggleTool(p, id)); }));
    const b = e.currentTarget?.getBoundingClientRect?.(); if (b) m.showAtPosition({ x: b.left, y: b.bottom + 4 }); else m.showAtMouseEvent(e); /* under the button, also for keyboard */
  }
  engineeringForm(p,key,ms=null,given={}){
    const required=(id,label,type='text',value='')=>[id,label,type,value,true];
    const proof=[required('artifact','Artifact · exact path or note link'),required('revision','Revision / run ID'),required('outcome','Result',['Not tested','Fail','Pass']),required('finding','Observation and verification method','area')];
    const forms={
      next:['Next action',[required('action','Next concrete action')]],
      block:['Blocked',[required('dependency','Dependency'),required('owner','Owner'),required('review','Review date · no calendar write','date')]],
      clear:['Resolved',[required('resolution','How was the last blocker resolved?')]],
      decision:['Decision',[required('choice','Decision'),required('reason','Reason / trade-off','area'),['source','Research, study or requirement link']]],
      test:['Evidence',proof],
      reflect:['Reflection',[required('expected','Expected'),required('observed','Observed'),required('change','What changes next?','area')]],
      sign:['Signed off',[required('contract','Acceptance contract','area',String(this.S.fm(p.file).contract||'')),...proof,required('reviewer','Reviewed by')]]
    };
    const [title,fields]=forms[key],file=p.file;
    for(const f of fields)if(given[f[0]])f[3]=given[f[0]];
    this.app.vault.read(file).then(before=>{
      if(ms){
        const fps=require('./desk.cjs').fingerprints(before);
        if(!fps.size)throw Error('Use Engineering log → Check file to record the tested artifact first.');
        fields.push(required('fingerprint','Tested fingerprint',[['','Select recorded bytes'],...[...fps].map(([name,f])=>[name,decodeURIComponent(name)+' · '+f.sha256.slice(0,12)])]));
      }
      this.sheet(ms?`Sign off · ${ms.text}`:title,fields,ms?'Sign off milestone':'Record',async data=>{
        if(ms)requirePassingEvidence(data.outcome);
        const clean=s=>String(s).replace(/[\r\n]+/g,' ').trim();
        const detail=fields.filter(([id])=>data[id]).map(([id,label])=>`${label.split(' · ')[0]}: ${clean(data[id])}`).join(' • ');
        const entry=`- **${title}** · ${moment().format('YYYY-MM-DD HH:mm:ss')} · ${ms?clean(ms.text)+' · ':''}${detail}`;
        await this.S.change(file,current=>{
          if(current!==before)throw Error('Project changed. Reopen before recording.');
          const {fenceInside,linesOf,rejoin}=require('./textsafe.cjs'),lines=linesOf(current);
          if(ms){
            require('./planning.cjs').checkMilestone(this.app.vault,{...ms,file},current);
            if(lines[ms.line]!==ms.raw)throw Error('Milestone changed. Reopen the project.');
            lines[ms.line]=ms.raw.replace('- [ ] ','- [x] ')+` ✅ ${this.S.today()}`;
            lines.splice(ms.line+1,0,`  - Signed off · ${clean(data.reviewer)} · ${clean(data.revision)}`,require('./desk.cjs').binding(current,data,ms.text));
          }
          const head='## Engineering log',code=fenceInside(lines);let i=lines.findIndex((s,j)=>s===head&&!code[j]);
          if(i<0){lines.push('',head);i=lines.length-1}
          lines.splice(i+1,0,entry);return rejoin(current,lines);
        });
        if(ms)try{await this.S.log('milestone.done',ms.text,{ctx:[file.path]})}catch{new Notice('Milestone saved. Activity log unavailable.')}
        this.S.dirty=true;await this.render();
      },'Project note only. Artifact references are not executed or copied.');
    }).catch(e=>new Notice(e.message));
  }
  signMilestone(p,ms){this.engineeringForm(p,'sign',ms)}
  artifactDialog(p){
    const modal=new Modal(this.app);modal.modalEl.addClass('su-dialog','su-artifact');modal.titleEl.setText('Check engineering artifact');
    const root=modal.contentEl;
    root.createDiv({cls:'su-hint',text:'Select a KiCad, LTspice, CAD, firmware or measurement file. Only its name, size, format and SHA-256 are recorded. A matching hash proves identical bytes, not a passing test.'});
    const input=root.createEl('input',{attr:{type:'file',accept:'.kicad_pcb,.kicad_sch,.asc,.raw,.net,.bin,.hex,.elf,.csv,.tsv,.log,.step,.stp','aria-label':'Choose artifact'}});
    const status=root.createDiv({attr:{role:'status'}});status.style.overflowWrap='anywhere';
    const bar=root.createDiv('su-buttons'),save=bar.createEl('button',{cls:'su-save-hash mod-cta',text:'Record fingerprint'});save.disabled=true;
    require('./kicad-report.cjs').attach(this,p,root);
    bar.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>modal.close();
    let selection=null;
    input.onchange=async()=>{
      selection=null;save.disabled=true;const file=input.files?.[0];if(!file)return;
      input.disabled=true;status.setText('Reading selected bytes…');
      try{
        const data=await require('./artifact.cjs').fingerprint(file),before=await this.app.vault.read(p.file);
        const name=encodeURIComponent(data.name),prefix=`- **Fingerprint** · ${name} · `;
        const last=before.split(/\r?\n/).reverse().find(line=>line.startsWith(prefix));
        const match=last?.endsWith(' · '+data.sha256);
        status.setText(`${!last?'First record':match?'Match':'Changed'} · ${data.name} · ${data.kind} · ${data.size} bytes · ${data.sha256}`);
        selection={before,line:`${prefix}${moment().format('YYYY-MM-DD HH:mm:ss')} · ${data.kind} · ${data.size} · ${data.sha256}`};
        save.disabled=!!match||p.archived;
      }catch(e){status.setText(e.message)}finally{input.disabled=false;input.value=''}
    };
    save.onclick=async()=>{
      if(!selection||save.disabled)return;
      save.disabled=input.disabled=true;
      try{
        await this.S.change(p.file,text=>{
          if(text!==selection.before)throw Error('Project changed. Choose the artifact again.');
          const {fenceInside,linesOf,rejoin}=require('./textsafe.cjs'),lines=linesOf(text),code=fenceInside(lines),heading='## Artifact fingerprints';
          let pos=lines.findIndex((l,i)=>l===heading&&!code[i]);if(pos<0){lines.push('',heading);pos=lines.length-1}
          while(pos+1<lines.length&&(code[pos+1]||!/^#{1,2} /.test(lines[pos+1])))pos++;
          lines.splice(pos+1,0,selection.line);return rejoin(text,lines);
        });
        status.setText('Fingerprint recorded. Select a file to compare again.');this.S.dirty=true;
      }catch(e){status.setText(e.message)}finally{input.disabled=false}
    };
    modal.open();
  }
  async projectLedger(p){
    const src=await this.app.vault.read(p.file),lines=src.split(/\r?\n/),start=lines.indexOf('## Engineering log');
    const events=[];
    if(start>=0)for(const line of lines.slice(start+1)){
      if(/^#{1,2} /.test(line))break;
      const match=line.match(/^- \*\*(.+?)\*\* · (.*?) · (.*)$/);if(match)events.push(match.slice(1));
    }
    const m=new Modal(this.app);m.modalEl.addClass('su-dialog','su-trail');m.titleEl.setText(p.title+' · Engineering log');
    const root=m.contentEl,bar=root.createDiv('su-buttons'),block=events.find(([k])=>['Blocked','Resolved'].includes(k));
    if(!p.archived)for(const [id,label] of [['next','Next action'],block?.[0]==='Blocked'?['clear','Resolve blocker']:['block','Blocker'],['decision','Decision'],['test','Evidence'],['reflect','Reflection']]){
      bar.createEl('button',{cls:'su-log-'+id,text:label}).onclick=()=>{m.close();this.engineeringForm(p,id)};
    }
    bar.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>m.close();
    bar.createEl('button',{cls:'su-log-fingerprint',text:'Check file'}).onclick=()=>{m.close();this.artifactDialog(p)};
    if(this.plugin.cfg.phoneLab)bar.createEl('button',{cls:'su-bench',text:'Compare CSV'}).onclick=()=>{m.close();require('./engineering.cjs').bench(this,p)};
    bar.createEl('button',{text:'Dependencies'}).onclick=()=>{m.close();require('./engineering.cjs').dependencies(this).catch(e=>new Notice(e.message))};
    require('./desk.cjs').approvals(root,src);
    const summary=root.createDiv('su-project-summary');
    const comparisons=require('./compare.cjs').compareRuns(events).filter(pair=>pair.previous);
    if(comparisons.length){
      const panel=root.createEl('details',{cls:'su-comparisons'});
      panel.createEl('summary',{text:`Compare recorded revisions · ${comparisons.length}`});
      for(const {artifact,previous,latest} of comparisons){
        const row=panel.createDiv('su-log-row');row.createEl('strong',{text:artifact});
        for(const run of [previous,latest])row.createDiv({text:`${run.revision} · ${run.outcome} · ${run.date} — ${run.finding}`});
      }
    }
    for(const text of [events.find(([k])=>k==='Next action')?.[2]||'No next action recorded',block?.[0]==='Blocked'?block[2]:'No current blocker',`Next milestone: ${p.milestones.find(x=>!x.checked)?.text||'None open'}`,events.find(([k])=>['Evidence','Signed off'].includes(k))?.[2]||'No evidence recorded'])summary.createDiv({text});
    const search=root.createEl('input',{attr:{type:'search',placeholder:'Search decisions, revisions and evidence','aria-label':'Filter engineering log'}}),list=root.createDiv();
    search.oninput=()=>{list.empty();for(const [kind,date,text] of events){
      if(![kind,date,text].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))continue;
      const row=list.createDiv('su-log-row');row.createEl('strong',{text:kind});row.createSpan({cls:'su-hint',text:' · '+date});row.createDiv({text});
    }if(!list.childElementCount)list.createDiv({cls:'su-hint',text:events.length?'No matches':'Record the first action or bench result.'})};search.oninput();m.open();
  }
  phaseBoard(p){
    const {panel,action,visible}=require('./desk.cjs'),P=require('./planning.cjs'),S=this.S;
    const modal=panel(this.app,`Phases · ${p.title}`),root=modal.contentEl;
    root.addClass('su-phases');
    const {groups,current,late,invalid}=P.phases(p.milestones,S.today());
    root.createEl('h3',{text:current?`Current · ${current}`:groups.some(g=>g.name)?'Named phases complete':'No named phases'});
    root.createDiv({cls:'su-hint',text:`${late} overdue · ${invalid} invalid dates. First open phase in note order. Other work stays available.`});
    if(!groups.length)root.createDiv({text:'Add a milestone in the project to start planning.'});
    for(const g of groups){
      root.createEl('h4',{text:`${g.name||'Unassigned'} · ${g.done}/${g.rows.length}`});
      for(const m of g.rows){
        const row=root.createDiv('su-phase-row');
        const label=row.createDiv({text:`${m.checked?'✓ ':''}${m.text}`});
        if(m.due)label.createDiv({cls:'su-hint',text:`Due ${m.due}`});
        if(m.phaseError)label.createDiv({cls:'su-error',text:'Check phase prefix in source.'});
        else if(!m.checked&&!p.archived)action(row,m.phase?'Change phase':'Assign phase',()=>{
          const {controls,form,footer}=this.sheet(`Phase · ${m.text}`,[['phase','Phase name','text',m.phase||''],['due','Milestone due date','date',m.due||'']],'Save milestone',async data=>{
            await S.change(p.file,src=>P.assignPhase(this.app.vault,{...m,file:p.file},src,data.phase,data.due));
            modal.close();S.dirty=true;await this.render();
          },'Use the same name to group milestones. Clear to detach. Only this milestone changes.');
          const options=form.createDiv('su-phase-options');footer.before(options);
          for(const group of groups)if(group.name)action(options,group.name,()=>{controls.phase.value=group.name;controls.phase.focus()}).type='button';
        });
      }
    }
    const kids=p.children.filter(q=>!q.archived&&visible(this,q.file));
    if(kids.length){
      root.createEl('h4',{text:'Active subprojects'});
      for(const q of kids)action(root,q.title,()=>{modal.close();this.go({plan:q.file.path,maxTool:null})});
    }
    action(root,'Open project note',()=>{modal.close();this.openPath(p.file.path)});
    const eng=require('./engineering.cjs');
    action(root,'All project dependencies',()=>{modal.close();return eng.dependencies(this)});
    const status=root.createDiv({cls:'su-hint',text:'Checking project dependencies…',attr:{role:'status'}});
    this.phaseBlockers(p,eng).then(text=>status.setText(text),e=>status.setText(`Dependencies unavailable: ${e.message}`));
  }
  async phaseBlockers(p,eng){
    const {visible}=require('./desk.cjs'),items=[];
    for(const q of this.S.data.plans)if(q.kind==='project'&&visible(this,q.file))items.push(...eng.tasks(q.file.path,await this.app.vault.cachedRead(q.file)));
    const graph=eng.graph(items),result=eng.analyse(graph),here=id=>graph.get(id).project===p.file.path;
    const blocked=result.blocked.filter(b=>here(b.id)),ready=result.ready.filter(here);
    if(!blocked.length&&!ready.length)return 'No open dependency IDs in visible project data.';
    return [`Ready: ${ready.join(', ')||'none'}`,...blocked.map(b=>`${b.id} needs ${b.by.map(id=>graph.has(id)?id:id+' (unresolved)').join(', ')}`)].join(' · ');
  }
  vPlan(body, D, p) {
    const S = this.S, f = p.file, h = body.createDiv("atd-plan-h"), saveSym = (v) => S.setParam(f, "symbol", v);
    const sy = h.createSpan({ cls: "atd-sym", attr: { title: "Symbol: click to type your own", tabindex: "0" } });
    if (planSym(p)) this.ie(sy, planSym(p), saveSym); else { this.symEl(sy, p); sy.onclick = () => { sy.empty(); sy.onclick = null; this.ie(sy, "", saveSym, { ph: "symbol" }).click(); }; }
    this.focusBreakdown(h, D, f.path);
    if(p.kind==='project')this.action(h,'ledger','clipboard-list','Engineering log · decisions, blockers and evidence',()=>this.projectLedger(p));
    if(p.kind==='project')this.ico(h,'box','Design preview · KiCad and 3D',()=>require('./viewer.cjs').open(this.app,p),'atd-hico su-project-preview');
    if(p.kind==='project')this.ico(h,'code-xml','Open code in Devspace',()=>require('./workbench.cjs').openProject(this,f),'atd-hico su-project-code');
    this.ie(h, p.title, (v) => S.setParam(f, "title", v), { cls: "atd-title atd-grow-in" });
    const up = p.parentPath && D.byPath[p.parentPath]; /* 0.10.1: child → its parent; an ignored parent link says why */
    if (up) { const c = h.createSpan({ cls: "atd-chip atd-upchip", text: `↑ ${up.title}`, attr: { title: `Parent project: open ${up.title}`, tabindex: "0", role: "link" } });
      const goUp = () => this.go({ plan: up.file.path, idGraph: false, maxTool: null }); c.onclick = goUp; c.onkeydown = (e) => e.key === "Enter" && goUp(); }
    else if (p.parentErr) h.createSpan({ cls: "atd-chip atd-upmiss", text: "parent not found",
      attr: { title: `parent: ${flat(p.parent)} (${p.parentErr}). Shown as a top-level project; right-click its tile → Set parent… or Remove parent.` } });
    if (p.archived) h.createSpan({ cls: "atd-chip", text: "archived" });
    this.picker(h, "date", p.deadline ? moment(p.deadline).format(DAY) : null, p.deadline ? `⌛ ${moment(p.deadline).format("D MMM")} · ${daysTo(p.deadline)}d` : "⌛ forecast date",
      (v) => S.setParam(f, "deadline", v), "atd-goal-d");
    this.ico(h, "image", p.cover ? "Change cover" : "Add cover", () => this.pickCover(f), "atd-hico");
    const vb = h.createEl("button", { cls: "atd-tool atd-views", attr: { "aria-haspopup": "menu", title: "Add or remove views on this card" } }); setIcon(vb.createSpan("atd-icog"), "layout-grid"); vb.createSpan({ text: "Views" });
    vb.onclick = (e) => this.viewsMenu(e, p);
    const menu = this.ico(h, "ellipsis", "More: cover · archive / restore · delete · open note", () => {}, "atd-hico"); menu.onclick = (e) => { e.stopPropagation(); this.planMenu(p).showAtMouseEvent(e); };
    const ct = body.createDiv("atd-contract"); ct.createSpan({ cls: "atd-sub", text: "Done when" });
    this.ie(ct, p.contract, (v) => S.setParam(f, "contract", v), { cls: "atd-grow-in", ph: "define the completion contract: measurable end state" });
    if (p.children?.length && !this.ui.maxTool) this.subStrip(body, D, p); /* a maximised panel keeps the whole body */
    LATER_TOOLS = this.app.plugins.plugins["obsidian-kanban"] ? [] : ["kanban"];
    const tools = this.toolsFor(p), u = this.ui, tl = tools.has("timeline"), extras = VIEWS.map(([id]) => id).filter((id) => tools.has(id) && !LATER_TOOLS.includes(id));
    const mt = ["tasks", "notes", "row2", ...extras].includes(u.maxTool) ? u.maxTool : null, show = (id) => !mt || mt === id;
    const lay = body.createDiv("atd-planlay" + (mt ? " is-max" : ""));
    /* each panel: the expand icon or a click on its empty area maximises it; again restores the layout */
    const panel = (host, id, title, sub) => {
      if (!show(id)) return null; const c = this.card(host, title, "atd-panel", sub), fn = () => this.go({ maxTool: mt ? null : id });
      this.ico(c.querySelector(".atd-ch"), mt ? "minimize-2" : "maximize-2", mt ? "Restore panels" : "Expand panel", fn); this.expandable(c, fn); return c;
    };
    let c;
    const r1 = (show("tasks") || show("notes")) && lay.createDiv("atd-prow atd-prow1");
    if ((c = r1 && panel(r1, "tasks", "Tasks"))) {
      const tasks = this.planTasks(D, p);
      const open = tasks.filter((t) => !t.checked).sort((a, b) => sortRank(a) - sortRank(b) || (a.due || "9").localeCompare(b.due || "9")), done = tasks.filter((t) => t.checked);
      this.list(c, [...open, ...(done.length ? [{ sep: `Done · ${done.length}` }, ...done.slice(-5)] : [])], (el, t) => (t.sep ? el.createDiv({ cls: "atd-sep", text: t.sep }) : this.taskRow(el, t, { noArea: true, ctxLabel: false })), "plan tasks");
      this.taskAdder(c, "+ task   @fri @18:00 !", (v, rec) => S.writeTask(f, p.kind === "goal" ? "Steps" : "Tasks", expandCapture(v) + ` #${p.kind}`, rec, [f.path]));
    }
    if ((c = r1 && panel(r1, "notes", "Notes", "the note's own text"))) {
      this.ico(c.querySelector(".atd-ch"), "file-pen", "Edit the whole note", () => this.openPath(f.path), "atd-notes-ed");
      const box = c.createDiv("atd-pnotes markdown-rendered");
      this.app.vault.cachedRead(f).then((src) => { const t = planNotes(src); if (!t) box.createDiv({ cls: "atd-empty", text: "No text outside the panels yet." }); else MarkdownRenderer.render(this.app, t, box, f.path, this); });
      box.onclick = (e) => { const l = e.target.closest("a.internal-link"); if (l) { e.preventDefault(); e.stopPropagation(); const g = this.app.metadataCache.getFirstLinkpathDest(l.getAttr("data-href"), f.path); if (g) this.openPath(g.path); } };
      this.adder(c, "+ note", async (v) => { await S.addLine(f, "Notes", `- ${v}`); await S.log("note.add", v, { ctx: [f.path] }); });
    }
    if ((c = panel(lay, "row2", tl ? "Timeline" : "Milestones", tl ? "milestones on the way to the deadline" : `${p.milestones.filter((m) => m.checked).length}/${p.milestones.length}`))) {
      c.addClass("atd-prow2"); const sw = createDiv({ cls: "atd-seg atd-mswitch", attr: { role: "tablist", "aria-label": "Milestones or Timeline" } }); c.querySelector(".atd-ch .atd-title").after(sw);
      [["milestones", "Milestones", "milestone"], ["timeline", "Timeline", "git-commit-horizontal"]].forEach(([id, l, ic]) => { const on = (id === "timeline") === tl;
        const b = sw.createEl("button", { cls: on ? "is-active" : "", attr: { role: "tab", "aria-selected": String(on) } }); setIcon(b.createSpan("atd-jico"), ic); b.createSpan({ text: l });
        b.onclick = (e) => { e.stopPropagation(); if (!on) this.toggleTool(p, "timeline", id === "timeline"); }; });
      c.querySelector(".atd-ch .atd-title").remove();
      if(p.kind==='project'){
        const current=require('./planning.cjs').phases(p.milestones,S.today()).current;
        const phases=c.querySelector('.atd-ch').createEl('button',{cls:'su-phase-open',text:current?`Phase · ${current}`:'Phases'});
        phases.onclick=e=>{e.stopPropagation();this.phaseBoard(p)};
      }
      if (tl) this.timelinePanel(c, p);
      else {
        this.list(c, p.milestones, (el, m) => {
          const r = el.createDiv("atd-row atd-ms" + (m.checked ? " is-done" : "")); this.cb(r, m.checked, () => p.kind==='project'&&!m.checked?this.signMilestone(p,m):S.toggleMilestone(p, m));
          const tx = r.createDiv({ cls: "atd-tx", text: m.text }); r.createSpan({ cls: "atd-sub atd-mslast", text: m.history.length ? m.history[m.history.length - 1] : "" });
          if(m.phase)tx.createSpan({cls:'atd-chip',text:m.phase});
          if (m.due) r.createSpan({ cls: "atd-chip" + (m.due < S.today() && !m.checked ? " is-late" : ""), text: m.checked ? moment(m.due).format("D MMM") : relDay(m.due) });
          tx.onclick = () => { this.ui.ms = this.ui.ms === m.raw ? null : m.raw; this.render(); };
          if (this.ui.ms === m.raw) { const hx = el.createDiv("atd-mshist"); m.history.forEach((x) => hx.createDiv({ cls: "atd-sub", text: x }));
            const status = this.adder(hx, "+ status note (e.g. at-risk · waiting for TA)", async (v) => {
              try { await S.milestoneNote(p, m, v); }
              catch (e) { if (!status.value) status.value = v; new Notice(e.message); }
            }, "atd-add-sm"); }
        }, "milestones");
        this.adder(c, "+ milestone   @2026-12-20", async (v) => { await S.addLine(f, "Milestones", `- [ ] ${expandCapture(v)}`); await S.log("milestone.add", v, { ctx: [f.path] }); });
      }
    }
    const r3 = extras.some(show) && lay.createDiv("atd-panels"); if (r3) r3.style.setProperty("--n", String(Math.max(1, extras.filter(show).length)));
    const x3 = (id) => r3 && extras.includes(id); /* row 3 holds only the extras chosen in the Views menu */
    if ((c = x3("kanban") && panel(r3, "kanban", "Kanban", p.board ? "" : "no board yet"))) this.kanbanPanel(c, p);
    if ((c = x3("artifacts") && panel(r3, "artifacts", p.kind === "project" ? "Resources" : "Artifacts", "evidence and outputs · links open in the centre"))) {
      this.list(c, p.artifacts, (el, a) => { const r = el.createDiv("atd-row"); const box = r.createDiv("atd-tx atd-mdx-inline"); MarkdownRenderer.render(this.app, a.text, box, f.path, this);
        box.onclick = (e) => { const l = e.target.closest("a.internal-link"); if (l) { e.preventDefault(); e.stopPropagation(); this.openArtifact(p, a, l.getAttr("data-href")); } };
        this.del(r, async () => { await S.replaceLine(f, a.raw, a.line, null); await S.log("artifact.remove", a.text, { ctx: [f.path] }); }); }, "artifacts");
      this.adder(c, "+ [[note]] or link · what it proves", async (v) => { await S.addLine(f, p.kind === "project" ? "Resources" : "Artifacts", `- ${v}`); await S.log("artifact.add", v, { ctx: [f.path] }); });
    }
    if ((c = x3("log") && panel(r3, "log", "Log", "this plan's copy of the activity log"))) this.list(c, [...p.logLines].reverse(), (el, l) => this.logRow(el, l), "log entries");
    if ((c = x3("gantt") && panel(r3, "gantt", "Gantt", "dated tasks and milestones · ⏳/➕ start → 📅 due"))) this.ganttPanel(c, p, D);
    if ((c = x3("nnl") && panel(r3, "nnl", "Now · Next · Later", "open tasks by when they need you"))) this.nnlPanel(c, p, D);
  }
  openArtifact(p, a, href) {
    const lt = href || (a.text.match(/\[\[([^\]|#]+)/) || [])[1]; if (!lt) return;
    const f = this.app.metadataCache.getFirstLinkpathDest(lt, p.file.path); if (f) this.openPath(f.path); else new Notice(`Missing: ${lt}`);
  }
  logRow(el, l) {
    const m = l.match(/^(?:(\d{4}-\d{2}-\d{2}) )?(\d{2}:\d{2}):\d{2} · (ev-\w+) · ([\w.]+) · (.*)$/), r = el.createDiv("atd-logrow");
    if (!m) { r.createSpan({ text: l }); return; }
    const [, day, at, id, action, rest] = m, kind = action.split(".")[0];
    r.createSpan({ cls: "atd-agd", text: day ? `${moment(day).format("D MMM")} ${at}` : at });
    r.createSpan({ cls: `atd-logk is-${kind}`, text: action, attr: { title: id } });
    r.createSpan({ cls: "atd-tx", text: rest, attr: { title: rest } });
  }

  /* STUDY (0.8): home = course tiles · course = topic tiles + course introduction note ·
     topic = subtopic milestone line + topic note + practice · subtopic = milestone line + its note + practice.
     The note is the page (centre editor embed); practice is a collapsed pane at the bottom. */
  studyPage() { const u = this.ui; return u.root === "academics" && !u.list && !u.log && !!(u.courseOpen || u.topic); }
  studyNotePath(D) {
    const u = this.ui, tp = u.topic && Object.values(D.courses).flatMap((c) => c.topics).find((t) => t.file.path === u.topic);
    if (tp) return u.sub && this.S.file(u.sub) ? u.sub : tp.file.path;
    const c = u.courseOpen && D.courses[u.courseOpen]; return c?.file?.path || null;
  }
  vStudy(body, D) {
    const S = this.S, u = this.ui, courses = Object.values(D.courses);
    const tp = u.topic && courses.flatMap((c) => c.topics).find((t) => t.file.path === u.topic);
    const co = tp ? D.courses[tp.course] : u.courseOpen && D.courses[u.courseOpen];
    if (!co) return this.studyHome(body, D, courses);
    if (!tp) return this.coursePage(body, D, co);
    const sub = u.sub ? tp.subs.find((s) => S.subPath(tp, s) === u.sub) : null;
    if (u.sub && !sub) u.sub = null;
    this.milestones(body, tp, sub);
    const path = sub ? u.sub : tp.file.path;
    this.pageNote(body, path);
    this.practice(body, sub ? (D.subNotes[path] || { file: S.file(path), practice: [] }) : tp, `${tp.course}/${tp.name}${sub ? "/" + sub.text : ""}`);
  }
  pageNote(body, path) { this.ui.note = path; if (!this.renderNote(body, false)) body.createDiv({ cls: "atd-empty", text: `No note at ${path}.` }); }
  studyHome(body, D, courses) {
    const S = this.S, grid = body.createDiv("atd-tiles atd-courses");
    courses.forEach((c) => {
      const t = grid.createDiv({ cls: "atd-tile atd-course", attr: { tabindex: "0", role: "button" } }), pr = S.courseProgress(c), open = () => this.go({ courseOpen: c.name, topic: null, sub: null });
      this.cover(t, { cover: c.cover, file: c.file || { path: `${S.P.knowledge}/${c.name}` }, title: c.name });
      const o = t.createDiv("atd-tile-o"), top = o.createDiv("atd-tile-top");
      const ci = top.createSpan("atd-sym atd-icog"); ci.style.setProperty("--ih", 290); setIcon(ci, "book-open");
      if (c.exam) top.createSpan({ cls: "atd-chip" + (daysTo(c.exam) < 14 ? " is-late" : ""), text: `exam ${relDay(c.exam)}` });
      o.createDiv({ cls: "atd-tile-t", text: c.name });
      o.createDiv({ cls: "atd-sub", text: `${c.topics.length} topic${c.topics.length === 1 ? "" : "s"} · ${Math.round(pr * 100)}% of subtopics` });
      const bar = o.createDiv("atd-bar"); bar.createDiv("atd-fill").style.width = `${pr * 100}%`;
      t.onclick = open; t.onkeydown = (e) => e.key === "Enter" && open();
      t.oncontextmenu = (e) => { e.preventDefault(); const m = new Menu(); m.addItem((i) => i.setTitle("Open").setIcon("arrow-right").onClick(open));
        m.addItem((i) => i.setTitle("Set cover…").setIcon("image").onClick(() => this.courseCover(c))); m.showAtMouseEvent(e); };
    });
    const n = grid.createDiv("atd-tile atd-tile-new atd-course-new"), o = n.createDiv("atd-tile-o");
    o.createDiv({ cls: "atd-sub", text: "New course" });
    const add=o.createDiv('su-quick-course');
    const input=this.adder(add,'course name, Enter',async name=>{
      input.disabled=true;try{await this.newCourse(name)}finally{input.disabled=false}
    },'atd-add-sm');
    input.setAttribute('aria-label','Course name · Enter for quick creation');
    this.action(add,'course-new','sliders-horizontal','Set up course with options',()=>this.courseSetup(null,input.value));
    require('./today.cjs').dueList(this,body,this.duePer(D).academics,'study tasks');
    const tray=this.S.file(this.S.P.kb+'/Study tray');
    if(tray instanceof TFolder)for(const f of tray.children)if(f.extension==='md')grid.createEl('button',{cls:'su-record',text:'Unassigned · '+f.basename}).onclick=()=>this.showNote(f);
  }
  coursePage(body, D, c) {
    const S = this.S;
    if(c.file)this.focusBreakdown(body,D,c.file.path);
    if (!c.file) body.createEl('button',{text:'Create course overview'}).onclick=()=>this.wr(S.ensure(`${S.P.knowledge}/${c.name}/${c.name}.md`, courseBody()));
    const h = body.createDiv("atd-crow atd-study-h"), pr = S.courseProgress(c);
    h.createSpan({ cls: "atd-sub", text: `${c.topics.length} topics · ${Math.round(pr * 100)}% of subtopics` });
    if (c.code) h.createSpan({ cls: "atd-sub", text: c.code });
    if (c.exam) h.createSpan({ cls: "atd-chip" + (daysTo(c.exam) < 14 ? " is-late" : ""), text: `exam ${relDay(c.exam)}` });
    h.createDiv("atd-spacer");
    const syl = S.file(`${S.P.knowledge}/${c.name}/Syllabus.md`);
    if(syl instanceof TFile)this.action(h,'syllabus','scroll-text','Open course syllabus',()=>this.showNote(syl));
    this.action(h,'index','list-tree',syl?'View current course index':'View syllabus and course index',()=>this.courseIndex(c));
    h.createSpan({ cls: "atd-link atd-sub", text: c.cover ? "change cover" : "add cover" }).onclick = () => this.courseCover(c);
    if(c.file)this.courseTools(body.parentElement.querySelector('.atd-head'),c);
    const row = body.createDiv("atd-ttiles");
    c.topics.forEach((t, i) => {
      const el = row.createDiv({ cls: "atd-ttile", attr: { tabindex: "0", role: "button", title: "Open topic · drag to reorder" } }), go = () => this.go({ topic: t.file.path, course: c.name, sub: null, q: null });
      el.createDiv({ cls: "atd-ttile-t", text: t.name });
      el.createDiv({ cls: "atd-sub", text: `${t.subs.filter((s) => s.checked).length}/${t.subs.length} subtopics · ${t.practice.filter((q) => q.checked).length}/${t.practice.length} practice` });
      const bar = el.createDiv("atd-bar"); bar.createDiv("atd-fill").style.width = `${t.progress * 100}%`;
      el.onclick = go; el.onkeydown = (e) => e.key === "Enter" && go();
      this.dragSort(el, "topic:" + c.name, i, (a, b) => S.moveTopic(c, a, b));
    });
    const add = row.createDiv("atd-ttile atd-ttile-new"); this.adder(add, "+ topic", (v) => this.wr(this.newTopic(c, v)), "atd-add-sm");
    /* course tasks: `## Tasks` lines in the course's notes (see Store.courseTasks); the adder writes to the course note */
    const ct = D.tasks.filter((t) => t.course === c.name), open = ct.filter((t) => !t.checked).sort((a, b) => sortRank(a) - sortRank(b) || (a.due || a.sched || "9").localeCompare(b.due || b.sched || "9"));
    const tc = this.card(body, "Tasks", "atd-ctasks", `${open.length} open`);
    this.list(tc, open, (el, t) => this.taskRow(el, t, { noArea: true, ctxLabel: false }), "course tasks");
    if(!c.file)return;
    this.taskAdder(tc, "+ task   @fri @18:00 !", (v, rec) => S.writeTask(c.file, "Tasks", expandCapture(v), rec, []));
    this.pageNote(body, c.file.path);
  }
  /* subtopics as a milestone line: dot = done, name = open its note, drag = reorder (lines move in the topic note) */
  milestones(body, tp, sub) {
    const S = this.S, line = body.createDiv("atd-mline");
    const intro = line.createDiv({ cls: "atd-ms atd-ms-intro" + (sub ? "" : " is-cur"), attr: { tabindex: "0", role: "button", title: "Topic introduction" } });
    intro.createSpan({ cls: "atd-ms-dot" }); intro.createSpan({ cls: "atd-ms-t", text: tp.name });
    intro.onclick = () => this.go({ sub: null }); intro.onkeydown = (e) => e.key === "Enter" && this.go({ sub: null });
    tp.subs.forEach((s, i) => {
      const n = line.createDiv({ cls: "atd-ms" + (s.checked ? " is-done" : "") + (s === sub ? " is-cur" : "") + (S.file(S.subPath(tp, s)) ? " has-note" : ""), attr: { title: `${s.text} · drag to reorder` } });
      const d = n.createSpan({ cls: "atd-ms-dot", attr: { tabindex: "0", role: "checkbox", "aria-checked": String(s.checked), title: s.checked ? "Mark not done" : "Mark done" } });
      const tog = (e) => { e.stopPropagation(); S.toggleLine(tp.file, s.raw, s.line).then(() => S.log(s.checked ? "subtopic.reopen" : "subtopic.done", `${tp.course}/${tp.name}: ${s.text}`)); };
      d.onclick = tog; d.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && tog(e);
      const t = n.createSpan({ cls: "atd-ms-t", text: s.text, attr: { tabindex: "0", role: "link" } });
      t.onclick = () => this.openSub(tp, s); t.onkeydown = (e) => e.key === "Enter" && this.openSub(tp, s);
      this.dragSort(n, "sub:" + tp.file.path, i, (a, b) => S.moveSub(tp, a, b));
    });
    const add = line.createDiv("atd-ms atd-ms-add"); this.adder(add, "+ subtopic", (v) => this.wr(S.addLine(tp.file, "Subtopics", `- [ ] ${v}`)), "atd-add-sm");
    line.createSpan({ cls: "atd-sub atd-ms-pr", text: `${tp.subs.filter((s) => s.checked).length}/${tp.subs.length}` });
  }
  /* HTML5 drag within one group; the drop target's index is the new position */
  dragSort(el, group, i, move) {
    el.draggable = true;
    el.ondragstart = (e) => { this.sortDrag = { group, i }; e.dataTransfer?.setData("text/plain", group); el.addClass("is-drag"); };
    el.ondragend = () => { el.removeClass("is-drag"); this.sortDrag = null; };
    el.ondragover = (e) => { if (this.sortDrag?.group === group) { e.preventDefault(); el.addClass("is-over"); } };
    el.ondragleave = () => el.removeClass("is-over");
    el.ondrop = async (e) => { e.preventDefault(); el.removeClass("is-over"); const d = this.sortDrag; this.sortDrag = null; if (d?.group === group && d.i !== i) { await move(d.i, i); this.S.dirty = true; await this.render(); } };
  }
  /* practice pane: collapsed bar at the bottom; open = question list; each question opens to answer + remarks */
  practice(body, src, label) {
    const S = this.S, u = this.ui, open = !!u.pracOpen, f = src.file;
    const p = body.createDiv("atd-prac" + (open ? " is-open" : "")), h = p.createDiv({ cls: "atd-prac-h", attr: { tabindex: "0", role: "button", "aria-expanded": String(open) } });
    setIcon(h.createSpan("atd-prac-chev"), open ? "chevron-down" : "chevron-right"); h.createSpan({ cls: "atd-title", text: "Practice" });
    h.createSpan({ cls: "atd-sub", text: `${src.practice.filter((q) => q.checked).length}/${src.practice.length} solved` });
    const tog = () => this.go({ pracOpen: !open }); h.onclick = tog; h.onkeydown = (e) => e.key === "Enter" && tog();
    if (!open || !f) return;
    const list = p.createDiv("atd-prac-list");
    this.adder(list, "+ question, Enter", (v) => this.wr(S.addLine(f, "Practice", `- [ ] ${v}`)), "atd-add-sm");
    if (!src.practice.length) list.createDiv({ cls: "atd-empty", text: "No questions yet. Each one gets its own answer and remarks." });
    src.practice.forEach((q) => {
      const qo = u.qOpen === q.text, r = list.createDiv("atd-q2" + (qo ? " is-open" : "") + (q.checked ? " is-done" : ""));
      const qh = r.createDiv("atd-q2-h");
      this.cb(qh, q.checked, () => S.toggleLine(f, q.raw, q.line).then(() => S.log(q.checked ? "practice.reopen" : "practice.solved", `${label}: ${q.text}`)));
      const tx = qh.createDiv({ cls: "atd-tx atd-q2-t", text: q.text, attr: { tabindex: "0", role: "button", "aria-expanded": String(qo) } });
      const flip = () => this.go({ qOpen: qo ? null : q.text }); tx.onclick = flip; tx.onkeydown = (e) => e.key === "Enter" && flip();
      if (q.answer.length) qh.createSpan({ cls: "atd-chip", text: "A", attr: { title: "Has an answer" } });
      q.remarks.forEach((m) => qh.createSpan({ cls: `atd-rdot is-${m.kind}`, attr: { title: `${m.kind}: ${m.text}` } }));
      this.del(qh, () => this.wr(S.delQ(f, q)), "Delete question");
      if (!qo) return;
      const b = r.createDiv("atd-q2-b");
      const ta = b.createEl("textarea", { cls: "atd-pad", attr: { placeholder: "Answer: cold attempt first. Saved under the question in the note." } });
      ta.value = q.answer.join("\n"); ta.onblur = () => { if (ta.value.trim() !== q.answer.join("\n").trim()) S.setAnswer({ file: f }, q, ta.value).catch((e) => new Notice(`Answer not saved: ${e.message}. Your text: ${ta.value}`, 0)); };
      const rm = b.createDiv("atd-rmks"); rm.createDiv({ cls: "atd-band-k", text: "Remarks" });
      q.remarks.forEach((m) => { const x = rm.createDiv(`atd-rmk is-${m.kind}`); x.createSpan({ cls: "atd-rmk-k", text: m.kind }); x.createSpan({ cls: "atd-tx", text: m.text }); this.del(x, () => this.wr(S.delRemark(f, q, m))); });
      const ad = rm.createDiv("atd-rmk-add"), kind = u.rk || "learning";
      REMARKS.forEach((k) => { const c = ad.createSpan({ cls: `atd-chip atd-rmk-kind is-${k}` + (k === kind ? " is-on" : ""), text: k, attr: { role: "radio", "aria-checked": String(k === kind) } }); c.onclick = () => this.go({ rk: k }); });
      this.adder(ad, `${kind}: one line, Enter`, (v) => this.wr(S.addRemark(f, q, kind, v).then(() => S.log("practice.remark", `${label}: ${kind}: ${v}`))), "atd-grow-in");
    });
  }
  /* Study writes re-render at once: an adder input or the page editor may hold focus, which would defer the refresh */
  async wr(p) { await p; this.S.dirty = true; await this.render(); }
  async openSub(tp, s) { const f = await this.S.subNote(tp, s); this.S.dirty = true; this.go({ topic: tp.file.path, course: tp.course, sub: f.path, q: null }); }
  courseSetup(c=null,initialName=''){
    const fm=c?this.S.fm(c.file):{};
    const fields=c?[]:[['name','Course name','text',initialName,true],['outline','Personal outline or syllabus excerpt','area'],['syllabus','Supplied syllabus · optional', [['','No file'],...this.app.vault.getFiles().filter(f=>['pdf','md'].includes(f.extension)).map(f=>[f.path,f.path])]]];
    fields.push(['context','Context',['Self-study','Institution','Online','Exam preparation'],fm.context||'Self-study'],['term','Institution / programme / term','text',fm.term],['lectures','Lecture timeline',['Off','Online','Offline','Mixed'],fm.lectures||'Off'],['grading','Grading policy · blank means unknown','area',fm.grading],['reviews','Allow explicit review tasks in Routine','checkbox',fm.reviews===true]);
    this.sheet(c?`Configure · ${c.name}`:'Initialize course',fields,c?'Apply':'Create course',async d=>{
      const settings={context:d.context,term:d.term,lectures:d.lectures,grading:d.grading,reviews:d.reviews};
      if(!c)return this.newCourse(d.name,settings,d.outline,d.syllabus);
      if(c.file===this.noteEmbed?.atdFile)await this.closeNote();
      await require('./workflow.cjs').update(this.S,c.file,props=>Object.assign(props,settings));
      this.S.dirty=true;await this.render();
    },'Lecture events never imply attendance or mastery. Hiding a timeline keeps its history. No automatic calendar entries or grades.');
  }
  async newCourse(value,settings={},outline='',syllabus=''){
    const name=value.trim(),S=this.S,dir=`${S.P.knowledge}/${name}`,path=`${dir}/${name}.md`;
    if(!name||name!==safeName(name)||/[. ]$/.test(name)||/^(syllabus|con|aux|nul|prn|com\d|lpt\d)(\.|$)/i.test(name)||name in Object.prototype)throw Error('Choose a valid, unreserved course name.');
    if(S.file(dir)||await this.app.vault.adapter.exists(dir))throw Error('Course folder already exists. Open the existing course instead.');
    const source=syllabus?S.file(syllabus):null;
    if(syllabus&&!(source instanceof TFile))throw Error('Syllabus unavailable.');
    const properties=Object.entries(settings).map(([k,v])=>`${k}: ${JSON.stringify(v)}`).join('\n');
    const text=courseBody().replace('code:',()=>`sutra_id: ${crypto.randomUUID()}\n${properties}\ncode:`)+'\n'+(source?'Syllabus: '+this.app.fileManager.generateMarkdownLink(source,path)+'\n\n':'')+'## Outline\n'+outline+'\n';
    await this.app.vault.createFolder(dir);
    const file=await this.app.vault.create(path,text);
    try{await S.log('course.create',name,{ctx:[file.path]})}
    catch(err){new Notice(`Course created, but Activity logging failed: ${err.message}`)}
    S.dirty=true;await S.load();
    this.goRoot('academics',{courseOpen:name});return file;
  }
  async openRecord(file){
    this.S.dirty=true;await this.showNote(file);
  }
  async courseIndex(c){
    const {path,text}=this.S.courseIndex(this.S.data,c),m=new Modal(this.app);
    m.modalEl.addClass('su-dialog','su-index-modal');m.titleEl.setText(`${c.name} · Course index`);
    const actions=m.contentEl.createDiv('su-buttons');
    if(!this.S.file(path)){
      const create=actions.createEl('button',{text:'Save syllabus snapshot',cls:'su-save-syllabus'});
      create.onclick=async()=>{
        create.disabled=true;
        try{await this.app.vault.create(path,text);m.close();this.S.dirty=true;await this.render()}
        catch(err){new Notice(`Snapshot not saved: ${err.message}`);create.disabled=false}
      };
    }
    actions.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>m.close();
    const content=m.contentEl.createDiv('markdown-rendered'),owner=new Component();
    owner.load();m.onClose=()=>owner.unload();m.open();
    await MarkdownRenderer.render(this.app,text.slice(text.indexOf('## Topics')),content,path,owner);
  }
  courseTools(header,c){
    const fm=this.S.fm(c.file),mode=fm.lectures||'Off',bar=header.createDiv('su-course-tools');
    this.action(bar,'attempt','pencil-line','Log attempt',()=>this.attemptForm(c));
    this.action(bar,'revision','calendar-clock','Revision queue',()=>require('./desk.cjs').revision(this,c).catch(e=>new Notice(e.message)));
    if(mode!=='Off')this.action(bar,'lecture','presentation',`Record lecture · ${mode}`,()=>this.lectureForm(c,mode));
    this.action(bar,'history','history','Study history',()=>this.courseHistory(c,mode));
    this.action(bar,'grades','calculator','Assessments and grading policy',()=>this.gradebook(c));
    this.action(bar,'semester','graduation-cap','Semester and GPA',()=>require('./planning.cjs').semester(this,c));
    this.action(bar,'settings','settings-2',`Configure course · ${fm.context||'Self-study'}`,()=>this.courseSetup(c));
  }
  assessmentValues(d){
    const number=(v,label,optional)=>{
      if(optional&&(v==null||v===''))return null;
      if(!['string','number'].includes(typeof v)||!/^\d+(?:\.\d{1,4})?$/.test(String(v))||Number(v)>1e9)throw Error(`Invalid ${label}. Use nonnegative numbers with up to four decimal places.`);
      return Number(v);
    };
    const score=number(d.score,'score',true),maximum=number(d.maximum,'maximum'),weight=number(d.weight,'weight',true);
    if(!maximum||score>maximum)throw Error('The maximum must be positive and at least the score.');
    if(weight>100)throw Error('Weight must be between 0 and 100.');
    return {score,maximum,weight};
  }
  async gradebook(c,initial='record'){
    const {getFrontMatterInfo,parseYaml,stringifyYaml}=require('obsidian');
    const items=[];
    for(const file of this.sessionFiles(c)){
      const src=await this.app.vault.read(file),info=getFrontMatterInfo(src);
      if(!info.exists||!info.frontmatter.includes('sutra_kind'))continue;
      const data=parseYaml(info.frontmatter);
      if(data?.sutra_kind==='assessment')items.push({file,src,info,data});
    }
    const m=new Modal(this.app);m.modalEl.addClass('su-dialog','su-gradebook');m.titleEl.setText(`${c.name} · Assessments`);
    const root=m.contentEl,policy=this.S.fm(c.file).grading;
    root.createDiv({cls:'su-hint',text:policy?String(policy):'No grading policy specified. Relative grades are unknown.'});
    const bar=root.createDiv('su-buttons'),mode=bar.createEl('select',{attr:{'aria-label':'Calculation preview'}});
    for(const [value,text] of [['record','Recorded marks'],['weighted','Weighted preview'],['points','Total points preview']])mode.createEl('option',{value,text});
    mode.value=initial;
    const summary=root.createDiv({cls:'su-grade-summary',attr:{role:'status'}}),list=root.createDiv();
    const edit=item=>{
      const d=item?.data||{};
      this.sheet(item?'Update assessment':'Add assessment',[
        ['kind','Type',['Assignment','Lab','Quiz','Exam','Project','Other'],d.kind||'Assignment'],['title','Title','text',d.title||'',true],['due','Due date · reference only','date',d.due||''],['maximum','Maximum marks','text',d.maximum??100,true],['score','Marks · blank if not graded','text',d.score??''],['weight','Weight (%) · optional','text',d.weight??'']
      ],'Save',async values=>{
        const data={...d,...values,...this.assessmentValues(values),sutra_kind:'assessment',id:d.id||crypto.randomUUID()};
        const header=`---\n${stringifyYaml(data).trimEnd()}\n---\n`;
        if(item)await this.S.change(item.file,current=>{
          if(current!==item.src)throw Error('Assessment changed. Cancel and reopen before saving.');
          return header+current.slice(item.info.contentStart);
        });
        else await this.S.createNote(this.recordDir(c),values.title,header+'\n## Feedback\n');
        this.S.dirty=true;m.close();await this.gradebook(c,mode.value);
      },'Saved in this course only. No calendar entries or tasks are created.');
    };
    bar.createEl('button',{text:'Add assessment',cls:'mod-cta su-add-assessment'}).onclick=()=>edit();
    bar.createEl('button',{text:'Close',cls:'su-close'}).onclick=()=>m.close();
    items.sort((a,b)=>String(a.data.due||'9999').localeCompare(String(b.data.due||'9999')));
    for(const item of items){
      const d=item.data,b=list.createEl('button',{cls:'su-assessment'});
      b.createSpan({text:`${d.kind} · ${d.title}`});b.createSpan({text:`${d.score==null||d.score===''?'Missing':d.score} / ${d.maximum}`});
      b.createSpan({cls:'su-hint',text:[d.due,d.weight!=null&&d.weight!==''?`${d.weight}% weight`:'No weight'].filter(Boolean).join(' · ')});b.onclick=()=>edit(item);
    }
    mode.onchange=()=>{
      const say=text=>summary.setText(text);
      if(!items.length)return say('Add a lab, assignment or exam to start.');
      try{
        const rows=items.map(i=>this.assessmentValues(i.data)),pending=rows.filter(x=>x.score===null);
        if(mode.value==='record')return say(`${rows.length-pending.length} graded · ${pending.length} missing`);
        const weighted=mode.value==='weighted',total=rows.reduce((a,x)=>a+x.maximum,0);
        if(weighted&&(rows.some(x=>x.weight===null)||rows.reduce((a,x)=>a+Math.round(x.weight*10000),0)!==1000000))return say('Enter every weight and make the total exactly 100% to preview.');
        const share=x=>weighted?x.weight:x.maximum*100/total;
        const low=rows.reduce((a,x)=>a+(x.score??0)/x.maximum*share(x),0),high=low+pending.reduce((a,x)=>a+share(x),0);
        const value=pending.length?`${low.toFixed(2)}–${high.toFixed(2)}% · ${pending.length} missing`:`${low.toFixed(2)}%`;
        say(value+' · '+(weighted?'Σ (marks ÷ maximum × weight)':'Σ marks ÷ Σ maximum × 100')+' · listed items only');
      }catch(e){say(e.message)}
    };mode.onchange();m.open();
  }
  recordDir(c){return `${this.S.P.knowledge}/${c.name}/Sessions`}
  sessionFiles(c){return (this.S.file(this.recordDir(c))?.children||[]).filter(f=>f instanceof TFile&&f.extension==='md').sort((a,b)=>b.stat.mtime-a.stat.mtime)}
  courseHistory(c,mode){
    const m=new Modal(this.app);m.modalEl.addClass('su-dialog');m.titleEl.setText(`${c.name} · History`);
    for(const [key,title] of [['problem','Independent study'],['concept','Cited concepts'],['lecture','Lectures']]){
      if(key==='lecture'&&mode==='Off')continue;
      const records=this.sessionFiles(c).filter(f=>this.S.fm(f).sutra_kind===key);
      m.contentEl.createEl('h4',{text:`${title} · ${records.length}`});
      for(const f of records){const b=m.contentEl.createEl('button',{cls:'su-record',text:f.basename});b.onclick=()=>{m.close();this.openRecord(f)}}
    }
    m.contentEl.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>m.close();m.open();
  }
  lectureForm(c,mode){
    const formats=mode==='Mixed'?['Online','Offline']:[mode];
    this.sheet('Record lecture',[
      ['day','Session date','date',this.S.today(),true],['format','Teaching mode',formats,formats[0]],['attendance','Your account',['Not recorded','Attended','Missed','Partial'],'Not recorded'],['title','Session title','text','',true],['spans','Topics and spans · one per line','area'],['source','Notes, recording or page link']
    ],'Save event',async d=>{
      const file=await this.S.createNote(this.recordDir(c),d.day+' '+d.title,`---\nsutra_kind: lecture\n---\n# ${d.title}\n\n${d.day} · ${d.format} · ${d.attendance}\n\n## Coverage\n${d.spans}\n\n## Source\n${d.source}\n`);
      await this.openRecord(file);
    });
  }
  attemptForm(c,retry=''){
    const files=this.sessionFiles(c),problems=files.filter(f=>this.S.fm(f).sutra_kind==='problem');
    const fields=[['retry','Problem',[['','New problem'],...problems.map(f=>[f.path,f.basename])],retry],['title','New problem · question or ID'],['source','Source, edition, page / question or handwritten reference'],['concept','Cited concept',[['','No concept'],...files.filter(f=>this.S.fm(f).sutra_kind==='concept').map(f=>[f.path,f.basename])]],['answer','Your attempt','area','',true],['help','Work mode',['Attempted','Assisted','Independent'],'Attempted'],['checked','Checked against a solution','checkbox'],['confidence','Confidence',['Unknown','Low','Medium','High'],'Unknown'],['reflection','Mistakes or next step','area']];
    if(this.S.fm(c.file).reviews===true)fields.push(['review','Schedule one review · optional','date']);
    this.sheet('Practice · dated attempt',fields,'Save attempt',async d=>{
      let file=problems.find(f=>f.path===d.retry);
      if(!file){
        if(!d.title)throw Error('Enter a question or choose a previous problem.');
        if(problems.some(f=>f.basename===safeName(d.title)))throw Error('Choose the existing problem for a retry.');
        file=await this.S.createNote(this.recordDir(c),d.title,`---\nsutra_kind: problem\nproblem_id: ${crypto.randomUUID()}\n---\n# ${d.title}\n`);
      }
      const concept=files.find(f=>f.path===d.concept),link=concept?this.app.fileManager.generateMarkdownLink(concept,file.path):'';
      const quote=value=>String(value??'').replace(/\r\n?/g,'\n').replace(/^/gm,'> ');
      const entry=`\n## Attempt · ${moment().format('YYYY-MM-DD HH:mm:ss')}\n${d.help} · ${d.checked?'Checked':'Unchecked'} · Confidence: ${d.confidence}\n\n${quote(d.source)} ${link}\n\n${quote(d.answer)}\n\n${quote('Reflection: '+d.reflection)}\n`;
      await this.S.change(file,src=>{
        const ts=require('./textsafe.cjs');let next=ts.appendBlock(src,'\n'+entry);
        if(d.review)next=require('./revision.cjs').addReview(next,`- [ ] Review [[${file.path}|${file.basename}]] · ${c.name} #sutra-review ⏳ ${d.review}`);
        return next;
      });
      await this.openRecord(file);
    },'Each retry appends to the same problem. Assisted or missed work merits a review; no date is assigned automatically.');
  }
  sendToStudy(f){
    const page=this.currentPage(f),base=this.openRevision,courses=Object.values(this.S.data.courses).filter(c=>c.file);
    if(!base)throw Error('This PDF cannot be revision-checked.');
    const destinations=courses.map(c=>({course:c,path:c.file.path,topics:c.topics.map(t=>({file:t.file,path:t.file.path,name:t.name}))}));
    const {controls}=this.sheet(`Cited concept · page ${page}`,[['course','Destination',[['','Unassigned study tray'],...courses.map(c=>[c.name,c.name])]],['topic','Course topic (optional)',[['','No topic']]],['concept','Concept','text','',true],['meaning','Explain in your own words','area','',true]],'Save concept',async d=>{
      const destination=destinations.find(x=>x.course.name===d.course),c=destination?.course;
      if(d.course&&(!c||this.S.file(destination.path)!==c.file))throw Error('Course changed. Reopen the paper and choose again.');
      const topic=destination?.topics.find(t=>t.path===d.topic);
      if(d.topic&&(!topic||this.S.file(topic.path)!==topic.file))throw Error('Topic changed. Reopen the paper and choose again.');
      const dir=c?this.recordDir(c):this.S.P.kb+'/Study tray';
      if(require('./pdf.cjs').revision(this.pdfPath(f))!==base)throw Error('Source changed. Check the page again.');
      const link=this.app.fileManager.generateMarkdownLink(f,dir+'/concept.md',`#page=${page}`,`${f.basename}, p. ${page}`);
      const note=this.S.file(this.paperNotePath(f));
      const topicLink=topic?'Topic: '+this.app.fileManager.generateMarkdownLink(topic.file,dir+'/concept.md')+'\n\n':'';
      const file=await this.S.createNote(dir,d.concept,`---\nsutra_kind: concept\nsource_revision: ${base}\n---\n# ${d.concept}\n\n${d.meaning}\n\n${topicLink}## Evidence\n${link}\n${note?this.app.fileManager.generateMarkdownLink(note,dir+'/concept.md'):''}\n`);
      this.S.dirty=true;this.goRoot('academics',{courseOpen:c?.name||null,note:file.path});
    },`${f.basename} · page ${page}. This creates a linked note, not another PDF.`);
    controls.course.onchange=()=>{
      const topics=destinations.find(x=>x.course.name===controls.course.value)?.topics||[];
      controls.topic.empty();controls.topic.createEl('option',{value:'',text:'No topic'});
      for(const t of topics)controls.topic.createEl('option',{value:t.path,text:t.name});
      controls.topic.disabled=!topics.length;
    };
    controls.course.onchange();
  }

  async courseCover(c) {
    const f = c.file || await this.S.ensure(`${this.S.P.knowledge}/${c.name}/${c.name}.md`, courseBody());
    this.pickCover(f);
  }
  /* cover = vault image, an uploaded image (stored per Obsidian's attachment setting) or none; saved as frontmatter `cover: "[[path]]"` */
  pickCover(file) {
    new CoverModal(this.app, async (it) => {
      let v = null;
      if (it.up) { v = await this.uploadImage(file.path); if (!v) return; }
      else if (!it.rm) v = `[[${it.path}]]`;
      await this.S.setParam(file, "cover", v);
    }).open();
  }
  uploadImage(src) {
    return new Promise((res) => {
      const inp = createEl("input", { type: "file", attr: { accept: "image/*" } }); inp.style.display = "none"; document.body.appendChild(inp);
      inp.onchange = async () => { const file = inp.files?.[0]; inp.remove(); if (!file) return res(null);
        try {
          const path = await this.app.fileManager.getAvailablePathForAttachment(file.name, src);
          const tf = await require('./toolshelf.cjs').createFresh(this.app.vault,path,await file.arrayBuffer());
          res(`[[${tf.path}]]`);
        } catch(e) { new Notice('Image import failed: '+e.message); res(null); }
      };
      inp.addEventListener("cancel", () => { inp.remove(); res(null); }); inp.click();
    });
  }
  async newTopic(c, v) {
    if (safeName(v).toLowerCase()==='syllabus') throw Error('Syllabus is reserved for the course index. Choose another topic name.');
    return this.S.createNote(`${this.S.P.knowledge}/${c.name}`, v, `---\ncourse: ${JSON.stringify(c.name)}\ntags:\n  - study/topic\n---\n## Introduction\n\n## Subtopics\n\n## Practice\n\n## Tasks / Research / Inference\n`);
  }

  /* JOURNAL state machine: root → tab (remembered) → item (remembered per tab) → centre surface.
     Landing: purpose + read-everyday sections, read view; ✎ opens the note at that section (Back = landing).
     Daily · Data drop · Mind: the item is a note edited in the centre. Problems: the item is a Sherlock case shown as a form.
     The left pane lists the tab's items (no graph). Journal content never enters the Activity log. */
  jDefault(tab) { const S = this.S; return { daily: S.periodPath("daily"), mind: S.P.rules }[tab] ?? null; }
  async goJournal(tab, item) {
    const u = this.ui, S = this.S, last = (u.jLast ||= {}); tab = tab || u.jTab || "navy";
    if (item === undefined) item = tab === "navy" ? null : last[tab] !== undefined && (last[tab] === null || S.file(last[tab])) ? last[tab] : this.jDefault(tab);
    if (item && !S.file(item)) {
      if (item === S.periodPath("daily")) await S.todayFile();
      else if (item === S.periodPath("weekly") || item === S.periodPath("monthly")) await S.ensure(item, `# ${item.split("/").pop().slice(0, -3)}\n\n## Habits\n\n## Review\n`);
      else if (item === S.P.rules) await S.ensure(item, "# Rules\n\nOne rule per line; the header shows one per day.\n\n## Read every day\n");
      else if ([S.P.scripts, S.P.method, S.P.purpose].includes(item)) await S.ensure(item, `# ${item.split("/").pop().slice(0, -3)}\n`);
      else item = null;
    }
    last[tab] = item;
    await this.closeNote();
    Object.assign(u, { root: "journal", section: null, jTab: tab, list: null, log: null, plan: null, detail: null, graphOpen: false, maxTool: null, courseOpen: null, archive: false, topic: null },
      tab === "problems" ? { problem: item, note: null } : { note: item });
    await this.render();
  }
  /* open the landing note in the centre editor at a line */
  async jumpTo(path, line) {
    const u = this.ui; u.jHead = line;
    if (u.note !== path) { this.pendingCursor = { line, ch: 0 }; u.note = path; }
    await this.render();
    const ed = await this.editorReady; if (!ed) return;
    ed.setCursor({ line, ch: 0 }); ed.scrollIntoView({ from: { line, ch: 0 }, to: { line: Math.min(line + 12, ed.lineCount() - 1), ch: 0 } }, true); ed.focus();
  }
  async newReflect() {
    const S = this.S, f = await S.createNote(S.P.reflect, moment().format("YYYY-MM-DD HHmm"), reflectBody(moment()));
    this.pendingCursor = { line: 7, ch: 0 }; /* empty line under "## Data drop" */
    await this.goJournal("reflect", f.path);
  }
  /* Landing order: purpose first (the landing note's own section, else the Purpose note), then the read-everyday sections in note order */
  navyBlocks(D) {
    const S = this.S, bs = D.navy.filter((b) => b.kind !== "skip"), pf = S.file(S.P.purpose);
    const purpose = bs.filter((b) => b.kind === "purpose"); if (!purpose.length && pf) purpose.push({ title: "Purpose", kind: "purpose", file: pf, line: 0 });
    return [...purpose, ...bs.filter((b) => b.kind !== "purpose")];
  }
  journalNav(el, D) {
    const S = this.S, u = this.ui, tab = u.jTab || "navy", c = el.createDiv("atd-card atd-jnav");
    c.style.setProperty("--jh", JTONE[tab][0]); const ch = c.createDiv("atd-ch"); setIcon(ch.createSpan("atd-jico"), JTONE[tab][1]);
    ch.createSpan({ cls: "atd-title", text: tab === "navy" ? S.navyName() : JTABS.find((t) => t[0] === tab)[1] });
    const box = c.createDiv("atd-jlist");
    const item = (label, sub, active, fn, cls = "") => {
      const r = box.createDiv({ cls: "atd-jitem" + (active ? " is-active" : "") + cls, attr: { tabindex: "0", role: "button", "aria-current": String(!!active), title: label } });
      if (!cls) { const [h, ic] = jTone(label); if (h != null) r.style.setProperty("--jh", h); setIcon(r.createSpan("atd-jico"), ic); }
      r.createSpan({ cls: "atd-tx", text: label }); if (sub) r.createSpan({ cls: "atd-sub", text: sub });
      r.onclick = fn; r.onkeydown = (e) => e.key === "Enter" && fn(); return r;
    };
    const note = (label, path, sub) => { const f = S.file(path); item(label, sub ?? (f ? ago(f.stat.mtime) : "new"), u.note === path, () => this.goJournal(tab, path)); };
    if (tab === "navy") {
      const path = S.navyPath();
      if (!S.file(path)) box.createDiv({ cls: "atd-empty", text: `No note at ${path}.` });
      if (u.note) setIcon(item("Landing page", "", false, () => this.go({ note: null }), " is-add").createSpan({ cls: "atd-jico", prepend: true }), "arrow-left");
      this.navyBlocks(D).forEach((b) => item(b.kind === "purpose" ? "Purpose" : b.title, "", u.jHead === b.line && (!!u.note === !b.file),
        () => (b.file ? this.openPath(b.file.path) : u.note ? this.jumpTo(path, b.line) : this.go({ jHead: b.line }))));
    } else if (tab === "daily") {
      note(`Today · ${moment().format("ddd D MMM")}`, S.periodPath("daily"));
      note(`Week ${moment().format("W")}`, S.periodPath("weekly"));
      note(moment().format("MMMM YYYY"), S.periodPath("monthly"));
      box.createDiv({ cls: "atd-sep", text: "Earlier days" });
      Object.keys(D.days).filter((k) => k < S.today()).sort().reverse().slice(0, 45).forEach((k) => note(moment(k).format("ddd D MMM"), D.days[k].file.path, D.days[k].fm.review ? "reviewed" : ""));
    } else if (tab === "reflect") {
      item("+ Data drop", "new entry", false, () => this.newReflect(), " is-add");
      const dir = S.file(S.P.reflect), fs = dir instanceof TFolder ? dir.children.filter((f) => f instanceof TFile && f.extension === "md").sort((a, b) => b.basename.localeCompare(a.basename)) : [];
      fs.forEach((f) => { const m = moment(f.basename, "YYYY-MM-DD HHmm", true); note(m.isValid() ? m.format("ddd D MMM · HH:mm") : f.basename, f.path, ""); });
    } else if (tab === "mind") {
      [["Rules", S.P.rules], ["Scripts (when I mess up)", S.P.scripts], ["Problem-solving method", S.P.method], ["Purpose", S.P.purpose]].forEach(([l, p]) => note(l, p)); /* missing ones show "new" and are created on open */
    } else {
      this.adder(box, "+ new problem (title), Enter", async (v) => { const f = await S.fromTemplate("Problem", S.P.problems, `${S.today()} ${v}`); await this.goJournal("problems", f.path); }, "atd-add-sm atd-jadd");
      const sel = this.selProblem(D);
      D.problems.forEach((p) => item(p.title, p.status || "open", p === sel, () => this.goJournal("problems", p.file.path), p.status === "solved" ? " is-done" : ""));
    }
  }
  selProblem(D) { return D.problems.find((p) => p.file.path === this.ui.problem) || D.problems.find((p) => p.status !== "solved") || D.problems[0]; }
  vJournal(body, D, hd) {
    body.addClass("atd-jbody"); body.style.setProperty("--jh", JTONE[this.ui.jTab || "navy"][0]);
    const S = this.S, u = this.ui, tab = u.jTab || "navy", help = () => body.createDiv({ cls: "atd-help", text: "Need help now? Contact local emergency services or a trusted person nearby." });
    const act = (label, icon, fn) => { const b = hd.createEl("button", { cls: "atd-hbtn", attr: { title: label } }); setIcon(b.createSpan(), icon); b.createSpan({ text: label }); b.onclick = fn; };
    if (tab === "navy" && !u.note && S.file(S.navyPath())) act("Edit note", "pencil", () => this.jumpTo(S.navyPath(), 0));
    if (tab === "daily") { act("Today", "calendar-check", () => this.goJournal("daily", S.periodPath("daily"))); act("Week", "calendar-range", () => this.goJournal("daily", S.periodPath("weekly"))); act("Month", "calendar-days", () => this.goJournal("daily", S.periodPath("monthly"))); }
    if (tab === "reflect") act("Data drop", "plus", () => this.newReflect());
    if (tab === "problems") act("New problem", "plus", () => this.contentEl.querySelector(".atd-jadd")?.focus());
    if (tab === "problems" && !u.note) return this.vProblem(body, D);
    if (u.note && this.renderNote(body)) { if (tab === "navy" || tab === "reflect") help(); return; }
    if (tab === "navy") { this.vNavy(body, D); return help(); }
    if (u.jLast?.[tab] === undefined) { setTimeout(() => this.goJournal(tab)); return; } /* first visit: pick the tab's default once */
    const c = this.card(body, JTABS.find((t) => t[0] === tab)[1], "atd-grow atd-jempty");
    c.createDiv({ cls: "atd-empty", text: tab === "reflect" ? "Data drop: word by word, instance by instance: what is happening, how it affects you, which moments cause it. Pick an entry on the left or start one." : "Pick an item on the left." });
    if (tab === "reflect") c.createEl("button", { cls: "mod-cta", text: "+ Data drop" }).onclick = () => this.newReflect();
  }
  vNavy(body, D) {
    const S = this.S, path = S.navyPath();
    if (!S.file(path)) { const c = this.card(body, S.navyName(), "atd-grow atd-jempty"); c.createDiv({ cls: "atd-empty", text: `No landing note at ${path}.` });
      c.createEl("button", { cls: "mod-cta", text: `Create ${path}` }).onclick = async () => { await S.ensure(path, `# ${S.navyName()}\n`); this.render(); }; return; }
    const wrap = body.createDiv("atd-navy");
    this.navyBlocks(D).forEach((b) => {
      const c = wrap.createDiv({ cls: `atd-card atd-navy-b is-${b.kind}` + (this.ui.jHead === b.line ? " is-active" : "") }); c.dataset.line = String(b.line);
      const [hue, ic] = jTone(b.kind === "purpose" ? "Purpose" : b.title); if (hue != null) { c.style.setProperty("--jh", hue); c.addClass("is-toned"); }
      const h = c.createDiv("atd-ch"); setIcon(h.createSpan("atd-jico"), ic); h.createSpan({ cls: "atd-title", text: b.kind === "purpose" ? "Purpose" : b.title });
      this.ico(h, "pencil", "Edit this section", () => (b.file ? this.openPath(b.file.path) : this.jumpTo(path, b.line)));
      const md = c.createDiv("atd-navy-md markdown-rendered");
      if (b.file) this.app.vault.cachedRead(b.file).then((t) => MarkdownRenderer.render(this.app, t.replace(/^---[\s\S]*?---\n/, "").replace(/^# .*\n/m, "").trim(), md, b.file.path, this));
      else MarkdownRenderer.render(this.app, b.md, md, path, this);
    });
    const at = this.ui.jHead; if (at != null) setTimeout(() => wrap.querySelector(`[data-line="${at}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 30);
  }
  vProblem(body, D) {
    const S = this.S, sel = this.selProblem(D);
    if (!sel) { body.createDiv({ cls: "atd-empty", text: "No problems logged. Type a title in “+ new problem” on the left to start a Sherlock case." }); return; }
    const r = this.card(body, sel.title, "atd-grow atd-qa", `impact ${sel.impact ?? "?"}% · ${sel.nature || "nature?"}`), h = r.querySelector(".atd-ch");
    const g = h.createDiv({ cls: "atd-seg", attr: { role: "radiogroup", "aria-label": "Status" } });
    ["open", "working", "solved"].forEach((st) => { const b = g.createEl("button", { cls: (sel.status || "open") === st ? "is-active" : "", text: st, attr: { role: "radio", "aria-checked": String((sel.status || "open") === st) } }); b.onclick = () => S.setFm(sel.file, { status: st }); });
    this.link(h, "open note ✎", sel.file.path, "atd-link atd-sub");
    this.list(r, sel.qa, (el, q) => { const row = el.createDiv("atd-qarow"); row.createDiv({ cls: "atd-qal", text: q.label });
      this.ie(row, q.value, (v) => S.replaceLine(sel.file, q.raw, q.line, `- **${q.label}** ${v}`), { cls: "atd-qav", ph: "answer…" }); }, "questions");
  }

  /* shared centre list editor: Task list (by horizon), Deadlines (by urgency), or one calendar day */
  vList(body, D) {
    const S = this.S, L = this.ui.list, today = S.today();
    if (L.kind === "deadlines") return this.vDeadlines(body, D);
    if (L.kind === "month") return this.vMonth(body, D);
    if (L.kind === "tracker") return this.vTracker(body, D);
    if (L.kind === "clock") { this.clockBody(this.card(body, "Clock", "atd-grow atd-bigclock"), true); return this.tick(); }
    if (L.kind === "inbox") return this.vInbox(body);
    if (L.kind === "day") return this.vDay(body, D, L.day || today);
    const open = D.tasks.filter((t) => !t.checked && !t.plan), by = {}; open.forEach((t) => (by[S.horizon(t)] ||= []).push(t));
    const bar = body.createDiv("atd-hbar");
    [["all", "All"], ...HORIZONS].forEach(([id, l]) => { const n = id === "all" ? open.length : (by[id] || []).length;
      const b = bar.createEl("button", { cls: "atd-tool" + ((L.h || "all") === id ? " is-on" : ""), text: `${l} ${n}` }); b.onclick = () => this.go({ list: { ...L, h: id } }); });
    const c = this.card(body, "Tasks", "atd-grow", "Urgent → Normal → Planned → Unknown"), sort = (a, b) => sortRank(a) - sortRank(b) || (a.due || a.sched || "9").localeCompare(b.due || b.sched || "9");
    const groups = (L.h && L.h !== "all" ? HORIZONS.filter(([id]) => id === L.h) : HORIZONS).filter(([id]) => (by[id] || []).length);
    const items = groups.flatMap(([id, l]) => [...(L.h && L.h !== "all" ? [] : [{ sep: l }]), ...by[id].sort(sort)]);
    /* completed tasks stay reachable here (compact panes drop them): Today = done today, Week/Month = done in that span, All = every done task */
    const h = L.h || "all", wk0 = moment().startOf("isoWeek").format(DAY), mo0 = moment().startOf("month").format(DAY);
    const inTab = (d) => h === "all" || (h === "today" ? d === today : h === "week" ? d >= wk0 && d <= today : h === "month" ? d >= mo0 && d <= today : false);
    const doneT = D.tasks.filter((t) => t.checked && !t.plan && inTab(String(t.done || ""))).sort((a, b) => String(b.done || "").localeCompare(String(a.done || "")));
    if (doneT.length) items.push({ sep: `Done · ${doneT.length}` }, ...doneT);
    this.list(c, items, (el, t) => (t.sep ? el.createDiv({ cls: "atd-sep", text: t.sep }) : this.taskRow(el, t)), "tasks");
    const due = { today: " @today", week: " @" + moment().endOf("isoWeek").format(DAY) }[L.h] || "";
    this.taskAdder(c, "+ task   #area @fri @18:00 !", (v, rec) => S.addTask(/@\S/.test(v) ? v : v + due, null, rec));
    const api = S.tasksApi();
    if (api) c.querySelector(".atd-ch").createEl("button", { cls: "atd-hbtn", text: "New in Tasks dialog", attr: { title: "Tasks plugin dialog: dates, recurrence, priority; the task lands in its #area note" } }).onclick = async () => {
      const nl = await api.createTaskLineModal(); if (!nl?.trim()) return;
      await S.addTask(nl.replace(/^\s*- \[.\]\s*/, ""), null, null);
    };
  }
  vDeadlines(body, D) {
    const S = this.S, today = S.today(), L = this.ui.list, soon = moment().add(7, "day").format(DAY);
    const c = this.card(body, "Deadlines", "atd-grow", "click any field to edit");
    if (D.badDates.length) { const w = c.createDiv({ cls: "atd-empty is-warn", text: `${D.badDates.length} deadline note${D.badDates.length > 1 ? "s have" : " has"} an unreadable due date (use YYYY-MM-DD): ` });
      D.badDates.forEach((pth, k) => { if (k) w.appendText(" · "); this.link(w, pth.split("/").pop().replace(/\.md$/, ""), pth, "atd-link"); }); }
    this.adder(c, "+ deadline title   @fri or @2026-12-01  #area", async (v) => {
      let area = null; v = v.replace(/#([\p{L}\d_-]+)/u, (_, a) => { area = a.toLowerCase(); return ""; });
      const m = expandCapture(v).match(/(.*?)\s*📅\s*(\S+)/u), title = (m ? m[1] : v).trim(), due = m ? m[2] : moment().add(7, "day").format(DAY);
      await S.createNote(S.P.deadlines, title, `---\ntitle: ${JSON.stringify(title)}\ndue: ${due}\narea: ${JSON.stringify(area || "")}\ndone: false\n---\n# ${title}\n`);
      await S.log("deadline.add", title, { new: due });
    });
    /* expanded view keeps completed deadlines (compact panes drop them): reopen or delete them here */
    const open = D.deadlines.filter((d) => !d.done).sort((a, b) => a.due.localeCompare(b.due)), done = D.deadlines.filter((d) => d.done).sort((a, b) => String(b.done_on || b.due).localeCompare(String(a.done_on || a.due)));
    const g = (n, xs) => (xs.length ? [{ sep: `${n} · ${xs.length}` }, ...xs] : []);
    this.list(c, [...g("Overdue", open.filter((d) => d.due < today)), ...g("≤ 7 days", open.filter((d) => d.due >= today && d.due <= soon)), ...g("Later", open.filter((d) => d.due > soon)), ...g("Done", done)],
      (el, d) => (d.sep ? el.createDiv({ cls: "atd-sep", text: d.sep }) : this.deadlineRow(el, d, true)), "deadlines");
  }
  deadlineRow(el, d, full) {
    const S = this.S, today = S.today(), r = el.createDiv("atd-row" + (d.done ? " is-done" : ""));
    this.cb(r, d.done, async () => { await S.setFm(d.file, d.done ? { done: false, done_on: null } : { done: true, done_on: today }); await S.log(d.done ? "deadline.reopen" : "deadline.done", d.title || d.file.basename); });
    if (full) this.ie(r, d.title || d.file.basename, (v) => S.setParam(d.file, "title", v), { cls: "atd-tx" }); else r.createSpan({ cls: "atd-tx", text: d.title || d.file.basename });
    const dlab = d.done ? (isoDay(d.done_on) ? `done ${moment(isoDay(d.done_on)).format("D MMM")}` : `due ${moment(d.due).format("D MMM")}`) : relDay(d.due); /* finished: no "late" */
    if (full) this.picker(r, "date", d.due, dlab, (v) => S.setParam(d.file, "due", v), d.due < today && !d.done ? "is-late" : "");
    else r.createSpan({ cls: "atd-agd" + (d.due < today ? " is-late" : ""), text: relDay(d.due) });
    if (full) { this.areaChip(r, String(d.area || "—").toLowerCase(), (a) => S.setParam(d.file, "area", a)); this.link(r, "✎", d.file.path, "atd-link atd-sub"); this.del(r, () => S.trash(d.file, "deadline", d.title)); }
  }
  vDay(body, D, day) {
    const S = this.S, top = this.card(body, moment(day).format("dddd D MMMM"), "atd-grow", day === S.today() ? "today" : relDay(day));
    const st = this.dayState(D, day), info = top.createDiv("atd-daystate");
    const tasks = st.tk.concat(D.tasks.filter(t => t.checked ? t.done === day || t.due === day : t.plan && (t.day === day || t.due === day)));
    const items = [...st.ev.map(e => ({ k: "ev", e, sort: e.start || "00" })), ...D.deadlines.filter(d => d.due === day).map(d => ({ k: "dl", d, sort: "00" })),
      ...tasks.map(t => ({ k: "t", t, sort: t.at || "99" }))];
    // Punctuation such as ~ sorts before digits in some locales. Keep completed tasks last explicitly.
    items.sort((a, b) => Number(!!a.t?.checked) - Number(!!b.t?.checked) || a.sort.localeCompare(b.sort));
    if (st.dly) info.createSpan({ cls: "atd-chip" + (st.dly.r >= 1 ? " is-on" : ""), text: `◐ dailies ${st.dly.done}/${st.dly.total}` });
    if (st.done) info.createSpan({ cls: "atd-chip", text: `✓ ${st.done} task${st.done > 1 ? "s" : ""} done` });
    st.al.forEach((a) => { const ch = info.createSpan({ cls: "atd-chip", text: `⏰ ${a.at} ${a.label || "Alarm"}`, attr: { title: `Alarm · ${repLabel(a)} · edit in Clock → Alarm`, tabindex: "0" } }); ch.onclick = () => this.go({ list: { kind: "clock" }, clockMode: "alarm" }); });
    if (!info.childElementCount) info.remove();
    this.list(top, items, (el, it) => (it.k === "t" ? this.taskRow(el, it.t, {calendar:true}) : it.k === "dl" ? this.deadlineRow(el, it.d, true) : this.eventRow(el, it.e)), "items that day");
    this.adder(top, `+ event on ${moment(day).format("D MMM")}   @14:30`, async (v) => {
      let at = null; v = v.replace(/@(\d{1,2}:\d{2})/, (_, t) => { at = t; return ""; }).trim();
      await S.createNote(S.P.calendar, v, `---\ntype: event\ntitle: "${v.replace(/"/g, "'")}"\ndate: ${day}\n${at ? `start: "${at}"\n` : ""}---\n`);
      await S.log("event.add", v, { new: `${day}${at ? " " + at : ""}` });
    });
  }
  eventRow(el, e) {
    const S = this.S, r = el.createDiv("atd-row atd-ev atd-" + (e.type || "event"));
    this.cycle(r, e.type || "event", ["event", "appointment"], (v) => (v === "appointment" ? "● appt" : "● event"), (v) => S.setFm(e.file, { type: v }), "atd-type");
    this.ie(r, e.title || e.file.basename, (v) => S.setFm(e.file, { title: v }), { cls: "atd-tx" });
    if (e.repeat) r.createSpan({ cls: "atd-chip", text: e.repeat === "yearly" ? "↻ yearly" : `↻ ${[].concat(e.repeat).join(" ")}` });
    else this.picker(r, "date", e.date ? moment(e.date).format(DAY) : null, e.date ? relDay(moment(e.date).format(DAY)) : "📅", (v) => S.setFm(e.file, { date: v }));
    this.picker(r, "time", e.start, e.start ? e.start : "start", (v) => S.setFm(e.file, { start: v }));
    this.ie(r, e.where, (v) => S.setFm(e.file, { where: v || null }), { cls: "atd-where", ph: "where" });
    this.del(r, () => S.trash(e.file, "event", e.title));
  }
  /* global Activity log: every section's events for one day */
  vLog(body, D) {
    const S = this.S, day = this.ui.log, c = this.card(body, `Activity · ${moment(day).format("dddd D MMM")}`, "atd-grow", "append-only · every section");
    const nav = c.querySelector(".atd-ch"); nav.createDiv("atd-spacer");
    nav.createSpan({ cls: "atd-link", text: "‹" }).onclick = () => this.go({ log: moment(day).subtract(1, "day").format(DAY) });
    if (day < S.today()) nav.createSpan({ cls: "atd-link", text: "›" }).onclick = () => this.go({ log: moment(day).add(1, "day").format(DAY) });
    const box = c.createDiv("atd-list is-open");
    S.readLog(day).then((lines) => { if (!lines.length) box.createDiv({ cls: "atd-empty", text: "No activity that day." }); [...lines].reverse().forEach((l) => this.logRow(box, l)); });
  }

  /* floating +: click = new untitled quick note, saved at once in Inbox/ and opened here. Open state: + turns into × (close),
     Attachment floats on top of the stack. Inbox, notifications and expense are always there. Close returns to the note (and cursor) you came from. */
  fabRender(center) {
    const w = center.createDiv("atd-fab-wrap"), F = this.fab, turn = F ? (F.anim ? "" : " is-turn") : this.fabClosed ? " is-unturn" : "";
    this.fabClosed = false;
    if (F) {
      const m = w.createDiv({ cls: "atd-fab-menu" + (F.anim ? "" : " is-anim"), attr: { role: "menu" } });
      [["paperclip", "Attachment", () => this.fabAttach()]].forEach(([ic, t, fn]) => {
        const b = m.createEl("button", { cls: "atd-fab-s", attr: { role: "menuitem", title: t, "aria-label": t } }); setIcon(b, ic); b.onclick = fn; });
      F.anim = true;
    }
    const leave=async fn=>{await this.fabRestore(false);fn()};
    const box=w.createEl('button',{cls:'atd-fab-s su-inbox',attr:{title:'Routine · Inbox','aria-label':'Inbox'}});setIcon(box,'inbox');box.onclick=()=>leave(()=>this.goRoot('dailies',{section:'Inbox'}));
    const bell=w.createEl('button',{cls:'atd-fab-s su-bell',attr:{title:'Routine · Notifications','aria-label':'Notifications'}});setIcon(bell,'bell');this.countAt(bell);bell.onclick=()=>leave(()=>this.goRoot('dailies',{trackerTab:'updates'}));
    const ex = w.createEl("button", { cls: "atd-fab-s atd-exp-fab", attr: { title: "Quick expense", "aria-label": "Quick expense" } }); setIcon(ex, "wallet"); ex.onclick = () => new QuickAddModal(this.plugin, "expense").open();
    const b = w.createEl("button", { cls: "atd-fab" + (F ? " is-open" : "") + turn, attr: { title: F ? "Close" : "New quick note", "aria-label": F ? "Close quick note" : "New quick note", "aria-expanded": String(!!F) } });
    setIcon(b, "plus"); b.onclick = () => (this.fab ? this.fabClose() : this.fabOpen());
  }
  async fabOpen() {
    if (this.fab) await this.fabRestore();
    const ed = this.editor(), F = (this.fab = { origin: { note: this.ui.note, cursor: ed ? ed.getCursor() : null }, transient: null, file: null }); let f;
    try {
      f = await this.S.createNote(this.S.P.inboxNotes, `Untitled ${moment().format("YYYY-MM-DD HHmm")}`, "");
      if (this.fab !== F) return void (await this.dropBlank(f)); /* closed again before the note existed */
      F.file = f; F.transient = f.path; await this.showNote(f);
    } catch (e) {
      if (this.fab === F) this.fab = null; if (f) await this.dropBlank(f).catch(() => {});
      new Notice("No quick note was opened: " + e.message, 8000); await this.render();
    }
  }
  /* to the trash only while it is still the note the button made, empty on disk, and open nowhere */
  async dropBlank(t) {
    if (this.S.file(t.path) !== t || (await this.app.vault.read(t)).trim()) return false;
    if (this.S.file(t.path) !== t || this.plugin.views().some((v) => v.noteEmbed?.atdFile === t) || this.app.workspace.getLeavesOfType("markdown").some((l) => l.view.file === t)) return false;
    await this.S.trash(t); return true;
  }
  async fabRestore(toOrigin = true) {
    const F = this.fab; if (!F) return; this.fab = null; this.fabClosed = true;
    const t = F.file;
    if (t) {
      if (this.noteEmbed?.atdFile === t) await this.closeNote();
      if (this.S.file(t.path) === t && (await this.app.vault.read(t)).trim()) await this.S.log("inbox.note", t.basename); else await this.dropBlank(t);
    }
    if (toOrigin && this.ui.note !== F.origin.note) { this.pendingCursor = F.origin.cursor; this.ui.note = F.origin.note; }
    await this.render(); return F;
  }
  async fabClose() { await this.fabRestore(true); }
  /* file picker opens inside the click gesture. Link goes in at the origin note's cursor; with no origin note it goes into the new quick note. */
  fabAttach() {
    const inp = createEl("input", { type: "file" }); inp.style.display = "none"; document.body.appendChild(inp);
    const F0 = this.fab, toQuick = !!F0 && !F0.origin.note;
    let restored; if (toQuick) { this.fab = null; restored = this.render().then(() => F0); } else restored = this.fabRestore();
    const cleanup = async () => {
      const t = toQuick && F0.file, here = !!t && this.noteEmbed?.atdFile === t; if (!t || (here && this.editor()?.getValue().trim())) return;
      if (here) await this.closeNote();
      const gone = await this.dropBlank(t); if (here) gone ? this.go({ note: null }) : this.render();
    };
    inp.onchange = async () => {
      const file = inp.files?.[0]; inp.remove(); if (!file) return cleanup();
      const F = await restored, t = toQuick ? F.file : F?.origin.note && this.S.file(F.origin.note), ed = t && (await this.editorReady);
      if (!ed || this.noteEmbed?.atdFile !== t) { new Notice("Open a note first: the attachment link goes at its cursor."); return; }
      const src = t.path, cur = ed.getCursor(), was = ed.getValue(); let tf;
      try {
        const path = await this.app.fileManager.getAvailablePathForAttachment(file.name, src);
        tf = await require('./toolshelf.cjs').createFresh(this.app.vault,path,await file.arrayBuffer());
      } catch(e) { new Notice('Attachment failed: '+e.message); return; }
      const link = this.app.fileManager.generateMarkdownLink(tf, src);
      if (this.noteEmbed?.atdFile !== t || this.noteEmbed.editMode?.editor !== ed || ed.getValue() !== was) return require("./textsafe.cjs").keepText(`Attached ${tf.path}. The note closed or changed meanwhile, so no link was written. The link:`, link);
      ed.setCursor(cur); ed.replaceSelection(link);
      await this.S.log("attachment.add", tf.name, { new: src }); if (toQuick) await this.S.log("inbox.note", src.split("/").pop());
    };
    inp.addEventListener("cancel", () => { inp.remove(); cleanup(); });
    inp.click();
  }
  vInbox(body) {
    const S = this.S, dir = S.file(S.P.inboxNotes), c = this.card(body, "Quick notes", "atd-grow", `${S.P.inboxNotes}/ · newest first`);
    const nb = c.querySelector(".atd-ch").createEl("button", { cls: "atd-hbtn", text: "+ New quick note" }); nb.onclick = () => this.fabOpen();
    const files = dir instanceof TFolder ? dir.children.filter((f) => f instanceof TFile && f.extension === "md" && f.basename !== "README").sort((a, b) => b.stat.mtime - a.stat.mtime) : [];
    const box = c.createDiv("atd-list is-open");
    if (!files.length) box.createDiv({ cls: "atd-empty", text: "No quick notes yet. The + button creates one." });
    files.forEach((f) => {
      const r = box.createDiv({ cls: "atd-row atd-qn", attr: { tabindex: "0" } }), t = r.createDiv("atd-tx");
      t.createDiv({ cls: "atd-qn-t", text: f.basename }); const pv = t.createDiv({ cls: "atd-sub atd-qn-p", text: "…" });
      this.app.vault.cachedRead(f).then((x) => pv.setText(x.replace(/^---[\s\S]*?---/, "").replace(/[#>*_`[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 160) || "(empty)"));
      r.createSpan({ cls: "atd-sub", text: ago(f.stat.mtime) });
      this.del(r, () => S.trash(f, "inbox"));
      r.onclick = () => this.openPath(f.path); r.onkeydown = (e) => e.key === "Enter" && this.openPath(f.path);
    });
  }

  /* ---------- RIGHT: clock (pomodoro · timer · stopwatch · alarm) · calendar · task list · deadlines · player. Each card's empty area expands it ---------- */
  renderRight(el, D) {
    const S = this.S, today = S.today(), u = this.ui;
    const block = (id, cls) => el.createDiv({ cls, attr: { "data-block": id } });
    this.renderAmbience(block("music", "atd-card atd-amb")); /* never folded by fitRight */
    const ck = block("clock", "atd-card atd-clockc"); this.clockBody(ck, false);
    this.ico(ck, "maximize-2", "Expand clock", () => this.go({ list: { kind: "clock" } }), "atd-cexp"); this.expandable(ck, () => this.go({ list: { kind: "clock" } }));
    this.tick();

    const cal = block("calendar", "atd-card atd-cal"), m = moment(u.calMonth || today).startOf("month");
    this.monthNav(cal.createDiv("atd-mh"), m, true);
    this.monthGrid(cal.createDiv("atd-month"), m, D, "small");
    this.expandable(cal, () => this.go({ list: { kind: "month" } }));

    /* Tasks: horizon tabs under the title; the selected horizon lists its 5 soonest tasks (date, then ⏰ time) */
    const tl = block("tasks", "atd-card atd-tl"), th = tl.createDiv("atd-ch"), hz = ["prio", "today", "week", "month"].includes(u.rTab) ? u.rTab : "prio";
    th.createSpan({ cls: "atd-title", text: "Tasks" });
    this.ico(th, "maximize-2", "Edit all tasks in the centre", () => this.go({ list: { kind: "tasks", h: "all" } }));
    const open = D.tasks.filter((t) => !t.checked && !t.plan), by = {}; open.forEach((t) => (by[S.horizon(t)] ||= []).push(t));
    by.prio = this.prio = this.prioTasks(D);
    const tabs = tl.createDiv({ cls: "atd-rtabs", attr: { role: "tablist" } });
    [["prio", "Priority"], ...HORIZONS.slice(0, 3)].forEach(([id, l]) => { /* Later + Undated live in the expanded editor */
      const n = (by[id] || []).length, b = tabs.createEl("button", { cls: "atd-rtab" + (hz === id ? " is-active" : "") + (n ? "" : " is-zero"), attr: { role: "tab", "aria-selected": String(hz === id), title: `${l}: ${n}` } });
      const ri = b.createSpan({ cls: "atd-icog", attr: { "data-ico": RTAB_ICO[id][0] } }); setIcon(ri, RTAB_ICO[id][0]); b.style.setProperty("--ih", RTAB_ICO[id][1]); b.addClass("atd-ico"); b.dataset.ico = RTAB_ICO[id][0]; b.dataset.label = l;
      b.createSpan({ cls: "atd-sr", text: { prio: "Priority", today: "Today", week: "Week", month: "Month", later: "Later", undated: "Undated" }[id] || l });
      b.createSpan({ cls: "atd-badge" + (id === "today" && by.today?.some((t) => (t.due || t.sched) < today) ? " is-warn" : ""), text: String(n) });
      b.onclick = (e) => { e.stopPropagation(); this.go({ rTab: id }); };
    });
    const tk = hz === "prio" ? [] : (by[hz] || []).sort((a, b) => ((a.due || a.sched || "9") + (a.at || "99")).localeCompare((b.due || b.sched || "9") + (b.at || "99")));
    const tbox = tl.createDiv("atd-rlist");
    if (hz === "prio") this.prioList(tbox, by.prio);
    else if (!tk.length) tbox.createDiv({ cls: "atd-empty", text: hz === "today" ? "Nothing due today." : "Nothing here." });
    tk.slice(0, 5).forEach((t) => this.taskRow(tbox, t, { compact: true }));
    if (tk.length > 5) tbox.createDiv({ cls: "atd-link atd-sub atd-more-n", text: `+${tk.length - 5} more`, attr: { tabindex: "0" } }).onclick = (e) => { e.stopPropagation(); this.go({ list: { kind: "tasks", h: hz } }); };
    const rest = (by.later || []).length + (by.undated || []).length;
    if (rest) tl.createDiv({ cls: "atd-link atd-sub atd-more-n", text: `${(by.later || []).length} later · ${(by.undated || []).length} undated ⤢`, attr: { tabindex: "0" } }).onclick = (e) => { e.stopPropagation(); this.go({ list: { kind: "tasks", h: by.later?.length ? "later" : "undated" } }); };
    this.expandable(tl, () => this.go({ list: { kind: "tasks", h: hz === "prio" ? "all" : hz } }));

    /* Deadlines: always open, the 5 nearest (overdue first) */
    const dl = block("deadlines", "atd-card atd-dl is-open"), dh = dl.createDiv("atd-ch"), soon = moment().add(7, "day").format(DAY);
    const dopen = D.deadlines.filter((d) => !d.done).sort((a, b) => a.due.localeCompare(b.due)), late = dopen.filter((d) => d.due < today).length, near = dopen.filter((d) => d.due >= today && d.due <= soon).length;
    dh.createSpan({ cls: "atd-title", text: "Deadlines" });
    dh.createSpan({ cls: "atd-sub" + (late ? " is-late" : ""), text: `${late ? `${late} overdue · ` : ""}${near} ≤7d · ${dopen.length - late - near} later` });
    this.ico(dh, "maximize-2", "Edit deadlines in the centre", () => this.go({ list: { kind: "deadlines" } }));
    const dbox = dl.createDiv("atd-rlist");
    if (!dopen.length) dbox.createDiv({ cls: "atd-empty", text: "No open deadlines." });
    dopen.slice(0, 5).forEach((d) => this.deadlineRow(dbox, d, false));
    if (dopen.length > 5) dbox.createDiv({ cls: "atd-link atd-sub atd-more-n", text: `+${dopen.length - 5} more`, attr: { tabindex: "0" } }).onclick = (e) => { e.stopPropagation(); this.go({ list: { kind: "deadlines" } }); };
    this.expandable(dl, () => this.go({ list: { kind: "deadlines" } }));

    require("./today.cjs").arrange(this, el);
    this.fitters.push(() => this.fitRight(el));
  }
  /* no scroll in the right pane: hide the lowest task/deadline rows until it fits; hidden rows fold into "+N more" */
  fitRight(R) {
    const lists = [...R.querySelectorAll(".atd-tl .atd-rlist, .atd-dl .atd-rlist")], rowsOf = (l) => [...l.children].filter((c) => !c.matches(".atd-more-n, .atd-empty, .atd-fit-more, .atd-pgh"));
    lists.forEach((l) => { rowsOf(l).forEach((r) => (r.style.display = "")); l.querySelector(".atd-fit-more")?.remove();
      l.querySelectorAll(".atd-more-n[data-base]").forEach((m) => (m.textContent = `+${m.dataset.base} more`)); }); /* every pass starts from the true counts */
    R.style.overflowY = ""; const prio = R.querySelector(".atd-tl .atd-prio"), cal = R.querySelector(".atd-cal"); cal?.removeClass("is-folded");
    /* Priority keeps every ranked row (up to 8), other task tabs 3, deadlines 2; with Priority showing, the calendar grid folds before Priority loses a row */
    const floor = (x) => (x === prio ? Math.min(8, rowsOf(x).length) : x.closest(".atd-tl") ? 3 : prio ? 1 : 2), over = () => R.scrollHeight > R.clientHeight + 1;
    const cut = (strict) => { for (let guard = 0; guard < 24 && over(); guard++) {
      const vis = lists.map((x) => [x, rowsOf(x).filter((r) => r.style.display !== "none")]).filter(([x, v]) => v.length > 1 && (strict || x !== prio)); /* Priority rows are never cut below their floor: the pane scrolls instead */
      const l = vis.filter(([x, v]) => v.length > floor(x)).sort((a, b) => (b[1].length - floor(b[0])) - (a[1].length - floor(a[0])))[0] || (!strict && vis.sort((a, b) => b[1].length - a[1].length)[0]);
      if (!l) break; l[1][l[1].length - 1].style.display = "none"; } };
    cut(true); if (over() && prio && cal) { cal.addClass("is-folded"); cut(true); } cut(false);
    lists.forEach((l) => { const h = rowsOf(l).filter((r) => r.style.display === "none").length, more = l.querySelector(".atd-more-n"); if (!h) return;
      if (more) { more.dataset.base ||= more.textContent.match(/\d+/)[0]; more.textContent = `+${+more.dataset.base + h} more`; }
      else { const m = l.createDiv({ cls: "atd-link atd-sub atd-more-n atd-fit-more", text: `+${h} more`, attr: { tabindex: "0" } }); m.onclick = (e) => { e.stopPropagation(); l.closest(".atd-card").click(); }; } });
    if (R.scrollHeight > R.clientHeight + 1) R.style.overflowY = "auto"; /* rows folded as far as they go: scroll beats unreachable content */
  }
  /* ---------- C12 Priority: ranked open tasks, grouped by sort, rank order inside each group ---------- */
  prioTasks(D) { return D.tasks.filter((t) => !t.checked && !t.plan && t.rank).sort((a, b) => sortRank(a) - sortRank(b) || a.rank - b.rank); }
  prioList(box, pr) {
    box.addClass("atd-prio");
    if (!pr.length) { box.createDiv({ cls: "atd-empty", text: "Nothing ranked. New tasks join here; p on a selected task adds or removes it." }); return; }
    let g = null;
    pr.forEach((t) => {
      const s = sortOf(t); if (s !== g) { g = s; box.createDiv({ cls: "atd-pgh", text: s === "unknown" ? "unset" : s, attr: { "data-g": s } }); }
      const w = box.createDiv({ cls: "atd-pitem", attr: { "data-g": s, "data-tk": tkey(t) } });
      const grip = w.createSpan({ cls: "atd-grip", attr: { "aria-label": "Drag to reorder", title: "Drag to reorder · keyboard: Alt+↑ / Alt+↓" } }); setIcon(grip, "grip-vertical");
      this.taskRow(w, t, { compact: true }); grip.onpointerdown = (e) => this.prioDrag(e, w, box);
    });
  }
  /* pointer drag (mouse, pen, touch): rows slide apart while dragging; drop = rankMove; the group above the drop point is the target */
  prioDrag(e, item, box) {
    if (e.button !== 0) return; e.preventDefault(); e.stopPropagation();
    const grip = e.currentTarget, all = [...box.children].filter((c) => c.matches(".atd-pitem, .atd-pgh") && c.style.display !== "none"), o = all.indexOf(item);
    const others = all.filter((c) => c !== item), ir = item.getBoundingClientRect(), h = ir.height + 1, y0 = e.clientY, mid0 = ir.top + ir.height / 2;
    const mids = others.map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; });
    let k = o; item.addClass("is-drag"); box.addClass("is-dragging"); try { grip.setPointerCapture(e.pointerId); } catch (er) {}
    const move = (ev) => { const dy = ev.clientY - y0; item.style.transform = `translateY(${dy}px)`;
      k = mids.findIndex((m) => m > mid0 + dy); if (k < 0) k = others.length;
      others.forEach((c, j) => { const s = k < o && j >= k && j < o ? h : k > o && j >= o && j < k ? -h : 0; c.style.transform = s ? `translateY(${s}px)` : ""; }); };
    const up = async () => {
      grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); box.removeClass("is-dragging");
      if (k === o) { item.removeClass("is-drag"); all.forEach((c) => (c.style.transform = "")); return; }
      const seq = [...others.slice(0, k), item, ...others.slice(k)], i = seq.indexOf(item), prev = seq[i - 1], g = (prev || seq[i + 1]).dataset.g;
      const t = this.taskByKey(item.dataset.tk), order = seq.filter((c) => c.matches(".atd-pitem") && (c === item || c.dataset.g === g)).map((c) => this.taskByKey(c.dataset.tk));
      if (!t || order.some((x) => !x)) return this.render();
      await this.rankApply(t, g, order);
    };
    grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
  }
  async rankApply(t, g, order) { this.dragEnd = Date.now(); this.flipNext = true; this.moved = tkey(t); this.setSel(tkey(t));
    try { await this.S.rankMove(t, g, order); } catch (e) { new Notice(e.message); } /* the redraw below shows what was really saved */
    await this.render(); }
  /* Alt+↑/↓: one step in Priority; past the top/bottom of a group it joins the neighbouring group (sort changes, like a drag across) */
  taskByKey(k) { return this.S.data?.tasks.find((x) => tkey(x) === k) || null; } /* current line for a row key (rows may outlive a reindex) */
  prioStep(t, dir) {
    const pr = this.prioTasks(this.S.data), i = pr.findIndex((x) => tkey(x) === tkey(t)), nb = pr[i + dir]; if (i < 0) return new Notice("Not in Priority: press p to add it."); t = pr[i];
    if (!nb) return; const g = sortOf(nb);
    let order = pr.filter((x) => sortOf(x) === g && x !== t);
    if (g === sortOf(t)) order.splice(order.indexOf(nb) + (dir > 0 ? 1 : 0), 0, t); else dir < 0 ? order.push(t) : order.unshift(t);
    return this.rankApply(t, g, order);
  }
  /* ---------- C13 keyboard: selection model + in-view keys (ignored while a text field has focus) ---------- */
  setSel(k) { this.sel = k; this.contentEl.querySelectorAll(".atd-row.is-kbsel").forEach((r) => r.removeClass("is-kbsel"));
    this.contentEl.querySelectorAll(`.atd-row[data-tk="${CSS.escape(k)}"]`).forEach((r) => r.addClass("is-kbsel")); }
  selRows() { return [...this.contentEl.querySelectorAll(".atd-row[data-tk]")].filter((r) => r.offsetParent && !r.closest(".atd-keys")); }
  selMove(dir) {
    const rows = this.selRows(); if (!rows.length) return; const i = rows.findIndex((r) => r.dataset.tk === this.sel);
    const n = rows[i < 0 ? (dir > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + dir))];
    this.setSel(n.dataset.tk); n.scrollIntoView({ block: "nearest" });
  }
  focusPrio() { this.contentEl.focus({ preventScroll: true }); const r = this.contentEl.querySelector(".atd-prio .atd-row[data-tk]"); if (r) this.setSel(r.dataset.tk); }
  act(p) { return Promise.resolve(p).then(() => { this.S.dirty = true; return this.render(); }); }
  pickFor(t, type) {
    const host = this.selRows().find((r) => r.dataset.tk === this.sel) || this.contentEl, i = host.createEl("input", { type, cls: "atd-hidden-input" });
    i.value = (type === "date" ? t.due || t.sched : t.at) || "";
    i.onchange = () => i.value && this.act(this.S.updateTask(t, type === "time" ? { at: i.value } : t.sched && !t.due ? { sched: i.value } : { due: i.value }));
    i.onblur = () => i.remove(); try { i.showPicker(); } catch (er) { i.focus(); }
  }
  onKey(e) {
    if (e.defaultPrevented || this.typing() || e.ctrlKey || e.metaKey || this.fab) return;
    const k = e.key, S = this.S, t = this.sel && this.selRows().some((r) => r.dataset.tk === this.sel) ? this.taskByKey(this.sel) : null;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === "?" || (this.keysHelp && k === "Escape")) { stop(); return this.keysHelp ? this.closeKeys() : ((this.keysHelp = true), this.render()); }
    if (k === "Escape") { stop(); return this.back(); }
    if (e.altKey) { if (t && (k === "ArrowUp" || k === "ArrowDown")) { stop(); return this.prioStep(t, k === "ArrowUp" ? -1 : 1); } return; }
    if (/^[1-5]$/.test(k)) { const r = ROOTS[+k - 1][0]; if (this.roots().some(([id]) => id === r)) { stop(); r === "journal" ? this.goJournal() : this.goRoot(r); } return; }
    if (k === "ArrowDown" || k === "j") { stop(); return this.selMove(1); }
    if (k === "ArrowUp" || k === "k") { stop(); return this.selMove(-1); }
    if (k === "n") { const i = this.contentEl.querySelector(".atd-center input.atd-add") || this.contentEl.querySelector("input.atd-add"); if (i) { stop(); i.focus(); } return; }
    if (k === "g") { stop(); return this.go({ graphOpen: true }); }
    if (!t) return;
    if (k === " " || k === "x") { stop(); return this.checkTask(t); }
    if (k === "p") { stop(); return this.act(S.updateTask(t, { rank: t.rank ? null : S.nextRank() })); }
    if (k === "d" || k === "t") { stop(); return this.pickFor(t, k === "d" ? "date" : "time"); }
    if (k === "e") { stop(); return this.selRows().find((r) => r.dataset.tk === this.sel)?.querySelector(".atd-ie.atd-tx")?.click(); }
    if (k === "Delete") { stop();
      if (this.delArm === this.sel && Date.now() - this.delAt < 2500) { this.delArm = null; return this.act(S.updateTask(t, null)); }
      this.delArm = this.sel; this.delAt = Date.now(); new Notice(`Press Delete again to delete “${t.text}”`, 2500); }
  }
  /* overlay exit is faster than its enter (C15): fade out 120 ms, then redraw without it */
  closeKeys() { const o = this.contentEl.querySelector(".atd-keys"); this.keysHelp = false; if (!o || matchMedia("(prefers-reduced-motion: reduce)").matches) return this.render();
    o.addClass("is-leave"); setTimeout(() => this.render(), 120); }
  keysOverlay(root) {
    const o = root.createDiv({ cls: "atd-keys", attr: { role: "dialog", "aria-modal": "true", "aria-label": "Keyboard shortcuts" } }), b = o.createDiv("atd-keys-b"), h = b.createDiv("atd-ch");
    const close = () => this.closeKeys();
    h.createSpan({ cls: "atd-title", text: "Keyboard" }); h.createSpan({ cls: "atd-sub", text: "in the dashboard, when no text field has focus" }); this.ico(h, "x", "Close (Esc)", close);
    KEYS.forEach(([sec, rows]) => { b.createEl("h4", { cls: "atd-keys-h", text: sec }); const g = b.createDiv("atd-keys-g");
      rows.forEach(([kk, l]) => { const c = g.createDiv("atd-keys-k"); kk.split(" ").forEach((x) => c.createEl("kbd", { text: x })); g.createSpan({ text: l }); }); });
    b.createDiv({ cls: "atd-sub", text: "Global keys can be changed in Settings → Hotkeys (search \"Sutra\")." });
    o.onclick = (e) => e.target === o && close();
  }
  navBtn(parent, icon, title, fn) { const b = parent.createEl("button", { cls: "atd-navb clickable-icon", attr: { title, "aria-label": title } }); setIcon(b, icon); b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; }
  monthNav(mh, m, small) {
    this.navBtn(mh, "chevron-left", "Previous month", () => { this.mDir = -1; this.go({ calMonth: m.clone().subtract(1, "month").format(DAY) }); });
    const t = mh.createSpan({ cls: "atd-mtitle", text: m.format("MMMM YYYY"), attr: { title: "Back to this month", tabindex: "0" } }); t.onclick = (e) => { e.stopPropagation(); this.go({ calMonth: null }); };
    this.navBtn(mh, "chevron-right", "Next month", () => { this.mDir = 1; this.go({ calMonth: m.clone().add(1, "month").format(DAY) }); });
    if (small) this.navBtn(mh, "maximize-2", "Expand calendar", () => this.go({ list: { kind: "month" } }));
  }
  /* everything the calendar knows about one day: events, ⏰ reminders (timed tasks + timed events + alarms), tasks, deadlines, dailies.
     Alarms repeat daily, so they show from today on. shortcut: alarm/reminder display policy is provisional, revisit with calendar sync. */
  dayState(D, k) {
    const S = this.S, today = S.today(), ev = S.eventsOn(k), dl = D.deadlines.filter((x) => !x.done && x.due === k);
    const tk = D.tasks.filter((t) => !t.checked && !t.plan && (t.due === k || t.sched === k)), done = D.tasks.filter((t) => t.checked && t.done === k).length;
    const al = k >= today ? (this.plugin.cfg.alarms || []).filter((a) => alarmOn(a, moment(k)) && (k > today || a.at > moment().format("HH:mm"))) : [];
    const rem = [...tk.filter((t) => t.at && (t.sched || t.due) === k).map((t) => [t.at, t.text]), ...ev.filter((e) => e.start).map((e) => [e.start, e.title || e.file.basename]), ...al.map((a) => [a.at, a.label || "Alarm"])].sort((a, b) => a[0].localeCompare(b[0]));
    let dly = null; if (k <= today && S.daily().length && (D.days[k] || k === today)) { const st = S.dayStats(moment(k)); dly = st.total ? st.done / st.total : null; dly = st.total ? { ...st, r: dly } : null; }
    return { ev, dl, tk, al, rem, done, dly };
  }
  /* mode: small (right card) · big (centre month) · mini (one month of the year view) */
  monthGrid(grid, m, D, mode) {
    const S = this.S, today = S.today(), selDay = this.ui.list?.kind === "day" ? this.ui.list.day : null, big = mode === "big";
    (big ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["M", "T", "W", "T", "F", "S", "S"]).forEach((d) => grid.createSpan({ cls: "atd-dow", text: d }));
    const start = m.clone().startOf("isoWeek");
    for (let i = 0; i < 42; i++) {
      const d = start.clone().add(i, "day"), k = d.format(DAY); if (i >= 35 && d.month() !== m.month()) break;
      const out = d.month() !== m.month(), st = this.dayState(D, k), { ev, dl, tk, al, dly } = st;
      const tip = [d.format("dddd D MMMM"), ev.length && `${ev.length} event${ev.length > 1 ? "s" : ""}`, dl.length && `${dl.length} deadline${dl.length > 1 ? "s" : ""}`, tk.length && `${tk.length} task${tk.length > 1 ? "s" : ""}`,
        st.rem.length && `${st.rem.length} reminder${st.rem.length > 1 ? "s" : ""}`, dly && `dailies ${dly.done}/${dly.total}`].filter(Boolean).join(" · ");
      const dcls = dly ? (dly.r >= 1 ? " is-dfull" : dly.r > 0 ? " is-dpart" : k < today ? " is-dmiss" : "") : "";
      const c = grid.createDiv({ cls: "atd-md" + (out ? " is-out" : "") + (k === today ? " is-today" : "") + (k === selDay ? " is-sel" : "") + dcls, attr: { tabindex: "0", title: tip } });
      c.createSpan({ cls: "atd-mdn", text: mode === "mini" && out ? "" : String(d.date()) });
      if (!big && !(mode === "mini" && out)) {
        const dots = c.createDiv("atd-mdots"); /* one dot per kind present: event · deadline · task · reminder */
        [["ev", ev.length], ["dl", dl.length], ["t", tk.length], ["rem", st.rem.length - (k === today ? 0 : al.length)]].forEach(([kd, n]) => n > 0 && dots.createSpan(`atd-dot is-${kd}`));
      }
      if (big) {
        if (dly) c.createDiv({ cls: "atd-mdd", text: `◐ dailies ${dly.done}/${dly.total}` });
        const items = [...ev.map((e) => ["ev", `${e.start ? e.start + " " : ""}${e.title || e.file.basename}`]), ...dl.map((x) => ["dl", `⏳ ${x.title || x.file.basename}`]), ...tk.map((t) => ["t", `${t.at ? "⏰ " + t.at + " " : "☐ "}${t.text}`]),
          ...(k === today ? al.map((a) => ["al", `⏰ ${a.at} ${a.label || "Alarm"}`]) : [])];
        items.slice(0, 8).forEach(([kind, tx]) => c.createDiv({ cls: `atd-mdi is-${kind}`, text: tx, attr: { title: tx } }));
        if (items.length > 1) { const more = c.createDiv("atd-mdmore"); this.fitters.push(() => {
          const rows = [...c.querySelectorAll(".atd-mdi")]; let n = rows.length; const left = () => { more.toggle(items.length > n); more.setText(`+${items.length - n} more`); };
          rows.forEach((r) => r.toggle(true)); left(); while (n > 1 && c.scrollHeight > c.clientHeight + 1) { rows[--n].toggle(false); left(); }
        }); }
        if (k > today && al.length) c.createDiv({ cls: "atd-mdal", text: `⏰ ${al.length}`, attr: { title: al.map((a) => `${a.at} ${a.label || "Alarm"}`).join("\n") } });
      }
      if (mode === "mini" && out) continue;
      const go = (e) => { e.stopPropagation(); this.go({ list: { kind: "day", day: k, from: mode === "small" ? undefined : "month" } }); };
      c.onclick = go; c.onkeydown = (e) => e.key === "Enter" && go(e);
    }
  }
  /* centre calendar: Month | Year (Google-style), month + year pickers, Today */
  vMonth(body, D) {
    const u = this.ui, view = u.calView || "month", m = moment(u.calMonth || this.S.today()).startOf("month"), step = view === "year" ? "year" : "month";
    const c = body.createDiv("atd-card atd-grow atd-bigcal"), h = c.createDiv("atd-mh atd-bigmh");
    h.createEl("button", { cls: "atd-hbtn", text: "Today" }).onclick = () => this.go({ calMonth: null });
    this.navBtn(h, "chevron-left", `Previous ${step}`, () => this.go({ calMonth: m.clone().subtract(1, step).format(DAY) }));
    this.navBtn(h, "chevron-right", `Next ${step}`, () => this.go({ calMonth: m.clone().add(1, step).format(DAY) }));
    if (view === "month") { const ms = h.createEl("select", { cls: "dropdown atd-msel", attr: { "aria-label": "Month" } });
      moment.months().forEach((n, i) => { const o = ms.createEl("option", { text: n, value: String(i) }); if (i === m.month()) o.selected = true; });
      ms.onchange = () => this.go({ calMonth: m.clone().month(+ms.value).format(DAY) }); }
    const ys = h.createEl("select", { cls: "dropdown atd-ysel", attr: { "aria-label": "Year" } }), y0 = moment().year();
    for (let y = Math.min(y0, m.year()) - 10; y <= Math.max(y0, m.year()) + 10; y++) { const o = ys.createEl("option", { text: String(y), value: String(y) }); if (y === m.year()) o.selected = true; }
    ys.onchange = () => this.go({ calMonth: m.clone().year(+ys.value).format(DAY) });
    h.createDiv("atd-spacer");
    const seg = h.createDiv({ cls: "atd-seg", attr: { role: "tablist" } });
    [["month", "Month"], ["year", "Year"]].forEach(([id, l]) => { const b = seg.createEl("button", { cls: view === id ? "is-active" : "", text: l, attr: { role: "tab", "aria-selected": String(view === id) } }); b.onclick = () => this.go({ calView: id }); });
    if (view === "month") return this.monthGrid(c.createDiv("atd-month is-big"), m, D, "big");
    const yr = c.createDiv("atd-year");
    for (let i = 0; i < 12; i++) {
      const mm = m.clone().month(i), box = yr.createDiv("atd-ymonth" + (mm.isSame(moment(), "month") ? " is-cur" : ""));
      const t = box.createDiv({ cls: "atd-ymt", text: mm.format("MMMM"), attr: { tabindex: "0", title: "Open month" } }); t.onclick = () => this.go({ calView: "month", calMonth: mm.format(DAY) });
      this.monthGrid(box.createDiv("atd-month is-mini"), mm, D, "mini");
    }
  }
  /* clock card body; big = centre view. Engines live in the plugin, so timers and alarms keep running when the card is not shown */
  clockBody(el, big) {
    const P = this.plugin, T = P.timer, D = this.S.data, mode = this.ui.clockMode || "pomodoro";
    const ck = el.createDiv("atd-ck" + (big ? " is-big" : ""));
    ck.createSpan({ cls: "atd-clock", text: moment().format("HH:mm") }); ck.createSpan({ cls: "atd-clock-s", text: moment().format(":ss") });
    ck.createSpan({ cls: "atd-date", text: moment().format(big ? "dddd, D MMMM YYYY" : "ddd, D MMM") });
    const na = P.nextAlarm();
    if (na && mode !== "alarm") { const n = el.createDiv({ cls: "atd-next", attr: { title: "Next alarm" } }); setIcon(n.createSpan("atd-next-i"), "alarm-clock");
      n.createSpan({ text: `${na.a.at}${na.a.label ? " · " + na.a.label : ""}` }); n.createSpan({ cls: "atd-next-in atd-sub", text: inTime(na.at) }); }
    const tabs = el.createDiv({ cls: "atd-clock-modes", attr: { role: "tablist" } });
    [["pomodoro", "Pomodoro", T.end], ["timer", "Timer", P.cd.end], ["stopwatch", "Stopwatch", P.sw.start], ["alarm", "Alarm", P.cfg.alarms.some((a) => a.on !== false)]].forEach(([id, l, live]) => {
      const b = tabs.createEl("button", { cls: "atd-cmode" + (mode === id ? " is-active" : "") + (live ? " is-running" : ""), text: l, attr: { role: "tab", "aria-selected": String(mode === id) } });
      b.onclick = (e) => { e.stopPropagation(); this.go({ clockMode: id }); };
    });
    const box = el.createDiv("atd-timer");
    const btn = (parent, icon, title, fn) => { const b = parent.createSpan({ cls: "atd-chip atd-ib", attr: { title, "aria-label": title, tabindex: "0", role: "button" } }); setIcon(b, icon); b.onclick = (e) => { e.stopPropagation(); fn(); }; return b; };
    const chip = (parent, text, on, fn) => { const b = parent.createSpan({ cls: "atd-chip" + (on ? " is-on" : ""), text, attr: { tabindex: "0", role: "button" } }); b.onclick = (e) => { e.stopPropagation(); fn(); }; };
    if (mode === "pomodoro") {
      this.focusTargetPicker(box, D);
      box.createSpan({ cls: "atd-timer-t atd-big-t", text: "--:--" });
      const ctl = box.createDiv("atd-timer-c");
      btn(ctl, T.end ? "pause" : "play", T.end ? "Pause" : "Start pomodoro", () => (T.end ? P.pauseTimer() : P.startTimer(T.label || this.focusLabel(D)))).dataset.mi = T.end ? "pause" : "play";
      box.createDiv({ cls: "atd-tprog", attr: { "data-k": "pomo", "aria-hidden": "true" } }).createEl("i");
      btn(ctl, "rotate-ccw", "Stop / reset", () => P.resetTimer());
      P.cfg.focusPresets.forEach((n) => chip(ctl, `${n}`, T.dur === n * 60, () => P.resetTimer(n)));
      box.createDiv({ cls: "atd-sub atd-timer-l", text: (T.label || this.focusLabel(D) || "pomodoro") + (T.started ? " · logged" : "") });
      const LS = P.cfg.lastStop;
      if (T.started && T.contract) box.createDiv({ cls: "atd-sub atd-block-l", text: `◎ ${T.contract.object || T.contract.first || ""}${T.contract.proof ? ` → proof: ${T.contract.proof}` : ""}`, attr: { title: CONTRACT.filter(([k]) => T.contract[k]).map(([k, l]) => `${l}: ${T.contract[k]}`).join("\n") } });
      else if (!T.started && LS?.next) box.createDiv({ cls: "atd-sub atd-block-l", text: `↻ next: ${LS.next}`, attr: { title: `${LS.label} · stopped ${LS.at}${LS.resume ? `\nresume: ${LS.resume}` : ""}` } });
    } else if (mode === "timer") {
      box.createSpan({ cls: "atd-cd-t atd-big-t", text: "--:--" });
      const ctl = box.createDiv("atd-timer-c");
      btn(ctl, P.cd.end ? "pause" : "play", P.cd.end ? "Pause" : "Start timer", () => P.cdToggle()).dataset.mi = P.cd.end ? "pause" : "play";
      box.createDiv({ cls: "atd-tprog", attr: { "data-k": "cd", "aria-hidden": "true" } }).createEl("i");
      btn(ctl, "rotate-ccw", "Reset", () => P.cdSet(Math.round(P.cd.dur / 60)));
      [5, 10, 15, 30].forEach((n) => chip(ctl, `${n}`, P.cd.dur === n * 60, () => P.cdSet(n)));
      const i = ctl.createEl("input", { type: "number", cls: "atd-cd-in", attr: { min: 1, max: 600, placeholder: "min", title: "Custom minutes, then Enter" } });
      i.onclick = (e) => e.stopPropagation(); i.onkeydown = (e) => { if (e.key === "Enter" && +i.value > 0) P.cdSet(Math.min(600, Math.round(+i.value))); };
      box.createDiv({ cls: "atd-sub atd-timer-l", text: "rings with a notice and a tone" });
    } else if (mode === "stopwatch") {
      const swt = box.createSpan({ cls: "atd-sw-t atd-big-t", text: fmtSW(P.swMs()) });
      if (P.sw.start) { const loop = () => { if (!swt.isConnected || !P.sw.start) return; swt.setText(fmtSW(P.swMs())); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
      const ctl = box.createDiv("atd-timer-c");
      btn(ctl, P.sw.start ? "pause" : "play", P.sw.start ? "Pause" : "Start stopwatch", () => P.swToggle());
      btn(ctl, "flag", "Lap", () => P.swLap()); btn(ctl, "rotate-ccw", "Reset", () => P.swReset());
      if (P.sw.laps.length) { const L = box.createDiv("atd-laps"); P.sw.laps.forEach((x, k) => L.createSpan({ cls: "atd-sub", text: `#${P.sw.laps.length - k} ${fmtSW(x)}` })); }
    } else {
      const A = P.cfg.alarms, save = () => { A.sort((x, y) => x.at.localeCompare(y.at)); P.saveSoon(); }, na = P.nextAlarm();
      const hd = box.createDiv("atd-alarm-next");
      if (na) { hd.createSpan({ cls: "atd-big-t", text: na.a.at }); const t = hd.createDiv("atd-alarm-nl");
        t.createSpan({ text: (na.a.label || "Alarm") + " · " + na.at.calendar(null, { sameDay: "[today]", nextDay: "[tomorrow]", nextWeek: "dddd", sameElse: "D MMM" }) }); t.createSpan({ cls: "atd-next-in atd-sub", text: inTime(na.at) }); }
      else hd.createSpan({ cls: "atd-sub", text: A.length ? "No alarm will ring: all off or past." : "No alarms yet. They ring while Obsidian is open." });
      /* upcoming order: the next one first, then the rest of the day, wrapping past midnight */
      const nx = new Map(A.map((a) => [a, P.nextAlarm.call({ cfg: { alarms: [{ ...a, on: true }] } })?.at?.valueOf() ?? Infinity]));
      const ord = A.map((a, k) => [a, k]).sort(([x], [y]) => nx.get(x) - nx.get(y));
      const list = box.createDiv("atd-alarms");
      ord.forEach(([a, k]) => {
        const r = list.createDiv("atd-alarm" + (a.on === false ? " is-off" : "") + (na && a === na.a ? " is-next" : ""));
        this.cb(r, a.on !== false, () => { a.on = a.on === false; save(); });
        const t = r.createEl("input", { type: "time", cls: "atd-alarm-t", attr: { "aria-label": "Alarm time" } }); t.value = a.at; t.onchange = () => { if (t.value) { a.at = t.value; save(); } };
        this.ie(r, a.label, (v) => { a.label = v; save(); }, { cls: "atd-tx", ph: "label" });
        const rc = r.createSpan({ cls: "atd-chip atd-arep" + ((a.rep || "daily") !== "daily" ? " is-on" : ""), text: "↻ " + repLabel(a), attr: { tabindex: "0", role: "button", title: "Repeat" } });
        rc.onclick = (e) => { e.stopPropagation(); this.alarmRepeatMenu(a, save).showAtMouseEvent(e); };
        this.del(r, () => { A.splice(k, 1); save(); });
        if (a.rep === "days") { const dr = list.createDiv("atd-adays");
          for (let d = 1; d <= 7; d++) { const on = (a.days || []).includes(d), b = dr.createEl("button", { cls: "atd-aday" + (on ? " is-on" : ""), text: moment().isoWeekday(d).format("dd"), attr: { "aria-pressed": String(on) } });
            b.onclick = (e) => { e.stopPropagation(); a.days = on ? a.days.filter((x) => x !== d) : [...(a.days || []), d]; save(); }; } }
        if (a.rep === "once") { const di = list.createDiv("atd-adays").createEl("input", { type: "date", cls: "atd-alarm-t", attr: { "aria-label": "Alarm date" } });
          di.value = a.date || ""; di.onclick = (e) => e.stopPropagation(); di.onchange = () => { if (di.value) { a.date = di.value; a.on = true; save(); } }; }
      });
      const add = box.createDiv("atd-alarm-new"), ti = add.createEl("input", { type: "time", cls: "atd-alarm-t", attr: { "aria-label": "New alarm time" } });
      const li = add.createEl("input", { type: "text", cls: "atd-alarm-l", attr: { placeholder: "label", "aria-label": "New alarm label" } });
      ti.value = moment().add(1, "hour").startOf("hour").format("HH:mm");
      const rs = add.createEl("select", { cls: "dropdown atd-alarm-rep", attr: { "aria-label": "Repeat" } }); REPEAT_ALARM.forEach(([id, l]) => rs.createEl("option", { value: id, text: l }));
      rs.onclick = (e) => e.stopPropagation();
      const go = () => { if (!ti.value) return; const a = { at: ti.value, label: li.value.trim(), on: true, rep: rs.value };
        if (rs.value === "days") a.days = [moment().isoWeekday()];
        if (rs.value === "once") a.date = (ti.value > moment().format("HH:mm") ? moment() : moment().add(1, "day")).format(DAY);
        A.push(a); save(); };
      add.createEl("button", { cls: "mod-cta atd-rb", text: "Add alarm" }).onclick = (e) => { e.stopPropagation(); go(); };
      li.onkeydown = (e) => e.key === "Enter" && go();
    }
  }
  alarmRepeatMenu(a, save) {
    const m = new Menu();
    REPEAT_ALARM.forEach(([id, l]) => m.addItem((i) => i.setTitle(l).setChecked((a.rep || "daily") === id).onClick(() => {
      a.rep = id; if (id === "days" && !a.days?.length) a.days = [moment().isoWeekday()];
      if (id === "once" && !a.date) a.date = (a.at > moment().format("HH:mm") ? moment() : moment().add(1, "day")).format(DAY);
      a.on = true; save(); })));
    return m;
  }
  focusLabel(D) {
    const tp = this.ui.topic && Object.values(D.courses).flatMap((c) => c.topics).find((t) => t.file.path === this.ui.topic); if (tp) return `${tp.course}/${tp.name}`;
    const p = this.ui.plan && D.byPath[this.ui.plan]; return p ? p.title : "";
  }
  renderAmbience(el) {
    const M = this.plugin.music;
    if (M) { /* ♪ now playing: the full player is the ♪ panel (right sidebar) */
      const r = el.createDiv("atd-mus"), btn = (ico, label, fn, cls = "") => { const b = r.createEl("button", { cls: `clickable-icon atd-mib ${cls}`, attr: { "aria-label": label, title: label } }); setIcon(b, ico); b.onclick = fn; return b; };
      btn("music", "Open music panel", () => M.openView(), "atd-mus-k");
      r.createDiv({ cls: "atd-mus-t", attr: { title: "Open music panel" } }).onclick = () => M.openView();
      btn("skip-back", "Previous track", () => M.prev());
      btn("play", "Play", () => (M.now().title || M.settings.lastYT ? M.toggle() : M.openView()), "atd-mus-pp");
      btn("skip-forward", "Next track", () => M.next());
      this.updateMusic(M.now());
    }
    const A = this.plugin.amb, files = this.app.vault.getFiles().filter((f) => f.path.startsWith(this.S.P.ambience + "/") && /^(mp3|ogg|wav|m4a|flac)$/i.test(f.extension));
    const row = el.createDiv("atd-amb-row");
    const ak = row.createSpan({ cls: "atd-amb-k", attr: { title: "Ambience (loops under focus)", "aria-label": "Ambience" } }); setIcon(ak, "audio-waveform");
    const sel = row.createEl("select", { cls: "dropdown atd-amb-sel" });
    [["off", "Off"], ["brown", "Brown"], ["pink", "Pink"], ["white", "White"], ...files.map((f) => ["file:" + f.path, f.basename])]
      .forEach(([v, t]) => { const o = sel.createEl("option", { text: t, value: v }); if (v === A.kind) o.selected = true; });
    sel.onchange = () => this.plugin.ambience(sel.value);
    const vol = row.createEl("input", { type: "range", cls: "atd-amb-vol", attr: { min: 0, max: 1, step: 0.05, title: "Ambience volume" } }); vol.value = String(A.vol);
    vol.oninput = () => this.plugin.setVolume(+vol.value);
  }
  updateMusic(n) {
    const r = this.contentEl.querySelector(".atd-mus"); if (!r || !n) return;
    const yt = this.plugin.music?.yt;
    r.querySelector(".atd-mus-t").setText(n.title ? `${n.title}${n.artist ? " · " + n.artist : ""}` : n.src === "yt" && yt?.alive ? (n.loggedIn ? "YouTube Music" : "YouTube Music · not signed in") : "Music · pick a playlist");
    const pp = r.querySelector(".atd-mus-pp"), want = n.playing ? "pause" : "play";
    if (pp.dataset.ico !== want) { pp.dataset.ico = want; pp.empty(); setIcon(pp, want); pp.setAttr("aria-label", n.playing ? "Pause" : "Play"); pp.title = n.playing ? "Pause" : "Play"; }
    r.toggleClass("is-playing", !!n.playing);
  }
  async openPath(p) { const f = this.S.file(p); if (f instanceof TFile) await this.showNote(f); else new Notice(`Missing: ${p}`); }
}

/* Ctrl+Shift+A from anywhere: one capture line, same syntax as the dashboard adders (C13) */
class QuickAddModal extends Modal {
  constructor(plugin, kind = "task") { super(plugin.app); this.plugin = plugin; this.kind = kind; }
  onOpen() {
    this.titleEl.setText("Quick capture");
    const modes = this.contentEl.createDiv("atd-seg atd-capture-tabs"), line = this.contentEl.createDiv("su-say-in"), i = line.createEl("input", { type: "text", cls: "atd-qadd", attr: { "aria-label": "Quick capture" } });
    this.plugin.voice?.button(line, "hear", i);
    const desc = this.contentEl.createDiv("setting-item-description"), error = this.contentEl.createDiv({ cls: "atd-exp-error", attr: { role: "alert" } });
    const update = () => { i.placeholder = this.kind === "expense" ? "250 food lunch" : this.kind === "track" ? "sleep 7.5 4 · workout calisthenics 30 · read Paper 25 · med vitamin-d" : "task   #area @fri @18:00 !   every week";
      desc.setText(this.kind === "track" ? `Kinds: ${Object.keys(TRACK_KINDS).join(" · ")}. Saved under ## Track in today's note only; never copied to Activity. Esc closes.` : this.kind === "expense" ? "Enter saves under ## Track in today's daily note. Esc closes." : "Enter adds to its #area note (or Inbox) and Priority. Esc closes.");
      modes.querySelectorAll("button").forEach((b) => { b.toggleClass("is-active", b.dataset.kind === this.kind); b.setAttr("aria-pressed", String(b.dataset.kind === this.kind)); }); };
    ["task", "expense", "track"].forEach((kind) => { const b = modes.createEl("button", { text: cap(kind), attr: { "data-kind": kind } }); b.onclick = () => { this.kind = kind; error.empty(); update(); i.focus(); }; }); update();
    i.onkeydown = async (e) => { if (e.key !== "Enter" || !i.value.trim() || this.busy) return; e.preventDefault(); const v = i.value.trim(), kind = this.kind, hold = (on) => { this.busy = i.readOnly = on; modes.querySelectorAll("button").forEach((b) => (b.disabled = on)); }; hold(true); error.empty();
      try { const S = this.plugin.store;
        if (kind === "expense") await this.plugin.captureExpense(v);
        else if (kind === "track") await this.plugin.captureTrack(v);
        else { await S.load(); await S.addTask(v, null, null); S.dirty = true; this.plugin.views().forEach((w) => w.requestRender()); }
        new Notice(kind === "track" ? "Tracked" : kind === "expense" ? "Expense saved" : "Added: " + parseTask(expandCapture(v)).text); this.close();
      } catch (e) { if (this.shut) require("./textsafe.cjs").keepText(`Not saved: ${e.message}. Your text:`, v); else { error.setText(e.message); i.focus(); } } finally { hold(false); } };
    setTimeout(() => i.focus(), 0);
  }
  onClose() { this.shut = true; this.contentEl.empty(); }
}
class ResourceTagsModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() {
    this.titleEl.setText("Organize resource tags"); const records = this.plugin.resourceTagPreview();
    this.contentEl.createEl("p", { text: `${records.length} resource notes need missing type, domain or review tags. Other tags and note text are preserved. Nothing has been written yet.` });
    const error = this.contentEl.createDiv({ attr: { role: "alert" } });
    const apply = this.contentEl.createEl("button", { text: "Add missing tags", cls: "mod-cta" }); apply.disabled = !records.length;
    apply.onclick = async () => { apply.disabled = true; let n = 0;
      try { for (const r of records) if (await this.plugin.tagResource(r.f)) n++; new Notice(`Organized ${n} resource notes`); this.close(); this.plugin.views().forEach((v) => v.requestRender()); }
      catch (e) { error.setText(`${n} notes updated; stopped: ${e.message}`); apply.disabled = false; } };
  }
  onClose() { this.contentEl.empty(); }
}
class TrackLinkModal extends Modal {
  constructor(plugin, habit, kind) { super(plugin.app); this.plugin = plugin; this.habit = habit; this.kind = kind; }
  onOpen() {
    this.titleEl.setText("Link to Routine?");
    this.contentEl.createEl("p", { text: `Let "${this.kind}" lines tick “${this.habit.name}” on that day? This saves track: ${this.kind} on the habit in Habits.md. Asked once.` });
    const row = this.contentEl.createDiv("modal-button-container"), P = this.plugin;
    row.createEl("button", { text: "Not now", attr: { type: "button" } }).onclick = async () => { P.cfg.trackDeclined = [...new Set([...P.cfg.trackDeclined, this.kind])]; await P.saveQuiet(); this.close(); };
    row.createEl("button", { text: "Link", cls: "mod-cta", attr: { type: "button" } }).onclick = async () => {
      try { await P.store.editHabits((hs) => { const y = hs.find((z) => z.name === this.habit.name); if (y) { const t = [...new Set([...[].concat(y.track || []), this.kind])]; y.track = t.length === 1 ? t[0] : t; } return hs; }, `${this.habit.name} ← track ${this.kind}`);
        P.store.dirty = true; P.views().forEach((v) => v.requestRender()); this.close(); } catch (e) { new Notice("Could not link: " + e.message); } };
  }
  onClose() { this.contentEl.empty(); }
}
class ExpenseModal extends Modal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; }
  onOpen() {
    this.titleEl.setText("Add expense"); this.modalEl.addClass("atd-exp-modal");
    const cfg = this.plugin.cfg.expenses, fields = {}, form = this.contentEl.createEl("form");
    const row = (label, name, type = "text") => { const l = form.createEl("label", { text: label }); const el = l.createEl("input", { type, attr: { name } }); fields[name] = el; return el; };
    const amount = row(`Amount (${cfg.currency})`, "amount", "number"); Object.assign(amount, { min: "0.01", max: "999999999.99", step: "0.01", required: true });
    const category = form.createEl("label", { text: "Category" }).createEl("select", { attr: { name: "category" } });
    cfg.categories.forEach((c) => category.createEl("option", { text: c, value: c }));
    row("Note (optional)", "note"); const pay = form.createEl("label", { text: "Payment (optional)" }).createEl("select", { attr: { name: "payment" } });
    [["", "Not specified"], ["upi", "UPI"], ["card", "Card"], ["cash", "Cash"]].forEach(([value, text]) => pay.createEl("option", { value, text }));
    const error = form.createDiv({ cls: "atd-exp-error", attr: { role: "alert" } }), actions = form.createDiv("atd-exp-actions");
    const cancel = actions.createEl("button", { text: "Cancel", attr: { type: "button" } }); cancel.onclick = () => this.close();
    const save = actions.createEl("button", { text: "Save expense", attr: { type: "submit" }, cls: "mod-cta" });
    form.onsubmit = async (e) => { e.preventDefault(); if (this.busy) return; this.busy = true; save.disabled = true; error.empty();
      const v = `${amount.value} ${category.value} ${fields.note.value}`.trim();
      try { await this.plugin.captureExpense(v, pay.value); this.close(); new Notice("Expense saved"); }
      catch (e) { if (this.shut) require("./textsafe.cjs").keepText(`Expense not saved: ${e.message}. Your entry:`, v); else error.setText(e.message); } finally { this.busy = false; save.disabled = false; } };
    setTimeout(() => amount.focus(), 0);
  }
  onClose() { this.shut = true; this.contentEl.empty(); }
}
/* cover picker: vault images, upload, or remove */
/* Work Block Contract / Stop State: a short form, every field optional, Skip always available */
const CONTRACT = [["object", "Object", "one named question, page, file, circuit or deliverable"], ["source", "Source", "where the needed material is"],
  ["destination", "Destination", "artifact path, paper page or physical proof"], ["first", "First physical action", "verb + object, under two minutes"],
  ["proof", "Proof", "what can be opened, read, run, photographed or handed over"], ["stop", "Hard stop", "time or proof boundary"], ["excluded", "Excluded", "attractive branches not started in this block"]];
const STOPSTATE = [["state", "State", "where the work stands"], ["evidence", "Evidence", "what exists now"], ["blocker", "Blocker", "none, or what is in the way"],
  ["next", "Next physical action", "verb + object you can do in two minutes when tired"], ["resume", "Resume condition", "when / where to pick it up"]];
class BlockModal extends Modal {
  constructor(app, { title, sub, fields, init = {}, ok, skip }) { super(app); Object.assign(this, { title, sub, fields, init, ok, skip }); this.done = false; }
  onOpen() {
    this.modalEl.addClass("atd-block-modal"); this.titleEl.setText(this.title);
    if (this.sub) this.contentEl.createDiv({ cls: "atd-sub", text: this.sub });
    const vals = { ...this.init }, inputs = {};
    this.fields.forEach(([k, l, ph], i) => { const row = this.contentEl.createDiv("atd-bm-row"); row.createEl("label", { text: l });
      const inp = (inputs[k] = row.createEl("input", { type: "text", value: vals[k] || "", attr: { placeholder: ph, "data-k": k } })); inp.oninput = () => (vals[k] = inp.value.trim());
      inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); const nx = inputs[this.fields[i + 1]?.[0]]; nx ? nx.focus() : go(); } }; });
    const go = () => { this.done = true; this.close(); this.ok(Object.fromEntries(Object.entries(vals).filter(([, v]) => v))); };
    new Setting(this.contentEl).addButton((b) => b.setButtonText("Skip").onClick(() => { this.done = true; this.close(); this.skip?.(); })).addButton((b) => b.setButtonText(this.okText || "Save").setCta().onClick(go));
    setTimeout(() => inputs[this.fields.find(([k]) => !vals[k])?.[0] || this.fields[0][0]]?.focus(), 0);
  }
  onClose() { this.contentEl.empty(); this.closed?.(); } /* Esc / ✕ = cancel: only the Skip button starts without a contract */
}

class CoverModal extends FuzzySuggestModal {
  constructor(app, onPick) { super(app); this.onPick = onPick; this.setPlaceholder("Pick a cover image from the vault, or upload one"); }
  getItems() { return [{ up: true }, { rm: true }, ...this.app.vault.getFiles().filter((f) => IMG_RE.test(f.extension))]; }
  getItemText(it) { return it.up ? "Upload image from computer…" : it.rm ? "Remove cover" : it.path; }
  onChooseItem(it) { this.onPick(it); }
}
/* 0.10.1: "Set parent…" picker over projects (the caller leaves out the project itself and its descendants) */
class ParentModal extends FuzzySuggestModal {
  constructor(app, items, onPick) { super(app); this.items = items; this.onPick = onPick; this.setPlaceholder("Parent project"); }
  getItems() { return this.items; }
  getItemText(p) { return p.title + (p.title !== p.file.basename ? ` · ${p.file.basename}` : "") + (p.archived ? " · archived" : ""); }
  onChooseItem(p) { this.onPick(p); }
}

/* ---------------- settings ---------------- */
const PATH_ROWS = [ /* [key, label, kind, description] */
  ["pillars", "Pillars", "file", "Frontmatter list `pillars` (name, color): colours the periodic routine."],
  ["rules", "Rules", "file", "Opened from Journal."],
  ["purpose", "Purpose", "file", "Opened from Journal."],
  ["newme", "Journal landing note", "file", "Purpose + read-everyday sections (callout blocks). The first Journal tab takes its name from this note. Falls back to 60 Mind/NEW ME.md."],
  ["goals", "Goals", "folder", "One note per goal (frontmatter: title, symbol, cover, contract, deadline, status)."],
  ["projects", "Projects", "folder", "One note per Work project (same fields as a goal)."],
  ["habits", "Periodic routine", "file", "Frontmatter list `habits` (habits + chores; `area: chore` labels a chore)."],
  ["inbox", "Inbox (tasks)", "file", "Tasks added without an area land here."],
  ["inboxNotes", "Inbox (notes)", "folder", "The + menu's Inbox creates untitled notes here."],
  ["work", "Work", "folder", "Tasks are read from notes in here."],
  ["areas", "Areas", "folder", "One note per area; tasks moved to an area go into its note."],
  ["deadlines", "Deadlines", "folder", "One note per deadline (frontmatter due, done)."],
  ["calendar", "Calendar", "folder", "Events and appointments (frontmatter date, start, repeat)."],
  ["problems", "Problems", "folder", "Problem notes (Journal → Problems)."],
  ["reflect", "Reflect", "folder", "Journal → Reflect data-drop entries, one note each."],
  ["scripts", "Scripts", "file", "Opened by \"I messed up\"."],
  ["method", "Problem-solving method", "file", "Opened from Journal."],
  ["kb", "Knowledge root", "folder", "Root of the Academics file tree and KB graph."],
  ["knowledge", "Courses", "folder", "<Course>/<Topic>.md notes feed Academics; lines under ## Tasks in a course's notes are its course tasks."],
  ["resources", "Resources folder", "folder", "Reference notes (frontmatter type repository, software-resource, link or video) listed in the expanded graph's Resources tab."],
  ["activity", "Activity log", "folder", "Append-only timeline, one note per day."],
  ["templates", "Templates", "folder", "Goal.md, Project.md and Problem.md templates for new notes."],
  ["home", "Home", "file", "Map note."],
];

class PathSuggest extends AbstractInputSuggest {
  constructor(app, input, kind, pick) { super(app, input); this.kind = kind; this.pick = pick; }
  getSuggestions(q) {
    const l = q.toLowerCase();
    return this.app.vault.getAllLoadedFiles()
      .filter((f) => f.path !== "/" && (this.kind === "folder" ? f instanceof TFolder : f instanceof TFile && f.extension === "md") && f.path.toLowerCase().includes(l))
      .sort((a, b) => a.path.length - b.path.length).slice(0, 40);
  }
  renderSuggestion(f, el) { el.setText(f.path); }
  selectSuggestion(f) { this.setValue(f.path); this.pick(f.path); this.close(); }
}

class ATSettingTab extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  get cfg() { return this.plugin.cfg; }
  /* Settings closed: write pending changes now */
  hide() { this.plugin.saveSoon.run(); this.plugin.saveQuiet.run(); super.hide?.(); }
  get(k) { return k.split(".").reduce((o, p) => o?.[p], this.cfg); }
  def(k) { return k.split(".").reduce((o, p) => o?.[p], DEFAULTS); }
  set(k, v) { const ps = k.split("."), last = ps.pop(); ps.reduce((o, p) => o[p], this.cfg)[last] = v; this.plugin.saveSoon(); this.previews.forEach((f) => f()); }
  /* bring live state (idle timer, playing ambience) in line with cfg */
  sync() { const T = this.plugin.timer; if (!T.end && T.left === T.dur) T.dur = T.left = this.cfg.focusMin * 60; this.plugin.setVolume(this.cfg.ambVolume); this.plugin.music?.setVolume(this.cfg.music.volume); }
  row(name, desc) { const s = new Setting(this.containerEl).setName(name); if (desc) s.setDesc(desc); return s; }

  heading(name, keys, desc) {
    const s = new Setting(this.containerEl).setName(name).setHeading(); if (desc) s.setDesc(desc);
    if (keys) s.addExtraButton((b) => b.setIcon("rotate-ccw").setTooltip(`Restore ${name.toLowerCase()} defaults`)
      .onClick(() => { keys.forEach((k) => this.set(k, structuredClone(this.def(k)))); this.sync(); this.display(); }));
  }
  toggle(k, name, desc) { this.row(name, desc).addToggle((t) => t.setValue(!!this.get(k)).onChange((v) => { this.set(k, v); if (k === "sitePermissions") this.plugin.music?.applySitePolicy(); })); }
  num(k, name, desc, { min = 0, max = 9999, scale = 1 } = {}, after) {
    this.row(name, desc).addText((t) => {
      Object.assign(t.inputEl, { type: "number", min: String(min), max: String(max) }); t.inputEl.addClass("atd-set-num");
      t.setPlaceholder(String(Math.round(this.def(k) * scale))).setValue(String(Math.round(this.get(k) * scale * 100) / 100));
      t.onChange((v) => { const n = Number(v), ok = v.trim() !== "" && Number.isFinite(n) && n >= min && n <= max;
        t.inputEl.toggleClass("is-invalid", !ok); if (ok) { this.set(k, n / scale); after?.(n / scale); } });
    });
  }
  /* comma-separated list; empty falls back to the default */
  list(k, name, desc, { nums = false, max = 12 } = {}) {
    this.row(name, desc).addText((t) => t.setPlaceholder(this.def(k).join(", ")).setValue(this.get(k).join(", ")).onChange((v) => {
      let a = v.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean);
      a = nums ? a.map(Number).filter((n) => Number.isFinite(n) && n >= 1 && n <= 240).map(Math.round) : a.map((x) => x.toLowerCase());
      a = [...new Set(a)].slice(0, max); this.set(k, a.length ? a : structuredClone(this.def(k)));
    }));
  }
  path(k, name, desc, kind, optional = false) {
    const s = this.row(name), d = s.descEl; if (desc) d.appendText(desc + " "); const st = d.createSpan("atd-set-st");
    const find = (p) => { const V = this.app.vault; return V.getAbstractFileByPath(p) || (kind === "file" ? V.getAbstractFileByPath(p + ".md") : null); };
    const check = (p) => { const f = p && find(p), ok = kind === "folder" ? f instanceof TFolder : f instanceof TFile;
      st.setText(!p ? (optional ? "Empty: built-in." : "") : ok ? "✓ found" : `⚠ no such ${kind} in this vault`); st.toggleClass("is-ok", !!p && ok); st.toggleClass("is-warn", !!p && !ok); };
    s.addText((t) => {
      const apply = (raw) => { const p = raw.trim() ? normalizePath(raw.trim()) : ""; check(p); this.set(k, p || (optional ? "" : this.def(k))); };
      t.setPlaceholder(optional ? "(built-in)" : this.def(k)).setValue(this.get(k) || "").onChange(apply); t.inputEl.addClass("atd-set-path");
      new PathSuggest(this.app, t.inputEl, kind, apply); check(this.get(k) || "");
    });
  }
  format(c, name) {
    const k = `journal.${c}Format`, s = this.row(name), d = s.descEl;
    d.appendText("Moment format (default "); d.createEl("code", { text: this.def(k) }); d.appendText("). Today: "); const pv = d.createEl("code");
    const show = () => pv.setText(this.plugin.store.periodPath(c)); this.previews.push(show); show();
    s.addText((t) => t.setPlaceholder(this.def(k)).setValue(this.get(k)).onChange((v) => this.set(k, v.trim() || this.def(k))));
  }
  /* Periodic Notes (0.x settings shape) first, then core Daily notes */
  periodicSource() {
    const pn = this.app.plugins?.getPlugin?.("periodic-notes")?.settings;
    if (pn && (pn.daily || pn.weekly || pn.monthly)) return { name: "Periodic Notes", daily: pn.daily, weekly: pn.weekly, monthly: pn.monthly };
    const dn = this.app.internalPlugins?.getPluginById?.("daily-notes"), o = dn?.enabled && dn.instance?.options;
    return o ? { name: "Daily notes (core plugin)", daily: { ...o, enabled: true } } : null;
  }
  copyPeriodic(src) {
    ["daily", "weekly", "monthly"].forEach((c) => {
      const x = src[c]; if (!x || x.enabled === false) return;
      if (x.folder?.trim()) this.cfg.paths[c] = normalizePath(x.folder);
      if (x.format?.trim()) this.cfg.journal[`${c}Format`] = x.format.trim();
      if (c === "daily" && x.template?.trim()) this.cfg.journal.dailyTemplate = normalizePath(x.template);
    });
    this.plugin.saveSoon();
  }

  musicSection() {
    const M = this.plugin.music, keys = Object.keys(DEFAULTS.music).filter((k) => !MUSIC_KEEP.includes(k) && k !== "tab" && k !== "active").map((k) => `music.${k}`);
    this.heading("Music", keys, "The ♪ panel (ribbon ♪ or command Music: Open music panel): YouTube Music and local files. Saved playlists, library cache and last played are kept by the reset buttons.");
    if (!M) { this.row("Not available here", "Music needs Obsidian desktop (it uses a browser view and local files)."); return; }
    const L = Music, c = this.cfg.music;
    this.row("YouTube Music account", "Google refuses passwords typed inside Obsidian. Sign in once in a temporary Edge window instead: close Edge when YouTube Music has opened, and only the YouTube part of the login moves into this vault's Obsidian player (Premium = no ads, your playlists, recommendations and autoplay); the Google-wide part (Gmail, Drive) is never copied. Edge is then closed and its temporary profile deleted. The login lasts until you sign out or remove the device in your Google Account.")
      .addButton((b) => b.setButtonText("Sign in via Edge").setCta().onClick(() => M.signInWithEdge()))
      .addButton((b) => b.setButtonText("Login check").onClick(() => M.showLoginReport()))
      .addButton((b) => b.setButtonText("YouTube only").setTooltip("Remove the Google-wide part of the login (Gmail, Drive) and keep only YouTube's").onClick(() => M.restrictToYouTube()))
      .addButton((b) => b.setButtonText("Sign out").onClick(() => M.signOutYT()))
      .addExtraButton((b) => b.setIcon("monitor-play").setTooltip("Open player").onClick(() => M.yt.show()));
    this.toggle("music.autostartYT", "Start YouTube Music with Obsidian", "Loads the player in the background at startup (about +335 MB RAM, measured). Off = it starts on first play.");
    this.row("Music volume", "Same as the ♪ panel slider.").addSlider((s) => s.setLimits(0, 100, 5).setValue(c.volume).setDynamicTooltip().onChange((v) => M.setVolume(v)));
    this.row("Music folders", "One per line: vault folders (90 System/Ambience), absolute folders (C:/Music), or .m3u / .m3u8 lists. Shown in the ♪ panel's Local files tab.")
      .addTextArea((t) => { t.setPlaceholder(DEFAULTS.music.localFolders.join("\n")).setValue(c.localFolders.join("\n")).onChange((v) => { const a = v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); this.set("music.localFolders", a.length ? a : structuredClone(DEFAULTS.music.localFolders)); M.local.cache.clear(); }); t.inputEl.rows = 3; });
    this.path("music.playlistsNote", "Playlists note", "Saved playlists live in this note's frontmatter (order = display order); created on the first save.", "file");
    const list = M.store.current(), box = this.containerEl.createDiv("atd-set-playlists");
    if (!list.length) box.createEl("p", { cls: "setting-item-description", text: "No saved playlists yet. Add a YouTube / YT Music link or a local folder below, or use the ♪ panel." });
    list.forEach((e, i) => {
      new Setting(box).setDesc(L.isYTEntry(e) ? "YouTube Music · " + (e.id || e.url || "") : e.path || "")
        .addText((t) => t.setValue(e.name).onChange((v) => { e.name = v; clearTimeout(this.plTm); this.plTm = setTimeout(() => M.store.save(list), 600); }))
        .addExtraButton((b) => b.setIcon("arrow-up").setTooltip("Move up").setDisabled(i === 0).onClick(async () => { await M.moveEntry(list, i, i - 1); this.display(); }))
        .addExtraButton((b) => b.setIcon("arrow-down").setTooltip("Move down").setDisabled(i === list.length - 1).onClick(async () => { await M.moveEntry(list, i, i + 1); this.display(); }))
        .addExtraButton((b) => b.setIcon("trash").setTooltip("Remove").onClick(async () => { list.splice(i, 1); await M.store.save(list); this.display(); }));
    });
    let link = "";
    this.row("Add playlist", "A YouTube / YT Music playlist, album or video link, or a local folder / .m3u path.")
      .addText((t) => t.setPlaceholder("music.youtube.com/playlist?list=…  or  C:/Music/Focus").onChange((v) => (link = v.trim())))
      .addButton((b) => b.setButtonText("Add").onClick(async () => {
        if (!link) return;
        if (L.parseYT(link)) await M.addLink(link);
        else { const l = M.store.current(); l.push({ name: L.baseName(link.replace(/[\\/]+$/, "")) || link, source: L.LISTFILE.test(link) ? "m3u" : "folder", path: link.replace(/\\/g, "/") }); await M.store.save(l); }
        setTimeout(() => this.display(), 300);
      }));
  }
  display() {
    const el = this.containerEl, c = this.cfg; el.empty(); el.addClass("atd-settings"); this.previews = [];
    el.createEl("p", { cls: "setting-item-description", text: "Changes apply to the open dashboard at once. Only values you change are stored; everything else follows the plugin defaults." });

    new Setting(el).setName("Offline library").setDesc("The Sutra guide and tool references. Works without a network.").addButton((b) => b.setButtonText("Open").onClick(() => require('./guide.cjs').open(this.plugin)));
    new Setting(el).setName("Shape Sutra").setDesc("What Today shows, the order of the right side, spacing, start screens, and what Sutra has learned from use.").addButton((b) => b.setButtonText("Open").onClick(() => require('./today.cjs').dialog(this.plugin)));
    this.heading("Devspace");
    this.toggle("phoneLab", "Show experiments", "Adds Compare CSV to the engineering log and the iPhone handoff command (manual, plaintext JSON files, no sync). Both are unfinished: use sample data.");
    this.row("Extra tool folders", "Folders with compilers and other programs that Devspace does not find by itself. Separate them with ;").addText((t) => t.setPlaceholder("none").setValue(this.get("toolFolders").join("; ")).onChange((v) => { this.set("toolFolders", v.split(";").map((x) => x.trim()).filter(Boolean)); require("./devcore.cjs").also(this.get("toolFolders")); }));
    require('./devspace.cjs').setup(this.containerEl);
    if (this.plugin.voice) { this.heading("Voice", ["voice"], "Dictate into the field you are in, and have a selection or page read aloud. It runs on this computer: nothing you say or read leaves it."); this.plugin.voice.setup(this.containerEl.createDiv()).catch((e) => new Notice(e.message)); }
    this.heading("General", ["openOnStartup", "reminders", "systemNotify"]);
    this.toggle("sitePermissions", "Allow site permissions in embedded pages", "Off (default): camera, microphone, location, notifications, MIDI, clipboard read, screen capture and similar requests from the music player and Obsidian's web viewer are refused without a prompt. Open such links in your external browser. Fullscreen video stays allowed. Applies at once.");
    this.toggle("contract", "Work block contract", "Starting a pomodoro asks for the contract (object · source · destination · first physical action · proof · hard stop · excluded); stopping asks for the stop state. Both can be skipped. Written to the daily note under ## Work blocks.");
    this.toggle("openOnStartup", "Open on startup", "Open the dashboard tab when Obsidian starts. Turn off if another plugin (e.g. Homepage) picks the start page.");
    this.toggle("reminders", "⏰ reminders", "Pop a notice at the ⏰ time on today's tasks (while Obsidian is open).");
    this.toggle("systemNotify", "System notification too", "Also send an operating-system notification with each reminder.");

    this.heading("Sections", ["goals"], "Turn whole sections of the dashboard on or off. Notes are never changed.");
    this.toggle("goals", "Goals", "The Goals root, goal tiles and pages, the Goals hub in the graph, the goals badge and card, and the New goal command. Off: goal notes stay as they are, and their tasks still show in the task lists.");

    this.heading("Resource graph colours", ["resourceGraph"], "Domain/type/review colours are separate from selection. Palette controls and legend are in Resources; other graph groups stay unchanged.");
    this.toggle("resourceGraph.enabled", "Managed resource colours in native graphs", "Resource groups precede broad folder colours. Off restores your normal saved graph colour groups.");
    this.toggle("resourceGraph.autoTag", "Tag new or edited resource notes", "Adds ref/type, domain/subject and resource/review-state tags only after resource notes are created or edited. Existing notes are not rewritten on open.");
    this.heading("Trackers · Expenses", ["expenses"], "Daily notes are the record: ## Track. No bank connection or automatic import.");
    this.row("Currency symbol", "Display/capture symbol only. Records stay in rupees (₹); changing the symbol does not convert amounts.").addText((t) => t.setValue(c.expenses.currency).onChange((v) => {
      const ok = v.trim().length > 0 && v.trim().length <= 4 && !/[\s\d<>\[\]]/.test(v); t.inputEl.toggleClass("is-invalid", !ok); if (ok) this.set("expenses.currency", v.trim()); }));
    this.row("Categories", "Comma-separated. Other is always available for unrecognised categories.").addText((t) => t.setValue(c.expenses.categories.join(", ")).onChange((v) => {
      const cats = [...new Map(v.split(",").map((x) => x.trim()).filter((x) => x && !/[\r\n\[\]#]/.test(x)).map((x) => [x.toLowerCase(), x])).values()].slice(0, 20);
      if (!cats.some((x) => x.toLowerCase() === "other")) cats.push("Other"); this.set("expenses.categories", cats); }));
    this.row("Monthly budget", "One total budget. Leave empty for totals only; no per-category limits.").addText((t) => {
      t.setValue(c.expenses.budget == null ? "" : String(c.expenses.budget)); t.inputEl.type = "number"; t.inputEl.min = "0"; t.inputEl.step = "0.01";
      t.onChange((v) => { try { const n = v.trim() ? expenseCents(v, true) / 100 : null; t.inputEl.removeClass("is-invalid"); this.set("expenses.budget", n); } catch (_) { t.inputEl.addClass("is-invalid"); } }); });

    this.heading("Pomodoro & ambience", ["focusMin", "focusPresets", "ambVolume", "paths.ambience"]);
    this.num("focusMin", "Default pomodoro length (min)", "Length the timer starts with. Start, pause, stop and completion are written to the Activity log.", { min: 1, max: 240 }, () => this.sync());
    this.list("focusPresets", "Quick lengths (min)", "Comma-separated, up to 4; shown as chips under the clock.", { nums: true, max: 4 });
    this.row("Ambience volume", "Start volume; the dashboard slider updates it.")
      .addSlider((s) => s.setLimits(0, 1, 0.05).setValue(c.ambVolume).setDynamicTooltip().onChange((v) => this.plugin.setVolume(v)));
    this.path("paths.ambience", "Sound folder", "Audio files here (mp3, ogg, wav, m4a, flac) join the ambience menu.", "folder");

    this.musicSection();

    this.heading("Areas", ["choreAreas", "studyArea", "habitAreas"], "A task's area is its first #tag, or the note it sits in.");
    this.list("choreAreas", "Chore labels", "Routine items with one of these areas are labelled chore. The first one tags new chores.");
    this.row("Study area", "Area given to course tasks that have no #tag of their own.")
      .addText((t) => t.setPlaceholder(DEFAULTS.studyArea).setValue(c.studyArea).onChange((v) => this.set("studyArea", v.trim().replace(/^#/, "").toLowerCase() || DEFAULTS.studyArea)));
    this.list("habitAreas", "Periodic labels", "Choices when cycling a periodic Daily's label.");

    this.heading("Journal", ["paths.daily", "paths.weekly", "paths.monthly", "journal"], "Where daily, weekly and monthly notes live and how their files are named. Changing a format does not rename existing notes.");
    const src = this.periodicSource();
    if (src) this.row(`Copy from ${src.name}`, `Take the folders, file-name formats and daily template set in ${src.name}.`)
      .addButton((b) => b.setButtonText("Copy").onClick(() => { this.copyPeriodic(src); this.display(); new Notice(`Journal settings copied from ${src.name}.`); }));
    [["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]].forEach(([k, L]) => { this.path(`paths.${k}`, `${L} notes folder`, "", "folder"); this.format(k, `${L} file name`); });
    this.path("journal.dailyTemplate", "Daily note template", "Used when the dashboard creates a daily note; {{date}}, {{date:FMT}}, {{title}}, {{time}}, {{yesterday}}, {{tomorrow}} are filled in. Keep ## Plan, ## Habits, ## Log, ## Notes (missing ones are added at the end).", "file", true);

    this.heading("Vault paths", [...PATH_ROWS.map(([k]) => `paths.${k}`), "skip"], "Files and folders the dashboard reads and writes. Type to search the vault.");
    PATH_ROWS.forEach(([k, label, kind, desc]) => this.path(`paths.${k}`, label, desc, kind));
    this.row("Ignored folders", "Never scanned for tasks; one folder per line. The courses folder is still read for Academics.").addTextArea((t) => {
      t.setValue(c.skip.join("\n")).onChange((v) => this.set("skip", v.split("\n").map((x) => normalizePath(x.trim())).filter((x) => x && x !== "/"))); t.inputEl.rows = 3;
    });
    this.row("Extra wiki folders", "One vault folder per line (e.g. wikis synced from the Pi). Shown under the Knowledge tree and in the KB graph, each with its own colour.").addTextArea((t) => {
      t.setPlaceholder("Pi Wiki").setValue((c.wikiFolders || []).join("\n")).onChange((v) => this.set("wikiFolders", [...new Set(v.split("\n").map((x) => x.trim() && normalizePath(x.trim())).filter((x) => x && x !== "/"))])); t.inputEl.rows = 2;
    });

    this.heading("Graph", ["graph", "ngraph"], "Dashboard graphs use Obsidian's own graph; their filters, groups, display and forces are set from the ⚙ inside each graph and saved per graph here (your vault's graph.json is never changed). The button restores the defaults.");

    this.heading("Reset");
    this.row("Restore all defaults", "Forget every setting above. Notes are not touched.").addButton((b) => b.setButtonText("Restore").setWarning().onClick(() => {
      if (!b.buttonEl.hasClass("is-armed")) { b.buttonEl.addClass("is-armed"); b.setButtonText("Click again to confirm"); setTimeout(() => { b.buttonEl.removeClass("is-armed"); b.setButtonText("Restore"); }, 3000); return; }
      const keep = Object.fromEntries(MUSIC_KEEP.map((k) => [k, this.cfg.music[k]]));
      this.plugin.cfg = mergeCfg({ music: keep }); this.sync(); this.plugin.saveSoon(); this.display(); new Notice("Sutra settings restored to defaults.");
    }));
  }
}

/* ===================== Music (♪): YouTube Music + local files =====================
 * Folded in from the standalone at-music 0.1.0 plugin (archive/at-music-0.1.0-standalone/). Desktop only.
 *  YouTube Music  the real music.youtube.com in a plugin-owned <webview> (Obsidian's per-vault partition).
 *                 Sign in once inside it; Premium account = no ads. The webview lives on document.body
 *                 (hidden off-screen, or shown as an overlay), so layout changes never stop the music.
 *                 Control = the page's own player API (#movie_player) via executeJavaScript;
 *                 library = the page's own innertube API (same session, no exported cookies).
 *  Local          vault folders, absolute folders or .m3u lists, played by one <audio>.
 *  Playlists      frontmatter list in cfg.music.playlistsNote (order = display order).
 *  Scoped in an IIFE so its helper names (VIEW, DEFAULTS, Store) do not clash with the dashboard's. */
const DASH_DEFAULTS = DEFAULTS;
const Music = (() => {
"use strict";
const { Plugin, ItemView, PluginSettingTab, Setting, Notice, Platform, Modal, SuggestModal, Menu, normalizePath, setIcon } = require("obsidian");

const VIEW = "sutra-music";
const YTM = "https://music.youtube.com";
const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;
const LISTFILE = /\.m3u8?$/i;
const NETWORK = /^[\\/]{2}/;
const DEFAULTS = DASH_DEFAULTS.music;

/* ---------------- helpers ---------------- */
const fmt = (s) => {
  if (!isFinite(s) || s < 0) return "0:00";
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`;
};
const isAbs = (p) => /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(p || "");
const baseName = (p) => String(p).replace(/\\/g, "/").split("/").pop().replace(/\.[^.]+$/, "");
const natural = (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" });
const chromeUA = () => navigator.userAgent.replace(/\s(obsidian|Electron)\/\S+/gi, "");
/* Obsidian's own per-vault browser storage (the core Web viewer uses it too): kept while the vault is
   registered. Any other name is outside Obsidian's keep-list contract. */
/* AT-SEC-02: diagnostics are vault text. Strip URL queries/fragments, credential-like key=value pairs and long opaque strings before they are kept. */
const redact = (v) => (typeof v !== "string" ? v : v
  .replace(/((?:https?:)?\/[^\s?#"']*)[?#][^\s"']*/g, "$1?…")
  .replace(/\b(bearer|basic)\s+[^\s"',;]+/gi, "$1 [redacted]")
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
  .replace(/\b(token|access_token|id_token|key|api_?key|auth\w*|sig|signature|sid|\w*sapisid\w*|cookie|session\w*|pot|password|bearer)(["']?\s*[:=]\s*["']?|\s+)[^\s&"',;}]+/gi, "$1$2[redacted]")
  .replace(/[A-Za-z0-9_\-%+]{32,}={0,2}/g, (m) => `[opaque ${m.length}]`)); /* no "/" or ".": hosts and paths stay readable */
const webPartition = (app) => (typeof app.getWebviewPartition === "function" ? app.getWebviewPartition() : "persist:vault-" + app.appId);
const isYTEntry = (e) => /^(ytmusic|youtube|yt)$/i.test(e?.source || "");

/** Accepts music.youtube.com / youtube.com / youtu.be links, browse links and bare IDs. */
function parseYT(input) {
  const s = String(input || "").trim();
  if (!s) return null;
  if (/^VL[\w-]+$/.test(s)) return { kind: "list", id: s.slice(2) };
  if (/^(PL|OLAK5uy_|RD|UU|FL|LL|LM$|SE$)[\w-]*$/.test(s)) return { kind: "list", id: s };
  if (/^MPREb_[\w-]+$/.test(s)) return { kind: "browse", id: s };
  if (/^[\w-]{11}$/.test(s)) return { kind: "video", id: s };
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : "https://" + s); } catch (e) { return null; }
  if (!/(^|\.)(youtube\.com|youtu\.be)$/i.test(u.hostname)) return null;
  const list = u.searchParams.get("list");
  const v = u.searchParams.get("v") || (/youtu\.be$/i.test(u.hostname) ? u.pathname.slice(1) : null);
  const browse = (u.pathname.match(/^\/browse\/([\w-]+)/) || [])[1];
  if (browse) return browse.startsWith("VL") ? { kind: "list", id: browse.slice(2) } : { kind: "browse", id: browse };
  if (list) return { kind: "list", id: list, v: v || undefined };
  if (v) return { kind: "video", id: v };
  const ch = (u.pathname.match(/^\/channel\/([\w-]+)/) || [])[1];
  if (ch) return { kind: "browse", id: ch };
  return null;
}
function ytUrl(ref) {
  if (!ref) return YTM;
  if (ref.kind === "list") return `${YTM}/watch?list=${encodeURIComponent(ref.id)}${ref.v ? "&v=" + encodeURIComponent(ref.v) : ""}`;
  if (ref.kind === "video") return `${YTM}/watch?v=${encodeURIComponent(ref.id)}`;
  return `${YTM}/browse/${encodeURIComponent(ref.id)}`;
}

/* ---------------- functions injected into the YT Music page (must be self-contained) ---------------- */
function PAGE_STATE(arg) {
  const p = document.getElementById("movie_player"), v = document.querySelector("video");
  const m = navigator.mediaSession && navigator.mediaSession.metadata;
  const vd = (p && p.getVideoData && p.getVideoData()) || {};
  /* player-bar buttons by label: YT Music A/B-tests two bar layouts, labels survive both */
  const lab = (re) => {
    const all = [...document.querySelectorAll("[aria-label],[title]")].filter((e) => !e.closest("#movie_player, ytmusic-player-queue-item") && re.test(e.getAttribute("aria-label") || e.getAttribute("title") || ""));
    const b = all.find((e) => e.getBoundingClientRect().width > 0) || all[0];
    return b ? b.getAttribute("aria-label") || b.getAttribute("title") || "" : "";
  };
  const hdr = document.querySelector("ytmusic-queue-header-renderer");
  const st = p && p.getPlayerState ? p.getPlayerState() : -2;
  const cfg = window.ytcfg && window.ytcfg.get ? window.ytcfg : null;
  const out = {
    ok: true,
    url: location.href,
    onYTM: location.hostname === "music.youtube.com",
    loggedIn: !!(cfg && cfg.get("LOGGED_IN")),
    st,
    playing: st === 1 || st === 3,
    ad: !!(p && p.classList.contains("ad-showing")),
    title: (m && m.title) || vd.title || "",
    artist: (m && m.artist) || vd.author || "",
    album: (m && m.album) || "",
    art: m && m.artwork && m.artwork.length ? m.artwork[m.artwork.length - 1].src : "",
    videoId: vd.video_id || "",
    t: p && p.getCurrentTime ? p.getCurrentTime() : v ? v.currentTime : 0,
    d: p && p.getDuration ? p.getDuration() : v ? v.duration : 0,
    vol: p && p.getVolume ? p.getVolume() : 100,
    repeat: lab(/^repeat/i),
    ...(() => { /* diagnostics: media element + visible YT dialogs */
      if (!v) return { vis: document.visibilityState };
      let ahead = null;
      for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime + 0.5) ahead = Math.round((v.buffered.end(i) - v.currentTime) * 10) / 10;
      const seen = (sel) => { const e = document.querySelector(sel); return e && e.getBoundingClientRect().width > 0 ? ((e.innerText || "").trim().replace(/\s+/g, " ").slice(0, 160) || sel) : ""; };
      return { ahead, rs: v.readyState, ns: v.networkState, verr: v.error ? v.error.code : 0, vpaused: v.paused, vis: document.visibilityState,
        dlg: [seen(".ytp-error"), seen("ytmusic-you-there-renderer"), seen("tp-yt-paper-toast[opened]"), seen("tp-yt-paper-dialog:not([aria-hidden=true])")].filter(Boolean).join(" | ") };
    })(),
    from: hdr ? (hdr.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean)[1] || "" : "",
  };
  if (arg && arg.queue) {
    out.queue = [...document.querySelectorAll("ytmusic-player-queue ytmusic-player-queue-item")]
      .filter((q) => !q.closest("#automix-contents"))
      .slice(0, 300)
      .map((q) => ({
        title: ((q.querySelector(".song-title") || {}).textContent || "").trim(),
        artist: ((q.querySelector(".byline") || {}).textContent || "").trim(),
        cur: q.hasAttribute("selected"),
      }));
  }
  return out;
}

function PAGE_CMD(a) {
  const p = document.getElementById("movie_player");
  const click = (re) => {
    const all = [...document.querySelectorAll("[aria-label],[title]")].filter((e) => !e.closest("#movie_player, ytmusic-player-queue-item") && re.test(e.getAttribute("aria-label") || e.getAttribute("title") || ""));
    const b = all.find((e) => e.getBoundingClientRect().width > 0) || all[0];
    if (!b) return false;
    (b.tagName === "BUTTON" ? b : b.querySelector("button") || b).click();
    return true;
  };
  if (!p) return false;
  switch (a.cmd) {
    case "toggle": { const s = p.getPlayerState(); if (s === 1 || s === 3) p.pauseVideo(); else p.playVideo(); return true; }
    case "play": p.playVideo(); return true;
    case "pause": p.pauseVideo(); return true;
    case "next": if (p.nextVideo) p.nextVideo(); else click(/^next$/i); return true;
    case "prev": if (p.previousVideo) p.previousVideo(); else click(/^previous$/i); return true;
    case "seek": p.seekTo(a.t, true); return true;
    case "vol": if (p.isMuted && p.isMuted()) p.unMute(); p.setVolume(a.v); return true;
    case "shuffle": return click(/^shuffle$/i);
    case "repeat": return click(/^repeat/i);
    case "jump": {
      const items = [...document.querySelectorAll("ytmusic-player-queue ytmusic-player-queue-item")].filter((q) => !q.closest("#automix-contents"));
      const q = items[a.i];
      if (!q) return false;
      (q.querySelector("ytmusic-play-button-renderer") || q).click();
      return true;
    }
  }
  return false;
}

/** In-app navigation: YT Music's own router. No reload, so its beforeunload guard
 *  (which silently aborts loadURL while music plays) never fires. */
function PAGE_NAV(ep) {
  const app = document.querySelector("ytmusic-app");
  if (!app) return false;
  (document.querySelector("ytmusic-player-bar") || app).dispatchEvent(new CustomEvent("yt-navigate", { bubbles: true, composed: true, detail: { endpoint: ep } }));
  return true;
}

/** innertube calls from inside the signed-in page: same session, no cookie export. */
async function PAGE_API(arg) {
  const cfg = window.ytcfg;
  if (!cfg || !cfg.get) return { error: "YouTube Music is still loading" };
  const ck = Object.fromEntries(document.cookie.split("; ").filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
  const origin = location.origin;
  const sha1 = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const call = async (body, qs) => {
    const ts = Math.floor(Date.now() / 1000), auth = [];
    for (const [c, label] of [["SAPISID", "SAPISIDHASH"], ["__Secure-1PAPISID", "SAPISID1PHASH"], ["__Secure-3PAPISID", "SAPISID3PHASH"]])
      if (ck[c]) auth.push(label + " " + ts + "_" + (await sha1(ts + " " + ck[c] + " " + origin)));
    const headers = {
      "Content-Type": "application/json",
      "X-Origin": origin,
      "X-Goog-AuthUser": String(cfg.get("SESSION_INDEX") ?? 0),
      "X-Youtube-Client-Name": String(cfg.get("INNERTUBE_CONTEXT_CLIENT_NAME") ?? 67),
      "X-Youtube-Client-Version": String(cfg.get("INNERTUBE_CLIENT_VERSION") ?? ""),
    };
    if (auth.length) headers.Authorization = auth.join(" ");
    const r = await fetch("/youtubei/v1/browse?prettyPrint=false" + (qs || ""), { method: "POST", credentials: "include", headers, body: JSON.stringify({ context: cfg.get("INNERTUBE_CONTEXT"), ...body }) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  };
  const runs = (x) => (x && x.runs ? x.runs.map((r) => r.text).join("") : (x && x.simpleText) || "");
  try {
    if (arg.mode === "title") {
      const j = await call({ browseId: arg.id });
      const t = ((j.microformat && j.microformat.microformatDataRenderer && j.microformat.microformatDataRenderer.title) || "").replace(/\s+-\s+YouTube Music$/i, "");
      const pl = (JSON.stringify(j).match(/"playlistId":"(OLAK5uy_[\w-]+)"/) || [])[1] || null;
      return { title: t, playlistId: pl };
    }
    if (arg.mode === "library") {
      if (!cfg.get("LOGGED_IN") && !arg.test) return { error: "signed-out" };
      const out = [], seen = new Set(), tokens = new Set();
      for (const bid of arg.ids || ["FEmusic_liked_playlists", "FEmusic_liked_albums"]) {
        let j = await call({ browseId: bid }), pages = 0;
        while (j && pages++ < 20) {
          let token = null;
          const walk = (o) => {
            if (!o || typeof o !== "object") return;
            if (Array.isArray(o)) { for (const x of o) walk(x); return; }
            const r = o.musicTwoRowItemRenderer || o.musicResponsiveListItemRenderer;
            if (r) {
              const nav = r.navigationEndpoint && r.navigationEndpoint.browseEndpoint && r.navigationEndpoint.browseEndpoint.browseId;
              const col = (i) => r.flexColumns && r.flexColumns[i] && r.flexColumns[i].musicResponsiveListItemFlexColumnRenderer && r.flexColumns[i].musicResponsiveListItemFlexColumnRenderer.text;
              const thumbs = ((r.thumbnailRenderer || r.thumbnail || {}).musicThumbnailRenderer || {}).thumbnail;
              if (nav && !seen.has(nav) && (nav.startsWith("VL") || nav.startsWith("MPREb"))) {
                seen.add(nav);
                out.push({
                  name: runs(r.title) || runs(col(0)),
                  sub: runs(r.subtitle) || runs(col(1)),
                  art: (thumbs && thumbs.thumbnails && thumbs.thumbnails[0] && thumbs.thumbnails[0].url) || "",
                  kind: nav.startsWith("VL") ? "list" : "album",
                  id: nav.startsWith("VL") ? nav.slice(2) : nav,
                });
              }
            }
            const c = (o.nextContinuationData && o.nextContinuationData.continuation) || (o.continuationCommand && o.continuationCommand.token);
            if (c && !tokens.has(c)) token = c;
            for (const k in o) walk(o[k]);
          };
          walk(j);
          if (!token) break;
          tokens.add(token);
          j = await call({ continuation: token }, "&ctoken=" + encodeURIComponent(token) + "&continuation=" + encodeURIComponent(token) + "&type=next");
        }
      }
      return { items: out };
    }
  } catch (e) {
    return { error: String((e && e.message) || e) };
  }
  return { error: "unknown mode" };
}

/* ---------------- YouTube Music engine ---------------- */
class YTEngine {
  constructor(plugin) {
    this.plugin = plugin;
    this.wv = null;
    this.host = null;
    this.ready = false;
    this.everReady = false;
    this.waiters = [];
    this.state = {};
    this.shown = false;
  }
  get alive() { return !!this.wv; }

  ensure(url) {
    if (this.wv) return;
    if (!this.plugin.applySitePolicy()) { /* without the rules the page could ask for the microphone or location */
      this.state = { error: "YouTube Music was not opened: its permission rules could not be set. Restart Obsidian and try again." };
      new Notice(this.state.error, 8000); this.plugin.emit(); return;
    }
    const host = (this.host = document.body.createDiv({ cls: "atm-host" }));
    const bar = host.createDiv({ cls: "atm-host-bar" });
    const btn = (icon, label, fn) => { const b = bar.createEl("button", { cls: "clickable-icon", attr: { "aria-label": label } }); setIcon(b, icon); b.onclick = fn; return b; };
    btn("arrow-left", "Back", () => this.wv && this.wv.canGoBack() && this.wv.goBack());
    btn("home", "YouTube Music home", () => this.navigate({ kind: "browse", id: "FEmusic_home" }));
    btn("library", "Library", () => this.navigate({ kind: "browse", id: "FEmusic_library_landing" }));
    bar.createSpan({ cls: "atm-host-title", text: "YouTube Music · hide this window and the music keeps playing" });
    btn("x", "Hide player", () => this.hide());

    const wv = (this.wv = document.createElement("webview"));
    wv.setAttribute("partition", webPartition(this.plugin.app));
    wv.setAttribute("useragent", chromeUA());
    wv.setAttribute("webpreferences", "backgroundThrottling=no");
    wv.setAttribute("src", url || YTM);
    const guard = () => { if (!this.navGuard) try { /* AT-SEC-04 preflight: refuse before the request leaves (did-start-navigation below stays as fallback) */
        const wc = require("electron").remote.webContents.fromId(wv.getWebContentsId()), deny = (e, u) => { if (okHost(u)) return; e.preventDefault(); this.preBlocked = String(u); this.plugin.log("nav-blocked", { url: String(u).replace(/[?#].*$/, "").slice(0, 120), stage: "preflight" }); };
        wc.on("will-navigate", deny); wc.on("will-redirect", (e, u, inPlace, main) => { if (main) deny(e, u); }); this.navGuard = wc;
      } catch (e) { this.plugin.log("nav-guard", { error: String(e.message || e) }); } };
    wv.addEventListener("did-attach", guard); /* before the first page has loaded; dom-ready tries again if that was too early */
    wv.addEventListener("dom-ready", () => { guard(); this.everReady = true; this.state = Object.assign({}, this.state, { error: null }); this.setReady(); });
    // an aborted navigation leaves the old page alive: control must keep working
    wv.addEventListener("did-stop-loading", () => { if (this.everReady && !this.ready) this.setReady(); });
    wv.addEventListener("did-start-navigation", (e) => { if (e.isMainFrame && !e.isInPlace) this.ready = false; });
    /* AT-SEC-04: the main frame stays on YouTube (+ Google consent/account pages YouTube redirects through); anything else is stopped and the player reloads. No allowpopups attribute = no popups. */
    const okHost = (u) => { try { const x = new URL(u); return x.protocol === "https:" && /(^|\.)youtube\.com$|^accounts\.google\.com$|^consent\.google\.com$/.test(x.hostname); } catch (e) { return /^about:blank/.test(String(u)); } };
    wv.addEventListener("did-start-navigation", (e) => { if (!e.isMainFrame || okHost(e.url)) return; if (this.preBlocked === String(e.url)) { this.preBlocked = null; return; } /* already refused before the request */
      this.plugin.log("nav-blocked", { url: String(e.url).replace(/[?#].*$/, "").slice(0, 120) }); try { wv.stop(); } catch (x) {} setTimeout(() => { try { wv.loadURL(YTM + "/"); } catch (x) {} }, 50); });
    try { /* downloads from the music guest are refused; other webviews in the shared partition are untouched */
      const sess = require("electron").remote?.session?.fromPartition(webPartition(this.plugin.app));
      if (sess && !sess.__atdNoDl) { sess.__atdNoDl = true; sess.on("will-download", (ev, item, wc) => { try { if (/(^|\.)youtube\.com$/.test(new URL(wc.getURL()).hostname)) { ev.preventDefault(); this.plugin.log("download-blocked", { name: item.getFilename() }); } } catch (x) {} }); }
    } catch (e) { this.plugin.log("download-guard", { error: String(e.message || e) }); }
    wv.addEventListener("did-fail-load", (e) => {
      if (!e.isMainFrame) return;
      if (e.errorCode === -3) { if (this.everReady) this.setReady(); return; }
      this.state = { error: "Load failed: " + e.errorDescription };
      this.plugin.emit();
    });
    wv.addEventListener("render-process-gone", () => { this.ready = false; this.state = { error: "YouTube Music crashed. Open the player to reload." }; this.plugin.emit(); });
    /* flight recorder (Music: Save diagnostics report) */
    const L = (k, d) => this.plugin.log(k, d), short = (u) => String(u || "").replace("https://music.youtube.com", "").replace(/[?#].*$/, "").slice(0, 120); /* paths only: queries carry ids/tokens */
    wv.addEventListener("did-start-navigation", (e) => { if (e.isMainFrame) L("nav-start", { url: short(e.url), inPlace: e.isInPlace }); });
    wv.addEventListener("did-navigate", (e) => L("navigated", { url: short(e.url), code: e.httpResponseCode }));
    wv.addEventListener("did-navigate-in-page", (e) => { if (e.isMainFrame) L("nav-in-page", { url: short(e.url) }); });
    wv.addEventListener("did-fail-load", (e) => L("load-fail", { main: e.isMainFrame, code: e.errorCode, desc: e.errorDescription, url: short(e.validatedURL) }));
    wv.addEventListener("dom-ready", () => L("dom-ready"));
    wv.addEventListener("render-process-gone", (e) => L("CRASH", { reason: (e.details && e.details.reason) || e.reason || "" }));
    wv.addEventListener("unresponsive", () => L("unresponsive"));
    wv.addEventListener("responsive", () => L("responsive"));
    wv.addEventListener("media-started-playing", () => L("media-play"));
    wv.addEventListener("media-paused", () => L("media-paused"));
    wv.addEventListener("console-message", (e) => {
      const lv = e.level, msg = String(e.message || "");
      if (lv === 3 || lv === "error" || ((lv === 2 || lv === "warning") && /403|sabr|token|attest|playback|forbidden|quota|bot/i.test(msg))) L("console", { lv, msg: msg.slice(0, 240), src: short(e.sourceId) });
    });
    host.appendChild(wv);
    this.plugin.emit();
  }
  setReady() {
    this.ready = true;
    const w = this.waiters; this.waiters = [];
    w.forEach((f) => f());
    this.plugin.emit();
  }
  /** SPA route when YT Music is already up; full load only for first start or non-YTM pages. */
  async navigate(ref) {
    if (this.wv && this.ready && String(this.wv.getURL()).startsWith(YTM)) {
      const ep = ref.kind === "list" ? { watchEndpoint: Object.assign({ playlistId: ref.id }, ref.v ? { videoId: ref.v } : {}) }
        : ref.kind === "video" ? { watchEndpoint: { videoId: ref.id } }
        : { browseEndpoint: { browseId: ref.id } };
      if (await this.exec(PAGE_NAV, ep, true)) return true;
    }
    return this.load(ytUrl(ref));
  }
  whenReady(ms = 30000) {
    if (this.ready) return Promise.resolve(true); if (!this.wv) return Promise.resolve(false);
    return new Promise((r) => { const t = setTimeout(() => r(false), ms); this.waiters.push(() => { clearTimeout(t); r(true); }); });
  }
  async load(url) {
    if (!this.wv) { this.ensure(url); return this.whenReady(); }
    this.ready = false;
    if (!this.everReady) { this.wv.setAttribute("src", url); return this.whenReady(); }
    try { await this.wv.loadURL(url); } catch (e) { /* redirects abort the first navigation: fine */ }
    return this.whenReady();
  }
  async exec(fn, arg, gesture) {
    if (!this.wv || !this.ready) return null;
    try { return await this.wv.executeJavaScript(`(${fn.toString()})(${JSON.stringify(arg ?? null)})`, !!gesture); }
    catch (e) { console.warn("[sutra music]", e); return null; }
  }
  async poll(withQueue) {
    if (!this.wv) return;
    const s = await this.exec(PAGE_STATE, { queue: !!withQueue });
    if (s) this.state = s;
    else if (!this.ready && !this.state.error) this.state = Object.assign({}, this.state, { loading: true });
  }
  cmd(cmd, extra) { return this.exec(PAGE_CMD, Object.assign({ cmd }, extra || {}), true); }
  async api(arg) {
    this.ensure();
    if (!(await this.whenReady())) return { error: "YouTube Music did not load" };
    for (let i = 0; i < 20; i++) { // ytcfg arrives a moment after dom-ready
      const r = await this.exec(PAGE_API, arg);
      if (r && r.error !== "YouTube Music is still loading") return r || { error: "no answer" };
      await new Promise((res) => setTimeout(res, 500));
    }
    return { error: "YouTube Music is still loading" };
  }
  show() { this.ensure(); if (!this.host) return; this.host.addClass("is-shown"); this.shown = true; this.plugin.emit(); }
  hide() { if (this.host) this.host.removeClass("is-shown"); this.shown = false; this.plugin.emit(); }
  destroy() { if (this.host) this.host.remove(); this.host = this.wv = null; this.ready = false; }
}

/* ---------------- Local files engine ---------------- */
class LocalEngine {
  constructor(plugin) {
    this.plugin = plugin;
    const a = (this.audio = new Audio());
    a.preload = "auto";
    a.addEventListener("ended", () => this.advance(1, true));
    a.addEventListener("error", () => this.onError());
    for (const e of ["play", "pause", "loadedmetadata"]) a.addEventListener(e, () => plugin.emit());
    a.addEventListener("playing", () => { this.errors = 0; });
    this.tracks = [];
    this.order = [];
    this.pos = -1;
    this.label = "";
    this.blobUrl = null;
    this.triedBlob = false;
    this.errors = 0;
    this.cache = new Map();
  }
  get cur() { return this.tracks[this.order[this.pos]]; }
  get playing() { return !!this.cur && !this.audio.paused; }

  track(p, abs) {
    const name = baseName(p);
    const m = name.match(/^(.+?)\s+-\s+(.+)$/);
    const numbered = m && /^\d+$/.test(m[1].trim());
    return { path: p, abs, name, title: m ? m[2] : name, artist: m && !numbered ? m[1] : "" };
  }
  /* A playlist is text in a note, so a path in it is not yet your consent. A network path opens only below one of your own music folders. */
  guard(p) {
    const at = (x) => require("path").normalize(x).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase(), q = at(p);
    if (NETWORK.test(p) && !(this.plugin.settings.localFolders || []).some((d) => NETWORK.test(d) && (q === at(d) || q.startsWith(at(d) + "/")))) throw new Error(`${p} is on the network. Add its folder to your music folders in Settings first.`);
    return p;
  }
  async scan(src, fresh) {
    this.guard(src);
    if (!fresh && this.cache.has(src)) return this.cache.get(src);
    let out = [];
    if (LISTFILE.test(src)) out = await this.readM3U(src);
    else if (isAbs(src)) out = await this.scanAbs(src);
    else {
      const pre = normalizePath(src).replace(/\/$/, "");
      out = this.plugin.app.vault.getFiles()
        .filter((f) => (pre === "/" || pre === "" || f.path.startsWith(pre + "/")) && AUDIO.test(f.name))
        .map((f) => this.track(f.path, false))
        .sort(natural);
    }
    this.cache.set(src, out);
    return out;
  }
  async scanAbs(dir) {
    const fs = require("fs").promises, path = require("path"), out = [];
    const walk = async (d, depth) => {
      if (depth > 8 || out.length >= 5000) return;
      let ents;
      try { ents = await fs.readdir(d, { withFileTypes: true }); } catch (e) { if (!depth) throw new Error(`Cannot read ${dir}: ${e.code || e.message}`); return; }
      for (const e of ents) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) { if (!e.name.startsWith(".")) await walk(p, depth + 1); }
        else if (AUDIO.test(e.name)) out.push(this.track(p, true));
      }
    };
    await walk(dir, 0);
    return out.sort(natural);
  }
  async readM3U(src) {
    const path = require("path");
    let text = "";
    try { text = isAbs(src) ? await require("fs").promises.readFile(src, "utf8") : await this.plugin.app.vault.adapter.read(normalizePath(src)); }
    catch (e) { throw new Error(`Cannot read ${src}: ${e.code || e.message}`); }
    const dir = isAbs(src) ? path.dirname(src) : normalizePath(src).split("/").slice(0, -1).join("/");
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !/^[a-z]+:\/\//i.test(l));
    const ok = lines.filter((l) => { try { return AUDIO.test(l) && !!this.guard(l); } catch (e) { return false; } });
    if (ok.length < lines.length) new Notice(`Music: ${lines.length - ok.length} of ${lines.length} entries in ${baseName(src)} were left out. A list can name sound files only, and network files only from your own music folders.`, 8000);
    return ok.map((l) => {
      if (isAbs(l)) return this.track(l, true);
      return isAbs(src) ? this.track(path.join(dir, l), true) : this.track(normalizePath((dir ? dir + "/" : "") + l.replace(/\\/g, "/")), false);
    });
  }
  urlFor(t) {
    if (!t.abs) return this.plugin.app.vault.adapter.getResourcePath(normalizePath(t.path));
    const p = t.path.replace(/\\/g, "/");
    return Platform.resourcePathPrefix + encodeURI(p).replace(/#/g, "%23").replace(/\?/g, "%3F");
  }
  setTracks(tracks, label, start) {
    this.tracks = tracks.slice();
    this.label = label || "";
    this.buildOrder(start || 0);
    return this.playCur();
  }
  buildOrder(start) {
    const n = this.tracks.length, o = [...Array(n).keys()];
    if (this.plugin.settings.localShuffle) {
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
      const k = o.indexOf(start); if (k > 0) { o.splice(k, 1); o.unshift(start); }
      this.order = o; this.pos = 0;
    } else { this.order = o; this.pos = Math.max(0, Math.min(start, n - 1)); }
  }
  reshuffle() {
    const cur = this.order[this.pos];
    if (cur == null) return;
    this.buildOrder(cur);
    this.plugin.emit();
  }
  revoke() { if (this.blobUrl) { URL.revokeObjectURL(this.blobUrl); this.blobUrl = null; } }
  async playCur() {
    const t = this.cur;
    if (!t) return;
    this.revoke();
    this.triedBlob = false;
    this.audio.src = this.urlFor(t);
    this.audio.volume = this.plugin.settings.volume / 100;
    try { await this.audio.play(); } catch (e) { if (e && e.name !== "AbortError") console.warn("[sutra music]", e); }
    this.setSession();
    this.plugin.emit();
  }
  async onError() {
    const t = this.cur;
    if (!t || !this.audio.src) return;
    if (!this.triedBlob && t.abs) { // fallback: read the file ourselves
      this.triedBlob = true;
      try {
        const fs = require("fs").promises, s = await fs.stat(t.path); if (!s.isFile() || s.size > 5e8) throw new Error("not a sound file we can hold");
        const buf = await fs.readFile(t.path);
        this.revoke();
        this.blobUrl = URL.createObjectURL(new Blob([buf]));
        this.audio.src = this.blobUrl;
        await this.audio.play();
        return;
      } catch (e) { /* fall through */ }
    }
    new Notice("Music: can't play " + t.name);
    if (++this.errors < 5) this.advance(1, true);
  }
  advance(dir, auto) {
    const n = this.order.length;
    if (!n) return;
    const rep = this.plugin.settings.localRepeat;
    if (auto && rep === "one" && this.errors === 0) { this.audio.currentTime = 0; this.audio.play(); return; }
    let p = this.pos + dir;
    if (p >= n) { if (rep === "all" || !auto) p = 0; else { this.plugin.emit(); return; } }
    if (p < 0) p = n - 1;
    this.pos = p;
    this.playCur();
  }
  prev() { if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; } this.advance(-1); }
  toggle() { if (!this.cur) return; if (this.audio.paused) this.audio.play(); else this.audio.pause(); }
  pause() { if (!this.audio.paused) this.audio.pause(); }
  jump(pos) { if (pos >= 0 && pos < this.order.length) { this.pos = pos; this.playCur(); } }
  setSession() {
    const t = this.cur;
    if (!t || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || "", album: this.label });
      const h = { play: () => this.audio.play(), pause: () => this.audio.pause(), nexttrack: () => this.advance(1), previoustrack: () => this.prev() };
      for (const k in h) navigator.mediaSession.setActionHandler(k, h[k]);
    } catch (e) { /* not fatal */ }
  }
  destroy() { this.audio.pause(); this.audio.removeAttribute("src"); this.revoke(); }
}

/* ---------------- Playlists note ---------------- */
class Store {
  constructor(plugin) { this.plugin = plugin; }
  get path() { return normalizePath(this.plugin.settings.playlistsNote || DEFAULTS.playlistsNote); }
  file() { return this.plugin.app.vault.getFileByPath(this.path); }
  list() {
    const f = this.file();
    const fm = f && this.plugin.app.metadataCache.getFileCache(f)?.frontmatter;
    const l = fm && Array.isArray(fm.playlists) ? fm.playlists : [];
    return this.based(l.filter((e) => e && typeof e === "object").map((e) => Object.assign({}, e, { name: String(e.name || e.id || e.path || e.url || "Untitled") })), l);
  }
  async save(list) {
    const app = this.plugin.app;
    let f = this.file();
    if (!f) {
      const parts = this.path.split("/").slice(0, -1);
      for (let i = 1; i <= parts.length; i++) { const d = parts.slice(0, i).join("/"); if (!app.vault.getAbstractFileByPath(d)) await app.vault.createFolder(d); }
      f = await app.vault.create(this.path, [
        "---", "playlists: []", "---", "",
        "# Playlists", "",
        "Edited by Sutra (♪ music panel, or Settings → Sutra → Music). List order = display order.", "",
        "- `source: ytmusic` + `id` (playlist ID from `music.youtube.com/playlist?list=…`) or `url` (any YouTube / YT Music link)",
        "- `source: folder` + `path` (vault folder or absolute folder such as `C:/Music`)",
        "- `source: m3u` + `path` (a `.m3u` / `.m3u8` list)", "",
      ].join("\n"));
    }
    const clean = list.map((e) => Object.fromEntries(Object.entries(e).filter(([k, v]) => v !== undefined && (v !== null && v !== "" || !["name", "source", "id", "url", "path"].includes(k)))));
    try {
      await require('./workflow.cjs').update(this.plugin.host.store,f, (fm) => {
        if (list.base && JSON.stringify(fm.playlists || []) !== list.base) throw Error("the playlists note changed. Open the list again");
        if ((fm.playlists || []).some((e) => !e || typeof e !== "object" || Array.isArray(e))) throw Error("one row in the playlists note is not an entry with a name. Correct it there first");
        fm.playlists = clean;
      });
    } catch (e) { this.pending = null; new Notice("Playlists not saved: " + e.message); throw e; }
    this.pending = clean; this.pendingAt = Date.now(); this.based(list, clean);
  }
  /* what the note held when this list was read; lists stay plain arrays for their editors */
  based(list, rows) { return Object.defineProperty(list, "base", { value: JSON.stringify(rows), configurable: true }); }
  /** list() reads the metadata cache, which lags a write by a moment. */
  current() {
    const l = this.list();
    if (this.pending && Date.now() - this.pendingAt < 5000 && JSON.stringify(l.map((e) => e.name)) !== JSON.stringify(this.pending.map((e) => e.name))) return this.based(this.pending.map((e) => Object.assign({}, e)), this.pending);
    this.pending = null;
    return l;
  }
}

/* ---------------- small modals ---------------- */
class PromptModal extends Modal {
  constructor(app, title, value, placeholder, done) { super(app); this.t = title; this.v = value || ""; this.ph = placeholder || ""; this.done = done; }
  onOpen() {
    this.titleEl.setText(this.t);
    const inp = this.contentEl.createEl("input", { type: "text", value: this.v, placeholder: this.ph, cls: "atm-prompt" });
    const ok = () => { const v = inp.value.trim(); this.close(); if (v) this.done(v); };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
    new Setting(this.contentEl).addButton((b) => b.setButtonText("OK").setCta().onClick(ok));
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }
  onClose() { this.contentEl.empty(); }
}
class PlaylistSuggest extends SuggestModal {
  constructor(plugin) { super(plugin.app); this.plugin = plugin; this.setPlaceholder("Play a saved playlist…"); }
  getSuggestions(q) { q = q.toLowerCase(); return this.plugin.store.current().filter((e) => e.name.toLowerCase().includes(q)); }
  renderSuggestion(e, el) { el.createDiv({ text: e.name }); el.createEl("small", { text: isYTEntry(e) ? "YouTube Music" : e.path || "", cls: "atm-muted" }); }
  onChooseSuggestion(e) { this.plugin.playEntry(e); }
}

/* ---------------- the ♪ panel ---------------- */
class MusicView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.localSel = null; this.filter = ""; this.libBusy = false; this.qsig = ""; }
  getViewType() { return VIEW; }
  getDisplayText() { return "Music"; }
  getIcon() { return "music"; }
  async onOpen() {
    this.build();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) this.contentEl.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: M_EASE });
    else this.contentEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100 });
    this.off = this.plugin.on(() => this.update());
    this.registerEvent(this.app.metadataCache.on("changed", (f) => { if (f.path === this.plugin.store.path && this.tab() === "playlists" && !this.dragging) this.renderTab(); }));
  }
  async onClose() { if (this.off) this.off(); }
  tab() { return this.plugin.settings.tab; }

  build() {
    const P = this.plugin, c = this.contentEl;
    c.empty();
    c.addClass("atm-view");
    const icon = (parent, name, label, fn, cls) => { const b = parent.createEl("button", { cls: "clickable-icon atm-ib " + (cls || ""), attr: { "aria-label": label } }); setIcon(b, name); b.onclick = fn; return b; };

    const top = c.createDiv("atm-top");
    const seg = top.createDiv("atm-seg");
    this.segYT = seg.createEl("button", { text: "YouTube Music" });
    this.segLocal = seg.createEl("button", { text: "Local" });
    this.segYT.onclick = () => P.setActive("yt");
    this.segLocal.onclick = () => P.setActive("local");
    this.showBtn = icon(top, "tv", "Show / hide the YouTube Music player", () => (P.yt.shown ? P.yt.hide() : P.yt.show()));

    const np = c.createDiv("atm-np");
    this.art = np.createDiv("atm-art");
    const meta = np.createDiv("atm-meta");
    this.tTitle = meta.createDiv("atm-title");
    this.tSub = meta.createDiv("atm-sub");
    this.tFrom = meta.createDiv("atm-from");

    const prog = c.createDiv("atm-prog");
    this.tCur = prog.createSpan({ cls: "atm-time" });
    this.seek = prog.createEl("input", { type: "range", attr: { min: 0, max: 1000, value: 0 } });
    this.tDur = prog.createSpan({ cls: "atm-time" });
    this.seek.addEventListener("input", () => { this.seeking = true; });
    this.seek.addEventListener("change", () => { const n = P.now(); P.seek((this.seek.value / 1000) * (n.d || 0)); this.seeking = false; });

    const ctl = c.createDiv("atm-ctl");
    this.bShuf = icon(ctl, "shuffle", "Shuffle", () => P.shuffle());
    icon(ctl, "skip-back", "Previous", () => P.prev());
    this.bPlay = icon(ctl, "play", "Play / pause", () => P.toggle(), "atm-play");
    icon(ctl, "skip-forward", "Next", () => P.next());
    this.bRep = icon(ctl, "repeat", "Repeat", () => P.repeat());
    const vol = ctl.createDiv("atm-vol");
    setIcon(vol.createSpan({ cls: "atm-vol-ic" }), "volume-2");
    this.vol = vol.createEl("input", { type: "range", attr: { min: 0, max: 100, value: P.settings.volume } });
    this.vol.addEventListener("input", () => P.setVolume(+this.vol.value));

    this.status = c.createDiv("atm-status-line");

    const lk = c.createDiv("atm-link");
    this.link = lk.createEl("input", { type: "text", placeholder: "Paste a YouTube Music link or playlist ID" });
    this.link.addEventListener("keydown", (e) => { if (e.key === "Enter") this.playLink(); });
    icon(lk, "play", "Play link", () => this.playLink());
    icon(lk, "list-plus", "Save link to playlists", async () => { const v = this.link.value.trim(); if (v && (await P.addLink(v))) this.link.value = ""; });

    const tabs = c.createDiv("atm-tabs");
    this.tabBtns = {};
    for (const [k, label] of [["playlists", "Playlists"], ["library", "YT library"], ["local", "Local files"], ["queue", "Queue"]]) {
      const b = (this.tabBtns[k] = tabs.createEl("button", { text: label }));
      b.onclick = () => { P.settings.tab = k; P.saveSettings(); this.renderTab(); };
    }
    this.body = c.createDiv("atm-body");
    this.renderTab();
    this.update();
  }

  async playLink() {
    const v = this.link.value.trim();
    if (!v) return;
    const ref = parseYT(v);
    if (!ref) { new Notice("Not a YouTube / YouTube Music link or ID."); return; }
    await this.plugin.playYT(ref, "");
  }

  update() {
    if (!this.bPlay) return;
    const P = this.plugin, n = P.now();
    this.segYT.toggleClass("is-active", P.settings.active === "yt");
    this.segLocal.toggleClass("is-active", P.settings.active === "local");
    this.showBtn.toggleClass("is-active", P.yt.shown);
    this.tTitle.setText(n.title || (n.src === "yt" ? "Nothing playing" : "No local track"));
    this.tSub.setText(n.artist || "");
    this.tFrom.setText(n.from ? "from " + n.from : "");
    if (this.artSrc !== n.art) {
      this.artSrc = n.art;
      this.art.empty();
      if (n.art) this.art.createEl("img", { attr: { src: n.art, referrerpolicy: "no-referrer" } });
      else setIcon(this.art, n.src === "yt" ? "music" : "file-audio");
    }
    const pi = n.playing ? "pause" : "play";
    if (this.bPlay.dataset.icon !== pi) { setIcon(this.bPlay, pi); this.bPlay.dataset.icon = pi; }
    const ri = n.repeat === "one" ? "repeat-1" : "repeat";
    if (this.bRep.dataset.icon !== ri) { setIcon(this.bRep, ri); this.bRep.dataset.icon = ri; }
    this.bRep.toggleClass("is-active", n.repeat === "all" || n.repeat === "one");
    this.bRep.setAttr("aria-label", "Repeat: " + (n.repeat || "off"));
    this.bShuf.toggleClass("is-active", !!n.shuffle);
    this.bShuf.setAttr("aria-label", n.src === "yt" ? "Shuffle the YT queue" : "Shuffle: " + (n.shuffle ? "on" : "off"));
    if (!this.seeking) this.seek.value = n.d ? Math.round((n.t / n.d) * 1000) : 0;
    this.tCur.setText(fmt(n.t));
    this.tDur.setText(fmt(n.d));
    if (document.activeElement !== this.vol) this.vol.value = P.settings.volume;
    this.renderStatus(n);
    if (this.tab() === "queue") {
      const sig = JSON.stringify(P.queue().map((q) => q.title + (q.cur ? "*" : "")));
      if (sig !== this.qsig) { this.qsig = sig; this.renderTab(); }
    }
  }

  renderStatus(n) {
    const P = this.plugin, s = P.yt.state, el = this.status;
    let msg = "", cls = "", action = null;
    if (n.src === "yt") {
      if (!P.yt.alive) msg = "YouTube Music starts when you play something (or press the screen icon).";
      else if (s.error) { msg = s.error; cls = "is-warn"; action = ["Reload", () => P.yt.load(YTM)]; }
      else if (!P.yt.ready || !s.ok) msg = "Loading YouTube Music…";
      else if (P.isYTStalled()) { msg = "YouTube stream stalled. Reload it, then sign in for more reliable playback."; cls = "is-warn"; action = ["Reload stream", () => P.reloadYTStream()]; }
      else if (s.ad) { msg = s.loggedIn ? "Ad playing: this account has no Premium." : "Ad playing: signed out. Sign in once via Edge (Premium = no ads)."; cls = "is-warn"; action = s.loggedIn ? null : ["Sign in via Edge", () => P.signIn()]; }
      else if (s.onYTM && !s.loggedIn) { msg = "Not signed in: ads play. Sign in once via Edge for Premium, your recommendations and autoplay."; cls = "is-warn"; action = ["Sign in via Edge", () => P.signIn()]; }
      else if (!s.onYTM) { msg = "Player is on a sign-in page."; action = ["Show", () => P.yt.show()]; }
      else msg = "Signed in · Premium plays without ads";
    } else {
      msg = P.local.cur ? `${P.local.pos + 1} / ${P.local.order.length} · ${P.local.label}` : "Pick a folder in Local files.";
    }
    const key = msg + cls + (action ? action[0] : "");
    if (this.statusKey === key) return;
    this.statusKey = key;
    el.empty();
    el.className = "atm-status-line " + cls;
    el.createSpan({ text: msg });
    if (action) { const b = el.createEl("button", { text: action[0], cls: "mod-cta" }); b.onclick = action[1]; }
  }

  renderTab() {
    const k = this.tab();
    for (const t in this.tabBtns) this.tabBtns[t].toggleClass("is-active", t === k);
    const b = this.body;
    b.empty();
    if (k === "playlists") this.renderPlaylists(b);
    else if (k === "library") this.renderLibrary(b);
    else if (k === "local") this.renderLocal(b);
    else this.renderQueue(b);
  }

  renderPlaylists(b) {
    const P = this.plugin, list = P.store.current();
    if (!list.length) {
      b.createDiv({ cls: "atm-empty", text: "No playlists yet. Paste a link above and press +, or add one from YT library / Local files." });
    }
    list.forEach((e, i) => {
      const row = b.createDiv({ cls: "atm-row", attr: { draggable: "true" } });
      setIcon(row.createSpan({ cls: "atm-grip" }), "grip-vertical");
      setIcon(row.createSpan({ cls: "atm-kind" }), isYTEntry(e) ? "youtube" : LISTFILE.test(e.path || "") ? "list-music" : "folder");
      const tx = row.createDiv("atm-rowtext");
      tx.createDiv({ cls: "atm-rowname", text: e.name });
      tx.createDiv({ cls: "atm-rowsub", text: isYTEntry(e) ? "YouTube Music" : e.path || "" });
      const play = row.createEl("button", { cls: "clickable-icon atm-ib", attr: { "aria-label": "Play" } });
      setIcon(play, "play");
      play.onclick = (ev) => { ev.stopPropagation(); P.playEntry(e); };
      row.onclick = () => P.playEntry(e);
      row.oncontextmenu = (ev) => { ev.preventDefault(); this.entryMenu(ev, list, i); };
      const more = row.createEl("button", { cls: "clickable-icon atm-ib", attr: { "aria-label": "More" } });
      setIcon(more, "more-vertical");
      more.onclick = (ev) => { ev.stopPropagation(); this.entryMenu(ev, list, i); };
      row.addEventListener("dragstart", (ev) => { this.dragging = i; ev.dataTransfer.effectAllowed = "move"; row.addClass("is-dragging"); });
      row.addEventListener("dragend", () => { this.dragging = null; row.removeClass("is-dragging"); });
      row.addEventListener("dragover", (ev) => { ev.preventDefault(); row.addClass("is-over"); });
      row.addEventListener("dragleave", () => row.removeClass("is-over"));
      row.addEventListener("drop", async (ev) => {
        ev.preventDefault();
        row.removeClass("is-over");
        const from = this.dragging;
        this.dragging = null;
        if (from == null || from === i) return;
        await P.moveEntry(list, from, i);
        this.renderTab();
      });
    });
    const add = b.createDiv("atm-addrow");
    add.createEl("button", { text: "+ Local folder…" }).onclick = () =>
      new PromptModal(this.app, "Add a local folder or .m3u", "", "C:/Music/Focus  or  90 System/Ambience", async (p) => {
        const l = P.store.current();
        l.push({ name: baseName(p.replace(/[\\/]+$/, "")) || p, source: LISTFILE.test(p) ? "m3u" : "folder", path: p.replace(/\\/g, "/") });
        await P.store.save(l);
        this.renderTab();
      }).open();
  }

  entryMenu(ev, list, i) {
    const P = this.plugin, e = list[i], m = new Menu();
    m.addItem((it) => it.setTitle("Play").setIcon("play").onClick(() => P.playEntry(e)));
    if (!isYTEntry(e)) m.addItem((it) => it.setTitle("Play shuffled").setIcon("shuffle").onClick(() => P.playEntry(e, { shuffle: true })));
    m.addItem((it) => it.setTitle("Rename").setIcon("pencil").onClick(() =>
      new PromptModal(this.app, "Rename playlist", e.name, "", async (v) => { list[i] = Object.assign({}, e, { name: v }); await P.store.save(list); this.renderTab(); }).open()));
    m.addItem((it) => it.setTitle("Move up").setIcon("arrow-up").setDisabled(i === 0).onClick(async () => { await P.moveEntry(list, i, i - 1); this.renderTab(); }));
    m.addItem((it) => it.setTitle("Move down").setIcon("arrow-down").setDisabled(i === list.length - 1).onClick(async () => { await P.moveEntry(list, i, i + 1); this.renderTab(); }));
    m.addSeparator();
    m.addItem((it) => it.setTitle("Remove").setIcon("trash").onClick(async () => { list.splice(i, 1); await P.store.save(list); this.renderTab(); }));
    m.showAtMouseEvent(ev);
  }

  renderLibrary(b) {
    const P = this.plugin, s = P.settings;
    const head = b.createDiv("atm-libhead");
    const btn = head.createEl("button", { text: this.libBusy ? "Loading…" : s.library.length ? "Refresh" : "Load my library" });
    btn.disabled = this.libBusy;
    btn.onclick = async () => {
      this.libBusy = true; this.libErr = null; this.renderTab();
      const r = await P.fetchLibrary();
      this.libBusy = false;
      if (r.error) this.libErr = r.error;
      this.renderTab();
    };
    head.createSpan({ cls: "atm-muted", text: s.libraryAt ? `${s.library.length} items · ${new Date(s.libraryAt).toLocaleString()}` : "Your YT Music playlists and saved albums." });
    if (this.libErr === "signed-out") {
      const w = b.createDiv("atm-empty");
      w.createSpan({ text: "Sign in to YouTube Music first (once). " });
      w.createEl("button", { text: "Sign in", cls: "mod-cta" }).onclick = () => P.signIn();
    } else if (this.libErr) b.createDiv({ cls: "atm-empty is-warn", text: "Library failed: " + this.libErr });
    const q = b.createEl("input", { type: "search", cls: "atm-filter", placeholder: "Filter", value: this.libFilter || "" });
    q.addEventListener("input", () => { this.libFilter = q.value; draw(); });
    const box = b.createDiv();
    const draw = () => {
      box.empty();
      const f = (this.libFilter || "").toLowerCase();
      for (const it of s.library.filter((x) => !f || (x.name + " " + x.sub).toLowerCase().includes(f))) {
        const row = box.createDiv("atm-row");
        const th = row.createDiv("atm-thumb");
        if (it.art) th.createEl("img", { attr: { src: it.art, referrerpolicy: "no-referrer", loading: "lazy" } });
        const tx = row.createDiv("atm-rowtext");
        tx.createDiv({ cls: "atm-rowname", text: it.name });
        tx.createDiv({ cls: "atm-rowsub", text: (it.kind === "album" ? "Album · " : "") + (it.sub || "") });
        row.onclick = () => P.playYT(it.kind === "album" ? { kind: "browse", id: it.id } : { kind: "list", id: it.id }, it.name);
        const add = row.createEl("button", { cls: "clickable-icon atm-ib", attr: { "aria-label": "Save to my playlists" } });
        setIcon(add, "list-plus");
        add.onclick = async (ev) => {
          ev.stopPropagation();
          const l = P.store.current();
          l.push(it.kind === "album" ? { name: it.name, source: "ytmusic", url: `${YTM}/browse/${it.id}` } : { name: it.name, source: "ytmusic", id: it.id });
          await P.store.save(l);
          new Notice("Saved: " + it.name);
        };
      }
    };
    draw();
  }

  async renderLocal(b) {
    const P = this.plugin;
    const sources = [...P.settings.localFolders.map((p) => ({ name: p, path: p })), ...P.store.current().filter((e) => !isYTEntry(e) && e.path).map((e) => ({ name: e.name, path: e.path }))];
    const seen = new Set(), uniq = sources.filter((x) => (seen.has(x.path) ? false : seen.add(x.path)));
    if (!uniq.length) { b.createDiv({ cls: "atm-empty", text: "Add music folders in Settings → Sutra → Music (vault folders or absolute paths like C:/Music)." }); return; }
    const sel = b.createEl("select", { cls: "dropdown atm-select" });
    uniq.forEach((x) => sel.createEl("option", { text: x.name === x.path ? x.path : `${x.name} — ${x.path}`, value: x.path }));
    if (!this.localSel || !uniq.some((x) => x.path === this.localSel)) this.localSel = uniq[0].path;
    sel.value = this.localSel;
    sel.onchange = () => { this.localSel = sel.value; this.renderTab(); };
    const bar = b.createDiv("atm-addrow");
    const label = (uniq.find((x) => x.path === this.localSel) || {}).name || this.localSel;
    const ib = (ic, t) => { const b = bar.createEl("button", { cls: "atm-tb" }); setIcon(b.createSpan("atm-tbi"), ic); b.createSpan({ text: t }); return b; };
    ib("play", "Play all").onclick = () => P.playLocalSource(this.localSel, label, 0, { shuffle: false });
    ib("shuffle", "Shuffle").onclick = () => P.playLocalSource(this.localSel, label, 0, { shuffle: true });
    ib("refresh-cw", "Rescan").onclick = async () => { await P.local.scan(this.localSel, true).catch(() => {}); this.renderTab(); }; /* the redraw shows what went wrong */
    const q = b.createEl("input", { type: "search", cls: "atm-filter", placeholder: "Filter tracks", value: this.filter });
    const box = b.createDiv();
    box.createDiv({ cls: "atm-muted", text: "Scanning…" });
    let why = ""; const tracks = await P.local.scan(this.localSel).catch((e) => { why = e.message; return []; });
    const draw = () => {
      box.empty();
      const f = this.filter.toLowerCase();
      const cur = P.local.cur;
      if (!tracks.length) { box.createDiv({ cls: "atm-empty", text: why || "No audio files here (mp3, m4a, ogg, opus, wav, flac, webm)." }); return; }
      let shown = 0;
      tracks.forEach((t, i) => {
        if (f && !(t.name.toLowerCase().includes(f))) return;
        if (++shown > 400) return;
        const row = box.createDiv("atm-row atm-track");
        if (cur && cur.path === t.path) row.addClass("is-current");
        const tx = row.createDiv("atm-rowtext");
        tx.createDiv({ cls: "atm-rowname", text: t.title });
        if (t.artist) tx.createDiv({ cls: "atm-rowsub", text: t.artist });
        row.onclick = () => P.playLocal(tracks, label, i);
      });
      if (shown > 400) box.createDiv({ cls: "atm-muted", text: `+${shown - 400} more: filter to narrow` });
    };
    q.addEventListener("input", () => { this.filter = q.value; draw(); });
    draw();
  }

  renderQueue(b) {
    const P = this.plugin, q = P.queue();
    if (!q.length) { b.createDiv({ cls: "atm-empty", text: P.settings.active === "yt" ? "YT queue is empty (or still loading)." : "Local queue is empty." }); return; }
    q.forEach((it, i) => {
      const row = b.createDiv("atm-row atm-track");
      if (it.cur) row.addClass("is-current");
      row.createSpan({ cls: "atm-qn", text: String(i + 1) });
      const tx = row.createDiv("atm-rowtext");
      tx.createDiv({ cls: "atm-rowname", text: it.title });
      if (it.artist) tx.createDiv({ cls: "atm-rowsub", text: it.artist });
      row.onclick = () => P.jump(i);
    });
    const cur = b.querySelector(".is-current");
    if (cur) cur.scrollIntoView({ block: "nearest" });
  }
}

/* ---------------- core (hosted by the Sutra plugin) ---------------- */
class MusicCore {
  constructor(host) { this.host = host; this.app = host.app; }
  /* live object inside the dashboard cfg (data.json → music) */
  get settings() { return this.host.cfg.music; }
  /* site permissions for the vault partition (music + Obsidian Web Viewer), set at load and on every settings change.
     Off (default): every request refused without a prompt except fullscreen; links that need more go to the external browser. On: Electron defaults restored. */
  applySitePolicy() {
    try {
      const sess = require("electron").remote?.session?.fromPartition(webPartition(this.host.app)); if (!sess) return false;
      if (this.host.cfg.sitePermissions) { sess.setPermissionRequestHandler(null); sess.setPermissionCheckHandler(null); this.log("permission-policy", { mode: "default" }); return true; }
      const allow = (perm) => perm === "fullscreen";
      sess.setPermissionRequestHandler((wc, perm, cb) => { const ok = allow(perm); if (!ok) this.log("permission-denied", { perm }); cb(ok); });
      sess.setPermissionCheckHandler((wc, perm) => allow(perm)); this.log("permission-policy", { mode: "deny" }); return true;
    } catch (e) { this.log("permission-guard", { error: String(e.message || e) }); return false; }
  }
  start() {
    const H = this.host;
    this.diag = [];
    this.applySitePolicy();
    this.listeners = new Set();
    this.yt = new YTEngine(this);
    this.local = new LocalEngine(this);
    this.store = new Store(this);

    H.registerView(VIEW, (leaf) => new MusicView(leaf, this));
    H.addRibbonIcon("music", "Open music panel", () => this.openView());
    this.statusEl = H.addStatusBarItem();
    this.statusEl.addClass("atm-statusbar", "mod-clickable");
    this.statusEl.onclick = () => this.openView();

    const cmd = (id, name, fn, key) => H.addCommand({ id: "music-" + id, name: "Music: " + name, callback: fn, ...(key ? { hotkeys: [{ modifiers: ["Mod", "Shift"], key }] } : {}) });
    cmd("open", "Open music panel", () => this.openView());
    cmd("toggle", "Play / pause", () => this.toggle(), " ");
    cmd("next", "Next track", () => this.next(), "ArrowRight");
    cmd("prev", "Previous track", () => this.prev(), "ArrowLeft");
    cmd("player", "Show / hide the YouTube Music player", () => (this.yt.shown ? this.yt.hide() : this.yt.show()));
    cmd("saved", "Play a saved playlist…", () => new PlaylistSuggest(this).open());
    cmd("signin", "Sign in to YouTube Music via Edge (one time)", () => this.signInWithEdge());
    cmd("signout", "Sign out of YouTube Music", () => this.signOutYT());
    cmd("youtube-only", "Restrict login to YouTube only", () => this.restrictToYouTube());
    cmd("login-check", "Login check (what is stored)", () => this.showLoginReport());
    cmd("diagnostics", "Save diagnostics report", async () => { const p = await this.saveDiag("manual"); if (p) new Notice("Music diagnostics saved: " + p); });
    cmd("clipboard", "Play YouTube Music link from clipboard", async () => {
      const t = await navigator.clipboard.readText().catch(() => "");
      const ref = parseYT(t);
      if (ref) this.playYT(ref, ""); else new Notice("Clipboard has no YouTube link.");
    });

    H.registerInterval(window.setInterval(() => this.tick(), 1000));
    this.app.workspace.onLayoutReady(() => { if (this.settings.autostartYT) this.yt.ensure(); });

    /* for other plugins: app.plugins.plugins["sutra"].music.api */
    this.api = {
      now: () => this.now(),
      toggle: () => this.toggle(),
      next: () => this.next(),
      prev: () => this.prev(),
      playlists: () => this.store.current(),
      play: (nameOrEntry) => { const e = typeof nameOrEntry === "string" ? this.store.current().find((x) => x.name === nameOrEntry) : nameOrEntry; return e ? this.playEntry(e) : null; },
      playLink: (link) => { const r = parseYT(link); return r ? this.playYT(r, "") : null; },
      showPlayer: () => this.yt.show(),
      open: () => this.openView(),
      on: (fn) => this.on(fn),
    };
  }
  destroy() { this.yt.destroy(); this.local.destroy(); this.listeners.clear(); }
  saveSettings() { this.host.saveQuiet(); } /* debounced data.json write, no dashboard re-render */

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() {
    const n = this.now();
    if (this.statusEl) {
      const show = n.title && (n.playing || n.src === "local" || this.yt.alive);
      this.statusEl.setText(show ? `${n.title}${n.artist ? " · " + n.artist : ""}`.slice(0, 60) : ""); this.statusEl.toggleClass("is-paused", show && !n.playing);
      if (show) setIcon(this.statusEl.createSpan({ cls: "atm-sti", prepend: true }), n.playing ? "music" : "pause");
      this.statusEl.toggle(!!show);
    }
    for (const f of this.listeners) { try { f(n); } catch (e) { console.warn("[sutra music]", e); } }
  }
  async tick() {
    if (this.yt.alive) {
      const wantQ = this.settings.tab === "queue" && this.settings.active === "yt" && this.app.workspace.getLeavesOfType(VIEW).length > 0;
      await this.yt.poll(wantQ);
      this.watch();
      // YT started playing from its own window while local was active: follow it.
      if (this.yt.state.playing && this.settings.active === "local") {
        if (this.local.playing) this.local.pause();
        this.settings.active = "yt";
      }
    }
    this.emit();
  }

  /* ---- diagnostics: ring log + stall detector (auto-saves a report once per minute at most) ---- */
  log(kind, data) {
    const d = {}; for (const [k, v] of Object.entries(data || {})) d[k] = k === "msg" ? redact(String(v)).slice(0, 160) : redact(v); /* console bodies: redacted + bounded */
    this.diag.push(Object.assign({ at: new Date().toTimeString().slice(0, 8), kind }, d));
    if (this.diag.length > 600) this.diag.splice(0, this.diag.length - 600);
  }
  snap() {
    const s = this.yt.state || {};
    return { st: s.st, t: s.t != null ? Math.round(s.t * 10) / 10 : null, d: s.d ? Math.round(s.d) : null, ahead: s.ahead, rs: s.rs, ns: s.ns, verr: s.verr, vpaused: s.vpaused,
      vis: s.vis, ad: s.ad, ready: this.yt.ready, shown: this.yt.shown, loading: !!s.loading, err: s.error || null, dlg: s.dlg || "", li: s.loggedIn,
      title: String(s.title || "").slice(0, 40), url: String(s.url || "").replace("https://music.youtube.com", "").slice(0, 80) };
  }
  watch() {
    const s = this.yt.state || {}, now = Date.now(), w = (this.w = this.w || { st: null, ad: null, t: -1, since: now, beat: 0, stalled: false });
    if (s.st !== w.st || s.ad !== w.ad || !!s.loading !== !!w.loading) { this.log("state", this.snap()); w.st = s.st; w.ad = s.ad; w.loading = !!s.loading; }
    if (Math.abs((s.t || 0) - w.t) > 0.2) { w.t = s.t || 0; w.since = now; if (w.stalled) { this.log("resumed", this.snap()); w.stalled = false; } }
    if ((s.st === 1 || s.st === 3) && now - w.since > 8000 && !w.stalled) { w.stalled = true; this.log("STALL", this.snap()); }
    if (now - w.beat > 15000) { w.beat = now; this.log("beat", this.snap()); }
  }
  isYTStalled() { return !!this.w?.stalled; }
  async saveDiag(reason) {
    const dir = normalizePath(this.settings.playlistsNote || DEFAULTS.playlistsNote).split("/").slice(0, -1).join("/");
    const head = ["# Music diagnostics", "", `- saved: ${new Date().toString()}`, `- reason: ${reason}`,
      `- plugin ${this.host.manifest.version} · ${(navigator.userAgent.match(/obsidian\/\S+/i) || [""])[0]} · Electron ${process.versions.electron} · Chrome ${process.versions.chrome}`,
      `- partition ${this.yt.wv ? this.yt.wv.getAttribute("partition") : "-"} · active ${this.settings.active} · window focused ${document.hasFocus()}`, "", "```jsonl"];
    /* P6: the jsonl block is capped at ~20 KB, newest entries kept */
    const lines = []; let size = 0;
    for (let i = this.diag.length - 1; i >= 0; i--) { const l = JSON.stringify(this.diag[i]); size += l.length + 1; if (size > 20000) break; lines.unshift(l); }
    if (lines.length < this.diag.length) head.push(`{"note":"${this.diag.length - lines.length} older entries dropped (20 KB cap)"}`);
    return (await this.host.store.createNote(dir, `Music diagnostics ${moment().format("YYYY-MM-DD HHmmss")}`, head.concat(lines, ["```", ""]).join("\n"))).path;
  }

  now() {
    if (this.settings.active === "local") {
      const t = this.local.cur, a = this.local.audio;
      return { src: "local", title: t ? t.title : "", artist: t ? t.artist : "", from: t ? this.local.label : "", art: "", playing: !!t && !a.paused, t: a.currentTime || 0, d: a.duration || 0, shuffle: this.settings.localShuffle, repeat: this.settings.localRepeat };
    }
    const s = this.yt.state || {};
    const rep = /one/i.test(s.repeat || "") ? "one" : /all/i.test(s.repeat || "") ? "all" : "off";
    const has = !!(s.videoId || (s.title && s.st != null && s.st !== -2));
    return { src: "yt", title: has ? (s.ad ? "Ad" : s.title) : "", artist: has && !s.ad ? s.artist : "", from: s.from || "", art: has && !s.ad ? s.art : "", playing: !!s.playing, t: s.t || 0, d: s.d || 0, shuffle: false, repeat: rep, ad: !!s.ad, loggedIn: !!s.loggedIn };
  }
  queue() {
    if (this.settings.active === "local") return this.local.order.map((i, p) => ({ title: this.local.tracks[i].title, artist: this.local.tracks[i].artist, cur: p === this.local.pos }));
    return (this.yt.state && this.yt.state.queue) || [];
  }

  setActive(src) {
    if (this.settings.active === src) return;
    if (src === "local" && this.yt.state.playing) this.yt.cmd("pause");
    if (src === "yt") this.local.pause();
    this.settings.active = src;
    this.saveSettings();
    this.emit();
  }
  toggle() { if (this.settings.active === "local") this.local.toggle(); else if (this.yt.alive) this.yt.cmd("toggle"); else if (this.settings.lastYT) this.resumeLast(this.settings.lastYT); else this.yt.show(); setTimeout(() => this.tick(), 250); }
  next() { if (this.settings.active === "local") this.local.advance(1); else this.yt.cmd("next"); setTimeout(() => this.tick(), 400); }
  prev() { if (this.settings.active === "local") this.local.prev(); else this.yt.cmd("prev"); setTimeout(() => this.tick(), 400); }
  seek(t) { if (this.settings.active === "local") this.local.audio.currentTime = t; else this.yt.cmd("seek", { t }); }
  jump(i) { if (this.settings.active === "local") this.local.jump(i); else this.yt.cmd("jump", { i }); setTimeout(() => this.tick(), 600); }
  setVolume(v) {
    this.settings.volume = v;
    this.local.audio.volume = v / 100;
    if (this.yt.alive) this.yt.cmd("vol", { v });
    clearTimeout(this.volT);
    this.volT = setTimeout(() => this.saveSettings(), 800);
  }
  shuffle() {
    if (this.settings.active === "local") { this.settings.localShuffle = !this.settings.localShuffle; this.local.reshuffle(); this.saveSettings(); }
    else this.yt.cmd("shuffle");
    setTimeout(() => this.tick(), 400);
  }
  repeat() {
    if (this.settings.active === "local") { const o = ["off", "all", "one"]; this.settings.localRepeat = o[(o.indexOf(this.settings.localRepeat) + 1) % 3]; this.saveSettings(); }
    else this.yt.cmd("repeat");
    setTimeout(() => this.tick(), 400);
  }

  async resumeLast(last) { const r = parseYT(last.url); if (r) return this.playYT(r, last.name); }
  /* Explicit recovery only: a silent looping reload hides the problem and creates worse skips. */
  async reloadYTStream() {
    const s = this.yt.state || {}, ref = parseYT(s.url || this.settings.lastYT?.url || ""), at = Math.max(0, Number(s.t) || 0);
    if (!ref) { new Notice("Music: no YouTube track to reload."); return false; }
    this.log("manual-reload", Object.assign({ at: Math.round(at * 10) / 10 }, this.snap()));
    this.w = null;
    const ok = await this.yt.load(ytUrl(ref));
    if (!ok) { new Notice("Music: YouTube did not reload. Check the player window."); return false; }
    await new Promise((r) => setTimeout(r, 2500));
    await this.yt.cmd("vol", { v: this.settings.volume });
    if (at > 2) await this.yt.cmd("seek", { t: Math.max(0, at - 1) });
    await this.yt.cmd("play");
    this.tick();
    return true;
  }
  async playYT(ref, name) {
    this.local.pause();
    this.settings.active = "yt";
    if (ref.kind === "browse" && /^MPREb_/.test(ref.id)) { // album: resolve to its playlist so it autoplays
      const r = await this.yt.api({ mode: "title", id: ref.id });
      if (r && r.playlistId) ref = { kind: "list", id: r.playlistId };
    }
    const url = ytUrl(ref);
    this.settings.lastYT = { name: name || "", url };
    this.saveSettings();
    this.emit();
    const ok = await this.yt.navigate(ref);
    if (!ok) new Notice("YouTube Music did not load. Check the connection, then press the screen icon.");
    if (ref.kind === "browse") this.yt.show(); // artist pages etc. don't autoplay: let the user pick
    else if (ok) {
      // autoplay can stall without a user gesture: nudge once the new track is in
      setTimeout(async () => {
        await this.yt.cmd("vol", { v: this.settings.volume });
        await this.yt.poll();
        const s = this.yt.state;
        if (!s.playing && !s.ad && [2, 5, -1].includes(s.st)) await this.yt.cmd("play");
        this.tick();
      }, 3000);
    }
    this.tick();
  }
  async playEntry(e, opts) {
    if (isYTEntry(e)) {
      const ref = e.id ? parseYT(String(e.id)) || { kind: "list", id: String(e.id) } : parseYT(e.url);
      if (!ref) { new Notice("Music: can't read " + e.name); return; }
      return this.playYT(ref, e.name);
    }
    if (!e.path) { new Notice("Music: " + e.name + " has no path"); return; }
    return this.playLocalSource(e.path, e.name, 0, opts);
  }
  async playLocalSource(path, label, i, opts) {
    let tracks; try { tracks = await this.local.scan(path); } catch (e) { new Notice("Music: " + e.message, 8000); return; }
    if (!tracks.length) { new Notice("Music: no audio files in " + path); return; }
    if (opts && typeof opts.shuffle === "boolean") this.settings.localShuffle = opts.shuffle;
    const start = opts && opts.shuffle ? Math.floor(Math.random() * tracks.length) : i || 0;
    return this.playLocal(tracks, label, start);
  }
  async playLocal(tracks, label, i) {
    if (this.yt.alive && this.yt.state.playing) this.yt.cmd("pause");
    this.settings.active = "local";
    this.saveSettings();
    await this.local.setTracks(tracks, label, i);
  }

  async addLink(text) {
    const ref = parseYT(text);
    if (!ref) { new Notice("Not a YouTube / YouTube Music link or ID."); return false; }
    let name = "";
    if (ref.kind === "list" || (ref.kind === "browse" && /^MPREb_/.test(ref.id))) {
      const r = await this.yt.api({ mode: "title", id: ref.kind === "list" ? "VL" + ref.id : ref.id });
      if (r && r.title) name = r.title;
    }
    if (!name) name = this.yt.state.title && ref.kind === "video" ? this.yt.state.title : "Playlist " + ref.id.slice(0, 10);
    const l = this.store.current();
    l.push(ref.kind === "list" ? { name, source: "ytmusic", id: ref.id } : { name, source: "ytmusic", url: ytUrl(ref) });
    await this.store.save(l);
    new Notice("Saved: " + name);
    return true;
  }
  async moveEntry(list, from, to) {
    if (to < 0 || to >= list.length) return;
    const [e] = list.splice(from, 1);
    list.splice(to, 0, e);
    await this.store.save(list);
  }
  async fetchLibrary() {
    const r = await this.yt.api({ mode: "library" });
    if (r && r.items) {
      this.settings.library = r.items;
      this.settings.libraryAt = Date.now();
      await this.saveSettings();
      return { ok: true };
    }
    return { error: (r && r.error) || "no answer" };
  }
  signIn() { return this.signInWithEdge(); }

  /* ---- one-time sign-in through Microsoft Edge (Google blocks sign-in inside Electron webviews) ----
     One plain Edge window on a temporary profile, driven over --remote-debugging-pipe (fd 3/4 of this
     process only: no TCP port another local program could connect to). Read-only from outside
     (target list, then one cookie read): nothing is injected into Google's pages.
     When a tab is on YouTube Music signed in, the google/youtube cookies go straight into this
     vault's webview partition, Edge is closed and the temporary profile deleted. */
  edgePath() {
    const fs = require("fs"), path = require("path");
    return [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
      .map((b) => path.join(b, "Microsoft", "Edge", "Application", "msedge.exe")).find((p) => fs.existsSync(p)) || null;
  }
  async signInWithEdge(opts = {}) {
    if (this.signingIn) { new Notice("Edge sign-in is already open."); return { error: "busy" }; }
    const edge = this.edgePath();
    if (!edge) { new Notice("Microsoft Edge not found: it is needed once to sign in to YouTube Music."); return { error: "no-edge" }; }
    const cp = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sutra-ytm-signin-")); /* new and ours, so the clean-up below can only remove our own folder */
    const login = opts.url || "https://accounts.google.com/ServiceLogin?service=youtube&passive=true&continue=" +
      encodeURIComponent("https://www.youtube.com/signin?action_handle_signin=true&next=" + encodeURIComponent(YTM + "/"));
    const args = ["--user-data-dir=" + dir, "--no-first-run", "--no-default-browser-check", "--disable-sync",
      "--remote-debugging-pipe"]
      .concat(opts.headless ? ["--headless=new"] : ["--new-window"], [login]);
    const isLogin = opts.accept || ((c) => c.some((x) => /(^|\.)youtube\.com$/.test(x.domain) && (x.name === "SAPISID" || x.name === "__Secure-3PSID")));
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    this.signingIn = true;
    let note = null, gone = false;
    const out = {}, deadline = Date.now() + (opts.maxMs || 10 * 60 * 1000);
    const pr = cp.spawn(edge, args, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    pr.once("exit", () => { gone = true; });
    let spawnErr = null; pr.once("error", (e) => { gone = true; spawnErr = e; }); /* bad path / permission: end the wait, run the same cleanup */
    const cdp = this.cdpPipe(pr);
    try {
      note = new Notice("YouTube Music sign-in: sign in in the Edge window. It closes by itself once YouTube Music opens.", 0);
      this.log("signin-edge", { phase: "open" });
      let cookies = null;
      for (let i = 0; i < 4 && !gone; i++) await sleep(50); /* a failed spawn reports within a tick: skip the 2 s poll */
      while (!gone && Date.now() < deadline) {
        await sleep(2000);
        let tabs = [];
        try { tabs = (await cdp("Target.getTargets")).targetInfos || []; } catch (e) { continue; }
        if (!tabs.some((t) => t.type === "page" && String(t.url).startsWith(YTM))) continue;
        const c = ((await cdp("Storage.getCookies").catch(() => null)) || {}).cookies || [];
        if (isLogin(c)) { cookies = c; break; }
      }
      if (spawnErr) throw new Error("Edge could not start: " + (spawnErr.code || spawnErr.message));
      if (!cookies) throw new Error(gone ? "Edge was closed before YouTube Music opened signed in" : "timed out waiting for sign-in");
      note.setMessage("YouTube Music sign-in: moving the login into Obsidian…");
      /* Edge labels first-party cookies with partitionKey {topLevelSite: own site}: keep those, drop real third-party (CHIPS) ones */
      const own = (c) => { const k = c.partitionKey; if (!k) return true; const top = String(k.topLevelSite || k).replace(/^https?:\/\//, "");
        return !k.hasCrossSiteAncestor && c.domain.replace(/^\./, "").endsWith(top); };
      /* YouTube-only: .google.com cookies (Gmail, Drive, the whole account) are never copied; the browser
         sends .youtube.com cookies to YouTube sites only. (The old fullGoogle fallback is removed: AT-SEC-03.) */
      const dom = /(^|\.)youtube\.com$/;
      const keep = cookies.filter((c) => dom.test(c.domain) && own(c));
      out.signedIn = keep.some((x) => x.name === "SAPISID" || x.name === "__Secure-3PSID");
      out.copied = await this.importCookies(keep);
      this.log("signin-edge", { phase: "copied", cookies: keep.length, imported: out.copied, signedIn: out.signedIn });
    } catch (e) {
      out.error = String(e.message || e);
      this.log("signin-edge", { error: out.error });
    } finally {
      if (!gone) { await cdp("Browser.close").catch(() => null); for (let i = 0; i < 40 && !gone; i++) await sleep(250); }
      if (!gone) { try { pr.kill(); } catch (e) {} for (let i = 0; i < 20 && !gone; i++) await sleep(250); }
      for (let i = 0; i < 10; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch (e) { await sleep(500); } }
      out.edgeClosed = gone;
      out.profileRemoved = !fs.existsSync(dir);
      this.signingIn = false;
      if (note) note.hide();
      if (!out.profileRemoved) new Notice(`The temporary Edge profile, which holds your Google sign-in, could not be removed. Close Edge, then delete this folder: ${dir}`, 0);
    }
    if (out.error) new Notice("YouTube Music sign-in: " + out.error);
    else if (out.signedIn) {
      await this.yt.load(YTM + "/");
      for (let i = 0; i < 10 && !this.yt.state.loggedIn; i++) { await sleep(1000); await this.yt.poll(); }
      out.loggedIn = !!this.yt.state.loggedIn;
      new Notice(out.loggedIn ? "Signed in to YouTube Music in Obsidian." : "Login copied, but YouTube Music still shows signed out. Run Music: Save diagnostics report.");
    }
    this.emit();
    return out;
  }
  /** CDP over the child's private pipe (fd 3 = to Edge, fd 4 = from Edge; NUL-terminated JSON). Returns call(method, params). */
  cdpPipe(pr) {
    const wait = new Map(); let buf = "", id = 0;
    pr.stdio[4].on("data", (d) => { buf += d.toString("utf8"); if (buf.length > 32e6) buf = ""; /* no frame end within 32 MB: drop it, the call times out */ let i;
      while ((i = buf.indexOf("\0")) >= 0) { let m = null; try { m = JSON.parse(buf.slice(0, i)); } catch (e) {} buf = buf.slice(i + 1);
        const w = m && wait.get(m.id); if (w) { wait.delete(m.id); clearTimeout(w.t); m.error ? w.rej(new Error(m.error.message)) : w.res(m.result || {}); } } });
    pr.stdio[3].on("error", () => {}); pr.stdio[4].on("error", () => {});
    const fail = () => wait.forEach((w, k) => { clearTimeout(w.t); k && w.method === "Browser.close" ? w.res({}) : w.rej(new Error("Edge closed")); });
    pr.once("exit", fail); pr.once("error", fail);
    return (method, params) => new Promise((res, rej) => { const n = ++id;
      const t = setTimeout(() => { if (wait.delete(n)) (method === "Browser.close" ? res({}) : rej(new Error("Edge " + method + " timed out"))); }, 10000);
      wait.set(n, { res, rej, t, method }); try { pr.stdio[3].write(JSON.stringify({ id: n, method, params: params || {} }) + "\0"); } catch (e) { wait.delete(n); clearTimeout(t); rej(e); } });
  }
  partitionSession() {
    const remote = require("electron").remote;
    if (!remote || !remote.session) throw new Error("Obsidian browser storage is not reachable");
    return remote.session.fromPartition(webPartition(this.app));
  }
  async importCookies(list) {
    const S = this.partitionSession(), same = { Strict: "strict", Lax: "lax", None: "no_restriction" };
    let n = 0;
    for (const c of list) {
      const host = c.domain.replace(/^\./, ""), d = {
        url: (c.secure ? "https://" : "http://") + host + (c.path || "/"), name: c.name, value: c.value, path: c.path || "/",
        secure: !!c.secure, httpOnly: !!c.httpOnly, sameSite: same[c.sameSite] || "unspecified",
      };
      if (c.domain.startsWith(".") && !c.name.startsWith("__Host-")) d.domain = c.domain;
      if (!c.session && c.expires > 0) d.expirationDate = c.expires;
      try { await S.cookies.set(d); n++; } catch (e) { this.log("cookie-skip", { name: c.name, err: String(e.message || e).slice(0, 80) }); }
    }
    await S.cookies.flushStore();
    return n;
  }
  /** What the player storage holds: domains, cookie names, expiry. Never values. */
  async loginReport() {
    const all = await this.partitionSession().cookies.get({});
    const LOGIN = new Set(["SID", "HSID", "SSID", "APISID", "SAPISID", "SIDCC", "LOGIN_INFO", "__Secure-1PSID", "__Secure-3PSID", "__Secure-1PAPISID",
      "__Secure-3PAPISID", "__Secure-1PSIDTS", "__Secure-3PSIDTS", "__Secure-1PSIDCC", "__Secure-3PSIDCC"]);
    const by = {};
    for (const c of all) (by[c.domain] = by[c.domain] || []).push({ name: c.name, login: LOGIN.has(c.name), exp: c.session || !c.expirationDate ? "ends with Obsidian" : new Date(c.expirationDate * 1000).toISOString().slice(0, 10) });
    const domains = Object.keys(by).sort().map((d) => ({ domain: d, cookies: by[d].sort((a, b) => a.name.localeCompare(b.name)) }));
    const googleLogin = domains.filter((g) => /(^|\.)google\.com$/.test(g.domain)).some((g) => g.cookies.some((c) => c.login));
    const ytLogin = domains.filter((g) => /(^|\.)youtube\.com$/.test(g.domain)).some((g) => g.cookies.some((c) => c.login));
    return { total: all.length, googleLogin, ytLogin, domains };
  }
  async showLoginReport() {
    const r = await this.loginReport(), m = new Modal(this.app);
    m.titleEl.setText("YouTube Music login check");
    const c = m.contentEl;
    const v = c.createEl("p");
    v.createEl("strong", { text: r.ytLogin ? "YouTube login: present. " : "YouTube login: none (signed out). " });
    v.createEl("strong", { text: r.googleLogin ? "Google-wide login: PRESENT (Gmail, Drive reachable)." : "Google-wide login: none." });
    if (r.googleLogin) { const b = c.createEl("button", { text: "Remove Google-wide login", cls: "mod-cta" }); b.onclick = async () => { await this.restrictToYouTube(); m.close(); this.showLoginReport(); }; }
    c.createEl("p", { cls: "setting-item-description", text: `${r.total} cookies in this vault's player storage. ★ = sign-in cookie. Values are never shown.` });
    for (const g of r.domains) {
      c.createEl("h6", { text: `${g.domain} (${g.cookies.length})` });
      const ul = c.createEl("ul");
      g.cookies.forEach((k) => ul.createEl("li", { text: `${k.login ? "★ " : ""}${k.name} · ${k.exp}` }));
    }
    m.open();
    return r;
  }
  /** Drop the account-wide .google.com login from the player storage; keep the YouTube one. */
  async restrictToYouTube() {
    const S = this.partitionSession(), all = await S.cookies.get({});
    let n = 0;
    for (const c of all) if (/(^|\.)google\.com$/.test(c.domain)) { await S.cookies.remove((c.secure ? "https://" : "http://") + c.domain.replace(/^\./, "") + c.path, c.name); n++; }
    await S.cookies.flushStore();
    let li = null;
    if (this.yt.alive) {
      await this.yt.load(YTM + "/");
      for (let i = 0; i < 10 && !this.yt.state.loggedIn; i++) { await new Promise((r) => setTimeout(r, 1000)); await this.yt.poll(); }
      li = !!this.yt.state.loggedIn;
    }
    this.log("youtube-only", { removed: n, loggedIn: li });
    new Notice(`Google-wide login removed (${n} cookies). ` + (li === false ? "YouTube Music is now signed out: use Sign in via Edge again." : li ? "YouTube Music is still signed in." : "Open the ♪ panel to check YouTube Music."));
    this.emit();
    return { removed: n, loggedIn: li };
  }
  async signOutYT() {
    const S = this.partitionSession(), all = await S.cookies.get({});
    let n = 0;
    for (const c of all) if (/(^|\.)(google|youtube)\.com$/.test(c.domain)) { await S.cookies.remove((c.secure ? "https://" : "http://") + c.domain.replace(/^\./, "") + c.path, c.name); n++; }
    await S.cookies.flushStore();
    if (this.yt.alive) await this.yt.load(YTM + "/");
    new Notice(`Signed out of YouTube Music in Obsidian (${n} cookies removed). To end the session everywhere: Google Account → Security → Your devices.`);
    this.emit();
    return n;
  }
  async openView() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = ws.getRightLeaf(false); await leaf.setViewState({ type: VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
}
return { MusicCore, parseYT, baseName, isYTEntry, LISTFILE, VIEW };
})();

module.exports = class ATDashboard extends Plugin {
  guide(){
    const modal=new Modal(this.app);modal.modalEl.addClass('su-dialog','su-guide');modal.titleEl.setText('A day in Sutra');
    const steps=[
      ['Routine · Start here','Today combines habits and tasks. Continuity shows project blockers, next actions and recent reviews. Inbox keeps tasks, notes and proposals separate. Accepting a proposal never runs it.'],
      ['Work · Read and build','Select Research to read a PDF. Use the notebook icon to write; reading alone creates no note. In Projects, the clipboard opens decisions, evidence and file fingerprints.'],
      ['Academics · Study','Enter a course name and press Enter. Use the calculator for marks: blank means unknown, zero is earned. In Reference Library, switch Shelves to Atlas for dated notes and related editions.'],
      ['Journal · Close the day','Routine → Continuity → Review day appends to the daily note. Record one next step. Use the left ribbon to save a pane layout without storing document text.'],
      ['Rehearsal · Review a bench run','Sample only. Contract: one hour without dropouts. Revision A lost a reading. Revision B ran for 60 minutes without a dropout. Choose a run to check sign-off.']
    ];
    let step=0;const root=modal.contentEl;
    const draw=()=>{
      root.empty();root.createDiv({cls:'su-hint',text:`${step+1} / ${steps.length} · No vault changes`});
      root.createEl('h2',{cls:'su-step',text:steps[step][0],attr:{tabindex:'-1'}}).focus();root.createEl('p',{text:steps[step][1]});
      const last=step===steps.length-1;
      if(last){
        const runs=root.createDiv('su-buttons'),feedback=root.createDiv({cls:'su-feedback',attr:{role:'status'}});
        for(const [rev,result] of [['A','Fail'],['B','Pass']])runs.createEl('button',{cls:'su-try-'+result.toLowerCase(),text:`Run ${rev}`}).onclick=()=>{
          try{requirePassingEvidence(result);feedback.setText('Signed off in rehearsal. Keep both results in the engineering log.')}
          catch{feedback.setText('Run A not signed off. Keep the failure as evidence and try the corrected revision.')}
        };
      }
      const bar=root.createDiv('su-buttons');bar.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>modal.close();
      if(step)bar.createEl('button',{text:'Back'}).onclick=()=>{step--;draw()};
      bar.createEl('button',{cls:last?'su-restart':'su-next mod-cta',text:last?'Restart':'Next'}).onclick=()=>{step=last?0:step+1;draw()};
    };modal.open();draw();
  }
  shortcutReview(){
    const modal=new Modal(this.app);modal.titleEl.setText('Sutra shortcuts');const root=modal.contentEl;
    root.createEl('button',{cls:'su-close',text:'Close'}).onclick=()=>modal.close();
    root.createEl('p',{text:'Inspect current bindings here. Change them in Settings → Hotkeys. No keys are reassigned.'});
    const manager=this.app.hotkeyManager;
    if(!manager?.defaultKeys||!manager.customKeys){root.createDiv({text:'Bindings unavailable. Check Obsidian Hotkeys.'});modal.open();return}
    const keys={...manager.defaultKeys,...manager.customKeys},bindings=new Map();
    const label=x=>[...(x.modifiers||[])].sort().concat(String(x.key).toUpperCase()).join('+');
    for(const [id,items] of Object.entries(keys))for(const item of items||[]){const k=label(item);if(!bindings.has(k))bindings.set(k,new Set());bindings.get(k).add(id)}
    for(const cmd of Object.values(this.app.commands.commands).filter(c=>c.id.startsWith('sutra:'))){
      const row=root.createDiv('su-log-row');row.createEl('strong',{text:cmd.name});
      const items=keys[cmd.id]||[];if(!items.length)row.createDiv({text:'Command palette only'});
      for(const item of items){const k=label(item),other=[...bindings.get(k)].filter(id=>id!==cmd.id);row.createDiv({text:other.length?`${k} · Also bound: ${other.join(', ')}`:k})}
    }modal.open();
  }
  async onload() {
    this.cfg = mergeCfg((await this.loadData()) || {});
    if (Platform.isDesktopApp) { require("./parts.cjs").at(this.app.vault.adapter.getFullPath(this.manifest.dir)); require("./devcore.cjs").also(this.cfg.toolFolders); }
    if(!Array.isArray(this.cfg.paperBindings)||this.cfg.paperBindings.some(b=>typeof b?.pdf!=='string'||typeof b.note!=='string'||typeof b.id!=='string'))throw Error('Invalid paper index. Restore Sutra settings before continuing.');
    this.registerEvent(this.app.vault.on('rename',(file,old)=>{
      let changed=false;
      for(const entry of this.cfg.paperBindings)for(const key of ['pdf','note']){
        const value=entry[key];if(value!==old&&!value.startsWith(old+'/'))continue;
        entry[key]=file.path+value.slice(old.length);changed=true;
      }
      if(changed)this.saveSoon();
    }));
    this.saveSoon = mainDebounce(() => this.saveSettings(), 400);
    this.saveQuiet = mainDebounce(() => this.saveData(diffCfg(this.cfg)), 400); /* no re-render (volume slider) */
    this.fired = new Set(); this.store = new Store(this); this.graphPos = {};
    this.ui = { jTab: "navy", clockMode: "pomodoro", root: "dailies", plan: null, archive: false, list: null, log: null, detail: null, note: null, pin: null,
      course: null, topic: null, q: null, problem: null, calMonth: null, graphOpen: false, idGraph: false, dlOpen: false };
    this.timer = { dur: this.cfg.focusMin * 60, left: this.cfg.focusMin * 60, end: null, label: "", started: null, ctx: [] };
    this.sw = { start: null, acc: 0, laps: [] }; this.cd = { dur: 300, left: 300, end: null };
    this.registerInterval(window.setInterval(() => this.clockTick(), 1000));
    this.amb = { kind: "off", vol: this.cfg.ambVolume };
    this.registerView(VIEW, (leaf) => new DashView(leaf, this));
    if (Platform.isDesktopApp) { this.music = new Music.MusicCore(this); this.music.start(); this.voice = new (require('./voice.cjs').Voice)(this); this.voice.start(); }
    this.addSettingTab(new ATSettingTab(this.app, this));
    this.addRibbonIcon("layout-dashboard", "Open Sutra", () => this.open());
    const S = this.store, view = async () => { await this.open(); return this.views()[0]; }, root = (r, x) => async () => (await view())?.goRoot(r, x);
    [["open", "Open Sutra", () => this.open()],
     ['guide','Replay the workday guide',()=>this.guide()],
     ['shape','Shape Sutra',()=>require('./today.cjs').dialog(this)],
     ['shortcut-review','Review shortcut conflicts',()=>this.shortcutReview()],
     ["dailies", "Routine", root("dailies")],
     ["goals", "Goals", root("goals"), "goals"],
     ["journal", "Journal", async () => (await view())?.goJournal()],
     ["data-drop", "Journal: new data drop", async () => (await view())?.newReflect()],
     ["quick-note", "New quick note", async () => (await view())?.fabOpen()],
     ["quick-notes", "Quick notes (Inbox list)", async () => (await view())?.go({ list: { kind: "inbox" } })],
     ["calendar", "Calendar (month view)", async () => (await view())?.go({ list: { kind: "month" } })],
     ["clock", "Clock", async () => (await view())?.go({ list: { kind: "clock" } })],
     ["work", "Work", root("work")],
     ["study", "Academics", root("academics")],
     ["tasks", "Task list (centre editor)", async () => (await view())?.go({ list: { kind: "tasks", h: "all" } })],
     ["deadlines", "Deadlines (centre editor)", async () => (await view())?.go({ list: { kind: "deadlines" } })],
     ["log", "Activity log (today)", async () => (await view())?.go({ log: S.today() })],
     ["graph", "Expand graph", async () => (await view())?.go({ graphOpen: true })],
     ["new-problem", "New problem", async () => { const f = await S.fromTemplate("Problem", S.P.problems, `${S.today()} problem`); (await view())?.goJournal("problems", f.path); }],
     ["new-goal", "New goal", root("goals"), "goals"],
     ["focus", "Start/pause pomodoro", () => (this.timer.end ? this.pauseTimer() : this.startTimer(this.timer.label)), null, [{ modifiers: ["Mod", "Shift"], key: "p" }]],
     ["quick-add", "Quick add task", () => new QuickAddModal(this).open(), null, [{ modifiers: ["Mod", "Shift"], key: "a" }]],
     ["resource-tags", "Resources: organize classification tags…", () => new ResourceTagsModal(this).open()],
     ['pane-layout','Save pane layout',async()=> (await view())?.layoutDialog()],
     ['recovery','Markdown recovery',()=>require('./recovery.cjs').dialog(this).catch(e=>new Notice(e.message))],
     ['trace','Evidence trail',async()=>{try{require('./desk.cjs').trace(await view())}catch(e){new Notice(e.message)}}],
     ['dependencies','Project dependencies',async()=>{try{await require('./engineering.cjs').dependencies(await view())}catch(e){new Notice(e.message)}}],
     ['alerts','Alert history',async()=>require('./workflow.cjs').history(await view())],
     ['iphone-handoff','iPhone handoff',()=>require('./phone.cjs').open(this.app),'phoneLab'],
     ['reconcile','Compare bank statement',async()=>require('./desk.cjs').bank(await view())],
     ['devspace-open','Devspace: Open',root('work',{section:'Development'})],
     ['devspace','Devspace: Open example lab',()=>require('./devspace.cjs').open(this.app)],
     ['latex-project','Devspace: LaTeX project',()=>require('./design.cjs').report(this.app)],
     ['design-preview','Design preview: KiCad and 3D',()=>require('./viewer.cjs').open(this.app)],
     ['library','Offline library: guide and tool references',()=>require('./guide.cjs').open(this)],
     ['tool-library','Offline tool library',()=>require('./toolshelf.cjs').open(this.app)],
     ["expense", "Add expense", () => new ExpenseModal(this).open(), null, [{ modifiers: ["Mod", "Shift"], key: "e" }]],
     ["track", "Track… (sleep, chores, workout, med, reading)", () => new QuickAddModal(this, "track").open(), null, [{ modifiers: ["Mod", "Alt"], key: "t" }]], /* Mod+Shift+T is core "Undo close tab" */
     ["priority", "Open Sutra, focus Priority list", async () => { const v = await view(); if (!v) return; v.ui.rTab = "prio"; await v.render(); v.focusPrio(); }, null, [{ modifiers: ["Mod", "Shift"], key: "d" }]],
     ["messed-up", "I messed up (open script)", async () => (await view())?.openPath(S.P.scripts)],
    ].forEach(([id, name, callback, need, hotkeys]) => this.addCommand({ id, name, ...(hotkeys ? { hotkeys } : {}),
      ...(need ? { checkCallback: (chk) => { if (!this.cfg[need]) return false; if (!chk) callback(); return true; } } : { callback }) })); /* Goals off: goal commands are hidden */
    const rerender = mainDebounce(() => this.views().forEach((v) => v.requestRender()), 250), expenseRefresh = mainDebounce(() => this.views().forEach((v) => v.refreshExpenses()), 250);
    const refresh = (f) => { this.store.dirty = true;
      const own = this.expensePaths?.has(f?.path) || (f && [...(this.expensePaths || [])].some((x) => x.startsWith(f.path + "/"))); /* first write may create the Activity/daily folder too */
      if (this.expenseUntil > Date.now() && own) expenseRefresh(); else rerender(); };
    this.register(() => { rerender.cancel(); expenseRefresh.cancel(); });
    const markResource = (f) => { if (f?.path.startsWith(this.cfg.paths.resources + "/") && !this.taggingResources?.has(f.path)) (this.pendingResourceTags ||= new Set()).add(f.path); };
    this.registerEvent(this.app.vault.on("modify", (f) => { this.store.dirty = true; markResource(f); })); /* a write followed by an immediate render must see fresh data */
    this.registerEvent(this.app.metadataCache.on("changed", (f) => {
      refresh(f); if (this.cfg.resourceGraph.autoTag && this.pendingResourceTags?.delete(f.path)) this.tagResource(f).catch((e) => console.error("Sutra: resource tags", e));
    }));
    this.registerEvent(this.app.vault.on("create", (f) => { markResource(f); refresh(f); }));
    this.registerEvent(this.app.vault.on("delete", refresh));
    this.registerEvent(this.app.vault.on("rename", refresh));
    this.registerEvent(this.app.vault.on("rename", (f, old) => require("./workbench.cjs").renamed(this.app, old, f.path, this.bench)));
    if (this.cfg.openOnStartup) this.app.workspace.onLayoutReady(() => this.open());
  }
  onunload() { this.bench?.destroy(); this.saveSoon.run(); this.saveQuiet.run(); this.ambience("off"); this.music?.destroy(); }
  resourceRecords() {
    const root = this.cfg.paths.resources;
    return this.app.vault.getMarkdownFiles().filter((f) => f.path.startsWith(root + "/")).map((f) => {
      const fm = this.app.metadataCache.getFileCache(f)?.frontmatter || {}, meta = ResourceGraphPolicy.classify(fm, f.path, root);
      return { f, fm, meta };
    }).filter((r) => r.meta);
  }
  async tagResource(file, status) {
    const root = this.cfg.paths.resources;
    if (!file || !file.path.startsWith(root + "/") || this.taggingResources?.has(file.path)) return false;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter || {}, meta = ResourceGraphPolicy.classify(fm, file.path, root);
    if (!meta || (!status && !ResourceGraphPolicy.patchTags(fm, meta).changed)) return false;
    (this.taggingResources ||= new Set()).add(file.path); let changed = false;
    try { await require('./workflow.cjs').update(this.store,file, (current) => {
      if (status && !Object.hasOwn(ResourceGraphPolicy.states, status)) throw new Error("Unknown resource state");
      const m = ResourceGraphPolicy.classify(current, file.path, root); if (!m) return;
      if (status) { m.status = status; current.resource_status = status; }
      const delta = ResourceGraphPolicy.patchTags(current, m); if (!delta.changed && !status) return;
      current.tags = delta.tags; current.resource_status = m.status; if (current.type == null) current.type = m.type; changed = true;
    }); } finally { this.taggingResources.delete(file.path); }
    return changed;
  }
  resourceTagPreview() { return this.resourceRecords().filter((r) => ResourceGraphPolicy.patchTags(r.fm, r.meta).changed); }
  async captureTrack(raw) {
    const S = this.store, x = await S.addTrack(raw), re = TRACK_HABITS[x.kind]; let D;
    try { D = await S.load(); } catch (e) { new Notice("Track line saved. The view could not refresh: " + e.message); return x; }
    const linked = D.habits.some((h) => [].concat(h.track || []).includes(x.kind));
    const h = !linked && re && !this.cfg.trackDeclined.includes(x.kind) && D.habits.find((y) => re.test(y.name) && S.cad(y.cadence) === "daily");
    this.views().forEach((v) => v.requestRender()); if (h) new TrackLinkModal(this, h, x.kind).open(); return x;
  }
  async captureExpense(raw, pay) {
    /* keep metadata callbacks scoped while the daily note and Activity log are being written */
    this.expensePaths = new Set([this.store.periodPath("daily"), `${this.cfg.paths.activity}/${this.store.today()}.md`]); this.expenseUntil = Date.now() + 3000;
    const line = await this.store.addExpense(raw, pay); this.expenseUntil = Date.now() + 2000;
    try { await Promise.all(this.views().map((v) => v.refreshExpenses())); }
    catch (e) { new Notice("Expense saved. Refresh the dashboard to see it: " + e.message); } return line;
  }
  /* Obsidian empties data.json before writing it: a window closed at that moment lost every setting. Here the new file is complete before it replaces the old one. */
  saveData(data) {
    if (!Platform.isDesktopApp) return super.saveData(data);
    const fs = require("fs").promises, to = this.app.vault.adapter.getFullPath(this.manifest.dir + "/data.json"), text = JSON.stringify(data, null, 2);
    return (this.saving = (this.saving || Promise.resolve()).catch(() => {}).then(async () => {
      const f = await fs.open(to + ".new", "w");
      try { await f.writeFile(text); await f.sync(); } finally { await f.close(); }
      for (let left = 5; ; left--) try { return await fs.rename(to + ".new", to); } catch (e) { if (!left) throw e; await new Promise((r) => setTimeout(r, 60)); } /* a virus scanner can hold the file for a moment */
    }));
  }
  async saveSettings() { await this.saveData(diffCfg(this.cfg)); this.views().forEach((v) => v.requestRender()); }
  views() { return this.app.workspace.getLeavesOfType(VIEW).map((l) => l.view).filter((v) => v instanceof DashView); }
  rerender() { this.views().forEach((v) => v.render()); }
  /* Pomodoro = activity evidence: start · pause · stop · complete, planned vs actual minutes, linked plan context */
  ran() { const T = this.timer; return Math.round(((T.end ? T.dur - (T.end - Date.now()) / 1000 : T.dur - T.left)) / 60); }
  startTimer(label, contract) {
    const T = this.timer, v = this.views()[0];
    if (this.bm) { new Notice("Finish the open block form first."); return this.bm; } /* one block form at a time: no stacked contracts */
    if (!T.started && this.cfg.contract && contract === undefined) { /* fresh start: contract first (Skip starts without one, Esc cancels) */
      const L = this.cfg.lastStop, init = L?.next ? { first: L.next } : {};
      const m = new BlockModal(this.app, { title: "Work block contract", sub: `${label || T.label || "pomodoro"} · ${Math.round(T.dur / 60)} min${L?.next ? ` · last stop: ${L.label}` : ""}`, fields: CONTRACT, init,
        ok: (c) => this.startTimer(label, c), skip: () => this.startTimer(label, null) }); m.okText = "Start"; this.openBm(m); return m;
    }
    T.label = label || T.label; const resume = !!T.started;
    if (!resume && contract && Object.keys(contract).length) { T.contract = contract; this.store.logBlock("contract", T.label, contract, CONTRACT, ` · ${Math.round(T.dur / 60)} min`);
      this.store.log("block.contract", contract.object || T.label || "pomodoro", { new: contract.proof ? `proof: ${contract.proof}` : undefined, ctx: v?.ui.plan ? [v.ui.plan] : [] }); }
    if (!T.started) { T.started = Date.now(); T.session = `focus-${Date.now().toString(36)}`; T.ctx = T.target ? [T.target] : v?.ui.plan ? [v.ui.plan] : []; T.target = T.target || T.ctx[0] || "";
      if (T.target) { this.cfg.focusRecent = [T.target, ...this.cfg.focusRecent.filter((p) => p !== T.target)].slice(0,5); this.saveQuiet(); } }
    T.end = Date.now() + (T.left || T.dur) * 1000; this.rerender();
    this.store.log(resume ? "pomodoro.resume" : "pomodoro.start", T.label || "pomodoro", { new: `${Math.round(T.dur / 60)} min planned`, ctx: T.ctx });
  }
  pauseTimer() { const T = this.timer; T.left = Math.max(0, Math.round((T.end - Date.now()) / 1000)); T.end = null; this.rerender(); this.store.log("pomodoro.pause", T.label || "pomodoro", { new: `${this.ran()} min run`, ctx: T.ctx }); }
  resetTimer(min) {
    const T = this.timer, was = T.started && this.ran();
    if (T.started && was > 0) this.store.logFocus(was, T.label, T.target, T.session).catch((e) => new Notice("Could not save focus time: " + e.message));
    if (T.started) { this.store.log("pomodoro.stop", T.label || "pomodoro", { new: `${was}/${Math.round(T.dur / 60)} min`, ctx: T.ctx }); this.askStop(T.label, T.ctx, ` · stopped ${was} min`); }
    if (min) T.dur = min * 60; T.left = T.dur; T.end = null; T.started = null; T.ctx = []; T.contract = null; this.rerender();
  }
  /* every interruption ends in a stop state; its next action seeds the next contract */
  askStop(label, ctx, extra) {
    if (!this.cfg.contract) return;
    const m = new BlockModal(this.app, { title: "Stop state", sub: `${label || "pomodoro"}${extra} · resumable in under two minutes`, fields: STOPSTATE,
      ok: async (st) => { if (!Object.keys(st).length) return; await this.store.logBlock("stop", label, st, STOPSTATE, extra);
        await this.store.log("block.stop", label || "pomodoro", { new: st.next ? `next: ${st.next}` : st.state, ctx });
        this.cfg.lastStop = { label: label || "pomodoro", next: st.next || "", resume: st.resume || "", at: moment().format("YYYY-MM-DD HH:mm") }; await this.saveData(diffCfg(this.cfg)); this.rerender(); } });
    if (this.bm) this.bm.close(); /* a newer block ended: its stop state replaces an unanswered older one */
    this.openBm(m); return m;
  }
  openBm(m) { this.bm = m; m.closed = () => { if (this.bm === m) this.bm = null; }; m.open(); }
  async completeTimer() {
    const T = this.timer; if (!T.started || this.completingFocus) return; this.completingFocus = true;
    const min = Math.round(T.dur / 60), label = T.label, ctx = T.ctx, target = T.target || "", id = T.session;
    T.end = null; T.left = T.dur; T.started = null; T.ctx = [];
    new Notice(`Pomodoro done: ${label || "session"} (${min} min)`, 0);
    try { await this.store.logFocus(min, label, target, id); await this.store.log("pomodoro.complete", label || "pomodoro", { new: `${min}/${min} min${target ? ` [for:: ${target}]` : ""}`, ctx }); }
    finally { this.completingFocus = false; }
    T.contract = null; this.rerender(); this.askStop(label, ctx, ` · ${min} min done`);
  }
  /* stopwatch · countdown timer · alarms (pomodoro above is separate: it is activity evidence) */
  swMs() { const W = this.sw; return W.acc + (W.start ? Date.now() - W.start : 0); }
  swToggle() { const W = this.sw; if (W.start) { W.acc += Date.now() - W.start; W.start = null; } else W.start = Date.now(); this.rerender(); }
  swLap() { const t = this.swMs(); if (t) this.sw.laps = [t, ...this.sw.laps].slice(0, 5); this.rerender(); }
  swReset() { this.sw = { start: null, acc: 0, laps: [] }; this.rerender(); }
  cdLeft() { const C = this.cd; return C.end ? Math.max(0, Math.round((C.end - Date.now()) / 1000)) : C.left; }
  cdToggle() { const C = this.cd; if (C.end) { C.left = this.cdLeft(); C.end = null; } else { if (!C.left) C.left = C.dur; C.end = Date.now() + C.left * 1000; } this.rerender(); }
  cdSet(min) { this.cd = { dur: min * 60, left: min * 60, end: null }; this.rerender(); }
  clockTick() {
    const C = this.cd; if (C.end && Date.now() >= C.end) { C.end = null; C.left = C.dur; this.ring(`⏲ Timer done (${Math.round(C.dur / 60)} min)`); this.rerender(); }
    const now=moment(),hm=now.format('HH:mm'),day=now.format(DAY),minute=day+' '+hm;
    if(this.lastMin===minute)return;this.lastMin=minute;
    const elapsed=require('./workflow.cjs').roll(this.lastDay,day);
    if(elapsed.length){
      this.store.dirty=true;
      if(elapsed.length>1)new Notice(`${elapsed.length-1} intervening days. No tasks carried forward.`);
      const active=activeDocument.activeElement;
      if(active?.matches('textarea,input,[contenteditable=true]'))active.addEventListener('blur',()=>this.rerender(),{once:true});
      else this.rerender();
    }
    if(!this.lastDay||day>this.lastDay)this.lastDay=day;
    (this.cfg.alarms || []).forEach((a) => { const k = `alarm ${day} ${a.at} ${a.label || ""}`;
      if (a.at === hm && alarmOn(a, moment()) && !this.fired.has(k)) { this.fired.add(k);require('./workflow.cjs').remember(this,'Alarm',k); this.ring(`⏰ ${a.label || "Alarm"} · ${a.at}`); if (a.rep === "once") { a.on = false; this.saveSoon(); this.rerender(); } } });
  }
  /* next ringing alarm from now, any repeat rule: { a, at: moment } or null (looks one year ahead) */
  nextAlarm(now = moment()) {
    const hm = now.format("HH:mm"); let best = null;
    for (const a of this.cfg.alarms || []) for (let i = 0; i <= 366; i++) {
      const d = now.clone().add(i, "day"); if (i === 0 && a.at <= hm) continue;
      if (alarmOn(a, d)) { const at = moment(`${d.format(DAY)} ${a.at}`, `${DAY} HH:mm`); if (!best || at.isBefore(best.at)) best = { a, at }; break; }
    }
    return best;
  }
  ring(msg) {
    new Notice(msg, 0);
    if (this.cfg.systemNotify) try { new window.Notification(msg); } catch (e) {}
    try { const ctx = (this.amb.ctx ||= new AudioContext()); ctx.resume();
      [0, 0.35, 0.7].forEach((t) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2); }); } catch (e) {}
  }
  ambience(kind) {
    const A = this.amb; try { A.src?.stop(); } catch (e) {} A.src = null; if (A.audio) { A.audio.pause(); A.audio = null; } A.kind = kind;
    if (kind === "off") return;
    if (kind.startsWith("file:")) { const f = this.app.vault.getAbstractFileByPath(kind.slice(5)); if (!f) return; A.audio = new Audio(this.app.vault.getResourcePath(f)); A.audio.loop = true; A.audio.volume = A.vol; A.audio.play(); return; }
    const ctx = (A.ctx ||= new AudioContext()), len = ctx.sampleRate * 8, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
      else if (kind === "pink") { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else d[i] = w * 0.25;
    }
    A.gain ||= ctx.createGain(); A.gain.gain.value = A.vol; A.gain.connect(ctx.destination);
    A.src = ctx.createBufferSource(); A.src.buffer = buf; A.src.loop = true; A.src.connect(A.gain); A.src.start(); ctx.resume();
  }
  setVolume(v) { const A = this.amb; A.vol = v; if (A.gain) A.gain.gain.value = v; if (A.audio) A.audio.volume = v; this.cfg.ambVolume = v; this.saveQuiet(); }
  async open() {
    const ws = this.app.workspace; let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf("tab"); await leaf.setViewState({ type: VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
};
