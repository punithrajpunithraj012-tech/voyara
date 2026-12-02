
import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import db from '../db.js';
import { requireAuth, parse, wrap } from '../auth.js';

const r = Router();
r.use(requireAuth);

const idOf = (req) => parse(z.coerce.number().int().positive(), req.params.id);

const tripSchema = z.object({
  title: z.string().trim().min(1).max(120),
  destination: z.string().trim().min(1).max(120),
  itinerary: z.record(z.unknown()).refine((value) => JSON.stringify(value).length <= 100000, 'Itinerary is too large.')
});

const tripOut = (t) => ({
  id: t.id,
  title: t.title,
  destination: t.destination,
  createdAt: t.created_at,
  itinerary: JSON.parse(t.itinerary)
});

// ---- Trips ----

r.get('/trips', wrap(async (req, res) => {
  const result = await db.query(
    'SELECT * FROM trips WHERE user_id=$1 ORDER BY id DESC',
    [req.userId]
  );
  res.json({ trips: result.rows.map(tripOut) });
}));

r.post('/trips', wrap(async (req, res) => {
  const d = parse(tripSchema, req.body);
  const result = await db.query(
    'INSERT INTO trips (user_id,title,destination,itinerary) VALUES ($1,$2,$3,$4) RETURNING *',
    [req.userId, d.title, d.destination, JSON.stringify(d.itinerary)]
  );
  res.status(201).json({ trip: tripOut(result.rows[0]) });
}));

r.put('/trips/:id', wrap(async (req, res) => {
  const d = parse(tripSchema, req.body);
  const result = await db.query(
    'UPDATE trips SET title=$1,destination=$2,itinerary=$3 WHERE id=$4 AND user_id=$5 RETURNING *',
    [d.title, d.destination, JSON.stringify(d.itinerary), idOf(req), req.userId]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Trip not found.' });
  res.json({ trip: tripOut(result.rows[0]) });
}));

r.delete('/trips/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM trips WHERE id=$1 AND user_id=$2', [idOf(req), req.userId]);
  res.json({ ok: true });
}));

// ---- Expenses ----

const expSchema = z.object({
  title: z.string().trim().min(1).max(100),
  amount: z.coerce.number().positive().max(1e9),
  category: z.string().trim().max(30).default('Other'),
  tripId: z.coerce.number().int().positive().nullable().optional()
});

r.get('/expenses', wrap(async (req, res) => {
  const result = await db.query(
    'SELECT id,title,amount,category,spent_on AS date,trip_id AS "tripId" FROM expenses WHERE user_id=$1 ORDER BY id DESC',
    [req.userId]
  );
  res.json({ expenses: result.rows });
}));

r.post('/expenses', wrap(async (req, res) => {
  const d = parse(expSchema, req.body);
  if (d.tripId != null) {
    const trip = await db.query('SELECT 1 FROM trips WHERE id=$1 AND user_id=$2', [d.tripId, req.userId]);
    if (!trip.rowCount) return res.status(404).json({ error: 'Trip not found in your account.' });
  }
  const result = await db.query(
    'INSERT INTO expenses (user_id,trip_id,title,amount,category) VALUES ($1,$2,$3,$4,$5) RETURNING id,title,amount,category,spent_on AS date,trip_id AS "tripId"',
    [req.userId, d.tripId ?? null, d.title, d.amount, d.category]
  );
  res.status(201).json({ expense: result.rows[0] });
}));

r.delete('/expenses/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM expenses WHERE id=$1 AND user_id=$2', [idOf(req), req.userId]);
  res.json({ ok: true });
}));

// ---- Packing ----

r.get('/packing', wrap(async (req, res) => {
  const result = await db.query(
    'SELECT id,item,checked FROM packing_items WHERE user_id=$1 ORDER BY id',
    [req.userId]
  );
  res.json({
    items: result.rows.map((i) => ({ ...i, checked: !!i.checked }))
  });
}));

r.post('/packing', wrap(async (req, res) => {
  const { items } = parse(
    z.object({ items: z.array(z.string().trim().min(1).max(80)).min(1).max(60) }),
    req.body
  );

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const item of items) {
      await client.query(
        'INSERT INTO packing_items (user_id,item) VALUES ($1,$2)',
        [req.userId, item]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  res.status(201).json({ ok: true });
}));

r.patch('/packing/:id', wrap(async (req, res) => {
  const { checked } = parse(z.object({ checked: z.boolean() }), req.body);
  await db.query(
    'UPDATE packing_items SET checked=$1 WHERE id=$2 AND user_id=$3',
    [checked ? 1 : 0, idOf(req), req.userId]
  );
  res.json({ ok: true });
}));

r.delete('/packing/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM packing_items WHERE id=$1 AND user_id=$2', [idOf(req), req.userId]);
  res.json({ ok: true });
}));

// ---- Reminders ----

