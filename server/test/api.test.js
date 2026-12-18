import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {createApp} from '../src/app.js';
import {migrate} from '../src/db.js';

const url=process.env.TEST_DATABASE_URL;
test('PostgreSQL integration: bcrypt auth, four-slot concurrency, reports, update, isolation and logout',{skip:url ? false:'Set TEST_DATABASE_URL to a dedicated test database'},async t=>{
  const admin=new pg.Pool({connectionString:url});
  const schema='test_'+randomUUID().replaceAll('-','');
  await admin.query('CREATE SCHEMA '+schema);
  const db=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
  t.after(async()=>{await db.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
  await migrate(db);
  const server=createApp({db,clock:()=>new Date('2026-10-28T08:00:00Z')}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port+'/api';
  async function api(path,{body,cookie,origin,method=body?'POST':'GET'}={}){
    const res=await fetch(base+path,{method,headers:{
      ...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})
    },body:body?JSON.stringify(body):undefined});
    return {status:res.status,data:res.status===204?undefined:await res.json(),setCookie:res.headers.get('set-cookie')};
  }
  const call=(c,path,options)=>api(path,{cookie:c,...options});
  const sign=(email)=>api('/auth/signup',{body:{name:'Synthetic Learner',email,password:'local-test-123'}});
  assert.equal((await api('/readings')).status,401);
  const a=await sign('a@example.test'),b=await sign('b@example.test');
  assert.equal(a.status,201);assert.equal(b.status,201);assert.match(a.setCookie,/HttpOnly/i);assert.match(a.setCookie,/SameSite=Lax/i);
  const {rows:[stored]}=await db.query('SELECT password_hash FROM users WHERE id=$1',[a.data.user.id]);
  assert.match(stored.password_hash,/^\$2[aby]\$/);assert.notEqual(stored.password_hash,'local-test-123');
  assert.equal((await sign('A@example.test')).status,409);
  assert.equal((await api('/auth/login',{body:{email:'a@example.test',password:'not-the-password'}})).status,401);
  const login=await api('/auth/login',{body:{email:'A@example.test',password:'local-test-123'}});
  assert.equal(login.status,200);
  assert.equal(login.data.user.id,a.data.user.id);
  const ac=login.setCookie.split(';')[0],bc=b.setCookie.split(';')[0];
  const datum={date:'2026-10-15',slot:'fasting',value:91};
  const add=(body,c=ac,origin)=>call(c,'/readings',{body,origin});
  assert.equal((await add({...datum,value:39})).status,400);
  assert.equal((await add({...datum,value:91.3})).status,400);
  assert.equal((await add({...datum,value:null})).status,400);
  assert.equal((await add({...datum,date:'2026-10-29'})).status,400);
  assert.equal((await add(datum,ac,'https://other.example.test')).status,403);
  const repeated=await Promise.all([add(datum),add(datum)]);
  assert.deepEqual(repeated.map(r=>r.status).sort(),[201,409]);
  const id=repeated.find(r=>r.status===201).data.reading.id;
  assert.equal((await add({...datum,slot:'after_breakfast',value:140})).status,201);
  assert.equal((await add({...datum,slot:'after_lunch',value:123})).status,201);
  assert.equal((await add({...datum,slot:'after_dinner',value:162})).status,201);
  assert.equal((await add({...datum,slot:'fifth'})).status,400);
  assert.equal((await add({...datum,value:200},bc)).status,201);
  assert.equal((await call(bc,'/readings/'+id,{method:'PATCH',body:datum})).status,404);
  assert.equal((await call(bc,'/readings/'+id,{method:'DELETE'})).status,404);
  assert.equal((await call(ac,'/readings/'+id,{method:'PATCH',body:{...datum,slot:'after_lunch'}})).status,409);
  assert.equal((await call(ac,'/readings/'+id,{method:'PATCH',body:{...datum,value:100}})).status,200);
  for(const [date,value] of [['2026-10-01',90],['2026-10-16',510],['2026-09-01',101],['2026-09-30',138],['2026-08-31',401]])
    assert.equal((await add({...datum,date,value})).status,201);
  const {data:reports}=await call(ac,'/reports?date=2026-10-15');
  const {readings,...daily}=reports.daily;
  assert.deepEqual(daily,{start:'2026-10-15',end:'2026-10-15',count:4,min:100,max:162,average:131.3});
  assert.deepEqual(readings.map(r=>r.slot),['fasting','after_breakfast','after_lunch','after_dinner']);
  assert.deepEqual(reports.monthToDate,{start:'2026-10-01',end:'2026-10-15',count:5,min:90,max:162,average:123});
  assert.deepEqual(reports.previousMonth,{start:'2026-09-01',end:'2026-09-30',count:2,min:101,max:138,average:119.5});
  const mine=await call(bc,'/reports?date=2026-10-15');
  assert.equal(mine.data.daily.count,1);
  assert.equal(mine.data.daily.average,200);
  const empty=await call(bc,'/reports?date=2026-09-10');
  assert.equal(empty.data.daily.average,null);
  assert.equal(empty.data.daily.count,0);
  assert.deepEqual(empty.data.daily.readings,[]);
  assert.equal((await call(ac,'/readings/'+id,{method:'DELETE'})).status,204);
  assert.equal((await call(ac,'/readings?date=2026-10-15')).data.readings.length,3);
  assert.equal((await call(ac,'/auth/logout',{method:'POST'})).status,204);
  assert.equal((await call(ac,'/auth/me')).status,401);
});
