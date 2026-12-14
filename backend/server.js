require("dotenv").config();

const express = require("express");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const crypto = require("crypto");
const path = require("path");
const { Pool } = require("pg");

const app = express();
app.set("trust proxy", 1);

const IS_VERCEL = Boolean(process.env.VERCEL);
const IS_PROD = process.env.NODE_ENV === "production" || IS_VERCEL;
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "..", "public");

// ==========================================
// CONFIGURATION
// ==========================================

function cleanDatabaseUrl(raw) {
    // Neon URLs include channel_binding=require, which the pg driver does not need.
    try {
        const u = new URL(raw);
        u.searchParams.delete("channel_binding");
        return u.toString();
    } catch {
        return raw;
    }
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
    throw new Error("DATABASE_URL is not set. Add it in Vercel (Settings > Environment Variables) or in .env.");
}

const SESSION_SECRET = process.env.SESSION_SECRET || (IS_PROD ? "" : "development-secret-change-me");
if (!SESSION_SECRET) {
    throw new Error("SESSION_SECRET is not set. Add a long random value in Vercel environment variables.");
}

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (IS_PROD ? "" : "ChangeThisPassword123!");

// Vercel serverless functions accept request bodies up to 4.5 MB.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

// ==========================================
// DATABASE (Neon Postgres)
// ==========================================

const pool = new Pool({
    connectionString: cleanDatabaseUrl(DATABASE_URL),
    ssl: /localhost|127\.0\.0\.1/.test(DATABASE_URL) ? false : { rejectUnauthorized: true },
    max: IS_VERCEL ? 3 : 10,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000
});

pool.on("error", err => console.error("Postgres pool error:", err.message));

const query = (text, params) => pool.query(text, params);

const defaults = {
    name: "Jobin John",
    eyebrow: "Developer · Video Editor · Visual Creator",
    headline: "Building digital experiences with a creative point of view.",
    intro: "I'm Jobin, a Computer Science student who enjoys turning ideas into useful digital products and visual stories.",
    about: "I’m a CSE student, developer, video editor and visual creator. I enjoy exploring technology, building practical projects, and creating thoughtful visual experiences.",
    location: "Thamarassery, Kozhikode, Kerala",
    email: "jobinjohn@gmail.com",
    phone: "+91 9746669077",
    college: "College of Engineering Thalassery · KTU",
    degree: "B.Tech Computer Science and Engineering",
    github: "https://github.com/",
    linkedin: "https://linkedin.com/",
    instagram: "https://instagram.com/",
    whatsapp: "919746669077",
    resume: "",
    portrait: "",
    skills: JSON.stringify([
        "Java", "C", "Python", "HTML", "CSS", "JavaScript", "TypeScript",
        "DaVinci Resolve", "Lightroom", "Videography", "Photography"
    ])
};

