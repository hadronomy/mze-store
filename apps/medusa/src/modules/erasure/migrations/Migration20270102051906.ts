import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270102051906 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "sealed_copy" drop constraint if exists "sealed_copy_key_unique";`,
    );
    this.addSql(
      `alter table if exists "erasure_request" drop constraint if exists "erasure_request_customer_id_unique";`,
    );
    this.addSql(
      `alter table if exists "erasure_request" drop constraint if exists "erasure_request_stop_hash_unique";`,
    );
    this.addSql(
      `create table if not exists "erasure_request" ("id" text not null, "customer_id" text not null, "operator_id" text null, "asked_at" timestamptz not null, "due_at" timestamptz not null, "state" text check ("state" in ('waiting', 'working', 'done', 'stopped')) not null default 'waiting', "stop_hash" text not null, "trace" jsonb null, "receipt" jsonb null, "ended_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "erasure_request_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_erasure_request_stop_hash_unique" ON "erasure_request" ("stop_hash") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_erasure_request_deleted_at" ON "erasure_request" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_erasure_request_customer_id_unique" ON "erasure_request" ("customer_id") WHERE state in ('waiting', 'working') AND deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "sealed_copy" ("id" text not null, "key" text not null, "customer_ids" text[] not null, "content" text not null, "destroy_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "sealed_copy_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_sealed_copy_key_unique" ON "sealed_copy" ("key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sealed_copy_destroy_at" ON "sealed_copy" ("destroy_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sealed_copy_deleted_at" ON "sealed_copy" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "erasure_request" cascade;`);

    this.addSql(`drop table if exists "sealed_copy" cascade;`);
  }
}
