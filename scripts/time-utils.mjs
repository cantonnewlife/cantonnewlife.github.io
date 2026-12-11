/**
 * Shared Eastern Time (America/New_York) timestamp parser for build & pruning scripts.
 */

export const CHURCH_TIMEZONE = 'America/New_York';

function parseNaiveInTimeZone(naiveStr, timeZone, defaultTime) {
  const match = naiveStr.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;

  const [defH, defM, defS] = defaultTime;
  const [, y, m, d, hh = defH, mm = defM, ss = defS] = match;
  const approxUtc = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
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
}

/**
 * Parse an ISO timestamp string into a UTC Date.
 * - Strings with explicit offset (`Z`, `-05:00`, `+00:00`) are parsed natively.
 * - Naive strings (`YYYY-MM-DDTHH:mm` or `YYYY-MM-DD`) are interpreted in America/New_York.
 */
export function parseChurchTimestamp(value, { endOfDay = false } = {}) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const dt = new Date(trimmed);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const defaultTime = endOfDay ? ['23', '59', '59'] : ['00', '00', '00'];
  return parseNaiveInTimeZone(trimmed, CHURCH_TIMEZONE, defaultTime);
}
