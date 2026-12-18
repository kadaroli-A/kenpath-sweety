import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {dateInZone,readingError,reportRanges,slots,validDate} from './dates.js';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const tokenHash = token => createHash('sha256').update(token).digest('hex');
const fakeHash = await bcrypt.hash(randomBytes(18).toString('hex'),12);
const cookie = 'sweety_session';
const maxAge = 7 * 24 * 3600 * 1000;
const readingFields = 'id, date::text AS date, slot, value';
const slotOrder = "array_position(ARRAY['fasting','after_breakfast','after_lunch','after_dinner'], slot)";
function token(req) {
  return (req.headers.cookie || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1) || '';
}
function emailValue(input) {
  return typeof input === 'string' ? input.trim().toLowerCase() : '';
}
const safeUser = ({id,name,email})=>({id,name,email});

export function createApp({db,timeZone='Asia/Kolkata',clock=()=>new Date(),production=false,trustProxy=false,origin,staticDir,rateWindow=900000}) {
  const app=express();
  app.disable('x-powered-by');
  if (trustProxy) app.set('trust proxy',1);
  if (production && (!origin || !/^https:\/\//.test(origin))) throw new Error('Set an HTTPS APP_ORIGIN in production.');
  const today = () => dateInZone(timeZone,clock());
  today();
  const httpCookie = {httpOnly:true,secure:production,sameSite:'lax',path:'/'};
  const no = (res,status,error)=>res.status(status).json({error});
  app.use(helmet());
  app.use('/api',(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      const expected=origin || req.protocol+'://'+req.get('host');
      if ((req.get('origin') && req.get('origin')!==expected) || req.get('sec-fetch-site')==='cross-site')
        return no(res,403,'This request came from a different site.');
      if (['POST','PATCH'].includes(req.method) && req.path!=='/auth/logout' && !req.is('application/json'))
        return no(res,415,'Use JSON for this request.');
    }
    next();
  });
  app.use('/api',express.json({limit:'12kb'}));
  const authLimit = rateLimit({windowMs:rateWindow,limit:35,standardHeaders:'draft-8',legacyHeaders:false,
    message:{error:'Too many sign-in attempts. Try again later.'}});
  async function signedIn(req,res,next) {
    const t=token(req);
    if (!/^[0-9a-f]{64}$/.test(t)) return no(res,401,'Please sign in.');
    const {rows:[user]}=await db.query(
      'SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=$1 AND s.expires_at>NOW()', [tokenHash(t)]);
    if (!user) return no(res,401,'Please sign in.');
    req.user=user;
    next();
  }
  async function newSession(req,res,user) {
    const t=randomBytes(32).toString('hex');
    const old=token(req);
    if (/^[0-9a-f]{64}$/.test(old)) await db.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(old)]);
    await db.query('DELETE FROM sessions WHERE expires_at<=NOW()');
    await db.query("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,NOW()+interval '7 days')",[tokenHash(t),user.id]);
    res.cookie(cookie,t,{...httpCookie,maxAge});
  }
  app.get('/api/healthz', async (_req,res)=>{await db.query('SELECT 1');res.json({ok:true});});
  app.get('/api/meta', (_req,res)=>res.json({today:today(),timezone:timeZone}));
  app.post('/api/auth/signup',authLimit,async (req,res)=>{
    const email=emailValue(req.body?.email);
    const name=typeof req.body?.name==='string'?req.body.name.trim():'';
    const pw=req.body?.password;
    if (!name || name.length>80) return no(res,400,'Enter a name of 1–80 characters.');
    if (email.length>254 || !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) || email.split('@').length!==2) return no(res,400,'Enter a valid email address.');
    if (typeof pw!=='string' || pw.length<8 || Buffer.byteLength(pw)>72) return no(res,400,'Use a password of at least 8 characters and at most 72 bytes.');
    try {
      const {rows:[user]}=await db.query('INSERT INTO users (id,name,email,password_hash) VALUES ($1,$2,$3,$4) RETURNING id,name,email',
        [randomUUID(),name,email,await bcrypt.hash(pw,12)]);
      await newSession(req,res,user);
      res.status(201).json({user});
    } catch(e) {
      if(e.code==='23505') return no(res,409,'This email already has an account.');
      throw e;
    }
  });
  app.post('/api/auth/login',authLimit,async (req,res)=>{
    const email=emailValue(req.body?.email);
    const pw=req.body?.password;
    if (!email || email.length>254 || typeof pw!=='string' || Buffer.byteLength(pw)>72)
      return no(res,401,'Email or password is incorrect.');
    const {rows:[user]}=await db.query('SELECT id,name,email,password_hash FROM users WHERE email=$1',[email]);
    const ok=await bcrypt.compare(pw,user?.password_hash || fakeHash);
    if (!user || !ok) return no(res,401,'Email or password is incorrect.');
    await newSession(req,res,user);
    res.json({user:safeUser(user)});
  });
  app.get('/api/auth/me',signedIn,(req,res)=>res.json({user:req.user}));
  app.post('/api/auth/logout',async (req,res)=>{
    const t=token(req);
    if (/^[0-9a-f]{64}$/.test(t)) await db.query('DELETE FROM sessions WHERE token_hash=$1',[tokenHash(t)]);
    res.clearCookie(cookie,httpCookie).status(204).end();
  });
  function selectedDate(req,res) {
    const d=req.query.date ?? today();
    if (!validDate(d)) { no(res,400,'Enter a valid date.');return null; }
    if (d>today()) { no(res,400,'Date cannot be in the future.');return null; }
    return d;
  }
  const conflict = (res,slot)=>no(res,409,'You already have an '+slots[slot]+' reading for this date. Only 4 readings per day are allowed.');
  async function readingsOn(user,d) {
    return (await db.query('SELECT '+readingFields+' FROM readings WHERE user_id=$1 AND date=$2 ORDER BY '+slotOrder,[user,d])).rows;
  }
  app.get('/api/readings',signedIn,async(req,res)=>{
    const date=selectedDate(req,res);
    if(date) res.json({readings:await readingsOn(req.user.id,date)});
  });
  app.post('/api/readings',signedIn,async(req,res)=>{
    const bad=readingError(req.body,today());
    if (bad) return no(res,400,bad);
    const {date,slot,value}=req.body;
    try {
      const r=await db.query('INSERT INTO readings (id,user_id,date,slot,value) VALUES ($1,$2,$3,$4,$5) RETURNING '+readingFields,[randomUUID(),req.user.id,date,slot,value]);
      res.status(201).json({reading:r.rows[0]});
    } catch(e) { if(e.code==='23505') return conflict(res,slot);throw e; }
  });
  app.patch('/api/readings/:id',signedIn,async(req,res)=>{
    if (!uuid.test(req.params.id)) return no(res,404,'Reading not found.');
    const bad=readingError(req.body,today());
    if (bad) return no(res,400,bad);
    const {date,slot,value}=req.body;
    try {
      const r=await db.query('UPDATE readings SET date=$3,slot=$4,value=$5 WHERE id=$1 AND user_id=$2 RETURNING '+readingFields,
        [req.params.id,req.user.id,date,slot,value]);
      if(!r.rowCount) return no(res,404,'Reading not found.');
      res.json({reading:r.rows[0]});
    } catch(e) { if(e.code==='23505') return conflict(res,slot);throw e; }
  });
  app.delete('/api/readings/:id',signedIn,async(req,res)=>{
    if(!uuid.test(req.params.id)) return no(res,404,'Reading not found.');
    const r=await db.query('DELETE FROM readings WHERE id=$1 AND user_id=$2',[req.params.id,req.user.id]);
    if(!r.rowCount) return no(res,404,'Reading not found.');
    res.status(204).end();
  });
  app.get('/api/reports',signedIn,async(req,res)=>{
    const date=selectedDate(req,res);
    if(!date) return;
    const ranges=reportRanges(date);
    const {rows}=await db.query(`WITH ranges(name,start,finish) AS (
      VALUES ('daily',$2::date,$2::date),('monthToDate',$3::date,$2::date),
      ('previousMonth',$4::date,$5::date)
    ) SELECT name,start::text AS start,finish::text AS "end",
        count(r.id)::integer AS count,min(r.value) AS min,max(r.value) AS max,
        round(avg(r.value),1)::float AS average
      FROM ranges LEFT JOIN readings r ON r.user_id=$1 AND r.date BETWEEN start AND finish
      GROUP BY name,start,finish`,[req.user.id,date,ranges.monthToDate[0],...ranges.previousMonth]);
    const reports=Object.fromEntries(rows.map(({name,...data})=>[name,data]));
    reports.daily.readings=await readingsOn(req.user.id,date);
    res.json(reports);
  });
  app.use('/api',(_req,res)=>no(res,404,'Endpoint not found.'));
  if (staticDir) app.use(express.static(staticDir));
  app.use((e,_req,res,_next)=>{
    if(e.type==='entity.parse.failed') return no(res,400,'Send valid JSON.');
    if(e.type==='entity.too.large') return no(res,413,'Request is too large.');
    console.error('Sweety request failed:',e.code || e.name);
    return no(res,500,'Something went wrong. Please try again.');
  });
  return app;
}