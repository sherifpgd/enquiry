"use strict";
/* =====================================================================
   VOUCHERS: receipts and payment vouchers to print, download as PDF or send.
   The layout is in db.settings.voucher (Settings → Receipts & vouchers). The logo, signature and stamp
   are records of the kind "asset", so they are only downloaded once and only by people who may see money.
   ===================================================================== */
const V_LAYOUTS = [["classic", "Classic"], ["modern", "Colour header"], ["compact", "Compact"]];
const V_PAPERS = { A5: ["A5", 148, 210], A5L: ["A5 sideways", 210, 148], A4: ["A4", 210, 297], roll: ["80 mm receipt roll", 80, 0] };
const V_SHOW = [["logo", "Logo"], ["admissionNo", "Admission number"], ["cls", "Class"], ["parent", "Parent's name"], ["method", "How it was paid"], ["ref", "Reference or cheque no."], ["account", "Account (cash, bank)"], ["words", "Amount in words"], ["balance", "Balance still to pay"], ["by", "Name of the person who recorded it"], ["paySign", "Line for the parent or payee to sign"], ["authSign", "School's signature"], ["stamp", "School stamp"]];
const V_TITLES = [["fee", "Fee receipt"], ["refund", "Refund voucher"], ["expense", "Payment voucher"], ["income", "Receipt voucher"], ["transfer", "Transfer voucher"]];
const V_DEF = { layout: "classic", paper: "A5", copies: "1", color: "#0a6e78", address: "", contact: "", taxNo: "", footer: "", numMode: "both", prefix: {}, start: {}, authLabel: "Authorised signature",
  titles: Object.fromEntries(V_TITLES), show: Object.fromEntries(V_SHOW.map(x => [x[0], x[0] !== "account"])) };
function vSet(){
  const v = db.settings.voucher || {}, o = Object.assign({}, V_DEF, v);
  o.titles = Object.assign({}, V_DEF.titles, v.titles); o.show = Object.assign({}, V_DEF.show, v.show); o.prefix = Object.assign({}, v.prefix); o.start = Object.assign({}, v.start); o.numMode = vMode_(v);
  if (!V_LAYOUTS.some(x => x[0] === o.layout)) o.layout = V_DEF.layout; if (!own(V_PAPERS, o.paper)) o.paper = V_DEF.paper;
  if (!/^#[0-9a-f]{6}$/i.test(o.color)) o.color = V_DEF.color;
  return o;
}
const safeImg = d => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(d || "") ? d : "";
const vImg = name => safeImg((recById("img-" + name) || {}).data);

/* ---------- amount in words ---------- */
function inWords(c){
  const A = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), T = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const small = n => n < 20 ? A[n] : n < 100 ? T[Math.floor(n / 10)] + (n % 10 ? "-" + A[n % 10] : "") : `${A[Math.floor(n / 100)]} hundred${n % 100 ? " and " + small(n % 100) : ""}`;
  const big = db.settings.currency === "INR" ? [[1e7, "crore"], [1e5, "lakh"], [1e3, "thousand"]] : [[1e9, "billion"], [1e6, "million"], [1e3, "thousand"]];
  const all = n => { let out = []; for (const [v, w] of big) if (n >= v) { out.push(all(Math.floor(n / v)) + " " + w); n %= v; } if (n || !out.length) out.push(small(n)); return out.join(" "); };
  const whole = Math.floor(c / 100), part = c % 100, s = `${db.settings.currency} ${all(whole)}${part ? ` and ${pad(part)}/100` : ""} only`;
  return s;
}

