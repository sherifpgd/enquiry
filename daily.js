"use strict";
/* =====================================================================
   DAILY SCHOOL WORK: attendance, leave, school calendar, timetables and substitute teachers.
   Records in db.recs (the wording of the log and the class ids are in school.js, same as in Code.gs):
     att   one class on one day: roll = who was in the class, marks = everyone who was not simply present
     satt  all staff on one day · leave (staff or student) · event (holiday, exam …)
     tt    the weekly timetable of a class: grid["1-3"] = { s: subject, t: teacher id, n: name } (Monday, lesson 3),
           or the times a teacher does not work: off["1-3"]
     sub   a substitute for one lesson on one date
   ===================================================================== */
const DAILY_NEEDS = { "att-set": "attMark", "att-save": "attMark", "att-save-all": "attMark", "att-drop": "attMark", "att-del": "day", "att-tell": "parentMsg", "att-who": "staffEdit", "satt-set": "sattMark", "satt-save": "sattMark", "lv-yes": "leaveOk", "lv-no": "leaveOk",
  "ev-new": "calEdit", "ev-edit": "calEdit", "ev-del": "calEdit", "tt-edit": "ttEdit", "tt-cell": "ttEdit", "tt-clear": "ttEdit", "tt-copy": "ttEdit", "tt-off": "ttEdit", "cov-fill": "subSet" };
const WDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const EV_TYPES = ["Holiday", "Exam", "Event", "Extra school day"];
const STU_LEAVE = ["Sick", "Family reason", "Travel", "Other"];
const ATT = { P: "Present", A: "Absent", L: "Late", E: "Excused" }, SATT = { P: "Here", A: "Absent", L: "Late", E: "On leave" };

/* ---------- school days and lesson times ---------- */
const lessonsOn = dow => Math.max(0, Math.min(12, Math.floor(+(db.settings.dayPlan.week || {})[dow] || 0)));
const weekDays = () => [1, 2, 3, 4, 5, 6, 0].filter(d => lessonsOn(d));
const eventsOn = (iso, type) => recsOf("event").filter(e => e.date <= iso && e.to >= iso && (!type || e.etype === type));
function dayInfo(iso){
  const x = eventsOn(iso, "Extra school day")[0], dow = dowOf(iso);
  if (x) return { open: true, dow: x.asDay ? +x.asDay : lessonsOn(dow) ? dow : weekDays()[0] ?? dow, why: x.title };
  const h = eventsOn(iso, "Holiday").find(e => !e.classes);
  return h ? { open: false, dow, why: h.title } : { open: lessonsOn(dow) > 0, dow, why: lessonsOn(dow) ? "" : `No school on ${WDAYS[dow]}s` };
}
const hhmm = n => `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`;
// some weekdays (a short Friday) can have their own times and breaks
const planFor = dow => { const p = db.settings.dayPlan, a = p.alt; return a && dow != null && (a.days || []).includes(+dow) ? a : p; };
const minOf = t => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
const breaksAfter = (i, dow) => (planFor(dow).breaks || []).filter(b => +b.after === i && +b.mins > 0);
// a time typed for a lesson wins; the lessons after it follow on
function lessonTime(i, dow){
  const p = planFor(dow), len = +p.mins || 45; let at = minOf(p.start || "08:00"), out = [at, at + len];
  for (let k = 1; k <= i; k++) { const c = (p.times || {})[k] || []; const a = c[0] ? minOf(c[0]) : at, b = c[1] ? minOf(c[1]) : a + len; out = [a, b]; at = b + breaksAfter(k, dow).reduce((n, x) => n + +x.mins, 0); }
  return out.map(hhmm);
}
const timeOn = (iso, i) => lessonTime(i, dayInfo(iso).dow);
const breakText = (i, dow) => { let at = minOf(lessonTime(i, dow)[1]); return breaksAfter(i, dow).map(b => { const t = `${esc(b.name || "Break")}, ${hhmm(at)}–${hhmm(at + +b.mins)}`; at += +b.mins; return t; }).join(" · "); };
// lessons that overlap or end before they start
const planWrong = dow => { const n = dow == null ? Math.max(0, ...weekDays().map(lessonsOn)) : lessonsOn(dow); for (let i = 1; i <= n; i++) { const [a, b] = lessonTime(i, dow); if (b <= a) return `Lesson ${i} ends before it starts.`; if (i > 1 && a < lessonTime(i - 1, dow)[1]) return `Lesson ${i} starts before lesson ${i - 1} ends.`; } return ""; };

/* ---------- working hours of staff ---------- */
const workOf = s => ({ in: s.workIn || db.settings.workPlan.in, out: s.workOut || db.settings.workPlan.out });
const worksOn = (s, iso) => !(s.workDays || []).length || eventsOn(iso, "Extra school day").length > 0 || s.workDays.includes(WDAYS[dowOf(iso)].slice(0, 3));
const lateBy = (s, m) => m && m.in ? Math.max(0, minOf(m.in) - minOf(workOf(s).in)) : 0, isLate = (s, m) => lateBy(s, m) > (+db.settings.workPlan.grace || 0);
const earlyBy = (s, m) => m && m.out ? Math.max(0, minOf(workOf(s).out) - minOf(m.out)) : 0;
const minText = n => n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ""}` : `${n} min`;
// opening days between two dates, at most to "until"
function openDays(from, to){ const out = []; for (let d = from, n = 0; d <= to && n < 800; d = addDays(d, 1), n++) if (dayInfo(d).open) out.push(d); return out; }

/* ---------- people and classes ---------- */
const byName = (a, b) => a.name.localeCompare(b.name);
const clsOrder = () => list(db.settings.classes);
const sortGroups = G => { const O = clsOrder(), at = g => { const i = O.indexOf(g.split("|")[0]); return i < 0 ? 999 : i; }; return [...new Set(G)].sort((a, b) => at(a) - at(b) || a.localeCompare(b, undefined, { numeric: true })); };
const splitG = g => ({ cls: g.split("|")[0], section: g.split("|")[1] || "" });
const hereOn = (p, iso) => (!p.joined || p.joined <= iso) && (p.status !== STU_LEFT || (!!p.leftDate && p.leftDate >= iso));
const groupsOn = iso => sortGroups(recsOf("student").filter(s => s.cls && hereOn(s, iso)).map(grp_));
const team = iso => recsOf("staff").filter(s => hereOn(s, iso)).sort(byName);
const myStaff = () => recsOf("staff").find(s => s.login && syncOn() && s.login === meName() && s.status !== STU_LEFT);
// the teachers chosen to mark a class; without one, every teacher of the class may do it. The office may always
const dayTeam = iso => { const r = recById("satt-" + iso); return team(iso).filter(s => worksOn(s, iso) || (r && r.roll.includes(s.id))); };
const markers = g => recsOf("staff").filter(s => s.status !== STU_LEFT && (s.homeOf || []).includes(g)).sort(byName);
const mayMark = g => { if (!can("attMark")) return false; if (!syncOn() || can("students") || can("feesView")) return true; const M = markers(g), me = myStaff(); return !!me && (!M.length || M.includes(me) || recsOf("sub").some(s => s.toId === me.id && s.date === todayISO() && grp_(s) === g)); };
const attId = (g, iso) => `att-${iso}-${slug_(g)}`;
const leaveOn = (id, iso) => recsOf("leave").find(l => l.personId === id && l.status === "Approved" && l.from <= iso && l.to >= iso);
const fullLeave = (id, iso) => { const l = leaveOn(id, iso); return l && !l.half ? l : null; };
// P, A, L, E – or "" when nobody marked it
function stateOf(rec, id, iso){
  const on = fullLeave(id, iso); if (!rec || rec.part || !rec.roll.includes(id)) return rec && rec.part && rec.marks[id] ? "A" : on ? "E" : "";
  const s = (rec.marks[id] || {}).s || "P"; return s === "A" && on ? "E" : s;
}
// everyone who belongs on the list of a class that day; a student who moved stays on the lists saved before the move
function rollOf(g, iso){
  const rec = recById(attId(g, iso)), other = new Set(recsOf("att").filter(r => r.date === iso && r !== rec).flatMap(r => r.roll));
  const ids = new Set([...(rec ? rec.roll : []), ...recsOf("student").filter(s => grp_(s) === g && hereOn(s, iso) && !other.has(s.id)).map(s => s.id)]);
  return [...ids].map(recById).filter(Boolean).sort(byName);
}
// marks that are being typed but not saved yet stay on this device, also after a reload
const drafts = () => ui.attD = ui.attD && typeof ui.attD === "object" ? ui.attD : {};
function marksOf(recId, people, iso){
  const d = drafts()[recId], rec = recById(recId); if (d) return d;
  const m = rec ? JSON.parse(J(rec.marks)) : {};
  people.forEach(p => { const s = stateOf(rec, p.id, iso); if (s === "E" && (!m[p.id] || m[p.id].s === "A")) m[p.id] = Object.assign({}, m[p.id], { s: "E" }); });
  return m;
}
const editMarks = (recId, people, iso) => drafts()[recId] = marksOf(recId, people, iso);
const cntOf = (marks, people) => { const n = { P: 0, A: 0, L: 0, E: 0 }; people.forEach(p => { n[(marks[p.id] || {}).s || "P"]++; }); return n; };
const cntText = (n, T) => ["P", "A", "L", "E"].filter(k => n[k] || k === "P").map(k => `${n[k]} ${T[k].toLowerCase()}`).join(" · ");
const awayText = (marks, people, T) => people.filter(p => marks[p.id] && marks[p.id].s !== "P").map(p => { const m = marks[p.id]; return `${p.name} (${[T[m.s].toLowerCase(), m.in, m.n].filter(Boolean).join(", ")})`; }).join(", ");

function saveMarks(kind, recId, iso, people, g){
  const old = recById(recId), src = marksOf(recId, people, iso), marks = {}, T = kind === "att" ? ATT : SATT;
  people.forEach(p => { const m = src[p.id]; if (!m) return; const x = { s: m.s || "P" }; ["in", "out", "n"].forEach(k => { if (m[k]) x[k] = m[k]; }); const o = old && old.marks[p.id]; if (o && o.told && o.s === x.s) x.told = o.told; if (x.s !== "P" || x.in || x.out || x.n) marks[p.id] = x; });
  const n = cntOf(marks, people);
  saveRec(Object.assign({}, old, { id: recId, kind, date: iso }, g ? splitG(g) : {}, { roll: people.map(p => p.id), marks, present: n.P + n.L, absent: n.A, late: n.L, away: awayText(marks, people, T), by: meName(), at: new Date().toISOString() }));
  delete drafts()[recId];
}

/* =====================================================================
   PAGE: ATTENDANCE & LEAVE
   ===================================================================== */
const DAY_TABS = [["today", "Today", "day"], ["stu", "Students", "attView"], ["staff", "Staff", "sattView"], ["leave", "Leave", "day"], ["cal", "Calendar", "day"]];
const DAY_KEEP = 545;      // devices keep 18 months of attendance (Code.gs: DAY_KEEP_), the Sheet keeps all
const dayDate = () => { const t = todayISO(), d = ui.dy_date; return d && d <= t && d >= addDays(t, -DAY_KEEP) ? d : t; };
const dateNav = (key, cur, max) => `<span class="datenav"><button class="btn sm" data-act="day-step" data-k="${key}" data-d="-1" aria-label="Day before">‹</button><input type="date" data-ui="${key}" value="${cur}" ${max ? `max="${max}"` : ""} aria-label="Date"><button class="btn sm" data-act="day-step" data-k="${key}" data-d="1" aria-label="Next day" ${max && cur >= max ? "disabled" : ""}>›</button>${cur === todayISO() ? "" : `<button class="btn sm" data-act="day-step" data-k="${key}" data-d="0">Today</button>`}</span>`;
function renderDay(){
  const tabs = DAY_TABS.filter(t => can(t[2])), cur = tabs.some(t => t[0] === ui.dyTab) ? ui.dyTab : "today", wait = can("leaveOk") ? recsOf("leave").filter(l => l.status === "Pending").length : 0;
  const go = ["attend", "staffatt", "leave"].find(k => can("rep_" + k) && (cur === "staff" ? k === "staffatt" : cur === "leave" ? k === "leave" : true)), me = myStaff();
  return pageTop("Attendance & leave", (go ? `<button class="btn" data-act="rep-go" data-tab="${go}">Reports</button>` : "") + (can("attMark") && cur === "leave" ? `<button class="btn" data-act="lv-new" data-who="student">Student leave</button>` : "") + (can("leaveOk") && cur !== "cal" ? `<button class="btn ${cur === "leave" ? "primary" : ""}" data-act="lv-new" data-who="staff">+ Staff leave</button>` : can("leaveOwn") && me ? `<button class="btn primary" data-act="lv-new" data-who="own">Ask for leave</button>` : "") + (cur === "cal" && can("calEdit") ? `<button class="btn primary" data-act="ev-new">+ Add to calendar</button>` : "")) +
    noDaily() + sectionTabs("dyTab", tabs.map(([k, l]) => [k, l, k === "leave" && wait ? wait : null]), cur) + { today: dayToday, stu: dayStudents, staff: dayStaff, leave: dayLeave, cal: dayCalendar }[cur]();
}
const noDaily = () => syncOn() && db.schoolReady && db.daily === false ? `<div class="warnbox" style="margin-bottom:14px"><b>Saved on this device only.</b> The Google Sheet script needs its update before attendance, leave and timetables are shared. Don't sign out until then.</div>` : "";

