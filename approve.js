"use strict";
/* =====================================================================
   APPROVALS: money and stock entries of anyone but the Admin wait here.
     pend  one waiting entry = { of: kind, rid: id of the entry, act: add | edit | void | delete, rec: the entry, was: before the change,
           why, text, by, at, status: waiting | refused | approved, answer, doneBy, doneAt }
   Nothing of a waiting entry counts in balances, fees, stock or reports. The server checks the same.
   ===================================================================== */
const OK_ENTER = ["feeAdd", "feeSet", "refund", "expAdd", "incomeAdd", "transfer", "planEdit", "accEdit", "payVoid", "payEdit", "payDelete", "stockEdit"];
const seesOkay = () => syncOn() && (role() === "Admin" || OK_ENTER.some(p => hasPerm(role(), p)));
const isAdmin = () => role() === "Admin";
const OK_ACT = { add: "New", edit: "Change", void: "Cancel", delete: "Delete" };
const OK_OF = { txn: "Payments", bill: "Student fees", feeplan: "Fee structure", account: "Accounts", stock: "Stock items", smove: "Stock entries", order: "Supplier orders" };
const pends = st => recsOf("pend").filter(p => !st || p.status === st);
const myPend = p => p.by === meName();
// the number on the menu: what the Admin has to answer, or what came back to the person who entered it
const okayCount = () => !seesOkay() ? 0 : isAdmin() ? pends("waiting").length : pends("refused").filter(myPend).length;
const pendRow = p => `<div class="billrow"><span>${esc(OK_ACT[p.act])}: ${esc(p.text)} <span class="hint">${esc(p.by)}</span></span><span><button type="button" class="linkbtn" data-act="ok-open" data-id="${esc(p.id)}">Open</button></span></div>`;
// "waiting for the Admin" next to the student, payment, item or order it belongs to. plain = inside a form, without links
function waitNote(fn, plain){
  const L = pends("waiting").filter(p => p.rec && fn(p.rec)); if (!L.length) return "";
  return plain ? `<div class="due-over" style="margin-top:4px">Waiting for the Admin, not counted yet: ${L.map(p => esc(`${OK_ACT[p.act]}: ${p.text}`)).join("; ")}</div>` : `<div class="note" style="margin-bottom:12px"><b>Waiting for the Admin's approval, not counted yet</b>${L.map(pendRow).join("")}</div>`;
}
function okayNote(){
  const n = okayCount(); if (!n) return "";
  return `<div class="warnbox" style="margin:10px 0">${isAdmin() ? `<b>${n} entr${n === 1 ? "y waits" : "ies wait"} for your approval.</b> ${n === 1 ? "It does" : "They do"} not count until you approve.` : `<b>${n} of your entries ${n === 1 ? "was" : "were"} not approved.</b> Correct ${n === 1 ? "it" : "them"} or take ${n === 1 ? "it" : "them"} back.`} <button class="btn sm" data-act="nav" data-view="okay">Open</button></div>`;
}