/* ---------- the document ---------- */
const V_KIND = t => ["transfer", "in", "out"].includes(t.type) ? "transfer" : t.type;
// everything one voucher shows, from a saved payment
function voucherData(t){
  const s = (t.studentId && recById(t.studentId)) || {}, kind = V_KIND(t), of = t.refundOf && recById(t.refundOf), stu = kind === "fee" || kind === "refund";
  const from = t.type === "in" ? "Owner / outside the school" : t.accountName || accName(t.accountId), to = t.type === "in" ? t.accountName || accName(t.accountId) : t.type === "out" ? "Owner / outside the school" : t.toName || accName(t.toAccountId);
  return { kind, no: t.receiptNo || "", date: t.date, amount: cents(t.amount), voided: t.voided ? t.voidReason || " " : "", by: t.by, payer: t.payer, sign: safeImg(t.sign),
    who: t.who, student: stu ? t.who : "", cls: stu ? [s.cls, s.section].filter(Boolean).join(" ") : "", admissionNo: stu ? s.admissionNo : "", parent: stu ? s.parent : "", category: t.category, other: !!t.other, month: t.forMonth ? monthName(t.forMonth) : "",
    from: kind === "transfer" ? from : "", to: kind === "transfer" ? to : "", method: t.method, ref: t.ref, account: kind === "transfer" ? "" : t.accountName || accName(t.accountId), refundOf: of ? `${of.receiptNo || ""} of ${fmtDate(of.date)}` : "", reason: t.reason,
    desc: t.desc, items: (t.items || []).filter(i => i.name || i.amount), balance: stu && recById(t.studentId) && !t.voided ? feeOf(t.studentId).balance : null };
}
function docHead(o){
  const S = db.settings, logo = o.show.logo !== false && vImg("logo");
  return `<div class="head">${logo ? `<img class="logo" src="${logo}" alt="">` : ""}<div class="sch"><h1>${esc(S.schoolName)}</h1>${[o.address, o.contact].filter(Boolean).map(x => `<div>${esc(x)}</div>`).join("")}${o.taxNo ? `<div>TRN ${esc(o.taxNo)}</div>` : ""}</div></div>`;
}
function voucherPage(d, o, copyLabel){
  const on = k => o.show[k] !== false, row = (a, b) => b ? `<tr><th>${a}</th><td>${b}</td></tr>` : "", roll = o.paper === "roll", out = d.kind === "expense" || d.kind === "refund";
  const sign = on("authSign") && vImg("sign"), stamp = on("stamp") && vImg("stamp");
  const withAmounts = d.items.some(i => i.amount), what = { fee: "School fees", refund: d.other ? "Books, uniform or other items returned" : "School fees returned", expense: d.category, income: d.category, transfer: "Money moved between accounts" }[d.kind];
  const lines = d.items.length ? d.items : [{ name: what || "Payment", amount: d.amount / 100 }];
  return `<div class="page ${o.layout} ${roll ? "roll" : ""}">
    ${docHead(o)}
    <div class="title"><h2>${esc(o.titles[d.kind] || V_DEF.titles[d.kind])}</h2><div class="no">${d.no ? `<b>${esc(d.no)}</b>` : ""}<span>${fmtDate(d.date)}</span>${copyLabel ? `<i>${copyLabel}</i>` : ""}</div></div>
    ${d.voided ? `<div class="void">CANCELLED${d.voided.trim() ? ": " + esc(d.voided) : ""}</div>` : ""}
    <table class="info">${row("Student", esc(d.student))}${on("cls") ? row("Class", esc(d.cls)) : ""}${on("admissionNo") ? row("Admission no.", esc(d.admissionNo)) : ""}${on("parent") ? row("Parent", esc(d.parent)) : ""}${d.payer && d.payer !== d.parent ? row(d.kind === "refund" ? "Given to" : "Received from", esc(d.payer)) : ""}
      ${d.kind === "expense" ? row("Paid to", esc(d.who)) + row("For", esc([d.category, d.month].filter(Boolean).join(", "))) : ""}${d.kind === "income" ? row("Received from", esc(d.who)) : ""}${row("From", esc(d.from))}${row("To", esc(d.to))}
      ${row("Refund of", esc(d.refundOf))}${row("Reason", esc(d.reason))}${on("method") ? row("Payment method", esc(d.method)) : ""}${on("ref") ? row(d.kind === "expense" ? "Bill / reference" : "Reference", esc(d.ref)) : ""}${on("account") ? row("Account", esc(d.account)) : ""}</table>
    <table class="items"><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody>${lines.map(i => `<tr><td>${esc(i.name)}</td><td>${i.amount ? showC(cents(i.amount)) : ""}</td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total${withAmounts || d.items.length !== 1 ? "" : ""}</td><td>${showC(d.amount)}</td></tr></tfoot></table>
    ${on("words") ? `<p class="words">${esc(inWords(d.amount))}</p>` : ""}${d.desc ? `<p class="desc">${esc(d.desc).replace(/\n/g, "<br>")}</p>` : ""}
    ${on("balance") && d.balance != null ? `<p class="bal">${d.balance < 0 ? "School fees paid in advance" : "School fees still to pay"} on ${fmtDate(todayISO())}: <b>${showC(Math.abs(d.balance))}</b></p>` : ""}
    <div class="signs">${on("paySign") && d.kind !== "transfer" ? `<div><div class="sg">${d.sign ? `<img src="${d.sign}" alt="">` : ""}</div><span>${out ? "Received by" : "Paid by"}${d.kind === "expense" ? ` ${esc(d.who)}` : ""}</span></div>` : ""}
      <div><div class="sg">${sign ? `<img src="${sign}" alt="">` : ""}${stamp ? `<img class="stamp" src="${stamp}" alt="">` : ""}</div><span>${esc(o.authLabel || V_DEF.authLabel)}</span></div></div>
    ${on("by") && d.by ? `<p class="by">Recorded by ${esc(d.by)}</p>` : ""}${o.footer ? `<p class="foot">${esc(o.footer).replace(/\n/g, "<br>")}</p>` : ""}</div>`;
}
function voucherHtml(d, o){
  const two = o.copies === "2", stack = two && o.paper === "A4";
  const labels = two ? ["School copy", d.kind === "fee" || d.kind === "refund" ? "Parent copy" : "Other copy"] : [""];
  return docHtml([o.titles[d.kind], d.no, d.who].filter(Boolean).join(" "), stack ? `<div class="sheet">${labels.map(l => `<div class="half">${voucherPage(d, o, l)}</div>`).join("")}</div>` : labels.map(l => `<div class="sheet">${voucherPage(d, o, l)}</div>`).join(""), o);
}
function docHtml(title, body, o){
  const [, w, h] = V_PAPERS[o.paper];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page{size:${h ? `${w}mm ${h}mm` : `${w}mm auto`};margin:0}*{box-sizing:border-box}
    html,body{margin:0;background:#fff;color:#17323a;font:${o.layout === "compact" ? 12 : 13.5}px/1.45 "Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .sheet{width:${w}mm;${h ? `min-height:${h - 1}mm;` : ""}break-after:page;position:relative}.sheet:last-child{break-after:auto}
    .page{padding:${o.layout === "compact" ? "8mm 9mm" : "11mm 12mm"};position:relative}.half{height:148mm;overflow:hidden}.half+.half{border-top:1px dashed #8aa0a6}
    .half .page{font-size:12px;padding:7mm 12mm}.half .sg{height:44px}
    h1{font-size:1.5em;line-height:1.2;margin:0}h2{font-size:1.15em;margin:0}p{margin:8px 0 0}
    .head{display:flex;align-items:center;gap:12px}.head .logo{max-height:58px;max-width:130px}.sch div{color:#51686f;font-size:.88em}
    .title{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin:12px 0 8px;padding:8px 0;border-top:2px solid ${o.color};border-bottom:1px solid #d3dfe2}.title h2{color:${o.color}}
    .no{text-align:right}.no span,.no i{margin-left:10px;color:#51686f}.no i{font-size:.85em}
    table{width:100%;border-collapse:collapse}.info th{text-align:left;font-weight:400;color:#51686f;width:34%;vertical-align:top;padding-right:10px!important}.info th,.info td{padding:3px 0}
    .items{margin-top:10px}.items th{text-align:left;font-weight:600;border-bottom:1px solid #9db3b9;padding:5px 0}.items td{padding:6px 0;border-bottom:1px solid #e3ebed;vertical-align:top}.items :is(th,td):last-child{text-align:right;white-space:nowrap;padding-left:12px}
    .items tfoot td{font-weight:700;font-size:1.2em;border-bottom:0}.words{font-style:italic}.bal{color:#17323a}.void{color:#b3261e;border:2px solid #b3261e;border-radius:6px;font-weight:700;padding:6px 10px;margin:8px 0}
    .signs{display:flex;justify-content:space-between;gap:24px;margin-top:18px}.signs>div{flex:0 1 46%;margin-left:auto}.signs>div:first-child:not(:only-child){margin-left:0}.sg{height:56px;position:relative;display:flex;align-items:flex-end}.sg img{max-height:56px;max-width:100%}.sg .stamp{position:absolute;right:0;bottom:-8px;max-height:74px;opacity:.85}
    .signs span{display:block;border-top:1px solid #17323a;padding-top:4px;font-size:.88em;position:relative}.by,.foot{font-size:.85em;color:#51686f}.foot{border-top:1px solid #d3dfe2;padding-top:8px}
    .modern .head{background:${o.color};color:#fff;margin:-11mm -12mm 0;padding:8mm 12mm}.half .modern .head{margin:-7mm -12mm 0;padding:5mm 12mm}.modern .sch div{color:#fff}.modern .logo{background:#fff;border-radius:8px;padding:4px}.modern .title{border-top:0}.modern .items tfoot td{background:#eef4f5;padding:8px 10px}.modern .items thead th{color:${o.color}}
    .compact .title{margin:6px 0 4px;padding:4px 0}.compact .info th,.compact .info td{padding:1px 0}.compact .items td{padding:3px 0}.compact .signs{margin-top:8px}.compact .sg{height:42px}.compact .sg img{max-height:42px}.compact .sg .stamp{max-height:56px}
    .page.roll{padding:4mm;font-size:12px}.roll .head{flex-direction:column;text-align:center;gap:4px}.roll.modern .head{margin:-4mm -4mm 0;padding:4mm}.roll .title{display:block}.roll .no{text-align:left}.roll .no span:first-child{margin-left:0}.roll .signs{display:block}.roll .signs>div{margin:8px 0 0}
  </style></head><body>${body}</body></html>`;
}

