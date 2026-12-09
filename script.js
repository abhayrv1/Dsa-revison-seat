// DSA Revision Sheet
// Progress, notes and preferences are stored in localStorage. The keys are kept
// compatible with earlier versions of this page so existing data carries over.

(function () {
  'use strict';

  const KEY = {
    completed: 'dsa_completed_slugs',
    notePrefix: 'dsa_note_',
    noteMeta: 'dsa_note_meta',
    theme: 'dsa_theme',
    sections: 'dsa_section_states',
    revision: 'dsa_revision_checklist',
    tab: 'dsa_active_tab',
  };

  // ---------- storage helpers ----------
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { toast('Could not save: browser storage is full or blocked'); }
    },
  };

  const notes = {
    get(slug) { return localStorage.getItem(KEY.notePrefix + slug) || ''; },
    set(slug, text) {
      const meta = store.get(KEY.noteMeta, {});
      try {
        if (text.trim()) {
          localStorage.setItem(KEY.notePrefix + slug, text);
          meta[slug] = Date.now();
        } else {
          localStorage.removeItem(KEY.notePrefix + slug);
          delete meta[slug];
        }
        store.set(KEY.noteMeta, meta);
        return true;
      } catch (e) {
        toast('Could not save note: browser storage is full or blocked');
        return false;
      }
    },
    updated(slug) { return store.get(KEY.noteMeta, {})[slug] || null; },
    all() {
      const out = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(KEY.notePrefix) && k !== KEY.noteMeta) {
          const slug = k.slice(KEY.notePrefix.length);
          const text = localStorage.getItem(k) || '';
          if (text.trim()) out.push({ slug, text, updated: this.updated(slug) });
        }
      }
      return out;
    },
  };

  let completed = store.get(KEY.completed, {});

  // ---------- DOM refs ----------
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const allQ = $$('.q');

  const state = { tab: 'patterns', filter: 'all', diff: 'all', query: '' };

  // Info about each problem, taken from its first appearance on the page.
  const problemInfo = {};
  allQ.forEach(q => {
    const slug = q.dataset.slug;
    if (q.querySelector('.q-rank')) q.classList.add('has-rank');
    if (!problemInfo[slug] || (!problemInfo[slug].pattern && q.dataset.pattern)) {
      const link = q.querySelector('.q-title');
      problemInfo[slug] = {
        title: q.dataset.title,
        url: link.href,
        num: q.querySelector('.q-num').textContent,
        diff: q.dataset.diff,
        pattern: q.dataset.pattern,
        sectionId: q.closest('[data-section]').id,
      };
    }
  });

  // ---------- theme ----------
  $('#theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(KEY.theme, next);
  });

  // ---------- collapsible cards ----------
  const sectionStates = store.get(KEY.sections, null);
  const cards = $$('[data-section]');

  function setOpen(card, open, persist = true) {
    card.classList.toggle('is-open', open);
    card.querySelector('.card-head').setAttribute('aria-expanded', String(open));
    if (persist) {
      const s = store.get(KEY.sections, {});
      s[card.id] = open;
      store.set(KEY.sections, s);
    }
  }

  if (!sectionStates) {
    // First visit: open the first pattern so the layout is obvious.
    const initial = {};
    cards.forEach(c => { initial[c.id] = c === cards[0]; });
    store.set(KEY.sections, initial);
  }
  cards.forEach(card => {
    const open = sectionStates ? !!sectionStates[card.id] : card === cards[0];
    setOpen(card, open, false);
    card.querySelector('.card-head').addEventListener('click', () => {
      setOpen(card, !card.classList.contains('is-open'));
    });
  });

  function setAllInPanel(open) {
    const panel = $(`[data-panel="${state.tab}"]`);
    const s = store.get(KEY.sections, {});
    $$('[data-section]', panel).forEach(c => {
      if (c.hidden) return;
      c.classList.toggle('is-open', open);
      c.querySelector('.card-head').setAttribute('aria-expanded', String(open));
      s[c.id] = open;
    });
    store.set(KEY.sections, s);
  }
  $('#expand-all').addEventListener('click', () => setAllInPanel(true));
  $('#collapse-all').addEventListener('click', () => setAllInPanel(false));

  // ---------- tabs ----------
  const tabs = $$('.tab');
  function showTab(name) {
    if (!$(`[data-panel="${name}"]`)) name = 'patterns';
    state.tab = name;
    tabs.forEach(t => {
      const on = t.dataset.tab === name;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', String(on));
    });
    $$('.panel').forEach(p => { p.hidden = p.dataset.panel !== name; });
    const toolbar = $('#toolbar');
    $$('.chips', toolbar).forEach(c => { c.hidden = name === 'guide'; });
    localStorage.setItem(KEY.tab, name);
    applyFilters();
  }
  tabs.forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));

  // ---------- solved checkboxes ----------
  function paintSolved(slug) {
    const done = !!completed[slug];
    $$(`.q[data-slug="${CSS.escape(slug)}"]`).forEach(q => {
      q.classList.toggle('is-solved', done);
      q.querySelector('.q-check input').checked = done;
    });
  }

  allQ.forEach(q => {
    const slug = q.dataset.slug;
    const input = q.querySelector('.q-check input');
    input.checked = !!completed[slug];
    q.classList.toggle('is-solved', input.checked);
    input.addEventListener('change', () => {
      if (input.checked) completed[slug] = true; else delete completed[slug];
      store.set(KEY.completed, completed);
      paintSolved(slug);
      updateProgress();
      if (state.filter === 'todo' || state.filter === 'solved') applyFilters();
    });
  });

  function updateProgress() {
    // Overall numbers count each unique problem in the Patterns sheet once.
    const seen = new Map();
    $$('#panel-patterns .q').forEach(q => seen.set(q.dataset.slug, q.dataset.diff));
    let solved = 0;
    const byDiff = { easy: 0, medium: 0, hard: 0 };
    seen.forEach((diff, slug) => {
      if (completed[slug]) { solved++; if (byDiff[diff] !== undefined) byDiff[diff]++; }
    });
    const total = seen.size;
    $('#solved-count').textContent = solved;
    $('#total-count').textContent = total;
    $('#easy-count').textContent = byDiff.easy;
    $('#medium-count').textContent = byDiff.medium;
    $('#hard-count').textContent = byDiff.hard;
    const pct = total ? Math.round((solved / total) * 100) : 0;
    $('#progress-fill').style.width = pct + '%';
    $('.progress').setAttribute('aria-valuenow', String(pct));

    cards.forEach(card => {
      const counter = card.querySelector('[data-count]');
      if (!counter) return;
      const qs = $$('.q', card);
      const done = qs.filter(q => completed[q.dataset.slug]).length;
      counter.textContent = `${done}/${qs.length}`;
      card.querySelector('.card-bar span').style.width = (qs.length ? (done / qs.length) * 100 : 0) + '%';
      card.classList.toggle('is-complete', qs.length > 0 && done === qs.length);
    });
  }

  // ---------- notes: pop-up card ----------
  function timeAgo(ts) {
    if (!ts) return '';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 45) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24); if (d < 30) return `${d} day${d > 1 ? 's' : ''} ago`;
    return new Date(ts).toLocaleDateString();
  }

  function markNote(slug) {
    const has = !!notes.get(slug).trim();
    $$(`.q[data-slug="${CSS.escape(slug)}"]`).forEach(q => {
      q.classList.toggle('has-note', has);
      q.querySelector('.note-toggle').title = has ? 'View note' : 'Add note';
    });
  }

  function updateNoteCounts() {
    $('#notes-count').textContent = notes.all().length;
  }

  const modal = $('#note-modal');
  const noteText = $('#note-text');
  const noteStatus = $('#note-status');
  let activeSlug = null;
  let lastTrigger = null;
  let saveTimer = null;

  function saveActive() {
    clearTimeout(saveTimer);
    if (!activeSlug) return;
    if (notes.set(activeSlug, noteText.value)) {
      noteStatus.textContent = noteText.value.trim() ? 'Saved' : '';
      markNote(activeSlug);
      updateNoteCounts();
    }
  }

  function openNote(slug, trigger) {
    if (activeSlug) saveActive();
    activeSlug = slug;
    lastTrigger = trigger || null;
    const info = problemInfo[slug] || { title: slug, num: '', diff: '', pattern: '' };
    $('#note-title').textContent = info.title;
    const bits = [info.num, info.diff && info.diff[0].toUpperCase() + info.diff.slice(1), info.pattern].filter(Boolean);
    $('#note-meta').textContent = bits.join(' · ');
    noteText.value = notes.get(slug);
    const upd = notes.updated(slug);
    noteStatus.textContent = noteText.value ? (upd ? `Saved ${timeAgo(upd)}` : 'Saved') : 'Saves automatically';
    modal.hidden = false;
    document.body.classList.add('modal-open');
    requestAnimationFrame(() => {
      modal.classList.add('is-visible');
      noteText.focus();
      noteText.setSelectionRange(noteText.value.length, noteText.value.length);
    });
  }

  function closeNote() {
    if (!activeSlug) return;
    saveActive();
    activeSlug = null;
    modal.classList.remove('is-visible');
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (lastTrigger) lastTrigger.focus();
    if (state.filter === 'noted' || state.query) applyFilters();
  }

  noteText.addEventListener('input', () => {
    noteStatus.textContent = 'Saving…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveActive, 400);
  });
  noteText.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); closeNote(); }
  });
  $('#note-done').addEventListener('click', closeNote);
  $('#note-close').addEventListener('click', closeNote);
  modal.addEventListener('mousedown', e => { if (e.target === modal) closeNote(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && activeSlug) { e.preventDefault(); e.stopImmediatePropagation(); closeNote(); }
  }, true);
  window.addEventListener('beforeunload', saveActive);

  $('#note-delete').addEventListener('click', () => {
    const slug = activeSlug;
    const prev = notes.get(slug);
    const prevTs = notes.updated(slug);
    noteText.value = '';
    closeNote();
    if (!prev.trim()) return;
    toast('Note deleted', 'Undo', () => {
      notes.set(slug, prev);
      if (prevTs) { const m = store.get(KEY.noteMeta, {}); m[slug] = prevTs; store.set(KEY.noteMeta, m); }
      markNote(slug);
      updateNoteCounts();
    });
  });

  allQ.forEach(q => {
    q.classList.toggle('has-note', !!notes.get(q.dataset.slug).trim());
    q.querySelector('.note-toggle').title = q.classList.contains('has-note') ? 'View note' : 'Add note';
    q.querySelector('.note-toggle').addEventListener('click', e => openNote(q.dataset.slug, e.currentTarget));
  });

  // ---------- revision checklist (guide tab) ----------
  const revState = store.get(KEY.revision, {});
  $$('.revision-checkbox').forEach((cb, i) => {
    const id = `rev_${i}`;
    cb.checked = !!revState[id];
    cb.addEventListener('change', () => { revState[id] = cb.checked; store.set(KEY.revision, revState); });
  });

  // ---------- search & filters ----------
  function matchesQuery(q, query) {
    if (!query) return true;
    const info = q.textContent + ' ' + q.dataset.pattern + ' ' + notes.get(q.dataset.slug);
    return info.toLowerCase().includes(query);
  }

  function applyFilters() {
    const { tab, filter, diff, query } = state;
    const panel = $(`[data-panel="${tab}"]`);
    let anyVisible = true;

    if (tab === 'patterns' || tab === 'top') {
      const filtering = filter !== 'all' || diff !== 'all' || !!query;
      anyVisible = false;
      $$('[data-section]', panel).forEach(card => {
        let visibleInCard = 0;
        $$('.q', card).forEach(q => {
          const slug = q.dataset.slug;
          let show = true;
          if (filter === 'todo') show = !completed[slug];
          else if (filter === 'solved') show = !!completed[slug];
          else if (filter === 'noted') show = !!notes.get(slug).trim();
          if (show && diff !== 'all') show = q.dataset.diff === diff;
          if (show) show = matchesQuery(q, query);
          q.hidden = !show;
          if (show) visibleInCard++;
        });
        $$('.group-title', card).forEach(h => {
          const list = h.nextElementSibling;
          h.hidden = !$$('.q', list).some(q => !q.hidden);
          if (list) list.hidden = h.hidden;
        });
        const titleMatch = query && card.querySelector('.card-title').textContent.toLowerCase().includes(query);
        if (titleMatch && visibleInCard === 0 && filter === 'all' && diff === 'all') {
          // Searching for a pattern name shows the whole pattern.
          $$('.q, .group-title, .q-list', card).forEach(el => { el.hidden = false; });
          visibleInCard = 1;
        }
        card.hidden = filtering && visibleInCard === 0;
        if (query && !card.hidden) card.classList.add('is-open');
        if (visibleInCard) anyVisible = true;
      });
    } else if (tab === 'guide') {
      anyVisible = false;
      $$('[data-section]', panel).forEach(card => {
        const show = !query || card.textContent.toLowerCase().includes(query);
        card.hidden = !show;
        if (show) anyVisible = true;
        if (query && show) card.classList.add('is-open');
      });
    }
    $('#empty-state').hidden = anyVisible;
  }

  $$('.chip[data-filter]').forEach(c => c.addEventListener('click', () => {
    $$('.chip[data-filter]').forEach(x => x.classList.toggle('is-active', x === c));
    state.filter = c.dataset.filter;
    applyFilters();
  }));
  $$('.chip[data-diff]').forEach(c => c.addEventListener('click', () => {
    $$('.chip[data-diff]').forEach(x => x.classList.toggle('is-active', x === c));
    state.diff = c.dataset.diff;
    applyFilters();
  }));

  const search = $('#search');
  let searchTimer = null;
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const hadQuery = !!state.query;
      state.query = search.value.trim().toLowerCase();
      if (hadQuery && !state.query) restoreOpenStates();
      applyFilters();
    }, 120);
  });

  function restoreOpenStates() {
    const s = store.get(KEY.sections, {});
    cards.forEach(c => c.classList.toggle('is-open', !!s[c.id]));
  }

  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) { e.preventDefault(); search.focus(); search.select(); }
    else if (e.key === 'Escape' && document.activeElement === search) { search.value = ''; search.dispatchEvent(new Event('input')); search.blur(); }
  });

  // ---------- toast ----------
  let toastTimer = null;
  function toast(msg, actionLabel, action) {
    const el = $('#toast');
    el.textContent = msg;
    if (actionLabel) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = actionLabel;
      b.style.cssText = 'margin-left:12px;background:none;border:0;color:inherit;font-weight:600;text-decoration:underline;cursor:pointer;padding:0';
      b.addEventListener('click', () => { action(); el.classList.remove('is-visible'); });
      el.appendChild(b);
      el.style.pointerEvents = 'auto';
    } else {
      el.style.pointerEvents = 'none';
    }
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), actionLabel ? 6000 : 2500);
  }

  // Keep views in sync if data changes in another tab of the same browser.
  window.addEventListener('storage', e => {
    if (!e.key) return;
    if (e.key.startsWith(KEY.notePrefix) && e.key !== KEY.noteMeta) {
      const slug = e.key.slice(KEY.notePrefix.length);
      if (slug !== activeSlug) markNote(slug);
      updateNoteCounts();
    } else if (e.key === KEY.completed) {
      completed = store.get(KEY.completed, {});
      Object.keys(problemInfo).forEach(paintSolved);
      updateProgress();
    }
  });

  // ---------- init ----------
  updateProgress();
  updateNoteCounts();
  showTab(localStorage.getItem(KEY.tab) || 'patterns');
})();


