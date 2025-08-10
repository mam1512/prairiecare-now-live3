import express from "express";
import cors from "cors";
import dayjs from "dayjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import twilio from "twilio";
import Papa from "papaparse";
import { db, migrate, seedSlotsIfEmpty } from "./db.js";

const app = express();
const PORT = process.env.PORT || 3001;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:3000";
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";

const TW_SID = process.env.TWILIO_ACCOUNT_SID;
const TW_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TW_FROM = process.env.TWILIO_FROM;
const canSendSms = TW_SID && TW_TOKEN && TW_FROM;
const tclient = canSendSms ? twilio(TW_SID, TW_TOKEN) : null;

app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// In-memory OTP + clinic user (demo)
const otp = new Map(); // phone -> { code, expiresAt }
const verified = new Set();
const users = [{ id:'u1', email:'mamehdi1512@gmail.com', password:'12345', clinicId:'c1' }];

function normalizeHCN(hcn){ return String(hcn || '').replace(/[^0-9]/g, ''); }
function validHCN(hcn){ return /^[0-9]{9,12}$/.test(hcn); }
function hashHCN(hcn){ return crypto.createHash('sha256').update(hcn).digest('hex'); }
function sendSms(to, body){ if (tclient) return tclient.messages.create({ to, from: TW_FROM, body }); console.log(`[SMS->${to}] ${body}`); return Promise.resolve(); }

app.get("/health", (req,res)=>res.json({ok:true}));

// Signup + OTP
app.post("/v1/patients/signup", async (req,res)=>{
  const { phone, healthcard } = req.body || {};
  if (!phone || !healthcard) return res.status(400).json({ error:"missing_fields" });
  const h = normalizeHCN(healthcard);
  if (!validHCN(h)) return res.status(400).json({ error:"invalid_healthcard_format"});
  try{
    await db.upsertPatient(phone, hashHCN(h));
    const code = ('' + Math.floor(100000 + Math.random() * 900000)).slice(-6);
    const expiresAt = dayjs().add(5, "minute").toISOString();
    otp.set(phone, { code, expiresAt });
    await sendSms(phone, `PrairieCare Now code: ${code}`);
    res.json({ ok:true, message:"code_sent" });
  }catch(e){ console.error(e); res.status(500).json({ error:"db_error" }); }
});

app.post("/v1/patients/verify/confirm", (req,res)=>{
  const { phone, code } = req.body || {};
  const rec = otp.get(phone);
  if (!rec) return res.status(400).json({ error:"no_code" });
  if (dayjs().isAfter(dayjs(rec.expiresAt))) return res.status(400).json({ error:"expired" });
  if (rec.code !== code) return res.status(400).json({ error:"invalid" });
  otp.delete(phone); verified.add(phone);
  const token = jwt.sign({ sub: phone, typ:'patient' }, 'patient-token-dev', { expiresIn:'12h' });
  res.json({ ok:true, token });
});

// Search
app.get("/v1/search", async (req,res)=>{
  const { city='', date='today' } = req.query;
  const base = dayjs().startOf('day');
  try{
    const results = await db.search(String(city), base.toISOString(), base.add(1,'day').toISOString());
    res.json({ results });
  }catch(e){ console.error(e); res.status(500).json({ error:"db_error" }); }
});

// Book / Join queue
app.post("/v1/book", async (req,res)=>{
  const { type, clinicId, slotId, phone } = req.body || {};
  if (!clinicId || !type || !phone) return res.status(400).json({ error:"missing_fields" });
  if (!verified.has(phone)) return res.status(401).json({ error:"phone_not_verified" });
  try{
    if (type === 'slot') {
      const b = await db.bookSlotTx({ clinicId, slotId, phone });
      const msUntil = dayjs(b.startsAt).subtract(60, "minute").diff(dayjs(), "millisecond");
      if (msUntil > 0) setTimeout(()=>sendSms(phone, `Reminder: PrairieCare Now at ${dayjs(b.startsAt).format("h:mm A")}. Reply Y to keep, N to cancel.`), Math.min(msUntil, 60*60*1000));
      res.json({ ok:true, booking: { id: b.id, clinicId, slotId, phone, startsAt: b.startsAt, status:'booked' } });
    } else {
      const q = await db.joinQueue({ clinicId, phone });
      res.json({ ok:true, queueEntry: { id: q.id, clinicId, status:'waiting' } });
    }
  }catch(e){
    if (e.message === 'slot_unavailable') return res.status(409).json({ error:'slot_unavailable' });
    console.error(e); res.status(500).json({ error:"db_error" });
  }
});

// Clinic portal
function auth(req,res,next){ const h=req.headers.authorization||""; const t=h.startsWith("Bearer ")?h.slice(7):null; if(!t) return res.status(401).json({error:"no_token"}); try{ req.user=jwt.verify(t, JWT_SECRET); next(); }catch{ return res.status(401).json({error:"invalid_token"});} }
app.post("/v1/clinic/login",(req,res)=>{const {email,password}=req.body||{}; const u = [{ id:'u1', email:'mamehdi1512@gmail.com', password:'12345', clinicId:'c1' }].find(x=>x.email===email&&x.password===password); if(!u) return res.status(401).json({error:"invalid_credentials"}); const tok=jwt.sign({uid:u.id, clinicId:u.clinicId, email:u.email}, JWT_SECRET, {expiresIn:"8h"}); res.json({token:tok});});
app.get("/v1/clinic/today", auth, async (req,res)=>{const s=dayjs().startOf('day'); const e=s.add(1,'day'); try{const d=await db.today(req.user.clinicId, s.toISOString(), e.toISOString()); res.json(d);}catch(e){console.error(e);res.status(500).json({error:"db_error"});} });
app.post("/v1/clinic/slots/bulk", auth, async (req,res)=>{const {date,startTime,endTime,durationMin=15}=req.body||{}; try{const n=await db.addSlots(req.user.clinicId, date, startTime, endTime, durationMin); res.json({ok:true, created:n});}catch(e){console.error(e);res.status(500).json({error:"db_error"});} });
app.post("/v1/clinic/queue/state", auth, async (req,res)=>{const {open}=req.body||{}; try{await db.setQueueMode(req.user.clinicId, open); res.json({ok:true});}catch(e){console.error(e);res.status(500).json({error:"db_error"});} });
app.post("/v1/clinic/intake", auth, async (req,res)=>{const {paused}=req.body||{}; try{await db.setPaused(req.user.clinicId, paused); res.json({ok:true});}catch(e){console.error(e);res.status(500).json({error:"db_error"});} });
app.get("/v1/clinic/export.csv", auth, async (req,res)=>{const s=dayjs().startOf('day'); const e=s.add(1,'day'); try{const rows=await db.exportToday(req.user.clinicId, s.toISOString(), e.toISOString()); const csv=Papa.unparse(rows); res.setHeader("Content-Type","text/csv"); res.setHeader("Content-Disposition","attachment; filename=today.csv"); res.send(csv);}catch(e){console.error(e);res.status(500).json({error:"db_error"});} });

app.listen(PORT, async ()=>{
  console.log(`API running on http://localhost:${PORT}`);
  if (process.env.DATABASE_URL) {
    try { await migrate(); await seedSlotsIfEmpty(); console.log("DB ready ✅"); }
    catch(e){ console.error("DB init failed:", e.message); }
  } else {
    console.warn("DATABASE_URL not set. Postgres features disabled.");
  }
});
