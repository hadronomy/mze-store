import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20270101215744 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "access_use" drop constraint if exists "access_use_who_id_ability_unique";`,
    );
    this.addSql(
      `alter table if exists "access_program" drop constraint if exists "access_program_api_key_id_unique";`,
    );
    this.addSql(
      `alter table if exists "access_policy" drop constraint if exists "access_policy_version_unique";`,
    );
    this.addSql(
      `alter table if exists "access_operator" drop constraint if exists "access_operator_pocket_id_unique";`,
    );
    this.addSql(
      `alter table if exists "access_operator" drop constraint if exists "access_operator_user_id_unique";`,
    );
    this.addSql(
      `alter table if exists "access_group" drop constraint if exists "access_group_pocket_id_unique";`,
    );
    this.addSql(
      `create table if not exists "access_event" ("id" text not null, "at" timestamptz not null, "who_id" text not null, "who_name" text not null, "who_kind" text check ("who_kind" in ('operator', 'program', 'pocket-id')) not null, "ability" text null, "method" text not null, "path" text not null, "detail" jsonb null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_event_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_event_deleted_at" ON "access_event" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_event_at" ON "access_event" ("at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "access_group" ("id" text not null, "name" text not null, "pocket_id" text not null, "members" text[] not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_group_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_access_group_pocket_id_unique" ON "access_group" ("pocket_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_group_deleted_at" ON "access_group" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "access_loan" ("id" text not null, "user_id" text not null, "ability" text not null, "until" timestamptz not null, "given_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_loan_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_loan_user_id" ON "access_loan" ("user_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_loan_deleted_at" ON "access_loan" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "access_operator" ("id" text not null, "user_id" text not null, "pocket_id" text not null, "profile" jsonb not null, "is_active" boolean not null, "seen_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_operator_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_access_operator_user_id_unique" ON "access_operator" ("user_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_access_operator_pocket_id_unique" ON "access_operator" ("pocket_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_operator_deleted_at" ON "access_operator" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "access_policy" ("id" text not null, "version" integer not null, "groups" jsonb not null, "operator_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_policy_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_access_policy_version_unique" ON "access_policy" ("version") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_policy_deleted_at" ON "access_policy" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "access_program" ("id" text not null, "api_key_id" text not null, "abilities" text[] not null, "until" timestamptz not null, "given_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_program_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_access_program_api_key_id_unique" ON "access_program" ("api_key_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_program_deleted_at" ON "access_program" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "access_use" ("id" text not null, "who_id" text not null, "ability" text not null, "used_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "access_use_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_access_use_deleted_at" ON "access_use" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_access_use_who_id_ability_unique" ON "access_use" ("who_id", "ability") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "access_event" cascade;`);

    this.addSql(`drop table if exists "access_group" cascade;`);

    this.addSql(`drop table if exists "access_loan" cascade;`);

    this.addSql(`drop table if exists "access_operator" cascade;`);

    this.addSql(`drop table if exists "access_policy" cascade;`);

    this.addSql(`drop table if exists "access_program" cascade;`);

    this.addSql(`drop table if exists "access_use" cascade;`);
  }
}
