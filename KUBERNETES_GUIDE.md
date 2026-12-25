# Kubernetes (K8s) & YAML — Complete Zero-Confusion Guide

A standalone guide to demystifying **YAML syntax**, the **4-field Kubernetes pattern**, core K8s objects (**Pods, Deployments, Services, Ingress, ConfigMaps & Secrets**), and `kubectl` debugging—using your **FocusList** backend as the real-world example.

---

## Table of Contents
1. [What Problem Does Kubernetes Solve?](#1-what-problem-does-kubernetes-solve)
2. [Demystifying YAML in 2 Minutes](#2-demystifying-yaml-in-2-minutes)
3. [The Golden 4-Field Pattern (Every K8s File Uses This!)](#3-the-golden-4-field-pattern)
4. [The 6 Core Kubernetes Objects Explained](#4-the-6-core-kubernetes-objects-explained)
5. [Full Annotated Example: Deploying `focuslist-api` to K8s](#5-full-annotated-example-deploying-focuslist-api)
6. [How Labels & Selectors Glue Everything Together](#6-how-labels--selectors-glue-everything-together)
7. [`kubectl` Cheat Sheet & Debugging CrashLoopBackOff](#7-kubectl-cheat-sheet--debugging)
8. [How to Practice Kubernetes for $0 (Before AWS EKS)](#8-how-to-practice-kubernetes-for-0)

---

## 1. What Problem Does Kubernetes Solve?

**Docker** runs 1 container on 1 machine. Now imagine you have **5 servers** and **20 microservices**:
- What happens at 3 AM if a container crashes?
- What happens if an entire EC2 server dies?
- How do you roll out `v2` of your app with **zero downtime** (and roll back instantly if `v2` is buggy)?
- How do containers find each other when IPs keep changing?

**Kubernetes** is a **declarative container orchestrator**: instead of writing imperative scripts (*"start 3 containers, check every 5 seconds, restart if dead"*), you hand Kubernetes a **YAML file describing your Desired State** (*"I always want 3 healthy copies of `focuslist-api` running"*), and Kubernetes continuously fights to make reality match your YAML!

---

## 2. Demystifying YAML in 2 Minutes

**YAML is just JSON without `{ }`, `[ ]`, and quotes**—it uses **2-space indentation** to show nesting.

**JSON:**
```json
{
  "name": "focuslist-api",
  "replicas": 3,
  "containers": [
    { "name": "api", "port": 4000 }
  ]
}
```

**Exact same object in YAML:**
```yaml
name: focuslist-api           # key: value (MUST have a space after ':')
replicas: 3
containers:                   # List/Array -> items start with "- "
  - name: api
    port: 4000                # Aligned with 'name' -> belongs to same list object
```

### The Only 4 YAML Rules You Must Remember
1. **NEVER use the `Tab` key** — always indent with **2 spaces**.
2. **Always put a space after `:`** (`port: 4000` ✅, `port:4000` ❌).
3. **`- ` starts a list item** (array element).
4. **`---`** separates multiple Kubernetes objects inside a single `.yaml` file.

---

## 3. The Golden 4-Field Pattern

Kubernetes YAML looks overwhelming until you realize **EVERY K8s resource file has the exact same 4 top-level keys**:

```yaml
apiVersion: ...   # 1. Which K8s API version defines this object (v1, apps/v1, networking.k8s.io/v1)
kind: ...         # 2. WHAT object you are creating (Pod, Deployment, Service, ConfigMap, Ingress)
metadata: ...     # 3. Identity: name, namespace, and labels (key-value tags)
spec: ...         # 4. DESIRED STATE: how you want K8s to run/configure this object
```

If you ever get lost reading a 100-line K8s file, collapse it down to those 4 keys first!

---

## 4. The 6 Core Kubernetes Objects Explained

```text
Internet ──► [ Ingress ] (Domain & path routing: /api -> backend-svc, / -> frontend-svc)
                  │
                  ▼
             [ Service ] (Permanent DNS name + Load Balancer across matching Pods)
              ╱   │   ╲
             ▼    ▼    ▼
          [Pod] [Pod] [Pod]  ◄── Managed by [ Deployment ] (keeps replicas: 3 alive)
           └─ Docker Container  ◄── Reads env vars from [ ConfigMap ] & [ Secret ]
```

1. **Pod (`kind: Pod`)**
   - The smallest deployable unit—wraps your Docker container (usually 1 container per Pod).
   - **Pods are mortal:** if a Pod crashes, K8s kills it and creates a brand-new Pod with a **new IP address**. You almost never create bare Pods directly—you use a Deployment.
2. **Deployment (`kind: Deployment`)**
   - Supervises a set of identical Pods (`replicas: 3`).
   - Auto-replaces crashed Pods, scales up/down (`replicas: 5`), and performs zero-downtime rolling updates when you change the Docker image tag.
3. **Service (`kind: Service`)**
   - Because Pod IPs constantly change, a Service gives your Pods **one permanent IP + internal DNS name** (e.g., `http://focuslist-api-svc:80`) and round-robins traffic to healthy Pods.
   - **3 Service Types:**
     - `ClusterIP` *(default)*: Internal-only inside the cluster (e.g., backend calling Postgres).
     - `NodePort`: Opens a port (`30000–32767`) on every worker server (handy for local testing).
     - `LoadBalancer`: On AWS EKS, automatically provisions a public **AWS Load Balancer**!
4. **Ingress (`kind: Ingress`)**
   - Acts like **NGINX for your cluster**—lets you share **one** Load Balancer across many Services by routing URLs (`api.example.com` or `/api/*` → `focuslist-api-svc`, `/` → `focuslist-web-svc`) and handling HTTPS/TLS.
5. **ConfigMap (`kind: ConfigMap`)**
   - Stores non-sensitive configuration (`PORT=4000`, `FRONTEND_URL=...`) outside your Docker image.
6. **Secret (`kind: Secret`)**
   - Same idea as ConfigMap, for sensitive values (`DATABASE_URL`, API keys, DB passwords).

---

## 5. Full Annotated Example: Deploying `focuslist-api`

Save this as `k8s-backend.yaml` (notice `---` separates 3 objects in one file):

```yaml
# ─────────────────────────────────────────────────────────────
# 1. CONFIGMAP: Non-secret runtime settings
# ─────────────────────────────────────────────────────────────
apiVersion: v1
kind: ConfigMap
metadata:
  name: focuslist-config
data:
  PORT: "4000"
  FRONTEND_URL: "*"

---
# ─────────────────────────────────────────────────────────────
# 2. DEPLOYMENT: Keeps 3 healthy copies of your Express app up
# ─────────────────────────────────────────────────────────────
apiVersion: apps/v1
kind: Deployment
metadata:
  name: focuslist-api
spec:
  replicas: 3                       # Desired state: ALWAYS run 3 Pods
  selector:
    matchLabels:
      app: focuslist-api            # Manage Pods wearing label app=focuslist-api
  template:                         # Blueprint used to stamp out each Pod
    metadata:
      labels:
        app: focuslist-api          # MUST match selector.matchLabels above!
    spec:
      containers:
        - name: api
          image: focuslist-api:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 4000
          envFrom:                  # Inject all keys from focuslist-config above
            - configMapRef:
                name: focuslist-config
          resources:                # Prevent 1 leaky container from crashing the node
            requests:
              cpu: "100m"           # 0.1 CPU core guaranteed
              memory: "128Mi"
            limits:
              cpu: "250m"
              memory: "256Mi"
          readinessProbe:           # Don't send traffic until /api/health returns 200
            httpGet:
              path: /api/health
              port: 4000
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:            # Restart container automatically if /api/health hangs
            httpGet:
              path: /api/health
              port: 4000
            initialDelaySeconds: 15
            periodSeconds: 20

---
# ─────────────────────────────────────────────────────────────
# 3. SERVICE: Stable endpoint & load balancer to those 3 Pods
# ─────────────────────────────────────────────────────────────
apiVersion: v1
kind: Service
metadata:
  name: focuslist-api-svc
spec:
  type: LoadBalancer                # Use ClusterIP for internal-only, LoadBalancer for public
  selector:
    app: focuslist-api              # Sends traffic to all Pods labeled app=focuslist-api
  ports:
    - port: 80                      # Port callers hit on the Service
      targetPort: 4000              # Port your Express app listens on inside the Pod
```

Apply it with **one command**:
```bash
kubectl apply -f k8s-backend.yaml
```

---

## 6. How Labels & Selectors Glue Everything Together

The #1 bug beginners hit in K8s YAML is mismatched labels. Notice how `app: focuslist-api` links all 3 pieces:

```text
Deployment.spec.selector.matchLabels  ──►  app: focuslist-api  ◄──  Service.spec.selector
                                                   │
                                                   ▼ (must match!)
                                    Pod template.metadata.labels
```
If the Service looks for `app: focuslist` while the Pod wears `app: focuslist-api`, the Service will route to **0 Pods** (check with `kubectl get endpoints focuslist-api-svc`!).

---

## 7. `kubectl` Cheat Sheet & Debugging

### Core `kubectl` Commands
```bash
# Create / Update / Delete
kubectl apply -f k8s-backend.yaml               # Apply YAML (create or update)
kubectl delete -f k8s-backend.yaml              # Delete all objects in YAML

# Inspect Cluster State
kubectl get pods                                # List Pods & status
kubectl get pods -o wide                        # Also shows Pod IPs & which Node they're on
kubectl get deployments,services,ingress        # Overview of main resources
kubectl get endpoints focuslist-api-svc         # Verify Service actually found your Pods!

# Debug & Logs (You will use these every day!)
kubectl describe pod <pod-name>                 # #1 debug tool: read "Events:" at the bottom!
kubectl logs <pod-name>                         # View Express console.log output
kubectl logs -f <pod-name>                      # Stream live logs
kubectl logs <pod-name> --previous              # View logs from BEFORE a crash!
kubectl exec -it <pod-name> -- sh               # Open shell inside a running Pod

# Quick Local Port Forward (Access any ClusterIP Service from your laptop!)
kubectl port-forward svc/focuslist-api-svc 8080:80

# Scaling & Rollouts
kubectl scale deployment focuslist-api --replicas=5
kubectl rollout status deployment/focuslist-api
kubectl rollout undo deployment/focuslist-api   # Instant rollback to previous version!
```

### Decoding Common Pod Errors
| Pod Status | What Happened | How to Fix |
| :--- | :--- | :--- |
| **`ImagePullBackOff`** | K8s couldn't download your Docker image | Typo in `image:` name/tag, or missing ECR pull credentials. Run `kubectl describe pod <name>`. |
| **`CrashLoopBackOff`** | Container started, then your Node app crashed repeatedly | Run `kubectl logs <pod-name> --previous` to read the JS error or missing env var. |
| **`Pending`** | Cluster doesn't have enough CPU/RAM to schedule the Pod | Check `kubectl describe pod <name>` Events or lower `resources.requests`. |
| **Service hangs / 503** | Service selector doesn't match Pod labels, or `readinessProbe` is failing | Check `kubectl get endpoints <svc-name>` — if empty, fix labels or `/api/health`. |

---

## 8. How to Practice Kubernetes for $0

> **Cost Warning for AWS EKS:** An **Amazon EKS** Control Plane costs **$0.10/hour (~$72/month)** *even with zero Pods running* (not Free Tier!).

1. **Start 100% Free Locally**:
   - Open **Docker Desktop → Settings → Kubernetes → Enable Kubernetes** (already on your Windows laptop!), **OR** install **Minikube** / **kind**.
   - Run `kubectl get nodes` — you now have a real Kubernetes cluster for **$0**!
   - Test self-healing: apply `k8s-backend.yaml`, run `kubectl delete pod <one-pod-name>`, and immediately run `kubectl get pods` to watch Kubernetes resurrect a replacement in 2 seconds!
2. **When You're Ready for AWS EKS**:
   - Provision EKS with **Terraform** (see `TERRAFORM_GUIDE.md`) so you can run **`terraform destroy`** the minute your practice session ends and pay only ~$0.20 for a 2-hour lab!
