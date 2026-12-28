(function () {
  'use strict';

  var DATA = window.RECETTES;
  var RECIPES = DATA.recipes;
  var BY_ID = {};
  RECIPES.forEach(function (r) { BY_ID[r.id] = r; });

  var CATS = [
    ['legumes', 'Légumes'],
    ['viandes', 'Viandes'],
    ['poissons', 'Poissons'],
    ['desserts', 'Desserts'],
    ['divers', 'Divers']
  ];
  var CAT_NAME = {};
  CATS.forEach(function (c) { CAT_NAME[c[0]] = c[1]; });

  var RAYONS = [
    ['F', 'Fruits, légumes et herbes'],
    ['B', 'Boucherie et volaille'],
    ['C', 'Charcuterie'],
    ['P', 'Poissonnerie'],
    ['L', 'Crèmerie et frais'],
    ['E', 'Épicerie'],
    ['V', 'Vins et alcools']
  ];

  var UNITS = {
    g: ['g', 'g'], ml: ['ml', 'ml'],
    cs: ['c. à soupe', 'c. à soupe'], cc: ['c. à café', 'c. à café'],
    'pincée': ['pincée', 'pincées'], gousse: ['gousse', 'gousses'], tranche: ['tranche', 'tranches'],
    feuille: ['feuille', 'feuilles'], branche: ['branche', 'branches'], botte: ['botte', 'bottes'],
    'boîte': ['boîte', 'boîtes'], sachet: ['sachet', 'sachets'], verre: ['verre', 'verres'],
    brin: ['brin', 'brins'], tasse: ['tasse', 'tasses'], boule: ['boule', 'boules']
  };

  var app = document.getElementById('app');
  var state = { q: '', cat: '' };

  // ---------- stockage ----------
  function load(key, def) {
    try { return JSON.parse(localStorage.getItem(key)) || def; } catch (e) { return def; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* stockage indisponible */ }
  }
  function getCart() { return load('guite-courses', {}); }
  function setCart(c) { save('guite-courses', c); updateBadge(); }
  function getChecked() { return load('guite-coches', {}); }
  function setChecked(c) { save('guite-coches', c); }
  function getServings(r) {
    var s = load('guite-portions', {});
    return s[r.id] || r.pers;
  }
  function setServings(r, n) {
    var s = load('guite-portions', {});
    s[r.id] = n;
    save('guite-portions', s);
  }

  // ---------- utilitaires ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function frac(x) {
    var whole = Math.floor(x + 1e-9);
    var rest = x - whole;
    var f = '';
    if (Math.abs(rest - 0.25) < 0.07) f = '¼';
    else if (Math.abs(rest - 0.5) < 0.07) f = '½';
    else if (Math.abs(rest - 0.75) < 0.07) f = '¾';
    else if (rest > 0.82) { whole += 1; }
    if (!whole && f) return f;
    return (whole ? String(whole) : '') + f || '0';
  }
  function roundTo(x, step) { return Math.round(x / step) * step; }

  function fmtQty(q, u) {
    if (q === null || q === undefined) return '';
    if (u === 'g') {
      if (q >= 1000) return (roundTo(q / 1000, 0.05)).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' kg';
      var g = q < 20 ? Math.max(1, Math.round(q)) : q < 500 ? roundTo(q, 5) : roundTo(q, 10);
      return g + ' g';
    }
    if (u === 'ml') {
      if (q >= 1000) return (roundTo(q / 1000, 0.05)).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' l';
      if (q >= 100) return (roundTo(q / 10, 5) / 10).toLocaleString('fr-FR') + ' dl';
      return Math.max(5, roundTo(q, 5)) / 10 + ' cl';
    }
    var r;
    if (u === 'cs' || u === 'cc') r = Math.max(0.25, roundTo(q, q < 1 ? 0.25 : 0.5));
    else if (q < 1) r = Math.max(0.25, roundTo(q, 0.25));
    else if (q < 3) r = roundTo(q, 0.5);
    else r = Math.round(q);
    var n = frac(r);
    q = r;
    if (!u) return n;
    var forms = UNITS[u] || [u, u];
    return n + ' ' + (q > 1.1 ? forms[1] : forms[0]);
  }

  function scaled(r, n) {
    var k = r.pers ? n / r.pers : 1;
    return r.ing.map(function (i) {
      return { q: i.q === null ? null : i.q * k, u: i.u, n: i.n, r: i.r };
    });
  }

  function persLabel(n) { return n + (n > 1 ? ' personnes' : ' personne'); }

  function updateBadge() {
    var n = Object.keys(getCart()).length;
    var b = document.getElementById('badge');
    b.textContent = n;
    b.hidden = !n;
  }

  // ---------- vues ----------
  function viewList() {
    var q = norm(state.q.trim());
    var html = '<input class="search" id="search" type="search" placeholder="Chercher une recette ou un ingrédient (ex. oseille, pommes, lotte)…" value="' + esc(state.q) + '">';
    html += '<div class="chips"><button class="chip' + (state.cat ? '' : ' on') + '" data-cat="">Tout</button>';
    CATS.forEach(function (c) {
      html += '<button class="chip' + (state.cat === c[0] ? ' on' : '') + '" data-cat="' + c[0] + '">' + c[1] + '</button>';
    });
    html += '</div><div id="results"></div>';
    app.innerHTML = html;

    var input = document.getElementById('search');
    input.addEventListener('input', function () { state.q = input.value; renderResults(); });
    app.querySelectorAll('.chip').forEach(function (b) {
      b.addEventListener('click', function () { state.cat = b.dataset.cat; viewList(); });
    });
    renderResults();
    if (q) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }

  function renderResults() {
    var q = norm(state.q.trim());
    var out = '';
    var total = 0;
    CATS.forEach(function (c) {
      if (state.cat && state.cat !== c[0]) return;
      var list = RECIPES.filter(function (r) {
        if (r.cat !== c[0]) return false;
        if (!q) return true;
        var hay = norm(r.t + ' ' + r.ing.map(function (i) { return i.n; }).join(' '));
        return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
      });
      if (!list.length) return;
      total += list.length;
      out += '<h2 class="cat">' + c[1] + ' <small class="note-base">(' + list.length + ')</small></h2><div class="grid">';
      list.forEach(function (r) {
        var meta = r.pers ? 'Pour ' + persLabel(r.pers) : 'Note sans recette';
        if (r.ing.length) meta += ' · ' + r.ing.length + ' ingrédients';
        out += '<a class="card" href="#/r/' + r.id + '"><div class="t">' + esc(r.t) + '</div><div class="m">' + meta + '</div></a>';
      });
      out += '</div>';
    });
    if (!total) out = '<p class="empty">Aucune recette ne correspond.</p>';
    document.getElementById('results').innerHTML = out;
  }

  function viewRecipe(id) {
    var r = BY_ID[id];
    if (!r) { location.hash = '#/'; return; }
    var n = getServings(r);
    var inCart = getCart()[r.id];

    var html = '<a class="back" href="#/">← Toutes les recettes</a>';
    html += '<article class="recipe"><h1>' + esc(r.t) + '</h1><div class="layout"><div>';

    if (r.ing.length) {
      html += '<section class="panel"><h2>Ingrédients</h2>';
      html += '<div class="servings"><button data-d="-1" aria-label="Moins">−</button><span class="n">' + n + '</span><button data-d="1" aria-label="Plus">+</button><span>' + (n > 1 ? 'personnes' : 'personne') + '</span></div>';
      if (r.est) html += '<div class="est">Quantités en partie estimées : le carnet ne les donne pas toutes.</div>';
      html += '<table class="ing">';
      scaled(r, n).forEach(function (i) {
        html += '<tr><td class="q">' + fmtQty(i.q, i.u) + '</td><td>' + esc(i.n) + (i.q === null ? ' <span class="note-base">(selon le goût)</span>' : '') + '</td></tr>';
      });
      html += '</table>';
      html += '<button class="btn" id="add">' + (inCart ? 'Mettre à jour dans la liste de courses' : 'Ajouter à la liste de courses') + '</button>';
      if (inCart) html += ' <a class="btn ghost" href="#/courses">Voir la liste</a>';
      html += '<p class="note-base">Recette de base : ' + persLabel(r.pers) + '. Dans le texte ci-dessous, les quantités restent celles du carnet.</p>';
      html += '</section>';
    }

    html += '<section class="text panel" style="margin-top:1rem"><h2>La recette</h2>' + r.html + '</section>';
    html += '</div><aside class="photos sticky"><h2>Carnet d\'origine</h2>';
    r.pages.forEach(function (p) {
      html += '<img loading="lazy" src="img/' + p + '.jpg" alt="Page du carnet (' + esc(p) + ')" data-full="img/' + p + '.jpg">';
    });
    html += '<p class="note-base">Cliquer sur une page pour l\'agrandir.</p></aside></div></article>';
    app.innerHTML = html;
    window.scrollTo(0, 0);

    app.querySelectorAll('.servings button').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = Math.max(1, Math.min(40, n + parseInt(b.dataset.d, 10)));
        setServings(r, v);
        if (getCart()[r.id]) { var c = getCart(); c[r.id] = v; setCart(c); }
        viewRecipe(id);
      });
    });
    var add = document.getElementById('add');
    if (add) add.addEventListener('click', function () {
      var c = getCart(); c[r.id] = n; setCart(c); viewRecipe(id);
    });
    app.querySelectorAll('.photos img').forEach(function (img) {
      img.addEventListener('click', function () { openLightbox(img.dataset.full); });
    });
  }

  function keyOf(name) {
    var base = name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    return norm(base).replace(/\b(\w+?)[sx]\b/g, '$1');
  }
  function baseName(name) { return name.replace(/\s*\(.*?\)\s*/g, ' ').trim(); }

  function viewCourses() {
    var cart = getCart();
    var checked = getChecked();
    var ids = Object.keys(cart).filter(function (id) { return BY_ID[id]; });
    var html = '<div class="list-head"><h1 style="font-weight:normal;margin:.2rem 0">Liste de courses</h1>';
    if (ids.length) html += '<div><button class="btn ghost" id="print">Imprimer</button> <button class="btn ghost" id="clear">Tout vider</button></div>';
    html += '</div>';
    if (!ids.length) {
      app.innerHTML = html + '<p class="empty">La liste est vide. Ouvrez une recette, choisissez le nombre de personnes et cliquez sur « Ajouter à la liste de courses ».</p>';
      return;
    }
    html += '<section class="panel"><h2>Recettes choisies</h2>';
    ids.forEach(function (id) {
      var r = BY_ID[id];
      html += '<div class="sel"><a href="#/r/' + id + '">' + esc(r.t) + '</a><button data-id="' + id + '" data-d="-1">−</button><span>' + persLabel(cart[id]) + '</span><button data-id="' + id + '" data-d="1">+</button><button data-id="' + id + '" data-rm="1">Retirer</button></div>';
    });
    html += '</section>';

    // agrégation
    var items = {};
    ids.forEach(function (id) {
      var r = BY_ID[id];
      scaled(r, cart[id]).forEach(function (i) {
        if (!i.r) return; // eau
        var u = i.u;
        var k = keyOf(i.n) + '|' + u;
        if (!items[k]) items[k] = { n: baseName(i.n), u: u, q: 0, none: false, r: i.r, from: [] };
        if (i.q === null) items[k].none = true; else items[k].q += i.q;
        if (items[k].from.indexOf(r.t) < 0) items[k].from.push(r.t);
      });
    });
    RAYONS.forEach(function (ry) {
      var list = Object.keys(items).filter(function (k) { return items[k].r === ry[0]; })
        .sort(function (a, b) { return items[a].n.localeCompare(items[b].n, 'fr'); });
      if (!list.length) return;
      html += '<div class="rayon"><h3>' + ry[1] + '</h3>';
      list.forEach(function (k) {
        var it = items[k];
        var done = checked[k];
        var q = it.q ? fmtQty(it.q, it.u) : '';
        html += '<label class="item' + (done ? ' done' : '') + '"><input type="checkbox" data-k="' + esc(k) + '"' + (done ? ' checked' : '') + '><span><span class="q">' + q + '</span> ' + esc(it.n) + (it.none && !it.q ? '' : '') + ' <span class="from">· ' + esc(it.from.join(', ')) + '</span></span></label>';
      });
      html += '</div>';
    });
    html += '<p class="note-base" style="margin-top:1.5rem">Les quantités sont additionnées entre recettes. Le sel, le poivre et l\'eau ne sont pas comptés à part.</p>';
    app.innerHTML = html;

    app.querySelectorAll('.sel button').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = getCart();
        if (b.dataset.rm) delete c[b.dataset.id];
        else c[b.dataset.id] = Math.max(1, c[b.dataset.id] + parseInt(b.dataset.d, 10));
        setCart(c); viewCourses();
      });
    });
    app.querySelectorAll('.item input').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var c = getChecked();
        if (cb.checked) c[cb.dataset.k] = 1; else delete c[cb.dataset.k];
        setChecked(c);
        cb.closest('.item').classList.toggle('done', cb.checked);
      });
    });
    document.getElementById('clear').addEventListener('click', function () {
      setCart({}); setChecked({}); viewCourses();
    });
    document.getElementById('print').addEventListener('click', function () { window.print(); });
  }

  // ---------- visionneuse ----------
  var lb = document.getElementById('lightbox');
  function openLightbox(src) {
    lb.querySelector('img').src = src;
    lb.hidden = false;
  }
  lb.addEventListener('click', function () { lb.hidden = true; });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') lb.hidden = true; });

  // ---------- routage ----------
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    if (h.indexOf('r/') === 0) viewRecipe(decodeURIComponent(h.slice(2)));
    else if (h === 'courses') viewCourses();
    else viewList();
  }
  window.addEventListener('hashchange', route);
  updateBadge();
  route();
})();
