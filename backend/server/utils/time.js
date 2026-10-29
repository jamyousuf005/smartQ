export const DEFAULT_CLINIC_TIMEZONE = 'Asia/Karachi';

/**
 * Formats a 24h time ("16:00") or ISO timestamp ("2026-10-29T15:30:00Z") into a 12h display string in clinic timezone.
 */
export function format12HourTime(timeStrOrIso, timeZone = DEFAULT_CLINIC_TIMEZONE) {
  if (!timeStrOrIso) return '';

  const raw = String(timeStrOrIso).trim();
  if (!raw) return '';

  // Handle ISO string or date with 'T' or 'Z'
  if (raw.includes('T') || raw.endsWith('Z')) {
    const date = new Date(raw);
    if (!isNaN(date.getTime())) {
      try {
        return new Intl.DateTimeFormat('en-US', {
          timeZone,
          hour: 'numeric',
          minute: 'numeric',
          hour12: true,
        }).format(date);
      } catch (e) {
        let hours = date.getHours();
        const minutes = date.getMinutes();
        const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12 || 12;
        return `${hours}:${minutes.toString().padStart(2, '0')} ${ampm}`;
      }
    }
  }

  // Handle strings that already contain AM or PM (e.g. "4:00 PM")
  const ampmMatch = raw.match(/(am|pm)/i);
  if (ampmMatch) {
    const firstAmPm = ampmMatch[1].toUpperCase();
    const timeMatch = raw.match(/(\d{1,2}):(\d{2})/);
    if (timeMatch) {
      let hours = parseInt(timeMatch[1], 10);
      const minutes = timeMatch[2];
      hours = hours % 12 || (hours === 12 ? 12 : hours);
      return `${hours}:${minutes} ${firstAmPm}`;
    }
    return raw;
  }

  // 24-hour string handling (e.g. "16:00", "16:00:00", "04:00")
  const parts = raw.split(':');
  if (parts.length >= 2) {
    let hours = parseInt(parts[0], 10);
    const minutes = parts[1].slice(0, 2);
    if (!isNaN(hours)) {
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
      return `${hours}:${minutes.padStart(2, '0')} ${ampm}`;
    }
  }

  return raw;
}

/**
 * Returns YYYY-MM-DD date string in the target clinic timezone (defaults to Asia/Karachi).
 */
export function getLocalDate(timeZone = DEFAULT_CLINIC_TIMEZONE, date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || DEFAULT_CLINIC_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date instanceof Date ? date : new Date(date));
  } catch (e) {
    const d = date instanceof Date ? date : new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

/**
 * Returns { currentHours, currentMinutes } in the target clinic timezone (defaults to Asia/Karachi).
 */
export function getLocalTimeParts(timeZone = DEFAULT_CLINIC_TIMEZONE, date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || DEFAULT_CLINIC_TIMEZONE,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false
    }).formatToParts(date instanceof Date ? date : new Date(date));
    const hours = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
    const minutes = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
    return { currentHours: hours, currentMinutes: minutes };
  } catch (e) {
    const d = date instanceof Date ? date : new Date(date);
    return { currentHours: d.getHours(), currentMinutes: d.getMinutes() };
  }
}
