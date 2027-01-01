"use strict";
/* =====================================================================
   SCHOOL: students, teachers & staff, fees and money accounts.
   Every record lives in db.recs as { id, kind, updatedAt, … }:
     student · staff · feeplan (fees of a class) · bill (one student's fees for one year)
     account (cash, bank…) · txn (every payment in, out or between accounts)
   Payments are corrected, cancelled or deleted only with a reason and a typed confirmation; the server checks the same.
   ===================================================================== */
// button → permission it needs (access.js)
const SCHOOL_NEEDS = { "stu-new": "stuAdd", enrol: "stuAdd", "stu-edit": "stuEdit", "stu-import": "stuImport", "stu-template": "stuImport", "stu-export": "stuExport", "sta-new": "staffAdd", "sta-edit": "staffEdit",
  "mf-open": "feeSet", "bill-edit": "feeSet", "bill-all": "feeSet", "plan-edit": "planEdit", "plan-del": "planEdit", "acc-setup": "accEdit", "acc-edit": "accEdit", "acc-del": "accEdit", "bill-del": "feeSet", "acc-book": "accView", "txn-void": "payVoid", "txn-edit": "payEdit", "txn-split": "payEdit", "txn-del": "payDelete", "book-export": "moneyExport" };
const PAY_NEEDS = { fee: "feeAdd", refund: "refund", expense: "expAdd", income: "incomeAdd", deposit: "transfer", withdraw: "transfer" };
const canPay = (type, staff) => can(PAY_NEEDS[type]) && (!staff || can("salary"));
const cameIn = t => ["fee", "income", "in"].includes(t.type) || (t.type === "transfer" && !!ui.mo_acc && t.toAccountId === ui.mo_acc);   // which column a cancelled payment is shown in
const TXN_LABEL = { fee: "School fee", income: "Other income", expense: "Expense", refund: "Fee refund", transfer: "Between accounts", in: "Deposit from outside", out: "Withdrawal by owner" };
const METHODS = ["Cash", "Bank transfer", "Card", "Cheque", "Online"];
const ACC_TYPES = ["Cash", "Bank", "Other"];
const STAFF_TYPES = ["Teacher", "Admin", "Office", "Reception", "Accountant", "Salesman", "HR", "Driver", "Support"];

/* ===== SAME IN Code.gs AND school.js (tests.html compares them): voucher numbers and the wording of the activity log ===== */
const VNO_ = { fee: 'R', refund: 'RF', expense: 'PV', income: 'RV', transfer: 'CV' };
const VTYPED_ = /^[A-Za-z0-9][A-Za-z0-9 \/._-]{0,29}$/;
const vKind_ = t => t === 'in' || t === 'out' ? 'transfer' : t;
const vMode_ = v => ['auto', 'hand'].indexOf((v || {}).numMode) >= 0 ? v.numMode : 'both';
function vPrefix_(v, type) {
  const k = vKind_(type), p = String(((v || {}).prefix || {})[k] || '').trim(), q = /^[A-Za-z0-9][A-Za-z0-9\/._-]{0,14}$/.test(p) ? p : VNO_[k];
  return /[\/._-]$/.test(q) ? q : q + '-';
}
// knows every number in use (R-12 and R-00012 are the same number) and gives the next free one
function vCounter_(v, nos) {
  const used = new Set(), max = {}, key = x => String(x || '').trim().toUpperCase().replace(/(^|\D)0+(?=\d+$)/, '$1');
  const count = (p, x) => { const d = x.indexOf(p) === 0 ? x.slice(p.length) : ''; if (/^\d{1,7}$/.test(d)) max[p] = Math.max(max[p], +d); };
  const c = {
    has: x => used.has(key(x)),
    add: x => { x = key(x); if (!x || used.has(x)) return; used.add(x); Object.keys(max).forEach(p => count(p, x)); },
    next: type => {
      const p0 = vPrefix_(v, type), p = p0.toUpperCase(), from = Math.min(9999999, Math.floor(Number(((v || {}).start || {})[vKind_(type)]) || 1));
      if (max[p] == null) { max[p] = 0; used.forEach(x => count(p, x)); }
      let n = Math.max(max[p] + 1, from); while (c.has(p + n)) n++;
      return p0 + String(n).padStart(5, '0');
    }
  };
  nos.forEach(c.add);
  return c;
}
const LOG_FIELDS_ = {
  lead: { date: 'Enquiry date', name: 'Name', phone: 'Phone', email: 'Email', location: 'Area', type: 'Type', children: 'Children', academicYear: 'Academic year', source: 'Source', campaign: 'Campaign', transport: 'Transport', sibling: 'Sibling at school', siblingInfo: 'Sibling details',
    stage: 'Stage', lostReason: 'Lost reason', assignedTo: 'Assigned to', nextFollowUp: 'Next follow-up', visitDate: 'Visit date', visitTime: 'Visit time', assessmentDate: 'Assessment', feePaidDate: 'Fee paid on', feeAmount: 'Fee amount', docs: 'Documents', notes: 'Notes' },
  student: { name: 'Name', contacts: 'Parents and guardians', cls: 'Class', section: 'Section', admissionNo: 'Admission no.', joined: 'Since', dob: 'Date of birth', parent: 'Parent', phone: 'Phone', email: 'Email', location: 'Area', transport: 'Transport', status: 'Status', leftDate: 'Left on', notes: 'Notes' },
  staff: { name: 'Name', staffType: 'Role', subjects: 'Subjects', classes: 'Classes', joined: 'Since', phone: 'Phone', email: 'Email', status: 'Status', leftDate: 'Left on', salary: 'Salary', login: 'Login', homeOf: 'Class teacher of', workIn: 'Work starts', workOut: 'Work ends', workDays: 'Working days', notes: 'Notes' },
  txn: { who: 'Name', payer: 'Payer', amount: 'Amount', date: 'Date', method: 'Method', accountName: 'Account', toName: 'To account', ref: 'Reference', category: 'Category', forStaffName: 'Staff member', forMonth: 'Month', items: 'Details', desc: 'Description', reason: 'Reason', note: 'Note' },
  leave: { ltype: 'Type', from: 'From', to: 'To', half: 'Half day', status: 'Status', reason: 'Reason', answer: 'Answer' }, event: { title: 'Title', etype: 'Type', date: 'From', to: 'To', classes: 'Classes', asDay: 'Timetable of' },
  assess: { title: 'Title', etype: 'Type', subject: 'Subject', term: 'Term', date: 'Date', from: 'From', to: 'To', how: 'Graded in', max: 'Highest marks', weight: 'Weight', note: 'Note' }, extra: { cls: 'Class', section: 'Section', subject: 'Subject', n: 'Teacher', date: 'Date', from: 'From', to: 'To', until: 'Every week until', skip: 'Left out', note: 'Note' },
  circular: { title: 'Title', date: 'Date', classes: 'Classes', text: 'Text', fileName: 'File' },
  stock: { name: 'Item', group: 'Group', size: 'Size', open: 'Counted at the start', given0: 'Given out before', low: 'Warn at', price: 'Price', closed: 'No longer used', note: 'Note' }, smove: { itemName: 'Item', type: 'Kind', qty: 'Pieces', date: 'Date', who: 'For', note: 'Note' },
  order: { supplier: 'Supplier', phone: 'Phone', no: 'Order no.', date: 'Ordered on', expected: 'Expected on', lines: 'Items', cancelled: 'Cancelled', cancelWhy: 'Reason', note: 'Note' },
  feeplan: { lines: 'Fees' }, bill: { lines: 'Fees', discount: 'Discount', discountNote: 'Discount reason', skip: 'Months without a fee' }, account: { name: 'Name', accType: 'Type', opening: 'Opening balance', closed: 'Closed' }
};
const clipT_ = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
// 2026-12-18 -> 18 Dec 2026
const dayT_ = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(s)); return m && m[2] > 0 && m[2] < 13 ? Number(m[3]) + ' ' + 'JanFebMarAprMayJunJulAugSepOctNovDec'.substr(m[2] * 3 - 3, 3) + ' ' + m[1] : String(s); };
function logText_(v) {
  if (v == null || v === false || v === 0 || v === '') return '';
  if (v === true) return 'yes';
  if (Array.isArray(v)) return v.map(x => x && typeof x === 'object' ? [x.rel, x.name || x.email, x.phone, x.wa && 'WhatsApp ' + x.wa, x.rel && x.name && x.email, x.cls && '(' + x.cls + ')', x.amount, x.disc && 'minus ' + x.disc + ' discount (' + (x.why || 'no reason') + ')', x.other && '(not school fees)', x.size && 'size ' + x.size, x.qty && '×' + x.qty, x.price && 'at ' + x.price, x.due && 'due ' + dayT_(x.due), x.month, x.freq].filter(Boolean).join(' ') : String(x)).filter(String).join(', ');
  if (typeof v === 'object') return Object.keys(v).filter(k => v[k]).map(k => v[k] === true ? k : k + ' ' + logText_(v[k])).join(', ');
  return dayT_(v);
}
const logStep_ = (label, a, b) => label + ': ' + (clipT_(dayT_(a == null ? '' : a), 120) || 'empty') + ' → ' + (clipT_(dayT_(b == null ? '' : b), 120) || 'empty');
// "Class: KG1 → KG2; Section: empty → B" for the fields that differ
function logDiff_(kind, a, b, only) {
  const F = LOG_FIELDS_[kind] || {};
  return Object.keys(F).filter(f => !only || only(f)).map(f => { const x = logText_((a || {})[f]), y = logText_((b || {})[f]); return x === y ? '' : logStep_(F[f], x, y); }).filter(String).join('; ');
}
const logMoney_ = (cur, n) => { n = Math.round(Number(n) * 100) / 100 || 0; return ((cur || '') + ' ' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })).trim(); };
const MONEY_LOG_ = { fee: 'Money in: school fee', income: 'Money in: other income', 'in': 'Money in: from outside', expense: 'Money out: expense', refund: 'Money out: fee refund', out: 'Money out: to the owner', transfer: 'Money moved between accounts' };
const txnPerm_ = t => t.staffId ? 'salary' : t.type === 'fee' || t.type === 'refund' ? 'feesView|accView' : t.type === 'expense' ? 'expView|accView' : 'accView';
const txnText_ = (t, cur) => [t.receiptNo, logMoney_(cur, t.amount), t.who, t.payer && t.payer !== t.who && 'payer ' + t.payer, [t.accountName, t.toName].filter(Boolean).join(' → '), t.method, [t.category, t.forMonth].filter(Boolean).join(' '), 'dated ' + dayT_(t.date), t.ref && 'ref. ' + t.ref, t.reason && 'reason: ' + t.reason,
  t.forStaffName && 'for ' + t.forStaffName, logText_(t.items), t.desc, t.note && 'note: ' + t.note].filter(Boolean).map(x => clipT_(x, 200)).join(' · ');
// attendance, leave, calendar and timetable; the id of a class is "KG1|A" (class|section)
const slug_ = s => String(s).replace(/[^A-Za-z0-9]/g, c => c === ' ' ? '_' : '~' + c.charCodeAt(0).toString(36));
const grp_ = x => String(x.cls || '') + '|' + String(x.section || '').trim().toUpperCase();
const grpName_ = g => String(g).split('|').filter(Boolean).join(' ');
const WDAY_ = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_KINDS_ = { att: 'attView', satt: 'sattView', leave: 'leaveView', event: 'attView|sattView|leaveView|ttView', tt: 'ttView', sub: 'ttView', subject: 'ttView', syl: 'sylView', issue: 'itemView', assess: 'examView', extra: 'ttView', stock: 'stockView', smove: 'stockView', order: 'stockView', pend: '' };
// entries of anyone but the Admin in these lists wait (kind "pend") until the Admin approves them
const HELD_ = { txn: 1, bill: 1, feeplan: 1, account: 1, stock: 1, smove: 1, order: 1 };
const heldPerm_ = (k, r) => k === 'txn' ? txnPerm_(r) : ({ bill: 'feesView', feeplan: 'feesView', account: 'accView' })[k] || 'stockView';
const SMOVE_ = { 'in': 'Added to stock', out: 'Given out', lost: 'Damaged or lost', count: 'Count corrected' };
const itemName_ = x => x.name + (x.size ? ', size ' + x.size : '');
const heldText_ = (k, r, cur) => k === 'txn' ? (MONEY_LOG_[r.type] || 'Payment') + ' · ' + txnText_(r, cur) : k === 'bill' ? 'Fees of ' + r.who + ', ' + r.year + ' · total ' + logMoney_(cur, (r.lines || []).reduce((n, l) => n + Number(l.amount || 0) - Number(l.disc || 0), 0) - Number(r.discount || 0)) : k === 'feeplan' ? 'Fee structure ' + r.cls + ', ' + r.year : k === 'account' ? 'Account ' + r.name : dayName_(k, r);
const dayName_ = (k, x) => k === 'stock' ? 'Stock item ' + itemName_(x) : k === 'smove' ? SMOVE_[x.type] + ': ' + x.qty + ' × ' + x.itemName + ', ' + dayT_(x.date) : k === 'order' ? 'Order from ' + x.supplier + ', ' + dayT_(x.date) + (x.no ? ', no. ' + x.no : '') : k === 'pend' ? x.text || 'Entry for approval' : k === 'leave' ? 'Leave of ' + x.name + ', ' + dayT_(x.from) + (x.to !== x.from ? ' to ' + dayT_(x.to) : '') : k === 'event' ? x.title + ', ' + dayT_(x.date) : k === 'tt' ? 'Timetable of ' + (x.staffId ? x.name : grpName_(grp_(x))) : k === 'sub' ? 'Substitute ' + (x.toName || 'self-study') + ' for ' + x.offName + ', ' + grpName_(grp_(x)) + ', ' + dayT_(x.date) + ', lesson ' + x.les : k === 'subject' ? 'Subject ' + x.name : k === 'syl' ? 'Syllabus of ' + grpName_(grp_(x)) + ', ' + x.subject + ', ' + x.year : k === 'assess' ? [x.etype + ' ' + x.title, grpName_(grp_(x)), x.subject].filter(Boolean).join(', ') : k === 'extra' ? 'Extra class ' + grpName_(grp_(x)) + ', ' + x.subject + ', ' + dayT_(x.date) : k === 'att' ? 'Attendance of ' + grpName_(grp_(x)) + ', ' + dayT_(x.date) : k === 'satt' ? 'Staff attendance, ' + dayT_(x.date) : '';
function dayLogs_(k, a, b) {
  const one = (type, details, perm) => [{ type: type, details: details, perm: perm || DAY_KINDS_[k] }];
  if (k === 'att' || k === 'satt') {
    const who = k === 'att' ? grpName_(grp_(b)) : 'Staff', say = x => x.away || (k === 'att' ? 'everyone present' : 'everyone here');
    if (a && a.away === b.away && String(a.roll) === String(b.roll)) return [];
    return one((k === 'att' ? 'Attendance' : 'Staff attendance') + (a ? ' changed' : ' saved'), who + ', ' + dayT_(b.date) + ' · ' + (a ? logStep_('Away or late', say(a), say(b)) : clipT_(say(b), 600)));
  }
  if (k === 'leave') { const p = b.who === 'student' ? 'attView' : 'leaveView', d = logDiff_(k, a, b); return a && !d ? [] : one('Leave ' + (a ? 'changed' : 'added'), b.name + ' · ' + (a ? d : [b.ltype, dayT_(b.from) + (b.to !== b.from ? ' to ' + dayT_(b.to) : ''), b.half && 'half day', b.status].filter(Boolean).join(' · ')), p); }
  if (k === 'event') { const d = logDiff_(k, a, b); return a && !d ? [] : one('Calendar ' + (a ? 'changed' : 'added'), a ? b.title + ' · ' + d : [b.etype, b.title, dayT_(b.date) + (b.to !== b.date ? ' to ' + dayT_(b.to) : '')].join(' · ')); }
  if (k === 'sub') { const t = x => x.toId ? x.toName : 'no teacher, self-study'; return a && a.toId === b.toId && a.offId === b.offId ? [] : one('Substitute ' + (a ? 'changed' : 'set'), grpName_(grp_(b)) + ', ' + dayT_(b.date) + ', lesson ' + b.les + ' · ' + b.subj + ' · ' + b.offName + ' → ' + t(b) + (a ? ' (was ' + t(a) + ')' : '')); }
  if (k === 'subject') { const t = x => x ? (x.n || 'no teacher yet') + (x.w ? ', ' + x.w + ' lessons' : '') : 'not taught', A = (a || {}).groups || {}, B = b.groups || {}, d = Object.keys(Object.assign({}, A, B)).filter(g => t(A[g]) !== t(B[g])).map(g => grpName_(g) + ': ' + (a ? t(A[g]) + ' → ' : '') + t(B[g])); if (a && a.name !== b.name) d.unshift('name ' + a.name + ' → ' + b.name); return a && !d.length ? [] : one('Subject ' + (a ? 'changed' : 'added'), b.name + (d.length ? ' · ' + clipT_(d.join('; '), 1000) : '')); }
  if (k === 'syl') { const A = (a || {}).units || {}, B = b.units || {}, st = { doing: 'in progress', done: 'done' }, d = Object.keys(Object.assign({}, A, B)).map(u => !A[u] ? 'added ' + B[u].title : !B[u] ? 'removed ' + A[u].title : A[u].s !== B[u].s ? B[u].title + ' → ' + (st[B[u].s] || 'not started') : A[u].title !== B[u].title || A[u].to !== B[u].to || A[u].term !== B[u].term || A[u].note !== B[u].note || A[u].done !== B[u].done ? 'changed ' + B[u].title : '').filter(Boolean); return a && !d.length ? [] : one('Syllabus ' + (a ? 'changed' : 'added'), [grpName_(grp_(b)), b.subject, b.year].join(', ') + (d.length ? ' · ' + clipT_(d.join('; '), 1000) : '')); }
  if (k === 'issue') { const t = x => !x ? 'not given' : ({ given: 'given', part: 'partly given', none: 'not needed' })[x.s] + (x.q > 1 ? ' ×' + x.q : '') + (x.date ? ' ' + dayT_(x.date) : '') + (x.size ? ', ' + x.size : '') + (x.n ? ', ' + x.n : ''), A = (a || {}).items || {}, B = b.items || {}, d = Object.keys(Object.assign({}, A, B)).filter(i => t(A[i]) !== t(B[i])).map(i => i + ': ' + (A[i] ? t(A[i]) + ' → ' : '') + t(B[i])); return d.length ? one('Items given', b.name + ' · ' + clipT_(d.join('; '), 1000)) : []; }
  if (k === 'assess') { const t = x => !x ? 'empty' : (x.a ? 'absent' : x.g || (x.m === 0 || x.m ? x.m + (b.max ? '/' + b.max : '') : 'empty')) + (x.n ? ' (' + x.n + ')' : ''), A = (a || {}).marks || {}, B = b.marks || {}, d = Object.keys(Object.assign({}, A, B)).filter(i => t(A[i]) !== t(B[i])).map(i => ((B[i] || A[i]).nm || 'Student') + ': ' + (A[i] ? t(A[i]) + ' → ' : '') + t(B[i])), h = a ? logDiff_(k, a, b) : '', out = []; if (!a || h) out.push(one('Exam ' + (a ? 'changed' : 'added'), dayName_(k, b) + (h ? ' · ' + h : ', ' + dayT_(b.date)))[0]); if (d.length) out.push(one('Exam marks saved', dayName_(k, b) + ' · ' + clipT_(d.join('; '), 1500))[0]); return out; }
  if (k === 'stock' || k === 'smove') { const d = logDiff_(k, a, b); return a && !d ? [] : one('Stock ' + (k === 'stock' ? 'item' : 'entry') + (a ? ' changed' : ' added'), dayName_(k, b) + (a || k === 'stock' ? ' · ' + d : [b.who && 'for ' + b.who, b.note].filter(Boolean).map(x => ' · ' + clipT_(x, 200)).join(''))); }
  if (k === 'order') {
    const nm = i => { const l = (b.lines || []).concat((a || {}).lines || []).find(x => x.id === i); return l ? itemName_(l) : 'item'; }, t = r => dayT_(r.date) + ' (' + Object.keys(r.q || {}).filter(i => r.q[i]).map(i => r.q[i] + ' × ' + nm(i)).join(', ') + ')', of = (o, i) => ((o || {}).got || []).find(r => r.id === i), d = [logDiff_(k, a, b)];
    (b.got || []).forEach(r => { const w = of(a, r.id); if (!w) d.push('received ' + t(r)); else if (t(w) !== t(r)) d.push('delivery ' + t(w) + ' → ' + t(r)); }); ((a || {}).got || []).forEach(r => { if (!of(b, r.id)) d.push('delivery removed ' + t(r)); });
    const T = d.filter(Boolean).join('; '); return a && !T ? [] : one('Order ' + (a ? b.cancelled && !a.cancelled ? 'cancelled' : 'changed' : 'added'), dayName_(k, b) + ' · ' + clipT_(T, 1500));
  }
  if (k === 'pend') {
    const r = b.rec || (a || {}).rec || {}, again = a && a.status === b.status; if (again && a.updatedAt === b.updatedAt) return [];
    return one(b.status === 'approved' ? 'Approved' : b.status === 'refused' ? 'Not approved' : again ? 'Entry for approval changed' : 'Sent for approval', [({ add: 'New', edit: 'Change', 'void': 'Cancel', 'delete': 'Delete' })[b.act], b.text, b.act === 'edit' && b.status === 'waiting' && clipT_(logDiff_(b.of, b.was, r), 900), b.status === 'refused' && 'reason: ' + clipT_(b.answer, 300), b.status === 'waiting' ? b.why && 'reason: ' + clipT_(b.why, 300) : 'entered by ' + b.by].filter(Boolean).join(' · '), b.of === 'txn' && !r.type ? 'accView' : heldPerm_(b.of, r));
  }
  if (k === 'extra') { const d = logDiff_(k, a, b); return a && !d ? [] : one('Extra class ' + (a ? 'changed' : 'added'), a ? dayName_(k, b) + ' · ' + d : [dayName_(k, b), b.from + '–' + b.to, b.until && 'every week until ' + dayT_(b.until), b.n].filter(Boolean).join(', ')); }
  const A = (a || {}).grid || (a || {}).off || {}, B = b.grid || b.off || {}, cell = c => !c ? 'empty' : typeof c === 'string' ? 'not available' : c.s + (c.n ? ' (' + c.n + ')' : '');
  const D = Object.keys(Object.assign({}, A, B)).filter(x => cell(A[x]) !== cell(B[x])).map(x => WDAY_[x.split('-')[0]] + ' ' + x.split('-')[1] + ': ' + cell(A[x]) + ' → ' + cell(B[x]));
  return D.length ? one('Timetable changed', (b.staffId ? b.name : grpName_(grp_(b))) + ' · ' + clipT_(D.join('; '), 1200)) : [];
}
// what the log says about one saved record: [{ type, details, perm }] (perm = which permission a reader needs, any one of them)
function recLogs_(k, a, b, cur) {
  if (k === 'txn') return a && b.voided && !a.voided ? [{ type: 'Payment cancelled', details: 'Reason: ' + clipT_(b.voidReason, 300) + ' · ' + MONEY_LOG_[b.type] + ' · ' + txnText_(b, cur), perm: txnPerm_(b) }] :
    a && b.editedAt && b.editedAt !== a.editedAt ? [{ type: 'Payment changed', details: [b.receiptNo, b.who, logDiff_('txn', a, b) || 'nothing else changed', 'reason: ' + clipT_(b.editReason, 300)].filter(Boolean).join(' · '), perm: txnPerm_(b) }] : a ? [] :
    [{ type: MONEY_LOG_[b.type] || 'Payment', details: txnText_(b, cur), perm: txnPerm_(b) }];
  if (Object.prototype.hasOwnProperty.call(DAY_KINDS_, k)) return dayLogs_(k, a, b);
  if (k === 'asset') return [{ type: 'Voucher picture ' + (b.data ? 'changed' : 'removed'), details: b.name, perm: '' }];
  const sum = x => logMoney_(cur, (x.lines || []).reduce((n, l) => n + Number(l.amount || 0) - Number(l.disc || 0), 0) - Number(x.discount || 0)), priv = k === 'student' ? ['phone', 'email', 'location', 'contacts'] : k === 'staff' ? ['salary'] : [];
  const see = { student: 'students|feesView', staff: 'teachers|salary', feeplan: 'feesView', bill: 'feesView', account: 'accView', circular: 'parentMsg' }[k], who = { student: b.name + ' (' + b.cls + ')', staff: b.name, feeplan: b.cls + ', ' + b.year, bill: b.who + ', ' + b.year, account: b.name, circular: b.title }[k];
  const noun = { student: 'Student', staff: 'Staff member', feeplan: 'Fee structure', bill: 'Student fees', account: 'Account', circular: 'Circular' }[k];
  const out = [], main = logDiff_(k, a, b, f => priv.indexOf(f) < 0 && (a || (f !== 'name' && f !== 'cls'))), hid = logDiff_(k, a, b, f => priv.indexOf(f) >= 0);
  if (!a || main) out.push({ type: noun + (a ? ' changed' : k === 'bill' ? ' set' : ' added'), details: [who + (b.lines ? ' · total ' + (a ? sum(a) + ' → ' : '') + sum(b) : ''), main].filter(Boolean).join(' · '), perm: see });
  if (hid) out.push({ type: noun + ' changed', details: who + ' · ' + hid, perm: k === 'staff' ? 'salary' : 'stuContact' });
  return out;
}
/* ===== end of the same part ===== */