async function initDatabase() {
    await query(`
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS projects (
            id SERIAL PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT DEFAULT 'Development',
            description TEXT DEFAULT '',
            tech TEXT DEFAULT '',
            live_url TEXT DEFAULT '',
            github_url TEXT DEFAULT '',
            image TEXT DEFAULT '',
            featured INTEGER DEFAULT 0,
            sort_order INTEGER DEFAULT 0,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS messages (
            id SERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            read INTEGER DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS photographs (
            id SERIAL PRIMARY KEY,
            title TEXT NOT NULL DEFAULT '',
            description TEXT DEFAULT '',
            image TEXT NOT NULL,
            sort_order INTEGER DEFAULT 0,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS files (
            name TEXT PRIMARY KEY,
            content_type TEXT NOT NULL,
            data BYTEA NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    for (const [key, value] of Object.entries(defaults)) {
        await query(
            "INSERT INTO settings(key, value) VALUES($1, $2) ON CONFLICT (key) DO NOTHING",
            [key, value]
        );
    }

    if (ADMIN_PASSWORD) {
        const existing = await query("SELECT id FROM users WHERE username = $1", [ADMIN_USERNAME]);
        if (!existing.rows.length) {
            await query(
                "INSERT INTO users(username, password_hash) VALUES($1, $2) ON CONFLICT (username) DO NOTHING",
                [ADMIN_USERNAME, bcrypt.hashSync(ADMIN_PASSWORD, 12)]
            );
        }
    } else {
        console.warn("ADMIN_PASSWORD is not set; no admin user will be created.");
    }
}

// Run schema setup once per server instance; every request waits for it.
let readyPromise = null;
const ready = () => {
    if (!readyPromise) {
        readyPromise = initDatabase().catch(err => {
            readyPromise = null; // retry on the next request
            throw err;
        });
    }
    return readyPromise;
};

// Wrap async route handlers so errors reach the error handler.
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.use(wrap(async (req, res, next) => {
    await ready();
    next();
}));

// ==========================================
// MIDDLEWARE
// ==========================================

app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: "2mb" }));

// ==========================================
// STATELESS SESSIONS (signed cookie)
// ==========================================

const COOKIE_NAME = "portfolio_session";
const SESSION_MS = 8 * 60 * 60 * 1000;

const sign = value => crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("base64url");

function createToken(user) {
    const payload = Buffer.from(JSON.stringify({
        id: user.id,
        username: user.username,
        exp: Date.now() + SESSION_MS
    })).toString("base64url");
    return `${payload}.${sign(payload)}`;
}

function readToken(token) {
    if (!token || typeof token !== "string") return null;
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;

    const expected = sign(payload);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
        const data = JSON.parse(Buffer.from(payload, "base64url").toString());
        if (!data.exp || data.exp < Date.now()) return null;
        return { id: data.id, username: data.username };
    } catch {
        return null;
    }
}

function getCookie(req, name) {
    const header = req.headers.cookie || "";
    for (const part of header.split(";")) {
        const [k, ...v] = part.trim().split("=");
        if (k === name) return decodeURIComponent(v.join("="));
    }
    return null;
}

const cookieOptions = () =>
    `Path=/; HttpOnly; SameSite=Lax;${IS_PROD ? " Secure;" : ""}`;

const auth = (req, res, next) => {
    const user = readToken(getCookie(req, COOKIE_NAME));
    if (!user) {
        return res.status(401).json({ error: "Please log in." });
    }
    req.user = user;
    next();
};

// ==========================================
// FILE UPLOADS (stored in Postgres)
// ==========================================

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const EXT_BY_TYPE = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "application/pdf": ".pdf"
};

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (req, file, cb) => {
        if (![...IMAGE_TYPES, "application/pdf"].includes(file.mimetype)) {
            return cb(new Error("Unsupported file type."));
        }
        cb(null, true);
    }
});

const resumeUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES },
    fileFilter: (req, file, cb) => {
        const valid =
            file.mimetype === "application/pdf" &&
            path.extname(file.originalname).toLowerCase() === ".pdf";
        if (!valid) return cb(new Error("Only PDF files are allowed."));
        cb(null, true);
    }
});

const uploadErrorMessage = (err, label) =>
    err.code === "LIMIT_FILE_SIZE" ? `${label} must be smaller than 4 MB.` : err.message;

const isPdf = buffer => buffer.length >= 5 && buffer.subarray(0, 5).toString() === "%PDF-";

async function storeFile(file) {
    const name =
        Date.now() + "-" + crypto.randomBytes(6).toString("hex") + (EXT_BY_TYPE[file.mimetype] || "");
    await query(
        "INSERT INTO files(name, content_type, data) VALUES($1, $2, $3)",
        [name, file.mimetype, file.buffer]
    );
    return "/uploads/" + name;
}

async function deleteLocalUpload(url) {
    if (!url || typeof url !== "string" || !url.startsWith("/uploads/")) return;
    const name = url.slice("/uploads/".length);
    if (!name || path.basename(name) !== name) return;
    await query("DELETE FROM files WHERE name = $1", [name]);
}

async function serveFile(req, res) {
    const result = await query("SELECT content_type, data FROM files WHERE name = $1", [req.params.name]);
    if (!result.rows.length) return res.status(404).json({ error: "File not found." });

    const { content_type, data } = result.rows[0];
    res.set({
        "Content-Type": content_type,
        "Content-Length": data.length,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
    });
    res.send(data);
}

app.get("/uploads/:name", wrap(serveFile));
app.get("/api/files/:name", wrap(serveFile));

// ==========================================
// DATABASE HELPERS
// ==========================================

const getSettings = async () => {
    const { rows } = await query("SELECT key, value FROM settings");
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
};

const getProjects = async () =>
    (await query("SELECT * FROM projects ORDER BY featured DESC, sort_order ASC, id DESC")).rows;

const getPhotographs = async () =>
    (await query("SELECT * FROM photographs ORDER BY sort_order ASC, id DESC")).rows;

const saveSetting = (key, value, client = pool) =>
    client.query(
        "INSERT INTO settings(key, value) VALUES($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
        [key, value]
    );

const toId = value => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
};

const badId = res => res.status(400).json({ error: "Invalid id." });

// ==========================================
// PUBLIC PORTFOLIO API
// ==========================================

app.get("/api/public", wrap(async (req, res) => {
    const [settings, projects, photographs] = await Promise.all([
        getSettings(), getProjects(), getPhotographs()
    ]);

    let skills = [];
    try {
        skills = JSON.parse(settings.skills || "[]");
    } catch {
        skills = [];
    }

    res.json({ settings, skills, projects, photographs });
}));

// ==========================================
// CONTACT FORM
// ==========================================

app.post("/api/contact", wrap(async (req, res) => {
    const { name, email, message } = req.body || {};

    if (!name?.trim() || !email?.trim() || !message?.trim()) {
        return res.status(400).json({ error: "Please complete all fields." });
    }

    await query(
        "INSERT INTO messages(name, email, message) VALUES($1, $2, $3)",
        [name.trim(), email.trim(), message.trim()]
    );

    res.json({ ok: true });
}));

// ==========================================
// ADMIN LOGIN / LOGOUT / CHECK
// ==========================================

app.post("/api/login", wrap(async (req, res) => {
    const { username, password } = req.body || {};

    const { rows } = await query("SELECT * FROM users WHERE username = $1", [String(username || "")]);
    const user = rows[0];

    if (!user || !bcrypt.compareSync(String(password || ""), user.password_hash)) {
        return res.status(401).json({ error: "Incorrect username or password." });
    }

    const token = createToken(user);
    res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieOptions()} Max-Age=${SESSION_MS / 1000}`
    );
    res.json({ ok: true });
}));