const closedNote = iso => { const d = dayInfo(iso); return d.open ? "" : `<div class="note">No school on ${fmtDate(iso)}: ${esc(d.why)}.</div>`; };
// the same facts are shown on this page, on the dashboard and in the reports
function todayFacts(iso = todayISO()){
  const open = dayInfo(iso).open, G = groupsOn(iso), R = G.map(g => recById(attId(g, iso))), out = { iso, open, G, left: open ? G.filter((g, i) => !R[i]) : [], absent: [], late: [] };
  R.forEach(r => r && r.roll.forEach(id => { const p = recById(id), s = stateOf(r, id, iso); if (p && s === "A") out.absent.push([p, r]); if (p && s === "L") out.late.push([p, r]); }));
  const sr = recById("satt-" + iso); out.staffSaved = !!sr; out.staffAway = dayTeam(iso).map(p => [p, awayWhy(p.id, iso)]).filter(x => x[1]);
  out.cover = coverList(iso).filter(x => !x.sub);
  return out;
}
function dayToday(){
  const F = todayFacts(), t = F.iso, soon = recsOf("event").filter(e => e.to >= t && e.date <= addDays(t, 14)).sort((a, b) => a.date.localeCompare(b.date)), wait = recsOf("leave").filter(l => l.status === "Pending" && (can("leaveOk") || l.who === "staff"));
  const today = [...extrasOn(t).map(x => [x.from, `${esc(grpName_(grp_(x)))}: ${esc(x.subject)}`, `Extra class${x.n ? ", " + esc(teacherName(x)) : ""}`]), ...(can("examView") ? recsOf("assess").filter(x => x.date === t).map(x => [x.from || "", `${esc(grpName_(grp_(x)))}: ${esc(x.title)}`, esc([x.etype, x.subject].filter(Boolean).join(", "))]) : [])].sort((a, b) => a[0].localeCompare(b[0]));
  const bday = recsOf("student").filter(s => isIn(s) && s.dob && s.dob.slice(5) === t.slice(5)), line = (a, b) => `<div class="billrow"><span>${a}</span><span>${b}</span></div>`, sees = can("attView");
  return `<h2 class="daytitle">${WDAYS[dowOf(t)]}, ${fmtDate(t)}</h2>${closedNote(t)}
  <div class="grid kpis">
    ${sees ? `<button type="button" class="card kpi" data-act="day-tab" data-v="stu"><div class="l">Classes marked</div><div class="v">${F.open ? `${F.G.length - F.left.length} of ${F.G.length}` : "–"}</div></button><button type="button" class="card kpi" data-act="day-tab" data-v="stu"><div class="l">Students absent</div><div class="v">${F.absent.length}</div></button>` : ""}
    ${can("ttView") ? `<button type="button" class="card kpi" data-act="tt-go" data-v="cover"><div class="l">Staff away</div><div class="v">${F.staffAway.length}</div></button><button type="button" class="card kpi ${F.cover.length ? "alert" : ""}" data-act="tt-go" data-v="cover"><div class="l">Lessons without a teacher</div><div class="v">${F.cover.length}</div></button>` : ""}</div>
  <div class="grid two" style="margin-top:14px">
    ${sees ? `<div class="card"><h2>Students</h2>${F.left.length ? `<p class="hint">Not marked yet: ${F.left.map(g => `<b>${esc(grpName_(g))}</b>${markers(g).length ? ` (${esc(markers(g).map(s => s.name).join(", "))})` : ""}`).join(", ")}</p>` : F.open && F.G.length ? `<p class="hint">Every class is marked.</p>` : ""}${F.absent.map(([p, r]) => line(`<b>${esc(p.name)}</b> <span class="hint">${esc(grpName_(grp_(r)))}</span>`, `<span class="st A">Absent</span>${tellBtn(p, r)}`)).join("")}${F.late.map(([p, r]) => line(`<b>${esc(p.name)}</b> <span class="hint">${esc(grpName_(grp_(r)))}</span>`, `<span class="st L">Late ${esc((r.marks[p.id] || {}).in || "")}</span>`)).join("")}${!F.absent.length && !F.late.length && F.left.length < F.G.length ? `<p class="hint">Nobody is absent or late in the marked classes.</p>` : ""}${F.left.length && can("attMark") ? `<div class="acts"><button class="btn primary" data-act="day-tab" data-v="stu">Mark attendance</button></div>` : ""}</div>` : ""}
    ${can("ttView") ? `<div class="card"><h2>Teachers and staff away</h2>${F.staffAway.map(([p, w]) => line(`<b>${esc(p.name)}</b> <span class="hint">${esc(p.staffType)}</span>`, esc(w))).join("") || `<p class="hint">Nobody is away${F.staffSaved ? "" : ", as far as is recorded"}.</p>`}${F.cover.length ? `<div class="warnbox" style="margin-top:10px">${F.cover.length} lesson${F.cover.length === 1 ? " needs" : "s need"} a substitute today. <a href="#" data-act="tt-go" data-v="cover">Choose substitutes</a></div>` : ""}</div>` : ""}
    ${wait.length ? `<div class="card"><h2>Leave waiting for an answer</h2>${wait.map(l => line(`<b>${esc(nowName(l.personId, l.name))}</b> <span class="hint">${esc(l.ltype)} · ${leaveWhen(l)}</span>`, can("leaveOk") ? `<button class="btn sm" data-act="lv-open" data-id="${esc(l.id)}">Open</button>` : "Waiting")).join("")}</div>` : ""}
    ${today.length ? `<div class="card"><h2>Exams and extra classes today</h2>${today.map(x => line(`<b>${x[1]}</b> <span class="hint">${x[2]}</span>`, esc(x[0]))).join("")}</div>` : ""}
    <div class="card"><h2>Next two weeks</h2>${soon.map(e => line(`<b>${esc(e.title)}</b> <span class="hint">${esc(e.etype)}${e.classes ? " · " + esc(e.classes) : ""}</span>`, evWhen(e))).join("") || `<p class="hint">Nothing in the school calendar.</p>`}${bday.length ? `<h3>Birthdays today</h3><p>${bday.map(s => esc(s.name)).join(", ")}</p>` : ""}</div>
  </div>`;
}
const evWhen = e => e.date === e.to ? fmtDate(e.date) : `${fmtDate(e.date)} – ${fmtDate(e.to)}`;
const leaveWhen = l => (l.from === l.to ? fmtDate(l.from) : `${fmtDate(l.from)} – ${fmtDate(l.to)}`) + (l.half ? `, ${l.half === "am" ? "first" : "second"} half` : "");