/* ---------- the page ---------- */
function okayList(){
  const tab = ui.okTab === "done" ? "done" : "wait";
  return recsOf("pend").filter(p => (tab === "done") === (p.status === "approved" || (p.status === "refused" && isAdmin())) && (!ui.ok_by || p.by === ui.ok_by) && (!ui.ok_of || p.of === ui.ok_of) && hit(ui.ok_q, p.text, p.by, p.why, p.answer))
    .sort((a, b) => tab === "done" ? (b.doneAt || "").localeCompare(a.doneAt || "") : (a.status === "refused" ? 0 : 1) - (b.status === "refused" ? 0 : 1) || (a.at || "").localeCompare(b.at || ""));
}
const okState = p => p.status === "waiting" ? "Waiting" : p.status === "approved" ? `<span class="delta good">Approved</span>` : `<span class="due-over">Not approved</span>`;
const atDay = iso => iso ? fmtDate(isoOf(new Date(iso))) : "";
function renderOkay(){
  const L = okayList(), done = ui.okTab === "done", adm = isAdmin(), own1 = p => adm || myPend(p), by = [...new Set(recsOf("pend").map(p => p.by))].sort(), tick = adm && !done && L.length > 1;
  const cut = p => `<div class="hint ok-by">${esc(p.by)}, ${atDay(p.at)}</div>`;
  return pageTop("Approvals", L.length && adm ? `<button class="btn desk-only" data-act="ok-export">Export Excel</button>` : "") +
    sectionTabs("okTab", [["wait", "Waiting", pends("waiting").length + (adm ? 0 : pends("refused").filter(myPend).length)], ["done", adm ? "Answered" : "Approved", null]], done ? "done" : "wait") +
    `<div class="filters fb open">${searchBox("ok_q", "Search name, number, amount…")}${pickU("ok_of", "Kind", [["", "Everything"], ...Object.entries(OK_OF)])}${by.length > 1 ? pickU("ok_by", "Entered by", [["", "Everyone"], ...same(by)]) : ""}</div>
    <p class="hint">${adm ? "What other people enter about money and stock waits here. It counts in fees, balances, stock and reports only after you approve it. What you enter yourself is posted at once." : "What you enter about money and stock waits here until the Admin approves it. Until then it does not count, and a receipt has no number yet."}</p>
    ${tick ? `<div class="acts" style="margin:0 0 12px"><button class="btn sm" data-act="ok-tick" data-on="1">Tick all</button><button class="btn sm" data-act="ok-tick">None</button><button class="btn sm primary" data-act="ok-many">Approve the ticked ones</button></div>` : ""}
    <div class="oktbl${tick ? " tick" : ""}">${L.length ? tbl([...(tick ? [""] : []), "Entered", "What", done || !adm ? "Status" : "", ""], L.slice(0, 300).map(p => [...(tick ? [`<input type="checkbox" class="ok-on" value="${esc(p.id)}" data-v="${esc(p.updatedAt)}" aria-label="Tick">`] : []), `${atDay(p.at)}<div class="hint">${esc(p.by)}</div>`,
      `<button class="linkbtn" style="text-align:left" data-act="ok-open" data-id="${esc(p.id)}"><b>${esc(OK_ACT[p.act])}</b> · ${esc(p.text)}</button>${cut(p)}${p.why ? `<div class="hint">Reason: ${esc(p.why)}</div>` : ""}${twinOf(p) ? `<div class="due-over">The same payment is already posted${twinOf(p).receiptNo ? ` (${esc(twinOf(p).receiptNo)})` : ""}</div>` : ""}`,
      done || !adm ? `${okState(p)}${p.doneBy ? `<div class="hint">${esc(p.doneBy)}, ${atDay(p.doneAt)}</div>` : ""}${p.status === "refused" ? `<div class="hint">${esc(p.answer)}</div>` : ""}` : "",
      p.status === "approved" ? "" : `<span class="acts">${adm ? `<button class="btn sm primary" data-act="ok-yes" data-id="${esc(p.id)}" data-v="${esc(p.updatedAt)}">Approve</button>${p.status === "waiting" ? `<button class="btn sm" data-act="ok-no" data-id="${esc(p.id)}">Refuse</button>` : ""}` : own1(p) ? `${okChange(p)}<button class="btn sm" data-act="ok-back" data-id="${esc(p.id)}">Take back</button>` : ""}</span>`])) : `<div class="empty">${done ? "Nothing here yet." : "Nothing is waiting."}</div>`}</div>`;
}
const okChange = p => p.act === "add" || p.act === "edit" ? `<button class="btn sm" data-act="ok-edit" data-id="${esc(p.id)}">${p.status === "refused" ? "Correct and send again" : "Change"}</button>` : "";
// the same payment twice, e.g. entered by two people
const twinOf = p => p.of === "txn" && p.act === "add" && p.status !== "approved" && p.rec ? txns().find(x => x.id !== p.rid && x.type === p.rec.type && x.date === p.rec.date && cents(x.amount) === cents(p.rec.amount) && x.who === p.rec.who && (x.category || "") === (p.rec.category || "")) : null;

