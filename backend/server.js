require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { initDb } = require('./db');

const PORT = Number(process.env.PORT) || 4000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

async function start() {
  const db = await initDb();
  const app = express();

  app.use(
    cors({
      origin: FRONTEND_URL === '*' ? '*' : FRONTEND_URL.split(',').map((s) => s.trim()),
    })
  );
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, db: db.type });
  });

  app.get('/api/todos', async (_req, res, next) => {
    try {
      const todos = await db.getAll();
      res.json(todos);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/todos', async (req, res, next) => {
    try {
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      if (!title) {
        return res.status(400).json({ error: 'Title is required' });
      }
      const priority = ['low', 'medium', 'high'].includes(req.body?.priority)
        ? req.body.priority
        : 'medium';

      const todo = await db.create({ title, priority });
      res.status(201).json(todo);
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/todos/:id', async (req, res, next) => {
    try {
      const updates = {};
      if (typeof req.body?.title === 'string') {
        const t = req.body.title.trim();
        if (!t) return res.status(400).json({ error: 'Title cannot be empty' });
        updates.title = t;
      }
      if (typeof req.body?.completed === 'boolean') {
        updates.completed = req.body.completed;
      }
      if (['low', 'medium', 'high'].includes(req.body?.priority)) {
        updates.priority = req.body.priority;
      }

      const updated = await db.update(req.params.id, updates);
      if (!updated) return res.status(404).json({ error: 'Todo not found' });
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/todos/:id', async (req, res, next) => {
    try {
      const deleted = await db.remove(req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Todo not found' });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  app.listen(PORT, () => {
    console.log(`Backend API listening on http://localhost:${PORT} (DB: ${db.type})`);
    console.log(`Allowed CORS origin(s): ${FRONTEND_URL}`);
  });
}

start().catch((err) => {
  console.error('Failed to start backend:', err);
  process.exit(1);
});
