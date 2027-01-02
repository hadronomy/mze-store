CREATE TABLE "auth"."move" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"from_email" text NOT NULL,
	"to_email" text NOT NULL,
	"asked_at" timestamp NOT NULL,
	"confirmed_at" timestamp,
	"stopped_at" timestamp,
	CONSTRAINT "move_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
ALTER TABLE "auth"."move" ADD CONSTRAINT "move_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."user"("id") ON DELETE cascade ON UPDATE no action;