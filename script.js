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
  const editorTpl = $('#note-editor-tpl');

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
    toolbar.hidden = name === 'notes';
    $$('.chips', toolbar).forEach(c => { c.hidden = name === 'guide'; });
    localStorage.setItem(KEY.tab, name);
    if (name === 'notes') renderNotesList();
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

  // ---------- notes: inline previews & editor ----------
  function timeAgo(ts) {
    if (!ts) return '';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 45) return 'just now';
    const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
    const d = Math.round(h / 24); if (d < 30) return `${d} day${d > 1 ? 's' : ''} ago`;
    return new Date(ts).toLocaleDateString();
  }

  function renderPreview(q) {
    const slug = q.dataset.slug;
    const text = notes.get(slug);
    q.classList.toggle('has-note', !!text.trim());
    let preview = q.querySelector('.note-preview');
    const editing = !!q.querySelector('.note-editor');
    if (!text.trim() || editing) { if (preview) preview.remove(); return; }
    if (!preview) {
      preview = document.createElement('div');
      preview.className = 'note-preview';
      preview.title = 'Click to edit note';
      preview.addEventListener('click', () => openEditor(q));
      q.appendChild(preview);
    }
    preview.textContent = text;
    preview.classList.toggle('is-long', text.split('\n').length > 3 || text.length > 260);
  }

  function refreshNoteViews(slug) {
    $$(`.q[data-slug="${CSS.escape(slug)}"]`).forEach(renderPreview);
    updateNoteCounts();
    if (state.tab === 'notes' && !$('#notes-list .note-editor')) renderNotesList();
  }

  function updateNoteCounts() {
    const n = notes.all().length;
    $('#notes-count').textContent = n;
    $('#notes-badge').textContent = n;
  }

  function buildEditor(slug, onClose) {
    const ed = editorTpl.content.firstElementChild.cloneNode(true);
    const ta = ed.querySelector('textarea');
    const status = ed.querySelector('.note-status');
    ta.value = notes.get(slug);
    const upd = notes.updated(slug);
    status.textContent = ta.value ? (upd ? `Saved ${timeAgo(upd)}` : 'Saved') : 'Saves automatically';

    const autosize = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 420) + 'px'; };
    let timer = null;
    const save = () => {
      clearTimeout(timer);
      if (notes.set(slug, ta.value)) {
        status.textContent = ta.value.trim() ? 'Saved' : 'Empty note removed';
        $$(`.q[data-slug="${CSS.escape(slug)}"]`).forEach(q => q.classList.toggle('has-note', !!ta.value.trim()));
        updateNoteCounts();
      }
    };
    ta.addEventListener('input', () => {
      autosize();
      status.textContent = 'Saving…';
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    });
    const close = () => { save(); onClose(); };
    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); close(); }
    });
    ed.querySelector('[data-act="done"]').addEventListener('click', close);
    ed.querySelector('[data-act="delete"]').addEventListener('click', () => {
      clearTimeout(timer);
      deleteNote(slug);
      ta.value = '';
      onClose();
    });
    requestAnimationFrame(() => { autosize(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
    return ed;
  }

  function openEditor(q) {
    if (q.querySelector('.note-editor')) return;
    const slug = q.dataset.slug;
    const btn = q.querySelector('.note-toggle');
    const preview = q.querySelector('.note-preview');
    if (preview) preview.remove();
    const ed = buildEditor(slug, () => closeEditor(q));
    q.appendChild(ed);
    btn.setAttribute('aria-expanded', 'true');
  }

  function closeEditor(q) {
    const ed = q.querySelector('.note-editor');
    if (ed) ed.remove();
    q.querySelector('.note-toggle').setAttribute('aria-expanded', 'false');
    refreshNoteViews(q.dataset.slug);
  }

  function deleteNote(slug) {
    const prev = notes.get(slug);
    const prevTs = notes.updated(slug);
    if (!prev.trim()) return;
    notes.set(slug, '');
    refreshNoteViews(slug);
    toast('Note deleted', 'Undo', () => {
      notes.set(slug, prev);
      if (prevTs) { const m = store.get(KEY.noteMeta, {}); m[slug] = prevTs; store.set(KEY.noteMeta, m); }
      refreshNoteViews(slug);
    });
  }

  allQ.forEach(q => {
    renderPreview(q);
    q.querySelector('.note-toggle').addEventListener('click', () => {
      if (q.querySelector('.note-editor')) closeEditor(q); else openEditor(q);
    });
  });

  // ---------- My notes tab ----------
  function renderNotesList() {
    const list = $('#notes-list');
    list.textContent = '';
    const all = notes.all().sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const query = state.query;
    const shown = all.filter(n => {
      if (!query) return true;
      const info = problemInfo[n.slug] || {};
      return [n.text, info.title, info.pattern, info.num, n.slug].join(' ').toLowerCase().includes(query);
    });

    if (!all.length) {
      list.innerHTML = '<p class="empty">No notes yet. Click the pencil icon next to any problem to write one.</p>';
      return;
    }
    if (!shown.length) {
      list.innerHTML = '<p class="empty">No notes match your search.</p>';
      return;
    }

    shown.forEach(n => {
      const info = problemInfo[n.slug] || { title: n.slug, url: `https://leetcode.com/problems/${n.slug}/`, num: '', diff: '', pattern: '' };
      const card = document.createElement('article');
      card.className = 'note-card';

      const head = document.createElement('div');
      head.className = 'note-card-head';
      const a = document.createElement('a');
      a.className = 'q-title'; a.href = info.url; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = info.title;
      head.appendChild(a);
      if (info.num) { const s = document.createElement('span'); s.className = 'q-num'; s.textContent = info.num; head.appendChild(s); }
      if (info.diff) { const s = document.createElement('span'); s.className = `diff diff-${info.diff}`; s.textContent = info.diff[0].toUpperCase() + info.diff.slice(1); head.appendChild(s); }
      if (info.pattern) { const s = document.createElement('span'); s.className = 'tag'; s.textContent = info.pattern; head.appendChild(s); }
      const meta = document.createElement('span');
      meta.className = 'note-card-meta';
      meta.textContent = n.updated ? `Edited ${timeAgo(n.updated)}` : '';
      head.appendChild(meta);

      const body = document.createElement('p');
      body.className = 'note-card-body';
      body.textContent = n.text;

      const actions = document.createElement('div');
      actions.className = 'note-card-actions';
      const mk = (label, fn, cls = '') => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'link-btn ' + cls; b.textContent = label;
        b.addEventListener('click', fn); actions.appendChild(b);
      };
      mk('Edit', () => {
        body.hidden = true; actions.hidden = true;
        card.appendChild(buildEditor(n.slug, () => {
          refreshNoteViews(n.slug);
          renderNotesList();
        }));
      });
      if (info.sectionId) mk('Show in sheet', () => jumpTo(n.slug, info.sectionId));
      mk('Delete', () => deleteNote(n.slug), 'danger');

      card.append(head, body, actions);
      list.appendChild(card);
    });
  }

  function jumpTo(slug, sectionId) {
    const card = document.getElementById(sectionId);
    const panel = card.closest('[data-panel]').dataset.panel;
    $('#search').value = '';
    state.query = '';
    showTab(panel);
    setOpen(card, true);
    const q = card.querySelector(`.q[data-slug="${CSS.escape(slug)}"]`);
    if (q) {
      q.hidden = false;
      q.scrollIntoView({ behavior: 'smooth', block: 'center' });
      q.animate([{ background: 'var(--accent-soft)' }, { background: 'transparent' }], { duration: 1600 });
    }
  }

  // Export / import
  $('#export-notes').addEventListener('click', () => {
    const data = { app: 'dsa-revision-sheet', version: 1, exportedAt: new Date().toISOString(), notes: {}, completed };
    notes.all().forEach(n => { data.notes[n.slug] = { text: n.text, updated: n.updated }; });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dsa-notes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $('#import-notes').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || typeof data.notes !== 'object') throw new Error('bad file');
      let count = 0;
      const meta = store.get(KEY.noteMeta, {});
      Object.entries(data.notes).forEach(([slug, v]) => {
        const text = typeof v === 'string' ? v : (v && v.text) || '';
        if (!text.trim()) return;
        localStorage.setItem(KEY.notePrefix + slug, text);
        meta[slug] = (v && v.updated) || Date.now();
        count++;
      });
      store.set(KEY.noteMeta, meta);
      if (data.completed && typeof data.completed === 'object') {
        Object.keys(data.completed).forEach(s => { if (data.completed[s]) completed[s] = true; });
        store.set(KEY.completed, completed);
        Object.keys(problemInfo).forEach(paintSolved);
      }
      allQ.forEach(renderPreview);
      updateNoteCounts();
      updateProgress();
      renderNotesList();
      toast(`Imported ${count} note${count === 1 ? '' : 's'}`);
    } catch (err) {
      toast('That file is not a valid notes backup');
    }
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
    } else if (tab === 'notes') {
      renderNotesList();
    }
    $('#empty-state').hidden = anyVisible || tab === 'notes';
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

  // Keep views in sync if notes change in another tab of the same browser.
  window.addEventListener('storage', e => {
    if (!e.key) return;
    if (e.key.startsWith(KEY.notePrefix)) {
      const slug = e.key.slice(KEY.notePrefix.length);
      $$(`.q[data-slug="${CSS.escape(slug)}"]`).forEach(q => { if (!q.querySelector('.note-editor')) renderPreview(q); });
      updateNoteCounts();
      if (state.tab === 'notes' && !$('#notes-list .note-editor')) renderNotesList();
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