app.post("/api/logout", (req, res) => {
    res.setHeader("Set-Cookie", `${COOKIE_NAME}=; ${cookieOptions()} Max-Age=0`);
    res.json({ ok: true });
});

app.get("/api/admin/me", auth, (req, res) => {
    res.json({ user: req.user });
});

// ==========================================
// ADMIN DASHBOARD DATA
// ==========================================

app.get("/api/admin/data", auth, wrap(async (req, res) => {
    const [settings, projects, photographs, messages] = await Promise.all([
        getSettings(),
        getProjects(),
        getPhotographs(),
        query("SELECT * FROM messages ORDER BY id DESC").then(r => r.rows)
    ]);
    res.json({ settings, projects, photographs, messages });
}));

// ==========================================
// UPDATE PROFILE SETTINGS
// ==========================================

app.put("/api/admin/settings", auth, wrap(async (req, res) => {
    const allowed = [
        "name", "eyebrow", "headline", "intro", "about", "location", "email",
        "phone", "college", "degree", "github", "linkedin", "instagram",
        "whatsapp", "theme", "portrait", "skills"
    ];

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        for (const [key, value] of Object.entries(req.body || {})) {
            if (allowed.includes(key)) await saveSetting(key, String(value), client);
        }
        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
    } finally {
        client.release();
    }

    res.json({ ok: true });
}));

// ==========================================
// IMAGE / PDF UPLOAD
// ==========================================

app.post("/api/admin/upload", auth, (req, res, next) => {
    upload.single("file")(req, res, err => {
        if (err) return res.status(400).json({ error: uploadErrorMessage(err, "File") });
        if (!req.file) return res.status(400).json({ error: "Choose a valid image or PDF." });

        if (req.file.mimetype === "application/pdf" && !isPdf(req.file.buffer)) {
            return res.status(400).json({ error: "Invalid PDF file." });
        }

        storeFile(req.file)
            .then(url => res.json({ url }))
            .catch(next);
    });
});

// ==========================================
// RESUME / CV UPLOAD AND DELETE
// ==========================================

app.post("/api/admin/resume", auth, (req, res, next) => {
    resumeUpload.single("file")(req, res, err => {
        if (err) return res.status(400).json({ error: uploadErrorMessage(err, "PDF") });
        if (!req.file) return res.status(400).json({ error: "Please select a PDF file." });
        if (!isPdf(req.file.buffer)) return res.status(400).json({ error: "Invalid PDF file." });

        (async () => {
            const oldUrl = (await getSettings()).resume || "";
            const newUrl = await storeFile(req.file);
            await saveSetting("resume", newUrl);
            if (oldUrl && oldUrl !== newUrl) await deleteLocalUpload(oldUrl);
            res.json({ ok: true, url: newUrl, message: "Resume uploaded successfully." });
        })().catch(next);
    });
});

app.delete("/api/admin/resume", auth, wrap(async (req, res) => {
    const oldUrl = (await getSettings()).resume || "";
    await saveSetting("resume", "");
    await deleteLocalUpload(oldUrl);
    res.json({ ok: true, message: "Resume deleted successfully." });
}));

// ==========================================
// PROJECTS
// ==========================================

const projectValues = p => [
    p.title.trim(),
    p.category || "Development",
    p.description || "",
    p.tech || "",
    p.live_url || "",
    p.github_url || "",
    p.image || "",
    p.featured ? 1 : 0,
    Number(p.sort_order) || 0
];

