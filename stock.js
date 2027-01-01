"use strict";
/* =====================================================================
   STOCK of uniforms, books and other things, and ORDERS from suppliers
     stock  one item in one size = { name, group, size, open: pieces counted at the start, given0: already given out before that count was entered, low: warn at, price, closed }
     smove  one entry = { itemId, itemName, type: in | out | lost | count, qty, date, who, note }   (count = the difference to what the list said, can be negative)
     order  { supplier, phone, no, date, expected, lines: [{ id, itemId, name, size, qty, price }], got: [{ id, date, q: { line id: pieces }, note, by }], cancelled, cancelWhy, state }
   What was received of an order is added to the stock from the order itself, so it is never typed twice.
   ===================================================================== */
const STOCK_NEEDS = { "sk-new": "stockEdit", "sk-edit": "stockEdit", "sk-del": "stockEdit", "sk-move": "stockEdit", "sk-medit": "stockEdit", "sk-mdel": "stockEdit", "sk-row": "stockEdit", "so-new": "stockEdit", "so-edit": "stockEdit", "so-del": "stockEdit", "so-get": "stockEdit", "so-gdel": "stockEdit", "so-stop": "stockEdit", "so-back": "stockEdit", "so-row": "stockEdit" };
const STOCK_GROUPS = ["Uniform", "Books", "Stationery", "Other"];
const sizeNo = s => { const n = parseFloat(s); return isNaN(n) ? 1e9 : n; };
const stockItems = all => recsOf("stock").filter(s => all || !s.closed).sort((a, b) => (STOCK_GROUPS.indexOf(a.group) + 1 || 9) - (STOCK_GROUPS.indexOf(b.group) + 1 || 9) || byName(a, b) || sizeNo(a.size) - sizeNo(b.size) || String(a.size || "").localeCompare(String(b.size || "")));
const orders = () => recsOf("order").sort((a, b) => b.date.localeCompare(a.date) || (b.at || "").localeCompare(a.at || ""));
const gotOf = (o, line) => (o.got || []).reduce((n, r) => n + (+r.q[line] || 0), 0);
const orderQty = o => o.lines.reduce((n, l) => n + +l.qty, 0), orderGot = o => o.lines.reduce((n, l) => n + gotOf(o, l.id), 0);
const orderSum = o => o.lines.reduce((n, l) => n + cents(l.price) * +l.qty, 0);
const orderPaid = o => sumC(txns().filter(t => t.orderId === o.id && t.type === "expense"), t => t.amount);
const OST = { ordered: "Ordered", part: "Partly received", done: "Received", cancel: "Cancelled", pcancel: "Partly received, rest cancelled" };
const orderState = o => { const g = orderGot(o); return o.cancelled ? g ? "pcancel" : "cancel" : g >= orderQty(o) ? "done" : g ? "part" : "ordered"; };
const orderOpen = o => ["ordered", "part"].includes(orderState(o));
const orderLate = o => orderOpen(o) && !!o.expected && o.expected < todayISO();
const lateOrders = () => orders().filter(orderLate);
// every change of one item, newest first; deliveries of orders are part of it
function stockLog(itemId){
  return [...recsOf("smove").filter(m => !itemId || m.itemId === itemId), ...recsOf("order").flatMap(o => (o.got || []).flatMap(r => o.lines.filter(l => (!itemId || l.itemId === itemId) && +r.q[l.id]).map(l => ({ id: r.id, orderId: o.id, itemId: l.itemId, itemName: itemName_(l), type: "in", qty: +r.q[l.id], date: r.date, who: o.supplier, note: r.note, by: r.by, at: r.at }))))]
    .sort((a, b) => b.date.localeCompare(a.date) || (b.at || "").localeCompare(a.at || ""));
}
const moveSign = m => m.type === "in" || m.type === "count" ? +m.qty : -m.qty;
function stockStat(it, log = stockLog(it.id)){
  const sum = t => log.filter(m => m.type === t).reduce((n, m) => n + +m.qty, 0), open = (+it.open || 0) + sum("in"), out = (+it.given0 || 0) + sum("out");
  return { total: open, out, lost: sum("lost"), count: sum("count"), left: open - out - sum("lost") + sum("count"), coming: recsOf("order").filter(orderOpen).reduce((n, o) => n + o.lines.filter(l => l.itemId === it.id).reduce((k, l) => k + +l.qty - gotOf(o, l.id), 0), 0) };
}
const stockLow = (it, k) => !it.closed && k.left <= (+it.low || 0);
const stockUsed = id => recsOf("smove").some(m => m.itemId === id) || recsOf("order").some(o => o.lines.some(l => l.itemId === id)) || pends("waiting").some(p => p.rec && p.rid !== id && (p.rec.itemId === id || (p.rec.lines || []).some(l => l.itemId === id)));
const liveItem = m => { const s = recById(m.itemId); return s ? itemName_(s) : m.itemName; };
const leftTag = (it, k) => `<b class="${k.left < 0 || stockLow(it, k) ? "due-over" : ""}">${k.left}</b>${it.closed ? "" : k.left < 0 ? `<div class="due-over">less than nothing, please count</div>` : !k.left ? `<div class="due-over">none left</div>` : stockLow(it, k) ? `<div class="due-over">low</div>` : ""}`;
// pieces marked as given on the students' pages this school year, for every item with this name
const markedGiven = name => recsOf("issue").filter(r => r.year === curYear()).reduce((n, r) => n + Object.entries(r.items || {}).filter(([k, i]) => lc(k) === lc(name) && ["given", "part"].includes(i.s)).reduce((k, [, i]) => k + (+i.q || 1), 0), 0);

