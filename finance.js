"use strict";
/* =====================================================================
   MONEY REPORTS: income & expenses, fees collected, fees due, expenses, accounts.
   Part of the Reports page (reports.js draws the page, makes the Excel and PDF). All sums are in cents.
   Cancelled payments never count; money moved between accounts is neither income nor expense.
   ===================================================================== */
const MONEY_REPS = ["profit", "feecol", "feedue", "spending", "accounts"];
const isMoneyRep = k => MONEY_REPS.includes(k);
// which filters each report has
const MR_USES = { profit: ["mr_acc"], feecol: ["mr_cls", "mr_acc"], feedue: ["mr_cls"], spending: ["mr_acc"], accounts: ["mr_acc"] };
const mrOn = (k, f) => MR_USES[k].includes(f) && ui[f] ? ui[f] : "";
const mrAcc = k => { const a = mrOn(k, "mr_acc"); return a && recById(a) ? a : ""; };
function moneyLabel(k, c){
  const cls = mrOn(k, "mr_cls"), acc = mrAcc(k);
  return [k === "feedue" ? `On ${fmtDate(todayISO())}` : rangeLabel(k === c.k ? c : moneyCtx(k, c)), cls && `Class: ${cls}`, acc && `Account: ${accName(acc)}`].filter(Boolean).join(" · ");
}
function moneyFilters(k){
  const cls = [...new Set([...list(db.settings.classes), ...recsOf("student").map(s => s.cls)])].filter(Boolean), A = recsOf("account"), U = MR_USES[k];
  return `<div class="filters fb open noprint">${U.includes("mr_cls") ? pickU("mr_cls", "Class", [["", "All classes"], ...same(cls)]) : ""}${U.includes("mr_acc") && A.length > 1 ? pickU("mr_acc", "Account", [["", "All accounts"], ...A.map(a => [a.id, a.name])]) : ""}</div>`;
}
// "All time" starts with the first payment, not with the first enquiry
function moneyCtx(k, c){
  if (ui.rep !== "all") return Object.assign({}, c, { k });
  const d = recsOf("txn").map(t => t.date).filter(Boolean).sort(), from = d[0] || c.t, to = [c.t, d[d.length - 1] || ""].sort()[1];
  return Object.assign({}, c, { k, from, to, inR: x => !!x && x >= from && x <= to });
}

