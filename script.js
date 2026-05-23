'use strict';

/* ── Expense Canvas V1 ── */

/* ── State ── */
const S = {
  expenses: [],
  tags: { '食費': '#4fc3f7', '交際費': '#ff8a65', '趣味': '#ce93d8', '住居': '#81c784', '交通費': '#ffd54f', 'その他': '#90a4ae' },
  nextId: 1,
  premium: false,
  // Canvas state
  bubbles: [],           // { tag, x, y, r, color, amount, count }
  camX: 0, camY: 0, panX: 0, panY: 0, isPanning: false,
  dragBubble: null, dragOffX: 0, dragOffY: 0,
  editingId: null,       // tag name when editing
};

const STORAGE_KEY = 'expense_canvas_v1';
const PREMIUM_KEY = 'expense_canvas_premium';

/* ── DOM Refs ── */
const $ = id => document.getElementById(id);
const canvas = $('expenseCanvas');
const ctx = canvas.getContext('2d');

/* ── Persistence ── */
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ expenses: S.expenses, tags: S.tags, nextId: S.nextId, bubbles: S.bubbles.map(b => ({ tag: b.tag, x: b.x, y: b.y })) })); } catch {}
}
function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      S.expenses = d.expenses || [];
      S.tags = d.tags || S.tags;
      S.nextId = d.nextId || 1;
      if (d.bubbles) {
        d.bubbles.forEach(b => { const existing = S.bubbles.find(eb => eb.tag === b.tag); if (existing) { existing.x = b.x; existing.y = b.y; } });
      }
    }
  } catch {}
  try { S.premium = !!localStorage.getItem(PREMIUM_KEY); } catch {}
}
load();

/* ── Utilities ── */
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast' + (type ? ' ' + type : '');
  el.textContent = msg;
  $('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function formatYen(n) { return '¥' + Number(n).toLocaleString(); }

function getColorForTag(tag) { return S.tags[tag] || '#90a4ae'; }

/* ── Canvas Bubble Layout ── */
function computeBubbles() {
  const tagMap = {};
  S.expenses.forEach(e => {
    if (!tagMap[e.tag]) tagMap[e.tag] = { amount: 0, count: 0 };
    tagMap[e.tag].amount += e.amount;
    tagMap[e.tag].count++;
  });

  const total = S.expenses.reduce((s, e) => s + e.amount, 0);
  const cw = canvas.width, ch = canvas.height;
  const margin = 60;
  const availableW = cw - margin * 2;
  const availableH = ch - margin * 2;
  const centerX = cw / 2, centerY = ch / 2;

  const tags = Object.keys(tagMap);
  S.bubbles = tags.map((tag, i) => {
    const existing = S.bubbles.find(b => b.tag === tag);
    const amount = tagMap[tag].amount;
    const ratio = total > 0 ? amount / total : 0;
    const r = Math.max(20, Math.min(90, 30 + ratio * 240));
    const color = getColorForTag(tag);
    const angle = (i / tags.length) * Math.PI * 2 - Math.PI / 2;
    const dist = 50 + (1 - ratio) * 120;
    let x = existing ? existing.x : centerX + Math.cos(angle) * dist;
    let y = existing ? existing.y : centerY + Math.sin(angle) * dist;
    x = Math.max(margin + r, Math.min(cw - margin - r, x));
    y = Math.max(margin + r, Math.min(ch - margin - r, y));
    return { tag, x, y, r, color, amount, count: tagMap[tag].count };
  });
}

/* ── Drawing ── */
function draw() {
  const cw = canvas.width, ch = canvas.height;
  ctx.clearRect(0, 0, cw, ch);

  // Background grid
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  const gridSize = 40;
  for (let x = 0; x <= cw; x += gridSize) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke(); }
  for (let y = 0; y <= ch; y += gridSize) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke(); }

  // Connection lines between bubbles
  if (S.bubbles.length > 1) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i < S.bubbles.length; i++) {
      for (let j = i + 1; j < S.bubbles.length; j++) {
        const a = S.bubbles[i], b = S.bubbles[j];
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
  }

  // Draw bubbles
  S.bubbles.forEach(b => {
    ctx.save();
    // Shadow
    ctx.shadowColor = b.color + '40';
    ctx.shadowBlur = 20;

    // Circle
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fillStyle = b.color + '30';
    ctx.fill();
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.shadowBlur = 0;

    // Label
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.max(11, Math.min(16, b.r * 0.28)) + 'px "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.tag, b.x, b.y - 8);
    ctx.font = Math.max(10, Math.min(14, b.r * 0.22)) + 'px "JetBrains Mono", monospace';
    ctx.fillStyle = b.color;
    ctx.fillText(formatYen(b.amount), b.x, b.y + 12);
  });

  updateEmptyState();
}

