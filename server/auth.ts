// Sign-in and per-project access (shared design across AFC apps).
//
// - Individual accounts (email + password). The first account is created from the
//   sign-in page by the owner (OWNER_EMAILS) and is an admin.
// - Admins see every project and manage users on the Users page.
// - Other users only see projects an admin has given them. Projects they create
//   are given to them automatically.
// - Sessions are random tokens in an HttpOnly cookie, stored hashed in SQLite, so a
//   redeploy does not sign anyone out. 30-day sliding expiry.
// - Optional machine access for other apps: header "x-api-key" matching the
//   API_ACCESS_KEY environment variable (acts as admin). Unset = disabled.
import type { Express, Request, Response, NextFunction } from "express";
import crypto from "crypto";

type DB = any; // better-sqlite3 Database

export type AuthUser = {
  id: number; email: string; name: string; role: "admin" | "user";
  active: boolean; mustChangePassword: boolean; projectIds: number[];
};

// A rule maps a request to the project it touches. `re` is tested against the
// path (first capture = lookup value); `sql` takes that value and returns a row
// whose first column is the project id.
export type ProjectRule = { re: RegExp; sql: string };
export type BodyRule = { field: string; sql: string; paths?: RegExp };

export type AuthOptions = {
  db: DB;
  appName: string;
  ownerEmails: string[];
  pathRules: ProjectRule[];
  bodyRules: BodyRule[];
  // Both receive the full path (e.g. "/api/share/abc") and the HTTP method.
  isPublic: (path: string, method: string) => boolean;
  isAdminOnly: (path: string, method: string) => boolean;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { authUser?: AuthUser | null }
  }
}

const COOKIE = "afc_sid";
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

