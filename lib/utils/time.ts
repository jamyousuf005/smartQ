export function format12HourTime(timeStrOrIso: string | null | undefined): string {
  if (!timeStrOrIso) return '';

  const raw = String(timeStrOrIso).trim();
  if (!raw) return '';

  // Handle ISO string
  if (raw.includes('T')) {
    const date = new Date(raw);
    if (!isNaN(date.getTime())) {
      let hours = date.getHours();
      const minutes = date.getMinutes();
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12 || 12;
      return `${hours}:${minutes.toString().padStart(2, '0')} ${ampm}`;
    }
  }

  // Handle strings that already contain AM or PM (e.g. "4:00 PM", or corrupted "4:00 PM AM")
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

