"use strict";
/* =====================================================================
   ACCESS: what each role may see and do. Loaded BEFORE app.js.
   The same rules are in apps-script/Code.gs, which checks every download and every save;
   here they only decide what is shown. tests.html compares the two lists.
   A role is a list of permission keys. "v2" in a saved list marks the detailed keys used since December 2026.
   ===================================================================== */
const REPORT_KEYS = ["overview", "trends", "register", "followup", "visits", "pipeline", "staff", "timing", "sources", "campaigns", "areas", "classes", "forecast", "lost", "nextyear", "quality", "profit", "feecol", "feedue", "spending", "accounts", "attend", "staffatt", "leave", "timetable", "subjects", "syllabus", "items", "exams", "stock"];
// reports about money need the matching money permission; all others need enquiries
const MONEY_REPORTS = { rep_profit: ["accView"], rep_feecol: ["feesView"], rep_feedue: ["feesView"], rep_spending: ["expView"], rep_accounts: ["accView"] };
const SCHOOL_REPORTS = { rep_attend: ["attView"], rep_staffatt: ["sattView"], rep_leave: ["leaveView"], rep_timetable: ["ttView"], rep_subjects: ["ttView"], rep_syllabus: ["sylView"], rep_items: ["itemView"], rep_exams: ["examView"], rep_stock: ["stockView"] };
const ALL_REPORTS = REPORT_KEYS.map(k => "rep_" + k), LEAD_REPORTS = ALL_REPORTS.filter(k => !(k in MONEY_REPORTS) && !(k in SCHOOL_REPORTS));
const LEAD_SCOPES = ["viewAll", "leads", "social"];     // the widest one wins
const MONEY_VIEWS = ["feesView", "expView", "accView"];
// key, label, level (1 = view, 2 = add & edit, 3 = full), and what it needs (any one of these)
const ACCESS = [
  { key: "leads", title: "Enquiries", perms: [
    ["leadFee", "See fee amounts written on enquiries", 1, LEAD_SCOPES],
    ["followups", "Follow-ups page", 1, LEAD_SCOPES], ["visits", "Visit calendar", 1, LEAD_SCOPES], ["seats", "Seats page (only the Admin changes the numbers)", 1, LEAD_SCOPES], ["jobs", "Job enquiries page", 1, LEAD_SCOPES],
    ["leadAdd", "Add new enquiries", 2, LEAD_SCOPES], ["edit", "Edit enquiries, log follow-ups, call, WhatsApp, book visits", 2, LEAD_SCOPES], ["assign", "Assign enquiries to other people", 2, ["edit", "leadAdd"]],
    ["bulk", "WhatsApp many families at once", 3, ["edit"]], ["import", "Import enquiries from Excel", 3, ["leadAdd"]], ["export", "Export enquiries to Excel", 3, LEAD_SCOPES], ["delete", "Delete and merge enquiries", 3, LEAD_SCOPES]] },
  { key: "students", title: "Students", perms: [
    ["students", "Students page", 1], ["stuContact", "See parents' phone, email and area", 1, ["students", "feesView", "stuOwn"]], ["parentMsg", "Send fee reminders, receipts and circulars to parents", 2, ["stuContact"]],
    ["stuAdd", "Add and enrol students", 2, ["students"]], ["stuEdit", "Edit students, mark as left", 2, ["students"]],
    ["stuImport", "Import students from Excel", 3, ["stuAdd"]], ["stuExport", "Export students to Excel", 3, ["students"]], ["stuDelete", "Delete students who have no payments", 3, ["students"]]] },
  { key: "staff", title: "Teachers & staff", perms: [
    ["teachers", "Teachers & staff page", 1], ["staffAdd", "Add teachers and staff", 2, ["teachers"]], ["staffEdit", "Edit teachers and staff", 2, ["teachers"]],
    ["salary", "See salaries and who was paid", 3, ["teachers", "expView"]], ["staffDelete", "Delete staff who have no payments", 3, ["teachers"]]] },
  { key: "daily", title: "Attendance, leave & timetable", perms: [
    ["attView", "See student attendance", 1, ["students", "stuOwn"]], ["sattView", "See staff attendance", 1, ["teachers"]], ["leaveView", "See everyone's leave", 1, ["teachers"]], ["ttView", "See subjects, timetables, who is away and the substitutes", 1],
    ["stuOwn", "For teachers: see the students of their own classes (without the Students page)", 1],
    ["attMark", "Mark student attendance and student leave", 2, ["attView"]], ["sattMark", "Mark staff attendance", 2, ["sattView"]], ["leaveOwn", "Ask for own leave (needs a login linked to the staff member)", 2], ["leaveOk", "Record, approve and refuse staff leave", 2, ["leaveView"]], ["subSet", "Choose substitute teachers", 2, ["ttView"]],
    ["ttEdit", "Change subjects, their teachers, timetables, extra classes and when teachers are available", 3, ["ttView"]], ["calEdit", "Change the school calendar (holidays, exams, events)", 3, ["attView", "ttView"]],
    ...["attend", "staffatt", "leave", "timetable"].map(k => ["rep_" + k, "rep_" + k, 1, SCHOOL_REPORTS["rep_" + k]])] },
  { key: "learn", title: "Syllabus, exams, books, uniforms & stock", perms: [
    ["sylView", "See the syllabus and its progress", 1], ["itemView", "See which books and uniforms students got", 1, ["students"]],
    ["examView", "See exams, activities, marks and report cards", 1],
    ["sylMark", "Update the progress of the syllabus", 2, ["sylView"]], ["itemGive", "Mark books and uniforms as given", 2, ["itemView"]], ["stockView", "See the stock and the orders from suppliers", 1], ["stockEdit", "Enter stock, what was given out, and orders (the Admin approves it)", 2, ["stockView"]],
    ["examMark", "Enter marks and grades", 2, ["examView"]], ["examEdit", "Add, change and delete exams and activities", 3, ["examView"]],
    ["sylEdit", "Add, change and delete a syllabus", 3, ["sylView"]],
    ...["subjects", "syllabus", "items", "exams", "stock"].map(k => ["rep_" + k, "rep_" + k, 1, SCHOOL_REPORTS["rep_" + k]])] },
  { key: "money", title: "Money (what anyone but the Admin enters waits for the Admin's approval)", perms: [
    ["feesView", "See students' fees, receipts and who owes", 1], ["expView", "See expenses", 1], ["accView", "See account balances and the cash book (shows every payment)", 1], ["useSign", "Print vouchers with the school's signature and stamp", 1, MONEY_VIEWS],
    ["feeAdd", "Collect fees and give receipts", 2, ["feesView"]], ["feeSet", "Set a student's fees and discounts", 2, ["feesView"]], ["expAdd", "Record expenses (salaries also need “See salaries”)", 2, ["expView"]],
    ["incomeAdd", "Record other income", 2, ["accView"]], ["transfer", "Deposit, withdraw and move money between accounts", 2, ["accView"]], ["payPast", "Record payments with an earlier date", 2, ["feeAdd", "refund", "expAdd", "incomeAdd", "transfer"]], ["numEdit", "Type a voucher number by hand", 2, ["feeAdd", "refund", "expAdd", "incomeAdd", "transfer"]],
    ["refund", "Give fee refunds", 3, ["feesView"]], ["planEdit", "Change the fee structure of classes", 3, ["feesView"]], ["payVoid", "Cancel payments", 3, MONEY_VIEWS], ["payEdit", "Correct payments after they are saved (only kinds the role may record)", 3, MONEY_VIEWS], ["payDelete", "Delete payments, also cancelled ones", 3, MONEY_VIEWS], ["accEdit", "Add accounts and change opening balances", 3, ["accView"]], ["moneyExport", "Export the cash book to Excel", 3, ["accView"]],
    ...Object.entries(MONEY_REPORTS).map(([k, need]) => [k, k, 1, need])] },
  { key: "reports", title: "Reports", perms: [
    ...LEAD_REPORTS.map(k => [k, k, 1, k === "rep_forecast" ? ["leadFee"] : LEAD_SCOPES]), ["repPdf", "Print reports or save them as PDF", 2, ALL_REPORTS], ["repExport", "Export reports to Excel", 3, ALL_REPORTS]] },
  { key: "activity", title: "Activity log", perms: [["activity", "See everyone's activity", 1], ["actExport", "Export the activity log", 3, ["activity"]]] }
];
const PERMS = ACCESS.flatMap(a => a.perms);
const ALL_PERMS = [...LEAD_SCOPES, ...PERMS.map(p => p[0])];
const permLabel = k => k.startsWith("rep_") ? (k in MONEY_REPORTS || k in SCHOOL_REPORTS ? "Report: " : "") + (REPORT_TABS.find(t => "rep_" + t[0] === k) || [, k])[1] : (PERMS.find(p => p[0] === k) || [, k])[1];
const LEAD_PAGES = ["leadFee", "followups", "visits", "seats", "jobs"], REPS_NO_SEATS = LEAD_REPORTS.filter(k => k !== "rep_classes");
const ROLES = {
  Admin:      ["settings", "users", ...ALL_PERMS.filter(k => k !== "leads" && k !== "social")],
  Manager:    ["viewAll", ...LEAD_PAGES, "leadAdd", "edit", "assign", "bulk", "import", "export", "delete", "students", "stuContact", "parentMsg", "stuAdd", "stuEdit", "stuImport", "stuExport", "stuDelete", "teachers", "staffAdd", "staffEdit", "staffDelete", "attView", "attMark", "sattView", "sattMark", "leaveView", "leaveOk", "ttView", "subSet", "ttEdit", "calEdit", "sylView", "sylMark", "sylEdit", "itemView", "itemGive", "stockView", "stockEdit", "examView", "examMark", "examEdit", ...LEAD_REPORTS, ...Object.keys(SCHOOL_REPORTS), "repPdf", "repExport", "activity", "actExport"],
  Counsellor: ["leads", ...LEAD_PAGES, "leadAdd", "edit", "bulk", ...LEAD_REPORTS, "repPdf"],
  Reception:  ["viewAll", ...LEAD_PAGES, "leadAdd", "edit", "assign", "students", "stuContact", "parentMsg", "stuAdd", "stuEdit", "stuImport", "attView", "attMark", "ttView", "sylView", "itemView", "itemGive", "stockView", "rep_items"],
  Accountant: ["students", "stuContact", "parentMsg", "stuExport", "teachers", "salary", "feesView", "expView", "accView", "useSign", "feeAdd", "feeSet", "expAdd", "incomeAdd", "transfer", "payPast", "numEdit", "refund", "planEdit", "moneyExport", ...Object.keys(MONEY_REPORTS), "stockView", "stockEdit", "rep_stock", "sattView", "leaveView", "rep_staffatt", "rep_leave", "repPdf", "repExport"],
  Teacher:    ["stuOwn", "attView", "attMark", "leaveOwn", "ttView", "sylView", "sylMark", "sylEdit", "examView", "examMark", "examEdit"],
  Salesman:   ["leads", "leadFee", "followups", "visits", "leadAdd", "edit", "leaveOwn"],
  HR:         ["teachers", "staffAdd", "staffEdit", "salary", "sattView", "sattMark", "leaveView", "leaveOk", "leaveOwn", "ttView", "subSet", "rep_staffatt", "rep_leave", "rep_timetable", "repPdf", "repExport"],
  "Office admin": ALL_PERMS.filter(k => ["leads", "social", "stuOwn", "payVoid", "payEdit", "payDelete"].indexOf(k) < 0),
  Partner:    ["viewAll", ...LEAD_PAGES, ...LEAD_REPORTS, "repPdf"],
  Marketing:  ["social", "leadFee", ...REPS_NO_SEATS, "repPdf"]
};
const ROLE_INFO = {
  Admin: "Everything, including users, roles and settings. Cannot be limited",
  Manager: "Runs admissions: all enquiries, students, staff and reports. Does not see money or salaries",
  Counsellor: "Own and unassigned enquiries: follow up, book visits, send messages",
  Reception: "Adds enquiries, books visits, assigns them and enrols students",
  Accountant: "Students, staff, money and the money reports. Cannot change, cancel or delete a saved payment. Does not see enquiries",
  Teacher: "Marks attendance for the classes they teach, keeps their syllabus up to date, adds exams and marks, sees the timetable and asks for leave. Sees no parents' phone numbers, fees or enquiries",
  Salesman: "Own and unassigned enquiries only: add, call, follow up and book visits. No students, money, reports or exports",
  HR: "Staff records, salaries, staff attendance, leave and substitutes. No enquiries, students or other money",
  "Office admin": "Runs the whole office, with money and salaries. Cannot change users, roles or settings, or cancel, correct or delete saved payments",
  Partner: "Looks at all enquiries and reports. Changes nothing",
  Marketing: "Looks at social media enquiries and reports (sources are set in Settings → Lists). Changes nothing"
};
const LIMITS = [["expense", "Largest expense in one payment"], ["refund", "Largest refund"], ["discount", "Largest discount for a student in one year"]];

