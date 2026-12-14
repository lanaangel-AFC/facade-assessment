import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Projects (Layer 1 — Site & Project metadata)
export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  address: text("address").notNull(),
  client: text("client").notNull(),
  inspector: text("inspector").notNull(),
  afcReference: text("afc_reference").default(""),
  revision: text("revision").default("01"),
  buildingAge: text("building_age").default(""),
  buildingUse: text("building_use").default(""),
  storeyCount: text("storey_count").default(""),
  refurbishmentHistory: text("refurbishment_history").default(""),
  inspectionDates: text("inspection_dates").default("[]"), // JSON array of date strings
  inspectionScope: text("inspection_scope").default(""),
  limitations: text("limitations").default("[]"), // JSON array of limitation strings
  backgroundDocs: text("background_docs").default("[]"), // JSON array of {title, author, date}
  executiveSummary: text("executive_summary").default(""),
  inspectionStatus: text("inspection_status").default("in_progress"),
  observationGrouping: text("observation_grouping").default(""),
  projectElevations: text("project_elevations").default("[]"), // JSON array of elevation label strings for this building
  roofPlanImagePath: text("roof_plan_image_path").default(""),
  roofPlanOriginalName: text("roof_plan_original_name").default(""),
  projectContext: text("project_context").default(""),
  aiIntroduction: text("ai_introduction").default(""),
  // --- Report v2 (Stage 1 changes; projects created after this release) ---
  reportVersion: integer("report_version").default(1), // 1 = legacy export layout, 2 = Stage 1 layout
  assessmentType: text("assessment_type").default("condition"), // condition | due_diligence
  reportTitle: text("report_title").default(""), // cover/footer title; blank = default for assessmentType
  clientOnBehalfOf: text("client_on_behalf_of").default(""), // "engaged by JLL on behalf of their client ..."
  inspectionPurpose: text("inspection_purpose").default(""), // purpose / specific aim notes for 2.1
  aiBackground: text("ai_background").default(""), // 3.1 General background
  observationsOverview: text("observations_overview").default(""), // v2: 4.1 Overview
  locationDescription: text("location_description").default(""), // 3.2 Location text
  referencesIntro: text("references_intro").default(""), // 2.3 opening sentence
  authorPhone: text("author_phone").default(""), // v2 cover: report author's phone (blank = AFC_AUTHORS lookup)
  reportDate: text("report_date").default(""), // v2 cover date (YYYY-MM-DD); blank = export date
  inspectionMatrix: text("inspection_matrix").default(""), // JSON InspectionMatrix (shared/inspectionMatrix.ts); empty = legacy 2.2 export
  completedAt: text("completed_at").default(""), // Set on first successful Word export — used to auto-feed narratives into the Report Library
  createdAt: text("created_at").notNull(),
});

// Drops placed on the project roof plan (purely visual markers, not linked to observations)
export const drops = sqliteTable("drops", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  dropNumber: text("drop_number").notNull(),
  x: integer("x").notNull(), // percentage * 100 (0..10000)
  y: integer("y").notNull(), // percentage * 100 (0..10000)
  createdAt: text("created_at").notNull(),
});

// Facade Systems (Layer 2 — System/material descriptions)
export const facadeSystems = sqliteTable("facade_systems", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  name: text("name").notNull(), // e.g. "Tower curtain wall", "Annex Level 1 facade"
  location: text("location").notNull(), // e.g. "Northwest elevation, Levels 2-17"
  systemType: text("system_type").notNull(), // e.g. "Curtain wall - stick system"
  materials: text("materials").default("[]"), // JSON array of material entries
  keyFeatures: text("key_features").default("[]"), // JSON array of strings
  estimatedAge: text("estimated_age").default(""),
  relatedSystems: text("related_systems").default(""), // Free text referencing other systems
  aiDescription: text("ai_description").default(""), // AI-generated prose description
  roofTypes: text("roof_types").default("[]"), // JSON array of roof type strings (used when system is Roof)
  reportHeading: text("report_heading").default(""), // v2: systems sharing a heading are combined in 3.3
  engineerNotes: text("engineer_notes").default(""), // free-text notes read by the AI when generating the description (not exported)
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").notNull(),
});

