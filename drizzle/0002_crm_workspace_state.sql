CREATE TABLE `crm_workspace_state` (
	`id` int AUTO_INCREMENT NOT NULL,
	`revision` int NOT NULL DEFAULT 1,
	`state` json NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `crm_workspace_state_id` PRIMARY KEY(`id`)
);