function hashPassword(pw: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(pw: string, stored: string): boolean {
  const [kind, salt, hash] = String(stored || "").split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const normEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();

export function registerAuth(app: Express, opts: AuthOptions) {
  const { db } = opts;
  const owners = opts.ownerEmails.map(normEmail);

  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS auth_user_projects (
      user_id INTEGER NOT NULL,
      project_id INTEGER NOT NULL,
      PRIMARY KEY (user_id, project_id)
    );
    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  try { db.prepare(`DELETE FROM auth_sessions WHERE expires_at < ?`).run(new Date().toISOString()); } catch { /* ignore */ }

  const userCount = () => (db.prepare(`SELECT COUNT(*) AS n FROM auth_users`).get() as any).n as number;
  const projectIdsOf = (userId: number) =>
    (db.prepare(`SELECT project_id FROM auth_user_projects WHERE user_id = ? ORDER BY project_id`).all(userId) as any[]).map((r) => r.project_id as number);
  const toUser = (r: any): AuthUser | null => r ? ({
    id: r.id, email: r.email, name: r.name, role: r.role === "admin" ? "admin" : "user",
    active: !!r.active, mustChangePassword: !!r.must_change_password, projectIds: projectIdsOf(r.id),
  }) : null;
  const getUser = (id: number) => toUser(db.prepare(`SELECT * FROM auth_users WHERE id = ?`).get(id));
  const setProjects = (userId: number, ids: unknown) => {
    if (!Array.isArray(ids)) return;
    db.prepare(`DELETE FROM auth_user_projects WHERE user_id = ?`).run(userId);
    const ins = db.prepare(`INSERT OR IGNORE INTO auth_user_projects (user_id, project_id) VALUES (?, ?)`);
    for (const p of ids) if (Number.isFinite(Number(p))) ins.run(userId, Number(p));
  };

  const isHttps = (req: Request) => req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https");
  const setCookie = (req: Request, res: Response, token: string, maxAgeSec: number) => {
    res.append("Set-Cookie", `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${isHttps(req) ? "; Secure" : ""}`);
  };
  const startSession = (req: Request, res: Response, userId: number) => {
    const token = crypto.randomBytes(32).toString("hex");
    const now = new Date();
    const exp = new Date(now.getTime() + SESSION_DAYS * 86400_000);
    db.prepare(`INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
      .run(sha256(token), userId, exp.toISOString(), now.toISOString());
    db.prepare(`UPDATE auth_users SET last_login_at = ? WHERE id = ?`).run(now.toISOString(), userId);
    setCookie(req, res, token, SESSION_DAYS * 86400);
  };

  // Resolve the signed-in user for every request.
  app.use((req: Request, res: Response, next: NextFunction) => {
    req.authUser = null;
    const key = process.env.API_ACCESS_KEY;
    const sent = req.headers["x-api-key"];
    if (key && typeof sent === "string" && sent.length === key.length && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(key))) {
      req.authUser = { id: 0, email: "api", name: "API", role: "admin", active: true, mustChangePassword: false, projectIds: [] };
      return next();
    }
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (!token) return next();
    const s: any = db.prepare(`SELECT * FROM auth_sessions WHERE token_hash = ?`).get(sha256(token));
    if (!s || s.expires_at < new Date().toISOString()) return next();
    const u = getUser(s.user_id);
    if (!u || !u.active) return next();
    req.authUser = u;
    // Sliding expiry: renew when less than half the period is left.
    const left = new Date(s.expires_at).getTime() - Date.now();
    if (left < (SESSION_DAYS * 86400_000) / 2) {
      const exp = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
      db.prepare(`UPDATE auth_sessions SET expires_at = ? WHERE token_hash = ?`).run(exp, sha256(token));
      setCookie(req, res, token, SESSION_DAYS * 86400);
    }
    next();
  });

  // ---- Auth endpoints (always reachable) ----
  const failed = new Map<string, { n: number; until: number }>();
  const tooMany = (ip: string) => { const f = failed.get(ip); return !!f && f.n >= 10 && f.until > Date.now(); };
  const noteFail = (ip: string) => {
    const f = failed.get(ip);
    if (!f || f.until < Date.now()) failed.set(ip, { n: 1, until: Date.now() + 15 * 60_000 });
    else f.n++;
  };

  app.get("/api/auth/me", (req, res) => {
    res.json({ user: req.authUser ?? null, setupRequired: userCount() === 0, appName: opts.appName });
  });

  app.post("/api/auth/setup", (req, res) => {
    if (userCount() > 0) return res.status(400).json({ message: "Setup has already been done. Please sign in." });
    const email = normEmail(req.body?.email);
    const name = String(req.body?.name ?? "").trim();
    const password = String(req.body?.password ?? "");
    if (!owners.includes(email)) return res.status(403).json({ message: "This email can't create the first account." });
    if (password.length < MIN_PASSWORD) return res.status(400).json({ message: `Use at least ${MIN_PASSWORD} characters.` });
    const info = db.prepare(`INSERT INTO auth_users (email, name, password_hash, role, active, must_change_password, created_at) VALUES (?, ?, ?, 'admin', 1, 0, ?)`)
      .run(email, name || email, hashPassword(password), new Date().toISOString());
    startSession(req, res, Number(info.lastInsertRowid));
    res.json({ user: getUser(Number(info.lastInsertRowid)) });
  });

  app.post("/api/auth/login", (req, res) => {
    const ip = String(req.ip || "");
    if (tooMany(ip)) return res.status(429).json({ message: "Too many attempts. Try again in 15 minutes." });
    const email = normEmail(req.body?.email);
    const password = String(req.body?.password ?? "");
    const row: any = db.prepare(`SELECT * FROM auth_users WHERE email = ?`).get(email);
    if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
      noteFail(ip);
      return res.status(401).json({ message: "Email or password is incorrect." });
    }
    failed.delete(ip);
    startSession(req, res, row.id);
    res.json({ user: getUser(row.id) });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    if (token) db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).run(sha256(token));
    setCookie(req, res, "", 0);
    res.json({ ok: true });
  });

  app.post("/api/auth/change-password", (req, res) => {
    const u = req.authUser;
    if (!u || u.id === 0) return res.status(401).json({ message: "Please sign in." });
    const row: any = db.prepare(`SELECT * FROM auth_users WHERE id = ?`).get(u.id);
    const current = String(req.body?.currentPassword ?? "");
    const next = String(req.body?.newPassword ?? "");
    if (!verifyPassword(current, row.password_hash)) return res.status(400).json({ message: "Current password is incorrect." });
    if (next.length < MIN_PASSWORD) return res.status(400).json({ message: `Use at least ${MIN_PASSWORD} characters.` });
    db.prepare(`UPDATE auth_users SET password_hash = ?, must_change_password = 0 WHERE id = ?`).run(hashPassword(next), u.id);
    // Sign out other devices, keep this one.
    const token = parseCookies(req.headers.cookie)[COOKIE];
    db.prepare(`DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?`).run(u.id, sha256(token || ""));
    res.json({ user: getUser(u.id) });
  });

  // ---- Gate: everything else under /api needs a signed-in user ----
  const projectsTouched = (path: string, reqBody: unknown): number[] => {
    const ids = new Set<number>();
    for (const r of opts.pathRules) {
      const m = path.match(r.re);
      if (!m) continue;
      const row: any = db.prepare(r.sql).get(decodeURIComponent(m[1]));
      const v = row ? Object.values(row)[0] : undefined;
      if (v != null) ids.add(Number(v));
      break; // first matching rule wins
    }
    const body = reqBody && typeof reqBody === "object" ? reqBody : {};
    for (const r of opts.bodyRules) {
      if (r.paths && !r.paths.test(path)) continue;
      const raw = (body as any)[r.field];
      const vals = Array.isArray(raw) ? raw : raw == null || raw === "" ? [] : [raw];
      for (const val of vals) {
        const row: any = db.prepare(r.sql).get(val);
        const v = row ? Object.values(row)[0] : undefined;
        if (v != null) ids.add(Number(v));
      }
    }
    return Array.from(ids);
  };

  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    const fullPath = req.baseUrl + req.path;
    if (req.path.startsWith("/auth/") || opts.isPublic(fullPath, req.method)) return next();
    const u = req.authUser;
    if (!u) return res.status(401).json({ message: "Please sign in." });
    if (u.mustChangePassword) return res.status(403).json({ message: "Please set a new password first." });
    if (opts.isAdminOnly(fullPath, req.method) && u.role !== "admin") return res.status(403).json({ message: "Only an admin can do this." });
    if (u.role === "admin") return next();

    // req.path here is relative to /api; rules are written against the full path.
    const touched = projectsTouched(fullPath, req.body);
    const allowed = new Set(u.projectIds);
    if (touched.some((p) => !allowed.has(p))) {
      return res.status(403).json({ message: "You don't have access to this project." });
    }

    // Project list: only the user's projects. New project: give it to its creator.
    if (req.path === "/projects" || req.path === "/projects/") {
      const orig = res.json.bind(res);
      if (req.method === "GET") {
        res.json = ((body: any) => orig(Array.isArray(body) ? body.filter((p: any) => allowed.has(Number(p?.id))) : body)) as any;
      } else if (req.method === "POST") {
        res.json = ((body: any) => {
          if (res.statusCode < 300 && body?.id != null) {
            db.prepare(`INSERT OR IGNORE INTO auth_user_projects (user_id, project_id) VALUES (?, ?)`).run(u.id, Number(body.id));
          }
          return orig(body);
        }) as any;
      }
    }
    next();
  });

  // ---- User management (admin only via isAdminOnly or explicit check) ----
  const requireAdmin = (req: Request, res: Response) => {
    if (req.authUser?.role !== "admin") { res.status(403).json({ message: "Only an admin can do this." }); return false; }
    return true;
  };

  app.get("/api/auth/users", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const rows = db.prepare(`SELECT * FROM auth_users ORDER BY name COLLATE NOCASE, email`).all() as any[];
    res.json(rows.map((r) => ({ ...toUser(r), lastLoginAt: r.last_login_at || null, createdAt: r.created_at })));
  });

  app.post("/api/auth/users", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const email = normEmail(req.body?.email);
    const name = String(req.body?.name ?? "").trim();
    const password = String(req.body?.password ?? "");
    const role = req.body?.role === "admin" ? "admin" : "user";
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ message: "Enter a valid email." });
    if (password.length < MIN_PASSWORD) return res.status(400).json({ message: `Temporary password needs at least ${MIN_PASSWORD} characters.` });
    if (db.prepare(`SELECT id FROM auth_users WHERE email = ?`).get(email)) return res.status(400).json({ message: "That email already has an account." });
    const info = db.prepare(`INSERT INTO auth_users (email, name, password_hash, role, active, must_change_password, created_at) VALUES (?, ?, ?, ?, 1, 1, ?)`)
      .run(email, name || email, hashPassword(password), role, new Date().toISOString());
    setProjects(Number(info.lastInsertRowid), req.body?.projectIds ?? []);
    res.status(201).json(getUser(Number(info.lastInsertRowid)));
  });

  app.patch("/api/auth/users/:id", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = Number(req.params.id);
    const row: any = db.prepare(`SELECT * FROM auth_users WHERE id = ?`).get(id);
    if (!row) return res.status(404).json({ message: "User not found" });
    const self = req.authUser!.id === id;
    const b = req.body ?? {};
    if (b.name !== undefined) db.prepare(`UPDATE auth_users SET name = ? WHERE id = ?`).run(String(b.name).trim() || row.email, id);
    if (b.role !== undefined) {
      if (self && b.role !== "admin") return res.status(400).json({ message: "You can't remove your own admin access." });
      db.prepare(`UPDATE auth_users SET role = ? WHERE id = ?`).run(b.role === "admin" ? "admin" : "user", id);
    }
    if (b.active !== undefined) {
      if (self && !b.active) return res.status(400).json({ message: "You can't deactivate your own account." });
      db.prepare(`UPDATE auth_users SET active = ? WHERE id = ?`).run(b.active ? 1 : 0, id);
      if (!b.active) db.prepare(`DELETE FROM auth_sessions WHERE user_id = ?`).run(id);
    }
    if (b.password !== undefined) {
      const pw = String(b.password);
      if (pw.length < MIN_PASSWORD) return res.status(400).json({ message: `Temporary password needs at least ${MIN_PASSWORD} characters.` });
      db.prepare(`UPDATE auth_users SET password_hash = ?, must_change_password = ? WHERE id = ?`).run(hashPassword(pw), self ? 0 : 1, id);
      if (!self) db.prepare(`DELETE FROM auth_sessions WHERE user_id = ?`).run(id);
    }
    if (b.projectIds !== undefined) setProjects(id, b.projectIds);
    res.json(getUser(id));
  });

  app.delete("/api/auth/users/:id", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const id = Number(req.params.id);
    if (req.authUser!.id === id) return res.status(400).json({ message: "You can't delete your own account." });
    db.prepare(`DELETE FROM auth_sessions WHERE user_id = ?`).run(id);
    db.prepare(`DELETE FROM auth_user_projects WHERE user_id = ?`).run(id);
    db.prepare(`DELETE FROM auth_users WHERE id = ?`).run(id);
    res.json({ ok: true });
  });
}