/* ---------- the page ---------- */
function renderStock(){
  const tab = ["log", "orders"].includes(ui.skTab) ? ui.skTab : "items", may = can("stockEdit"), late = lateOrders().length;
  return pageTop("Stock & orders", `${can("rep_stock") ? `<button class="btn" data-act="rep-go" data-tab="stock">Reports</button>` : ""}<button class="btn desk-only" data-act="sk-export">Export Excel</button>${may ? tab === "orders" ? `<button class="btn primary" data-act="so-new">+ New order</button>` : `${recsOf("stock").length ? `<button class="btn" data-act="sk-move" data-type="in">Add stock</button><button class="btn" data-act="sk-move" data-type="out">Give out</button>` : ""}<button class="btn primary" data-act="sk-new">+ New item</button>` : ""}`) +
    (late && tab !== "orders" ? `<div class="warnbox" style="margin:10px 0">${late} supplier order${late === 1 ? " is" : "s are"} later than expected. <button class="btn sm" data-act="section" data-k="skTab" data-v="orders">Show</button></div>` : "") +
    sectionTabs("skTab", [["items", "Stock", stockItems().length], ["log", "Entries", null], ["orders", "Supplier orders", orders().filter(orderOpen).length]], tab) + ({ items: stockTab, log: stockLogTab, orders: ordersTab })[tab]();
}
const stockShown = () => stockItems(ui.sk_f === "closed").filter(s => (ui.sk_f !== "closed" || s.closed) && (!ui.sk_g || s.group === ui.sk_g) && hit(ui.sk_q, s.name, s.size, s.note)).map(s => ({ s, k: stockStat(s) })).filter(x => ui.sk_f !== "low" || stockLow(x.s, x.k));
function stockTab(){
  const L = stockShown(), may = can("stockEdit"), names = [...new Set(L.map(x => x.s.name))], W = waitNote(r => r.kind === "stock" || r.kind === "smove");
  if (!recsOf("stock").length) return W + `<div class="empty">No items yet. Press “New item” and enter how many pieces there are, for each size.</div>`;
  const gap = names.filter(n => !ui.sk_f || ui.sk_f === "low").map(n => { const all = stockItems(true).filter(s => lc(s.name) === lc(n)); return { n, m: can("itemView") ? markedGiven(n) : 0, g: all.reduce((k, s) => k + stockStat(s).out, 0), one: all.length === 1 ? all[0].id : "" }; }).filter(x => x.m > x.g);
  return W + `<div class="filters fb open">${searchBox("sk_q", "Search item, size…")}${pickU("sk_g", "Group", [["", "All groups"], ...same([...new Set([...STOCK_GROUPS, ...recsOf("stock").map(s => s.group)])])])}${pickU("sk_f", "Show", [["", "In use"], ["low", "Low or none left"], ["closed", "No longer used"]])}</div>
    ${gap.length ? `<div class="note" style="margin-bottom:12px"><b>Please compare.</b> The stock goes down only by what is entered here with “Give out”.${gap.map(x => `<div class="billrow"><span>${esc(x.n)}: ${x.m} marked as given on the students' pages in ${esc(curYear())}, ${x.g} given out here</span><span>${may ? `<button class="btn sm" data-act="sk-move" data-type="out" data-id="${esc(x.one)}" data-name="${esc(x.n)}" data-q="${x.m - x.g}">Give out ${x.m - x.g}</button>` : ""}</span></div>`).join("")}</div>` : ""}
    ${L.length ? tbl(["Item", "Size", "In stock", "Given out", "On order", ""], L.map(({ s, k }) => [`<button class="linkbtn" data-act="sk-open" data-id="${esc(s.id)}">${esc(s.name)}</button><div class="hint">${esc(s.group)}</div>`, esc(s.size) || "–", leftTag(s, k), String(k.out), k.coming ? String(k.coming) : "–", may && !s.closed ? `<span class="acts"><button class="btn sm" data-act="sk-move" data-type="out" data-id="${esc(s.id)}">Give out</button><button class="btn sm" data-act="sk-move" data-type="in" data-id="${esc(s.id)}">Add</button></span>` : ""])) : `<div class="empty">No items match.</div>`}`;
}
const moveText = m => `<span class="${moveSign(m) < 0 ? "" : "delta good"}">${moveSign(m) > 0 ? "+" : "−"}${Math.abs(m.qty)}</span>`;
const moveLink = m => m.orderId ? `<button class="linkbtn" data-act="so-open" data-id="${esc(m.orderId)}">Order</button>` : can("stockEdit") ? `<button class="btn sm" data-act="sk-medit" data-id="${esc(m.id)}">Change</button>` : "";
const logShown = () => { const [a, b] = moRange(); return stockLog(recById(ui.sk_i) ? ui.sk_i : "").filter(m => m.date >= a && m.date <= b && (!ui.sk_t || m.type === ui.sk_t) && hit(ui.sk_lq, liveItem(m), m.who, m.note, m.by)); };
function stockLogTab(){
  const L = logShown();
  return waitNote(r => r.kind === "smove") + `<div class="filters fb open">${searchBox("sk_lq", "Search item, who, note…")}${periodPick()}${pickU("sk_i", "Item", [["", "All items"], ...stockItems(true).map(s => [s.id, itemName_(s)])])}${pickU("sk_t", "Kind", [["", "All kinds"], ...Object.entries(SMOVE_)])}</div>
    ${L.length ? tbl(["Date", "Item", "Kind", "Pieces", "For or from", ""], L.slice(0, 400).map(m => [`${fmtDate(m.date)}<div class="hint">${esc(m.by)}</div>`, esc(liveItem(m)), SMOVE_[m.type], moveText(m), `${esc(m.who)}${m.note ? `<div class="hint">${esc(m.note)}</div>` : ""}`, moveLink(m)])) : `<div class="empty">No entries here.</div>`}`;
}
function stockCard(id){
  const s = recById(id); if (!s) return; const log = stockLog(id), k = stockStat(s, log), may = can("stockEdit");
  showDialog(`<div class="dlg-h"><b>${esc(itemName_(s))}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">${waitNote(r => r.id === id || r.itemId === id)}
    <div class="feebar"><div><span class="hint">In total</span><b>${k.total + k.count}</b></div><div><span class="hint">Given out</span><b>${k.out}</b></div><div><span class="hint">Damaged or lost</span><b>${k.lost}</b></div><div><span class="hint">In stock</span><b class="${stockLow(s, k) ? "due-over" : ""}">${k.left}</b></div></div>
    ${kvRows([["Group", esc(s.group)], ["Counted at the start", String(+s.open || 0)], ["Given out before", s.given0 ? String(s.given0) : ""], ["On order", k.coming ? String(k.coming) : ""], ["Warn at", s.low ? `${s.low} or less` : ""], ["Price", cents(s.price) ? showC(cents(s.price)) : ""], ["Status", s.closed ? "No longer used" : ""], ["Note", esc(s.note)]])}
    <h3>Entries</h3>${log.length ? log.slice(0, 100).map(m => `<div class="billrow"><span>${fmtDate(m.date)} · ${SMOVE_[m.type]}${m.who || m.note ? `<div class="hint">${esc([m.who, m.note].filter(Boolean).join(" · "))}</div>` : ""}</span><span>${moveText(m)} ${moveLink(m)}</span></div>`).join("") : `<p class="hint">Nothing added or given out yet.</p>`}
    </div><div class="dlg-f">${may ? `<button class="btn" data-act="sk-edit" data-id="${esc(id)}">Edit</button><button class="btn" data-act="sk-move" data-type="in" data-id="${esc(id)}">Add stock</button><button class="btn primary" data-act="sk-move" data-type="out" data-id="${esc(id)}">Give out</button>` : `<button class="btn" data-act="close-dlg">Close</button>`}</div>`);
}

