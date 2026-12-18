import test from 'node:test';
import assert from 'node:assert/strict';
import {dateInZone,validDate,reportRanges,readingError} from '../src/dates.js';

test('calendar dates, leap day and previous year',()=>{
  assert.equal(validDate('2024-02-29'),true);
  for(const x of ['2026-02-29','2026-04-31','2026-1-01',null,42]) assert.equal(validDate(x),false);
  assert.deepEqual(reportRanges('2026-01-15'),{daily:['2026-01-15','2026-01-15'],monthToDate:['2026-01-01','2026-01-15'],previousMonth:['2025-12-01','2025-12-31']});
  assert.deepEqual(reportRanges('2024-03-01').previousMonth,['2024-02-01','2024-02-29']);
});

test('configured clock uses local date, not date in UTC',()=>{
  assert.equal(dateInZone('Asia/Kolkata',new Date('2026-10-15T18:40:00Z')),'2026-10-16');
});

test('reading constraints for date, required value, integer and amount gates',()=>{
  const today='2026-10-15', reading={date:today,slot:'fasting',value:40};
  assert.equal(readingError(reading,today),null);
  assert.equal(readingError({...reading,value:600},today),null);
  for(const x of [39,601,40.5,'100',true]) assert.match(readingError({...reading,value:x},today),/40 and 600/);
  assert.match(readingError({...reading,value:''},today),/enter a glucose value/);
  assert.match(readingError({...reading,date:'2026-10-16'},today),/future/);
  assert.match(readingError({...reading,slot:'other'},today),/time slot/);
});
