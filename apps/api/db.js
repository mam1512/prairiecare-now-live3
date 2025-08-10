import { Pool } from "pg";
import fs from "fs";
import path from "path";
import dayjs from "dayjs";
import { nanoid } from "nanoid";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

export async function migrate() {
  const sql = fs.readFileSync(path.join(process.cwd(), "migrations.sql"), "utf8");
  await pool.query(sql);
}

export async function seedSlotsIfEmpty() {
  const today = dayjs().startOf("day");
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM slots WHERE clinic_id='c1' AND starts_at >= $1 AND starts_at < $2",
    [today.toISOString(), today.add(1, "day").toISOString()]
  );
  if (rows[0].n > 0) return;
  const values = [];
  function pushRange(startHour, endHour) {
    for (let h = startHour; h < endHour; h++) {
      for (let m of [0, 20, 40]) {
        const start = today.hour(h).minute(m).second(0);
        values.push([nanoid(10), "c1", start.toISOString(), start.add(15,"minute").toISOString(), "open"]);
      }
    }
  }
  pushRange(9,12); pushRange(13,16);
  const text = `INSERT INTO slots (id, clinic_id, starts_at, ends_at, status) VALUES ` +
    values.map((_,i)=>`($${i*5+1},$${i*5+2},$${i*5+3},$${i*5+4},$${i*5+5})`).join(",");
  await pool.query(text, values.flat());
}

export const db = {
  upsertPatient: async (phone, healthHash) => 
    (await pool.query(
      `INSERT INTO patients (phone, health_hash)
       VALUES ($1,$2)
       ON CONFLICT (phone) DO UPDATE SET health_hash=EXCLUDED.health_hash
       RETURNING id, phone`,
      [phone, healthHash]
    )).rows[0],

  search: async (city, startIso, endIso) => {
    const clinics = (await pool.query(
      "SELECT * FROM clinics WHERE LOWER(city) LIKE LOWER($1)",
      [`%${city}%`]
    )).rows;
    const results = [];
    for (const c of clinics) {
      if (c.mode === "slot") {
        const slots = (await pool.query(
          `SELECT id, starts_at AS "startsAt" FROM slots
           WHERE clinic_id=$1 AND status='open' AND starts_at >= $2 AND starts_at < $3
           ORDER BY starts_at LIMIT 3`,
          [c.id, startIso, endIso]
        )).rows;
        results.push({ ...c, nextSlots: slots });
      } else {
        const waiting = (await pool.query(
          `SELECT COUNT(*)::int AS n FROM queue_entries WHERE clinic_id=$1 AND status='waiting'`,
          [c.id]
        )).rows[0].n;
        const low = waiting * c.avg_min, high = low + c.avg_min*2;
        results.push({ ...c, etaRange: [low, high] });
      }
    }
    return results;
  },

  bookSlotTx: async ({ clinicId, slotId, phone }) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const slotRes = await client.query(
        `SELECT * FROM slots WHERE id=$1 AND clinic_id=$2 FOR UPDATE`,
        [slotId, clinicId]
      );
      const slot = slotRes.rows[0];
      if (!slot || slot.status !== "open") throw new Error("slot_unavailable");
      await client.query(`UPDATE slots SET status='booked', phone=$1 WHERE id=$2`, [phone, slotId]);
      const id = nanoid(10);
      await client.query(
        `INSERT INTO bookings (id, clinic_id, slot_id, phone, status, starts_at)
         VALUES ($1,$2,$3,$4,'booked',$5)`,
        [id, clinicId, slotId, phone, slot.starts_at]
      );
      await client.query("COMMIT");
      return { id, startsAt: slot.starts_at };
    } catch (e) {
      await client.query("ROLLBACK"); throw e;
    } finally { client.release(); }
  },

  joinQueue: async ({ clinicId, phone }) => {
    const id = nanoid(10);
    await pool.query(
      `INSERT INTO queue_entries (id, clinic_id, phone, status) VALUES ($1,$2,$3,'waiting')`,
      [id, clinicId, phone]
    );
    return { id };
  },

  today: async (clinicId, startIso, endIso) => {
    const clinic = (await pool.query("SELECT * FROM clinics WHERE id=$1",[clinicId])).rows[0];
    const slots = (await pool.query(
      `SELECT * FROM slots WHERE clinic_id=$1 AND starts_at >= $2 AND starts_at < $3 ORDER BY starts_at`,
      [clinicId, startIso, endIso]
    )).rows;
    const queue = (await pool.query(
      `SELECT * FROM queue_entries WHERE clinic_id=$1 AND status='waiting' ORDER BY created_at`,
      [clinicId]
    )).rows;
    return { clinic, slots, queue };
  },

  addSlots: async (clinicId, dateISO, startHHMM, endHHMM, durationMin) => {
    const d = dayjs(dateISO);
    let cur = d.hour(+startHHMM.split(':')[0]).minute(+startHHMM.split(':')[1]).second(0);
    const end = d.hour(+endHHMM.split(':')[0]).minute(+endHHMM.split(':')[1]).second(0);
    const vals = [];
    while (cur.isBefore(end)) {
      vals.push([nanoid(10), clinicId, cur.toISOString(), cur.add(durationMin,"minute").toISOString(), 'open']);
      cur = cur.add(durationMin,"minute");
    }
    if (!vals.length) return 0;
    const text = `INSERT INTO slots (id, clinic_id, starts_at, ends_at, status) VALUES ` + 
      vals.map((_,i)=>`($${i*5+1},$${i*5+2},$${i*5+3},$${i*5+4},$${i*5+5})`).join(",");
    await pool.query(text, vals.flat());
    return vals.length;
  },

  setQueueMode: (clinicId, open) => pool.query(
    `UPDATE clinics SET mode=$2 WHERE id=$1`, [clinicId, open ? 'queue' : 'slot']
  ),
  setPaused: (clinicId, paused) => pool.query(
    `UPDATE clinics SET paused=$2 WHERE id=$1`, [clinicId, !!paused]
  ),
  exportToday: async (clinicId, startIso, endIso) =>
    (await pool.query(
      `SELECT starts_at, ends_at, status, phone FROM slots
       WHERE clinic_id=$1 AND starts_at >= $2 AND starts_at < $3 ORDER BY starts_at`,
      [clinicId, startIso, endIso]
    )).rows,
};