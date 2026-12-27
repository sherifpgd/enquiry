"use strict";
/* =====================================================================
   SUBJECTS (which teacher in which class), SYLLABUS, BOOKS & UNIFORMS given to students
     subject  groups["G1|A"] = { t: teacher id, n: name, w: lessons a week }
     syl      one class, one subject, one school year: units[id] = { o: order, title, term, to: planned finish, s: "" | doing | done, done: date, note }
     issue    one student, one school year: items["Uniform"] = { s: given | part | none, q: pieces, date, size, n: note, by }
   ===================================================================== */
const LEARN_NEEDS = { "subj-new": "ttEdit", "subj-edit": "ttEdit", "subj-del": "ttEdit", "subj-find": "ttEdit", "syl-new": "sylEdit", "syl-edit": "sylEdit", "syl-add": "sylEdit", "syl-unit": "sylMark", "syl-set": "sylMark", "syl-move": "sylEdit", "syl-udel": "sylEdit", "syl-del": "sylEdit", "syl-copy": "sylEdit", "it-give": "itemGive", "it-edit": "itemGive", "it-all": "itemGive", "it-stu": "itemGive" };

/* ---------- subjects ---------- */
const lc = s => String(s || "").trim().toLowerCase();
const subjRecs = () => recsOf("subject").sort(byName), subjOf = name => recsOf("subject").find(s => lc(s.name) === lc(name));
// the teacher chosen for a subject in a class ("G1|" also counts for its sections)
const assigned = (g, name) => { const r = subjOf(name); return r ? r.groups[g] || r.groups[g.split("|")[0] + "|"] || null : null; };
const inTT = (g, name) => Object.values(gridOf(g)).filter(c => lc(c.s) === lc(name)).length;
const activeTeachers = () => recsOf("staff").filter(s => s.status !== STU_LEFT && s.staffType === "Teacher").sort(byName);
const learnGroups = () => sortGroups([...ttGroups(), ...recsOf("subject").flatMap(s => Object.keys(s.groups || {})), ...recsOf("syl").map(grp_)]);
function renderLearn(){
  const tabs = [["subj", "Subjects & teachers", "ttView"], ["syl", "Syllabus", "sylView"]].filter(t => can(t[2])), cur = tabs.some(t => t[0] === ui.leTab) ? ui.leTab : tabs[0][0], rep = cur === "subj" ? "subjects" : "syllabus";
  return pageTop("Subjects & syllabus", (can("rep_" + rep) ? `<button class="btn" data-act="rep-go" data-tab="${rep}">Reports</button>` : "") + (cur === "subj" && can("ttEdit") ? `<button class="btn primary" data-act="subj-new">+ Add subject</button>` : cur === "syl" && can("sylEdit") && !openSyl() ? `<button class="btn primary" data-act="syl-new">+ Add syllabus</button>` : "")) +
    noDaily() + sectionTabs("leTab", tabs.map(([k, l]) => [k, l, null]), cur) + (cur === "subj" ? subjTab() : sylTab());
}
function subjTab(){
  const S = subjRecs(), G = learnGroups(), edit = can("ttEdit"), loose = subjects().filter(n => !subjOf(n));
  const find = edit && loose.length ? `<div class="note" style="margin-bottom:12px">Used in the timetable or on a teacher's record, but not in this list yet: ${loose.map(n => `<b>${esc(n)}</b>`).join(", ")}. <button class="btn sm" data-act="subj-find">Add them with their teachers</button></div>` : "";
  if (!S.length) return find || `<div class="empty">No subjects yet. Add a subject, then choose its teacher for each class.</div>`;
  const cell = (s, g) => { const a = s.groups[g]; if (!a) return `<span class="muted">–</span>`; const n = inTT(g, s.name), gone = a.t && (recById(a.t) || { status: STU_LEFT }).status === STU_LEFT; return `${a.t ? `<b>${esc(teacherName(a))}</b>${gone ? ` <span class="due-over">left</span>` : ""}` : `<span class="due-over">No teacher</span>`}${a.w || n ? `<div class="hint ${a.w && n !== +a.w ? "due-over" : ""}">${a.w ? `${n} of ${a.w} lessons in the timetable` : `${n} lesson${n === 1 ? "" : "s"} a week`}</div>` : ""}`; };
  return find + `<div class="calwrap">${tbl(["Subject", ...G.map(g => esc(grpName_(g)))], S.map(s => [edit ? `<button class="linkbtn" data-act="subj-edit" data-id="${esc(s.id)}">${esc(s.name)}</button>` : `<b>${esc(s.name)}</b>`, ...G.map(g => cell(s, g))]))}</div>
    <p class="hint">The timetable suggests these teachers when you choose the subject, and substitutes who teach the same subject are offered first.</p>`;
}
function subjForm(id){
  const r = id && recById(id), at = r ? r.updatedAt : undefined, G = learnGroups(), T = activeTeachers(), was = r ? r.groups : {};
  if (!G.length) { toast("Add students with a class first"); return; }
  formDialog(r ? `Subject: ${esc(r.name)}` : "Add subject", `${field("Subject *", "name", r ? r.name : "", { full: true, attrs: 'maxlength="40" autocomplete="off"' })}
    <div class="full"><span class="flabel">Who teaches it, and how many lessons a week</span>${G.map(g => { const a = was[g], X = a && a.t && !T.some(t => t.id === a.t) ? [...T, { id: a.t, name: teacherName(a) + " (left)" }] : T; return `<div class="subrow" data-g="${esc(g)}"><b>${esc(grpName_(g))}</b><select aria-label="Teacher in ${esc(grpName_(g))}"><option value="">Not taught</option><option value="-" ${a && !a.t ? "selected" : ""}>Taught, no teacher yet</option>${X.map(t => `<option value="${esc(t.id)}" ${a && a.t === t.id ? "selected" : ""}>${esc(t.name)}${t.subjects ? ` (${esc(t.subjects)})` : ""}</option>`).join("")}</select><input type="number" min="0" max="40" placeholder="Lessons" value="${esc(a && a.w || "")}" aria-label="Lessons a week in ${esc(grpName_(g))}"></div>`; }).join("")}</div>`, "Save", v => {
    if (r && outdated(id, at)) return outdated(id, at); if (!v.name) return "Please enter the name of the subject."; const twin = subjOf(v.name); if (twin && twin.id !== id) return "This subject is already in the list.";
    const groups = {}; document.querySelectorAll(".subrow").forEach(d => { const t = d.querySelector("select").value, w = Math.max(0, Math.min(40, Math.floor(+d.querySelector("input").value || 0))), s = t && t !== "-" && recById(t); if (t) groups[d.dataset.g] = Object.assign({ t: s ? s.id : "", n: s ? s.name : "" }, w ? { w } : {}); });
    const old = r ? r.name : v.name; saveRec(Object.assign({ id: id || "subj-" + uid(), kind: "subject" }, r, { name: v.name, groups }));
    // the same lessons in the timetable: new name, and the new teacher where that is possible
    if (old !== v.name) { classTTs().filter(t => Object.values(t.grid).some(c => lc(c.s) === lc(old))).forEach(t => saveRec(Object.assign({}, t, { grid: Object.fromEntries(Object.entries(t.grid).map(([k, c]) => [k, lc(c.s) === lc(old) ? Object.assign({}, c, { s: v.name }) : c])) }))); recsOf("syl").filter(s => lc(s.subject) === lc(old)).forEach(s => { if (can("sylEdit")) saveRec(Object.assign({}, s, { subject: v.name })); }); recsOf("assess").filter(x => lc(x.subject) === lc(old)).forEach(x => { if (can("examEdit")) saveRec(Object.assign({}, x, { subject: v.name })); }); recsOf("extra").filter(x => lc(x.subject) === lc(old)).forEach(x => saveRec(Object.assign({}, x, { subject: v.name }))); }
    const moves = Object.entries(groups).filter(([, a]) => a.t).flatMap(([g, a]) => Object.entries(gridOf(g)).filter(([, c]) => lc(c.s) === lc(v.name) && c.t !== a.t).map(([k]) => [g, k, a]));
    let clash = 0; if (moves.length && confirm(`${moves.length} lesson${moves.length === 1 ? "" : "s"} of ${v.name} in the timetable ${moves.length === 1 ? "has" : "have"} another teacher or none. Put in the teacher you chose here?`)) for (const [g, k, a] of moves) { if (clashOf(g, k, a.t)) { clash++; continue; } saveTT(g, Object.assign({}, gridOf(g), { [k]: { s: gridOf(g)[k].s, t: a.t, n: a.n } })); }
    closeDialog(); done(clash ? `Saved. ${clash} lesson${clash === 1 ? " was" : "s were"} left as before, because the teacher is busy or not available then` : "Saved"); }, r ? `<button type="button" class="btn danger" data-act="subj-del" data-id="${esc(id)}">Delete</button>` : "");
}
// fills the list from what is already in the timetable and on the staff records
function findSubjects(){
  const N = subjects().filter(n => !subjOf(n)), seen = new Set(); let k = 0;
  N.forEach(name => { if (seen.has(lc(name))) return; seen.add(lc(name)); const groups = {}; classTTs().forEach(t => { const C = Object.values(t.grid).filter(c => lc(c.s) === lc(name)); if (C.length) { const c = C.find(x => x.t) || C[0]; groups[grp_(t)] = { t: c.t || "", n: c.n || "", w: C.length }; } }); saveRec({ id: "subj-" + uid(), kind: "subject", name, groups }); k++; });
  done(`${k} subject${k === 1 ? "" : "s"} added`);
}

