// My foods & recipes (macros computed from ingredients).
import { store } from '../store.js';
import { icon } from '../icons.js';
import { $, bind, esc, num, parseNum, toast, confirmDialog, dayKey, emptyState } from '../ui.js';
import { recipeMacros } from '../fitness.js';
import { editFood, pickFood, recipeFoods } from './pickers.js';
import { logFood } from './food.js';

let tab = 'foods';

export function render(root, _params, ctx, query) {
  if (query.tab) tab = query.tab;
  const foods = store.list('food').sort((a, b) => a.name.localeCompare(b.name));
  const recipes = store.list('recipe').sort((a, b) => a.name.localeCompare(b.name));

  root.innerHTML = `
    <a class="link small" href="#/food">${icon('left')} Food diary</a>
    <div class="page-head mt"><div><div class="eyebrow">Nutrition</div><h1>My foods & recipes</h1></div></div>
    <div class="seg" style="margin-bottom:14px">
      <button class="${tab === 'foods' ? 'active' : ''}" data-act="tab" data-t="foods">Foods (${foods.length})</button>
      <button class="${tab === 'recipes' ? 'active' : ''}" data-act="tab" data-t="recipes">Recipes (${recipes.length})</button>
    </div>
    ${tab === 'foods' ? `
      <button class="btn primary block" data-act="newFood">${icon('plus')} New food</button>
      <div class="card mt">${foods.length ? `<div class="list">${foods.map((f) => `
        <button class="row" data-act="editFood" data-id="${esc(f.id)}"><div class="grow"><div class="title">${esc(f.name)}</div>
          <div class="sub">${f.brand ? esc(f.brand) + ' · ' : ''}${num(f.kcal)} kcal · P ${num(f.p, 1)} · C ${num(f.c, 1)} · F ${num(f.f, 1)} /100 g${f.barcode ? ' · ' + icon('barcode') : ''}</div></div>
          ${icon('edit')}</button>`).join('')}</div>`
        : emptyState('food', 'Add foods that are missing from the database: local products, home-made dishes…')}</div>`
    : `
      <button class="btn primary block" data-act="newRecipe">${icon('plus')} New recipe</button>
      <div class="card mt">${recipes.length ? `<div class="list">${recipes.map((r) => {
        const m = recipeMacros(r);
        return `<a class="row" href="#/recipe/${esc(r.id)}"><div class="grow"><div class="title">${esc(r.name)}</div>
          <div class="sub">${r.ingredients.length} ingredients · ${m.servings} serving${m.servings > 1 ? 's' : ''} · ${num(m.total.kcal / m.servings)} kcal / serving</div></div>${icon('right')}</a>`;
      }).join('')}</div>`
        : emptyState('book', 'Build a recipe (couscous, lablabi, your post-workout shake…) and LiftLog computes its macros from the ingredients.')}</div>`}
  `;

  bind(root, {
    tab(el) { tab = el.dataset.t; location.hash.includes('?') ? (location.hash = '#/foods') : ctx.refresh(); },
    async newFood() { if (await editFood({})) ctx.refresh(); },
    async editFood(el) {
      await editFood(store.get('food', el.dataset.id));
      ctx.refresh();
    },
    newRecipe() { ctx.navigate('#/recipe/new'); },
  });
}