/* ---------- building blocks ---------- */
// a table whose amounts become real numbers in Excel: a cell is text, or { c: cents, b: bold }
const amt = (c, b) => ({ c: c || 0, b });      // "|| 0" also turns -0 into 0
const big = c => `<span class="mv">${showC(c || 0)}</span>`;
const mtbl = (head, rows, foot) => {
  const cell = x => x && typeof x === "object" ? `<td class="num ${x.c < 0 ? "due-over" : ""}" data-n="${x.c / 100}">${x.b ? `<b>${showC(x.c)}</b>` : showC(x.c)}</td>` : `<td>${x == null ? "" : x}</td>`;
  const right = i => rows.length && rows[0][i] && typeof rows[0][i] === "object";
  return `<div class="scrollx"><table class="rep"><thead><tr>${head.map((h, i) => `<th${right(i) ? ' class="num"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(cell).join("")}</tr>`).join("") || `<tr><td colspan="${head.length}" class="muted">No data</td></tr>`}${foot && rows.length ? `<tr class="sumrow">${foot.map(cell).join("")}</tr>` : ""}</tbody></table></div>`;
};
const goTxn = (t, label) => `<a href="#" class="dn" data-act="txn-open" data-id="${esc(t.id)}">${esc(label)}</a>`;
const goStu = s => `<a href="#" class="dn" data-act="stu-open" data-id="${esc(s.id)}">${esc(s.name)}</a>${isIn(s) ? "" : ` <span class="tag">Left</span>`}`;
const moneyBars = L => { const max = Math.max(1, ...L.map(x => x[1])), tot = L.reduce((n, x) => n + x[1], 0);
  return `<div class="bars">${L.map(([k, c]) => `<div class="row"><span class="lbl" title="${esc(k)}">${esc(k)}</span><div class="track"><div class="fill" style="width:${Math.max(0, c) / max * 100}%;background:var(--s1)"></div></div><b>${showC(c)} <span class="muted">${pct(c, tot)}</span></b></div>`).join("") || `<div class="muted">No data yet</div>`}</div>`; };
const tot = (T, f = t => t.amount) => sumC(T, f);
const byKey = (T, f) => [...groupBy(T, f).entries()].map(([k, a]) => [k, tot(a), a]).sort((x, y) => y[1] - x[1]);
const kindOf = (T, ...k) => T.filter(t => k.includes(t.type));
const feeNet = T => tot(kindOf(T, "fee")) - tot(kindOf(T, "refund"));
const earned = T => feeNet(T) + tot(kindOf(T, "income"));
const clsOf = t => (recById(t.studentId) || {}).cls || "";
// the months of the period; a short period shows the 6 months up to its end, a long one the last 24
function monthsFor(c){
  const end = (c.to < c.t ? c.to : c.t).slice(0, 7), out = []; let [y, m] = end.split("-").map(Number);
  while (out.length < 24 && (out.length < 6 || `${y}-${pad(m)}` >= c.from.slice(0, 7))) { out.unshift(`${y}-${pad(m)}`); if (!--m) { m = 12; y--; } }
  const first = recsOf("txn").reduce((a, t) => t.date && t.date < a ? t.date : a, "9999").slice(0, 7);      // nothing before the very first payment
  return out.filter((m, i) => m >= first || i === out.length - 1);
}
const moneyChart = (M, series, label) => barChart(M.map(m => MON[+m.slice(5) - 1] + (M.length > 12 ? " " + m.slice(2, 4) : "")), series.map(s => Object.assign({}, s, { values: s.values.map(v => Math.max(0, v) / 100) })), { label, short: true });
const monthsNote = (c, M) => M[0] < c.from.slice(0, 7) ? "The months before the chosen period are shown to compare." : "";
const inAcc = (T, acc) => acc ? T.filter(t => t.accountId === acc) : T;

/* ---------- 1. income and expenses ---------- */
function repProfit(c){
  const all = inAcc(txns(), mrAcc("profit")), T = all.filter(t => c.inR(t.date)), P = all.filter(t => c.inP(t.date)), E = kindOf(T, "expense"), PE = kindOf(P, "expense");
  const M = monthsFor(c), of = m => all.filter(t => t.date.slice(0, 7) === m), rows = [], two = (l, a, b, bold) => rows.push([bold ? `<b>${l}</b>` : l, amt(a, bold), ...(c.hasPrev ? [amt(b, bold), amt(a - b)] : [])]);
  two("School fees collected", tot(kindOf(T, "fee")), tot(kindOf(P, "fee")));
  if (kindOf([...T, ...P], "refund").length) two("Fees refunded", -tot(kindOf(T, "refund")), -tot(kindOf(P, "refund")));
  const cats = (a, b) => [...new Set([...byKey(a, t => t.category), ...byKey(b, t => t.category)].map(x => x[0]))], sum = (L, k) => tot(L.filter(t => (t.category || "(not recorded)") === k));
  cats(kindOf(T, "income"), kindOf(P, "income")).forEach(k => two(esc(k), sum(kindOf(T, "income"), k), sum(kindOf(P, "income"), k)));
  two("Total income", earned(T), earned(P), true);
  cats(E, PE).forEach(k => two(esc(k), sum(E, k), sum(PE, k)));
  two("Total expenses", tot(E), tot(PE), true);
  two("Surplus (income minus expenses)", earned(T) - tot(E), earned(P) - tot(PE), true);
  const inn = tot(kindOf(T, "in")), out = tot(kindOf(T, "out")), left = earned(T) - tot(E);
  return `<div class="grid kpis">${kpiD(c, "Income", big(earned(T)), earned(T), earned(P))}${kpiD(c, "Expenses", big(tot(E)), tot(E), tot(PE), { lowerBetter: true })}${kpiD(c, left < 0 ? "Shortfall" : "Surplus", big(left), null, null, { hint: left > 0 && earned(T) > 0 ? `${pct(left, earned(T))} of the income` : "" })}${kpiD(c, "Fees refunded", big(tot(kindOf(T, "refund"))), null, null)}</div>
    ${card("Income and expenses", mtbl(["", "This period", ...(c.hasPrev ? [`The ${esc(c.prevLabel)}`, "Difference"] : [])], rows), inn || out ? `Not included, because it is neither income nor expense: ${[inn && `${showC(inn)} deposited from outside`, out && `${showC(out)} taken out by the owner`].filter(Boolean).join(", ")}.` : "Counted on the day the money was received or paid.")}
    ${card("Income and expenses by month", moneyChart(M, [{ name: "Income", color: "var(--s1)", values: M.map(m => earned(of(m))) }, { name: "Expenses", color: "var(--s2)", values: M.map(m => tot(kindOf(of(m), "expense"))) }], "Income and expenses by month") +
      mtbl(["Month", "Fees", "Other income", "Expenses", "Surplus"], M.map(m => { const L = of(m), e = tot(kindOf(L, "expense")); return [monthName(m), amt(feeNet(L)), amt(tot(kindOf(L, "income"))), amt(e), amt(earned(L) - e, true)]; })), monthsNote(c, M))}`;
}

/* ---------- 2. fees collected ---------- */
function repFeesIn(c){
  const cls = mrOn("feecol", "mr_cls"), all = inAcc(kindOf(txns(), "fee", "refund"), mrAcc("feecol")).filter(t => !cls || clsOf(t) === cls);
  const T = all.filter(t => c.inR(t.date)).sort(newest), P = all.filter(t => c.inP(t.date)), F = kindOf(T, "fee"), R = kindOf(T, "refund"), M = monthsFor(c), of = m => all.filter(t => t.date.slice(0, 7) === m);
  // what the receipts were for; a receipt without amounts on its lines counts as one
  const what = new Map(), add = (k, n) => what.set(k, (what.get(k) || 0) + n);
  F.forEach(t => { const I = (t.items || []).filter(i => i.amount); if (I.length) I.forEach(i => add(i.name, cents(i.amount))); else add("Not split on the receipt", cents(t.amount)); });
  const classes = [...groupBy(T, clsOf).entries()].map(([k, L]) => [esc(k), String(new Set(kindOf(L, "fee").map(t => t.studentId)).size), String(kindOf(L, "fee").length), amt(tot(kindOf(L, "fee"))), amt(tot(kindOf(L, "refund"))), amt(feeNet(L), true)]).sort((a, b) => b[5].c - a[5].c);
  return `<div class="grid kpis">${kpiD(c, "Collected", big(tot(F)), tot(F), tot(kindOf(P, "fee")))}${kpiD(c, "Refunded", big(tot(R)), tot(R), tot(kindOf(P, "refund")), { lowerBetter: true })}${kpiD(c, "Receipts", F.length, F.length, kindOf(P, "fee").length)}${kpiD(c, "Students who paid", new Set(F.map(t => t.studentId)).size, null, null)}</div>
    ${card("Collected by month", moneyChart(M, [{ name: "Fees", color: "var(--s1)", values: M.map(m => feeNet(of(m))) }], "Fees collected by month") + mtbl(["Month", "Receipts", "Collected", "Refunded", "Net"], M.map(m => { const L = of(m); return [monthName(m), String(kindOf(L, "fee").length), amt(tot(kindOf(L, "fee"))), amt(tot(kindOf(L, "refund"))), amt(feeNet(L), true)]; })), monthsNote(c, M))}
    ${card("By class", mtbl(["Class", "Students", "Receipts", "Collected", "Refunded", "Net"], classes))}
    <div class="grid two" style="margin-top:14px">${card("How it was paid", moneyBars(byKey(F, t => t.method)))}
    ${card("What it was for", mtbl(["Month or fee", "Collected"], [...what].sort((a, b) => b[1] - a[1]).map(([k, n]) => [esc(k), amt(n)]), ["<b>Total</b>", amt(tot(F), true)]), "Taken from the lines on the receipts, before refunds.")}</div>
    ${card(`All receipts and refunds (${T.length})`, mtbl(["Date", "Number", "Student", "Class", "For", "How", "Account", "Amount"], T.map(t => [fmtDate(t.date), goTxn(t, t.receiptNo || "Open"), esc(whoOf(t)), esc(clsOf(t)), esc(t.type === "refund" ? `Refund: ${t.reason || ""}` : (t.items || []).map(i => i.name).filter(Boolean).join(", ") || t.desc || ""), esc(t.method), esc(accName(t.accountId)), amt(t.type === "refund" ? -cents(t.amount) : cents(t.amount))]), ["<b>Net</b>", "", "", "", "", "", "", amt(feeNet(T), true)]))}`;
}

/* ---------- 3. fees due (always as of today) ---------- */
const AGES = [[30, "1–30 days"], [60, "31–60 days"], [90, "61–90 days"], [Infinity, "More than 90 days"]];
function repFeesDue(c){
  const cls = mrOn("feedue", "mr_cls"), S = recsOf("student").filter(s => !cls || s.cls === cls).map(s => ({ s, f: feeOf(s.id), L: openLines(s.id) })), W = S.filter(x => x.f.bills.length), owe = W.filter(x => x.f.balance > 0).sort((a, b) => b.f.overdue - a.f.overdue || b.f.balance - a.f.balance || a.s.name.localeCompare(b.s.name));
  const sum = (L, k) => L.reduce((n, x) => n + x.f[k], 0), bal = L => L.reduce((n, x) => n + Math.max(0, x.f.balance), 0), disc = x => sumC(x.f.bills, b => Math.min(cents(b.discount), sumC(b.lines, l => l.amount)) / 100);
  // the overdue amount of each student, spread over the late fees from the oldest on, so the ages add up to the same total
  const age = new Map(), months = new Map();
  owe.forEach(x => { let r = x.f.overdue, last = ""; const put = (k, n) => { const a = age.get(k) || { n: 0, who: new Set() }; a.n += n; a.who.add(x.s.id); age.set(k, a); };
    x.L.filter(l => l.left > 0 && (!l.due || l.due < c.t)).forEach(l => { const n = Math.min(l.left, r); last = l.due ? AGES.find(a => daysBetween(l.due, c.t) <= a[0])[1] : "No due date"; if (n > 0) put(last, n); r -= n; }); if (r > 0) put(last || "No due date", r); });
  W.forEach(x => x.L.forEach(l => { const k = l.due ? l.due.slice(0, 7) : "", m = months.get(k) || { amt: 0, left: 0, n: new Set() }; m.amt += l.amt; m.left += l.left; if (l.left > 0) m.n.add(x.s.id); months.set(k, m); }));
  const late = sum(W, "overdue"), net = sum(W, "net"), paid = sum(W, "paid"), none = S.filter(x => isIn(x.s) && !x.f.bills.length), D = W.filter(x => disc(x) > 0), oldest = x => (x.L.find(l => l.left > 0 && l.due && l.due < c.t) || {}).due;
  return `<div class="grid kpis">${kpiD(c, "Fees agreed", big(net), null, null, { hint: `${W.length} student${W.length === 1 ? "" : "s"}` })}${kpiD(c, "Paid", big(paid), null, null, { hint: net ? `${pct(paid, net)} of the fees` : "" })}${kpiD(c, "Still owed", big(bal(W)), null, null, { hint: `${owe.length} student${owe.length === 1 ? "" : "s"}` })}${kpiD(c, "Overdue", big(late), null, null, { hint: `${W.filter(x => x.f.overdue > 0).length} students` })}</div>
    ${none.length ? `<div class="note" style="margin:14px 0">${none.length} student${none.length === 1 ? " has" : "s have"} no fees set, so nothing is counted for them: ${none.slice(0, 8).map(x => goStu(x.s)).join(", ")}${none.length > 8 ? ` and ${none.length - 8} more` : ""}.</div>` : ""}
    ${card("How long it is overdue", mtbl(["Overdue for", "Students", "Amount"], [...AGES.map(a => a[1]), "No due date"].filter(k => k !== "No due date" || age.has(k)).map(k => { const a = age.get(k) || { n: 0, who: new Set() }; return [k, String(a.who.size), amt(a.n)]; }), ["<b>Total</b>", "", amt(late, true)]))}
    ${card("By class", mtbl(["Class", "Students", "Fees", "Paid", "Owed", "Overdue"], [...groupBy(W, x => x.s.cls).entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([k, L]) => [esc(k), String(L.length), amt(sum(L, "net")), amt(sum(L, "paid")), amt(bal(L)), amt(sum(L, "overdue"), true)])))}
    ${card("By month the fee is due", mtbl(["Due in", "Fees", "Paid or discounted", "Open", "Students who owe"], [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([k, m]) => [k ? monthName(k) : "No due date", amt(m.amt), amt(m.amt - m.left), amt(m.left, true), String(m.n.size)])))}
    ${card(`Who owes fees (${owe.length})`, mtbl(["Student", "Class", "Parent", ...(can("stuContact") ? ["Phone"] : []), "Fees", "Paid", "Owed", "Overdue", "Oldest due"], owe.map(x => [goStu(x.s), esc(x.s.cls), esc(x.s.parent), ...(can("stuContact") ? [esc(x.s.phone ? fmtPhone(x.s.phone) : "")] : []), amt(x.f.net), amt(x.f.paid), amt(x.f.balance), amt(x.f.overdue, true), oldest(x) ? fmtDate(oldest(x)) : ""])))}
    ${D.length ? card(`Discounts (${D.length})`, mtbl(["Student", "Class", "Reason", "Discount"], D.map(x => [goStu(x.s), esc(x.s.cls), esc(x.f.bills.map(b => b.discountNote).filter(Boolean).join(", ")), amt(disc(x))]), ["<b>Total</b>", "", "", amt(D.reduce((n, x) => n + disc(x), 0), true)])) : ""}`;
}

/* ---------- 4. expenses ---------- */
function repSpending(c){
  const all = inAcc(kindOf(txns(), "expense"), mrAcc("spending")), T = all.filter(t => c.inR(t.date)).sort(newest), P = all.filter(t => c.inP(t.date)), M = monthsFor(c), cat = byKey(T, t => t.category), of = m => all.filter(t => t.date.slice(0, 7) === m);
  const pay = T.filter(t => t.staffId || t.hiddenStaff), cats = [...new Set([...cat, ...byKey(P, t => t.category)].map(x => x[0]))], was = k => tot(P.filter(t => (t.category || "(not recorded)") === k));
  const people = byKey(T.filter(t => t.staffId || t.forStaff), t => t.staffId ? whoOf(t) : nowName(t.forStaff, t.forStaffName)), top = cat.slice(0, 5).map(x => x[0]);
  return `<div class="grid kpis">${kpiD(c, "Spent", big(tot(T)), tot(T), tot(P), { lowerBetter: true })}${kpiD(c, "Payments", T.length, T.length, P.length, { lowerBetter: true })}${kpiD(c, "Salaries", big(tot(pay)), null, null, { hint: tot(T) ? `${pct(tot(pay), tot(T))} of all expenses` : "" })}${kpiD(c, "Largest category", cat.length ? esc(cat[0][0]) : "—", null, null, { hint: cat.length ? showC(cat[0][1]) : "" })}</div>
    ${card("By category", moneyBars(cat.map(x => x.slice(0, 2))) + mtbl(["Category", "Payments", "This period", ...(c.hasPrev ? [`The ${esc(c.prevLabel)}`, "Difference"] : [])], cats.map(k => { const x = cat.find(y => y[0] === k), n = x ? x[1] : 0; return [esc(k), String(x ? x[2].length : 0), amt(n, true), ...(c.hasPrev ? [amt(was(k)), amt(n - was(k))] : [])]; }), ["<b>Total</b>", String(T.length), amt(tot(T), true), ...(c.hasPrev ? [amt(tot(P), true), amt(tot(T) - tot(P), true)] : [])]))}
    ${card("By month", moneyChart(M, [{ name: "Expenses", color: "var(--s2)", values: M.map(m => tot(of(m))) }], "Expenses by month") + mtbl(["Month", ...top.map(esc), "Everything else", "Total"], M.map(m => { const L = of(m), v = top.map(k => tot(L.filter(t => (t.category || "(not recorded)") === k))); return [monthName(m), ...v.map(n => amt(n)), amt(tot(L) - v.reduce((a, b) => a + b, 0)), amt(tot(L), true)]; })), monthsNote(c, M))}
    <div class="grid two" style="margin-top:14px">${card("Paid to", mtbl(["Name", "Payments", "Amount"], byKey(T, whoOf).slice(0, 15).map(([k, n, L]) => [esc(k), String(L.length), amt(n)])), "The 15 largest.")}
    ${card("By staff member", mtbl(["Name", "Salary", "Other expenses", "Total"], people.map(([k, n, L]) => [esc(k), amt(tot(L.filter(t => t.staffId))), amt(tot(L.filter(t => !t.staffId))), amt(n, true)])), can("salary") ? "Salaries, and expenses entered for a staff member." : "Your role can't see who was paid a salary, so only other expenses are listed.")}</div>
    ${card(`All expenses (${T.length})`, mtbl(["Date", "Number", "Category", "Paid to", "For staff member", "Details", "How", "Account", "Amount"], T.map(t => [fmtDate(t.date), goTxn(t, t.receiptNo || "Open"), esc(t.category), esc(whoOf(t)), esc(nowName(t.forStaff, t.forStaffName)), esc([t.forMonth && monthName(t.forMonth), ...(t.items || []).map(i => i.name), t.desc, t.ref].filter(Boolean).join(", ")), esc(t.method), esc(accName(t.accountId)), amt(cents(t.amount))]), ["<b>Total</b>", "", "", "", "", "", "", "", amt(tot(T), true)]))}`;
}

/* ---------- 5. accounts ---------- */
function repAccounts(c){
  const one = mrAcc("accounts"), A = recsOf("account").filter(a => one ? a.id === one : true), T = txns().filter(t => c.inR(t.date)), before = addDays(c.from, -1), M = monthsFor(c), V = recsOf("txn").filter(t => t.voided && c.inR(t.date) && (!one || t.accountId === one || t.toAccountId === one)).sort(newest);
  const mv = (id, f) => T.filter(f).reduce((n, t) => n + effectC(t, id), 0), rows = A.map(a => { const open = balanceC(a.id, before), inn = mv(a.id, t => ["fee", "income"].includes(t.type)), out = mv(a.id, t => ["expense", "refund"].includes(t.type)), own = mv(a.id, t => t.type === "in" || t.type === "out"), trans = mv(a.id, t => t.type === "transfer"); return { a, open, inn, out, own, trans, close: open + inn + out + own + trans }; });
  const sum = k => rows.reduce((n, r) => n + r[k], 0), end = m => isoOf(new Date(+m.slice(0, 4), +m.slice(5), 0)), L = T.filter(t => ["transfer", "in", "out"].includes(t.type) && (!one || t.accountId === one || t.toAccountId === one)).sort(newest);
  // cash closing day by day, for periods of up to two months
  const days = c.span <= 62 && ui.rep !== "all" ? [...new Set(T.filter(t => A.some(a => effectC(t, a.id))).map(t => t.date))].sort() : [], eff = t => A.reduce((n, a) => n + effectC(t, a.id), 0);
  let run = sum("open"); const D = days.map(d => { const X = T.filter(t => t.date === d).map(eff), i = X.filter(n => n > 0).reduce((a, b) => a + b, 0), o = X.filter(n => n < 0).reduce((a, b) => a + b, 0), open = run; run += i + o; return [fmtDate(d), amt(open), amt(i), amt(-o), amt(run, true)]; });
  return `<div class="grid kpis">${kpiD(c, "At the start", big(sum("open")), null, null)}${kpiD(c, "Came in", big(sum("inn")), null, null, { hint: "Fees and other income" })}${kpiD(c, "Went out", big(-sum("out")), null, null, { hint: "Expenses and refunds" })}${kpiD(c, "At the end", big(sum("close")), null, null)}</div>
    ${card("Each account", mtbl(["Account", "Type", "At the start", "Came in", "Went out", "Owner in / out", "Moved between accounts", "At the end"], rows.map(r => [esc(r.a.name) + (r.a.closed ? ` <span class="tag">Closed</span>` : ""), esc(r.a.accType), amt(r.open), amt(r.inn), amt(-r.out), amt(r.own), amt(r.trans), amt(r.close, true)]), ["<b>Total</b>", "", amt(sum("open"), true), amt(sum("inn"), true), amt(-sum("out"), true), amt(sum("own"), true), amt(sum("trans"), true), amt(sum("close"), true)]), "Compare “At the end” with the cash you count and with the bank statement.")}
    ${card("Balance at the end of each month", mtbl(["Month", ...A.map(a => esc(a.name)), ...(A.length > 1 ? ["Total"] : [])], M.map(m => { const v = A.map(a => balanceC(a.id, end(m))); return [monthName(m), ...v.map(n => amt(n)), ...(A.length > 1 ? [amt(v.reduce((a, b) => a + b, 0), true)] : [])]; })), monthsNote(c, M))}
    ${D.length ? card("Day by day", mtbl(["Date", "At the start", "In", "Out", "At the end"], D), "Only days with payments. Money moved between two of the accounts shown does not change the total.") : ""}
    ${L.length ? card(`Deposits, withdrawals and transfers (${L.length})`, mtbl(["Date", "Number", "What", "From", "To", "Details", "Amount"], L.map(t => [fmtDate(t.date), goTxn(t, t.receiptNo || "Open"), esc(TXN_LABEL[t.type]), t.type === "in" ? "Outside" : esc(accName(t.accountId)), t.type === "in" ? esc(accName(t.accountId)) : t.type === "out" ? "Owner" : esc(accName(t.toAccountId)), esc([t.desc, t.ref].filter(Boolean).join(", ")), amt(cents(t.amount))]))) : ""}
    ${V.length ? card(`Cancelled payments (${V.length})`, mtbl(["Date", "Number", "What", "Name", "Reason", "Cancelled by", "Amount"], V.map(t => [fmtDate(t.date), goTxn(t, t.receiptNo || "Open"), esc(TXN_LABEL[t.type]), esc(whoOf(t)), esc(t.voidReason), esc(t.voidedBy), amt(cents(t.amount))])), "These are not counted in any figure above.") : ""}`;
}
Object.assign(REPORTS, Object.fromEntries(Object.entries({ profit: repProfit, feecol: repFeesIn, feedue: repFeesDue, spending: repSpending, accounts: repAccounts }).map(([k, f]) => [k, c => recsOf("account").length || recsOf("bill").length ? f(moneyCtx(k, c)) : `<div class="empty">No fees or payments yet. Set up the accounts on the Money page first.</div>`])));
