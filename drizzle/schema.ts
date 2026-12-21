import {
  boolean,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Preserved from starter template.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  teamRole: varchar("teamRole", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const workspaceSettings = mysqlTable("workspace_settings", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).default("Slate").notNull(),
  presetKey: varchar("presetKey", { length: 64 }).default("b2b_sales").notNull(),
  currency: varchar("currency", { length: 8 }).default("USD").notNull(),
  staleDealDays: int("staleDealDays").default(14).notNull(),
  dealLabelSingular: varchar("dealLabelSingular", { length: 48 }).default("Deal").notNull(),
  dealLabelPlural: varchar("dealLabelPlural", { length: 48 }).default("Deals").notNull(),
  companyLabelSingular: varchar("companyLabelSingular", { length: 48 }).default("Company").notNull(),
  companyLabelPlural: varchar("companyLabelPlural", { length: 48 }).default("Companies").notNull(),
  contactLabelSingular: varchar("contactLabelSingular", { length: 48 }).default("Contact").notNull(),
  contactLabelPlural: varchar("contactLabelPlural", { length: 48 }).default("Contacts").notNull(),
  seedVersion: int("seedVersion").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

/** Shared document for the quote-first CRM interface; existing CRM tables are preserved. */
export const crmWorkspaceState = mysqlTable("crm_workspace_state", {
  id: int("id").autoincrement().primaryKey(),
  revision: int("revision").default(1).notNull(),
  state: json("state").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const pipelines = mysqlTable("pipelines", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  description: text("description"),
  isDefault: boolean("isDefault").default(false).notNull(),
  position: int("position").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const pipelineStages = mysqlTable("pipeline_stages", {
  id: int("id").autoincrement().primaryKey(),
  pipelineId: int("pipelineId").notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  color: varchar("color", { length: 32 }).default("slate").notNull(),
  status: mysqlEnum("status", ["open", "won", "lost"]).default("open").notNull(),
  probability: int("probability").default(50).notNull(),
  position: int("position").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const customFieldDefinitions = mysqlTable("custom_field_definitions", {
  id: int("id").autoincrement().primaryKey(),
  entityType: mysqlEnum("entityType", ["contact", "company", "deal"]).notNull(),
  fieldKey: varchar("fieldKey", { length: 80 }).notNull(),
  label: varchar("label", { length: 120 }).notNull(),
  fieldType: mysqlEnum("fieldType", [
    "text",
    "number",
    "currency",
    "select",
    "multiselect",
    "date",
    "url",
    "checkbox",
  ]).notNull(),
  options: json("options").$type<string[]>().notNull(),
  required: boolean("required").default(false).notNull(),
  showInTable: boolean("showInTable").default(true).notNull(),
  position: int("position").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const companies = mysqlTable("companies", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 180 }).notNull(),
  domain: varchar("domain", { length: 180 }),
  industry: varchar("industry", { length: 120 }),
  size: varchar("size", { length: 64 }),
  location: varchar("location", { length: 140 }),
  website: varchar("website", { length: 320 }),
  notes: text("notes"),
  customFields: json("customFields").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const contacts = mysqlTable("contacts", {
  id: int("id").autoincrement().primaryKey(),
  firstName: varchar("firstName", { length: 120 }).notNull(),
  lastName: varchar("lastName", { length: 120 }).default("").notNull(),
  email: varchar("email", { length: 240 }),
  phone: varchar("phone", { length: 64 }),
  title: varchar("title", { length: 140 }),
  companyId: int("companyId"),
  status: mysqlEnum("status", ["lead", "active", "customer", "archived"]).default("active").notNull(),
  lastContactedAt: timestamp("lastContactedAt"),
  customFields: json("customFields").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const deals = mysqlTable("deals", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  pipelineId: int("pipelineId").notNull(),
  stageId: int("stageId").notNull(),
  companyId: int("companyId"),
  primaryContactId: int("primaryContactId"),
  value: int("value").default(0).notNull(),
  currency: varchar("currency", { length: 8 }).default("USD").notNull(),
  expectedCloseDate: varchar("expectedCloseDate", { length: 20 }),
  ownerName: varchar("ownerName", { length: 120 }).default("Workspace Owner").notNull(),
  nextStep: varchar("nextStep", { length: 240 }),
  nextStepDueDate: varchar("nextStepDueDate", { length: 20 }),
  lastActivityAt: timestamp("lastActivityAt").defaultNow().notNull(),
  position: int("position").default(0).notNull(),
  customFields: json("customFields").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const dealContacts = mysqlTable("deal_contacts", {
  id: int("id").autoincrement().primaryKey(),
  dealId: int("dealId").notNull(),
  contactId: int("contactId").notNull(),
  role: varchar("role", { length: 80 }).default("Stakeholder").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const activities = mysqlTable("activities", {
  id: int("id").autoincrement().primaryKey(),
  entityType: mysqlEnum("entityType", ["contact", "company", "deal"]).notNull(),
  entityId: int("entityId").notNull(),
  type: mysqlEnum("type", ["note", "call", "meeting", "email", "stage_change", "system"]).notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  body: text("body"),
  authorName: varchar("authorName", { length: 120 }).default("Workspace Owner").notNull(),
  metadata: json("metadata").$type<Record<string, unknown>>(),
  occurredAt: timestamp("occurredAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const tasks = mysqlTable("tasks", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 240 }).notNull(),
  description: text("description"),
  dueDate: varchar("dueDate", { length: 20 }),
  priority: mysqlEnum("priority", ["low", "medium", "high"]).default("medium").notNull(),
  completed: boolean("completed").default(false).notNull(),
  completedAt: timestamp("completedAt"),
  entityType: mysqlEnum("entityType", ["contact", "company", "deal"]),
  entityId: int("entityId"),
  assigneeName: varchar("assigneeName", { length: 120 }).default("Workspace Owner").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const savedViews = mysqlTable("saved_views", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  entityType: mysqlEnum("entityType", ["deal", "contact", "company"]).notNull(),
  layout: mysqlEnum("layout", ["board", "table"]).default("table").notNull(),
  pipelineId: int("pipelineId"),
  filters: json("filters").$type<Record<string, unknown>>().notNull(),
  sortBy: varchar("sortBy", { length: 64 }).default("updatedAt").notNull(),
  sortDir: mysqlEnum("sortDir", ["asc", "desc"]).default("desc").notNull(),
  visibleColumns: json("visibleColumns").$type<string[]>().notNull(),
  pinned: boolean("pinned").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const domainEvents = mysqlTable("domain_events", {
  id: int("id").autoincrement().primaryKey(),
  eventType: varchar("eventType", { length: 100 }).notNull(),
  entityType: varchar("entityType", { length: 48 }).notNull(),
  entityId: int("entityId"),
  summary: varchar("summary", { length: 280 }).notNull(),
  payload: json("payload").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

/** Better Auth application-owned email+password tables. */
export const authUser = mysqlTable("user", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: text("name").notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("emailVerified").default(false).notNull(),
  image: text("image"),
  mustChangePassword: boolean("mustChangePassword").default(false).notNull(),
  role: varchar("role", { length: 32 }).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const authSession = mysqlTable("session", {
  id: varchar("id", { length: 36 }).primaryKey(),
  expiresAt: timestamp("expiresAt").notNull(),
  token: varchar("token", { length: 255 }).notNull().unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: varchar("userId", { length: 36 })
    .notNull()
    .references(() => authUser.id, { onDelete: "cascade" }),
});

export const authAccount = mysqlTable("account", {
  id: varchar("id", { length: 36 }).primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: varchar("userId", { length: 36 })
    .notNull()
    .references(() => authUser.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"),
  refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const authVerification = mysqlTable("verification", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type WorkspaceSettings = typeof workspaceSettings.$inferSelect;
export type Pipeline = typeof pipelines.$inferSelect;
export type PipelineStage = typeof pipelineStages.$inferSelect;
export type CustomFieldDefinition = typeof customFieldDefinitions.$inferSelect;
export type Company = typeof companies.$inferSelect;
export type Contact = typeof contacts.$inferSelect;
export type Deal = typeof deals.$inferSelect;
export type DealContact = typeof dealContacts.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type SavedView = typeof savedViews.$inferSelect;
export type DomainEvent = typeof domainEvents.$inferSelect;
