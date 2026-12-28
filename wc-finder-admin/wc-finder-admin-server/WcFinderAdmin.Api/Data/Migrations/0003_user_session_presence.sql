DO $$
BEGIN
    IF to_regclass('user_sessions') IS NULL THEN
        RETURN;
    END IF;

    ALTER TABLE user_sessions
        ADD COLUMN IF NOT EXISTS in_app boolean NOT NULL DEFAULT true;
END $$;
