"use strict";
/* =====================================================================
   MESSAGES TO PARENTS: fee reminders, circulars and vouchers, by WhatsApp or email.
   Emails are sent by the Google script from the school's own account; it looks up the address itself, so
   nothing can be sent to an address that is not on the student (or staff member).
   WhatsApp opens one chat after the other with the text ready; a file has to be attached by hand there.
   ===================================================================== */
const P_TPL = {
  feeWa: "Dear {parent}, a kind reminder from {school}: school fees of {amount} for {student} ({class}) are {due}.\n{fees}\nIf you have already paid, please ignore this message. Thank you.",
  feeSubject: "School fees for {student}",
  feeMail: "Dear {parent},\n\nThis is a kind reminder that school fees of {amount} for {student} ({class}) are {due}.\n\n{fees}\n\nIf you have already paid, please ignore this message. If you have any questions, please contact us.\n\nThank you\n{school}",
  voucherWa: "Dear {parent}, here is the {document} {number} from {school}: {amount}, {date}{for_student}. {balance} Thank you.",
  voucherSubject: "{document} {number} from {school}",
  voucherMail: "Dear {parent},\n\nPlease find attached the {document} {number} of {amount}, dated {date}{for_student}.\n{balance}\n\nThank you\n{school}",
  absentWa: "Dear {parent}, {student} ({class}) is marked absent today, {date}, at {school}. Please let us know the reason. Thank you.",
  circularWa: "Dear {parent},\n\n*{title}*\n{text}\n\n{school}",
  circularSubject: "{title}",
  circularMail: "Dear {parent},\n\n{text}\n\nThank you\n{school}"
};
const P_GROUPS = [["fee", "Fee reminder", "{parent} {student} {class} {school} {amount} {due} {fees}"], ["voucher", "Receipt or voucher", "{parent} {school} {document} {number} {amount} {date} {for_student} {balance}"], ["circular", "Circular", "{parent} {student} {class} {school} {title} {text} {date}"], ["absent", "Absent student", "{parent} {student} {class} {school} {date}"]];
const pTpl = k => (db.settings.ptpl || {})[k] || P_TPL[k];
const pFill = (tpl, map) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => k in map ? map[k] : m).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/ {2,}/g, " ").trim();
const msgTemplates = () => `<div class="card"><h2>Messages to parents</h2><p class="hint">Used for fee reminders, receipts and circulars. Empty a box to get the standard text back. You can still change the text each time before sending.</p>
  ${P_GROUPS.map(([k, l, ph]) => `<h3>${l}</h3><p class="hint">Placeholders: ${ph}</p><div class="tpl">${[["Wa", "WhatsApp"], ["Subject", "Email subject"], ["Mail", "Email"]].filter(x => k + x[0] in P_TPL).map(([x, n]) => `<label class="hint"><b>${n}</b>${x === "Subject" ? `<input type="text" data-ptpl="${k + x}" value="${esc(pTpl(k + x))}">` : `<textarea data-ptpl="${k + x}">${esc(pTpl(k + x))}</textarea>`}</label>`).join("")}</div>`).join("")}</div>`;

/* ---------- who gets it ---------- */
const mailOk = m => /^\S+@\S+\.\S+$/.test(m || "");
// circulars go once to a family, also when it has several children here
function familiesOf(type, ids){
  const out = [], seen = new Map();
  for (const s of ids.map(recById).filter(Boolean)) {
    const k = type === "circular" && (s.phone || s.email) || s.id, f = seen.get(k);
    if (f) f.kids.push(s); else { const x = { s, kids: [s] }; seen.set(k, x); out.push(x); }
  }
  return out;
}
// one line per person: the main contact, or every parent and guardian. The next one steps in when the main contact has no number or email
function targets(how){
  return familiesOf(fam.type, fam.ids).flatMap(f => { const C = contactsOf(f.s).map((c, i) => ({ f, c, i, to: how === "wa" ? c.wa || c.phone : mailOk(c.email) ? c.email : "" })).filter(x => x.to); return fam.both ? C.filter((x, i) => C.findIndex(y => y.to === x.to) === i) : C.slice(0, 1); });
}
function feeVars(s){
  const f = feeOf(s.id), t = todayISO(), L = openLines(s.id).filter(l => l.left > 0), late = L.filter(l => l.due && l.due <= t), use = f.overdue && late.length ? late : L;
  return { amount: plainC(f.overdue || f.balance), due: f.overdue ? "due" : "still open", fees: use.map(l => `• ${l.name}: ${plainC(l.left)}${l.due ? ` (due ${fmtDate(l.due)})` : ""}`).join("\n") };
}
function famText(k, x){
  const m = { parent: x.c.name || "Parent", student: x.f.kids.map(s => s.name).join(" and "), class: [...new Set(x.f.kids.map(s => s.cls))].join(", "), school: db.settings.schoolName };
  if (fam.type === "fee") Object.assign(m, feeVars(x.f.s)); else Object.assign(m, { title: fam.title, text: fam.text, date: fmtDate(fam.date) });
  return pFill(fam[k], m);
}