// Observations (Layer 3 — Field-collected defect data)
export const observations = sqliteTable("observations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  systemId: integer("system_id"), // links to facade_systems
  observationId: text("observation_id").notNull(), // e.g. "4.2-1"
  location: text("location").notNull(), // specific location within the system
  defectCategory: text("defect_category").notNull(),
  severity: text("severity").notNull(), // Safety/Risk, Construction Related Defect - Warranty Item, Essential, Desirable, Monitor
  extent: text("extent").notNull(), // Isolated, Localised, Widespread, Systemic
  fieldNote: text("field_note").default(""), // Brief note from site
  indicators: text("indicators").default("[]"), // JSON array of observed indicators
  aiNarrative: text("ai_narrative").default(""), // AI-generated detailed narrative
  sortOrder: integer("sort_order").default(0),
  elevationId: integer("elevation_id"), // which elevation this observation is pinned on
  gridDrop: text("grid_drop").default(""),
  gridElevation: text("grid_elevation").default(""),
  gridLevel: text("grid_level").default(""),
  groupId: integer("group_id"),
  createdAt: text("created_at").notNull(),
});

// Causal links between observations within a single project. Bi-directional —
// when (A → B) is created, (B → A) is inserted in the same transaction so
// either side surfaces the relationship symmetrically.
export const observationLinks = sqliteTable("observation_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  observationId: integer("observation_id").notNull(),
  relatedObservationId: integer("related_observation_id").notNull(),
  createdAt: text("created_at").notNull(),
});

// Observation groups (Layer 3.5 — grouping observations for combined narratives)
export const observationGroups = sqliteTable("observation_groups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  name: text("name").notNull(),
  groupKey: text("group_key").notNull(),
  groupingCriterion: text("grouping_criterion").default(""), // free-form: "Type", "Location", "System", or custom
  displayOrder: integer("display_order").default(0),
  sortOrder: integer("sort_order").default(0),
  combinedNarrative: text("combined_narrative").default(""),
  createdAt: text("created_at").notNull(),
});

// Custom indicators per project
export const customIndicators = sqliteTable("custom_indicators", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
});

// Custom roof types — GLOBAL (not project-scoped), reusable across projects
export const customRoofTypes = sqliteTable("custom_roof_types", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  createdAt: text("created_at").notNull(),
});

// Custom defect categories — PROJECT-SCOPED, available in observation form dropdown
export const customDefectCategories = sqliteTable("custom_defect_categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  name: text("name").notNull(),
  createdAt: text("created_at").notNull(),
});

// Project roof levels — PROJECT-SCOPED, used as selectable Level values when location is on a roof.
// `label` stores the full string shown in the dropdown (e.g. "Roof – level 10", "Roof – mid-rise").
export const projectRoofLevels = sqliteTable("project_roof_levels", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  label: text("label").notNull(),
  createdAt: text("created_at").notNull(),
});

// Elevations (drawings / roof plans)
export const elevations = sqliteTable("elevations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(), // "elevation" | "roof_plan"
  filename: text("filename").notNull(),
  originalFilename: text("original_filename").notNull(),
  width: integer("width").default(0),
  height: integer("height").default(0),
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").notNull(),
});

// Pins placed on elevation drawings linking observations to a location
export const elevationPins = sqliteTable("elevation_pins", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  elevationId: integer("elevation_id").notNull(),
  observationId: integer("observation_id").notNull(),
  x: integer("x").notNull(), // percentage * 100 (0..10000)
  y: integer("y").notNull(), // percentage * 100 (0..10000)
  createdAt: text("created_at").notNull(),
});