/* ----- students ----- */
const seg = (act, rec, id, cur, T) => `<span class="attseg" role="group" aria-label="Attendance">${Object.keys(T).map(k => `<button type="button" class="${k}" data-act="${act}" data-r="${esc(rec)}" data-id="${esc(id)}" data-v="${k}" aria-pressed="${cur === k}">${T[k]}</button>`).join("")}</span>`;
const tellBtn = (p, r) => { const c = can("parentMsg") && can("stuContact") && contactsOf(p).find(x => x.wa || x.phone), told = (r.marks[p.id] || {}).told; return c ? ` <button class="btn sm wa" data-act="att-tell" data-r="${esc(r.id)}" data-id="${esc(p.id)}">${told ? "Told ✓" : "Tell parent"}</button>` : ""; };
function dayStudents(){
  const iso = dayDate(), all = groupsOn(iso), G = ui.dy_g && all.includes(ui.dy_g) ? [ui.dy_g] : all, any = all.some(mayMark), info = dayInfo(iso);
  const cards = !info.open ? [] : G.map(g => {
    const may = mayMark(g), who = markers(g), id = attId(g, iso), rec = recById(id), P = rollOf(g, iso), M = marksOf(id, P, iso), open = !!drafts()[id], n = cntOf(M, P);
    return `<div class="card attcard"><div class="reghead"><h2>${esc(grpName_(g))}</h2>${open ? `<span class="tag warn">Not saved</span>` : rec ? `<span class="tag ok">Saved${rec.by ? " by " + esc(rec.by) : ""}</span>` : `<span class="tag">Not marked yet</span>`}<span class="hint">${rec || open ? cntText(n, ATT) : `${P.length} student${P.length === 1 ? "" : "s"}`}${who.length ? ` · marked by ${esc(who.map(s => s.name).join(", "))}` : ""}</span></div>
      ${P.map(p => { const m = M[p.id] || {}, s = m.s || (rec || open || may ? "P" : ""), L = leaveOn(p.id, iso);
        return `<div class="attrow"><div class="who"><b>${esc(p.name)}</b>${L ? ` <span class="hint">${esc(L.ltype)} leave${L.half ? `, ${L.half === "am" ? "first" : "second"} half` : ""}</span>` : ""}</div>${may ? seg("att-set", id, p.id, s, ATT) : s ? `<span class="st ${s}">${ATT[s]}</span>` : ""}
        ${may && s !== "P" ? `<div class="attmore">${s === "L" ? `<label>Came at <input type="time" data-att="in" data-r="${esc(id)}" data-id="${esc(p.id)}" value="${esc(m.in)}"></label>` : ""}<input type="text" maxlength="120" placeholder="Reason (optional)" data-att="n" data-r="${esc(id)}" data-id="${esc(p.id)}" value="${esc(m.n)}" aria-label="Reason">${rec && !open && s === "A" ? tellBtn(p, rec) : ""}</div>` : m.n || m.in ? `<div class="attmore hint">${esc([m.in, m.n].filter(Boolean).join(" · "))}</div>` : ""}</div>`; }).join("")}
      ${may && (open || !rec) ? `<div class="acts"><button class="btn primary" data-act="att-save" data-g="${esc(g)}">${rec ? "Save changes" : n.P === P.length ? "Everyone is present – save" : "Save"}</button>${open ? `<button class="btn" data-act="att-drop" data-r="${esc(id)}">Undo</button>` : ""}</div>` : may ? `<div class="acts">${delAtt(id)}</div>` : ""}</div>`; });
  const todo = info.open ? G.filter(g => mayMark(g)).filter(g => drafts()[attId(g, iso)] || !recById(attId(g, iso))) : [];
  return `<div class="daybar">${dateNav("dy_date", iso, todayISO())}${all.length > 1 ? pickU("dy_g", "Class", [["", "All classes"], ...all.map(g => [g, grpName_(g)])]) : ""}${todo.length > 1 ? `<button class="btn primary" data-act="att-save-all">Save all ${todo.length} classes</button>` : ""}${can("staffEdit") && all.length ? `<button class="btn" data-act="att-who">Who marks attendance?</button>` : ""}${WEEK_BTN}</div>
    ${any && info.open && all.length ? `<p class="hint">Everyone starts as present. Tap only the students who are absent, late or excused, then save.</p>` : ""}${closedNote(iso)}
    ${info.open ? cards.join("") || `<div class="empty">${can("students") ? "No students yet. Add them on the Students page first." : "No class is linked to your login yet. Ask the office to link your staff record and your timetable."}</div>` : ""}`;
}
function markersForm(){
  const G = groupsOn(todayISO()), T = team(todayISO()).filter(s => s.staffType === "Teacher" || (s.homeOf || []).length); if (!T.length) { toast("Add teachers on the Teachers & staff page first"); return; }
  formDialog("Who marks attendance?", `<p class="hint full" style="margin:0">Choose one or more class teachers for each class. Only they, that day's substitute and the office can then mark it. Without a choice, every teacher of the class can.${syncOn() ? " Each teacher needs a login, chosen by the Admin on the staff record." : ""}</p>
    ${G.map(g => `<div class="full"><span class="flabel">${esc(grpName_(g))}</span><div class="ttdays">${T.map(s => `<label class="rowck"><input type="checkbox" data-mk="${esc(g)}" value="${esc(s.id)}" ${(s.homeOf || []).includes(g) ? "checked" : ""}> ${esc(s.name)}${role() === "Admin" && syncOn() && !s.login ? ` <span class="hint">no login</span>` : ""}</label>`).join("")}</div></div>`).join("")}`, "Save", () => {
    let n = 0; const on = [...document.querySelectorAll("[data-mk]:checked")].map(x => x.value + " " + x.dataset.mk);
    T.forEach(t => { const s = recById(t.id); if (!s) return; const was = s.homeOf || [], now = [...was.filter(g => !G.includes(g)), ...G.filter(g => on.includes(s.id + " " + g))]; if (J([...was].sort()) !== J([...now].sort())) { saveRec(Object.assign({}, s, { homeOf: now })); n++; } });
    closeDialog(); done(n ? "Saved" : "Nothing changed"); });
}
const delAtt = id => `<button class="btn sm danger" data-act="att-del" data-r="${esc(id)}">Delete this list</button>`;
const WEEK_BTN = `<button class="btn" data-act="wk-att">Weekly sheet</button>`;
/* ----- staff ----- */
function dayStaff(){
  const iso = dayDate(), id = "satt-" + iso, rec = recById(id), P = dayTeam(iso), M = marksOf(id, P, iso), open = !!drafts()[id], may = can("sattMark"), info = dayInfo(iso);
  return `<div class="daybar">${dateNav("dy_date", iso, todayISO())}${WEEK_BTN}</div>${closedNote(iso)}
    ${!info.open ? "" : !P.length ? `<div class="empty">No teachers or staff yet.</div>` : `<div class="card attcard"><div class="reghead"><h2>Teachers and staff</h2>${open ? `<span class="tag warn">Not saved</span>` : rec ? `<span class="tag ok">Saved${rec.by ? " by " + esc(rec.by) : ""}</span>` : `<span class="tag">Not marked yet</span>`}<span class="hint">${rec || open ? cntText(cntOf(M, P), SATT) : `${P.length} people`}</span></div>
    ${P.map(p => { const m = M[p.id] || {}, s = m.s || (rec || open || may ? "P" : ""), L = leaveOn(p.id, iso), t = k => `<input type="time" data-att="${k}" data-r="${id}" data-id="${esc(p.id)}" value="${esc(m[k])}" aria-label="${k === "in" ? "Came at" : "Left at"}">`;
      return `<div class="attrow"><div class="who"><b>${esc(p.name)}</b> <span class="hint">${esc(p.staffType)} · ${workOf(p).in}–${workOf(p).out}${L && can("leaveView") ? ` · ${esc(L.ltype)}${L.half ? `, ${L.half === "am" ? "first" : "second"} half` : ""}` : ""}</span></div>${may ? seg("satt-set", id, p.id, s, SATT) : s ? `<span class="st ${s}">${SATT[s]}</span>` : ""}
      ${may ? `<div class="attmore">${s === "P" || s === "L" ? `<label>In ${t("in")}</label><label>Out ${t("out")}</label><span class="hint">${esc([lateBy(p, m) && (isLate(p, m) ? "late by " : "") + minText(lateBy(p, m)) + (isLate(p, m) ? "" : " after start"), earlyBy(p, m) && "left " + minText(earlyBy(p, m)) + " early"].filter(Boolean).join(" · "))}</span>` : ""}${s !== "P" ? `<input type="text" maxlength="120" placeholder="Reason (optional)" data-att="n" data-r="${id}" data-id="${esc(p.id)}" value="${esc(m.n)}" aria-label="Reason">` : ""}</div>` : m.in || m.out || m.n ? `<div class="attmore hint">${esc([m.in && "in " + m.in, m.out && "out " + m.out, m.n].filter(Boolean).join(" · "))}</div>` : ""}</div>`; }).join("")}
    ${may && (open || !rec) ? `<div class="acts"><button class="btn primary" data-act="satt-save">${rec ? "Save changes" : "Save"}</button>${open ? `<button class="btn" data-act="att-drop" data-r="${id}">Undo</button>` : ""}</div>` : may ? `<div class="acts">${delAtt(id)}</div>` : ""}</div>`}`;
}

/* ----- leave ----- */
// one per line in Settings: Name | days a year | unpaid
const leaveTypes = () => String(db.settings.leaveTypes || "").split("\n").map(x => x.split("|").map(y => y.trim())).filter(x => x[0]).map(([name, days, un]) => ({ name, days: +days > 0 ? +days : 0, unpaid: /unpaid/i.test(un || "") }));
const isUnpaid = l => l.unpaid != null ? !!l.unpaid : (leaveTypes().find(t => t.name === l.ltype) || {}).unpaid || false;
// school days of a leave inside a period; holidays and weekends don't count
const leaveDays = (l, from = l.from, to = l.to) => { const a = l.from > from ? l.from : from, b = l.to < to ? l.to : to; return a > b ? 0 : openDays(a, b).length * (l.half ? 0.5 : 1); };
const leaveUsed = (id, type, year) => recsOf("leave").filter(l => l.personId === id && l.status === "Approved" && (!type || l.ltype === type)).reduce((n, l) => n + leaveDays(l, `${year}-01-01`, `${year}-12-31`), 0);
const unpaidDays = (id, ym) => recsOf("leave").filter(l => l.personId === id && l.status === "Approved" && !l.part && isUnpaid(l)).reduce((n, l) => n + leaveDays(l, ym + "-01", ym + "-31"), 0);
const LV_CLS = { Pending: "warn", Approved: "ok", Refused: "bad" };
function dayLeave(){
  const y = todayISO().slice(0, 4), T = leaveTypes(), see = recsOf("leave").filter(l => !l.part), q = ui.lv_f || "", L = see.filter(l => !q || (q === "student" || q === "staff" ? l.who === q : l.status === q)).filter(l => hit(ui.lv_q, l.name, l.ltype, l.reason)).sort((a, b) => (b.status === "Pending") - (a.status === "Pending") || b.from.localeCompare(a.from));
  const me = myStaff(), S = can("leaveView") ? team(todayISO()) : me ? [me] : [], used = S.map(s => [s, T.map(t => leaveUsed(s.id, t.name, y))]);
  return `${!can("leaveView") && can("leaveOwn") && !me ? `<div class="note">Your login is not linked to a staff record yet, so you can't ask for leave here. Ask the office to choose your login on your staff record.</div>` : ""}
    <div class="filters fb open">${searchBox("lv_q", "Search name, type, reason…")}${pickU("lv_f", "Show", [["", "All leave"], ["Pending", "Waiting"], ["Approved", "Approved"], ["Refused", "Refused"], ...(can("attView") && can("leaveView") ? [["staff", "Staff"], ["student", "Students"]] : [])])}</div>
    ${L.length ? `<div class="calwrap">${tbl(["Name", "Type", "When", "School days", "Status", "Reason"], L.slice(0, 300).map(l => [`<button class="linkbtn" data-act="lv-open" data-id="${esc(l.id)}">${esc(nowName(l.personId, l.name))}</button><div class="hint">${l.who === "student" ? esc((recById(l.personId) || {}).cls || "Student") : "Staff"}</div>`, esc(l.ltype), `<div style="min-width:112px">${leaveWhen(l)}</div>`, leaveDays(l), `<span class="tag ${LV_CLS[l.status]}">${l.status === "Pending" ? "Waiting" : l.status}</span>`, esc(l.reason)]))}</div>` : `<div class="empty">No leave recorded${see.length ? " for this choice" : " yet"}.</div>`}
    ${S.length && T.length ? `<div class="card" style="margin-top:14px"><h2>Leave taken in ${y}</h2><div class="calwrap">${tbl(["Name", ...T.map(t => esc(t.name))], used.map(([s, U]) => [esc(s.name), ...U.map((n, i) => T[i].days ? `<span class="${n > T[i].days ? "due-over" : ""}">${n} of ${T[i].days}</span>` : n || "–")]))}</div><p class="hint">Approved leave, counted in school days from January to December. The yearly days are set in Settings → School day.</p></div>` : ""}`;
}
function leaveForm(id, who, pid){
  const l = id && recById(id), own = !l && who === "own", me = own && myStaff(), kind = l ? l.who : who === "student" ? "student" : "staff", at = l ? l.updatedAt : undefined, t = todayISO(), boss = kind === "staff" && can("leaveOk");
  if (own && !me) { toast("Your login is not linked to a staff record yet"); return; }
  const people = l ? [] : kind === "student" ? recsOf("student").filter(isIn).sort(byName).map(s => [s.id, `${s.name} · ${grpName_(grp_(s))}`]) : own ? [[me.id, me.name]] : team(t).map(s => [s.id, s.name]);
  if (!l && !people.length) { toast(kind === "student" ? "There are no students yet" : "There are no staff yet"); return; }
  const types = kind === "student" ? STU_LEAVE : leaveTypes().map(x => x.name), cur = l || {};
  formDialog(l ? `Leave of ${esc(nowName(l.personId, l.name))}` : own ? "Ask for leave" : kind === "student" ? "Student leave" : "Staff leave", `
    ${l ? "" : pickF("Who? *", "pid", own ? people : [["", ""], ...people], own ? me.id : pid || "", { full: true })}
    ${pickF("Type *", "ltype", [...new Set(["", ...types, cur.ltype || ""])], cur.ltype)}${pickF("Part of the day", "half", [["", "Whole day"], ["am", "First half only"], ["pm", "Second half only"]], cur.half)}
    ${field("From *", "from", cur.from || t, { type: "date" })}${field("To *", "to", cur.to || cur.from || t, { type: "date" })}
    ${boss ? pickF("Status", "status", [["Approved", "Approved"], ["Pending", "Waiting for an answer"], ["Refused", "Refused"]], cur.status || "Approved") : ""}
    <label class="full">Reason<textarea name="reason" rows="2" maxlength="400" style="min-height:0">${esc(cur.reason)}</textarea></label>${boss ? field("Answer or note", "answer", cur.answer, { full: true, attrs: 'maxlength="200"' }) : ""}`, own ? "Send request" : "Save", v => {
    if (l && outdated(id, at)) return outdated(id, at);
    const p = l ? { id: l.personId, name: l.name } : recById(v.pid); if (!p) return "Please choose the person."; if (!v.ltype) return "Please choose the type of leave.";
    if (!v.from || !v.to) return "Please enter both dates."; if (v.to < v.from) return "The last day is before the first day."; if (v.half && v.from !== v.to) return "Half a day is only possible for a single date."; if (daysBetween(v.from, v.to) > 400) return "That is more than a year. Please check the dates.";
    if (!openDays(v.from, v.to).length) return "There is no school on these days, so no leave is needed.";
    const clash = recsOf("leave").find(x => x.id !== id && x.personId === p.id && x.status !== "Refused" && x.from <= v.to && x.to >= v.from && !(x.half && v.half && x.half !== v.half)); if (clash) return `${p.name} already has leave ${leaveWhen(clash).replace(/&[a-z]+;/g, "")}.`;
    const ty = leaveTypes().find(x => x.name === v.ltype), status = kind === "student" ? "Approved" : boss ? v.status : "Pending", now = new Date().toISOString();
    const r = Object.assign({ id: "leave-" + uid(), kind: "leave", who: kind, personId: p.id, name: p.name, by: meName(), at: now }, l, { ltype: v.ltype, from: v.from, to: v.to, half: v.half, status, reason: v.reason }, boss ? { answer: v.answer, unpaid: !!(ty ? ty.unpaid : l && l.unpaid) } : {});
    if (boss && status !== "Pending" && (!l || l.status !== status)) Object.assign(r, { decidedBy: meName(), decidedAt: now });
    const over = boss && status === "Approved" && ty && ty.days && leaveUsed(p.id, ty.name, v.from.slice(0, 4)) - (l && l.status === "Approved" && l.ltype === ty.name ? leaveDays(l) : 0) + leaveDays(r) - ty.days;
    if (over > 0 && !confirm(`${p.name} would then have ${over} day${over === 1 ? "" : "s"} more than the ${ty.days} days of ${ty.name.toLowerCase()} a year. Save it anyway?`)) return;
    saveRec(r); closeDialog(); done(own ? "Request sent to the office" : "Leave saved"); offerCover(r); });
}
function leaveCard(id){
  const l = recById(id); if (!l || l.part) return; const mine = l.who === "staff" && l.status === "Pending" && can("leaveOwn") && (myStaff() || {}).id === l.personId, may = l.who === "student" ? can("attMark") : can("leaveOk") || mine;
  const n = l.who === "staff" && l.status !== "Refused" ? openDays(l.from, l.to).slice(0, 60).reduce((k, d) => k + lessonsFor(l.personId, d).filter(x => !l.half || halfHit(l.half, d, x.i)).length, 0) : 0;
  showDialog(`<div class="dlg-h"><b>Leave of ${esc(nowName(l.personId, l.name))}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">${kvRows([["Type", esc(l.ltype) + (l.who === "staff" && isUnpaid(l) ? ` <span class="tag">Unpaid</span>` : "")], ["When", leaveWhen(l)], ["School days", String(leaveDays(l))], ["Status", `<span class="tag ${LV_CLS[l.status]}">${l.status === "Pending" ? "Waiting for an answer" : l.status}</span>`], ["Reason", esc(l.reason)], ["Answer", esc(l.answer)], ["Entered by", esc(l.by)], ["Answered by", esc(l.decidedBy)], ["Lessons affected", n ? String(n) : ""]])}</div>
    <div class="dlg-f">${may ? `<button class="btn danger" data-act="lv-del" data-id="${esc(id)}">Delete</button><button class="btn" data-act="lv-edit" data-id="${esc(id)}">Edit</button>` : ""}${l.status === "Approved" && n && can("subSet") ? `<button class="btn" data-act="tt-go" data-v="cover" data-date="${l.from < todayISO() && l.to >= todayISO() ? todayISO() : l.from}">Substitutes</button>` : ""}${l.status === "Pending" && can("leaveOk") ? `<button class="btn" data-act="lv-no" data-id="${esc(id)}">Refuse</button><button class="btn primary" data-act="lv-yes" data-id="${esc(id)}">Approve</button>` : ""}</div>`);
}
function answerLeave(id, status){
  const l = recById(id); if (!l || l.status !== "Pending") return; const ty = leaveTypes().find(x => x.name === l.ltype), over = status === "Approved" && ty && ty.days ? leaveUsed(l.personId, ty.name, l.from.slice(0, 4)) + leaveDays(l) - ty.days : 0;
  if (over > 0 && !confirm(`${l.name} would then have ${over} day${over === 1 ? "" : "s"} more than the ${ty.days} days of ${ty.name.toLowerCase()} a year. Approve it anyway?`)) return;
  const r = saveRec(Object.assign({}, l, { status, unpaid: !!(ty && ty.unpaid), decidedBy: meName(), decidedAt: new Date().toISOString() })); closeDialog(); done(status === "Approved" ? "Leave approved" : "Leave refused"); offerCover(r);
}
// after a teacher's leave is approved: go straight to the lessons that need someone
function offerCover(l){
  if (l.who !== "staff" || l.status !== "Approved" || !can("subSet") || l.to < todayISO()) return;
  const D = openDays(l.from > todayISO() ? l.from : todayISO(), l.to).slice(0, 60).map(d => [d, coverList(d).filter(x => x.cell.t === l.personId && !x.sub).length]).filter(x => x[1]), n = D.reduce((k, x) => k + x[1], 0); if (!n) return;
  showDialog(`<div class="dlg-h"><b>Substitutes needed</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b"><p>${esc(nowName(l.personId, l.name))} has ${n} lesson${n === 1 ? "" : "s"} during this leave without a substitute.</p>${D.slice(0, 15).map(([d, k]) => `<div class="billrow"><span>${WDAYS[dowOf(d)]}, ${fmtDate(d)}</span><span>${k} lesson${k === 1 ? "" : "s"} <button class="btn sm" data-act="tt-go" data-v="cover" data-date="${d}">Choose</button></span></div>`).join("")}</div><div class="dlg-f"><button class="btn" data-act="close-dlg">Later</button></div>`);
}