/* ---------- the sending window ---------- */
let fam = null;      // { type: "fee" | "circular", ids, both, wa, subject, mail, file, step, … }
function famOpen(type, ids, o = {}){
  fam = Object.assign({ type, ids, both: false, step: null, opened: 0, q: null, sent: 0, bad: [] }, { wa: pTpl(type + "Wa"), subject: pTpl(type + "Subject"), mail: pTpl(type + "Mail") }, o);
  famDraw();
}
const byteSize = n => n > 1e6 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`;
function famDraw(){
  const W = targets("wa"), M = targets("mail"), n = familiesOf(fam.type, fam.ids).length, one = n === 1, head = fam.type === "fee" ? "Fee reminder" : `Send “${esc(fam.title)}”`;
  const top = `<div class="dlg-h"><b>${head}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div>`;
  if (fam.step != null) {      // WhatsApp, one chat after the other
    const x = W[fam.step];
    showDialog(top + `<div class="dlg-b">${!x ? `<p style="font-size:15px;margin-top:0">Done. ${fam.opened} chat${fam.opened === 1 ? "" : "s"} opened.</p>` : `<div class="progress"><span>${fam.step + 1} of ${W.length}</span><div class="track"><div class="fill" style="width:${fam.step / W.length * 100}%;background:var(--ok)"></div></div></div>
      <p><b>${esc(x.c.name || "Parent")}</b> (${esc(x.f.kids.map(s => s.name).join(", "))}) · ${esc(fmtPhone(x.to))}</p><div class="last" style="white-space:pre-wrap">${esc(famText("wa", x))}</div>
      ${fam.file ? `<div class="note" style="margin-top:10px">WhatsApp can't add the file by itself. Attach <b>${esc(fam.file.name)}</b> in each chat, or share it once to your class groups. <button type="button" class="btn sm" data-act="fam-file">Share or download the file</button></div>` : ""}`}</div>
      <div class="dlg-f">${x ? `<button class="btn" data-act="fam-back">Stop</button><button class="btn" data-act="fam-skip">Skip</button><button class="btn wa" data-act="fam-wa">Open in WhatsApp</button>` : `<button class="btn primary" data-act="close-dlg">Close</button>`}</div>`);
    return;
  }
  const busy = !!fam.q, report = fam.note ? `<div class="${fam.fail ? "warnbox" : "note"}" role="status" style="margin-bottom:12px">${esc(fam.note)}</div>` : "";
  showDialog(top + `<div class="dlg-b">${report}<p style="margin-top:0">${one ? `To the family of <b>${esc(familiesOf(fam.type, fam.ids)[0].kids.map(s => s.name).join(", "))}</b>` : `To <b>${n} families</b>`}: ${W.length} WhatsApp number${W.length === 1 ? "" : "s"}, ${M.length} email address${M.length === 1 ? "" : "es"}.</p>
    <div class="form"><label class="full rowck"><input type="checkbox" id="fam-both" ${fam.both ? "checked" : ""} ${busy ? "disabled" : ""}> Send to both parents and guardians, not only the main contact</label>
    <label class="full">WhatsApp message<textarea data-fam="wa" rows="5">${esc(fam.wa)}</textarea></label><label class="full">Email subject<input type="text" data-fam="subject" value="${esc(fam.subject)}"></label><label class="full">Email<textarea data-fam="mail" rows="7">${esc(fam.mail)}</textarea></label>
    ${fam.file ? `<div class="full note">Attached to the emails: <b>${esc(fam.file.name)}</b> (${byteSize(fam.file.size)})</div>` : ""}
    ${W[0] || M[0] ? `<div class="full"><span class="flabel">What the first family gets</span><div class="last" id="fam-prev" style="white-space:pre-wrap;margin-top:4px"></div></div>` : ""}</div>
    ${syncOn() ? "" : `<p class="hint">Emails are sent by the shared Google Sheet, so sign in first.</p>`}</div>
    <div class="dlg-f"><button class="btn wa" data-act="fam-start" ${W.length && !busy ? "" : "disabled"}>WhatsApp${one ? "" : ` (${W.length})`}</button><button class="btn primary" data-act="fam-mail" ${(M.length || fam.left) && syncOn() && !busy ? "" : "disabled"}>${busy ? "Sending…" : fam.left ? "Send the rest" : `Send ${M.length === 1 ? "email" : `${M.length} emails`}`}</button></div>`);
  famPrev();
}
function famPrev(){ const o = $("#fam-prev"); if (!o) return; const w = targets("wa")[0], m = targets("mail")[0]; o.textContent = w ? famText("wa", w) : famText("subject", m) + "\n\n" + famText("mail", m); }
const fileB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => no(new Error("The file could not be read")); r.readAsDataURL(f); });
async function famMail(){
  const F = fam;
  if (!F.left) {
    const M = targets("mail"); if (!M.length) return;
    if (!confirm(`Send ${M.length} email${M.length === 1 ? "" : "s"} now from the school's Google account${F.file ? `, with ${F.file.name}` : ""}?`)) return;
    F.left = []; F.sent = 0; F.bad = [];
    // every portion has its own id: when the answer gets lost, sending it again never writes to the same person twice
    for (let i = 0; i < M.length; i += 10) F.left.push({ id: uid(), items: M.slice(i, i + 10).map(x => ({ id: x.f.s.id, c: x.i, who: x.f.s.name, subject: famText("subject", x), body: famText("mail", x) })) });
  }
  F.q = true; F.note = "Sending the emails. Please keep this window open."; F.fail = false; famDraw();
  const show = () => { if (fam === F && dlg.open) famDraw(); else toast(F.note); };
  try {
    if (!await sendAll()) throw new Error("the last changes could not be sent to the shared sheet yet");
    const file = F.file ? { name: F.file.name, data: await fileB64(F.file) } : null;
    while (F.left.length) {
      const b = F.left[0], r = await api("mailParents", { type: F.type, batch: b.id, items: b.items, file });
      F.sent += r.sent.length; F.bad.push(...r.bad); b.items = b.items.filter((x, i) => r.wait.includes(i));
      if (b.items.length) { b.id = uid(); throw new Error("Google's limit of emails for one day is reached. Send the rest tomorrow, or use WhatsApp"); }
      F.left.shift(); F.note = `${F.sent} emails sent…`; if (fam === F && dlg.open) famDraw();
    }
    F.left = null; F.note = `${F.sent} email${F.sent === 1 ? "" : "s"} sent.${F.bad.length ? ` Not sent, please check the address: ${F.bad.join(", ")}.` : ""}`; F.fail = !!F.bad.length;
    famDone("email", F, F.sent);
  } catch (e) { F.fail = true; F.note = `${F.sent} sent. Then it stopped: ${e.message}.`; }
  F.q = null; show();
}
// a circular remembers when and how it was sent
function famDone(how, F, n){ const c = F.circ && recById(F.circ); if (!c || !n) return; saveRec(Object.assign({}, c, { sent: [...(c.sent || []), { at: new Date().toISOString(), by: meName(), how, n }] })); save(); render(); }
async function shareFile(f){ if (isMobile() && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: f.name }); } catch (e) {} } else { download(f.name, f); toast("File downloaded. Attach it in WhatsApp."); } }

