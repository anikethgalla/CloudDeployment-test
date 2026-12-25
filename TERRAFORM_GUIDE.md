# Terraform & HCL on AWS — Complete Zero-Confusion Guide

A standalone guide to **Infrastructure as Code (IaC)** with **Terraform**—explaining **HCL syntax**, **State (`terraform.tfstate`)**, **Variables & Outputs**, and recreating your actual **FocusList AWS infrastructure (EC2 + Security Group + S3 + RDS)** in clean code instead of clicking 40 buttons in the AWS Console.

---

## Table of Contents
1. [Why Terraform Exists (Clicking vs. Code)](#1-why-terraform-exists-clicking-vs-code)
2. [HCL Syntax Demystified (Just 5 Block Types!)](#2-hcl-syntax-demystified)
3. [The Golden 4-Command Workflow (`init → plan → apply → destroy`)](#3-the-golden-4-command-workflow)
4. [Real AWS Example: FocusList EC2 + Security Group + S3 in Code](#4-real-aws-example-focuslist-ec2--sg--s3)
5. [Variables, `terraform.tfvars` & Outputs (Making Code Reusable)](#5-variables-tfvars--outputs)
6. [Understanding `terraform.tfstate` (Crucial Concept!)](#6-understanding-terraformtfstate)
7. [Setting Up Terraform + AWS CLI Locally](#7-setting-up-terraform--aws-cli-locally)
8. [Essential Terraform Commands & Common Pitfalls](#8-essential-terraform-commands--common-pitfalls)

---

## 1. Why Terraform Exists (Clicking vs. Code)

Remember how you launched **FocusList** on AWS manually:
1. Clicked EC2 → Launch Instance → picked Ubuntu → picked `t3.micro` → fought the Launch Wizard Security Group bug → edited Inbound Rules for `22` & `80`
2. Clicked S3 → Create Bucket → unchecked Block Public Access → turned on Static Website Hosting → pasted the JSON Bucket Policy

Now imagine doing that for **dev**, **staging**, and **prod**—or forgetting which resource you created when trying to keep your AWS bill at `$0`!

With **Terraform**:
- You describe your desired AWS architecture in `.tf` files.
- Running **`terraform apply`** creates every single resource in the right dependency order automatically.
- Running **`terraform destroy`** deletes **100% of what Terraform created** with zero leftovers.

---

## 2. HCL Syntax Demystified

Terraform does **NOT** use YAML—it uses **HCL (HashiCorp Configuration Language)**, which uses clean curly braces `{ }` and `key = value`.

Nearly every `.tf` file you'll ever read is built from just **5 block types**:

```hcl
# 1. PROVIDER: Which cloud platform + region to talk to
provider "aws" {
  region = "us-east-1"
}

# 2. DATA: Read-only lookup of something that ALREADY exists in AWS (e.g., latest Ubuntu AMI)
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]
}

# 3. RESOURCE: Something Terraform will CREATE, UPDATE, and DESTROY in AWS
#    Syntax: resource "<AWS_TYPE>" "<YOUR_LOCAL_NICKNAME>" { ... }
resource "aws_s3_bucket" "frontend" {
  bucket = "focuslist-web-aniketh-tf"
}

# 4. VARIABLE: Parameter so you don't hardcode values everywhere
variable "instance_type" {
  type    = string
  default = "t3.micro"
}

# 5. OUTPUT: Prints useful values (like your new EC2 Public IP!) after `apply`
output "bucket_arn" {
  value = aws_s3_bucket.frontend.arn
}
```

### How Resources Reference Each Other (Automatic Dependency Graph!)
Look at that `output` above: **`aws_s3_bucket.frontend.arn`** (`<TYPE>.<NICKNAME>.<ATTRIBUTE>`).
When Resource B references `aws_security_group.backend_sg.id`, Terraform **automatically knows** to create the Security Group *before* the EC2 instance—you never have to specify creation order manually!

---

## 3. The Golden 4-Command Workflow

Every Terraform session follows the exact same 4 commands:

1. **`terraform init`**
   - Run once in a new folder. Downloads the AWS provider plugin into `.terraform/`.
2. **`terraform plan`**
   - **Safe dry-run!** Compares your `.tf` files against real AWS and prints a diff:
     - `+` green = will create
     - `~` yellow = will modify in-place
     - `-` red = will destroy
3. **`terraform apply`**
   - Shows the plan again and asks `Do you want to perform these actions?` → type **`yes`** → creates everything in AWS!
4. **`terraform destroy`**
   - Safely tears down **every** AWS resource tracked by this Terraform project so your bill stays `$0.00`!

---

## 4. Real AWS Example: FocusList EC2 + Security Group + S3

Create a folder `infra/` with `main.tf` — this single file replaces ~25 AWS Console clicks from Day 1:

```hcl
terraform {
  required_version = ">= 1.6.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

# 1. Look up the latest Ubuntu 24.04 LTS AMI in our region
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"] # Canonical

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }
}

# 2. Firewall (Security Group): Allow SSH (22) & HTTP (80) over IPv4
resource "aws_security_group" "backend_sg" {
  name        = "focuslist-backend-tf-sg"
  description = "Firewall for FocusList backend EC2"

  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "HTTP (Nginx)"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Allow all outbound (apt, npm, git)"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# 3. EC2 Instance wired to the Security Group above
resource "aws_instance" "backend" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = var.instance_type
  key_name               = var.key_pair_name
  vpc_security_group_ids = [aws_security_group.backend_sg.id]

  tags = {
    Name        = "focuslist-backend-tf"
    Environment = "learning"
  }
}

# 4. S3 Bucket for React Frontend
resource "aws_s3_bucket" "frontend" {
  bucket        = var.s3_bucket_name
  force_destroy = true # Allows `terraform destroy` even if bucket still has files!
}

resource "aws_s3_bucket_website_configuration" "frontend" {
  bucket = aws_s3_bucket.frontend.id
  index_document { suffix = "index.html" }
  error_document { key = "index.html" }
}

resource "aws_s3_bucket_public_access_block" "frontend" {
  bucket                  = aws_s3_bucket.frontend.id
  block_public_acls       = false
  block_public_policy     = false
  ignore_public_acls      = false
  restrict_public_buckets = false
}

resource "aws_s3_bucket_policy" "frontend_public_read" {
  bucket     = aws_s3_bucket.frontend.id
  depends_on = [aws_s3_bucket_public_access_block.frontend]

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "PublicReadGetObject"
      Effect    = "Allow"
      Principal = "*"
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.frontend.arn}/*"
    }]
  })
}
```

---

## 5. Variables, `terraform.tfvars` & Outputs

Splitting variables and outputs into their own files (`variables.tf` and `outputs.tf`) keeps `main.tf` clean. Terraform automatically loads **all `.tf` files** in the current directory together!

**`variables.tf`** (declares inputs):
```hcl
variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "instance_type" {
  type    = string
  default = "t3.micro"
}

variable "key_pair_name" {
  type        = string
  description = "Existing AWS EC2 key pair name (e.g., focuslist-key)"
}

variable "s3_bucket_name" {
  type        = string
  description = "Globally unique S3 bucket name"
}
```

**`terraform.tfvars`** (supplies your values — gitignore if it holds secrets!):
```hcl
key_pair_name  = "focuslist-key"
s3_bucket_name = "focuslist-web-aniketh-tf-01"
```

**`outputs.tf`** (prints live URLs right after `terraform apply`):
```hcl
output "ec2_public_ip" {
  value = aws_instance.backend.public_ip
}

output "s3_website_url" {
  value = "http://${aws_s3_bucket_website_configuration.frontend.website_endpoint}"
}
```

---

## 6. Understanding `terraform.tfstate` (Crucial Concept!)

When you run `terraform apply`, Terraform creates a file called **`terraform.tfstate`**.

### What Is State?
It's a JSON snapshot mapping your code nicknames (`aws_instance.backend`) to real AWS IDs (`i-0237db795eba1a5de`).
- Next time you edit `main.tf` and run `terraform plan`, Terraform compares:
  **Your `.tf` code** ↔ **`terraform.tfstate`** ↔ **Live AWS**.
- If you delete `terraform.tfstate` accidentally, Terraform forgets it owns those AWS resources and will try to create duplicates instead of updating/destroying them!

### The 2 Golden Rules of Terraform State
1. **NEVER commit `terraform.tfstate` or `.terraform/` to Git!** (State files can contain plaintext RDS database passwords!) Add these to `.gitignore`:
   ```text
   .terraform/
   *.tfstate
   *.tfstate.*
   *.tfvars
   ```
2. **In real teams (Remote State):** Instead of keeping `terraform.tfstate` on one developer's laptop, teams configure a `backend "s3"` block so Terraform stores the state file encrypted inside a shared private S3 bucket (with locking so two teammates don't run `apply` at the same time).

---

## 7. Setting Up Terraform + AWS CLI Locally (Windows)

1. **Install AWS CLI & Terraform** (PowerShell):
   ```powershell
   winget install Amazon.AWSCLI
   winget install Hashicorp.Terraform
   ```
   *(Restart your terminal afterwards and verify `aws --version` and `terraform -version`.)*
2. **Create a scoped IAM User** in AWS Console (**IAM → Users → Create user**, attach AdministratorAccess *or* EC2/S3/RDS permissions for your learning sandbox, create an **Access Key** for CLI).
   *(Never use Root Account access keys!)*
3. **Authenticate locally:**
   ```powershell
   aws configure
   # Enter: Access Key ID, Secret Access Key, Default region (us-east-1), Output format (json)
   ```

---

## 8. Essential Terraform Commands & Common Pitfalls

### Everyday Commands
```bash
terraform init          # Download AWS provider plugins (run once per directory)
terraform fmt           # Auto-format all .tf files cleanly
terraform validate      # Check HCL syntax & references before planning
terraform plan          # Preview exact AWS changes (+ create, ~ change, - destroy)
terraform apply         # Apply changes to AWS
terraform output        # Re-print outputs (like EC2 Public IP & S3 URL)
terraform state list    # List every AWS resource Terraform is currently tracking
terraform destroy       # Cleanly delete ALL resources created by this Terraform folder
```

### Top 4 Beginner Gotchas
| Mistake | What Happens | Fix |
| :--- | :--- | :--- |
| Editing AWS resources manually in the Console after creating them with Terraform | **Configuration Drift** — next `terraform apply` will revert your manual Console edits! | Once Terraform manages a resource, make changes in `.tf` files only. |
| Missing `egress` rule in `aws_security_group` | Unlike the AWS Console, Terraform does **NOT** auto-add an outbound allow-all rule — your EC2 won't be able to run `apt` or `git clone`! | Always include the `egress { from_port = 0, to_port = 0, protocol = "-1", cidr_blocks = ["0.0.0.0/0"] }` block. |
| Running `terraform destroy` on a non-empty S3 bucket | AWS refuses with `BucketNotEmpty` | Set `force_destroy = true` on `aws_s3_bucket` for practice buckets. |
| Pushing `terraform.tfstate` or `terraform.tfvars` to public GitHub | Leaks AWS secrets / DB passwords | Always add `*.tfstate*`, `.terraform/`, and `*.tfvars` to `.gitignore`. |