/* ---------- forms ---------- */
const whole = v => /^\d{1,6}$/.test(latin(v)) ? +latin(v) : latin(v) === "" ? 0 : NaN;
const sizeRow = (x = {}) => `<div class="kid skrow"><input type="text" class="sk-s" maxlength="20" placeholder="Size, e.g. 8 or M" value="${esc(x.size)}" aria-label="Size"><input type="text" class="sk-o" inputmode="numeric" placeholder="Pieces" value="${x.open == null ? "" : x.open}" aria-label="Pieces in total"><input type="text" class="sk-g" inputmode="numeric" placeholder="Given out" value="${x.given0 || ""}" aria-label="Already given out"><button type="button" class="x" data-act="sk-rowrm" aria-label="Remove">×</button></div>`;
function stockForm(id, draft){
  const live = id && recById(id), r = draft || live || { group: "Uniform" }, at = live ? live.updatedAt : undefined, one = !!id, names = [...new Set([...itemTypes().map(t => t.name), ...recsOf("stock").map(s => s.name)])];
  const f = formDialog(one ? `Edit ${esc(itemName_(r))}` : "New stock item", `${field("Item *", "name", r.name, { attrs: 'list="dl-sk" maxlength="80" autocomplete="off" placeholder="e.g. Uniform shirt"' })}<datalist id="dl-sk">${names.map(n => `<option value="${esc(n)}">`).join("")}</datalist>${pickF("Group", "group", [...new Set([...STOCK_GROUPS, r.group])], r.group)}
    <div class="full"><span class="flabel">${one ? "Size (empty if it has none) · pieces in total · already given out before" : "One line for each size (empty if it has none) · pieces in total · how many of them are already given out"}</span><div id="skrows">${sizeRow(r)}</div>${one ? "" : `<button type="button" class="btn sm" data-act="sk-row" style="margin-top:6px">+ Another size</button>`}<p class="hint" id="skhint" style="margin:6px 0 0"></p></div>
    ${field("Warn when this many or fewer are left", "low", r.low || "", { attrs: 'inputmode="numeric" placeholder="0"' })}${field(`Price of one piece (${esc(db.settings.currency)}, optional)`, "price", r.price || "", { attrs: 'inputmode="decimal"' })}
    ${one ? pickF("Status", "closed", [["", "In use"], ["1", "No longer used"]], r.closed ? "1" : "") : ""}${field("Note", "note", r.note, { full: !one, attrs: 'maxlength="200"' })}`, "Save", v => {
    if (outdated(live && id, at)) return outdated(id, at); if (!v.name) return "Please enter the item.";
    const R = [...document.querySelectorAll("#skrows .skrow")].map(x => ({ size: x.querySelector(".sk-s").value.trim(), open: whole(x.querySelector(".sk-o").value), given0: whole(x.querySelector(".sk-g").value) })), low = whole(v.low);
    if (R.some(x => isNaN(x.open) || isNaN(x.given0)) || isNaN(low)) return "Please write whole numbers, like 25."; const over = R.find(x => x.given0 > x.open); if (over) return `More is given out than there was${over.size ? ` in size ${over.size}` : ""}. Write the total before anything was given out.`;
    const key = x => lc(v.name) + "|" + lc(x.size), twin = R.find((x, i) => R.findIndex(y => lc(y.size) === lc(x.size)) !== i || recsOf("stock").concat(pends("waiting").filter(p => p.of === "stock" && p.act !== "delete").map(p => p.rec)).some(s => s.id !== id && lc(s.name) + "|" + lc(s.size) === key(x))); if (twin) return `${v.name}${twin.size ? `, size ${twin.size},` : ""} is already in the list.`;
    R.forEach(x => saveRec(Object.assign({ id: "sk-" + uid(), kind: "stock", at: new Date().toISOString() }, one ? r : {}, x, { name: v.name, group: v.group, low, price: cents(v.price) / 100, note: v.note, closed: !!v.closed })));
    closeDialog(); done("Saved");
  }, live && !draft && !stockUsed(id) ? `<button type="button" class="btn danger" data-act="sk-del" data-id="${esc(id)}">Delete</button>` : "");
  const tip = () => { const n = f.name.value.trim(), m = n && can("itemView") ? markedGiven(n) : 0; $("#skhint").textContent = m ? `On the students' pages ${m} piece${m === 1 ? " is" : "s are"} marked as given in ${curYear()}.` : ""; }; f.name.addEventListener("change", tip); tip();
}
function moveForm(id, draft, o = {}){
  const live = id && recById(id), r = draft || live || { type: o.type || "out", itemId: o.item || "", qty: o.q || "" }, at = live ? live.updatedAt : undefined, known1 = o.name ? stockItems().filter(s => lc(s.name) === lc(o.name)) : [], I = known1.length ? known1 : stockItems(true).filter(s => !s.closed || s.id === r.itemId), fixed = !!id, t = todayISO();
  if (!I.length) { toast("Add the item first"); return; }
  const f = formDialog(fixed ? "Change a stock entry" : ({ "in": "Add stock", out: "Give out" })[r.type] || "Stock entry", `${pickF("Item *", "itemId", [...(I.length > 1 && !r.itemId ? [["", "Choose…"]] : []), ...I.map(s => [s.id, `${itemName_(s)} (${stockStat(s).left} in stock)`])], r.itemId, { full: true })}
    ${pickF("What happened", "type", Object.entries(SMOVE_), r.type)}${field("Pieces *", "qty", r.qty, { attrs: 'inputmode="numeric" autocomplete="off"' })}${field("Date *", "date", r.date || t, { type: "date", attrs: `max="${t}"` })}${field("Given to, or bought from", "who", r.who, { attrs: 'maxlength="120" list="dl-who" autocomplete="off" placeholder="e.g. KG1, or a name"' })}<datalist id="dl-who">${[...list(db.settings.classes), ...(can("students") ? recsOf("student").filter(isIn).map(s => `${s.name} (${s.cls})`) : [])].map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    ${field("Note", "note", r.note, { full: true, attrs: 'maxlength="200"' })}<p class="hint full" id="mvhint" style="margin:0"></p>`, "Save", v => {
    if (outdated(live && id, at)) return outdated(id, at); const s = recById(v.itemId); if (!s) return "Please choose the item."; if (!v.date) return "Please enter the date."; if (v.date > t) return "The date can't be in the future.";
    const before = stockStat(s).left - (live && live.itemId === s.id ? moveSign(live) : 0); let q = whole(v.qty); if (isNaN(q) || (v.type !== "count" && !q) || latin(v.qty) === "") return "Please enter the number of pieces as a whole number.";
    if (v.type === "count") { q -= before; if (!q) return `The list already says ${before}. Nothing to correct.`; }
    const m = Object.assign({ id: "sm-" + uid(), kind: "smove", at: new Date().toISOString(), by: meName() }, r, { itemId: s.id, itemName: itemName_(s), type: v.type, qty: q, date: v.date, who: v.who, note: v.note });
    if (before + moveSign(m) < 0 && !confirm(`Only ${before} of ${itemName_(s)} ${before === 1 ? "is" : "are"} in stock by this list. Save anyway?`)) return;
    saveRec(m); closeDialog(); done("Saved");
  }, live && !draft ? `<button type="button" class="btn danger" data-act="sk-mdel" data-id="${esc(id)}">Delete</button>` : "");
  const tip = () => { const s = recById(f.itemId.value), c = f.type.value === "count"; f.qty.closest("label").firstChild.textContent = c ? "Pieces you counted *" : "Pieces *"; $("#mvhint").textContent = c ? `Count what is really there.${s ? ` The list says ${stockStat(s).left - (live && live.itemId === s.id ? moveSign(live) : 0)}.` : ""} The difference is saved.` : f.type.value === "in" ? "For things ordered from a supplier use the order instead: there “Receive” adds them to the stock." : ""; };
  if (r.type === "count" && fixed) { const s = recById(r.itemId); if (s) f.qty.value = stockStat(s).left + (live ? 0 : moveSign(r)); }
  ["itemId", "type"].forEach(k => f[k].addEventListener("change", tip)); tip();
}

