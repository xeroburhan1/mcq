# Complexity IT Job Care — MCQ Exam Portal

Student site + admin panel for timed MCQ mock tests (e.g. *Bangladesh Bank AD ICT Special Batch · Mock Test-03*).
Built for **Vercel**: a static React app plus one serverless function (`api/[...path].js`) on a Postgres database.

## What it does
**Students** — register/login (email or phone) · home with *Ongoing / Upcoming / Previous* exams · time window (10 AM – 12 PM) and personal duration (1 hour) · one question at a time with palette, mark-for-review, autosave, offline backup, server-side timer and auto-submit · after submitting: **overview only** (answered / left / marked), no score · when the result time arrives: **my marks, rank, correct / wrong / skipped / negative marking, accuracy, section-wise, then the leaderboard**, and a **detailed view** of every answer with the right option and explanation.

**Admin** — create exams with every input (title, program line, instructions, open/close time, duration, +mark, −mark, skip mark, result time: at close / custom / manual release, shuffle, batch audience) · live preview of the exam header · **question studio**: AI generate (Groq), upload PDF / Word / Excel / CSV / text / images, paste text (English or Bangla), or type manually; AI-fill missing answers (flagged "check"), AI explanations · publish/unpublish, duplicate, delete · results dashboard (distribution, per-question analysis, who is writing now, force-submit, regrade, release/hide) · export **Excel (.xlsx, 4 sheets)**, CSV, or **Google Sheet** · students (add, import, block, reset password) · settings, extra admins.

Marking: **+1 correct, −0.25 wrong, 0 skipped** by default, all editable per exam.

## Deploy on Vercel (≈10 minutes)
1. Push this folder to a GitHub repo and import it in Vercel (framework: *Other*; `vercel.json` already sets build + output).
2. **Storage → Create Database → Neon (Postgres)**, region *Singapore* to match `sin1`. This sets `DATABASE_URL`/`POSTGRES_URL` automatically. Tables are created on first request.
3. **Settings → Environment Variables:**

| Name | Value |
|---|---|
| `AUTH_SECRET` | a long random string (`openssl rand -hex 32`) — required |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | first admin, created on first request — required |
| `GROQ_API_KEY` | your Groq key (enables AI) |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | optional, for Google Sheets export (see below) |

4. Deploy, open `/admin`, sign in, create an exam. Change the admin password under Settings.

> **Rotate your Groq key.** It was pasted into a chat. Create a new key at console.groq.com, put it only in Vercel's env vars, and delete the old one. The key is never stored in code or the database.

### Google Sheets export (optional)
Google Cloud → create a project → enable *Google Sheets API* and *Google Drive API* → IAM → Service Accounts → create → Keys → JSON. Paste the whole JSON as `GOOGLE_SERVICE_ACCOUNT_JSON`. In Admin → Settings put **your Google email** in *Share Google Sheets with*; every export is then shared to you automatically. (Excel download needs none of this.)

## Run locally
```bash
npm install
npm run build
npm run seed:demo     # 25 real ICT/Math questions, 24 students, exams in every state
npm start             # http://localhost:3000
```
Without `DATABASE_URL` it uses a JSON file (`.data/db.json`) — local only; Vercel requires Postgres.
Dev logins: admin `admin@example.com` / `admin12345` · student `student1@example.com` / `student123`.
`npm test` runs unit tests (marking, timing, parser, xlsx). `node test/e2e.cjs <outdir>` is the Playwright mobile+desktop walkthrough (server on :3111).

## How it is protected
* Passwords: scrypt. Session: signed HttpOnly cookie, 7 days; password reset signs the user out everywhere. Login lockout and rate limits.
* The **answer key and scores never reach the browser** before the result time; the server owns the clock and deadline per attempt; late autosaves are rejected; each student can attempt once.
* Per-student shuffled question/option order.

## Adjusting
* AI models: Admin → Settings (defaults `llama-3.3-70b-versatile`, vision `meta-llama/llama-4-scout-17b-16e-instruct`) — change if Groq renames them.
* Times are entered and shown in **Asia/Dhaka**.
* Function limits: scoring happens as students submit; the leaderboard is cached after the exam ends, so large batches stay fast.