/* ---------- syllabus ---------- */
const sylId = (y, g, name) => `syl-${slug_(y)}-${slug_(g)}-${slug_(lc(name))}`;
const openSyl = () => { const s = ui.sy_id && recById(ui.sy_id); return s && s.kind === "syl" ? s : null; };
const unitsOf = s => Object.entries(s.units || {}).map(([id, u]) => Object.assign({ id }, u)).sort((a, b) => (a.o || 0) - (b.o || 0) || a.id.localeCompare(b.id));
const US = { "": "Not started", doing: "In progress", done: "Done" };
function sylStat(s){
  const U = unitsOf(s), t = todayISO(), done = U.filter(u => u.s === "done").length, late = U.filter(u => u.s !== "done" && u.to && u.to < t), due = U.filter(u => u.to && u.to < t).length;
  return { U, n: U.length, done, doing: U.filter(u => u.s === "doing").length, late, due, pc: U.length ? Math.round(done / U.length * 100) : 0, plan: U.length && U.some(u => u.to) ? Math.round(due / U.length * 100) : null, next: U.find(u => u.s !== "done"), last: U.map(u => u.done || "").sort().pop() || "" };
}
const sylTeacher = s => { const a = assigned(grp_(s), s.subject); if (a && a.t) return teacherName(a); const c = Object.values(gridOf(grp_(s))).find(x => lc(x.s) === lc(s.subject) && x.t); return c ? teacherName(c) : ""; };
const bar = (pc, late) => { const c = late ? "var(--warn)" : "var(--accent)"; return `<span class="pbar" style="background-image:linear-gradient(90deg,${c} 0%,${c} ${pc}%,var(--surface2) ${pc}%,var(--surface2) 100%)"></span> <b>${pc}%</b>`; };
const sylYears = () => [...new Set([curYear(), ...recsOf("syl").map(s => s.year)])].sort().reverse(), sylYear = () => sylYears().includes(ui.sy_y) ? ui.sy_y : curYear();
function sylTab(){
  const one = openSyl(); if (one) return sylView(one); const y = sylYear(), all = recsOf("syl").filter(s => s.year === y), G = sortGroups(all.map(grp_)), N = [...new Set(all.map(s => s.subject))].sort();
  const L = all.filter(s => (!ui.sy_g || grp_(s) === ui.sy_g) && (!ui.sy_s || s.subject === ui.sy_s)).map(s => [s, sylStat(s)]).filter(([, k]) => !ui.sy_f || (ui.sy_f === "late" ? k.late.length : ui.sy_f === "done" ? k.n && k.done === k.n : k.done < k.n)).sort((a, b) => sortGroups([grp_(a[0]), grp_(b[0])])[0] === grp_(a[0]) ? grp_(a[0]) === grp_(b[0]) ? a[0].subject.localeCompare(b[0].subject) : -1 : 1);
  return `<div class="daybar">${pickU("sy_y", "School year", sylYears().map(x => [x, x])).replace(`value="${esc(y)}"`, `value="${esc(y)}" selected`)}${G.length > 1 ? pickU("sy_g", "Class", [["", "All classes"], ...G.map(g => [g, grpName_(g)])]) : ""}${N.length > 1 ? pickU("sy_s", "Subject", [["", "All subjects"], ...same(N)]) : ""}${all.length ? pickU("sy_f", "Progress", [["", "Any progress"], ["late", "Behind the plan"], ["open", "Not finished"], ["done", "Finished"]]) : ""}</div>
    ${L.length ? `<div class="calwrap">${tbl(["Class", "Subject", "Teacher", "Progress", "Units", "Behind", "Next"], L.map(([s, k]) => [esc(grpName_(grp_(s))), `<button class="linkbtn" data-act="syl-open" data-id="${esc(s.id)}">${esc(s.subject)}</button>`, esc(sylTeacher(s)) || "–", bar(k.pc, k.late.length), `${k.done} of ${k.n}`, k.late.length ? `<span class="due-over">${k.late.length}</span>` : "–", k.next ? `${esc(k.next.title)}${k.next.to ? `<div class="hint">by ${fmtDate(k.next.to)}</div>` : ""}` : k.n ? "Finished" : "–"]))}</div>` : `<div class="empty">${all.length ? "Nothing matches." : `No syllabus for ${esc(y)} yet.${can("sylEdit") ? " Add one for a class and a subject, then list its chapters." : ""}`}</div>`}`;
}
function sylView(s){
  const k = sylStat(s), mark = can("sylMark"), edit = can("sylEdit"), t = todayISO(); let term = null;
  return `<div class="daybar"><button class="btn sm" data-act="syl-open" data-id="">‹ All syllabuses</button><h2 style="margin:0">${esc(grpName_(grp_(s)))} · ${esc(s.subject)}</h2><span class="hint">${esc([s.year, sylTeacher(s)].filter(Boolean).join(" · "))}</span></div>
    <div class="card"><p style="margin-top:0">${bar(k.pc, k.late.length)} <span class="hint">${k.done} of ${k.n} units done${k.plan != null ? ` · by the plan ${k.plan}% should be done today` : ""}${k.late.length ? ` · <span class="due-over">${k.late.length} behind</span>` : ""}</span></p>
    ${k.U.map((u, i) => { const h = (u.term || "") !== term ? (term = u.term || "", term ? `<h3>${esc(term)}</h3>` : "") : ""; return h + `<div class="attrow"><div class="who"><b>${i + 1}. ${esc(u.title)}</b><div class="hint">${[u.to && `<span class="${u.s !== "done" && u.to < t ? "due-over" : ""}">planned by ${fmtDate(u.to)}</span>`, u.s === "done" && u.done && `done ${fmtDate(u.done)}`, esc(u.note)].filter(Boolean).join(" · ")}</div></div><span class="acts">${mark ? `<span class="attseg" role="group" aria-label="Progress">${Object.entries(US).map(([v, l]) => `<button type="button" class="${v === "doing" ? "L" : ""}" data-act="syl-set" data-u="${esc(u.id)}" data-v="${v}" aria-pressed="${(u.s || "") === v}">${l}</button>`).join("")}</span><button class="btn sm" data-act="syl-unit" data-u="${esc(u.id)}">Edit</button>` : `<span class="st ${u.s === "doing" ? "L" : u.s === "done" ? "E" : ""}">${US[u.s || ""]}</span>`}${edit ? `<button class="btn sm" data-act="syl-move" data-u="${esc(u.id)}" data-d="-1" aria-label="Move up" ${i ? "" : "disabled"}>↑</button><button class="btn sm" data-act="syl-move" data-u="${esc(u.id)}" data-d="1" aria-label="Move down" ${i < k.n - 1 ? "" : "disabled"}>↓</button>` : ""}</span></div>`; }).join("") || `<p class="hint">No units yet.</p>`}
    ${edit ? `<div class="acts" style="margin-top:12px"><button class="btn primary" data-act="syl-add">+ Add units</button>${recsOf("syl").some(x => x.id !== s.id && Object.keys(x.units || {}).length) ? `<button class="btn" data-act="syl-copy">Copy from another syllabus</button>` : ""}<button class="btn" data-act="syl-edit">Edit details</button><button class="btn danger" data-act="syl-del">Delete this syllabus</button></div>` : ""}</div>`;
}
const sylOf = (y, g, name) => recsOf("syl").find(x => x.year === y && grp_(x) === g && lc(x.subject) === lc(name));
// another class, subject or year: the units and their progress move along
function sylEdit(){
  const s = openSyl(); if (!s) return; const at = s.updatedAt, G = [...new Set([...learnGroups(), grp_(s)])];
  formDialog("Edit syllabus", `${pickF("Class *", "g", G.map(g => [g, grpName_(g)]), grp_(s))}${field("Subject *", "name", s.subject, { attrs: 'maxlength="40"' })}${field("School year *", "year", s.year, { attrs: 'maxlength="9"' })}`, "Save", v => {
    if (outdated(s.id, at)) return outdated(s.id, at); if (!v.name) return "Please enter the subject."; if (!/^\d{4}-\d{2}$/.test(v.year)) return "Write the school year like 2026-27."; const name = (subjOf(v.name) || {}).name || v.name, twin = sylOf(v.year, v.g, name); if (twin && twin.id !== s.id) return "There is already a syllabus for this class, subject and year.";
    saveRec(Object.assign({}, recById(s.id), splitG(v.g), { subject: name, year: v.year })); ui.sy_y = v.year; closeDialog(); done("Saved"); });
}
function sylNew(){
  const G = learnGroups(), N = [...new Set([...subjRecs().map(s => s.name), ...subjects()])]; if (!G.length) { toast("Add students with a class first"); return; }
  formDialog("Add syllabus", `${pickF("Class *", "g", [["", ""], ...G.map(g => [g, grpName_(g)])], ui.sy_g || "")}${field("Subject *", "name", ui.sy_s || "", { attrs: 'list="dl-syl" maxlength="40" autocomplete="off"' })}<datalist id="dl-syl">${N.map(n => `<option value="${esc(n)}">`).join("")}</datalist>${field("School year *", "year", sylYear(), { attrs: 'maxlength="9"' })}`, "Next", v => {
    if (!v.g) return "Please choose the class."; if (!v.name) return "Please enter the subject."; if (!/^\d{4}-\d{2}$/.test(v.year)) return "Write the school year like 2026-27."; const name = (subjOf(v.name) || {}).name || v.name, twin = sylOf(v.year, v.g, name), id = twin ? twin.id : sylId(v.year, v.g, name);
    if (!recById(id)) saveRec(Object.assign({ id, kind: "syl", year: v.year, subject: name, units: {} }, splitG(v.g))); ui.sy_id = id; closeDialog(); save(); render(); if (!Object.keys(recById(id).units).length) unitsAdd(); });
}
// one unit per line: title | planned finish | term. The date may be left out
function unitsAdd(){
  const s = openSyl(); if (!s) return;
  formDialog("Add units", `<label class="full">One chapter or unit per line<textarea name="lines" rows="9" placeholder="Numbers up to 100&#10;Addition | 15/1/2027&#10;Shapes | 10/2/2027 | Term 2"></textarea><span class="hint" style="font-weight:400">You can add the planned finish date and the term after a “|”. A list copied from Excel works too.</span></label>${field("Term for all lines without one", "term", "", { attrs: 'maxlength="30" placeholder="e.g. Term 1"' })}`, "Add", v => {
    const rows = v.lines.split("\n").map(x => x.split(/[|\t]/).map(y => y.trim())).filter(x => x[0]); if (!rows.length) return "Please enter at least one unit."; if (rows.length > 200) return "At most 200 lines at once.";
    const bad = rows.find(x => x[1] && !parseDateCell(x[1], false)); if (bad) return `“${bad[1]}” is not a date. Write it like 15/1/2027.`;
    const live = recById(s.id), units = Object.assign({}, live.units); let o = Math.max(0, ...unitsOf(live).map(u => u.o || 0)); rows.forEach(x => { units[uid()] = { o: ++o, title: x[0].slice(0, 160), term: (x[2] || v.term || "").slice(0, 30), to: x[1] ? parseDateCell(x[1], false) : "", s: "" }; });
    saveRec(Object.assign({}, live, { units })); closeDialog(); done(`${rows.length} unit${rows.length === 1 ? "" : "s"} added`); });
}
const putUnit = (s, id, u) => { const live = recById(s.id), units = Object.assign({}, live.units); if (u) units[id] = Object.assign({}, units[id], u); else delete units[id]; saveRec(Object.assign({}, live, { units })); };
function unitForm(id){
  const s = openSyl(), u = s && s.units[id], edit = can("sylEdit"); if (!u) return;
  formDialog(esc(u.title), `${edit ? field("Title *", "title", u.title, { full: true, attrs: 'maxlength="160"' }) + field("Term", "term", u.term, { attrs: 'maxlength="30"' }) + field("Planned finish", "to", u.to, { type: "date" }) : ""}${pickF("Progress", "s", Object.entries(US), u.s)}${field("Finished on", "done", u.done, { type: "date" })}<label class="full">Note<textarea name="note" rows="2" maxlength="400" style="min-height:0">${esc(u.note)}</textarea></label>`, "Save", (v, f, mine) => {
    if (edit && !v.title) return "Please enter a title."; if (v.done && v.done > todayISO()) return "The finish date can't be in the future."; if (!recById(s.id) || !recById(s.id).units[id]) return "Someone else removed this unit.";
    if ("done" in mine && v.done && !("s" in mine)) v.s = mine.s = "done"; if (v.s === "done" && !v.done) mine.done = todayISO(); if (v.s !== "done" && (u.done || v.done)) mine.done = ""; putUnit(s, id, mine); closeDialog(); done("Saved"); }, edit ? `<button type="button" class="btn danger" data-act="syl-udel" data-u="${esc(id)}">Delete</button>` : "");
}

