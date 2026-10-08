export function format12HourTime(timeStrOrIso: string | null | undefined): string | null | undefined {
  if (!timeStrOrIso) return timeStrOrIso;

  if (timeStrOrIso.includes('T')) {
    // ISO string handling
    const date = new Date(timeStrOrIso);
    let hours = date.getHours();
    let minutes = date.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const minStr = minutes.toString().padStart(2, '0');
    return `${hours}:${minStr} ${ampm}`;
  }

  // 24-hour string handling (e.g. "14:00" or "14:00:00")
  const parts = timeStrOrIso.split(':');
  if (parts.length < 2) return timeStrOrIso;
  
  const [hourStr, minStr] = parts;
  let hours = parseInt(hourStr, 10);
  if (isNaN(hours)) return timeStrOrIso;
  
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours}:${minStr.padStart(2, '0')} ${ampm}`;
}