// Recommendations (Layer 4)
export const recommendations = sqliteTable("recommendations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  observationId: integer("observation_id").notNull(), // links to observations
  projectId: integer("project_id").notNull(),
  action: text("action").notNull(),
  timeframe: text("timeframe").notNull(), // Now, 1 year, 2 years, 5 years, Prior to leasing
  category: text("category").notNull(), // Essential, Desirable, Monitor
  budgetEstimate: text("budget_estimate").default(""),
  budgetBasis: text("budget_basis").default(""), // e.g. "$80-$120 per lineal m"
  dependencies: text("dependencies").default(""), // references to other recommendation IDs
  sortOrder: integer("sort_order").default(0),
  issueId: integer("issue_id"), // v2: issue-level recommendation (shown under that issue only)
  createdAt: text("created_at").notNull(),
});

// v2 Report Issues — Section 4 is built from a ranked list of issues, each
// pulling in observations from any system.
export const reportIssues = sqliteTable("report_issues", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  parentId: integer("parent_id"), // sub-issue (4.n.m) when set
  sortOrder: integer("sort_order").default(0),
  title: text("title").notNull(),
  steer: text("steer").default(""), // engineer's one-line brief for the AI
  summary: text("summary").default(""), // 3-5 sentences incl. severity
  keyObservations: text("key_observations").default(""), // numbered list
  observationIds: text("observation_ids").default("[]"), // JSON number[] (db ids)
  photoIds: text("photo_ids").default("[]"), // JSON number[] — shown at end of the issue
  createdAt: text("created_at").notNull(),
});

// Photos (shared across systems, observations)
export const photos = sqliteTable("photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  systemId: integer("system_id"), // optional — context photos for system description
  observationId: integer("observation_id"), // optional — defect photos
  locationId: integer("location_id"), // optional — when set, photo belongs to an additional observation_location
  filename: text("filename").notNull(),
  caption: text("caption").default(""),
  slot: text("slot").default("photo"), // context, photo1-photo6
  includeInReport: integer("include_in_report").default(0), // v2: system photos only appear in 3.3 when ticked
  createdAt: text("created_at").notNull(),
});

// Additional observation locations — when one defect occurs at multiple locations
export const observationLocations = sqliteTable("observation_locations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  observationId: integer("observation_id").notNull(),
  drop: text("drop").default(""),
  elevation: text("elevation").default(""),
  level: text("level").default(""),
  description: text("description").default(""),
  displayOrder: integer("display_order").default(0),
  createdAt: text("created_at").notNull(),
});

// Settings (key-value store for API key etc.)
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

// AI Training Data (stores corrections for future fine-tuning)
export const aiTrainingData = sqliteTable("ai_training_data", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  taskType: text("task_type").notNull(),
  inputData: text("input_data").notNull(),
  aiOutput: text("ai_output").notNull(),
  userCorrected: text("user_corrected").default(""),
  accepted: integer("accepted").default(0),
  createdAt: text("created_at").notNull(),
});

// Project Documents (PROJECT-SCOPED — uploaded by the engineer for AI factual context
// and listed as Harvard-style references in the Word export). Distinct from the global
// Report Library used for style matching.
export const projectDocuments = sqliteTable("project_documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id").notNull(),
  originalName: text("original_name").notNull(),
  filePath: text("file_path").notNull(),
  mimeType: text("mime_type").default(""),
  fileSize: integer("file_size").default(0),
  uploadedAt: text("uploaded_at").notNull(),
  // Bibliographic fields — all free-form, all editable
  author: text("author").default(""),
  year: text("year").default(""),
  title: text("title").default(""),
  publisher: text("publisher").default(""),
  documentType: text("document_type").default(""),
  notes: text("notes").default(""),
  // Extraction status
  extractionStatus: text("extraction_status").default("pending"), // pending | processing | complete | error | skipped
  extractionError: text("extraction_error").default(""),
  extractedText: text("extracted_text").default(""),
  // System-description inputs
  reviewForSystems: integer("review_for_systems").default(0), // 1 = AI reviews this doc when generating system descriptions
  systemId: integer("system_id"), // set when the drawing was uploaded against a specific system
  designCommentary: text("design_commentary").default(""), // engineer's commentary on the design implications shown
});