/* ---------- showing, printing, PDF ---------- */
const MM = 96 / 25.4;
// a voucher slightly too long for its paper is made smaller, so nothing is cut off or pushed to a second page
function fitPaper(doc, o){
  const h = V_PAPERS[o.paper][2]; if (!h) return;
  doc.querySelectorAll(doc.querySelector(".half") ? ".half" : ".sheet").forEach(box => {
    const half = box.classList.contains("half"), room = (half ? 147.5 : h - 1) * MM, p = box.querySelector(".page"), k = room / p.scrollHeight;
    if (k >= 1 || (!half && k < .7)) return;                // a very long one-copy voucher simply continues on the next page
    let z = k; for (let i = 0; i < 5; i++) { p.style.width = 100 / z + "%"; const n = room / p.scrollHeight; if (Math.abs(n - z) < .004) break; z = Math.min(1, n); }
    z = Math.min(z, room / p.scrollHeight); p.style.transformOrigin = "0 0"; p.style.transform = `scale(${z})`; box.style.height = room + "px"; box.style.minHeight = "0"; box.style.overflow = "hidden";
  });
}
// a preview scaled to the width of its box; the frame may not run scripts
function fitPreview(box, html, o){
  const w = V_PAPERS[o.paper][1] * MM, f = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-same-origin"); f.title = "Preview of the voucher"; f.setAttribute("scrolling", "no"); f.style.width = w + "px"; f.style.height = "400px"; box.replaceChildren(f);
  f.addEventListener("load", () => { fitPaper(f.contentDocument, o); const h = f.contentDocument.documentElement.scrollHeight, k = Math.min(1, (box.clientWidth - 24) / w); f.style.height = h + "px"; f.style.transform = `scale(${k})`; box.style.height = h * k + 26 + "px"; });
  f.srcdoc = html;
}
function hiddenFrame(html, id, o){
  document.getElementById(id)?.remove();
  const f = document.createElement("iframe"); f.id = id; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.style.cssText = "position:fixed;left:-12000px;top:0;width:900px;height:1300px;border:0";
  return new Promise(ok => { f.addEventListener("load", () => setTimeout(() => { fitPaper(f.contentDocument, o); ok(f); }, 60), { once: true }); f.srcdoc = html; document.body.appendChild(f); });
}
const printVoucher = (d, o) => printHtml(voucherHtml(d, o), o);
async function printHtml(html, o){
  if (isMobile()) { const w = window.open("", "_blank"); if (!w) { toast("Allow pop-ups to print"); return false; } w.document.write(html); w.document.close(); setTimeout(() => { fitPaper(w.document, o); w.print(); }, 400); return true; }
  const f = await hiddenFrame(html, "pdf-frame", o), old = document.title; document.title = f.contentDocument.title;
  f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => { document.title = old; }, 1000); return true;
}
const PDF_LIBS = ["https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js", "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"];
let pdfLibs = null;
function loadPdfLibs(){
  if (!pdfLibs) pdfLibs = Promise.all(PDF_LIBS.map(src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("no connection")); document.head.appendChild(s); }))).catch(e => { pdfLibs = null; throw e; });
  return pdfLibs;
}
const voucherPdf = (d, o) => htmlPdf(voucherHtml(d, o), o, [o.titles[d.kind], d.no, d.who].filter(Boolean).join(" "));
async function htmlPdf(html, o, title){
  await loadPdfLibs();
  const f = await hiddenFrame(html, "pdf-shot", o), [, w, h] = V_PAPERS[o.paper]; let pdf = null;
  try {
    for (const el of f.contentDocument.querySelectorAll(".sheet")) {
      const c = await window.html2canvas(el, { scale: 2.5, backgroundColor: "#ffffff", logging: false }), hh = c.height / c.width * w, ph = Math.max(h || 0, hh), dir = w > ph ? "landscape" : "portrait";
      if (!pdf) pdf = new window.jspdf.jsPDF({ unit: "mm", format: [w, ph], orientation: dir, compress: true }); else pdf.addPage([w, ph], dir);
      pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, w, hh);
    }
  } finally { f.remove(); }
  pdf.setProperties({ title });
  return new File([pdf.output("blob")], `${title.replace(/[\\/:*?"<>|]+/g, "").trim().replace(/\s+/g, "-")}.pdf`, { type: "application/pdf" });
}
/* ----- the voucher window: choose the look, then print, download or send ----- */
let vNow = null;     // { id, o }
function openVoucher(id){
  const t = recById(id); if (!t) return;
  vNow = { id, o: Object.assign(vSet(), ui.vPick || {}) };
  const s = t.studentId && recById(t.studentId), phone = s ? waOf(s) : t.staffId ? (recById(t.staffId) || {}).phone : "";
  const pk = (k, l, ch) => `<label>${l}<select data-vpick="${k}">${ch.map(([v, x]) => `<option value="${v}" ${vNow.o[k] === v ? "selected" : ""}>${x}</option>`).join("")}</select></label>`;
  showDialog(`<div class="dlg-h"><b>${esc(vNow.o.titles[V_KIND(t)])} ${esc(t.receiptNo || "")}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div>
    <div class="dlg-b"><div class="form" style="grid-template-columns:repeat(3,1fr);margin-bottom:12px">${pk("layout", "Layout", V_LAYOUTS)}${pk("paper", "Paper", Object.entries(V_PAPERS).map(([k, x]) => [k, x[0]]))}${pk("copies", "Copies", [["1", "One"], ["2", "Two"]])}</div><div class="vprev" id="vprev"></div></div>
    <div class="dlg-f"><button class="btn" data-act="txn-open" data-id="${id}">Back</button>${phone && !t.voided ? `<button class="btn wa" data-act="v-send" data-id="${id}">Send on WhatsApp</button>` : ""}${!t.voided && syncOn() && can("parentMsg") && voucherMails(t).length ? `<button class="btn" data-act="v-mail" data-id="${id}">Send by email</button>` : ""}<button class="btn" data-act="v-pdf" data-id="${id}">Download PDF</button><button class="btn primary" data-act="v-print" data-id="${id}">Print</button></div>`);
  $("#dlg").classList.add("wide"); fitPreview($("#vprev"), voucherHtml(voucherData(t), vNow.o), vNow.o);
  loadPdfLibs().catch(() => {});           // ready before the button is pressed, so a phone still allows sharing
}
async function voucherAct(act, id, el){
  const t = recById(id), d = voucherData(t), o = vNow.o;
  if (act === "v-print") { if (await printVoucher(d, o)) logAct("Voucher printed", null, `${d.no} ${d.who || ""}`.trim(), txnPerm_(t)); save(); return; }
  const label = el.textContent; el.disabled = true; el.textContent = "Making the PDF…";
  try {
    const file = await voucherPdf(d, o), s = t.studentId && recById(t.studentId), st = t.staffId && recById(t.staffId);
    const msg = pFill(pTpl("voucherWa"), voucherVars(t, d, o));
    if (act === "v-pdf") { download(file.name, file); toast("PDF downloaded"); }
    else if (isMobile() && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: file.name, text: msg });
    else { download(file.name, file); waTo(s ? waOf(s) : st.phone, msg); toast("PDF downloaded. Attach it in the WhatsApp chat that opened."); }
    logAct(act === "v-pdf" ? "Voucher PDF downloaded" : "Voucher sent", null, `${d.no} ${d.who || ""}`.trim(), txnPerm_(t)); save();
  } catch (e) { if (e.name !== "AbortError") toast(e.message === "no connection" ? "Making a PDF needs the internet. You can still choose Print and “Save as PDF”." : "The PDF could not be made. Choose Print and “Save as PDF” instead."); }
  finally { el.disabled = false; el.textContent = label; }
}

