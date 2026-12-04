/** Mes que conviene cerrar hoy (hora de Chile): desde el día 25, el mes en curso; los días 1 a 5, el anterior. */
export function closingMonth(now = new Date()) {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now).split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day >= 25) return { period: `${year}-${String(month).padStart(2, '0')}`, daysLeft: lastDay - day, ended: false };
  if (day <= 5) {
    const previous = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
    return { period: `${previous.year}-${String(previous.month).padStart(2, '0')}`, daysLeft: 0, ended: true };
  }
  return null;
}
