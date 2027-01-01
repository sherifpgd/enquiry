"use strict";
/* =====================================================================
   Admission Enquiry Tracker – lead capture & follow-up for schools
   Data lives in this browser (localStorage) and, when connected,
   is shared through a Google Sheet (see SETUP.md / apps-script/Code.gs)
   ===================================================================== */

/* ---------- constants ---------- */
const KEY = "schoolEnquiryCRM.v1";
const STAGES = [
  ["New","#2563eb"],["Contacted","#4f46e5"],["No Response","#d97706"],["Interested","#0d9488"],
  ["Visit Scheduled","#7c3aed"],["Visited","#a21caf"],["Application","#0891b2"],["Assessment","#0e7490"],
  ["Documents","#0369a1"],["Fee Paid","#15803d"],["Admitted","#16a34a"],
  ["Next Year","#475569"],["Lost","#dc2626"],["Not Reachable","#78716c"],["Invalid","#6b7280"],["Closed","#6b7280"]
];
const STAGE_COLOR = Object.fromEntries(STAGES);
const STAGE_NAMES = STAGES.map(s => s[0]);
const CLOSED = new Set(["Admitted","Lost","Not Reachable","Invalid","Closed"]);
const RANK = { "New":0, "No Response":0, "Contacted":1, "Interested":2, "Visit Scheduled":3, "Visited":4, "Application":5, "Assessment":6, "Documents":7, "Fee Paid":8, "Admitted":9 };
const FUNNEL = [["Enquired",0],["Contacted",1],["Interested",2],["Visit booked",3],["Visited",4],["Applied",5],["Fee paid",8],["Admitted",9]];
const NO_ANSWER = new Set(["No answer","Busy / call back","Switched off"]);
const OUTCOMES = ["Answered","No answer","Busy / call back","Switched off","Wrong number","Message sent","Visited campus","Other"];
const CHANNELS = ["Call","WhatsApp","Email","Walk-in","Visit","SMS"];
const DOW = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

// what each role may see and do is in access.js
// actions that change data or contact families – blocked for view-only roles
const ADD_ACTS = new Set(["new","paste","paste-go","paste-clip","bulk-save"]);
const EDIT_ACTS = new Set(["hist-edit","hist-del","visit-del","fr-send","resched","fresched","edit","log","call","wa","wa-send","book","visited","noshow","snooze","stage","to-adm","to-job",
  "mark-job","note-save","sel","sel-all","bulk-sel","bulk-ids","bulk-send","daily-lists"]);
const ACT_NEEDS = { delete: "delete", merge: "delete", import: "import", restore: "settings", "clear-all": "settings", backup: "settings", "copy-show": "settings", "copy-all": "settings", "copy-back": "settings", "spend-add": "settings", "spend-del": "settings", "export-xlsx": "export", "drill-export": "export", "act-export": "actExport",
  "bulk-sel": "bulk", "bulk-ids": "bulk", "bulk-send": "bulk", "rep-export": "repExport", "rep-export-all": "repExport", "rep-pdf": "repPdf", "rep-pdf-all": "repPdf" };
const mq = window.matchMedia("(max-width: 860px)");
const isMobile = () => mq.matches;
const ICON = {
  call: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>`,
  wa: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"/></svg>`
};

const DEFAULT_SETTINGS = {
  schoolName: "Our School", country: "971", academicYear: "2027-28", currency: "AED",
  schoolWhatsApp: "", hrEmail: "", formUrl: "", alertEmail: "",
  counsellors: "Admissions Desk",
  sources: "Social Media, Instagram, Facebook, Website, Online form, QR code, WhatsApp, Walk-in, Referral, Phone call, Newspaper, Banner / Hoarding, Event, Other",
  classes: "Pre-KG, KG1, KG2, G1, G2, G3, G4, G5, G6, G7, G8, G9, G10, G11, G12",
  lostReasons: "Fees too high, Distance / transport, Curriculum preference, Chose another school, No response, Seat not available, Age / eligibility, Relocating, Other",
  docsList: "Birth certificate, Passport & visa copy, Emirates ID copy, Previous report card, Transfer certificate, Photographs, Vaccination record",
  campaigns: "",
  marketingSources: "Social Media, Instagram, Facebook, TikTok, Snapchat, YouTube, LinkedIn, X / Twitter, Lead ad",
  jobKeywords: "job, jobs, vacancy, vacancies, teacher post, teaching post, cv, resume, career, careers, hiring, recruitment, salary, apply for teacher, staff requirement",
  visitDays: [1,2,3,4,5], visitSlots: "09:00, 10:00, 11:00, 12:00, 13:00", slotCapacity: 2,
  seats: {}, targets: {}, filled: {},
  swapDates: true,
  blockPastFollowUp: true,
  currentYear: "", expenseCats: "Salaries, Rent, Electricity & water, Internet & phone, Transport & fuel, Books & supplies, Cleaning, Repairs, Marketing, Government fees, Bank charges, Other",
  incomeCats: "Registration fee, Books & uniform, Transport, Events, Other",
  dayPlan: { week: { 1: 7, 2: 7, 3: 7, 4: 7, 5: 7, 6: 0, 0: 0 }, start: "08:00", mins: 45, breaks: [{ name: "Recess", after: 3, mins: 20 }] },
  workPlan: { in: "07:30", out: "15:00", grace: 10 },
  terms: "Term 1, Term 2, Term 3", gradeScale: "A+ | 90\nA | 80\nB | 70\nC | 60\nD | 50\nF | 0", gradeWords: "Excellent, Very good, Good, Needs practice", passMark: 50,
  itemList: "Uniform | 2\nSports uniform\nTextbooks\nNotebooks\nSchool bag\nID card",
  leaveTypes: "Sick leave | 15\nCasual leave | 10\nEmergency leave | 5\nUnpaid leave | | unpaid",
  avgFee: "", stuckDays: 10, reportEmails: "", reportRecipients: [], spend: [], stageProb: {},
  tpl: {
    "First reply": "Dear {name}, thank you for your admission enquiry{for_class} at {school}. We would be happy to share details and invite you for a school visit. When would be a convenient time to talk?",
    "No response": "Dear {name}, we tried to reach you regarding your admission enquiry at {school}. Please let us know a convenient time to call you back.",
    "Visit confirmation": "Dear {name}, your school visit to {school} is confirmed for {visit}{at_time}. We look forward to meeting you and {student}!",
    "Visit reminder": "Dear {name}, a gentle reminder of your school visit to {school} tomorrow, {visit}{at_time}. See you soon!",
    "Thank you after visit": "Dear {name}, thank you for visiting {school}. Please let us know if you have any questions about admission, fees or transportation.",
    "Documents pending": "Dear {name}, thank you for applying to {school}. Kindly share the pending documents: {docs_pending}.",
    "Next year": "Dear {name}, admissions for the {year} academic year are now open at {school}. We would love to welcome {student}{for_class}. Shall we schedule a visit?",
    "Job reply": "Dear {name}, thank you for your interest in working at {school}. Please email your CV to {hr_email}. Our HR team will contact you if there is a suitable opening."
  }
};

/* ---------- state ---------- */
let db = load();
let local = readJSON(KEY + ".local", { syncUrl:"", session:null, me:"", lastSync:"", notifiedDay:"" });
const ui = Object.assign({ view:"dashboard", q:"", status:"All", type:"All", stage:"", source:"", owner:"", heat:"", sort:"date-desc",
  range:"all", calWeek:0, rep:"month", repTab:"overview", regView:"", regType:"", regStage:"", regSource:"", regOwner:"", regSort:"", regCamp:"", actArea:"", actFrom:"", actTo:"", binOpen:false, campaign:"", sib:"", repFrom:"", repTo:"", seatYear:"", setTab:"school", filtersOpen:false, actRange:"7", actUser:"", actType:"", actQ:"" }, readJSON(KEY + ".ui", {}));
let sel = new Set();
let drawerId = null;
let bulk = null;
const syncState = { busy:false, timer:null, status:"local", msg:"" };

/* ---------- persistence ---------- */
function readJSON(k, def){ try { const v = localStorage.getItem(k); return v ? Object.assign({}, def, JSON.parse(v)) : def; } catch(e){ return def; } }
function load(){
  let d = null;
  try { const s = localStorage.getItem(KEY); if (s) d = JSON.parse(s); } catch(e){}
  if (!d || typeof d !== "object") {
    // never write an empty list over stored data that could not be read: keep it aside first
    try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY + ".unreadable." + Date.now(), raw); } catch(e){}
    d = { leads: [], settings: {}, seeded: false };
  }
  d.settings = mergeSettings(d.settings);
  d.leads = (d.leads || []).map(migrateLead);
  d.dirty = d.dirty || []; d.deletedQ = d.deletedQ || [];
  d.recs = d.recs || []; d.recDirty = d.recDirty || []; d.recDel = d.recDel || []; d.delWhy = d.delWhy || {};
  d.activity = d.activity || []; d.actQ = d.actQ || [];
  d.base = d.base || {}; d.restored = d.restored || []; d.bin = d.bin || [];
  return d;
}
function mergeSettings(s){
  s = s || {};
  const out = Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), s);
  out.tpl = Object.assign({}, DEFAULT_SETTINGS.tpl, s.tpl || {});
  out.seats = Object.assign({}, s.seats || {});
  out.targets = Object.assign({}, s.targets || {});
  out.ptpl = Object.assign({}, s.ptpl || {});
  out.filled = Object.assign({}, s.filled || {});
  out.spend = Array.isArray(s.spend) ? s.spend : [];
  out.reportRecipients = Array.isArray(s.reportRecipients) ? s.reportRecipients
    : list(s.reportEmails).map(email => ({ email, freq: "weekly", sections: ["all"] }));
  out.stageProb = Object.assign({}, s.stageProb || {});
  out.dayPlan = Object.assign({}, JSON.parse(JSON.stringify(DEFAULT_SETTINGS.dayPlan)), s.dayPlan || {});
  out.workPlan = Object.assign({}, DEFAULT_SETTINGS.workPlan, s.workPlan || {});
  if (!Array.isArray(out.visitDays)) out.visitDays = DEFAULT_SETTINGS.visitDays.slice();
  if (out.counsellors && !/[\n|]/.test(out.counsellors) && out.counsellors.includes(",")) out.counsellors = list(out.counsellors).join("\n");
  return out;
}
function migrateLead(l){
  if (!Array.isArray(l.children)) {
    const cls = list(l.classes), names = list(l.student), n = Math.max(cls.length, names.length);
    l.children = [];
    for (let i = 0; i < n; i++) l.children.push({ id: uid(), name: names[i] || "", cls: normCls(cls[i] || "") });
  }
  delete l.classes; delete l.student;
  const defs = { email:"", campaign:"", sibling:"", siblingInfo:"", visitReminded:"", transport:"", lostReason:"", visitTime:"", assessmentDate:"", feePaidDate:"", feeAmount:"",
    assignedTo:"", academicYear:"", notes:"", location:"", name:"", phone:"", phoneRaw:"", nextFollowUp:"", visitDate:"", type:"Admission", stage:"New" };
  for (const [k, v] of Object.entries(defs)) if (l[k] == null) l[k] = v;
  l.children.forEach((k, i) => { if (!k.id) k.id = `${l.id}-${i}`; });        // the same on every device
  if (!l.docs || typeof l.docs !== "object") l.docs = {};
  if (!Array.isArray(l.history)) l.history = [];
  if (!l.updatedAt) l.updatedAt = l.createdAt || new Date().toISOString();
  if (!l.lostReason && l.stage === "Not Reachable") l.lostReason = "No response";
  if (!l.transport && /transport/i.test(l.notes)) l.transport = "Yes";
  return l;
}
function save(){ flushRecLogs(); persist(); if (syncOn()) scheduleFlush(); }
// Browser storage is limited (about 5 million characters). When it is full, everything the shared sheet also has is left out first,
// so changes that have not been sent yet are always kept.
function persist(){
  const put = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch(e){ return false; } };
  let ok = put(db);
  if (!ok) {
    const mine = new Set([...db.dirty, ...db.recDirty]), lean = Object.assign({}, db, { activity: db.activity.slice(-300) });
    if (syncOn()) lean.recs = db.recs.map(r => !mine.has(r.id) && (r.sign || r.data) ? Object.assign({}, r, { sign: "", data: "", updatedAt: "" }) : r);
    ok = put(lean);
    if (!ok && syncOn()) ok = put(Object.assign(lean, { activity: [], leads: db.leads.filter(l => mine.has(l.id)), recs: db.recs.filter(r => mine.has(r.id)) }));
  }
  storageWarning(!ok);
  return ok;
}
function storageWarning(on){
  let b = document.getElementById("nosave"); if (!on) { b?.remove(); return; }
  if (b) return;
  b = document.createElement("div"); b.id = "nosave"; b.setAttribute("role", "alert");
  b.innerHTML = `<b>This device can't save any more.</b> ${syncOn() ? "Keep this page open until the sync shows “Synced”, then free some storage." : "The browser storage is full or blocked. Download a backup before you close this page."} <button class="btn sm" data-act="${syncOn() ? "sync-now" : "backup"}">${syncOn() ? "Sync now" : "Download backup"}</button>`;
  document.body.appendChild(b);
}
function saveLocal(){ try { localStorage.setItem(KEY + ".local", JSON.stringify(local)); } catch(e){} }
function saveUI(){ try { localStorage.setItem(KEY + ".ui", JSON.stringify(ui)); } catch(e){} }

/* ---------- two people change the same record: both changes are kept ----------
   known = each record as the shared sheet last had it; db.base = that version for records changed here and not sent yet. */
const known = new Map(), J = v => JSON.stringify(v);
let setSnap = "";       // the settings as last received or sent
function learn(){ const D = new Set([...db.dirty, ...db.recDirty]); known.clear(); if (db.cacheUser) [...db.leads, ...db.recs].forEach(x => { if (!D.has(x.id)) known.set(x.id, J(x)); }); setSnap = db.settingsDirty && db.settingsWas || J(db.settings); }
const keepBase = id => { if (db.cacheUser && !db.base[id] && known.has(id)) db.base[id] = known.get(id); };
// same object, new content: a form or panel that is open keeps working on the real record
function into(target, src){ for (const k of Object.keys(target)) if (!(k in src)) delete target[k]; return Object.assign(target, src); }
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
function merge3(base, mine, theirs){
  const out = {};
  for (const k of new Set([...Object.keys(theirs || {}), ...Object.keys(mine || {})])) {
    const b = (base || {})[k], m = mine[k], t = theirs[k], put = v => { if (v !== undefined) out[k] = v; };
    if (k === "history" && Array.isArray(m) && Array.isArray(t)) { const O = new Map((Array.isArray(b) ? b : []).map(h => [h.id, h])), M = new Map(m.map(h => [h.id, h])), T = new Map(t.map(h => [h.id, h])); put([...m.filter(h => T.has(h.id) || !O.has(h.id) || J(h) !== J(O.get(h.id))).map(h => T.has(h.id) && O.has(h.id) && J(h) === J(O.get(h.id)) ? T.get(h.id) : h), ...t.filter(h => !M.has(h.id) && (!O.has(h.id) || J(h) !== J(O.get(h.id))))].sort((x, y) => String(x.at || x.date).localeCompare(String(y.at || y.date)))); }
    else if (J(m) === J(b)) put(t);
    else if (J(t) === J(b) || J(m) === J(t)) put(m);
    else if (isObj(m) && isObj(t)) put(merge3(isObj(b) ? b : {}, m, t));
    else if (k === "notes" || k === "footer") put(String(m || "").includes(t || "") ? m : String(t || "").includes(m || "") ? t : `${t}\n${m}`);
    else if (Array.isArray(m) && Array.isArray(t) && k !== "lines" && k !== "items") {      // children, spending, report emails: what either side added stays, what either side removed goes
      const id = x => isObj(x) ? x.id || J(x) : J(x), B = new Map((b || []).map(x => [id(x), x])), M = new Map(m.map(x => [id(x), x])), T = new Map(t.map(x => [id(x), x]));
      put([...m.filter(x => T.has(id(x)) || !B.has(id(x)) || J(x) !== J(B.get(id(x)))).map(x => T.has(id(x)) && J(x) === J(B.get(id(x))) ? T.get(id(x)) : x), ...t.filter(x => !M.has(id(x)) && (!B.has(id(x)) || J(x) !== J(B.get(id(x)))))]);
    }
    else put(m);
  }
  return out;
}
const later = prev => new Date(Math.max(Date.now(), (Date.parse(prev || "") || 0) + 1)).toISOString();     // always newer than the version it is based on, whatever this device's clock says
function touch(l){ keepBase(l.id); l.updatedAt = later(l.updatedAt); if (!db.dirty.includes(l.id)) db.dirty.push(l.id); }
// deleting: offline the copy is kept here, with the shared sheet the script keeps it (Settings → Data → Deleted records)
function dropLead(l){
  if (!syncOn()) toBin("lead", l, plainName(l));
  db.leads = db.leads.filter(x => x !== l); db.dirty = db.dirty.filter(x => x !== l.id); delete db.base[l.id]; sel.delete(l.id);
  if (!db.deletedQ.includes(l.id)) db.deletedQ.push(l.id);
  db.restored = db.restored.filter(x => x !== l.id);
}
function toBin(kind, rec, name){ db.bin.push({ at: new Date().toISOString(), by: meName(), kind, id: rec.id, name, rec }); if (db.bin.length > 500) db.bin.shift(); }
const unsent = () => db.dirty.length + db.deletedQ.length + db.recDirty.length + db.recDel.length + db.actQ.length + (db.settingsDirty && can("settings") ? 1 : 0);

/* ---------- settings: every change is logged with the old and the new value ---------- */
function settingsChanged(){
  if (!db.settingsDirty) { db.settingsWas = setSnap; db.settingsWasAt = db.settingsUpdatedAt || ""; db.settingsLogged = setSnap; }
  db.settingsUpdatedAt = later(db.settingsUpdatedAt); db.settingsDirty = true; syncState.setAt = Date.now(); save();
  clearTimeout(settingsChanged.t); settingsChanged.t = setTimeout(() => { logSettings(); if (!syncOn()) { db.settingsDirty = !!local.syncUrl; setSnap = J(db.settings); } save(); }, 4000);      // once typing pauses
}
const SET_LABEL = { schoolName: "School name", country: "Country code", academicYear: "Admission year", currentYear: "Current school year", currency: "Currency", schoolWhatsApp: "School WhatsApp", hrEmail: "HR email", formUrl: "Form web address", alertEmail: "Alert email", counsellors: "Staff list", sources: "Lead sources", classes: "Classes",
  lostReasons: "Lost reasons", docsList: "Documents checklist", campaigns: "Campaigns", marketingSources: "Marketing sources", jobKeywords: "Job keywords", visitDays: "Visit days", visitSlots: "Visit times", slotCapacity: "Families per slot", filled: "Filled seats typed by hand", seats: "Seats", targets: "Targets", swapDates: "Fix swapped Excel dates", blockPastFollowUp: "Block past follow-up dates",
  ptpl: "Message to parents", expenseCats: "Expense categories", incomeCats: "Income categories", avgFee: "Average fee", stuckDays: "Stuck after days", reportRecipients: "Report emails", spend: "Advertising spend", stageProb: "Chance per stage", tpl: "WhatsApp message", dayPlan: "School week", week: "lessons on weekday", mins: "minutes", breaks: "breaks", leaveTypes: "Types of leave", workPlan: "Staff working hours", grace: "minutes before it counts as late", alt: "other times on some days", times: "typed times", days: "on days", terms: "Terms", gradeScale: "Grades", gradeWords: "Grades in words", passMark: "Pass mark", itemList: "Books, uniforms and other items", voucher: "Vouchers", numMode: "voucher numbers", prefix: "number starts with", start: "continue from number", show: "print", titles: "heading" };
const SET_LISTS = new Set(["sources", "classes", "lostReasons", "docsList", "campaigns", "marketingSources", "jobKeywords", "visitSlots", "expenseCats", "incomeCats", "terms", "gradeWords"]);
function settingsDiff(a, b){
  const out = [], one = (k, x, y, path) => {
    if (J(x) === J(y)) return;
    if (isObj(x) || isObj(y)) { for (const s of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) one(s, (x || {})[s], (y || {})[s], [...path, SET_LABEL[s] || s]); return; }
    const name = path.join(", "), arr = v => k === "visitDays" ? (v || []).map(d => DOW[d]) : Array.isArray(v) ? v.map(e => logText_([e])) : list(v);
    if (Array.isArray(x) || Array.isArray(y) || SET_LISTS.has(k)) { const A = arr(x), B = arr(y), plus = B.filter(v => !A.includes(v)), minus = A.filter(v => !B.includes(v)); out.push(`${name}: ${[plus.length && "added " + plus.join(", "), minus.length && "removed " + minus.join(", ")].filter(Boolean).join("; ") || "order changed"}`); }
    else out.push(typeof (y == null ? x : y) === "boolean" ? `${name}: ${y ? "on" : "off"}` : logStep_(name, logText_(x), logText_(y)));
  };
  for (const k of Object.keys(b)) if (!["roleRules", "roleLimits", "roleNotes"].includes(k)) one(k, a[k], b[k], [SET_LABEL[k] || k]);      // role changes have their own entries
  return out;
}
function logSettings(){
  if (!db.settingsLogged) return;
  let was = {}; try { was = JSON.parse(db.settingsLogged); } catch(e){}
  settingsDiff(was, db.settings).forEach(t => logAct("Settings changed", null, t));
  db.settingsLogged = J(db.settings);
}

/* ---------- users, roles, activity ---------- */
const role = () => (syncOn() && local.session && local.session.user.role) || "Admin";
const can = p => p === "okay" ? seesOkay() : !syncOn() || hasPerm(role(), p);
const meName = () => (syncOn() && local.session ? local.session.user.name : local.me) || "";
// whose work to focus on: counsellors always see their own; others can pick a person ("Showing")
const focusName = () => syncOn() && ownWork(role()) ? meName() : (local.me || "");
// perm = only people with this permission may read the entry (payments, salaries)
function logAct(type, l, details, perm){
  const e = { id: uid(), at: new Date().toISOString(), user: meName(), type, leadId: l ? l.id : "", lead: l ? plainName(l) : "", details: details || "" }; if (perm) e.perm = perm;
  db.activity.push(e);
  const keep = syncOn() ? 1000 : 20000;                      // without a shared sheet this is the only copy of the log
  if (db.activity.length > keep) db.activity.splice(0, db.activity.length - keep);
  if (syncOn()) db.actQ.push(e);
}

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
const pad = n => String(n).padStart(2, "0");
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
function addDays(iso, n){ const [y,m,d] = iso.split("-").map(Number); return isoOf(new Date(y, m-1, d+n)); }
function daysBetween(a, b){ const p = s => { const [y,m,d] = s.split("-").map(Number); return Date.UTC(y, m-1, d); }; return Math.round((p(b) - p(a)) / 86400000); }
function dowOf(iso){ const [y,m,d] = iso.split("-").map(Number); return new Date(y, m-1, d).getDay(); }
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function fmtDate(iso){ if (!iso) return ""; const [y,m,d] = iso.split("-").map(Number); return `${d} ${MON[m-1]} ${y}`; }
function fmtShort(iso){ const [, m, d] = iso.split("-").map(Number); return `${DOW[dowOf(iso)]} ${d} ${MON[m-1]}`; }
function relDue(iso){
  if (!iso) return `<span class="muted">—</span>`;
  const n = daysBetween(todayISO(), iso);
  if (n < 0) return `<span class="due-over">${fmtDate(iso)} · ${-n}d overdue</span>`;
  if (n === 0) return `<span class="due-today">Today</span>`;
  if (n === 1) return `Tomorrow`;
  return fmtDate(iso);
}
function list(s){ return String(s || "").split(",").map(x => x.trim()).filter(Boolean); }
function normCls(c){ c = String(c || "").trim(); const m = c.match(/^(kg|g|grade|pre-?kg|fs)\s*(\d*)$/i); if (!m) return c; const p = m[1].toLowerCase(); if (p === "grade") return "G" + m[2]; if (p.startsWith("pre")) return "Pre-KG"; return p.toUpperCase() + m[2]; }
const classesOf = l => l.children.map(c => c.cls).filter(Boolean).join(", ");
const kidNames = l => l.children.map(c => c.name).filter(Boolean).join(", ");
const isOpen = l => !CLOSED.has(l.stage);
const isActive = l => l.type === "Admission" && isOpen(l);
const displayName = l => l.name ? esc(l.name) : (kidNames(l) ? esc(kidNames(l)) : `<span class="muted">Unnamed</span>`);
const plainName = l => l.name || kidNames(l) || "Unnamed";
// campaigns set up in Settings first, then any other names typed on enquiries
const campaignList = () => [...new Set([...list(db.settings.campaigns), ...db.leads.map(l => l.campaign).filter(Boolean)])];
const sibTag = l => l.sibling === "Yes" ? ` <span class="tag sib" title="${esc(l.siblingInfo || "Has a brother or sister at the school")}">Sibling</span>` : "";
const chip = st => `<span class="chip" style="color:color-mix(in srgb, ${STAGE_COLOR[st]||"#64748b"} 62%, var(--text));background:color-mix(in srgb, ${STAGE_COLOR[st]||"#64748b"} 14%, transparent)">${esc(st)}</span>`;
function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2800); }
function staff(){
  if (syncOn() && Array.isArray(db.users) && db.users.length)
    return db.users.filter(u => u.active && takesLeads(u.role)).map(u => ({ name: u.name, phone: normPhone(u.phone), email: u.email || "" }));
  return String(db.settings.counsellors || "").split(/\n/).map(s => s.trim()).filter(Boolean).map(line => {
    const [name, phone, email] = line.split("|").map(x => (x || "").trim());
    return { name, phone: normPhone(phone), email: email || "" };
  }).filter(s => s.name);
}
const staffNames = () => staff().map(s => s.name);
const slotList = () => list(db.settings.visitSlots);
const docList = () => list(db.settings.docsList);
function isJobText(s){
  s = String(s || ""); if (!s) return false;
  return list(db.settings.jobKeywords).some(k => new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i").test(s));
}
function guessLostReason(s){
  s = String(s || "");
  if (/curriculum|british|cbse|icse|\bib\b|american|kerala syllabus/i.test(s)) return "Curriculum preference";
  if (/another school|other school|prefer a school|joined/i.test(s)) return "Chose another school";
  if (/\bfee|expensive|costly|afford/i.test(s)) return "Fees too high";
  if (/distance|too far|location/i.test(s)) return "Distance / transport";
  return "";
}
function owns(l, name){ if (!name) return true; if (l.assignedTo === name) return true; return !l.assignedTo && staffNames()[0] === name; }

function normPhone(raw, cc){
  let d = String(raw || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  cc = cc || db.settings.country || "971";
  if (cc === "971") {
    if (d.length === 9 && d[0] === "5") return "971" + d;
    if (d.length === 10 && d.startsWith("05")) return "971" + d.slice(1);
    if (d.length === 10 && /^[6-9]/.test(d)) return "91" + d;
  } else if (cc === "91") {
    if (d.length === 10) return "91" + d;
    if (d.length === 11 && d[0] === "0") return "91" + d.slice(1);
  } else if (d.length <= 10 && d[0] === "0") return cc + d.slice(1);
  return d;
}
function fmtPhone(d){
  if (!d) return "";
  if (d.startsWith("971") && d.length === 12) return `+971 ${d.slice(3,5)} ${d.slice(5,8)} ${d.slice(8)}`;
  if (d.startsWith("91") && d.length === 12) return `+91 ${d.slice(2,7)} ${d.slice(7)}`;
  return "+" + d;
}

/* ---------- scoring / progress ---------- */
function consecutiveNoAnswer(l){ let n = 0; for (let i = l.history.length - 1; i >= 0; i--) { const h = l.history[i]; if (h.kind !== "followup") continue; if (NO_ANSWER.has(h.outcome)) n++; else break; } return n; }
function maxRank(l){
  let r = RANK[l.stage] ?? 0;
  for (const h of l.history) {
    if (h.stageTo && RANK[h.stageTo] != null) r = Math.max(r, RANK[h.stageTo]);
    if (h.kind === "followup" && h.outcome === "Answered") r = Math.max(r, 1);
  }
  return r;
}
function firstContactDays(l){ const h = l.history.find(h => h.kind === "followup"); return h ? Math.max(0, daysBetween(l.date, h.date)) : null; }
// why a family is Hot / Warm / Cold: [reason, points]
function scoreParts(l){
  const t = todayISO(), P = [["Open enquiry", 10]], add = (why, n) => { if (n) P.push([why, n]); };
  add(`Stage: ${l.stage}`, (RANK[l.stage] ?? 0) * 8);
  const age = daysBetween(l.date, t);
  if (age <= 3) add("New in the last 3 days", 10); else if (age > 30) add("Enquired more than 30 days ago", -10);
  if (l.history.some(h => h.kind === "followup" && h.outcome === "Answered" && daysBetween(h.date, t) <= 7)) add("Spoke to us in the last 7 days", 15);
  const nr = consecutiveNoAnswer(l); add(`${nr} unanswered in a row`, -nr * 8);
  if (l.stage === "Next Year") add("Waiting for next year", -20);
  if (l.children.length > 1) add("More than one child", 5);
  if (l.sibling === "Yes") add("Sibling already at the school", 10);   // these families join far more often
  if (l.visitDate && l.visitDate >= t) add("Visit booked", 10);
  return P;
}
const scoreOf = l => isActive(l) ? scoreParts(l).reduce((n, p) => n + p[1], 0) : null;
const heatOf = l => { const s = scoreOf(l); return s == null ? "" : s >= 45 ? "Hot" : s >= 20 ? "Warm" : "Cold"; };
const heatTag = l => { const h = heatOf(l); return h ? `<span class="heat ${h.toLowerCase()}" title="Lead score ${scoreOf(l)}">${h}</span>` : ""; };
function slotLoad(date, time, exceptId){
  return db.leads.filter(l => l.id !== exceptId && l.visitDate === date && (l.visitTime || "") === (time || "") && !["Lost","Invalid","Closed","Not Reachable"].includes(l.stage)).length;
}

/* ---------- stage changes ---------- */
function changeStage(l, to, opts = {}){
  if (!l || to === l.stage) return;
  if (to === "Lost" && !opts.reason) { lostReasonForm([l.id], r => changeStage(l, to, Object.assign({}, opts, { reason: r }))); return; }
  if (opts.reason) l.lostReason = opts.reason;
  if (to === "Not Reachable" && !l.lostReason) l.lostReason = "No response";
  if (!CLOSED.has(to)) l.lostReason = "";
  logAct("Stage changed", l, `${l.stage} \u2192 ${to}${opts.reason ? " (" + opts.reason + ")" : ""}`);
  l.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "stage", stageFrom: l.stage, stageTo: to, by: meName(),
    note: `Stage: ${l.stage} → ${to}${opts.reason ? ` (${opts.reason})` : ""}` });
  const reopened = CLOSED.has(l.stage) && !CLOSED.has(to);
  l.stage = to;
  // closed → no date; a reopened admission lead gets a date in 2 days; otherwise a deliberate "Not scheduled" is kept
  if (CLOSED.has(to) || l.type !== "Admission") l.nextFollowUp = ""; else if (reopened && !l.nextFollowUp) l.nextFollowUp = addDays(todayISO(), 2);
  if (to === "Fee Paid" && !l.feePaidDate) l.feePaidDate = todayISO();
  touch(l);
  if (!opts.silent) { save(); render(); offerStudent(l); }
}

