export function format12HourTime(timeStrOrIso) {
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
  const [hourStr, minStr] = timeStrOrIso.split(':');
  if (!hourStr || !minStr) return timeStrOrIso;

  let hours = parseInt(hourStr, 10);
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${hours}:${minStr.padStart(2, '0')} ${ampm}`;
}
