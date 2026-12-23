# FocusList — Raw Frontend + Backend App (For AWS Practice)

A clean, un-containerized full-stack To-Do app split into two separate projects so you can practice deploying a real frontend and backend to AWS from scratch:

- **`backend/`** — Node.js + Express REST API (`http://localhost:4000`)
- **`frontend/`** — React + Vite SPA (`http://localhost:5173`)

No pre-made `Dockerfile`s, Nginx configs, or deployment scripts are included—follow **[AWS_LEARNING_GUIDE.md](./AWS_LEARNING_GUIDE.md)** to write and configure everything yourself.

---

## Run Locally

Open **two terminals**:

**Terminal 1 — Backend (`port 4000`)**
```bash
cd backend
npm install
npm run dev
```

**Terminal 2 — Frontend (`port 5173`)**
```bash
cd frontend
npm install
npm run dev
```

Then open **http://localhost:5173**.
