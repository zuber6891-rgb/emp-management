# EmpManage Setup & Deployment Guide

Everything is designed to run on **GitHub Actions** and **Supabase Cloud**—you do **not** need to install Node.js or build Android APKs on your local PC.

---

## 1. Supabase One-Time Setup (Browser Only)

1. Open your Supabase project dashboard:
   `https://supabase.com/dashboard/project/hypwlpjubgkgpybvjlxh`
2. **Create the Database Schema, RLS Policies & Storage Bucket:**
   - Go to **SQL Editor** → **New Query**.
   - Copy and run the full contents of [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql).
3. **Create the Super Admin (`sadmin`) Auth User:**
   - Go to **Authentication** → **Users** → **Add User** → **Create new user**:
     - Email: `sadmin@internal.empmanage.app`
     - Password: your chosen Super Admin password
     - Check **Auto Confirm User**
   - The database trigger (`trg_link_sadmin_auth_user`) automatically links this user to `staff_accounts` with `role = 'super_admin'` and `username = 'sadmin'`.
4. **Deploy the `manage-users` Edge Function:**
   - Either:
     - **Option A (Supabase Dashboard):** Go to **Edge Functions** → **Create a new function** named `manage-users`, paste [`supabase/functions/manage-users/index.ts`](supabase/functions/manage-users/index.ts), and click **Deploy** (with JWT verification disabled in function config, because the function itself validates the caller's JWT via `supabaseAdmin.auth.getUser(jwt)`).
     - **Option B (GitHub Actions):** Add `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` to GitHub Repository Secrets, and set Repository Variable `ENABLE_SUPABASE_DEPLOY = true`.

---

## 2. GitHub Repository Setup (APK + iPhone Web Link)

1. Push `c:\Intel\repos\emp-management` to a GitHub repository (`main` branch).
2. In your GitHub repo **Settings → Pages**:
   - Set **Source** to **GitHub Actions**.
3. In **Settings → Actions → General → Workflow permissions**:
   - Enable **Read and write permissions** (so the workflow can publish the APK release for in-app updates).
4. Every time you push a commit to `main`:
   - **Android APK:** Go to the **Actions** tab → click the latest workflow run → download `emp-management-apk-v1.0.x` from **Artifacts** (or download from **Releases**).
   - **iPhone Web Link:** Open `https://<your-github-username>.github.io/<your-repo-name>/` in Safari on iPhone, then tap **Share → Add to Home Screen** for an app-like experience!
   - **In-App Auto-Update Popup:** Existing Android app users automatically check `version.json` (and Supabase `app_releases`). When a newer version is built, they see a popup with **Download Update Now**, **Remind Me After 5 Days**, or **Decline**.