/* =====================================================================
   SYNC (Google Sheet via Apps Script web app)
   ===================================================================== */
const syncOn = () => !!(local.syncUrl && local.session && local.session.token);
async function api(action, payload = {}){
  const body = Object.assign({ action, session: local.session ? local.session.token : "" }, payload);
  const res = await fetch(local.syncUrl, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error("Server responded " + res.status);
  const j = await res.json();
  if (!j.ok) {
    const err = new Error(j.error || "Request failed"); err.code = j.code;
    if (j.code === "AUTH" && local.session) onAuthLost();
    throw err;
  }
  return j;
}
function setSync(status, msg){ syncState.status = status; syncState.msg = msg || ""; renderSyncBadge(); }
function scheduleFlush(ms = 1200){ clearTimeout(syncState.timer); syncState.timer = setTimeout(flush, ms); }
const nameOfId = id => { const l = db.leads.find(x => x.id === id); if (l) return plainName(l); const r = db.recs.find(x => x.id === id); return r ? r.name || r.who || r.cls || "" : ""; };
const nameList = ids => { const n = [...new Set(ids.map(nameOfId).filter(Boolean))]; return n.slice(0, 3).join(", ") + (n.length > 3 ? ` and ${n.length - 3} more` : ""); };
// someone else saved the same record first: put their change and ours together and send the result
function joinConflict(arr, dirtyKey, theirs){
  const x = arr.find(y => y.id === theirs.id); if (!x) return false;
  let b = {}; try { b = JSON.parse(db.base[x.id] || "{}"); } catch(e){}
  const mineAt = x.updatedAt; into(x, merge3(b, x, theirs)); x.updatedAt = later(mineAt > (theirs.updatedAt || "") ? mineAt : theirs.updatedAt);
  known.set(x.id, J(theirs)); db.base[x.id] = J(theirs);
  if (!db[dirtyKey].includes(x.id)) db[dirtyKey].push(x.id);
  return true;
}
async function flush(force){
  if (!syncOn()) return;
  if (syncState.busy) return scheduleFlush(1500);
  const withSettings = !!db.settingsDirty && can("settings") && (force === true || Date.now() - (syncState.setAt || 0) > 3500);
  if (withSettings) logSettings();
  // big uploads go in portions; what is left follows right after
  const ids = db.dirty.slice(0, 1500), del = db.deletedQ.slice(0, 3000), acts = db.actQ.slice(0, 2000);
  const leads = ids.map(id => db.leads.find(l => l.id === id)).filter(Boolean);
  const sent = new Map(leads.map(l => [l.id, J(l)]));
  // school records are only sent to a script that knows them; an older one would drop them silently
  const recIds = db.schoolReady ? db.recDirty.slice(0, 1500) : [], recs = recIds.map(id => db.recs.find(r => r.id === id)).filter(Boolean), recDel = db.schoolReady ? db.recDel.slice() : [];
  recs.forEach(r => sent.set(r.id, J(r)));
  if (!recIds.length && !recDel.length && !ids.length && !del.length && !withSettings && !acts.length) { if (db.settingsDirty && can("settings")) scheduleFlush(2000); return; }
  const base = {}; for (const id of sent.keys()) if (db.base[id]) try { base[id] = JSON.parse(db.base[id]).updatedAt; } catch(e){}
  const setAt = db.settingsUpdatedAt || "", setJ = withSettings ? J(db.settings) : "", restored = db.restored.filter(id => sent.has(id));
  const who = local.session.token;
  syncState.busy = true; setSync("busy");
  let again = false;
  try {
    const r = await api("save", { leads, deleted: del, recs, recsDeleted: recDel, recsDeletedWhy: Object.fromEntries(recDel.filter(id => db.delWhy[id]).map(id => [id, db.delWhy[id]])), activity: acts, base, restored, settings: withSettings ? db.settings : null, settingsUpdatedAt: setAt, settingsBase: db.settingsWas ? db.settingsWasAt || "" : "" });
    if (!local.session || local.session.token !== who) return;               // someone else signed in while this was on its way
    db.serverLogs = !!r.logs;
    const at = j => j === undefined ? undefined : JSON.parse(j).updatedAt, bad = new Set([...(r.denied || []), ...(r.stale || []), ...(r.gone || []), ...(r.recsDenied || []), ...(r.recsStale || []), ...(r.recsGone || [])]);
    const lostNames = nameList([...(r.gone || []), ...(r.recsGone || [])]);
    const settle = (arr, dirtyKey, tried) => {
      db[dirtyKey] = db[dirtyKey].filter(id => {
        if (!tried.includes(id)) return true;
        const x = arr.find(y => y.id === id), open = !!x && !bad.has(id) && x.updatedAt !== at(sent.get(id));      // changed again while it was being sent
        if (!bad.has(id) && sent.has(id)) known.set(id, sent.get(id));
        if (open) db.base[id] = sent.get(id); else delete db.base[id];
        return open;
      });
    };
    const oldBase = Object.assign({}, db.base);
    settle(db.leads, "dirty", ids); settle(db.recs, "recDirty", recIds);
    db.deletedQ = db.deletedQ.filter(id => !del.includes(id)); db.recDel = db.recDel.filter(id => !recDel.includes(id)); recDel.forEach(id => { delete db.delWhy[id]; });
    db.restored = db.restored.filter(id => !restored.includes(id));
    const both = [...(r.conflicts || []).map(l => { const t = migrateLead(l); db.base[t.id] = oldBase[t.id]; return joinConflict(db.leads, "dirty", t) && t.id; }), ...(r.recConflicts || []).map(t => { db.base[t.id] = oldBase[t.id]; return joinConflict(db.recs, "recDirty", t) && t.id; })].filter(Boolean);
    if (both.length) { again = true; toast(`${nameList(both)}: also changed by someone else. Both changes were kept.`); }
    // refused, deleted by someone else, or an older script: the sheet's version comes back with the next download
    const back = new Set([...(r.recsDenied || []), ...(r.recsStale || []), ...(r.recsGone || [])]);
    const refused = [...(r.recsDenied || [])].map(id => { const x = recs.find(y => y.id === id); return `${x ? x.kind === "txn" ? `${TXN_LABEL[x.type]} ${plainC(cents(x.amount))} ${x.who || ""}`.trim() : x.name || x.who || x.cls || "Record" : "Delete a record"}: ${(r.why || {})[id] || "not allowed for your role"}`; });
    db.recs = db.recs.filter(x => !back.has(x.id)); db.leads = db.leads.filter(x => !(r.gone || []).includes(x.id));
    for (const [id, no] of Object.entries(r.receipts || {})) { const x = db.recs.find(y => y.id === id); if (x) { x.receiptNo = no; known.set(id, J(x)); } }
    const gone = new Set(acts.map(a => a.id)); db.actQ = db.actQ.filter(a => !gone.has(a.id));
    if (withSettings && r.settingsConflict) {
      const theirs = mergeSettings(r.settingsConflict.value), had = db.settingsWas;
      db.settings = had ? merge3(JSON.parse(had), db.settings, theirs) : theirs;
      setSnap = J(theirs); db.settingsWas = setSnap; db.settingsWasAt = r.settingsConflict.updatedAt; db.settingsLogged = J(db.settings);
      if (had) { db.settingsUpdatedAt = later(r.settingsConflict.updatedAt); again = true; } else { db.settingsUpdatedAt = r.settingsConflict.updatedAt; db.settingsDirty = false; }
    } else if (withSettings) {
      setSnap = setJ;
      if ((db.settingsUpdatedAt || "") === setAt) { db.settingsDirty = false; db.settingsWas = ""; } else { db.settingsWas = setJ; db.settingsWasAt = setAt; }
    }
    if (!can("settings")) { db.settingsDirty = false; db.settingsWas = ""; }
    persist();
    local.lastSync = new Date().toISOString(); saveLocal();
    setSync("ok");
    { const c = dlg.open && dlg.querySelector("[data-txn]"); if (c && own(r.receipts, c.dataset.txn)) txnCard(c.dataset.txn); }      // the open payment now has its number, so it can be printed
    if (refused.length) alert(`Not saved, because the shared sheet refused it:\n\n${refused.slice(0, 8).join("\n")}${refused.length > 8 ? `\n… and ${refused.length - 8} more` : ""}\n\nWhat you entered is written in the Activity log, so the Admin can enter it again if needed.`);
    for (const [id, [no, why]] of Object.entries(r.renumbered || {})) alert(`The payment is saved, but the number ${no} ${why}. It now has the number ${(r.receipts || {})[id]}.`);
    if ((r.denied || []).length) alert(`${r.denied.length} change${r.denied.length === 1 ? " was" : "s were"} not allowed for your role and ${r.denied.length === 1 ? "was" : "were"} undone${nameList(r.denied) ? `: ${nameList(r.denied)}` : ""}. The Activity log shows what was entered.`);
    if (lostNames) toast(`${lostNames}: deleted by someone else. Your version is kept under Settings → Data → Deleted records.`);
    if ((r.stale || []).length || (r.recsStale || []).length) toast("Someone else changed the same record first – please check and redo your change");
    if (bad.size) { syncState.since = ""; pull.n = 0; syncState.busy = false; await pull(true); }
    else if (both.length || recs.length) safeRender();                       // shows new receipt numbers
    if (db.dirty.length || db.recDirty.length && db.schoolReady || db.deletedQ.length || db.actQ.length) again = true;
  } catch(e){ if (e.code !== "AUTH") { setSync("error", e.message); scheduleFlush(30000); } return; }
  finally { syncState.busy = false; }
  if (again) scheduleFlush(400); else if (db.settingsDirty && can("settings")) scheduleFlush(2000);
}
// waits until everything is sent (signing out, a new role); false when that is not possible now
async function sendAll(){
  for (let i = 0; i < 40 && unsent(); i++) { if (syncState.busy) await new Promise(r => setTimeout(r, 400)); else { await flush(true); if (syncState.status === "error") return false; } }
  return !unsent();
}
async function pull(quiet){
  if (!syncOn() || syncState.busy) return;
  const who = local.session.token;
  syncState.busy = true; setSync("busy");
  try {
    // only what changed since the last pull; a full download when the app opens and every 20th pull (~15 min)
    pull.n = (pull.n || 0) + 1;
    const since = pull.n % 20 === 1 ? "" : (syncState.since || "");
    const r = await api("list", since ? { since } : {});
    if (!local.session || local.session.token !== who) return;
    // a sheet that suddenly has nothing is a fault (cleared or restored by hand), not a reason to empty this device
    if (!since && !(r.leads || []).length && !(r.recs || []).length && db.leads.length + db.recs.length > 20 && r.me && local.session.user.role === r.me.role && !confirm(`The shared Google Sheet came back empty, but this device still has ${db.leads.length} enquiries and ${db.recs.length} school records.\n\nCancel = keep them on this device and ask the Admin to check the Google Sheet (File → Version history can bring it back).\nOK = the sheet is right, remove them here too.`)) throw new Error("The shared sheet is empty. Nothing was removed from this device.");
    if (r.serverTime) syncState.since = r.serverTime;
    db.serverLogs = !!r.logs;
    const dirty = new Set(db.dirty), back = new Set(db.restored), map = new Map(db.leads.map(l => [l.id, l]));
    for (const id of r.hidden || []) if (!dirty.has(id)) map.delete(id);
    const remoteIds = new Set(), dead = new Set(db.deletedQ);
    let added = 0;
    for (const raw of r.leads || []) {
      if (dead.has(raw.id)) continue;                                        // deleted here, not sent yet
      const rl = migrateLead(raw), loc = map.get(rl.id);
      remoteIds.add(rl.id);
      if (dirty.has(rl.id) && loc) continue;                                 // our change is sent first; the script compares the two
      known.set(rl.id, J(rl));
      if (!loc) { map.set(rl.id, rl); added++; }
      else if (rl.updatedAt !== loc.updatedAt) into(loc, rl);
    }
    for (const id of r.deleted || []) if (!dirty.has(id) && !back.has(id)) map.delete(id);
    // leads this user can no longer see (e.g. reassigned to another counsellor) are removed from this device
    if (r.scoped) for (const id of [...map.keys()]) if (!remoteIds.has(id) && !dirty.has(id)) map.delete(id);
    db.leads = [...map.values()];
    if (db.scope != null && r.scope != null && db.scope !== r.scope) pull.n = 0;      // a teacher got other classes: next time download everything
    db.scope = r.scope; db.daily = !!r.daily;
    db.schoolReady = !!r.school; db.seatInfo = r.seatInfo || null;
    if (r.school) {
      const mine = new Set(db.recDirty), goneQ = new Set(db.recDel), M = new Map(db.recs.map(x => [x.id, x])), got = new Set();
      for (const x of r.recs || []) { got.add(x.id); if (mine.has(x.id) && M.has(x.id)) continue; known.set(x.id, J(x)); const loc = M.get(x.id); if (loc) into(loc, x); else M.set(x.id, x); }
      for (const id of r.recsDeleted || []) if (!mine.has(id)) M.delete(id);
      db.recs = [...M.values()].filter(x => !goneQ.has(x.id) && (since || got.has(x.id) || mine.has(x.id)));
    }
    if (Array.isArray(r.users)) db.users = r.users;
    if (r.me && local.session) { if (r.me.role !== local.session.user.role) pull.n = 0; local.session.user = r.me; saveLocal(); }
    if (r.settings && !db.settingsDirty && (r.settingsUpdatedAt || "") !== (db.settingsUpdatedAt || "")) {
      if (J(r.settings.roleRules) !== J(db.settings.roleRules)) pull.n = 0;   // role rules changed: next time download everything
      db.settings = mergeSettings(r.settings); db.settingsUpdatedAt = r.settingsUpdatedAt; setSnap = J(db.settings);
    }
    persist();
    local.lastSync = new Date().toISOString(); saveLocal();
    setSync("ok");
    if (added && !quiet && pull.done) { toast(`${added} new enquir${added === 1 ? "y" : "ies"} received`); notify(`${added} new admission enquir${added === 1 ? "y" : "ies"}`, "Open the tracker to follow up."); }
    pull.done = true; okayNews();
    safeRender();
  } catch(e){ if (e.code !== "AUTH") { setSync("error", e.message); } return; }
  finally { syncState.busy = false; }
  if (unsent()) flush();
}
function safeRender(){
  const a = document.activeElement;
  const typing = a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest("main,#drawer");
  if ($("#dlg").open || typing) { renderBadges(); return; }
  render();
}
function syncLabel(){
  if (!local.syncUrl) return `<span class="dot off"></span>This device only`;
  if (!syncOn()) return `<span class="dot err"></span>Signed out`;
  const t = local.lastSync ? new Date(local.lastSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const pend = unsent();
  if (syncState.status === "busy") return `<span class="dot busy"></span>Syncing…`;
  if (syncState.status === "error") return `<span class="dot err"></span>${navigator.onLine === false ? "Offline" : "Not synced"} · ${pend} unsent`;
  return `<span class="dot ok"></span>Synced ${t}${pend ? ` · ${pend} pending` : ""}`;
}
function renderSyncBadge(){
  for (const id of ["#sync", "#sync2"]) { const el = $(id); if (el) { el.innerHTML = syncLabel(); el.title = syncState.msg || ""; } }
}

/* ---------- sign-in ---------- */
function startSession(r, username){
  // a different person signing in on this device must not see the previous person's cached data
  const sameUser = db.cacheUser === r.user.username;
  const empty = () => { db.leads = []; db.dirty = []; db.deletedQ = []; db.recs = []; db.recDirty = []; db.recDel = []; db.delWhy = {}; db.seatInfo = null; db.base = {}; db.restored = []; };
  if (!sameUser && db.cacheUser) {
    // the previous person's changes that were never sent wait here until they sign in again
    if (db.dirty.length + db.deletedQ.length + db.recDirty.length + db.recDel.length + db.actQ.length || db.settingsDirty) {
      const D = new Set([...db.dirty, ...db.recDirty]);
      try { localStorage.setItem(`${KEY}.unsent.${db.cacheUser}`, J({ leads: db.leads.filter(l => D.has(l.id)), recs: db.recs.filter(x => D.has(x.id)), dirty: db.dirty, deletedQ: db.deletedQ, recDirty: db.recDirty, recDel: db.recDel, delWhy: db.delWhy, base: db.base, restored: db.restored, actQ: db.actQ,
        set: db.settingsDirty ? { settings: db.settings, settingsUpdatedAt: db.settingsUpdatedAt, settingsWas: db.settingsWas, settingsWasAt: db.settingsWasAt, settingsLogged: db.settingsLogged } : null })); }
      catch(e){ if (!confirm(`The person who used this device before (${db.cacheUser}) has changes that were never sent, and there is no room to keep them. Continue and lose them?`)) { api("logout").catch(() => {}); throw new Error(`Ask ${db.cacheUser} to sign in once so their changes are sent.`); } }
    }
    if (db.settingsDirty && db.settingsWas) db.settings = mergeSettings(JSON.parse(db.settingsWas));
    empty(); db.activity = []; db.actQ = []; db.settingsDirty = false; db.settingsWas = "";
  } else if (!db.cacheUser && (db.leads.length || db.recs.length)) {
    if (ownWork(r.user.role) || !confirm(`Signed in. This device has ${db.leads.length} enquiries${db.recs.length ? ` and ${db.recs.length} school records (students, staff, money)` : ""} that were saved before the shared database was connected.\n\nUpload them to the shared Google Sheet now?\n\nOK = upload · Cancel = take them off this device (a backup file is downloaded first)`)) { backupFile("before-sign-in"); empty(); }
    else { db.leads.forEach(l => { if (!db.dirty.includes(l.id)) db.dirty.push(l.id); }); db.recDirty = db.recs.map(x => x.id); db.settingsDirty = r.user.role === "Admin"; db.settingsWas = ""; }
  } else if (!db.cacheUser) empty();
  const k = `${KEY}.unsent.${r.user.username}`; let back = false;
  try {      // work this person left unsent on this device
    const p = JSON.parse(localStorage.getItem(k) || "null");
    if (p) { for (const [a, q] of [["leads", "dirty"], ["recs", "recDirty"]]) { const have = new Set(db[a].map(x => x.id)); db[a].push(...p[a].filter(x => !have.has(x.id))); db[q] = [...new Set([...db[q], ...p[q]])]; }
      for (const q of ["deletedQ", "recDel", "restored", "actQ"]) db[q].push(...(p[q] || [])); db.base = Object.assign({}, p.base, db.base); db.delWhy = Object.assign({}, p.delWhy, db.delWhy);
      if (p.set && !db.settingsDirty) Object.assign(db, p.set, { settingsDirty: true }); back = true; }
  } catch(e){}
  db.cacheUser = r.user.username;
  syncState.since = ""; pull.n = 0;   // a new sign-in always starts with a full download
  local.session = { token: r.session, user: r.user };
  learn();
  saveLocal(); save();
  if (back && persist()) localStorage.removeItem(k);      // only once it is safely stored with the rest
  hideLogin();
  setSync("busy");
  pull(true).then(flush);
  render();
  toast(`Welcome, ${r.user.name}`);
  if (typeof handleShare === "function") setTimeout(handleShare, 400);
}
function onAuthLost(){
  local.session = null; saveLocal();
  showLogin("login", "Your session has ended. Please sign in again.");
}
async function logout(){
  if (Object.values(noteDraft).some(x => x.trim()) && !confirm("You typed a quick note that is not saved yet. Sign out without it?")) return;
  noteDraft = {};
  if (dlgDirty && !leaveDialog()) return;
  if (Object.keys(ui.attD || {}).length + Object.keys(ui.exD || {}).length && !confirm("There is attendance or there are marks typed but not saved yet. Sign out and lose this?")) return;
  ui.attD = {}; ui.exD = {}; saveUI();
  if (!await sendAll() && unsent()) {
    if (!confirm(`${unsent()} change${unsent() === 1 ? " has" : "s have"} not reached the shared sheet yet (no internet?).\n\nOK = sign out and take them off this device (a backup file with them is downloaded first)\nCancel = stay signed in, so they are sent when the internet is back`)) return;
    backupFile("unsent");
  }
  try { await api("logout"); } catch(e){}
  local.session = null; local.me = ""; saveLocal();
  db.leads = []; db.dirty = []; db.deletedQ = []; db.activity = []; db.actQ = []; db.users = []; db.recs = []; db.recDirty = []; db.recDel = []; db.delWhy = {}; db.seatInfo = null; db.schoolReady = undefined; db.base = {}; db.restored = []; db.settingsDirty = false; db.settingsWas = ""; known.clear();
  save(); closeDrawer(); closeDialog();
  showLogin("login", "You have signed out. Enquiry data has been removed from this device.");
}
async function connectServer(url){
  url = String(url || "").trim();
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { alert("That doesn't look like a Google Apps Script web app address. It should start with https://script.google.com/"); return; }
  const prev = local.syncUrl; local.syncUrl = url;
  try {
    const r = await api("status");
    saveLocal();
    showLogin(r.needsSetup ? "setup" : "login", r.needsSetup ? "Connected. Create the first administrator account." : "Connected. Sign in with your user name and password.");
  } catch(e){ local.syncUrl = prev; saveLocal(); alert("Could not connect: " + e.message + "\n\nCheck the web app address (see SETUP.md)."); }
}
function showLogin(mode, msg){
  document.body.classList.add("locked");
  const box = $("#login");
  const school = esc(db.settings.schoolName);
  const field = (name, label, type = "text", extra = "") => `<label>${label}<input name="${name}" type="${type}" ${extra} required></label>`;
  box.innerHTML = `<form class="loginbox" id="loginform" autocomplete="on">
    <img src="icon.svg" width="56" height="56" alt="">
    <h1>${school}</h1><p class="hint" style="margin-top:0">Admission Enquiry Tracker</p>
    ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
    ${mode === "setup" ? `
      ${field("setupKey", "Setup key (from the Apps Script log)")}
      ${field("name", "Your full name", "text", 'autocomplete="name"')}
      ${field("username", "Choose a user name", "text", 'autocomplete="username" autocapitalize="none"')}
      ${field("password", "Choose a password (8+ characters)", "password", 'autocomplete="new-password" minlength="8"')}
      <button class="btn primary big" type="submit">Create administrator</button>`
    : `
      ${field("username", "User name", "text", 'autocomplete="username" autocapitalize="none" autofocus')}
      ${field("password", "Password", "password", 'autocomplete="current-password"')}
      <button class="btn primary big" type="submit">Sign in</button>`}
    <div class="err" id="loginerr" role="alert"></div>
    <p class="hint" style="margin-bottom:0">Forgot your password? Ask your administrator to reset it.<br>
    <a href="manual.html" target="_blank" rel="noopener">User manual &amp; workflow</a><br>
    <a href="#" data-act="login-local">Use without the shared database (this device only)</a></p>
  </form>`;
  const f = $("#loginform");
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f).entries());
    const btn = f.querySelector("button[type=submit]"); btn.disabled = true; $("#loginerr").textContent = "";
    try {
      const r = mode === "setup"
        ? await api("bootstrap", { setupKey: fd.setupKey.trim(), name: fd.name.trim(), username: fd.username.trim().toLowerCase(), password: fd.password })
        : await api("login", { username: fd.username.trim().toLowerCase(), password: fd.password });
      startSession(r, fd.username);
    } catch(err){ $("#loginerr").textContent = err.message; btn.disabled = false; }
  });
}
function hideLogin(){ document.body.classList.remove("locked"); $("#login").innerHTML = ""; }

/* =====================================================================
   EXCEL IMPORT / EXPORT
   ===================================================================== */
