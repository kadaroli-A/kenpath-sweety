import {randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {connect} from '../src/db.js';
import {dateInZone,reportRanges} from '../src/dates.js';

if (process.env.NODE_ENV==='production') throw new Error('The demo seed is for local development only.');
const db=connect();
const conn=await db.connect();
const email='demo@sweety.example',password='Sweety-Demo-2026!';
try {
  await conn.query('BEGIN');
  await conn.query('INSERT INTO users (id,name,email,password_hash) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING',
    [randomUUID(),'Demo Reader',email,await bcrypt.hash(password,12)]);
  const {rows:[user]}=await conn.query('SELECT id FROM users WHERE email=$1',[email]);
  const today=dateInZone(process.env.APP_TIMEZONE || 'Asia/Kolkata');
  const dates=reportRanges(today);
  for (const [date,slot,value] of [[today,'fasting',102],[today,'after_breakfast',134],[today,'after_lunch',146],
    [dates.monthToDate[0],'fasting',96],[dates.previousMonth[0],'after_lunch',151],[dates.previousMonth[1],'after_dinner',139]]) {
    await conn.query('INSERT INTO readings (id,user_id,date,slot,value) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (user_id,date,slot) DO NOTHING',
      [randomUUID(),user.id,date,slot,value]);
  }
  await conn.query('COMMIT');
  console.log('Local sample account:',email,'/',password);
} catch(e) {
  await conn.query('ROLLBACK');throw e;
} finally {conn.release();await db.end();}