/* ---------- signing with a finger or mouse ---------- */
function signPad(canvas){
  const g = canvas.getContext("2d"); let down = false, used = false, box = null;
  const size = () => { const r = canvas.getBoundingClientRect(), k = window.devicePixelRatio || 1; canvas.width = r.width * k; canvas.height = r.height * k; g.scale(k, k); g.lineWidth = 2.4; g.lineCap = g.lineJoin = "round"; g.strokeStyle = "#12306b"; };
  const at = e => { const r = canvas.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top]; box = box ? [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])] : [p[0], p[1], p[0], p[1]]; return p; };
  canvas.addEventListener("pointerdown", e => { if (!canvas.width || !used) size(); e.preventDefault(); dlgDirty = true; try { canvas.setPointerCapture(e.pointerId); } catch (x) {} down = used = true; const p = at(e); g.beginPath(); g.moveTo(...p); g.lineTo(p[0] + .1, p[1]); g.stroke(); });
  canvas.addEventListener("pointermove", e => { if (!down) return; g.lineTo(...at(e)); g.stroke(); });
  ["pointerup", "pointercancel"].forEach(x => canvas.addEventListener(x, () => { down = false; }));
  return { clear(){ used = false; box = null; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); },
    get(){ if (!used || !box) return ""; const k = window.devicePixelRatio || 1, m = 6, x = Math.max(0, box[0] - m) * k, y = Math.max(0, box[1] - m) * k, w = Math.min(canvas.width - x, (box[2] - box[0] + 2 * m) * k), h = Math.min(canvas.height - y, (box[3] - box[1] + 2 * m) * k); return w < 12 || h < 6 ? "" : shrink(canvas, 320, 120, 14000, [x, y, w, h]); } };
}
// a small PNG no longer than max characters (a sheet cell holds 45,000)
function shrink(src, w, h, max, cut, clear){
  const [sx, sy, sw, sh] = cut || [0, 0, src.width, src.height]; let k = Math.min(1, w / sw, h / sh), out = "";
  for (let i = 0; i < 9; i++, k *= .8) {
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k)); const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, sx, sy, sw, sh, 0, 0, c.width, c.height);
    if (clear) { const im = g.getImageData(0, 0, c.width, c.height), p = im.data; for (let j = 0; j < p.length; j += 4) { const l = Math.min(p[j], p[j + 1], p[j + 2]); if (l > 205) p[j + 3] = 0; else if (l > 150) p[j + 3] = Math.min(p[j + 3], (205 - l) * 4.6); } g.putImageData(im, 0, 0); }
    out = c.toDataURL("image/png"); if (out.length <= max) return out;
  }
  return "";
}