// Report Library Documents (Global RAG source documents — past AFC reports)
export const reportLibraryDocuments = sqliteTable("report_library_documents", {
  id: text("id").primaryKey(),
  originalName: text("original_name").notNull(),
  filePath: text("file_path").notNull(),
  mimeType: text("mime_type").default(""),
  fileSize: integer("file_size").default(0),
  uploadedAt: text("uploaded_at").notNull(),
  extractionStatus: text("extraction_status").default("pending"), // pending | processing | complete | error
  extractionError: text("extraction_error").default(""),
});

// Report Library Passages (extracted chunks of past AFC reports for RAG retrieval)
export const reportLibraryPassages = sqliteTable("report_library_passages", {
  id: text("id").primaryKey(),
  documentId: text("document_id").notNull(),
  category: text("category").notNull(), // description | narrative | recommendation | risk | general
  text: text("text").notNull(),
  embedding: text("embedding"), // JSON-serialized float32[]
  sourceSection: text("source_section").default(""),
  // When a passage is auto-ingested from a completed project's narratives,
  // this records the originating projectId. Used to surface "auto-ingested"
  // passages in settings UI. Empty/null for manually uploaded passages.
  sourceProjectId: integer("source_project_id"),
  // Stable content hash (sha256(text)) used for idempotent re-ingestion —
  // skip insert if a passage with the same source + textHash already exists.
  textHash: text("text_hash").default(""),
  createdAt: text("created_at").notNull(),
});

// Users (kept from template)
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

// Insert schemas
export const insertProjectSchema = createInsertSchema(projects).omit({ id: true });
export const insertFacadeSystemSchema = createInsertSchema(facadeSystems).omit({ id: true });
export const insertObservationSchema = createInsertSchema(observations).omit({ id: true });
export const insertRecommendationSchema = createInsertSchema(recommendations).omit({ id: true });
export const insertPhotoSchema = createInsertSchema(photos).omit({ id: true });
export const insertElevationSchema = createInsertSchema(elevations).omit({ id: true });
export const insertElevationPinSchema = createInsertSchema(elevationPins).omit({ id: true });
export const insertSettingSchema = createInsertSchema(settings);
export const insertTrainingDataSchema = createInsertSchema(aiTrainingData).omit({ id: true });
export const insertUserSchema = createInsertSchema(users).pick({ username: true, password: true });
export const insertObservationGroupSchema = createInsertSchema(observationGroups).omit({ id: true });
export const insertCustomIndicatorSchema = createInsertSchema(customIndicators).omit({ id: true });
export const insertCustomRoofTypeSchema = createInsertSchema(customRoofTypes).omit({ id: true });
export const insertCustomDefectCategorySchema = createInsertSchema(customDefectCategories).omit({ id: true });
export const insertProjectRoofLevelSchema = createInsertSchema(projectRoofLevels).omit({ id: true });
export const insertDropSchema = createInsertSchema(drops).omit({ id: true });
export const insertReportIssueSchema = createInsertSchema(reportIssues).omit({ id: true });
export const insertReportLibraryDocumentSchema = createInsertSchema(reportLibraryDocuments);
export const insertProjectDocumentSchema = createInsertSchema(projectDocuments).omit({ id: true });
export const insertReportLibraryPassageSchema = createInsertSchema(reportLibraryPassages);
export const insertObservationLocationSchema = createInsertSchema(observationLocations).omit({ id: true });
export const insertObservationLinkSchema = createInsertSchema(observationLinks).omit({ id: true });

