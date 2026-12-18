import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';

const slots={fasting:'Morning (fasting)',after_breakfast:'After breakfast',after_lunch:'After lunch',after_dinner:'After dinner'};
const periods={daily:'Daily',monthToDate:'Month to date',previousMonth:'Previous month'};
const EMPTY={date:'',slot:'fasting',value:''};
const dateText=(date)=>date ? new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z')) : '';
async function api(path,{method='GET',body,signal}={}){
  const r=await fetch('/api'+path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal,cache:'no-store'});
  const data=await r.json().catch(()=>null);
  if(!r.ok){const e=new Error(data?.error ?? 'Could not reach Sweety. Please try again.'); e.status=r.status; throw e;}
  return data;
}
function Status({error,text}){
  return error ? <p className="feedback error" role="alert">{error}</p> : text ? <p className="feedback success" role="status">{text}</p> : null;
}
function Auth({onAuth}){
  const [signup,setSignup]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e){
    e.preventDefault(); setError(''); setBusy(true);
    const form=Object.fromEntries(new FormData(e.currentTarget));
    try{
      const result=await api('/auth/'+(signup?'signup':'login'),{method:'POST',body:form});
      if(result?.user) onAuth(result.user);
      else {setSignup(false);setError('Account created. Sign in with your email and password.');}
    } catch(e){setError(e.message);} finally{setBusy(false);}
  }
  return <main className="welcome" id="main">
    <section className="hero"><div className="eyebrow">PERSONAL GLUCOSE JOURNAL</div><h1>A simple place to track your glucose.</h1><p>Record readings by meal, then review your history at your own pace.</p><div className="hero-details"><div>01 <strong>A daily log</strong></div><div>02 <strong>Clear summaries</strong></div><div>03 <strong>Your own account</strong></div></div></section>
    <section className="panel auth" aria-labelledby="auth-title"><p className="eyebrow">YOUR JOURNAL</p><h2 id="auth-title">{signup?'Create an account':'Sign in'}</h2><p className="muted">{signup?'Start tracking your readings.':'Open your personal glucose log.'}</p>
      <form onSubmit={submit} key={signup}>
        {signup&&<label htmlFor="name">Full name<input id="name" name="name" required autoComplete="name"/></label>}
        <label htmlFor="email">Email<input id="email" name="email" required type="email" autoComplete="email"/></label>
        <label htmlFor="password">Password<input id="password" name="password" required type="password" autoComplete={signup?'new-password':'current-password'}/></label>
        <Status error={error}/><button className="primary" disabled={busy}>{busy?'Please wait…':signup?'Create account':'Sign in'}</button>
      </form>
      <button className="link" type="button" onClick={()=>{setError('');setSignup(s=>!s);}}>{signup?'Already registered? Sign in':'New to Sweety? Create an account'}</button>
    </section>
  </main>;
}
function ReadingList({readings,edit,remove,disabled=false}){
  if(!readings.length)return <p className="empty">No readings for this date yet.</p>;
  return <ul className="readings">{[...readings].sort((a,b)=>Object.keys(slots).indexOf(a.slot)-Object.keys(slots).indexOf(b.slot)).map(r=><li key={r.id}>
      <span>{slots[r.slot]??r.slot}</span><strong>{r.value} <small>mg/dL</small></strong>
      {edit&&<span className="row-actions"><button aria-label={'Edit '+slots[r.slot]+' reading'} onClick={()=>edit(r)} disabled={disabled}>Edit</button><button aria-label={'Delete '+slots[r.slot]+' reading'} className="danger" onClick={()=>remove(r)} disabled={disabled}>Delete</button></span>}
    </li>)}</ul>;
}
function Dashboard({user,meta,onExpired}){
  const [date,setDate]=useState(meta.today),[form,setForm]=useState({...EMPTY,date:meta.today}),[editing,setEditing]=useState(null);
  const [report,setReport]=useState(null),[readings,setReadings]=useState(null),[period,setPeriod]=useState('daily');
  const [notice,setNotice]=useState(''),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[busy,setBusy]=useState(false),[revision,refresh]=useState(0);
  useEffect(()=>{
    const ac=new AbortController();setLoadError('');setReadings(null);setReport(null);
    if(!date)return ()=>ac.abort();
    const params=new URLSearchParams({date});
    Promise.all([api('/readings?'+params,{signal:ac.signal}),api('/reports?'+params,{signal:ac.signal})])
      .then(([a,b])=>{setReadings(a.readings??[]);setReport(b);})
      .catch(e=>{if(e.name==='AbortError')return;if(e.status===401){onExpired();return;}setLoadError(e.message);});
    return ()=>ac.abort();
  },[date,revision,onExpired]);
  function reset(nextDate=date){setEditing(null);setForm({...EMPTY,date:nextDate});}
  function changeDate(v){setDate(v);setError('');setNotice('');reset(v);}
  function edit(r){setEditing(r.id);setForm({date:r.date,slot:r.slot,value:String(r.value)});setError('');setNotice('');document.getElementById('reading-value')?.focus();}
  async function remove(r){
    if(!window.confirm('Delete the '+slots[r.slot]+' reading for '+dateText(r.date)+'?'))return;
    setBusy(true);setError('');setNotice('');
    try{await api('/readings/'+encodeURIComponent(r.id),{method:'DELETE'});if(editing===r.id)reset();setNotice('Reading deleted.');refresh(n=>n+1);}
    catch(e){if(e.status===401)onExpired();else setError(e.message);}finally{setBusy(false);}
  }
  function field(e){setForm(old=>({...old,[e.target.name]:e.target.value}));}
  async function submit(e){
    e.preventDefault();setNotice('');setError('');
    if(!form.date)return setError('Please choose a reading date.');
    if(form.date>meta.today)return setError('Date cannot be in the future.');
    const value=form.value.trim();
    if(!value)return setError('Please enter a glucose value.');
    if(!/^\d+$/.test(value)||Number(value)<40||Number(value)>600)return setError('Value must be a whole number between 40 and 600 mg/dL.');
    setBusy(true);
    try{
      await api(editing?'/readings/'+encodeURIComponent(editing):'/readings',{method:editing?'PATCH':'POST',body:{...form,value:Number(value)}});
      setDate(form.date);reset(form.date);setNotice(editing?'Reading updated.':'Reading added.');refresh(n=>n+1);
    } catch(e){if(e.status===401)onExpired();else setError(e.message);}finally{setBusy(false);}
  }
  const active=report?.[period];
  return <main className="dashboard" id="main">
    <div className="dash-head"><div><p className="eyebrow">YOUR JOURNAL</p><h1>Glucose journal</h1><p className="muted">Welcome, {user.name}. Keep a record of your daily readings.</p></div>
      <label className="selected-date" htmlFor="selected-date">Selected date<input id="selected-date" type="date" max={meta.today} value={date} onChange={e=>changeDate(e.target.value)}/></label></div>
    <Status error={loadError}/>
    <div className="journal-grid">
      <section className="panel" aria-labelledby="reading-form-title"><p className="eyebrow">01 · LOG</p><h2 id="reading-form-title">{editing?'Edit reading':'Add a reading'}</h2><p className="muted">Record one reading per slot, up to four per day.</p>
        <form onSubmit={submit} noValidate>
          <label htmlFor="reading-date">Reading date<input id="reading-date" type="date" name="date" value={form.date} max={meta.today} onChange={field} required/></label>
          <label htmlFor="reading-slot">Time slot<select id="reading-slot" name="slot" value={form.slot} onChange={field}>{Object.entries(slots).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
          <label htmlFor="reading-value">Glucose value (mg/dL)<input id="reading-value" name="value" value={form.value} onChange={field} inputMode="numeric" required placeholder="Enter a whole number"/></label>
          <Status error={error} text={notice}/><div className="form-actions"><button className="primary" disabled={busy}>{busy?'Saving…':editing?'Save changes':'Add reading'}</button>{editing&&<button type="button" onClick={()=>{reset();setError('');}} disabled={busy}>Cancel</button>}</div>
        </form>
      </section>
      <section className="panel" aria-labelledby="list-title"><p className="eyebrow">02 · READINGS</p><h2 id="list-title">Daily readings</h2><p className="muted">{date?dateText(date):'Choose a date to see its readings.'}</p>
        {!date?null:readings?<ReadingList readings={readings} edit={edit} remove={remove} disabled={busy}/>:!loadError&&<p role="status">Loading readings…</p>}
      </section>
      <section className="panel reports" aria-labelledby="report-title"><p className="eyebrow">03 · REPORTS</p><h2 id="report-title">Reading summary</h2><div className="segmented" role="group" aria-label="Report period">{Object.entries(periods).map(([key,label])=><button key={key} aria-pressed={period===key} onClick={()=>setPeriod(key)}>{label}</button>)}</div>
      {active?<div aria-live="polite"><p className="muted report-date">{dateText(active.start)}{active.start!==active.end?' to '+dateText(active.end):''}</p>
        <dl className="metrics">{[['Highest',active.max],['Lowest',active.min],['Average',active.average],['Readings',active.count]].map(([label,val])=><div key={label}><dt>{label}</dt><dd>{label==='Readings'?val:val==null?'—':Number(val).toFixed(1)} {label!=='Readings'&& val!=null&&<small>mg/dL</small>}</dd></div>)}</dl>
        {active.count===0?<p className="empty">No readings in this period yet.</p>:period==='daily'&&<ReadingList readings={active.readings??[]}/>}
      </div>:!loadError&&<p role="status">{date?'Loading report…':'Choose a date to see a summary.'}</p>}
      </section>
    </div>
  </main>;
}
function App(){
  const [user,setUser]=useState(null),[meta,setMeta]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  const clearUser=React.useCallback(()=>setUser(null),[]);
  useEffect(()=>{
    const ac=new AbortController();
    Promise.all([api('/meta',{signal:ac.signal}),api('/auth/me',{signal:ac.signal}).catch(e=>{if(e.status===401)return null;throw e;})])
    .then(([m,a])=>{setMeta(m);setUser(a?.user??null);})
    .catch(e=>{if(e.name!=='AbortError')setError(e.message);}).finally(()=>{if(!ac.signal.aborted)setLoading(false);});
    return ()=>ac.abort();
  },[]);
  async function logout(){try{await api('/auth/logout',{method:'POST'});setError('');clearUser();}catch(e){if(e.status===401)clearUser();else setError(e.message);}}
  return <><a className="skip" href="#main">Skip to content</a><header><div className="header-inner">
    <span className="brand"><span className="brand-icon" aria-hidden="true"><svg width="25" height="25" viewBox="0 0 24 24" fill="none"><path d="M3 13h4l3-6 4 10 2-4h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span>Sweety</span>
    {user?<button type="button" onClick={logout}>Sign out</button>:<span className="header-note">Glucose journal</span>}
  </div></header>
  {error&&<div className="app-error"><Status error={error}/>{!meta&&<button onClick={()=>window.location.reload()}>Retry</button>}</div>}
  {loading?<main id="main" className="loading" role="status">Loading your journal…</main>:meta?(user?<Dashboard key={user.id} user={user} meta={meta} onExpired={clearUser}/>:<Auth onAuth={setUser}/>):null}
  <footer>Personal recordkeeping only. Not a medical advice tool.</footer></>;
}
createRoot(document.getElementById('root')).render(<App/>);