/* ---------- circulars ---------- */
const circFiles = new Map();      // uploaded files stay on this device until the page is closed; the emails carry a copy
const CIRC_EXT = /\.(pdf|png|jpe?g|docx?)$/i, CIRC_MAX = 4 * 1048576;
const circTo = c => recsOf("student").filter(s => isIn(s) && (!list(c.classes).length || list(c.classes).includes(s.cls)));
function renderCirculars(){
  const L = recsOf("circular").sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  return `<div class="acts" style="margin:14px 0"><button class="btn primary" data-act="circ-new">+ New circular</button></div>${L.length ? tbl(["Date", "Circular", "For", "Sent"], L.map(c => [fmtDate(c.date), `<button class="linkbtn" data-act="circ-open" data-id="${c.id}">${esc(c.title)}</button>${c.fileName ? `<div class="hint">${esc(c.fileName)}</div>` : ""}`, esc(c.classes || "All classes"), circSent(c) || `<span class="muted">Not yet</span>`]))
    : `<div class="empty">No circulars yet. Write one, or upload a PDF, picture or Word file, and send it to all parents or to some classes.</div>`}`;
}
const circSent = c => (c.sent || []).map(x => `${x.n} by ${x.how === "email" ? "email" : "WhatsApp"}, ${fmtDate(isoOf(new Date(x.at)))}`).join("<br>");
function circForm(id){
  const old = id && recById(id), c = old || { date: todayISO(), classes: "" }, at = old ? old.updatedAt : undefined, on = list(c.classes);
  formDialog(old ? "Edit circular" : "New circular", `${field("Title *", "title", c.title, { full: true, attrs: 'maxlength="150" placeholder="e.g. School closed on Friday"' })}${field("Date *", "date", c.date, { type: "date" })}<div></div>
    <fieldset class="full clsck"><legend class="flabel">For which classes? (none ticked = all)</legend>${list(db.settings.classes).map(k => `<label class="rowck"><input type="checkbox" data-ccls="${esc(k)}" ${on.includes(k) ? "checked" : ""}> ${esc(k)}</label>`).join("")}</fieldset>
    <label class="full">Text<textarea name="text" rows="9" maxlength="20000" placeholder="Write the circular here, or upload a file below">${esc(c.text)}</textarea></label>
    <label class="full">Or upload a file (PDF, picture or Word, up to 4 MB)<input type="file" id="circ-file" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"></label>${c.fileName ? `<div class="full note">File: <b>${esc(c.fileName)}</b> <label class="rowck" style="margin-top:6px"><input type="checkbox" name="nofile" value="1"> Remove this file</label></div>` : ""}`, "Save", v => {
    if (old && outdated(id, at)) return outdated(id, at);
    const up = $("#circ-file").files[0]; if (!v.title) return "Please enter a title."; if (!v.date) return "Please enter the date.";
    if (up && !CIRC_EXT.test(up.name)) return "Please choose a PDF, a picture or a Word file."; if (up && up.size > CIRC_MAX) return `This file has ${byteSize(up.size)}. The most is 4 MB.`;
    const fileName = up ? up.name : v.nofile ? "" : c.fileName || ""; if (!v.text && !fileName) return "Write the text or upload a file.";
    const r = saveRec(Object.assign({ id: "circ-" + uid(), kind: "circular", by: meName() }, old, { title: v.title, date: v.date, text: v.text, fileName, classes: [...document.querySelectorAll("[data-ccls]:checked")].map(x => x.dataset.ccls).join(", ") }));
    if (up) circFiles.set(r.id, up); else if (v.nofile) circFiles.delete(r.id);
    done("Circular saved"); circCard(r.id);
  });
}
function circCard(id){
  const c = recById(id); if (!c) return; const n = circTo(c).length, lost = c.fileName && !circFiles.has(id);
  showDialog(`<div class="dlg-h"><b>${esc(c.title)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">${kvRows([["Date", fmtDate(c.date)], ["For", `${esc(c.classes || "All classes")} <span class="hint">${n} student${n === 1 ? "" : "s"}</span>`], ["File", esc(c.fileName)], ["Written by", esc(c.by)], ["Sent", circSent(c)]])}
    ${c.text ? `<div class="last" style="white-space:pre-wrap">${esc(c.text)}</div>` : ""}${lost ? `<div class="note" style="margin-top:10px">To send it again, choose the file <b>${esc(c.fileName)}</b> once more. Files are not kept in the tracker. <input type="file" id="circ-again" accept=".pdf,.png,.jpg,.jpeg,.doc,.docx" aria-label="Choose the file again" style="margin-top:6px"></div>` : ""}</div>
    <div class="dlg-f"><button class="btn danger" data-act="circ-del" data-id="${id}">Delete</button><button class="btn" data-act="circ-edit" data-id="${id}">Edit</button>${c.text ? `<button class="btn" data-act="circ-print" data-id="${id}">Print</button><button class="btn" data-act="circ-pdf" data-id="${id}">PDF</button>` : ""}<button class="btn primary" data-act="circ-send" data-id="${id}" ${n && !lost ? "" : "disabled"}>Send to parents</button></div>`);
  $("#circ-again")?.addEventListener("change", e => { const f = e.target.files[0]; if (!f) return; if (!CIRC_EXT.test(f.name) || f.size > CIRC_MAX) { toast("Please choose a PDF, picture or Word file up to 4 MB"); return; } circFiles.set(id, f); circCard(id); });
}
const circLook = () => Object.assign(vSet(), { paper: "A4", copies: "1" });
const circHtml = c => { const o = circLook(); return docHtml(c.title, `<div class="sheet"><div class="page ${o.layout}">${docHead(o)}<div class="title"><h2>${esc(c.title)}</h2><div class="no"><span>${fmtDate(c.date)}</span></div></div>${c.classes ? `<p class="by">For: ${esc(c.classes)}</p>` : ""}<p class="desc" style="white-space:pre-wrap;font-size:1.1em;line-height:1.6;overflow-wrap:anywhere">${esc(c.text)}</p></div></div>`, o); };
const circPdf = c => htmlPdf(circHtml(c), circLook(), c.title);
async function circSend(c, el){
  let file = circFiles.get(c.id) || null;
  if (!file && c.text) { el.disabled = true; el.textContent = "Making the PDF…"; try { file = await circPdf(c); } catch (e) { toast("The PDF could not be made, so only the text is sent"); } }
  famOpen("circular", circTo(c).map(s => s.id), { circ: c.id, title: c.title, text: c.text || (c.fileName ? "Please see the attached file." : ""), date: c.date, file });
}