function updateEmptyState() {
  const msg = $('emptyCanvasMessage');
  msg.hidden = S.expenses.length > 0;
}

function renderCanvas() {
  computeBubbles();
  draw();
}

/* ── Canvas Interaction ── */
function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
}

function hitTestBubble(x, y) {
  for (let i = S.bubbles.length - 1; i >= 0; i--) {
    const b = S.bubbles[i];
    const dx = x - b.x, dy = y - b.y;
    if (dx * dx + dy * dy <= b.r * b.r) return b;
  }
  return null;
}

canvas.addEventListener('mousedown', e => {
  const pt = getCanvasCoords(e);
  const b = hitTestBubble(pt.x, pt.y);
  if (b) {
    S.dragBubble = b;
    S.dragOffX = pt.x - b.x;
    S.dragOffY = pt.y - b.y;
  } else {
    S.isPanning = true;
    S.panX = pt.x; S.panY = pt.y;
  }
});

canvas.addEventListener('mousemove', e => {
  const pt = getCanvasCoords(e);
  if (S.dragBubble) {
    S.dragBubble.x = pt.x - S.dragOffX;
    S.dragBubble.y = pt.y - S.dragOffY;
    draw();
  } else if (S.isPanning) {
    const dx = pt.x - S.panX, dy = pt.y - S.panY;
    S.bubbles.forEach(b => { b.x += dx; b.y += dy; });
    S.panX = pt.x; S.panY = pt.y;
    draw();
  } else {
    const b = hitTestBubble(pt.x, pt.y);
    canvas.style.cursor = b ? 'pointer' : 'grab';
  }
});

canvas.addEventListener('mouseup', e => {
  if (S.dragBubble) { S.dragBubble = null; save(); }
  S.isPanning = false;
});

canvas.addEventListener('mouseleave', () => { S.dragBubble = null; S.isPanning = false; });

// Touch support
canvas.addEventListener('touchstart', e => { e.preventDefault(); const pt = getCanvasCoords(e); const b = hitTestBubble(pt.x, pt.y); if (b) { S.dragBubble = b; S.dragOffX = pt.x - b.x; S.dragOffY = pt.y - b.y; } else { S.isPanning = true; S.panX = pt.x; S.panY = pt.y; } }, { passive: false });
canvas.addEventListener('touchmove', e => { e.preventDefault(); const pt = getCanvasCoords(e); if (S.dragBubble) { S.dragBubble.x = pt.x - S.dragOffX; S.dragBubble.y = pt.y - S.dragOffY; draw(); } else if (S.isPanning) { const dx = pt.x - S.panX, dy = pt.y - S.panY; S.bubbles.forEach(b => { b.x += dx; b.y += dy; }); S.panX = pt.x; S.panY = pt.y; draw(); } }, { passive: false });
canvas.addEventListener('touchend', e => { e.preventDefault(); if (S.dragBubble) { S.dragBubble = null; save(); } S.isPanning = false; }, { passive: false });

canvas.addEventListener('dblclick', e => {
  const pt = getCanvasCoords(e);
  const b = hitTestBubble(pt.x, pt.y);
  if (b) showBubblePopup(b.tag);
});

/* ── Bubble Popup ── */
function showBubblePopup(tag) {
  const items = S.expenses.filter(e => e.tag === tag);
  const total = items.reduce((s, e) => s + e.amount, 0);
  $('popupTag').textContent = '🔵 ' + tag;
  $('popupTotal').textContent = formatYen(total);
  $('popupList').innerHTML = items.sort((a,b) => new Date(b.date) - new Date(a.date)).map(e =>
    `<li><span>${e.date} ${e.memo ? '— ' + e.memo : ''}</span><span>${formatYen(e.amount)}</span></li>`
  ).join('');
  $('bubblePopup').classList.add('open');
  $('popupEditTag').onclick = () => { closePopups(); openExpenseForm(null, tag); };
  $('popupDelete').onclick = () => { if (confirm(`"${tag}" タグの全${items.length}件を削除しますか？`)) { S.expenses = S.expenses.filter(e => e.tag !== tag); delete S.tags[tag]; save(); renderCanvas(); closePopups(); toast('🗑️ ' + tag + ' を削除しました'); } };
}

/* ── Expense Modal ── */
function openExpenseForm(expense, presetTag) {
  S.editingId = expense ? expense.id : null;
  $('modalTitle').textContent = expense ? '支出を編集' : '支出を追加';
  $('expAmount').value = expense ? expense.amount : '';
  $('expDate').value = expense ? expense.date : new Date().toISOString().slice(0, 10);
  $('expMemo').value = expense ? (expense.memo || '') : '';
  populateTagSelect(presetTag || (expense ? expense.tag : null));
  $('expenseModal').classList.add('open');
}

