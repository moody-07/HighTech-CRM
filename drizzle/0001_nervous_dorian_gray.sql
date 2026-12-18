CREATE TABLE `activities` (
	`id` int AUTO_INCREMENT NOT NULL,
	`entityType` enum('contact','company','deal') NOT NULL,
	`entityId` int NOT NULL,
	`type` enum('note','call','meeting','email','stage_change','system') NOT NULL,
	`title` varchar(200) NOT NULL,
	`body` text,
	`authorName` varchar(120) NOT NULL DEFAULT 'Workspace Owner',
	`metadata` json,
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activities_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `companies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(180) NOT NULL,
	`domain` varchar(180),
	`industry` varchar(120),
	`size` varchar(64),
	`location` varchar(140),
	`website` varchar(320),
	`notes` text,
	`customFields` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `companies_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `contacts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`firstName` varchar(120) NOT NULL,
	`lastName` varchar(120) NOT NULL DEFAULT '',
	`email` varchar(240),
	`phone` varchar(64),
	`title` varchar(140),
	`companyId` int,
	`status` enum('lead','active','customer','archived') NOT NULL DEFAULT 'active',
	`lastContactedAt` timestamp,
	`customFields` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `contacts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `custom_field_definitions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`entityType` enum('contact','company','deal') NOT NULL,
	`fieldKey` varchar(80) NOT NULL,
	`label` varchar(120) NOT NULL,
	`fieldType` enum('text','number','currency','select','multiselect','date','url','checkbox') NOT NULL,
	`options` json NOT NULL,
	`required` boolean NOT NULL DEFAULT false,
	`showInTable` boolean NOT NULL DEFAULT true,
	`position` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `custom_field_definitions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `deal_contacts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`dealId` int NOT NULL,
	`contactId` int NOT NULL,
	`role` varchar(80) NOT NULL DEFAULT 'Stakeholder',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `deal_contacts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `deals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(200) NOT NULL,
	`pipelineId` int NOT NULL,
	`stageId` int NOT NULL,
	`companyId` int,
	`primaryContactId` int,
	`value` int NOT NULL DEFAULT 0,
	`currency` varchar(8) NOT NULL DEFAULT 'USD',
	`expectedCloseDate` varchar(20),
	`ownerName` varchar(120) NOT NULL DEFAULT 'Workspace Owner',
	`nextStep` varchar(240),
	`nextStepDueDate` varchar(20),
	`lastActivityAt` timestamp NOT NULL DEFAULT (now()),
	`position` int NOT NULL DEFAULT 0,
	`customFields` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `deals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `domain_events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`eventType` varchar(100) NOT NULL,
	`entityType` varchar(48) NOT NULL,
	`entityId` int,
	`summary` varchar(280) NOT NULL,
	`payload` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `domain_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pipeline_stages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pipelineId` int NOT NULL,
	`name` varchar(120) NOT NULL,
	`color` varchar(32) NOT NULL DEFAULT 'slate',
	`status` enum('open','won','lost') NOT NULL DEFAULT 'open',
	`probability` int NOT NULL DEFAULT 50,
	`position` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `pipeline_stages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pipelines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`description` text,
	`isDefault` boolean NOT NULL DEFAULT false,
	`position` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `pipelines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `saved_views` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`entityType` enum('deal','contact','company') NOT NULL,
	`layout` enum('board','table') NOT NULL DEFAULT 'table',
	`pipelineId` int,
	`filters` json NOT NULL,
	`sortBy` varchar(64) NOT NULL DEFAULT 'updatedAt',
	`sortDir` enum('asc','desc') NOT NULL DEFAULT 'desc',
	`visibleColumns` json NOT NULL,
	`pinned` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `saved_views_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(240) NOT NULL,
	`description` text,
	`dueDate` varchar(20),
	`priority` enum('low','medium','high') NOT NULL DEFAULT 'medium',
	`completed` boolean NOT NULL DEFAULT false,
	`completedAt` timestamp,
	`entityType` enum('contact','company','deal'),
	`entityId` int,
	`assigneeName` varchar(120) NOT NULL DEFAULT 'Workspace Owner',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `workspace_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL DEFAULT 'Slate',
	`presetKey` varchar(64) NOT NULL DEFAULT 'b2b_sales',
	`currency` varchar(8) NOT NULL DEFAULT 'USD',
	`staleDealDays` int NOT NULL DEFAULT 14,
	`dealLabelSingular` varchar(48) NOT NULL DEFAULT 'Deal',
	`dealLabelPlural` varchar(48) NOT NULL DEFAULT 'Deals',
	`companyLabelSingular` varchar(48) NOT NULL DEFAULT 'Company',
	`companyLabelPlural` varchar(48) NOT NULL DEFAULT 'Companies',
	`contactLabelSingular` varchar(48) NOT NULL DEFAULT 'Contact',
	`contactLabelPlural` varchar(48) NOT NULL DEFAULT 'Contacts',
	`seedVersion` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `workspace_settings_id` PRIMARY KEY(`id`)
);
