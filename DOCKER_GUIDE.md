# Docker & Docker Compose — Complete Beginner-to-Production Guide

A standalone guide to understanding **Docker**, writing **Dockerfiles** from scratch without confusion, mastering **YAML** for `docker-compose.yml`, and pushing images to **AWS ECR**—using your **FocusList** (`frontend/` + `backend/`) app.

---

## Table of Contents
1. [Why Docker Exists (Images vs. Containers)](#1-why-docker-exists-images-vs-containers)
2. [Writing a `Dockerfile` (Every Instruction Explained)](#2-writing-a-dockerfile-every-instruction-explained)
3. [Layer Caching & `.dockerignore` (The #1 Speed & Security Trick)](#3-layer-caching--dockerignore)
4. [Multi-Stage Dockerfiles (React Frontend + Nginx in One Image)](#4-multi-stage-dockerfiles-react-frontend--nginx)
5. [Ports, Volumes & Networks](#5-ports-volumes--networks)
6. [YAML in 60 Seconds + `docker-compose.yml` (Express + Postgres)](#6-yaml-in-60-seconds--docker-composeyml)
7. [Essential Docker Commands & Debugging Cheat Sheet](#7-essential-docker-commands--debugging-cheat-sheet)

---

## 1. Why Docker Exists (Images vs. Containers)

Yesterday on EC2, you had to SSH into Ubuntu, run `apt update`, install Node, install npm packages, and pray Ubuntu had the right Node version. If you moved to another server, you'd repeat all of it.

**Docker** packages your code + exact runtime (`Node 22`) + OS libraries into one portable snapshot that runs identically on Windows, Mac, Linux, and AWS.

### The Only 3 Terms You Need
| Term | What It Is | Analogy |
| :--- | :--- | :--- |
| **`Dockerfile`** | A plain text recipe with step-by-step build instructions | A recipe card |
| **Image** | The frozen, read-only package produced by `docker build` | A Class in OOP / a `.zip` snapshot |
| **Container** | A live, running process created from an Image (`docker run`) | An Object in OOP (1 Image → many Containers) |

---

## 2. Writing a `Dockerfile` (Every Instruction Explained)

A `Dockerfile` has **no YAML, no JSON, and no curly braces**—just UPPERCASE commands executed from top to bottom.

### Example: `backend/Dockerfile` for FocusList
```dockerfile
# 1. FROM: Base image (Alpine Linux + Node 22 pre-installed, only ~50MB!)
FROM node:22-alpine

# 2. WORKDIR: Sets the active folder inside the container (creates it if missing)
WORKDIR /app

# 3. COPY package files FIRST so Docker can cache `npm ci` (see Section 3!)
COPY package*.json ./

# 4. RUN: Executes a shell command AT BUILD TIME (baked into the Image)
RUN npm ci --omit=dev

# 5. COPY the rest of your backend source code into /app
COPY . .

# 6. USER: Drop root privileges for security (official node images include a 'node' user)
USER node

# 7. EXPOSE: Documentation metadata stating the app listens on 4000
#    (NOTE: EXPOSE alone does NOT open the port on your laptop — `-p 4000:4000` does!)
EXPOSE 4000

# 8. CMD: The command executed AT RUNTIME when the container starts
CMD ["node", "server.js"]
```

### `RUN` vs. `CMD` (Don't Mix These Up!)
- **`RUN`** happens during **`docker build`** (installing dependencies, compiling TypeScript/Vite). There can be many `RUN` lines.
- **`CMD`** happens during **`docker run`** (starting your server). There should only be **one** `CMD` at the bottom.

### Build & Run It
```bash
cd backend
docker build -t focuslist-api .
docker run -d -p 4000:4000 --name my-api focuslist-api
```
Visit `http://localhost:4000/api/health`!

---

## 3. Layer Caching & `.dockerignore`

### Why We Copy `package*.json` Before `COPY . .`
Every line in a `Dockerfile` creates a **cached layer**. When you re-run `docker build`, Docker reuses unchanged layers from top to bottom—and the **first layer that changes invalidates every layer below it**:

- **Bad order:** `COPY . .` then `RUN npm ci` → Every time you edit 1 line in `server.js`, Docker re-downloads all 85 npm packages!
- **Good order:** `COPY package*.json ./` → `RUN npm ci` → `COPY . .` → Editing `server.js` reuses the cached `npm ci` layer and rebuilds in **< 1 second**!

### Always Add a `.dockerignore` File
Create `backend/.dockerignore` (same syntax as `.gitignore`):
```text
node_modules
.env
.env.*
*.db
todos.json
.git
```
Without `.dockerignore`, `COPY . .` copies your huge Windows `node_modules/` and secret `.env` straight into the Linux image!

---

## 4. Multi-Stage Dockerfiles (React Frontend + Nginx)

React needs Node + Vite to **build** `dist/`, but does **not** need Node to **serve** `dist/` in production—Nginx serves it in ~15MB of RAM!

A **Multi-Stage Dockerfile** uses **2 `FROM` statements**: Stage 1 builds the app, Stage 2 copies *only* `dist/` into a tiny Nginx image and throws Node + source code away:

```dockerfile
# ── Stage 1: Build React with Node ──
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_API_URL=http://localhost:4000
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# ── Stage 2: Serve static dist/ with tiny Nginx (~25MB total!) ──
FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

---

## 5. Ports, Volumes & Networks

1. **Port Mapping (`-p HOST:CONTAINER`)**
   - `-p 8080:4000` maps port `8080` on your laptop → port `4000` inside the container.
   - This lets you run 4 copies of the same container on ports `1111:4000`, `2222:4000`, `3333:4000`, `4444:4000` simultaneously!
2. **Environment Variables (`-e`)**
   - Pass runtime config without rebuilding the image:
     ```bash
     docker run -d -p 4000:4000 -e PORT=4000 -e FRONTEND_URL=http://localhost:5173 focuslist-api
     ```
3. **Volumes (`-v` — Persistent Data)**
   - Containers are **ephemeral**: if you delete a container, files saved inside it vanish!
   - **Volumes** store data (like Postgres tables or SQLite files) on the host disk outside the container so data survives restarts/deletions.
4. **Docker Networks (Why `localhost` Fails Between Containers!)**
   - Inside Container A, `localhost` means **Container A itself**, NOT your laptop and NOT Container B!
   - When two containers share a Docker Network (like in `docker-compose.yml`), they talk to each other using their **service name** as the hostname (e.g., `db:5432` instead of `localhost:5432`).

---

## 6. YAML in 60 Seconds + `docker-compose.yml`

`docker-compose.yml` is written in **YAML**—think of YAML as **JSON without `{ }`, `[ ]`, and quotes**:
- Use **2 spaces** for indentation (**NEVER press Tab**).
- Always put a space after `:` (`PORT: 4000`).
- `- ` starts an array item (`- "4000:4000"`).

### Example: `docker-compose.yml` (FocusList Backend + PostgreSQL 16)
```yaml
services:
  backend:                              # Service name (also its DNS hostname!)
    build: ./backend                    # Build from ./backend/Dockerfile
    ports:
      - "4000:4000"                     # Host 4000 -> Container 4000
    environment:
      PORT: 4000
      FRONTEND_URL: http://localhost:5173
      # Connects to the "db" service below over Docker's internal network:
      DATABASE_URL: postgresql://postgres:secret@db:5432/todos
    depends_on:
      db:
        condition: service_healthy      # Wait until Postgres is actually ready!
    restart: unless-stopped

  db:
    image: postgres:16-alpine           # Pull official Postgres image from Docker Hub
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: todos
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data # Persist DB data across restarts
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres -d todos"]
      interval: 5s
      timeout: 3s
      retries: 5

volumes:
  pgdata:                               # Declares the named volume used above
```

---

## 7. Essential Docker Commands & Debugging Cheat Sheet

### Everyday Commands
```bash
# Build & Run
docker build -t focuslist-api ./backend         # Build image
docker run -d -p 4000:4000 focuslist-api        # Run detached (-d)
docker ps                                       # Show running containers
docker ps -a                                    # Show ALL containers (including crashed!)

# Debugging
docker logs -f <container_id_or_name>           # Follow live console.log output
docker exec -it <container_id_or_name> sh       # Open an interactive shell inside container
docker inspect <container_id_or_name>           # Full JSON metadata (IP, env, mounts)

# Cleanup
docker stop <id> && docker rm <id>              # Stop & delete container
docker images                                   # List local images
docker rmi <image_name>                         # Delete image
docker system prune                             # Clean up unused stopped containers/cache

# Docker Compose
docker compose up --build -d                    # Build & start all services in background
docker compose logs -f backend                  # Tail logs for one service
docker compose down                             # Stop & remove containers/networks
docker compose down -v                          # Also wipe database volumes!
```

### Common Docker Gotchas
| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Container exits immediately (`Exited (1)`) | App crashed on startup | Run `docker logs <container_id>` to see the Node stack trace. |
| `ECONNREFUSED 127.0.0.1:5432` inside container | Used `localhost` instead of the Compose service name | Use `@db:5432` (the Compose service name) in `DATABASE_URL`. |
| Code edits don't show up | Forgot to rebuild the image | Run `docker compose up --build` (or `docker build` again). |
| Port already allocated (`0.0.0.0:4000`) | Local `npm run dev` or another container is already using `4000` | Stop the other process or map `-p 4001:4000`. |