/* ---------- books, uniforms and other things given to students ---------- */
// Settings, one per line: Name | how many | classes
const itemTypes = () => String(db.settings.itemList || "").split("\n").map(x => x.split("|").map(y => y.trim())).filter(x => x[0]).map(([name, q, cls]) => ({ name, q: +q > 1 ? Math.floor(+q) : 1, cls: list(cls) }));
const itemsFor = cls => itemTypes().filter(t => !t.cls.length || t.cls.includes(cls));
const issId = (y, id) => `iss-${slug_(y)}-${id}`, issOf = (id, y = curYear()) => (recById(issId(y, id)) || {}).items || {};
const IT = { given: "Given", part: "Partly given", none: "Not needed", "": "Not given yet" };
const itState = (s, t, y) => (issOf(s.id, y)[t.name] || {}).s || "";
function putItems(s, x, y = curYear()){ const id = issId(y, s.id), r = recById(id), items = Object.assign({}, (r || {}).items); Object.entries(x).forEach(([k, v]) => { if (v) items[k] = v; else delete items[k]; }); saveRec(Object.assign({ id, kind: "issue", year: y, studentId: s.id }, r, { name: s.name, cls: s.cls, section: s.section || "", items })); }
function itemsTab(){
  const T = itemTypes(), may = can("itemGive"), S = recsOf("student").filter(isIn).filter(s => (!ui.it_c || grp_(s) === ui.it_c) && hit(ui.it_q, s.name, s.admissionNo)).sort((a, b) => a.cls === b.cls ? byName(a, b) : clsOrder().indexOf(a.cls) - clsOrder().indexOf(b.cls)), show = T.filter(t => !ui.it_i || t.name === ui.it_i), G = sortGroups(recsOf("student").filter(isIn).map(grp_));
  if (!T.length) return `<div class="empty">No items are set. The Admin can add them in Settings → Lists, under “Books, uniforms and other items”.</div>`;
  const F = S.filter(s => { const X = show.filter(t => itemsFor(s.cls).includes(t) || itState(s, t)); return !ui.it_f || (ui.it_f === "open" ? X.some(t => ["", "part"].includes(itState(s, t))) : X.length && X.every(t => ["given", "none"].includes(itState(s, t)))); });
  const use = show.filter(t => F.some(s => itemsFor(s.cls).some(x => x.name === t.name) || itState(s, t)));
  const cell = (s, t) => { const on = itemsFor(s.cls).some(x => x.name === t.name), i = issOf(s.id)[t.name]; if (!on && !i) return `<span class="muted">·</span>`; const st = i ? i.s : "", txt = st === "given" ? `✓ <span class="hint">${i.date ? fmtDate(i.date).replace(/ \d{4}$/, "") : ""}</span>` : st === "part" ? `${i.q || "?"} of ${t.q}` : st === "none" ? "Not needed" : may ? "Give" : "–"; return may ? `<button type="button" class="itb ${st || "no"}" data-act="${i ? "it-edit" : "it-give"}" data-id="${esc(s.id)}" data-n="${esc(t.name)}" aria-label="${esc(t.name)}, ${esc(s.name)}: ${IT[st]}">${txt}</button>` : `<span class="itb ${st || "no"}">${txt}</span>`; };
  return `<div class="filters fb open">${searchBox("it_q", "Search student or admission no…")}${pickU("it_c", "Class", [["", "All classes"], ...G.map(g => [g, grpName_(g)])])}${pickU("it_i", "Item", [["", "All items"], ...same(T.map(t => t.name))])}${pickU("it_f", "Show", [["", "Everyone"], ["open", "Something is missing"], ["ok", "Has everything"]])}</div>
    <p class="hint">School year ${esc(curYear())}.${may ? " Press “Give” when a student gets something. Press it again to change the date, the size or the number." : ""}</p>
    ${F.length ? `<div class="calwrap">${tbl(["Student", "Class", ...use.map(t => `${esc(t.name)}${t.q > 1 ? ` <span class="hint">×${t.q}</span>` : ""}${may && F.length > 1 ? `<div><button class="linkbtn" style="font-size:12px" data-act="it-all" data-n="${esc(t.name)}">Give to all</button></div>` : ""}`)], F.map(s => [`<button class="linkbtn" data-act="stu-open" data-id="${esc(s.id)}">${esc(s.name)}</button>`, `<span style="white-space:nowrap">${esc(grpName_(grp_(s)))}</span>`, ...use.map(t => cell(s, t))]))}</div>` : `<div class="empty">No students match.</div>`}`;
}
const itemShown = () => recsOf("student").filter(isIn).filter(s => (!ui.it_c || grp_(s) === ui.it_c) && hit(ui.it_q, s.name, s.admissionNo));
function itemForm(id, name){
  const s = recById(id), t = itemTypes().find(x => x.name === name) || { name, q: 1 }, i = s && issOf(id)[name] || {}; if (!s) return;
  formDialog(`${esc(name)}: ${esc(s.name)}`, `${pickF("Status", "s", [["given", IT.given], ["part", IT.part], ["none", IT.none], ["", IT[""]]], i.s || "")}${field("Date", "date", i.date || todayISO(), { type: "date" })}${field(`Pieces${t.q > 1 ? ` (of ${t.q})` : ""}`, "q", i.q || t.q, { type: "number", attrs: 'min="0" max="99"' })}${field("Size or number", "size", i.size, { attrs: 'maxlength="40" placeholder="e.g. 8, M, book no."' })}${field("Note", "n", i.n, { full: true, attrs: 'maxlength="200" placeholder="e.g. given to the father"' })}`, "Save", v => {
    if ((v.s === "given" || v.s === "part") && !v.date) return "Please enter the date."; if (v.date > todayISO()) return "The date can't be in the future."; if (v.s === "part" && !(+v.q > 0 && +v.q < Math.max(2, t.q))) return t.q > 1 ? `Partly given means fewer than ${t.q} pieces.` : "This item is a single piece. Choose “Given” or “Not given yet”.";
    putItems(s, { [name]: v.s ? Object.assign({ s: v.s, by: meName() }, v.s === "none" ? {} : { date: v.date, q: +v.q || t.q }, v.size ? { size: v.size } : {}, v.n ? { n: v.n } : {}) : null }); closeDialog(); done("Saved"); });
}
function itemSummary(s){
  if (!can("itemView")) return ""; const X = issOf(s.id), N = [...new Set([...itemsFor(s.cls).map(t => t.name), ...Object.keys(X)])]; if (!N.length) return "";
  return `<h3>Books and uniforms ${esc(curYear())}</h3>${N.map(n => { const i = X[n] || {}; return `<div class="billrow"><span>${esc(n)}${i.size || i.n ? ` <span class="hint">${esc([i.size && "size/no. " + i.size, i.n].filter(Boolean).join(" · "))}</span>` : ""}</span><span>${i.s === "given" ? `<span class="delta good">Given</span> <span class="hint">${fmtDate(i.date)}</span>` : i.s ? esc(IT[i.s]) : `<span class="due-over">Not given yet</span>`}${can("itemGive") ? ` <button class="btn sm" data-act="it-edit" data-id="${esc(s.id)}" data-n="${esc(n)}">Change</button>` : ""}</span></div>`; }).join("")}`;
}

