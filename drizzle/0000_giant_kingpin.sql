CREATE TABLE `shares` (
	`code` text PRIMARY KEY NOT NULL,
	`tank` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `usage` (
	`purpose` text NOT NULL,
	`client` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `usage_at` ON `usage` (`at`);--> statement-breakpoint
CREATE INDEX `usage_client` ON `usage` (`purpose`,`client`,`at`);