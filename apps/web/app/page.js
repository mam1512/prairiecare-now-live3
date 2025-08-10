'use client';
import { useState } from 'react';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function Home() {
  const [city, setCity] = useState('Saskatoon');
  const [date, setDate] = useState('today');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [selection, setSelection] = useState(null);
  const [phone, setPhone] = useState('');
  const [hcn, setHcn] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [stepMsg, setStepMsg] = useState('');

  async function search() {
    try { setLoading(true); setResults([]);
      const r = await fetch(`${API}/v1/search?city=${encodeURIComponent(city)}&date=${date}`);
      const j = await r.json(); setResults(j.results || []);
    } finally { setLoading(false); }
  }
  function openModal(sel){ setSelection(sel); setShowModal(true); setPhone(''); setHcn(''); setCode(''); setCodeSent(false); setStepMsg(''); }

  async function sendCode() {
    if (!phone || !hcn) { alert('Enter phone and health card number'); return; }
    const r = await fetch(`${API}/v1/patients/signup`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ phone, healthcard: hcn })});
    const j = await r.json();
    if (r.ok) { setCodeSent(true); setStepMsg('Code sent. Check SMS (or API console).'); } else { alert(j.error || 'Failed to send code'); }
  }
  async function confirmCode() {
    const r = await fetch(`${API}/v1/patients/verify/confirm`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ phone, code })});
    const j = await r.json();
    if (!r.ok) { alert(j.error || 'Invalid code'); return; }
    setStepMsg('Verified! Completing booking…'); await completeBooking();
  }
  async function completeBooking() {
    const r = await fetch(`${API}/v1/book`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ...selection, phone })});
    const j = await r.json();
    if (r.ok) { alert(selection.type==='slot' ? 'Booked!' : 'Joined queue!'); setShowModal(false); } else { alert(j.error || 'Failed'); }
  }

  return (<div>
    <h1 className="title">PrairieCare Now</h1>
    <p className="subtitle">Find same-day care. Sign up with your health card & verify your phone to book.</p>
    <div className="card searchCard">
      <div className="row">
        <input className="input" value={city} onChange={e=>setCity(e.target.value)} placeholder="City or postal code" />
        <select className="input" value={date} onChange={e=>setDate(e.target.value)}>
          <option value="today">Today</option><option value="tomorrow">Tomorrow</option>
        </select>
      </div>
      <div style={{marginTop:12}}><button className="primary" onClick={search} disabled={loading}>{loading?'Searching…':'Find care'}</button></div>
    </div>
    <div className="list">{results.map(c=>(<div key={c.id} className="card">
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
        <div><strong>{c.name}</strong><div className="small">{c.address} • {c.city}</div></div>
        <span className="rightTag">{c.mode==='slot'?'Slots':'Queue'}</span>
      </div>
      {c.mode==='slot'?<div style={{marginTop:10,display:'flex',gap:8,flexWrap:'wrap'}}>
        {c.nextSlots?.length?c.nextSlots.map(s=>{const d=new Date(s.startsAt);const label=d.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});return <button className="slotBtn" key={s.id} onClick={()=>openModal({ type:'slot', clinicId:c.id, slotId:s.id })}>{label}</button>; }):<div className="small">No open times</div>}
      </div>:<div style={{marginTop:10}}><div className="small">ETA now: ~{c.etaRange?.[0]}–{c.etaRange?.[1]} min</div><button className="queueBtn" onClick={()=>openModal({ type:'queue', clinicId:c.id })} style={{marginTop:8}}>Join queue</button></div>}
    </div>))}</div>

    {showModal && (<div className="modal" onClick={e=>{ if(e.target===e.currentTarget) setShowModal(false); }}>
      <div className="modalCard"><h3>{selection?.type==='slot'?'Confirm booking':'Join queue'}</h3>
        <div className="small">Enter your Saskatchewan Health Card and phone. We'll text you a code.</div>
        <div style={{display:'grid',gap:10,marginTop:10}}>
          <input className="input" placeholder="Health card (digits only)" value={hcn} onChange={e=>setHcn(e.target.value)} />
          <input className="input" placeholder="+1XXXXXXXXXX" value={phone} onChange={e=>setPhone(e.target.value)} />
          {!codeSent ? (<button className="primary" onClick={sendCode}>Send code</button>) : (<>
            <input className="input" placeholder="6-digit code" value={code} onChange={e=>setCode(e.target.value)} />
            <button className="primary" onClick={confirmCode}>Confirm & finish</button>
          </>)}
          {stepMsg && <div className="small">{stepMsg}</div>}
        </div>
      </div></div>)}
  </div>);
}
