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

/**
 * Checks whether a given date (defaults to today in clinic timezone) is a working day for the doctor.
 */
export function isDoctorWorkingOnDate(workingDays, date = new Date(), timeZone = DEFAULT_CLINIC_TIMEZONE) {
  if (!workingDays || !Array.isArray(workingDays) || workingDays.length === 0) {
    return false; // Doctors with no working days configured have no active schedule
  }

  const shortDay = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone || DEFAULT_CLINIC_TIMEZONE,
    weekday: 'short',
  }).format(date instanceof Date ? date : new Date(date));

  const workingDaysLower = JSON.stringify(workingDays).toLowerCase();
  return workingDaysLower.includes(shortDay.toLowerCase());
}

/**
 * Checks whether the current time falls within the doctor's working shift hours.
 */
export function to24HourTime(timeStr) {
  if (!timeStr) return '';
  const raw = String(timeStr).trim();
  const ampmMatch = raw.match(/(am|pm)/i);
  if (ampmMatch) {
    const isPM = ampmMatch[1].toUpperCase() === 'PM';
    const timeMatch = raw.match(/(\d{1,2}):(\d{2})/);
    if (timeMatch) {
      let hours = parseInt(timeMatch[1], 10);
      const minutes = timeMatch[2];
      if (isPM && hours < 12) hours += 12;
      if (!isPM && hours === 12) hours = 0;
      return `${hours.toString().padStart(2, '0')}:${minutes}`;
    }
  }
  const parts = raw.split(':');
  if (parts.length >= 2) {
    const hours = parseInt(parts[0], 10);
    const minutes = parts[1].slice(0, 2);
    if (!isNaN(hours)) {
      return `${hours.toString().padStart(2, '0')}:${minutes.padStart(2, '0')}`;
    }
  }
  return raw;
}

export function isShiftCurrentlyActive(startTime, endTime, timeZone = DEFAULT_CLINIC_TIMEZONE, date = new Date()) {
  if (!startTime || !endTime) return true;

  const parsedStart = to24HourTime(startTime);
  const parsedEnd = to24HourTime(endTime);
  if (!parsedStart || !parsedEnd) return true;

  const { currentHours, currentMinutes } = getLocalTimeParts(timeZone, date);
  const currentTotal = currentHours * 60 + currentMinutes;

  const [startH, startM] = parsedStart.split(':').map(Number);
  const startTotal = startH * 60 + (startM || 0);

  const [endH, endM] = parsedEnd.split(':').map(Number);
  const endTotal = endH * 60 + (endM || 0);

  const isOvernight = startTotal > endTotal;

  if (!isOvernight) {
    // Normal day shift (e.g. 09:00 to 17:00)
    return currentTotal >= startTotal && currentTotal <= endTotal;
  } else {
    // Overnight shift (e.g. 22:00 to 02:00)
    return currentTotal >= startTotal || currentTotal <= endTotal;
  }
}

/**
 * Computes scheduled time slot for a given date and sequential token number based on doctor shift start_time and service duration.
 */
export function computeScheduledSlotTime(dateStr, tokenNumber, startTime, avgDurationMinutes = 15) {
  if (!dateStr || !startTime) return null;

  const parsedStart = to24HourTime(startTime);
  if (!parsedStart || !parsedStart.includes(':')) return null;

  const [startH, startM] = parsedStart.split(':').map(Number);
  const offsetMinutes = Math.max(0, (tokenNumber - 1) * (avgDurationMinutes || 15));
  
  const totalStartMinutes = startH * 60 + (startM || 0) + offsetMinutes;
  const slotHours = Math.floor(totalStartMinutes / 60) % 24;
  const slotMinutes = totalStartMinutes % 60;

  const hh = String(slotHours).padStart(2, '0');
  const mm = String(slotMinutes).padStart(2, '0');

  // Return ISO-like string for this specific appointment date
  const isoSlot = `${dateStr}T${hh}:${mm}:00.000Z`;
  const formatted12h = format12HourTime(`${hh}:${mm}`);

  return {
    isoSlot,
    formatted12h,
    totalMinutes: totalStartMinutes
  };
}
