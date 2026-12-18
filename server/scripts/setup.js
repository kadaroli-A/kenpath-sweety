import {connect,migrate} from '../src/db.js';
const db=connect();
try { await migrate(db);console.log('Sweety schema ready.'); } finally { await db.end(); }