/* ----- calendar ----- */
function dayCalendar(){
  const t = todayISO(), old = ui.ev_old === "1", L = recsOf("event").filter(e => old ? e.to < t : e.to >= t).sort((a, b) => (old ? -1 : 1) * a.date.localeCompare(b.date)), by = new Map(); L.forEach(e => { const k = e.date.slice(0, 7); if (!by.has(k)) by.set(k, []); by.get(k).push(e); });
  return `<div class="daybar">${pickU("ev_old", "Show", [["", "Today and later"], ["1", "Past"]])}</div>${[...by].map(([k, E]) => `<div class="card" style="margin-bottom:12px"><h2>${monthName(k)}</h2>${E.map(e => `<div class="billrow"><span><b>${esc(e.title)}</b> <span class="tag">${esc(e.etype)}</span>${e.classes ? ` <span class="hint">${esc(e.classes)}</span>` : ""}${e.note ? `<div class="hint">${esc(e.note)}</div>` : ""}</span><span>${evWhen(e)}${can("calEdit") ? ` <button class="btn sm" data-act="ev-edit" data-id="${esc(e.id)}">Edit</button>` : ""}</span></div>`).join("")}</div>`).join("") || `<div class="empty">${old ? "Nothing in the past." : "Nothing planned. Add holidays first: attendance isn't asked for on those days."}</div>`}
    <p class="hint">School days: ${weekDays().map(d => WDAYS[d]).join(", ") || "none"}. Change them in Settings → School day.</p>`;
}
function eventForm(id){
  const e = id && recById(id), at = e ? e.updatedAt : undefined, c = e || { etype: "Holiday", date: todayISO() }, on = list(c.classes);
  formDialog(e ? "Edit calendar entry" : "Add to the calendar", `${field("Title *", "title", c.title, { full: true, attrs: 'maxlength="100" placeholder="e.g. National Day"' })}${pickF("Type", "etype", EV_TYPES, c.etype)}${pickF("Extra school day: use the timetable of", "asDay", [["", "The same weekday"], ...weekDays().map(d => [String(d), WDAYS[d]])], c.asDay)}
    ${field("From *", "date", c.date, { type: "date" })}${field("To", "to", c.to || "", { type: "date" })}<div class="full"><span class="flabel">Only for these classes (none = the whole school)</span><div class="permgrid">${[...new Set([...clsOrder(), ...on])].map(x => `<label class="rowck"><input type="checkbox" data-evcls="${esc(x)}" ${on.includes(x) ? "checked" : ""}> ${esc(x)}</label>`).join("")}</div></div><label class="full">Note<textarea name="note" rows="2" maxlength="400" style="min-height:0">${esc(c.note)}</textarea></label>`, "Save", v => {
    if (e && outdated(id, at)) return outdated(id, at); if (!v.title) return "Please enter a title."; if (!v.date) return "Please enter the date."; const to = v.to || v.date; if (to < v.date) return "The last day is before the first day."; if (daysBetween(v.date, to) > 200) return "That is a very long time. Please check the dates.";
    const classes = [...document.querySelectorAll("[data-evcls]:checked")].map(x => x.dataset.evcls).join(", "); if (classes && (v.etype === "Holiday" || v.etype === "Extra school day")) return "A holiday or an extra school day is for the whole school. Use “Event” for single classes.";
    saveRec(Object.assign({ id: "event-" + uid(), kind: "event", by: meName() }, e, { title: v.title, etype: v.etype, date: v.date, to, classes, asDay: v.etype === "Extra school day" ? v.asDay : "", note: v.note })); closeDialog(); done("Saved"); },
    e ? `<button type="button" class="btn danger" data-act="ev-del" data-id="${esc(id)}">Delete</button>` : "");
}

/* =====================================================================
   PAGE: TIMETABLE AND SUBSTITUTES
   ===================================================================== */
const ttId = g => "tt-" + slug_(g), ttOf = g => recById(ttId(g)), gridOf = g => (ttOf(g) || {}).grid || {}, classTTs = () => recsOf("tt").filter(t => t.grid), offOf = id => (recById("off-" + id) || {}).off || {};
const ttGroups = () => sortGroups([...groupsOn(todayISO()), ...classTTs().map(grp_)]);
const halfHit = (half, iso, i) => { const n = Math.ceil(lessonsOn(dayInfo(iso).dow) / 2); return half === "am" ? i <= n : i > n; };
const teacherName = c => (c.t && (recById(c.t) || {}).name) || c.n || "";
// why a person is not there on a date (in one lesson, or on the whole day), "" = available
function awayWhy(id, iso, i){
  const s = recById(id); if (!s) return "No longer in the staff list"; if (!hereOn(s, iso)) return s.status === STU_LEFT ? "Left the school" : "Not started yet";
  const l = leaveOn(id, iso); if (l && (!l.half || (i && halfHit(l.half, iso, i)))) return can("leaveView") && !l.part ? l.ltype : "On leave";
  const r = recById("satt-" + iso), m = r && r.marks[id]; if (m && (m.s === "A" || m.s === "E")) return m.s === "A" ? "Absent" : "On leave";
  if (!worksOn(s, iso)) return `Does not work on ${WDAYS[dowOf(iso)]}s`;
  return i && offOf(id)[`${dayInfo(iso).dow}-${i}`] ? "Not available at this time" : "";
}
const subRec = (iso, i, g) => recById(`sub-${iso}-${i}-${slug_(g)}`);
// one lesson of one class on a date: what, who, and what happens when the teacher is away
function lessonAt(g, iso, i){
  const cell = gridOf(g)[`${dayInfo(iso).dow}-${i}`]; if (!cell) return null;
  const why = cell.t ? awayWhy(cell.t, iso, i) : "No teacher set", r = subRec(iso, i, g), sub = r && r.offId === (cell.t || "") ? r : null, bad = sub && sub.toId ? awayWhy(sub.toId, iso, i) : "";
  return { g, iso, i, cell, why, sub: bad ? null : sub, lost: bad ? `${sub.toName}: ${bad.toLowerCase()}` : "" };
}
const allLessons = iso => { const d = dayInfo(iso), out = []; if (d.open) for (const t of classTTs()) for (const k of Object.keys(t.grid)) { const [w, i] = k.split("-").map(Number); if (w === d.dow && i <= lessonsOn(w)) out.push(lessonAt(grp_(t), iso, i)); } return out.sort((a, b) => a.i - b.i || a.g.localeCompare(b.g, undefined, { numeric: true })); };
const coverList = iso => allLessons(iso).filter(x => x.why);
const lessonsFor = (id, iso) => allLessons(iso).filter(x => x.cell.t === id);
// teachers who could take a lesson, the best choice first
function freeFor(x, L = allLessons(x.iso)){
  const from = addDays(x.iso, -30), done = recsOf("sub").filter(s => s.date >= from && s.date <= x.iso), subj = String(x.cell.s).toLowerCase();
  return team(x.iso).filter(s => s.staffType === "Teacher" && s.id !== x.cell.t && !awayWhy(s.id, x.iso, x.i) && !L.some(y => y.i === x.i && y.g !== x.g && (y.sub ? y.sub.toId === s.id : y.cell.t === s.id && !y.sub))).map(s => {
    const same = list(s.subjects).some(z => z.toLowerCase() === subj) || Object.values((subjOf(x.cell.s) || {}).groups || {}).some(a => a.t === s.id) || classTTs().some(t => Object.values(t.grid).some(c => c.t === s.id && String(c.s).toLowerCase() === subj)), knows = Object.values(gridOf(x.g)).some(c => c.t === s.id), day = L.filter(y => y.cell.t === s.id && !y.sub || (y.sub && y.sub.toId === s.id)).length, n = done.filter(d => d.toId === s.id).length;
    return { s, same, knows, day, n, score: (same ? 6 : 0) + (knows ? 2 : 0) - day - n, text: [same && "same subject", knows && "knows the class", `${day} lesson${day === 1 ? "" : "s"} that day`, n && `${n} substitution${n === 1 ? "" : "s"} in 30 days`].filter(Boolean).join(", ") }; }).sort((a, b) => b.score - a.score || byName(a.s, b.s));
}
function setSub(x, to, quiet){
  const id = `sub-${x.iso}-${x.i}-${slug_(x.g)}`, old = recById(id); if (!to) { if (old) dropRec(old); return; }
  const s = to === "self" ? null : recById(to); if (to !== "self" && !s) return;
  saveRec(Object.assign({ id, kind: "sub" }, old, { date: x.iso, les: x.i }, splitG(x.g), { subj: x.cell.s, offId: x.cell.t || "", offName: teacherName(x.cell) || "No teacher", why: x.why === "" ? "Changed by hand" : can("leaveView") ? "On leave" === x.why || leaveTypes().some(t => t.name === x.why) ? "On leave" : x.why : x.why, toId: s ? s.id : "", toName: s ? s.name : "", by: meName() }));
}
const subPick = x => { const F = freeFor(x), cur = x.sub ? x.sub.toId || "self" : ""; if (x.sub && x.sub.toId && !F.some(f => f.s.id === cur)) F.unshift({ s: { id: cur, name: x.sub.toName }, text: "chosen, but has another lesson now" });
  return `<select data-sub="${esc(x.g)}" data-i="${x.i}" data-date="${x.iso}" aria-label="Substitute for ${esc(x.cell.s)}, lesson ${x.i}"><option value="">${F.length ? "Choose…" : "No teacher is free"}</option>${F.map(f => `<option value="${esc(f.s.id)}" ${f.s.id === cur ? "selected" : ""}>${esc(f.s.name)}${f.s.id === cur && !f.text.startsWith("chosen") ? "" : ` (${esc(f.text)})`}</option>`).join("")}<option value="self" ${cur === "self" ? "selected" : ""}>No teacher: self-study</option></select>`; };