/* ---------- one entry ---------- */
// what will be stored: the entry, with changes other people made to the same record meanwhile
function joinHeld(p){
  const live = recById(p.rid), was = p.was; if (!live || p.act !== "edit" || !was || was.updatedAt === live.updatedAt) return p.rec;
  if (p.of !== "bill") return merge3(was, p.rec, live);
  const key = x => `${x.name}|${x.due || ""}`, W = new Map(was.lines.map(x => [key(x), J(x)])), M = new Map(p.rec.lines.map(x => [key(x), x])), T = new Set(live.lines.map(key));
  const lines = [...live.lines.filter(x => M.has(key(x)) || !W.has(key(x))).map(x => { const m = M.get(key(x)); return m && J(m) !== W.get(key(x)) ? m : x; }), ...p.rec.lines.filter(x => !T.has(key(x)) && W.get(key(x)) !== J(x))];
  return Object.assign(merge3(Object.assign({}, was, { lines: 0 }), Object.assign({}, p.rec, { lines: 0 }), Object.assign({}, live, { lines: 0 })), { lines: lines.sort((a, b) => (a.due || "").localeCompare(b.due || "")), skip: [...new Set([...(live.skip || []), ...(p.rec.skip || [])])].filter(m => (p.rec.skip || []).includes(m) || !((was.skip || []).includes(m))).sort() });
}
// one line per fee or item, everything else as plain text
const okVal = (k, v) => Array.isArray(v) && (k === "lines" || k === "items") ? v.map(x => esc(logText_([x]))).join("<br>") : k === "amount" || k === "opening" || k === "price" ? v === "" || v == null ? "" : showC(cents(v)) : k === "type" && SMOVE_[v] ? SMOVE_[v] : esc(logText_(v));
function pendCard(id){
  const p = recById(id); if (!p) return; const r = p.rec, F = LOG_FIELDS_[p.of] || {}, live = recById(p.rid), adm = isAdmin(), old = p.act === "edit" ? live || p.was : null, now = r && p.act === "edit" ? joinHeld(p) : r, bad = adm && p.status !== "approved" ? okStop(p) : "";
  const diff = old && now ? Object.keys(F).filter(k => logText_(old[k]) !== logText_(now[k])) : [], sum = x => x && x.lines ? linesC(x.lines) - cents(x.discount) : null;
  showDialog(`<div class="dlg-h"><b>${esc(OK_ACT[p.act])}: ${esc(OK_OF[p.of] || "")}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">
    <p style="margin-top:0"><b>${esc(p.text)}</b></p>
    ${kvRows([["Entered by", `${esc(p.by)}, ${atDay(p.at)}`], ["Status", okState(p)], ["Answered by", p.doneBy ? `${esc(p.doneBy)}, ${atDay(p.doneAt)}` : ""], ["Answer", esc(p.answer)], ["Reason", esc(p.why || (p.act === "void" && r && r.voidReason) || (p.act === "edit" && r && r.editReason))]])}
    ${bad ? `<div class="warnbox" style="margin:12px 0">${esc(bad)}</div>` : ""}${twinOf(p) ? `<div class="warnbox" style="margin:12px 0">The same payment is already posted${twinOf(p).receiptNo ? ` with the number ${esc(twinOf(p).receiptNo)}` : ""}. Please check that it is not entered twice.</div>` : ""}
    ${!r ? "" : diff.length ? `<h3>What changes</h3>${sum(old) !== null ? `<p>Total ${showC(sum(old))} → <b>${showC(sum(now))}</b></p>` : ""}${tbl(["", "Now", "After the approval"], diff.map(k => [esc(F[k]), okLines(k, old, now), okLines(k, now, old)]))}` : p.act === "edit" ? `<p class="hint">Nothing changes: this is already in the records.</p>` : `<h3>${p.act === "add" ? "The entry" : p.act === "void" ? "This payment is cancelled" : "This is deleted"}</h3>${sum(r) !== null ? `<p>Total <b>${showC(sum(r))}</b></p>` : ""}${kvRows(Object.keys(F).filter(k => !(k === "lines" && !r.lines)).map(k => [esc(F[k]), okVal(k, r[k])]))}`}
    ${r && safeImg(r.sign) ? `<img src="${safeImg(r.sign)}" alt="Signature" style="max-height:60px;background:#fff;border-radius:6px;padding:4px">` : ""}
    ${p.of === "txn" && r && r.studentId && can("feesView") ? (f => `<p class="hint">${esc(nowName(r.studentId, r.who))} now: fees ${showC(f.net)}, paid ${showC(f.paid)}, balance ${showC(f.balance)}.</p>`)(feeOf(r.studentId)) : ""}
    </div><div class="dlg-f">${p.status === "approved" ? "" : adm ? `${p.status === "waiting" ? `<button class="btn" data-act="ok-no" data-id="${esc(id)}">Refuse</button>` : ""}<button class="btn primary" data-act="ok-yes" data-id="${esc(id)}" data-v="${esc(p.updatedAt)}">Approve</button>` : myPend(p) ? `<button class="btn" data-act="ok-back" data-id="${esc(id)}">Take back</button>${okChange(p).replace("btn sm", "btn primary")}` : `<button class="btn" data-act="close-dlg">Close</button>`}</div>`);
}
// of a long list only the lines that differ
function okLines(k, a, b){
  const v = a[k]; if (k !== "lines" || !Array.isArray(v)) return okVal(k, v) || `<span class="muted">empty</span>`;
  const B = new Set((b.lines || []).map(J)), L = v.filter(x => !B.has(J(x))), n = v.length - L.length; return [...L.map(x => esc(logText_([x]))), n ? `<span class="hint">${n} line${n === 1 ? "" : "s"} unchanged</span>` : ""].filter(Boolean).join("<br>") || `<span class="muted">empty</span>`;
}
// why this can't be posted now, or ""
function okStop(p){
  const r = p.rec, live = recById(p.rid), gone = { txn: "payment", bill: "fee list", feeplan: "fee structure", account: "account", stock: "item", smove: "stock entry", order: "order" }[p.of]; if (!r) return "The entry is not complete.";
  if (p.act !== "add" && !live) return `The ${gone} was deleted meanwhile. Refuse this entry.`;
  if (p.of === "txn") {
    if (p.act !== "delete" && live && live.voided) return "This payment was cancelled meanwhile. Refuse this entry.";
    if (p.act === "edit" && p.was && p.was.updatedAt !== live.updatedAt) return "This payment was changed meanwhile. Refuse this entry, so it is corrected again from the newest version.";
    if (p.act === "add" || p.act === "edit") {
      if (r.studentId && !recById(r.studentId)) return "The student was deleted. Bring the student back first, or refuse this entry.";
      if ([r.accountId, r.toAccountId].some(i => i && !recById(i))) return "The account was deleted. Bring it back first, or refuse this entry.";
      if (r.type === "refund") { const F = feeOf(r.studentId), paid = (r.other ? F.other : F.paid) + (live && !!live.other === !!r.other ? cents(live.amount) : 0); if (cents(r.amount) > paid) return `Only ${plainC(paid)} was paid, so this refund is too high.`; }
    }
    if ((p.act === "void" || p.act === "delete") && live.type === "fee" && refundsOf(p.rid, p.act === "delete").length) return "This receipt has a refund. Deal with the refund first.";
  }
  if (p.of === "bill" && !recById(r.studentId)) return "The student was deleted. Bring the student back first, or refuse this entry.";
  if (p.of === "bill" && p.act === "delete" && !billFree(live)) return "These fees were paid already, so they can't be deleted.";
  if (p.of === "account" && p.act === "delete" && accUsed(p.rid)) return "This account has payments, so it can only be closed.";
  if (p.of === "smove" && p.act !== "delete" && !recById(r.itemId)) return pendOf(r.itemId) ? "Approve the new stock item first." : "The stock item was deleted. Refuse this entry.";
  if (p.of === "order" && p.act !== "delete" && r.lines.some(l => !recById(l.itemId))) return "Approve the new stock items of this order first.";
  if (p.of === "stock" && p.act === "delete" && stockUsed(p.rid)) return "This item has entries or orders, so it can only be marked as no longer used.";
  return "";
}
function approve(id, seen){
  const p = recById(id); if (!p || p.status === "approved") return "This entry was already answered."; if (seen && p.updatedAt !== seen) return "This entry was changed while you were looking at it. Please look at it again.";
  const stop = okStop(p); if (stop) return stop; const live = recById(p.rid);
  if (p.act === "delete") dropRec(live, p.why || "Approved");
  else if (p.act === "void") saveRec(Object.assign({}, live, { voided: true, voidReason: p.rec.voidReason, voidedBy: p.by, voidedAt: p.rec.voidedAt }));
  else saveRec(Object.assign({}, joinHeld(p), { updatedAt: live ? live.updatedAt : p.rec.updatedAt }));
  const { rec, was, ...rest } = p; saveRec(Object.assign({}, rest, { status: "approved", answer: "", doneBy: meName(), doneAt: new Date().toISOString() }));
  return "";
}
function approveMany(){
  const T = [...document.querySelectorAll(".ok-on:checked")]; if (!T.length) { toast("Tick at least one entry"); return; }
  if (!confirm(`Approve ${T.length} entr${T.length === 1 ? "y" : "ies"}? They then count in the records.`)) return;
  const rank = c => ["stock", "account", "feeplan", "bill", "txn", "order", "smove"].indexOf((recById(c.value) || {}).of), bad = [];
  T.map(c => c).sort((a, b) => rank(a) - rank(b)).forEach(c => { const e = approve(c.value, c.dataset.v); if (e) bad.push(`${(recById(c.value) || {}).text || "Entry"}: ${e}`); });
  done(`${T.length - bad.length} approved`); if (bad.length) alert(`Not approved:\n\n${bad.slice(0, 10).join("\n\n")}${bad.length > 10 ? `\n\n… and ${bad.length - 10} more` : ""}`);
}
function refuseForm(id){
  const p = recById(id); if (!p || p.status !== "waiting") { toast("This entry was already answered"); return; } const at = p.updatedAt;
  formDialog("Refuse this entry", `<p class="full" style="margin:0"><b>${esc(OK_ACT[p.act])}</b> · ${esc(p.text)}<br><span class="hint">Nothing is posted. ${esc(p.by)} sees your reason and can correct it and send it again.</span></p>${field("Reason *", "answer", "", { full: true, attrs: 'maxlength="300"' })}`, "Refuse", v => {
    const q = recById(id); if (!q || q.updatedAt !== at) return "This entry was changed or answered meanwhile. Close this and open it again."; if (!v.answer) return "Please write the reason.";
    saveRec(Object.assign({}, q, { status: "refused", answer: v.answer, doneBy: meName(), doneAt: new Date().toISOString() })); closeDialog(); done("Refused");
  });
}
function changeHeld(id){
  const p = recById(id), r = p && p.rec, live = p && recById(p.rid); if (!r || p.status === "approved" || !myPend(p)) return;
  if (p.of === "txn") payForm(payKind(r), { edit: live ? r.id : undefined, draft: r, staff: r.staffId, student: r.studentId, acc: payKind(r) === "deposit" && r.type === "transfer" ? r.toAccountId : r.accountId });
  else if (p.of === "bill") billForm(r.studentId, r.year, p);
  else ({ feeplan: planForm, account: accountForm, stock: stockForm, smove: moveForm, order: orderForm })[p.of](r.id, r);
}
/* ---------- news and clicks ---------- */
const okSeen = new Map();
// called after every download
function okayNews(){
  if (!seesOkay()) return; const L = isAdmin() ? pends("waiting") : pends("refused").filter(myPend), fresh = L.filter(p => okSeen.get(p.id) !== p.updatedAt), first = !okayNews.on;
  L.forEach(p => okSeen.set(p.id, p.updatedAt)); okayNews.on = true; if (first || !fresh.length) return;
  const m = isAdmin() ? `${fresh.length} new entr${fresh.length === 1 ? "y waits" : "ies wait"} for your approval` : `${fresh.length} of your entries ${fresh.length === 1 ? "was" : "were"} not approved`; toast(m); notify(m, fresh.slice(0, 3).map(p => p.text).join("\n"));
}
// once a day: students without a fee this month, entries that wait, orders that are late
function notifySchool(){
  const t = todayISO(); if (local.notifiedSchool === t) return; const G = monthGaps(), n = okayCount(), low = can("stockView") ? lateOrders().length : 0; if (!G.length && !n && !low) return;
  notify(db.settings.schoolName, [...G.map(g => `${monthName(g.ym)}: ${g.L.length} student${g.L.length === 1 ? " has" : "s have"} no fee set`), n && (isAdmin() ? `${n} waiting for your approval` : `${n} of your entries not approved`), low && `${low} supplier order${low === 1 ? " is" : "s are"} late`].filter(Boolean).join("\n")); local.notifiedSchool = t; saveLocal();
}
function okayAction(act, el){
  if (!act.startsWith("ok-")) return false; const id = el.dataset.id, p = id && recById(id); if (!seesOkay()) return true;
  if (["ok-yes", "ok-no", "ok-many", "ok-export"].includes(act) && !isAdmin()) { toast("Only the Admin can do this"); return true; }
  switch (act) {
    case "ok-open": pendCard(id); break;
    case "ok-tick": document.querySelectorAll(".ok-on").forEach(c => { c.checked = !!el.dataset.on; }); break;
    case "ok-many": approveMany(); break;
    case "ok-yes": { const e = approve(id, el.dataset.v); if (e) { alert(e); render(); break; } closeDialog(); done("Approved and posted"); break; }
    case "ok-no": refuseForm(id); break;
    case "ok-edit": changeHeld(id); break;
    case "ok-back": if (p && myPend(p) && p.status !== "approved" && confirm(`Take back this entry?\n\n${OK_ACT[p.act]}: ${p.text}\n\nIt is removed and will not be posted.`)) { dropRec(p); closeDialog(); done("Taken back"); } break;
    case "ok-export": sheetOut("Approvals", okayList().map(p => ({ Entered: atDay(p.at), By: p.by, Kind: OK_OF[p.of], What: OK_ACT[p.act], Details: p.text, Amount: p.rec && p.of === "txn" ? p.rec.amount : "", Reason: p.why, Status: p.status === "waiting" ? "Waiting" : p.status === "approved" ? "Approved" : "Not approved", "Answered by": p.doneBy || "", "Answered on": atDay(p.doneAt), Answer: p.answer })), "approvals"); break;
  }
  return true;
}