/* ---------- clicks ---------- */
function learnAction(act, el){
  const D = el.dataset, id = D.id, s = openSyl(); if (own(LEARN_NEEDS, act) && !can(LEARN_NEEDS[act])) { toast("Your role can't do this"); return true; }
  switch (act) {
    case "subj-new": subjForm(); return true;
    case "subj-edit": subjForm(id); return true;
    case "subj-find": findSubjects(); return true;
    case "subj-del": { const r = recById(id); if (r && confirm(`Delete the subject ${r.name}? Lessons in the timetable and the syllabus stay.`)) { dropRec(r); closeDialog(); done("Deleted"); } return true; }
    case "syl-new": sylNew(); return true;
    case "syl-edit": sylEdit(); return true;
    case "syl-open": ui.sy_id = id || ""; ui.view = "learn"; ui.leTab = "syl"; closeDialog(); render(); window.scrollTo(0, 0); return true;
    case "syl-add": unitsAdd(); return true;
    case "syl-unit": unitForm(D.u); return true;
    case "syl-set": if (s && s.units[D.u]) { putUnit(s, D.u, { s: D.v, done: D.v === "done" ? s.units[D.u].done || todayISO() : "" }); save(); render(); } return true;
    case "syl-udel": if (s && s.units[D.u] && confirm(`Delete “${s.units[D.u].title}”?`)) { putUnit(s, D.u, null); closeDialog(); done("Deleted"); } return true;
    case "syl-move": { if (!s) return true; const U = unitsOf(s), i = U.findIndex(u => u.id === D.u), j = i + +D.d; if (i < 0 || !U[j]) return true; [U[i], U[j]] = [U[j], U[i]]; const live = recById(s.id), units = Object.assign({}, live.units); U.forEach((u, n) => { if (units[u.id].o !== n + 1) units[u.id] = Object.assign({}, units[u.id], { o: n + 1 }); }); saveRec(Object.assign({}, live, { units })); save(); render(); return true; }
    case "syl-del": if (s && confirm(`Delete the whole syllabus ${grpName_(grp_(s))}, ${s.subject}, with its progress? The Admin can bring it back in Settings → Data → Deleted records.`)) { ui.sy_id = ""; dropRec(s); done("Deleted"); } return true;
    case "syl-copy": { if (!s) return true; const L = recsOf("syl").filter(x => x.id !== s.id && Object.keys(x.units || {}).length).sort((a, b) => (lc(b.subject) === lc(s.subject)) - (lc(a.subject) === lc(s.subject)) || b.year.localeCompare(a.year) || a.subject.localeCompare(b.subject));
      formDialog("Copy units", pickF("From", "from", L.map(x => [x.id, `${grpName_(grp_(x))} · ${x.subject} · ${x.year} (${Object.keys(x.units).length} units)`]), L[0].id, { full: true }) + `<p class="hint full">Titles, terms and order are copied, all as “Not started”. Planned dates are copied only within the same school year.</p>`, "Copy", v => { const x = recById(v.from), live = recById(s.id), units = Object.assign({}, live.units); let o = Math.max(0, ...unitsOf(live).map(u => u.o || 0)); unitsOf(x).forEach(u => { units[uid()] = { o: ++o, title: u.title, term: u.term || "", to: x.year === s.year ? u.to || "" : "", s: "" }; }); saveRec(Object.assign({}, live, { units })); closeDialog(); done("Copied"); }); return true; }
    case "it-give": { const x = recById(id), t = itemTypes().find(y => y.name === D.n); if (x && t) { putItems(x, { [t.name]: { s: "given", q: t.q, date: todayISO(), by: meName() } }); save(); render(); } return true; }
    case "it-edit": itemForm(id, D.n); return true;
    case "it-all": { const t = itemTypes().find(y => y.name === D.n), S = t ? itemShown().filter(x => itemsFor(x.cls).some(y => y.name === t.name) && !itState(x, t)) : []; if (!S.length) { toast("Everyone in this list already has it"); return true; } if (confirm(`Mark “${t.name}” as given today to ${S.length} student${S.length === 1 ? "" : "s"}?`)) { S.forEach(x => putItems(x, { [t.name]: { s: "given", q: t.q, date: todayISO(), by: meName() } })); done(`${S.length} marked as given`); } return true; }
  }
  return false;
}