/* ---------- Settings → Receipts & vouchers ---------- */
const V_PICS = [["logo", "School logo"], ["sign", "Authorised signature"], ["stamp", "School stamp"]];
function voucherSettings(){
  const o = vSet(), t = (k, l, ph = "", full) => `<label class="${full ? "full" : ""}">${l}<input type="text" data-vset="${k}" value="${esc(o[k])}" placeholder="${esc(ph)}"></label>`;
  const p = (k, l, ch) => `<label>${l}<select data-vset="${k}">${ch.map(([v, x]) => `<option value="${v}" ${o[k] === v ? "selected" : ""}>${x}</option>`).join("")}</select></label>`;
  return `<div class="card"><h2>Receipts & vouchers</h2><div class="vwrap"><div>
    <h3>Layout</h3><div class="form">${p("layout", "Layout", V_LAYOUTS)}${p("paper", "Paper", Object.entries(V_PAPERS).map(([k, x]) => [k, x[0]]))}${p("copies", "Copies", [["1", "One"], ["2", "Two (school and parent)"]])}<label>Colour<input type="color" data-vset="color" value="${o.color}"></label></div>
    <h3>Voucher numbers</h3><div class="form one">${p("numMode", "How numbers are given", [["both", "Automatic, or typed when needed"], ["auto", "Always automatic"], ["hand", "Always typed by hand"]])}<div class="hint">Two vouchers never get the same number, also not when one was cancelled. Which roles may type a number is set under Users & access roles.</div></div>
    <div class="vnums">${V_TITLES.map(([k, l]) => `<div class="vnum"><b>${l}</b><label>Starts with<input type="text" maxlength="15" data-vprefix="${k}" value="${esc(o.prefix[k] || "")}" placeholder="${VNO_[k]}-"></label><label>Continue from<input type="number" min="1" max="9999999" data-vstart="${k}" value="${esc(o.start[k] || "")}" placeholder="1"></label><span class="hint">Next: <b data-vnext="${k}">${esc(nextVoucher(k))}</b></span></div>`).join("")}</div>
    <h3>School details</h3><div class="form">${t("address", "Address", "Street, area, city", 1)}${t("contact", "Phone and email", "04 000 0000 · office@school.com")}${t("taxNo", "TRN (leave empty if none)")}<label class="full">Text at the bottom<textarea data-vset="footer" rows="2" style="min-height:0" placeholder="e.g. Fees once paid are refunded as per school policy.">${esc(o.footer)}</textarea></label></div>
    <h3>Logo, signature and stamp</h3><p class="hint">Sign on the screen, or upload a photo of the signature on white paper. Which roles may print them is set under Users & access roles.</p>
    <div class="vimgs">${V_PICS.map(([k, l]) => { const im = vImg(k); return `<div class="vimg"><b>${l}</b><div class="pic">${im ? `<img src="${im}" alt="${l}">` : "None yet"}</div><div class="acts"><label class="btn sm">Upload<input type="file" accept="image/*" data-vimg="${k}" hidden></label>${k === "sign" ? `<button class="btn sm" data-act="v-sign">Sign here</button>` : ""}${im ? `<button class="btn sm" data-act="v-imgdel" data-k="${k}">Remove</button>` : ""}</div></div>`; }).join("")}</div>
    <h3>What to print</h3><div class="permgrid">${V_SHOW.map(([k, l]) => `<label class="rowck" style="display:flex;gap:8px"><input type="checkbox" data-vshow="${k}" ${o.show[k] !== false ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
    <h3>Headings</h3><div class="form">${V_TITLES.map(([k, l]) => `<label>${l}<input type="text" data-vtitle="${k}" value="${esc(o.titles[k])}"></label>`).join("")}${t("authLabel", "Under the signature")}</div>
    </div><div style="position:sticky;top:14px"><label class="flabel">Example<select data-ui="vSample">${V_TITLES.map(([k, l]) => `<option value="${k}" ${(ui.vSample || "fee") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label><div class="vprev" id="vsample" style="margin-top:8px"></div></div></div></div>`;
}
function sampleData(kind){
  const b = { kind, no: { fee: "R-00125", refund: "RF-00004", expense: "PV-00061", income: "RV-00009", transfer: "CV-00017" }[kind], date: todayISO(), voided: "", by: "Office", sign: "", items: [], method: "Cash", ref: "", account: "Petty cash", balance: null, desc: "" };
  const stu = { who: "Example Student", student: "Example Student", cls: "G2 A", admissionNo: "1042", parent: "Example Parent" };
  return Object.assign(b, { fee: Object.assign({ amount: 450000, items: [{ name: "Tuition – term 1", amount: 4000 }, { name: "Books", amount: 500 }], desc: "Term 2 is due in January.", balance: 400000 }, stu), refund: Object.assign({ amount: 50000, refundOf: `R-00125 of ${fmtDate(todayISO())}`, reason: "Paid twice", balance: 0 }, stu),
    expense: { amount: 62050, who: "Example Supplier", category: "Electricity & water", ref: "INV-22" }, income: { amount: 15000, who: "Example Person", category: "Events" }, transfer: { amount: 200000, from: "Petty cash", to: "Bank account", method: "" } }[kind]);
}
function drawVoucherSample(){ const b = $("#vsample"); if (!b) return; const o = vSet(); fitPreview(b, voucherHtml(sampleData(own(V_DEF.titles, ui.vSample) ? ui.vSample : "fee"), o), o); }
function vChange(fn){ if (!can("settings")) return; const v = JSON.parse(JSON.stringify(db.settings.voucher || {})); fn(v); db.settings.voucher = v; settingsChanged(); clearTimeout(vChange.t); vChange.t = setTimeout(drawVoucherSample, 200); document.querySelectorAll("[data-vnext]").forEach(b => { b.textContent = nextVoucher(b.dataset.vnext); }); }
function saveImg(k, data){ if (!can("settings")) return; saveRec({ id: "img-" + k, kind: "asset", name: k, data, updatedAt: (recById("img-" + k) || {}).updatedAt }); done(data ? "Saved" : "Removed"); }
async function uploadImg(k, file){
  if (!file) return; const im = new Image(), url = URL.createObjectURL(file);
  try { im.src = url; await im.decode(); const c = document.createElement("canvas"), z = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight)); c.width = im.naturalWidth * z; c.height = im.naturalHeight * z; c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    const d = shrink(c, 420, 220, 40000, null, k !== "logo"); if (!d) throw new Error("size"); saveImg(k, d); }
  catch (e) { toast("This picture could not be read. Use a JPG or PNG."); } finally { URL.revokeObjectURL(url); }
}
document.addEventListener("input", e => { const d = e.target.dataset || {}; if (d.vset) vChange(v => { v[d.vset] = e.target.value; }); if (d.vprefix) vChange(v => { v.prefix = Object.assign({}, v.prefix, { [d.vprefix]: e.target.value.trim() }); }); if (d.vstart) vChange(v => { v.start = Object.assign({}, v.start, { [d.vstart]: Math.max(0, Math.floor(+e.target.value) || 0) }); }); if (d.vtitle) vChange(v => { v.titles = Object.assign({}, v.titles, { [d.vtitle]: e.target.value }); }); });
document.addEventListener("change", e => {
  const el = e.target, d = el.dataset || {};
  if (d.vshow) vChange(v => { v.show = Object.assign({}, v.show, { [d.vshow]: el.checked }); });
  if (d.vimg) uploadImg(d.vimg, el.files[0]);
  if (d.vpick && vNow) { vNow.o[d.vpick] = el.value; ui.vPick = Object.assign({}, ui.vPick, { [d.vpick]: el.value }); saveUI(); fitPreview($("#vprev"), voucherHtml(voucherData(recById(vNow.id)), vNow.o), vNow.o); }
});
function voucherAction(act, el){
  switch (act) {
    case "v-open": openVoucher(el.dataset.id); return true;
    case "v-print": case "v-pdf": case "v-send": voucherAct(act, el.dataset.id, el); return true;
    case "v-imgdel": if (confirm("Remove this picture from new prints?")) saveImg(el.dataset.k, ""); return true;
    case "v-sign": { formDialog("Authorised signature", `<div class="full"><canvas class="sigpad" id="sig" aria-label="Sign here"></canvas><button type="button" class="btn sm" data-act="sig-clear" style="margin-top:6px">Clear</button></div>`, "Save signature", () => { const d = signNow.get(); if (!d) return "Please sign in the box first."; closeDialog(); saveImg("sign", d); }); signNow = signPad($("#sig")); return true; }
    case "sig-clear": signNow?.clear(); return true;
  }
  return false;
}
let signNow = null;
