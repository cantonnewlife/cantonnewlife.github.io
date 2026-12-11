/**
 * Data-Driven Sermons Archive Controller (CMS-backed)
 * - Loads lightweight metadata from data/sermons-index.json (~44 KB gzipped)
 * - Lazy-loads data/sermons-search.json on first keyword query for full-text search
 * - Fetches individual content/sermons/<slug>.md on demand for the Sermon Reader modal
 * - Supports multi-book Bible picker (Canonical/A-Z & OT/NT), two-click Calendar
 *   Date Range picker (1st click = From, 2nd click = To), sort order, pagination, and deep links.
 */

(function () {
  const BIBLE_CANON = [
    // Old Testament
    'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy',
    'Joshua', 'Judges', 'Ruth', '1 Samuel', '2 Samuel',
    '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra',
    'Nehemiah', 'Esther', 'Job', 'Psalms', 'Psalm', 'Proverbs',
    'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
    'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah',
    'Micah', 'Nahum', 'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi',
    // New Testament
    'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans',
    '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians',
    'Colossians', '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy',
    'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter',
    '1 John', '2 John', '3 John', 'Jude', 'Revelation',
  ];

  const NT_START_INDEX = BIBLE_CANON.indexOf('Matthew');
  const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const state = {
    perPage: 12,
    defaultPreacher: '',
    allSermons: [],
    filteredSermons: [],
    bookList: [],
    selectedBooks: new Set(),
    testamentTab: 'all', // 'all' | 'ot' | 'nt'
    bookSort: 'canonical', // 'canonical' | 'alpha'
    bookSearchText: '',
    keyword: '',
    searchCorpus: null,
    searchCorpusLoading: null,
    dateFrom: null, // 'YYYY-MM-DD'
    dateTo: null,   // 'YYYY-MM-DD'
    calHoverDate: null,
    calStep: 'from',
    calViewYear: new Date().getFullYear(),
    calViewMonth: new Date().getMonth(),
    minYear: 2005,
    order: 'desc',
    page: 1,
    readerFontSize: 1.12,
    readerFullscreen: false,
    activeReaderSlug: null,
    markdownCache: new Map(),
    lastFocusedEl: null,
  };

  const els = {};

  function cacheDom() {
    els.searchInput = document.getElementById('sermon-search');
    els.clearSearchBtn = document.getElementById('clear-search-btn');
    els.booksTrigger = document.getElementById('books-trigger');
    els.booksTriggerLabel = document.getElementById('books-trigger-label');
    els.booksPopover = document.getElementById('books-popover');
    els.booksGrid = document.getElementById('books-grid');
    els.bookFilterInput = document.getElementById('book-filter-input');
    els.clearBooksBtn = document.getElementById('clear-books-btn');
    els.applyBooksBtn = document.getElementById('apply-books-btn');

    els.dateTrigger = document.getElementById('date-trigger');
    els.dateTriggerLabel = document.getElementById('date-trigger-label');
    els.calendarPopover = document.getElementById('calendar-popover');
    els.calendarInstruction = document.getElementById('calendar-instruction');
    els.calMonthSelect = document.getElementById('cal-month-select');
    els.calYearSelect = document.getElementById('cal-year-select');
    els.calPrevBtn = document.getElementById('cal-prev-btn');
    els.calNextBtn = document.getElementById('cal-next-btn');
    els.calDays = document.getElementById('calendar-days');
    els.calClearBtn = document.getElementById('cal-clear-btn');
    els.calDoneBtn = document.getElementById('cal-done-btn');

    els.sortSelect = document.getElementById('sermon-sort');
    els.activeFilters = document.getElementById('active-filters');
    els.resultsCount = document.getElementById('results-count');
    els.archiveStatus = document.getElementById('archive-status');
    els.sermonsContainer = document.getElementById('sermons-container');
    els.pagination = document.getElementById('pagination');

    // Reader Modal
    els.modal = document.getElementById('sermon-modal');
    els.modalBody = document.getElementById('modal-body');
    els.closeModalBtn = document.getElementById('close-modal-btn');
    els.fontDecBtn = document.getElementById('font-dec-btn');
    els.fontIncBtn = document.getElementById('font-inc-btn');
    els.fullscreenBtn = document.getElementById('fullscreen-btn');
    els.fullscreenIcon = document.getElementById('fullscreen-icon');
    els.fullscreenLabel = document.getElementById('fullscreen-label');
    els.copyLinkBtn = document.getElementById('copy-link-btn');
    els.copyLinkLabel = document.getElementById('copy-link-label');
    els.printBtn = document.getElementById('print-sermon-btn');
    els.readerMeta = document.getElementById('reader-meta');
    els.readerTitle = document.getElementById('reader-title');
    els.readerByline = document.getElementById('reader-byline');
    els.readerProse = document.getElementById('reader-prose');
  }

  function getCanonIndex(name) {
    const clean = (name || '').trim().toLowerCase();
    const idx = BIBLE_CANON.findIndex((b) => b.toLowerCase() === clean);
    return idx === -1 ? 999 : idx;
  }

  function getBookTestament(name) {
    const idx = getCanonIndex(name);
    if (idx === 999) return 'other';
    return idx < NT_START_INDEX ? 'ot' : 'nt';
  }

  function formatIsoDate(year, monthZero, day) {
    const m = String(monthZero + 1).padStart(2, '0');
    const d = String(day).padStart(2, '0');
    return `${year}-${m}-${d}`;
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function debounce(fn, ms) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  // =========================================================================
  // Local CMS Data Loading & Full-Text Search Corpus
  // =========================================================================

  async function loadSermonsIndex() {
    renderLoadingSkeleton();
    const res = await fetch('./data/sermons-index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Unable to load sermons index (${res.status})`);
    const index = await res.json();

    const now = new Date();
    state.allSermons = (Array.isArray(index.sermons) ? index.sermons : []).filter((s) => {
      if (s.publishAt) {
        const pub = new Date(s.publishAt);
        if (!Number.isNaN(pub.getTime()) && now < pub) return false;
      }
      return true;
    });
    // Compute book counts directly from currently published sermons
    const bookCounts = new Map();
    for (const s of state.allSermons) {
      for (const b of s.books || []) {
        bookCounts.set(b, (bookCounts.get(b) || 0) + 1);
      }
    }
    state.bookList = Array.from(bookCounts.entries()).map(([name, count]) => ({
      name,
      count,
      canonIndex: getCanonIndex(name),
      testament: getBookTestament(name),
    }));

    // Determine earliest sermon year for the calendar dropdown
    const years = state.allSermons
      .map((s) => Number(String(s.date || '').slice(0, 4)))
      .filter((y) => y >= 1950 && y <= 2100);
    if (years.length) {
      state.minYear = Math.min(...years);
      populateYearDropdown();
    }

    if (els.archiveStatus) {
      els.archiveStatus.textContent = `${state.allSermons.length.toLocaleString()} sermons · ${state.bookList.length} Bible books`;
    }

    renderBooksGrid();
    applyFiltersAndRender();
  }

  async function ensureSearchCorpus() {
    if (state.searchCorpus) return state.searchCorpus;
    if (state.searchCorpusLoading) return state.searchCorpusLoading;

    state.searchCorpusLoading = fetch('./data/sermons-search.json')
      .then((res) => (res.ok ? res.json() : {}))
      .then((corpus) => {
        state.searchCorpus = corpus || {};
        return state.searchCorpus;
      })
      .catch(() => {
        state.searchCorpus = {};
        return state.searchCorpus;
      });

    return state.searchCorpusLoading;
  }

  function applyFiltersAndRender() {
    const terms = state.keyword
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    let list = state.allSermons.filter((sermon) => {
      // Bible books filter (matches if sermon belongs to ANY selected book)
      if (state.selectedBooks.size > 0) {
        const hasBook = (sermon.books || []).some((b) => state.selectedBooks.has(b));
        if (!hasBook) return false;
      }

      // Date range filter
      if (state.dateFrom && sermon.date < state.dateFrom) return false;
      if (state.dateTo && sermon.date > state.dateTo) return false;

      // Keyword search (all space-separated terms must match title/books/excerpt or full-text corpus)
      if (terms.length > 0) {
        const metaHaystack = `${sermon.title} ${(sermon.books || []).join(' ')} ${sermon.excerpt} ${sermon.preacher}`.toLowerCase();
        const bodyHaystack = state.searchCorpus ? state.searchCorpus[sermon.slug] || '' : '';
        const combined = bodyHaystack ? `${metaHaystack} ${bodyHaystack}` : metaHaystack;
        for (const term of terms) {
          if (!combined.includes(term)) return false;
        }
      }

      return true;
    });

    if (state.order === 'asc') {
      list = [...list].reverse();
    }

    state.filteredSermons = list;
    const totalPages = Math.max(1, Math.ceil(list.length / state.perPage));
    if (state.page > totalPages) state.page = 1;

    renderActiveFilterChips();
    renderResultsSummary();
    renderSermonsList();
    renderPagination();
  }

  async function onKeywordChanged() {
    state.page = 1;
    // Render instant metadata matches first, then refine with full-text search corpus once loaded
    applyFiltersAndRender();
    if (state.keyword.trim() && !state.searchCorpus) {
      els.resultsCount.textContent = 'Searching full sermon archive…';
      await ensureSearchCorpus();
      applyFiltersAndRender();
    }
  }

  function onFiltersChanged() {
    state.page = 1;
    applyFiltersAndRender();
  }

  // =========================================================================
  // Rendering — Cards, Pagination & Active Chips
  // =========================================================================

  function renderLoadingSkeleton() {
    els.resultsCount.textContent = 'Loading sermons…';
    const card = `
      <div class="skeleton-card">
        <div class="skeleton-line" style="width: 48%;"></div>
        <div class="skeleton-line" style="width: 78%; height: 22px;"></div>
        <div class="skeleton-line" style="width: 100%;"></div>
        <div class="skeleton-line" style="width: 92%;"></div>
        <div class="skeleton-line" style="width: 65%;"></div>
      </div>
    `;
    els.sermonsContainer.innerHTML = card.repeat(6);
  }

  function renderResultsSummary() {
    const total = state.filteredSermons.length;
    if (total === 0) {
      els.resultsCount.innerHTML = 'No sermons matched your filters.';
      return;
    }
    const start = (state.page - 1) * state.perPage + 1;
    const end = Math.min(total, state.page * state.perPage);
    els.resultsCount.innerHTML = `Showing <strong>${start}–${end}</strong> of <strong>${total.toLocaleString()}</strong> sermons`;
  }

  function renderSermonsList() {
    const total = state.filteredSermons.length;
    if (!total) {
      els.sermonsContainer.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>No sermons found</h3>
          <p>Try broadening your keyword search, clearing a Bible book filter, or expanding your date range.</p>
          <button type="button" class="btn btn-primary" id="empty-reset-btn">Clear All Filters</button>
        </div>
      `;
      document.getElementById('empty-reset-btn')?.addEventListener('click', clearAllFilters);
      return;
    }

    const startIdx = (state.page - 1) * state.perPage;
    const pageItems = state.filteredSermons.slice(startIdx, startIdx + state.perPage);

    els.sermonsContainer.innerHTML = pageItems
      .map((sermon) => {
        const dateStr = window.ChurchSite.formatDateLong(`${sermon.date}T12:00:00`);
        const books = (sermon.books || [])
          .map((b) => `<span class="book-pill">${window.ChurchSite.escapeHtml(b)}</span>`)
          .join('');

        return `
          <article class="sermon-card">
            <div class="sermon-card-top">
              <div class="sermon-books">${books || '<span class="book-pill">Sermon</span>'}</div>
              <time class="sermon-date" datetime="${window.ChurchSite.escapeHtml(sermon.date)}">${window.ChurchSite.escapeHtml(dateStr)}</time>
            </div>
            <h2 class="sermon-title">
              <button type="button" class="sermon-title-btn" data-open-sermon="${window.ChurchSite.escapeHtml(sermon.slug)}">
                ${window.ChurchSite.escapeHtml(sermon.title)}
              </button>
            </h2>
            <p class="sermon-excerpt">${window.ChurchSite.escapeHtml(sermon.excerpt)}</p>
            <div class="sermon-card-footer">
              <span class="read-time">${sermon.readMins || 5} min read</span>
              <button type="button" class="read-link" data-open-sermon="${window.ChurchSite.escapeHtml(sermon.slug)}">
                Read Sermon →
              </button>
            </div>
          </article>
        `;
      })
      .join('');

    els.sermonsContainer.querySelectorAll('[data-open-sermon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slug = btn.getAttribute('data-open-sermon');
        const sermon = state.allSermons.find((s) => s.slug === slug);
        if (sermon) openReader(sermon);
      });
    });
  }

  function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(state.filteredSermons.length / state.perPage));
    if (totalPages <= 1) {
      els.pagination.innerHTML = '';
      return;
    }

    const cur = state.page;
    const pages = [1];
    if (cur > 3) pages.push('…');
    for (let p = Math.max(2, cur - 1); p <= Math.min(totalPages - 1, cur + 1); p++) {
      pages.push(p);
    }
    if (cur < totalPages - 2) pages.push('…');
    if (totalPages > 1) pages.push(totalPages);

    let html = `<button type="button" class="page-btn" data-page="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>← Prev</button>`;
    pages.forEach((p) => {
      if (p === '…') {
        html += `<span class="page-ellipsis" aria-hidden="true">…</span>`;
      } else {
        html += `<button type="button" class="page-btn ${p === cur ? 'active' : ''}" data-page="${p}" ${p === cur ? 'aria-current="page"' : ''}>${p}</button>`;
      }
    });
    html += `<button type="button" class="page-btn" data-page="${cur + 1}" ${cur >= totalPages ? 'disabled' : ''}>Next →</button>`;

    els.pagination.innerHTML = html;

    els.pagination.querySelectorAll('button[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = Number(btn.getAttribute('data-page'));
        if (next >= 1 && next <= totalPages && next !== state.page) {
          state.page = next;
          renderResultsSummary();
          renderSermonsList();
          renderPagination();
          document.querySelector('.filter-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  function renderActiveFilterChips() {
    const chips = [];

    if (state.keyword.trim()) {
      chips.push(`
        <span class="filter-chip">
          Keyword: “${window.ChurchSite.escapeHtml(state.keyword.trim())}”
          <button type="button" data-remove-chip="keyword" aria-label="Remove keyword filter">×</button>
        </span>
      `);
    }

    state.selectedBooks.forEach((bookName) => {
      chips.push(`
        <span class="filter-chip">
          Book: ${window.ChurchSite.escapeHtml(bookName)}
          <button type="button" data-remove-book="${window.ChurchSite.escapeHtml(bookName)}" aria-label="Remove ${window.ChurchSite.escapeHtml(bookName)}">×</button>
        </span>
      `);
    });

    if (state.dateFrom || state.dateTo) {
      const label = state.dateFrom && state.dateTo
        ? `${formatShortDate(state.dateFrom)} – ${formatShortDate(state.dateTo)}`
        : state.dateFrom
          ? `From ${formatShortDate(state.dateFrom)}`
          : `Through ${formatShortDate(state.dateTo)}`;
      chips.push(`
        <span class="filter-chip">
          Date: ${window.ChurchSite.escapeHtml(label)}
          <button type="button" data-remove-chip="dates" aria-label="Clear date range">×</button>
        </span>
      `);
    }

    if (!chips.length) {
      els.activeFilters.hidden = true;
      els.activeFilters.innerHTML = '';
      return;
    }

    els.activeFilters.hidden = false;
    els.activeFilters.innerHTML =
      chips.join('') +
      `<button type="button" class="btn btn-outline btn-sm" id="clear-all-chips-btn" style="margin-left: auto;">Clear All</button>`;

    els.activeFilters.querySelector('[data-remove-chip="keyword"]')?.addEventListener('click', () => {
      state.keyword = '';
      els.searchInput.value = '';
      els.clearSearchBtn.hidden = true;
      onFiltersChanged();
    });

    els.activeFilters.querySelector('[data-remove-chip="dates"]')?.addEventListener('click', () => {
      resetDates();
      onFiltersChanged();
    });

    els.activeFilters.querySelectorAll('[data-remove-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedBooks.delete(btn.getAttribute('data-remove-book'));
        updateBooksTriggerLabel();
        renderBooksGrid();
        onFiltersChanged();
      });
    });

    document.getElementById('clear-all-chips-btn')?.addEventListener('click', clearAllFilters);
  }

  function clearAllFilters() {
    state.keyword = '';
    els.searchInput.value = '';
    els.clearSearchBtn.hidden = true;
    state.selectedBooks.clear();
    updateBooksTriggerLabel();
    renderBooksGrid();
    resetDates();
    onFiltersChanged();
  }

  // =========================================================================
  // Bible Books Multi-Select Popover
  // =========================================================================

  function renderBooksGrid() {
    let list = [...state.bookList];

    if (state.testamentTab !== 'all') {
      list = list.filter((b) => b.testament === state.testamentTab);
    }

    if (state.bookSearchText.trim()) {
      const q = state.bookSearchText.trim().toLowerCase();
      list = list.filter((b) => b.name.toLowerCase().includes(q));
    }

    if (state.bookSort === 'canonical') {
      list.sort((a, b) => a.canonIndex - b.canonIndex || a.name.localeCompare(b.name));
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name));
    }

    if (!list.length) {
      els.booksGrid.innerHTML = `<p style="font-size: 0.88rem; color: var(--color-ink-muted); grid-column: 1 / -1;">No matching Bible books.</p>`;
      return;
    }

    els.booksGrid.innerHTML = list
      .map((b) => {
        const selected = state.selectedBooks.has(b.name);
        return `
          <button
            type="button"
            class="book-option ${selected ? 'selected' : ''}"
            data-book-name="${window.ChurchSite.escapeHtml(b.name)}"
            aria-pressed="${selected}"
          >
            <span>${window.ChurchSite.escapeHtml(b.name)}</span>
            <span class="book-count">${b.count}</span>
          </button>
        `;
      })
      .join('');

    els.booksGrid.querySelectorAll('[data-book-name]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const name = btn.getAttribute('data-book-name');
        if (state.selectedBooks.has(name)) {
          state.selectedBooks.delete(name);
        } else {
          state.selectedBooks.add(name);
        }
        updateBooksTriggerLabel();
        renderBooksGrid();
        onFiltersChanged();
      });
    });
  }

  function updateBooksTriggerLabel() {
    const count = state.selectedBooks.size;
    if (count === 0) {
      els.booksTriggerLabel.textContent = 'All Books';
      els.booksTrigger.classList.remove('has-value');
    } else {
      const names = Array.from(state.selectedBooks);
      els.booksTriggerLabel.textContent = count <= 2 ? names.join(', ') : `${count} Books Selected`;
      els.booksTrigger.classList.add('has-value');
    }
  }

  // =========================================================================
  // Custom Two-Click Calendar Date Range Picker
  // =========================================================================

  function populateYearDropdown() {
    const currentYear = new Date().getFullYear();
    const years = [];
    for (let y = currentYear; y >= state.minYear; y--) {
      years.push(`<option value="${y}">${y}</option>`);
    }
    els.calYearSelect.innerHTML = years.join('');
    els.calYearSelect.value = String(state.calViewYear);
  }

  function initCalendarControls() {
    els.calMonthSelect.innerHTML = MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');
    populateYearDropdown();

    els.calMonthSelect.addEventListener('change', () => {
      state.calViewMonth = Number(els.calMonthSelect.value);
      renderCalendar();
    });

    els.calYearSelect.addEventListener('change', () => {
      state.calViewYear = Number(els.calYearSelect.value);
      renderCalendar();
    });

    els.calPrevBtn.addEventListener('click', () => {
      state.calViewMonth--;
      if (state.calViewMonth < 0) {
        state.calViewMonth = 11;
        state.calViewYear = Math.max(state.minYear, state.calViewYear - 1);
      }
      renderCalendar();
    });

    els.calNextBtn.addEventListener('click', () => {
      const maxYear = new Date().getFullYear();
      if (state.calViewYear >= maxYear && state.calViewMonth === 11) return;
      state.calViewMonth++;
      if (state.calViewMonth > 11) {
        state.calViewMonth = 0;
        state.calViewYear = Math.min(maxYear, state.calViewYear + 1);
      }
      renderCalendar();
    });

    els.calClearBtn.addEventListener('click', () => {
      resetDates();
      onFiltersChanged();
    });

    els.calDoneBtn.addEventListener('click', () => {
      closePopovers();
      onFiltersChanged();
    });

    document.querySelectorAll('.cal-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-preset');
        const now = new Date();
        const todayIso = formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

        if (preset === 'clear') {
          resetDates();
          onFiltersChanged();
          return;
        }
        if (preset === '90d') {
          const from = new Date(now);
          from.setDate(from.getDate() - 90);
          state.dateFrom = formatIsoDate(from.getFullYear(), from.getMonth(), from.getDate());
          state.dateTo = todayIso;
        } else if (preset === '1y') {
          const from = new Date(now);
          from.setFullYear(from.getFullYear() - 1);
          state.dateFrom = formatIsoDate(from.getFullYear(), from.getMonth(), from.getDate());
          state.dateTo = todayIso;
        } else if (preset === 'this-year') {
          state.dateFrom = `${now.getFullYear()}-01-01`;
          state.dateTo = todayIso;
        }
        state.calStep = 'from';
        state.calHoverDate = null;
        state.calViewYear = now.getFullYear();
        state.calViewMonth = now.getMonth();
        updateDateTriggerLabel();
        renderCalendar();
        closePopovers();
        onFiltersChanged();
      });
    });

    renderCalendar();
  }

  function resetDates() {
    state.dateFrom = null;
    state.dateTo = null;
    state.calHoverDate = null;
    state.calStep = 'from';
    updateDateTriggerLabel();
    renderCalendar();
  }

  function updateDateTriggerLabel() {
    if (state.dateFrom && state.dateTo) {
      els.dateTriggerLabel.textContent = `${formatShortDate(state.dateFrom)} – ${formatShortDate(state.dateTo)}`;
      els.dateTrigger.classList.add('has-value');
    } else if (state.dateFrom) {
      els.dateTriggerLabel.textContent = `From ${formatShortDate(state.dateFrom)}…`;
      els.dateTrigger.classList.add('has-value');
    } else {
      els.dateTriggerLabel.textContent = 'Any Date';
      els.dateTrigger.classList.remove('has-value');
    }
  }

  function updateCalendarInstruction() {
    if (state.calStep === 'to' && state.dateFrom) {
      els.calendarInstruction.innerHTML = `<strong>From:</strong> ${formatShortDate(state.dateFrom)} · <strong>Step 2:</strong> Click a date on or after this to set <strong>To</strong> (or an earlier date to change <strong>From</strong>).`;
    } else if (state.dateFrom && state.dateTo) {
      els.calendarInstruction.innerHTML = `<strong>Selected:</strong> ${formatShortDate(state.dateFrom)} – ${formatShortDate(state.dateTo)} (click any date to start a new range).`;
    } else {
      els.calendarInstruction.innerHTML = `<strong>Step 1:</strong> Click a date to set the <strong>From</strong> date, then click a second date to set <strong>To</strong>.`;
    }
  }

  function renderCalendar() {
    els.calMonthSelect.value = String(state.calViewMonth);
    els.calYearSelect.value = String(state.calViewYear);
    updateCalendarInstruction();

    const year = state.calViewYear;
    const month = state.calViewMonth;
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const now = new Date();
    const todayIso = formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

    let rangeStart = state.dateFrom;
    let rangeEnd = state.dateTo;
    if (state.calStep === 'to' && state.dateFrom && state.calHoverDate && state.calHoverDate >= state.dateFrom) {
      rangeStart = state.dateFrom;
      rangeEnd = state.calHoverDate;
    }

    const cells = [];
    for (let i = firstDow - 1; i >= 0; i--) {
      const day = daysInPrevMonth - i;
      const prevYear = month === 0 ? year - 1 : year;
      const prevMonth = month === 0 ? 11 : month - 1;
      cells.push({ day, iso: formatIsoDate(prevYear, prevMonth, day), other: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, iso: formatIsoDate(year, month, day), other: false });
    }
    const totalCells = cells.length <= 35 ? 35 : 42;
    let nextDay = 1;
    while (cells.length < totalCells) {
      const nextYear = month === 11 ? year + 1 : year;
      const nextMonth = month === 11 ? 0 : month + 1;
      cells.push({ day: nextDay, iso: formatIsoDate(nextYear, nextMonth, nextDay), other: true });
      nextDay++;
    }

    els.calDays.innerHTML = cells
      .map((cell) => {
        const classes = ['cal-day'];
        if (cell.other) classes.push('other-month');
        if (cell.iso === todayIso) classes.push('today');
        if (rangeStart && cell.iso === rangeStart) classes.push('range-start');
        if (rangeEnd && cell.iso === rangeEnd) classes.push('range-end');
        if (rangeStart && rangeEnd && cell.iso > rangeStart && cell.iso < rangeEnd) {
          classes.push('in-range');
        }
        return `<button type="button" class="${classes.join(' ')}" data-iso="${cell.iso}" aria-label="${formatShortDate(cell.iso)}">${cell.day}</button>`;
      })
      .join('');

    els.calDays.querySelectorAll('.cal-day').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleCalendarDateClick(btn.getAttribute('data-iso'));
      });
      btn.addEventListener('mouseenter', () => {
        if (state.calStep === 'to' && state.dateFrom) {
          state.calHoverDate = btn.getAttribute('data-iso');
          applyCalendarRangeClasses();
        }
      });
    });
  }

  function applyCalendarRangeClasses() {
    let rangeStart = state.dateFrom;
    let rangeEnd = state.dateTo;
    if (state.calStep === 'to' && state.dateFrom && state.calHoverDate && state.calHoverDate >= state.dateFrom) {
      rangeStart = state.dateFrom;
      rangeEnd = state.calHoverDate;
    }

    els.calDays.querySelectorAll('.cal-day').forEach((btn) => {
      const iso = btn.getAttribute('data-iso');
      btn.classList.toggle('range-start', Boolean(rangeStart && iso === rangeStart));
      btn.classList.toggle('range-end', Boolean(rangeEnd && iso === rangeEnd));
      btn.classList.toggle('in-range', Boolean(rangeStart && rangeEnd && iso > rangeStart && iso < rangeEnd));
    });
  }

  function handleCalendarDateClick(iso) {
    if (state.calStep === 'from' || !state.dateFrom) {
      // First click: set From date and keep calendar open for To date
      state.dateFrom = iso;
      state.dateTo = null;
      state.calHoverDate = null;
      state.calStep = 'to';
      updateDateTriggerLabel();
      renderCalendar();
    } else if (iso < state.dateFrom) {
      // Second click came before From date: replace From date and wait for To date
      state.dateFrom = iso;
      state.dateTo = null;
      state.calHoverDate = null;
      state.calStep = 'to';
      updateDateTriggerLabel();
      renderCalendar();
    } else {
      // Valid second date (>= From): complete range, filter sermons, and close popover
      state.dateTo = iso;
      state.calHoverDate = null;
      state.calStep = 'from';
      updateDateTriggerLabel();
      renderCalendar();
      closePopovers();
      onFiltersChanged();
    }
  }

  // =========================================================================
  // Sermon Reader Modal (fetches individual Markdown sermon on demand)
  // =========================================================================

  async function openReader(sermon) {
    state.lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    state.activeReaderSlug = sermon.slug;
    const dateStr = window.ChurchSite.formatDateLong(`${sermon.date}T12:00:00`);
    const books = (sermon.books || [])
      .map((b) => `<span class="book-pill">${window.ChurchSite.escapeHtml(b)}</span>`)
      .join('');

    els.readerMeta.innerHTML = books || '<span class="book-pill">Sermon</span>';
    els.readerTitle.textContent = sermon.title;
    const preacherName = sermon.preacher || state.defaultPreacher;
    const bylineParts = [`Preached on ${dateStr}`];
    if (preacherName) bylineParts.push(preacherName);
    bylineParts.push(`${sermon.readMins || 5} min read`);
    els.readerByline.textContent = bylineParts.join(' · ');
    els.readerProse.style.setProperty('--reader-font-size', `${state.readerFontSize}rem`);
    els.readerProse.innerHTML = '<p style="color: var(--color-ink-muted);">Loading sermon text…</p>';

    els.modal.hidden = false;
    document.body.classList.add('sermon-reader-open');
    document.body.style.overflow = 'hidden';
    els.modalBody.scrollTop = 0;
    els.closeModalBtn.focus();

    const url = new URL(window.location.href);
    url.searchParams.set('sermon', sermon.slug);
    window.history.replaceState({}, '', url.toString());

    try {
      let bodyMd = state.markdownCache.get(sermon.slug);
      if (bodyMd === undefined) {
        const res = await fetch(`./content/sermons/${encodeURIComponent(sermon.slug)}.md`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.text();
        const parsed = window.ChurchMarkdown.parseFrontmatter(raw);
        bodyMd = parsed.body;
        state.markdownCache.set(sermon.slug, bodyMd);
      }
      // Guard against stale async fetches if the user closed or switched sermons
      if (state.activeReaderSlug !== sermon.slug || els.modal.hidden) return;
      els.readerProse.innerHTML = window.ChurchMarkdown.renderMarkdown(bodyMd);
    } catch (err) {
      if (state.activeReaderSlug !== sermon.slug || els.modal.hidden) return;
      els.readerProse.innerHTML = `<p style="color: var(--color-error);">Unable to load the sermon text right now. Please try refreshing the page.</p>`;
    }
  }

  function setReaderFullscreen(enabled) {
    state.readerFullscreen = Boolean(enabled);
    els.modal.classList.toggle('is-fullscreen', state.readerFullscreen);
    if (els.fullscreenBtn) {
      els.fullscreenBtn.setAttribute('aria-pressed', String(state.readerFullscreen));
    }
    if (els.fullscreenLabel) {
      els.fullscreenLabel.textContent = state.readerFullscreen ? 'Exit Fullscreen' : 'Fullscreen';
    }
    if (els.fullscreenIcon) {
      els.fullscreenIcon.innerHTML = state.readerFullscreen
        ? '<polyline points="4 14 10 14 10 20"></polyline><polyline points="20 10 14 10 14 4"></polyline><line x1="14" y1="10" x2="21" y2="3"></line><line x1="3" y1="21" x2="10" y2="14"></line>'
        : '<polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>';
    }
  }

  function closeReader() {
    state.activeReaderSlug = null;
    els.modal.hidden = true;
    document.body.classList.remove('sermon-reader-open');
    setReaderFullscreen(false);
    document.body.style.overflow = '';
    const url = new URL(window.location.href);
    url.searchParams.delete('sermon');
    window.history.replaceState({}, '', url.toString());
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
      state.lastFocusedEl.focus();
    }
    state.lastFocusedEl = null;
  }

  function trapModalFocus(e) {
    if (e.key !== 'Tab' || els.modal.hidden) return;
    const focusables = Array.from(
      els.modal.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function openDeepLinkedSermonIfAny() {
    const params = new URLSearchParams(window.location.search);
    const key = params.get('sermon');
    if (!key) return;

    const match = state.allSermons.find((s) => s.slug === key);
    if (match) openReader(match);
  }

  // =========================================================================
  // Popover Management & Event Wiring
  // =========================================================================

  function closePopovers() {
    els.booksPopover.hidden = true;
    els.booksTrigger.setAttribute('aria-expanded', 'false');
    els.calendarPopover.hidden = true;
    els.dateTrigger.setAttribute('aria-expanded', 'false');
  }

  function wireEvents() {
    const debouncedSearch = debounce(() => {
      state.keyword = els.searchInput.value;
      els.clearSearchBtn.hidden = !state.keyword.length;
      onKeywordChanged();
    }, 200);

    els.searchInput.addEventListener('input', () => {
      els.clearSearchBtn.hidden = !els.searchInput.value.length;
      debouncedSearch();
    });

    els.clearSearchBtn.addEventListener('click', () => {
      els.searchInput.value = '';
      state.keyword = '';
      els.clearSearchBtn.hidden = true;
      onFiltersChanged();
      els.searchInput.focus();
    });

    els.booksTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = els.booksPopover.hidden;
      closePopovers();
      if (willOpen) {
        els.booksPopover.hidden = false;
        els.booksTrigger.setAttribute('aria-expanded', 'true');
        els.bookFilterInput.focus();
      }
    });

    els.booksPopover.querySelectorAll('[data-testament]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.testamentTab = btn.getAttribute('data-testament');
        els.booksPopover.querySelectorAll('[data-testament]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderBooksGrid();
      });
    });

    els.booksPopover.querySelectorAll('[data-book-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bookSort = btn.getAttribute('data-book-sort');
        els.booksPopover.querySelectorAll('[data-book-sort]').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        renderBooksGrid();
      });
    });

    els.bookFilterInput.addEventListener('input', () => {
      state.bookSearchText = els.bookFilterInput.value;
      renderBooksGrid();
    });

    els.clearBooksBtn.addEventListener('click', () => {
      state.selectedBooks.clear();
      updateBooksTriggerLabel();
      renderBooksGrid();
      onFiltersChanged();
    });

    els.applyBooksBtn.addEventListener('click', closePopovers);

    els.dateTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = els.calendarPopover.hidden;
      closePopovers();
      if (willOpen) {
        els.calendarPopover.hidden = false;
        els.dateTrigger.setAttribute('aria-expanded', 'true');
        renderCalendar();
      }
    });

    // Prevent clicks inside popovers from bubbling to the outside-click closer
    els.booksPopover.addEventListener('click', (e) => e.stopPropagation());
    els.calendarPopover.addEventListener('click', (e) => e.stopPropagation());

    document.addEventListener('click', (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (
        !els.booksPopover.hidden &&
        !path.includes(els.booksPopover) &&
        !els.booksPopover.contains(e.target) &&
        !els.booksTrigger.contains(e.target)
      ) {
        els.booksPopover.hidden = true;
        els.booksTrigger.setAttribute('aria-expanded', 'false');
      }
      if (
        !els.calendarPopover.hidden &&
        !path.includes(els.calendarPopover) &&
        !els.calendarPopover.contains(e.target) &&
        !els.dateTrigger.contains(e.target)
      ) {
        els.calendarPopover.hidden = true;
        els.dateTrigger.setAttribute('aria-expanded', 'false');
      }
    });

    els.sortSelect.addEventListener('change', () => {
      state.order = els.sortSelect.value;
      onFiltersChanged();
    });

    els.closeModalBtn.addEventListener('click', closeReader);
    els.modal.addEventListener('click', (e) => {
      if (e.target === els.modal) closeReader();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!els.modal.hidden) closeReader();
        else closePopovers();
      } else {
        trapModalFocus(e);
      }
    });

    els.fontDecBtn.addEventListener('click', () => {
      state.readerFontSize = Math.max(0.92, +(state.readerFontSize - 0.1).toFixed(2));
      els.readerProse.style.setProperty('--reader-font-size', `${state.readerFontSize}rem`);
    });
    els.fontIncBtn.addEventListener('click', () => {
      state.readerFontSize = Math.min(1.52, +(state.readerFontSize + 0.1).toFixed(2));
      els.readerProse.style.setProperty('--reader-font-size', `${state.readerFontSize}rem`);
    });

    els.fullscreenBtn?.addEventListener('click', () => {
      setReaderFullscreen(!state.readerFullscreen);
    });

    els.copyLinkBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        els.copyLinkLabel.textContent = 'Copied!';
        setTimeout(() => {
          els.copyLinkLabel.textContent = 'Copy Link';
        }, 2000);
      } catch {
        els.copyLinkLabel.textContent = 'Copy URL';
      }
    });

    els.printBtn.addEventListener('click', () => window.print());
  }

  async function init() {
    cacheDom();
    wireEvents();
    initCalendarControls();

    try {
      const cfg = await window.ChurchSite.getConfig();
      state.perPage = cfg.sermons?.perPage || 12;
      state.defaultPreacher = cfg.pastor?.displayName || '';
      await loadSermonsIndex();
      openDeepLinkedSermonIfAny();
    } catch (err) {
      console.error('Sermons archive load error:', err);
      els.resultsCount.textContent = 'Unable to load sermons';
      els.sermonsContainer.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <h3>Could not load the sermon archive</h3>
          <p>Please refresh the page to try again.</p>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
