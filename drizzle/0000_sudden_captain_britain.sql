CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`content` text,
	`voice_note_uri` text,
	`is_reminder` integer DEFAULT false NOT NULL,
	`reminder_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chk_note_has_content" CHECK("notes"."content" IS NOT NULL OR "notes"."voice_note_uri" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `idx_notes_task` ON `notes` (`task_id`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text,
	`message` text,
	`trigger_at` text NOT NULL,
	`system_id` text,
	`sent_at` text,
	`read_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_notifications_read` ON `notifications` (`read_at`);--> statement-breakpoint
CREATE INDEX `idx_notifications_trigger` ON `notifications` (`trigger_at`) WHERE "notifications"."sent_at" IS NULL;--> statement-breakpoint
CREATE TABLE `routines` (
	`id` text PRIMARY KEY NOT NULL,
	`type_id` text,
	`title` text NOT NULL,
	`description` text,
	`frequency` text DEFAULT 'DAILY' NOT NULL,
	`startTime` text,
	`priority` text DEFAULT 'MEDIUM' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`type_id`) REFERENCES `task_types`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `task_types` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color_hex` text DEFAULT '#6cd4bf' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`type_id` text,
	`parent_task_id` text,
	`routine_id` text,
	`title` text NOT NULL,
	`description` text,
	`status` text DEFAULT 'UNDONE' NOT NULL,
	`priority` text DEFAULT 'MEDIUM' NOT NULL,
	`due_date` text,
	`is_routine` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`type_id`) REFERENCES `task_types`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`parent_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`routine_id`) REFERENCES `routines`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_tasks_parent` ON `tasks` (`parent_task_id`);--> statement-breakpoint
CREATE INDEX `idx_tasks_status` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `idx_tasks_due_date` ON `tasks` (`due_date`);--> statement-breakpoint
CREATE INDEX `idx_tasks_type` ON `tasks` (`type_id`);--> statement-breakpoint
CREATE TABLE `time_trackers` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "chk_end_after_start" CHECK("time_trackers"."end_at" IS NULL OR "time_trackers"."end_at" > "time_trackers"."start_at")
);
--> statement-breakpoint
CREATE INDEX `idx_time_trackers_task` ON `time_trackers` (`task_id`);