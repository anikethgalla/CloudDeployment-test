const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Pool } = require('pg');

async function initDb() {
  // 1. PostgreSQL mode (when DATABASE_URL is provided, e.g., AWS RDS)
  if (process.env.DATABASE_URL) {
    const isLocalPg =
      process.env.DATABASE_URL.includes('localhost') ||
      process.env.DATABASE_URL.includes('127.0.0.1');

    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: isLocalPg ? false : { rejectUnauthorized: false },
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS todos (
        id VARCHAR(64) PRIMARY KEY,
        title TEXT NOT NULL,
        priority VARCHAR(16) NOT NULL DEFAULT 'medium',
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    return {
      type: 'postgres',
      async getAll() {
        const { rows } = await pool.query(
          'SELECT id, title, priority, completed, created_at AS "createdAt" FROM todos ORDER BY completed ASC, created_at DESC'
        );
        return rows;
      },
      async create({ title, priority = 'medium' }) {
        const id = crypto.randomUUID();
        const { rows } = await pool.query(
          `INSERT INTO todos (id, title, priority, completed)
           VALUES ($1, $2, $3, FALSE)
           RETURNING id, title, priority, completed, created_at AS "createdAt"`,
          [id, title, priority]
        );
        return rows[0];
      },
      async update(id, fields) {
        const { rows: existing } = await pool.query('SELECT * FROM todos WHERE id = $1', [id]);
        if (!existing[0]) return null;
        const cur = existing[0];

        const nextTitle = fields.title !== undefined ? fields.title : cur.title;
        const nextPrio = fields.priority !== undefined ? fields.priority : cur.priority;
        const nextDone = fields.completed !== undefined ? Boolean(fields.completed) : cur.completed;

        const { rows } = await pool.query(
          `UPDATE todos
           SET title = $1, priority = $2, completed = $3
           WHERE id = $4
           RETURNING id, title, priority, completed, created_at AS "createdAt"`,
          [nextTitle, nextPrio, nextDone, id]
        );
        return rows[0];
      },
      async remove(id) {
        const res = await pool.query('DELETE FROM todos WHERE id = $1', [id]);
        return res.rowCount > 0;
      },
    };
  }

  // 2. Local SQLite mode (Node 22+ built-in node:sqlite, with JSON fallback for Node 18/20)
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(__dirname, 'todos.db'));
    db.exec(`
      CREATE TABLE IF NOT EXISTS todos (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'medium',
        completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
    `);

    return {
      type: 'sqlite',
      async getAll() {
        return db
          .prepare(
            'SELECT id, title, priority, completed, created_at FROM todos ORDER BY completed ASC, created_at DESC'
          )
          .all()
          .map((r) => ({
            id: r.id,
            title: r.title,
            priority: r.priority,
            completed: Boolean(r.completed),
            createdAt: r.created_at,
          }));
      },
      async create({ title, priority = 'medium' }) {
        const id = crypto.randomUUID();
        const createdAt = new Date().toISOString();
        db.prepare(
          'INSERT INTO todos (id, title, priority, completed, created_at) VALUES (?, ?, ?, 0, ?)'
        ).run(id, title, priority, createdAt);
        return { id, title, priority, completed: false, createdAt };
      },
      async update(id, fields) {
        const cur = db.prepare('SELECT * FROM todos WHERE id = ?').get(id);
        if (!cur) return null;
        const nextTitle = fields.title !== undefined ? fields.title : cur.title;
        const nextPrio = fields.priority !== undefined ? fields.priority : cur.priority;
        const nextDone =
          fields.completed !== undefined ? (fields.completed ? 1 : 0) : cur.completed;

        db.prepare('UPDATE todos SET title = ?, priority = ?, completed = ? WHERE id = ?').run(
          nextTitle,
          nextPrio,
          nextDone,
          id
        );
        return {
          id,
          title: nextTitle,
          priority: nextPrio,
          completed: Boolean(nextDone),
          createdAt: cur.created_at,
        };
      },
      async remove(id) {
        const res = db.prepare('DELETE FROM todos WHERE id = ?').run(id);
        return res.changes > 0;
      },
    };
  } catch {
    // Fallback for Node 18/20 where node:sqlite isn't present
    const file = path.join(__dirname, 'todos.json');
    const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);
    const write = (data) => fs.writeFileSync(file, JSON.stringify(data, null, 2));

    return {
      type: 'json',
      async getAll() {
        return read();
      },
      async create({ title, priority = 'medium' }) {
        const items = read();
        const item = {
          id: crypto.randomUUID(),
          title,
          priority,
          completed: false,
          createdAt: new Date().toISOString(),
        };
        items.unshift(item);
        write(items);
        return item;
      },
      async update(id, fields) {
        const items = read();
        const idx = items.findIndex((t) => t.id === id);
        if (idx === -1) return null;
        items[idx] = { ...items[idx], ...fields };
        write(items);
        return items[idx];
      },
      async remove(id) {
        const items = read();
        const next = items.filter((t) => t.id !== id);
        if (next.length === items.length) return false;
        write(next);
        return true;
      },
    };
  }
}

module.exports = { initDb };
