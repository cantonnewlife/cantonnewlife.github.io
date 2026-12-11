/**
 * Custom Sveltia CMS field type: `schedule_picker`
 *
 * Gives church admins a reactive Date + optional Time picker whose Display Format
 * choices update live whenever Date or Time is changed or cleared:
 *   - No Time set -> ONLY Date-Only formats are offered (rendered with the picked date)
 *   - Time set    -> Date + Time formats are offered (rendered with the picked date & time)
 *
 * Saves clean JSON compatible with js/site.js and scripts/prune-announcements.mjs:
 *   - Date only:     { mode: "date_only", date: "YYYY-MM-DD", displayFormat: "..." }
 *   - Date and time: { mode: "date_and_time", dateTime: "YYYY-MM-DDTHH:mm", displayFormat: "..." }
 *   - Unset:         null
 */

(function () {
  const CMS = window.CMS;
  const h = window.h || window.createElement;
  const createClass = window.createClass;

  if (!CMS || !h || !createClass) {
    console.error('Sveltia CMS globals not found; cannot register schedule_picker.');
    return;
  }

const DATE_ONLY_FORMATS = [
  'weekday_long_year',
  'weekday_long',
  'weekday_short_year',
  'month_long_year',
  'month_short_year',
  'numeric',
];

const DATE_TIME_FORMATS = [
  'weekday_long_year_time',
  'weekday_long_time',
  'weekday_short_dot_time',
  'month_long_year_time',
  'month_short_dot_time',
  'numeric_time',
];

const TO_TIME_FORMAT = {
  weekday_long_year: 'weekday_long_year_time',
  weekday_long: 'weekday_long_time',
  weekday_short_year: 'weekday_short_dot_time',
  month_long_year: 'month_long_year_time',
  month_short_year: 'month_short_dot_time',
  numeric: 'numeric_time',
};

const TO_DATE_FORMAT = {
  weekday_long_year_time: 'weekday_long_year',
  weekday_long_time: 'weekday_long',
  weekday_short_dot_time: 'weekday_short_year',
  month_long_year_time: 'month_long_year',
  month_short_dot_time: 'month_short_year',
  numeric_time: 'numeric',
};

function toPlainObject(val) {
  if (!val) return {};
  if (typeof val.toJS === 'function') return val.toJS();
  if (typeof val === 'object') return { ...val };
  return {};
}

function extractParts(rawVal) {
  const obj = toPlainObject(rawVal);
  let date = '';
  let time = '';
  let displayFormat = typeof obj.displayFormat === 'string' ? obj.displayFormat : '';

  if (obj.mode === 'date_and_time' || (obj.dateTime && obj.mode !== 'date_only')) {
    const dt = String(obj.dateTime || '').trim();
    const m = dt.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
    if (m) {
      date = m[1] || '';
      time = m[2] || '';
    }
  } else if (obj.date) {
    const d = String(obj.date || '').trim();
    const m = d.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) date = m[1];
  }

  return { date, time, displayFormat };
}

function formatPreview(dateStr, timeStr, fmt) {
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

    const timeFormatted = dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const dp = (opts) => dt.toLocaleDateString('en-US', opts);

    switch (fmt) {
      case 'weekday_long_year_time':
        return `${dp({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} at ${timeFormatted}`;
      case 'weekday_long_time':
        return `${dp({ weekday: 'long', month: 'long', day: 'numeric' })} at ${timeFormatted}`;
      case 'weekday_short_dot_time':
        return `${dp({ weekday: 'short', month: 'short', day: 'numeric' })} · ${timeFormatted}`;
      case 'month_long_year_time':
        return `${dp({ month: 'long', day: 'numeric', year: 'numeric' })} at ${timeFormatted}`;
      case 'month_short_dot_time':
        return `${dp({ month: 'short', day: 'numeric', year: 'numeric' })} · ${timeFormatted}`;
      case 'numeric_time':
        return `${dp({ month: 'numeric', day: 'numeric', year: 'numeric' })} · ${timeFormatted}`;
      default:
        return `${dp({ weekday: 'long', month: 'long', day: 'numeric' })} at ${timeFormatted}`;
    }
  }

  const dt = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(dt.getTime())) return '';
  const dp = (opts) => dt.toLocaleDateString('en-US', opts);

  switch (fmt) {
    case 'weekday_long_year':
      return dp({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    case 'weekday_long':
      return dp({ weekday: 'long', month: 'long', day: 'numeric' });
    case 'weekday_short_year':
      return dp({ weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    case 'month_long_year':
      return dp({ month: 'long', day: 'numeric', year: 'numeric' });
    case 'month_short_year':
      return dp({ month: 'short', day: 'numeric', year: 'numeric' });
    case 'numeric':
      return dp({ month: 'numeric', day: 'numeric', year: 'numeric' });
    default:
      return dp({ weekday: 'long', month: 'long', day: 'numeric' });
  }
}

function normalizeFormatForMode(currentFormat, hasTime) {
  if (hasTime) {
    if (DATE_TIME_FORMATS.includes(currentFormat)) return currentFormat;
    return TO_TIME_FORMAT[currentFormat] || 'weekday_long_time';
  }
  if (DATE_ONLY_FORMATS.includes(currentFormat)) return currentFormat;
  return TO_DATE_FORMAT[currentFormat] || 'weekday_long';
}

function buildPayload(date, time, displayFormat) {
  if (!date) return null;
  const hasTime = Boolean(time);
  const safeFormat = normalizeFormatForMode(displayFormat, hasTime);

  if (hasTime) {
    return {
      mode: 'date_and_time',
      dateTime: `${date}T${time}`,
      displayFormat: safeFormat,
    };
  }
  return {
    mode: 'date_only',
    date,
    displayFormat: safeFormat,
  };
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
    opacity: '0.85',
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
};

const ScheduleControl = createClass({
  isValid(val, field) {
    const fieldObj = field || this.props.field;
    const rawRequired = fieldObj?.get?.('required');
    const required = rawRequired === undefined ? true : Boolean(rawRequired);
    const { date } = extractParts(val !== undefined ? val : this.props.value);
    if (required && !date) {
      return { error: { message: 'Please select a date.' } };
    }
    return true;
  },

  emit(nextDate, nextTime, nextFormat) {
    this.props.onChange(buildPayload(nextDate, nextTime, nextFormat));
  },

  handleDateChange(e) {
    const nextDate = e.target.value || '';
    const { time, displayFormat } = extractParts(this.props.value);
    // Clearing date clears both date & time
    this.emit(nextDate, nextDate ? time : '', displayFormat);
  },

  handleTimeChange(e) {
    const nextTime = e.target.value || '';
    const { date, displayFormat } = extractParts(this.props.value);
    this.emit(date, nextTime, displayFormat);
  },

  handleClearTime() {
    const { date, displayFormat } = extractParts(this.props.value);
    this.emit(date, '', displayFormat);
  },

  handleClearAll() {
    this.props.onChange(null);
  },

  handleFormatChange(e) {
    const nextFormat = e.target.value;
    const { date, time } = extractParts(this.props.value);
    this.emit(date, time, nextFormat);
  },

  render() {
    const { date, time, displayFormat } = extractParts(this.props.value);
    const rawRequired = this.props.field?.get?.('required');
    const required = rawRequired === undefined ? true : Boolean(rawRequired);
    const hasDate = Boolean(date);
    const hasTime = Boolean(date && time);
    const activeFormat = normalizeFormatForMode(displayFormat, hasTime);
    const formatKeys = hasTime ? DATE_TIME_FORMATS : DATE_ONLY_FORMATS;
    const previewText = hasDate ? formatPreview(date, hasTime ? time : '', activeFormat) : '';

    return h(
      'div',
      { style: styles.box },
      h(
        'div',
        { style: styles.row },
        // Date field
        h(
          'div',
          { style: styles.col },
          h('label', { htmlFor: `${this.props.forID}-date`, style: styles.label }, required ? 'Date *' : 'Date'),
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
            !required && hasDate
              ? h(
                  'button',
                  {
                    type: 'button',
                    onClick: this.handleClearAll,
                    style: styles.clearBtn,
                    title: 'Clear date and time',
                  },
                  'Clear'
                )
              : null
          )
        ),

        // Time (optional) field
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
                    title: 'Remove time (switch to date-only formats)',
                  },
                  'Clear time'
                )
              : null
          )
        )
      ),

      // Reactive Display Format dropdown
      h(
        'div',
        { style: styles.col },
        h(
          'label',
          { htmlFor: `${this.props.forID}-format`, style: styles.label },
          hasTime ? 'Display Format (Date & Time)' : 'Display Format (Date Only)'
        ),
        h(
          'select',
          {
            id: `${this.props.forID}-format`,
            value: activeFormat,
            disabled: !hasDate,
            onChange: this.handleFormatChange,
            style: { ...styles.input, width: '100%', opacity: hasDate ? 1 : 0.55 },
          },
          !hasDate
            ? h('option', { value: '' }, 'Select a date above to choose a display format…')
            : formatKeys.map((key) =>
                h('option', { key, value: key }, formatPreview(date, hasTime ? time : '', key))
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
        : null
    );
  },
});

const SchedulePreview = createClass({
  render() {
    const { date, time, displayFormat } = extractParts(this.props.value);
    if (!date) return null;
    const hasTime = Boolean(time);
    const text = formatPreview(date, time, normalizeFormatForMode(displayFormat, hasTime));
    return h('div', null, text);
  },
});

CMS.registerFieldType('schedule_picker', ScheduleControl, SchedulePreview);
CMS.init();
})();
