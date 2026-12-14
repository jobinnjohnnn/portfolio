# Jobin John Portfolio (Vercel + Neon Postgres)

## Structure
- `public/` static site (index, admin UI, CSS, browser JS), served by Vercel
- `api/[...path].js` Vercel serverless entry that loads the Express app
- `backend/server.js` Express API (Postgres, uploads, admin login)
- `vercel.json` Vercel config

## What changed from the SQLite version
- Data now lives in **Neon Postgres** (tables are created automatically on first request).
- Uploaded images and the resume PDF are stored in the database (`files` table) and served from `/uploads/<name>`.
- Admin login uses a signed, HttpOnly cookie, so it works across serverless instances.
- Upload limit is **4 MB** (Vercel's request body limit is 4.5 MB).

## Deploy to Vercel
1. Push this folder's contents to a GitHub repository (project root = repo root).
2. Import the repo in Vercel. No build settings are needed.
3. Add these Environment Variables (Settings > Environment Variables), then deploy:
   - `DATABASE_URL`: your Neon connection string
   - `SESSION_SECRET`: a long random string (`openssl rand -hex 32`)
   - `ADMIN_USERNAME`
   - `ADMIN_PASSWORD`: a strong password
   - `NODE_ENV` = `production`
4. Open `/` for the site and `/admin` to log in.

Note: the admin user is created only if that username doesn't exist yet. To change the password afterwards, use the admin panel's change-password form.

## Local development
```bash
npm install
cp .env.example .env   # fill in DATABASE_URL etc.
npm start              # http://localhost:3000 and /admin
```