/* ---------- working out what a role may do ---------- */
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
// rules saved before the detailed keys existed: turn each old tick into the new ones it stood for
function upgradeRules(role, arr){
  if (arr.includes("v2")) return arr;
  const has = k => arr.includes(k), out = arr.filter(k => ["followups", "visits", "seats", "jobs", "edit", "assign", "bulk", "import", "export", "delete", "activity"].includes(k));
  out.push(role === "Marketing" ? "social" : has("viewAll") ? "viewAll" : role === "Accountant" ? "" : "leads", "leadFee");
  if (has("edit")) out.push("leadAdd");
  if (has("reports")) out.push(...(has("seats") ? LEAD_REPORTS : REPS_NO_SEATS), "repPdf");
  if (has("export")) out.push("repExport", "actExport");
  return out.filter(Boolean);
}
// drops anything whose requirement is missing, so a half-ticked role can never do more than it shows
function cleanPerms(arr){
  const s = new Set(arr.filter(k => ALL_PERMS.includes(k)));
  if (s.has("viewAll")) { s.delete("leads"); s.delete("social"); } else if (s.has("leads")) s.delete("social");
  for (let again = true; again;) { again = false; for (const [k, , , need] of PERMS) if (s.has(k) && need && !need.some(n => s.has(n))) { s.delete(k); again = true; } }
  return [...s];
}
let permCache = { rules: null, map: {} };
function permsOf(r){
  if (r === "Admin") return ROLES.Admin;
  const rules = ((typeof db !== "undefined" && db.settings) || {}).roleRules || null;
  if (permCache.rules !== rules) permCache = { rules, map: {} };
  if (!own(permCache.map, r)) permCache.map[r] = own(rules, r) && Array.isArray(rules[r]) ? cleanPerms(upgradeRules(r, rules[r])) : own(ROLES, r) ? ROLES[r] : [];
  return permCache.map[r];
}
const isCustomRole = r => !own(ROLES, r);
const hasCustomRules = r => r !== "Admin" && !isCustomRole(r) && own((db.settings || {}).roleRules, r);
const roleNames = () => [...Object.keys(ROLES), ...Object.keys((db.settings || {}).roleRules || {}).filter(isCustomRole).sort()];
const roleLimits = r => (own(db.settings.roleLimits, r) && db.settings.roleLimits[r]) || {};
const myLimit = k => { const v = syncOn() && role() !== "Admin" ? roleLimits(role())[k] : ""; return v === "" || v == null ? Infinity : cents(v); };
// "page" permissions made of several keys
const ANY_OF = { reports: ALL_REPORTS, money: MONEY_VIEWS, anyLeads: LEAD_SCOPES, day: ["attView", "sattView", "leaveView", "leaveOwn"], learn: ["ttView", "sylView"] };
const hasPerm = (r, p) => { const P = permsOf(r); return ANY_OF[p] ? ANY_OF[p].some(k => P.includes(k)) : P.includes(p); };
// people enquiries can be assigned to, and people who work on their own enquiries only
const takesLeads = r => ["Admin", "Office admin", "Manager", "Counsellor", "Salesman"].includes(r) || (isCustomRole(r) && permsOf(r).includes("edit"));
const ownWork = r => r === "Counsellor" || r === "Salesman" || (isCustomRole(r) && permsOf(r).includes("leads"));
const areaPerms = (a, P) => a.perms.map(p => p[0]).filter(k => P.includes(k));
const SCOPE_TEXT = { "": "None", social: "Social media enquiries only", leads: "Own and unassigned", viewAll: "Everyone's" };
const scopeOf = P => LEAD_SCOPES.find(k => P.includes(k)) || "";
const LEVELS = [["0", "No access"], ["1", "View only"], ["2", "Add & edit"], ["3", "Full access"]];
// the level whose ticks match exactly, "x" when the ticks are a mix
function levelOf(a, P){
  const on = areaPerms(a, P), none = a.key === "leads" ? !scopeOf(P) : !on.length;
  if (none) return "0";
  for (const n of [3, 2, 1]) { const want = cleanPerms([...P, ...a.perms.filter(p => p[2] <= n).map(p => p[0])]); const w = areaPerms({ perms: a.perms.filter(p => p[2] <= n) }, want); if (w.length === on.length && w.every(k => on.includes(k))) return String(n); }
  return "x";
}
const REP_LEVELS = { 2: "View & PDF", 3: "View, PDF & Excel" };
const levelText = (l, area) => l === "x" ? "Custom" : area === "reports" && REP_LEVELS[l] || LEVELS[+l][1];
function roleText(r){
  const note = (db.settings.roleNotes || {})[r] || ROLE_INFO[r] || "";
  if (!isCustomRole(r) && !hasCustomRules(r)) return note;
  return [note, ACCESS.map(a => [a.title, levelOf(a, permsOf(r)), a.key]).filter(x => x[1] !== "0").map(x => `${x[0]}: ${levelText(x[1], x[2])}`).join(" · ") || "No access"].filter(Boolean).join(". ");
}

