/* Vstars 出欠 — 管理: 会計 (SQL 44)
* サークル会計 (練習会費・体育館代・その他収支・現金残高)。
* 表示・操作は owner (星直樹) だけ。他の admin にはタブ自体を出さない
* (admin-app.js 側の出し分け) し、本画面も role を再確認してから描く
* (fail-closed)。サーバー側も全 RPC が _require_owner で弾く。
* ルートは admin-app.js の #/admin/accounting。
*/
'use strict';

(function () {
function viewEl() { return document.getElementById('view');}
function Api() { return window.VstarsApi;}
function UI() { return window.VstarsUI;}
function App() { return window.VstarsAdminApp;}

function el(tag, cls, text) {
var e = document.createElement(tag);
if (cls) { e.className = cls;}
if (text!== undefined && text!== null) { e.textContent = text;}
return e;
}

function fieldRow(form, labelText, input) {
var div = document.createElement('div');
div.className = 'field';
var label = document.createElement('label');
label.textContent = labelText;
div.appendChild(label);
div.appendChild(input);
form.appendChild(div);
return input;
}

function inputOf(type, value) {
var i = document.createElement('input');
i.type = type;
if (value!== undefined && value!== null) { i.value = value;}
return i;
}

function yen(n) {
return '¥' + Number(n || 0).toLocaleString('ja-JP');
}

async function renderAdminAccounting() {
var view = App().adminHeader(viewEl(), 'accounting', '会計');
var wrap = el('div');
view.appendChild(wrap);

// 二重ガード: タブ出し分け (admin-app.js) に加え、画面側でも
// owner でなければ何も描かない。RPC 側も owner-only。
var role = null;
try { role = await Api().adminGetMyRole();} catch (e) { role = null;}
if (role!== 'owner') {
wrap.appendChild(el('p', null, 'この画面はオーナーのみ表示できます。'));
return;
}
await loadAll(wrap);
}

async function loadAll(wrap) {
wrap.innerHTML = '';
wrap.appendChild(el('p', null, '読み込み中…'));
var summary, fees, entries;
try {
summary = await Api().ownerAccountingSummary();
fees = await Api().ownerListPracticeFees(null, null);
entries = await Api().ownerListAccountingEntries(null, null, 200);
} catch (e) {
wrap.innerHTML = '';
UI().showError(wrap, '会計データを取得できませんでした。' + (e && e.message? ' ' + e.message: ''), function () { loadAll(wrap);});
return;
}
wrap.innerHTML = '';
wrap.appendChild(buildSummaryCard(summary));
wrap.appendChild(buildEntryForm(wrap));
wrap.appendChild(buildPracticeFees(fees, wrap));
wrap.appendChild(buildEntries(entries, wrap));
wrap.appendChild(buildSettings(summary, wrap));
}

// --- 残高カード -----------------------------------------------------------
function buildSummaryCard(s) {
var card = el('section', 'practice-card');
card.appendChild(el('h2', 'section-title', 'サークル現金残高'));
var big = el('p', null, yen(s.balance));
big.style.fontSize = '28px';
big.style.fontWeight = '700';
card.appendChild(big);
var rows = [
['期首残高', s.opening_balance],
['練習会費収入（開催済み）', s.practice_fee_income],
['その他収入', s.other_income],
['支出合計（体育館代含む）', s.total_expense]
];
rows.forEach(function (r) {
var p = el('p', null, r[0] + '：' + yen(r[1]));
card.appendChild(p);
});
// 今後の見込み (SQL 45): 未来の練習分は残高に含めず別枠で出す。
card.appendChild(el('h2', 'section-title', '今後の見込み'));
var expRows = [
['会費見込み（未来の練習）', '+' + yen(s.expected_practice_fee_income)],
['体育館代見込み', '−' + yen(s.expected_gym_fee)],
['見込み込みの残高', yen(s.expected_balance)]
];
expRows.forEach(function (r) {
var p = el('p', null, r[0] + '：' + r[1]);
card.appendChild(p);
});
return card;
}

// --- 収支の手入力フォーム ---------------------------------------------------
function buildEntryForm(wrap) {
var form = el('form', 'form practice-card');
form.noValidate = true;
form.appendChild(el('h2', 'section-title', '収支を追加'));
var dateI = fieldRow(form, '日付', inputOf('date', UI().jstTodayStr()));
var dirSel = document.createElement('select');
[['expense', '支出'], ['income', '収入']].forEach(function (kv) {
var o = document.createElement('option');
o.value = kv[0]; o.textContent = kv[1];
dirSel.appendChild(o);
});
fieldRow(form, '区分', dirSel);
var titleI = fieldRow(form, '項目名', inputOf('text', ''));
titleI.placeholder = '例: ボール購入 / 大会参加費の返金';
var amountI = fieldRow(form, '金額（円）', inputOf('number', ''));
amountI.min = '1';
var memoI = fieldRow(form, 'メモ', inputOf('text', ''));
var err = el('p', 'field-error'); err.hidden = true; form.appendChild(err);
var submit = el('button', 'btn btn-navy btn-large', '追加する');
submit.type = 'submit';
form.appendChild(submit);
form.addEventListener('submit', async function (e) {
e.preventDefault();
err.hidden = true;
var amount = parseInt(amountI.value, 10);
if (!dateI.value ||!titleI.value.trim() ||!amount || amount <= 0) {
err.textContent = '日付・項目名・金額（1円以上）を入力してください。';
err.hidden = false;
return;
}
submit.disabled = true;
try {
await Api().ownerAddAccountingEntry({
entryDate: dateI.value, direction: dirSel.value,
title: titleI.value.trim(), amount: amount,
memo: memoI.value.trim() || null
});
UI().toast('収支を追加しました。');
await loadAll(wrap);
} catch (ex) {
err.textContent = '追加できませんでした。' + (ex && ex.message? ' ' + ex.message: '');
err.hidden = false;
submit.disabled = false;
}
});
return form;
}

// --- 練習ごとの会費・体育館代 ------------------------------------------------
function buildPracticeFees(fees, wrap) {
var card = el('section', 'practice-card');
card.appendChild(el('h2', 'section-title', '練習ごとの会費・体育館代'));
if (!fees || fees.length === 0) {
card.appendChild(el('p', null, '練習がありません。'));
return card;
}
fees.forEach(function (f) {
var row = el('div');
var head = UI().fmtDateTimeJST(f.practice_date, f.start_time, null)
+ ' ' + (f.venue || '')
+ (f.status === 'cancelled'? '（中止）': '')
+ (f.fee_finalized? '（会費確定済み）': '');
row.appendChild(el('p', null, head));
row.appendChild(el('p', null,
'会費 ' + yen(f.fee_amount)
+ '（対象 ' + f.paying_member_count + '人'
+ '＋ゲスト ' + f.guest_count + '人'
+ '／管理者除外 ' + f.excluded_admin_count + '人）'
+ '　体育館代 ' + (f.gym_fee_amount? yen(f.gym_fee_amount): '未計上')));
if (f.status === 'cancelled') {
card.appendChild(row);
return;
}
if (f.fee_finalized) {
// 確定済み: スナップショット表示のみ。ゲスト人数は変更不可
// (サーバー側も fee_finalized で拒否)。訂正は確定解除から。
var unBtn = el('button', 'btn btn-small btn-ghost', '会費の確定を解除');
unBtn.type = 'button';
unBtn.addEventListener('click', async function () {
if (!window.confirm('会費の確定を解除しますか？（金額は現在の出欠・権限で再計算されます）')) { return;}
unBtn.disabled = true;
try {
await Api().ownerUnfinalizePracticeFee(f.practice_id);
UI().toast('確定を解除しました。');
await loadAll(wrap);
} catch (ex) {
UI().toast('解除できませんでした。');
unBtn.disabled = false;
}
});
row.appendChild(unBtn);
card.appendChild(row);
return;
}
// ゲスト人数の編集 (owner のみ・開催後に実数を入れる想定)
var gI = inputOf('number', f.guest_count);
gI.min = '0'; gI.style.width = '72px';
var gBtn = el('button', 'btn btn-small btn-ghost', 'ゲスト人数を保存');
gBtn.type = 'button';
gBtn.addEventListener('click', async function () {
var g = parseInt(gI.value, 10);
if (isNaN(g) || g < 0) { UI().toast('ゲスト人数は0以上で入力してください。'); return;}
gBtn.disabled = true;
try {
await Api().ownerSetPracticeGuestCount(f.practice_id, g);
UI().toast('ゲスト人数を保存しました。');
await loadAll(wrap);
} catch (ex) {
UI().toast('保存できませんでした。');
gBtn.disabled = false;
}
});
row.appendChild(gI);
row.appendChild(gBtn);
// 会費の確定 (練習日を過ぎた練習のみサーバーが受理する。
// 当日・未来の練習では not_past_practice で弾かれるためボタンを出さない)
if (f.practice_date < UI().jstTodayStr()) {
var finBtn = el('button', 'btn btn-small btn-navy', '会費を確定');
finBtn.type = 'button';
finBtn.addEventListener('click', async function () {
if (!window.confirm('この練習の会費を確定しますか？（確定後は出欠・管理者権限が変わっても金額は変わりません）')) { return;}
finBtn.disabled = true;
try {
await Api().ownerFinalizePracticeFee(f.practice_id);
UI().toast('会費を確定しました。');
await loadAll(wrap);
} catch (ex) {
UI().toast('確定できませんでした。' + (ex && ex.message? ' ' + ex.message: ''));
finBtn.disabled = false;
}
});
row.appendChild(finBtn);
}
card.appendChild(row);
});
return card;
}

// --- 収支一覧 (編集・削除) ---------------------------------------------------
function buildEntries(entries, wrap) {
var card = el('section', 'practice-card');
card.appendChild(el('h2', 'section-title', '収支一覧'));
if (!entries || entries.length === 0) {
card.appendChild(el('p', null, '収支の記録がありません。'));
return card;
}
entries.forEach(function (e) {
var row = el('div');
var sign = e.direction === 'income'? '+': '−';
row.appendChild(el('p', null,
e.entry_date + '　' + e.title + '　' + sign + yen(e.amount)
+ (e.source === 'auto_gym_fee'? '（自動計上）': '')
+ (e.memo? '　' + e.memo: '')));
var del = el('button', 'btn btn-small btn-ghost', '削除');
del.type = 'button';
del.addEventListener('click', async function () {
if (!window.confirm('この収支を削除しますか？')) { return;}
del.disabled = true;
try {
await Api().ownerDeleteAccountingEntry(e.id);
UI().toast('削除しました。');
await loadAll(wrap);
} catch (ex) {
UI().toast('削除できませんでした。');
del.disabled = false;
}
});
row.appendChild(del);
card.appendChild(row);
});
return card;
}

// --- 設定: 期首残高 -----------------------------------------------------------
function buildSettings(summary, wrap) {
var form = el('form', 'form practice-card');
form.noValidate = true;
form.appendChild(el('h2', 'section-title', '設定'));
var openI = fieldRow(form, '期首残高（円）', inputOf('number', summary.opening_balance));
openI.min = '0';
var submit = el('button', 'btn btn-navy', '期首残高を保存');
submit.type = 'submit';
form.appendChild(submit);
form.addEventListener('submit', async function (e) {
e.preventDefault();
var amount = parseInt(openI.value, 10);
if (isNaN(amount) || amount < 0) { UI().toast('期首残高は0以上で入力してください。'); return;}
submit.disabled = true;
try {
await Api().ownerSetOpeningBalance(amount);
UI().toast('期首残高を保存しました。');
await loadAll(wrap);
} catch (ex) {
UI().toast('保存できませんでした。');
submit.disabled = false;
}
});
return form;
}

window.VstarsAdminAccounting = {
renderAdminAccounting: renderAdminAccounting
};
})();
