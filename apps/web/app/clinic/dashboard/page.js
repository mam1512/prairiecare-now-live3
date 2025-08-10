'use client';
import { useState, useEffect } from 'react';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
export default function Dashboard(){
  const [data,setData]=useState(null); const [form,setForm]=useState({ date:new Date().toISOString().slice(0,10), startTime:'09:00', endTime:'12:00', durationMin:15 });
  const token = typeof window!=='undefined' ? localStorage.getItem('pcn_token') : null;
  useEffect(()=>{ refresh(); },[]);
  async function refresh(){ const r=await fetch(`${API}/v1/clinic/today`,{ headers:{ Authorization:`Bearer ${token}` }}); if(!r.ok) return; setData(await r.json()); }
  async function addSlots(){ await fetch(`${API}/v1/clinic/slots/bulk`,{ method:'POST', headers:{'Content-Type':'application/json', Authorization:`Bearer ${token}`}, body: JSON.stringify(form)}); await refresh(); }
  async function toggleQueue(open){ await fetch(`${API}/v1/clinic/queue/state`,{ method:'POST', headers:{'Content-Type':'application/json', Authorization:`Bearer ${token}`}, body: JSON.stringify({ open })}); await refresh(); }
  async function setPaused(paused){ await fetch(`${API}/v1/clinic/intake`,{ method:'POST', headers:{'Content-Type':'application/json', Authorization:`Bearer ${token}`}, body: JSON.stringify({ paused })}); await refresh(); }
  function exportCsv(){ window.open(`${API}/v1/clinic/export.csv`, '_blank'); }
  if(!token) return <div className="card">Please <a href="/clinic">sign in</a>.</div>;
  if(!data) return <div className="card">Loading…</div>;
  const { clinic, slots, queue } = data;
  return (<div className="card">
    <h2>{clinic.name} — Today</h2><div className="small">{clinic.address} • {clinic.city}</div>
    <div style={{display:'flex',gap:8,marginTop:12,flexWrap:'wrap'}}>
      <button className="queueBtn" onClick={()=>toggleQueue(true)}>Switch to Queue</button>
      <button className="slotBtn" onClick={()=>toggleQueue(false)}>Switch to Slots</button>
      <button className="queueBtn" onClick={()=>setPaused(!clinic.paused)}>{clinic.paused?'Resume intake':'Pause intake'}</button>
      <button className="primary" onClick={exportCsv}>Export CSV</button>
    </div>
    <h3 style={{marginTop:20}}>Add Slots</h3>
    <div className="row"><input className="input" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/>
    <input className="input" value={form.durationMin} onChange={e=>setForm({...form,durationMin:Number(e.target.value)||15})}/></div>
    <div className="row" style={{marginTop:8}}><input className="input" value={form.startTime} onChange={e=>setForm({...form,startTime:e.target.value})}/>
    <input className="input" value={form.endTime} onChange={e=>setForm({...form,endTime:e.target.value})}/></div>
    <div style={{marginTop:8}}><button className="primary" onClick={addSlots}>Generate & Save</button></div>
    <h3 style={{marginTop:24}}>Today’s Slots</h3><div className="small">Total: {slots.length}</div>
    <div style={{display:'grid',gap:6,gridTemplateColumns:'repeat(auto-fill,minmax(120px,1fr))',marginTop:8}}>
      {slots.map(s=>{ const t=new Date(s.startsAt||s.starts_at).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}); return <div key={s.id} className="slotBtn">{t} • {s.status}</div>; })}
    </div>
    <h3 style={{marginTop:24}}>Queue</h3><div className="small">Waiting: {queue.length}</div>
  </div>);
}