/* ---------- supplier orders ---------- */
const ordersShown = () => orders().filter(o => (!ui.so_f || (ui.so_f === "open" ? orderOpen(o) : ui.so_f === "late" ? orderLate(o) : ui.so_f === "cancel" ? o.cancelled : orderState(o) === ui.so_f)) && (!ui.so_s || o.supplier === ui.so_s) && hit(ui.so_q, o.supplier, o.no, o.note, o.phone, ...o.lines.map(l => itemName_(l))));
const ostTag = o => { const k = orderState(o); return `<span class="${k === "done" ? "delta good" : orderLate(o) ? "due-over" : k === "cancel" || k === "pcancel" ? "muted" : ""}">${OST[k]}</span>${orderLate(o) ? `<div class="due-over">late since ${fmtDate(o.expected)}</div>` : orderOpen(o) && o.expected ? `<div class="hint">expected ${fmtDate(o.expected)}</div>` : ""}`; };
function ordersTab(){
  const L = ordersShown(), may = can("stockEdit"), sup = [...new Set(orders().map(o => o.supplier))].sort();
  return waitNote(r => r.kind === "order") + `<div class="filters fb open">${searchBox("so_q", "Search supplier, item, order no…")}${pickU("so_f", "Status", [["", "All orders"], ["open", "Still to come"], ["late", "Late"], ["ordered", OST.ordered], ["part", OST.part], ["done", OST.done], ["cancel", "Cancelled"]])}${sup.length > 1 ? pickU("so_s", "Supplier", [["", "All suppliers"], ...same(sup)]) : ""}</div>
    ${L.length ? tbl(["Ordered", "Supplier", "Items", "Received", "Status", ""], L.map(o => [fmtDate(o.date), `<button class="linkbtn" data-act="so-open" data-id="${esc(o.id)}">${esc(o.supplier)}</button>${o.no ? `<div class="hint">no. ${esc(o.no)}</div>` : ""}`, `${o.lines.slice(0, 4).map(l => `${l.qty} × ${esc(itemName_(l))}`).join("<br>")}${o.lines.length > 4 ? `<div class="hint">and ${o.lines.length - 4} more</div>` : ""}`, `${orderGot(o)} of ${orderQty(o)}`, ostTag(o), may && orderOpen(o) ? `<button class="btn sm" data-act="so-get" data-id="${esc(o.id)}">Receive</button>` : ""])) : `<div class="empty">${orders().length ? "No orders match." : "No orders yet."}</div>`}`;
}
function orderCard(id){
  const o = recById(id); if (!o) { if (pendOf(id)) pendCard("pend-" + id); return; } const may = can("stockEdit"), open = orderOpen(o), sum = orderSum(o), paid = can("expView") ? orderPaid(o) : 0;
  showDialog(`<div class="dlg-h"><b>Order: ${esc(o.supplier)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">${waitNote(r => r.id === id || r.orderId === id)}
    ${kvRows([["Status", ostTag(o)], ["Reason", esc(o.cancelWhy)], ["Ordered on", fmtDate(o.date)], ["Expected on", o.expected ? fmtDate(o.expected) : ""], ["Order no.", esc(o.no)], ["Phone", o.phone ? `<a href="tel:${esc(o.phone.replace(/[^\d+]/g, ""))}">${esc(o.phone)}</a>` : ""], ["Entered by", esc(o.by)], ["Note", esc(o.note)]])}
    <h3>Items</h3>${o.lines.map(l => { const g = gotOf(o, l.id), rest = l.qty - g; return `<div class="billrow"><span>${l.qty} × ${esc(itemName_(l))}${cents(l.price) ? ` <span class="hint">at ${showC(cents(l.price))}</span>` : ""}</span><span>${!rest ? `<span class="delta good">all received</span>` : o.cancelled ? `${g} received, ${rest} cancelled` : g ? `${g} received, ${rest} to come` : "to come"}</span></div>`; }).join("")}
    ${sum ? `<div class="billrow"><span><b>Total</b></span><span><b>${showC(sum)}</b></span></div>${can("expView") ? `<div class="billrow"><span>Paid to the supplier</span><span>${showC(paid)}${paid < sum ? ` <span class="hint">${showC(sum - paid)} open</span>` : ""}</span></div>` : ""}` : ""}
    ${(o.got || []).length ? `<h3>Deliveries</h3>${o.got.slice().sort((a, b) => b.date.localeCompare(a.date)).map(r => `<div class="billrow"><span>${fmtDate(r.date)} · ${o.lines.filter(l => +r.q[l.id]).map(l => `${r.q[l.id]} × ${esc(itemName_(l))}`).join(", ")}<div class="hint">${esc([r.by, r.note].filter(Boolean).join(" · "))}</div></span><span>${may ? `<button class="btn sm" data-act="so-get" data-id="${esc(id)}" data-g="${esc(r.id)}">Change</button>` : ""}</span></div>`).join("")}` : ""}
    </div><div class="dlg-f">${may ? `${!(o.got || []).length ? `<button class="btn danger" data-act="so-del" data-id="${esc(id)}">Delete</button>` : ""}<button class="btn" data-act="so-edit" data-id="${esc(id)}">Edit</button>${open ? `<button class="btn" data-act="so-stop" data-id="${esc(id)}">${orderGot(o) ? "Cancel the rest" : "Cancel order"}</button>` : o.cancelled ? `<button class="btn" data-act="so-back" data-id="${esc(id)}">Undo cancelling</button>` : ""}` : ""}${canPay("expense") && (!sum || paid < sum) ? `<button class="btn" data-act="so-pay" data-id="${esc(id)}">Pay supplier</button>` : ""}${may && open ? `<button class="btn primary" data-act="so-get" data-id="${esc(id)}">Receive</button>` : ""}</div>`);
}
const orderRow = (l = {}) => { const I = stockItems(true).filter(s => !s.closed || s.id === l.itemId); return `<div class="kid sorow" data-l="${esc(l.id)}"><select class="so-i" aria-label="Item"><option value="">Choose the item…</option>${I.map(s => `<option value="${esc(s.id)}" ${s.id === l.itemId ? "selected" : ""}>${esc(itemName_(s))}</option>`).join("")}</select><input type="text" class="so-n" inputmode="numeric" placeholder="Pieces" value="${l.qty || ""}" aria-label="Pieces"><input type="text" class="so-p" inputmode="decimal" placeholder="Price each" value="${l.price || ""}" aria-label="Price of one piece"><button type="button" class="x" data-act="so-rowrm" aria-label="Remove">×</button></div>`; };
const saveOrder = o => saveRec(Object.assign({}, o, { state: OST[orderState(o)] }));
function orderForm(id, draft){
  const live = id && recById(id), r = draft || live || { lines: [{}] }, at = live ? live.updatedAt : undefined, got = (r.got || []).length, sup = new Map(recsOf("order").map(o => [o.supplier, o.phone]));
  if (!stockItems().length) { toast("Add the items to the stock list first, with 0 pieces if there are none yet"); return; }
  const f = formDialog(id ? "Edit order" : "New supplier order", `${field("Supplier *", "supplier", r.supplier, { attrs: 'list="dl-sup" maxlength="120" autocomplete="off"' })}<datalist id="dl-sup">${[...sup.keys()].map(n => `<option value="${esc(n)}">`).join("")}</datalist>${field("Phone", "phone", r.phone, { type: "tel", attrs: 'maxlength="30"' })}${field("Ordered on *", "date", r.date || todayISO(), { type: "date" })}${field("Expected on", "expected", r.expected, { type: "date" })}
    <div class="full"><span class="flabel">Items ordered · pieces · price of one</span><div id="sorows">${r.lines.map(orderRow).join("")}</div><button type="button" class="btn sm" data-act="so-row" style="margin-top:6px">+ Another item</button><p id="sosum" style="margin:10px 0 0"></p><p class="hint" style="margin:4px 0 0">An item that is not in the list: add it under Stock first, with 0 pieces.</p></div>
    ${field("Order or invoice no.", "no", r.no, { attrs: 'maxlength="40"' })}${field("Note", "note", r.note, { attrs: 'maxlength="300"' })}`, "Save order", v => {
    if (outdated(live && id, at)) return outdated(id, at); if (!v.supplier) return "Please enter the supplier."; if (!v.date) return "Please enter when it was ordered."; if (v.expected && v.expected < v.date) return "The expected date is before the order date.";
    const L = []; for (const x of document.querySelectorAll("#sorows .sorow")) { const s = recById(x.querySelector(".so-i").value), n = whole(x.querySelector(".so-n").value), p = x.querySelector(".so-p").value; if (!s && !n && !p) continue; if (!s) return "Please choose the item in every line."; if (!(n > 0)) return `Please enter how many pieces of ${itemName_(s)}.`; if (L.some(l => l.itemId === s.id)) return `${itemName_(s)} is in the list twice. Put it in one line.`; L.push({ id: x.dataset.l || uid(), itemId: s.id, name: s.name, size: s.size || "", qty: n, price: cents(p) / 100 }); }
    if (!L.length) return "Please add at least one item."; const lost = r.lines.find(l => l.id && gotOf(r, l.id) && !L.some(x => x.id === l.id && x.itemId === l.itemId)), less = L.find(l => gotOf(r, l.id) > l.qty); if (lost) return `${itemName_(lost)} was partly received already, so the line must stay. Remove the delivery first.`; if (less) return `${gotOf(r, less.id)} of ${itemName_(less)} were received already, so the number can't be lower.`;
    const o = Object.assign({ id: "so-" + uid(), kind: "order", at: new Date().toISOString(), by: meName(), got: [] }, r, { supplier: v.supplier, phone: v.phone, no: v.no, date: v.date, expected: v.expected, note: v.note, lines: L }); saveOrder(o); done("Order saved"); orderCard(o.id);
  });
  const tot = () => { const n = [...document.querySelectorAll("#sorows .sorow")].reduce((k, x) => k + (whole(x.querySelector(".so-n").value) || 0) * cents(x.querySelector(".so-p").value), 0); $("#sosum").innerHTML = n ? `<b>Total ${showC(n)}</b>` : ""; };
  f.addEventListener("input", tot); tot(); f.supplier.addEventListener("change", () => { if (!f.phone.value && sup.get(f.supplier.value)) f.phone.value = sup.get(f.supplier.value); });
  $("#sorows").addEventListener("change", e => { if (!e.target.classList.contains("so-i")) return; const s = recById(e.target.value), p = e.target.closest(".sorow").querySelector(".so-p"); if (s && cents(s.price) && !p.value) { p.value = s.price; tot(); } });
}
// a delivery: a new one, or one that is corrected
function receiveForm(id, gid){
  const o = recById(id), g = gid && o && (o.got || []).find(x => x.id === gid), at = o && o.updatedAt; if (!o || (gid && !g)) return;
  const rest = l => l.qty - gotOf(o, l.id) + (g ? +g.q[l.id] || 0 : 0), L = o.lines.filter(l => rest(l) > 0); if (!L.length) { toast("Everything was received already"); return; }
  formDialog(g ? "Change this delivery" : `Received from ${esc(o.supplier)}`, `${field("Received on *", "date", g ? g.date : todayISO(), { type: "date", attrs: `max="${todayISO()}"` })}${field("Note", "note", g ? g.note : "", { attrs: 'maxlength="200" placeholder="e.g. delivery note no."' })}
    <div class="full"><span class="flabel">How many pieces arrived? Lower the number if only a part came, 0 if none</span>${L.map(l => `<div class="billrow"><span>${esc(itemName_(l))} <span class="hint">${rest(l)} ${g ? "at most" : "to come"}</span></span><span><input type="text" inputmode="numeric" class="so-q" style="width:90px" data-l="${esc(l.id)}" value="${g ? +g.q[l.id] || 0 : rest(l)}" aria-label="Pieces of ${esc(itemName_(l))}"></span></div>`).join("")}</div><p class="hint full" style="margin:0">What you enter here is added to the stock.</p>`, "Save", v => {
    if (outdated(id, at)) return outdated(id, at); if (!v.date) return "Please enter the date."; if (v.date > todayISO()) return "The date can't be in the future."; if (v.date < o.date) return "The delivery can't be before the order.";
    const q = {}; for (const x of document.querySelectorAll(".so-q")) { const n = whole(x.value), l = o.lines.find(y => y.id === x.dataset.l); if (isNaN(n)) return "Please write whole numbers, like 25."; if (n > rest(l)) return `Only ${rest(l)} of ${itemName_(l)} ${g ? "can be in this delivery" : "are still to come"}. If more came, raise the number in the order first.`; if (n) q[l.id] = n; }
    if (!Object.keys(q).length) return g ? "Nothing is left in this delivery. Use Delete instead." : "Enter at least one piece.";
    const r = Object.assign({ id: uid(), by: meName(), at: new Date().toISOString() }, g, { date: v.date, note: v.note, q }); saveOrder(Object.assign({}, o, { got: g ? o.got.map(x => x.id === gid ? r : x) : [...(o.got || []), r] })); done("Saved"); orderCard(id);
  }, g ? `<button type="button" class="btn danger" data-act="so-gdel" data-id="${esc(id)}" data-g="${esc(gid)}">Delete</button>` : "");
}
function stopOrder(id){
  const o = recById(id), n = o && orderQty(o) - orderGot(o), at = o && o.updatedAt; if (!o) return;
  formDialog(orderGot(o) ? "Cancel the rest" : "Cancel this order", `<p class="full" style="margin:0">${n} piece${n === 1 ? "" : "s"} of this order will not come any more. ${orderGot(o) ? "What was received stays in the stock." : ""}</p>${field("Reason *", "why", "", { full: true, attrs: 'maxlength="200"' })}`, "Cancel the order", v => { if (outdated(id, at)) return outdated(id, at); if (!v.why) return "Please write the reason."; saveOrder(Object.assign({}, o, { cancelled: true, cancelWhy: v.why })); done("Cancelled"); orderCard(id); });
}