/* ---------- a voucher by email ---------- */
function voucherVars(t, d, o, name){
  const s = t.studentId && recById(t.studentId);
  return { parent: name || (s ? s.parent || "Parent" : d.who || ""), school: db.settings.schoolName, document: o.titles[d.kind], number: d.no || "", amount: plainC(d.amount), date: fmtDate(t.date), for_student: s ? `, for ${s.name} (${s.cls})` : "", student: s ? s.name : "", class: s ? s.cls : "",
    balance: s && vSet().show.balance !== false ? `Balance: ${plainC(feeOf(s.id).balance)}.` : "" };
}
const voucherMails = t => { const s = t.studentId && recById(t.studentId), st = t.staffId && recById(t.staffId); return s ? contactsOf(s).map((c, i) => [i, c.email, c.name, c.rel]).filter(x => mailOk(x[1])) : st && mailOk(st.email) ? [[0, st.email, st.name, st.staffType]] : []; };
function voucherMail(id){
  const t = recById(id), d = voucherData(t), o = vNow.o, M = voucherMails(t); if (!M.length) return;
  const f = formDialog(`Email ${esc(o.titles[d.kind].toLowerCase())} ${esc(d.no)}`, `${pickF("To", "c", M.map(x => [x[0], `${x[2] || x[3]} · ${x[1]}`]), M[0][0], { full: true })}${field("Subject", "subject", pFill(pTpl("voucherSubject"), voucherVars(t, d, o, M[0][2])), { full: true })}
    <label class="full">Text<textarea name="body" rows="8">${esc(pFill(pTpl("voucherMail"), voucherVars(t, d, o, M[0][2])))}</textarea></label><p class="hint full">The voucher is attached as a PDF. The email comes from the school's Google account.</p>`, "Send email", v => {
    const b = f.querySelector('[type="submit"]'); if (b.disabled) return; if (!v.subject || !v.body) return "Please enter a subject and a text.";
    b.disabled = true; b.textContent = "Sending…"; f.dataset.batch = f.dataset.batch || uid();
    (async () => {
      try {
        if (!await sendAll()) throw new Error("the last changes could not be sent to the shared sheet yet");
        const file = await voucherPdf(d, o), r = await api("mailParents", { type: "voucher", batch: f.dataset.batch, items: [{ id, c: +v.c, who: d.who, subject: v.subject, body: v.body }], file: { name: file.name, data: await fileB64(file) } });
        if (!r.sent.length) { f.dataset.batch = ""; throw new Error(r.wait.length ? "Google's limit of emails for one day is reached" : "the address was not accepted"); }
        closeDialog(); toast("Email sent");
      } catch (e) { b.disabled = false; b.textContent = "Send email"; if ($("#formerr")) $("#formerr").innerHTML = `<div class="warnbox" style="margin-top:12px">Not sent: ${esc(e.message)}.</div>`; }
    })();
  });
  f.c.addEventListener("change", () => { const x = M.find(y => String(y[0]) === f.c.value); f.body.value = pFill(pTpl("voucherMail"), voucherVars(t, d, o, x[2])); });
}