function populateTagSelect(selected) {
  const sel = $('expTag');
  sel.innerHTML = Object.keys(S.tags).map(t =>
    `<option value="${t}"${t === selected ? ' selected' : ''}>${t}</option>`
  ).join('');
}

$('btnAdd').addEventListener('click', () => openExpenseForm(null));
$('btnEmptyAdd').addEventListener('click', () => openExpenseForm(null));

document.querySelectorAll('.modal-close').forEach(el => {
  el.addEventListener('click', () => closePopups());
});

function closePopups() {
  document.querySelectorAll('.modal-overlay.open, .popup-overlay.open').forEach(el => el.classList.remove('open'));
  S.editingId = null;
  $('newTagGroup').hidden = true;
  $('newTagInput').value = '';
}

// Close on overlay click
document.querySelectorAll('.modal-overlay, .popup-overlay').forEach(el => {
  el.addEventListener('click', e => { if (e.target === el) closePopups(); });
});

// New tag form
$('btnNewTagForm').addEventListener('click', () => { $('newTagGroup').hidden = !$('newTagGroup').hidden; });
$('btnAddNewTag').addEventListener('click', () => {
  const name = $('newTagInput').value.trim();
  if (!name) return toast('タグ名を入力してください', 'error');
  if (S.tags[name]) return toast('既存のタグです', 'error');
  S.tags[name] = $('newTagColor').value;
  populateTagSelect(name);
  $('newTagGroup').hidden = true;
  $('newTagInput').value = '';
  save();
  toast('✅ タグ「' + name + '」を作成しました');
});

// Save expense
$('expenseForm').addEventListener('submit', e => {
  e.preventDefault();
  const amount = parseInt($('expAmount').value);
  const date = $('expDate').value;
  const tag = $('expTag').value;
  const memo = $('expMemo').value.trim();

  if (!amount || amount < 1) return toast('金額を入力してください', 'error');
  if (!date) return toast('日付を入力してください', 'error');

  if (S.editingId) {
    const exp = S.expenses.find(e => e.id === S.editingId);
    if (exp) { exp.amount = amount; exp.date = date; exp.tag = tag; exp.memo = memo; }
  } else {
    S.expenses.push({ id: S.nextId++, amount, date, tag, memo });
  }
  save();
  closePopups();
  renderCanvas();
  updateTotals();
  toast(S.editingId ? '✅ 更新しました' : '✅ 支出を追加しました');
});

$('btnCancelExpense').addEventListener('click', closePopups);

/* ── Totals ── */
function updateTotals() {
  const total = S.expenses.reduce((s, e) => s + e.amount, 0);
  $('totalDisplay').textContent = '総支出: ' + formatYen(total);
  $('countDisplay').textContent = '(' + S.expenses.length + '件)';
}

/* ── Canvas Controls ── */
$('btnResetView').addEventListener('click', () => {
  S.bubbles = [];
  renderCanvas();
  toast('🔄 ビューをリセットしました');
});

$('btnAutoArrange').addEventListener('click', () => {
  S.bubbles = [];
  renderCanvas();
  toast('✨ 自動整列しました');
});

/* ── Export ── */
$('btnExport').addEventListener('click', () => {
  if (!S.premium && S.expenses.length > 0) {
    const last30 = S.expenses.filter(e => new Date(e.date) > Date.now() - 30 * 86400000);
    const data = { exportedAt: new Date().toISOString(), expenses: last30, tags: S.tags };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'expense-canvas-30d.json'; a.click();
    URL.revokeObjectURL(url);
    toast('📥 30日分をエクスポートしました');
  } else {
    const data = { exportedAt: new Date().toISOString(), expenses: S.expenses, tags: S.tags };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'expense-canvas.json'; a.click();
    URL.revokeObjectURL(url);
    toast('📥 全データをエクスポートしました');
  }
});

/* ── Premium ── */
$('btnPremium').addEventListener('click', () => {
  $('premiumModal').classList.add('open');
});
$('btnBuyPremium').addEventListener('click', () => {
  $('btnBuyPremium').disabled = true;
  $('btnBuyPremium').textContent = '🔄 決済処理中...';
  setTimeout(() => {
    S.premium = true;
    try { localStorage.setItem(PREMIUM_KEY, 'true'); } catch {}
    $('btnBuyPremium').textContent = '✅ 購入済み';
    toast('💎 プレミアムになりました！');
    setTimeout(() => closePopups(), 1000);
  }, 1200);
});

/* ── Tag Manager (accessible via bubble popup actions) ── */

/* ── Keyboard shortcuts ── */
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closePopups();
  if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !document.querySelector('.modal-overlay.open') && !e.target.closest('input,textarea,select')) {
    e.preventDefault(); openExpenseForm(null);
  }
});

/* ── Init ── */
function init() {
  renderCanvas();
  updateTotals();
}
init();

// PWA: register service worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('service-worker.js').catch(() => {});
}