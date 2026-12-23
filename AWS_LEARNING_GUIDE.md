# Learn AWS Deployment From Scratch (`frontend/` + `backend/`)

You have a normal two-folder project:
- **`frontend/`**: React + Vite (`localhost:5173` in dev)
- **`backend/`**: Node + Express REST API (`localhost:4000`)

There are **zero** pre-made deployment files in this repo. Your goal is to take these two raw folders and deploy them to AWS yourself—hitting and understanding every real concept cloud engineers deal with daily.

---

## 🧠 Part 0: The 4 Things That Change Between Localhost & AWS

Before touching AWS, understand **why** `npm run dev` doesn't work in production:

1. **React doesn't run a server in production.**
   Locally, `npm run dev` runs Vite's dev server on `:5173`. In production, you run `npm run build`, which compiles React into plain static files (`frontend/dist/index.html`, `.css`, `.js`). Those static files can be served by **Amazon S3 + CloudFront** or **Nginx**.
2. **Frontend `.env` is baked in at BUILD time; Backend `.env` is read at RUN time.**
   Look at `frontend/src/App.jsx`:
   ```js
   const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
   ```
   Vite literally replaces `import.meta.env.VITE_API_URL` with a hardcoded string **during `npm run build`**. If you build without setting `VITE_API_URL`, your live website on AWS will try to fetch `http://localhost:4000` (the visitor's own laptop!) and fail.
3. **CORS (`FRONTEND_URL`) blocks cross-domain requests unless you allow them.**
   Look at `backend/server.js`:
   ```js
   const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
   ```
   When your frontend lives on an S3/CloudFront URL and your backend lives on an EC2 URL, browsers block API calls unless `FRONTEND_URL` on the backend matches your exact frontend URL.
4. **Terminals close; servers must stay alive.**
   If you SSH into EC2, run `node server.js`, and close your laptop, Linux kills your process. You need a process manager (**PM2** or **systemd**) or a **Docker container** to keep it alive 24/7, plus **Nginx** on port `80`/`443` forwarding traffic to port `4000`.

---

## 🛠️ Prep: Push Your Code to GitHub & Set a Billing Alarm

1. **AWS Billing Alarm (Do this first!)**: In AWS Console → **AWS Budgets**, create a Zero-Spend or **$1.00 Monthly Budget Alert** to your email so you never get a surprise bill.
2. **Push this project to GitHub** so your AWS servers can `git clone` it:
   ```bash
   git init
   git add .
   git commit -m "Initial raw frontend and backend"
   git branch -M main
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```

---

## 🚀 Path 1: Deploy Backend on EC2 + Frontend on S3 (Decoupled Architecture)

This is one of the most common AWS architectures:
`Browser ---> S3 Bucket (React static files) ---> EC2 Instance (Nginx :80 -> Express :4000)`

### Step 1: Launch an EC2 Virtual Machine for the Backend
1. Go to **AWS Console → EC2 → Launch Instance**.
2. **Name**: `focuslist-backend`
3. **OS (AMI)**: **Ubuntu Server 24.04 LTS** (or Amazon Linux 2023) — *Free Tier eligible*.
4. **Instance type**: `t2.micro` or `t3.micro` (Free Tier).
5. **Key pair**: Create new key pair (`focuslist-key.pem`), download it.
6. **Network Settings (Security Group — AWS's firewall)**:
   Create a Security Group named `focuslist-backend-sg` with Inbound Rules:
   - `SSH` (`TCP 22`) → Source: **My IP** *(so only you can SSH in)*
   - `HTTP` (`TCP 80`) → Source: **Anywhere IPv4 (`0.0.0.0/0`)**
   - `Custom TCP` (`Port 4000`) → Source: **My IP** *(temporary! Just so you can test Node directly before setting up Nginx, then you'll delete this rule!)*
7. Launch the instance and copy its **Public IPv4 address** (e.g., `13.232.xx.xx`).

### Step 2: SSH In & Run the Backend Manually First
From your computer's terminal:
```bash
# On Ubuntu AMI, username is 'ubuntu' (on Amazon Linux, it's 'ec2-user')
ssh -i path/to/focuslist-key.pem ubuntu@<EC2_PUBLIC_IP>
```

Install Node.js 22 & Git on Ubuntu:
```bash
sudo apt update && sudo apt upgrade -y
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git
node -v
```

Clone your repo and test the backend:
```bash
git clone https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
cd <YOUR_REPO>/backend
npm install
node server.js
```
Now open `http://<EC2_PUBLIC_IP>:4000/api/health` in your browser! You should see `{"ok":true,"db":"sqlite"}`.
Press `Ctrl+C` in SSH—notice the site immediately dies. Let's fix that.

### Step 3: Keep Node Alive Forever with PM2
```bash
sudo npm install -g pm2

# Create your production .env file inside backend/
# (We'll temporarily allow '*' for CORS until we have our S3 URL, then lock it down!)
cat << 'EOF' > .env
PORT=4000
FRONTEND_URL=*
EOF

pm2 start server.js --name focuslist-api
pm2 status
pm2 save
pm2 startup
# IMPORTANT: Copy and run the `sudo env PATH=...` command that PM2 prints!
```

### Step 4: Put Nginx in Front (Port 80 → Port 4000)
Nobody types `:4000` into real URLs. Let's install **Nginx** as a reverse proxy on port `80`:
```bash
sudo apt install -y nginx
```
Create a new Nginx config file yourself (`sudo nano /etc/nginx/sites-available/focuslist`):
```nginx
server {
    listen 80;
    server_name _;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```
Enable it and remove the default welcome page:
```bash
sudo ln -s /etc/nginx/sites-available/focuslist /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```
Now visit `http://<EC2_PUBLIC_IP>/api/health` (NO `:4000`!). Once that works, go to **AWS Console → EC2 → Security Groups** and **delete the Port 4000 inbound rule**. Now port 4000 is hidden from the internet and only Nginx can talk to it internally!

### Step 5: Build & Deploy `frontend/` to Amazon S3
Back on **your local Windows machine**, inside `frontend/`:
1. Create `frontend/.env.production` pointing to your live EC2 API:
   ```env
   VITE_API_URL=http://<EC2_PUBLIC_IP>
   ```
2. Build the production static bundle:
   ```powershell
   cd frontend
   npm run build
   ```
   Look inside the newly generated `frontend/dist/` folder! That's your entire compiled frontend.
3. Go to **AWS Console → S3 → Create bucket**:
   - **Bucket name**: `focuslist-web-<yourname-randomnumbers>` (must be globally unique)
   - **Region**: Same region as EC2.
   - **Uncheck** "Block *all* public access" and acknowledge the warning *(for basic S3 Static Website Hosting; see the CloudFront note below for how production HTTPS works!)*.
   - Create the bucket.
4. Open your bucket → **Objects → Upload**:
   - Drag and drop the **contents inside `frontend/dist/`** (`index.html` and the `assets/` folder — *not* the `dist` folder itself!).
5. Go to **Properties** tab → scroll to the bottom → **Static website hosting → Edit**:
   - Enable → Index document: `index.html`, Error document: `index.html`.
   - Save and copy the **Bucket website endpoint** (`http://focuslist-web-....s3-website.region.amazonaws.com`).
6. Go to **Permissions** tab → **Bucket policy → Edit** and allow public reads on objects:
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "PublicReadGetObject",
         "Effect": "Allow",
         "Principal": "*",
         "Action": "s3:GetObject",
         "Resource": "arn:aws:s3:::YOUR_BUCKET_NAME/*"
       }
     ]
   }
   ```
7. **Lock down CORS on your EC2 Backend!**
   SSH back into EC2, edit `backend/.env` so `FRONTEND_URL` equals your exact S3 website URL (no trailing slash!), and run `pm2 restart focuslist-api --update-env`.
8. Open your S3 Website URL in your browser and add tasks!

> 💡 **Real-World Cloud Lesson (CloudFront & Mixed Content)**:
> If you put **Amazon CloudFront** in front of S3, CloudFront gives your frontend `https://xxxx.cloudfront.net`. If you try calling `http://<EC2_PUBLIC_IP>` from an `https://` page, **the browser will block it ("Mixed Content Error")**!
> How do engineers solve that? Either:
> - Put CloudFront (or an Application Load Balancer + ACM SSL cert, or Caddy/Let's Encrypt with a custom domain) in front of the EC2 backend so **both** frontend and backend use `https://`, OR
> - Configure a second **CloudFront Origin & Behavior (`/api/*`)** pointing to your EC2 instance so CloudFront terminates HTTPS for both! Try setting up that `/api/*` behavior in CloudFront—it's an awesome intermediate AWS exercise.

---

## 🖥️ Path 2: Single-Server Full-Stack Deploy (Nginx Serves Frontend + Proxies `/api`)

Want to host **both** `frontend` and `backend` on a single EC2 VM with **zero CORS issues**?
1. On EC2, build the frontend with `VITE_API_URL=""` (empty string = same origin!):
   ```bash
   cd ~/<YOUR_REPO>/frontend
   npm install
   VITE_API_URL="" npm run build
   sudo mkdir -p /var/www/focuslist
   sudo cp -r dist/* /var/www/focuslist/
   ```
2. Update `/etc/nginx/sites-available/focuslist` so Nginx serves React for `/` and forwards `/api` to Express:
   ```nginx
   server {
       listen 80;
       server_name _;

       root /var/www/focuslist;
       index index.html;

       # Forward API requests to Express on port 4000
       location /api/ {
           proxy_pass http://127.0.0.1:4000;
           proxy_http_version 1.1;
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
       }

       # Serve React SPA for all other routes
       location / {
           try_files $uri $uri/ /index.html;
       }
   }
   ```
3. `sudo nginx -t && sudo systemctl reload nginx` — boom, one IP serves both React and Express!

---

## 🗄️ Path 3: Upgrade Local SQLite to Amazon RDS (PostgreSQL)

Right now your tasks live in `backend/todos.db` on EC2's disk. If EC2 dies or you scale to 2 EC2 servers behind a Load Balancer, that breaks. Let's move data to **Amazon RDS**:

1. **Create a DB Security Group (`focuslist-rds-sg`)**:
   - Inbound rule: `PostgreSQL` (Port `5432`) → Source: **`focuslist-backend-sg`** *(choose your EC2's Security Group ID, NOT `0.0.0.0/0`!)*.
2. **RDS → Create Database**:
   - Engine: **PostgreSQL** | Template: **Free tier**
   - Master username: `postgres` | Master password: `<strong-alphanumeric-password>`
   - Connectivity: Same VPC as EC2, **Public access: No**, VPC Security Group: `focuslist-rds-sg`.
   - **Additional configuration → Initial database name**: `todos` *(don't skip this, otherwise Postgres creates an empty instance without a `todos` database!)*.
3. Once RDS says **Available**, copy its **Endpoint** (`xxxx.rds.amazonaws.com`).
4. SSH into EC2, add `DATABASE_URL` to `backend/.env`:
   ```env
   PORT=4000
   FRONTEND_URL=*
   DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@YOUR_RDS_ENDPOINT:5432/todos
   ```
5. Run `pm2 restart focuslist-api --update-env` and hit `/api/health` — it will now return `{"ok":true,"db":"postgres"}`!

---

## 🐳 Path 4: Learn Containers — Write Your Own `Dockerfile` & Deploy to ECR + ECS / App Runner

Once you understand Linux + Nginx + RDS, try containerizing `backend/` yourself:

1. Create `backend/Dockerfile` yourself! Your checklist for writing a good Node Dockerfile:
   - Base image: `FROM node:22-alpine`
   - Set working directory: `WORKDIR /app`
   - Copy `package*.json` first and run `npm ci --omit=dev` *(why copy `package.json` before `COPY . .`? Docker layer caching!)*
   - Copy the rest of `backend/` (remember to create a `backend/.dockerignore` ignoring `node_modules`, `.env`, `*.db`!)
   - `EXPOSE 4000` and `CMD ["node", "server.js"]`
2. Test your Dockerfile locally on your laptop:
   ```powershell
   cd backend
   docker build -t focuslist-api .
   docker run -p 4000:4000 focuslist-api
   ```
3. Create a repository in **Amazon ECR**, install the **AWS CLI** (`aws configure`), push your Docker image to ECR using the "View push commands" button in ECR, and deploy that image on **AWS App Runner** or **Amazon ECS (Fargate)**!

---

## 🐛 Top 5 Deployment Bugs Everyone Hits (Debug Cheat Sheet)

| Symptom | Root Cause | How to Fix |
| :--- | :--- | :--- |
| Browser hangs for 30s then says `ERR_CONNECTION_TIMED_OUT` | **AWS Security Group** is dropping the packet | Check EC2 Inbound Rules — make sure HTTP Port `80` allows `0.0.0.0/0` (and check you used `http://`, not `https://`). |
| Instant `502 Bad Gateway` from Nginx | Nginx works, but **Express isn't running** on `:4000` | SSH in and run `pm2 status` and `pm2 logs` to see why `server.js` crashed. |
| Browser Console shows `CORS policy: No 'Access-Control-Allow-Origin'` | `FRONTEND_URL` in `backend/.env` doesn't match the browser's URL bar | Make sure `FRONTEND_URL` has the exact `http://...` origin with **no trailing `/`**, then `pm2 restart focuslist-api --update-env`. |
| Deployed React site tries fetching `http://localhost:4000/api/todos` | Forgot `VITE_API_URL` before running `npm run build` | Set `VITE_API_URL=http://<YOUR_BACKEND>` in `frontend/.env.production`, run `npm run build` again, and re-upload `dist/` to S3. |
| Backend crashes connecting to RDS (`timeout`) | RDS is in a different VPC, or `focuslist-rds-sg` doesn't allow port `5432` from EC2's SG | Edit `focuslist-rds-sg` Inbound Rules → allow TCP `5432` from `focuslist-backend-sg`. |

---

## 🧹 Cleanup Checklist (Do This When Done Practicing!)

To keep your AWS bill at **$0.00**, delete resources when finished:
1. **App Runner / ECS Services** (if created)
2. **Load Balancers** (ALBs cost ~$16+/month if left running!) & **NAT Gateways** (~$32+/month!)
3. **EC2 Instances** → *Instance state → Terminate (delete) instance* (check **Elastic IPs** too; unused Elastic IPs cost money)
4. **RDS Databases** → Delete and **uncheck** "Create final snapshot" & "Retain automated backups"
5. **CloudFront Distribution** (Disable → Delete), **S3 Bucket** (Empty → Delete), and **ECR Repository**