r.get('/reminders', wrap(async (req, res) => {
  const result = await db.query(
    'SELECT id,title,remind_on AS date,done FROM reminders WHERE user_id=$1 ORDER BY remind_on',
    [req.userId]
  );
  res.json({
    reminders: result.rows.map((x) => ({ ...x, done: !!x.done }))
  });
}));

r.post('/reminders', wrap(async (req, res) => {
  const d = parse(
    z.object({
      title: z.string().trim().min(1).max(120),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use YYYY-MM-DD')
    }),
    req.body
  );
  await db.query(
    'INSERT INTO reminders (user_id,title,remind_on) VALUES ($1,$2,$3)',
    [req.userId, d.title, d.date]
  );
  res.status(201).json({ ok: true });
}));

r.patch('/reminders/:id', wrap(async (req, res) => {
  const { done } = parse(z.object({ done: z.boolean() }), req.body);
  await db.query(
    'UPDATE reminders SET done=$1 WHERE id=$2 AND user_id=$3',
    [done ? 1 : 0, idOf(req), req.userId]
  );
  res.json({ ok: true });
}));

r.delete('/reminders/:id', wrap(async (req, res) => {
  await db.query('DELETE FROM reminders WHERE id=$1 AND user_id=$2', [idOf(req), req.userId]);
  res.json({ ok: true });
}));

// ---- Timetable (personal and shared group/team schedules) ----

const timetableSchema = z.object({
  title: z.string().trim().min(1).max(120),
  details: z.string().trim().max(500).default(''),
  category: z.enum(['class', 'meeting', 'task', 'event', 'personal']).default('task'),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  groupId: z.coerce.number().int().positive().nullable().optional().default(null)
}).refine((d) => new Date(d.endsAt) > new Date(d.startsAt), {
  message: 'End time must be after start time.',
  path: ['endsAt']
});

const timetableOut = (e) => ({
  id: e.id,
  title: e.title,
  details: e.details,
  category: e.category,
  startsAt: e.starts_at,
  endsAt: e.ends_at,
  groupId: e.group_id,
  createdBy: e.user_id
});

r.get('/timetable', wrap(async (req, res) => {
  const result = await db.query(
    `SELECT e.* FROM timetable_events e
     LEFT JOIN group_members gm ON gm.group_id=e.group_id AND gm.user_id=$1
     WHERE (e.group_id IS NULL AND e.user_id=$1) OR gm.user_id=$1
     ORDER BY e.starts_at ASC LIMIT 500`,
    [req.userId]
  );
  res.json({ events: result.rows.map(timetableOut) });
}));