/* ---------- report ---------- */
function repStock(c){
  const g = drOn("stock", "dr_sg"), n = drOn("stock", "dr_sn"), sup = drOn("stock", "dr_sup"), it = s => (!g || s.group === g) && (!n || s.name === n), I = stockItems(true).filter(it), log = stockLog().filter(m => c.inR(m.date) && it(recById(m.itemId) || { name: "", group: "" }) && (!sup || m.type !== "in" || m.who === sup)), S = I.map(s => ({ s, k: stockStat(s) })).filter(x => !x.s.closed || x.k.left), of = t => log.filter(m => m.type === t), pcs = L => L.reduce((a, m) => a + +m.qty, 0), low = S.filter(x => stockLow(x.s, x.k)), money = S.some(x => cents(x.s.price));
  const O = orders().filter(o => (!sup || o.supplier === sup) && o.lines.some(l => it(recById(l.itemId) || l))), P = O.filter(o => c.inR(o.date)), open = O.filter(orderOpen), link = o => `<a href="#" class="dn" data-act="so-open" data-id="${esc(o.id)}">${esc(o.supplier)}</a>`, goI = s => `<a href="#" class="dn" data-act="sk-open" data-id="${esc(s.id)}">${esc(s.name)}</a>`;
  return `<div class="grid kpis">${kpiD({}, "Pieces in stock", S.reduce((a, x) => a + x.k.left, 0), null, null, { hint: "Today" })}${kpiD({}, "Low or none left", low.length)}${kpiD({}, "Given out", pcs(of("out")), null, null, { hint: "In this period" })}${kpiD({}, "Orders still to come", open.length, null, null, { hint: `${open.filter(orderLate).length} late` })}</div>
    ${card("Stock today", dtbl(["Item", "Group", "Size", "In total", "Given out", "Damaged or lost", "In stock", "On order", ...(money ? ["Value"] : [])], S.map(({ s, k }) => [goI(s), esc(s.group), esc(s.size), num(k.total + k.count), num(k.out), num(k.lost), num(k.left, `<span class="${stockLow(s, k) ? "due-over" : ""}">${k.left}</span>`), num(k.coming), ...(money ? [num(Math.max(0, k.left) * cents(s.price) / 100, showC(Math.max(0, k.left) * cents(s.price)))] : [])])), money ? `Value: pieces in stock × price of one piece. Together ${showC(S.reduce((a, x) => a + Math.max(0, x.k.left) * cents(x.s.price), 0))}.` : "")}
    ${card("In this period", dtbl(["Item", "Size", "Added", "Given out", "Damaged or lost", "Count corrected"], I.map(s => [s, log.filter(m => m.itemId === s.id)]).filter(x => x[1].length).map(([s, L]) => [goI(s), esc(s.size), ...["in", "out", "lost", "count"].map(t => num(pcs(L.filter(m => m.type === t))))])))}
    ${O.length ? card(`Orders in this period (${P.length})`, dtbl(["Ordered", "Supplier", "Order no.", "Items", "Ordered pieces", "Received", "Expected", "Status", "Total", ...(can("expView") ? ["Paid"] : [])], P.map(o => [fmtDate(o.date), link(o), esc(o.no), o.lines.map(l => `${l.qty} × ${esc(itemName_(l))}`).join(", "), num(orderQty(o)), num(orderGot(o)), o.expected ? fmtDate(o.expected) : "", OST[orderState(o)] + (orderLate(o) ? ", late" : ""), num(orderSum(o) / 100, showC(orderSum(o))), ...(can("expView") ? [num(orderPaid(o) / 100, showC(orderPaid(o)))] : [])]))) : ""}
    ${open.length ? card(`Still to come (${open.length} order${open.length === 1 ? "" : "s"}, all dates)`, dtbl(["Supplier", "Item", "Size", "Still to come", "Ordered", "Expected"], open.flatMap(o => o.lines.filter(l => l.qty > gotOf(o, l.id)).map(l => [link(o), esc(l.name), esc(l.size), num(l.qty - gotOf(o, l.id)), fmtDate(o.date), `<span class="${orderLate(o) ? "due-over" : ""}">${o.expected ? fmtDate(o.expected) : ""}</span>`])))) : ""}
    ${P.length ? card("Each supplier", dtbl(["Supplier", "Orders", "Pieces ordered", "Received", "Total"], [...groupBy(P, o => o.supplier)].map(([s, L]) => [esc(s), num(L.length), num(L.reduce((a, o) => a + orderQty(o), 0)), num(L.reduce((a, o) => a + orderGot(o), 0)), num(L.reduce((a, o) => a + orderSum(o), 0) / 100, showC(L.reduce((a, o) => a + orderSum(o), 0)))]))) : ""}
    ${log.length ? card(`All entries (${log.length})`, dtbl(["Date", "Item", "Kind", "Pieces", "For or from", "Note", "By"], log.slice(0, 500).map(m => [fmtDate(m.date), esc(liveItem(m)), SMOVE_[m.type], num(moveSign(m)), esc(m.who), esc(m.note), esc(m.by)])), log.length > 500 ? "The latest 500 are shown." : "") : ""}`;
}

