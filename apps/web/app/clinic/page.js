'use client';
import { useState } from 'react';
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
export default function ClinicLogin(){
  const [email, setEmail] = useState('mamehdi1512@gmail.com');
  const [password, setPassword] = useState('12345');
  const [err,setErr]=useState('');
  async function login(e){ e.preventDefault(); setErr('');
    const r = await fetch(`${API}/v1/clinic/login`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ email, password })});
    const j = await r.json(); if(!r.ok){ setErr(j.error||'Login failed'); return; }
    localStorage.setItem('pcn_token', j.token); window.location.href='/clinic/dashboard';
  }
  return (<div className="card" style={{maxWidth:480}}><h2>Clinic Portal</h2><p className="small">Sign in to manage today’s capacity.</p>
    <form onSubmit={login}><div style={{display:'grid',gap:10}}>
      <input className="input" value={email} onChange={e=>setEmail(e.target.value)} />
      <input className="input" value={password} onChange={e=>setPassword(e.target.value)} type="password" />
      <button className="primary" type="submit">Sign in</button>
      {err && <div className="small" style={{color:'#ffb3b3'}}>{String(err)}</div>}
    </div></form></div>);
}