function parseDateCell(v, swap){
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date && !isNaN(v)) return isoOf(v);
  const s = String(v).trim();
  if (typeof v === "number" || /^\d{5}(\.\d+)?$/.test(s)) {
    const dt = new Date(Math.round((Number(s) - 25569) * 86400000));
    let y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    if (swap && d <= 12) { const t = m; m = d; d = t; }
    return `${y}-${pad(m)}-${pad(d)}`;
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; const d = +m[1], mo = +m[2]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${pad(mo)}-${pad(d)}`; }
  return "";
}
const HEADERS = {
  date:["date","enquiry date"], name:["name","parent name","parent","contact name"], student:["student","student name","student name(s)","child","child name","children"],
  location:["location","area","place"], phone:["contact number","phone","mobile","contact","phone number","mobile number","whatsapp"],
  email:["email","e-mail"], job:["job enquiry"], type:["enquiry type","type"], classes:["class","grade","classes"], invalid:["invalid"], source:["source"],
  campaign:["campaign"], transport:["transport","transport needed"], open:["open"], end:["end"], response:["response"], remarks:["remarks","notes","note"],
  followup:["followup","follow up","follow-up","next follow-up","next followup"], stage:["stage","status"], visit:["visit date"], visitTime:["visit time"],
  assigned:["assigned to","counsellor","counselor"], year:["academic year"], lost:["lost reason"]
};
function mapHeader(hdr){
  const idx = {};
  hdr.forEach((h, i) => {
    const k = String(h == null ? "" : h).trim().toLowerCase();
    if (!k) return;
    for (const [field, names] of Object.entries(HEADERS)) {
      if (names.includes(k)) {
        if (field === "response" && idx.response != null) { if (idx.remarks == null) idx.remarks = i; }
        else if (idx[field] == null) idx[field] = i;
        break;
      }
    }
  });
  if (idx.followup != null && !String(hdr[idx.followup + 1] == null ? "" : hdr[idx.followup + 1]).trim()) idx.followupNote = idx.followup + 1;
  return idx;
}
function importRows(hdr, rows, swap){
  const idx = mapHeader(hdr);
  // the day/month fix is only for the original enquiry sheet (OPEN / END / JOB ENQUIRY columns), never for our own exports
  swap = !!swap && (idx.open != null || idx.end != null || idx.job != null);
  if (idx.phone == null && idx.name == null) throw new Error("Could not find a NAME or CONTACT NUMBER column.");
  const S = v => v == null ? "" : String(v).trim();
  const nill = v => /^(nil+|na|n\/a|-+|none)$/i.test(S(v)) ? "" : S(v);
  const tick = v => /^(p|yes|y|true|✓|✔|1|x)$/i.test(S(v));
  const existing = new Set(db.leads.map(l => l.phone).filter(Boolean));
  const thisFile = new Map();
  let added = 0, dupes = 0, skipped = 0, merged = 0;
  for (const row of rows) {
    const get = k => idx[k] != null ? row[idx[k]] : "";
    const name = nill(get("name")), phoneRaw = S(get("phone"));
    if (!name && !phoneRaw) { skipped++; continue; }
    const phone = normPhone(phoneRaw);
    if (phone && existing.has(phone) && !thisFile.has(phone)) { dupes++; continue; }
    const date = parseDateCell(get("date"), swap) || todayISO();
    const typeCol = S(get("type")), jobCol = nill(get("job"));
    const type = typeCol ? (/job/i.test(typeCol) ? "Job" : /other/i.test(typeCol) ? "Other" : "Admission") : (/job/i.test(jobCol) ? "Job" : "Admission");
    const invalid = tick(get("invalid"));
    const openT = tick(get("open")), endT = tick(get("end"));
    const response = nill(get("response"));
    let notes = nill(get("remarks"));
    let source = S(get("source"));
    if (/social/i.test(source)) source = "Social Media";
    else if (/ref+er+/i.test(source)) { const who = source.replace(/.*by\s*/i, "").trim(); source = "Referral"; if (who) notes = [`Referred by ${who}`, notes].filter(Boolean).join("; "); }
    else if (/^other$/i.test(source)) source = "Other";
    const fuDate = parseDateCell(get("followup"), swap), fuNote = nill(get("followupNote"));
    let visitDate = parseDateCell(get("visit"), swap);
    const vm = response.match(/visit\s*(\d{1,2})\b/i);
    if (!visitDate && vm) { const [y, mo] = date.split("-").map(Number); let v = `${y}-${pad(mo)}-${pad(+vm[1])}`; if (v < date) v = isoOf(new Date(y, mo, +vm[1])); visitDate = v; }

    let stage = "", lostReason = nill(get("lost"));
    const stageCol = S(get("stage"));
    if (stageCol) stage = STAGE_NAMES.find(s => s.toLowerCase() === stageCol.toLowerCase()) || "";
    if (!stage) {
      if (invalid) stage = "Invalid";
      else if (type !== "Admission") stage = "Closed";
      else if (endT && !openT) { const g = guessLostReason(notes); if (g) { stage = "Lost"; lostReason = lostReason || g; } else stage = "Not Reachable"; }
      else if (/visit/i.test(response)) stage = "Visit Scheduled";
      else if (/next\s*year/i.test(response)) stage = "Next Year";
      else if (/^nr$/i.test(response)) stage = "No Response";
      else if (response) stage = "Interested";
      else stage = "New";
    }
    let transport = S(get("transport"));
    transport = /^y/i.test(transport) ? "Yes" : /^n/i.test(transport) ? "No" : "";
    if (/transport/i.test(response + " " + notes) && !/no transport/i.test(response + " " + notes)) transport = transport || "Yes";
    if (/transport/i.test(response) && !/transport/i.test(notes)) notes = [notes, "Needs transportation"].filter(Boolean).join("; ");

    const history = [{ id: uid(), at: new Date().toISOString(), date, kind: "note", note: "Imported from Excel" + (response ? ` — response: ${response}` : "") }];
    if (fuNote) history.push({ id: uid(), at: new Date().toISOString(), date: fuDate || date, kind: "followup", channel: "Call", outcome: "Answered", note: fuNote });

    let next = "";
    if (!CLOSED.has(stage)) {
      if (fuDate && !fuNote) next = fuDate;
      else if (fuNote) next = addDays(fuDate || date, 3);
      else if (visitDate) next = visitDate;
      else if (stage === "Next Year") next = addDays(date, 14);
      else next = addDays(date, 1);
    }
    const cls = list(nill(get("classes"))).map(normCls), kids = list(nill(get("student")));
    const children = [];
    for (let i = 0; i < Math.max(cls.length, kids.length); i++) children.push({ id: uid(), name: kids[i] || "", cls: cls[i] || "" });
    const lead = migrateLead({
      id: uid(), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      date, name, location: nill(get("location")), phone, phoneRaw, email: nill(get("email")),
      type, children, academicYear: nill(get("year")), source, campaign: nill(get("campaign")), transport,
      stage, lostReason, nextFollowUp: next, visitDate: visitDate || "", visitTime: nill(get("visitTime")),
      assignedTo: nill(get("assigned")), notes, history
    });
    const prev = phone && thisFile.get(phone);
    if (prev) {
      ["name", "location", "email", "campaign", "source", "transport", "academicYear", "assignedTo", "visitDate", "visitTime", "lostReason"].forEach(k => { if (!lead[k]) lead[k] = prev[k]; });
      if (!isOpen(lead)) lead.visitDate = lead.visitDate || ""; else lead.lostReason = "";
      lead.children = [...prev.children, ...lead.children.filter(k => !prev.children.some(c => normName(c.name) === normName(k.name) && c.cls === k.cls))];
      lead.notes = [prev.notes, lead.notes].filter(Boolean).join("; ");
      lead.history = [...prev.history, { id: uid(), at: new Date().toISOString(), date, kind: "note", note: `Repeat enquiry (earlier enquiry on ${fmtDate(prev.date)} was ${prev.stage})` }, ...history];
      db.leads = db.leads.filter(x => x !== prev);
      db.dirty = db.dirty.filter(id => id !== prev.id);
      merged++;
    } else added++;
    db.leads.push(lead); touch(lead);
    if (phone) { existing.add(phone); thisFile.set(phone, lead); }
  }
  return { added, dupes, skipped, merged };
}
function readWorkbook(file){
  if (typeof XLSX === "undefined") { toast("Excel reader needs an internet connection"); return; }
  const r = new FileReader();
  r.onload = () => {
    try {
      const wb = XLSX.read(new Uint8Array(r.result), { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
      const hi = aoa.findIndex(row => row.some(c => /contact|phone|mobile/i.test(String(c))));
      if (hi < 0) throw new Error("No header row with a phone / contact number column was found.");
      const res = importRows(aoa[hi], aoa.slice(hi + 1), db.settings.swapDates);
      logAct("Imported from Excel", null, `${file.name}: ${res.added} added, ${res.merged} merged, ${res.dupes} already in system`);
      save(); render();
      toast(`Imported ${res.added} · merged ${res.merged} repeats · skipped ${res.dupes} already in system${res.skipped ? ` · ${res.skipped} rows without name and phone` : ""}`);
      if (wb.SheetNames.length > 1) alert(`Only the first sheet of this file (“${wb.SheetNames[0]}”) was imported. It has ${wb.SheetNames.length - 1} more: ${wb.SheetNames.slice(1, 6).join(", ")}.`);
    } catch(e){ alert("Import failed: " + e.message); }
  };
  r.readAsArrayBuffer(file);
}
function exportRows(leads){
  return (leads || db.leads).slice().sort((a, b) => a.date.localeCompare(b.date)).map((l, i) => ({
    "Sl No": i + 1, "Date": l.date, "Parent Name": l.name, "Student Name": kidNames(l), "Class": classesOf(l), "Phone": fmtPhone(l.phone) || l.phoneRaw,
    "Email": l.email, "Location": l.location, "Transport": l.transport, "Enquiry Type": l.type, "Academic Year": l.academicYear,
    "Source": l.source, "Campaign": l.campaign, "Sibling at school": l.sibling, "Sibling details": l.siblingInfo, "Stage": l.stage, "Lead Score": heatOf(l), "Lost Reason": l.lostReason,
    "Next Follow-up": l.nextFollowUp, "Visit Date": l.visitDate, "Visit Time": l.visitTime, "Assessment Date": l.assessmentDate,
    "Documents": `${docList().filter(d => l.docs[d]).length}/${docList().length}`, "Fee Paid Date": l.feePaidDate, ...(can("leadFee") ? { "Fee Amount": l.feeAmount } : {}),
    "Assigned To": l.assignedTo, "Notes": l.notes, "Follow-ups Done": l.history.filter(h => h.kind === "followup").length,
    "Last Activity": (() => { const h = l.history[l.history.length - 1]; return h ? `${h.date}: ${[h.channel, h.outcome, h.note].filter(Boolean).join(" – ")}` : ""; })()
  }));
}
// everything on this device in one file; it can be brought back in Settings → Data
function backupFile(tag){
  download(`enquiry-backup-${todayISO()}${tag ? "-" + tag : ""}.json`, new Blob([JSON.stringify({ savedAt: new Date().toISOString(), leads: db.leads, settings: db.settings, recs: db.recs, bin: db.bin, activity: syncOn() ? db.actQ : db.activity }, null, 1)], { type: "application/json" }));
  local.lastBackup = todayISO(); saveLocal();
}
function download(name, blob){ const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function exportXLSX(rows = exportRows()){
  if (typeof XLSX === "undefined") { const n = exportCSV(rows); if (n) toast("Excel library unavailable offline – exported CSV instead"); return n; }
  if (!rows.length) { toast("Nothing to export"); return 0; }
  const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Enquiries");
  XLSX.writeFile(wb, `admission-enquiries-${todayISO()}.xlsx`); return rows.length;
}
function exportCSV(rows = exportRows()){
  if (!rows.length) { toast("Nothing to export"); return 0; }
  const cols = Object.keys(rows[0]); const q = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
  download(`admission-enquiries-${todayISO()}.csv`, new Blob(["﻿" + [cols.map(q).join(","), ...rows.map(r => cols.map(c => q(r[c])).join(","))].join("\r\n")], { type: "text/csv" })); return rows.length;
}

/* =====================================================================
   TEXT: templates, daily lists, pasted enquiries
   ===================================================================== */
function fillTpl(tpl, l){
  const s = db.settings, cls = classesOf(l), kids = kidNames(l);
  const pending = docList().filter(d => !l.docs[d]);
  const map = { name: l.name || "Parent", student: kids || "your child", class: cls, for_class: cls ? ` for ${cls}` : "", school: s.schoolName,
    visit: l.visitDate ? fmtDate(l.visitDate) : "the scheduled date", at_time: l.visitTime ? ` at ${l.visitTime}` : "", time: l.visitTime || "",
    year: l.academicYear || s.academicYear, hr_email: s.hrEmail || "our HR email", docs_pending: pending.join(", ") || "none" };
  return String(tpl || "").replace(/\{(\w+)\}/g, (m, k) => k in map ? map[k] : m);
}
function waLink(phone, msg){ return `https://wa.me/${phone || ""}?text=${encodeURIComponent(msg)}`; }

/* ---------- possible duplicates: the same family entered twice (e.g. father's and mother's number) ---------- */
const normName = s => String(s || "").toLowerCase().replace(/[^\p{L} ]/gu, " ").replace(/\s+/g, " ").trim();
function dupReason(a, b){
  if (a.phone && a.phone === b.phone) return "same phone number";
  if (a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase()) return "same email";
  const pa = normName(a.name), pb = normName(b.name);
  const kids = new Set((a.children || []).map(k => normName(k.name)).filter(n => n.length >= 3));
  // same child = same name and (if both are known) same class; a one-word name like "Mohammed" also needs the parent to match
  const kid = (b.children || []).find(k => { const n = normName(k.name); if (!kids.has(n)) return false;
    const j = a.children.find(x => normName(x.name) === n); return !(j.cls && k.cls && j.cls !== k.cls); });
  if (kid && (normName(kid.name).includes(" ") || !pa || !pb || pa.split(" ")[0] === pb.split(" ")[0])) return `same child (${kid.name})`;
  if (pa.includes(" ") && pa === pb && (a.children || []).some(k => k.cls && (b.children || []).some(j => j.cls === k.cls))) return "same parent name and class";
  return "";
}
function possibleDups(l){
  const skip = new Set(l.notDup || []);
  return db.leads.filter(x => x.id !== l.id && !skip.has(x.id) && !(x.notDup || []).includes(l.id))
    .map(x => ({ x, why: dupReason(l, x) })).filter(d => d.why);
}
// keep = the record that stays; other's children, history, notes, documents and missing details move into it, then other is deleted
function mergeLeads(keep, other){
  const now = new Date().toISOString(), t = todayISO();
  other.children.forEach(k => { if (!keep.children.some(c => normName(c.name) === normName(k.name) && (c.cls || "") === (k.cls || ""))) keep.children.push(k); });
  ["name","email","location","source","campaign","transport","academicYear","assignedTo","sibling","siblingInfo","assessmentDate","feePaidDate","feeAmount"].forEach(f => { if (!keep[f] && other[f]) keep[f] = other[f]; });
  if (!keep.visitDate && other.visitDate) { keep.visitDate = other.visitDate; keep.visitTime = other.visitTime; }
  Object.keys(other.docs || {}).forEach(d => { if (other.docs[d]) keep.docs[d] = other.docs[d]; });
  if (other.date && other.date < keep.date) keep.date = other.date;
  const extra = [other.phone && other.phone !== keep.phone ? `Other number: ${fmtPhone(other.phone)}` : "", other.notes].filter(Boolean).join("\n");
  if (extra && !keep.notes.includes(extra)) keep.notes = [keep.notes, extra].filter(Boolean).join("\n");
  keep.history = [...keep.history, ...other.history].sort((a, b) => String(a.at || a.date).localeCompare(String(b.at || b.date)));
  keep.history.push({ id: uid(), at: now, date: t, kind: "note", by: meName(), note: `Merged with duplicate record ${plainName(other)} (${fmtPhone(other.phone) || "no phone"}, enquired ${fmtDate(other.date)})` });
  // the further-along stage wins (a lost duplicate never closes an open family)
  if (other.stage in RANK && RANK[other.stage] > (RANK[keep.stage] ?? -1)) changeStage(keep, other.stage, { silent: true });
  if (isActive(keep) && other.nextFollowUp && (!keep.nextFollowUp || other.nextFollowUp < keep.nextFollowUp) && other.nextFollowUp >= t) keep.nextFollowUp = other.nextFollowUp;
  logAct("Enquiries merged", keep, `${plainName(other)} · ${fmtPhone(other.phone)}`);
  if (can("stuEdit")) recsOf("student").filter(s => s.leadId === other.id).forEach(s => saveRec(Object.assign({}, s, { leadId: keep.id })));
  touch(keep); dropLead(other);
  save();
}
// a family that is already in the list enquires again: fill in what was empty, and write down whatever is different
const REPEAT_FIELDS = { name: "Name", email: "Email", location: "Area", academicYear: "Year", source: "Source", campaign: "Campaign", transport: "Transport", sibling: "Sibling", siblingInfo: "Sibling details", assignedTo: "Assigned to", visitDate: "Visit date", visitTime: "Visit time", type: "About" };
function repeatEnquiry(dup, data, how){
  const cls = (data.children || []).map(k => k.cls).filter(Boolean).join(", "), other = [];
  for (const [f, label] of Object.entries(REPEAT_FIELDS)) {
    const v = data[f]; if (!v) continue;
    if (!dup[f]) dup[f] = v; else if (String(dup[f]).toLowerCase() !== String(v).toLowerCase() && !(f === "type" && v === "Admission")) other.push(`${label}: ${v}`);
  }
  logAct("Repeat enquiry", dup, [cls, how, ...other].filter(Boolean).join(" · "));
  dup.history.push({ id: uid(), at: new Date().toISOString(), date: data.date || todayISO(), kind: "note", by: meName(), note: [`Repeat enquiry${how ? ` (${how})` : ""}${cls ? ` for ${cls}` : ""}${data.notes ? ": " + data.notes : ""}`, ...other].join(" · ") });
  (data.children || []).forEach(k => { if (!dup.children.some(c => c.cls === k.cls && (c.name || "") === (k.name || ""))) dup.children.push(k); });
  if (!isOpen(dup) && dup.stage !== "Admitted") changeStage(dup, "New", { silent: true });
  if (dup.type === "Admission" && dup.stage !== "Admitted") dup.nextFollowUp = todayISO();
  touch(dup);
}
const reminded = l => !!l.visitDate && l.visitReminded === l.visitDate;
function myLists(name){
  const t = todayISO(), tm = addDays(t, 1);
  const mine = db.leads.filter(l => owns(l, name));
  const act = mine.filter(isActive);
  return {
    overdue: act.filter(l => l.nextFollowUp && l.nextFollowUp < t).sort((a, b) => a.nextFollowUp.localeCompare(b.nextFollowUp)),
    today: act.filter(l => l.nextFollowUp === t),
    visitsToday: mine.filter(l => l.stage === "Visit Scheduled" && l.visitDate === t).sort((a, b) => (a.visitTime || "").localeCompare(b.visitTime || "")),
    visitsTomorrow: mine.filter(l => l.stage === "Visit Scheduled" && l.visitDate === tm).sort((a, b) => (a.visitTime || "").localeCompare(b.visitTime || "")),
    hot: act.filter(l => heatOf(l) === "Hot"),
    toSchedule: act.filter(l => !l.nextFollowUp)
  };
}
function dailyText(name){
  const L = myLists(name);
  const line = l => `• ${plainName(l)} – ${fmtPhone(l.phone) || l.phoneRaw}${classesOf(l) ? ` – ${classesOf(l)}` : ""} – ${l.stage}`;
  const vline = l => `• ${l.visitTime || "Any time"} ${plainName(l)}${classesOf(l) ? ` – ${classesOf(l)}` : ""} – ${fmtPhone(l.phone)}`;
  const parts = [`Good morning${name ? " " + name : ""}! Admission follow-ups for ${fmtDate(todayISO())} – ${db.settings.schoolName}`];
  if (L.visitsToday.length) parts.push(`\nVISITS TODAY (${L.visitsToday.length})\n` + L.visitsToday.map(vline).join("\n"));
  if (L.overdue.length) parts.push(`\nOVERDUE (${L.overdue.length})\n` + L.overdue.map(line).join("\n"));
  if (L.today.length) parts.push(`\nDUE TODAY (${L.today.length})\n` + L.today.map(line).join("\n"));
  if (L.visitsTomorrow.length) parts.push(`\nVISITS TOMORROW – send reminders (${L.visitsTomorrow.length})\n` + L.visitsTomorrow.map(vline).join("\n"));
  if (parts.length === 1) parts.push("\nNo follow-ups due today. 🎉");
  return parts.join("\n");
}
// the paste reader and its dialog live in paste.js

/* =====================================================================
   RENDERING
   ===================================================================== */
function renderBadges(){
  document.body.classList.toggle("readonly", !can("edit")); document.body.classList.toggle("noadd", !can("leadAdd"));
  const ts = $("#theme-slot"); if (ts && !ts.firstChild) ts.innerHTML = themeSelect();
  const t = todayISO();
  const due = db.leads.filter(l => isActive(l) && l.nextFollowUp && l.nextFollowUp <= t).length;
  const setB = (id, n) => { const b = $(id); if (!b) return; b.textContent = n || ""; b.style.display = n ? "" : "none"; };
  setB("#b-due", due); setB("#b-due2", due);
  document.querySelectorAll("[data-perm]").forEach(b => { b.style.display = can(b.dataset.perm) ? "" : "none"; });
  const who = $("#who");
  if (who) who.innerHTML = syncOn() ? `<b>${esc(meName())}</b> · ${esc(role())}<br><a href="#" data-act="logout">Sign out</a>` : "";
  const meWrap = $("#me-wrap"); if (meWrap) meWrap.style.display = syncOn() && (ownWork(role()) || !can("anyLeads")) ? "none" : "";
  setB("#b-ok", okayCount()); setB("#b-mon", monthGaps().reduce((n, g) => n + g.L.length, 0)); setB("#b-stk", can("stockView") ? lateOrders().length : 0);
  setB("#b-all", db.leads.length);
  setB("#b-vis", db.leads.filter(l => l.stage === "Visit Scheduled" && l.visitDate >= t).length);
  setB("#b-job", db.leads.filter(l => l.type !== "Admission" && isOpen(l)).length);
  $("#brand").innerHTML = `${esc(db.settings.schoolName)}<small>Admissions &amp; school</small>`;
  const me = $("#me");
  if (me) me.innerHTML = `<option value="">${syncOn() ? "Everyone" : "Everyone"}</option>` + staffNames().map(n => `<option ${n === local.me ? "selected" : ""}>${esc(n)}</option>`).join("");
  renderSyncBadge();
}
const VIEW_PERM = { reports: "reports", activity: "activity", followups: "followups", calendar: "visits", seats: "seats", jobs: "jobs", students: "students", staff: "teachers", money: "money", day: "day", tt: "ttView", learn: "learn", exam: "examView", stock: "stockView", okay: "okay" };
const noLeads = () => !can("anyLeads");   // e.g. accountants work without the enquiry pages
function render(){
  if (VIEW_PERM[ui.view] && !can(VIEW_PERM[ui.view])) ui.view = "dashboard";
  if (noLeads() && ["dashboard", "leads"].includes(ui.view)) ui.view = can("stuOwn") && can("day") ? "day" : can("money") ? "money" : can("students") ? "students" : can("stockView") ? "stock" : can("teachers") ? "staff" : can("day") ? "day" : can("ttView") ? "tt" : can("activity") ? "activity" : "settings";
  document.body.classList.toggle("noleads", noLeads());
  document.querySelectorAll(".nav button[data-view], .tabbar button[data-view]").forEach(b => b.classList.toggle("active", b.dataset.view === ui.view));
  const tm = $("#tab-more"); if (tm) tm.classList.toggle("active", ["seats","reports","jobs","settings","activity","students","staff","money",...(noLeads() ? [] : ["day","tt"]),"learn","exam","stock","okay"].includes(ui.view));
  if (sel.size) { const have = new Set(db.leads.map(l => l.id)); sel = new Set([...sel].filter(id => have.has(id))); }
  renderBadges();
  const v = { dashboard: renderDashboard, followups: renderFollowups, leads: renderLeads, calendar: renderCalendar, seats: renderSeats,
    reports: renderReports, jobs: renderJobs, settings: renderSettings, activity: renderActivity, students: renderStudents, staff: renderStaff, money: renderMoney, day: renderDay, tt: renderTT, learn: renderLearn, exam: renderExams, stock: renderStock, okay: renderOkay }[ui.view] || renderDashboard;
  $("#main").innerHTML = v();
  if (ui.view === "settings") { drawQR(); drawVoucherSample(); }
  if (drawerId) renderDrawer();
  saveUI();
}
const topbar = (title, extra = "") => `<div class="top"><h1>${title}</h1>${extra}<span class="rotag">View only</span><button class="btn noprint" data-act="paste">Paste${isMobile() ? "" : " enquiry"}</button><button class="btn primary noprint desk-only" data-act="new">+ New enquiry</button></div>`;
function inRange(l){
  if (ui.range === "all") return true;
  const t = todayISO();
  if (ui.range === "month") return l.date.slice(0, 7) === t.slice(0, 7);
  return daysBetween(l.date, t) < +ui.range;
}
function bars(entries, colorFn, suffix){
  const max = Math.max(1, ...entries.map(e => e[1]));
  return `<div class="bars">${entries.map(([k, v]) => `<div class="row"><span title="${esc(k)}" class="lbl">${esc(k)}</span><div class="track"><div class="fill" style="width:${v / max * 100}%;background:${colorFn ? colorFn(k) : "var(--accent)"}"></div></div><b>${v}${suffix ? suffix(k, v) : ""}</b></div>`).join("") || `<div class="muted">No data yet</div>`}</div>`;
}
function countBy(arr, fn){ const m = new Map(); arr.forEach(x => [].concat(fn(x)).forEach(k => { if (k) m.set(k, (m.get(k) || 0) + 1); })); return [...m.entries()].sort((a, b) => b[1] - a[1]); }
const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "—";

/* ----- dashboard ----- */
function renderDashboard(){
  const t = todayISO();
  const L = db.leads.filter(inRange);
  const adm = L.filter(l => l.type === "Admission" && l.stage !== "Invalid");
  const open = adm.filter(isOpen);
  const overdue = db.leads.filter(l => isActive(l) && l.nextFollowUp && l.nextFollowUp < t).length;
  const today = db.leads.filter(l => isActive(l) && l.nextFollowUp === t).length;
  const visits = db.leads.filter(l => l.stage === "Visit Scheduled" && l.visitDate >= t).length;
  const admitted = adm.filter(l => l.stage === "Admitted").length;
  const hot = db.leads.filter(l => heatOf(l) === "Hot").sort((a, b) => scoreOf(b) - scoreOf(a));
  const unassigned = db.leads.filter(l => isActive(l) && !l.assignedTo).length;
  const k = (l, v, act, cls = "") => `<div class="card kpi ${cls}" ${act}><div class="l">${l}</div><div class="v">${v}</div></div>`;
  const days = []; for (let i = 13; i >= 0; i--) days.push(addDays(t, -i));
  const dc = days.map(d => db.leads.filter(l => l.date === d).length); const dmax = Math.max(1, ...dc);
  const rangeSel = `<select style="width:auto" data-ui="range" aria-label="Period">${[["all","All time"],["month","This month"],["7","Last 7 days"],["30","Last 30 days"]].map(([v, l]) => `<option value="${v}" ${ui.range === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  const M = myLists(focusName());
  const old = !syncOn() && db.leads.length > 20 && (!local.lastBackup || local.lastBackup < addDays(t, -7));
  return topbar("Dashboard", rangeSel) + (old ? `<div class="warnbox" style="margin-bottom:14px"><b>Only this browser has your data.</b> ${local.lastBackup ? `The last backup is from ${fmtDate(local.lastBackup)}.` : "There is no backup yet."} <button class="btn sm" data-act="backup">Download backup</button></div>` : "") + okayNote() + monthNote() + `
  <div class="card myday">
    <div><h2>${focusName() ? `${esc(focusName())}'s day` : "Today"} · ${fmtDate(t)}</h2>
      <div class="mdstats">
        <button type="button" data-act="nav" data-view="followups" data-fu="overdue"><b class="${M.overdue.length ? "due-over" : ""}">${M.overdue.length}</b> overdue</button>
        <button type="button" data-act="nav" data-view="followups" data-fu="today"><b>${M.today.length}</b> due today</button>
        <button type="button" data-act="nav" data-view="calendar"><b>${M.visitsToday.length}</b> visits today</button>
        <button type="button" data-act="nav" data-view="calendar"><b>${M.visitsTomorrow.length}</b> visits tomorrow</button>
        <button type="button" data-act="goto" data-f='{"heat":"Hot","status":"Open","type":"Admission"}'><b>${M.hot.length}</b> hot leads</button>
        ${M.toSchedule.length ? `<button type="button" data-act="nav" data-view="followups" data-fu="unscheduled"><b>${M.toSchedule.length}</b> to schedule</button>` : ""}
      </div></div>
    <div class="acts"><button class="btn" data-act="daily-lists">Send daily lists</button>${"Notification" in window && Notification.permission !== "granted" ? `<button class="btn" data-act="notif">Turn on reminders</button>` : ""}</div>
  </div>
  ${(() => { const due = M.visitsTomorrow.filter(l => !reminded(l)); return due.length && can("edit") && new Date().getHours() >= 12 ? `<div class="warnbox" style="margin:10px 0">${due.length} famil${due.length === 1 ? "y visiting tomorrow has" : "ies visiting tomorrow have"} not had a reminder yet. ${due.length > 1 ? `<a href="#" data-act="bulk-ids" data-tpl="Visit reminder" data-ids="${due.map(l => l.id).join(",")}">Remind them now</a>` : `<a href="#" data-act="wa" data-id="${due[0].id}" data-tpl="Visit reminder">Send the reminder</a>`}</div>` : ""; })()}
  ${unassigned && staffNames().length > 1 ? `<div class="warnbox" style="margin:10px 0">${unassigned} open leads are not assigned to anyone. <a href="#" data-act="goto" data-f='{"owner":"__none","status":"Open","type":"Admission"}'>Assign them</a></div>` : ""}
  ${/* without a chosen person these three repeat the Today panel */ ""}<div class="grid kpis" style="margin-top:14px">
    ${k("Total enquiries", L.length, `data-act="goto" data-period data-f='{"type":"All","status":"All"}'`)}
    ${k("Admission leads", adm.length, `data-act="goto" data-period data-f='{"type":"Admission","status":"Valid"}'`)}
    ${k("Open admission leads", open.length, `data-act="goto" data-period data-f='{"type":"Admission","status":"Open"}'`)}
    ${focusName() ? k("Follow-ups overdue", overdue, `data-act="nav" data-view="followups"`, overdue ? "alert" : "")
      + k("Follow-ups today", today, `data-act="nav" data-view="followups"`)
      + k("Hot leads", hot.length, `data-act="goto" data-f='{"heat":"Hot","status":"Open","type":"Admission"}'`) : ""}
    ${k("Upcoming visits", visits, `data-act="nav" data-view="calendar"`)}
    ${k("Admitted", admitted + `<span class="muted" style="font-size:13px;font-weight:500"> · ${pct(admitted, adm.length)}</span>`, `data-act="goto" data-period data-f='{"stage":"Admitted","status":"All","type":"Admission"}'`)}
    ${k("Job / other enquiries", L.filter(l => l.type !== "Admission").length, `data-act="nav" data-view="jobs"`)}
  </div>
  <div class="grid two" style="margin-top:14px">
    <div class="card"><h2>Admission pipeline</h2>${bars(STAGE_NAMES.filter(s => s !== "Invalid" && s !== "Closed").map(s => [s, adm.filter(l => l.stage === s).length]).filter(e => e[1]), s => STAGE_COLOR[s])}</div>
    <div class="card"><h2>Hottest leads</h2>${hot.length ? hot.slice(0, 6).map(l => `<div class="hotrow" data-act="open" data-id="${l.id}"><span class="who">${avatar(l)}<span>${heatTag(l)} <b>${displayName(l)}</b> <span class="muted">${esc(classesOf(l))}</span></span></span>${chip(l.stage)}</div>`).join("") : `<div class="muted">No hot leads right now. Leads become hot when they answer, book or attend a visit.</div>`}</div>
    <div class="card"><h2>Enquiries per day (last 14 days)</h2>
      <div class="daily">${days.map((d, i) => `<div class="d" title="${fmtDate(d)}: ${dc[i]}"><span class="n">${dc[i] || ""}</span><div class="b" style="height:${dc[i] / dmax * 85}%"></div><span>${+d.slice(8)}</span></div>`).join("")}</div>
    </div>
    <div class="card"><h2>Lead source</h2>${bars(countBy(L, l => l.source || "Unknown"))}</div>
    <div class="card"><h2>Class demand (admission leads)</h2>${bars(countBy(adm, l => l.children.map(c => c.cls)))}</div>
    ${can("seats") ? `<div class="card"><h2>Admission target${seatYear() !== "__all" ? ` · ${esc(seatYear())}` : ""}</h2>${targetCard()}</div>` : ""}
    ${can("seats") ? `<div class="card"><h2>Seats filled</h2>${seatMini()}</div>` : ""}
  </div>
  ${dayTiles()}${schoolTiles()}`;
}

/* ----- shared by Follow-ups, All enquiries and Reports: section tabs and the filter bar.
   Filter values live in ui under a prefix per page: "" enquiries, "fu_" follow-ups, "rf_" reports. ----- */
const NOT_SET = "__none";
const allClasses = () => [...new Set([...list(db.settings.classes), ...db.leads.flatMap(l => l.children.map(c => c.cls)).filter(Boolean)])];
const allSources = () => [...new Set([...list(db.settings.sources), ...db.leads.map(l => l.source).filter(Boolean)])];
const allYears = () => [...new Set([db.settings.academicYear, ...db.leads.map(l => l.academicYear)].filter(Boolean))].sort();
const same = arr => arr.map(v => [v, v]);
const lastContact = l => { for (let i = l.history.length - 1; i >= 0; i--) if (l.history[i].kind === "followup") return l.history[i].date; return ""; };
// the filters offered: key → [label, choices]; the first choice is always "no filter"
function filterDef(key){
  const none = label => [[NOT_SET, label]];
  return {
    status: ["Status", [["All", "Open + closed"], ["Open", "Open only"], ["Closed", "Closed only"], ["Valid", "Without invalid numbers"]]],
    type: ["Type", [["All", "All types"], ["Admission", "Admission"], ["Job", "Job enquiry"], ["Other", "Other"]]],
    stage: ["Stage", [["", "All stages"], ...same(STAGE_NAMES)]],
    cls: ["Class", [["", "All classes"], ...same(allClasses()), ...none("Class not given")]],
    source: ["Source", [["", "All sources"], ...same(allSources()), ...none("Source not given")]],
    owner: ["Counsellor", [["", "Anyone"], ...same(staffNames()), ...none("Unassigned")]],
    heat: ["Lead score", [["", "Any score"], ...same(["Hot", "Warm", "Cold"])]],
    sib: ["Family", [["", "Any family"], ["Yes", "Sibling at school"]]],
    campaign: ["Campaign", [["", "All campaigns"], ...same(campaignList()), ...none("No campaign")]],
    acYear: ["Academic year", [["", "All academic years"], ...same(allYears()), ...none("Year not given")]],
    transport: ["Transport", [["", "Transport: any"], ["Yes", "Needs transport"], ["No", "No transport"], ...none("Transport not asked")]],
    due: ["Next follow-up", [["", "Any follow-up date"], ["overdue", "Overdue"], ["today", "Due today"], ["week", "Next 7 days"], [NOT_SET, "Not scheduled"]]],
    contact: ["Last contact", [["", "Any last contact"], ["never", "Never contacted"], ["3", "No contact for 3+ days"], ["7", "No contact for 7+ days"], ["14", "No contact for 14+ days"]]],
    visit: ["School visit", [["", "Any visit status"], ["booked", "Visit booked"], ["done", "Has visited"], [NOT_SET, "No visit yet"]]],
    from: ["Enquired from", "date"], to: ["Enquired to", "date"]
  }[key];
}
const FILTER_KEYS = ["q", "status", "type", "stage", "cls", "source", "owner", "heat", "sib", "campaign", "acYear", "transport", "due", "contact", "visit", "from", "to"];
const filterOn = (pre, k) => !!ui[pre + k] && ui[pre + k] !== "All" && !(k === "owner" && !can("viewAll"));
function matchesFilters(l, pre){
  const t = todayISO(), v = k => filterOn(pre, k) ? ui[pre + k] : "";
  const eq = (k, val) => !v(k) || (v(k) === NOT_SET ? !val : val === v(k));
  const due = v("due"), contact = v("contact"), visit = v("visit"), q = (ui[pre + "q"] || "").trim().toLowerCase(), qd = q.replace(/\D/g, "");
  if (v("status") && (v("status") === "Valid" ? l.stage === "Invalid" : isOpen(l) !== (v("status") === "Open"))) return false;
  if (!eq("type", l.type) || !eq("stage", l.stage) || !eq("source", l.source) || !eq("owner", l.assignedTo) || !eq("campaign", l.campaign) ||
      !eq("acYear", l.academicYear) || !eq("transport", l.transport) || !eq("sib", l.sibling)) return false;
  if (v("heat") && heatOf(l) !== v("heat")) return false;
  if (v("cls") && (v("cls") === NOT_SET ? classesOf(l) : !l.children.some(c => c.cls === v("cls")))) return false;
  if (v("from") && l.date < v("from") || v("to") && l.date > v("to")) return false;
  if (due) {
    const d = l.nextFollowUp;
    if (!isActive(l) || !(due === NOT_SET ? !d : d && (due === "overdue" ? d < t : due === "today" ? d === t : d > t && d <= addDays(t, 7)))) return false;
  }
  if (contact) { const c = lastContact(l); if (contact === "never" ? c : daysBetween(c || l.date, t) < +contact) return false; }
  if (visit) {
    const done = maxRank(l) >= 4;
    if (visit === "done" ? !done : visit === "booked" ? l.stage !== "Visit Scheduled" : done || l.stage === "Visit Scheduled") return false;
  }
  return !q || [l.name, kidNames(l), classesOf(l), l.location, l.notes, l.source, l.campaign, l.assignedTo, l.email].join(" ").toLowerCase().includes(q) || (qd.length >= 3 && (l.phone || "").includes(qd));
}
const filterText = (pre, k) => { const [label, ch] = filterDef(k), v = ui[pre + k]; return `${label}: ${ch === "date" ? fmtDate(v) : (ch.find(c => c[0] === v) || [, v])[1]}`; };
const clearFilters = (pre, keys) => keys.forEach(k => { ui[pre + k] = k === "status" || k === "type" ? "All" : ""; });
// main = always visible on a computer, more = behind the "More filters" button (phones put everything behind it)
function filterBar(pre, main, more, o = {}){
  const field = (k, cls) => { const [label, ch] = filterDef(k), v = ui[pre + k] || (ch[0] || [""])[0];
    return ch === "date" ? `<label class="fdate ${cls}">${label}<input type="date" data-ui="${pre + k}" value="${esc(ui[pre + k] || "")}"></label>`
      : `<select class="${cls}" data-ui="${pre + k}" aria-label="${label}">${ch.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`; };
  const on = [...main, ...more].filter(k => filterOn(pre, k)), hidden = (isMobile() ? on : on.filter(k => more.includes(k))).length;
  const keys = [...main, ...more, ...(o.search ? ["q"] : [])];
  return `<div class="filters fb noprint ${ui.filtersOpen ? "open" : ""}">
    ${o.search ? `<input class="q" type="search" placeholder="${o.search}" value="${esc(ui[pre + "q"] || "")}" data-ui="${pre}q" aria-label="Search">` : ""}
    ${main.map(k => field(k, "")).join("")}${o.sort ? `<select data-ui="${pre}sort" aria-label="Order">${o.sort.map(([a, b]) => `<option value="${a}" ${(ui[pre + "sort"] || o.sort[0][0]) === a ? "selected" : ""}>${b}</option>`).join("")}</select>` : ""}
    ${more.map(k => field(k, "more")).join("")}
    <button class="btn ftoggle" data-act="toggle-filters" aria-expanded="${!!ui.filtersOpen}">${ui.filtersOpen ? "Fewer filters" : isMobile() ? "Filters" : "More filters"}${hidden && !ui.filtersOpen ? ` (${hidden})` : ""}</button></div>
  ${on.length || (o.search && ui[pre + "q"]) ? `<div class="fchips noprint">${on.map(k => `<button class="fchip" data-act="filter-clear" data-pre="${pre}" data-keys="${k}" aria-label="Remove filter ${esc(filterText(pre, k))}">${esc(filterText(pre, k))} <span aria-hidden="true">×</span></button>`).join("")}<button class="btn sm" data-act="filter-clear" data-pre="${pre}" data-keys="${keys.join(",")}">Clear all</button></div>` : ""}`;
}
// sub-headings with counts; a drop-down on phones, like Settings
function sectionTabs(key, tabs, cur){
  if (isMobile()) return `<label class="flabel setpick noprint">Section<select data-ui="${key}">${tabs.map(([k, l, n]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${l}${n == null ? "" : ` (${n})`}</option>`).join("")}</select></label>`;
  return `<nav class="sectabs noprint" aria-label="Sections">${tabs.map(([k, l, n]) => `<button type="button" data-act="section" data-k="${key}" data-v="${k}" ${k === cur ? 'aria-current="page"' : ""}>${l}${n == null ? "" : `<span class="cnt">${n}</span>`}</button>`).join("")}</nav>`;
}

/* ----- cards / follow-ups ----- */
function leadCard(l, extra = ""){
  const last = [...l.history].reverse().find(h => h.kind !== "stage");
  const wa = l.phone ? `<button class="btn sm wa" data-act="wa" data-id="${l.id}">WhatsApp</button>` : "";
  const call = l.phone ? `<a class="btn sm" href="tel:+${l.phone}" data-act="call" data-id="${l.id}">Call</a>` : "";
  return `<div class="lc">
    <div class="h"><div class="who">${avatar(l)}<div style="min-width:0"><div class="nm" data-act="open" data-id="${l.id}">${heatTag(l)} ${displayName(l)}${sibTag(l)}</div>
      <div class="meta">${esc(fmtPhone(l.phone) || l.phoneRaw)}${classesOf(l) ? ` · ${esc(classesOf(l))}` : ""}${l.location ? ` · ${esc(l.location)}` : ""}${l.transport === "Yes" ? ` · needs bus` : ""}${l.assignedTo ? ` · ${esc(l.assignedTo)}` : ""}</div></div></div>${chip(l.stage)}</div>
    <div class="meta">${isActive(l) ? "Follow-up: " : ""}${followLabel(l)}${l.visitDate ? ` · Visit: <b>${fmtDate(l.visitDate)}${l.visitTime ? " " + esc(l.visitTime) : ""}</b>` : ""} · Enquired ${fmtDate(l.date)}</div>
    ${last ? `<div class="last"><span class="muted">${fmtDate(last.date)}:</span> ${esc([last.channel, last.outcome].filter(Boolean).join(" · "))}${last.note ? ` — ${esc(last.note)}` : ""}</div>` : ""}
    <div class="acts">${call}${wa}<button class="btn sm primary" data-act="log" data-id="${l.id}">Log follow-up</button>${extra}${isOpen(l) && l.type === "Admission" ? `<button class="btn sm" data-act="snooze" data-id="${l.id}" title="Move follow-up to tomorrow">+1 day</button>` : ""}</div>
  </div>`;
}
function renderFollowups(){
  const t = todayISO(), wk = addDays(t, 7), focus = focusName();
  const mine = db.leads.filter(l => isActive(l) && owns(l, focus));
  const age = l => lastContact(l) || l.date;
  const order = { score: (a, b) => (scoreOf(b) ?? -999) - (scoreOf(a) ?? -999), newest: (a, b) => b.date.localeCompare(a.date), quiet: (a, b) => age(a).localeCompare(age(b)) }[ui.fu_sort]
    || ((a, b) => (a.nextFollowUp || "9").localeCompare(b.nextFollowUp || "9") || (scoreOf(b) - scoreOf(a)));
  const open = mine.filter(l => matchesFilters(l, "fu_")).sort(order);
  const btns = skip => l => `<span class="resched">${RESCHED.filter(r => r[0] !== skip).map(([d, lab]) => `<button class="btn sm" data-act="resched" data-days="${d}" data-id="${l.id}">${lab}</button>`).join("")}</span>`;
  const S = [
    ["overdue", "Overdue", open.filter(l => l.nextFollowUp && l.nextFollowUp < t), "Reschedule with one tap, or log the call to set the next date.", btns("1")],
    ["today", "Due today", open.filter(l => l.nextFollowUp === t)],
    ["unscheduled", "To schedule", open.filter(l => !l.nextFollowUp), "Open enquiries marked “Not scheduled”. They never count as overdue – pick a date when you're ready.", btns("none")],
    ["week", "Next 7 days", open.filter(l => l.nextFollowUp > t && l.nextFollowUp <= wk)],
    ["later", "Later", open.filter(l => l.nextFollowUp > wk)]
  ];
  // nothing chosen yet: open the most urgent section that has someone in it
  const [cur, title, arr, hint, extra] = S.find(s => s[0] === ui.fuTab) || S.find(s => s[2].length) || S[1];
  return topbar(`Follow-ups${focus ? ` · ${esc(focus)}` : ""}`) +
    sectionTabs("fuTab", S.map(s => [s[0], s[1], s[2].length]), cur) +
    filterBar("fu_", ["cls", "stage", ...(focus || !can("viewAll") ? [] : ["owner"]), "contact"], ["heat", "source", "campaign", "acYear", "visit", "transport", "sib", "from", "to"],
      { search: "Search name, phone, area, notes…", sort: [["", "Most overdue first"], ["score", "Highest lead score"], ["quiet", "Longest without contact"], ["newest", "Newest enquiry"]] }) +
    `<h3>${title} <span class="badge soft">${arr.length}</span>${arr.length > 1 ? `<button class="btn sm" data-act="bulk-ids" data-ids="${arr.map(l => l.id).join(",")}">WhatsApp all</button>` : ""}</h3>
    ${open.length < mine.length ? `<p class="hint">Filters are hiding ${mine.length - open.length} of ${mine.length} open follow-ups.</p>` : ""}
    ${hint && arr.length ? `<p class="hint">${hint}</p>` : ""}
    ${arr.length ? `<div class="lcards">${arr.map(l => leadCard(l, extra ? extra(l) : "")).join("")}</div>` : `<div class="empty">${open.length < mine.length ? "No one here matches these filters." : "Nothing here"}</div>`}`;
}

/* ----- all enquiries ----- */
const LEAD_TABS = [["all", "All", STAGE_NAMES], ["new", "New", ["New"]], ["contact", "In contact", ["Contacted", "No Response", "Interested"]], ["visits", "Visits", ["Visit Scheduled", "Visited"]],
  ["applying", "Applying", ["Application", "Assessment", "Documents", "Fee Paid"]], ["admitted", "Admitted", ["Admitted"]], ["nextyear", "Next year", ["Next Year"]], ["closed", "Lost & closed", ["Lost", "Not Reachable", "Invalid", "Closed"]]];
const leadTab = () => LEAD_TABS.find(t => t[0] === ui.leadTab) || LEAD_TABS[0];
function filteredLeads(){
  const L = db.leads.filter(l => leadTab()[2].includes(l.stage) && matchesFilters(l, ""));
  const s = { "date-desc": (a, b) => b.date.localeCompare(a.date), "date-asc": (a, b) => a.date.localeCompare(b.date),
    "due": (a, b) => (a.nextFollowUp || "9").localeCompare(b.nextFollowUp || "9"), "name": (a, b) => (a.name || "~").localeCompare(b.name || "~"),
    "score": (a, b) => (scoreOf(b) ?? -999) - (scoreOf(a) ?? -999) }[ui.sort] || ((a, b) => b.date.localeCompare(a.date));
  return L.sort(s);
}
function renderLeads(){
  if (ui.stage && !leadTab()[2].includes(ui.stage)) ui.stage = "";
  const L = filteredLeads();
  const allSel = L.length && L.every(l => sel.has(l.id));
  const stage = ui.stage; ui.stage = ""; const pool = db.leads.filter(l => matchesFilters(l, "")); ui.stage = stage;   // tab counts ignore the stage filter
  return topbar("All enquiries", (can("import") ? `<button class="btn noprint desk-only" data-act="import">Import Excel</button>` : "") + (can("export") ? `<button class="btn noprint desk-only" data-act="export-xlsx">Export Excel</button>` : "")) +
  sectionTabs("leadTab", LEAD_TABS.map(([k, l, st]) => [k, esc(l), pool.filter(x => st.includes(x.stage)).length]), leadTab()[0]) +
  filterBar("", ["cls", "source", ...(can("viewAll") ? ["owner"] : []), "status"], ["type", "stage", "heat", "due", "contact", "visit", "acYear", "transport", "sib", "campaign", "from", "to"],
    { search: "Search name, phone, area, notes…", sort: [["date-desc", "Newest first"], ["date-asc", "Oldest first"], ["due", "Follow-up due"], ["score", "Lead score"], ["name", "Name A–Z"]] }) + `
  ${bulkBar()}
  <p class="hint" style="margin:0 0 8px">${L.length} of ${db.leads.length} enquiries</p>
  ${L.length && isMobile() ? mobileList(L) : ""}
  ${L.length && !isMobile() ? `<table class="leads"><thead><tr><th><input type="checkbox" data-act="sel-all" ${allSel ? "checked" : ""} title="Select all shown" aria-label="Select all shown"></th><th>Date</th><th>Name</th><th>Phone</th><th>Class</th><th>Source</th><th>Stage</th><th>Next follow-up</th><th></th></tr></thead><tbody>
  ${L.map(l => `<tr data-act="open" data-id="${l.id}">
    <td><input type="checkbox" data-act="sel" data-id="${l.id}" ${sel.has(l.id) ? "checked" : ""} aria-label="Select"></td>
    <td>${fmtDate(l.date)}</td>
    <td>${heatTag(l)} <b>${displayName(l)}</b>${sibTag(l)}${l.name && kidNames(l) ? `<div class="hint">${esc(kidNames(l))}</div>` : ""}${l.type !== "Admission" ? ` <span class="tag">${esc(l.type)}</span>` : ""}</td>
    <td>${esc(fmtPhone(l.phone) || l.phoneRaw)}</td><td>${esc(classesOf(l))}</td><td>${esc(l.source)}${l.campaign ? `<div class="hint">${esc(l.campaign)}</div>` : ""}</td><td>${chip(l.stage)}</td>
    <td>${followLabel(l)}</td>
    <td><div class="acts">${l.phone ? `<button class="btn sm wa" data-act="wa" data-id="${l.id}">WA</button>` : ""}<button class="btn sm" data-act="log" data-id="${l.id}">Log</button></div></td>
  </tr>`).join("")}</tbody></table>` : ""}
  ${L.length ? "" : `<div class="empty">No enquiries match these filters.</div>`}`;
}
function mobileList(L){
  return `<div class="mlist">${L.map(l => `<div class="mrow" data-act="open" data-id="${l.id}">
    <input type="checkbox" data-act="sel" data-id="${l.id}" ${sel.has(l.id) ? "checked" : ""} aria-label="Select">${avatar(l)}
    <div class="mmain">
      <div class="mtop"><span class="mname">${heatTag(l)} ${displayName(l)}</span>${chip(l.stage)}</div>
      <div class="meta">${esc(fmtPhone(l.phone) || l.phoneRaw)}${classesOf(l) ? ` · ${esc(classesOf(l))}` : ""}${l.type !== "Admission" ? ` · ${esc(l.type)}` : ""}</div>
      <div class="meta">${fmtDate(l.date)} · ${isActive(l) ? "Next: " : ""}${followLabel(l)}</div>
    </div>
    ${l.phone ? `<div class="mbtns"><a class="ibtn" href="tel:+${l.phone}" data-act="call" data-id="${l.id}" aria-label="Call">${ICON.call}</a><button class="ibtn wa" data-act="wa" data-id="${l.id}" aria-label="WhatsApp">${ICON.wa}</button></div>` : ""}
  </div>`).join("")}</div>`;
}
function bulkBar(){
  if (!sel.size) return "";
  const shown = new Set(filteredLeads().map(l => l.id)), away = [...sel].filter(id => !shown.has(id)).length;
  return `<div class="bulkbar"><b>${sel.size} selected${away ? ` (${away} not shown by the filters)` : ""}</b>
    ${can("bulk") ? `<button class="btn sm wa" data-act="bulk-sel">WhatsApp them</button>` : ""}
    ${can("assign") ? `<select data-bulk="assign" aria-label="Assign to" style="width:auto"><option value="">Assign to…</option>${staffNames().map(n => `<option>${esc(n)}</option>`).join("")}</select>` : ""}
    <select data-bulk="stage" aria-label="Move to stage" style="width:auto"><option value="">Move to stage…</option>${STAGE_NAMES.map(s => `<option>${s}</option>`).join("")}</select>
    <button class="btn sm" data-act="sel-clear">Clear</button></div>`;
}

/* ----- visit calendar ----- */
function weekStart(off){ const d = new Date(); const dow = (d.getDay() + 6) % 7; return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow + off * 7)); }
function renderCalendar(){
  const t = todayISO(), tm = addDays(t, 1), start = weekStart(ui.calWeek);
  const days = []; for (let i = 0; i < 7; i++) { const d = addDays(start, i); if (db.settings.visitDays.includes(dowOf(d))) days.push(d); }
  const slots = [...slotList(), ""];
  const cap = +db.settings.slotCapacity || 1;
  const booked = (d, s) => db.leads.filter(l => l.visitDate === d && (l.visitTime || "") === s && !["Lost","Invalid","Closed","Not Reachable"].includes(l.stage));
  const cell = (d, s) => {
    const b = booked(d, s);
    const items = b.map(l => `<div class="bk" style="border-color:${STAGE_COLOR[l.stage]}" data-act="open" data-id="${l.id}" title="${esc(l.stage)}"><b>${displayName(l)}</b><span>${esc(classesOf(l))}${l.stage === "Visited" ? " ✓" : ""}</span></div>`).join("");
    const can = d >= t && (s === "" || b.length < cap);
    return `<td class="${d === t ? "today" : ""}">${items}${can ? `<button class="addbk" data-act="book" data-date="${d}" data-time="${esc(s)}">+ Book</button>` : (s && b.length >= cap ? `<span class="hint">Full</span>` : "")}</td>`;
  };
  const sched = db.leads.filter(l => l.stage === "Visit Scheduled");
  const tomorrow = sched.filter(l => l.visitDate === tm).sort((a, b) => (a.visitTime || "").localeCompare(b.visitTime || ""));
  const todays = sched.filter(l => l.visitDate === t).sort((a, b) => (a.visitTime || "").localeCompare(b.visitTime || ""));
  const missed = sched.filter(l => l.visitDate && l.visitDate < t).sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  const nodate = db.leads.filter(l => isActive(l) && !l.visitDate && ["Interested","Contacted","Visit Scheduled"].includes(l.stage));
  const sec = (title, arr, extra, hint = "", btn = "") => `<h3>${title} <span class="badge soft">${arr.length}</span>${btn}</h3>${hint ? `<p class="hint">${hint}</p>` : ""}${arr.length ? `<div class="lcards">${arr.map(l => leadCard(l, extra(l))).join("")}</div>` : `<div class="empty">None</div>`}`;
  const attended = l => `<button class="btn sm" data-act="visited" data-id="${l.id}">✓ Visited</button><button class="btn sm" data-act="noshow" data-id="${l.id}">No-show</button>`;
  const bkItem = l => `<div class="bk" style="border-color:${STAGE_COLOR[l.stage]}" data-act="open" data-id="${l.id}"><b>${displayName(l)}</b><span>${esc(classesOf(l))}${l.stage === "Visited" ? " ✓ visited" : ""}</span></div>`;
  const dayList = `<div class="mcal">${days.map(d => {
    const rows = slots.map(s => {
      const b = booked(d, s), can_ = d >= t && s !== "" && b.length < cap;
      if (!b.length && !can_) return "";
      return `<div class="mslot"><span class="mt">${s ? esc(s) : "Any time"}</span><div class="mslotb">${b.map(bkItem).join("")}${can_ ? `<button class="addbk" data-act="book" data-date="${d}" data-time="${esc(s)}">+ Book ${esc(s)}</button>` : ""}</div></div>`;
    }).join("");
    return `<div class="mday ${d === t ? "today" : ""}"><div class="mdh">${fmtShort(d)}${d === t ? " · Today" : ""}</div>${rows || `<div class="hint">${d < t ? "No visits" : "Fully booked"}</div>`}</div>`;
  }).join("") || `<div class="empty">No visit days this week</div>`}</div>`;
  return topbar("Visit calendar") + `
  <div class="calnav"><button class="btn sm" data-act="cal" data-d="-1">‹ Prev</button><button class="btn sm" data-act="cal" data-d="0">This week</button><button class="btn sm" data-act="cal" data-d="1">Next ›</button>
    <span class="hint">Week of ${fmtDate(start)} · ${cap} famil${cap === 1 ? "y" : "ies"} per slot · change slots in Settings</span></div>
  ${isMobile() ? dayList : `<div class="calwrap"><table class="cal"><thead><tr><th></th>${days.map(d => `<th class="${d === t ? "today" : ""}">${fmtShort(d)}</th>`).join("")}</tr></thead>
  <tbody>${slots.map(s => `<tr><th>${s ? esc(s) : "Any time"}</th>${days.map(d => cell(d, s)).join("")}</tr>`).join("")}</tbody></table></div>`}
  ${sec("Visits today", todays, attended)}
  ${sec("Visits tomorrow – send reminders", tomorrow, l => reminded(l) ? `<span class="tag ok">✓ Reminder sent</span><button class="btn sm" data-act="wa" data-id="${l.id}" data-tpl="Visit reminder">Send again</button>` : `<button class="btn sm wa" data-act="wa" data-id="${l.id}" data-tpl="Visit reminder">Send reminder</button>`,
    tomorrow.length ? `${tomorrow.filter(reminded).length} of ${tomorrow.length} reminded. The counsellor also gets a 5 PM email with one-tap reminder links.` : "",
    tomorrow.filter(l => !reminded(l)).length > 1 ? `<button class="btn sm" data-act="bulk-ids" data-tpl="Visit reminder" data-ids="${tomorrow.filter(l => !reminded(l)).map(l => l.id).join(",")}">Remind all not sent</button>` : "")}
  ${sec("Visit date passed – confirm attendance", missed, attended, "Mark as visited, or record a no-show to reschedule.")}
  ${sec("Interested – visit not booked yet", nodate, l => `<button class="btn sm" data-act="book" data-id="${l.id}">Book visit</button>`)}`;
}

/* ----- seats ----- */
function seatYear(){ return ui.seatYear || db.settings.academicYear; }
function seatStats(){
  const yr = seatYear();
  const inYear = l => l.type === "Admission" && (!l.academicYear || l.academicYear === yr || yr === "__all");
  return list(db.settings.classes).map(c => {
    const kids = st => db.leads.filter(l => inYear(l) && st(l)).reduce((n, l) => n + l.children.filter(k => k.cls === c).length, 0);
    // students are at school now, so they count in the current year; a child that became a student is no longer "confirmed"
    const now = yr === db.settings.academicYear || yr === curYear() || yr === "__all", here = now ? atSchool(c) : 0, hand = now ? handLeft(c) : 0;
    const paid = l => l.stage === "Admitted" || l.stage === "Fee Paid", admitted = kids(paid);
    const confirmed = now ? db.leads.filter(l => inYear(l) && paid(l)).reduce((n, l) => n + l.children.filter(k => k.cls === c && !enrolled(l, k)).length, 0) : admitted, used = here + hand + confirmed;
    const process = kids(l => ["Application","Assessment","Documents"].includes(l.stage));
    const pipeline = kids(l => isOpen(l) && (RANK[l.stage] ?? 0) <= 4 && l.stage !== "Next Year");
    const cap = +db.settings.seats[c] || 0;
    const target = +(db.settings.targets || {})[c] || 0;
    return { c, cap, target, now, here, hand, confirmed, admitted, used, process, pipeline, avail: cap ? cap - used : null };
  });
}
function seatMini(){
  const S = seatStats().filter(s => s.cap);
  if (!S.length) return `<div class="muted">Set seats per class in the <a href="#" data-act="nav" data-view="seats">Seats</a> page.</div>`;
  return bars(S.map(s => [s.c, s.used]), k => { const s = S.find(x => x.c === k); return s.used >= s.cap ? "var(--danger)" : s.used / s.cap >= .9 ? "var(--warn)" : "var(--ok)"; }, k => ` / ${S.find(x => x.c === k).cap}`);
}
// admissions against the target per class (a class without a target aims to fill its seats)
function targetCard(){
  const tgt = s => s.target || Math.max(s.admitted, s.cap - s.used + s.admitted);      // no target: the free seats plus those already admitted
  const S = seatStats().filter(tgt);
  if (!S.length) return `<div class="muted">Set an admission target for each class on the <a href="#" data-act="nav" data-view="seats">Seats</a> page.</div>`;
  const sum = f => S.reduce((n, s) => n + f(s), 0);
  const T = sum(tgt), C = sum(s => s.admitted), P = sum(s => s.process), need = sum(s => Math.max(0, tgt(s) - s.admitted));
  const p = Math.min(100, C / T * 100);
  return `<div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><b style="font-size:24px">${C}</b><span class="muted">of ${T} admitted · ${Math.round(C / T * 100)}%</span></div>
    <div class="track" style="margin:8px 0"><div class="fill" style="width:${p}%;background:${p >= 100 ? "var(--ok)" : "var(--s1)"}"></div></div>
    <p class="hint" style="margin:0 0 10px">${need ? `<b>${need} more</b> needed` : "Target reached"} · ${P} in process (application to documents)</p>
    <div class="bars">${S.map(s => `<div class="row"><span class="lbl">${esc(s.c)}</span><div class="track"><div class="fill" style="width:${Math.min(100, s.admitted / tgt(s) * 100)}%;background:${s.admitted >= tgt(s) ? "var(--ok)" : "var(--s1)"}"></div></div><b>${s.admitted} / ${tgt(s)}</b></div>`).join("")}</div>`;
}
function renderSeats(){
  const S = seatStats(), yr = seatYear();
  const years = [...new Set([db.settings.academicYear, ...db.leads.map(l => l.academicYear).filter(Boolean)])];
  const tot = k => S.reduce((n, s) => n + (s[k] || 0), 0);
  return topbar("Seat availability", `<select data-ui="seatYear" aria-label="School year" style="width:auto">${years.map(y => `<option ${y === yr ? "selected" : ""}>${esc(y)}</option>`).join("")}<option value="__all" ${yr === "__all" ? "selected" : ""}>All years</option></select>`) + `
  <p class="hint">${can("settings") ? "" : "Only the Admin can change these numbers. "}Enter the number of seats for each class, and the <b>Target</b> = how many admissions you aim for (blank = fill the seats); the Dashboard shows progress. <b>Students</b> = children at school now, counted from the Students page. <b>Filled by hand</b> = more children at school who are not on the Students page yet. <b>Confirmed</b> = children at Fee Paid or Admitted who are not students yet; once added as a student, the seat moves to Students. <b>In process</b> = Application, Assessment or Documents. <b>Pipeline</b> = open enquiries before application. Enquiries without an academic year are counted in every year.</p>
  <div class="scrollx"><table class="seat"><thead><tr><th>Class</th><th>Seats</th><th>Target</th><th>Students</th><th>Filled by hand</th><th>Confirmed</th><th>In process</th><th>Pipeline</th><th>Available</th><th style="width:16%">Filled</th></tr></thead><tbody>
  ${S.map(s => { const p = s.cap ? Math.min(100, s.used / s.cap * 100) : 0; const col = !s.cap ? "var(--border)" : p >= 100 ? "var(--danger)" : p >= 90 ? "var(--warn)" : "var(--ok)";
    return `<tr><td><b>${esc(s.c)}</b></td><td><input type="number" min="0" data-seat="${esc(s.c)}" aria-label="Seats in ${esc(s.c)}" ${can("settings") ? "" : "disabled"} value="${s.cap || ""}" placeholder="—" style="width:64px"></td><td><input type="number" min="0" data-target="${esc(s.c)}" aria-label="Target for ${esc(s.c)}" ${can("settings") ? "" : "disabled"} value="${s.target || ""}" placeholder="—" style="width:64px" title="Admissions you aim for in ${esc(s.c)}"></td>
    <td>${s.now ? s.here : `<span class="muted">—</span>`}</td><td>${s.now ? `<input type="number" min="0" data-filled="${esc(s.c)}" aria-label="Seats filled by hand in ${esc(s.c)}" ${can("settings") ? "" : "disabled"} value="${s.hand || ""}" placeholder="—" style="width:64px">` : `<span class="muted">—</span>`}</td>
    <td>${s.confirmed}</td><td>${s.process}</td><td>${s.pipeline}</td>
    <td>${s.avail == null ? `<span class="muted">—</span>` : s.avail <= 0 ? `<span class="chip" style="color:var(--danger);background:color-mix(in srgb,var(--danger) 14%,transparent)">Full${s.avail < 0 ? ` (+${-s.avail})` : ""}</span>` : s.avail <= Math.ceil(s.cap * .1) ? `<b class="due-today">${s.avail} left</b>` : s.avail}</td>
    <td><div class="track"><div class="fill" style="width:${p}%;background:${col}"></div></div></td></tr>`; }).join("")}
  <tr class="totrow"><td>Total</td><td>${tot("cap") || ""}</td><td>${tot("target") || ""}</td><td>${tot("here")}</td><td>${tot("hand") || ""}</td><td>${tot("confirmed")}</td><td>${tot("process")}</td><td>${tot("pipeline")}</td><td>${tot("cap") ? S.reduce((n, s) => n + (s.avail || 0), 0) : ""}</td><td></td></tr>
  </tbody></table></div>`;
}

/* ----- reports: see reports.js ----- */
const tbl = (head, rows) => `<table class="rep"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${head.length}" class="muted">No data</td></tr>`}</tbody></table>`;

/* ----- job enquiries ----- */
function renderJobs(){
  const jobs = db.leads.filter(l => l.type !== "Admission");
  const waiting = jobs.filter(isOpen).sort((a, b) => b.date.localeCompare(a.date));
  const done = jobs.filter(l => !isOpen(l)).sort((a, b) => b.date.localeCompare(a.date));
  const suspects = db.leads.filter(l => l.type === "Admission" && isOpen(l) && isJobText([l.notes, l.name].join(" ")));
  const extra = l => `<button class="btn sm wa" data-act="wa" data-id="${l.id}" data-tpl="Job reply">HR reply</button><button class="btn sm" data-act="to-adm" data-id="${l.id}">It's an admission</button><button class="btn sm" data-act="stage" data-stage="Closed" data-id="${l.id}">Close</button>`;
  return topbar("Job & other enquiries") + `
  <p class="hint">Job seekers often message the admissions number. Keep them out of your admission follow-ups: send the HR reply (set the HR email in Settings) and close them.${db.settings.hrEmail ? "" : ` <b>HR email is not set yet.</b>`}</p>
  <h3>Awaiting reply <span class="badge soft">${waiting.length}</span>${waiting.filter(l => l.phone).length > 1 ? `<button class="btn sm" data-act="bulk-ids" data-tpl="Job reply" data-ids="${waiting.filter(l => l.phone).map(l => l.id).join(",")}">Reply to all</button>` : ""}</h3>
  ${waiting.length ? `<div class="lcards">${waiting.map(l => leadCard(l, extra(l))).join("")}</div>` : `<div class="empty">No job enquiries waiting</div>`}
  ${suspects.length ? `<h3>Admission enquiries that look like job enquiries <span class="badge soft">${suspects.length}</span></h3><div class="lcards">${suspects.map(l => leadCard(l, `<button class="btn sm" data-act="to-job" data-id="${l.id}">Move to job enquiries</button>`)).join("")}</div>` : ""}
  <h3>Closed <span class="badge soft">${done.length}</span></h3>
  ${done.length ? tbl(["Date","Name","Phone","Stage"], done.slice(0, 50).map(l => [fmtDate(l.date), `<a href="#" data-act="open" data-id="${l.id}">${displayName(l)}</a>`, esc(fmtPhone(l.phone)), chip(l.stage)])) : `<div class="empty">None</div>`}`;
}

/* ----- activity log ----- */
let actCache = { key: "", rows: null, loading: false, error: "" };
const dayStart = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toISOString(); };     // midnight here, not in London
function actSpan(){
  const r = ui.actRange, t = todayISO();
  if (r === "custom") return [dayStart(ui.actFrom || addDays(t, -6)), dayStart(addDays(ui.actTo || t, 1))];
  return [r === "all" ? "" : dayStart(addDays(t, -((+r || 7) - 1))), ""];
}
async function loadActivity(){
  const [from, to] = actSpan(), key = from + "|" + to;
  if (actCache.loading) return;
  actCache.loading = true; actCache.error = "";
  try { const r = await api("activity", { from, to }); actCache = { key, rows: r.rows || [], total: r.total || 0, loading: false, error: "" }; }
  catch(e){ actCache = { key, rows: null, loading: false, error: e.message }; }
  if (ui.view === "activity") render();
}
function activityRows(){
  const [from, to] = actSpan();
  if (!syncOn()) return db.activity.filter(a => (!from || a.at >= from) && (!to || a.at < to)).slice().reverse();
  if (actCache.key !== from + "|" + to) { loadActivity(); return null; }
  if (!actCache.rows) return null;
  // what this device has not sent yet is shown as well
  return [...db.actQ.filter(a => (!from || a.at >= from) && (!to || a.at < to)).reverse(), ...actCache.rows];
}
const ACT_AREAS = [["money", "Money in and out", /^(Money|Payment|Voucher|Account|Fee|Student fees)/], ["school", "Students and staff", /^(Student(?! fees)|Staff(?! attendance))/], ["day", "Attendance, timetable, exams, items", /^(Attendance|Staff attendance|Leave|Calendar|Timetable|Substitute|Absence|Subject|Syllabus|Items given|Exam|Extra class)/], ["setup", "Settings, roles and users", /^(Settings|Role|User|Backup|Test report|Setup|Admin)/], ["sign", "Signing in", /sign|password|log ?in|log ?out/i], ["out", "Exports and prints", /^(Export|Print|Shared|Timetable printed|Voucher (printed|PDF|sent)|Backup d)/], ["undo", "Deleted, cancelled, refused", /delete|cancel|refused|brought back|removed/i]];
const inArea = (r, k) => k === "lead" ? !ACT_AREAS.some(a => a[0] !== "undo" && a[2].test(r.type)) : ACT_AREAS.find(a => a[0] === k)[2].test(r.type);
function activityShown(rows){
  const q = ui.actQ.trim().toLowerCase(), area = ui.actArea === "lead" || ACT_AREAS.some(a => a[0] === ui.actArea) ? ui.actArea : "";
  return rows.filter(r => (!ui.actUser || r.user === ui.actUser) && (!ui.actType || r.type === ui.actType) && (!area || inArea(r, area)) && (!q || [r.user, r.type, r.lead, r.details].join(" ").toLowerCase().includes(q)));
}
function renderActivity(){
  const rows = activityRows();
  const users = [...new Set([...(rows || []).map(r => r.user), ui.actUser].filter(Boolean))].sort();
  const types = [...new Set([...(rows || []).map(r => r.type), ui.actType].filter(Boolean))].sort();
  const R = activityShown(rows || []);
  const opt = (arr, cur, all) => `<option value="">${all}</option>` + arr.map(v => { const [a, b] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(a)}" ${a === cur ? "selected" : ""}>${esc(b)}</option>`; }).join("");
  const when = iso => { const d = new Date(iso); return isNaN(d) ? "" : `${fmtDate(isoOf(d))} ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`; };
  const body = rows === null ? `<div class="empty">${actCache.error ? `Could not load: ${esc(actCache.error)} <button class="btn sm" data-act="act-refresh">Try again</button>` : "Loading activity…"}</div>`
    : !R.length ? `<div class="empty">No activity for these filters</div>`
    : isMobile() ? `<div class="mlist">${R.slice(0, 400).map(r => `<div class="mrow" ${r.leadId ? `data-act="open-act" data-id="${esc(r.leadId)}"` : ""}><div class="mmain"><div class="mtop"><b>${esc(r.type)}</b><span class="hint">${when(r.at)}</span></div><div class="meta">${esc(r.user || "—")}${r.lead ? ` · ${esc(r.lead)}` : ""}</div>${r.details ? `<div class="meta actd">${esc(r.details)}</div>` : ""}</div></div>`).join("")}</div>`
    : tbl(["When", "Who", "Action", "Enquiry", "Details"], R.slice(0, 1000).map(r => [`<span style="white-space:nowrap">${when(r.at)}</span>`, esc(r.user || "—"), `<b>${esc(r.type)}</b>`,
        r.leadId && db.leads.some(l => l.id === r.leadId) ? `<a href="#" data-act="open-act" data-id="${esc(r.leadId)}">${esc(r.lead || "open")}</a>` : esc(r.lead), `<div class="actd">${esc(r.details)}</div>`]));
  const max = isMobile() ? 400 : 1000, t = todayISO();
  return `<div class="top"><h1>Activity log</h1>
    ${syncOn() ? `<button class="btn" data-act="act-refresh">Refresh</button>` : ""}${can("actExport") ? `<button class="btn desk-only" data-act="act-export">Export</button>` : ""}</div>
  <p class="hint">${syncOn() ? "Every payment and every change by every user is recorded on the server and cannot be edited, including sign-ins and failed sign-in attempts." : "Every payment and every change made on this device. Connect the shared Google Sheet to record every user's activity centrally."}${can("accView") ? "" : " Payments and salaries your role can't see are left out."}</p>
  <div class="filters fb open"><input class="q" type="search" placeholder="Search name, amount, voucher number…" value="${esc(ui.actQ)}" data-ui="actQ" aria-label="Search">
    <select data-ui="actRange" aria-label="Period">${opt([["1","Today"],["7","Last 7 days"],["30","Last 30 days"],["90","Last 90 days"],["custom","Custom dates"]], ui.actRange, "All time").replace('value=""', 'value="all"')}</select>
    ${ui.actRange === "custom" ? `<label class="fdate">From<input type="date" data-ui="actFrom" value="${esc(ui.actFrom || addDays(t, -6))}"></label><label class="fdate">To<input type="date" data-ui="actTo" value="${esc(ui.actTo || t)}"></label>` : ""}
    <select data-ui="actArea" aria-label="About">${opt([["money", "Money in and out"], ["lead", "Enquiries"], ...ACT_AREAS.slice(1)], ui.actArea, "Everything")}</select>
    <select data-ui="actUser" aria-label="User">${opt(users, ui.actUser, "All users")}</select><select data-ui="actType" aria-label="Action">${opt(types, ui.actType, "All actions")}</select></div>
  ${rows ? `<p class="hint" style="margin:0 0 8px">${R.length} entries${R.length > max ? ` (showing the latest ${max})` : ""}${syncOn() && actCache.total > 5000 ? ` · only the latest 5,000 of ${actCache.total} are loaded, choose shorter dates to see older ones` : ""}</p>` : ""}${body}`;
}

/* ----- users (admin) ----- */
let usersCache = null;
async function loadUsers(){
  try { const r = await api("users"); usersCache = r.users || []; db.users = usersCache.map(u => ({ name: u.name, role: u.role, phone: u.phone, email: u.email, active: u.active })); }
  catch(e){ usersCache = { error: e.message }; }
  if (ui.view === "settings") render();
}
function usersSection(){
  if (!syncOn()) return `<p class="hint">Users and roles work once the shared Google Sheet is connected under “Shared database & sign-in”. Until then, anyone using this device has full access.</p>`;
  if (!can("users")) return "";
  if (!usersCache) { loadUsers(); return `<div class="empty">Loading users…</div>`; }
  if (usersCache.error) return `<div class="warnbox">Could not load users: ${esc(usersCache.error)}</div>`;
  const tab = ["roles", "compare"].includes(ui.usrTab) ? ui.usrTab : "people";
  return sectionTabs("usrTab", [["people", "People", usersCache.length], ["roles", "Roles", roleNames().length], ["compare", "Compare roles"]], tab) + (tab === "roles" ? rolesSection() : tab === "compare" ? compareSection() :
   `<p class="hint">Who can sign in, and with which role. “Own access” gives one person different access from everyone else with the same role.</p>${tbl(["Name", "User name", "Role", "Contact", "Status", ""], usersCache.map(u => [
    `<b>${esc(u.name)}</b>`, esc(u.username), `${esc(u.role)}<div class="hint rolehint">${esc(roleText(u.role))}</div>`, `${esc(u.phone || "")}${u.email ? `<div class="hint">${esc(u.email)}</div>` : ""}`,
    u.active ? `<span class="chip" style="color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)">Active</span>` : `<span class="chip" style="color:var(--muted);background:var(--surface2)">Disabled</span>`,
    `<span class="acts"><button class="btn sm" data-act="user-edit" data-u="${esc(u.username)}">Edit</button>${u.role === "Admin" ? "" : `<button class="btn sm" data-act="role-own" data-u="${esc(u.username)}">Own access</button>`}</span>`]))}
    <div class="acts" style="margin-top:10px"><button class="btn primary" data-act="user-edit">+ Add user</button></div>`);
}
// a login for somebody on the staff list, with the role that fits their work
const ROLE_FOR = { Teacher: "Teacher", Admin: "Office admin", Office: "Reception", Reception: "Reception", Accountant: "Accountant", Salesman: "Salesman", HR: "HR" };
const mayLogins = () => syncOn() && can("users");
async function staffLogin(id){
  const s = recById(id); if (!s || !mayLogins()) return;
  try { const r = await api("users"); usersCache = r.users || []; } catch (e) { toast("Could not load the users. Check the internet and try again."); return; }
  const parts = s.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "").split(" ").filter(Boolean), base = ((parts[0] || "user") + (parts.length > 1 ? "." + parts[parts.length - 1] : "")).slice(0, 26).padEnd(3, "0"); let un = base; for (let i = 2; usersCache.some(u => u.username === un); i++) un = base + i;
  userForm(null, { staffId: id, name: s.name, username: un, phone: s.phone, email: s.email, role: ROLE_FOR[s.staffType] || "" });
}
// after somebody left: their login must not stay open
async function closeLogin(name){
  if (!mayLogins() || !name || name === meName()) return;
  try { const r = await api("users"); usersCache = r.users || []; const u = usersCache.find(x => x.name === name && x.active); if (!u) return;
    if (!confirm(`${name} can still sign in as “${u.username}”. Switch this login off now?`)) return;
    await api("saveUser", { user: { username: u.username, name: u.name, role: u.role, active: false, phone: u.phone, email: u.email }, isNew: false }); usersCache = null; toast(`${name} can't sign in any more`); }
  catch (e) { alert(`The login of ${name} is still on: ${e.message}. Switch it off in Settings → Users & access roles.`); }
}
function userForm(username, pre){
  const u = username && Array.isArray(usersCache) ? usersCache.find(x => x.username === username) : null;
  const c = u || pre || {};
  showDialog(`<form method="dialog" id="userform">
  <div class="dlg-h"><b>${u ? "Edit user" : "Add user"}</b><button type="button" class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form">
    <label>Full name<input type="text" name="name" required maxlength="60" value="${esc(c.name || "")}" ${pre ? "readonly" : ""}></label>
    <label>User name (for signing in)<input type="text" name="username" required autocapitalize="none" value="${esc(c.username || "")}" ${u ? "readonly" : ""} pattern="[a-z0-9._-]{3,30}" title="3–30 lowercase letters, numbers, dot, dash"></label>
    <label>Role<select name="role" required>${u ? "" : `<option value="">Choose the role…</option>`}${roleNames().map(r => `<option ${c.role === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select></label>
    <label>Status<select name="active"><option value="1" ${!u || u.active ? "selected" : ""}>Active</option><option value="0" ${u && !u.active ? "selected" : ""}>Disabled (cannot sign in)</option></select></label>
    <label>WhatsApp number<input type="tel" name="phone" value="${esc(c.phone || "")}" placeholder="for daily lists"></label>
    <label>Email<input type="email" name="email" value="${esc(c.email || "")}" placeholder="for the 7 AM email"></label>
    <label class="full">${u ? "New password (leave empty to keep the current one)" : "Temporary password (8+ characters)"}<input type="text" name="password" ${u ? "" : "required"} minlength="8" autocomplete="off"></label>
    <p class="hint full" style="margin:0" id="roleinfo"></p>
  </div></div>
  <div class="dlg-f">${u && u.name !== meName() ? `<button type="button" class="btn danger" data-act="user-del" data-u="${esc(u.username)}">Delete</button>` : ""}<button type="button" class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" type="submit">Save user</button></div></form>`);
  const f = $("#userform");
  const info = () => { $("#roleinfo").textContent = f.role.value ? roleText(f.role.value) : "The role decides what this person sees and may do. For special access, add your own role under Roles first."; }; f.role.addEventListener("change", info); info();
  f.addEventListener("submit", async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f).entries());
    const nm = fd.name.trim(), twin = Array.isArray(usersCache) && usersCache.find(x => x.name === nm && x.username !== username); if (twin) { alert(`There is already a user called ${nm} (${twin.username}). Please write the name differently, for example with a middle name.`); return; }
    const btn = f.querySelector("[type=submit]"); btn.disabled = true;
    try {
      await sendSettings();        // a role that was just added must reach the script first
      await api("saveUser", { user: { username: fd.username.trim().toLowerCase(), name: fd.name.trim(), role: fd.role, active: fd.active === "1", phone: fd.phone.trim(), email: fd.email.trim() }, password: fd.password, isNew: !u });
      closeDialog(); toast(u ? "User updated" : `User added. Share the user name and temporary password with ${fd.name.trim()}.`);
      if (pre && pre.staffId && recById(pre.staffId)) { saveRec(Object.assign({}, recById(pre.staffId), { login: nm })); save(); }
      usersCache = null; if (pre) loadUsers(); render();
    } catch(err){ alert(err.message); btn.disabled = false; }
  });
}
function passwordForm(){
  showDialog(`<form method="dialog" id="pwform"><div class="dlg-h"><b>Change password</b><button type="button" class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form">
    <label class="full">Current password<input type="password" name="old" required autocomplete="current-password"></label>
    <label class="full">New password (8+ characters)<input type="password" name="pw" required minlength="8" autocomplete="new-password"></label>
    <label class="full">Repeat new password<input type="password" name="pw2" required minlength="8" autocomplete="new-password"></label>
  </div></div>
  <div class="dlg-f"><button type="button" class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" type="submit">Change password</button></div></form>`);
  $("#pwform").addEventListener("submit", async e => {
    e.preventDefault(); const f = e.target;
    if (f.pw.value !== f.pw2.value) { toast("The new passwords don't match"); return; }
    try {
      const r = await api("changePassword", { oldPassword: f.old.value, newPassword: f.pw.value });
      if (r.session) { local.session.token = r.session; saveLocal(); }
      closeDialog(); toast("Password changed. Other devices will need to sign in again.");
    }
    catch(err){ alert(err.message); }
  });
}

