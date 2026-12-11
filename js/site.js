/**
 * Shared site utilities:
 * - Loads data/site-config.json and hydrates all church, service, map, and pastor details dynamically
 * - Loads data/announcements.json and enforces exact start/expiration timestamps in real time
 * - Handles mobile navigation and safe DOM helpers
 */

window.ChurchSite = (function () {
  let cachedConfig = null;

  async function getConfig() {
    if (cachedConfig) return cachedConfig;
    const res = await fetch('./data/site-config.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Unable to load site configuration');
    cachedConfig = await res.json();
    return cachedConfig;
  }

  function toTelHref(phoneStr) {
    const digits = String(phoneStr || '').replace(/[^\d+]/g, '');
    return `tel:${digits}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateLong(dateStr) {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  }

  function getNestedValue(obj, path) {
    return String(path || '')
      .split('.')
      .reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
  }

  function initMobileNav() {
    const btn = document.getElementById('menu-toggle');
    const drawer = document.getElementById('mobile-drawer');
    if (!btn || !drawer) return;

    btn.addEventListener('click', () => {
      const isOpen = drawer.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(isOpen));
    });

    drawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        drawer.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  function deriveServiceShortLabel(service) {
    if (!service || typeof service !== 'object') return '';
    if (service.shortLabel && service.shortLabel.trim()) return service.shortLabel.trim();
    const dayRaw = String(service.day || '').trim();
    const dayPlural = dayRaw ? (dayRaw.endsWith('s') ? dayRaw : `${dayRaw}s`) : '';
    const timeRaw = String(service.time || '').trim();
    const startTime = timeRaw ? timeRaw.split(/\s*(?:–|—|-|\bto\b)\s*/i)[0].trim() : '';
    return [dayPlural, startTime].filter(Boolean).join(' ');
  }

  async function hydrateSiteData() {
    try {
      const cfg = await getConfig();
      const church = cfg.church || {};
      const pastor = cfg.pastor || {};
      const address = church.address || {};
      const fullAddress = [address.street, address.cityStateZip]
        .filter(Boolean)
        .join(', ');

      if (church.service && !church.service.shortLabel) {
        church.service.shortLabel = deriveServiceShortLabel(church.service);
      }

      // Dynamic page title & accessible labels derived from church config
      if (church.name) {
        const pageTitle = document.body?.getAttribute('data-page-title');
        if (pageTitle) {
          document.title = `${pageTitle} — ${church.name}`;
        }
        document.querySelectorAll('.brand').forEach((el) => {
          el.setAttribute('aria-label', `${church.name} Home`);
        });
        document.querySelectorAll('.hero-bg').forEach((el) => {
          el.setAttribute('aria-label', `${church.name} exterior`);
        });
      }
      if (church.denomination) {
        document.querySelectorAll('.pca-badge-img').forEach((el) => {
          el.setAttribute('alt', `${church.denomination} emblem`);
        });
      }

      // Generic text bindings: data-site="path.to.field"
      document.querySelectorAll('[data-site]').forEach((el) => {
        const key = el.getAttribute('data-site');
        const val = getNestedValue(cfg, key);
        if (typeof val === 'string' && val.trim() !== '') {
          el.textContent = val;
        }
      });

      // Generic link href bindings: data-site-href="path.to.url"
      document.querySelectorAll('[data-site-href]').forEach((el) => {
        const key = el.getAttribute('data-site-href');
        const val = getNestedValue(cfg, key);
        if (typeof val === 'string' && /^https?:\/\//i.test(val)) {
          el.href = val;
        }
      });

      // Full address slots
      document.querySelectorAll('[data-site-address="full"]').forEach((el) => {
        if (fullAddress) el.textContent = fullAddress;
      });

      // Dynamic About Markdown content (editable via WYSIWYG in /admin -> content/about.md)
      const aboutContainer = document.getElementById('about-paragraphs');
      if (aboutContainer && window.ChurchMarkdown) {
        try {
          const aboutRes = await fetch('./content/about.md', { cache: 'no-cache' });
          if (aboutRes.ok) {
            const rawMd = await aboutRes.text();
            const parsed = window.ChurchMarkdown.parseFrontmatter(rawMd);
            const eyebrowEl = document.getElementById('about-eyebrow');
            const headingEl = document.getElementById('about-heading');
            if (eyebrowEl && parsed.data.eyebrow) eyebrowEl.textContent = parsed.data.eyebrow;
            if (headingEl && parsed.data.heading) headingEl.textContent = parsed.data.heading;
            if (parsed.body) {
              aboutContainer.innerHTML = window.ChurchMarkdown.renderMarkdown(parsed.body);
            }
          }
        } catch (aboutErr) {
          console.warn('About markdown load warning:', aboutErr);
        }
      }

      // Dynamic Map iframe & Directions buttons
      if (fullAddress) {
        const encoded = encodeURIComponent(fullAddress);
        const mapIframe = document.getElementById('church-map-iframe');
        if (mapIframe) {
          mapIframe.src = `https://maps.google.com/maps?q=${encoded}&t=&z=14&ie=UTF8&iwloc=&output=embed`;
          mapIframe.title = `Map showing ${church.name || 'Church'} at ${fullAddress}`;
        }
        const gmapsBtn = document.getElementById('directions-google-btn');
        if (gmapsBtn) {
          gmapsBtn.href = `https://www.google.com/maps/dir/?api=1&destination=${encoded}`;
        }
      }

      // Contact info hydrated dynamically (kept out of static HTML source)
      const churchPhone = church.phone || '';
      const pastorPhone = pastor.phone || '';
      const pastorEmail = pastor.email || '';

      document.querySelectorAll('[data-contact="church-phone"]').forEach((el) => {
        el.textContent = churchPhone;
        if (el.tagName === 'A' && churchPhone) el.href = toTelHref(churchPhone);
      });

      document.querySelectorAll('[data-contact="pastor-phone"]').forEach((el) => {
        el.textContent = pastorPhone;
        if (el.tagName === 'A' && pastorPhone) el.href = toTelHref(pastorPhone);
      });

      document.querySelectorAll('[data-contact="pastor-email"]').forEach((el) => {
        el.textContent = pastorEmail;
        if (el.tagName === 'A' && pastorEmail) el.href = `mailto:${pastorEmail}`;
      });

      // Online Giving (Zeffy) dynamic configuration
      const giving = cfg.giving || {};
      const givingEnabled = giving.enabled !== false;

      document.querySelectorAll('[data-giving-nav]').forEach((el) => {
        el.hidden = !givingEnabled;
      });

      const zeffyUrl = typeof giving.zeffyUrl === 'string' && /^https:\/\//i.test(giving.zeffyUrl.trim())
        ? giving.zeffyUrl.trim()
        : '';
      const isZeffyLive = giving.zeffyReady === true && Boolean(zeffyUrl);

      const comingSoonBox = document.getElementById('zeffy-coming-soon');
      const liveActions = document.getElementById('zeffy-live-actions');
      if (comingSoonBox) comingSoonBox.hidden = isZeffyLive;
      if (liveActions) liveActions.hidden = !isZeffyLive;

      if (isZeffyLive) {
        document.querySelectorAll('[data-zeffy-link]').forEach((el) => {
          el.href = zeffyUrl;
        });
      }

      // Optional inline Zeffy iframe embed when Zeffy is live and zeffyEmbedUrl is configured in /admin
      const embedContainer = document.getElementById('zeffy-embed-container');
      const embedUrl = typeof giving.zeffyEmbedUrl === 'string' ? giving.zeffyEmbedUrl.trim() : '';
      if (embedContainer && isZeffyLive && /^https:\/\/(?:www\.)?zeffy\.com\//i.test(embedUrl)) {
        embedContainer.innerHTML = `
          <iframe
            class="zeffy-embed-frame"
            title="Online donation form powered by Zeffy"
            src="${escapeHtml(embedUrl)}"
            allowpaymentrequest
            allowTransparency="true"
            loading="lazy"
          ></iframe>
        `;
        embedContainer.hidden = false;
      }
    } catch (err) {
      console.warn('Site data hydration warning:', err);
    }
  }

  const CHURCH_TIMEZONE = 'America/New_York';

  function parseNaiveInEastern(naiveStr, endOfDayFallback) {
    const match = naiveStr.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (!match) return null;

    const [, y, m, d, hh = endOfDayFallback ? '23' : '00', mm = endOfDayFallback ? '59' : '00', ss = endOfDayFallback ? '59' : '00'] = match;
    const approxUtc = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));

    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: CHURCH_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
      const parts = Object.fromEntries(
        formatter.formatToParts(new Date(approxUtc)).map((p) => [p.type, p.value])
      );
      const zonedAsUtc = Date.UTC(
        Number(parts.year),
        Number(parts.month) - 1,
        Number(parts.day),
        Number(parts.hour),
        Number(parts.minute),
        Number(parts.second)
      );
      return new Date(approxUtc - (zonedAsUtc - approxUtc));
    } catch {
      const dt = new Date(`${y}-${m}-${d}T${hh}:${mm}:${ss}`);
      return Number.isNaN(dt.getTime()) ? null : dt;
    }
  }

  function parseTimestamp(value, endOfDayFallback) {
    if (!value || typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
      const dt = new Date(trimmed);
      return Number.isNaN(dt.getTime()) ? null : dt;
    }
    return parseNaiveInEastern(trimmed, endOfDayFallback);
  }

  function isServiceCanceled(item) {
    return Boolean(item && item.type === 'service-time' && (item.schedule?.canceled || item.canceled));
  }

  function getAnnouncementTitle(item) {
    if (!item) return 'Announcement';
    if (item.type === 'service-time') {
      return isServiceCanceled(item) ? 'Service Canceled' : 'Service Time Change';
    }
    return (item.title && item.title.trim()) || 'Announcement';
  }

  function formatTimeMeridiem(dt) {
    return dt
      .toLocaleTimeString('en-US', {
        timeZone: CHURCH_TIMEZONE,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      })
      .replace(/[\s\u00a0\u202f]*AM$/i, ' AM')
      .replace(/[\s\u00a0\u202f]*PM$/i, ' PM');
  }

  function formatShortMonthDay(dt, timeZone) {
    const month = dt.toLocaleDateString('en-US', { timeZone, month: 'short' });
    const day = dt.toLocaleDateString('en-US', { timeZone, day: 'numeric' });
    const monthWithDot = month === 'May' ? month : `${month}.`;
    return `${monthWithDot} ${day}`;
  }

  function getScheduleDatePart(schedule) {
    if (!schedule || typeof schedule !== 'object' || schedule.mode === 'none') return '';
    if (schedule.mode === 'date_only' && typeof schedule.date === 'string') {
      const m = schedule.date.trim().match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : '';
    }
    const raw = schedule.dateTime || schedule.date || '';
    const m = String(raw).trim().match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  function getAnnouncementExpiration(item) {
    if (!item || typeof item !== 'object') return null;

    // Service Time Change items ALWAYS expire at the end of the service day (Eastern Time)
    if (item.type === 'service-time') {
      const serviceDate = getScheduleDatePart(item.schedule);
      if (serviceDate) {
        return parseNaiveInEastern(serviceDate, true);
      }
    }

    const rawExpiration = item.schedule?.expiresAt || item.expiresAt;
    if (rawExpiration) {
      const explicit = parseTimestamp(rawExpiration, true);
      if (explicit) return explicit;
    }

    const fallbackDate = getScheduleDatePart(item.schedule);
    return fallbackDate ? parseNaiveInEastern(fallbackDate, true) : null;
  }

  function getScheduleSortTimestamp(item) {
    const sched = item?.schedule;
    if (!sched || typeof sched !== 'object' || sched.mode === 'none') return Number.POSITIVE_INFINITY;

    if (sched.mode === 'date_and_time' || (sched.dateTime && sched.mode !== 'date_only')) {
      const dt = parseTimestamp(sched.dateTime, false);
      return dt ? dt.getTime() : Number.POSITIVE_INFINITY;
    }

    if (sched.date) {
      const dateStr = getScheduleDatePart(sched);
      const dt = dateStr ? parseNaiveInEastern(dateStr, false) : null;
      return dt ? dt.getTime() : Number.POSITIVE_INFINITY;
    }

    return Number.POSITIVE_INFINITY;
  }

  function compareAnnouncements(a, b) {
    // Urgent items and Service Cancellations always appear first; all other items have equal weight
    const tierA = a.type === 'urgent' || isServiceCanceled(a) ? 0 : 1;
    const tierB = b.type === 'urgent' || isServiceCanceled(b) ? 0 : 1;
    if (tierA !== tierB) return tierA - tierB;

    // Tiebreaker: earlier scheduled date/time comes first (left-to-right in banner, top-to-bottom in notifications)
    const tsA = getScheduleSortTimestamp(a);
    const tsB = getScheduleSortTimestamp(b);
    if (tsA !== tsB) return tsA - tsB;

    return 0;
  }

  function formatScheduleDisplay(item) {
    const sched = item?.schedule;
    if (!sched || typeof sched !== 'object' || sched.mode === 'none') {
      return item?.effectiveDate || '';
    }

    const canceled = isServiceCanceled(item);
    const hasTime = !canceled && (sched.mode === 'date_and_time' || (Boolean(sched.dateTime) && sched.mode !== 'date_only'));

    if (hasTime && sched.dateTime) {
      const dt = parseTimestamp(sched.dateTime, false);
      if (!dt) return item?.effectiveDate || '';
      const dateText = dt.toLocaleDateString('en-US', {
        timeZone: CHURCH_TIMEZONE,
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      });
      return `${dateText} at ${formatTimeMeridiem(dt)}`;
    }

    const dateStr = getScheduleDatePart(sched);
    if (!dateStr) return item?.effectiveDate || '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const noonLocal = new Date(y, m - 1, d, 12, 0, 0);
    if (Number.isNaN(noonLocal.getTime())) return item?.effectiveDate || '';

    return noonLocal.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }

  function isAnnouncementVisibleNow(item, now) {
    if (!item || item.active === false) return false;

    const startsAt = parseTimestamp(item.schedule?.startsAt || item.startsAt, false);
    if (startsAt && now < startsAt) return false;

    const expiresAt = getAnnouncementExpiration(item);
    if (expiresAt && now >= expiresAt) return false;

    return true;
  }

  function getAnnouncementKey(item) {
    const exp = item.schedule?.expiresAt || item.expiresAt || getScheduleDatePart(item.schedule) || '';
    return item.id || `${getAnnouncementTitle(item)}::${exp}`;
  }

  const DISMISSED_STORAGE_KEY = 'nlpc_dismissed_announcements';

  function getDismissedKeys() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(DISMISSED_STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveDismissedKeys(keys) {
    try {
      sessionStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(Array.from(new Set(keys))));
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
  }

  function renderAnnouncementCardHtml(item, { dismissible = true } = {}) {
    const key = getAnnouncementKey(item);
    const typeClass = isServiceCanceled(item)
      ? 'type-service-canceled'
      : `type-${escapeHtml(item.type || 'notice')}`;
    const displayTitle = getAnnouncementTitle(item);
    const displayDate = formatScheduleDisplay(item);
    const dismissBtn = dismissible
      ? `
        <button
          type="button"
          class="announcement-dismiss"
          aria-label="Dismiss ${escapeHtml(displayTitle)} for this visit"
          title="Hide for this visit"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      `
      : '';

    return `
      <div class="announcement-item ${typeClass}" data-announcement-id="${escapeHtml(key)}">
        <div class="announcement-body">
          <div class="announcement-meta">
            <span class="announcement-badge">${escapeHtml(displayTitle)}</span>
            ${displayDate ? `<span class="announcement-date">${escapeHtml(displayDate)}</span>` : ''}
          </div>
          <p class="announcement-text">${escapeHtml(item.message)}</p>
        </div>
        ${dismissBtn}
      </div>
    `;
  }

  function mountHeaderNoticesControl(activeItems, onStateChange) {
    const headerInner = document.querySelector('.site-header .header-inner');
    const menuToggle = document.getElementById('menu-toggle');
    if (!headerInner || !activeItems.length) return null;

    let control = document.getElementById('notices-control');
    if (!control) {
      control = document.createElement('div');
      control.id = 'notices-control';
      control.className = 'notices-control';
      control.innerHTML = `
        <button
          type="button"
          id="notices-bell-btn"
          class="notices-bell-btn"
          aria-expanded="false"
          aria-controls="notices-popover"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
          </svg>
          <span id="notices-count-badge" class="notices-count-badge"></span>
        </button>
        <div id="notices-popover" class="notices-popover" role="dialog" aria-label="Upcoming announcements and events" hidden>
          <div class="notices-popover-header">
            <p class="notices-popover-title">Announcements &amp; Events</p>
            <button type="button" id="notices-close-btn" class="icon-tool-btn" aria-label="Close announcements panel" style="height: 34px;">
              Close ✕
            </button>
          </div>
          <div id="notices-popover-body" class="notices-popover-body"></div>
          <div id="notices-popover-footer" class="notices-popover-footer"></div>
        </div>
      `;
      if (menuToggle && menuToggle.parentNode === headerInner) {
        headerInner.insertBefore(control, menuToggle);
      } else {
        headerInner.appendChild(control);
      }
    }

    const bellBtn = document.getElementById('notices-bell-btn');
    const countBadge = document.getElementById('notices-count-badge');
    const popover = document.getElementById('notices-popover');
    const closeBtn = document.getElementById('notices-close-btn');
    const bodyEl = document.getElementById('notices-popover-body');
    const footerEl = document.getElementById('notices-popover-footer');

    const closePopover = (restoreFocus = false) => {
      if (popover.hidden) return;
      popover.hidden = true;
      bellBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) bellBtn.focus();
    };

    const syncPopover = () => {
      const dismissed = getDismissedKeys();
      const hiddenCount = activeItems.filter((a) => dismissed.includes(getAnnouncementKey(a))).length;

      countBadge.textContent = String(activeItems.length);
      bellBtn.classList.toggle('has-hidden', hiddenCount > 0);
      bellBtn.setAttribute(
        'aria-label',
        hiddenCount > 0
          ? `View ${activeItems.length} announcements and events (${hiddenCount} hidden from banner)`
          : `View ${activeItems.length} announcements and events`
      );
      bellBtn.title = `Announcements & Events (${activeItems.length})`;

      bodyEl.innerHTML = activeItems
        .map((item) => renderAnnouncementCardHtml(item, { dismissible: false }))
        .join('');

      if (hiddenCount > 0) {
        const allHidden = hiddenCount === activeItems.length;
        const statusLabel = allHidden
          ? 'Banner hidden for this visit'
          : `${hiddenCount} of ${activeItems.length} hidden from banner`;
        const restoreLabel = allHidden ? 'Show banner again' : 'Show all in banner';
        footerEl.innerHTML = `
          <span>${statusLabel}</span>
          <button type="button" id="notices-restore-btn" class="notices-text-btn">${restoreLabel}</button>
        `;
        document.getElementById('notices-restore-btn')?.addEventListener('click', () => {
          saveDismissedKeys([]);
          onStateChange();
          closePopover(false);
        });
      } else {
        footerEl.innerHTML = `
          <span>Showing in top banner</span>
          <button type="button" id="notices-hide-all-popover-btn" class="notices-text-btn">Hide banner for this visit</button>
        `;
        document.getElementById('notices-hide-all-popover-btn')?.addEventListener('click', () => {
          saveDismissedKeys(activeItems.map(getAnnouncementKey));
          onStateChange();
          closePopover(false);
        });
      }
    };

    bellBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = popover.hidden;
      if (willOpen) {
        syncPopover();
        popover.hidden = false;
        bellBtn.setAttribute('aria-expanded', 'true');
        closeBtn.focus();
      } else {
        closePopover(false);
      }
    });

    popover.addEventListener('click', (e) => e.stopPropagation());
    closeBtn.addEventListener('click', () => closePopover(true));

    document.addEventListener('click', (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (!popover.hidden && !path.includes(popover) && !bellBtn.contains(e.target)) {
        closePopover(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !popover.hidden) {
        closePopover(true);
      }
    });

    syncPopover();
    return { syncPopover };
  }

  function selectClosestServiceTimeChange(activeItems, now = new Date()) {
    const candidates = (activeItems || []).filter((item) => item && item.type === 'service-time');
    if (!candidates.length) return null;

    const nowMs = now.getTime();
    const scored = candidates.map((item) => {
      const ts = getScheduleSortTimestamp(item);
      const datePart = getScheduleDatePart(item.schedule);
      const endOfServiceDay = datePart ? parseNaiveInEastern(datePart, true) : null;
      const isUpcomingOrToday = endOfServiceDay ? endOfServiceDay.getTime() >= nowMs : ts >= nowMs;
      return { item, ts, isUpcomingOrToday };
    });

    const upcoming = scored.filter((s) => s.isUpcomingOrToday);
    if (upcoming.length) {
      upcoming.sort((a, b) => a.ts - b.ts);
      return upcoming[0].item;
    }

    scored.sort((a, b) => Math.abs(a.ts - nowMs) - Math.abs(b.ts - nowMs));
    return scored[0].item;
  }

  function formatServiceTimeShortLabel(item) {
    if (!item) return '';
    const sched = item.schedule;
    const canceled = isServiceCanceled(item);
    if (sched && typeof sched === 'object' && sched.mode !== 'none') {
      if (canceled) {
        const datePart = getScheduleDatePart(sched);
        if (datePart) {
          const dt = new Date(`${datePart}T12:00:00Z`);
          if (!Number.isNaN(dt.getTime())) {
            return formatShortMonthDay(dt, 'UTC');
          }
        }
        return '';
      }
      const hasTime = sched.mode === 'date_and_time' || (Boolean(sched.dateTime) && sched.mode !== 'date_only');
      if (hasTime && sched.dateTime) {
        const dt = parseTimestamp(sched.dateTime, false);
        if (dt) {
          return `${formatTimeMeridiem(dt)} on ${formatShortMonthDay(dt, CHURCH_TIMEZONE)}`;
        }
      }
      const datePart = getScheduleDatePart(sched);
      if (datePart) {
        const dt = new Date(`${datePart}T12:00:00Z`);
        if (!Number.isNaN(dt.getTime())) {
          return formatShortMonthDay(dt, 'UTC');
        }
      }
    }
    return formatScheduleDisplay(item) || getAnnouncementTitle(item);
  }

  function isServiceTimeInNextServiceWindow(item, now = new Date()) {
    const datePart = getScheduleDatePart(item?.schedule);
    if (!datePart) return false;

    const utcNoon = new Date(`${datePart}T12:00:00Z`);
    if (Number.isNaN(utcNoon.getTime())) return false;

    // Monday of that service's week (for Sunday, 6 days earlier; Mon–Sat, Monday of the same week)
    const daysSinceMonday = (utcNoon.getUTCDay() + 6) % 7;
    const mondayUtc = new Date(utcNoon.getTime() - daysSinceMonday * 86400000);
    const mondayDateStr = mondayUtc.toISOString().slice(0, 10);

    const windowStart = parseNaiveInEastern(mondayDateStr, false);
    const windowEnd = parseNaiveInEastern(datePart, true);
    if (!windowStart || !windowEnd) return false;

    const nowMs = now.getTime();
    return nowMs >= windowStart.getTime() && nowMs <= windowEnd.getTime();
  }

  function applyServiceTimeOverride(closestChange, now = new Date()) {
    if (!closestChange) return;
    const canceled = isServiceCanceled(closestChange);
    const shortLabel = formatServiceTimeShortLabel(closestChange);
    if (!shortLabel && !canceled) return;

    const cardText = canceled
      ? (shortLabel ? `Canceled on ${shortLabel}` : 'Service Canceled')
      : `Schedule Update: ${shortLabel}`;
    const pillTag = canceled ? 'Canceled' : 'Updated';
    const pillText = canceled ? (shortLabel || 'Service') : shortLabel;
    const fullDescription = canceled
      ? (shortLabel ? `Service Canceled on ${shortLabel}` : 'Service Canceled')
      : `Service Time Change: ${shortLabel}`;

    // 1. Update Sunday Service card badge (index.html) for the closest active service-time change/cancellation
    document.querySelectorAll('[data-service-override]').forEach((slot) => {
      slot.textContent = cardText;
      slot.classList.toggle('is-service-canceled', canceled);
      slot.hidden = false;
    });

    // 2. Update header & mobile menu service time pills ONLY when this change/cancellation is for the next service
    //    (from Monday 12:00 AM Eastern Time before the service date through the end of that date)
    if (!isServiceTimeInNextServiceWindow(closestChange, now)) return;

    document.querySelectorAll('.nav-cta').forEach((cta) => {
      const defaultSpan = cta.querySelector('[data-site="church.service.shortLabel"]');
      if (defaultSpan) defaultSpan.hidden = true;

      let overrideSpan = cta.querySelector('.nav-cta-override');
      if (!overrideSpan) {
        overrideSpan = document.createElement('span');
        overrideSpan.className = 'nav-cta-override';
        cta.appendChild(overrideSpan);
      }
      overrideSpan.innerHTML = `<span class="nav-cta-tag">${pillTag}</span><span>${escapeHtml(pillText)}</span>`;
      cta.classList.add('has-service-override');
      cta.classList.toggle('is-service-canceled', canceled);
      cta.setAttribute('title', fullDescription);
      cta.setAttribute('aria-label', fullDescription);
    });

    document.querySelectorAll('.mobile-service-pill').forEach((pill) => {
      let badge = pill.querySelector('.mobile-service-override');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'service-override-badge mobile-service-override';
        pill.appendChild(badge);
      }
      badge.textContent = cardText;
      badge.classList.toggle('is-service-canceled', canceled);
      pill.classList.add('has-service-override');
    });
  }

  async function loadAnnouncements() {
    const region = document.getElementById('announcements-region');
    const listEl = document.getElementById('announcements-list');
    if (!region || !listEl) return [];

    try {
      const res = await fetch('./data/announcements.json', { cache: 'no-cache' });
      if (!res.ok) return [];
      const data = await res.json();
      const now = new Date();
      const activeItems = (data.announcements || [])
        .filter((item) => isAnnouncementVisibleNow(item, now))
        .sort(compareAnnouncements);

      // Update Sunday Service card (closest change) and header/menu pills (starting Monday before that service)
      const closestServiceChange = selectClosestServiceTimeChange(activeItems, now);
      if (closestServiceChange) {
        applyServiceTimeOverride(closestServiceChange, now);
      }

      if (!activeItems.length) {
        region.hidden = true;
        return [];
      }

      let headerControl = null;

      const renderBanner = () => {
        const dismissed = getDismissedKeys();
        const visibleItems = activeItems.filter((a) => !dismissed.includes(getAnnouncementKey(a)));

        // Remove any previous toolbar before re-rendering
        region.querySelector('.announcement-toolbar')?.remove();

        if (visibleItems.length === 0) {
          listEl.innerHTML = '';
          region.hidden = true;
          headerControl?.syncPopover();
          return;
        }

        const toolbar = document.createElement('div');
        toolbar.className = 'container announcement-toolbar';
        toolbar.style.paddingTop = '10px';
        toolbar.innerHTML = `
          <span class="announcement-toolbar-label">Announcements &amp; Upcoming Events</span>
          <button type="button" id="hide-all-announcements-btn" class="announcement-hide-all">
            Hide for this visit
          </button>
        `;
        region.insertBefore(toolbar, listEl);
        listEl.classList.add('has-toolbar');

        listEl.innerHTML = visibleItems
          .map((item) => renderAnnouncementCardHtml(item, { dismissible: true }))
          .join('');

        region.hidden = false;

        document.getElementById('hide-all-announcements-btn')?.addEventListener('click', () => {
          const allKeys = [...getDismissedKeys(), ...activeItems.map(getAnnouncementKey)];
          saveDismissedKeys(allKeys);
          renderBanner();
        });

        listEl.querySelectorAll('.announcement-dismiss').forEach((btn) => {
          btn.addEventListener('click', () => {
            const card = btn.closest('.announcement-item');
            const id = card?.getAttribute('data-announcement-id');
            if (id) {
              saveDismissedKeys([...getDismissedKeys(), id]);
            }
            renderBanner();
          });
        });

        headerControl?.syncPopover();
      };

      headerControl = mountHeaderNoticesControl(activeItems, renderBanner);
      renderBanner();

      return activeItems;
    } catch (err) {
      console.warn('Announcements load skipped:', err);
      return [];
    }
  }

  function setFooterYear() {
    const el = document.getElementById('footer-year');
    if (el) el.textContent = String(new Date().getFullYear());
  }

  function boot() {
    initMobileNav();
    hydrateSiteData();
    loadAnnouncements();
    setFooterYear();
  }

  document.addEventListener('DOMContentLoaded', boot);

  return {
    getConfig,
    escapeHtml,
    formatDateLong,
  };
})();