/* ---------- clicks ---------- */
function stockAction(act, el){
  if (!/^s[ko]-/.test(act)) return false; const D = el.dataset, id = D.id, r = id && recById(id);
  if (!can("stockView") || (own(STOCK_NEEDS, act) && !can(STOCK_NEEDS[act]))) { toast("Your role can't do this"); return true; }
  if (["sk-edit", "sk-del", "sk-medit", "sk-mdel", "so-edit", "so-del", "so-get", "so-gdel", "so-stop", "so-back"].includes(act) && !isAdmin() && waitOf(id)) { pendCard("pend-" + id); toast("A change of this is already waiting for the Admin"); return true; }
  switch (act) {
    case "sk-open": stockCard(id); break;
    case "sk-new": stockForm(); break;
    case "sk-edit": if (r) stockForm(id); break;
    case "sk-row": $("#skrows").insertAdjacentHTML("beforeend", sizeRow()); $("#skrows .skrow:last-child input").focus(); break;
    case "sk-rowrm": if (document.querySelectorAll("#skrows .skrow").length > 1) { el.closest(".skrow").remove(); dlgDirty = true; } break;
    case "sk-del": if (r && stockUsed(id)) toast("This item has entries or orders. Set the status to “No longer used” instead"); else if (r && confirm(`Delete ${itemName_(r)} from the stock list? The Admin can bring it back in Settings → Data → Deleted records.`)) { dropRec(r); closeDialog(); done("Deleted"); } break;
    case "sk-move": moveForm("", null, { type: D.type, item: id, q: D.q, name: id ? "" : D.name }); break;
    case "sk-medit": if (r) moveForm(id); break;
    case "sk-mdel": if (r && confirm(`Delete this entry?\n\n${dayName_("smove", r)}\n\nThe stock is counted without it. The Admin can bring it back in Settings → Data → Deleted records.`)) { dropRec(r); closeDialog(); done("Deleted"); } break;
    case "sk-export": if (ui.skTab === "orders") sheetOut("Supplier orders", ordersShown().flatMap(o => o.lines.map(l => ({ Ordered: o.date, Supplier: o.supplier, Phone: o.phone, "Order no": o.no, Item: l.name, Size: l.size, Pieces: +l.qty, Received: gotOf(o, l.id), "Price each": +l.price || "", Total: cents(l.price) * l.qty / 100 || "", Expected: o.expected, Status: OST[orderState(o)], Reason: o.cancelWhy, Note: o.note }))), "supplier-orders");
      else if (ui.skTab === "log") sheetOut("Stock entries", logShown().map(m => ({ Date: m.date, Item: liveItem(m), Kind: SMOVE_[m.type], Pieces: moveSign(m), "For or from": m.who, Note: m.note, By: m.by })), "stock-entries");
      else sheetOut("Stock", stockShown().map(({ s, k }) => ({ Item: s.name, Group: s.group, Size: s.size, "In total": k.total + k.count, "Given out": k.out, "Damaged or lost": k.lost, "In stock": k.left, "On order": k.coming, "Warn at": +s.low || "", "Price each": +s.price || "", Note: s.note })), "stock"); break;
    case "so-open": orderCard(id); break;
    case "so-new": orderForm(); break;
    case "so-edit": if (r) orderForm(id); break;
    case "so-row": $("#sorows").insertAdjacentHTML("beforeend", orderRow()); $("#sorows .sorow:last-child select").focus(); break;
    case "so-rowrm": el.closest(".sorow").remove(); dlgDirty = true; $("#schform").dispatchEvent(new Event("input")); break;
    case "so-get": receiveForm(id, D.g); break;
    case "so-gdel": if (r && confirm("Delete this delivery? Its pieces are taken out of the stock again.")) { saveOrder(Object.assign({}, r, { got: r.got.filter(x => x.id !== D.g) })); done("Deleted"); orderCard(id); } break;
    case "so-stop": stopOrder(id); break;
    case "so-back": if (r && confirm("Undo cancelling? The rest is expected again.")) { saveOrder(Object.assign({}, r, { cancelled: false, cancelWhy: "" })); done("Saved"); orderCard(id); } break;
    case "so-del": if (r && (r.got || []).length) toast("Something was received already. Delete the deliveries first, or cancel the rest"); else if (r && recsOf("txn").some(t => t.orderId === id)) toast("This order has payments. Cancel it instead"); else if (r && confirm(`Delete the order from ${r.supplier}? The Admin can bring it back in Settings → Data → Deleted records.`)) { dropRec(r); closeDialog(); done("Deleted"); } break;
    case "so-pay": if (r && canPay("expense")) payForm("expense", { order: id }); else toast("Your role can't do this"); break;
  }
  return true;
}
