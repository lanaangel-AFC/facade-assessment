// Facade Assessment: which project each API request touches (see server/auth.ts).
import type { Express } from "express";
import { registerAuth, type ProjectRule, type BodyRule } from "./auth";
import { sqlite } from "./storage";

const N = "(\\d+)";
const rule = (prefix: string, sql: string): ProjectRule => ({ re: new RegExp(`^/api/${prefix}/${N}(?:/|$)`), sql });

const PATH_RULES: ProjectRule[] = [
  rule("projects", `SELECT id FROM projects WHERE id = ?`),
  { re: new RegExp(`^/api/export/[a-z-]+/${N}(?:/|$)`), sql: `SELECT id FROM projects WHERE id = ?` },
  rule("systems", `SELECT project_id FROM facade_systems WHERE id = ?`),
  rule("observations", `SELECT project_id FROM observations WHERE id = ?`),
  rule("recommendations", `SELECT project_id FROM recommendations WHERE id = ?`),
  rule("photos", `SELECT project_id FROM photos WHERE id = ?`),
  rule("elevations", `SELECT project_id FROM elevations WHERE id = ?`),
  rule("elevation-pins", `SELECT e.project_id FROM elevation_pins p JOIN elevations e ON e.id = p.elevation_id WHERE p.id = ?`),
  rule("observation-groups", `SELECT project_id FROM observation_groups WHERE id = ?`),
  rule("observation-locations", `SELECT o.project_id FROM observation_locations l JOIN observations o ON o.id = l.observation_id WHERE l.id = ?`),
  rule("indicators", `SELECT project_id FROM custom_indicators WHERE id = ?`),
  rule("drops", `SELECT project_id FROM drops WHERE id = ?`),
  rule("custom-defect-categories", `SELECT project_id FROM custom_defect_categories WHERE id = ?`),
  rule("project-roof-levels", `SELECT project_id FROM project_roof_levels WHERE id = ?`),
  rule("issues", `SELECT project_id FROM report_issues WHERE id = ?`),
  rule("project-documents", `SELECT project_id FROM project_documents WHERE id = ?`),
  {
    re: /^\/api\/uploads\/(?:elevations\/)?([^/]+)$/,
    sql: `WITH v(f) AS (SELECT ?) SELECT COALESCE(
      (SELECT project_id FROM photos WHERE filename = (SELECT f FROM v) LIMIT 1),
      (SELECT project_id FROM elevations WHERE filename = (SELECT f FROM v) LIMIT 1)
    ) AS p`,
  },
];

const AI = /^\/api\/ai\//;
const BODY_RULES: BodyRule[] = [
  { field: "projectId", sql: `SELECT id FROM projects WHERE id = ?` },
  { field: "systemId", sql: `SELECT project_id FROM facade_systems WHERE id = ?` },
  { field: "issueId", sql: `SELECT project_id FROM report_issues WHERE id = ?` },
  { field: "observationId", sql: `SELECT project_id FROM observations WHERE id = ?`, paths: AI },
  { field: "photoIds", sql: `SELECT project_id FROM photos WHERE id = ?`, paths: AI },
  { field: "sourceId", sql: `SELECT project_id FROM observation_groups WHERE id = ?`, paths: /^\/api\/observation-groups\/merge$/ },
  { field: "targetId", sql: `SELECT project_id FROM observation_groups WHERE id = ?`, paths: /^\/api\/observation-groups\/merge$/ },
];

export function registerAccess(app: Express) {
  registerAuth(app, {
    db: sqlite,
    appName: "Facade Assessment",
    ownerEmails: ["lana.m.angel@outlook.com", "goozywooze@gmail.com"],
    pathRules: PATH_RULES,
    bodyRules: BODY_RULES,
    isPublic: (path) => path.startsWith("/api/public/"),
    // App-wide settings (including the OpenAI key) are admin-only to change.
    isAdminOnly: (path, method) => path.startsWith("/api/settings") && method !== "GET",
  });
}
