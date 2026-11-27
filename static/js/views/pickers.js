// Reusable dialogs: exercise picker, food picker (search, recent, barcode scan, quantity) and food editor.
import { store } from '../store.js';
import { api } from '../api.js';
import { icon } from '../icons.js';
import { $, esc, num, parseNum, modal, toast, debounce, confirmDialog } from '../ui.js';
import { allExercises, MUSCLES } from '../exercises.js';
import { recipeMacros } from '../fitness.js';

// ================================================================= exercises
export function pickExercise() {
  return new Promise((resolve) => {
    let muscle = 'All';
    let done = false;
    const m = modal({
      title: 'Add exercise',
      body: `
        <div class="input-icon">${icon('search')}<input class="input" id="ex-q" placeholder="Search exercises" autocomplete="off"></div>
        <div class="chips mt" id="ex-muscles">${['All', ...MUSCLES].map((g) => `<button class="chip ${g === 'All' ? 'active' : ''}" data-m="${g}">${g}</button>`).join('')}</div>
        <div class="list mt" id="ex-list"></div>
        <div class="divider"></div>
        <details id="ex-new"><summary class="link" style="cursor:pointer">${icon('plus')} Create a custom exercise</summary>
          <form class="mt" id="ex-form">
            <div class="field"><label>Name</label><input class="input" name="name" required maxlength="60"></div>
            <div class="form-grid">
              <div class="field"><label>Muscle group</label><select class="input" name="muscle">${MUSCLES.map((g) => `<option>${g}</option>`).join('')}</select></div>
              <div class="field"><label>Equipment</label><select class="input" name="equipment">${['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Other'].map((g) => `<option>${g}</option>`).join('')}</select></div>
            </div>
            <button class="btn primary block" type="submit">Create and add</button>
          </form>
        </details>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const q = $('#ex-q', m.el);
    const draw = () => {
      const term = norm(q.value);
      const list = allExercises().filter((e) => (muscle === 'All' || e.muscle === muscle) && norm(e.name).includes(term));
      $('#ex-list', m.el).innerHTML = list.length ? list.map((e) => `
        <button class="row" data-id="${esc(e.id)}"><div class="grow"><div class="title">${esc(e.name)}</div>
          <div class="sub">${esc(e.muscle)} · ${esc(e.equipment)}${e.builtin ? '' : ' · custom'}</div></div>${icon('plus')}</button>`).join('')
        : '<div class="empty small">No exercise found. Create it below.</div>';
    };
    const finish = (ex) => { done = true; m.close(); resolve(ex); };
    q.oninput = draw;
    $('#ex-muscles', m.el).onclick = (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      muscle = b.dataset.m;
      $('#ex-muscles', m.el).querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === b));
      draw();
    };
    $('#ex-list', m.el).onclick = (e) => {
      const b = e.target.closest('[data-id]');
      if (b) finish(allExercises().find((x) => x.id === b.dataset.id));
    };
    $('#ex-form', m.el).onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (!f.name.trim()) return;
      const ex = await store.save('exercise', { name: f.name.trim(), muscle: f.muscle, equipment: f.equipment });
      finish({ ...ex, builtin: false });
    };
    draw();
    setTimeout(() => q.focus(), 50);
  });
}

// ================================================================= food search
export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

export const MEALS = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['dinner', 'Dinner'],
  ['snacks', 'Snacks'],
];

export function customFoods() {
  return store.list('food').map((f) => ({ ...f, source: 'custom' }));
}

export function recipeFoods() {
  return store.list('recipe').map((r) => {
    const m = recipeMacros(r);
    return {
      id: 'recipe:' + r.id, recipeId: r.id, name: r.name, brand: 'Recipe',
      kcal: m.per100.kcal, p: m.per100.p, c: m.per100.c, f: m.per100.f,
      serving: m.servingGrams > 0 ? { name: '1 serving', g: Math.round(m.servingGrams) } : null,
      source: 'recipe',
    };
  });
}

function recentFoods() {
  const seen = new Set();
  const out = [];
  const entries = store.list('entry').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  for (const e of entries) {
    const key = norm(e.name + '|' + (e.brand || ''));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: e.foodId || 'recent:' + key, name: e.name, brand: e.brand || '',
      kcal: e.per100.kcal, p: e.per100.p, c: e.per100.c, f: e.per100.f,
      serving: e.serving || null, source: 'recent', lastGrams: e.grams,
    });
    if (out.length >= 25) break;
  }
  return out;
}

function searchFoods(query, scope) {
  const pools = {
    all: () => [...recipeFoods(), ...customFoods(), ...store.foods],
    mine: customFoods,
    recipes: recipeFoods,
  };
  const words = norm(query).split(/\s+/).filter(Boolean);
  const out = [];
  for (const f of pools[scope]()) {
    const hay = norm(f.name + ' ' + (f.brand || ''));
    if (!words.every((w) => hay.includes(w))) continue;
    const n = norm(f.name);
    let score = n.startsWith(words[0] || '') ? 0 : hay.split(/[\s,()/-]+/).some((t) => t.startsWith(words[0] || '')) ? 1 : 2;
    if (f.source === 'custom' || f.source === 'recipe') score -= 0.5;
    if (f.source === 'generic') score -= 0.2;
    out.push([score, n.length, f]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return out.slice(0, 60).map((x) => x[2]);
}

function foodRow(f) {
  const tag = f.source === 'recipe' ? '<span class="badge accent">Recipe</span>' : f.source === 'custom' ? '<span class="badge">Mine</span>' : '';
  return `<button class="row" data-food="${esc(f.id)}">
    <div class="grow"><div class="title">${esc(f.name)}</div>
      <div class="sub">${f.brand ? esc(f.brand) + ' · ' : ''}${num(f.kcal)} kcal · P ${num(f.p, 1)} · C ${num(f.c, 1)} · F ${num(f.f, 1)} <span class="faint">/100 g</span></div></div>
    ${tag}</button>`;
}

/**
 * Food picker. Resolves { food, grams, meal, unit } or null.
 * opts: { title, meal, showMeal, food (skip straight to quantity), confirmLabel }
 */
export function pickFood(opts = {}) {
  return new Promise((resolve) => {
    let scope = 'all';
    let online = [];
    let resolved = false;
    let stopScan = () => {};
    const index = new Map();
    const m = modal({
      title: opts.title || 'Add food',
      onClose: () => { stopScan(); if (!resolved) resolve(null); },
    });

    const finish = (val) => { resolved = true; stopScan(); m.close(); resolve(val); };

    // ---------------------------------------------------- step 1: search
    function showSearch() {
      stopScan();
      m.setTitle(opts.title || 'Add food');
      m.foot.hidden = true;
      m.body.innerHTML = `
        <div style="display:flex;gap:8px">
          <div class="input-icon" style="flex:1">${icon('search')}<input class="input" id="f-q" placeholder="Search foods (e.g. chicken, couscous)" autocomplete="off"></div>
          <button class="btn" id="f-scan" aria-label="Scan barcode">${icon('barcode')}</button>
        </div>
        <div class="chips mt" id="f-scope">
          ${[['all', 'All'], ['recent', 'Recent'], ['mine', 'My foods'], ['recipes', 'Recipes']].map(([k, l]) => `<button class="chip ${k === scope ? 'active' : ''}" data-s="${k}">${l}</button>`).join('')}
        </div>
        <div class="list mt" id="f-list"></div>
        <div id="f-online" class="mt"></div>
        <div class="divider"></div>
        <button class="link" id="f-new">${icon('plus')} Create a custom food</button>`;
      const q = $('#f-q', m.el);
      const draw = () => {
        const term = q.value.trim();
        let list;
        if (scope === 'recent' || (scope === 'all' && !term)) list = recentFoods().filter((f) => norm(f.name).includes(norm(term)));
        else list = searchFoods(term, scope);
        if (scope === 'all' && term) list = [...online.filter((f) => norm(f.name + f.brand).includes(norm(term).split(' ')[0])), ...list];
        list = dedupe(list);
        list.forEach((f) => index.set(f.id, f));
        const emptyMsg = scope === 'all' && !term ? 'Start typing to search the food database.'
          : scope === 'recent' ? 'Foods you log will show up here.'
          : scope === 'mine' ? 'You have no custom foods yet.'
          : scope === 'recipes' ? 'No recipes yet. Create one in My foods & recipes.' : 'No match in the local database.';
        $('#f-list', m.el).innerHTML = (scope === 'all' && !term && list.length ? '<div class="label">Recent</div>' : '')
          + (list.length ? list.map(foodRow).join('') : `<div class="empty small">${emptyMsg}</div>`);
        $('#f-online', m.el).innerHTML = scope === 'all' && term.length >= 2
          ? (navigator.onLine
            ? `<button class="btn block" id="f-off">${icon('search')} Search “${esc(term)}” in Open Food Facts</button>`
            : '<div class="offline-note">You are offline: searching the foods saved on this device only.</div>')
          : '';
      };
      q.oninput = debounce(draw, 120);
      $('#f-scope', m.el).onclick = (e) => {
        const b = e.target.closest('[data-s]');
        if (!b) return;
        scope = b.dataset.s;
        $('#f-scope', m.el).querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === b));
        draw();
      };
      $('#f-list', m.el).onclick = (e) => {
        const b = e.target.closest('[data-food]');
        if (b) showAmount(index.get(b.dataset.food));
      };
      $('#f-online', m.el).onclick = async (e) => {
        const b = e.target.closest('#f-off');
        if (!b) return;
        b.disabled = true;
        b.textContent = 'Searching…';
        try {
          const res = await api('/api/foods/online?q=' + encodeURIComponent(q.value.trim()));
          online = res.foods;
          await store.addFoods(res.foods);
          if (!res.foods.length) toast('No product found online');
        } catch (err) {
          toast(err.message, 'error');
        }
        draw();
      };
      $('#f-scan', m.el).onclick = showScan;
      $('#f-new', m.el).onclick = async () => {
        const food = await editFood({});
        if (food) showAmount({ ...food, source: 'custom' });
      };
      draw();
      setTimeout(() => q.focus(), 50);
    }

    // ---------------------------------------------------- step 2: quantity
    function showAmount(food) {
      stopScan();
      m.setTitle(food.name);
      const hasServing = food.serving?.g > 0;
      // Always start in grams (lifters weigh their food); one serving's weight as the default.
      const unit = 'g';
      let startAmount = 100;
      if (opts.grams != null) startAmount = opts.grams;
      else if (food.lastGrams) startAmount = food.lastGrams;
      else if (hasServing) startAmount = Math.round(food.serving.g);
      m.body.innerHTML = `
        ${food.brand ? `<div class="muted small">${esc(food.brand)}</div>` : ''}
        <div class="small faint" style="margin-bottom:14px">Per 100 g: ${num(food.kcal)} kcal · P ${num(food.p, 1)} g · C ${num(food.c, 1)} g · F ${num(food.f, 1)} g</div>
        <div class="form-grid">
          <div class="field"><label for="f-amt">Amount</label>
            <input class="input" id="f-amt" type="number" inputmode="decimal" min="0" step="any" value="${startAmount}"></div>
          <div class="field"><label for="f-unit">Unit</label>
            <select class="input" id="f-unit"><option value="g">grams</option>
              ${hasServing ? `<option value="serving" ${unit === 'serving' ? 'selected' : ''}>${esc(food.serving.name)} (${num(food.serving.g)} g)</option>` : ''}</select></div>
        </div>
        ${opts.showMeal ? `<div class="field"><label for="f-meal">Meal</label><select class="input" id="f-meal">
          ${MEALS.map(([k, l]) => `<option value="${k}" ${k === opts.meal ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
        <div class="card" style="background:var(--surface-2);border:0">
          <div class="row-between"><span class="muted">Calories</span><b class="big-num num" id="f-kcal" style="font-size:26px">0</b></div>
          <div class="macro-dots mt"><span>Protein <i class="mp" id="f-p">0</i> g</span><span>Carbs <i class="mc" id="f-c">0</i> g</span><span>Fat <i class="mf" id="f-f">0</i> g</span></div>
        </div>`;
      m.foot.hidden = false;
      m.foot.innerHTML = `<div class="btn-row">${opts.food ? '' : `<button class="btn" id="f-back">${icon('left')} Back</button>`}
        ${opts.allowDelete ? `<button class="btn danger" id="f-del">${icon('trash')} Delete</button>` : ''}
        <button class="btn primary" id="f-add">${esc(opts.confirmLabel || 'Add to diary')}</button></div>`;
      const del = $('#f-del', m.el);
      if (del) del.onclick = () => finish({ delete: true });
      const amt = $('#f-amt', m.el);
      const unitSel = $('#f-unit', m.el);
      const grams = () => {
        const a = parseNum(amt.value) || 0;
        return unitSel.value === 'serving' ? a * food.serving.g : a;
      };
      const upd = () => {
        const k = grams() / 100;
        $('#f-kcal', m.el).textContent = num(food.kcal * k);
        $('#f-p', m.el).textContent = num(food.p * k, 1);
        $('#f-c', m.el).textContent = num(food.c * k, 1);
        $('#f-f', m.el).textContent = num(food.f * k, 1);
      };
      amt.oninput = upd;
      unitSel.onchange = () => {
        const g = unitSel.value === 'serving' ? parseNum(amt.value) || 0 : (parseNum(amt.value) || 0) * food.serving.g;
        amt.value = unitSel.value === 'serving' ? +(g / food.serving.g).toFixed(2) : Math.round(g);
        upd();
      };
      const back = $('#f-back', m.el);
      if (back) back.onclick = showSearch;
      $('#f-add', m.el).onclick = () => {
        const g = grams();
        if (!(g > 0)) { toast('Enter an amount', 'error'); return; }
        finish({ food, grams: Math.round(g * 10) / 10, meal: $('#f-meal', m.el)?.value || opts.meal, unit: unitSel.value });
      };
      upd();
      setTimeout(() => { amt.focus(); amt.select(); }, 50);
    }

    // ---------------------------------------------------- barcode scanner
    async function showScan() {
      m.setTitle('Scan a barcode');
      m.foot.hidden = true;
      m.body.innerHTML = `
        <div class="scanner"><video id="f-video" playsinline muted></video></div>
        <p class="small muted" id="f-scanmsg" style="text-align:center">Point the camera at the barcode of a packaged product.</p>
        <form id="f-manual" style="display:flex;gap:8px">
          <input class="input" name="code" inputmode="numeric" pattern="[0-9]*" placeholder="Or type the barcode number">
          <button class="btn" type="submit">Look up</button>
        </form>
        <button class="link mt" id="f-cancel">${icon('left')} Back to search</button>`;
      $('#f-cancel', m.el).onclick = showSearch;
      $('#f-manual', m.el).onsubmit = (e) => {
        e.preventDefault();
        const code = new FormData(e.target).get('code').trim();
        if (/^\d{6,14}$/.test(code)) lookupBarcode(code);
        else toast('A barcode has 8 to 13 digits', 'error');
      };
      const msg = (t) => { const el = $('#f-scanmsg', m.el); if (el) el.textContent = t; };
      const video = $('#f-video', m.el);
      const onCode = (code) => { stopScan(); lookupBarcode(code); };

      if (!navigator.mediaDevices?.getUserMedia) {
        msg('Camera not available here (it needs HTTPS or localhost). Type the barcode instead.');
        return;
      }
      try {
        if ('BarcodeDetector' in window) {
          const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          video.srcObject = stream;
          await video.play();
          let alive = true;
          stopScan = () => { alive = false; stream.getTracks().forEach((t) => t.stop()); stopScan = () => {}; };
          const loop = async () => {
            if (!alive) return;
            try {
              const codes = await detector.detect(video);
              if (codes.length) return onCode(codes[0].rawValue);
            } catch { /* frame not ready */ }
            setTimeout(loop, 250);
          };
          loop();
        } else {
          msg('Loading scanner…');
          await loadScript('https://unpkg.com/@zxing/browser@0.1.5/umd/zxing-browser.min.js');
          const reader = new window.ZXingBrowser.BrowserMultiFormatReader();
          const controls = await reader.decodeFromVideoDevice(undefined, video, (result) => {
            if (result) onCode(result.getText());
          });
          stopScan = () => { controls.stop(); stopScan = () => {}; };
          msg('Point the camera at the barcode of a packaged product.');
        }
      } catch (err) {
        console.warn(err);
        msg(err?.name === 'NotAllowedError' ? 'Camera permission was refused. Type the barcode instead.' : 'Could not start the camera. Type the barcode instead.');
      }
    }

    async function lookupBarcode(code) {
      const local = [...customFoods(), ...store.foods].find((f) => f.barcode === code);
      if (local) return showAmount(local);
      if (!navigator.onLine) {
        toast('Offline: this product is not saved on your device yet', 'error');
        return showSearch();
      }
      m.body.innerHTML = '<div class="empty">Looking up product…</div>';
      try {
        const { food } = await api('/api/foods/barcode/' + code);
        await store.addFoods([food]);
        showAmount(food);
      } catch (err) {
        if (err.status === 404) {
          m.body.innerHTML = `<div class="empty">${icon('barcode')}<div><b>Product ${esc(code)} not found.</b></div>
            <p class="small">Add it yourself: it will be saved in your foods.</p>
            <button class="btn primary" id="f-create">Create this food</button>
            <div class="mt"><button class="link" id="f-back2">Back to search</button></div></div>`;
          $('#f-back2', m.el).onclick = showSearch;
          $('#f-create', m.el).onclick = async () => {
            const food = await editFood({ barcode: code });
            if (food) showAmount({ ...food, source: 'custom' });
          };
        } else {
          toast(err.message, 'error');
          showSearch();
        }
      }
    }

    if (opts.food) showAmount(opts.food);
    else showSearch();
  });
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((f) => {
    const k = f.id;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const loaded = {};
function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = () => { delete loaded[src]; rej(new Error('Scanner could not be loaded (offline?)')); };
      document.head.append(s);
    });
  }
  return loaded[src];
}

// ================================================================= custom food editor
/** Create / edit a custom food. Resolves the saved food, or null. */
export function editFood(initial = {}) {
  return new Promise((resolve) => {
    let done = false;
    const f = initial;
    const v = (x) => (x === undefined || x === null ? '' : x);
    const m = modal({
      title: f.id ? 'Edit food' : 'New food',
      body: `<form id="fe-form" novalidate>
        <div class="field"><label>Name</label><input class="input" name="name" required maxlength="80" value="${esc(v(f.name))}" placeholder="e.g. Grandma's lablabi"></div>
        <div class="form-grid">
          <div class="field"><label>Brand (optional)</label><input class="input" name="brand" maxlength="60" value="${esc(v(f.brand))}"></div>
          <div class="field"><label>Barcode (optional)</label><input class="input" name="barcode" inputmode="numeric" value="${esc(v(f.barcode))}"></div>
        </div>
        <div class="label" style="margin-bottom:8px">Nutrition per 100 g</div>
        <div class="form-grid">
          <div class="field"><label>Protein (g)</label><input class="input" name="p" type="number" inputmode="decimal" step="any" min="0" value="${v(f.p)}"></div>
          <div class="field"><label>Carbs (g)</label><input class="input" name="c" type="number" inputmode="decimal" step="any" min="0" value="${v(f.c)}"></div>
          <div class="field"><label>Fat (g)</label><input class="input" name="f" type="number" inputmode="decimal" step="any" min="0" value="${v(f.f)}"></div>
          <div class="field"><label>Calories (kcal)</label><input class="input" name="kcal" type="number" inputmode="decimal" step="any" min="0" value="${v(f.kcal)}" placeholder="auto"></div>
        </div>
        <div class="form-grid">
          <div class="field"><label>Serving name (optional)</label><input class="input" name="sname" maxlength="40" value="${esc(v(f.serving?.name))}" placeholder="1 bowl"></div>
          <div class="field"><label>Serving size (g)</label><input class="input" name="sg" type="number" inputmode="decimal" step="any" min="0" value="${v(f.serving?.g)}"></div>
        </div>
        <div class="form-error" id="fe-err"></div>
      </form>`,
      foot: `<div class="btn-row">${f.id ? `<button class="btn danger" id="fe-del">${icon('trash')} Delete</button>` : ''}
        <button class="btn primary" id="fe-save">Save food</button></div>`,
      onClose: () => { if (!done) resolve(null); },
    });
    const form = $('#fe-form', m.el);
    $('#fe-save', m.el).onclick = async () => {
      const d = Object.fromEntries(new FormData(form));
      const p = parseNum(d.p) || 0, c = parseNum(d.c) || 0, fat = parseNum(d.f) || 0;
      let kcal = parseNum(d.kcal);
      if (kcal == null) kcal = Math.round(p * 4 + c * 4 + fat * 9);
      const err = $('#fe-err', m.el);
      if (!d.name.trim()) { err.textContent = 'Give the food a name.'; return; }
      if (p + c + fat > 100.5) { err.textContent = 'Protein + carbs + fat cannot exceed 100 g per 100 g.'; return; }
      const sg = parseNum(d.sg);
      const food = {
        ...(f.id ? { id: f.id } : {}),
        name: d.name.trim(), brand: d.brand.trim(), barcode: d.barcode.trim() || null,
        kcal, p, c, f: fat,
        serving: sg > 0 ? { name: d.sname.trim() || '1 serving', g: sg } : null,
      };
      const saved = await store.save('food', food);
      done = true;
      m.close();
      toast('Food saved');
      resolve(saved);
    };
    const del = $('#fe-del', m.el);
    if (del) del.onclick = async () => {
      if (!(await confirmDialog(`Delete “${f.name}”? Diary entries that use it are kept.`, { ok: 'Delete', danger: true }))) return;
      await store.remove('food', f.id);
      done = true;
      m.close();
      resolve(null);
    };
  });
}
