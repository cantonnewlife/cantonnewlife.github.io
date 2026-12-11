/**
 * Custom Sveltia CMS field type: `schedule_picker` ("Date/Time")
 *
 * Unified widget containing (in order):
 *   0. Optional "This service is canceled" toggle (when `allow_cancellation: true` on service-time):
 *        - When checked, hides & clears the Time input (date-only) and saves `canceled: true`.
 *   1. Date/Time (Date + optional Time + live website preview)
 *        - Date only:     "Friday, December 10"
 *        - Date and time: "Friday, December 10 at 6:00 PM"
 *        - Canceled:      "Service Canceled — Friday, December 10"
 *   2. Start Showing At (optional datetime-local with Clear button)
 *   3. Expires At (editable datetime-local with Clear button on urgent/event/notice,
 *      auto-filled/updated to 11:59 PM when Date/Time changes; automatic end-of-day
 *      note with no input on service-time).
 */

(function () {
  const CMS = window.CMS;
  const h = window.h || window.createElement;
  const createClass = window.createClass;

  if (!CMS || !h || !createClass) {
    console.error('Sveltia CMS globals not found; cannot register schedule_picker.');
    return;
  }

  function toPlainObject(val) {
    if (!val) return {};
    if (typeof val.toJS === 'function') return val.toJS();
    if (typeof val === 'object') return { ...val };
    return {};
  }

  function normalizeDateTimeLocal(raw) {
    if (!raw || typeof raw !== 'string') return '';
    const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    if (m) return `${m[1]}T${m[2]}`;
    const d = raw.trim().match(/^(\d{4}-\d{2}-\d{2})$/);
    if (d) return `${d[1]}T23:59`;
    return '';
  }

  function extractParts(rawVal) {
    const obj = toPlainObject(rawVal);
    let date = '';
    let time = '';
    const canceled = Boolean(obj.canceled);
    const startsAt = normalizeDateTimeLocal(obj.startsAt || '');
    const expiresAt = normalizeDateTimeLocal(obj.expiresAt || '');

    if (!canceled && (obj.mode === 'date_and_time' || (obj.dateTime && obj.mode !== 'date_only' && obj.mode !== 'none'))) {
      const dt = String(obj.dateTime || '').trim();
      const m = dt.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
      if (m) {
        date = m[1] || '';
        time = m[2] || '';
      }
    } else if ((obj.date || obj.dateTime) && obj.mode !== 'none') {
      const d = String(obj.date || obj.dateTime || '').trim();
      const m = d.match(/^(\d{4}-\d{2}-\d{2})/);
      if (m) date = m[1];
    }

    return { date, time, canceled, startsAt, expiresAt };
  }

  function formatTimeMeridiem(dt) {
    return dt
      .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
      .replace(/[\s\u00a0\u202f]*AM$/i, ' AM')
      .replace(/[\s\u00a0\u202f]*PM$/i, ' PM');
  }

  function formatShortMonthDay(dt) {
    const month = dt.toLocaleDateString('en-US', { month: 'short' });
    const day = dt.toLocaleDateString('en-US', { day: 'numeric' });
    const monthWithDot = month === 'May' ? month : `${month}.`;
    return `${monthWithDot} ${day}`;
  }

  function formatPreview(dateStr, timeStr, canceled) {
    if (!dateStr) return '';
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const [y, m, d] = parts;

    if (!canceled && timeStr) {
      const tParts = timeStr.split(':').map(Number);
      const hh = Number.isNaN(tParts[0]) ? 12 : tParts[0];
      const mm = Number.isNaN(tParts[1]) ? 0 : tParts[1];
      const dt = new Date(y, m - 1, d, hh, mm, 0);
      if (Number.isNaN(dt.getTime())) return '';
      const dateText = dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      return `${dateText} at ${formatTimeMeridiem(dt)}`;
    }

    const dt = new Date(y, m - 1, d, 12, 0, 0);
    if (Number.isNaN(dt.getTime())) return '';
    const dateText = dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    return canceled ? `Service Canceled — ${dateText}` : dateText;
  }

  function formatServiceCardPreview(dateStr, timeStr, canceled) {
    if (!dateStr) return '';
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const [y, m, d] = parts;

    if (canceled) {
      const dt = new Date(y, m - 1, d, 12, 0, 0);
      if (Number.isNaN(dt.getTime())) return '';
      return `Canceled on ${formatShortMonthDay(dt)}`;
    }

    if (timeStr) {
      const tParts = timeStr.split(':').map(Number);
      const hh = Number.isNaN(tParts[0]) ? 12 : tParts[0];
      const mm = Number.isNaN(tParts[1]) ? 0 : tParts[1];
      const dt = new Date(y, m - 1, d, hh, mm, 0);
      if (Number.isNaN(dt.getTime())) return '';
      return `${formatTimeMeridiem(dt)} on ${formatShortMonthDay(dt)}`;
    }

    const dt = new Date(y, m - 1, d, 12, 0, 0);
    if (Number.isNaN(dt.getTime())) return '';
    return formatShortMonthDay(dt);
  }

  function buildPayload(date, time, canceled, startsAt, expiresAt, includeExpiration, allowCancellation) {
    const isCanceled = Boolean(allowCancellation && canceled);
    const cleanStarts = normalizeDateTimeLocal(startsAt);
    const cleanExp = includeExpiration ? normalizeDateTimeLocal(expiresAt) : '';

    if (!date) {
      if (cleanStarts || cleanExp || isCanceled) {
        const payload = { mode: 'none' };
        if (isCanceled) payload.canceled = true;
        if (cleanStarts) payload.startsAt = cleanStarts;
        if (cleanExp) payload.expiresAt = cleanExp;
        return payload;
      }
      return null;
    }

    const payload = !isCanceled && time
      ? { mode: 'date_and_time', dateTime: `${date}T${time}` }
      : { mode: 'date_only', date };

    if (isCanceled) payload.canceled = true;
    if (cleanStarts) payload.startsAt = cleanStarts;
    if (cleanExp) payload.expiresAt = cleanExp;

    return payload;
  }

  const styles = {
    box: {
      display: 'flex',
      flexDirection: 'column',
      gap: '12px',
      padding: '14px',
      borderRadius: '8px',
      border: '1px solid var(--sui-control-border-color, #cfd4d8)',
      background: 'var(--sui-secondary-background-color, rgba(127,127,127,0.06))',
    },
    cancelRow: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '8px 10px',
      borderRadius: '6px',
      border: '1px solid var(--sui-control-border-color, #cfd4d8)',
      cursor: 'pointer',
      fontSize: '13px',
      fontWeight: '600',
    },
    cancelRowActive: {
      border: '1px solid #f3c4be',
      background: 'rgba(180, 35, 24, 0.08)',
      color: '#912018',
    },
    row: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
      gap: '12px',
      alignItems: 'end',
    },
    col: {
      display: 'flex',
      flexDirection: 'column',
      gap: '5px',
    },
    label: {
      fontSize: '12px',
      fontWeight: '600',
      opacity: '0.88',
    },
    hint: {
      fontSize: '12px',
      opacity: '0.72',
      lineHeight: '1.4',
    },
    inputRow: {
      display: 'flex',
      gap: '6px',
      alignItems: 'center',
    },
    input: {
      flex: '1',
      minWidth: '0',
      height: '36px',
      padding: '0 10px',
      borderRadius: '6px',
      border: '1px solid var(--sui-control-border-color, #bfc6cc)',
      background: 'var(--sui-textbox-background-color, #ffffff)',
      color: 'var(--sui-primary-foreground-color, #1a2320)',
      fontSize: '14px',
    },
    clearBtn: {
      height: '36px',
      padding: '0 10px',
      borderRadius: '6px',
      border: '1px solid var(--sui-control-border-color, #bfc6cc)',
      background: 'transparent',
      color: 'inherit',
      fontSize: '12px',
      fontWeight: '600',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
    },
    preview: {
      fontSize: '13px',
      padding: '8px 10px',
      borderRadius: '6px',
      background: 'rgba(26, 49, 42, 0.08)',
      border: '1px solid rgba(26, 49, 42, 0.16)',
      display: 'flex',
      flexDirection: 'column',
      gap: '3px',
    },
    previewCanceled: {
      background: 'rgba(180, 35, 24, 0.08)',
      border: '1px solid #f3c4be',
      color: '#912018',
    },
    divider: {
      borderTop: '1px solid var(--sui-control-border-color, rgba(127,127,127,0.22))',
      paddingTop: '12px',
    },
  };

  function getConfigFlags(fieldObj) {
    const includeExpiration = Boolean(fieldObj?.get?.('include_expiration'));
    const allowCancellation = Boolean(fieldObj?.get?.('allow_cancellation'));
    const rawRequired = fieldObj?.get?.('required');
    const required = rawRequired === undefined ? true : Boolean(rawRequired);
    return { includeExpiration, allowCancellation, required };
  }

  const ScheduleControl = createClass({
    isValid(val, field) {
      const { includeExpiration, required } = getConfigFlags(field || this.props.field);
      const { date, expiresAt } = extractParts(val !== undefined ? val : this.props.value);

      if (includeExpiration) {
        if (required && !expiresAt) {
          return { error: { message: 'Please set an expiration date and time.' } };
        }
        return true;
      }

      if (required && !date) {
        return { error: { message: 'Please select a service date.' } };
      }
      return true;
    },

    emit(nextDate, nextTime, nextCanceled, nextStartsAt, nextExpiresAt) {
      const { includeExpiration, allowCancellation } = getConfigFlags(this.props.field);
      this.props.onChange(
        buildPayload(nextDate, nextTime, nextCanceled, nextStartsAt, nextExpiresAt, includeExpiration, allowCancellation)
      );
    },

    handleCanceledToggle(e) {
      const nextCanceled = Boolean(e.target.checked);
      const { date, time, startsAt, expiresAt } = extractParts(this.props.value);
      // Clearing time when switching to canceled mode
      this.emit(date, nextCanceled ? '' : time, nextCanceled, startsAt, expiresAt);
    },

    handleDateChange(e) {
      const nextDate = e.target.value || '';
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { time, canceled, startsAt, expiresAt } = extractParts(this.props.value);
      const nextTime = nextDate && !canceled ? time : '';
      const nextExpiresAt = includeExpiration
        ? (nextDate ? `${nextDate}T23:59` : expiresAt)
        : '';
      this.emit(nextDate, nextTime, canceled, startsAt, nextExpiresAt);
    },

    handleTimeChange(e) {
      const nextTime = e.target.value || '';
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { date, canceled, startsAt, expiresAt } = extractParts(this.props.value);
      const nextExpiresAt = includeExpiration
        ? (date ? `${date}T23:59` : expiresAt)
        : '';
      this.emit(date, nextTime, canceled, startsAt, nextExpiresAt);
    },

    handleClearTime() {
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { date, canceled, startsAt, expiresAt } = extractParts(this.props.value);
      const nextExpiresAt = includeExpiration
        ? (date ? `${date}T23:59` : expiresAt)
        : '';
      this.emit(date, '', canceled, startsAt, nextExpiresAt);
    },

    handleClearDate() {
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { canceled, startsAt, expiresAt } = extractParts(this.props.value);
      this.emit('', '', canceled, startsAt, includeExpiration ? expiresAt : '');
    },

    handleStartsAtChange(e) {
      const nextStartsAt = e.target.value || '';
      const { date, time, canceled, expiresAt } = extractParts(this.props.value);
      this.emit(date, time, canceled, nextStartsAt, expiresAt);
    },

    handleClearStartsAt() {
      const { date, time, canceled, expiresAt } = extractParts(this.props.value);
      this.emit(date, time, canceled, '', expiresAt);
    },

    handleExpiresAtChange(e) {
      const nextExpiresAt = e.target.value || '';
      const { date, time, canceled, startsAt } = extractParts(this.props.value);
      this.emit(date, time, canceled, startsAt, nextExpiresAt);
    },

    handleClearExpiresAt() {
      const { date, time, canceled, startsAt } = extractParts(this.props.value);
      this.emit(date, time, canceled, startsAt, '');
    },

    render() {
      const { includeExpiration, allowCancellation, required } = getConfigFlags(this.props.field);
      const { date, time, canceled, startsAt, expiresAt } = extractParts(this.props.value);
      const isCanceled = Boolean(allowCancellation && canceled);
      const hasDate = Boolean(date);
      const hasTime = Boolean(!isCanceled && date && time);
      const dateRequired = !includeExpiration && required;
      const previewText = hasDate ? formatPreview(date, hasTime ? time : '', isCanceled) : '';
      const cardPreviewText = allowCancellation && hasDate ? formatServiceCardPreview(date, hasTime ? time : '', isCanceled) : '';

      return h(
        'div',
        { style: styles.box },
        // Optional Cancellation toggle (service-time only)
        allowCancellation
          ? h(
              'label',
              {
                htmlFor: `${this.props.forID}-canceled`,
                style: isCanceled ? { ...styles.cancelRow, ...styles.cancelRowActive } : styles.cancelRow,
              },
              h('input', {
                id: `${this.props.forID}-canceled`,
                type: 'checkbox',
                checked: isCanceled,
                onChange: this.handleCanceledToggle,
                style: { width: '16px', height: '16px', margin: 0, cursor: 'pointer' },
              }),
              h(
                'span',
                null,
                'This service is canceled (shows urgent "Service Canceled" alert instead of a new time)'
              )
            )
          : null,

        // 1. Date / Time
        h(
          'div',
          { style: styles.row },
          h(
            'div',
            { style: styles.col },
            h(
              'label',
              { htmlFor: `${this.props.forID}-date`, style: styles.label },
              dateRequired ? (isCanceled ? 'Canceled Service Date *' : 'Date *') : 'Date (Optional)'
            ),
            h(
              'div',
              { style: styles.inputRow },
              h('input', {
                id: `${this.props.forID}-date`,
                type: 'date',
                value: date,
                onChange: this.handleDateChange,
                style: styles.input,
              }),
              !dateRequired && hasDate
                ? h(
                    'button',
                    {
                      type: 'button',
                      onClick: this.handleClearDate,
                      style: styles.clearBtn,
                      title: 'Clear date and time',
                    },
                    'Clear'
                  )
                : null
            )
          ),

          !isCanceled
            ? h(
                'div',
                { style: styles.col },
                h('label', { htmlFor: `${this.props.forID}-time`, style: styles.label }, 'Time (Optional — Eastern Time)'),
                h(
                  'div',
                  { style: styles.inputRow },
                  h('input', {
                    id: `${this.props.forID}-time`,
                    type: 'time',
                    value: hasDate ? time : '',
                    disabled: !hasDate,
                    onChange: this.handleTimeChange,
                    style: { ...styles.input, opacity: hasDate ? 1 : 0.55 },
                  }),
                  hasTime
                    ? h(
                        'button',
                        {
                          type: 'button',
                          onClick: this.handleClearTime,
                          style: styles.clearBtn,
                          title: 'Remove time',
                        },
                        'Clear time'
                      )
                    : null
                )
              )
            : null
        ),

        // Live formatted preview
        previewText
          ? h(
              'div',
              { style: isCanceled ? { ...styles.preview, ...styles.previewCanceled } : styles.preview },
              h('div', null, h('strong', null, 'Shown on website: '), h('span', null, previewText)),
              cardPreviewText
                ? h(
                    'div',
                    { style: { fontSize: '12px', opacity: '0.88' } },
                    h('strong', null, 'Service card & header pill: '),
                    h('span', null, cardPreviewText)
                  )
                : null
            )
          : null,

        // 2. Start Showing At (optional, clearable)
        h(
          'div',
          { style: { ...styles.col, ...styles.divider } },
          h(
            'label',
            { htmlFor: `${this.props.forID}-starts`, style: styles.label },
            'Start Showing At (Optional — Eastern Time)'
          ),
          h(
            'div',
            { style: styles.inputRow },
            h('input', {
              id: `${this.props.forID}-starts`,
              type: 'datetime-local',
              value: startsAt,
              onChange: this.handleStartsAtChange,
              style: styles.input,
            }),
            startsAt
              ? h(
                  'button',
                  {
                    type: 'button',
                    onClick: this.handleClearStartsAt,
                    style: styles.clearBtn,
                    title: 'Clear start date and time',
                  },
                  'Clear'
                )
              : null
          ),
          h(
            'div',
            { style: styles.hint },
            'Leave blank to start showing immediately on the website. Set a date and time to keep this hidden until then.'
          )
        ),

        // 3. Expires At (editable + clearable for urgent/event/notice; automatic note for service-time)
        includeExpiration
          ? h(
              'div',
              { style: { ...styles.col, ...styles.divider } },
              h(
                'label',
                { htmlFor: `${this.props.forID}-expires`, style: styles.label },
                'Expires At * (Auto-Delete — Eastern Time)'
              ),
              h(
                'div',
                { style: styles.inputRow },
                h('input', {
                  id: `${this.props.forID}-expires`,
                  type: 'datetime-local',
                  value: expiresAt,
                  onChange: this.handleExpiresAtChange,
                  style: styles.input,
                }),
                expiresAt
                  ? h(
                      'button',
                      {
                        type: 'button',
                        onClick: this.handleClearExpiresAt,
                        style: styles.clearBtn,
                        title: 'Clear expiration date and time',
                      },
                      'Clear'
                    )
                  : null
              ),
              h(
                'div',
                { style: styles.hint },
                'Automatically fills/updates to 11:59 PM on the date above whenever Date or Time is changed. Edit freely if it should expire earlier or later.'
              )
            )
          : h(
              'div',
              { style: { ...styles.hint, ...styles.divider } },
              'Expires automatically and is deleted at the end of this service day (11:59 PM Eastern Time).'
            )
      );
    },
  });

  const SchedulePreview = createClass({
    render() {
      const { date, time, canceled } = extractParts(this.props.value);
      if (!date) return null;
      return h('div', null, formatPreview(date, time, canceled));
    },
  });

  CMS.registerFieldType('schedule_picker', ScheduleControl, SchedulePreview, {
    properties: {
      include_expiration: { type: 'boolean' },
      allow_cancellation: { type: 'boolean' },
    },
  });
  CMS.init();
})();
