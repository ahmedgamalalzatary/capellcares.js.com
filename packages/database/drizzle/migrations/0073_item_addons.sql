CREATE TABLE `item_addons` (
	`id` int AUTO_INCREMENT NOT NULL,
	`trigger_type` enum('product','variant','offer','collection') NOT NULL,
	`trigger_id` int NOT NULL,
	`addon_item_type` enum('product_variant') NOT NULL,
	`addon_item_id` int NOT NULL,
	`addon_qty` int NOT NULL,
	`qty_mode` enum('per_unit','per_order') NOT NULL DEFAULT 'per_unit',
	`starts_at` datetime NOT NULL,
	`ends_at` datetime NOT NULL,
	`status` enum('active','inactive') NOT NULL DEFAULT 'active',
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `item_addons_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `order_items` ADD `is_addon` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `order_items` ADD `addon_id` int;--> statement-breakpoint
CREATE INDEX `item_addons_trigger_idx` ON `item_addons` (`trigger_type`,`trigger_id`);