export function renderRecipe(root, [id], ctx) {
  const existing = id === 'new' ? null : store.get('recipe', id);
  if (id !== 'new' && !existing) { ctx.navigate('#/foods?tab=recipes'); return; }
  const r = existing ? structuredClone(existing) : { name: '', servings: 4, cookedWeight: null, ingredients: [] };

  const totalsHTML = () => {
    const m = recipeMacros(r);
    const per = m.total.kcal / m.servings;
    return `
      <div class="grid-2">
        <div class="stat"><div class="label">Per serving${m.servingGrams ? ` (${num(m.servingGrams)} g)` : ''}</div>
          <div class="value num">${num(per)}<small> kcal</small></div>
          <div class="macro-dots"><span>P <i class="mp">${num(m.total.p / m.servings)}</i></span><span>C <i class="mc">${num(m.total.c / m.servings)}</i></span><span>F <i class="mf">${num(m.total.f / m.servings)}</i></span></div></div>
        <div class="stat"><div class="label">Per 100 g</div>
          <div class="value num">${num(m.per100.kcal)}<small> kcal</small></div>
          <div class="macro-dots"><span>P <i class="mp">${num(m.per100.p, 1)}</i></span><span>C <i class="mc">${num(m.per100.c, 1)}</i></span><span>F <i class="mf">${num(m.per100.f, 1)}</i></span></div></div>
      </div>
      <div class="small muted mt">Whole recipe: ${num(m.total.kcal)} kcal · ${num(m.grams)} g of ingredients${m.cooked !== m.grams ? ` · ${num(m.cooked)} g cooked` : ''}</div>`;
  };

  const draw = () => {
    root.innerHTML = `
      <a class="link small" href="#/foods?tab=recipes">${icon('left')} Recipes</a>
      <div class="page-head mt"><h1>${existing ? 'Edit recipe' : 'New recipe'}</h1></div>
      <div class="field"><label for="rc-name">Recipe name</label>
        <input class="input" id="rc-name" data-in="name" value="${esc(r.name)}" placeholder="e.g. Couscous with chicken" maxlength="80"></div>
      <div class="form-grid">
        <div class="field"><label for="rc-serv">Servings</label>
          <input class="input" id="rc-serv" type="number" inputmode="numeric" min="1" max="100" data-in="servings" value="${r.servings}"></div>
        <div class="field"><label for="rc-cooked">Cooked weight (g, optional)</label>
          <input class="input" id="rc-cooked" type="number" inputmode="decimal" min="0" data-in="cooked" value="${r.cookedWeight || ''}" placeholder="weigh the finished dish"></div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Ingredients</h3><button class="btn sm" data-act="addIng">${icon('plus')} Add</button></div>
        ${r.ingredients.length ? `<div class="list">${r.ingredients.map((ing, i) => `
          <div class="row">
            <div class="grow"><div class="title">${esc(ing.name)}</div>
              <div class="sub num" id="ing-k-${i}">${num((ing.per100.kcal * ing.grams) / 100)} kcal</div></div>
            <input class="input num" style="width:92px;text-align:right" type="number" inputmode="decimal" min="0" data-in="grams" data-i="${i}" value="${ing.grams}" aria-label="Grams of ${esc(ing.name)}">
            <span class="small muted">g</span>
            <button class="icon-btn" data-act="delIng" data-i="${i}" aria-label="Remove">${icon('x')}</button>
          </div>`).join('')}</div>` : '<p class="small muted">Add each ingredient with its raw weight.</p>'}
      </div>

      <div class="card"><div class="card-head"><h3>Nutrition</h3></div><div id="rc-totals">${totalsHTML()}</div></div>

      <div class="btn-row mt2">
        ${existing ? `<button class="btn danger" data-act="delete">${icon('trash')}</button>` : ''}
        ${existing ? `<button class="btn" data-act="log">${icon('plus')} Log a serving</button>` : ''}
        <button class="btn primary" data-act="save">${icon('check')} Save recipe</button>
      </div>`;
  };

  const updateTotals = () => { $('#rc-totals', root).innerHTML = totalsHTML(); };

  bind(root, {
    name(el) { r.name = el.value; },
    servings(el) { const v = parseNum(el.value); if (v > 0) { r.servings = Math.round(v); updateTotals(); } },
    cooked(el) { const v = parseNum(el.value); r.cookedWeight = v > 0 ? v : null; updateTotals(); },
    grams(el) {
      const v = parseNum(el.value);
      const ing = r.ingredients[el.dataset.i];
      ing.grams = v > 0 ? v : 0;
      $(`#ing-k-${el.dataset.i}`, root).textContent = `${num((ing.per100.kcal * ing.grams) / 100)} kcal`;
      updateTotals();
    },
    async addIng() {
      const res = await pickFood({ title: 'Add ingredient', confirmLabel: 'Add ingredient' });
      if (!res) return;
      const f = res.food;
      if (f.recipeId && f.recipeId === r.id) { toast('A recipe cannot contain itself', 'error'); return; }
      r.ingredients.push({ name: f.name, foodId: f.id, per100: { kcal: f.kcal, p: f.p, c: f.c, f: f.f }, grams: res.grams });
      draw();
    },
    delIng(el) { r.ingredients.splice(el.dataset.i, 1); draw(); },
    async save() {
      r.name = r.name.trim();
      if (!r.name) { toast('Give your recipe a name', 'error'); $('#rc-name', root).focus(); return; }
      if (!r.ingredients.length) { toast('Add at least one ingredient', 'error'); return; }
      await store.save('recipe', r);
      toast('Recipe saved');
      ctx.navigate('#/foods?tab=recipes');
    },
    async log() {
      await store.save('recipe', { ...r, name: r.name.trim() || existing.name });
      const food = recipeFoods().find((f) => f.recipeId === r.id);
      const res = await pickFood({ food, showMeal: true, meal: undefined, title: food.name });
      if (!res) return;
      await logFood(res, dayKey());
      toast(`${food.name} logged in today's diary`);
    },
    async delete() {
      if (!(await confirmDialog(`Delete the recipe “${r.name}”? Diary entries are kept.`, { ok: 'Delete', danger: true }))) return;
      await store.remove('recipe', r.id);
      ctx.navigate('#/foods?tab=recipes');
    },
  });

  draw();
}