/* ---------- clicks and typing ---------- */
function msgAction(act, el){
  const id = el.dataset.id;
  if (act === "v-mail") { if (can("parentMsg")) voucherMail(id); return true; }
  if (!/^(fam-|circ-|fee-remind)/.test(act)) return false;
  if (!can("parentMsg") || (act.startsWith("fee-") && !can("feesView"))) { toast("Your role can't do this"); return true; }
  const c = id && recById(id);
  switch (act) {
    case "fee-remind": famOpen("fee", [id]); break;
    case "fee-remind-all": famOpen("fee", owedList().map(x => x.s.id)); break;
    case "fam-start": fam.step = 0; fam.opened = 0; famDraw(); break;
    case "fam-back": famDone("WhatsApp", fam, fam.opened); fam.opened = 0; fam.step = null; famDraw(); break;
    case "fam-skip": fam.step++; if (!targets("wa")[fam.step]) famDone("WhatsApp", fam, fam.opened); famDraw(); break;
    case "fam-wa": { const x = targets("wa")[fam.step]; waTo(x.to, famText("wa", x)); logAct(fam.type === "fee" ? "Fee reminder opened in WhatsApp" : "Circular opened in WhatsApp", null, `${fam.title ? fam.title + " · " : ""}${x.f.kids.map(s => s.name).join(", ")} · ${x.c.name || "Parent"}`, fam.type === "fee" ? "feesView" : "stuContact"); save();
      fam.opened++; fam.step++; if (!targets("wa")[fam.step]) famDone("WhatsApp", fam, fam.opened); famDraw(); break; }
    case "fam-file": shareFile(fam.file); break;
    case "fam-mail": famMail(); break;
    case "circ-new": circForm(); break;
    case "circ-open": circCard(id); break;
    case "circ-edit": circForm(id); break;
    case "circ-del": if (c && confirm(`Delete “${c.title}”? The Admin can bring it back in Settings → Data → Deleted records.`)) { dropRec(c); closeDialog(); done("Deleted"); } break;
    case "circ-print": printHtml(circHtml(c), circLook()); break;
    case "circ-pdf": toast("Making the PDF…"); circPdf(c).then(f => download(f.name, f)).catch(() => toast("The PDF could not be made. Choose Print and “Save as PDF” instead.")); break;
    case "circ-send": circSend(c, el); break;
  }
  return true;
}
document.addEventListener("input", e => {
  const el = e.target;
  if (el.dataset.fam && fam) { fam[el.dataset.fam] = el.value; famPrev(); }
  if (el.dataset.ptpl && can("settings")) { const P = db.settings.ptpl = db.settings.ptpl || {}, v = el.value; if (v.trim() && v !== P_TPL[el.dataset.ptpl]) P[el.dataset.ptpl] = v; else delete P[el.dataset.ptpl]; settingsChanged(); }
});
document.addEventListener("change", e => { if (e.target.id === "fam-both" && fam) { fam.both = e.target.checked; famDraw(); } });