/* =====================================================================
   SETTINGS → USERS & ACCESS ROLES
   ===================================================================== */
const peopleIn = r => (Array.isArray(usersCache) ? usersCache : []).filter(u => u.role === r);
function rolesSection(){
  return `<p class="hint">Pick a role to see or change exactly what it may open and do. Changes reach everyone with that role within a minute.</p>
    <div class="rolelist">${roleNames().map(r => { const n = peopleIn(r).filter(u => u.active).length, P = permsOf(r);
      return `<div class="rolecard"><div class="reghead"><h3>${esc(r)}</h3>${hasCustomRules(r) ? `<span class="tag">Changed</span>` : isCustomRole(r) ? `<span class="tag">Your own role</span>` : ""}<span class="hint">${n} ${n === 1 ? "person" : "people"}</span></div>
        <p class="hint">${esc((db.settings.roleNotes || {})[r] || ROLE_INFO[r] || "")}</p>
        <div class="lvls">${ACCESS.map(a => [a.title, levelOf(a, P), a.key]).map(([t, l, k]) => `<span class="lvl l${l}"><b>${esc(t)}</b> ${levelText(l, k)}</span>`).join("")}</div>
        <div class="acts">${r === "Admin" ? "" : `<button class="btn sm" data-act="role-edit" data-role="${esc(r)}">Change access</button>`}<button class="btn sm" data-act="role-copy" data-role="${esc(r)}">Copy to a new role</button>${hasCustomRules(r) ? `<button class="btn sm" data-act="role-reset" data-role="${esc(r)}">Back to standard</button>` : ""}${isCustomRole(r) ? `<button class="btn sm danger" data-act="role-del" data-role="${esc(r)}">Delete</button>` : ""}</div></div>`; }).join("")}</div>
    <p class="hint">The Google script checks which enquiries, students, salaries and payments each person receives, and every change they save. Pages, reports and Excel or PDF buttons are hidden on screen: someone who may see an enquiry could still count it by hand.</p>`;
}
function compareSection(){
  const R = roleNames(), tick = (r, k) => permsOf(r).includes(k) ? `<b class="yes" title="Yes">✓</b>` : `<span class="muted" title="No">–</span>`;
  return `<div class="calwrap"><table class="rep rules"><thead><tr><th></th>${R.map(r => `<th>${esc(r)}</th>`).join("")}</tr></thead><tbody>
    ${ACCESS.map(a => `<tr class="grp"><td colspan="${R.length + 1}">${esc(a.title)}</td></tr>${a.key === "leads" ? `<tr><td>Which enquiries</td>${R.map(r => `<td>${esc(SCOPE_TEXT[scopeOf(permsOf(r))])}</td>`).join("")}</tr>` : ""}${a.perms.map(p => `<tr><td>${esc(permLabel(p[0]))}</td>${R.map(r => `<td>${tick(r, p[0])}</td>`).join("")}</tr>`).join("")}`).join("")}
    <tr class="grp"><td colspan="${R.length + 1}">Limits for one payment (${esc(db.settings.currency)})</td></tr>${LIMITS.map(([k, l]) => `<tr><td>${l}</td>${R.map(r => { const v = r === "Admin" ? "" : roleLimits(r)[k]; return `<td>${v === "" || v == null ? `<span class="muted">No limit</span>` : esc(v)}</td>`; }).join("")}</tr>`).join("")}
    <tr class="grp"><td colspan="${R.length + 1}">Settings, users and roles</td></tr><tr><td>Only the Admin</td>${R.map(r => `<td>${r === "Admin" ? `<b class="yes">✓</b>` : `<span class="muted">–</span>`}</td>`).join("")}</tr></tbody></table></div>`;
}
/* ----- the editor: a level for each area, with every single permission below it ----- */
let roleDraft = null;     // { name, isNew, forUser, set, limits, open }
function roleEditor(name, opts = {}){
  const from = opts.copyOf || name;
  roleDraft = { name: opts.copyOf ? opts.suggest || "" : name, isNew: !!opts.copyOf, forUser: opts.forUser || "", set: new Set(permsOf(from).filter(k => k !== "settings" && k !== "users")), limits: Object.assign({}, from === "Admin" ? {} : roleLimits(from)), open: {} };
  const custom = roleDraft.isNew || isCustomRole(name), n = roleDraft.isNew ? 0 : peopleIn(name).length;
  formDialog(roleDraft.isNew ? "New role" : `Access for ${esc(name)}`, `
    ${roleDraft.isNew ? field("Name of the role *", "rname", roleDraft.name, { attrs: 'maxlength="30" placeholder="e.g. Fee collector"' }) : ""}
    ${custom ? field("What is it for?", "rnote", roleDraft.isNew ? "" : (db.settings.roleNotes || {})[name] || "", { attrs: 'maxlength="140"' }) : ""}
    ${roleDraft.forUser ? `<div class="full note">This role will be given to <b>${esc((usersCache.find(u => u.username === roleDraft.forUser) || {}).name)}</b> only. Nobody else changes.</div>` : n > 1 ? `<div class="full note">${n} people have this role. To change it for one person only, open that person under People and choose <b>Own access</b>.</div>` : ""}
    <div class="full" id="rareas"></div>`, "Save access", saveRole);
  $("#dlg").classList.add("wide");
  drawRole();
}
function drawRole(){
  const P = cleanPerms([...roleDraft.set]); roleDraft.set = new Set(P);
  const box = $("#rareas"); if (!box) return;
  const y = box.closest(".dlg-b").scrollTop;
  box.innerHTML = ACCESS.map(a => { const lv = levelOf(a, P), on = areaPerms(a, P).length;
    return `<section class="rarea"><div class="rahead"><h3>${esc(a.title)}</h3><div class="lvseg" role="group" aria-label="${esc(a.title)}">${LEVELS.filter(([v]) => a.key !== "activity" || v !== "2").map(([v, l]) => `<button type="button" data-act="role-level" data-area="${a.key}" data-v="${v}" aria-pressed="${v === lv}">${levelText(v, a.key)}</button>`).join("")}</div></div>
      ${a.key === "leads" ? `<label class="flabel rscope">Which enquiries<select data-rscope>${["", "social", "leads", "viewAll"].map(k => `<option value="${k}" ${k === scopeOf(P) ? "selected" : ""}>${SCOPE_TEXT[k]}</option>`).join("")}</select></label>` : ""}
      ${a.key === "reports" ? `<p class="hint">${scopeOf(P) ? `Reports count only the enquiries this role can see: <b>${SCOPE_TEXT[scopeOf(P)].toLowerCase()}</b>.` : "These reports are made from enquiries. Allowing one also lets this role see its own and unassigned enquiries. Reports about fees, expenses and accounts are under Money; reports about attendance, leave and timetables have their own area."}</p>` : ""}
      <details ${roleDraft.open[a.key] || lv === "x" ? "open" : ""} data-area="${a.key}"><summary>${on} of ${a.perms.length} allowed${lv === "x" ? " · custom" : ""}</summary><div class="permgrid">${a.perms.map(([k, , , need]) => `<label class="rowck"><input type="checkbox" data-rperm="${k}" ${P.includes(k) ? "checked" : ""}><span>${esc(permLabel(k))}${need && !need.some(n => P.includes(n)) && !(need === LEAD_SCOPES) ? ` <span class="hint">also ticks “${esc(LEAD_SCOPES.includes(need[0]) ? "Own and unassigned" : permLabel(need[0]))}”</span>` : ""}</span></label>`).join("")}</div>
      ${a.key === "money" ? `<div class="limits">${LIMITS.map(([k, l]) => `<label>${l} (${esc(db.settings.currency)})<input type="text" inputmode="decimal" data-rlimit="${k}" value="${esc(roleDraft.limits[k] == null ? "" : roleDraft.limits[k])}" placeholder="No limit"></label>`).join("")}</div>` : ""}</details></section>`; }).join("");
  box.closest(".dlg-b").scrollTop = y;
}
// ticking something also ticks what it can't work without
function tickPerm(set, k){
  set.add(k);
  if (LEAD_SCOPES.includes(k)) return;
  const need = (PERMS.find(p => p[0] === k) || [])[3];
  if (need && !need.some(n => set.has(n))) tickPerm(set, need === LEAD_SCOPES ? "leads" : need[0]);
}
function setLevel(set, area, n){
  const a = ACCESS.find(x => x.key === area);
  a.perms.forEach(p => set.delete(p[0]));
  if (area === "leads") { if (!n) LEAD_SCOPES.forEach(k => set.delete(k)); else if (!scopeOf([...set])) set.add("leads"); }
  a.perms.filter(p => p[2] <= n).forEach(p => tickPerm(set, p[0]));
}
const ROLE_NAME = /^[A-Za-z][A-Za-z0-9 &'.\-]{1,29}$/;
function saveRole(v){
  const D = roleDraft, S = db.settings, name = D.isNew ? v.rname.replace(/\s+/g, " ") : D.name;
  if (D.isNew) {
    if (!ROLE_NAME.test(name)) return "Give the role a name of 2 to 30 letters, starting with a letter.";
    if (name in {} || roleNames().some(r => r.toLowerCase() === name.toLowerCase())) return "There is already a role with this name.";
  }
  const lim = {}, was = D.isNew ? {} : roleLimits(name); for (const [k] of LIMITS) { const t = String(D.limits[k] == null ? "" : D.limits[k]).trim(); if (t === "") continue; if (!/^[\d,]+(\.\d+)?$/.test(t)) return "A limit must be a number, or empty for no limit."; lim[k] = cents(t) / 100; }
  const before = D.isNew ? [] : permsOf(name), P = cleanPerms([...D.set]);
  if (!P.length && !confirm("This role has no access to anything. Save it anyway?")) return;
  S.roleRules = Object.assign({}, S.roleRules, { [name]: ["v2", ...ALL_PERMS.filter(k => P.includes(k))] });
  S.roleLimits = Object.assign({}, S.roleLimits, { [name]: lim });
  if (v.rnote != null) S.roleNotes = Object.assign({}, S.roleNotes, { [name]: v.rnote });
  const plus = P.filter(k => !before.includes(k)), minus = before.filter(k => !P.includes(k)), say = L => L.map(k => LEAD_SCOPES.includes(k) ? "Enquiries: " + SCOPE_TEXT[k] : permLabel(k)).join(", ");
  logAct(D.isNew ? "Role added" : "Role rules changed", null, `${name}${plus.length ? ` · now: ${say(plus)}` : ""}${minus.length ? ` · no longer: ${say(minus)}` : ""}${LIMITS.filter(([k]) => (was[k] ?? "") !== (lim[k] ?? "")).map(([k, l]) => ` · ${logStep_(l, was[k] ?? "no limit", lim[k] ?? "no limit")}`).join("")}`.slice(0, 1900));
  settingsChanged(); closeDialog(); ui.usrTab = "roles"; render();
  if (D.forUser) giveRole(D.forUser, name); else toast(D.isNew ? `Role “${name}” added. Give it to someone under People.` : "Access saved");
}
// the script only accepts a role it knows, so the settings go first
async function sendSettings(){ for (let i = 0; i < 12 && db.settingsDirty; i++) { await flush(true); if (db.settingsDirty) await new Promise(r => setTimeout(r, 500)); } if (db.settingsDirty) throw new Error("The new role could not be sent to the shared sheet yet. Check the internet connection and try again."); }
async function giveRole(username, name){
  const u = usersCache.find(x => x.username === username); if (!u) return;
  try { await sendSettings(); await api("saveUser", { user: { username, name: u.name, role: name, active: u.active, phone: u.phone, email: u.email }, isNew: false }); usersCache = null; ui.usrTab = "people"; render(); toast(`${u.name} now has their own access`); }
  catch (e) { alert(e.message); }
}
function roleAction(act, el){
  const r = el.dataset.role;
  if (!act.startsWith("role-")) return false;
  if (!can("users")) return true;
  switch (act) {
    case "role-edit": roleEditor(r); return true;
    case "role-copy": roleEditor(r, { copyOf: r }); return true;
    case "role-own": { const u = usersCache.find(x => x.username === el.dataset.u); if (!u) return true;
      if (isCustomRole(u.role) && peopleIn(u.role).length === 1) roleEditor(u.role);
      else roleEditor(u.role, { copyOf: u.role, forUser: u.username, suggest: (u.name.replace(/[^A-Za-z0-9 ]/g, "").trim() || u.username).slice(0, 23) + " access" }); return true; }
    case "role-level": setLevel(roleDraft.set, el.dataset.area, +el.dataset.v); drawRole(); $(`#rareas [data-area="${el.dataset.area}"][data-v="${el.dataset.v}"]`)?.focus(); return true;
    case "role-reset": if (confirm(`Give ${r} the standard access again? Your changes to this role are lost.`)) { dropRole(r); logAct("Role rules changed", null, `${r}: back to the standard rules`); settingsChanged(); render(); } return true;
    case "role-del": { const p = peopleIn(r); if (p.length) { alert(`${p.map(u => u.name).join(", ")} still ${p.length === 1 ? "has" : "have"} this role. Give them another role first.`); return true; }
      if (confirm(`Delete the role ${r}?`)) { dropRole(r); logAct("Role deleted", null, r); settingsChanged(); render(); } return true; }
  }
  return true;
}
function dropRole(r){ for (const k of ["roleRules", "roleLimits", "roleNotes"]) if (own(db.settings[k], r)) { const o = Object.assign({}, db.settings[k]); delete o[r]; db.settings[k] = o; } }
document.addEventListener("change", e => {
  const el = e.target, D = roleDraft; if (!D || !el.closest || !el.closest("#rareas")) return;
  const area = el.closest(".rarea")?.querySelector("details")?.dataset.area; if (area && el.dataset.rperm) D.open[area] = true;
  if (el.dataset.rperm) { const k = el.dataset.rperm; if (el.checked) tickPerm(D.set, k); else D.set.delete(k); drawRole(); $(`[data-rperm="${k}"]`)?.focus(); }
  if (el.hasAttribute("data-rscope")) { LEAD_SCOPES.forEach(k => D.set.delete(k)); if (el.value) D.set.add(el.value); drawRole(); $("[data-rscope]")?.focus(); }
});
document.addEventListener("input", e => { if (roleDraft && e.target.dataset && e.target.dataset.rlimit) roleDraft.limits[e.target.dataset.rlimit] = e.target.value; });
document.addEventListener("toggle", e => { if (roleDraft && e.target.matches && e.target.matches("#rareas details")) roleDraft.open[e.target.dataset.area] = e.target.open; }, true);