// Types
export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type FacadeSystem = typeof facadeSystems.$inferSelect;
export type InsertFacadeSystem = z.infer<typeof insertFacadeSystemSchema>;
export type Observation = typeof observations.$inferSelect;
export type InsertObservation = z.infer<typeof insertObservationSchema>;
export type Recommendation = typeof recommendations.$inferSelect;
export type InsertRecommendation = z.infer<typeof insertRecommendationSchema>;
export type Photo = typeof photos.$inferSelect;
export type InsertPhoto = z.infer<typeof insertPhotoSchema>;
export type Elevation = typeof elevations.$inferSelect;
export type InsertElevation = z.infer<typeof insertElevationSchema>;
export type ElevationPin = typeof elevationPins.$inferSelect;
export type InsertElevationPin = z.infer<typeof insertElevationPinSchema>;
export type Setting = typeof settings.$inferSelect;
export type InsertSetting = z.infer<typeof insertSettingSchema>;
export type TrainingData = typeof aiTrainingData.$inferSelect;
export type InsertTrainingData = z.infer<typeof insertTrainingDataSchema>;
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type ObservationGroup = typeof observationGroups.$inferSelect;
export type InsertObservationGroup = z.infer<typeof insertObservationGroupSchema>;
export type CustomIndicator = typeof customIndicators.$inferSelect;
export type InsertCustomIndicator = z.infer<typeof insertCustomIndicatorSchema>;
export type CustomRoofType = typeof customRoofTypes.$inferSelect;
export type InsertCustomRoofType = z.infer<typeof insertCustomRoofTypeSchema>;
export type CustomDefectCategory = typeof customDefectCategories.$inferSelect;
export type InsertCustomDefectCategory = z.infer<typeof insertCustomDefectCategorySchema>;
export type ProjectRoofLevel = typeof projectRoofLevels.$inferSelect;
export type InsertProjectRoofLevel = z.infer<typeof insertProjectRoofLevelSchema>;
export type Drop = typeof drops.$inferSelect;
export type ReportIssue = typeof reportIssues.$inferSelect;
export type InsertReportIssue = z.infer<typeof insertReportIssueSchema>;
export type InsertDrop = z.infer<typeof insertDropSchema>;
export type ReportLibraryDocument = typeof reportLibraryDocuments.$inferSelect;
export type InsertReportLibraryDocument = z.infer<typeof insertReportLibraryDocumentSchema>;
export type ProjectDocument = typeof projectDocuments.$inferSelect;
export type InsertProjectDocument = z.infer<typeof insertProjectDocumentSchema>;
export type ReportLibraryPassage = typeof reportLibraryPassages.$inferSelect;
export type InsertReportLibraryPassage = z.infer<typeof insertReportLibraryPassageSchema>;
export type ObservationLocation = typeof observationLocations.$inferSelect;
export type InsertObservationLocation = z.infer<typeof insertObservationLocationSchema>;
export type ObservationLink = typeof observationLinks.$inferSelect;
export type InsertObservationLink = z.infer<typeof insertObservationLinkSchema>;

// Canonical severity / category values. Safety/Risk lives only on observations
// (the AI never assigns it as a recommendation category), so the "effective"
// severity used for CAPEX grouping/totals/Word export must be derived by
// promoting the observation's severity to Safety/Risk when applicable.
// Construction-related defects to be raised with the builder under warranty.
// Like Safety/Risk, it is set on the observation and promoted over the
// recommendation category (Safety/Risk still wins).
export const WARRANTY_SEVERITY = "Construction Related Defect - Warranty Item" as const;
export const SEVERITIES = ["Safety/Risk", WARRANTY_SEVERITY, "Essential", "Desirable", "Monitor"] as const;
export type Severity = typeof SEVERITIES[number];

export const RECOMMENDATION_CATEGORIES = ["Essential", "Desirable", "Monitor"] as const;
export type RecommendationCategory = typeof RECOMMENDATION_CATEGORIES[number];

export function effectiveSeverity(
  recCategory: string | null | undefined,
  obsSeverity: string | null | undefined,
): Severity {
  if (obsSeverity === "Safety/Risk") return "Safety/Risk";
  if (obsSeverity === WARRANTY_SEVERITY) return WARRANTY_SEVERITY;
  if (recCategory === "Safety/Risk" || recCategory === WARRANTY_SEVERITY) return recCategory;
  if (recCategory === "Essential" || recCategory === "Desirable" || recCategory === "Monitor") {
    return recCategory;
  }
  if (obsSeverity === "Essential" || obsSeverity === "Desirable" || obsSeverity === "Monitor") {
    return obsSeverity;
  }
  return "Essential";
}
