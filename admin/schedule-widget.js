/**
 * Custom Sveltia CMS field type: `schedule_picker` ("Date/Time")
 *
 * Unified widget containing (in order):
 *   1. Date/Time (Date + optional Time + live website preview)
 *        - Date only:     "Friday, December 10"
 *        - Date and time: "Friday, December 10 at 6:00 PM"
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
    const startsAt = normalizeDateTimeLocal(obj.startsAt || '');
    const expiresAt = normalizeDateTimeLocal(obj.expiresAt || '');

    if (obj.mode === 'date_and_time' || (obj.dateTime && obj.mode !== 'date_only' && obj.mode !== 'none')) {
      const dt = String(obj.dateTime || '').trim();
      const m = dt.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
      if (m) {
        date = m[1] || '';
        time = m[2] || '';
      }
    } else if (obj.date && obj.mode !== 'none') {
      const d = String(obj.date || '').trim();
      const m = d.match(/^(\d{4}-\d{2}-\d{2})/);
      if (m) date = m[1];
    }

    return { date, time, startsAt, expiresAt };
  }

  function formatTimeMeridiem(dt) {
    return dt
      .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
      .replace(/[\s\u00a0\u202f]*AM$/i, ' AM')
      .replace(/[\s\u00a0\u202f]*PM$/i, ' PM');
  }

  function formatPreview(dateStr, timeStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const [y, m, d] = parts;

    if (timeStr) {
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
    return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  }

  function buildPayload(date, time, startsAt, expiresAt, includeExpiration) {
    const cleanStarts = normalizeDateTimeLocal(startsAt);
    const cleanExp = includeExpiration ? normalizeDateTimeLocal(expiresAt) : '';

    if (!date) {
      if (cleanStarts || cleanExp) {
        const payload = { mode: 'none' };
        if (cleanStarts) payload.startsAt = cleanStarts;
        if (cleanExp) payload.expiresAt = cleanExp;
        return payload;
      }
      return null;
    }

    const payload = time
      ? { mode: 'date_and_time', dateTime: `${date}T${time}` }
      : { mode: 'date_only', date };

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
    },
    divider: {
      borderTop: '1px solid var(--sui-control-border-color, rgba(127,127,127,0.22))',
      paddingTop: '12px',
    },
  };

  function getConfigFlags(fieldObj) {
    const includeExpiration = Boolean(fieldObj?.get?.('include_expiration'));
    const rawRequired = fieldObj?.get?.('required');
    const required = rawRequired === undefined ? true : Boolean(rawRequired);
    return { includeExpiration, required };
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

    emit(nextDate, nextTime, nextStartsAt, nextExpiresAt) {
      const { includeExpiration } = getConfigFlags(this.props.field);
      this.props.onChange(buildPayload(nextDate, nextTime, nextStartsAt, nextExpiresAt, includeExpiration));
    },

    handleDateChange(e) {
      const nextDate = e.target.value || '';
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { time, startsAt, expiresAt } = extractParts(this.props.value);
      const nextTime = nextDate ? time : '';
      const nextExpiresAt = includeExpiration
        ? (nextDate ? `${nextDate}T23:59` : expiresAt)
        : '';
      this.emit(nextDate, nextTime, startsAt, nextExpiresAt);
    },

    handleTimeChange(e) {
      const nextTime = e.target.value || '';
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { date, startsAt, expiresAt } = extractParts(this.props.value);
      const nextExpiresAt = includeExpiration
        ? (date ? `${date}T23:59` : expiresAt)
        : '';
      this.emit(date, nextTime, startsAt, nextExpiresAt);
    },

    handleClearTime() {
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { date, startsAt, expiresAt } = extractParts(this.props.value);
      const nextExpiresAt = includeExpiration
        ? (date ? `${date}T23:59` : expiresAt)
        : '';
      this.emit(date, '', startsAt, nextExpiresAt);
    },

    handleClearDate() {
      const { includeExpiration } = getConfigFlags(this.props.field);
      const { startsAt, expiresAt } = extractParts(this.props.value);
      this.emit('', '', startsAt, includeExpiration ? expiresAt : '');
    },

    handleStartsAtChange(e) {
      const nextStartsAt = e.target.value || '';
      const { date, time, expiresAt } = extractParts(this.props.value);
      this.emit(date, time, nextStartsAt, expiresAt);
    },

    handleClearStartsAt() {
      const { date, time, expiresAt } = extractParts(this.props.value);
      this.emit(date, time, '', expiresAt);
    },

    handleExpiresAtChange(e) {
      const nextExpiresAt = e.target.value || '';
      const { date, time, startsAt } = extractParts(this.props.value);
      this.emit(date, time, startsAt, nextExpiresAt);
    },

    handleClearExpiresAt() {
      const { date, time, startsAt } = extractParts(this.props.value);
      this.emit(date, time, startsAt, '');
    },

    render() {
      const { includeExpiration, required } = getConfigFlags(this.props.field);
      const { date, time, startsAt, expiresAt } = extractParts(this.props.value);
      const hasDate = Boolean(date);
      const hasTime = Boolean(date && time);
      const dateRequired = !includeExpiration && required;
      const previewText = hasDate ? formatPreview(date, hasTime ? time : '') : '';

      return h(
        'div',
        { style: styles.box },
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
              dateRequired ? 'Date *' : 'Date (Optional)'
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

          h(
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
        ),

        // Live formatted preview
        previewText
          ? h(
              'div',
              { style: styles.preview },
              h('strong', null, 'Shown on website: '),
              h('span', null, previewText)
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
      const { date, time } = extractParts(this.props.value);
      if (!date) return null;
      return h('div', null, formatPreview(date, time));
    },
  });

  CMS.registerFieldType('schedule_picker', ScheduleControl, SchedulePreview, {
    properties: {
      include_expiration: { type: 'boolean' },
    },
  });
  CMS.init();
})();
