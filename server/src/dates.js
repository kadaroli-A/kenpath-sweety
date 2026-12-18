export const slots = {
  fasting: 'Morning (fasting)', after_breakfast: 'After breakfast',
  after_lunch: 'After lunch', after_dinner: 'After dinner',
};
export function dateInZone(timeZone, date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',
    {timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).map(p=>[p.type,p.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}
export function validDate(s) {
  if (typeof s !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00.000Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === s;
}
export function reportRanges(d) {
  const month = d.slice(0,7) + '-01';
  const last = new Date(new Date(month + 'T00:00:00Z').valueOf() - 86400000).toISOString().slice(0,10);
  return {daily:[d,d],monthToDate:[month,d],previousMonth:[last.slice(0,7)+'-01',last]};
}
export function readingError(body,today) {
  const {date,slot,value} = body || {};
  if (!validDate(date)) return 'Enter a valid date.';
  if (date > today) return 'Date cannot be in the future.';
  if (!Object.hasOwn(slots,slot)) return 'Please choose a time slot.';
  if (value === '' || value == null) return 'Please enter a glucose value.';
  if (!Number.isInteger(value) || value < 40 || value > 600)
    return 'Enter a whole number between 40 and 600 mg/dl.';
  return null;
}