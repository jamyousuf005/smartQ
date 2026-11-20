export const DEFAULT_CLINIC_TIMEZONE = 'Asia/Karachi';

/**
 * Returns formatted 12-hour time string (e.g. "4:00 PM") from a 24h string ("16:00")
 * or from an ISO timestamp string ("2026-10-29T15:30:00Z") using the clinic timezone.
 */
export function format12HourTime(
  timeStrOrIso: string | null | undefined,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): string {
  if (!timeStrOrIso) return '';

  const raw = String(timeStrOrIso).trim();
  if (!raw) return '';

  // Handle ISO string or date string with 'T' or 'Z'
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
        // Fallback to local if invalid timezone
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

export function to24HourTime(timeStr: string | null | undefined): string {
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

/**
 * Returns YYYY-MM-DD date string in the target clinic timezone (defaults to Asia/Karachi).
 */
export function getClinicDate(
  date: Date = new Date(),
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch (e) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
}

/**
 * Returns { currentHours, currentMinutes } in the target clinic timezone (defaults to Asia/Karachi).
 */
export function getClinicTimeParts(
  date: Date = new Date(),
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): { currentHours: number; currentMinutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }).formatToParts(date);
    const hours = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
    const minutes = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
    return { currentHours: hours, currentMinutes: minutes };
  } catch (e) {
    return { currentHours: date.getHours(), currentMinutes: date.getMinutes() };
  }
}

/**
 * Checks whether a given date (defaults to today in clinic timezone) is a working day for the doctor.
 */
export function isDoctorWorkingOnDate(
  workingDays: string[] | null | undefined,
  date: Date = new Date(),
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): boolean {
  if (!workingDays || !Array.isArray(workingDays) || workingDays.length === 0) {
    return false; // Doctors with no working days configured have no active schedule
  }

  const shortDay = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
  }).format(date); // e.g. "Mon", "Tue", "Wed"

  const workingDaysLower = JSON.stringify(workingDays).toLowerCase();
  return workingDaysLower.includes(shortDay.toLowerCase());
}

/**
 * Checks whether the current time falls within the doctor's working shift hours.
 */
export function isShiftCurrentlyActive(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE,
  date: Date = new Date()
): boolean {
  if (!startTime || !endTime) return true;

  const parsedStart = to24HourTime(startTime);
  const parsedEnd = to24HourTime(endTime);
  if (!parsedStart || !parsedEnd) return true;

  const { currentHours, currentMinutes } = getClinicTimeParts(date, timeZone);
  const currentTotal = currentHours * 60 + currentMinutes;

  const [startH, startM] = parsedStart.split(':').map(Number);
  const startTotal = startH * 60 + (startM || 0);

  const [endH, endM] = parsedEnd.split(':').map(Number);
  const endTotal = endH * 60 + (endM || 0);

  const isOvernight = startTotal > endTotal;

  if (!isOvernight) {
    return currentTotal >= startTotal && currentTotal <= endTotal;
  } else {
    return currentTotal >= startTotal || currentTotal <= endTotal;
  }
}

/** Gets the clinic-local start date for an overnight shift that is active after midnight. */
export function getActiveShiftDate(
  startTime: string | null | undefined,
  endTime: string | null | undefined,
  workingDays: string[] | null | undefined,
  date: Date = new Date(),
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): string {
  const today = getClinicDate(date, timeZone);
  const parsedStart = to24HourTime(startTime);
  const parsedEnd = to24HourTime(endTime);
  if (!parsedStart || !parsedEnd) return today;

  const [startHours, startMinutes] = parsedStart.split(':').map(Number);
  const [endHours, endMinutes] = parsedEnd.split(':').map(Number);
  const startTotal = startHours * 60 + (startMinutes || 0);
  const endTotal = endHours * 60 + (endMinutes || 0);
  if (startTotal <= endTotal) return today;

  const { currentHours, currentMinutes } = getClinicTimeParts(date, timeZone);
  if (currentHours * 60 + currentMinutes > endTotal) return today;

  const [year, month, day] = today.split('-').map(Number);
  const previousDate = new Date(Date.UTC(year, month - 1, day - 1));
  const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][previousDate.getUTCDay()];
  return workingDays && JSON.stringify(workingDays).toLowerCase().includes(dayName.toLowerCase())
    ? previousDate.toISOString().slice(0, 10)
    : today;
}

/**
 * Resolves a date string ("YYYY-MM-DD") and local 24h time ("HH:MM") in a given timeZone to a true UTC ISO string.
 */
export function toUtcIsoString(
  dateStr: string,
  timeStr: string,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE
): string | null {
  if (!dateStr || !timeStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  if (!y || !m || !d || isNaN(hh) || isNaN(mm)) return null;

  const utcGuess = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));

  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || DEFAULT_CLINIC_TIMEZONE,
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      hour12: false
    });
    const parts = dtf.formatToParts(utcGuess);
    const get = (type: string) => parseInt(parts.find(p => p.type === type)?.value || '0', 10);
    const localYear = get('year');
    const localMonth = get('month');
    const localDay = get('day');
    let localHour = get('hour');
    if (localHour === 24) localHour = 0;
    const localMin = get('minute');

    const localDateAsUtc = Date.UTC(localYear, localMonth - 1, localDay, localHour, localMin, 0);
    const offsetMs = localDateAsUtc - utcGuess.getTime();
    return new Date(utcGuess.getTime() - offsetMs).toISOString();
  } catch (err) {
    return `${dateStr}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00.000Z`;
  }
}

/**
 * Computes scheduled time slot for a given date and sequential token number based on doctor shift start_time and service duration.
 */
export function computeScheduledSlotTime(
  dateStr: string,
  tokenNumber: number,
  startTime: string | null | undefined,
  avgDurationMinutes: number = 15,
  timeZone: string = DEFAULT_CLINIC_TIMEZONE,
  endTime: string | null | undefined = null
) {
  if (!dateStr || !startTime) return null;

  const parsedStart = to24HourTime(startTime);
  if (!parsedStart || !parsedStart.includes(':')) return null;

  const [startH, startM] = parsedStart.split(':').map(Number);
  const offsetMinutes = Math.max(0, (tokenNumber - 1) * (avgDurationMinutes || 15));
  
  let totalStartMinutes = startH * 60 + (startM || 0) + offsetMinutes;

  let exceedsShift = false;
  if (endTime) {
    const parsedEnd = to24HourTime(endTime);
    if (parsedEnd && parsedEnd.includes(':')) {
      const [endH, endM] = parsedEnd.split(':').map(Number);
      const shiftEndTotal = endH * 60 + (endM || 0);
      if (shiftEndTotal > (startH * 60 + (startM || 0)) && totalStartMinutes >= shiftEndTotal) {
        exceedsShift = true;
      }
    }
  }

  const slotHours = Math.floor(totalStartMinutes / 60) % 24;
  const slotMinutes = totalStartMinutes % 60;

  const hh = String(slotHours).padStart(2, '0');
  const mm = String(slotMinutes).padStart(2, '0');
  const time24 = `${hh}:${mm}`;

  const isoSlot = toUtcIsoString(dateStr, time24, timeZone) || `${dateStr}T${hh}:${mm}:00.000Z`;
  const formatted12h = format12HourTime(time24, timeZone);

  return {
    isoSlot,
    formatted12h,
    totalMinutes: totalStartMinutes,
    exceedsShift
  };
}
