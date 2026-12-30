-- Only password Accounts have a known mapping from issuer to provider.
-- Refuse the change if it could merge identities or discard another issuer.
LOCK TABLE "auth"."account" IN ACCESS EXCLUSIVE MODE;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "auth"."account"
    WHERE "issuer" <> 'local:credential' OR "provider_id" <> 'credential'
  ) THEN
    RAISE EXCEPTION 'Review non-credential Account identities before changing the Account key.';
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX "account_provider_account_id_uidx" ON "auth"."account" ("provider_id", "account_id");
--> statement-breakpoint
DROP INDEX "auth"."account_issuer_accountId_uidx";
--> statement-breakpoint
ALTER TABLE "auth"."account" DROP COLUMN "issuer";
