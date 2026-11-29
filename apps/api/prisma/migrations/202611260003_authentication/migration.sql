BEGIN;
-- CreateTable
CREATE TABLE "AuthSession" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "csrfToken" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoginThrottle" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "key" CHAR(64) NOT NULL,
    "windowStart" TIMESTAMPTZ(6) NOT NULL,
    "attempts" INTEGER NOT NULL,

    CONSTRAINT "LoginThrottle_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthSession_userId_expiresAt_idx" ON "AuthSession"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "LoginThrottle_key_key" ON "LoginThrottle"("key");

-- CreateIndex
CREATE INDEX "LoginThrottle_windowStart_idx" ON "LoginThrottle"("windowStart");

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE "AuthSession" ADD CONSTRAINT "session_expiry" CHECK ("expiresAt">"createdAt");
ALTER TABLE "AuthSession" ADD CONSTRAINT "session_tokens" CHECK ("tokenHash" ~ '^[a-f0-9]{64}$' AND "csrfToken" ~ '^[a-f0-9]{64}$');
ALTER TABLE "LoginThrottle" ADD CONSTRAINT "throttle_attempts" CHECK (attempts>0);
CREATE TRIGGER stable_session BEFORE UPDATE ON "AuthSession" FOR EACH ROW EXECUTE FUNCTION preserve_columns('id','userId','createdAt','tokenHash','csrfToken','expiresAt');
CREATE FUNCTION prevent_session_reactivation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."revokedAt" IS NOT NULL AND NEW."revokedAt" IS DISTINCT FROM OLD."revokedAt" THEN
  RAISE EXCEPTION 'Revoked sessions cannot be reactivated' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prevent_session_reactivation BEFORE UPDATE ON "AuthSession" FOR EACH ROW EXECUTE FUNCTION prevent_session_reactivation();
COMMIT;
