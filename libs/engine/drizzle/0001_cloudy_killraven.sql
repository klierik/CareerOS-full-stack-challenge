ALTER TABLE "urls" ALTER COLUMN "url" SET DATA TYPE varchar(2048);--> statement-breakpoint
ALTER TABLE "urls" ADD CONSTRAINT "urls_url_unique" UNIQUE("url");