"use strict";
/* =====================================================================
   EXAMS, ACTIVITIES AND GRADES · EXTRA CLASSES · WEEKLY SHEETS TO PRINT
     assess  one exam, test or activity of one class: how = marks | words | none, max, weight,
             marks[studentId] = { m: marks, a: 1 when absent, g: word, n: note, nm: name }
     extra   an additional class: date, from, to, class, subject, teacher; every week until "until"; skip[date] = left out
   ===================================================================== */
const EXAM_NEEDS = { "ex-new": "examEdit", "ex-edit": "examEdit", "ex-del": "examEdit", "ex-save": "examMark", "xt-new": "ttEdit", "xt-edit": "ttEdit", "xt-del": "ttEdit", "xt-skip": "ttEdit" };
const EX_TYPES = ["Exam", "Test", "Quiz", "Activity", "Project", "Homework"], EX_HOW = { marks: "Marks", words: "In words", none: "No grade" };

/* ---------- grades ---------- */
// Settings, one per line: Grade | from how many percent
const gradeScale = () => String(db.settings.gradeScale || "").split("\n").map(x => x.split("|").map(y => y.trim())).filter(x => x[0] && x[1] !== "" && isFinite(x[1])).map(([g, p]) => [g, +p]).sort((a, b) => b[1] - a[1]);
const gradeOf = p => p == null ? "" : (gradeScale().find(g => p >= g[1]) || [""])[0];
const passMark = () => { const n = +db.settings.passMark; return n >= 0 && n <= 100 ? n : 50; };
const r1 = n => Math.round(n * 10) / 10;
const markOf = (x, id) => (x.marks || {})[id] || null;
const pctOf = (x, id) => { const m = markOf(x, id); return x.how === "marks" && m && !m.a && m.m !== "" && m.m != null && +x.max > 0 ? r1(+m.m / +x.max * 100) : null; };
const pctText = p => p == null ? "–" : `<b class="${p < passMark() ? "due-over" : ""}">${p}%</b>${gradeOf(p) ? ` <span class="hint">${esc(gradeOf(p))}</span>` : ""}`;
const terms = () => list(db.settings.terms);
const assessAll = () => recsOf("assess").sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
// who is on the mark list: the class on that day, and everyone who already has a mark
function exRoll(x){ const g = grp_(x), at = x.date < todayISO() ? x.date : todayISO(), ids = new Set([...recsOf("student").filter(s => grp_(s) === g && hereOn(s, at)).map(s => s.id), ...Object.keys(x.marks || {})]); return [...ids].map(recById).filter(Boolean).sort(byName); }
const exDone = m => !!m && (!!m.a || (m.m !== "" && m.m != null) || !!m.g);
function exStat(x){ const R = exRoll(x), P = R.map(s => pctOf(x, s.id)).filter(p => p != null); return { n: R.length, done: R.filter(s => exDone(markOf(x, s.id))).length, avg: P.length ? r1(P.reduce((a, b) => a + b, 0) / P.length) : null, hi: P.length ? Math.max(...P) : null, lo: P.length ? Math.min(...P) : null, fail: P.filter(p => p < passMark()).length, k: P.length }; }
// one student's results: per subject the weighted average; absent and unmarked work is left out
function resultsOf(id, y, term){
  const X = recsOf("assess").filter(x => x.year === y && (!term || x.term === term) && markOf(x, id)).sort((a, b) => a.date.localeCompare(b.date)), by = new Map();
  X.forEach(x => { const k = x.subject || "General"; if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
  const S = [...by].map(([name, L]) => { let w = 0, t = 0; L.forEach(x => { const p = pctOf(x, id), k = x.weight === "" || x.weight == null ? 1 : +x.weight; if (p != null && k > 0) { w += k; t += p * k; } }); return { name, L, p: w ? r1(t / w) : null }; }).sort((a, b) => a.name.localeCompare(b.name)), P = S.filter(s => s.p != null);
  return { S, X, all: P.length ? r1(P.reduce((n, s) => n + s.p, 0) / P.length) : null };
}
const markText = (x, id) => { const m = markOf(x, id); return !m ? "" : m.a ? "Absent" : x.how === "marks" ? m.m === "" || m.m == null ? "" : `${m.m}/${x.max}` : esc(m.g || ""); };
// teachers work with their own classes only; the script checks it too
const exGroups = () => syncOn() && !can("students") && !can("feesView") ? groupsOn(todayISO()) : learnGroups();
const exYears = () => [...new Set([curYear(), ...recsOf("assess").map(x => x.year)])].sort().reverse(), exYear = () => exYears().includes(ui.ex_y) ? ui.ex_y : curYear();
const openEx = () => { const x = ui.ex_id && recById(ui.ex_id); return x && x.kind === "assess" ? x : null; };

/* ---------- page ---------- */
function renderExams(){
  const cur = ["list", "res"].includes(ui.exTab) ? ui.exTab : "list", one = cur === "list" && openEx();
  return pageTop("Exams & activities", (can("rep_exams") ? `<button class="btn" data-act="rep-go" data-tab="exams">Reports</button>` : "") + `<button class="btn" data-act="wk-act">Weekly activities</button>` + (can("examEdit") && !one ? `<button class="btn primary" data-act="ex-new">+ Add exam or activity</button>` : "")) + noDaily() +
    sectionTabs("exTab", [["list", "Exams & activities", null], ["res", "Results & report cards", null]], cur) + (cur === "res" ? exResults() : one ? exMarks(one) : exList());
}
const exBar = extra => { const y = exYear(), G = sortGroups(recsOf("assess").filter(x => x.year === y).map(grp_)); return `<div class="daybar">${pickU("ex_y", "School year", exYears().map(x => [x, x])).replace(`value="${esc(y)}"`, `value="${esc(y)}" selected`)}${extra(G)}</div>`; };
function exList(){
  const y = exYear(), all = assessAll().filter(x => x.year === y), t = todayISO(), N = [...new Set(all.map(x => x.subject).filter(Boolean))].sort(), T = [...new Set(all.map(x => x.etype))];
  const L = all.filter(x => (!ui.ex_g || grp_(x) === ui.ex_g) && (!ui.ex_s || x.subject === ui.ex_s) && (!ui.ex_t || x.etype === ui.ex_t)).map(x => [x, exStat(x)]).filter(([x, k]) => !ui.ex_w || (ui.ex_w === "next" ? x.date >= t : ui.ex_w === "open" ? x.how !== "none" && x.date <= t && k.done < k.n : x.date < t)); if (ui.ex_w === "next") L.reverse();
  return exBar(G => `${G.length > 1 ? pickU("ex_g", "Class", [["", "All classes"], ...G.map(g => [g, grpName_(g)])]) : ""}${N.length > 1 ? pickU("ex_s", "Subject", [["", "All subjects"], ...same(N)]) : ""}${T.length > 1 ? pickU("ex_t", "Type", [["", "All types"], ...same(T)]) : ""}${all.length ? pickU("ex_w", "When", [["", "All dates"], ["next", "Today and later"], ["open", "Marks missing"], ["past", "Past"]]) : ""}`) +
    (L.length ? `<div class="calwrap">${tbl(["Date", "Exam or activity", "Class", "Subject", "Marked", "Average"], L.slice(0, 300).map(([x, k]) => [`<div style="min-width:88px">${fmtDate(x.date)}</div>${x.from ? `<div class="hint">${esc(x.from)}${x.to ? `–${esc(x.to)}` : ""}</div>` : ""}`, `<button class="linkbtn" data-act="ex-open" data-id="${esc(x.id)}">${esc(x.title)}</button><div class="hint">${esc([x.etype, x.term].filter(Boolean).join(" · "))}</div>`, esc(grpName_(grp_(x))), esc(x.subject || "–"), x.how === "none" ? `<span class="hint">No grade</span>` : `<span class="${x.date < t && k.done < k.n ? "due-over" : ""}">${k.done} of ${k.n}</span>`, pctText(k.avg)]))}</div>` : `<div class="empty">${all.length ? "Nothing matches." : "No exams or activities yet."}</div>`);
}
const exDraft = id => { ui.exD = ui.exD && typeof ui.exD === "object" ? ui.exD : {}; return ui.exD[id]; };
function exMarks(x){
  const k = exStat(x), D = exDraft(x.id) || {}, dirty = Object.keys(D).length > 0, may = can("examMark") && x.how !== "none", R = exRoll(x), W = list(db.settings.gradeWords);
  return `<div class="daybar"><button class="btn sm" data-act="ex-open" data-id="">‹ All exams and activities</button></div><div class="card"><div class="reghead"><h2>${esc(x.title)}</h2><span class="tag">${esc(x.etype)}</span>${dirty ? `<span class="tag warn">Not saved</span>` : ""}<span class="hint">${[grpName_(grp_(x)), x.subject, x.term, fmtDate(x.date) + (x.from ? `, ${x.from}${x.to ? `–${x.to}` : ""}` : ""), x.how === "marks" ? `out of ${x.max}` : EX_HOW[x.how]].filter(Boolean).map(esc).join(" · ")}</span></div>
    ${x.note ? `<p>${esc(x.note)}</p>` : ""}${x.how === "marks" && k.k ? `<p>Average ${pctText(k.avg)} · highest ${k.hi}% · lowest ${k.lo}%${k.fail ? ` · <span class="due-over">${k.fail} below ${passMark()}%</span>` : ""}</p>` : ""}
    ${x.how === "none" ? `<p class="hint">This has no grade. It is shown in the weekly plan.</p>` : R.map((s, i) => { const m = Object.assign({}, markOf(x, s.id), D[s.id]), p = x.how === "marks" && !m.a && m.m !== "" && m.m != null && isFinite(m.m) ? r1(+m.m / +x.max * 100) : null, at = `data-ex="${esc(x.id)}" data-id="${esc(s.id)}"`;
      return `<div class="attrow"><div class="who"><b>${esc(s.name)}</b></div>${may ? `<span class="acts exrow">${x.how === "marks" ? `<input type="text" inputmode="decimal" class="exm" ${at} data-k="m" value="${esc(m.m)}" ${m.a ? "disabled" : ""} aria-label="Marks of ${esc(s.name)}" placeholder="of ${esc(x.max)}"><span class="exg" id="exg-${i}">${pctText(p)}</span>` : `<select ${at} data-k="g" ${m.a ? "disabled" : ""} aria-label="Grade of ${esc(s.name)}"><option value="">Choose…</option>${[...new Set([...W, m.g].filter(Boolean))].map(g => `<option ${m.g === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select>`}<label class="rowck"><input type="checkbox" ${at} data-k="a" ${m.a ? "checked" : ""}> Absent</label><input type="text" class="exn" ${at} data-k="n" maxlength="200" value="${esc(m.n)}" placeholder="Note" aria-label="Note for ${esc(s.name)}"></span>` : `<span>${markText(x, s.id) || "–"} ${x.how === "marks" ? pctText(pctOf(x, s.id)) : ""}${m.n ? ` <span class="hint">${esc(m.n)}</span>` : ""}</span>`}</div>`; }).join("") || `<p class="hint">No students in this class.</p>`}
    <div class="acts" style="margin-top:12px">${may ? `<button class="btn primary" data-act="ex-save">Save marks</button>${dirty ? `<button class="btn" data-act="ex-drop">Undo</button>` : ""}` : ""}${can("examEdit") ? `<button class="btn" data-act="ex-edit" data-id="${esc(x.id)}">Edit details</button><button class="btn danger" data-act="ex-del" data-id="${esc(x.id)}">Delete</button>` : ""}</div></div>`;
}
function saveEx(){
  const x = openEx(), D = x && exDraft(x.id); if (!x) return; if (!D || !Object.keys(D).length) { toast("Nothing changed"); return; }
  for (const id of Object.keys(D)) { const m = D[id].m; if (m == null || m === "" || (Object.assign({}, markOf(x, id), D[id])).a) continue; if (!/^\d+([.,]\d+)?$/.test(String(m).trim()) || +String(m).replace(",", ".") > +x.max) { toast(`${(recById(id) || {}).name}: enter a number from 0 to ${x.max}`); document.querySelector(`[data-ex][data-id="${CSS.escape(id)}"][data-k="m"]`)?.focus(); return; } }
  const live = recById(x.id), marks = Object.assign({}, live.marks);
  Object.keys(D).forEach(id => { const o = Object.assign({}, marks[id], D[id]), y = {}; if (o.a) y.a = 1; else { if (x.how === "marks" && o.m !== "" && o.m != null) y.m = +String(o.m).replace(",", "."); if (x.how === "words" && o.g) y.g = o.g; } if (o.n && String(o.n).trim()) y.n = String(o.n).trim(); if (Object.keys(y).length) marks[id] = Object.assign(y, { nm: (recById(id) || {}).name || "" }); else delete marks[id]; });
  saveRec(Object.assign({}, live, { marks })); delete ui.exD[x.id]; done("Marks saved");
}
function exForm(id){
  const x = id && recById(id), at = x ? x.updatedAt : undefined, c = x || { etype: "Exam", how: "marks", max: 100, weight: 1, date: todayISO(), term: terms()[0] || "" }, G = exGroups(), N = [...new Set([...subjRecs().map(s => s.name), ...subjects()])]; if (!G.length) { toast("Add students with a class first"); return; }
  formDialog(x ? "Edit exam or activity" : "Add exam or activity", `${field("Title *", "title", c.title, { full: true, attrs: 'maxlength="100" placeholder="e.g. Term 1 exam, Science fair"' })}${pickF("Type", "etype", EX_TYPES, c.etype)}${pickF("Term", "term", [["", "No term"], ...[...new Set([...terms(), c.term].filter(Boolean))].map(t => [t, t])], c.term)}
    ${x ? field("Subject", "subj", c.subject, { attrs: 'list="dl-ex" maxlength="40"' }) + `<datalist id="dl-ex">${N.map(n => `<option value="${esc(n)}">`).join("")}</datalist><label>Class<input type="text" value="${esc(grpName_(grp_(x)))}" disabled></label>` : `<div class="full"><span class="flabel">Classes *</span><div class="ttdays">${G.map(g => `<label class="rowck"><input type="checkbox" data-exg="${esc(g)}" ${G.length === 1 || g === ui.ex_g ? "checked" : ""}> ${esc(grpName_(g))}</label>`).join("")}</div></div>
    <div class="full"><span class="flabel">Subjects (one entry is made for each; none = not for a subject)</span><div class="ttdays">${N.map(n => `<label class="rowck"><input type="checkbox" data-exs="${esc(n)}"> ${esc(n)}</label>`).join("")}</div></div>${field("Another subject", "subj", "", { attrs: 'maxlength="40"' })}`}
    ${field("Date *", "date", c.date, { type: "date" })}${field("From", "from", c.from, { type: "time" })}${field("To", "to", c.to, { type: "time" })}
    ${pickF("How is it graded?", "how", Object.entries(EX_HOW), c.how)}${field("Highest marks", "max", c.max, { type: "number", attrs: 'min="1" max="1000" step="any"' })}${field("Weight in the result", "weight", c.weight, { type: "number", attrs: 'min="0" max="100" step="any"' })}
    <p class="hint full" style="margin:0">Weight: an exam with 2 counts twice as much as a test with 1. With 0 it is shown but not counted.</p><label class="full">Note<textarea name="note" rows="2" maxlength="600" style="min-height:0" placeholder="e.g. chapters, what to bring">${esc(c.note)}</textarea></label>`, "Save", v => {
    if (x && outdated(id, at)) return outdated(id, at); if (!v.title) return "Please enter a title."; if (!v.date) return "Please enter the date."; if (v.to && (!v.from || v.to <= v.from)) return "The end time must be after the start time.";
    const max = +v.max, w = v.weight === "" ? 1 : +v.weight; if (v.how === "marks" && !(max > 0 && max <= 1000)) return "Please enter the highest marks, for example 100."; if (!(w >= 0 && w <= 100)) return "The weight must be between 0 and 100.";
    const b = { title: v.title, etype: v.etype, term: v.term, date: v.date, from: v.from, to: v.to, how: v.how, max: v.how === "marks" ? max : "", weight: w, note: v.note };
    if (x) { const M = Object.values(x.marks || {}); if (M.some(m => exDone(m) && !m.a) && x.how !== v.how) return "There are marks already, so the way of grading can't be changed."; const top = Math.max(0, ...M.map(m => +m.m || 0)); if (v.how === "marks" && top > max) return `Someone already has ${top} marks. The highest marks can't be less.`; saveRec(Object.assign({}, x, b, { subject: v.subj })); closeDialog(); done("Saved"); return; }
    const C = [...document.querySelectorAll("[data-exg]:checked")].map(e => e.dataset.exg), S = [...new Set([...[...document.querySelectorAll("[data-exs]:checked")].map(e => e.dataset.exs), v.subj].filter(Boolean))]; if (!C.length) return "Please choose at least one class.";
    let n = 0, skip = 0, last = ""; for (const g of C) for (const s of S.length ? S : [""]) { const r = subjOf(s); if (r && C.length > 1 && Object.keys(r.groups).length && !assigned(g, s)) { skip++; continue; } last = "assess-" + uid(); saveRec(Object.assign({ id: last, kind: "assess", year: yearOn(v.date) || curYear(), subject: s, marks: {}, by: meName() }, splitG(g), b)); n++; }
    if (!n) return "None of these classes has this subject."; if (n === 1) ui.ex_id = last; ui.ex_y = yearOn(v.date) || curYear(); closeDialog(); done(`${n} added${skip ? `. ${skip} left out, because the class doesn't have that subject` : ""}`); });
}

/* ---------- results and report cards ---------- */
function exResults(){
  const y = exYear(), all = recsOf("assess").filter(x => x.year === y && (!ui.ex_term || x.term === ui.ex_term)), G = sortGroups(recsOf("assess").filter(x => x.year === y).map(grp_)), g = G.includes(ui.ex_g) ? ui.ex_g : G[0], T = [...new Set([...terms(), ...recsOf("assess").map(x => x.term)].filter(Boolean))];
  if (!G.length) return exBar(() => "") + `<div class="empty">Results appear here after the first marks are saved.</div>`;
  const R = classResults(g, y, ui.ex_term), N = [...new Set(R.flatMap(r => r.k.S.filter(s => s.p != null).map(s => s.name)))].sort();
  return exBar(() => `<select data-ui="ex_g" aria-label="Class">${G.map(x => `<option value="${esc(x)}" ${x === g ? "selected" : ""}>${esc(grpName_(x))}</option>`).join("")}</select>${pickU("ex_term", "Term", [["", "Whole year"], ...same(T)])}${R.length ? `<button class="btn" data-act="ex-print" data-g="${esc(g)}">Print results</button><button class="btn" data-act="ex-cards" data-g="${esc(g)}">Print report cards</button><button class="btn" data-act="ex-share" data-g="${esc(g)}">Share report cards</button>` : ""}`) +
    (R.length ? `<div class="calwrap">${tbl(["Student", ...N.map(esc), "Overall", ""], R.map(({ s, k }) => [`<b>${esc(s.name)}</b>`, ...N.map(n => pctText((k.S.find(z => z.name === n) || {}).p)), pctText(k.all), `<button class="btn sm" data-act="ex-card" data-id="${esc(s.id)}">Report card</button>`]))}</div><p class="hint">Each subject is the average of its marks, using the weights. Overall is the average of the subjects. Absent and missing marks are not counted. The pass mark is ${passMark()}%.</p>` : `<div class="empty">No marks for ${esc(grpName_(g))} yet.</div>`);
}
const classResults = (g, y, term) => { const ids = new Set(recsOf("assess").filter(x => x.year === y && grp_(x) === g && (!term || x.term === term)).flatMap(x => Object.keys(x.marks || {}))); return [...ids].map(recById).filter(Boolean).sort(byName).map(s => ({ s, k: resultsOf(s.id, y, term) })).filter(r => r.k.X.length); };
function cardBody(s, y, term){
  const k = resultsOf(s.id, y, term), logo = vImg("logo"), from = `${y.slice(0, 4)}-08-01`, to = `${+y.slice(0, 4) + 1}-07-31`, A = can("attView") ? tally(recsOf("att").filter(r => r.date >= from && r.date <= to && r.roll.includes(s.id)), s.id).all : { days: 0 }, W = k.X.filter(x => x.how === "words"), num = k.S.filter(z => z.L.some(x => x.how === "marks"));
  return `<section class="pg"><div class="ch">${logo ? `<img src="${logo}" alt="">` : ""}<div><h1>${esc(db.settings.schoolName)}</h1><p>Report card · ${esc([term || "Whole year", y].join(" · "))}</p></div></div>
    <table class="ci"><tr><th>Student</th><td>${esc(s.name)}</td><th>Class</th><td>${esc(grpName_(grp_(s)))}</td></tr><tr><th>Admission no.</th><td>${esc(s.admissionNo || "–")}</td><th>Attendance this year</th><td>${A.days ? `${rate(A)}% (${A.A} absent, ${A.L} late)` : "–"}</td></tr></table>
    ${num.length ? `<table><thead><tr><th>Subject</th><th>Exams and tests</th><th>Result</th><th>Grade</th></tr></thead><tbody>${num.map(z => `<tr><td><b>${esc(z.name)}</b></td><td>${z.L.filter(x => x.how === "marks").map(x => `${esc(x.title)}: ${markText(x, s.id) || "–"}`).join("<br>")}</td><td>${z.p == null ? "–" : z.p + "%"}</td><td><b>${esc(gradeOf(z.p) || "–")}</b></td></tr>`).join("")}<tr class="tot"><td colspan="2"><b>Overall</b></td><td><b>${k.all == null ? "–" : k.all + "%"}</b></td><td><b>${esc(gradeOf(k.all) || "–")}</b></td></tr></tbody></table>` : ""}
    ${W.length ? `<h2>Activities and other work</h2><table><tbody>${W.map(x => `<tr><td>${esc(x.title)}${x.subject ? ` (${esc(x.subject)})` : ""}</td><td><b>${markText(x, s.id)}</b></td><td>${esc((markOf(x, s.id) || {}).n)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${gradeScale().length && num.length ? `<p class="hint">${gradeScale().map(([g, p]) => `${esc(g)}: from ${p}%`).join(" · ")}</p>` : ""}<p class="rem">Teacher's remarks: <span></span></p><p class="rem"><span></span></p><div class="sig"><div>Class teacher</div><div>Principal</div><div>Parent</div></div></section>`;
}
function cardDialog(id){
  const s = recById(id), y = exYear(), k = s && resultsOf(id, y, ui.ex_term); if (!s) return;
  showDialog(`<div class="dlg-h"><b>${esc(s.name)}: ${esc(ui.ex_term || "whole year")} ${esc(y)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">${k.S.map(z => `<h3>${esc(z.name)} ${z.p != null ? pctText(z.p) : ""}</h3>${z.L.map(x => `<div class="billrow"><span>${esc(x.title)} <span class="hint">${fmtDate(x.date)}</span></span><span>${markText(x, id) || "–"}</span></div>`).join("")}`).join("")}<p><b>Overall:</b> ${pctText(k.all)}</p></div><div class="dlg-f"><button class="btn" data-act="ex-card-print" data-id="${esc(id)}">Print</button><button class="btn primary" data-act="ex-card-share" data-id="${esc(id)}">Share</button></div>`);
}
function examSummary(s){
  if (!can("examView")) return ""; const k = resultsOf(s.id, curYear(), ""); return k.X.length ? `<h3>Results ${esc(curYear())}</h3><p>${k.S.filter(z => z.p != null).map(z => `${esc(z.name)}: ${pctText(z.p)}`).join(" · ")}${k.all != null ? ` · Overall: ${pctText(k.all)}` : ""} <button class="linkbtn" data-act="ex-card" data-id="${esc(s.id)}">Report card</button></p>` : "";
}

/* ---------- a page to print or share ---------- */
const sheetHtml = (title, body, wide) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:A4 ${wide ? "landscape" : "portrait"};margin:10mm}body{font:12px/1.35 "Segoe UI",Roboto,Arial,sans-serif;color:#17323a;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:20px;margin:0}h2{font-size:14px;margin:14px 0 6px}p{margin:2px 0 10px;color:#51666d}table{border-collapse:collapse;width:100%;margin-bottom:8px}th,td{border:1px solid #b9c9cd;padding:5px;text-align:left;vertical-align:top}th{background:#e8f3f2}tr{break-inside:avoid}.hint{color:#51666d;font-size:10.5px;font-weight:400}.c{text-align:center}.A{color:#b3261e;font-weight:700}.L{color:#9a5b00;font-weight:700}.E{font-weight:700}.pg{padding-bottom:6px}.pg+.pg{break-before:page}.off{background:#f1f3f4;color:#6b7a80}
  .ch{display:flex;gap:14px;align-items:center;margin-bottom:12px}.ch img{max-height:64px;max-width:150px}.ch p{margin:2px 0 0}.ci th{width:18%}.tot td{background:#f4f7f7}.rem{display:flex;gap:8px;margin:18px 0 0}.rem span{flex:1;border-bottom:1px solid #8a9ba0;min-height:16px}.sig{display:flex;gap:30px;margin-top:56px}.sig div{flex:1;border-top:1px solid #51666d;padding-top:4px;text-align:center}.due-over{color:#b3261e}</style></head><body>${body}</body></html>`;
function giveSheet(how, title, body, o = {}){
  const html = sheetHtml(title, body, o.wide); if (how === "share") { openShare({ title, wide: !!o.wide, html, perm: o.perm, priv: !!o.priv, text: `${db.settings.schoolName}\n${title}${o.text ? "\n\n" + o.text : ""}`, to: o.to || staffTo() }); return; }
  printHtml(html, {}); logAct("Printed", null, title, o.perm); save();
}
const cardShare = id => { const s = recById(id), k = resultsOf(id, exYear(), ui.ex_term); giveSheet("share", `Report card, ${s.name}`, cardBody(s, exYear(), ui.ex_term), { perm: "examView", text: [...k.S.filter(z => z.p != null).map(z => `${z.name}: ${z.p}% ${gradeOf(z.p)}`), k.all != null ? `Overall: ${k.all}% ${gradeOf(k.all)}` : ""].filter(Boolean).join("\n"), to: can("stuContact") ? contactsOf(s).map(x => ({ name: [x.name, x.rel].filter(Boolean).join(", ") || "Parent", phone: x.wa || x.phone, email: x.email })) : [] }); };

/* ---------- weekly attendance ---------- */
function weekAtt(who, iso, blank){
  const D = weekOf(iso), t = todayISO(), wk = `${fmtDate(D[0])} – ${fmtDate(D[D.length - 1])}`, L = { P: "✓", A: "A", L: "L", E: "E" }, head = D.map(d => `<th class="c">${WDAYS[dowOf(d)].slice(0, 3)}<div class="hint">${fmtDate(d).replace(/ \d{4}$/, "")}</div></th>`).join(""), staff = who === "staff";
  const page = (name, P, rec, foot) => `<section class="pg"><h1>Weekly attendance: ${esc(name)}</h1><p>${esc(db.settings.schoolName)} · ${wk}</p><table><thead><tr><th>No.</th><th>Name</th>${head}<th class="c">Present</th><th class="c">Absent</th><th class="c">Late</th><th class="c">${staff ? "Leave" : "Excused"}</th></tr></thead><tbody>${P.map((p, i) => { const n = { P: 0, A: 0, L: 0, E: 0 }; return `<tr><td>${i + 1}</td><td>${esc(p.name)}</td>${D.map(d => { const o = dayInfo(d); if (!o.open) return `<td class="c off">${esc(o.why)}</td>`; if (blank || d > t) return "<td></td>"; const r = rec(d), m = r && r.marks[p.id] || {}, s = r && r.roll.includes(p.id) ? stateOf(r, p.id, d) || "P" : ""; if (s) n[s]++; return `<td class="c ${s}">${s ? L[s] : ""}${staff && (m.in || m.out) ? `<div class="hint">${esc([m.in, m.out].filter(Boolean).join("–"))}</div>` : ""}</td>`; }).join("")}${["P", "A", "L", "E"].map(k => `<td class="c">${blank ? "" : k === "P" ? n.P + n.L : n[k]}</td>`).join("")}</tr>`; }).join("")}</tbody></table><p>✓ present, A absent, L late (also counted as present), E ${staff ? "on leave" : "excused"}</p><div class="sig"><div>${foot}</div><div>Principal</div></div></section>`;
  if (staff) return page("Teachers and staff", team(D[D.length - 1] > t ? t : D[D.length - 1]), d => recById("satt-" + d), "Office");
  return (who ? [who] : groupsOn(t)).map(g => { const ids = new Set(D.filter(d => d <= t).flatMap(d => rollOf(g, d).map(s => s.id))); if (!ids.size) rollOf(g, t).forEach(s => ids.add(s.id)); const P = [...ids].map(recById).filter(Boolean).sort(byName); return P.length ? page(grpName_(g), P, d => recById(attId(g, d)), `Class teacher${markers(g).length ? `: ${esc(markers(g).map(s => s.name).join(", "))}` : ""}`) : ""; }).join("");
}
function weekAttForm(){
  const G = groupsOn(todayISO());
  formDialog("Weekly attendance", `${field("Any day of the week *", "d", dayDate(), { type: "date" })}${pickF("For", "who", [...(can("attView") ? [["", "All classes"], ...G.map(g => [g, grpName_(g)])] : []), ...(can("sattView") ? [["staff", "Teachers and staff"]] : [])], ui.dyTab === "staff" && can("sattView") ? "staff" : ui.dy_g || "")}${pickF("Sheet", "blank", [["", "With the saved attendance"], ["1", "Empty, to fill in by hand"]])}${pickF("Then", "how", [["print", "Print"], ["share", "Share as PDF"]])}`, "Continue", v => {
    if (!v.d) return "Please choose a date."; if (!weekOf(v.d).length) return "There is no school in this week."; const b = weekAtt(v.who, v.d, !!v.blank); if (!b) return "Nobody is on this list."; closeDialog(); giveSheet(v.how, `Weekly attendance, ${v.who === "staff" ? "staff" : v.who ? grpName_(v.who) : "all classes"}, week of ${fmtDate(mondayOf(v.d))}`, b, { wide: true, perm: v.who === "staff" ? "sattView" : "attView", priv: true }); });
}
/* ---------- weekly activities ---------- */
function weekAct(who, iso){
  const m = mondayOf(iso), D = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(m, i)), end = D[6], ul = L => L.map(x => `<div>${x}</div>`).join(""), time = x => x.from ? `<b>${esc(x.from)}${x.to ? `–${esc(x.to)}` : ""}</b> ` : "";
  return (who ? [who] : sortGroups([...groupsOn(todayISO())])).map(g => { const c = splitG(g).cls;
    const rows = D.map(d => { const o = dayInfo(d), E = eventsOn(d).filter(e => !e.classes || list(e.classes).includes(c)), X = can("examView") ? recsOf("assess").filter(x => x.date === d && grp_(x) === g).sort((a, b) => String(a.from || "").localeCompare(String(b.from || ""))) : [], T = extrasOn(d).filter(x => grp_(x) === g); if (!o.open && !E.length && !X.length && !T.length) return ""; return `<tr class="${o.open ? "" : "off"}"><td><b>${WDAYS[dowOf(d)]}</b><div class="hint">${fmtDate(d)}</div></td><td>${ul(E.map(e => `${esc(e.title)} <span class="hint">${esc(e.etype)}</span>`))}</td><td>${ul(X.map(x => `${time(x)}${esc(x.title)}${x.subject ? `, ${esc(x.subject)}` : ""} <span class="hint">${esc(x.etype)}</span>${x.note ? `<div class="hint">${esc(x.note)}</div>` : ""}`))}</td><td>${ul(T.map(x => `${time(x)}${esc(x.subject)}${x.n ? `, ${esc(teacherName(x))}` : ""}`))}</td></tr>`; }).join("");
    const Y = can("sylView") ? recsOf("syl").filter(s => grp_(s) === g).flatMap(s => unitsOf(s).filter(u => u.s === "doing" || (u.s !== "done" && u.to && u.to >= m && u.to <= end)).map(u => `<tr><td>${esc(s.subject)}</td><td>${esc(u.title)}</td><td>${u.to ? fmtDate(u.to) : ""}</td></tr>`)).join("") : "";
    return `<section class="pg"><h1>Weekly activities: ${esc(grpName_(g))}</h1><p>${esc(db.settings.schoolName)} · ${fmtDate(m)} – ${fmtDate(end)}</p><table><thead><tr><th style="width:15%">Day</th><th>Holidays and events</th><th>Exams and activities</th><th>Extra classes</th></tr></thead><tbody>${rows || `<tr><td colspan="4">Nothing planned</td></tr>`}</tbody></table>${Y ? `<h2>Chapters this week</h2><table><thead><tr><th>Subject</th><th>Chapter</th><th>Planned finish</th></tr></thead><tbody>${Y}</tbody></table>` : ""}</section>`; }).join("");
}
function weekActForm(){
  const G = exGroups(); if (!G.length) { toast("Add students with a class first"); return; }
  formDialog("Weekly activities", `${field("Any day of the week *", "d", todayISO(), { type: "date" })}${pickF("Class", "who", [["", "All classes"], ...G.map(g => [g, grpName_(g)])], ui.ex_g || "")}${pickF("Then", "how", [["print", "Print"], ["share", "Share as PDF"]], "", { full: true })}<p class="hint full">Holidays, events, exams, activities, extra classes and the chapters planned for the week.</p>`, "Continue", v => { if (!v.d) return "Please choose a date."; const b = weekAct(v.who, v.d); closeDialog(); giveSheet(v.how, `Weekly activities, ${v.who ? grpName_(v.who) : "all classes"}, week of ${fmtDate(mondayOf(v.d))}`, b, { wide: true, perm: "ttView" }); });
}

/* ---------- extra classes ---------- */
const extraRuns = (x, d) => d >= x.date && d <= (x.until || x.date) && daysBetween(x.date, d) % 7 === 0 && !(x.skip || {})[d] && !(x.until && eventsOn(d, "Holiday").some(e => !e.classes));
const extrasOn = d => recsOf("extra").filter(x => extraRuns(x, d)).sort((a, b) => a.from.localeCompare(b.from));
const extraDates = (x, from, to) => { const out = []; for (let d = x.date, n = 0; d <= (x.until || x.date) && d <= to && n < 120; d = addDays(d, 7), n++) if (d >= from && extraRuns(x, d)) out.push(d); return out; };
const cross = (a, b, c, d) => a < d && c < b;
// what is in the way of an extra class on one date
function extraClash(x, d){
  const o = dayInfo(d), out = [], T = x.t && recById(x.t); if (o.open) for (const l of allLessons(d)) { const [a, b] = lessonTime(l.i, o.dow); if (!cross(x.from, x.to, a, b)) continue; if (l.g === grp_(x)) out.push(`${grpName_(l.g)} has ${l.cell.s} (lesson ${l.i})`); else if (x.t && (l.sub ? l.sub.toId === x.t : l.cell.t === x.t)) out.push(`${T.name} teaches ${grpName_(l.g)} (lesson ${l.i})`); }
  if (T) { const w = leaveOn(x.t, d); if (w) out.push(`${T.name} is on leave`); }
  extrasOn(d).filter(y => y.id !== x.id && cross(x.from, x.to, y.from, y.to) && (grp_(y) === grp_(x) || (x.t && y.t === x.t))).forEach(y => out.push(`another extra class: ${grpName_(grp_(y))}, ${y.subject}`)); return out;
}
function extraTab(){
  const t = todayISO(), old = ui.xt_old === "1", L = recsOf("extra").filter(x => old ? (x.until || x.date) < t : (x.until || x.date) >= t).sort((a, b) => (old ? -1 : 1) * a.date.localeCompare(b.date)), may = can("ttEdit");
  return `<div class="daybar">${pickU("xt_old", "Show", [["", "Today and later"], ["1", "Past"]])}${may ? `<button class="btn primary" data-act="xt-new">+ Add extra class</button>` : ""}</div>${L.length ? `<div class="calwrap">${tbl(["When", "Class", "Subject", "Teacher", "Note", ...(may ? [""] : [])], L.map(x => { const n = extraDates(x, t, "9999")[0], c = n ? extraClash(x, n) : []; return [`<div style="min-width:130px">${x.until ? `Every ${WDAYS[dowOf(x.date)]}` : `${WDAYS[dowOf(x.date)]}, ${fmtDate(x.date)}`}, ${esc(x.from)}–${esc(x.to)}</div>${x.until ? `<div class="hint">${fmtDate(x.date)} – ${fmtDate(x.until)}${n ? `, next ${fmtDate(n)}` : ""}</div>` : ""}${c.length ? `<div class="hint due-over">${esc(c[0])}</div>` : ""}`, esc(grpName_(grp_(x))), esc(x.subject), esc(teacherName(x) || "–"), esc(x.note), ...(may ? [`<span class="acts"><button class="btn sm" data-act="xt-edit" data-id="${esc(x.id)}">Edit</button>${x.until && n ? `<button class="btn sm" data-act="xt-skip" data-id="${esc(x.id)}" data-d="${n}">Skip ${fmtDate(n).replace(/ \d{4}$/, "")}</button>` : ""}</span>`] : [])]; }))}</div>` : `<div class="empty">${old ? "No extra classes in the past." : "No extra classes planned."}</div>`}<p class="hint">For a whole extra day of school, add an “Extra school day” in Attendance & leave → Calendar.</p>`;
}
// under the timetable of a class or a teacher: what is added in that week
const extraWeek = (iso, f) => { const L = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(mondayOf(iso), i)).flatMap(d => extrasOn(d).filter(f).map(x => [d, x])); return L.length ? `<h3>Extra classes this week</h3>${tbl(["Day", "Time", "Class", "Subject", "Teacher"], L.map(([d, x]) => [`${WDAYS[dowOf(d)]}, ${fmtDate(d)}`, `${esc(x.from)}–${esc(x.to)}`, esc(grpName_(grp_(x))), esc(x.subject), esc(teacherName(x) || "–")]))}` : ""; };
function extraForm(id){
  const x = id && recById(id), at = x ? x.updatedAt : undefined, c = x || { date: todayISO(), from: "14:00", to: "15:00" }, G = learnGroups(), T = activeTeachers(); if (!G.length) { toast("Add students with a class first"); return; }
  formDialog(x ? "Edit extra class" : "Add extra class", `${pickF("Class *", "g", [["", ""], ...G.map(g => [g, grpName_(g)])], x ? grp_(x) : "")}${field("Subject *", "subject", c.subject, { attrs: 'list="dl-xt" maxlength="40" autocomplete="off"' })}<datalist id="dl-xt">${subjects().map(n => `<option value="${esc(n)}">`).join("")}</datalist>${pickF("Teacher", "t", [["", "No teacher yet"], ...T.map(s => [s.id, s.name]), ...(c.t && !T.some(s => s.id === c.t) ? [[c.t, teacherName(c)]] : [])], c.t)}${field("Date *", "date", c.date, { type: "date" })}${field("From *", "from", c.from, { type: "time" })}${field("To *", "to", c.to, { type: "time" })}${field("Every week until (empty = only once)", "until", c.until, { type: "date", full: true })}${field("Note", "note", c.note, { full: true, attrs: 'maxlength="200"' })}`, "Save", v => {
    if (x && outdated(id, at)) return outdated(id, at); if (!v.g) return "Please choose the class."; if (!v.subject) return "Please enter the subject."; if (!v.date) return "Please enter the date."; if (!v.from || !v.to || v.to <= v.from) return "The end time must be after the start time."; if (v.until && v.until < v.date) return "The last date is before the first one."; if (v.until && daysBetween(v.date, v.until) > 366) return "At most one year at once.";
    const s = v.t && recById(v.t), r = Object.assign({ id: "extra-" + uid(), kind: "extra", by: meName() }, x, splitG(v.g), { subject: v.subject, t: v.t, n: s ? s.name : "", date: v.date, from: v.from, to: v.to, until: v.until, note: v.note }), bad = extraDates(r, todayISO(), "9999").slice(0, 60).map(d => [d, extraClash(r, d)]).filter(y => y[1].length);
    if (bad.length && !confirm(`On ${fmtDate(bad[0][0])}: ${bad[0][1].join("; ")}.${bad.length > 1 ? ` The same kind of problem on ${bad.length - 1} more date${bad.length === 2 ? "" : "s"}.` : ""} Save it anyway?`)) return; saveRec(r); closeDialog(); done("Extra class saved"); }, x ? `<button type="button" class="btn danger" data-act="xt-del" data-id="${esc(id)}">Delete</button>` : "");
}

/* ---------- clicks and typing ---------- */
function examAction(act, el){
  const D = el.dataset, id = D.id; if (own(EXAM_NEEDS, act) && !can(EXAM_NEEDS[act])) { toast("Your role can't do this"); return true; }
  switch (act) {
    case "ex-new": exForm(); return true;
    case "ex-edit": exForm(id); return true;
    case "ex-open": ui.view = "exam"; ui.exTab = "list"; ui.ex_id = id || ""; closeDialog(); render(); window.scrollTo(0, 0); return true;
    case "ex-save": saveEx(); return true;
    case "ex-drop": { const x = openEx(); if (x && ui.exD) delete ui.exD[x.id]; render(); return true; }
    case "ex-del": { const x = recById(id), n = x ? Object.keys(x.marks || {}).length : 0; if (x && confirm(`Delete “${x.title}”, ${grpName_(grp_(x))}${n ? `, with the marks of ${n} student${n === 1 ? "" : "s"}` : ""}? The Admin can bring it back in Settings → Data → Deleted records.`)) { ui.ex_id = ""; if (ui.exD) delete ui.exD[id]; dropRec(x); done("Deleted"); } return true; }
    case "ex-card": cardDialog(id); return true;
    case "ex-card-print": { const s = recById(id); if (s) giveSheet("print", `Report card, ${s.name}`, cardBody(s, exYear(), ui.ex_term), { perm: "examView" }); return true; }
    case "ex-card-share": cardShare(id); return true;
    case "ex-cards": case "ex-share": giveSheet(act === "ex-share" ? "share" : "print", `Report cards, ${grpName_(D.g)}, ${ui.ex_term || "whole year"} ${exYear()}`, classResults(D.g, exYear(), ui.ex_term).map(r => cardBody(r.s, exYear(), ui.ex_term)).join(""), { perm: "examView", priv: true }); return true;
    case "ex-print": { const b = document.createElement("div"); b.innerHTML = document.querySelector("#main .calwrap").outerHTML; b.querySelectorAll("tr").forEach(r => r.lastElementChild.remove()); giveSheet("print", `Results, ${grpName_(D.g)}, ${ui.ex_term || "whole year"} ${exYear()}`, `<h1>Results: ${esc(grpName_(D.g))}</h1><p>${esc(db.settings.schoolName)} · ${esc(ui.ex_term || "Whole year")} · ${esc(exYear())}</p>${b.innerHTML}`, { wide: true, perm: "examView" }); return true; }
    case "wk-att": weekAttForm(); return true;
    case "wk-act": weekActForm(); return true;
    case "xt-new": extraForm(); return true;
    case "xt-edit": extraForm(id); return true;
    case "xt-skip": { const x = recById(id); if (x && confirm(`Leave out the extra class on ${fmtDate(D.d)}?`)) { saveRec(Object.assign({}, x, { skip: Object.assign({}, x.skip, { [D.d]: 1 }) })); done("Left out"); } return true; }
    case "xt-del": { const x = recById(id); if (x && confirm(`Delete the extra class ${grpName_(grp_(x))}, ${x.subject}${x.until ? ", on all its dates" : ""}?`)) { dropRec(x); closeDialog(); done("Deleted"); } return true; }
  }
  return false;
}
// marks that are typed but not saved stay on this device, also after a reload
["input", "change"].forEach(ev => document.addEventListener(ev, e => {
  const el = e.target, D = el.dataset || {}; if (!D.ex || !can("examMark")) return; const x = recById(D.ex); if (!x) return; const box = el.type === "checkbox"; if ((ev === "input") === (box || el.tagName === "SELECT")) return;
  exDraft(x.id); const first = !ui.exD[x.id]; const d = ui.exD[x.id] = ui.exD[x.id] || {}; d[D.id] = Object.assign({}, d[D.id], { [D.k]: box ? (el.checked ? 1 : 0) : el.value }); saveUI();
  if (D.k === "m") { const v = String(el.value).replace(",", "."), ok = v !== "" && isFinite(v) && +v >= 0 && +v <= +x.max, g = el.parentElement.querySelector(".exg"); if (g) g.innerHTML = v === "" ? "–" : ok ? pctText(r1(+v / +x.max * 100)) : `<span class="due-over">0 to ${esc(x.max)}</span>`; }
  if (box) render(); else if (first) { const h = document.querySelector("#main .reghead .tag"); if (h) h.insertAdjacentHTML("afterend", `<span class="tag warn">Not saved</span>`); }
}));
document.addEventListener("keydown", e => { if (e.key !== "Enter" || !e.target.classList || !e.target.classList.contains("exm")) return; e.preventDefault(); const L = [...document.querySelectorAll(".exm:not([disabled])")], n = L[L.indexOf(e.target) + 1]; if (n) { n.focus(); n.select(); } });