app.post("/api/admin/projects", auth, wrap(async (req, res) => {
    const p = req.body || {};
    if (!p.title?.trim()) return res.status(400).json({ error: "Project title is required." });

    const { rows } = await query(
        `INSERT INTO projects(title, category, description, tech, live_url, github_url, image, featured, sort_order)
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
        projectValues(p)
    );

    res.json({ ok: true, id: rows[0].id });
}));

app.put("/api/admin/projects/:id", auth, wrap(async (req, res) => {
    const id = toId(req.params.id);
    if (!id) return badId(res);

    const p = req.body || {};
    if (!p.title?.trim()) return res.status(400).json({ error: "Project title is required." });

    await query(
        `UPDATE projects
         SET title = $1, category = $2, description = $3, tech = $4, live_url = $5,
             github_url = $6, image = $7, featured = $8, sort_order = $9
         WHERE id = $10`,
        [...projectValues(p), id]
    );

    res.json({ ok: true });
}));

app.delete("/api/admin/projects/:id", auth, wrap(async (req, res) => {
    const id = toId(req.params.id);
    if (!id) return badId(res);

    await query("DELETE FROM projects WHERE id = $1", [id]);
    res.json({ ok: true });
}));

// ==========================================
// PHOTOGRAPHY GALLERY
// ==========================================

app.post("/api/admin/photographs", auth, wrap(async (req, res) => {
    const p = req.body || {};
    if (!p.title?.trim() || !p.image?.trim()) {
        return res.status(400).json({ error: "Photo title and image are required." });
    }

    const { rows } = await query(
        "INSERT INTO photographs(title, description, image, sort_order) VALUES($1, $2, $3, $4) RETURNING id",
        [p.title.trim(), (p.description || "").trim(), p.image.trim(), Number(p.sort_order) || 0]
    );

    res.json({ ok: true, id: rows[0].id });
}));

app.put("/api/admin/photographs/:id", auth, wrap(async (req, res) => {
    const id = toId(req.params.id);
    if (!id) return badId(res);

    const p = req.body || {};
    if (!p.title?.trim() || !p.image?.trim()) {
        return res.status(400).json({ error: "Photo title and image are required." });
    }

    const old = (await query("SELECT image FROM photographs WHERE id = $1", [id])).rows[0];

    await query(
        "UPDATE photographs SET title = $1, description = $2, image = $3, sort_order = $4 WHERE id = $5",
        [p.title.trim(), (p.description || "").trim(), p.image.trim(), Number(p.sort_order) || 0, id]
    );

    if (old && old.image !== p.image) await deleteLocalUpload(old.image);
    res.json({ ok: true });
}));

app.delete("/api/admin/photographs/:id", auth, wrap(async (req, res) => {
    const id = toId(req.params.id);
    if (!id) return badId(res);

    const photo = (await query("SELECT image FROM photographs WHERE id = $1", [id])).rows[0];
    await query("DELETE FROM photographs WHERE id = $1", [id]);
    if (photo) await deleteLocalUpload(photo.image);
    res.json({ ok: true });
}));

// ==========================================
// MESSAGES
// ==========================================

app.patch("/api/admin/messages/:id", auth, wrap(async (req, res) => {
    const id = toId(req.params.id);
    if (!id) return badId(res);

    await query("UPDATE messages SET read = 1 WHERE id = $1", [id]);
    res.json({ ok: true });
}));

app.delete("/api/admin/messages/:id", auth, wrap(async (req, res) => {
    const id = toId(req.params.id);
    if (!id) return badId(res);

    await query("DELETE FROM messages WHERE id = $1", [id]);
    res.json({ ok: true });
}));

// ==========================================
// CHANGE ADMIN PASSWORD
// ==========================================

app.post("/api/admin/password", auth, wrap(async (req, res) => {
    const { current, next } = req.body || {};

    if (!next || next.length < 10) {
        return res.status(400).json({ error: "New password must be at least 10 characters." });
    }

    const user = (await query("SELECT * FROM users WHERE id = $1", [req.user.id])).rows[0];

    if (!user || !bcrypt.compareSync(String(current || ""), user.password_hash)) {
        return res.status(400).json({ error: "Current password is incorrect." });
    }

    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [bcrypt.hashSync(next, 12), user.id]);
    res.json({ ok: true });
}));

// ==========================================
// LOCAL-ONLY FRONTEND SERVING (Vercel serves /public itself)
// ==========================================

if (!IS_VERCEL) {
    app.use(express.static(PUBLIC_DIR));
    app.get("/admin", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "admin.html")));
    app.get("*", (req, res, next) => {
        if (req.path.startsWith("/api/")) return res.status(404).json({ error: "Not found" });
        res.sendFile(path.join(PUBLIC_DIR, "index.html"), err => { if (err) next(err); });
    });
}

// ==========================================
// ERROR HANDLER
// ==========================================

app.use((err, req, res, next) => {
    console.error(err);
    if (res.headersSent) return next(err);
    res.status(500).json({ error: "Internal server error." });
});

// ==========================================
// START (local only; Vercel imports the app)
// ==========================================

if (require.main === module) {
    app.listen(PORT, () => console.log(`Portfolio running on http://localhost:${PORT}`));
}

module.exports = app;
