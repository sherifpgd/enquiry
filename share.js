"use strict";
/* =====================================================================
   SHARE: a report or a timetable as a PDF file, for WhatsApp, email or any app on the phone
   ===================================================================== */
// draws a finished document on A4 pages; tables are only cut between two rows
async function pagesPdf(html, wide, title){
  await loadPdfLibs();
  const W = wide ? 297 : 210, H = wide ? 210 : 297, M = 10, px = wide ? 1060 : 760, k = (W - 2 * M) / px, room = Math.floor((H - 2 * M - 5) / k);
  document.getElementById("pdf-share")?.remove(); const f = document.createElement("iframe"); f.id = "pdf-share"; f.setAttribute("aria-hidden", "true"); f.tabIndex = -1; f.style.cssText = `position:fixed;left:-12000px;top:0;width:${px}px;height:1200px;border:0`;
  try {
    await new Promise(ok => { f.addEventListener("load", ok, { once: true }); f.srcdoc = html; document.body.appendChild(f); });
    const d = f.contentDocument, st = d.createElement("style"); st.textContent = "body{max-width:none!important;margin:0!important;padding:0!important}.scrollx,.calwrap{overflow:visible!important}"; d.head.appendChild(st);
    await Promise.race([d.fonts ? d.fonts.ready : null, new Promise(r => setTimeout(r, 2500))]); await new Promise(r => setTimeout(r, 80));
    f.style.height = Math.ceil(d.documentElement.scrollHeight) + 40 + "px"; await new Promise(r => setTimeout(r, 60));      // no scroll bar, so the picture has the same widths
    const B = d.body, top = B.getBoundingClientRect().top, end = Math.ceil(B.scrollHeight), at = e => { const r = e.getBoundingClientRect(); return [r.top - top, r.bottom - top]; };
    // places where a page may end: below a table row, a card, a tile row or a heading's block
    const cuts = [...new Set([...d.querySelectorAll("tr, .card, .kpis, .cover, .meta, .sechead, section, .bars .row, p")].map(e => Math.ceil(at(e)[1])))].filter(y => y > 0 && y <= end).sort((a, b) => a - b), solid = [...d.querySelectorAll("tr, .kpi, .chart, h2, .sechead, .cover, .bars .row")].map(at);
    const ends = [...d.querySelectorAll("section.pg")].map(e => Math.ceil(at(e)[1]));      // each class or student starts a new page
    const good = cuts.filter(y => !solid.some(([a, b]) => a < y - 1 && b > y + 1)), pages = []; let y = 0;
    while (y < end - 2 && pages.length < 60) { const stop = ends.find(g => g > y + 2 && g <= y + room), c = stop || good.filter(g => g > y + 40 && g <= y + room).pop() || Math.min(end, y + room), to = !stop && end - y <= room ? end : c; pages.push([y, to]); y = to; }
    const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4", orientation: wide ? "landscape" : "portrait", compress: true });
    for (let i = 0; i < pages.length; i++) {
      const [a, b] = pages[i], c = await window.html2canvas(B, { scale: 2, backgroundColor: "#ffffff", logging: false, x: 0, y: a, width: px, height: b - a, windowWidth: px, windowHeight: end + 40 });
      if (i) pdf.addPage("a4", wide ? "landscape" : "portrait"); pdf.addImage(c.toDataURL("image/jpeg", .9), "JPEG", M, M, W - 2 * M, (b - a) * k); pdf.setFontSize(8); pdf.setTextColor(110); pdf.text(`${i + 1} / ${pages.length}`, W - M, H - 6, { align: "right" });
    }
    pdf.setProperties({ title }); return new File([pdf.output("blob")], `${title.replace(/[\\/:*?"<>|]+/g, "").trim().replace(/\s+/g, "-")}.pdf`, { type: "application/pdf" });
  } finally { f.remove(); }
}
let shareNow = null;      // { title, text, html, wide, to: [{ name, phone, email }], perm, file }
function openShare(o){
  shareNow = o; const canFile = isMobile() && !!navigator.canShare, T = (o.to || []).filter(x => x.phone || x.email);
  showDialog(`<div class="dlg-h"><b>Share: ${esc(o.title)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">
    ${T.length ? `<label class="flabel">Send to<select id="share-to"><option value="">Choose in WhatsApp or email</option>${T.map((x, i) => `<option value="${i}" ${T.length === 1 ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>` : ""}
    <label class="flabel" style="margin-top:12px">Message<textarea id="share-text" rows="7">${esc(o.text)}</textarea></label>
    <p class="hint" id="share-info" role="status">Making the PDF…</p>
    ${canFile ? "" : `<p class="hint">On a computer the PDF is downloaded, then WhatsApp or your email opens with the message. Attach the PDF there.</p>`}
    ${o.priv ? `<div class="warnbox">This report has personal data of families or staff. Share it only with people who may see it.</div>` : ""}</div>
    <div class="dlg-f"><button class="btn" data-act="share-file" disabled>Download PDF</button><button class="btn" data-act="share-mail" disabled>Email</button><button class="btn wa" data-act="share-wa" disabled>WhatsApp</button>${canFile ? `<button class="btn primary" data-act="share-any" disabled>Share…</button>` : ""}</div>`);
  shareNow.T = T;
  // the file is made first: a phone only lets a page share right after the button is pressed
  pagesPdf(o.html, o.wide, o.title).then(f => { if (shareNow !== o) return; o.file = f; const i = $("#share-info"); if (i) i.textContent = `PDF ready (${Math.max(1, Math.round(f.size / 1024))} KB).`; }, () => { const i = $("#share-info"); if (i) i.textContent = "The PDF could not be made (it needs the internet). You can still send the message without it."; })
    .finally(() => { if (shareNow === o) document.querySelectorAll('#dlg [data-act^="share-"]').forEach(b => { b.disabled = b.dataset.act !== "share-wa" && b.dataset.act !== "share-mail" && !o.file; }); });
}
async function shareAction(act){
  const o = shareNow; if (!o) return; const text = $("#share-text").value, p = o.T[$("#share-to") ? $("#share-to").value : -1] || null, said = how => { logAct("Shared", null, `${o.title}: ${how}${p ? `, ${p.name}` : ""}`, o.perm); save(); }, get = () => { if (o.file) download(o.file.name, o.file); };
  if (act === "share-file") { get(); toast("PDF downloaded"); said("PDF downloaded"); return; }
  if (act === "share-any") { if (!navigator.canShare({ files: [o.file] })) { get(); toast("This phone can't share files from the browser. The PDF was downloaded."); return; } try { await navigator.share({ files: [o.file], title: o.title, text }); said("shared from the phone"); } catch (e) { if (e.name !== "AbortError") { get(); toast("Sharing did not work. The PDF was downloaded."); } } return; }
  if (act === "share-wa") { if (p && !p.phone) { toast(`${p.name} has no phone number`); return; } get(); waTo(p ? p.phone : "", text); said("WhatsApp opened"); if (o.file) toast("PDF downloaded. Attach it in the chat that opened."); return; }
  if (p && !p.email) { toast(`${p.name} has no email address`); return; }
  get(); location.href = `mailto:${p ? encodeURIComponent(p.email).replace("%40", "@") : ""}?subject=${encodeURIComponent(o.title)}&body=${encodeURIComponent(text)}`; said("email opened"); if (o.file) toast("PDF downloaded. Attach it to the email.");
}
const staffTo = () => (can("teachers") ? recsOf("staff").filter(s => s.status !== STU_LEFT) : []).sort(byName).map(s => ({ name: s.name, phone: s.phone, email: s.email }));
function shareReport(){
  const k = ui.repTab, c = repCtx(), label = (repTabs().find(t => t[0] === k) || [])[1], html = buildPdfDoc(false), stu = isDayRep(k) && drOn(k, "dr_s") && recById(ui.dr_s), one = isDayRep(k) && drOn(k, "dr_p") && recById(ui.dr_p);
  render();       // keeps the links on the page working
  const tiles = [...document.querySelectorAll("#repbody .kpi")].slice(0, 8).map(t => `${t.querySelector(".l").textContent.trim()}: ${t.querySelector(".v").textContent.trim()}`);
  openShare({ title: `${label}${stu || one ? `, ${(stu || one).name}` : ""}`, wide: /size:A4 landscape/.test(html), html, perm: "rep_" + k, priv: !one && !stu, text: `${db.settings.schoolName}\n${label}\n${repLabel(c)}\n\n${tiles.join("\n")}`,
    to: stu ? (can("stuContact") ? contactsOf(stu).map(x => ({ name: [x.name, x.rel].filter(Boolean).join(", ") || "Parent", phone: x.wa || x.phone, email: x.email })) : []) : one && can("teachers") ? [{ name: one.name, phone: one.phone, email: one.email }] : staffTo() });
}
