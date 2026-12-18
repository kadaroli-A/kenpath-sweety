import {fileURLToPath} from 'node:url';
import {createApp} from './app.js';
import {connect} from './db.js';

const db=connect();
await db.query('SELECT 1 FROM readings LIMIT 0');
const app=createApp({db,timeZone:process.env.APP_TIMEZONE || 'Asia/Kolkata',origin:process.env.APP_ORIGIN,
  production:process.env.NODE_ENV==='production',trustProxy:process.env.TRUST_PROXY==='1',
  staticDir:fileURLToPath(new URL('../../client/dist/',import.meta.url))});
const host=process.env.HOST || '127.0.0.1', port=Number(process.env.PORT || 4000);
const server=app.listen(port,host,()=>console.log('Sweety listening on http://'+host+':'+port));
for (const s of ['SIGINT','SIGTERM']) process.once(s,()=>server.close(async()=>{await db.end();process.exit(0);}));