r.post('/timetable', wrap(async (req, res) => {
  const d = parse(timetableSchema, req.body);
  if (d.groupId) {
    const member = await memberOf(d.groupId, req.userId);
    if (!member) return res.status(403).json({ error: 'Join that group before adding a shared schedule item.' });
  }
  const result = await db.query(
    `INSERT INTO timetable_events (user_id,group_id,title,details,category,starts_at,ends_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.userId, d.groupId, d.title, d.details, d.category, d.startsAt, d.endsAt]
  );
  res.status(201).json({ event: timetableOut(result.rows[0]) });
}));

r.put('/timetable/:id', wrap(async (req, res) => {
  const d = parse(timetableSchema, req.body);
  if (d.groupId && !(await memberOf(d.groupId, req.userId))) {
    return res.status(403).json({ error: 'Join that group before editing its schedule.' });
  }
  const result = await db.query(
    `UPDATE timetable_events e SET group_id=$1,title=$2,details=$3,category=$4,starts_at=$5,ends_at=$6
     WHERE e.id=$7 AND (
       (e.group_id IS NULL AND e.user_id=$8) OR
       EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id=e.group_id AND gm.user_id=$8)
     ) RETURNING e.*`,
    [d.groupId, d.title, d.details, d.category, d.startsAt, d.endsAt, idOf(req), req.userId]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Timetable item not found.' });
  res.json({ event: timetableOut(result.rows[0]) });
}));

r.delete('/timetable/:id', wrap(async (req, res) => {
  const result = await db.query(
    `DELETE FROM timetable_events e WHERE e.id=$1 AND (
       (e.group_id IS NULL AND e.user_id=$2) OR
       EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id=e.group_id AND gm.user_id=$2)
     ) RETURNING e.id`,
    [idOf(req), req.userId]
  );
  if (!result.rowCount) return res.status(404).json({ error: 'Timetable item not found.' });
  res.json({ ok: true });
}));

// ---- Groups ----

const groupOut = (g, userId) => ({
  id: g.id,
  name: g.name,
  code: g.code,
  isOwner: String(g.owner_id) === String(userId),
  data: JSON.parse(g.data)
});

const memberOf = async (gid, uid) => {
  const result = await db.query(
    'SELECT 1 FROM group_members WHERE group_id=$1 AND user_id=$2',
    [gid, uid]
  );
  return result.rowCount > 0;
};

r.get('/groups', wrap(async (req, res) => {
  const result = await db.query(
    'SELECT g.* FROM groups_ g JOIN group_members m ON m.group_id=g.id WHERE m.user_id=$1 ORDER BY g.id DESC',
    [req.userId]
  );
  res.json({ groups: result.rows.map((group) => groupOut(group, req.userId)) });
}));

r.post('/groups', wrap(async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
  const code = crypto.randomBytes(12).toString('hex').toUpperCase();

  const userResult = await db.query('SELECT name FROM users WHERE id=$1', [req.userId]);
  if (!userResult.rows[0]) return res.status(401).json({ error: 'Account not found.' });

  const data = { members: [userResult.rows[0].name], options: [], expenses: [], itinerary: null };

  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const groupResult = await client.query(
      'INSERT INTO groups_ (owner_id,name,code,data) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.userId, name, code, JSON.stringify(data)]
    );
    const group = groupResult.rows[0];

    await client.query(
      'INSERT INTO group_members (group_id,user_id) VALUES ($1,$2)',
      [group.id, req.userId]
    );
    await client.query('COMMIT');
    res.status(201).json({ group: groupOut(group, req.userId) });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

r.post('/groups/join', wrap(async (req, res) => {
  const { code } = parse(
    z.object({ code: z.string().trim().toUpperCase().regex(/^(?:[A-F0-9]{6}|[A-F0-9]{24})$/, 'Enter a valid group invitation code.') }),
    req.body
  );

  const groupResult = await db.query('SELECT * FROM groups_ WHERE code=$1', [code]);
  const g = groupResult.rows[0];
  if (!g) return res.status(404).json({ error: 'No group found with that code.' });

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const membership = await client.query(
      'SELECT 1 FROM group_members WHERE group_id=$1 AND user_id=$2',
      [g.id, req.userId]
    );

    if (!membership.rowCount) {
      await client.query(
        'INSERT INTO group_members (group_id,user_id) VALUES ($1,$2)',
        [g.id, req.userId]
      );

      const userResult = await client.query('SELECT name FROM users WHERE id=$1', [req.userId]);
      const data = JSON.parse(g.data);
      const me = userResult.rows[0]?.name;

      if (me && !data.members.includes(me)) data.members.push(me);

      await client.query(
        'UPDATE groups_ SET data=$1 WHERE id=$2',
        [JSON.stringify(data), g.id]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const updated = await db.query('SELECT * FROM groups_ WHERE id=$1', [g.id]);
  res.json({ group: groupOut(updated.rows[0], req.userId) });
}));

r.post('/groups/:id/vote', wrap(async (req, res) => {
  const id = idOf(req);
  const { optionIndex } = parse(z.object({ optionIndex: z.number().int().min(0).max(19) }), req.body);
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const membership = await client.query(
      'SELECT 1 FROM group_members WHERE group_id=$1 AND user_id=$2',
      [id, req.userId]
    );
    if (!membership.rowCount) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Join this group before voting.' });
    }
    const selected = await client.query('SELECT data FROM groups_ WHERE id=$1 FOR UPDATE', [id]);
    if (!selected.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Group not found.' });
    }
    const user = await client.query('SELECT name FROM users WHERE id=$1', [req.userId]);
    const data = JSON.parse(selected.rows[0].data);
    if (!data.options?.[optionIndex]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'That destination option no longer exists.' });
    }
    const voter = user.rows[0].name;
    data.options.forEach((option) => { option.votes = (option.votes || []).filter((name) => name !== voter); });
    data.options[optionIndex].votes.push(voter);
    const updated = await client.query('UPDATE groups_ SET data=$1 WHERE id=$2 RETURNING *', [JSON.stringify(data), id]);
    await client.query('COMMIT');
    res.json({ group: groupOut(updated.rows[0], req.userId) });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

r.put('/groups/:id', wrap(async (req, res) => {
  const id = idOf(req);

  const owner = await db.query('SELECT 1 FROM groups_ WHERE id=$1 AND owner_id=$2', [id, req.userId]);
  if (!owner.rowCount) return res.status(403).json({ error: 'Only the group owner can change shared group data.' });

  const data = parse(
    z.object({
      members: z.array(z.string().trim().min(1).max(40)).max(30),
      options: z.array(
        z.object({ name: z.string().max(80), votes: z.array(z.string()).max(30) })
      ).max(20),
      expenses: z.array(
        z.object({ desc: z.string().max(80), amount: z.number().positive(), paidBy: z.string().max(40) })
      ).max(200),
      itinerary: z.any().optional()
    }),
    req.body
  );

  const result = await db.query(
    'UPDATE groups_ SET data=$1 WHERE id=$2 RETURNING *',
    [JSON.stringify(data), id]
  );

  if (!result.rows[0]) return res.status(404).json({ error: 'Group not found.' });
  res.json({ group: groupOut(result.rows[0]) });
}));

export default r;