/* ---------- records ---------- */
const recsOf = kind => db.recs.filter(r => r.kind === kind);
const recById = id => db.recs.find(r => r.id === id);
const recLogQ = new Map();       // records changed since the last save(), with how they were before
// what anyone but the Admin enters about money or stock is not saved itself: it waits as a "pend" record until the Admin approves it (the server does the same)
const holds = k => !!HELD_[k] && role() !== "Admin";
const pendOf = id => recById("pend-" + id), waitOf = id => { const p = pendOf(id); return p && p.status === "waiting" ? p : null; };
let heldNow = false;
function hold(r, act, why){
  const live = recById(r.id), p = pendOf(r.id), w = p && p.status === "waiting" ? p : null, was = live ? Object.assign({}, live) : null; if (was) delete was.sign;
  act = act || (!live ? "add" : r.voided && !live.voided ? "void" : "edit"); r = Object.assign({}, r, { updatedAt: new Date().toISOString() });
  saveRec({ id: "pend-" + r.id, kind: "pend", of: r.kind, rid: r.id, act, rec: r, was, why: why || "", text: heldText_(r.kind, r, db.settings.currency), by: meName(), at: w ? w.at : new Date().toISOString(), status: "waiting", answer: "", updatedAt: p ? p.updatedAt : "" });
  heldNow = true; return r;
}
function saveRec(r, quiet){
  if (holds(r.kind)) return hold(r);
  const old = recById(r.id); keepBase(r.id);
  if (!quiet && !recLogQ.has(r.id)) recLogQ.set(r.id, old ? JSON.parse(J(old)) : null);
  r.updatedAt = later(r.updatedAt);
  if (old) db.recs[db.recs.indexOf(old)] = r;
  else { db.recs.push(r); db.recDel = db.recDel.filter(x => x !== r.id); if (r.kind !== "txn" && !db.restored.includes(r.id)) db.restored.push(r.id); }     // the same student or fee structure may have been deleted before
  if (!db.recDirty.includes(r.id)) db.recDirty.push(r.id);
  return r;
}
function dropRec(r, why){
  if (holds(r.kind)) return void hold(r, "delete", why);
  if (!syncOn()) toBin(r.kind, r, DAY_KINDS_[r.kind] ? dayName_(r.kind, r) : r.kind === "feeplan" ? `Fee structure ${r.cls}, ${r.year}` : r.kind === "bill" ? `Fees of ${r.who}, ${r.year}` : r.kind === "txn" ? [r.receiptNo, MONEY_LOG_[r.type], plainC(cents(r.amount)), r.who, r.voided ? "(cancelled)" : ""].filter(Boolean).join(" · ") : r.name || r.title);
  if (why) db.delWhy[r.id] = why;
  db.recs = db.recs.filter(x => x.id !== r.id); db.recDirty = db.recDirty.filter(x => x !== r.id); db.restored = db.restored.filter(x => x !== r.id); delete db.base[r.id]; recLogQ.delete(r.id); db.recDel.push(r.id);
  // a payment the shared sheet never received is unknown there, so this device writes the log itself
  if (r.kind === "txn") { if (!serverLogs() || !known.has(r.id)) logAct("Payment deleted", null, `Reason: ${why} · ${r.voided ? "was cancelled · " : ""}${MONEY_LOG_[r.type]} · ${txnText_(r, db.settings.currency)}`, txnPerm_(r)); }
  else if (!serverLogs()) logAct({ student: "Student deleted", staff: "Staff member deleted", feeplan: "Fee structure deleted", circular: "Circular deleted", leave: "Leave deleted", event: "Calendar entry deleted", tt: "Timetable deleted", sub: "Substitute removed", subject: "Subject deleted", syl: "Syllabus deleted", assess: "Exam deleted", extra: "Extra class deleted", att: "Attendance deleted", satt: "Staff attendance deleted", stock: "Stock item deleted", smove: "Stock entry deleted", order: "Order deleted", pend: "Entry for approval removed", bill: "Student fees deleted", account: "Account deleted" }[r.kind] || "Record deleted", null, DAY_KINDS_[r.kind] ? dayName_(r.kind, r) : r.kind === "feeplan" ? `Fee structure ${r.cls}, ${r.year}` : r.kind === "bill" ? `Fees of ${r.who}, ${r.year}` : (r.name || r.title) + (r.cls ? ` (${r.cls})` : ""), DAY_KINDS_[r.kind]);
}
// with the shared sheet the script itself writes down every payment and change, so nobody can leave one out
const serverLogs = () => syncOn() && !!db.serverLogs && !!db.schoolReady;
function flushRecLogs(){
  if (!recLogQ.size) return;
  const all = serverLogs() ? [] : [...recLogQ].flatMap(([id, a]) => { const b = recById(id); return b ? recLogs_(b.kind, a, b, db.settings.currency) : []; }), n = {}, seen = {}; recLogQ.clear();
  all.forEach(e => { n[e.type] = (n[e.type] || 0) + 1; });
  all.forEach(e => {
    if (n[e.type] <= 25 || /^(Money|Payment)/.test(e.type)) return void logAct(e.type, null, e.details, e.perm);
    if (!seen[e.type]) { seen[e.type] = 1; logAct(e.type, null, clipT_(`${n[e.type]} records: ${all.filter(x => x.type === e.type).map(x => clipT_(x.details, 40)).join(", ")}`, 1500), e.perm); }
  });
}
// the school year running today (August to July) unless one is typed in Settings; enquiries use the admission year instead
const yearOn = iso => { const y = +iso.slice(0, 4) - (+iso.slice(5, 7) < 8 ? 1 : 0); return `${y}-${String(y + 1).slice(2)}`; };
const curYear = () => db.settings.currentYear || yearOn(todayISO());
const schoolYears = () => [...new Set([curYear(), db.settings.academicYear, ...recsOf("bill").map(b => b.year), ...recsOf("feeplan").map(p => p.year)].filter(Boolean))].sort();

/* ---------- money arithmetic (always whole fils / paise, so totals never drift) ---------- */
const cents = v => Math.round((typeof v === "number" ? v : parseFloat(latin(v).replace(/[^\d.-]/g, "")) || 0) * 100);
// "1,250.50" is clear, "12,50" or "100-50" is not: ask instead of guessing
const latin = v => String(v == null ? "" : v).replace(/[\u0660-\u0669]/g, d => d.charCodeAt(0) - 0x660).replace(/\u066B/g, ".").replace(/\u066C/g, ",").trim();
const clearAmount = v => !latin(v) || /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d{0,2})?$/.test(latin(v));
const sumC = (arr, fn) => arr.reduce((n, x) => n + cents(fn(x)), 0);
const showC = c => `${esc(db.settings.currency || "")} ${(c / 100).toLocaleString("en-US", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`.trim();
const txns = () => recsOf("txn").filter(t => !t.voided);
// what a payment does to one account
function effectC(t, acc){
  const a = cents(t.amount);
  if (t.type === "transfer") return (t.toAccountId === acc ? a : 0) - (t.accountId === acc ? a : 0);
  return t.accountId !== acc ? 0 : ["fee", "income", "in"].includes(t.type) ? a : -a;
}
function balanceC(acc, upto){
  const a = recById(acc); if (!a) return 0;
  return cents(a.opening) + txns().filter(t => !upto || t.date <= upto).reduce((n, t) => n + effectC(t, acc), 0);
}
// books, uniform and other things on a fee receipt are not school fees. A refund is either for fees or for those things
const otherC = t => t.type === "fee" ? sumC((t.items || []).filter(i => i.other), i => i.amount) : t.type === "refund" && t.other ? cents(t.amount) : 0;
const feeC = t => cents(t.amount) - otherC(t);
const signed = (T, f) => T.reduce((n, t) => n + (t.type === "fee" ? f(t) : t.type === "refund" ? -f(t) : 0), 0);
const OTHER_ITEMS = "Books, uniform and other items", ADVANCE = "Paid in advance";
const txnLabel = t => !otherC(t) ? TXN_LABEL[t.type] : t.type === "refund" ? "Refund of books or other items" : feeC(t) ? "School fee and other items" : OTHER_ITEMS;
// a fee line after its own discount, and everything taken off one year's fees
const lineC = x => Math.max(0, cents(x.amount) - cents(x.disc));
const linesC = L => L.reduce((n, x) => n + lineC(x), 0);
const yearDisc = b => Math.min(cents(b.discount), linesC(b.lines));
const discC = b => sumC(b.lines, x => x.disc) + yearDisc(b);
// lines of an older receipt that were counted as school fees although the student has no fee with that name
function oldOthers(t){
  if (t.type !== "fee" || t.voided) return [];
  const names = new Set(recsOf("bill").filter(b => b.studentId === t.studentId).flatMap(b => b.lines.flatMap(x => [x.name, `${x.name} (${x.due ? fmtDate(x.due) : b.year})`])));
  return (t.items || []).filter(i => i.amount > 0 && !i.other && i.name !== ADVANCE && !names.has(i.name));
}
// fees of one student over all years: agreed, paid, still owed, and how much of that is past its due date
function feeOf(sid){
  const t = todayISO(), bills = recsOf("bill").filter(b => b.studentId === sid);
  let net = 0, due = 0, next = "";
  bills.forEach(b => {
    const total = linesC(b.lines), disc = yearDisc(b);
    net += total - disc;
    const past = linesC(b.lines.filter(x => !x.due || x.due < t));
    due += total ? Math.round(past * (1 - disc / total)) : 0;      // a discount is spread evenly over the instalments
    b.lines.forEach(x => { if (x.due && x.due >= t && (!next || x.due < next)) next = x.due; });
  });
  const T = txns().filter(x => x.studentId === sid);
  const paid = signed(T, feeC), other = signed(T, otherC);
  const lowered = sumC(T.filter(x => x.type === "refund" && x.reduce && !x.other), x => x.amount); net -= lowered; due -= lowered;      // refunds for fees that are no longer owed
  return { bills, net, paid, other, lowered, balance: net - paid, overdue: Math.max(0, Math.min(due - paid, net - paid)), next };
}
// what is still to be paid of each fee line. Payments that name a line count for it, everything else covers the oldest lines first
function openLines(sid, skip){      // skip: a payment that is being corrected
  const f = feeOf(sid), mine = txns().filter(t => t.studentId === sid && !(skip && t.id === skip.id)), gone = skip && skip.studentId === sid && !skip.voided ? feeC(skip) : 0, L = f.bills.flatMap(b => b.lines.map((x, i) => ({ key: `${b.id}#${i}`, name: x.name, due: x.due || "", year: b.year, amt: lineC(x), left: lineC(x) }))).sort((a, b) => a.due.localeCompare(b.due) || a.year.localeCompare(b.year));
  let pool = f.bills.reduce((n, b) => n + yearDisc(b), 0) + f.lowered + f.paid - gone;
  const take = (l, most) => { const n = Math.min(l.left, most); l.left -= n; pool -= n; return n; };
  // the same name twice (November of two years): the receipt then says which one
  L.forEach(l => { l.full = `${l.name} (${l.due ? fmtDate(l.due) : l.year})`; l.label = L.some(x => x !== l && x.name === l.name) ? l.full : l.name; });
  const got = new Map();
  mine.filter(t => t.type === "fee").forEach(t => (t.items || []).filter(i => !i.other).forEach(i => { let c = cents(i.amount); L.filter(l => l.name === i.name || l.full === i.name).forEach(l => { if (c > 0) { const n = take(l, c); c -= n; if (n) got.set(t.id, [[l, n], ...(got.get(t.id) || [])]); } }); }));
  // a refunded receipt opens its own months again
  mine.filter(t => t.type === "refund" && !t.reduce && !t.other && got.has(t.refundOf)).forEach(t => { let c = cents(t.amount); got.get(t.refundOf).forEach(g => { const n = Math.min(g[1], c); g[0].left += n; g[1] -= n; pool += n; c -= n; }); });
  L.forEach(l => { if (pool > 0) take(l, pool); });
  [...L].reverse().forEach(l => { if (pool < 0) { const n = Math.min(l.amt - l.left, -pool); l.left += n; pool += n; } });      // money that was refunded is open again
  return L;
}
// the same for everybody at once (lists)
function feeMap(){ const m = new Map(); recsOf("student").forEach(s => m.set(s.id, feeOf(s.id))); return m; }

