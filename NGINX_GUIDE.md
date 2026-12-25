# Complete NGINX Guide (1-Hour Course Companion & Production Reference)

> **Source Course:** [NGINX Tutorial for Beginners — Laith Harb (freeCodeCamp)](https://www.youtube.com/watch?v=9t9Mp0BGnyI) (~51 min)
> This guide distills the entire course—every concept, config snippet, debugging lesson, and lab—plus Ubuntu/AWS production notes so you can both **study it** and **use it as a daily reference**.

---

## Table of Contents
1. [00:00 — What Is NGINX? (Web Server, Reverse Proxy, Load Balancer, SSL)](#1-what-is-nginx-0000)
2. [08:18 — Installing NGINX & Config Locations](#2-installing-nginx--config-locations-0818)
3. [11:11 — Core Terminology: Directives vs. Contexts](#3-core-terminology-directives-vs-contexts-1111)
4. [13:16 — Serving Static Content (`root`)](#4-serving-static-content-1316)
5. [17:34 — MIME Types (`Content-Type` & `include mime.types`)](#5-mime-types-1734)
6. [22:48 — The `location` Context (`root` vs `alias`, `try_files`, Regex)](#6-the-location-context-2248)
7. [33:16 — Redirects (`return`) vs. Rewrites (`rewrite`)](#7-redirects-vs-rewrites-3316)
8. [37:53 — NGINX as a Load Balancer (`upstream` + `proxy_pass` + Docker Lab)](#8-nginx-as-a-load-balancer-3753)
9. [Bonus — AWS / Ubuntu EC2 Production Reference & Debug Cheat Sheet](#9-aws--ubuntu-ec2-production-reference--debug-cheat-sheet)

---

## 1. What Is NGINX? (`00:00`)

**NGINX** is an open-source high-performance **web server** and **reverse proxy** used for:
- Serving static files (HTML, CSS, JS, images)
- Acting as a **Reverse Proxy** in front of backend apps (Node, Python, Go, Java)
- **Load Balancing** traffic across multiple backend servers
- **HTTPS / SSL Termination** and **Caching**

### Seeing NGINX in the Wild
If you visit a major site (like `airbnb.ca`), open **Chrome DevTools → Network tab → refresh → click the first request → Response Headers**, you'll often see:
```http
server: nginx
```

### Direct Server vs. Reverse Proxy Architecture
When a small app runs on a single server, the browser talks directly to the backend. At scale, we put **NGINX in the middle** as a **Reverse Proxy**:

```text
Without NGINX:
  [Browser] ──────────────────────────► [Backend Server]

With NGINX (Reverse Proxy + Load Balancer):
                                        ┌─► [Backend Server 1]
  [Browser] ──HTTPS──► [ NGINX ] ──HTTP─┼─► [Backend Server 2]
                                        └─► [Backend Server 3]
```

### Why Add This Middleman?
1. **Load Balancing & Scaling**: When one backend server hits a CPU/memory bottleneck under heavy traffic, you spin up multiple servers. The browser only ever talks to **one** NGINX address, and NGINX distributes requests across all healthy backend servers.
2. **Centralized HTTPS (SSL/TLS Termination)**: Instead of installing, renewing, and running TLS encryption on every single backend server, you terminate HTTPS **once** at NGINX. External traffic is encrypted (`HTTPS`), while internal traffic between NGINX and your backend servers stays fast and simple.
3. **Firewall Isolation & Standard Ports**: Your backend can stay hidden on private ports (like `4000` or `7777`) while NGINX exposes only standard ports `80` (HTTP) and `443` (HTTPS).

---

## 2. Installing NGINX & Config Locations (`08:18`)

### Installation by OS
- **Ubuntu / Debian (AWS EC2):**
  ```bash
  sudo apt update && sudo apt install -y nginx
  ```
- **macOS (Homebrew — used in the video):**
  ```bash
  brew install nginx
  ```
- **Windows:** Download the official `.zip` from `nginx.org` (or run inside WSL2 / Docker for a real Linux workflow).

### Where `nginx.conf` Lives
| OS | Main Config File | Active Site Configs |
| :--- | :--- | :--- |
| **Ubuntu / EC2** | `/etc/nginx/nginx.conf` | `/etc/nginx/sites-available/` → symlinked to `/etc/nginx/sites-enabled/` |
| **macOS (Intel)** | `/usr/local/etc/nginx/nginx.conf` | `/usr/local/etc/nginx/servers/` |
| **macOS (Apple Silicon)** | `/opt/homebrew/etc/nginx/nginx.conf` | `/opt/homebrew/etc/nginx/servers/` |

### Starting & Reloading NGINX
```bash
# Start NGINX (macOS / manual)
nginx

# Reload config changes WITHOUT dropping active connections
nginx -s reload

# On Ubuntu / AWS EC2 (systemd):
sudo nginx -t                  # ALWAYS test syntax first!
sudo systemctl reload nginx    # Zero-downtime reload
sudo systemctl restart nginx   # Full restart
```

> **Note:** On macOS Homebrew, NGINX listens on `http://localhost:8080` by default (because non-root users can't bind port `80`). On Ubuntu EC2, it listens on port **`80`** by default.

---

## 3. Core Terminology: Directives vs. Contexts (`11:11`)

Every single line in an `nginx.conf` file is one of only **two** things:

1. **Directives** — Key-value configuration statements that **always end with a semicolon (`;`)**:
   ```nginx
   worker_processes 1;
   include mime.types;
   listen 8080;
   ```
2. **Contexts** — Curly-brace blocks `{ ... }` that group directives for a specific scope. Contexts can be nested inside other contexts:
   ```nginx
   events {
       # Connection processing settings (required block in nginx.conf even if empty!)
   }

   http {
       # Global HTTP settings (MIME types, gzip, upstreams)

       server {
           # One virtual host / port listener
           listen 8080;

           location / {
               # Rules for a specific URL path
           }
       }
   }
   ```

---

## 4. Serving Static Content (`13:16`)

Static content means plain files that don't need server-side execution: **HTML, CSS, JavaScript bundles (like React `dist/`), and images**.

Suppose you create a folder `/path/to/mysite/` with an `index.html`:
```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>My NGINX Project</title>
  </head>
  <body>
    <h1>Hello, I am served from NGINX!</h1>
  </body>
</html>
```

Minimal `nginx.conf` from scratch to serve it on port `8080`:
```nginx
events {}

http {
    server {
        listen 8080;
        root /path/to/mysite;
    }
}
```

### How It Works
- `listen 8080;` tells NGINX which port to listen on.
- `root /path/to/mysite;` tells NGINX which folder on disk holds your files.
- When you visit `http://localhost:8080/`, NGINX automatically looks for **`index.html`** inside `root` and serves it.
- Always run **`nginx -s reload`** (or `sudo systemctl reload nginx` on Ubuntu) after saving `nginx.conf`—NGINX does not auto-reload on file save!

---

## 5. MIME Types (`17:34`)

### The Bug You'll Hit Without MIME Types
Suppose you add `styles.css` in `/path/to/mysite/` and link it in `index.html`:
```html
<link rel="stylesheet" href="./styles.css" />
```
When you refresh, **the browser downloads `styles.css` (200 OK), yet NONE of the styles apply!**

**Why?** Open **DevTools → Network → click `styles.css` → Response Headers**:
```http
Content-Type: text/plain
```
Because we wiped `nginx.conf` and started from scratch, NGINX didn't know `.css` files should be sent as `text/css`, so it fell back to `text/plain`—and browsers refuse to execute CSS or JS served as `text/plain`!

### Fix 1: Manual `types` Block (Educational)
```nginx
http {
    types {
        text/html html;
        text/css css;
    }

    server {
        listen 8080;
        root /path/to/mysite;
    }
}
```
*(Tip from the video: after reloading NGINX, do a **Hard Reload** — `Ctrl + Shift + R` on Windows or `Cmd + Shift + R` on Mac — so the browser clears the cached `text/plain` header!)*

### Fix 2: The Real Way (`include mime.types;`)
Listing every file extension (`.png`, `.jpg`, `.svg`, `.js`, `.json`, `.woff2`, `.mp4`, etc.) by hand is painful. NGINX ships with a complete `mime.types` file—just include it once inside `http {}`:

```nginx
events {}

http {
    include mime.types;

    server {
        listen 8080;
        root /path/to/mysite;
    }
}
```

---

## 6. The `location` Context (`22:48`)

`location` blocks live inside `server {}` and let you define different behavior for different URL paths (`/fruits`, `/carbs`, `/vegetables`, `/api`, etc.).

### A. `root` Inside `location` (Appends the URL Path!)
Suppose you have `/path/to/mysite/fruits/index.html`:
```nginx
location /fruits {
    root /path/to/mysite;
}
```
- **Crucial rule:** `root` **appends** the matched `location` path (`/fruits`) to the directory path:
  - Request: `/fruits` → Disk path: `/path/to/mysite` + **`/fruits`** → serves `/path/to/mysite/fruits/index.html`.
- **Common mistake:** Writing `root /path/to/mysite/fruits;` makes NGINX look in `/path/to/mysite/fruits/fruits/index.html` → `404 Not Found`!

---

### B. `alias` Inside `location` (Does NOT Append the URL Path!)
What if you want `/carbs` to serve the exact same files inside `/path/to/mysite/fruits/` (and you do **not** have a `carbs/` folder on disk)?

Use **`alias`** instead of `root`:
```nginx
location /carbs {
    alias /path/to/mysite/fruits;
}
```
- `alias` **replaces** the matched `location` prefix (`/carbs`) instead of appending it!

| Directive | Request URL | Config Line | Actual File NGINX Looks For |
| :--- | :--- | :--- | :--- |
| **`root`** | `/fruits/index.html` | `root /path/to/mysite;` | `/path/to/mysite/fruits/index.html` |
| **`alias`** | `/carbs/index.html` | `alias /path/to/mysite/fruits;` | `/path/to/mysite/fruits/index.html` |

---

### C. `try_files` (Custom Filenames, Fallbacks & React SPAs!)
Suppose you create `/path/to/mysite/vegetables/veggies.html` (notice: **no `index.html`** inside `vegetables/`).
If you visit `/vegetables`, NGINX returns **`403 Forbidden`** because it can't find `index.html` and directory listing is off.

Fix it with **`try_files`** — NGINX checks each path from left to right and serves the **first one that exists**:
```nginx
location /vegetables {
    root /path/to/mysite;
    try_files /vegetables/veggies.html /index.html =404;
}
```
1. First, try `/vegetables/veggies.html` (relative to `root`).
2. If missing, fall back to `/index.html` (the parent homepage).
3. If neither exists, return HTTP **`404`**.

> **Why React/Vite Apps Need `try_files`:**
> In a React Single Page App, client routes like `/dashboard` or `/settings` aren't real folders on disk. Adding `try_files $uri $uri/ /index.html;` tells NGINX: *"Serve the file if it exists, otherwise hand `index.html` to React Router!"*

---

### D. Regular Expression Locations (`~*`)
Use `~*` (case-insensitive regex) or `~` (case-sensitive regex) to match dynamic URL patterns like `/count/0` through `/count/9`:
```nginx
location ~* /count/[0-9] {
    root /path/to/mysite;
    try_files /index.html =404;
}
```
Now `/count/2`, `/count/5`, `/COUNT/9` all match this block and serve `index.html`!

---

## 7. Redirects vs. Rewrites (`33:16`)

Both route traffic from URL A to URL B, but with one critical difference:

### Redirect (`return`) — Changes the Browser's URL Bar
```nginx
location /crops {
    return 307 /fruits;
}
```
- Visiting `/crops` sends HTTP **`307 Temporary Redirect`** (use `301` for permanent SEO redirects).
- The browser **changes its URL bar** to `/fruits` and makes a brand-new HTTP request to `/fruits`.

### Rewrite (`rewrite`) — Keeps the Browser's URL Bar Unchanged
Suppose you want `/number/3` to internally use your `/count/3` location block, **while keeping `/number/3` visible in the browser's URL bar**:

```nginx
rewrite ^/number/(\w+) /count/$1;
```
- `rewrite` can sit directly inside `server {}` (no `location` wrapper required).
- `(\w+)` captures the value after `/number/` (e.g., `3`) into variable **`$1`**.
- NGINX silently rewrites the internal request to `/count/3` and serves its response—the user never leaves `/number/3`!

| Feature | Redirect (`return 307 /fruits;`) | Rewrite (`rewrite ^/number/(\w+) /count/$1;`) |
| :--- | :--- | :--- |
| **Browser URL bar changes?** | **Yes** (`/crops` → `/fruits`) | **No** (stays `/number/3`) |
| **Extra network round-trip?** | Yes (browser makes 2nd request) | No (handled internally by NGINX) |
| **Typical use case** | HTTP → HTTPS, moved pages, old domains | Clean API URLs, internal path mapping |

---

## 8. NGINX as a Load Balancer (`37:53`)

When traffic outgrows one server, NGINX distributes incoming requests across a pool of backend servers using an **`upstream`** block + **`proxy_pass`**.

### Step 1: A Minimal Express Backend (`server/index.js`)
*(Improved slightly from the video by printing `SERVER_NAME` so you can actually **watch** Round-Robin alternate in your browser!)*

```js
const express = require('express');
const app = express();

app.get('/', (req, res) => {
  res.send(`Handled by: ${process.env.SERVER_NAME || 'default-server'}`);
});

app.listen(7777, () => {
  console.log('Listening on port 7777');
});
```

### Step 2: Containerize It (`server/Dockerfile`)
```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 7777
CMD ["node", "index.js"]
```

### Step 3: Build & Spin Up 4 Isolated Instances with Docker
```bash
cd server
docker build -t myserver .

# Map 4 different host ports -> container port 7777
docker run -d -p 1111:7777 -e SERVER_NAME="Server-1 (1111)" myserver
docker run -d -p 2222:7777 -e SERVER_NAME="Server-2 (2222)" myserver
docker run -d -p 3333:7777 -e SERVER_NAME="Server-3 (3333)" myserver
docker run -d -p 4444:7777 -e SERVER_NAME="Server-4 (4444)" myserver
```

### Step 4: Configure NGINX Load Balancing (`nginx.conf`)
Define an **`upstream`** context inside `http {}` (right above `server {}`), and point `proxy_pass` at its name:

```nginx
events {}

http {
    include mime.types;

    # Pool of backend servers (default algorithm: Round Robin)
    upstream backendserver {
        server 127.0.0.1:1111;
        server 127.0.0.1:2222;
        server 127.0.0.1:3333;
        server 127.0.0.1:4444;
    }

    server {
        listen 8080;

        location / {
            proxy_pass http://backendserver/;
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        }
    }
}
```

Reload NGINX (`nginx -s reload`) and refresh `http://localhost:8080` four times:
1. Request 1 → `Server-1 (1111)`
2. Request 2 → `Server-2 (2222)`
3. Request 3 → `Server-3 (3333)`
4. Request 4 → `Server-4 (4444)`
5. Request 5 → loops back to `Server-1 (1111)`!

### Bonus: Other NGINX Load-Balancing Algorithms
Inside `upstream backendserver { ... }`, you can switch from Round-Robin with one line:
- **Least Connections** (`least_conn;`) — sends next request to the server with the fewest active connections (great when requests take varying times).
- **IP Hash** (`ip_hash;`) — sticky sessions: sends the same client IP to the same backend server.
- **Weighted** (`server 127.0.0.1:1111 weight=3;`) — sends 3x more traffic to a beefier server.

---

## 9. AWS / Ubuntu EC2 Production Reference & Debug Cheat Sheet

### Ubuntu `sites-available` vs `sites-enabled`
On Ubuntu EC2, you usually don't overwrite `/etc/nginx/nginx.conf` directly—it already includes `mime.types` and `sites-enabled/*`. Instead:
```bash
# 1. Write your server block
sudo nano /etc/nginx/sites-available/focuslist

# 2. Enable it via symlink & remove default welcome page
sudo ln -s /etc/nginx/sites-available/focuslist /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# 3. Always validate syntax before reloading
sudo nginx -t
sudo systemctl reload nginx
```

### Real-World Single-Server React + Express Config (Port 80)
```nginx
server {
    listen 80;
    server_name _;

    root /var/www/focuslist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

### Adding Free `https://` SSL (With a Custom Domain)
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d api.yourdomain.com
```

### Top 5 NGINX Debugging Fixes
| Error | Cause | Fix |
| :--- | :--- | :--- |
| `nginx: [emerg] unexpected "}"` | Missing semicolon `;` at end of a directive | Run `sudo nginx -t` — it prints the exact line number. |
| `502 Bad Gateway` | NGINX works, but nothing is listening on `proxy_pass` port (`4000`) | Run `pm2 status` and `pm2 logs` to see why Node stopped. |
| `403 Forbidden` (static site) | Missing `index.html`, or files are inside `/home/ubuntu` (blocked for `www-data`) | Add `try_files` or move static `dist/` into `/var/www/your-app/`. |
| CSS/JS loads `200 OK` but doesn't apply | Missing `include mime.types;` (`Content-Type: text/plain`) | Add `include mime.types;` in `http {}`, reload NGINX, and Hard Reload browser (`Ctrl+Shift+R`). |
| "Welcome to nginx!" still shows | Default site symlink wasn't removed | `sudo rm -f /etc/nginx/sites-enabled/default && sudo systemctl reload nginx` |
| Need exact error details | Always check NGINX's error log | `sudo tail -f /var/log/nginx/error.log` |