const TT_TABS = [["class", "Classes"], ["teacher", "Teachers"], ["cover", "Away & substitutes"], ["free", "Who is free?"], ["extra", "Extra classes"]];
const ttDate = () => ui.tt_date || todayISO();
function renderTT(){
  const cur = TT_TABS.some(t => t[0] === ui.ttTab) ? ui.ttTab : myStaff() && !can("ttEdit") ? "teacher" : "class", n = coverList(todayISO()).filter(x => !x.sub).length, edit = ui.tt_edit === "1" && can("ttEdit");
  return pageTop("Timetable", (can("rep_timetable") ? `<button class="btn" data-act="rep-go" data-tab="timetable">Reports</button>` : "") + `<button class="btn" data-act="tt-print">Print</button>${can("repPdf") || can("ttEdit") || myStaff() ? `<button class="btn" data-act="tt-share">Share</button>` : ""}` + (can("ttEdit") && (cur === "class" || cur === "teacher") ? `<button class="btn ${edit ? "primary" : ""}" data-act="tt-edit">${edit ? "Finish editing" : cur === "class" ? "Edit timetable" : "Edit availability"}</button>` : "")) + noDaily() +
    sectionTabs("ttTab", TT_TABS.map(([k, l]) => [k, l, k === "cover" && n ? n : null]), cur) + (weekDays().length ? { class: ttClass, teacher: ttTeacher, cover: ttCover, free: ttFree, extra: extraTab }[cur](edit) : `<div class="empty">No school days are set. The Admin can set them in Settings → School day.</div>`);
}
const mondayOf = iso => addDays(iso, -((dowOf(iso) + 6) % 7));
// the dates of the shown week, an extra school day included
const weekOf = iso => { const m = mondayOf(iso); return [0, 1, 2, 3, 4, 5, 6].map(i => addDays(m, i)).filter(d => lessonsOn(dowOf(d)) || dayInfo(d).open); };
const weekNav = iso => { const m = mondayOf(iso); return `<span class="datenav"><button class="btn sm" data-act="day-step" data-k="tt_date" data-d="-7" aria-label="Week before">‹</button><b>${fmtDate(m)} – ${fmtDate(addDays(m, 6))}</b><button class="btn sm" data-act="day-step" data-k="tt_date" data-d="7" aria-label="Next week">›</button>${mondayOf(todayISO()) === m ? "" : `<button class="btn sm" data-act="day-step" data-k="tt_date" data-d="0">This week</button>`}</span>`; };
// cols: [{ h, n (lessons), cell: i => html }]
function ttTable(cols){
  const max = Math.max(0, ...cols.map(c => c.n)), alt = [...new Set(cols.filter(c => c.n && c.dow != null && planFor(c.dow) !== db.settings.dayPlan).map(c => c.dow))];
  return `<div class="calwrap"><table class="rep ttab"><thead><tr><th>Lesson</th>${cols.map(c => `<th>${c.h}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: max }, (_, x) => x + 1).map(i => { const t = lessonTime(i), b = i < max && [breakText(i), ...alt.map(d => breakText(i, d) && `${WDAYS[d].slice(0, 3)}: ${breakText(i, d)}`)].filter(Boolean).join(" · ");
    return `<tr><td class="ttl"><b>${i}</b><div class="hint">${t[0]}–${t[1]}</div></td>${cols.map(c => { const o = c.dow == null ? t : lessonTime(i, c.dow); return i > c.n ? `<td class="ttx"></td>` : `<td>${o.join() === t.join() ? "" : `<div class="hint">${o[0]}–${o[1]}</div>`}${c.cell(i)}</td>`; }).join("")}</tr>${b ? `<tr class="ttbreak"><td colspan="${cols.length + 1}">${b}</td></tr>` : ""}`; }).join("")}</tbody></table></div>`;
}
const dayHead = d => { const x = dayInfo(d); return `${WDAYS[dowOf(d)].slice(0, 3)} <span class="hint">${fmtDate(d).replace(/ \d{4}$/, "")}</span>${x.open ? "" : `<div class="hint">${esc(x.why)}</div>`}`; };
const lessonBox = (x, top, teacher) => `<${can("subSet") ? `button type="button" data-act="les-open" data-g="${esc(x.g)}" data-i="${x.i}" data-date="${x.iso}"` : "div"} class="les ${x.why ? x.sub ? "cov" : "gap" : x.sub ? "cov" : ""}"><b>${esc(top)}</b>${teacher === false ? "" : `<span class="${x.why || x.sub ? "off" : ""}">${esc(teacherName(x.cell) || "No teacher")}</span>`}${x.why ? `<i>${esc(x.why)}</i>` : ""}${x.sub ? `<em>${x.sub.toId ? "→ " + esc(x.sub.toName) : "Self-study"}</em>` : x.why ? `<em class="need">${x.lost ? esc(x.lost) : "Needs a substitute"}</em>` : ""}</${can("subSet") ? "button" : "div"}>`;
const curClass = () => { const G = ttGroups(); return G.includes(ui.tt_g) ? ui.tt_g : G[0]; };
const classCols = (g, iso) => weekOf(iso).map(d => ({ h: dayHead(d), dow: dayInfo(d).dow, n: dayInfo(d).open ? lessonsOn(dayInfo(d).dow) : 0, cell: i => { const x = lessonAt(g, d, i); return x ? lessonBox(x, x.cell.s) : ""; } }));
function ttClass(edit){
  const G = ttGroups(), g = curClass(), iso = ttDate(); if (!g) return `<div class="empty">Add students with a class first. Each class then gets its own timetable here.</div>`;
  const has = Object.keys(gridOf(g)).length;
  return `<div class="daybar">${G.map(x => `<button type="button" class="btn sm ${x === g ? "primary" : ""}" data-act="tt-g" data-g="${esc(x)}">${esc(grpName_(x))}</button>`).join("")}</div>
  ${edit ? `<div class="note">Editing the weekly timetable of <b>${esc(grpName_(g))}</b>. It applies to every week. Click a lesson to choose the subject and the teacher.</div><div class="acts" style="margin:10px 0">${G.length > 1 ? `<button class="btn sm" data-act="tt-copy">Copy the subjects of another class</button>` : ""}${has ? `<button class="btn sm danger" data-act="tt-clear">Empty this timetable</button>` : ""}</div>
    ${ttTable(weekDays().map(d => ({ h: WDAYS[d], dow: d, n: lessonsOn(d), cell: i => { const c = gridOf(g)[`${d}-${i}`], bad = c && c.t && clashOf(g, `${d}-${i}`, c.t); return `<button type="button" class="les ${c ? bad ? "gap" : "" : "add"}" data-act="tt-cell" data-key="${d}-${i}">${c ? `<b>${esc(c.s)}</b><span>${esc(teacherName(c) || "No teacher")}</span>${bad ? `<em class="need">${esc(bad)}</em>` : ""}` : "+"}</button>`; } })))}`
  : `<div class="daybar">${weekNav(iso)}</div>${has ? ttTable(classCols(g, iso)) + `<p class="hint">Teachers who are away are crossed out for that date, with the substitute below.${can("subSet") ? " Click a lesson to choose a substitute." : ""}</p>` : `<div class="empty">No timetable for ${esc(grpName_(g))} yet.${can("ttEdit") ? ` <button class="btn primary" data-act="tt-edit">Make the timetable</button>` : ""}</div>`}${extraWeek(iso, x => grp_(x) === g)}`}`;
}
// is this teacher already in another class at that time, or not available then?
function clashOf(g, key, id){
  const o = classTTs().find(t => grp_(t) !== g && t.grid[key] && t.grid[key].t === id && !(t.grid[key].joint && (gridOf(g)[key] || {}).joint)), s = recById(id);
  return !s || s.status === STU_LEFT ? "No longer at the school" : o ? `Also in ${grpName_(grp_(o))}` : (s.workDays || []).length && !s.workDays.includes(WDAYS[key.split("-")[0]].slice(0, 3)) ? `Does not work on ${WDAYS[key.split("-")[0]]}s` : offOf(id)[key] ? "Not available then" : "";
}
const subjects = () => [...new Set([...recsOf("subject").map(s => s.name), ...classTTs().flatMap(t => Object.values(t.grid).map(c => c.s)), ...recsOf("staff").flatMap(s => list(s.subjects))])].filter(Boolean).sort();
function cellForm(g, key){
  const [d, i] = key.split("-").map(Number), c = gridOf(g)[key] || {}, T = recsOf("staff").filter(s => s.status !== STU_LEFT && (s.staffType === "Teacher" || s.id === c.t)).sort(byName), t = lessonTime(i, d), at = (ttOf(g) || {}).updatedAt;
  const f = formDialog(`${esc(grpName_(g))}: ${WDAYS[d]}, lesson ${i} <span class="hint">${t[0]}–${t[1]}</span>`, `${field("Subject *", "s", c.s, { attrs: 'list="dl-subj" maxlength="40" autocomplete="off"' })}<datalist id="dl-subj">${subjects().map(s => `<option value="${esc(s)}">`).join("")}</datalist>
    <label>Teacher<select name="t"><option value="">No teacher yet</option>${T.map(s => { const x = clashOf(g, key, s.id); return `<option value="${esc(s.id)}" ${s.id === c.t ? "selected" : ""}>${esc(s.name)}${s.subjects ? ` (${esc(s.subjects)})` : ""}${x ? ` – ${esc(x[0].toLowerCase() + x.slice(1))}` : ""}</option>`; }).join("")}</select></label>
    <div class="full"><span class="flabel">Same lesson also on</span><div class="ttdays">${weekDays().filter(x => x !== d).flatMap(x => Array.from({ length: lessonsOn(x) }, (_, n) => n + 1).filter(n => n === i).map(n => { const o = gridOf(g)[`${x}-${n}`]; return `<label class="rowck"><input type="checkbox" data-also="${x}-${n}"> ${WDAYS[x]}${o ? ` <span class="hint">replaces ${esc(o.s)}</span>` : ""}</label>`; })).join("")}</div></div>
    <label class="full rowck"><input type="checkbox" name="joint" value="1" ${c.joint ? "checked" : ""}> Taught together with another class (the same teacher may be in both)</label>`, "Save", v => {
    if (((ttOf(g) || {}).updatedAt) !== at) return "This timetable was changed while you had it open. Close this and open the lesson again."; if (!v.s) return "Please enter the subject.";
    const keys = [key, ...[...document.querySelectorAll("[data-also]:checked")].map(x => x.dataset.also)], s = v.t && recById(v.t);
    if (s) for (const k of keys) { const o = clashOf(g, k, s.id), together = v.joint && o.startsWith("Also in"); if (o && !together) return `${s.name} can't teach on ${WDAYS[k.split("-")[0]]}, lesson ${k.split("-")[1]}: ${o[0].toLowerCase() + o.slice(1)}.`; }
    const now = Object.assign({}, gridOf(g)), put = (r, k, x) => { r[k] = x; };
    keys.forEach(k => put(now, k, Object.assign({ s: v.s, t: s ? s.id : "", n: s ? s.name : "" }, v.joint ? { joint: true } : {})));
    saveTT(g, now);
    // the other class of a joint lesson is marked as well, so neither shows a clash
    if (s && v.joint) for (const k of keys) classTTs().filter(x => grp_(x) !== g && x.grid[k] && x.grid[k].t === s.id && !x.grid[k].joint).forEach(x => saveRec(Object.assign({}, x, { grid: Object.assign({}, x.grid, { [k]: Object.assign({}, x.grid[k], { joint: true }) }) })));
    closeDialog(); done("Saved"); }, c.s ? `<button type="button" class="btn danger" data-act="tt-empty" data-key="${key}">Remove</button>` : "");
  // choosing a subject first puts the teacher of that subject in
  f.s.addEventListener("change", () => { const a = assigned(g, f.s.value); if (a && a.t && !clashOf(g, key, a.t) && T.some(x => x.id === a.t)) { f.t.value = a.t; return; } if (f.t.value) return; const s = T.find(x => list(x.subjects).some(z => z.toLowerCase() === f.s.value.trim().toLowerCase()) && !clashOf(g, key, x.id)); if (s) f.t.value = s.id; });
}
const saveTT = (g, grid) => saveRec(Object.assign({ id: ttId(g), kind: "tt" }, ttOf(g), splitG(g), { name: grpName_(g), grid }));
const teachersAll = () => { const used = new Set(classTTs().flatMap(t => Object.values(t.grid).map(c => c.t))); return recsOf("staff").filter(s => s.status !== STU_LEFT && (s.staffType === "Teacher" || used.has(s.id))).sort(byName); };
const curTeacher = () => { const T = teachersAll(); return T.find(s => s.id === ui.tt_t) || T.find(s => s === myStaff()) || T[0]; };
function teacherCols(s, iso){
  return weekOf(iso).map(d => { const L = dayInfo(d).open ? allLessons(d) : [], k = dayInfo(d).dow; return { h: dayHead(d), dow: k, n: dayInfo(d).open ? lessonsOn(k) : 0, cell: i => {
    const own = L.filter(x => x.i === i && x.cell.t === s.id), cov = L.filter(x => x.i === i && x.sub && x.sub.toId === s.id && x.cell.t !== s.id), why = awayWhy(s.id, d, i);
    return own.map(x => lessonBox(x, `${grpName_(x.g)} · ${x.cell.s}`, false)).join("") + cov.map(x => `<div class="les cov"><b>${esc(grpName_(x.g))} · ${esc(x.cell.s)}</b><i>Substitute for ${esc(x.sub.offName)}</i></div>`).join("") || (why ? `<div class="les na">${esc(why)}</div>` : ""); } }; });
}
function ttTeacher(edit){
  const T = teachersAll(), s = curTeacher(), iso = ttDate(); if (!s) return `<div class="empty">Add teachers on the Teachers & staff page first.</div>`;
  const n = classTTs().reduce((k, t) => k + Object.values(t.grid).filter(c => c.t === s.id).length, 0), all = weekDays().reduce((k, d) => k + lessonsOn(d), 0), why = awayWhy(s.id, todayISO());
  return `<div class="daybar"><select data-ui="tt_t" aria-label="Teacher">${T.map(x => `<option value="${esc(x.id)}" ${x === s ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>${edit ? "" : weekNav(iso)}<span class="hint">${n} of ${all} lessons a week${s.subjects ? ` · ${esc(s.subjects)}` : ""}</span>${why ? `<span class="tag bad">Away today: ${esc(why)}</span>` : `<span class="tag ok">Available today</span>`}</div>
  ${edit ? `<div class="note">Click the times when <b>${esc(s.name)}</b> never works, e.g. for part-time teachers. For single days, record leave instead.</div>` + ttTable(weekDays().map(d => ({ h: WDAYS[d], dow: d, n: lessonsOn(d), cell: i => { const k = `${d}-${i}`, off = offOf(s.id)[k], x = classTTs().filter(t => t.grid[k] && t.grid[k].t === s.id); return `<button type="button" class="les ${off ? "na" : ""}" data-act="tt-off" data-key="${k}" data-id="${esc(s.id)}" aria-pressed="${!!off}">${x.map(t => `<b>${esc(grpName_(grp_(t)))} · ${esc(t.grid[k].s)}</b>`).join("")}<span>${off ? "Not available" : "Available"}</span></button>`; } })))
    : ttTable(teacherCols(s, iso)) + extraWeek(iso, x => x.t === s.id)}`;
}
/* ----- away and substitutes on one day ----- */
function ttCover(){
  const iso = ttDate(), info = dayInfo(iso), L = coverList(iso), hand = allLessons(iso).filter(x => !x.why && x.sub), away = team(iso).filter(s => s.staffType === "Teacher").map(s => [s, awayWhy(s.id, iso) || (leaveOn(s.id, iso) ? `On leave, ${leaveOn(s.id, iso).half === "am" ? "first" : "second"} half` : "")]).filter(x => x[1]), open = L.filter(x => !x.sub), may = can("subSet");
  const row = x => [`<b>${x.i}</b> <span class="hint">${timeOn(x.iso, x.i)[0]}</span>`, esc(grpName_(x.g)), esc(x.cell.s), `${esc(teacherName(x.cell) || "No teacher")}<div class="hint">${esc(x.why || "Changed by hand")}</div>`, (may ? subPick(x) : x.sub ? esc(x.sub.toName || "Self-study") : `<span class="due-over">Nobody yet</span>`) + (x.lost ? `<div class="hint due-over">${esc(x.lost)}</div>` : "")];
  const told = [...new Set([...L, ...hand].filter(x => x.sub && x.sub.toId).map(x => x.sub.toId))].map(recById).filter(Boolean);
  return `<div class="daybar">${dateNav("tt_date", iso)}${may && open.length > 0 ? `<button class="btn primary" data-act="cov-fill">Fill ${open.length} with the best choice</button>` : ""}</div>${closedNote(iso)}
    ${info.open ? `<div class="card" style="margin-bottom:12px"><h2>Teachers away on ${WDAYS[dowOf(iso)]}, ${fmtDate(iso)}</h2>${away.map(([s, w]) => `<div class="billrow"><span><b>${esc(s.name)}</b></span><span>${esc(w)} · ${lessonsFor(s.id, iso).length} lesson${lessonsFor(s.id, iso).length === 1 ? "" : "s"}</span></div>`).join("") || `<p class="hint">No teacher is away. Record leave or mark a teacher absent, and their lessons appear here.</p>`}${can("leaveOk") ? `<div class="acts"><button class="btn" data-act="lv-new" data-who="staff">+ Staff leave</button></div>` : ""}</div>
    ${L.length ? `<h3>Lessons that need someone</h3><div class="calwrap covtab">${tbl(["Lesson", "Class", "Subject", "Teacher away", "Substitute"], L.map(row))}</div>` : away.length ? `<div class="empty">No lessons are affected.</div>` : ""}${hand.length ? `<h3>Other changes for this day</h3><div class="calwrap covtab">${tbl(["Lesson", "Class", "Subject", "Teacher", "Substitute"], hand.map(row))}</div>` : ""}
    ${may && told.length && told.some(s => s.phone) ? `<h3>Tell the substitutes</h3><div class="acts">${told.filter(s => s.phone).map(s => `<button class="btn wa" data-act="cov-tell" data-id="${esc(s.id)}">${esc(s.name)}</button>`).join("")}</div>` : ""}` : ""}`;
}
function lessonDialog(g, i, iso){
  const x = lessonAt(g, iso, i); if (!x) return; const t = timeOn(iso, i);
  showDialog(`<div class="dlg-h"><b>${esc(grpName_(g))}: ${esc(x.cell.s)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">${kvRows([["When", `${WDAYS[dowOf(iso)]}, ${fmtDate(iso)}, lesson ${i} (${t[0]}–${t[1]})`], ["Teacher", esc(teacherName(x.cell) || "No teacher")], ["Away", esc(x.why)], ["Problem", esc(x.lost)]])}<label class="flabel" style="margin-top:12px">Substitute for this day${subPick(x)}</label><p class="hint">Only teachers who are free at this time are listed, the best choice first. This changes only this date, not the weekly timetable.</p></div><div class="dlg-f"><button class="btn primary" data-act="close-dlg">Done</button></div>`);
}
/* ----- who is free ----- */
function ttFree(){
  const iso = ttDate(), info = dayInfo(iso), n = info.open ? lessonsOn(info.dow) : 0, L = allLessons(iso);
  return `<div class="daybar">${dateNav("tt_date", iso)}</div>${closedNote(iso)}${n ? `<div class="calwrap"><table class="rep ttab"><thead><tr><th>Teacher</th>${Array.from({ length: n }, (_, i) => `<th>${i + 1} <span class="hint">${lessonTime(i + 1, info.dow)[0]}</span></th>`).join("")}</tr></thead><tbody>${teachersAll().map(s => `<tr><td><b>${esc(s.name)}</b></td>${Array.from({ length: n }, (_, k) => { const i = k + 1, w = awayWhy(s.id, iso, i), sub = L.filter(x => x.i === i && x.sub && x.sub.toId === s.id), own = L.filter(x => x.i === i && x.cell.t === s.id && !(x.sub && x.sub.toId !== s.id));
    return `<td>${sub.length ? `<div class="les cov">${sub.map(x => esc(grpName_(x.g))).join(", ")}<i>substitute</i></div>` : w ? `<div class="les na">${esc(w)}</div>` : own.length ? `<div class="les">${own.map(x => esc(grpName_(x.g))).join(", ")}</div>` : `<div class="les free">Free</div>`}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>` : ""}`;
}
/* ----- print ----- */
function printTT(share){
  const cur = $("#main .sectabs [aria-current]")?.dataset.v || ui.ttTab || "class", iso = ttDate(), wk = `Week of ${fmtDate(mondayOf(iso))}`;
  const S = cur === "teacher" ? [curTeacher()].filter(Boolean).map(s => [s.name, wk, ttTable(teacherCols(s, iso)) + extraWeek(iso, x => x.t === s.id)]) : cur === "extra" ? [["Extra classes", fmtDate(todayISO()), extraTab()]] : cur === "class" ? [curClass()].filter(Boolean).map(g => [grpName_(g), wk, ttTable(classCols(g, iso)) + extraWeek(iso, x => grp_(x) === g)]) : cur === "free" ? [["Teachers", fmtDate(iso), ttFree()]] : [["Substitutes", `${WDAYS[dowOf(iso)]}, ${fmtDate(iso)}`, [...coverList(iso), ...allLessons(iso).filter(x => !x.why && x.sub)].length ? tbl(["Lesson", "Class", "Subject", "Teacher away", "Substitute"], [...coverList(iso), ...allLessons(iso).filter(x => !x.why && x.sub)].map(x => [`${x.i} (${timeOn(x.iso, x.i)[0]})`, esc(grpName_(x.g)), esc(x.cell.s), esc(teacherName(x.cell)), esc(x.sub ? x.sub.toName || "Self-study" : "")])) : "<p>No lessons need a substitute.</p>"]];
  if (!S.length) { toast("Nothing to print"); return; }
  const box = document.createElement("div"); box.innerHTML = S.map(([a, b, h]) => `<section><h1>${esc(a)}</h1><p>${esc(db.settings.schoolName)} · ${esc(b)}</p>${h}</section>`).join("");
  box.querySelectorAll(".daybar, .acts, .noprint, p.hint").forEach(e => e.remove()); box.querySelectorAll("button").forEach(b => { const d = document.createElement("div"); d.className = b.className; d.innerHTML = b.innerHTML; b.replaceWith(d); });
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(S[0][0])} timetable</title><style>@page{size:A4 landscape;margin:10mm}body{font:12px/1.35 "Segoe UI",Roboto,Arial,sans-serif;color:#17323a;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:20px;margin:0}p{margin:2px 0 10px;color:#51666d}table{border-collapse:collapse;width:100%}th,td{border:1px solid #b9c9cd;padding:5px;text-align:left;vertical-align:top}th{background:#e8f3f2}.les b,.les span,.les i,.les em{display:block;font-style:normal}.les .off{text-decoration:line-through;color:#777}.les em{font-weight:600}.hint{color:#51666d;font-size:10.5px;font-weight:400}.scrollx{overflow:visible}.ttbreak td{background:#f4f7f7;text-align:center;font-size:11px;padding:2px}</style></head><body>${box.innerHTML}</body></html>`;
  if (share) { const t = cur === "teacher" && curTeacher(), day = cur === "cover" || cur === "free", L = t ? weekOf(iso).flatMap(d => [`*${WDAYS[dowOf(d)]}*`, ...allLessons(d).filter(x => x.sub ? x.sub.toId === t.id : x.cell.t === t.id && !x.why).map(x => `${x.i}. ${timeOn(x.iso, x.i)[0]} ${grpName_(x.g)}, ${x.cell.s}${x.sub ? ` (for ${x.sub.offName})` : ""}`)]) : cur === "cover" ? allLessons(iso).filter(x => x.why || x.sub).map(x => `Lesson ${x.i}, ${grpName_(x.g)}, ${x.cell.s}: ${teacherName(x.cell) || "no teacher"} → ${x.sub ? x.sub.toName || "self-study" : "nobody yet"}`) : [];
    openShare({ title: `${S[0][0]} timetable`, wide: true, html, perm: "ttView", text: `${db.settings.schoolName}\n${S[0][0]}, ${S[0][1]}${L.length ? "\n\n" + L.join("\n") : ""}`, to: t && can("teachers") ? [{ name: t.name, phone: t.phone, email: t.email }] : staffTo() }); return; }
  printHtml(html, {});
  logAct("Timetable printed", null, `${S[0][0]}, ${S[0][1]}`, "ttView"); save();
}

/* =====================================================================
   ON OTHER PAGES
   ===================================================================== */
function attSummary(id){
  if (!can("attView")) return ""; const from = `${curYear().slice(0, 4)}-08-01`, R = recsOf("att").filter(r => r.date >= from && r.roll.includes(id)), n = { P: 0, A: 0, L: 0, E: 0 }; if (!R.length) return ""; const last = [];
  R.sort((a, b) => b.date.localeCompare(a.date)).forEach(r => { const s = stateOf(r, id, r.date); n[s || "P"]++; if (s && s !== "P" && last.length < 5) last.push(`${fmtDate(r.date)}: ${ATT[s].toLowerCase()}`); });
  return `<h3>Attendance this school year</h3><p><b>${pct(n.P + n.L, R.length)}</b> present · ${n.A} absent · ${n.L} late · ${n.E} excused <span class="hint">of ${R.length} marked days</span></p>${last.length ? `<p class="hint">Latest: ${last.join(" · ")}</p>` : ""}`;
}
function staffDaySummary(s){
  const y = todayISO().slice(0, 4), T = can("leaveView") ? leaveTypes().map(t => [t, leaveUsed(s.id, t.name, y)]).filter(x => x[1]) : [], n = can("ttView") ? classTTs().reduce((k, t) => k + Object.values(t.grid).filter(c => c.t === s.id).length, 0) : 0;
  return `${T.length ? `<h3>Leave in ${y}</h3><p>${T.map(([t, k]) => `${esc(t.name)}: <b>${k}</b>${t.days ? ` of ${t.days}` : ""}`).join(" · ")}</p>` : ""}${can("ttView") ? (X => X.length ? `<h3>Teaches</h3><p>${X.map(([k, G]) => `<b>${esc(k)}</b>: ${esc(G.map(grpName_).join(", "))}`).join(" · ")}</p>` : "")(subjRecs().map(r => [r.name, Object.keys(r.groups).filter(g => r.groups[g].t === s.id)]).filter(x => x[1].length)) : ""}${n ? `<h3>Timetable</h3><p>${n} lessons a week <button class="linkbtn" data-act="tt-go" data-v="teacher" data-t="${esc(s.id)}">Open timetable</button></p>` : ""}`;
}
function dayTiles(){
  if (!can("attView") && !can("ttView")) return ""; const F = todayFacts(); if (!F.open || (!F.G.length && !classTTs().length)) return "";
  const tile = (l, v, act, x, al) => `<button type="button" class="card kpi ${al ? "alert" : ""}" data-act="${act}" data-v="${x}"><div class="l">${l}</div><div class="v">${v}</div></button>`;
  return `<h3>At school today</h3><div class="grid kpis">${can("attView") && F.G.length ? tile("Classes marked", `${F.G.length - F.left.length} of ${F.G.length}`, "day-tab", "stu") + tile("Students absent", F.absent.length, "day-tab", "today") : ""}${can("ttView") ? tile("Staff away", F.staffAway.length, "tt-go", "cover") + tile("Lessons without a teacher", F.cover.length, "tt-go", "cover", F.cover.length) : ""}</div>`;
}
function planCard(p, key, title, dow, n){
  const B = p.breaks || [], bad = planWrong(dow), a = `data-plan="${key}"`;
  return `<h3>${title}</h3><div class="form"><label>First lesson starts at<input type="time" ${a} data-dayp="start" value="${esc(p.start)}"></label><label>Minutes per lesson<input type="number" min="10" max="180" ${a} data-dayp="mins" value="${esc(p.mins)}"></label></div>
    <h3>Recess, lunch and other breaks</h3>${[0, 1, 2, 3].map(i => { const b = B[i] || {}; return `<div class="brkrow"><input type="text" list="dl-brk" maxlength="30" ${a} data-dayp="bname" data-i="${i}" value="${esc(b.name || (+b.after ? "Break" : ""))}" placeholder="Name" aria-label="Name of break ${i + 1}"><label>after lesson <input type="number" min="0" max="12" ${a} data-dayp="after" data-i="${i}" value="${esc(b.after || "")}"></label><label><input type="number" min="0" max="180" ${a} data-dayp="bmins" data-i="${i}" value="${esc(b.mins || "")}"> minutes</label></div>`; }).join("")}
    <h3>Lesson times</h3><p class="hint">Worked out from the start time. Type a time to fix a lesson by hand; the lessons after it follow on.</p><div class="calwrap"><table class="rep"><thead><tr><th>Lesson</th><th>Starts</th><th>Ends</th><th></th></tr></thead><tbody>${Array.from({ length: n }, (_, x) => x + 1).map(i => { const t = lessonTime(i, dow), c = (p.times || {})[i]; return `<tr><td><b>${i}</b></td>${[0, 1].map(k => `<td><input type="time" ${a} data-dayp="t${k}" data-i="${i}" value="${t[k]}" aria-label="Lesson ${i} ${k ? "ends" : "starts"}"></td>`).join("")}<td>${c ? `<button class="btn sm" data-act="plan-auto" ${a} data-i="${i}">Automatic</button>` : ""}</td></tr>${i < n && breakText(i, dow) ? `<tr class="ttbreak"><td colspan="4">${breakText(i, dow)}</td></tr>` : ""}`; }).join("")}</tbody></table></div>${bad ? `<div class="warnbox">${bad}</div>` : ""}`;
}
function daySettings(){
  const p = db.settings.dayPlan, w = db.settings.workPlan, alt = p.alt || { days: [] }, main = weekDays().filter(d => !(alt.days || []).includes(d)), most = D => Math.max(0, ...D.map(lessonsOn)), own = weekDays().filter(d => (alt.days || []).includes(d));
  return `<div class="card"><h2>School week</h2><p class="hint">How many lessons there are on each weekday. 0 means no school, so no attendance is asked for. Holidays and extra school days are in Attendance & leave → Calendar.</p>
    <div class="weekset">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label>${WDAYS[d]}<input type="number" min="0" max="12" data-dayp="week" data-d="${d}" value="${lessonsOn(d)}"></label>`).join("")}</div></div>
  <div class="card"><h2>Lessons and breaks</h2><datalist id="dl-brk"><option value="Recess"><option value="Lunch"><option value="Prayer"><option value="Assembly"><option value="Break"></datalist>${planCard(p, "", main.length < weekDays().length ? main.map(d => WDAYS[d]).join(", ") || "Other days" : "Every school day", null, most(main.length ? main : weekDays()))}
    <h3>Days with other times</h3><p class="hint">For example a short Friday. Tick the day, then set its own times and breaks.</p><div class="ttdays">${weekDays().map(d => `<label class="rowck"><input type="checkbox" data-dayp="altday" data-d="${d}" ${(alt.days || []).includes(d) ? "checked" : ""}> ${WDAYS[d]}</label>`).join("")}</div>${own.length ? planCard(alt, "alt", own.map(d => WDAYS[d]).join(", "), own.reduce((a, b) => lessonsOn(b) > lessonsOn(a) ? b : a), most(own)) : ""}</div>
  <div class="card"><h2>Working hours of staff</h2><div class="form"><label>Work starts<input type="time" data-workp="in" value="${esc(w.in)}"></label><label>Work ends<input type="time" data-workp="out" value="${esc(w.out)}"></label><label>Counts as late after (minutes)<input type="number" min="0" max="120" data-workp="grace" value="${esc(w.grace)}"></label></div><p class="hint">For everyone who has no hours of their own. Set other hours or part-time days on the person: Teachers & staff → Edit. When you type the time someone came, the tracker marks them as late by itself.</p>${w.out <= w.in ? `<div class="warnbox">Work ends before it starts.</div>` : ""}</div>
  <div class="card"><h2>Exams and grades</h2><div class="form"><label class="full">Terms, separated by commas<input type="text" data-set="terms" value="${esc(db.settings.terms)}"></label><label class="full">Grades, one per line: Grade | from how many percent<textarea data-set="gradeScale" rows="7" style="min-height:0">${esc(db.settings.gradeScale)}</textarea></label><label>Pass mark, %<input type="number" min="0" max="100" data-set="passMark" value="${esc(db.settings.passMark)}"></label><label class="full">Grades in words, for activities and small children<input type="text" data-set="gradeWords" value="${esc(db.settings.gradeWords)}"></label></div></div>
  <div class="card"><h2>Leave for staff</h2><div class="form"><label class="full">Types of leave, one per line: Name | days a year | unpaid<textarea data-set="leaveTypes" rows="6" style="min-height:0">${esc(db.settings.leaveTypes)}</textarea><span class="hint" style="font-weight:400">Days and “unpaid” can be left out. Example: Sick leave | 15. Unpaid days are suggested as a deduction when you pay a salary.</span></label></div></div>
  <div class="card"><h2>Teacher logins</h2><p class="hint">To let a teacher mark attendance: add a user with the role <b>Teacher</b> under Users & access roles, then open the teacher on Teachers & staff, choose <b>Edit</b> and pick that login. Teachers see only the classes in their timetable, the classes they are class teacher of or teach a subject in, and classes they take as a substitute that day.</p></div>`;
}

/* ---------- clicks and typing ---------- */
function dailyAction(act, el){
  const id = el.dataset.id, D = el.dataset; if (own(DAILY_NEEDS, act) && !can(DAILY_NEEDS[act])) { toast("Your role can't do this"); return true; }
  const people = r => r.startsWith("satt-") ? dayTeam(r.slice(5)) : (iso => rollOf(groupsOn(iso).find(g => attId(g, iso) === r) || grp_(recById(r) || {}), iso))(r.slice(4, 14)), isoFrom = r => r.startsWith("satt-") ? r.slice(5) : r.slice(4, 14);
  switch (act) {
    case "plan-auto": { if (!can("settings")) return true; const all = db.settings.dayPlan = JSON.parse(J(db.settings.dayPlan)), p = D.plan === "alt" ? all.alt : all; if (p.times) delete p.times[D.i]; settingsChanged(); render(); return true; }
    case "day-tab": ui.view = "day"; ui.dyTab = D.v; ui.dy_date = ""; render(); window.scrollTo(0, 0); return true;
    case "day-step": { const cur = D.k === "dy_date" ? dayDate() : ttDate(), v = +D.d ? addDays(cur, +D.d) : ""; ui[D.k] = v; render(); return true; }
    case "att-set": case "satt-set": { const M = editMarks(D.r, people(D.r), isoFrom(D.r)); M[id] = Object.assign({}, M[id], { s: D.v }); if (act === "att-set" && D.v !== "L") delete M[id].in; if (act === "satt-set" && (D.v === "A" || D.v === "E")) { delete M[id].in; delete M[id].out; } render(); document.querySelector(`[data-act="${act}"][data-r="${CSS.escape(D.r)}"][data-id="${CSS.escape(id)}"][data-v="${D.v}"]`)?.focus({ preventScroll: true }); return true; }
    case "att-del": { const r = recById(D.r); if (!r || !(r.kind === "satt" ? can("sattMark") : mayMark(grp_(r)))) { toast("Your role can't do this"); return true; } if (confirm(`Delete the ${r.kind === "satt" ? "staff attendance" : `attendance of ${grpName_(grp_(r))}`} of ${fmtDate(r.date)}? The day then counts as not marked. The Admin can bring it back in Settings → Data → Deleted records.`)) { delete drafts()[r.id]; dropRec(r); done("Deleted"); } return true; }
    case "att-drop": delete drafts()[D.r]; render(); return true;
    case "att-who": markersForm(); return true;
    case "att-save": { if (!mayMark(D.g)) { toast("The class teacher marks this class"); return true; } const iso = dayDate(); saveMarks("att", attId(D.g, iso), iso, rollOf(D.g, iso), D.g); done(`${grpName_(D.g)} saved`); return true; }
    case "att-save-all": { const iso = dayDate(), all = groupsOn(iso), G = (all.includes(ui.dy_g) ? [ui.dy_g] : all).filter(g => mayMark(g) && (drafts()[attId(g, iso)] || !recById(attId(g, iso)))); if (!confirm(`Save the attendance of ${G.length} classes for ${fmtDate(iso)}? Everyone who is not marked counts as present.`)) return true; G.forEach(g => saveMarks("att", attId(g, iso), iso, rollOf(g, iso), g)); done(`${G.length} classes saved`); return true; }
    case "satt-save": { const iso = dayDate(); saveMarks("satt", "satt-" + iso, iso, dayTeam(iso)); done("Staff attendance saved"); return true; }
    case "att-tell": { const r = recById(D.r), s = recById(id), c = s && contactsOf(s).find(x => x.wa || x.phone); if (!r || !c) return true;
      waTo(c.wa || c.phone, pFill(pTpl("absentWa"), { parent: c.name || "Parent", student: s.name, class: s.cls, school: db.settings.schoolName, date: fmtDate(r.date) }));
      if (can("attMark") && !drafts()[r.id]) saveRec(Object.assign({}, r, { marks: Object.assign({}, r.marks, { [id]: Object.assign({}, r.marks[id], { told: new Date().toISOString() }) }) })); logAct("Absence message opened in WhatsApp", null, `${s.name}, ${fmtDate(r.date)}`, "attView"); save(); render(); return true; }
    case "lv-new": leaveForm(null, D.who, D.p); return true;
    case "lv-open": leaveCard(id); return true;
    case "lv-edit": leaveForm(id); return true;
    case "lv-yes": answerLeave(id, "Approved"); return true;
    case "lv-no": answerLeave(id, "Refused"); return true;
    case "lv-del": { const l = recById(id), mine = l && l.who === "staff" && l.status === "Pending" && can("leaveOwn") && (myStaff() || {}).id === l.personId; if (!l || !(l.who === "student" ? can("attMark") : can("leaveOk") || mine)) { toast("Your role can't do this"); return true; } if (confirm(`Delete the leave of ${l.name}?`)) { dropRec(l); closeDialog(); done("Deleted"); } return true; }
    case "ev-new": eventForm(); return true;
    case "ev-edit": eventForm(id); return true;
    case "ev-del": { const e = recById(id); if (e && confirm(`Delete “${e.title}” from the calendar?`)) { dropRec(e); closeDialog(); done("Deleted"); } return true; }
    case "tt-go": closeDialog(); ui.view = "tt"; ui.ttTab = D.v; ui.tt_edit = ""; ui.tt_date = D.date || ""; if (D.t) ui.tt_t = D.t; render(); window.scrollTo(0, 0); return true;
    case "tt-g": ui.tt_g = D.g; render(); return true;
    case "tt-edit": ui.tt_edit = ui.tt_edit === "1" ? "" : "1"; render(); return true;
    case "tt-cell": cellForm(curClass(), D.key); return true;
    case "tt-empty": { if (!can("ttEdit")) return true; const g = curClass(), x = Object.assign({}, gridOf(g)); delete x[D.key]; saveTT(g, x); closeDialog(); done("Lesson removed"); return true; }
    case "tt-clear": { const g = curClass(), r = ttOf(g); if (r && confirm(`Empty the whole timetable of ${grpName_(g)}? The Admin can bring it back in Settings → Data → Deleted records.`)) { dropRec(r); done("Timetable emptied"); } return true; }
    case "tt-copy": { const g = curClass(), G = ttGroups().filter(x => x !== g && Object.keys(gridOf(x)).length); if (!G.length) { toast("No other class has a timetable yet"); return true; }
      formDialog(`Copy to ${esc(grpName_(g))}`, pickF("Copy the subjects of", "from", G.map(x => [x, grpName_(x)]), G[0], { full: true }) + `<p class="hint full">Only the subjects are copied: the same teacher can't be in two classes at once, so choose the teachers after that. Lessons already filled in stay.</p>`, "Copy", v => { const x = {}; for (const [k, c] of Object.entries(gridOf(v.from))) x[k] = { s: c.s, t: "", n: "" }; saveTT(g, Object.assign(x, gridOf(g))); closeDialog(); done("Copied"); }); return true; }
    case "tt-off": { const s = recById(id), r = recById("off-" + id), x = Object.assign({}, offOf(id)); if (!s) return true; if (x[D.key]) delete x[D.key]; else x[D.key] = "off"; saveRec(Object.assign({ id: "off-" + id, kind: "tt", staffId: id }, r, { name: s.name, off: x })); save(); render(); return true; }
    case "tt-print": printTT(); return true;
    case "tt-share": printTT(true); return true;
    case "les-open": if (can("subSet")) lessonDialog(D.g, +D.i, D.date); return true;
    case "cov-fill": { const iso = ttDate(); let n = 0, none = 0; for (const y of coverList(iso).filter(x => !x.sub)) { const x = lessonAt(y.g, iso, y.i), f = freeFor(x)[0]; if (f) { setSub(x, f.s.id); n++; } else none++; } done(`${n} substitute${n === 1 ? "" : "s"} set${none ? `. For ${none} lesson${none === 1 ? "" : "s"} no teacher is free` : ""}`); return true; }
    case "cov-tell": { const s = recById(id), iso = ttDate(), L = allLessons(iso).filter(x => x.sub && x.sub.toId === id); if (!s || !s.phone) return true; waTo(s.phone, `Dear ${s.name}, please take these lessons as a substitute on ${WDAYS[dowOf(iso)]}, ${fmtDate(iso)}:\n${L.map(x => `Lesson ${x.i} (${timeOn(x.iso, x.i).join("–")}): ${grpName_(x.g)}, ${x.cell.s}, for ${x.sub.offName}`).join("\n")}\nThank you. ${db.settings.schoolName}`); logAct("Substitute message opened in WhatsApp", null, `${s.name}, ${fmtDate(iso)}`, "ttView"); save(); return true; }
  }
  return false;
}
document.addEventListener("input", e => {
  const D = e.target.dataset || {}; if (!D.att || !can(D.r.startsWith("satt-") ? "sattMark" : "attMark")) return;
  const iso = D.r.startsWith("satt-") ? D.r.slice(5) : D.r.slice(4, 14), P = D.r.startsWith("satt-") ? dayTeam(iso) : rollOf(groupsOn(iso).find(g => attId(g, iso) === D.r) || grp_(recById(D.r) || {}), iso), was = !!drafts()[D.r], M = editMarks(D.r, P, iso);
  M[D.id] = Object.assign({ s: "P" }, M[D.id], { [D.att]: e.target.value }); saveUI();
  // the Save button appears with the first change, without losing the place in the box
  if (!was && recById(D.r)) { const at = e.target.selectionStart; render(); const n = document.querySelector(`[data-att="${D.att}"][data-r="${CSS.escape(D.r)}"][data-id="${CSS.escape(D.id)}"]`); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(at, at); } catch (x) {} } }
});
document.addEventListener("change", e => {
  const el = e.target, D = el.dataset || {};
  // the time of arrival decides whether somebody is late
  if (D.att === "in" && D.r.startsWith("satt-") && can("sattMark") && (drafts()[D.r] || {})[D.id]) { const m = drafts()[D.r][D.id], s = recById(D.id); if (s && (m.s === "P" || m.s === "L")) { m.s = m.in ? isLate(s, m) ? "L" : "P" : m.s; saveUI(); } setTimeout(() => { if (!document.activeElement || !document.activeElement.dataset.att) render(); else { const g = document.querySelector(`.attseg [data-r="${CSS.escape(D.r)}"][data-id="${CSS.escape(D.id)}"][data-v="${m.s}"]`); if (g) g.parentElement.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b === g))); } }, 0); return; }
  if (D.sub != null && D.date) { if (!can("subSet")) return; const x = lessonAt(D.sub, D.date, +D.i); if (!x) return; setSub(x, el.value); save(); render(); toast(el.value ? "Substitute saved" : "Substitute removed"); return; }
  if (D.workp && can("settings")) { const w = db.settings.workPlan = Object.assign({}, db.settings.workPlan); w[D.workp] = D.workp === "grace" ? Math.max(0, Math.min(120, Math.floor(+el.value || 0))) : el.value || w[D.workp]; settingsChanged(); render(); return; }
  if (D.dayp && can("settings")) { const all = db.settings.dayPlan = JSON.parse(J(db.settings.dayPlan)), n = Math.max(0, Math.floor(+el.value || 0)), p = D.plan === "alt" ? all.alt : all;
    if (D.dayp === "week") all.week[D.d] = Math.min(12, n); else if (D.dayp === "start") p.start = el.value || "08:00"; else if (D.dayp === "mins") p.mins = Math.min(180, Math.max(10, n));
    else if (D.dayp === "altday") { const a = all.alt || { days: [], start: all.start, mins: all.mins, breaks: all.breaks || [], times: {} }; a.days = a.days.filter(d => d !== +D.d); if (el.checked) a.days.push(+D.d); all.alt = a; }
    else if (/^t[01]$/.test(D.dayp)) { const i = +D.i, dow = D.plan === "alt" ? all.alt.days[0] : null, t = lessonTime(i, dow); p.times = Object.assign({}, p.times); const c = p.times[i] ? p.times[i].slice() : ["", ""]; c[+D.dayp[1]] = el.value; if (D.dayp === "t0" && el.value && !c[1]) c[1] = hhmm(minOf(el.value) + minOf(t[1]) - minOf(t[0])); if (c[0] || c[1]) p.times[i] = c; else delete p.times[i]; }
    else { p.breaks = [0, 1, 2, 3].map(i => Object.assign({ name: "", after: 0, mins: 0 }, (p.breaks || [])[i])); const b = p.breaks[+D.i]; if (D.dayp === "bname") b.name = el.value.trim(); else b[D.dayp === "after" ? "after" : "mins"] = n; if (+b.after && !b.name) b.name = "Break"; }
    settingsChanged(); render(); }
});
