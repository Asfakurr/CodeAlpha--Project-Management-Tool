ALTER TABLE "comments" DROP CONSTRAINT "comments_body_not_empty_check";--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_body_not_empty_check" CHECK ("comments"."body" ~ '\S');