/* ---------- shared bits ---------- */
const field = (label, name, val, o = {}) => `<label class="${o.full ? "full" : ""}">${label}<input type="${o.type || "text"}" name="${name}" value="${esc(val == null ? "" : val)}" ${o.attrs || ""}></label>`;
const pickF = (label, name, ch, cur, o = {}) => `<label class="${o.full ? "full" : ""}">${label}<select name="${name}" ${o.attrs || ""}>${ch.map(c => { const [v, l] = Array.isArray(c) ? c : [c, c]; return `<option value="${esc(v)}" ${String(cur == null ? "" : cur) === String(v) ? "selected" : ""}>${esc(l)}</option>`; }).join("")}</select></label>`;
function formDialog(title, body, save, onSave, extra = ""){
  showDialog(`<form method="dialog" id="schform" novalidate><div class="dlg-h"><b>${title}</b><button type="button" class="x" data-act="close-dlg" aria-label="Close">×</button></div>
    <div class="dlg-b"><div class="form">${body}</div><div id="formerr" role="alert"></div></div>
    <div class="dlg-f">${extra}<button type="button" class="btn" data-act="close-dlg">Cancel</button><button class="btn primary" type="submit">${save}</button></div></form>`);
  const f = $("#schform"), read = () => Object.fromEntries([...new FormData(f).entries()].map(([k, x]) => [k, String(x).trim()])), first = read();
  f.addEventListener("submit", e => {
    e.preventDefault();
    const v = read(), mine = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== first[k]));      // mine = only what was changed in this form
    const odd = [...f.querySelectorAll('[inputmode="decimal"]')].find(x => !clearAmount(x.value)); if (odd) odd.focus();
    const err = odd ? `“${odd.value}” is not a clear amount. Write it like 1250 or 1250.50.` : onSave(v, f, mine);
    if (typeof err === "string") $("#formerr").innerHTML = `<div class="warnbox" style="margin-top:12px">${esc(err)}</div>`;
  });
  return f;
}
const done = msg => { save(); render(); toast(heldNow ? "Sent to the Admin. It counts after the approval" : msg); heldNow = false; };          // saveRec() already noted what changed for the activity log
// a form with amounts was open while someone else saved the same record
const outdated = (id, at) => { const x = recById(id); return at === undefined ? "" : !x ? "Someone else deleted this while you had it open." : x.updatedAt !== at ? "Someone else changed this while you had it open. Close this and open it again to see their change." : ""; };
const kvRows = rows => `<dl class="kv">${rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
const pageTop = (title, btns) => `<div class="top"><h1>${title}</h1>${btns}</div>${notShared()}`;
const notShared = () => syncOn() && db.schoolReady === false ? `<div class="warnbox" style="margin-bottom:14px"><b>Saved on this device only.</b> The Google Sheet script needs its update before students, staff and money are shared with other people. Don't sign out until then. (Admin: see “If you change Code.gs later” in SETUP.md.)</div>` : "";
const searchBox = (key, ph) => `<input class="q" type="search" placeholder="${ph}" value="${esc(ui[key] || "")}" data-ui="${key}" aria-label="Search">`;
const pickU = (key, label, ch) => `<select data-ui="${key}" aria-label="${label}">${ch.map(([v, l]) => `<option value="${esc(v)}" ${(ui[key] || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
const since = iso => { if (!iso) return ""; const m = Math.floor(daysBetween(iso, todayISO()) / 30.44); return m < 0 ? `starts ${fmtDate(iso)}` : m < 1 ? "this month" : m < 12 ? `${m} month${m === 1 ? "" : "s"}` : `${Math.floor(m / 12)} year${m < 24 ? "" : "s"}`; };
const hit = (q, ...f) => { q = (q || "").trim().toLowerCase(); const d = q.replace(/\D/g, ""); return !q || f.join(" ").toLowerCase().includes(q) || (d.length >= 3 && f.join(" ").replace(/\D/g, "").includes(d)); };
// payments, leave and substitutes keep the name of the day they were entered; lists and reports show today's name, so a corrected name is one person
const nowName = (id, was) => (id && recById(id) || {}).name || was || "";
const whoOf = t => nowName(t.studentId || t.staffId, t.who);
const accName = id => (recById(id) || {}).name || "—";
const openAccounts = () => recsOf("account").filter(a => !a.closed);

/* =====================================================================
   STUDENTS
   ===================================================================== */
const STU_LEFT = "Left";
const RELS = ["Father", "Mother", "Guardian", "Parent", "Grandparent", "Other"];
// the first person is the main contact: parent, phone, wa and email of the student are always that person's
const contactsOf = s => s.contacts && s.contacts.length ? s.contacts : s.parent || s.phone || s.email ? [{ rel: "Parent", name: s.parent || "", phone: s.phone || "", wa: s.wa || "", email: s.email || "" }] : [];
const contactRow = (c = {}, main) => `<fieldset class="contact full"><div class="reghead"><select class="c-rel" aria-label="Relation">${RELS.map(r => `<option ${r === (c.rel || "Guardian") ? "selected" : ""}>${r}</option>`).join("")}</select><label class="rowck"><input type="radio" name="mainc" ${main ? "checked" : ""}> Main contact</label><button type="button" class="x" data-act="contact-rm" aria-label="Remove this person">×</button></div>
  <div class="form"><label>Name<input type="text" class="c-name" value="${esc(c.name)}"></label><label>Phone<input type="tel" class="c-phone" value="${c.phone ? esc(fmtPhone(c.phone)) : ""}"></label><label>WhatsApp number<input type="tel" class="c-wa" value="${c.wa ? esc(fmtPhone(c.wa)) : ""}" placeholder="Same as the phone"></label><label>Email<input type="email" class="c-email" value="${esc(c.email)}"></label></div></fieldset>`;
function contactsEditor(s){
  const C = contactsOf(s), L = C.length ? C.slice() : [{ rel: "Father" }]; if (L.length < 2) L.push({ rel: L[0].rel === "Mother" ? "Father" : "Mother" });
  return `<div class="full"><span class="flabel">Parents and guardians</span><div id="contacts">${L.map((c, i) => contactRow(c, !i)).join("")}</div><button type="button" class="btn sm" data-act="contact-add" style="margin-top:6px">+ Add a guardian or another person</button></div>`;
}
function readContacts(){
  const out = [];
  for (const r of document.querySelectorAll("#contacts .contact")) {
    const g = k => r.querySelector(".c-" + k).value.trim(), c = { rel: g("rel"), name: g("name"), phone: normPhone(g("phone")) || "", wa: normPhone(g("wa")) || "", email: g("email") };
    if (!c.name && !g("phone") && !g("wa") && !c.email) continue;
    if (g("phone") && !c.phone) return `Please check the phone number of the ${c.rel.toLowerCase()}.`; if (g("wa") && !c.wa) return `Please check the WhatsApp number of the ${c.rel.toLowerCase()}.`;
    if (c.email && !/^\S+@\S+\.\S+$/.test(c.email)) return `Please check the email of the ${c.rel.toLowerCase()}.`;
    if (c.wa === c.phone) c.wa = "";
    if (r.querySelector("[name=mainc]").checked) out.unshift(c); else out.push(c);
  }
  return out;
}
const mainOf = C => { const c = C[0] || {}; return { parent: c.name || "", phone: c.phone || c.wa || "", wa: c.wa || "", email: c.email || "" }; };
const waOf = s => s.wa || s.phone || "";
const isIn = s => s.status !== STU_LEFT;
function studentList(){
  const F = can("feesView") ? feeMap() : null;
  return recsOf("student").filter(s => (ui.stTab === "left") !== isIn(s) && (!ui.st_cls || s.cls === ui.st_cls) && hit(ui.st_q, s.name, s.parent, s.phone, s.admissionNo, s.location, ...contactsOf(s).flatMap(c => [c.name, c.phone, c.wa, c.email])) &&
      (!F || !ui.st_fee || (ui.st_fee === "over" ? F.get(s.id).overdue > 0 : ui.st_fee === "owes" ? F.get(s.id).balance > 0 : ui.st_fee === "none" ? !F.get(s.id).bills.length : F.get(s.id).bills.length && F.get(s.id).balance <= 0)))
    .sort((a, b) => clsRank(a.cls) - clsRank(b.cls) || a.name.localeCompare(b.name)).map(s => ({ s, f: F && F.get(s.id) }));
}
const clsRank = c => { const i = list(db.settings.classes).indexOf(c); return i < 0 ? 999 : i; };
function renderStudents(){
  const all = recsOf("student"), L = studentList(), money = can("feesView"), circ = can("parentMsg"), tab = circ && ui.stTab === "circ" ? "circ" : can("itemView") && ui.stTab === "items" ? "items" : ui.stTab === "left" ? "left" : "in";
  const per = list(db.settings.classes).map(c => [c, all.filter(s => isIn(s) && s.cls === c).length]).filter(x => x[1]);
  return pageTop("Students", `${can("rep_items") && ui.stTab === "items" ? `<button class="btn" data-act="rep-go" data-tab="items">Reports</button>` : ""}${can("stuExport") && all.length ? `<button class="btn desk-only" data-act="stu-export">Export Excel</button>` : ""}${can("stuImport") ? `<button class="btn" data-act="stu-import">Import Excel</button>` : ""}${can("stuAdd") ? `<button class="btn primary" data-act="stu-new">+ Add student</button>` : ""}`) +
    sectionTabs("stTab", [["in", "At school", all.filter(isIn).length], ["left", "Left", all.length - all.filter(isIn).length], ...(can("itemView") ? [["items", "Books & uniforms"]] : []), ...(circ ? [["circ", "Circulars", recsOf("circular").length]] : [])], tab) + (tab === "circ" ? renderCirculars() : tab === "items" ? itemsTab() :
    `<div class="filters fb open">${searchBox("st_q", "Search student, parent, phone, admission no…")}${pickU("st_cls", "Class", [["", "All classes"], ...same([...new Set([...list(db.settings.classes), ...all.map(s => s.cls)].filter(Boolean))])])}
      ${money ? pickU("st_fee", "Fees", [["", "Fees: everyone"], ["over", "Fees overdue"], ["owes", "Still owes fees"], ["paid", "Fully paid"], ["none", "No fees set"]]) : ""}</div>
    ${ui.stTab !== "left" && per.length ? `<div class="fchips">${per.map(([c, n]) => `<button class="fchip" data-act="stu-cls" data-c="${esc(c)}" aria-pressed="${ui.st_cls === c}">${esc(c)} <b>${n}</b></button>`).join("")}</div>` : ""}
    ${L.length ? tbl(["Student", "Class", "At school since", "Parent", ...(money ? ["Paid", "Balance"] : [])], L.map(({ s, f }) => [
      `<button class="linkbtn" data-act="stu-open" data-id="${s.id}">${esc(s.name)}</button>${s.admissionNo ? `<div class="hint">${esc(s.admissionNo)}</div>` : ""}`, esc([s.cls, s.section].filter(Boolean).join(" ")),
      `${fmtDate(s.joined)}<div class="hint">${s.status === STU_LEFT ? `left ${fmtDate(s.leftDate)}` : since(s.joined)}</div>`, `${esc(s.parent || "—")}<div class="hint">${esc(fmtPhone(s.phone))}</div>`,
      ...(money ? [showC(f.paid), feeTag(f)] : [])]))
    : `<div class="empty">${all.length ? "No students match." : `No students yet.${can("stuAdd") ? " Add them one by one, import your Excel list, or enrol a family from their enquiry (Admission tab)." : ""}`}</div>`}`);
}
const feeTag = f => !f.bills.length ? `<span class="muted">No fees set</span>` : f.balance > 0 ? `<b>${showC(f.balance)}</b>${f.overdue > 0 ? `<div class="due-over">${showC(f.overdue)} overdue</div>` : f.next ? `<div class="hint">next ${fmtDate(f.next)}</div>` : ""}` : f.balance < 0 ? `<span class="delta good">${showC(-f.balance)} in advance</span>` : `<span class="delta good">Paid</span>`;

function studentCard(id){
  const s = recById(id); if (!s) return;
  const money = can("feesView"), f = money && feeOf(id), open = money ? new Map(openLines(id).map(l => [l.key, l])) : null, T = money ? recsOf("txn").filter(t => t.studentId === id).sort(newest) : [];
  const lead = s.leadId && db.leads.find(l => l.id === s.leadId);
  showDialog(`<div class="dlg-h"><b>${esc(s.name)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">
    ${kvRows([["Class", esc([s.cls, s.section].filter(Boolean).join(" "))], ["At school since", s.joined ? `${fmtDate(s.joined)} <span class="hint">${since(s.joined)}</span>` : ""], ["Status", s.status === STU_LEFT ? `Left ${fmtDate(s.leftDate)}` : ""], ["Admission no.", esc(s.admissionNo)],
      ["Date of birth", fmtDate(s.dob)], ...contactsOf(s).map((c, i) => [esc(c.rel), [esc(c.name), c.phone && `<a href="tel:+${esc(c.phone)}">${esc(fmtPhone(c.phone))}</a>`, (c.wa || c.phone) && `<a href="${waLink(c.wa || c.phone, "")}" target="_blank" rel="noopener">WhatsApp${c.wa ? ` ${esc(fmtPhone(c.wa))}` : ""}</a>`, c.email && `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`].filter(Boolean).join(" · ") + (!i && contactsOf(s).length > 1 ? ` <span class="hint">main contact</span>` : "")]), ["Area", esc(s.location)], ["Transport", esc(s.transport)], ["Notes", esc(s.notes)]])}${attSummary(id)}${examSummary(s)}${itemSummary(s)}
    ${money ? `<h3>Fees</h3>${waitNote(r => r.studentId === id)}
      <div class="feebar"><div><span class="hint">Fees</span><b>${showC(f.net)}</b></div><div><span class="hint">Paid</span><b>${showC(f.paid)}</b></div><div><span class="hint">Balance</span><b>${showC(f.balance)}</b></div><div><span class="hint">Overdue</span><b class="${f.overdue > 0 ? "due-over" : ""}">${showC(f.overdue)}</b></div></div>
      ${lead && feeNum(lead) && !T.length ? `<p class="hint">The enquiry shows ${showC(cents(feeNum(lead)))} paid${lead.feePaidDate ? ` on ${fmtDate(lead.feePaidDate)}` : ""}. It is not in the accounts until you record it with Collect fee.</p>` : ""}
      ${f.bills.sort((a, b) => b.year.localeCompare(a.year)).map(b => `<div class="billbox"><div class="reghead"><b>${esc(b.year)}</b> <span class="hint">${esc(b.cls)}</span>${can("feeSet") ? `<button class="btn sm" data-act="bill-edit" data-id="${id}" data-year="${esc(b.year)}">Change</button>` : ""}</div>
        ${b.lines.map((x, i) => { const l = open.get(`${b.id}#${i}`); return `<div class="billrow"><span>${esc(x.name)}${x.due ? ` <span class="hint">due ${fmtDate(x.due)}</span>` : ""}${cents(x.disc) ? `<div class="hint">${showC(cents(x.amount))} − ${showC(cents(x.disc))} discount${x.why ? ` · ${esc(x.why)}` : ""}</div>` : ""}</span><span>${!l.left && l.amt ? `<span class="delta good">Paid</span> ` : l.left < l.amt ? `<span class="hint">${showC(l.left)} open</span> ` : ""}${showC(lineC(x))}</span></div>`; }).join("")}${cents(b.discount) ? `<div class="billrow"><span>Discount for the whole year${b.discountNote ? ` <span class="hint">${esc(b.discountNote)}</span>` : ""}</span><span>−${showC(cents(b.discount))}</span></div>` : ""}</div>`).join("") || `<p class="hint">No fees set for this student yet.</p>`}${f.lowered ? `<p class="hint">Fees lowered by refunds: ${showC(f.lowered)}</p>` : ""}${f.other ? `<p class="hint">${OTHER_ITEMS}: ${showC(f.other)} paid. This is separate from the fees.</p>` : ""}
      ${T.length ? `<h3>Payments</h3>${T.map(t => `<div class="billrow ${t.voided ? "void" : ""}"><span>${fmtDate(t.date)} · ${esc(t.method || "")}${t.type === "refund" ? t.other ? " · refund, not fees" : " · refund" : ""}${t.type === "fee" && (t.items || []).length ? `<div class="hint">${esc(t.items.map(i => i.name && i.name + (i.other ? " (not fees)" : "")).filter(Boolean).join(", "))}</div>` : ""}</span><span>${t.type === "refund" ? "−" : ""}${showC(cents(t.amount))} <button class="linkbtn" data-act="txn-open" data-id="${t.id}">${esc(t.receiptNo || "Open")}</button></span></div>`).join("")}` : ""}` : ""}
    </div><div class="dlg-f">
      ${lead ? `<button class="btn" data-act="open-dup" data-id="${lead.id}">Enquiry</button>` : ""}
      ${can("stuEdit") ? `<button class="btn" data-act="stu-edit" data-id="${id}">Edit</button>` : ""}
      ${can("feeSet") ? `<button class="btn" data-act="bill-edit" data-id="${id}">Set fees</button>` : ""}${can("refund") && (f.paid > 0 || f.other > 0) ? payBtn("refund", "Refund", `data-student="${id}"`) : ""}${money && can("stuContact") && f.balance > 0 && can("parentMsg") ? `<button class="btn wa" data-act="fee-remind" data-id="${id}">Remind</button>` : ""}${can("feeAdd") ? payBtn("fee", "Collect fee", `data-student="${id}"`, "primary") : ""}</div>`);
}
const newest = (a, b) => b.date.localeCompare(a.date) || (b.at || "").localeCompare(a.at || "");

function studentForm(id, pre){
  const old = id && recById(id), s = old || Object.assign({ joined: todayISO(), status: "Active", cls: "", name: "" }, pre || {});
  const fees = !old && can("feeSet"), priv = !old || can("stuContact");
  formDialog(old ? "Edit student" : "Add student", `
    ${field("Student's full name *", "name", s.name)}
    <label>Class *<select name="cls"><option value=""></option>${[...new Set([...list(db.settings.classes), s.cls].filter(Boolean))].map(c => `<option ${c === s.cls ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
    ${field("At this school since *", "joined", s.joined, { type: "date" })}
    ${field("Section", "section", s.section, { attrs: 'placeholder="e.g. A"' })}
    ${field("Admission number", "admissionNo", s.admissionNo)}
    ${field("Date of birth", "dob", s.dob, { type: "date" })}
    ${priv ? field("Area", "location", s.location) : ""}
    ${pickF("Transport", "transport", [["", "Not asked"], "Yes", "No"], s.transport)}
    ${old ? pickF("Status", "status", [["Active", "At school"], [STU_LEFT, "Left"]], s.status) + field("Date left", "leftDate", s.leftDate, { type: "date" }) : ""}
    ${priv ? contactsEditor(s) : ""}
    <label class="full">Notes<textarea name="notes">${esc(s.notes)}</textarea></label>
    ${fees ? `<label class="full rowck"><input type="checkbox" name="addfees" value="1" checked> Choose the ${esc(curYear())} fees next</label>` : ""}`,
  old ? "Save changes" : "Add student", (v, f, mine) => {
    if (old && !recById(id)) return outdated(id, 1);
    if (!v.name) return "Please enter the student's name.";
    if (!v.cls) return "Please choose a class.";
    if (!v.joined) return "Please enter since when the student is at the school.";
    if (v.status === STU_LEFT && !v.leftDate) return "Please enter the date the student left.";
    if (v.status === STU_LEFT && v.leftDate < v.joined) return "The student can't leave before joining. Please check the dates.";
    delete v.mainc; delete mine.mainc;
    const C = priv ? readContacts() : null; if (typeof C === "string") return C;
    const who = !C || (old && J(C) === J(wasC)) ? {} : Object.assign({ contacts: C }, mainOf(C)), phone = "phone" in who ? who.phone : s.phone || "";
    const twin = recsOf("student").find(x => x.id !== s.id && ((v.admissionNo && x.admissionNo === v.admissionNo) || (x.name.toLowerCase() === v.name.toLowerCase() && x.cls === v.cls && (x.phone || "") === phone)));
    if (twin) return `${twin.name} (${twin.cls}${twin.admissionNo ? ", " + twin.admissionNo : ""}) is already in the list.`;
    const addfees = v.addfees; delete v.addfees; const live = old ? recById(id) : s, w = old ? mine : v;
    const r = saveRec(Object.assign({ id: "stu-" + uid(), kind: "student", createdAt: new Date().toISOString() }, live, w, who, { status: w.status || live.status || "Active" })); if (r.status !== STU_LEFT) r.leftDate = "";
    const lead = !old && r.leadId && db.leads.find(l => l.id === r.leadId);
    if (lead && lead.stage !== "Admitted" && can("edit")) changeStage(lead, "Admitted", { silent: true });
    done(old ? "Student saved" : `${r.name} added`);
    const next = () => fees && addfees ? billForm(r.id) : studentCard(r.id);
    if (old) next(); else askSeat(r, next);
  }, old && can("stuDelete") ? `<button type="button" class="btn danger" data-act="rec-del" data-id="${id}">Delete</button>` : "");
  const wasC = old && priv ? readContacts() : null;
}
// filled seats typed by hand on the Seats page that are not in the student list (yet)
const handUsed = cls => db.seatInfo && !can("students") && !can("feesView") ? db.seatInfo.hand[cls] || 0 : recsOf("student").filter(s => s.seatHand === cls).length;
const handLeft = cls => Math.max(0, (+(db.settings.filled || {})[cls] || 0) - handUsed(cls));
const atSchool = cls => db.seatInfo && !can("students") && !can("feesView") ? db.seatInfo.n[cls] || 0 : recsOf("student").filter(s => isIn(s) && s.cls === cls).length;
// a class can have students counted by hand on the Seats page: is the new one of them?
function askSeat(r, next){
  const n = handLeft(r.cls); if (!n || r.status === STU_LEFT) return next();
  askSeat.next = next;
  showDialog(`<div class="dlg-h"><b>Is ${esc(r.name)} already counted?</b></div><div class="dlg-b"><p style="margin-top:0">On the Seats page, <b>${n} filled seat${n === 1 ? "" : "s"}</b> in ${esc(r.cls)} ${n === 1 ? "was" : "were"} typed by hand. Is ${esc(r.name)} one of them?</p>
    <p class="hint">Yes: the number typed by hand goes down to ${n - 1}, so the student isn't counted twice. No: the student takes a new seat.</p></div>
    <div class="dlg-f"><button class="btn" data-act="seat-ask" data-id="${r.id}">No, a new seat</button><button class="btn primary" data-act="seat-ask" data-id="${r.id}" data-yes="1">Yes, already counted</button></div>`);
}
// an enquiry was confirmed: offer to add the children as students straight away
const waitingKids = l => l.type === "Admission" && ["Fee Paid", "Admitted"].includes(l.stage) ? (l.children.length ? l.children : [{}]).map((k, i) => ({ k, i })).filter(x => !enrolled(l, x.k)) : [];
function offerStudent(l){
  const W = can("stuAdd") && l ? waitingKids(l) : []; if (!W.length) return;
  showDialog(`<div class="dlg-h"><b>${esc(plainName(l))} is confirmed</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b"><p style="margin-top:0">Add ${W.length > 1 ? "the children" : "the child"} to Students now? The seat then moves from Confirmed to Students.</p>
    <div class="acts">${enrolBtns(l, W)}</div></div><div class="dlg-f"><button class="btn" data-act="close-dlg">Later</button></div>`);
}
const enrolBtns = (l, W, cls = "primary") => W.map(({ k, i }) => `<button class="btn ${cls}" data-act="enrol" data-id="${l.id}" data-i="${i}">Add ${esc(k.name || (l.children.length > 1 ? `child ${i + 1}` : "student"))}${k.cls ? ` to ${esc(k.cls)}` : ""}</button>`).join("");
// the enquiry popup's Admission tab: turn each child into a student
const enrolId = (l, k) => `stu-${l.id}-${k.id || 0}`;
const enrolled = (l, k) => (db.seatInfo && !can("students") && !can("feesView") && db.seatInfo.ids.includes(enrolId(l, k))) || recById(enrolId(l, k)) || recsOf("student").find(s => s.leadId && s.childId && s.childId === k.id || s.leadId === l.id && k.name && s.name.toLowerCase() === k.name.trim().toLowerCase());
function enrolPanel(l){
  if (!can("students")) return "";
  const kids = l.children.length ? l.children : [{}];
  const rows = kids.map((k, i) => { const s = enrolled(l, k), nm = esc(k.name || (kids.length > 1 ? `Child ${i + 1}` : "Child"));
    return s ? `<button class="btn sm" data-act="stu-open" data-id="${s.id}">${esc(s.name)} is a student · open</button>` : can("stuAdd") ? `<button class="btn sm" data-act="enrol" data-id="${l.id}" data-i="${i}">Add ${nm} as a student${k.cls ? ` in ${esc(k.cls)}` : ""}</button>` : ""; }).join("");
  return rows ? `<div class="acts">${rows}</div>` : "";
}

/* ----- Excel list of existing students ----- */
const STU_COLS = [["name", "Student name", /^(student|child|name of student|pupil)|^name$/i], ["cls", "Class", /class|grade/i], ["section", "Section", /section|division/i], ["joined", "Since (joining date)", /since|join|admission date|date of admission/i],
  ["admissionNo", "Admission no", /adm.*(no|num)|student id|gr no|roll/i], ["fName", "Father name", /^father(?!.*(phone|mobile|contact|whatsapp|no\b|num))/i], ["fPhone", "Father phone", /^father.*(phone|mobile|contact|whatsapp|no\b|num)/i], ["mName", "Mother name", /^mother(?!.*(phone|mobile|contact|whatsapp|no\b|num))/i], ["mPhone", "Mother phone", /^mother.*(phone|mobile|contact|whatsapp|no\b|num)/i],
  ["parent", "Parent name", /parent|father|mother|guardian/i], ["phone", "Phone", /phone|mobile|contact|whatsapp/i], ["owed", "Fees still owed", /owe|balance|due|pending/i]];
function studentTemplate(){
  if (typeof XLSX === "undefined") { toast("This needs an internet connection"); return; }
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([STU_COLS.map(c => c[1]), ["Example Student (delete this row)", "KG1", "A", "2025-08-25", "", "Example Father", "0501234567", "Example Mother", "0507654321", "", "", 0]]), "Students");
  XLSX.writeFile(wb, "students-template.xlsx");
}
function parseStudents(rows){
  const h = rows.findIndex(r => r.some(c => STU_COLS[0][2].test(String(c).trim())) && r.some(c => STU_COLS[1][2].test(String(c)))), out = { ok: [], skip: [] };
  if (h < 0) { out.error = "I couldn't find the headings. The first row needs at least “Student name” and “Class”. Use the template."; return out; }
  const taken = new Set(), at = {};
  STU_COLS.forEach(([k, , rx]) => { const i = rows[h].findIndex((c, j) => !taken.has(j) && rx.test(String(c == null ? "" : c).trim())); if (i >= 0) { at[k] = i; taken.add(i); } });
  const key = s => `${s.name.toLowerCase()}|${s.cls}|${s.phone || ""}`, seen = new Set(recsOf("student").map(key)), nos = new Set(recsOf("student").map(s => s.admissionNo).filter(Boolean));
  rows.slice(h + 1).forEach((r, n) => {
    const g = k => at[k] == null || r[at[k]] == null ? "" : r[at[k]], row = h + n + 2, name = String(g("name")).trim();
    if (!name && !g("cls")) return;
    const s = { name, cls: normCls(String(g("cls"))), section: String(g("section")).trim(), joined: parseDateCell(g("joined"), false) || "", admissionNo: String(g("admissionNo")).trim(), parent: String(g("parent")).trim(), phone: normPhone(String(g("phone"))) || "", owed: cents(g("owed")) / 100 };
    const C = [["Father", "fName", "fPhone"], ["Mother", "mName", "mPhone"]].map(([rel, a, b]) => ({ rel, name: String(g(a)).trim(), phone: normPhone(String(g(b))) || "", wa: "", email: "" })).filter(c => c.name || c.phone);
    if (C.length) { if (s.parent || s.phone) C.unshift({ rel: "Parent", name: s.parent, phone: s.phone, wa: "", email: "" }); if (!C[0].phone) C.sort((a, b) => !!b.phone - !!a.phone); Object.assign(s, { contacts: C }, mainOf(C)); }
    const why = /delete this row/i.test(name) ? "template example" : !name ? "no name" : !s.cls ? "no class" : (s.admissionNo && nos.has(s.admissionNo)) || seen.has(key(s)) ? "already in the list" : "";
    if (why) { out.skip.push([row, name, why]); return; }
    seen.add(key(s)); if (s.admissionNo) nos.add(s.admissionNo); out.ok.push(s);
  });
  return out;
}
function importStudents(){
  formDialog("Import students from Excel", `<p class="full" style="margin:0">Headings: ${STU_COLS.map(c => c[1]).join(", ")}. Only the name and class are required. <button type="button" class="linkbtn" data-act="stu-template">Download a template</button></p>
    <label class="full">Excel or CSV file<input type="file" id="stu-file" accept=".xlsx,.xls,.csv"></label><div class="full" id="stu-prev"></div>${list(db.settings.classes).some(handLeft) ? `<label class="full rowck"><input type="checkbox" name="hand" value="1" checked> These students are already in the numbers typed by hand on the Seats page</label>` : ""}`, "Import", v => {
    const P = importStudents.parsed; if (!P || !P.ok.length) return "Choose a file with at least one new student first.";
    let owed = 0;
    P.ok.forEach(s => {
      const { owed: o, ...rest } = s, r = saveRec(Object.assign({ id: "stu-" + uid(), kind: "student", status: "Active", createdAt: new Date().toISOString() }, rest, v.hand && handLeft(s.cls) ? { seatHand: s.cls } : {}));
      if (o > 0 && can("feeSet")) { owed++; saveRec({ id: `bill-${r.id}-${curYear()}`, kind: "bill", studentId: r.id, who: r.name, cls: r.cls, year: curYear(), lines: [{ name: "Balance from before", amount: o, due: "" }], discount: 0 }); }
    });
    closeDialog(); done(`${P.ok.length} students imported`);
  });
  importStudents.parsed = null;
  $("#stu-file").addEventListener("change", async e => {
    const file = e.target.files[0]; if (!file) return;
    if (typeof XLSX === "undefined") { $("#stu-prev").textContent = "Excel import needs an internet connection."; return; }
    try {
      const wb = XLSX.read(await file.arrayBuffer()), P = parseStudents(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }));
      importStudents.parsed = P;
      const noDate = P.ok.filter(s => !s.joined).length;
      $("#stu-prev").innerHTML = P.error ? `<div class="warnbox">${esc(P.error)}</div>` : `<div class="note"><b>${P.ok.length} new students</b> ready to import${P.ok.length ? `: ${esc(P.ok.slice(0, 3).map(s => `${s.name} (${s.cls})`).join(", "))}${P.ok.length > 3 ? "…" : ""}` : ""}${noDate ? `<div>${noDate} without a joining date. You can add it later.</div>` : ""}${P.ok.some(s => s.owed > 0) && !can("feeSet") ? "<div>Your role can't record money, so “Fees still owed” is ignored.</div>" : ""}</div>${P.skip.length ? `<div class="warnbox" style="margin-top:8px">${P.skip.length} rows skipped: ${esc(P.skip.slice(0, 5).map(x => `row ${x[0]} ${x[1]} (${x[2]})`).join("; "))}${P.skip.length > 5 ? "…" : ""}</div>` : ""}`;
    } catch (err) { $("#stu-prev").innerHTML = `<div class="warnbox">This file could not be read: ${esc(err.message)}</div>`; }
  });
}

/* =====================================================================
   TEACHERS & STAFF
   ===================================================================== */
function renderStaff(){
  const all = recsOf("staff"), T = { teach: s => s.status !== STU_LEFT && s.staffType === "Teacher", other: s => s.status !== STU_LEFT && s.staffType !== "Teacher", left: s => s.status === STU_LEFT }, cur = T[ui.taTab] ? ui.taTab : "teach";
  const L = all.filter(T[cur]).filter(s => hit(ui.ta_q, s.name, s.subjects, s.classes, s.phone, s.staffType)).sort((a, b) => a.name.localeCompare(b.name)), money = can("salary");
  return pageTop("Teachers & staff", can("staffAdd") ? `<button class="btn primary" data-act="sta-new">+ Add teacher or staff</button>` : "") +
    sectionTabs("taTab", [["teach", "Teachers", all.filter(T.teach).length], ["other", "Office & support", all.filter(T.other).length], ["left", "Left", all.filter(T.left).length]], cur) +
    `<div class="filters fb open">${searchBox("ta_q", "Search name, subject, class, phone…")}</div>
    ${L.length ? tbl(["Name", "Subjects", "Classes", "Since", "Phone", ...(money ? ["Monthly salary"] : [])], L.map(s => [`<button class="linkbtn" data-act="sta-open" data-id="${s.id}">${esc(s.name)}</button>${s.staffType !== "Teacher" ? `<div class="hint">${esc(s.staffType)}</div>` : ""}`, esc(s.subjects || "—"), esc(s.classes || "—"), `${fmtDate(s.joined)}<div class="hint">${s.status === STU_LEFT ? `left ${fmtDate(s.leftDate)}` : since(s.joined)}</div>`, esc(fmtPhone(s.phone)), ...(money ? [cents(s.salary) ? showC(cents(s.salary)) : "—"] : [])]))
    : `<div class="empty">${all.length ? "No one here." : "No teachers or staff yet."}</div>`}`;
}
function staffCard(id){
  const s = recById(id); if (!s) return;
  const T = can("salary") ? recsOf("txn").filter(t => t.staffId === id).sort(newest) : [], X = recsOf("txn").filter(t => t.forStaff === id).sort(newest), m = todayISO().slice(0, 7);
  const paid = sumC(T.filter(t => !t.voided && t.forMonth === m), t => t.amount);
  showDialog(`<div class="dlg-h"><b>${esc(s.name)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b">
    ${kvRows([["Role", esc(s.staffType)], ["Subjects", esc(s.subjects)], ["Classes", esc(s.classes)], ["Class teacher of", esc((s.homeOf || []).map(grpName_).join(", "))], ["Login", s.login ? esc(s.login) + ((db.users || []).find(u => u.name === s.login) ? ` <span class="hint">${esc(db.users.find(u => u.name === s.login).role)}</span>` : "") : ""], ["Working hours", s.status === STU_LEFT ? "" : `${workOf(s).in}–${workOf(s).out}${(s.workDays || []).length ? ` <span class="hint">${esc(s.workDays.join(", "))}</span>` : ""}`], ["Since", s.joined ? `${fmtDate(s.joined)} <span class="hint">${since(s.joined)}</span>` : ""], ["Left", fmtDate(s.leftDate)], ["Phone", s.phone ? `<a href="tel:+${esc(s.phone)}">${esc(fmtPhone(s.phone))}</a>` : ""], ["Email", esc(s.email)], ["Notes", esc(s.notes)],
      ["Monthly salary", can("salary") && cents(s.salary) ? `${showC(cents(s.salary))} <span class="hint">${paid ? `${showC(paid)} paid for this month` : "not paid for this month yet"}</span>` : ""]])}${staffDaySummary(s)}
    ${T.length ? `<h3>Payments</h3>${T.map(t => `<div class="billrow ${t.voided ? "void" : ""}"><span>${fmtDate(t.date)} · ${esc(t.category)}${t.forMonth ? ` for ${monthName(t.forMonth)}` : ""}</span><span>${showC(cents(t.amount))} <button class="linkbtn" data-act="txn-open" data-id="${t.id}">Open</button></span></div>`).join("")}` : ""}
    ${can("expView") && X.length ? `<h3>Expenses for ${esc(s.name)}</h3>${X.map(t => `<div class="billrow ${t.voided ? "void" : ""}"><span>${fmtDate(t.date)} · ${esc(t.category)}</span><span>${showC(cents(t.amount))} <button class="linkbtn" data-act="txn-open" data-id="${t.id}">Open</button></span></div>`).join("")}` : ""}
    </div><div class="dlg-f">${can("leaveOk") && s.status !== STU_LEFT ? `<button class="btn" data-act="lv-new" data-who="staff" data-p="${id}">Leave</button>` : ""}${mayLogins() && !s.login && s.status !== STU_LEFT ? `<button class="btn" data-act="sta-login" data-id="${id}">Create login</button>` : ""}${can("staffEdit") ? `<button class="btn" data-act="sta-edit" data-id="${id}">Edit</button>` : ""}${canPay("expense", true) ? `<button class="btn primary" data-act="pay" data-type="expense" data-staff="${id}">Pay salary</button>` : ""}</div>`);
}
const monthName = ym => ym ? `${MON[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}` : "";
const homeGroups = s => sortGroups([...groupsOn(todayISO()), ...(s.homeOf || [])]);
function staffForm(id){
  const old = id && recById(id), s = old || { staffType: "Teacher", joined: todayISO(), status: "Active" };
  formDialog(old ? "Edit staff member" : "Add teacher or staff", `
    ${field("Full name *", "name", s.name)}${pickF("Work", "staffType", STAFF_TYPES, s.staffType)}
    ${field("Subjects", "subjects", s.subjects, { attrs: 'placeholder="e.g. Maths, Science"' })}${field("Classes", "classes", s.classes, { attrs: 'placeholder="e.g. G1, G2"' })}
    ${field("Working here since", "joined", s.joined, { type: "date" })}${field("Phone", "phone", s.phone ? fmtPhone(s.phone) : "", { type: "tel" })}
    ${field("Email", "email", s.email, { type: "email" })}${can("salary") ? field(`Monthly salary (${esc(db.settings.currency)})`, "salary", s.salary || "", { attrs: 'inputmode="decimal"' }) : ""}
    ${old ? pickF("Status", "status", [["Active", "Working"], [STU_LEFT, "Left"]], s.status) + field("Date left", "leftDate", s.leftDate, { type: "date" }) : ""}
    ${field(`Work starts (empty = ${esc(db.settings.workPlan.in)})`, "workIn", s.workIn, { type: "time" })}${field(`Work ends (empty = ${esc(db.settings.workPlan.out)})`, "workOut", s.workOut, { type: "time" })}
    <div class="full"><span class="flabel">Working days (none ticked = every school day)</span><div class="ttdays">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label class="rowck"><input type="checkbox" data-wd="${WDAYS[d].slice(0, 3)}" ${(s.workDays || []).includes(WDAYS[d].slice(0, 3)) ? "checked" : ""}> ${WDAYS[d].slice(0, 3)}</label>`).join("")}</div></div>
    ${syncOn() && role() === "Admin" ? pickF("Login (to mark attendance and ask for leave)", "login", [["", "No login"], ...[...new Set([...(db.users || []).filter(u => u.active !== false).map(u => u.name), s.login].filter(Boolean))].sort().map(n => [n, n])], s.login, { full: true }) : ""}
    ${homeGroups(s).length ? `<div class="full"><span class="flabel">Class teacher of (marks the attendance)</span><div class="ttdays">${homeGroups(s).map(g => `<label class="rowck"><input type="checkbox" data-home="${esc(g)}" ${(s.homeOf || []).includes(g) ? "checked" : ""}> ${esc(grpName_(g))}</label>`).join("")}</div></div>` : ""}
    <label class="full">Notes<textarea name="notes">${esc(s.notes)}</textarea></label>`, old ? "Save changes" : "Add", (v, f, mine) => {
    if (old && !recById(id)) return outdated(id, 1);
    if (!v.name) return "Please enter a name.";
    if (v.status === STU_LEFT && !v.leftDate) return "Please enter the date they left.";
    if (v.status === STU_LEFT && v.joined && v.leftDate < v.joined) return "The leaving date is before the joining date. Please check.";
    const phone = normPhone(v.phone) || ""; if (v.phone && !phone) return "Please check the phone number.";
    { const a = v.workIn || db.settings.workPlan.in, b = v.workOut || db.settings.workPlan.out; if (b <= a) return "Work must end after it starts. Please check the times."; }
    if (cents(v.salary) < 0) return "The salary can't be below zero.";
    const other = v.login && recsOf("staff").find(x => x.id !== id && x.login === v.login && x.status !== STU_LEFT); if (other) return `This login already belongs to ${other.name}.`;
    const homes = [...document.querySelectorAll("[data-home]:checked")].map(x => x.dataset.home), newHomes = J(homes) !== J(homeGroups(s).filter(g => (s.homeOf || []).includes(g)));
    const days = [...document.querySelectorAll('[data-wd]:checked')].map(x => x.dataset.wd), newDays = J(days) !== J(s.workDays || []), wasOn = old && s.status !== STU_LEFT, live = old ? recById(id) : s, w = old ? mine : v; if ("salary" in w) w.salary = cents(w.salary) / 100;
    const r = saveRec(Object.assign({ id: "sta-" + uid(), kind: "staff" }, live, w, "phone" in w || !old ? { phone } : {}, newHomes ? { homeOf: homes } : {}, newDays ? { workDays: days } : {}, { status: w.status || live.status || "Active" })); if (r.status !== STU_LEFT) r.leftDate = "";
    done(old ? "Saved" : `${r.name} added`); staffCard(r.id);
    if (wasOn && r.status === STU_LEFT && r.login) closeLogin(r.login);
    else if (!old && mayLogins() && !r.login) showDialog(`<div class="dlg-h"><b>${esc(r.name)} was added</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b"><p>Should ${esc(r.name)} be able to sign in to the tracker?</p>${ROLE_FOR[r.staffType] ? `<p class="hint">Suggested role: <b>${esc(ROLE_FOR[r.staffType])}</b>. ${esc(roleText(ROLE_FOR[r.staffType]))}. You can choose another one in the next step.</p>` : `<p class="hint">You choose the role in the next step.</p>`}</div><div class="dlg-f"><button class="btn" data-act="close-dlg">No login</button><button class="btn primary" data-act="sta-login" data-id="${esc(r.id)}">Create a login</button></div>`);
  }, old && can("staffDelete") ? `<button type="button" class="btn danger" data-act="rec-del" data-id="${id}">Delete</button>` : "");
}

/* =====================================================================
   FEES: structure per class, and each student's fees
   ===================================================================== */
const lineRow = (x = {}) => `<div class="kid line"><input type="text" class="ln-n" placeholder="e.g. Tuition – term 1" value="${esc(x.name)}" aria-label="Fee name"><input type="text" class="ln-a" inputmode="decimal" placeholder="Amount" value="${x.amount ? esc(x.amount) : ""}" aria-label="Amount"><input type="date" class="ln-d" value="${esc(x.due)}" aria-label="Due date"><button type="button" class="x" data-act="bill-line-rm" aria-label="Remove">×</button></div>`;
// the fee structure: every line can be moved up and down
const planRow = x => lineRow(x).replace('<div class="kid line">', '<div class="kid line mv">').replace('<button type="button" class="x"', '<span class="ln-mv"><button type="button" class="btn sm" data-act="ln-move" data-by="-1" aria-label="Move up" title="Move up">↑</button><button type="button" class="btn sm" data-act="ln-move" data-by="1" aria-label="Move down" title="Move down">↓</button></span><button type="button" class="x"');
function lineMove(b){
  const r = b.closest(".line"), up = b.dataset.by === "-1", o = up ? r.previousElementSibling : r.nextElementSibling; if (!o) return;
  if (up) o.before(r); else o.after(r); dlgDirty = true; b.focus(); r.scrollIntoView({ block: "nearest" });
}
const linesEditor = lines => `<div class="full"><span class="flabel">Fees and when they are due (no date = due now). ↑ ↓ change the order</span><div id="lines">${(lines.length ? lines : [{}]).map(x => planRow(x)).join("")}</div><button type="button" class="btn sm" data-act="bill-line" style="margin-top:6px">+ Add a line</button></div>`;
// one student's fees: tick what applies, change the price if needed
const pickRow = (x, on) => lineRow(x).replace('<div class="kid line">', `<div class="kid line pick"><input type="checkbox" class="ln-on" ${on ? "checked" : ""} aria-label="Use this fee">`)
  .replace('<button type="button" class="x"', '<button type="button" class="btn sm ln-dc" data-act="ln-disc">Discount</button><button type="button" class="x"')
  .replace(/<\/div>$/, `<div class="ln-disc" ${cents(x.disc) ? "" : "hidden"}><input type="text" class="ln-m" placeholder="50 or 10%" value="${cents(x.disc) ? esc(x.disc) : ""}" autocomplete="off" aria-label="Discount"><input type="text" class="ln-w" maxlength="200" placeholder="Reason, e.g. Sibling" value="${esc(x.why)}" aria-label="Reason for the discount"><b class="ln-net"></b></div></div>`);
// "50" or "10%" of an amount, in cents; NaN when it can't be read
function discOf(text, amount){
  const s = latin(text).replace(/\s/g, ""), p = /^(\d+(?:\.\d+)?)%$/.exec(s); if (!s) return 0;
  return p ? Math.round(amount * p[1] / 100) : clearAmount(s) ? cents(s) : NaN;
}
const rowDisc = r => { const m = r.querySelector(".ln-m"); return m ? discOf(m.value, cents(r.querySelector(".ln-a").value)) : 0; };
// "Tuition – January 2026" and "Tuition – February 2026" are both "Tuition"
const feeBase = n => n.replace(/\s+[–-]\s+[^–-]*$/, "").trim() || n;
const discBox = () => `<details class="full" id="dmany"><summary class="flabel" style="cursor:pointer">+ Give the same discount on several months or fees</summary><div class="form" style="margin-top:8px"><label>Discount on each (amount or %)<input type="text" id="dm-a" placeholder="50 or 10%" autocomplete="off"></label><label>Reason<input type="text" id="dm-w" maxlength="200" placeholder="e.g. Sibling discount"></label><label>Which fees<select id="dm-n"></select></label><div></div><label>First month (empty = all)<input type="month" id="dm-from"></label><label>Last month (empty = all)<input type="month" id="dm-to"></label><div class="acts full"><button type="button" class="btn" data-act="disc-many">Give this discount</button><button type="button" class="btn" data-act="disc-none">Remove the discounts</button></div></div></details>`;
function discNames(){ const o = $("#dm-n"), was = o.value, N = [...new Set([...document.querySelectorAll("#lines .line")].map(r => feeBase(r.querySelector(".ln-n").value.trim())).filter(Boolean))]; o.innerHTML = `<option value="">All ticked fees</option>` + N.map(n => `<option ${n === was ? "selected" : ""}>${esc(n)}</option>`).join(""); }
function discMany(off){
  const g = k => $("#dm-" + k).value.trim(), from = g("from"), to = g("to"), a = g("a"), test = discOf(a, 10000);
  if (!off && !(test > 0)) { toast("Write the discount like 50 or 10%"); return; }
  if (!off && !g("w")) { toast("Please write the reason for the discount"); $("#dm-w").focus(); return; }
  if (from && to && to < from) { toast("The last month is before the first month"); return; }
  const R = [...document.querySelectorAll("#lines .line")].filter(r => { const n = r.querySelector(".ln-n").value.trim(), d = r.querySelector(".ln-d").value.slice(0, 7);
    return r.querySelector(".ln-on").checked && cents(r.querySelector(".ln-a").value) > 0 && (!g("n") || feeBase(n) === g("n")) && (!(from || to) || (d && (!from || d >= from) && (!to || d <= to))); });
  if (!R.length) { toast("No ticked fee fits this choice"); return; }
  const high = !off && R.find(r => discOf(a, cents(r.querySelector(".ln-a").value)) > cents(r.querySelector(".ln-a").value)); if (high) { toast(`The discount is more than the fee “${high.querySelector(".ln-n").value.trim()}”`); return; }
  R.forEach(r => { r.querySelector(".ln-m").value = off ? "" : a; r.querySelector(".ln-w").value = off ? "" : g("w"); r.querySelector(".ln-disc").hidden = !!off; });
  dlgDirty = true; lineSum(); toast(off ? `Discount removed from ${R.length} fee${R.length === 1 ? "" : "s"}` : `Discount given on ${R.length} fee${R.length === 1 ? "" : "s"}. Press Save fees to keep it.`);
}
const linePicker = rows => `<div class="full"><div class="reghead"><span class="flabel">Tick the fees this student pays. You can change every price and date.</span><span class="acts"><button type="button" class="btn sm" data-act="bill-tick" data-on="1">All</button><button type="button" class="btn sm" data-act="bill-tick">None</button></span></div><div id="lines">${rows.map(([x, on]) => pickRow(x, on)).join("")}</div><button type="button" class="btn sm" data-act="bill-line" style="margin-top:6px">+ Add another fee</button><p id="linesum" style="margin:10px 0 0"></p></div>${discBox()}`;
function lineSum(){
  const o = $("#linesum"); if (!o) return; const R = [...document.querySelectorAll("#lines .line")], on = R.filter(r => r.querySelector(".ln-on").checked);
  R.forEach(r => r.classList.toggle("off", !r.querySelector(".ln-on").checked));
  R.forEach(r => { const d = rowDisc(r); r.querySelector(".ln-net").textContent = d > 0 ? `= ${plainC(cents(r.querySelector(".ln-a").value) - d)}` : ""; });
  const t = sumC(on, r => r.querySelector(".ln-a").value), f = $("#schform"), d = (f && f.discount ? cents(f.discount.value) : 0) + on.reduce((n, r) => n + (rowDisc(r) || 0), 0);
  o.innerHTML = `<b>${on.length} fee${on.length === 1 ? "" : "s"} · ${showC(t - d)}</b>${d ? ` <span class="hint">after ${showC(d)} discount</span>` : ""}`;
}
// "Tuition, 500, January to March" → one line per month
function addMonths(){
  const g = k => $("#mo-" + k).value.trim(), a = cents(g("a")), from = g("from"), to = g("to"), day = Math.min(28, Math.max(1, parseInt(g("day"), 10) || 1));
  if (!g("n") || a <= 0 || !from || !to || to < from) { toast("Enter the name, the amount and the first and last month"); return; }
  if (!clearAmount(g("a"))) { toast("Write the amount like 500 or 500.50"); return; }
  const out = []; let [y, m] = from.split("-").map(Number);
  while (`${y}-${pad(m)}` <= to && out.length < 24) { out.push({ name: `${g("n")} – ${MON[m - 1]} ${y}`, amount: a / 100, due: `${y}-${pad(m)}-${pad(day)}` }); if (++m > 12) { m = 1; y++; } }
  document.querySelectorAll("#lines .line").forEach(r => { if (!r.querySelector(".ln-a").value.trim()) r.remove(); });      // empty suggestions
  $("#lines").insertAdjacentHTML("beforeend", out.map(x => planRow(x)).join("")); dlgDirty = true; toast(`${out.length} months added`);
}
const monthsBox = () => `<details class="full"><summary class="flabel" style="cursor:pointer">+ Add monthly fees (January, February, March…)</summary><div class="form" style="margin-top:8px"><label>Fee name<input type="text" id="mo-n" value="Tuition"></label><label>Amount per month<input type="text" id="mo-a" inputmode="decimal"></label><label>First month<input type="month" id="mo-from"></label><label>Last month<input type="month" id="mo-to"></label><label>Due on day<input type="number" id="mo-day" min="1" max="28" value="1"></label><div style="align-self:end"><button type="button" class="btn" data-act="bill-months">Add these months</button></div></div></details>`;
function readLines(){
  const out = [];
  for (const r of document.querySelectorAll("#lines .line")) {
    const name = r.querySelector(".ln-n").value.trim(), a = cents(r.querySelector(".ln-a").value), due = r.querySelector(".ln-d").value;
    if (!name && !a || r.querySelector(".ln-on:not(:checked)")) continue;
    if (!name) return "Every fee line needs a name.";
    if (a <= 0) return `Enter an amount for “${name}”.`;
    const d = rowDisc(r), why = r.querySelector(".ln-w") ? r.querySelector(".ln-w").value.trim() : "";
    if (isNaN(d) || d < 0) return `The discount for “${name}” is not clear. Write it like 50 or 10%.`;
    if (d > a) return `The discount for “${name}” is more than the fee.`;
    if (d && !why) return `Please write the reason for the discount on “${name}”.`;
    out.push(d ? { name, amount: a / 100, due, disc: d / 100, why } : { name, amount: a / 100, due });
  }
  return out;
}
const planId = (year, cls) => `plan-${year}-${cls}`.replace(/[^\w-]/g, "_");
const billId = (sid, year) => `bill-${sid}-${year}`.replace(/[^\w-]/g, "_");
function planForm(id, draft){
  const at = id && recById(id) ? recById(id).updatedAt : undefined, p = draft || (id && recById(id)) || { year: ui.mo_year || curYear(), cls: "", lines: [{ name: "Tuition – term 1" }, { name: "Tuition – term 2" }, { name: "Tuition – term 3" }, { name: "Books & uniform" }] };
  formDialog(id ? `Fees for ${esc(p.cls)}, ${esc(p.year)}` : "New fee structure", `
    ${id ? "" : `${field("Academic year *", "year", p.year)}<div></div><fieldset class="full clsck"><legend class="flabel">Classes with these fees *</legend>${list(db.settings.classes).map(c => `<label class="rowck"><input type="checkbox" name="c_${esc(c)}" data-cls="${esc(c)}"> ${esc(c)}</label>`).join("")}</fieldset>`}
    ${linesEditor(p.lines)}${monthsBox()}<p class="hint full" style="margin:0">Changing this does not change fees already given to students.</p>`, "Save fees", (v, f) => {
    if (outdated(id, at)) return outdated(id, at);
    const L = readLines(); if (typeof L === "string") return L; if (!L.length) return "Add at least one fee.";
    const year = id ? p.year : v.year, cls = id ? [p.cls] : [...f.querySelectorAll("[data-cls]:checked")].map(x => x.dataset.cls);
    if (!year) return "Enter the academic year."; if (!cls.length) return "Tick at least one class.";
    const clash = id ? [] : cls.filter(c => recById(planId(year, c)));
    if (clash.length && !confirm(`${clash.join(", ")} already ${clash.length > 1 ? "have" : "has"} fees for ${year}. Replace them?`)) return;
    cls.forEach(c => saveRec(Object.assign({}, recById(planId(year, c)), { id: planId(year, c), kind: "feeplan", year, cls: c, lines: L })));
    ui.mo_year = year; closeDialog(); done("Fee structure saved");
  }, id && !draft ? `<button type="button" class="btn danger" data-act="plan-del" data-id="${id}">Delete</button>` : "");
}
function billFromPlan(s, year){
  const p = recById(planId(year, s.cls)); if (!p || hasBill(s.id, year)) return false;
  saveRec({ id: billId(s.id, year), kind: "bill", studentId: s.id, who: s.name, cls: s.cls, year, lines: p.lines.map(x => ({ ...x })), discount: 0, discountNote: "" }); return true;
}
function billForm(sid, year, entry){
  const s = recById(sid); if (!s) return; year = year || curYear();
  const w = entry || (holds("bill") && waitOf(billId(sid, year))), wait = w && w.act !== "delete" ? w : null, real = recById(billId(sid, year)), old = wait ? wait.rec : real, p = recById(planId(year, old ? old.cls : s.cls)), at = real ? real.updatedAt : undefined, b = old || { lines: [], discount: "", discountNote: "" };
  // from the fee structure: everything due from the month the student joined is ticked, earlier months are shown but not ticked
  const from = (s.joined || "").slice(0, 7), fresh = (q, all) => q.lines.filter(x => !b.lines.some(y => sameFee(x, y))).map(x => [x, all && (!x.due || x.due.slice(0, 7) >= from)]);
  const plans = recsOf("feeplan").filter(q => q.year === year).sort((x, y) => clsRank(x.cls) - clsRank(y.cls));
  formDialog(`Fees for ${esc(s.name)}`, `${wait ? `<div class="full note">${wait.status === "refused" ? `The Admin did not approve this: ${esc(wait.answer)}. Correct it and save to send it again.` : "These fees still wait for the Admin. What you save here changes the waiting entry."}</div>` : ""}${old ? `<div class="full note">${esc(year)} · ${esc(s.cls)}</div>` : `${field("Academic year", "year", year)}<div></div>`}
    ${!old && !p ? `<div class="full note">There is no fee structure for ${esc(s.cls)} in ${esc(year)}, so ${plans.length ? "choose another class or " : ""}enter the fees here.</div>` : ""}${plans.length > (p ? 1 : 0) ? pickF("Fee structure", "plan", [...(p ? [] : [["", "Choose…"]]), ...plans.map(q => [q.id, `${q.cls}, ${q.year}`])], p ? p.id : "", { full: true }) : ""}${linePicker([...b.lines.map(x => [x, true]), ...(p ? fresh(p, !old) : old ? [] : [[{}, true]])])}
    ${field(`Discount for the whole year (${esc(db.settings.currency)})`, "discount", b.discount || "", { attrs: 'inputmode="decimal"' })}${field("Reason for the discount", "discountNote", b.discountNote, { attrs: 'placeholder="e.g. Sibling discount"' })}`, "Save fees", v => {
    if (outdated(billId(sid, year), at)) return outdated(billId(sid, year), at); if (wait && (pendOf(billId(sid, year)) || {}).updatedAt !== wait.updatedAt) return "This entry was answered or changed while you had it open. Close this and open it again.";
    const L = readLines(); if (typeof L === "string") return L;
    const y = old ? year : v.year, disc = cents(v.discount); if (!y) return "Enter the academic year.";
    if (!old && hasBill(sid, y)) return `${s.name} already has fees for ${y}. Close this and press Change.`;
    if (disc < 0 || disc > linesC(L)) return "The discount can't be more than the fees.";
    if (disc && !v.discountNote && !(old && cents(old.discount) === disc)) return "Please write the reason for the discount.";
    if (disc + sumC(L, x => x.disc) > Math.max(myLimit("discount"), old ? discC(old) : 0)) return `Your role can give a discount of up to ${plainC(myLimit("discount"))}. Ask the Admin for more.`;
    saveRec(Object.assign({}, old, { id: billId(sid, y), kind: "bill", studentId: sid, who: s.name, cls: old ? old.cls : s.cls, year: y, lines: L, discount: disc / 100, discountNote: v.discountNote }));
    done("Fees saved"); studentCard(sid);
  }, real && !wait && billFree(real) ? `<button type="button" class="btn danger" data-act="bill-del" data-id="${old.id}">Delete</button>` : "");
  const f = $("#schform"); f.addEventListener("input", lineSum); f.addEventListener("change", lineSum); $("#dmany").addEventListener("toggle", discNames);
  if (f.plan) f.plan.addEventListener("change", () => { const q = recById(f.plan.value); if (!q) return;
    document.querySelectorAll("#lines .line").forEach(r => { if (!b.lines.some(y => y.name === r.querySelector(".ln-n").value.trim())) r.remove(); });
    $("#lines").insertAdjacentHTML("beforeend", fresh(q, !old).map(([x, on]) => pickRow(x, on)).join("")); lineSum(); });
  lineSum();
}
function billEveryone(year){
  const S = recsOf("student").filter(s => isIn(s) && !hasBill(s.id, year)), ok = S.filter(s => recById(planId(year, s.cls)));
  if (!ok.length) { toast(S.length ? "There is no fee structure for the classes of the remaining students" : "Every student already has fees for " + year); return; }
  if (!confirm(`Give ${ok.length} students their ${year} fees from the fee structure?${S.length > ok.length ? `\n\n${S.length - ok.length} more are left out because their class has no fee structure.` : ""}`)) return;
  ok.forEach(s => billFromPlan(s, year)); done(`${ok.length} students now have ${year} fees`);
}

/* ----- one month's fees for all current students ----- */
const hasBill = (sid, year) => !!(recById(billId(sid, year)) || waitOf(billId(sid, year)));
const yearOfMonth = ym => { const y = yearOn(ym + "-01"); return y === yearOn(todayISO()) ? curYear() : y; };
// a student's fees as they will be once the waiting entries are approved
const billsPlus = sid => { const m = new Map(recsOf("bill").filter(b => b.studentId === sid).map(b => [b.id, b])); recsOf("pend").forEach(p => { if (p.status === "waiting" && p.of === "bill" && p.rec && p.rec.studentId === sid) { if (p.act === "delete") m.delete(p.rid); else m.set(p.rid, p.rec); } }); return [...m.values()]; };
const inMonth = (x, ym) => (x.due || "").slice(0, 7) === ym || x.name.endsWith(monthName(ym));
// "Tuition – January" of the fee structure and "Tuition – Jan 2027" typed for the month are the same fee: nobody pays it twice
const feeSlot = n => feeBase(n) === n || /[–-]\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|term|month|quarter|\d)[^–-]*$/i.test(n);
const sameFee = (x, y) => lc(x.name) === lc(y.name) || (!!x.due && inMonth(y, x.due.slice(0, 7)) && lc(feeBase(x.name)) === lc(feeBase(y.name)) && feeSlot(x.name) && feeSlot(y.name));
const monthSet = (sid, ym) => billsPlus(sid).some(b => (b.skip || []).includes(ym) || b.lines.some(x => inMonth(x, ym)));
const monthPupils = ym => recsOf("student").filter(s => isIn(s) && (s.joined || "").slice(0, 7) <= ym).sort((a, b) => clsRank(a.cls) - clsRank(b.cls) || byName(a, b));
const monthMiss = ym => monthPupils(ym).filter(s => !monthSet(s.id, ym));
// this month, and from the 25th the next one too. Only for people who can set fees, and once the school uses fees here
function monthGaps(){
  if (!can("feesView") || !can("feeSet") || !recsOf("bill").length) return [];
  const t = todayISO(), [y, m] = t.split("-").map(Number), M = [t.slice(0, 7)]; if (+t.slice(8) >= 25) M.push(isoOf(new Date(y, m, 1)).slice(0, 7));
  return M.map(ym => ({ ym, L: monthMiss(ym) })).filter(x => x.L.length);
}
const monthNote = () => monthGaps().map(({ ym, L }) => `<div class="warnbox" style="margin:10px 0"><b>${monthName(ym)}:</b> ${L.length} student${L.length === 1 ? " has" : "s have"} no fee set${L.length <= 5 ? ` (${esc(L.map(s => s.name).join(", "))})` : ""}. <button class="btn sm" data-act="mf-open" data-ym="${ym}">Set the fees</button></div>`).join("");
// what this student paid last for the same fee: the amount and discount are suggested again
function lastMonthly(sid, name, ym){
  const L = billsPlus(sid).flatMap(b => b.lines).filter(x => x.due && x.due.slice(0, 7) < ym && lc(feeBase(x.name)) === lc(name)).sort((a, b) => b.due.localeCompare(a.due)); if (L.length) return L[0];
  const s = recById(sid), q = recById(planId(yearOfMonth(ym), s.cls)); return (q && q.lines.find(x => inMonth(x, ym) && lc(feeBase(x.name)) === lc(name))) || null;
}
const monthLine = (name, ym) => `${name} – ${monthName(ym)}`;
const classPlan = (s, ym) => recById(planId(yearOfMonth(ym), s.cls));
const monthShown = f => f.ym.value ? monthPupils(f.ym.value).filter(s => !f.mcls.value || s.cls === f.mcls.value) : [];
// the fees of the fee structure that can be set for this month: due in it, or without a date
function planFees(f){
  const ym = f.ym.value, m = new Map(); new Set(monthShown(f).map(s => classPlan(s, ym)).filter(Boolean)).forEach(p => p.lines.forEach(x => { if (x.due && !inMonth(x, ym)) return; const k = lc(x.name), o = m.get(k) || { k, x, A: new Set(), C: [] }; o.A.add(cents(x.amount)); o.C.push(p.cls); m.set(k, o); }));
  return [...m.values()];
}
function monthFees(f){
  const box = $("#mffees"), old = new Map([...box.querySelectorAll(".mf-fee")].map(c => [c.value, c.checked])), same1 = box.dataset.ym === f.ym.value, L = planFees(f), ym = f.ym.value, all = new Set(monthShown(f).map(s => s.cls)).size; box.dataset.ym = ym;
  box.innerHTML = L.map(({ k, x, A, C }) => { const v = [...A].sort((a, b) => a - b); return `<label class="mon"><input type="checkbox" class="mf-fee" value="${esc(k)}" ${(same1 && old.has(k) ? old.get(k) : !!x.due) ? "checked" : ""}><span>${esc(x.name)} <span class="hint">${x.due ? `due ${fmtDate(x.due)}` : "no date"}${C.length < all ? ` · only ${esc(C.join(", "))}` : ""}</span></span><span>${showC(v[0])}${v.length > 1 ? ` to ${showC(v[v.length - 1])}` : ""}</span></label>`; }).join("") || `<div class="empty">The fee structure has no fee for ${esc(monthName(ym) || "this month")}. Add it under Fee structure, or choose “Type a fee here” above.</div>`;
}
// the fees one student would get: n name, due, amount, d and w discount; got: has it already
function monthFeesOf(s, f){
  const ym = f.ym.value, B = billsPlus(s.id).flatMap(b => b.lines), row = (x, last, hint) => { const got = B.find(y => sameFee(x, y)), disc = last && cents(last.disc) && cents(last.disc) <= Math.max(cents(x.amount), cents(last.amount)); return { x, got, d: !got && disc ? last.disc : "", w: !got && disc ? last.why : "", hint: got ? "" : hint }; };
  if (f.src.value === "hand") { const name = f.fname.value.trim(); if (!name) return []; const last = lastMonthly(s.id, name, ym); return [row({ name: monthLine(name, ym), due: ym + "-01", amount: last ? last.amount : "" }, last, "")]; }
  const p = classPlan(s, ym), on = new Set([...document.querySelectorAll(".mf-fee:checked")].map(c => c.value)); if (!p) return [];
  return p.lines.filter(x => on.has(lc(x.name)) && (!x.due || inMonth(x, ym))).map(x => { const last = x.due ? billsPlus(s.id).flatMap(b => b.lines).filter(y => y.due && y.due.slice(0, 7) < ym && lc(feeBase(y.name)) === lc(feeBase(x.name))).sort((a, b) => b.due.localeCompare(a.due))[0] : null; return row(x, last, last && cents(last.amount) !== cents(x.amount) ? `${showC(cents(last.amount))} last time` : ""); });
}
function monthRowsFor(f){
  const ym = f.ym.value, hand = f.src.value === "hand";
  return monthShown(f).map(s => {
    const L = monthFeesOf(s, f), todo = L.filter(x => !x.got), none = billsPlus(s.id).some(b => (b.skip || []).includes(ym)), many = L.length > 1;
    const why = L.length ? "" : hand ? "Enter the name of the fee" : !classPlan(s, ym) ? `No fee structure for ${esc(s.cls)}` : document.querySelector(".mf-fee:checked") ? "Not in the fees of this class" : "Tick a fee above";
    return `<label class="mon ${L.length && !todo.length ? "paid" : ""}"><input type="checkbox" class="mf-on" value="${esc(s.id)}" ${!todo.length ? "disabled" : none ? "" : "checked"}><span>${esc(s.name)} <span class="hint">${esc(grpName_(grp_(s)))}${none && todo.length ? " · marked as no fee this month" : ""}${todo.map(x => (x.hint ? ` · ${x.hint}` : "") + (x.d ? ` · ${showC(cents(x.d))} discount, ${esc(x.w)}` : "")).join("")}</span></span><span class="mf-c">${why ? `<span class="hint">${why}</span>` : L.map(({ x, got, d, w }) => `<span class="mf-l">${many ? `<span class="hint">${esc(x.name)}</span> ` : ""}${got ? `<span class="delta good">Set: ${showC(lineC(got))}</span>` : `<input type="text" inputmode="decimal" class="mf-a" value="${esc(x.amount)}" data-n="${esc(x.name)}" data-due="${esc(x.due || "")}" data-d="${d}" data-w="${esc(w)}" placeholder="Amount" aria-label="${esc(x.name)}, amount for ${esc(s.name)}">`}</span>`).join("")}</span></label>`;
  }).join("") || `<div class="empty">No students.</div>`;
}
const monthTicks = () => [...document.querySelectorAll(".mf-on:checked")].map(c => ({ c, s: recById(c.value), A: [...c.closest(".mon").querySelectorAll(".mf-a")] }));
function monthSum(){ const o = $("#mfsum"), T = monthTicks(); if (o) o.innerHTML = `<b>${T.length} student${T.length === 1 ? "" : "s"} · ${showC(sumC(T.flatMap(x => x.A), a => Math.max(0, cents(a.value) - cents(a.dataset.d)) / 100))}</b>`; }
// the bill of that school year, with the new fees; without fees: nothing to pay in this month
function putMonth(sid, ym, L){
  const s = recById(sid), y = yearOfMonth(ym), id = billId(sid, y), w = holds("bill") && waitOf(id), b = w && w.act !== "delete" ? w.rec : recById(id) || { id, kind: "bill", studentId: sid, who: s.name, cls: s.cls, year: y, lines: [], discount: 0, discountNote: "" }, skip = (b.skip || []).filter(x => x !== ym || (L && !L.some(l => inMonth(l, ym))));
  saveRec(Object.assign({}, b, L ? { lines: [...b.lines, ...L].sort((p, q) => (p.due || "9").localeCompare(q.due || "9")), skip } : { skip: [...skip, ym].sort() }));
}
function monthForm(ym){
  const t = todayISO(), names = [...new Set(["Tuition", ...recsOf("bill").concat(recsOf("feeplan")).flatMap(b => b.lines).filter(x => x.due && feeSlot(x.name) && feeBase(x.name) !== x.name).map(x => feeBase(x.name))])], used = n => recsOf("bill").reduce((k, b) => k + b.lines.filter(x => feeBase(x.name) === n).length, 0);
  if (!recsOf("student").some(isIn)) { toast("Add students first"); return; }
  ym = ym || (monthGaps()[0] || {}).ym || t.slice(0, 7);
  const first = names.slice().sort((a, b) => used(b) - used(a))[0], lastDue = recsOf("bill").flatMap(b => b.lines).filter(x => x.due && feeBase(x.name) === first).sort((a, b) => b.due.localeCompare(a.due))[0], plan = recsOf("feeplan").some(p => p.year === yearOfMonth(ym) && p.lines.some(x => inMonth(x, ym)));
  const f = formDialog("Set monthly fees", `${field("Month *", "ym", ym, { type: "month" })}${pickF("Class", "mcls", [["", "All classes"], ...same(list(db.settings.classes))], "")}
    ${pickF("Take the fees from", "src", [["plan", "Fee structure"], ["hand", "Type a fee here"]], plan ? "plan" : "hand", { full: true })}
    <div class="full mf-plan"><span class="flabel">Fees to set</span><div class="monlist" id="mffees"></div></div>
    ${field("Fee *", "fname", first, { attrs: 'list="dl-mf" maxlength="80" autocomplete="off"' })}<datalist id="dl-mf">${names.map(n => `<option value="${esc(n)}">`).join("")}</datalist>${field("Due on day", "day", lastDue ? +lastDue.due.slice(8) : 5, { type: "number", attrs: 'min="1" max="28"' })}
    ${field(`Same amount for all ticked (${esc(db.settings.currency)})`, "all", "", { full: true, attrs: 'inputmode="decimal" autocomplete="off" placeholder="Leave empty to keep each amount"' })}
    <div class="full"><div class="reghead"><span class="flabel" id="mfhow"></span><span class="acts"><button type="button" class="btn sm" data-act="mf-tick" data-on="1">All</button><button type="button" class="btn sm" data-act="mf-tick">None</button></span></div><div class="monlist" id="mfl" style="max-height:340px"></div><p id="mfsum" style="margin:10px 0 0"></p></div>`, "Save the fees", v => {
    const hand = v.src === "hand", T = monthTicks(), day = Math.floor(+v.day); if (!/^\d{4}-\d\d$/.test(v.ym)) return "Please choose the month."; if (hand && !v.fname) return "Please enter the name of the fee."; if (hand && !(day >= 1 && day <= 28)) return "The due day must be from 1 to 28."; if (!T.length) return "Tick at least one student.";
    for (const x of T) {
      x.L = x.A.map(a => Object.assign({ name: a.dataset.n, amount: cents(a.value) / 100, due: hand ? `${v.ym}-${pad(day)}` : a.dataset.due }, cents(a.dataset.d) ? { disc: cents(a.dataset.d) / 100, why: a.dataset.w } : {}));
      const bad = x.A.find(a => !(cents(a.value) > 0)); if (bad) { bad.focus(); return `Enter an amount for ${x.s.name}, or untick the name.`; }
      if (x.L.some(l => cents(l.disc) > cents(l.amount))) return `The discount of ${x.s.name} is more than the fee. Set this student's fees on the student page.`;
      const b = billsPlus(x.s.id).find(y => y.id === billId(x.s.id, yearOfMonth(v.ym))), d = b ? discC(b) : 0, n = sumC(x.L, l => l.disc); if (n && d + n > Math.max(myLimit("discount"), d)) return `With this month ${x.s.name} gets more discount than your role can give in one year. Untick the name and ask the Admin.`;
      if (x.L.some(l => billsPlus(x.s.id).some(y => y.lines.some(z => sameFee(l, z))))) return `${x.s.name} already has this fee. Close this and open it again.`;
    }
    T.forEach(x => putMonth(x.s.id, v.ym, x.L));
    closeDialog(); done(`${monthName(v.ym)}: fee set for ${T.length} student${T.length === 1 ? "" : "s"}`);
  }, `<button type="button" class="btn" data-act="mf-none">No fee this month</button>`);
  const rows = () => { $("#mfl").innerHTML = monthRowsFor(f); monthSum(); }, draw = () => {
    const hand = f.src.value === "hand"; ["fname", "day", "all"].forEach(k => { f[k].closest("label").style.display = hand ? "" : "none"; }); document.querySelector(".mf-plan").style.display = hand ? "none" : "";
    $("#mfhow").textContent = hand ? "Students at school. The amount is what each one had last time; change it where needed" : "Students at school. The amount comes from the fee structure of the class; change it where needed"; if (!hand) monthFees(f); rows(); };
  ["ym", "fname", "mcls", "src"].forEach(k => f[k].addEventListener("change", draw)); $("#mffees").addEventListener("change", rows); f.all.addEventListener("input", () => { if (f.all.value.trim()) monthTicks().forEach(x => x.A.forEach(a => { a.value = f.all.value.trim(); })); monthSum(); });
  $("#mfl").addEventListener("input", monthSum); draw();
}
function monthNone(){
  const ym = $("#schform").ym.value, T = monthTicks().filter(x => !monthSet(x.s.id, ym)); if (!ym || !T.length) { toast("Tick the students who pay nothing this month. Who already has a fee stays as it is"); return; }
  if (!confirm(`No fee in ${monthName(ym)} for ${T.length} student${T.length === 1 ? "" : "s"}? The reminder for this month then stops. You can still set a fee later.`)) return;
  T.forEach(x => putMonth(x.s.id, ym)); closeDialog(); done("Saved");
}

/* =====================================================================
   MONEY
   ===================================================================== */
const MONEY_TABS = [["accounts", "Accounts", "accView"], ["fees", "Fees owed", "feesView"], ["expenses", "Expenses", "expView"], ["book", "Cash book", "accView"], ["plans", "Fee structure", "feesView"]];
const moneyTabs = () => MONEY_TABS.filter(t => can(t[2]));
function moRange(){
  const t = todayISO(), [y, m] = t.split("-").map(Number);
  return { month: [`${y}-${pad(m)}-01`, isoOf(new Date(y, m, 0))], lastmonth: [isoOf(new Date(y, m - 2, 1)), isoOf(new Date(y, m - 1, 0))], year: [`${y}-01-01`, `${y}-12-31`], today: [t, t],
    custom: [ui.mo_from || addDays(t, -29), ui.mo_to || t], all: ["0000-01-01", "9999-12-31"] }[ui.mo_range || "month"];
}
const periodPick = () => pickU("mo_range", "Period", [["", "This month"], ["today", "Today"], ["lastmonth", "Last month"], ["year", "This year"], ["all", "All time"], ["custom", "Custom dates"]]) +
  (ui.mo_range === "custom" ? `<label class="fdate">From<input type="date" data-ui="mo_from" value="${moRange()[0]}"></label><label class="fdate">To<input type="date" data-ui="mo_to" value="${moRange()[1]}"></label>` : "");
const payBtn = (type, label, extra = "", cls = "") => `<button class="btn ${cls}" data-act="pay" data-type="${type}" ${extra}>${label}</button>`;
function renderMoney(){
  const A = recsOf("account"), T = moneyTabs();
  if (!A.length) return pageTop("Money", "") + `<div class="card"><h2>Set up your accounts first</h2><p>An account is any place the school keeps money, such as the petty cash box or a bank account. Enter what is in each one today.</p>${waitNote(r => r.kind === "account")}${can("accEdit") ? `<button class="btn primary" data-act="acc-setup">Set up cash and bank</button>` : `<p class="hint">Ask the Admin to set up the accounts.</p>`}</div>`;
  const cur = T.some(t => t[0] === ui.moTab) ? ui.moTab : T[0][0];
  const rep = { accounts: "accounts", fees: "feedue", expenses: "spending", book: "profit", plans: "feecol" }[cur], go = can("rep_" + rep) ? rep : MONEY_REPS.find(k => can("rep_" + k));
  return pageTop("Money", (go ? `<button class="btn" data-act="rep-go" data-tab="${go}">Reports</button>` : "") + (can("refund") ? payBtn("refund", "Refund") : "") + (can("expAdd") ? payBtn("expense", "Add expense") : "") + (can("feeAdd") ? payBtn("fee", "Collect fee", "", "primary") : "")) + okayNote() + monthNote() + sectionTabs("moTab", T.map(t => t.slice(0, 2)), cur) +
    { accounts: moneyAccounts, fees: moneyFees, expenses: moneyExpenses, book: moneyBook, plans: moneyPlans }[cur]();
}
const totals = T => ({ fees: signed(T, feeC), other: sumC(T.filter(t => t.type === "income"), t => t.amount) + signed(T, otherC), spent: sumC(T.filter(t => t.type === "expense"), t => t.amount),
  owner: sumC(T.filter(t => t.type === "in"), t => t.amount) - sumC(T.filter(t => t.type === "out"), t => t.amount) });
function moneyAccounts(){
  const A = recsOf("account").filter(a => !a.closed || balanceC(a.id)), all = txns();
  const months = []; const [y, m] = todayISO().split("-").map(Number); for (let i = 5; i >= 0; i--) months.push(isoOf(new Date(y, m - 1 - i, 1)).slice(0, 7));
  const total = A.reduce((n, a) => n + balanceC(a.id), 0);
  return `<div class="accs">${A.map(a => `<div class="card acc"><div class="reghead"><h2>${esc(a.name)}</h2><span class="hint">${esc(a.accType)}${a.closed ? " · closed" : ""}</span></div><div class="accbal ${balanceC(a.id) < 0 ? "due-over" : ""}">${showC(balanceC(a.id))}</div>
      <div class="acts">${can("transfer") && !a.closed ? `${payBtn("deposit", "Deposit", `data-acc="${a.id}"`, "sm")}${payBtn("withdraw", "Withdraw", `data-acc="${a.id}"`, "sm")}` : ""}<button class="btn sm" data-act="acc-book" data-id="${a.id}">History</button>${can("accEdit") ? `<button class="btn sm" data-act="acc-edit" data-id="${a.id}">Edit</button>` : ""}</div></div>`).join("")}</div>
    <div class="acts" style="margin:14px 0"><b>Total ${showC(total)}</b>${can("incomeAdd") ? payBtn("income", "Other income", "", "sm") : ""}${can("accEdit") ? `<button class="btn sm" data-act="acc-edit">+ Add account</button>` : ""}</div>
    ${(C => C.length ? `<p class="hint">Closed accounts: ${C.map(a => `${esc(a.name)} <button class="linkbtn" data-act="acc-book" data-id="${a.id}">History</button>${can("accEdit") ? ` <button class="linkbtn" data-act="acc-edit" data-id="${a.id}">Edit</button>` : ""}`).join(" · ")}</p>` : "")(recsOf("account").filter(a => a.closed && !balanceC(a.id)))}
    ${card("Cash flow, last 6 months", "<div class=\"scrollx\">" + tbl(["Month", "Fees", "Other income", "Expenses", "Left over", "Owner in / out"], months.map(ym => { const t = totals(all.filter(x => x.date.slice(0, 7) === ym)), net = t.fees + t.other - t.spent;
      return [monthName(ym), showC(t.fees), showC(t.other), showC(t.spent), `<b class="${net < 0 ? "due-over" : ""}">${showC(net)}</b>`, showC(t.owner)]; })) + "</div>", "Moving money between your own accounts is not income or an expense. Money the owner puts in or takes out is shown separately.")}`;
}
function owedList(){
  const F = feeMap();
  return recsOf("student").map(s => ({ s, f: F.get(s.id) })).filter(x => (ui.mo_owe === "all" ? x.f.balance > 0 : x.f.overdue > 0) && (!ui.mo_cls || x.s.cls === ui.mo_cls) && hit(ui.mo_q, x.s.name, x.s.parent, x.s.phone)).sort((a, b) => b.f.overdue - a.f.overdue || b.f.balance - a.f.balance);
}
function moneyFees(){
  const L = owedList();
  return `<div class="filters fb open">${searchBox("mo_q", "Search student, parent, phone…")}${pickU("mo_owe", "Show", [["", "Overdue only"], ["all", "Everyone who still owes"]])}${pickU("mo_cls", "Class", [["", "All classes"], ...same(list(db.settings.classes))])}${can("feeSet") ? `<button class="btn primary" data-act="mf-open">Set monthly fees</button>` : ""}</div>
    <p><b>${L.length} students</b> · overdue ${showC(L.reduce((n, x) => n + x.f.overdue, 0))} · total balance ${showC(L.reduce((n, x) => n + x.f.balance, 0))}${L.length > 1 && can("parentMsg") ? ` <button class="btn sm" data-act="fee-remind-all" style="margin-left:8px">Remind all ${L.length} by WhatsApp or email</button>` : ""}</p>
    ${L.length ? tbl(["Student", "Class", "Fees", "Paid", "Balance", ""], L.map(({ s, f }) => [`<button class="linkbtn" data-act="stu-open" data-id="${s.id}">${esc(s.name)}</button>${isIn(s) ? "" : ` <span class="tag">Left</span>`}`, esc(s.cls), showC(f.net), showC(f.paid), feeTag(f),
      `<span class="acts">${can("parentMsg") ? `<button class="btn sm" data-act="fee-remind" data-id="${s.id}">Remind</button>` : ""}${can("feeAdd") ? payBtn("fee", "Collect", `data-student="${s.id}"`, "sm") : ""}</span>`])) : `<div class="empty">Nobody ${ui.mo_owe === "all" ? "owes fees" : "is overdue"}.</div>`}`;
}
const txnRow = t => [fmtDate(t.date), `<button class="linkbtn" data-act="txn-open" data-id="${t.id}">${esc(whoOf(t) || t.category || txnLabel(t))}</button><div class="hint">${esc([t.who || t.category ? txnLabel(t) : t.note, t.category, t.receiptNo].filter(Boolean).join(" · "))}</div>`];
function moneyExpenses(){
  const [a, b] = moRange(), P = txns().filter(t => t.type === "expense" && t.date >= a && t.date <= b), L = P.filter(t => (!ui.mo_cat || t.category === ui.mo_cat) && hit(ui.mo_eq, whoOf(t), t.who, t.note, t.ref, t.category, t.forStaffName)).sort(newest);
  const by = [...groupBy(P, t => t.category).entries()].map(([k, arr]) => [k, sumC(arr, t => t.amount)]).sort((x, y) => y[1] - x[1]), max = Math.max(1, ...by.map(x => x[1])), tot = by.reduce((n, x) => n + x[1], 0);
  return `<div class="filters fb open">${searchBox("mo_eq", "Search paid to, bill number, note…")}${periodPick()}${pickU("mo_cat", "Category", [["", "All categories"], ...same([...new Set([...expenseCats(), ...by.map(x => x[0])])])])}</div>
    ${by.length ? card(`Spent ${showC(tot)}`, `<div class="bars">${by.map(([k, c]) => `<div class="row"><span class="lbl">${esc(k)}</span><div class="track"><div class="fill" style="width:${c / max * 100}%;background:var(--s1)"></div></div><b>${showC(c)} <span class="muted">${pct(c, tot)}</span></b></div>`).join("")}</div>`) : ""}
    ${L.length ? `<div style="margin-top:14px">${tbl(["Date", "Paid to", "Account", "Method", "Amount"], L.map(t => [...txnRow(t), esc(accName(t.accountId)), esc(t.method), `<b>${showC(cents(t.amount))}</b>`]))}</div>` : `<div class="empty">No expenses here.</div>`}`;
}
function bookRows(){
  const [a, b] = moRange(), acc = recById(ui.mo_acc) ? ui.mo_acc : "";
  const eff = t => acc ? effectC(t, acc) : recsOf("account").reduce((n, x) => n + effectC(t, x.id), 0);
  const ids = acc ? [acc] : recsOf("account").map(x => x.id), before = a === "0000-01-01" ? "" : addDays(a, -1);
  let run = ids.reduce((n, id) => n + (before ? balanceC(id, before) : cents(recById(id).opening)), 0); const open = run;
  const rows = recsOf("txn").filter(t => t.date >= a && t.date <= b && (!acc || t.accountId === acc || t.toAccountId === acc)).sort((x, y) => -newest(x, y)).map(t => { const e = t.voided ? 0 : eff(t); run += e; return { t, e, run }; });
  return { rows, open, close: run, acc };
}
function moneyBook(){
  const B = bookRows(), types = ui.mo_type, R = B.rows.filter(x => !types || x.t.type === types).reverse();
  const inn = R.reduce((n, x) => n + Math.max(0, x.e), 0), out = R.reduce((n, x) => n + Math.min(0, x.e), 0);
  return `<div class="filters fb open">${periodPick()}${pickU("mo_acc", "Account", [["", "All accounts"], ...recsOf("account").map(a => [a.id, a.name])])}${pickU("mo_type", "Type", [["", "All payments"], ...Object.entries(TXN_LABEL)])}${can("moneyExport") ? `<button class="btn desk-only" data-act="book-export">Export Excel</button>` : ""}</div>
    <div class="feebar"><div><span class="hint">Opening balance</span><b>${showC(B.open)}</b></div><div><span class="hint">Money in</span><b>${showC(inn)}</b></div><div><span class="hint">Money out</span><b>${showC(-out)}</b></div><div><span class="hint">Closing balance</span><b>${showC(B.close)}</b></div></div>
    ${R.length ? tbl(["Date", "What", "Account", "In", "Out", ...(types ? [] : ["Balance"])], R.map(({ t, e, run }) => { const w = s => t.voided ? `<s>${s}</s>` : s, own = t.type === "transfer" && !B.acc;
      return [...txnRow(t).map((c, i) => i && t.voided ? c + `<span class="tag">Cancelled</span>` : c), esc(accName(t.accountId)) + (t.type === "transfer" ? ` → ${esc(accName(t.toAccountId))}` : ""), own ? `<span class="hint">${showC(cents(t.amount))} moved</span>` : e > 0 ? w(showC(e)) : t.voided && cameIn(t) ? w(showC(cents(t.amount))) : "", own ? "" : e < 0 ? w(showC(-e)) : t.voided && !cameIn(t) ? w(showC(cents(t.amount))) : "", ...(types ? [] : [showC(run)])]; })) : `<div class="empty">No payments in this period.</div>`}`;
}
function moneyPlans(){
  const year = ui.mo_year || curYear(), P = recsOf("feeplan").filter(p => p.year === year).sort((a, b) => clsRank(a.cls) - clsRank(b.cls)), edit = can("planEdit");
  const S = recsOf("student").filter(isIn), miss = S.filter(s => !hasBill(s.id, year)).length;
  return `<div class="filters fb open">${pickU("mo_year", "Academic year", [...(schoolYears().includes(year) ? [] : [[year, year]]), ...schoolYears().map(y => [y === curYear() ? "" : y, y])])}${edit ? `<button class="btn" data-act="plan-edit">+ New fee structure</button>` : ""}${can("feeSet") && P.length ? `<button class="btn" data-act="mf-open">Set monthly fees</button>` : ""}</div>
    ${can("feeSet") && S.length && P.length && miss ? `<div class="note" style="margin-bottom:14px">${miss} of ${S.length} students have no ${esc(year)} fees yet. <button class="btn sm" data-act="bill-all" data-year="${esc(year)}">Give them the fees of their class</button></div>` : ""}
    ${P.length ? tbl(["Class", "Fees", "Total", ""], P.map(p => [`<b>${esc(p.cls)}</b>`, p.lines.map(x => `${esc(x.name)}: ${showC(cents(x.amount))}${x.due ? ` <span class="hint">due ${fmtDate(x.due)}</span>` : ""}`).join("<br>"), `<b>${showC(sumC(p.lines, x => x.amount))}</b>`, edit ? `<button class="btn sm" data-act="plan-edit" data-id="${p.id}">Change</button>` : ""])) : `<div class="empty">No fee structure for ${esc(year)} yet.</div>`}`;
}

/* ----- accounts ----- */
const accUsed = id => recsOf("txn").some(t => t.accountId === id || t.toAccountId === id);
// fees can go only when what was paid is still covered by the fees of the other years
const billFree = b => { const f = feeOf(b.studentId), rest = f.bills.filter(x => x.id !== b.id).reduce((n, x) => n + linesC(x.lines) - yearDisc(x), 0); return f.paid <= Math.max(0, rest); };
function accountForm(id, draft){
  const at = id && recById(id) ? recById(id).updatedAt : undefined, a = draft || (id && recById(id)) || { accType: "Bank", opening: "" };
  formDialog(id ? "Edit account" : "Add account", `${field("Name *", "name", a.name, { attrs: 'placeholder="e.g. ADCB current account"' })}${pickF("Type", "accType", ACC_TYPES, a.accType)}
    ${field(`Opening balance (${esc(db.settings.currency)})`, "opening", a.opening, { attrs: 'inputmode="decimal"' })}${id ? pickF("Status", "closed", [["", "In use"], ["1", "Closed"]], a.closed ? "1" : "") : ""}
    <p class="hint full" style="margin:0">The opening balance is what was in the account before the first payment recorded here. Changing it changes every balance after it.</p>`, "Save account", v => {
    if (outdated(id, at)) return outdated(id, at);
    if (!v.name) return "Please enter a name.";
    if (recsOf("account").some(x => x.id !== id && x.name.toLowerCase() === v.name.toLowerCase())) return "There is already an account with this name.";
    if (v.closed && balanceC(id)) return `This account still holds ${plainC(balanceC(id))}. Move the money out before closing it.`;
    saveRec(Object.assign({ id: "acc-" + uid(), kind: "account" }, a, { name: v.name, accType: v.accType, opening: cents(v.opening) / 100, closed: !!v.closed }));
    closeDialog(); done("Account saved");
  }, id && !draft && !accUsed(id) ? `<button type="button" class="btn danger" data-act="acc-del" data-id="${id}">Delete</button>` : "");
}
function accountSetup(){
  formDialog("Set up cash and bank", `${field("Cash account", "n1", "Petty cash")}${field(`In it today (${esc(db.settings.currency)})`, "o1", "", { attrs: 'inputmode="decimal" placeholder="0"' })}
    ${field("Bank account", "n2", "Bank account")}${field(`In it today (${esc(db.settings.currency)})`, "o2", "", { attrs: 'inputmode="decimal" placeholder="0"' })}<p class="hint full" style="margin:0">You can add more accounts later.</p>`, "Save", v => {
    if (!v.n1 || !v.n2) return "Please name both accounts."; if (recsOf("account").length) return "Someone else has just set up the accounts. Close this to see them.";
    saveRec({ id: "acc-cash", kind: "account", name: v.n1, accType: "Cash", opening: cents(v.o1) / 100, closed: false }); saveRec({ id: "acc-bank", kind: "account", name: v.n2, accType: "Bank", opening: cents(v.o2) / 100, closed: false });
    closeDialog(); done("Accounts ready");
  });
}

/* ----- recording a payment ----- */
// the list from Settings, plus every category that was typed in an expense
const expenseCats = () => { const seen = new Set(); return [...list(db.settings.expenseCats), ...recsOf("txn").filter(t => t.type === "expense").map(t => t.category)].filter(c => { const k = String(c || "").trim().toLowerCase(); return k && !seen.has(k) && seen.add(k); }); };
const itemRow = (x = {}) => `<div class="kid item"><input type="text" class="it-n" list="dl-items" maxlength="200" placeholder="What is it for?" value="${esc(x.name)}" aria-label="Description"><input type="text" class="it-a" inputmode="decimal" placeholder="Amount" value="${x.amount ? esc(x.amount) : ""}" aria-label="Amount"><button type="button" class="x" data-act="item-rm" aria-label="Remove">×</button></div>`;
const readItems = () => [...document.querySelectorAll("#items .item")].map(r => ({ name: r.querySelector(".it-n").value.trim(), amount: cents(r.querySelector(".it-a").value) / 100 })).filter(i => i.name || i.amount);
// the months (fee lines) a payment is for
const monthRows = (L, on) => `<div class="reghead"><span class="flabel">Which months or fees is this for?</span><span class="acts"><button type="button" class="btn sm" data-act="mon-tick" data-on="1">All</button><button type="button" class="btn sm" data-act="mon-tick">None</button></span></div>
  <div class="monlist">${L.map(l => `<label class="mon ${l.left > 0 ? "" : "paid"}"><input type="checkbox" class="mon-on" value="${esc(l.key)}" data-left="${l.left}" ${l.left > 0 ? on.includes(l.key) ? "checked" : "" : "disabled"}><span>${esc(l.name)}${l.due ? ` <span class="hint">due ${fmtDate(l.due)}</span>` : ""}</span><span>${l.left > 0 ? showC(l.left) + (l.left < l.amt ? ` <span class="hint">of ${showC(l.amt)}</span>` : "") : `<span class="delta good">${l.amt ? "Paid" : "Nothing to pay"}</span>`}</span></label>`).join("")}</div>
  <p class="hint" style="margin:6px 0 0">Tick one or more. For a part payment, lower the amount below; the oldest ticked fee is filled first.</p>`;
const monTicks = () => [...document.querySelectorAll(".mon-on:checked")];
const monSum = () => monTicks().reduce((n, c) => n + Number(c.dataset.left), 0);
// spreads the money over the ticked fees; returns the receipt lines, or a text when it does not fit
function monItems(L, keys, extra, amount, adv = 0){      // adv: an advance that is already on this receipt
  const on = L.filter(l => keys.includes(l.key) && l.left > 0), out = []; let c = amount - sumC(extra, i => i.amount);
  if (on.length !== keys.length) return "One of these fees was paid meanwhile. Please open the form again.";
  for (const l of on) { if (c <= 0) return `The amount is not enough for ${l.name}. Untick it, or enter a higher amount.`; const n = Math.min(l.left, c); out.push({ name: l.label, amount: n / 100 }); c -= n; }
  if (c < 0) return `The lines add up to ${plainC(amount - c)}, but the amount is ${plainC(amount)}.`;
  if (c > 0) { if (c > adv && L.some(l => l.left > 0 && !keys.includes(l.key))) return on.length ? `The ticked fees are ${plainC(sumC(on, l => l.left / 100))}, so ${plainC(c)} is left over. Tick another month, or lower the amount.` : `${plainC(c)} is left over. Tick the month or fee it is for, or lower the amount.`; out.push({ name: ADVANCE, amount: c / 100 }); }
  return [...out, ...extra];
}
// when the lines have amounts, they make the total
function sumItems(){ const n = readItems().reduce((n, i) => n + cents(i.amount), 0) + monSum(), f = $("#schform"); if (n && f && f.amount) { f.amount.value = n / 100; f.amount.dispatchEvent(new Event("change")); } }
const monAmount = () => { const f = $("#schform"), n = monSum() + readItems().reduce((n, i) => n + cents(i.amount), 0); f.amount.value = n ? n / 100 : ""; };
const REFUND_WHY = ["Student left", "Paid twice", "Paid too much", "Service cancelled (bus, books, activity)", "Fees changed"];
// salary: the basic pay, plus additions, minus deductions. Stored as voucher lines that add up to what is paid
const BASIC_PAY = "Basic salary";
const adjRow = (x = {}) => { const m = x.minus || x.amount < 0; return `<div class="kid adj"><select class="aj-s" aria-label="Addition or deduction"><option value="1">Add</option><option value="-1" ${m ? "selected" : ""}>Deduct</option></select><input type="text" class="aj-n" list="${m ? "dl-less" : "dl-more"}" maxlength="200" placeholder="${m ? "e.g. Absence" : "e.g. Bonus"}" value="${esc(x.name)}" aria-label="What for"><input type="text" class="aj-a" inputmode="decimal" placeholder="Amount" value="${x.amount ? Math.abs(x.amount) : ""}" aria-label="Amount"><button type="button" class="x" data-act="adj-rm" aria-label="Remove">×</button></div>`; };
const adjEditor = L => `<div class="full"><span class="flabel">Additions and deductions (printed)</span><div id="adj">${L.map(adjRow).join("")}</div><datalist id="dl-more">${["Bonus", "Overtime", "Allowance", "Extra classes"].map(n => `<option value="${n}">`).join("")}</datalist><datalist id="dl-less">${["Absence", "Late arrival", "Salary advance", "Loan repayment"].map(n => `<option value="${n}">`).join("")}</datalist>
  <div class="acts" style="margin-top:6px"><button type="button" class="btn sm" data-act="adj-add">+ Addition</button><button type="button" class="btn sm" data-act="adj-add" data-minus="1">− Deduction</button></div><div id="unpaid"></div><p id="netpay" style="margin:10px 0 0"></p></div>`;
// unpaid leave in the month of the salary is only suggested, never taken off by itself (a day = 1/30 of the salary)
function unpaidNote(staff, ym){
  const o = $("#unpaid"), n = o && ym && can("leaveView") ? unpaidDays(staff.id, ym) : 0; if (!o) return;
  o.innerHTML = !n || readAdj().some(a => a.amount < 0 && /unpaid/i.test(a.name)) ? "" : `<div class="note" style="margin-top:8px">${n} unpaid leave day${n === 1 ? "" : "s"} in ${monthName(ym)}. ${cents(staff.salary) ? `<button type="button" class="btn sm" data-act="adj-unpaid" data-n="${n}" data-amount="${Math.round(cents(staff.salary) / 30 * n) / 100}">Deduct ${showC(Math.round(cents(staff.salary) / 30 * n))}</button> <span class="hint">1/30 of the salary for each day</span>` : ""}</div>`;
}
const readAdj = () => [...document.querySelectorAll("#adj .adj")].map(r => ({ name: r.querySelector(".aj-n").value.trim(), amount: +r.querySelector(".aj-s").value * cents(r.querySelector(".aj-a").value) / 100 })).filter(i => i.name || i.amount);
function netPay(){ const o = $("#netpay"), f = $("#schform"); if (!o || !f) return; const L = readAdj(), b = cents(f.amount.value), more = sumC(L.filter(i => i.amount > 0), i => i.amount), less = -sumC(L.filter(i => i.amount < 0), i => i.amount);
  o.innerHTML = `<b>To pay: ${showC(b + more - less)}</b>${L.length ? ` <span class="hint">${showC(b)} basic${more ? ` + ${showC(more)}` : ""}${less ? ` − ${showC(less)}` : ""}</span>` : ""}`; }
const payKind = t => t.type === "transfer" || t.type === "in" ? "deposit" : t.type === "out" ? "withdraw" : t.type;
const refundsOf = (id, all) => recsOf("txn").filter(x => x.type === "refund" && x.refundOf === id && (all || !x.voided));
const refundable = (f, part) => { const c = part === "other" ? otherC : part === "fee" ? feeC : t => cents(t.amount); return c(f) - txns().filter(t => t.type === "refund" && t.refundOf === f.id).reduce((n, t) => n + c(t), 0); };
const vNos = () => vCounter_(db.settings.voucher, [...recsOf("txn"), ...db.bin.filter(x => x.kind === "txn").map(x => x.rec)].map(t => t.receiptNo));      // the number of a deleted payment is not used again
const nextVoucher = type => vNos().next(type);
function payForm(kind, o = {}){
  const e = o.edit && recById(o.edit), p = o.draft || e, ord = o.order && recById(o.order); if (o.edit && (!e || e.voided)) return; const at = e ? e.updatedAt : undefined, was = e ? cents(e.amount) : 0;
  const A = recsOf("account").filter(a => !a.closed || (p && [p.accountId, p.toAccountId].includes(a.id))); if (!A.length) { toast("Set up the accounts on the Money page first"); return; }
  const cash = A.find(a => a.accType === "Cash") || A[0], staff = o.staff && recById(o.staff), money = db.settings.currency, today = todayISO(), min = can("payPast") ? "" : today;
  const title = o.draft && !e ? `Change the waiting entry: ${esc(TXN_LABEL[p.type].toLowerCase())}` : e ? `Correct ${esc(TXN_LABEL[e.type].toLowerCase())} ${esc(e.receiptNo || "")}` : { fee: "Collect fee", refund: "Refund a fee", expense: staff ? `Pay ${esc(staff.name)}` : "Add expense", income: "Other income", deposit: `Deposit into ${esc(accName(o.acc))}`, withdraw: `Withdraw from ${esc(accName(o.acc))}` }[kind];
  const team = kind === "expense" ? recsOf("staff").filter(s => s.status !== STU_LEFT || (p && p.forStaff === s.id)).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const refund = kind === "refund", fee = kind === "fee" || refund, move = kind === "deposit" || kind === "withdraw", others = A.filter(a => a.id !== o.acc), lastItems = p ? p.items || [] : [], basic = staff && lastItems.length && lastItems[0].name === BASIC_PAY, adj = staff ? lastItems.slice(basic ? 1 : 0) : [];
  const stu = recsOf("student").filter(s => refund && e ? s.id === e.studentId : refund ? feeOf(s.id).paid > 0 || feeOf(s.id).other > 0 : isIn(s) || s.id === o.student || feeOf(s.id).balance !== 0).sort((a, b) => a.name.localeCompare(b.name));
  if (refund && !stu.length) { toast("No student has paid any fees yet"); return; }
  const mode = vMode_(db.settings.voucher), mayType = mode === "hand" || (mode === "both" && can("numEdit")), sampleNo = nextVoucher(move ? "transfer" : kind);
  const names = [...new Set([...(kind === "fee" ? [] : recsOf("feeplan").flatMap(p => p.lines.map(l => l.name))), "Registration fee", "Uniform", "Books", "Bus fee", "Exam fee"])];
  // correcting a fee: its months are ticked, other lines stay as text
  const monWas = [], ownLines = kind === "fee" && p ? (L => lastItems.filter(i => i.name !== ADVANCE || i.other).filter(i => { const l = !i.other && i.amount > 0 && L.find(x => x.left > 0 && !monWas.includes(x.key) && (x.label === i.name || x.full === i.name || x.name === i.name)); if (l) monWas.push(l.key); return !l; }))(openLines(p.studentId, e)) : lastItems;
  const plain = L => L.map(i => ({ name: i.name, amount: i.amount })), kept = kind === "fee" ? ownLines.filter(i => i.amount && !i.other).map(i => i.name) : [], hadAdv = kind === "fee" ? sumC(lastItems.filter(i => i.name === ADVANCE && !i.other), i => i.amount) : 0;      // kept: lines of an older receipt that count as fees
  const why = p && p.reason ? REFUND_WHY.includes(p.reason) ? p.reason : "other" : "", ev = (k, d = "") => p ? p[k] || "" : d;
  const f = formDialog(title, `
    ${fee ? pickF("Student *", "studentId", [["", ""], ...stu.map(s => [s.id, `${s.name} · ${s.cls}`])], o.student, { full: true }) + `<div class="full note" id="payinfo" hidden></div>${refund ? "" : `<div class="full" id="months" hidden></div>`}` : ""}
    ${refund ? pickF("What is given back? *", "part", [["fee", "School fees"], ["other", "Books, uniform or other items"]], p && p.other ? "other" : "fee", { full: true, attrs: 'id="rpart"' }) + pickF("Which receipt?", "refundOf", [p && p.refundOf ? [p.refundOf, (recById(p.refundOf) || {}).receiptNo || "Receipt"] : ["", "Not one receipt"]], ev("refundOf"), { full: true }) + pickF("Reason *", "why", [["", ""], ...REFUND_WHY, ["other", "Other (write below)"]], why) + pickF("After the refund", "after", [["lower", "The student no longer owes this amount"], ["keep", "The student still has to pay it"]], p && !p.reduce ? "keep" : "lower") : ""}
    ${kind === "expense" ? pickF("Category *", "category", [...new Set(["", ...expenseCats(), ev("category")]), ["__new", "+ New category…"]], p ? p.category : staff ? expenseCats().find(c => /salar/i.test(c)) || "" : "") + `<label class="full" id="newcat" hidden>Name of the new category *<input type="text" name="newcat" maxlength="60"></label>` + (staff ? field("Salary for the month", "forMonth", ev("forMonth", today.slice(0, 7)), { type: "month" }) : field("Paid to *", "who", ev("who", ord ? ord.supplier : ""))) + (!staff && team.length ? pickF("For staff member (optional)", "forStaff", [["", "Nobody"], ...team.map(s => [s.id, s.name])], ev("forStaff"), { full: true }) : "") : ""}
    ${kind === "income" ? pickF("Category *", "category", [...new Set(["", ...list(db.settings.incomeCats), ev("category")])], ev("category")) + field("Received from", "who", ev("who")) : ""}
    ${move && !(e && e.type !== "transfer") ? pickF(kind === "deposit" ? "Where does it come from?" : "Where does it go?", "other", [...others.map(a => [a.id, a.name]), ...(e ? [] : [["", "Owner / outside the school"]])], p ? p.type === "transfer" ? p.accountId : "" : others.length ? others[0].id : "", { full: true }) : ""}
    ${field(`${staff ? BASIC_PAY : "Amount"} (${esc(money)}) *`, "amount", p ? basic ? lastItems[0].amount : staff && adj.some(i => i.amount) ? "" : p.amount : ord ? Math.max(0, orderSum(ord) - orderPaid(ord)) / 100 || "" : staff && cents(staff.salary) ? staff.salary : "", { attrs: 'inputmode="decimal" autocomplete="off"' })}${field("Date *", "date", ev("date", today), { type: "date", attrs: `max="${today}" ${min ? `min="${min}"` : ""}` })}
    ${move ? "" : pickF(refund || kind === "expense" ? "Paid by" : "How", "method", METHODS, ev("method", "Cash")) + pickF(kind === "fee" || kind === "income" ? "Goes into" : "Paid from", "accountId", A.map(a => [a.id, a.name]), ev("accountId", cash.id))}
    ${fee ? field(refund ? "Given to" : "Received from", "payer", ev("payer"), { attrs: 'placeholder="Parent, or another person"' }) : ""}${field(kind === "expense" ? "Bill or reference no." : "Reference / cheque no.", "ref", ev("ref"))}
    ${move ? "" : staff ? adjEditor(adj) : `<div class="full"><span class="flabel">${kind === "fee" ? "Anything else, e.g. books or uniform (printed). This is not counted as school fees" : "Details (printed)"}</span><div id="items">${ownLines.length ? ownLines.map(itemRow).join("") : itemRow()}</div><datalist id="dl-items">${names.map(n => `<option value="${esc(n)}">`).join("")}</datalist><button type="button" class="btn sm" data-act="item-add" style="margin-top:6px">+ Add a line</button>${kept.length ? `<label class="rowck" style="margin-top:8px"><input type="checkbox" name="split" ${o.split ? "checked" : ""}> ${esc(kept.join(", "))}: not school fees. Until now this was counted as fees.</label>` : kind === "fee" ? `<p class="hint" id="nofees" hidden style="margin:6px 0 0">No fees are set for this student yet. Write only books, uniform and similar things here. For school fees leave these lines empty and enter the amount.</p>` : ""}</div>`}
    <label class="full">${move ? "Description (printed)" : "Other description (printed)"}<textarea name="desc" rows="2" maxlength="600" style="min-height:0" placeholder="${kind === "fee" ? "e.g. First part of term 1, rest by 15 January" : ""}">${esc(why === "other" ? p.reason : ev("desc", ord ? heldText_("order", ord) : ""))}</textarea></label>
    ${mayType && !e ? field(`Voucher number${mode === "hand" ? " *" : ""}`, "vno", p && p.noTyped ? p.receiptNo : "", { attrs: `maxlength="30" autocomplete="off" placeholder="${mode === "hand" ? `e.g. ${esc(sampleNo)}` : `Automatic: ${esc(sampleNo)}`}"` }) : ""}${field("Private note (not printed)", "note", ev("note"), { full: !mayType || !!e })}
    ${move ? "" : `<details class="full"><summary class="flabel" style="cursor:pointer">Signature of the ${kind === "fee" || kind === "income" ? "person who pays" : "person who receives the money"} (optional)</summary><canvas class="sigpad" id="sig" style="margin-top:8px" aria-label="Sign here"></canvas><button type="button" class="btn sm" data-act="sig-clear" style="margin-top:6px">Clear</button>${p && p.sign ? `<p class="hint">The signature on this voucher stays unless you change the amount, the date or the person, or sign again.</p>` : ""}</details>`}
    ${e ? field("Why is it corrected? *", "editReason", o.split ? "Not school fees, counted separately" : ev("editReason"), { full: true }) : ""}`, e ? "Save the correction" : "Save", v => {
    if (e && outdated(e.id, at)) return outdated(e.id, at);
    let items; const extra = staff ? readAdj() : [], base = cents(v.amount), amount = (base + sumC(extra, i => i.amount)) / 100, now = new Date().toISOString(), lines = move ? [] : staff ? extra.length ? [{ name: BASIC_PAY, amount: base / 100 }, ...extra] : [] : readItems(), keys = kind === "fee" ? monTicks().map(c => c.value) : [];
    if (staff && base < 0) return "The basic salary can't be less than zero.";
    if (staff && extra.some(i => !i.name || !i.amount)) return "Every addition and deduction needs a name and an amount.";
    if (staff && base > 0 && !(amount > 0)) return "The deductions are as much as the pay or more, so nothing is left to pay.";
    if (!(amount > 0)) return "Please enter the amount.";
    if (!v.date) return "Please enter the date."; if (v.date > today) return "The date can't be in the future."; if (min && v.date < min && !(e && v.date === e.date)) return "Your role can only record payments with today's date.";
    const s = fee && recById(v.studentId); if (fee && !s) return "Please choose the student.";
    if (v.category === "__new") { const n = (v.newcat || "").replace(/[,|]/g, " ").replace(/\s+/g, " ").trim(); if (!n) return "Please write the name of the new category."; v.category = expenseCats().find(c => c.toLowerCase() === n.toLowerCase()) || n; }
    if ("category" in v && !v.category) return "Please choose a category.";
    if (v.forStaff && /salar/i.test(v.category)) return "To pay a salary, open the person under Teachers & staff and choose Pay salary. Then the month, additions and deductions are kept."; if (kind === "expense" && !staff && !v.who) return "Please enter who was paid.";
    items = lines;
    if (kind === "fee") lines.forEach(i => { if (i.amount && (v.split || !kept.includes(i.name))) i.other = true; });
    if (kind === "fee" && (keys.length || hadAdv || lines.some(i => i.amount))) {
      const L = openLines(s.id, e), low = x => x.toLowerCase(), twice = lines.find(i => i.other && L.some(l => l.left > 0 && [l.name, l.full, l.label].some(n => low(n) === low(i.name)))); if (twice) return `“${twice.name}” is one of this student's fees. Tick it in the list above and remove the line here.`;
      if (lines.some(i => i.amount < 0 || (i.amount && !i.name))) return "Every line with an amount needs a description.";
      const same = e && s.id === e.studentId && cents(amount) === was && J([...keys].sort()) === J([...monWas].sort()) && J(plain(lines)) === J(plain(ownLines)) && !v.split;
      items = same ? lastItems : monItems(L, keys, lines, cents(amount), p && s.id === p.studentId ? hadAdv : 0); if (typeof items === "string") return items;
      if (items.length > 30) return "One receipt can have up to 30 lines. Please make two receipts.";
    }
    if (items.some(i => i.amount) && items.reduce((n, i) => n + cents(i.amount), 0) !== cents(amount)) return `The lines add up to ${plainC(items.reduce((n, i) => n + cents(i.amount), 0))}, but the amount is ${plainC(cents(amount))}.`;
    if (!staff && items.some(i => i.amount < 0 || (i.amount && !i.name))) return "Every line with an amount needs a description.";
    if (own(PAY_NEEDS, kind) && ["expense", "refund"].includes(kind) && cents(amount) > myLimit(kind)) return `Your role can record up to ${plainC(myLimit(kind))} in one ${kind}. Ask the Admin for more.`;
    if (e && !v.editReason) return "Please write why it is corrected.";
    if (!e && mode === "hand" && !v.vno) return "Please type the voucher number.";
    if (v.vno && !VTYPED_.test(v.vno)) return "A voucher number can have letters, numbers, spaces and . / - _ only.";
    if (v.vno && vNos().has(v.vno)) return `The number ${v.vno} is already used. Every voucher needs its own number.`;
    const t = { id: "txn-" + uid(), kind: "txn", at: now, date: v.date, amount, method: v.method || "", ref: v.ref, note: v.note, desc: v.desc, items, by: meName(), category: v.category || "", who: s ? s.name : staff ? staff.name : v.who || "" };
    if (s) { t.studentId = s.id; if (v.payer) t.payer = v.payer; } if (staff) { t.staffId = staff.id; t.forMonth = v.forMonth || ""; }
    if (v.forStaff || (e && e.forStaff)) { t.forStaff = v.forStaff || ""; t.forStaffName = v.forStaff ? (recById(v.forStaff) || {}).name || "" : ""; }
    if (refund) {
      t.reason = v.why === "other" ? v.desc : v.why; if (!t.reason) return v.why ? "Please write the reason in the description." : "Please choose the reason."; if (v.why === "other") t.desc = "";
      const oth = v.part === "other", F = feeOf(s.id), mine = e && !!e.other === oth ? was : 0, paid = (oth ? F.other : F.paid) + mine, net = F.net + (e && e.reduce && !e.other ? was : 0); if (cents(amount) > paid) return `Only ${plainC(paid)} was paid${oth ? " for books, uniform and other items" : ""}.`;
      if (oth) t.other = true; else if (e && e.other) t.other = false;
      const r = v.refundOf && recById(v.refundOf); if (r) { const most = refundable(r, oth ? "other" : "fee") + mine; if (cents(amount) > most) return `Only ${plainC(most)} of the ${oth ? "other items" : "school fees"} on receipt ${r.receiptNo || ""} can still be refunded.`; t.refundOf = r.id; }
      t.reduce = !oth && v.after === "lower"; if (t.reduce && cents(amount) > net) return `The fees are only ${plainC(net)}. Choose “The student still has to pay it”, or a smaller amount.`;
    }
    if (e && e.type === "fee") {
      const R = refundsOf(e.id), back = sumC(R, x => x.amount), same = s.id === e.studentId, F = feeOf(e.studentId), left = f => R.reduce((n, x) => n + f(x), 0), nt = { type: "fee", amount, items };
      if (back && !same) return "Part of this receipt was refunded, so the student can't be changed.";
      if (back > cents(amount)) return `${plainC(back)} of this receipt was refunded, so the amount can't be lower than that.`;
      if (left(feeC) > feeC(nt) || left(otherC) > otherC(nt)) return "Part of this receipt was refunded, so school fees and other items can't be swapped below that refund. Delete the refund first, then correct the receipt.";
      if (F.paid - feeC(e) + (same ? feeC(nt) : 0) < 0 || F.other - otherC(e) + (same ? otherC(nt) : 0) < 0) return "More was refunded to this student than would be left. Correct the refund first.";
    }
    if (move) {
      const dep = kind === "deposit";
      if (v.other) Object.assign(t, { type: "transfer", accountId: dep ? v.other : o.acc, toAccountId: dep ? o.acc : v.other }); else Object.assign(t, { type: dep ? "in" : "out", accountId: o.acc });
    } else Object.assign(t, { type: kind, accountId: v.accountId });
    t.accountName = accName(t.accountId); t.toName = t.toAccountId ? accName(t.toAccountId) : "";
    if (can("accView")) { const out = effectC(t, t.accountId) - (e ? effectC(e, t.accountId) : 0), after = balanceC(t.accountId) + out;
      if (out < 0 && after < 0 && !confirm(`${t.accountName} only has ${plainC(balanceC(t.accountId))}. After this it would be ${plainC(after)}.\n\nSave anyway?`)) return; }
    if (kind === "fee") { const own1 = e && e.studentId === s.id ? feeC(e) : 0, b = feeOf(s.id).balance + own1, n = feeC(t); if (n > 0 && n > b && !(e && n <= own1) && !confirm(`${s.name} owes ${plainC(b)} of school fees. Save ${plainC(n)} as fees and keep the rest as an advance?`)) return; }
    const twin = [...txns(), ...recsOf("pend").filter(q => q.status === "waiting" && q.of === "txn" && q.act === "add" && q.rec && !(o.draft && q.rid === p.id)).map(q => q.rec)].find(x => x !== e && x.type === t.type && x.date === t.date && cents(x.amount) === cents(t.amount) && x.accountId === t.accountId && x.who === t.who && x.category === t.category);
    if (twin && !confirm("The same payment is already recorded for this day. Save it a second time?")) return;
    const sign = !move && signNow ? signNow.get() : ""; if (sign) t.sign = sign;
    if (kind === "expense" && can("settings") && !list(db.settings.expenseCats).some(c => c.toLowerCase() === t.category.toLowerCase())) { db.settings.expenseCats = [...list(db.settings.expenseCats), t.category].join(", "); settingsChanged(); }
    if (e) {
      const { id, at: made, by, ...now2 } = t, keepSign = e.sign && cents(e.amount) === cents(t.amount) && e.date === t.date && e.who === t.who && (e.payer || "") === (t.payer || "");
      const r = Object.assign({}, recById(e.id), { payer: "" }, now2, { sign: sign || (keepSign ? e.sign : ""), editedAt: now, editedBy: meName(), editReason: v.editReason });
      if (J(Object.assign({}, r, { editedAt: 0, editedBy: 0, editReason: 0 })) === J(Object.assign({}, recById(e.id), { payer: e.payer || "", sign: e.sign || "", editedAt: 0, editedBy: 0, editReason: 0 }))) return "Nothing was changed.";
      saveRec(r); done("Correction saved"); txnCard(r.id); return;
    }
    if (o.draft) { Object.assign(t, { id: p.id, at: p.at || now }); if (!sign && p.sign && cents(p.amount) === cents(t.amount) && p.date === t.date && p.who === t.who) t.sign = p.sign; if (!waitOf(p.id) && (pendOf(p.id) || {}).status !== "refused") return "This entry was answered meanwhile. Close this to see it."; }
    if (ord || (p && p.orderId)) t.orderId = ord ? ord.id : p.orderId;
    if (v.vno) { t.receiptNo = v.vno; t.noTyped = true; } else if (!syncOn()) t.receiptNo = nextVoucher(t.type);
    saveRec(t); done("Payment saved");
    txnCard(t.id);
  });
  if (kind === "expense") { f.category.addEventListener("change", () => { $("#newcat").hidden = f.category.value !== "__new"; if (f.category.value === "__new") f.newcat.focus(); });
    if (f.forStaff) f.forStaff.addEventListener("change", () => { const s = recById(f.forStaff.value); if (s && !f.who.value) f.who.value = s.name; }); }
  signNow = move ? null : signPad($("#sig")); if (staff) { f.addEventListener("input", netPay); f.addEventListener("change", netPay); netPay(); const un = () => unpaidNote(staff, f.forMonth.value); f.forMonth.addEventListener("change", un); un(); }
  $("#items")?.addEventListener("input", e => { if (e.target.classList.contains("it-a")) sumItems(); });
  if (fee) {
    const info = () => { const s = recById(f.studentId.value), x = $("#payinfo"); x.hidden = !s; if (!s) return; const b = feeOf(s.id);
      x.innerHTML = `Fees ${showC(b.net)} · paid ${showC(b.paid)} · <b>${b.balance < 0 ? `${showC(-b.balance)} paid in advance` : `balance ${showC(b.balance)}`}</b>${b.overdue ? ` · <span class="due-over">${showC(b.overdue)} overdue</span>` : ""}${b.other ? `<div>${OTHER_ITEMS}: ${showC(b.other)} paid, separate from the fees</div>` : ""}${waitNote(r => r.studentId === s.id && r.id !== (p || {}).id, true)}`; const h = $("#nofees"); if (h) h.hidden = !!b.bills.length; };
    // new payment: what is overdue is ticked, otherwise the next fee
    const months = fresh => { const s = recById(f.studentId.value), box = $("#months"); if (!box) return; const L = s ? openLines(s.id, e) : [], open = L.filter(l => l.left > 0), late = open.filter(l => !l.due || l.due < today);
      box.hidden = !L.length; box.innerHTML = L.length ? monthRows(L, !fresh ? s.id === p.studentId ? monWas : [] : (late.length ? late : open.slice(0, 1)).map(l => l.key)) : ""; };
    $("#months")?.addEventListener("change", monAmount);
    const pick = () => { info(); const s = recById(f.studentId.value); if (!s) return; const b = feeOf(s.id); f.payer.value = s.parent || "";
      if (kind === "fee") { months(true); f.amount.value = (monSum() || Math.max(0, b.overdue || b.balance)) / 100 || ""; return; }
      const R = txns().filter(t => t.type === "fee" && t.studentId === s.id && refundable(t) > 0).sort(newest);
      f.refundOf.innerHTML = R.map(t => `<option value="${esc(t.id)}">${esc(t.receiptNo || "Receipt")} · ${fmtDate(t.date)} · ${showC(refundable(t))}</option>`).join("") + `<option value="">Not one receipt</option>`;
      if (o.of && R.some(t => t.id === o.of)) f.refundOf.value = o.of;
      const r = recById(f.refundOf.value); f.part.value = (r ? refundable(r, "fee") > 0 : b.paid > 0) ? "fee" : "other"; part();
      if (b.balance < 0 && f.part.value === "fee") { f.after.value = "keep"; f.amount.value = -b.balance / 100; } else { f.after.value = "lower"; amt(); } };
    // fees and other items are given back separately; the choice is only shown when the student paid for other items
    const part = () => { const F = feeOf(f.studentId.value), oth = f.part.value === "other"; f.part.closest("label").hidden = !(F.other > 0 || (e && e.other)); f.after.closest("label").hidden = oth; };
    const amt = () => { const r = recById(f.refundOf.value), k = f.part.value, F = feeOf(f.studentId.value), most = k === "other" ? F.other : F.paid; f.amount.value = Math.max(0, r ? Math.min(refundable(r, k), most) : k === "other" ? most : 0) / 100 || (r ? "" : f.amount.value); };
    f.studentId.addEventListener("change", p ? () => { info(); months(false); const s = recById(f.studentId.value); if (s) f.payer.value = s.parent || ""; } : pick); if (refund) { f.refundOf.addEventListener("change", () => { const r = recById(f.refundOf.value); if (r && !e && refundable(r, f.part.value) <= 0) f.part.value = f.part.value === "fee" ? "other" : "fee"; part(); if (r) amt(); }); f.part.addEventListener("change", () => { part(); if (!e) amt(); }); if (p) part(); } if (p) { info(); months(false); } else pick();
  }
  if (!move) f.method.addEventListener("change", () => { const a = A.find(x => (x.accType === "Cash") === (f.method.value === "Cash")); if (a) f.accountId.value = a.id; });
}
const plainC = c => { const d = document.createElement("i"); d.innerHTML = showC(c); return d.textContent; };
function txnCard(id){
  const t = recById(id); if (!t) { if (pendOf(id)) pendCard("pend-" + id); return; } const waits = syncOn() && db.recDirty.includes(id) && !t.voided && !known.has(id), back = txns().filter(x => x.type === "refund" && x.refundOf === id), of = t.refundOf && recById(t.refundOf);
  showDialog(`<div class="dlg-h"><b>${txnLabel(t)}</b><button class="x" data-act="close-dlg" aria-label="Close">×</button></div><div class="dlg-b" data-txn="${id}">${waitNote(r => r.id === id)}
    ${t.voided ? `<div class="warnbox" style="margin-bottom:12px"><b>Cancelled</b> by ${esc(t.voidedBy || "—")}: ${esc(t.voidReason)}</div>` : ""}<div class="accbal">${showC(cents(t.amount))}</div>${t.type === "fee" && otherC(t) && feeC(t) ? `<p class="hint">School fees ${showC(feeC(t))} · other items ${showC(otherC(t))}</p>` : ""}
    ${oldOthers(t).length ? `<div class="note" style="margin-bottom:12px">${esc(oldOthers(t).map(i => i.name).join(", "))} (${showC(sumC(oldOthers(t), i => i.amount))}) is counted as school fees here. If it is for books, uniform or something else, take it out of the fees.${can("payEdit") && canPay("fee") ? `<div style="margin-top:8px"><button class="btn sm" data-act="txn-split" data-id="${id}">Take it out of the fees</button></div>` : ""}</div>` : ""}
    ${kvRows([["Number", waits ? `${esc(t.receiptNo || "")} <span class="muted">${t.receiptNo ? "checked" : "comes"} with the next sync</span>` : esc(t.receiptNo) + (t.noTyped ? ` <span class="hint">typed by hand</span>` : "")], ["Date", fmtDate(t.date)], [["expense", "refund"].includes(t.type) ? "Paid to" : "From", esc(whoOf(t))], [t.type === "refund" ? "Given to" : "Received from", esc(t.payer)], ["Category", esc(t.category)], ["For staff member", esc(nowName(t.forStaff, t.forStaffName))], ["For", monthName(t.forMonth)], ["Account", esc(accName(t.accountId)) + (t.toAccountId ? ` → ${esc(accName(t.toAccountId))}` : "")], ["How", esc(t.method)], ["Reference", esc(t.ref)],
      ["Refund of", of ? `<button class="linkbtn" data-act="txn-open" data-id="${of.id}">${esc(of.receiptNo || "Receipt")}</button>` : ""], ["Reason", esc(t.reason)], ["Fees", t.type === "refund" ? t.other ? "Not changed, this was for other items" : t.reduce ? "Lowered by this amount" : "Still to be paid" : ""],
      ["Details", (t.items || []).map(i => `${esc(i.name)}${i.amount ? ` · ${showC(cents(i.amount))}` : ""}${i.other ? ` <span class="hint">not school fees</span>` : ""}`).join("<br>")], ["Description", esc(t.desc)], ["Private note", esc(t.note)], ["Refunded", back.map(x => `<button class="linkbtn" data-act="txn-open" data-id="${x.id}">${showC(cents(x.amount))} on ${fmtDate(x.date)}</button>`).join("<br>")], ["Signature", safeImg(t.sign) ? `<img src="${safeImg(t.sign)}" alt="Signature" style="max-height:60px;background:#fff;border-radius:6px;padding:4px">` : ""], ["Recorded by", esc(t.by)], ["Corrected", t.editedAt ? `by ${esc(t.editedBy || "—")} on ${fmtDate(isoOf(new Date(t.editedAt)))}: ${esc(t.editReason)}` : ""]])}
    </div><div class="dlg-f">${can("payDelete") && !t.hiddenStaff ? `<button class="btn danger" data-act="txn-del" data-id="${id}">Delete</button>` : ""}${!t.voided && can("payVoid") ? `<button class="btn danger" data-act="txn-void" data-id="${id}">Cancel payment</button>` : ""}
    ${!t.voided && !t.hiddenStaff && can("payEdit") && canPay(payKind(t), t.staffId) ? `<button class="btn" data-act="txn-edit" data-id="${id}">Edit</button>` : ""}
    ${t.type === "fee" && !t.voided && can("refund") && refundable(t) > 0 ? payBtn("refund", "Refund", `data-student="${t.studentId}" data-of="${id}"`) : ""}
    ${t.hiddenStaff ? "" : !waits ? `<button class="btn primary" data-act="v-open" data-id="${id}">Print, PDF or send</button>` : `<button class="btn" data-act="close-dlg">Close</button>`}</div>`);
}
// cancelling and deleting are confirmed by typing the voucher number (or the amount while there is no number yet)
const proofOf = t => t.receiptNo || String(cents(t.amount) / 100);
const proofField = t => field(`To confirm, type the ${t.receiptNo ? "voucher number" : "amount"} <b>${esc(proofOf(t))}</b>`, "proof", "", { full: true, attrs: 'autocomplete="off"' });
const proven = (t, v) => { const n = x => String(x).replace(/[\s,]/g, "").toLowerCase(); return n(v.proof || "") === n(proofOf(t)); };
function delForm(id){
  const t = recById(id); if (!t) return;
  const stop = () => refundsOf(id, true).length ? "This receipt has a refund. Delete the refund first." : t.type === "fee" && !t.voided && (F => F.paid < feeC(t) || F.other < otherC(t))(feeOf(t.studentId)) ? "More was refunded to this student than would be left. Correct the refund first." : "";
  if (stop()) { toast(stop()); return; }
  formDialog("Delete this payment", `<p class="full" style="margin:0"><b>${TXN_LABEL[t.type]}</b> of <b>${showC(cents(t.amount))}</b> on ${fmtDate(t.date)}${t.who ? `, ${esc(t.who)}` : ""}${t.voided ? " (cancelled)" : ""}. It disappears from the cash book${t.voided ? "" : ` and no longer counts in the balances${t.type === "fee" ? ". The student owes this amount again" : ""}`}. The Admin can bring it back in Settings → Data → Deleted records. The voucher number is not used again.</p>${field("Reason *", "reason", "", { full: true })}${proofField(t)}`, "Delete payment", v => {
    const live = recById(id); if (!live) return "This payment is already deleted."; if (stop()) return stop();
    if (!v.reason) return "Please write the reason."; if (!proven(t, v)) return `Please type ${proofOf(t)} to confirm.`;
    dropRec(live, v.reason); closeDialog(); done("Payment deleted");
  });
}
function voidForm(id){
  const t = recById(id); if (!t || t.voided) return;
  if (txns().some(x => x.type === "refund" && x.refundOf === id)) { toast("This receipt was refunded. Cancel the refund first."); return; }
  formDialog("Cancel this payment", `<p class="full" style="margin:0">${TXN_LABEL[t.type]} of ${showC(cents(t.amount))} on ${fmtDate(t.date)}. It stays in the cash book marked as cancelled and no longer counts. This can't be undone.</p>${field("Reason *", "reason", "", { full: true })}${proofField(t)}`, "Cancel payment", v => {
    if (!v.reason) return "Please write the reason."; if (!proven(t, v)) return `Please type ${proofOf(t)} to confirm.`;
    const live = recById(id); if (!live || live.voided) return "This payment is already cancelled."; if (txns().some(x => x.type === "refund" && x.refundOf === id)) return "This receipt was refunded meanwhile. Cancel the refund first.";
    saveRec(Object.assign({}, live, { voided: true, voidReason: v.reason, voidedBy: meName(), voidedAt: new Date().toISOString() }));
    done("Payment cancelled"); txnCard(id);
  });
}
const waTo = (phone, msg) => window.open(waLink(phone, msg), "_blank", "noopener");
function sheetOut(name, rows, file){ if (typeof XLSX === "undefined") { toast("Excel export needs an internet connection"); return; } const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name); XLSX.writeFile(wb, `${file}-${todayISO()}.xlsx`); logAct("Exported", null, `${name}, ${rows.length} rows`); save(); }

/* ----- a few school numbers on the dashboard ----- */
function schoolTiles(){
  const S = recsOf("student").filter(isIn), k = [], tile = (l, v, view, tab) => `<button type="button" class="card kpi" data-act="school-go" data-view="${view}" data-tab="${tab || ""}"><div class="l">${l}</div><div class="v">${v}</div></button>`;
  if (can("students") && S.length) k.push(tile("Students at school", S.length, "students"));
  if (can("money") && recsOf("account").length) {
    const m = todayISO().slice(0, 7), t = totals(txns().filter(x => x.date.slice(0, 7) === m)), F = [...feeMap().values()];
    if (can("feesView")) k.push(tile("Fees collected this month", showC(t.fees), "money", can("accView") ? "book" : "fees"), tile("Fees overdue", showC(F.reduce((n, f) => n + f.overdue, 0)), "money", "fees"));
    if (can("accView")) k.push(tile("In cash and bank", showC(recsOf("account").reduce((n, a) => n + balanceC(a.id), 0)), "money", "accounts"));
  }
  return k.length ? `<h3>School</h3><div class="grid kpis">${k.join("")}</div>` : "";
}

/* ---------- clicks (called from app.js) ---------- */
function schoolAction(act, el){
  const id = el.dataset.id;
  if (msgAction(act, el)) return true;
  if (own(SCHOOL_NEEDS, act) && !can(SCHOOL_NEEDS[act]) || act === "pay" && !canPay(el.dataset.type, el.dataset.staff)) { toast("Your role can't do this"); return true; }
  if (["txn-edit", "txn-split", "txn-void", "txn-del", "acc-edit", "acc-del", "plan-edit", "plan-del", "bill-del"].includes(act) && id && role() !== "Admin" && waitOf(id)) { pendCard("pend-" + id); toast("A change of this is already waiting for the Admin"); return true; }
  switch (act) {
    case "mf-open": monthForm(el.dataset.ym); return true;
    case "mf-tick": document.querySelectorAll(".mf-on:not(:disabled)").forEach(c => { c.checked = !!el.dataset.on; }); dlgDirty = true; monthSum(); return true;
    case "mf-none": monthNone(); return true;
    case "stu-new": studentForm(); return true;
    case "stu-open": studentCard(id); return true;
    case "stu-edit": studentForm(id); return true;
    case "stu-import": importStudents(); return true;
    case "stu-template": studentTemplate(); return true;
    case "stu-cls": ui.st_cls = ui.st_cls === el.dataset.c ? "" : el.dataset.c; render(); return true;
    case "stu-export": sheetOut("Students", studentList().map(({ s, f }) => Object.assign({ "Student name": s.name, Class: s.cls, Section: s.section, Since: s.joined, "Admission no": s.admissionNo, ...Object.assign({}, ...["Father", "Mother"].map(rel => { const c = contactsOf(s).find(x => x.rel === rel) || {}; return { [rel + " name"]: c.name || "", [rel + " phone"]: c.phone ? "+" + c.phone : "" }; })), "Parent name": s.parent, Phone: s.phone ? "+" + s.phone : "", Status: s.status, "Date left": s.leftDate }, f ? { Fees: f.net / 100, Paid: f.paid / 100, Balance: f.balance / 100, Overdue: f.overdue / 100 } : {})), "students"); return true;
    case "enrol": { const l = db.leads.find(x => x.id === id), i = +el.dataset.i, k = l.children[i] || {};
      studentForm(null, { id: enrolId(l, k), leadId: l.id, childId: k.id || "", name: k.name || "", cls: k.cls || "", parent: l.name, phone: l.phone, email: l.email, location: l.location, transport: l.transport }); return true; }
    case "sta-new": staffForm(); return true;
    case "sta-open": staffCard(id); return true;
    case "sta-edit": staffForm(id); return true;
    case "rec-del": {
      const r = recById(id); if (!r || !can(r.kind === "staff" ? "staffDelete" : "stuDelete")) return true;
      if (recsOf("txn").some(t => t.studentId === id || t.staffId === id || t.forStaff === id)) { toast(`${r.name} has payments, so the record must stay. Set the status to Left instead.`); return true; }
      if (recsOf("pend").some(p => p.status === "waiting" && p.rec && (p.rec.studentId === id || p.rec.staffId === id))) { toast(`An entry of ${r.name} is still waiting for the Admin's approval`); return true; }
      if (recsOf("bill").some(b => b.studentId === id && b.lines.length)) { toast(`${r.name} has fees set. Delete the fees first (Change → Delete), or set the status to Left.`); return true; }
      if (!confirm(`Delete ${r.name}? The Admin can bring the record back in Settings → Data → Deleted records.`)) return true;
      dropRec(r); closeDialog(); done("Deleted"); return true; }
    case "bill-edit": billForm(id, el.dataset.year); return true;
    case "bill-del": { const b = recById(id); if (!b) return true; if (!billFree(b)) { toast("These fees were paid already, so they can only be changed"); return true; } if (confirm(`Delete all ${b.year} fees of ${b.who}? The Admin can bring them back in Settings → Data → Deleted records.`)) { dropRec(b); done("Fees deleted"); studentCard(b.studentId); } return true; }
    case "acc-del": { const a = recById(id); if (!a) return true; if (accUsed(id)) { toast("This account has payments, so it can only be closed"); return true; } if (confirm(`Delete the account ${a.name}?${a.opening ? ` Its opening balance of ${plainC(cents(a.opening))} then no longer counts.` : ""}`)) { dropRec(a); closeDialog(); done("Account deleted"); } return true; }
    case "bill-tick": document.querySelectorAll("#lines .ln-on").forEach(c => { c.checked = !!el.dataset.on; }); dlgDirty = true; lineSum(); return true;
    case "bill-months": addMonths(); return true;
    case "ln-disc": { const r = el.closest(".line"), b = r.querySelector(".ln-disc"); b.hidden = !b.hidden; if (b.hidden) { r.querySelector(".ln-m").value = r.querySelector(".ln-w").value = ""; } else r.querySelector(".ln-m").focus(); dlgDirty = true; lineSum(); return true; }
    case "disc-many": discMany(); return true;
    case "disc-none": discMany(true); return true;
    case "contact-add": $("#contacts").insertAdjacentHTML("beforeend", contactRow({ rel: "Guardian" })); $("#contacts .contact:last-child .c-name").focus(); return true;
    case "contact-rm": { const c = el.closest(".contact"), was = c.querySelector("[name=mainc]").checked; c.remove(); dlgDirty = true; const m = $("#contacts [name=mainc]"); if (was && m) m.checked = true; return true; }
    case "seat-ask": { const r = recById(id); if (r && el.dataset.yes) { saveRec(Object.assign({}, r, { seatHand: r.cls })); save(); render(); } (askSeat.next || closeDialog)(); return true; }
    case "txn-split": payForm("fee", { edit: id, student: (recById(id) || {}).studentId, split: true }); return true;
    case "txn-edit": { const t = recById(id); if (!t) return true; if (!canPay(payKind(t), t.staffId)) { toast("Your role can't record this kind of payment, so it can't change it"); return true; } payForm(payKind(t), { edit: id, staff: t.staffId, student: t.studentId, acc: payKind(t) === "deposit" && t.type === "transfer" ? t.toAccountId : t.accountId }); return true; }
    case "txn-del": delForm(id); return true;
    case "adj-unpaid": $("#adj").insertAdjacentHTML("beforeend", adjRow({ name: `Unpaid leave, ${el.dataset.n} day${el.dataset.n === "1" ? "" : "s"}`, amount: -el.dataset.amount })); $("#unpaid").innerHTML = ""; dlgDirty = true; netPay(); return true;
    case "adj-add": $("#adj").insertAdjacentHTML("beforeend", adjRow({ minus: !!el.dataset.minus })); $("#adj .adj:last-child .aj-n").focus(); return true;
    case "adj-rm": el.closest(".adj").remove(); dlgDirty = true; netPay(); return true;
    case "ln-move": lineMove(el); return true;
    case "bill-line": $("#lines").insertAdjacentHTML("beforeend", $("#linesum") ? pickRow({}, true) : planRow()); $("#lines .line:last-child input").focus(); return true;
    case "bill-line-rm": el.closest(".line").remove(); dlgDirty = true; lineSum(); return true;
    case "bill-all": billEveryone(el.dataset.year); return true;
    case "plan-edit": planForm(id); return true;
    case "plan-del": { const p = recById(id); if (confirm(`Delete the ${p.year} fee structure of ${p.cls}? Fees already given to students stay.`)) { dropRec(p); closeDialog(); done("Deleted"); } return true; }
    case "pay": payForm(el.dataset.type, { student: el.dataset.student, staff: el.dataset.staff, acc: el.dataset.acc, of: el.dataset.of }); return true;
    case "txn-open": txnCard(id); return true;
    case "txn-void": voidForm(id); return true;
    case "item-add": $("#items").insertAdjacentHTML("beforeend", itemRow()); $("#items .item:last-child input").focus(); return true;
    case "mon-tick": document.querySelectorAll(".mon-on:not(:disabled)").forEach(c => { c.checked = !!el.dataset.on; }); dlgDirty = true; monAmount(); return true;
    case "item-rm": el.closest(".item").remove(); dlgDirty = true; sumItems(); return true;
    case "acc-setup": accountSetup(); return true;
    case "acc-edit": accountForm(id); return true;
    case "acc-book": ui.moTab = "book"; ui.mo_acc = id; ui.mo_type = ""; render(); return true;
    case "book-export": { const B = bookRows(); sheetOut("Cash book", B.rows.map(({ t, e, run }) => ({ Date: t.date, Number: t.receiptNo || "", Type: txnLabel(t), Category: t.category, Who: whoOf(t), Account: accName(t.accountId), "To account": t.toAccountId ? accName(t.toAccountId) : "", In: e > 0 ? e / 100 : "", Out: e < 0 ? -e / 100 : "", Moved: t.type === "transfer" && !B.acc && !t.voided ? cents(t.amount) / 100 : "", Balance: run / 100, How: t.method, Reference: t.ref, Details: [...(t.items || []).map(i => i.name + (i.amount ? ` ${i.amount}` : "")), t.desc, t.reason].filter(Boolean).join("; "), Note: t.note, "Recorded by": t.by, Cancelled: t.voided ? t.voidReason : "" })), "cash-book"); return true; }
    case "school-go": ui.view = el.dataset.view; if (el.dataset.view === "money") { ui.moTab = el.dataset.tab; ui.mo_acc = ui.mo_type = ui.mo_range = ""; } render(); window.scrollTo(0, 0); return true;
  }
  return false;
}
