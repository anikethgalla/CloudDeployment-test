# Nginx Practical Guide (For Full-Stack & AWS Deployments)

A clear reference covering **what Nginx does**, **every line of the config you wrote on EC2**, **common full-stack patterns**, and **how to debug Nginx errors**.

---

## 1. Why Put Nginx in Front of Node / Express?

Node.js can listen on port `4000` directly—so why do production servers put **Nginx** in front of it on port `80` / `443`?

1. **Standard Ports Without Root Privileges**: On Linux, ports below `1024` (like HTTP `80` and HTTPS `443`) are privileged. Running your Node app as `root` just to bind port `80` is a security risk. Nginx safely binds port `80`/`443` and forwards traffic internally to your unprivileged Node app on `127.0.0.1:4000`.
2. **Firewall Isolation**: You block port `4000` from the internet in your AWS Security Group so nobody can hit Node directly—all traffic passes through Nginx first.
3. **HTTPS / SSL Termination**: When you add a domain + SSL certificate (Certbot / Let's Encrypt), Nginx handles encryption (`https://` on `443`) while Node stays simple plain HTTP on `127.0.0.1:4000`.
4. **Routing Multiple Apps on One Server**: Nginx can send `/api/*` to Express (`:4000`), `/admin/*` to Python (`:8000`), and `/` to static React files (`/var/www/...`)—all on the same IP!

---

## 2. Ubuntu's Nginx Folder Layout (Why `sites-available` vs `sites-enabled`?)

| Path | What It Is |
| :--- | :--- |
| `/etc/nginx/nginx.conf` | Master global config (worker processes, gzip, includes `sites-enabled/*`). Rarely touched directly. |
| `/etc/nginx/sites-available/` | Where you **write** all your site config files (even inactive ones). |
| `/etc/nginx/sites-enabled/` | Where **active** sites live—just shortcuts (`symlinks` via `ln -s`) pointing back to `sites-available/`. |
| `/var/log/nginx/access.log` | Live log of every HTTP request hitting Nginx. |
| `/var/log/nginx/error.log` | Where Nginx tells you *why* something failed (`502`, permission errors, syntax bugs). |

**Why the symlink (`ln -s`)?**
If you ever want to take a site offline temporarily, you just remove the shortcut in `sites-enabled/` (`sudo rm /etc/nginx/sites-enabled/focuslist`) without deleting your actual config in `sites-available/`!

---

## 3. Line-by-Line Breakdown of Your Reverse Proxy Config

Here is the exact `/etc/nginx/sites-available/focuslist` config you deployed today, explained line by line:

```nginx
server {
    # 1. Listen on standard HTTP port 80 (what browsers use when no :port is typed)
    listen 80;

    # 2. Match requests for any domain name or raw IP address ('_' is a catch-all)
    #    When you buy a domain later, replace '_' with 'api.yourdomain.com'
    server_name _;

    # 3. Match all URL paths starting with '/'
    location / {
        # 4. Forward the request internally to Express running on localhost:4000
        proxy_pass http://127.0.0.1:4000;

        # 5. Use HTTP/1.1 between Nginx and Node (required for keepalive & WebSockets)
        proxy_http_version 1.1;

        # 6. Preserve the original visitor's Host header & IP address!
        #    Without these, Express thinks EVERY visitor's IP is '127.0.0.1' (Nginx itself).
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## 4. Three Nginx Patterns You'll Reuse Everywhere

### Pattern A: Pure API Reverse Proxy (What We Used Today)
- **Use when:** Frontend is hosted separately (S3 / CloudFront / Vercel) and EC2 only runs the backend API.
- Uses the exact config in Section 3 above.

### Pattern B: Single-Server Full-Stack (React Static Files + Express `/api` Together)
- **Use when:** Hosting both React's `dist/` folder (copied to `/var/www/focuslist`) and Express (`:4000`) on the **same EC2 server** (zero CORS needed!).

```nginx
server {
    listen 80;
    server_name _;

    root /var/www/focuslist;
    index index.html;

    # Any URL starting with /api/ goes to Express
    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Everything else serves static files, falling back to index.html for React Router
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```
> **Why `try_files $uri $uri/ /index.html;`?**
> In a React Single-Page App (SPA), routes like `/settings` don't exist as physical `/settings.html` files on disk—React Router renders them inside `index.html`. Without `try_files`, refreshing `/settings` makes Nginx return `404 Not Found`!

### Pattern C: Adding Free `https://` SSL (Once You Have a Domain Name)
*(Note: Let's Encrypt won't issue free SSL certs to raw AWS IP addresses like `100.62.88.133`—you need a domain name pointed at that IP, OR CloudFront in front of the IP.)*

Once `api.yourdomain.com` points to your EC2 IP (and Port `443` HTTPS is open in your AWS Security Group):
```bash
sudo apt install -y certbot python3-certbot-nginx
# Set `server_name api.yourdomain.com;` in /etc/nginx/sites-available/focuslist first, then:
sudo certbot --nginx -d api.yourdomain.com
```
Certbot automatically edits your Nginx config to add port `443` SSL and auto-renews your certificate every 60 days!

---

## 5. Essential Nginx Cheat Sheet & Debugging

### Everyday Commands
```bash
# 1. ALWAYS test syntax before reloading (catches missing semicolons ';'!)
sudo nginx -t

# 2. Reload config gracefully with ZERO downtime (preferred after config edits)
sudo systemctl reload nginx

# 3. Full restart / check service status
sudo systemctl restart nginx
sudo systemctl status nginx

# 4. Watch live error & request logs
sudo tail -f /var/log/nginx/error.log
sudo tail -f /var/log/nginx/access.log
```

### Common Nginx Errors & Instant Fixes
- **`nginx: [emerg] unexpected "}"` on `sudo nginx -t`**: You forgot a semicolon `;` at the end of a line in your config!
- **`502 Bad Gateway` in Browser**: Nginx is working fine, **but nothing is listening on `127.0.0.1:4000`**. Run `pm2 status` and `pm2 logs`—your Node server either crashed, stopped, or is listening on a different `PORT`.
- **Default "Welcome to nginx!" page still shows up**: You forgot `sudo rm -f /etc/nginx/sites-enabled/default` followed by `sudo systemctl reload nginx`.
- **`403 Forbidden` when serving static files from `/home/ubuntu/...`**: Nginx runs as user `www-data`, which doesn't have permission to enter `/home/ubuntu`. Always copy static frontend builds (`dist/*`) into `/var/www/your-app/` instead!
