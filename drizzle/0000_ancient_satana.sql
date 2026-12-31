CREATE TABLE IF NOT EXISTS `fx_snapshots` (
	`cache_key` text PRIMARY KEY NOT NULL,
	`payload` text,
	`expires_at` integer DEFAULT 0 NOT NULL,
	`lease_id` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`failure` text,
	`retry_at` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL
);