/* ----- phone "More" sheet ----- */
function moreSheet(){
  const jc = db.leads.filter(l => l.type !== "Admission" && isOpen(l)).length;
  const items = [["day", "Attendance & leave", "day"], ["tt", "Timetable", "ttView"], ["learn", "Subjects & syllabus", "learn"], ["exam", "Exams & activities", "examView"], ["students", "Students", "students"], ["staff", "Teachers & staff", "teachers"], ["money", "Money", "money"], ["stock", "Stock & orders", "stockView"], ["okay", `Approvals${okayCount() ? ` <span class="badge">${okayCount()}</span>` : ""}`, "okay"], ["seats", "Seats", "seats"], ["reports", "Reports", "reports"], ["activity", "Activity log", "activity"], ["jobs", `Job enquiries${jc ? ` <span class="badge soft">${jc}</span>` : ""}`, "jobs"], ["settings", can("settings") ? "Settings" : "My account & settings"]]
    .filter(i => !i[2] || can(i[2]));
  showDialog(`<div class="dlg-h"><b>More</b><button class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="morelist">
    ${items.map(([v, l]) => `<button class="btn" data-act="nav-close" data-view="${v}"><span>${l}</span><span class="muted">›</span></button>`).join("")}
    <button class="btn" data-act="paste" ${can("leadAdd") ? "" : "hidden"}><span>Paste an enquiry</span><span class="muted">›</span></button>
    <a class="btn" href="manual.html" target="_blank" rel="noopener"><span>User manual &amp; workflow</span><span class="muted">↗</span></a>
  </div>
  ${syncOn() && (ownWork(role()) || noLeads()) ? "" : `<label class="flabel" style="margin-top:16px">Showing work for<select id="me2"><option value="">Everyone</option>${staffNames().map(n => `<option ${n === local.me ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`}
  <label class="flabel" style="margin-top:16px">Theme${themeSelect("theme2")}</label>
  <div style="margin-top:16px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
    <span id="sync2" class="hint" style="display:flex;align-items:center;gap:6px">${syncLabel()}</span>
    ${syncOn() ? `<span class="acts"><button class="btn sm" data-act="sync-now">Sync now</button><button class="btn sm danger" data-act="logout">Sign out</button></span>` : ""}
  </div>
  ${syncOn() ? `<p class="hint">Signed in as <b>${esc(meName())}</b> (${esc(role())})</p>` : ""}</div>`);
}

/* ----- settings ----- */
function formLink(src, campaign){
  const s = db.settings, base = s.formUrl || "";
  if (!base) return "";
  const p = new URLSearchParams();
  if (src) p.set("src", src); if (campaign) p.set("c", campaign);
  const q = p.toString();
  return base + (q ? (base.includes("?") ? "&" : "?") + q : "");
}
/* ----- past follow-up dates (Settings switch) ----- */
const PAST_MSG = "That date has passed – use today or pick a later date.";
const pastBlocked = d => !!db.settings.blockPastFollowUp && !!d && d < todayISO();
const fuMin = () => db.settings.blockPastFollowUp ? `min="${todayISO()}"` : "";
// live warning under a next-follow-up input, with a one-tap "Use today"
function wirePastCheck(input, box){
  const check = () => {
    box.innerHTML = pastBlocked(input.value) ? `<div class="warnbox">${PAST_MSG} <a href="#" data-act="fu-today">Use today</a></div>` : "";
    const a = box.querySelector("a"); if (a) a.onclick = e => { e.preventDefault(); input.value = todayISO(); check(); };
  };
  input.addEventListener("input", check); input.addEventListener("change", check); check();
  return check;
}

/* ----- follow-up date rules ----- */
// only open admission enquiries are followed up; job / other enquiries just need the HR reply
const isOverdue = l => isActive(l) && !!l.nextFollowUp && l.nextFollowUp < todayISO();
function followLabel(l){
  if (!isOpen(l)) return `<span class="muted">Closed</span>`;
  if (l.type !== "Admission") return `<span class="muted">${esc(l.type)} enquiry – no follow-up</span>`;
  return l.nextFollowUp ? relDue(l.nextFollowUp) : `<span class="tag">Not scheduled</span>`;
}
const RESCHED = [["0", "Today"], ["1", "Tomorrow"], ["7", "Next week"], ["none", "Not scheduled"]];
// "Overdue since 3 Nov" + quick buttons; in a form the buttons fill the date box, in the details panel they save at once
function overdueBanner(l, inForm){
  const n = daysBetween(l.nextFollowUp, todayISO());
  return `<div class="warnbox odbox">Overdue since <b>${fmtDate(l.nextFollowUp)}</b> (${n} day${n === 1 ? "" : "s"}). Reschedule:
    <span class="quick" style="display:inline-flex;margin:4px 0 0">${RESCHED.map(([d, lab]) => `<button type="button" class="btn sm" data-act="${inForm ? "fresched" : "resched"}" data-days="${d}" data-id="${l.id}">${lab}</button>`).join("")}</span></div>`;
}
const reschedDate = d => d === "none" ? "" : addDays(todayISO(), +d);

/* ----- light / dark theme (per device) ----- */
const THEME_KEY = KEY + ".theme";
function currentTheme(){ try { return localStorage.getItem(THEME_KEY) || "auto"; } catch(e){ return "auto"; } }
function applyTheme(t){
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t); else document.documentElement.removeAttribute("data-theme");
  try { if (t === "auto") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); } catch(e){}
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0a4a53" : "#0a6e78");
  document.querySelectorAll(".seg [data-act='theme']").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.t === t)));
}
// three icon buttons: Auto (device) · Light · Dark
const THEME_ICONS = {
  auto: `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>`,
  light: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  dark: `<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`
};
const themeSelect = () => `<span class="seg" role="group" aria-label="Colour theme">${[["auto", "Auto – follow this device"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) =>
  `<button type="button" data-act="theme" data-t="${v}" title="${l}" aria-label="${l}" aria-pressed="${currentTheme() === v}">${THEME_ICONS[v]}</button>`).join("")}</span>`;
// coloured initials for a family
function avatar(l, big){
  const n = (l.name || kidNames(l) || "?").trim();
  const parts = n.split(/[\s/]+/).filter(Boolean);
  const ini = ((parts[0] || "?")[0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="av${big ? " lg" : ""}" style="--h:${h}" aria-hidden="true">${esc(ini)}</span>`;
}

/* ----- report email recipients (Settings) ----- */
const REPORT_EMAIL_SECTIONS = [["summary","Summary figures"],["followups","Follow-ups due & overdue"],["newlist","New enquiries list"],["visits","School visits"],
  ["sources","Sources"],["counsellors","Counsellors"],["lost","Lost families"],["seats","Seats by class"],["fees","Fees & forecast"],["quality","Data quality"]];
function reportRecipientsEditor(s){
  const R = s.reportRecipients || [];
  const row = (r, i) => {
    const all = !r.sections || !r.sections.length || r.sections.includes("all");
    return `<div class="rrow">
      <div class="rrhead">
        <input type="email" data-rr="email" data-i="${i}" value="${esc(r.email)}" placeholder="name@school.com" aria-label="Email address">
        <select data-rr="freq" data-i="${i}" aria-label="How often">${[["daily","Daily (7:30 AM)"],["weekly","Weekly (Monday 8 AM)"],["both","Daily and weekly"]].map(([v, l]) => `<option value="${v}" ${r.freq === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        <button class="btn sm" data-act="rr-test" data-i="${i}" ${syncOn() ? "" : "disabled title='Connect the Google Sheet first'"}>Send test</button>
        <button class="btn sm danger" data-act="rr-del" data-i="${i}" aria-label="Remove">Remove</button>
      </div>
      <div class="rrsecs">
        <label class="rrchip ${all ? "on" : ""}"><input type="checkbox" data-rr="all" data-i="${i}" ${all ? "checked" : ""}> All reports</label>
        ${REPORT_EMAIL_SECTIONS.map(([k, l]) => `<label class="rrchip ${!all && r.sections.includes(k) ? "on" : ""} ${all ? "dim" : ""}"><input type="checkbox" data-rr="sec" data-k="${k}" data-i="${i}" ${all || r.sections.includes(k) ? "checked" : ""} ${all ? "disabled" : ""}> ${esc(l)}</label>`).join("")}
      </div></div>`;
  };
  return `${R.length ? R.map(row).join("") : `<div class="empty" style="margin-bottom:10px">No report emails yet.${syncOn() ? " Until you add one, the weekly report goes to Admins and Managers who have an email." : ""}</div>`}
    <button class="btn primary" data-act="rr-add">+ Add email</button>`;
}
function rrUpdate(el){
  const R = db.settings.reportRecipients = (db.settings.reportRecipients || []).slice();
  const i = +el.dataset.i, r = R[i] = Object.assign({ email: "", freq: "daily", sections: ["all"] }, R[i]);
  if (el.dataset.rr === "email") r.email = el.value.trim();
  if (el.dataset.rr === "freq") r.freq = el.value;
  if (el.dataset.rr === "all") r.sections = el.checked ? ["all"] : REPORT_EMAIL_SECTIONS.map(x => x[0]);
  if (el.dataset.rr === "sec") { const set = new Set(r.sections.filter(x => x !== "all")); el.checked ? set.add(el.dataset.k) : set.delete(el.dataset.k); r.sections = [...set]; }
  settingsChanged();
}
function accountView(){
  return topbar("My account") + `<div class="grid two">
  <div class="card"><h2>${esc(meName())}</h2>
    <p class="hint" style="margin-top:0">Role: <b>${esc(role())}</b> – ${esc(roleText(role()))}</p>
    <div class="acts"><button class="btn" data-act="change-pw">Change password</button><button class="btn danger" data-act="logout">Sign out</button></div>
    <p class="hint" style="margin-top:14px">Sync: <span style="display:inline-flex;gap:6px;align-items:center">${syncLabel()}</span></p>
    <button class="btn sm" data-act="sync-now">Sync now</button>
  </div>
  <div class="card"><h2>Reminders on this device</h2>
    <p class="hint">Shows a notification with your due follow-ups, and when new online enquiries arrive.</p>
    <button class="btn" data-act="notif">${"Notification" in window && Notification.permission === "granted" ? "Reminders are on ✓ (test)" : "Turn on reminders"}</button>
    <h2 style="margin-top:18px">Install on your phone</h2>
    <p class="hint">Open this page in Chrome (Android) or Safari (iPhone) and choose <b>Add to Home screen</b>.</p>
    <h2 style="margin-top:18px">Appearance</h2>
    <label class="hint" style="display:flex;flex-direction:column;gap:4px;max-width:240px">Theme on this device${themeSelect("theme2")}</label>
    <h2 style="margin-top:18px">Help</h2>
    <a class="btn" href="manual.html" target="_blank" rel="noopener">Open the user manual &amp; workflow ↗</a>
  </div></div>`;
}
const SETTINGS_TABS = [["school", "School"], ["database", "Shared database & sign-in"], ["users", "Users & access roles"], ["form", "Online enquiry form & QR codes"], ["visits", "Visits"], ["lists", "Lists"], ["day", "School day, hours & grades"], ["vouchers", "Receipts & vouchers"], ["whatsapp", "WhatsApp & email messages"], ["reports", "Reports & emails"], ["data", "Data & backup"], ["device", "This device"]];
function renderSettings(){
  if (!can("settings")) return accountView();
  const s = db.settings;
  const ta = (key, label, hint = "", rows = 2) => `<label class="full">${label}<textarea data-set="${key}" rows="${rows}" style="min-height:0">${esc(s[key])}</textarea>${hint ? `<span class="hint" style="font-weight:400">${hint}</span>` : ""}</label>`;
  const inp = (key, label, ph = "") => `<label>${label}<input type="text" data-set="${key}" value="${esc(s[key])}" placeholder="${esc(ph)}"></label>`;
  const sections = {
  school: () => `<div class="card"><h2>School</h2>
    <div class="form">
      <label class="full">School name<input type="text" data-set="schoolName" value="${esc(s.schoolName)}"></label>
      <label>Default country code<select data-set="country">${[["971","UAE (+971)"],["91","India (+91)"],["966","Saudi (+966)"],["974","Qatar (+974)"],["968","Oman (+968)"],["965","Kuwait (+965)"],["973","Bahrain (+973)"]].map(([v, l]) => `<option value="${v}" ${s.country === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${inp("academicYear", "Admission year (new enquiries)", "2027-28")}
      ${inp("currentYear", "Current school year (students and fees)", yearOn(todayISO()))}
      ${inp("currency", "Currency", "AED")}
      ${inp("hrEmail", "HR email (for job replies)", "hr@school.com")}
      <label class="full" style="flex-direction:row;align-items:center;gap:8px;font-weight:500"><input type="checkbox" data-set="blockPastFollowUp" ${s.blockPastFollowUp ? "checked" : ""}> <span>Don't allow a <b>next follow-up</b> date in the past (the enquiry date can still be in the past)</span></label>
      ${syncOn() ? `<p class="hint full" style="margin:0">Staff for assigning leads and daily emails come from <b>Users & access roles</b>. Unassigned leads go to the first counsellor.</p>`
        : ta("counsellors", "Staff – one per line:  Name | WhatsApp number | email", "Phone and email are used to send each person their daily list. Unassigned leads go to the first person.", 4)}
    </div>
  </div>`,
  database: () => `<div class="card"><h2>Shared database & sign-in</h2>
    ${syncOn() ? `<p>✅ Connected to the Google Sheet. Signed in as <b>${esc(meName())}</b> (${esc(role())}).</p><p class="hint">Last sync: ${local.lastSync ? new Date(local.lastSync).toLocaleString() : "—"}${db.dirty.length ? ` · ${db.dirty.length} changes waiting to upload` : ""}</p>
      <div class="acts"><button class="btn" data-act="sync-now">Sync now</button><button class="btn" data-act="change-pw">Change password</button><button class="btn danger" data-act="logout">Sign out</button></div>`
    : `<p class="hint">Right now data is stored only in this browser and there is no sign-in. Connect a Google Sheet to share live data with all staff, give each person their own login and role, record an activity log, save online-form enquiries automatically and email everyone their follow-ups at 7 AM. Follow <b>SETUP.md</b> (about 10 minutes), then paste the web app address here.</p>
      <div class="form"><label class="full">Web app address<input type="text" id="sync-url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(local.syncUrl)}"></label></div>
      <div class="acts" style="margin-top:10px"><button class="btn primary" data-act="sync-connect">Connect</button></div>`}
  </div>`,
  users: () => `<div class="card"><h2>Users & access roles</h2>
    ${usersSection()}
  </div>`,
  form: () => `<div class="card"><h2>Online enquiry form & QR codes</h2>
    <div class="form">
      ${inp("schoolWhatsApp", "School WhatsApp number (form fallback)", "05X XXX XXXX")}
      ${inp("alertEmail", "Email alert for new online enquiries", "admissions@school.com")}
      <label class="full">Form web address (after you publish enquiry.html)<input type="text" data-set="formUrl" value="${esc(s.formUrl)}" placeholder="https://yourname.github.io/school-enquiry-crm/enquiry.html"></label>
      <label>Source for this link / QR<select id="qr-src">${["QR code", ...list(s.sources)].map(x => `<option>${esc(x)}</option>`).join("")}</select></label>
      <label>Campaign (optional)<input type="text" id="qr-c" placeholder="e.g. Nov Insta KG ad" list="dl-camp"><datalist id="dl-camp">${campaignList().map(c => `<option value="${esc(c)}">`).join("")}</datalist></label>
    </div>
    <div class="qrbox"><div id="qr"></div><div style="flex:1;min-width:0"><div class="hint" id="qr-link" style="overflow-wrap:anywhere"></div>
      <div class="acts" style="margin-top:8px"><button class="btn sm" data-act="qr-copy">Copy link</button><button class="btn sm" data-act="qr-dl">Download QR (PNG)</button><button class="btn sm" data-act="form-test">Open form</button></div></div></div>
    <p class="hint">Use a different source or campaign for each poster or ad. Reports will then show which one brings admissions. For Instagram or Facebook bios, use source "Instagram" or "Facebook".</p>
  </div>`,
  day: daySettings,
  vouchers: voucherSettings,
  visits: () => `<div class="card"><h2>Visits</h2>
    <div class="form">
      <div class="full"><span class="hint" style="font-weight:600">Visit days</span><div class="acts" style="margin-top:4px">${DOW.map((d, i) => `<label class="hint" style="flex-direction:row;gap:4px;display:flex;align-items:center"><input type="checkbox" data-vday="${i}" ${s.visitDays.includes(i) ? "checked" : ""}>${d}</label>`).join("")}</div></div>
      <label>Time slots (comma separated)<input type="text" data-set="visitSlots" value="${esc(s.visitSlots)}"></label>
      <label>Families per slot<input type="number" min="1" data-set="slotCapacity" value="${esc(s.slotCapacity)}"></label>
    </div>
  </div>`,
  lists: () => `<div class="card"><h2>Lists</h2>
    <div class="form">
      ${ta("sources", "Lead sources")}${ta("classes", "Classes")}${ta("lostReasons", "Lost reasons")}${ta("docsList", "Admission documents checklist")}${ta("expenseCats", "Expense categories")}${ta("incomeCats", "Other income categories")}
      ${ta("itemList", "Books, uniforms and other items for students", "One per line: Name | how many | classes. The last two can be left out. Examples: Uniform | 2 and Maths book | 1 | G1, G2. If you rename an item, what was already given stays under the old name.", 6)}
      ${ta("jobKeywords", "Job-enquiry keywords", "Enquiries containing these words are flagged as possible job enquiries.")}
      ${ta("campaigns", "Campaigns", "Name each ad, open day, poster or flyer (comma-separated), e.g. Open Day Jan, Insta KG ad Feb. They appear as choices on every enquiry and in Reports → Campaigns.")}
      ${ta("marketingSources", "Marketing role sees these sources", "Users with the Marketing role see only enquiries whose source is in this list (view only).")}
    </div>
  </div>`,
  whatsapp: () => `<div class="card"><h2>WhatsApp messages for enquiries</h2>
    <p class="hint">Placeholders: {name} {student} {class} {for_class} {school} {visit} {at_time} {year} {hr_email} {docs_pending}</p>
    <div class="tpl">${Object.entries(s.tpl).map(([k, v]) => `<label class="hint"><b>${esc(k)}</b><textarea data-tpl="${esc(k)}">${esc(v)}</textarea></label>`).join("")}</div>
  </div>` + msgTemplates(),
  reports: () => `<div class="card"><h2>Report emails</h2>
    <p class="hint" style="margin-top:0">The Google Sheet emails these reports automatically: <b>daily</b> at about 7:30 AM (yesterday's figures and today's lists) and/or <b>weekly</b> on Monday at 8 AM (last week vs the week before). Choose for each address which reports it gets.</p>
    ${reportRecipientsEditor(s)}
  </div>
  <div class="card"><h2>Reports</h2>
    <div class="form">
      <label>Average annual fee per child (${esc(s.currency)})<input type="number" min="0" data-set="avgFee" value="${esc(s.avgFee)}" placeholder="used for the fee forecast"></label>
      <label>Lead is "stuck" after (days without a stage change)<input type="number" min="1" data-set="stuckDays" value="${esc(s.stuckDays)}"></label>
    </div>
  </div>`,
  data: () => `<div class="card"><h2>Data</h2>
    <p class="hint">${syncOn() ? "Data is shared through your Google Sheet and also kept in this browser for offline use." : "Data is saved in this browser on this computer. Download a backup regularly."}</p>
    <div class="acts" style="margin-bottom:14px">
      <button class="btn" data-act="export-xlsx">Export to Excel</button><button class="btn" data-act="export-csv">Export CSV</button>
      <button class="btn" data-act="backup">Download backup (.json)</button><button class="btn" data-act="restore">Bring back from a backup…</button>
    </div>
  </div>
  <div class="card"><h2>Import from Excel</h2>
    <p class="hint">Works with your existing enquiry sheet and with files exported from this app. Numbers already in the system are skipped.</p>
    <label class="hint" style="display:flex;gap:8px;align-items:center;margin:8px 0"><input type="checkbox" data-set="swapDates" ${s.swapDates ? "checked" : ""}> Excel dates were typed as day/month (fix swapped dates like 11-Feb → 2-Nov)</label>
    <button class="btn primary" data-act="import">Import Excel / CSV…</button>
  </div>
  ${binSection()}
  ${copySection()}
  <div class="card"><h2>Danger zone</h2>
    <button class="btn danger" data-act="clear-all">Delete all enquiries</button>
  </div>`,
  device: () => `<div class="card"><h2>Reminders on this computer</h2>
    <p class="hint">Shows a desktop notification with your due follow-ups when the tracker is open, and when new online enquiries arrive.</p>
    <button class="btn" data-act="notif">${"Notification" in window && Notification.permission === "granted" ? "Reminders are on ✓ (test)" : "Turn on reminders"}</button>
  </div>
  <div class="card"><h2>Install on phones</h2>
    <p class="hint">Open the tracker's web address in Chrome (Android) or Safari (iPhone). Choose <b>Add to Home screen</b>. It then opens like an app, and tapping <b>Call</b> dials the number and then asks you to log the call.</p>
  </div>`
  };
  const tab = sections[ui.setTab] ? ui.setTab : "school";
  const nav = isMobile()
    ? `<label class="flabel setpick">Section<select data-ui="setTab">${SETTINGS_TABS.map(([k, l]) => `<option value="${k}" ${k === tab ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`
    : `<nav class="setnav" aria-label="Settings sections">${SETTINGS_TABS.map(([k, l]) => `<button type="button" data-act="set-tab" data-tab="${k}" ${k === tab ? 'aria-current="page"' : ""}>${esc(l)}</button>`).join("")}</nav>`;
  return topbar("Settings") + `<div class="settings">${nav}<div class="setbody ${tab}">${sections[tab]()}</div></div>`;
}
function drawQR(){
  const box = $("#qr"), out = $("#qr-link"); if (!box) return;
  const link = formLink($("#qr-src")?.value, $("#qr-c")?.value.trim());
  box.innerHTML = "";
  if (!link) { out.innerHTML = "Enter the form web address above to generate a link and QR code. Until then, “Open form” opens the local copy for testing."; return; }
  out.textContent = link;
  if (typeof QRCode !== "undefined") new QRCode(box, { text: link, width: 160, height: 160, correctLevel: QRCode.CorrectLevel.M });
  else box.innerHTML = `<span class="hint">QR library needs internet</span>`;
}

/* =====================================================================
   DRAWER
   ===================================================================== */
/* phone Back button closes the open panel/sheet instead of leaving the app */
let ignorePop = 0;
function pushOverlay(kind){ if (!(history.state && history.state.ov === kind)) history.pushState({ ov: kind }, ""); }
function popOverlay(kind){
  setTimeout(() => {
    if (ignorePop) { setTimeout(() => popOverlay(kind), 30); return; }   // a step back is still under way: never take two at once
    const stillOpen = kind === "dlg" ? dlg.open : !!drawerId;
    if (!stillOpen && history.state && history.state.ov === kind) { ignorePop++; history.back(); }
  }, 0);
}
window.addEventListener("popstate", () => {
  if (ignorePop) { ignorePop--; return; }
  if (dlg.open) { if (leaveDialog()) dlg.close(); else history.pushState({ ov: "dlg" }, ""); return; }
  if (drawerId) closeDrawer(true);
});
/* ----- the enquiry popup: header + Overview / History / Admission / Details ----- */
const DRAWER_TABS = [["overview", "Overview"], ["history", "History"], ["admission", "Admission"], ["details", "Details"]];
const PHASES = [["New", 0], ["Contacted", 1], ["Visit", 3], ["Application", 5], ["Admitted", 9]];   // [label, first stage rank in the phase]
const MAIN_PATH = ["New", "Contacted", "Interested", "Visit Scheduled", "Visited", "Application", "Assessment", "Documents", "Fee Paid", "Admitted"];
const FL = { nextFollowUp: "Next follow-up", visitDate: "Visit date", visitTime: "Visit time", transport: "Transport", sibling: "Sibling at school", assessmentDate: "Assessment date", feePaidDate: "Fee paid date", feeAmount: "Fee amount", assignedTo: "Assigned to" };
let drawerTab = "overview", drawerWhy = false, drawerList = [], noteDraft = {};
function openDrawer(id){
  if (!drawerId) {
    pushOverlay("drawer");
    // the families listed on the page behind, so ‹ › can go through them one by one
    drawerList = [...new Set([...document.querySelectorAll('#main [data-act="open"][data-id]')].map(e => e.dataset.id))];
  }
  if (id !== drawerId) { drawerTab = "overview"; drawerWhy = false; }
  drawerId = id; renderDrawer(); $("#drawer").classList.add("open");
}
// after a dialog has closed: wait until its step in the browser history is gone
const openLater = id => setTimeout(function go(){ if (ignorePop) setTimeout(go, 20); else openDrawer(id); }, 30);
function closeDrawer(fromPop){ if (!drawerId) return; drawerId = null; $("#drawer").classList.remove("open"); if (fromPop !== true) popOverlay("drawer"); }
function drawerStep(d){
  const live = drawerList.filter(id => id === drawerId || db.leads.some(l => l.id === id)), i = live.indexOf(drawerId), to = live[i + d];
  if (i >= 0 && to) { openDrawer(to); $("#drawer .db").scrollTop = 0; }
}
const missingOf = l => l.type !== "Admission" || !isOpen(l) ? [] : [["name", "parent name", l.name], ["kids", "class", classesOf(l)], ["location", "area", l.location], ["source", "source", l.source],
  ["assignedTo", "counsellor", l.assignedTo], ["sibling", "sibling at school", l.sibling], ["transport", "transport", l.transport]].filter(x => !x[2]);
function lastContactLine(l){
  const h = [...l.history].reverse().find(h => h.kind === "followup");
  if (!h) return `<b>Not contacted yet</b> · enquired ${daysBetween(l.date, todayISO()) || "today"}${daysBetween(l.date, todayISO()) ? " days ago" : ""}`;
  const n = daysBetween(h.date, todayISO());
  return `<b>Last contact ${n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`}</b> · ${esc([h.channel, h.outcome, h.by].filter(Boolean).join(" · "))}${h.note ? `<div>${esc(h.note)}</div>` : ""}`;
}
function stagePanel(l){
  const r = MAIN_PATH.includes(l.stage) ? RANK[l.stage] : -1;
  const cur = r < 0 ? -1 : PHASES.reduce((n, p, i) => r >= p[1] ? i : n, 0);
  const next = MAIN_PATH[MAIN_PATH.indexOf(l.stage) + 1];
  const grp = (label, arr) => `<optgroup label="${label}">${arr.map(s => `<option ${s === l.stage ? "selected" : ""}>${s}</option>`).join("")}</optgroup>`;
  return `<ol class="phases" aria-label="Admission steps">${PHASES.map((p, i) => `<li class="${i < cur ? "done" : i === cur ? "now" : ""}" ${i === cur ? 'aria-current="step"' : ""}>${p[0]}</li>`).join("")}</ol>
    <div class="stagepick">${r >= 0 && next ? `<button type="button" class="btn sm" data-act="stage" data-id="${l.id}" data-stage="${next}">Move to ${next}</button>` : ""}
      <label class="hint">Stage <select data-stage-sel="${l.id}">${grp("Admission steps", MAIN_PATH)}${grp("Waiting", ["No Response", "Next Year"])}${grp("Close the enquiry", ["Lost", "Not Reachable", "Invalid", "Closed"])}</select></label></div>`;
}
function renderDrawer(){
  const l = db.leads.find(x => x.id === drawerId); if (!l) return closeDrawer();
  const box = $("#drawer .db"), top = box && box.dataset.k === l.id + drawerTab ? box.scrollTop : 0;
  const hist = [...l.history].reverse(), adm = l.type === "Admission";
  const nr = consecutiveNoAnswer(l);
  const docs = docList(), got = docs.filter(d => l.docs[d]).length;
  const staffOpts = ["", ...staffNames(), l.assignedTo].filter((v, i, a) => a.indexOf(v) === i);
  const slotOpts = ["", ...slotList(), l.visitTime].filter((v, i, a) => a.indexOf(v) === i);
  const sm = `class="insel"`;
  const pick = (f, ch, cur, dis) => `<select data-field="${f}" aria-label="${esc(FL[f] || f)}" ${sm} ${dis ? "disabled" : ""}>${ch.map(([a, b]) => `<option value="${esc(a)}" ${(cur || "") === a ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`;
  const yn = [["", "Not asked"], ["Yes", "Yes"], ["No", "No"]];
  const at = drawerList.indexOf(l.id), miss = missingOf(l), heat = heatOf(l);
  const tabs = DRAWER_TABS.filter(t => adm || t[0] !== "admission");
  if (!tabs.some(t => t[0] === drawerTab)) drawerTab = "overview";
  const body = {
    overview: () => `
    ${isOverdue(l) ? overdueBanner(l, false) : ""}
    ${nr >= 3 && isOpen(l) ? `<div class="warnbox">${nr} unanswered attempts in a row. Consider marking as <b>Not Reachable</b>.</div>` : ""}
    ${possibleDups(l).map(({ x, why }) => `<div class="warnbox">Possible duplicate – ${esc(why)}: <b>${displayName(x)}</b> · ${esc(fmtPhone(x.phone) || x.phoneRaw)} · ${esc(x.stage)} · enquired ${fmtDate(x.date)}
      <div class="acts" style="margin-top:6px"><button class="btn sm" data-act="open" data-id="${x.id}">Open it</button>${can("delete") ? `<button class="btn sm primary" data-act="merge" data-id="${l.id}" data-other="${x.id}">Merge into this one</button>` : ""}${can("edit") ? `<button class="btn sm" data-act="not-dup" data-id="${l.id}" data-other="${x.id}">Not the same family</button>` : ""}</div>
      ${can("delete") ? "" : `<div class="hint">Ask a Manager or the Admin to merge them.</div>`}</div>`).join("")}
    ${can("stuAdd") && waitingKids(l).length ? `<div class="note"><b>Confirmed.</b> Next step: add to Students. The seat then moves from Confirmed to Students.<div class="acts" style="margin-top:8px">${enrolBtns(l, waitingKids(l), "sm primary")}</div></div>` : ""}
    <div class="note">${lastContactLine(l)}</div>
    ${miss.length && can("edit") ? `<div class="missing"><span class="hint">Still to ask:</span> ${miss.map(([f, lab]) => `<button type="button" class="fchip" data-act="edit" data-id="${l.id}" data-focus="${f}">+ ${lab}</button>`).join("")}</div>` : ""}
    <dl class="kv">
      <dt>Children</dt><dd>${l.children.length ? l.children.map(c => `${esc(c.name || "—")}${c.cls ? ` <span class="tag">${esc(c.cls)}</span>` : ""}`).join("<br>") : "—"}</dd>
      ${!adm ? `<dt>Follow-up</dt><dd class="muted">Not needed – ${esc(l.type)} enquiry${isOpen(l) && l.type === "Job" ? " (send the HR reply)" : ""}</dd>` : `
      <dt>Next follow-up</dt><dd>${isOpen(l) ? `<input type="date" value="${l.nextFollowUp || ""}" data-field="nextFollowUp" ${fuMin()} ${sm} aria-label="Next follow-up">${isOverdue(l) ? "" : l.nextFollowUp ? ` <button class="btn sm" data-act="resched" data-days="none" data-id="${l.id}">Not scheduled</button>` : ` <span class="muted">Not scheduled</span>`}` : followLabel(l)}</dd>
      <dt>Visit</dt><dd><input type="date" value="${l.visitDate || ""}" data-field="visitDate" ${sm} aria-label="Visit date"> ${pick("visitTime", slotOpts.map(v => [v, v || "Any time"]), l.visitTime)}</dd>`}
      <dt>Assigned to</dt><dd>${pick("assignedTo", staffOpts.map(v => [v, v || "Unassigned"]), l.assignedTo, !can("assign"))}</dd>
      ${l.notes ? `<dt>Notes</dt><dd style="white-space:pre-wrap">${esc(l.notes)}</dd>` : ""}
    </dl>
    <h3>Stage</h3>${stagePanel(l)}`,
    history: () => `
    ${can("edit") ? `<div class="qnote"><label class="flabel" for="qnote">Quick note</label><textarea id="qnote" placeholder="Saved with today's date. The follow-up date stays the same.">${esc(noteDraft[l.id] || "")}</textarea><button class="btn sm" data-act="note-save" data-id="${l.id}">Save note</button></div>` : ""}
    ${hist.length ? `<ul class="timeline">${hist.map(h => `<li><div class="when">${fmtDate(h.date)}${h.channel ? ` · ${esc(h.channel)}` : ""}${h.outcome ? ` · <b>${esc(h.outcome)}</b>` : ""}${h.stageTo && h.stageTo !== h.stageFrom && h.kind !== "stage" ? ` · → ${esc(h.stageTo)}` : ""}${h.by ? ` · ${esc(h.by)}` : ""}${mayHist(h) ? ` <button class="linkbtn" data-act="hist-edit" data-id="${l.id}" data-h="${esc(h.id)}">Edit</button>` : ""}</div>${h.note ? `<div>${esc(h.note)}</div>` : ""}</li>`).join("")}</ul>` : `<div class="empty">Nothing recorded yet</div>`}`,
    admission: () => `
    ${typeof enrolPanel === "function" ? enrolPanel(l) : ""}
    <dl class="kv">
      <dt>Assessment</dt><dd><input type="date" value="${l.assessmentDate || ""}" data-field="assessmentDate" ${sm} aria-label="Assessment date"></dd>
      <dt>Documents</dt><dd><div class="hint" style="margin-bottom:4px">${got} of ${docs.length} received</div>${docs.map(d => `<label class="docck"><input type="checkbox" data-doc="${esc(d)}" ${l.docs[d] ? "checked" : ""}> ${esc(d)}</label>`).join("")}
        ${got < docs.length && l.phone && db.settings.tpl["Documents pending"] ? `<button class="btn sm wa" data-act="wa" data-id="${l.id}" data-tpl="Documents pending" style="margin-top:6px">Ask for the missing ${docs.length - got}</button>` : ""}</dd>
      <dt>Fee paid</dt><dd><input type="date" value="${l.feePaidDate || ""}" data-field="feePaidDate" ${sm} aria-label="Fee paid date"> ${can("leadFee") ? `<input type="text" inputmode="decimal" placeholder="${esc(db.settings.currency)} amount" value="${esc(l.feeAmount)}" data-field="feeAmount" ${sm} style="width:120px" aria-label="Fee amount">` : ""}</dd>
    </dl>`,
    details: () => `
    <dl class="kv">
      ${adm ? `<dt>Sibling at school</dt><dd>${pick("sibling", yn, l.sibling)}${l.siblingInfo ? ` ${esc(l.siblingInfo)}` : ""}</dd>` : ""}
      <dt>Transport</dt><dd>${pick("transport", yn, l.transport)}</dd>
      <dt>Area</dt><dd>${esc(l.location) || "—"}</dd>
      <dt>Academic year</dt><dd>${esc(l.academicYear) || "—"}</dd>
      <dt>Email</dt><dd>${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : "—"}</dd>
      <dt>Source</dt><dd>${esc(l.source) || "—"}${l.campaign ? ` · <span class="tag">${esc(l.campaign)}</span>` : ""}</dd>
      <dt>Enquired</dt><dd>${fmtDate(l.date)}</dd>
    </dl>
    ${can("delete") ? `<div style="margin-top:20px"><button class="btn danger sm" data-act="delete" data-id="${l.id}">Delete enquiry</button></div>` : ""}`
  };
  $("#drawer").innerHTML = `
  <div class="dh">${avatar(l, true)}<div style="flex:1;min-width:0"><div class="dname">${displayName(l)}</div>
    <div class="hint">${esc(fmtPhone(l.phone) || l.phoneRaw)}${l.phone ? ` <button type="button" class="linkbtn" data-act="copy-phone" data-id="${l.id}">Copy</button>` : ""}</div>
    <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">${chip(l.stage)} ${heat ? `<button type="button" class="heat ${heat.toLowerCase()} heatbtn" data-act="score-why" aria-expanded="${drawerWhy}">${heat} – why?</button>` : ""} ${!adm ? `<span class="tag">${esc(l.type)}</span>` : ""}${l.lostReason && !isOpen(l) ? `<span class="tag">${esc(l.lostReason)}</span>` : ""}</div></div>
    ${drawerList.length > 1 && at >= 0 ? `<span class="dstep"><button class="x" data-act="drawer-step" data-d="-1" ${at === 0 ? "disabled" : ""} aria-label="Previous family">‹</button><span class="hint">${at + 1}/${drawerList.length}</span><button class="x" data-act="drawer-step" data-d="1" ${at === drawerList.length - 1 ? "disabled" : ""} aria-label="Next family">›</button></span>` : ""}
    <button class="x" data-act="close-drawer" aria-label="Close">×</button></div>
  ${drawerWhy && heat ? `<div class="why"><b>${heat}: ${scoreOf(l)} points</b> <span class="hint">(Hot from 45, Warm from 20)</span><ul>${scoreParts(l).map(([t, n]) => `<li><span>${esc(t)}</span><b>${n > 0 ? "+" : "−"}${Math.abs(n)}</b></li>`).join("")}</ul></div>` : ""}
  <div class="dacts">${isMobile() ? `<button class="btn sm" data-act="edit" data-id="${l.id}">Edit</button>${adm ? `<button class="btn sm" data-act="book" data-id="${l.id}">Book visit</button>` : ""}` : `
      ${l.phone ? `<a class="btn" href="tel:+${l.phone}" data-act="call" data-id="${l.id}">Call</a><button class="btn wa" data-act="wa" data-id="${l.id}">WhatsApp</button>` : ""}
      <button class="btn primary" data-act="log" data-id="${l.id}">Log follow-up</button>
      ${adm ? `<button class="btn" data-act="book" data-id="${l.id}">Book visit</button>` : ""}
      <button class="btn" data-act="edit" data-id="${l.id}">Edit</button>`}</div>
  <nav class="sectabs dtabs" aria-label="Enquiry sections">${tabs.map(([k, t]) => `<button type="button" data-act="drawer-tab" data-tab="${k}" ${k === drawerTab ? 'aria-current="page"' : ""}>${t}${k === "history" && hist.length ? `<span class="cnt">${hist.length}</span>` : ""}</button>`).join("")}</nav>
  <div class="db" data-k="${l.id + drawerTab}">${body[drawerTab]()}</div>
  ${isMobile() ? `<div class="dfoot">
    ${l.phone ? `<a class="btn" href="tel:+${l.phone}" data-act="call" data-id="${l.id}">${ICON.call} Call</a><button class="btn wa" data-act="wa" data-id="${l.id}">${ICON.wa} WhatsApp</button>` : ""}
    <button class="btn primary" data-act="log" data-id="${l.id}">Log</button></div>` : ""}`;
  if (top) $("#drawer .db").scrollTop = top;
}

/* =====================================================================
   DIALOGS
   ===================================================================== */
const dlg = $("#dlg");
// typed text is never thrown away without asking
let dlgDirty = false;
const typedIn = e => { if (e.target.type !== "search" && (e.target.closest("form") || e.target.tagName === "TEXTAREA" || /(^| )br-/.test(e.target.className))) dlgDirty = true; };
dlg.addEventListener("input", typedIn); dlg.addEventListener("change", typedIn);
function leaveDialog(){ if (dlgDirty && !confirm("Close without saving? What you entered here will be lost.")) return false; dlgDirty = false; return true; }
dlg.addEventListener("cancel", e => { if (!leaveDialog()) e.preventDefault(); });
window.addEventListener("beforeunload", e => { if (dlg.open && dlgDirty || Object.values(noteDraft).some(x => x.trim()) || $("#nosave")) { e.preventDefault(); e.returnValue = ""; } });
function showDialog(html){ dlgDirty = false; dlg.classList.remove("wide"); dlg.innerHTML = html; if (!dlg.open) { pushOverlay("dlg"); dlg.showModal(); } }
function closeDialog(){ dlgDirty = false; if (dlg.open) dlg.close(); }
dlg.addEventListener("close", () => { dlg.classList.remove("wide"); popOverlay("dlg"); });
const opts = (arr, cur) => arr.map(x => `<option ${x === cur ? "selected" : ""}>${esc(x)}</option>`).join("");
const kidRow = (k = {}) => `<div class="kid" data-kid="${esc(k.id || uid())}"><input type="text" placeholder="Child's name" value="${esc(k.name)}" class="kid-n" aria-label="Child's name"><input type="text" placeholder="Class" list="dl-classes" value="${esc(k.cls)}" class="kid-c" aria-label="Class"><button type="button" class="x" data-act="rm-kid" title="Remove">×</button></div>`;

function leadForm(id, pre){
  const l = id ? db.leads.find(x => x.id === id) : null;
  const s = db.settings, t = todayISO();
  const v = l || Object.assign({ date: t, type: "Admission", stage: "New", nextFollowUp: t, academicYear: s.academicYear, source: "", campaign: "", transport: "",
    assignedTo: focusName() || staffNames()[0] || "", children: [{}], name: "", email: "", location: "", notes: "", visitDate: "", visitTime: "" }, pre || {});
  const kids = v.children && v.children.length ? v.children : [{}];
  const sources = [...new Set([...list(s.sources), v.source].filter(Boolean))];
  const staffL = [...new Set(["", ...staffNames(), v.assignedTo || ""])];
  showDialog(`<form method="dialog" id="leadform" novalidate>
  <div class="dlg-h"><b>${l ? "Edit enquiry" : "New admission enquiry"}</b><button type="button" class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form">
    <label>Phone / WhatsApp *<input type="tel" name="phone" required value="${esc(l ? (fmtPhone(l.phone) || l.phoneRaw) : (pre && pre.phone) || "")}" placeholder="05X XXX XXXX"></label>
    <label>Enquiry date<input type="date" name="date" value="${v.date}"></label>
    <div class="full" id="dupwarn"></div>
    <label>Parent / contact name<input type="text" name="name" value="${esc(v.name)}"></label>
    <label>Email<input type="email" name="email" value="${esc(v.email)}"></label>
    <div class="full"><span class="flabel">Children</span><div id="kids">${kids.map(kidRow).join("")}</div>
      <button type="button" class="btn sm" data-act="add-kid" style="margin-top:6px">+ Add child</button><datalist id="dl-classes">${list(s.classes).map(c => `<option value="${esc(c)}">`).join("")}</datalist></div>
    <label>Academic year<input type="text" name="academicYear" value="${esc(v.academicYear)}"></label>
    <label>Location / area<input type="text" name="location" value="${esc(v.location)}"></label>
    <label class="adm-only">Sibling already at our school?<select name="sibling">${[["", "Not asked"], ["Yes", "Yes"], ["No", "No"]].map(([a, b]) => `<option value="${a}" ${(v.sibling || "") === a ? "selected" : ""}>${b}</option>`).join("")}</select></label>
    <label class="adm-only">Sibling's name &amp; class<input type="text" name="siblingInfo" value="${esc(v.siblingInfo)}" placeholder="e.g. Aisha, G3"></label>
    <label>Transport needed?<select name="transport">${[["", "Not asked"], ["Yes", "Yes"], ["No", "No"]].map(([a, b]) => `<option value="${a}" ${v.transport === a ? "selected" : ""}>${b}</option>`).join("")}</select></label>
    <label>Source<select name="source"><option value=""></option>${opts(sources, v.source)}</select></label>
    <label>Campaign<input type="text" name="campaign" value="${esc(v.campaign)}" list="dl-camp2" placeholder="optional"><datalist id="dl-camp2">${campaignList().map(c => `<option value="${esc(c)}">`).join("")}</datalist></label>
    <label>Enquiry type<select name="type">${opts(["Admission", "Job", "Other"], v.type)}</select></label>
    <label>Assigned to<select name="assignedTo" ${can("assign") ? "" : "disabled"}>${staffL.map(x => `<option value="${esc(x)}" ${x === (v.assignedTo || "") ? "selected" : ""}>${esc(x) || "Unassigned"}</option>`).join("")}</select></label>
    <label>Stage<select name="stage">${opts(STAGE_NAMES, v.stage)}</select></label>
    <div class="full adm-only" id="odwarn">${l && isOverdue(l) ? overdueBanner(l, true) : ""}</div>
    <label class="adm-only">Next follow-up<input type="date" name="nextFollowUp" value="${v.nextFollowUp || ""}" ${fuMin()}>
      <span class="quick">${RESCHED.map(([d, lab]) => `<button type="button" class="btn sm" data-act="fresched" data-days="${d}">${lab}</button>`).join("")}</span>
      <span class="hint" id="fu-state" style="font-weight:500"></span></label>
    <label class="adm-only">Visit date<input type="date" name="visitDate" value="${v.visitDate || ""}"></label>
    <label class="adm-only">Visit time<select name="visitTime">${["", ...slotList()].map(x => `<option value="${esc(x)}" ${x === (v.visitTime || "") ? "selected" : ""}>${esc(x) || "Any time"}</option>`).join("")}</select></label>
    <div class="full" id="fuwarn"></div>
    <div class="full" id="typenote"></div>
    <label class="full">Notes / requirements<textarea name="notes" placeholder="Curriculum preference, siblings, fee questions…">${esc(v.notes)}</textarea></label>
    <div class="full" id="jobwarn"></div>
  </div></div>
  <div class="dlg-f"><button type="button" class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" type="submit">${l ? "Save changes" : "Save enquiry"}</button></div>
  </form>`);
  const f = $("#leadform");
  const checkDup = () => {
    const p = normPhone(f.phone.value); const d = p && db.leads.find(x => x.phone === p && x.id !== id);
    if (d) { $("#dupwarn").innerHTML = `<div class="warnbox">This number already exists: <b>${displayName(d)}</b> (${esc(d.stage)}, enquired ${fmtDate(d.date)}). <a href="#" data-act="open-dup" data-id="${d.id}">Open existing</a>${!id ? ` · or save to add as a repeat enquiry on that record.` : ""}</div>`; return; }
    // the same family under another number: child's name, email, or parent name + class
    const me = { name: f.name.value, email: f.email.value.trim(), children: [...f.querySelectorAll(".kid")].map(r => ({ name: r.querySelector(".kid-n").value, cls: normCls(r.querySelector(".kid-c").value) })) };
    const s2 = db.leads.find(x => x.id !== id && !(l && (l.notDup || []).includes(x.id)) && dupReason(me, x));
    $("#dupwarn").innerHTML = s2 ? `<div class="warnbox">Possibly the same family (${esc(dupReason(me, s2))}) under another number: <b>${displayName(s2)}</b> · ${esc(fmtPhone(s2.phone))} · ${esc(s2.stage)}. <a href="#" data-act="open-dup" data-id="${s2.id}">Open it</a>${!id ? " · if it is, add this number to that record's notes instead." : ""}</div>` : "";
  };
  const checkJob = () => {
    const isJ = f.type.value === "Admission" && isJobText([f.notes.value, f.name.value].join(" "));
    $("#jobwarn").innerHTML = isJ ? `<div class="warnbox">This looks like a <b>job enquiry</b>. <a href="#" data-act="mark-job">Mark as job enquiry</a></div>` : "";
  };
  f.phone.addEventListener("input", checkDup); f.name.addEventListener("change", checkDup); f.email.addEventListener("change", checkDup); $("#kids").addEventListener("change", checkDup); f.notes.addEventListener("input", checkJob); f.name.addEventListener("input", checkJob); f.type.addEventListener("change", checkJob);
  checkDup(); checkJob();
  const checkPast = wirePastCheck(f.nextFollowUp, $("#fuwarn"));
  // job / other enquiries need no follow-up date or visit
  const syncType = () => {
    const adm = f.type.value === "Admission";
    f.querySelectorAll(".adm-only").forEach(e => { e.style.display = adm ? "" : "none"; });
    $("#typenote").innerHTML = adm ? "" : `<div class="note">${f.type.value === "Job" ? "Job enquiries need no follow-up date – just send the <b>HR reply</b> from the Job enquiries page." : "Other enquiries need no follow-up date."}</div>`;
  };
  const fuState = () => { $("#fu-state").textContent = f.nextFollowUp.value ? "" : "Not scheduled – it will show under Follow-ups → To schedule, never as overdue."; };
  f.type.addEventListener("change", syncType); f.nextFollowUp.addEventListener("input", fuState); f.nextFollowUp.addEventListener("change", fuState);
  syncType(); fuState();
  if (pre && typeof markFound === "function") markFound(f, pre);
  setTimeout(() => f.phone.focus(), 30);
  // choosing a visit date is booking a visit
  f.visitDate.addEventListener("change", () => { if (f.visitDate.value && f.visitDate.value >= t && (RANK[f.stage.value] ?? 0) < 3 && !CLOSED.has(f.stage.value)) f.stage.value = "Visit Scheduled"; });
  // only what was changed in this form is written, so a colleague's change to another field stays
  const snap = () => Object.assign(Object.fromEntries(new FormData(f).entries()), { children: [...f.querySelectorAll(".kid")].map(r => [r.dataset.kid, r.querySelector(".kid-n").value.trim(), normCls(r.querySelector(".kid-c").value)]).filter(k => k[1] || k[2]) });
  const first = snap();
  f.addEventListener("submit", e => {
    e.preventDefault();
    if (l && !db.leads.includes(l)) { alert("Someone else deleted this enquiry while you had it open. Copy what you typed if you still need it."); return; }
    const fd = Object.fromEntries(new FormData(f).entries());
    const phone = normPhone(fd.phone);
    if (!phone) { toast("Please enter a phone number"); f.phone.focus(); return; }
    const followed = fd.type === "Admission" && !CLOSED.has(fd.stage);
    if (followed && l && isOverdue(l) && fd.nextFollowUp === l.nextFollowUp) {
      toast("This enquiry is overdue – choose a new follow-up date or “Not scheduled”"); $("#odwarn").scrollIntoView({ block: "center" }); $("#odwarn .warnbox")?.classList.add("pulse"); return;
    }
    if (followed && pastBlocked(fd.nextFollowUp)) { checkPast(); toast(PAST_MSG); f.nextFollowUp.focus(); return; }
    const children = [...f.querySelectorAll(".kid")].map(r => ({ id: r.dataset.kid, name: r.querySelector(".kid-n").value.trim(), cls: normCls(r.querySelector(".kid-c").value) })).filter(k => k.name || k.cls);
    const now = new Date().toISOString();
    let created = null, show = "";
    const data = { date: fd.date || t, name: fd.name.trim(), email: fd.email.trim(), phone, phoneRaw: fd.phone.trim(), children, academicYear: fd.academicYear.trim(),
      location: fd.location.trim(), transport: fd.transport, source: fd.source, campaign: fd.campaign.trim(), type: fd.type,
      sibling: fd.type === "Admission" ? fd.sibling : "", siblingInfo: fd.type === "Admission" && fd.sibling === "Yes" ? fd.siblingInfo.trim() : "",
      assignedTo: can("assign") ? fd.assignedTo : (l ? l.assignedTo : meName()),
      nextFollowUp: followed ? fd.nextFollowUp : "", visitDate: fd.type === "Admission" ? fd.visitDate : "", visitTime: fd.type === "Admission" ? fd.visitTime : "", notes: fd.notes.trim() };
    if (l) {
      const to = fd.stage === first.stage ? l.stage : fd.stage, now2 = snap(), typeNew = fd.type !== first.type || fd.stage !== first.stage || fd.sibling !== first.sibling;
      for (const k of Object.keys(data)) { const src = k === "phoneRaw" ? "phone" : k; if (J(now2[src]) === J(first[src]) && !(typeNew && ["nextFollowUp", "visitDate", "visitTime", "sibling", "siblingInfo"].includes(k))) delete data[k]; }
      const what = logDiff_("lead", l, Object.assign({}, l, data));
      if (what || Object.keys(data).length) { if (what) logAct("Enquiry edited", l, what); Object.assign(l, data); touch(l); }
      if (to !== l.stage) {
        if (to === "Lost") { save(); render(); lostReasonForm([l.id], r => changeStage(l, "Lost", { reason: r })); return; }
        changeStage(l, to, { silent: true });
      }
    } else {
      const dup = db.leads.find(x => x.phone === phone);
      if (dup) {
        repeatEnquiry(dup, data); show = dup.id;
      } else {
        const nl = migrateLead(Object.assign({ id: uid(), createdAt: (pre && pre._at) || now, stage: fd.stage, history: [{ id: uid(), at: now, date: data.date, kind: "note", by: meName(), note: pre && pre._found ? "Enquiry captured from a pasted message" : "Enquiry captured" }] }, data));
        db.leads.push(nl); touch(nl); show = nl.id; created = nl;
        logAct("Enquiry added", nl, [classesOf(nl), nl.source, nl.assignedTo ? "\u2192 " + nl.assignedTo : ""].filter(Boolean).join(" · "));
      }
    }
    save(); closeDialog(); render(); if (show) openLater(show);
    toast(l ? "Saved" : created ? "Enquiry added" : "Added to the family that is already in the list");
    const seatOf = l || created; if (seatOf && ["Fee Paid", "Admitted"].includes(seatOf.stage) && (!l || first.stage !== l.stage)) { setTimeout(() => offerStudent(seatOf), 250); return; }
    if (created && created.phone && !CLOSED.has(created.stage) && typeof offerFirstReply === "function") setTimeout(() => offerFirstReply(created), 250);
  });
}

function logForm(id, channel){
  const l = db.leads.find(x => x.id === id); if (!l) return;
  const t = todayISO();
  const nr = consecutiveNoAnswer(l);
  showDialog(`<form method="dialog" id="logform" novalidate>
  <div class="dlg-h"><b>Log follow-up · ${displayName(l)}</b><button type="button" class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form">
    <label>Date<input type="date" name="date" value="${t}"></label>
    <label>Channel<select name="channel">${CHANNELS.map(c => `<option ${c === (channel || "Call") ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    <label class="full">Outcome<select name="outcome">${OUTCOMES.map(o => `<option>${o}</option>`).join("")}</select></label>
    <label class="full">What was discussed?<textarea name="note" placeholder="e.g. Interested in KG1, wants fee details, will visit Saturday"></textarea></label>
    <label>Move to stage<select name="stage">${STAGE_NAMES.map(s => `<option ${s === l.stage ? "selected" : ""}>${s}</option>`).join("")}</select></label>
    <label id="lr-wrap" style="display:none">Lost reason<select name="lostReason"><option value=""></option>${opts(list(db.settings.lostReasons), l.lostReason)}</select></label>
    <label>Visit date<input type="date" name="visitDate" value="${l.visitDate || ""}"></label>
    <label>Visit time<select name="visitTime">${["", ...slotList()].map(x => `<option value="${esc(x)}" ${x === (l.visitTime || "") ? "selected" : ""}>${esc(x) || "Any time"}</option>`).join("")}</select></label>
    <div class="full" id="slotwarn"></div>
    ${l.type === "Admission" ? `<label class="full">Next follow-up<input type="date" name="next" value="${addDays(t, 2)}" ${fuMin()}>
      <div class="quick">${[[1, "Tomorrow"], [2, "+2 days"], [3, "+3 days"], [7, "1 week"], [30, "1 month"]].map(([n, lab]) => `<button type="button" class="btn sm" data-act="qnext" data-days="${n}">${lab}</button>`).join("")}<button type="button" class="btn sm" data-act="qnext" data-days="">Not scheduled</button></div></label>`
      : `<input type="hidden" name="next" value=""><div class="full note">${esc(l.type)} enquiries need no follow-up date.</div>`}
    <div class="full" id="fuwarn"></div>
    <div class="full">${nr >= 2 ? `<div class="warnbox">${nr} unanswered attempts so far. If this one is also unanswered, consider <b>Not Reachable</b>.</div>` : ""}</div>
  </div></div>
  <div class="dlg-f"><button type="button" class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" type="submit">Save follow-up</button></div>
  </form>`);
  const f = $("#logform");
  const lrSync = () => { $("#lr-wrap").style.display = f.stage.value === "Lost" ? "" : "none"; };
  const slotSync = () => {
    const d = f.visitDate.value, tm = f.visitTime.value, cap = +db.settings.slotCapacity || 1;
    const n = d && tm ? slotLoad(d, tm, l.id) : 0;
    $("#slotwarn").innerHTML = d && tm && n >= cap ? `<div class="warnbox">${fmtDate(d)} ${esc(tm)} already has ${n} famil${n === 1 ? "y" : "ies"} booked (limit ${cap}).</div>` : (d && !db.settings.visitDays.includes(dowOf(d)) ? `<div class="warnbox">${DOW[dowOf(d)]} is not a visit day.</div>` : "");
  };
  const sync = () => {
    const o = f.outcome.value, st = l.stage;
    if (NO_ANSWER.has(o)) { if (["New", "Contacted"].includes(st)) f.stage.value = "No Response"; f.next.value = addDays(t, 1); }
    else if (o === "Answered") { if (["New", "No Response"].includes(st)) f.stage.value = "Contacted"; f.next.value = addDays(t, 3); }
    else if (o === "Wrong number") { f.stage.value = "Invalid"; f.next.value = ""; }
    else if (o === "Visited campus") { f.stage.value = "Visited"; f.visitDate.value = f.date.value; f.next.value = addDays(t, 2); }
    else if (o === "Message sent") { f.next.value = addDays(t, 2); }
    lrSync();
  };
  f.outcome.addEventListener("change", sync);
  f.stage.addEventListener("change", () => {
    if (CLOSED.has(f.stage.value)) f.next.value = "";
    if (f.stage.value === "Visit Scheduled" && !f.visitDate.value) f.visitDate.focus();
    lrSync();
  });
  f.visitDate.addEventListener("change", () => { slotSync(); if (f.visitDate.value && (RANK[f.stage.value] ?? 0) < 3 && !CLOSED.has(f.stage.value)) f.stage.value = "Visit Scheduled"; });
  f.visitTime.addEventListener("change", slotSync);
  const first = { stage: f.stage.value, visitDate: f.visitDate.value, visitTime: f.visitTime.value };
  if (channel === "WhatsApp") { f.outcome.value = "Message sent"; sync(); }
  const checkPast = wirePastCheck(f.next, $("#fuwarn"));
  f.addEventListener("submit", e => {
    e.preventDefault();
    if (!CLOSED.has(f.stage.value) && pastBlocked(f.next.value)) { checkPast(); toast(PAST_MSG); f.next.focus(); return; }
    const fd = Object.fromEntries(new FormData(f).entries());
    if (fd.stage === "Lost" && !fd.lostReason) { toast("Please choose why this lead was lost"); f.lostReason.focus(); return; }
    if (!db.leads.includes(l)) { alert("Someone else deleted this enquiry while you had it open. Copy what you typed if you still need it."); return; }
    const now = new Date().toISOString();
    if (fd.stage === first.stage) fd.stage = l.stage;              // not chosen here: keep what a colleague may have set meanwhile
    if (fd.visitDate === first.visitDate) fd.visitDate = l.visitDate; if (fd.visitTime === first.visitTime) fd.visitTime = l.visitTime;
    logAct("Follow-up logged", l, [fd.channel, fd.outcome, fd.stage !== l.stage ? `${l.stage} \u2192 ${fd.stage}` : "", fd.visitDate !== l.visitDate ? `visit ${fd.visitDate ? fmtDate(fd.visitDate) : "removed"}` : "", fd.next && fd.next !== l.nextFollowUp ? `next ${fmtDate(fd.next)}` : "", fd.note.trim().slice(0, 300)].filter(Boolean).join(" · "));
    l.history.push({ id: uid(), at: now, date: fd.date || t, kind: "followup", channel: fd.channel, outcome: fd.outcome, note: fd.note.trim(), stageFrom: l.stage, stageTo: fd.stage, by: meName() });
    if (fd.stage === "Lost") l.lostReason = fd.lostReason; else if (!CLOSED.has(fd.stage)) l.lostReason = "";
    if (fd.stage === "Not Reachable" && !l.lostReason) l.lostReason = "No response";
    if (fd.stage === "Fee Paid" && !l.feePaidDate) l.feePaidDate = fd.date || t;
    l.stage = fd.stage; l.visitDate = fd.visitDate; l.visitTime = fd.visitTime; l.nextFollowUp = CLOSED.has(fd.stage) || l.type !== "Admission" ? "" : fd.next;
    touch(l); save(); closeDialog(); render();
    toast(l.nextFollowUp ? `Logged · next follow-up ${fmtDate(l.nextFollowUp)}` : "Logged");
  });
}

// an entry of the history: your own, or anybody's for people who may delete enquiries. Stage changes stay as they are
const mayHist = h => !!h.id && h.kind !== "stage" && can("edit") && (!h.by || h.by === meName() || can("delete"));
function histForm(id, hid){
  const l = db.leads.find(x => x.id === id), h = l && l.history.find(x => x.id === hid); if (!h || !mayHist(h)) return; const call = h.kind === "followup";
  formDialog(call ? "Edit follow-up" : "Edit note", `${field("Date *", "date", h.date, { type: "date", full: !call })}${call ? pickF("How", "channel", [...new Set([...CHANNELS, h.channel].filter(Boolean))], h.channel) + pickF("Result", "outcome", [...new Set([...OUTCOMES, h.outcome].filter(Boolean))], h.outcome, { full: true }) : ""}<label class="full">Note<textarea name="note" rows="4" style="min-height:0">${esc(h.note)}</textarea></label><p class="hint full" style="margin:0">This changes only the entry. The stage and the next follow-up date of the family stay.</p>`, "Save", v => {
    const L = db.leads.find(x => x.id === id), o = L && L.history.find(x => x.id === hid); if (!o) return "Someone else deleted this while you had it open."; if (!v.date) return "Please enter the date."; if (v.date > todayISO()) return "The date can't be in the future."; if (!call && !v.note) return "Please enter the note, or press Delete.";
    const was = [fmtDate(o.date), o.channel, o.outcome, o.note].filter(Boolean).join(", "); L.history = L.history.map(x => x.id === hid ? Object.assign({}, x, { date: v.date, note: v.note }, call ? { channel: v.channel, outcome: v.outcome } : {}) : x);
    logAct(call ? "Follow-up changed" : "Note changed", L, `${was} → ${[fmtDate(v.date), v.channel, v.outcome, v.note].filter(Boolean).join(", ")}`.slice(0, 900)); touch(L); save(); closeDialog(); render(); toast("Saved");
  }, `<button type="button" class="btn danger" data-act="hist-del" data-id="${id}" data-h="${esc(hid)}">Delete</button>`);
}
function histDel(id, hid){
  const l = db.leads.find(x => x.id === id), h = l && l.history.find(x => x.id === hid); if (!h || !mayHist(h) || !confirm("Delete this entry from the history? The activity log keeps what it said.")) return; const moved = h.stageTo && h.stageTo !== h.stageFrom;
  l.history = l.history.flatMap(x => x.id !== hid ? [x] : moved ? [{ id: uid(), at: x.at, date: x.date, kind: "stage", stageFrom: x.stageFrom, stageTo: x.stageTo, by: x.by, note: `Stage: ${x.stageFrom} → ${x.stageTo}` }] : []);
  logAct(h.kind === "followup" ? "Follow-up deleted" : "Note deleted", l, [fmtDate(h.date), h.channel, h.outcome, h.note].filter(Boolean).join(", ").slice(0, 900)); touch(l); save(); closeDialog(); render(); toast("Deleted");
}
function visitCancel(id){
  const l = db.leads.find(x => x.id === id); if (!l || !l.visitDate || !confirm(`Cancel the visit of ${plainName(l)} on ${fmtDate(l.visitDate)}?`)) return; const d = `${fmtDate(l.visitDate)}${l.visitTime ? " " + l.visitTime : ""}`;
  l.visitDate = l.visitTime = ""; logAct("Visit cancelled", l, d); l.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "note", by: meName(), note: `Visit on ${d} cancelled` });
  if (l.stage === "Visit Scheduled") { changeStage(l, "Contacted", { silent: true }); l.nextFollowUp = addDays(todayISO(), 1); } touch(l); save(); closeDialog(); render(); toast("Visit cancelled");
}
function defaultTpl(l){
  if (l.type !== "Admission") return "Job reply";
  return { "Visit Scheduled": l.visitDate === addDays(todayISO(), 1) ? "Visit reminder" : "Visit confirmation", "Next Year": "Next year", "Visited": "Thank you after visit",
    "No Response": "No response", "Application": "Documents pending", "Assessment": "Documents pending", "Documents": "Documents pending" }[l.stage] || "First reply";
}
function waForm(id, tplName){
  const l = db.leads.find(x => x.id === id); if (!l) return;
  const tpls = db.settings.tpl;
  const def = tplName && tpls[tplName] ? tplName : defaultTpl(l);
  showDialog(`<div class="dlg-h"><b>WhatsApp · ${displayName(l)}</b><button class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form">
    <label class="full">Template<select id="wa-t">${Object.keys(tpls).map(k => `<option ${k === def ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
    <label class="full">Message (you can edit)<textarea id="wa-m" style="min-height:130px">${esc(fillTpl(tpls[def] || "", l))}</textarea></label>
    <p class="hint full" style="margin:0">Opens WhatsApp with this message for ${esc(fmtPhone(l.phone))}. You still press Send in WhatsApp. It is then logged as a follow-up.</p>
  </div></div>
  <div class="dlg-f"><button class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" data-act="wa-send" data-id="${l.id}">Open WhatsApp</button></div>`);
  $("#wa-t").addEventListener("change", e => { $("#wa-m").value = fillTpl(tpls[e.target.value] || "", l); });
}

function bookVisitForm(id, date, time){
  const t = todayISO();
  const pick = !id;
  const l = id && db.leads.find(x => x.id === id);
  const d0 = date || (l && l.visitDate >= t ? l.visitDate : "") || (() => { let d = addDays(t, 1); for (let i = 0; i < 14 && !db.settings.visitDays.includes(dowOf(d)); i++) d = addDays(d, 1); return d; })();
  const cands = db.leads.filter(x => x.type === "Admission" && isOpen(x)).sort((a, b) => plainName(a).localeCompare(plainName(b)));
  showDialog(`<form method="dialog" id="bookform">
  <div class="dlg-h"><b>${l && l.visitDate >= t ? "Change school visit" : "Book school visit"}${l ? ` · ${displayName(l)}` : ""}</b><button type="button" class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form">
    ${pick ? `<label class="full">Family<input type="search" id="bk-q" placeholder="Search name or phone…"><select name="lead" size="6" required style="margin-top:6px">${cands.map(x => `<option value="${x.id}">${esc(plainName(x))} · ${esc(fmtPhone(x.phone))}${classesOf(x) ? " · " + esc(classesOf(x)) : ""}</option>`).join("")}</select></label>` : ""}
    <label>Date<input type="date" name="date" value="${d0}" min="${t}" required></label>
    <label>Time<select name="time"></select></label>
    <div class="full" id="bk-warn"></div>
    <label class="full" style="flex-direction:row;align-items:center;gap:8px;font-weight:500"><input type="checkbox" name="wa" checked> Send WhatsApp confirmation after saving</label>
  </div></div>
  <div class="dlg-f">${l && l.visitDate >= t ? `<button type="button" class="btn danger" data-act="visit-del" data-id="${l.id}">Cancel this visit</button>` : ""}<button type="button" class="btn" data-act="close-dlg">${l && l.visitDate >= t ? "Close" : "Cancel"}</button><button class="btn primary" type="submit">${l && l.visitDate >= t ? "Save visit" : "Book visit"}</button></div></form>`);
  const f = $("#bookform"), cap = +db.settings.slotCapacity || 1;
  const fillTimes = () => {
    const d = f.date.value, cur = f.time.value || time || (l && l.visitTime) || "";
    f.time.innerHTML = ["", ...slotList()].map(s => { const n = d ? slotLoad(d, s, id) : 0; const full = s && n >= cap; return `<option value="${esc(s)}" ${s === cur ? "selected" : ""}>${s || "Any time"}${s ? ` (${n}/${cap}${full ? " full" : ""})` : ""}</option>`; }).join("");
    $("#bk-warn").innerHTML = d && !db.settings.visitDays.includes(dowOf(d)) ? `<div class="warnbox">${DOW[dowOf(d)]} is not a visit day.</div>` : "";
  };
  f.date.addEventListener("change", fillTimes); fillTimes();
  if (pick) $("#bk-q").addEventListener("input", e => { const q = e.target.value.toLowerCase(), qd = q.replace(/\D/g, ""); [...f.lead.options].forEach(o => { const x = db.leads.find(y => y.id === o.value); o.hidden = !!q && !(plainName(x).toLowerCase().includes(q) || (qd.length >= 3 && x.phone.includes(qd))); }); });
  f.addEventListener("submit", e => {
    e.preventDefault();
    const L = l && db.leads.includes(l) ? l : db.leads.find(x => x.id === f.lead?.value); if (!L) { toast("Choose a family"); return; }
    const d = f.date.value, tm = f.time.value;
    if (tm && slotLoad(d, tm, L.id) >= cap && !confirm("That slot is full. Book anyway?")) return;
    L.visitDate = d; L.visitTime = tm;
    logAct("Visit booked", L, `${fmtDate(d)}${tm ? " " + tm : ""}`);
    L.history.push({ id: uid(), at: new Date().toISOString(), date: t, kind: "note", by: meName(), note: `Visit booked for ${fmtDate(d)}${tm ? " " + tm : ""}` });
    if ((RANK[L.stage] ?? 0) < 3 || L.stage === "Next Year") changeStage(L, "Visit Scheduled", { silent: true });
    const before = addDays(d, -1); L.nextFollowUp = before >= t ? before : d;
    touch(L); save(); closeDialog(); render();
    toast(`Visit booked · ${fmtDate(d)}${tm ? " " + tm : ""}`);
    if (f.wa.checked && L.phone) waForm(L.id, "Visit confirmation");
  });
}

function lostReasonForm(ids, cb){
  showDialog(`<form method="dialog" id="lostform"><div class="dlg-h"><b>Why was this lead lost?</b><button type="button" class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><div class="form"><label class="full">Reason<select name="r" required><option value=""></option>${opts(list(db.settings.lostReasons), "")}</select></label>
  <p class="hint full" style="margin:0">${ids.length > 1 ? `Applies to ${ids.length} enquiries. ` : ""}Lost reasons show up in Reports, so you can see why families choose other schools.</p></div></div>
  <div class="dlg-f"><button type="button" class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" type="submit">Mark as lost</button></div></form>`);
  $("#lostform").addEventListener("submit", e => { e.preventDefault(); const r = e.target.r.value; if (!r) return; closeDialog(); cb(r); });
}

function dailyListsForm(){
  const S = staff();
  const rows = (S.length ? S : [{ name: "", phone: "", email: "" }]).map(s => {
    const L = myLists(s.name); const txt = dailyText(s.name);
    return `<tr><td><b>${esc(s.name || "Everyone")}</b><div class="hint">${L.overdue.length} overdue · ${L.today.length} today · ${L.visitsToday.length} visits</div></td>
      <td><div class="acts"><a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(s.phone, txt)}">WhatsApp${s.phone ? "" : " (choose chat)"}</a>
      ${s.email ? `<a class="btn sm" href="mailto:${esc(s.email)}?subject=${encodeURIComponent("Admission follow-ups " + fmtDate(todayISO()))}&body=${encodeURIComponent(txt)}">Email</a>` : ""}
      <button class="btn sm" data-act="copy-text" data-who="${esc(s.name)}">Copy</button></div></td></tr>`;
  }).join("");
  showDialog(`<div class="dlg-h"><b>Daily follow-up lists</b><button class="x" data-act="close-dlg">×</button></div>
  <div class="dlg-b"><p class="hint" style="margin-top:0">${syncOn() ? "With the Google Sheet connected, each staff member with an email also gets this list automatically at 7 AM." : "Send each person their list for today. Connect the Google Sheet (Settings) to email these automatically every morning."} Add phone numbers and emails in Settings → Staff.</p>
  <table class="rep">${rows}</table></div>
  <div class="dlg-f"><button class="btn" data-act="close-dlg">Close</button></div>`);
}

/* ----- bulk WhatsApp sender ----- */
function bulkStart(ids, tplName){
  const leads = ids.map(id => db.leads.find(l => l.id === id)).filter(l => l && l.phone);
  if (!leads.length) { toast("None of these have a phone number"); return; }
  const name = tplName && db.settings.tpl[tplName] ? tplName : defaultTpl(leads[0]);
  bulk = { ids: leads.map(l => l.id), i: 0, sent: 0, tplName: name, text: db.settings.tpl[name] };
  renderBulk();
}
function renderBulk(){
  const b = bulk; if (!b) return;
  while (b.i < b.ids.length && !db.leads.some(x => x.id === b.ids[b.i])) b.i++;      // deleted meanwhile
  const done = b.i >= b.ids.length;
  const l = !done && db.leads.find(x => x.id === b.ids[b.i]);
  showDialog(`<div class="dlg-h"><b>Bulk WhatsApp · ${b.ids.length} families</b><button class="x" data-act="bulk-close">×</button></div>
  <div class="dlg-b">${done ? `<p style="font-size:15px">✅ Done. ${b.sent} message${b.sent === 1 ? "" : "s"} opened and logged.</p>` : `
    <div class="form">
      <label>Template<select data-bulk-tpl>${Object.keys(db.settings.tpl).map(k => `<option ${k === b.tplName ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></label>
      <div class="progress"><span>${b.i + 1} of ${b.ids.length}</span><div class="track"><div class="fill" style="width:${b.i / b.ids.length * 100}%;background:var(--ok)"></div></div></div>
      <label class="full">Message template (placeholders are filled for each family)<textarea data-bulk-text style="min-height:90px">${esc(b.text)}</textarea></label>
      <div class="full"><span class="flabel">Next: ${displayName(l)} · ${esc(fmtPhone(l.phone))}</span><div class="last" id="bulk-prev" style="white-space:pre-wrap;margin-top:4px">${esc(fillTpl(b.text, l))}</div></div>
    </div>
    <p class="hint">WhatsApp opens one chat at a time. Press Send there, come back here, and click again for the next family.</p>`}</div>
  <div class="dlg-f">${done ? `<button class="btn primary" data-act="bulk-close">Close</button>` : `<button class="btn" data-act="bulk-skip">Skip</button><button class="btn primary wa-solid" data-act="bulk-send">Open WhatsApp for ${esc(plainName(l))}</button>`}</div>`);
}

/* ---------- notifications ---------- */
function notify(title, body){
  try { if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, icon: "icon.svg" }); } catch(e){}
}
function notifyDue(force){
  const t = todayISO();
  if (!force && local.notifiedDay === t) return;
  const L = myLists(focusName());
  const n = L.overdue.length + L.today.length;
  if (!n && !L.visitsToday.length && !force) return;
  notify(`${db.settings.schoolName}: ${n} follow-up${n === 1 ? "" : "s"} due`, `${L.overdue.length} overdue · ${L.today.length} due today · ${L.visitsToday.length} visits today`);
  local.notifiedDay = t; saveLocal();
}

/* =====================================================================
   EVENTS
   ===================================================================== */
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-act]"); if (!el) return;
  const id = el.dataset.id, act = el.dataset.act;
  const lead = id && db.leads.find(x => x.id === id);
  if (el.tagName === "A" && el.getAttribute("href") === "#") e.preventDefault();
  if (EDIT_ACTS.has(act) && !can("edit") || ADD_ACTS.has(act) && !can("leadAdd") || own(ACT_NEEDS, act) && !can(ACT_NEEDS[act])) { e.preventDefault(); toast("Your role can't do this"); return; }
  if (act === "theme") { applyTheme(el.dataset.t); return; }
  if (act === "fresched") {           // quick date buttons inside a form
    if (!can("edit") && !can("leadAdd")) return;
    const form = el.closest("form"), input = form && (form.elements.nextFollowUp || form.elements.next);
    if (!input) return;
    input.value = reschedDate(el.dataset.days);
    input.dispatchEvent(new Event("input")); input.dispatchEvent(new Event("change"));
    const od = form.querySelector("#odwarn"); if (od && od.innerHTML) od.innerHTML = `<div class="note">New follow-up: <b>${input.value ? fmtDate(input.value) : "Not scheduled"}</b> – save to keep it.</div>`;
    return;
  }
  if (act === "resched") {            // quick buttons on cards and in the details panel – saved at once
    if (!can("edit")) { toast("Your role is view-only"); return; }
    const l = db.leads.find(x => x.id === el.dataset.id); if (!l) return;
    const nd = reschedDate(el.dataset.days);
    logAct("Follow-up rescheduled", l, `${l.nextFollowUp ? fmtDate(l.nextFollowUp) : "Not scheduled"} → ${nd ? fmtDate(nd) : "Not scheduled"}`);
    l.nextFollowUp = nd; touch(l); save(); render();
    toast(nd ? `Follow-up set for ${fmtDate(nd)}` : "Marked Not scheduled – it's in Follow-ups → To schedule");
    return;
  }
  if (typeof pasteAction === "function" && pasteAction(act, el)) return;
  if (typeof reportAction === "function" && reportAction(act, el)) return;
  if (roleAction(act, el) || voucherAction(act, el)) return;
  if (act.startsWith("share-")) { shareAction(act); return; }
  if (dailyAction(act, el) || learnAction(act, el) || examAction(act, el) || okayAction(act, el) || stockAction(act, el)) return;
  if (typeof schoolAction === "function" && schoolAction(act, el)) return;
  switch (act) {
    case "nav": ui.view = el.dataset.view;
      if (ui.view === "followups") { ui.fuTab = el.dataset.fu || ""; if (el.dataset.fu) clearFilters("fu_", FILTER_KEYS); }
      closeDrawer(); render(); window.scrollTo(0, 0); break;
    case "goto": clearFilters("", FILTER_KEYS); ui.leadTab = "all"; Object.assign(ui, JSON.parse(el.dataset.f));
      if (el.dataset.period != null && ui.range !== "all") ui.from = db.leads.filter(inRange).map(l => l.date).sort()[0] || todayISO();   // the list covers the same period as the tile
      ui.view = "leads"; render(); break;
    case "new": leadForm(); break;
    case "edit": leadForm(id);
      if (el.dataset.focus) { const f = el.dataset.focus === "kids" ? $("#kids .kid-c") : $("#leadform").elements[el.dataset.focus]; if (f) { f.scrollIntoView({ block: "center" }); f.focus(); } }
      break;
    case "drawer-tab": drawerTab = el.dataset.tab; renderDrawer(); $("#drawer [aria-current=page]")?.focus(); break;
    case "drawer-step": drawerStep(+el.dataset.d); break;
    case "score-why": drawerWhy = !drawerWhy; renderDrawer(); $("#drawer .heatbtn")?.focus(); break;
    case "copy-phone": navigator.clipboard?.writeText("+" + lead.phone).then(() => toast("Number copied"), () => toast("Could not copy")); break;
    case "note-save": {
      const note = $("#qnote").value.trim(); if (!note) { toast("Write a note first"); $("#qnote").focus(); break; }
      lead.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "note", by: meName(), note });
      delete noteDraft[id]; logAct("Note added", lead, note.slice(0, 500)); touch(lead); save(); render(); toast("Note saved"); break; }
    case "open": openDrawer(id); break;
    case "open-dup": if (leaveDialog()) { closeDialog(); openLater(id); } break;
    case "merge": {
      const other = db.leads.find(x => x.id === el.dataset.other); if (!other || !can("delete")) break;
      if (!confirm(`Merge ${plainName(other)} (${fmtPhone(other.phone)}) into ${plainName(lead)}?\n\nIts children, history, notes and documents move here and the duplicate record is deleted. The duplicate can be brought back in Settings → Data.`)) break;
      mergeLeads(lead, other); render(); openDrawer(lead.id); toast("Merged"); break; }
    case "not-dup": {
      const other = db.leads.find(x => x.id === el.dataset.other); if (!other) break;
      lead.notDup = [...(lead.notDup || []), other.id]; logAct("Marked as different family", lead, plainName(other));
      touch(lead); save(); renderDrawer(); break; }
    case "close-drawer": closeDrawer(); break;
    case "close-dlg": if (leaveDialog()) closeDialog(); break;
    case "log": logForm(id); break;
    case "call": setTimeout(() => logForm(id, "Call"), 400); break;
    case "wa": waForm(id, el.dataset.tpl); break;
    case "wa-send": {
      const msg = $("#wa-m").value, tplName = $("#wa-t").value;
      if (tplName === "Visit reminder" && lead.visitDate) { lead.visitReminded = lead.visitDate; touch(lead); save(); }
      window.open(waLink(lead.phone, msg), "_blank", "noopener");
      closeDialog();
      if (tplName === "Job reply" && lead.type !== "Admission") {
        lead.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "followup", channel: "WhatsApp", outcome: "Message sent", note: "HR reply sent", by: meName() }); logAct("WhatsApp sent", lead, "HR reply");
        changeStage(lead, "Closed", { silent: true }); save(); render(); toast("HR reply logged and enquiry closed");
      } else {
        logForm(id, "WhatsApp");
        const f = $("#logform"); if (f) f.note.value = `WhatsApp (${tplName}): ${msg.slice(0, 120)}${msg.length > 120 ? "…" : ""}`;
      }
      break; }
    case "hist-edit": histForm(id, el.dataset.h); break;
    case "hist-del": histDel(id, el.dataset.h); break;
    case "visit-del": visitCancel(id); break;
    case "book": bookVisitForm(id, el.dataset.date, el.dataset.time); break;
    case "visited":
      lead.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "followup", channel: "Visit", outcome: "Visited campus", note: "Attended school visit", by: meName(), stageFrom: lead.stage, stageTo: "Visited" }); logAct("Visit attended", lead);
      lead.stage = "Visited"; lead.nextFollowUp = addDays(todayISO(), 2); touch(lead); save(); render(); toast("Marked as visited – follow up in 2 days"); break;
    case "noshow":
      lead.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "followup", channel: "Visit", outcome: "Other", note: `No-show for visit on ${fmtDate(lead.visitDate)}`, by: meName(), stageFrom: lead.stage, stageTo: "Interested" }); logAct("Visit no-show", lead, fmtDate(lead.visitDate));
      lead.stage = "Interested"; lead.visitDate = ""; lead.visitTime = ""; lead.nextFollowUp = todayISO(); touch(lead); save(); render(); toast("No-show recorded – call to reschedule"); break;
    case "cal": ui.calWeek = el.dataset.d === "0" ? 0 : ui.calWeek + +el.dataset.d; render(); break;
    case "qnext": { const f = el.closest("form"); f.next.value = el.dataset.days ? addDays(todayISO(), +el.dataset.days) : ""; f.next.dispatchEvent(new Event("input")); break; }
    case "snooze": logAct("Follow-up moved", lead, `${lead.nextFollowUp ? fmtDate(lead.nextFollowUp) : "Not scheduled"} → ${fmtDate(addDays(todayISO(), 1))}`); lead.nextFollowUp = addDays(todayISO(), 1); touch(lead); save(); render(); toast("Moved to tomorrow"); break;
    case "stage": changeStage(lead, el.dataset.stage); break;
    case "to-adm": logAct("Type changed", lead, "Job \u2192 Admission"); lead.type = "Admission"; changeStage(lead, "New", { silent: true }); lead.nextFollowUp = todayISO(); touch(lead); save(); render(); toast("Moved to admission enquiries"); break;
    case "to-job": logAct("Type changed", lead, "Admission \u2192 Job"); lead.type = "Job"; touch(lead); save(); render(); toast("Moved to job enquiries"); break;
    case "mark-job": { const f = $("#leadform"); f.type.value = "Job"; f.type.dispatchEvent(new Event("change")); break; }
    case "add-kid": $("#kids").insertAdjacentHTML("beforeend", kidRow()); break;
    case "rm-kid": { const rows = document.querySelectorAll("#kids .kid"); dlgDirty = true; if (rows.length > 1) el.closest(".kid").remove(); else el.closest(".kid").querySelectorAll("input").forEach(i => i.value = ""); break; }
    case "delete": if (lead && confirm("Delete this enquiry? The Admin can bring it back in Settings → Data → Deleted records.")) { logAct("Enquiry deleted", lead, [fmtPhone(lead.phone), lead.stage, classesOf(lead)].filter(Boolean).join(" · ")); dropLead(lead); closeDrawer(); save(); render(); toast("Deleted"); } break;
    case "sel": e.stopPropagation(); if (el.checked) sel.add(id); else sel.delete(id); render(); break;
    case "sel-all": { const L = filteredLeads(); if (el.checked) L.forEach(l => sel.add(l.id)); else L.forEach(l => sel.delete(l.id)); render(); break; }
    case "sel-clear": sel.clear(); render(); break;
    case "bulk-sel": bulkStart([...sel]); break;
    case "bulk-ids": bulkStart(el.dataset.ids.split(","), el.dataset.tpl); break;
    case "bulk-send": {
      const l = db.leads.find(x => x.id === bulk.ids[bulk.i]); if (!l) { bulk.i++; renderBulk(); break; }
      const msg = fillTpl(bulk.text, l);
      window.open(waLink(l.phone, msg), "_blank", "noopener");
      l.history.push({ id: uid(), at: new Date().toISOString(), date: todayISO(), kind: "followup", channel: "WhatsApp", outcome: "Message sent", note: `Bulk message (${bulk.tplName})`, by: meName() }); logAct("WhatsApp sent", l, `Bulk: ${bulk.tplName}`);
      if (bulk.tplName === "Visit reminder" && l.visitDate) l.visitReminded = l.visitDate;
      if (bulk.tplName === "Job reply" && l.type !== "Admission") changeStage(l, "Closed", { silent: true });
      else if (isOpen(l) && (!l.nextFollowUp || l.nextFollowUp <= todayISO())) l.nextFollowUp = addDays(todayISO(), 2);
      touch(l); save(); bulk.i++; bulk.sent++; renderBulk(); break; }
    case "bulk-skip": bulk.i++; renderBulk(); break;
    case "bulk-close": bulk = null; closeDialog(); sel.clear(); render(); break;
    case "daily-lists": dailyListsForm(); break;
    case "copy-text": navigator.clipboard?.writeText(dailyText(el.dataset.who)).then(() => toast("Copied")); break;
    case "notif":
      if (!("Notification" in window)) { toast("This browser doesn't support notifications"); break; }
      if (Notification.permission === "granted") { notifyDue(true); break; }
      Notification.requestPermission().then(p => { if (p === "granted") { notifyDue(true); toast("Reminders turned on"); } else toast("Notifications were blocked in the browser"); render(); });
      break;
    case "export-xlsx": case "export-csv": {          // on the Enquiries page: the list as it is filtered
      const rows = exportRows(ui.view === "leads" ? filteredLeads() : db.leads), n = act === "export-csv" ? exportCSV(rows) : exportXLSX(rows);
      if (n) { logAct("Exported", null, `${act === "export-csv" ? "CSV" : "Excel"}, ${n} enquiries${ui.view === "leads" && n < db.leads.length ? ` (filtered, of ${db.leads.length})` : ""}`); save(); } break; }
    case "backup": backupFile(); logAct("Backup downloaded", null, `${db.leads.length} enquiries, ${db.recs.length} school records`); save(); render(); break;
    case "bin": binCache = null; ui.binOpen = true; loadBin(); break;
    case "unbin": unbin(el); break;
    case "copy-show": case "copy-all": case "copy-back":
      if (act === "copy-back" && !confirm("Bring back everything that is missing in the Google Sheet from the Firebase copy? Nothing is removed, and what was deleted on purpose stays deleted.")) break;
      copyCache = { loading: true }; render();
      try { await sendAll(); if (act === "copy-back") { const r = await api("copyBack"); toast(r.total ? `${r.total} records brought back` : "Nothing was missing"); syncState.since = ""; pull.n = 0; await pull(true); } copyCache = await api(act === "copy-all" ? "copyAll" : "copyStatus"); }
      catch(e){ copyCache = { error: e.message, on: true, rows: [] }; }
      if (ui.view === "settings") render(); break;
    case "restore": $("#f-restore").click(); break;
    case "import": $("#f-import").click(); break;
    case "clear-all":
      if (confirm(`Delete ALL ${db.leads.length} enquiries${syncOn() ? " from the shared Google Sheet for everyone" : " from this browser"}? A backup file is downloaded first.`) && prompt("To be sure, type DELETE") === "DELETE") {
        backupFile("before-delete-all"); logAct("All enquiries deleted", null, `${db.leads.length} enquiries`); db.deletedQ.push(...db.leads.map(l => l.id)); db.leads = []; db.dirty = []; db.base = {}; sel.clear(); save(); render(); toast("All enquiries deleted");
      } break;
    case "set-tab": ui.setTab = el.dataset.tab; render(); window.scrollTo(0, 0); $(".setnav [aria-current]")?.focus(); break;
    case "sync-connect": connectServer($("#sync-url").value); break;
    case "sync-now": await pull(); await sendAll(); toast(syncState.status === "error" ? `Not synced: ${syncState.msg}` : unsent() ? `${unsent()} changes are still waiting` : "Synced"); break;
    case "logout": closeDialog(); logout(); break;
    case "change-pw": passwordForm(); break;
    case "login-local":
      if (confirm("Use the tracker on this device only, without signing in? Enquiries will not be shared with other staff. You can connect again from Settings.")) {
        local.syncUrl = ""; local.session = null; saveLocal(); db.cacheUser = ""; db.settingsDirty = false; learn(); save(); hideLogin(); setSync("local"); render();
      } break;
    case "more": moreSheet(); break;
    case "nav-close": closeDialog(); ui.view = el.dataset.view; closeDrawer(); render(); window.scrollTo(0, 0); break;
    case "section": ui[el.dataset.k] = el.dataset.v; render(); window.scrollTo(0, 0); $(".sectabs [aria-current]")?.focus(); break;
    case "filter-clear": clearFilters(el.dataset.pre, el.dataset.keys.split(",")); render(); break;
    case "toggle-filters": ui.filtersOpen = !ui.filtersOpen; render(); break;
    case "open-act": if (db.leads.some(l => l.id === id)) openDrawer(id); else toast("That enquiry is no longer available"); break;
    case "act-refresh": actCache = { key: "", rows: null, loading: false, error: "" }; render(); break;
    case "act-export": {
      const rows = activityShown(activityRows() || []).map(r => ({ When: new Date(r.at).toLocaleString(), User: r.user, Action: r.type, Enquiry: r.lead, Details: r.details }));
      if (!rows.length) { toast("Nothing to export"); break; }
      if (typeof XLSX !== "undefined") { const ws = XLSX.utils.json_to_sheet(rows), wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Activity"); XLSX.writeFile(wb, `activity-log-${todayISO()}.xlsx`); } else { toast("Excel export needs an internet connection"); break; }
      logAct("Exported", null, `Activity log, ${rows.length} entries`); save(); break; }
    case "user-edit": userForm(el.dataset.u); break;
    case "user-del": {
      const u = Array.isArray(usersCache) && usersCache.find(x => x.username === el.dataset.u); if (!u || !can("users")) break; const n = db.leads.filter(l => l.assignedTo === u.name && isOpen(l)).length;
      if (!confirm(`Delete the login of ${u.name}? They can't sign in any more, and this can't be undone. Everything they entered stays.${n ? `\n\n${n} open enquir${n === 1 ? "y is" : "ies are"} assigned to ${u.name}. Assign ${n === 1 ? "it" : "them"} to somebody else afterwards.` : ""}\n\nTo stop the login only for some time, press Cancel and set the status to Disabled.`)) break;
      try { await sendAll(); await api("deleteUser", { username: u.username }); usersCache = null; closeDialog(); await pull(true); render(); toast(`The login of ${u.name} was deleted`); } catch (e) { alert(e.message); } break; }
    case "sta-login": staffLogin(el.dataset.id); break;
    case "rr-add": db.settings.reportRecipients = [...(db.settings.reportRecipients || []), { email: "", freq: "daily", sections: ["all"] }]; settingsChanged(); render(); setTimeout(() => { const ins = document.querySelectorAll('[data-rr="email"]'); ins[ins.length - 1]?.focus(); }, 30); break;
    case "rr-del": { const R = (db.settings.reportRecipients || []).slice(); const gone = R.splice(+el.dataset.i, 1)[0]; if (gone && gone.email && !confirm(`Stop sending reports to ${gone.email}?`)) break; db.settings.reportRecipients = R; settingsChanged(); render(); break; }
    case "rr-test": {
      const r = (db.settings.reportRecipients || [])[+el.dataset.i];
      if (!r || !r.email) { toast("Enter the email address first"); break; }
      el.disabled = true; el.textContent = "Sending…";
      try { await sendSettings(); await api("sendTestReport", { email: r.email, freq: r.freq === "weekly" ? "weekly" : "daily", sections: r.sections }); toast(`Test report sent to ${r.email}`); logAct("Test report sent", null, r.email); save(); }
      catch (err) { alert("Could not send: " + err.message); }
      el.disabled = false; el.textContent = "Send test"; break; }
    case "qr-copy": { const t = $("#qr-link").textContent; if (t.startsWith("http")) navigator.clipboard?.writeText(t).then(() => toast("Link copied")); break; }
    case "qr-dl": {
      const c = $("#qr canvas"), img = $("#qr img");
      const url = c ? c.toDataURL("image/png") : img && img.src;
      if (!url) { toast("Enter the form web address first"); break; }
      const a = document.createElement("a"); a.href = url; a.download = `enquiry-qr-${($("#qr-src").value + "-" + $("#qr-c").value).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`; a.click(); break; }
    case "form-test": {
      const link = formLink($("#qr-src").value, $("#qr-c").value.trim()) || `enquiry.html?src=${encodeURIComponent($("#qr-src").value)}`;
      window.open(link, "_blank", "noopener"); break; }
  }
});
document.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset.ui && el.type === "search") {
    const k = el.dataset.ui; ui[k] = el.value;
    clearTimeout(render.searchT);   // redraw once typing pauses, not on every key press
    render.searchT = setTimeout(() => { const pos = document.activeElement === el ? el.selectionStart : null; render(); const n = document.querySelector(`[data-ui="${k}"]`); if (n && pos != null) { n.focus(); n.setSelectionRange(pos, pos); } }, 150);
    return;
  }
  if (el.dataset.set && el.type !== "checkbox") { db.settings[el.dataset.set] = el.type === "number" ? +el.value : el.value; settingsChanged(); if (el.dataset.set === "schoolName") $("#brand").innerHTML = `${esc(el.value)}<small>Admissions &amp; school</small>`; if (el.dataset.set === "formUrl") drawQR(); }
  if (el.id === "qnote") { noteDraft[drawerId] = el.value; return; }
  if (el.dataset.tpl) { db.settings.tpl[el.dataset.tpl] = el.value; settingsChanged(); }
  if (el.dataset.rr === "email") rrUpdate(el);
  if (el.dataset.seat != null) { const v = parseInt(el.value, 10); if (v > 0) db.settings.seats[el.dataset.seat] = v; else delete db.settings.seats[el.dataset.seat]; settingsChanged(); }
  if (el.dataset.target != null) { const v = parseInt(el.value, 10); db.settings.targets = db.settings.targets || {}; if (v > 0) db.settings.targets[el.dataset.target] = v; else delete db.settings.targets[el.dataset.target]; settingsChanged(); }
  if (el.hasAttribute("data-bulk-text")) { bulk.text = el.value; const l = db.leads.find(x => x.id === bulk.ids[bulk.i]); $("#bulk-prev").textContent = fillTpl(bulk.text, l); }
  if (el.id === "qr-c") drawQR();
});
document.addEventListener("change", e => {
  const el = e.target;
  if (!can("edit") && (el.dataset.field || el.dataset.doc || el.dataset.bulk)) { toast("Your role is view-only"); render(); return; }
  if (el.dataset.bulk === "assign" && !can("assign")) return;
  if (typeof reportChange === "function" && reportChange(el)) return;
  if (el.dataset.rr) { rrUpdate(el); if (el.dataset.rr !== "email") render(); return; }
  if (el.dataset.ui && el.type !== "search") { ui[el.dataset.ui] = el.value; render(); return; }
  if (el.dataset.set) { db.settings[el.dataset.set] = el.type === "checkbox" ? el.checked : el.type === "number" ? +el.value : el.value; settingsChanged(); if (["counsellors", "classes", "visitSlots"].includes(el.dataset.set)) renderBadges(); }
  if (el.dataset.vday != null) { const d = +el.dataset.vday; db.settings.visitDays = el.checked ? [...new Set([...db.settings.visitDays, d])].sort() : db.settings.visitDays.filter(x => x !== d); settingsChanged(); }
  if (el.dataset.seat != null || el.dataset.target != null) render();
  if (el.dataset.filled != null) {
    if (!can("settings")) { render(); return; }
    const c = el.dataset.filled, s = seatStats().find(x => x.c === c), v = Math.max(0, parseInt(el.value, 10) || 0), all = s.here + v + s.confirmed;
    if (v !== s.hand && confirm(`Please check the seats in ${c}:\n\nStudents on the Students page: ${s.here}\nFilled by hand (not on that page): ${v}\nConfirmed enquiries: ${s.confirmed}\nTogether: ${all}${s.cap ? ` of ${s.cap} seats` : ""}${s.cap && all > s.cap ? `\n\nThat is ${all - s.cap} more than the class has.` : ""}\n\nThe number by hand must not include children who are already on the Students page. Is it right?`)) {
      const F = db.settings.filled = db.settings.filled || {}, n = v ? v + handUsed(c) : 0; if (n) F[c] = n; else delete F[c]; settingsChanged(); toast(`${c}: ${v} filled by hand`);
    }
    render(); return;
  }
  if (el.id === "qr-src") drawQR();
  if (el.id === "me" || el.id === "me2") { local.me = el.value; saveLocal(); render(); }
  if (el.hasAttribute("data-bulk-tpl")) { bulk.tplName = el.value; bulk.text = db.settings.tpl[el.value]; renderBulk(); }
  if (el.dataset.bulk) {
    const v = el.value; if (!v) return;
    const leads = [...sel].map(id => db.leads.find(l => l.id === id)).filter(Boolean);
    if (el.dataset.bulk === "assign") { leads.forEach(l => { if (l.assignedTo === v) return; logAct("Assigned", l, `${l.assignedTo || "Unassigned"} → ${v}`); l.assignedTo = v; touch(l); }); save(); toast(`Assigned ${leads.length} to ${v}`); render(); }
    if (el.dataset.bulk === "stage") {
      if (v === "Lost") lostReasonForm(leads.map(l => l.id), r => { leads.forEach(l => changeStage(l, v, { silent: true, reason: r })); save(); render(); toast(`${leads.length} marked lost`); });
      else { leads.forEach(l => changeStage(l, v, { silent: true })); save(); render(); toast(`Moved ${leads.length} to ${v}`); }
    }
    el.value = "";
  }
  if (el.dataset.stageSel) {
    const l = db.leads.find(x => x.id === el.dataset.stageSel), v = el.value; el.value = l.stage;   // stays put if the "why lost" question is cancelled
    if (can("edit")) changeStage(l, v); return;
  }
  if (el.dataset.field && drawerId) {
    const l = db.leads.find(x => x.id === drawerId); const f = el.dataset.field;
    if (f === "nextFollowUp" && isOpen(l) && pastBlocked(el.value)) { toast(PAST_MSG); el.value = l.nextFollowUp || ""; return; }
    if ((l[f] || "") === el.value) return;
    logAct(f === "assignedTo" ? "Assigned" : "Details updated", l, f === "assignedTo" ? `${l.assignedTo || "Unassigned"} → ${el.value || "Unassigned"}` : logStep_(FL[f] || f, l[f], el.value));
    l[f] = el.value;
    if ((f === "visitDate" || f === "visitTime") && l.visitDate) {
      if (l.visitTime && slotLoad(l.visitDate, l.visitTime, l.id) >= (+db.settings.slotCapacity || 1)) toast("Note: that visit slot is already full");
      if ((RANK[l.stage] ?? 0) < 3 && isOpen(l)) changeStage(l, "Visit Scheduled", { silent: true });
    }
    if (f === "feePaidDate" && l.feePaidDate && (RANK[l.stage] ?? 0) < 8) { changeStage(l, "Fee Paid", { silent: true }); toast("Moved to Fee Paid"); setTimeout(() => offerStudent(l), 50); }
    if (f === "assessmentDate" && l.assessmentDate && (RANK[l.stage] ?? 0) < 6) changeStage(l, "Assessment", { silent: true });
    touch(l); save(); render();
  }
  if (el.dataset.doc && drawerId) {
    const l = db.leads.find(x => x.id === drawerId); l.docs[el.dataset.doc] = el.checked; logAct(el.checked ? "Document received" : "Document unmarked", l, el.dataset.doc);
    const all = docList().every(d => l.docs[d]);
    if (el.checked && (RANK[l.stage] ?? 0) >= 5 && (RANK[l.stage] ?? 0) < 7) changeStage(l, "Documents", { silent: true });
    touch(l); save(); render(); if (all) toast("All documents received ✓");
  }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && drawerId && !dlg.open) closeDrawer(); });
dlg.addEventListener("click", e => { if (e.target === dlg && leaveDialog()) { if (bulk) { bulk = null; sel.clear(); render(); } closeDialog(); } });
$("#f-import").addEventListener("change", e => { const f = e.target.files[0]; if (f) readWorkbook(f); e.target.value = ""; });
$("#f-restore").addEventListener("change", e => {
  const f = e.target.files[0]; if (!f) return;
  f.text().then(txt => {
    const d = JSON.parse(txt); if (!d || !Array.isArray(d.leads)) throw new Error("Not a backup file");
    restoreForm(d, f.name);
  }).catch(err => alert("Restore failed: " + err.message));
  e.target.value = "";
});

/* ---------- bringing things back: from a backup file, or from the deleted records ----------
   Nothing that was added after the backup is ever removed. */
function restoreForm(d, file){
  const L = d.leads.filter(l => l && l.id).map(migrateLead), R = (Array.isArray(d.recs) ? d.recs : []).filter(x => x && x.id && x.kind);
  const strip = x => { const y = Object.assign({}, x); delete y.updatedAt; return J(y); }, M = new Map(db.leads.map(l => [l.id, l])), K = new Set(db.recs.map(r => r.id));
  const miss = L.filter(l => !M.has(l.id)), diff = L.filter(l => M.has(l.id) && strip(M.get(l.id)) !== strip(l)), recs = R.filter(x => !K.has(x.id) && !(x.kind === "txn" && syncOn()));
  formDialog("Bring back from a backup", `<p class="full" style="margin:0">Backup ${d.savedAt ? `of ${fmtDate(isoOf(new Date(d.savedAt)))}` : esc(file)}: ${L.length} enquiries, ${R.length} school records. Nothing that is in the app now is removed. A new backup is downloaded first.</p>
    <label class="full rowck"><input type="checkbox" name="miss" value="1" ${miss.length || recs.length ? "checked" : "disabled"}> Bring back what is missing now (enquiries: ${miss.length}, school records: ${recs.length})</label>
    <label class="full rowck"><input type="checkbox" name="diff" value="1" ${diff.length ? "" : "disabled"}> Put enquiries that changed since then back to how they were (${diff.length})</label>
    <label class="full rowck"><input type="checkbox" name="set" value="1" ${d.settings ? "" : "disabled"}> Put the settings and roles back to how they were</label>`, "Bring back", v => {
    if (!v.miss && !v.diff && !v.set) return miss.length || recs.length || diff.length ? "Tick at least one." : "Everything in this backup is already in the app.";
    backupFile("before-restore");
    if (v.miss) { miss.forEach(l => { db.leads.push(l); db.deletedQ = db.deletedQ.filter(x => x !== l.id); db.restored.push(l.id); touch(l); }); recs.forEach(x => saveRec(x)); }
    if (v.diff) diff.forEach(l => { const cur = M.get(l.id); keepBase(l.id); into(cur, Object.assign({}, l, { updatedAt: cur.updatedAt })); touch(cur); });
    logAct("Backup restored", null, [file, v.miss && `${miss.length} missing enquiries and ${recs.length} school records brought back`, v.diff && `${diff.length} enquiries put back`, v.set && "settings put back"].filter(Boolean).join(" · "));
    if (v.set) { db.settings = mergeSettings(d.settings); settingsChanged(); }
    save(); closeDialog(); render(); toast("Backup restored");
  });
}
// the second copy, which the Google script keeps in Firebase
let copyCache = null;
function copySection(){
  if (!syncOn()) return "";
  const c = copyCache, names = { lead: "Enquiries", student: "Students", staff: "Teachers & staff", feeplan: "Fee structures", bill: "Student fees", account: "Accounts", txn: "Payments", asset: "Voucher images" };
  const at = c && c.last ? new Date(c.last) : null;
  return `<div class="card"><h2>Second copy in Firebase</h2><p class="hint">Every change is also stored in a locked Firebase database, with every earlier version. Only the school's Google script can open it.</p>
    ${!c ? `<button class="btn" data-act="copy-show">Check the copy</button>` : c.loading ? `<div class="empty">Checking…</div>` : /Unknown action/.test(c.error || "") ? `<div class="note">The Google script needs to be updated first.</div>` : !c.on ? `<div class="note">Firebase is not connected yet.</div>`
      : `${c.error ? `<div class="warnbox">${esc(c.error)}</div>` : c.waiting ? `<div class="note">Some changes are waiting. They are sent within the hour.</div>` : ""}
        ${at ? `<p>Last copied: <b>${fmtDate(isoOf(at))} ${at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</b></p>` : ""}
        ${(c.rows || []).length ? tbl(["", "Google Sheet", "Firebase", ""], c.rows.map(r => [names[r.kind] || esc(r.kind), r.sheet, r.copy, r.missing ? `<span class="due-over">${r.missing} not copied</span>` : r.copy > r.sheet ? `<span class="due-over">${r.copy - r.sheet} missing in the sheet</span>` : `<span class="delta good">Complete</span>`])) : ""}
        <div class="acts" style="margin-top:12px"><button class="btn" data-act="copy-show">Check again</button><button class="btn" data-act="copy-all">Copy everything now</button><button class="btn" data-act="copy-back">Bring back what is missing</button></div>`}</div>`;
}
let binCache = null;
async function loadBin(){
  if (!syncOn()) binCache = db.bin.map((x, i) => Object.assign({ row: i }, x)).reverse().slice(0, 500);
  else { render(); try { await sendAll(); binCache = (await api("bin")).rows; } catch(e){ binCache = { error: e.message }; } }
  if (ui.view === "settings") render();
}
function binSection(){
  const kinds = { lead: "Enquiry", student: "Student", staff: "Staff", feeplan: "Fee structure", bill: "Student fees", circular: "Circular", txn: "Payment", account: "Account", asset: "Picture", leave: "Leave", event: "Calendar", tt: "Timetable", sub: "Substitute", subject: "Subject", syl: "Syllabus", issue: "Items given", assess: "Exam or activity", extra: "Extra class", att: "Attendance", satt: "Staff attendance", stock: "Stock item", smove: "Stock entry", order: "Supplier order", pend: "Entry for approval" };
  return `<div class="card"><h2>Deleted records</h2><p class="hint">Everything that is deleted is kept${syncOn() ? " in the Google Sheet (sheet “Deleted”)" : ", up to the latest 500"}, so you can bring it back. ${syncOn() ? "To remove a family's data for good, also delete its row in that sheet." : ""}</p>
    ${!ui.binOpen ? `<button class="btn" data-act="bin">Show deleted records</button>` : !binCache ? `<div class="empty">Loading…</div>` : binCache.error ? `<div class="warnbox">Could not load: ${esc(binCache.error)}</div>` : !binCache.length ? `<div class="empty">Nothing was deleted.</div>`
      : tbl(["Deleted", "By", "What", "Name", ""], binCache.map(x => [fmtDate(isoOf(new Date(x.at))), esc(x.by || "—"), kinds[x.kind] || esc(x.kind), esc(x.name), `<button class="btn sm" data-act="unbin" data-row="${x.row}" data-id="${esc(x.id)}">Bring back</button>`]))}</div>`;
}
async function unbin(el){
  if (syncOn()) { el.disabled = true; try { await api("unbin", { row: +el.dataset.row, id: el.dataset.id }); syncState.since = ""; pull.n = 0; await pull(true); toast("Brought back"); } catch(e){ alert(e.message); } loadBin(); return; }
  const x = db.bin[+el.dataset.row]; if (!x || x.id !== el.dataset.id) return loadBin();
  if (db.leads.some(l => l.id === x.id) || recById(x.id)) { toast("It is already back in the list"); return; }
  if (x.kind === "txn" && x.rec.studentId && !recById(x.rec.studentId)) { alert("This payment belongs to a student who was deleted. Bring the student back first."); return; }
  if (x.kind === "txn" && [x.rec.accountId, x.rec.toAccountId].some(i => i && !recById(i))) { alert("The account of this payment was deleted. Bring the account back first."); return; }
  if (x.kind === "smove" && !recById(x.rec.itemId)) { alert("The stock item was deleted. Bring the item back first."); return; }
  if (x.kind === "bill" && !recById(x.rec.studentId)) { alert("These fees belong to a student who was deleted. Bring the student back first."); return; }
  if (x.kind === "txn" && x.rec.type === "refund" && !x.rec.voided && feeOf(x.rec.studentId)[x.rec.other ? "other" : "paid"] < cents(x.rec.amount)) { alert("This refund is more than the student has paid now. Bring the fee payment back first."); return; }
  logAct("Brought back after deleting", x.kind === "lead" ? x.rec : null, x.name);
  db.deletedQ = db.deletedQ.filter(i => i !== x.id); db.recDel = db.recDel.filter(i => i !== x.id);
  if (x.kind === "lead") { db.leads.push(migrateLead(x.rec)); touch(x.rec); } else saveRec(x.rec, true);
  db.bin.splice(+el.dataset.row, 1); save(); toast("Brought back"); loadBin();
}

/* =====================================================================
   START
   ===================================================================== */
learn();
// the tracker open in two tabs: both always work on the same data
window.addEventListener("storage", e => {
  if (e.key === KEY + ".local") { const n = readJSON(KEY + ".local", {}), a = local.session && local.session.token, b = n.session && n.session.token; if (a !== b && !(dlg.open && dlgDirty)) location.reload(); return; }
  if (e.key !== KEY || !e.newValue) return;
  const L = new Map(db.leads.map(x => [x.id, x])), R = new Map(db.recs.map(x => [x.id, x])), was = J(db.settings), n = load(), same = (M, arr) => arr.map(x => M.has(x.id) ? into(M.get(x.id), x) : x);
  n.leads = same(L, n.leads); n.recs = same(R, n.recs); db = n; learn();
  if (J(db.settings) !== was || !$("#main").contains(document.activeElement)) safeRender();
});
document.addEventListener("visibilitychange", () => { if (document.hidden && db.settingsDirty) { logSettings(); save(); if (syncOn()) flush(true); } });
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if (!db.seeded && !db.leads.length && !syncOn() && window.SEED_SHEET) {
  try { importRows(window.SEED_SHEET.header, window.SEED_SHEET.rows, true); } catch(e){ console.error(e); }
  db.seeded = true; save();
}
db.seeded = true;
delete local.syncKey;
applyTheme(currentTheme());
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(currentTheme()));
render();
setSync(syncOn() ? "ok" : "local");
if (syncOn()) { pull(true); }
else if (local.syncUrl) showLogin("login");
if (typeof handleShare === "function") handleShare();   // a message shared from WhatsApp (Android)
mq.addEventListener("change", () => render());
setInterval(() => { if (syncOn() && !document.hidden) pull(); }, 45000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && syncOn()) pull(); });
setTimeout(() => { notifyDue(false); notifySchool(); }, 3000);
setInterval(() => { notifyDue(false); notifySchool(); }, 3600000);
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
