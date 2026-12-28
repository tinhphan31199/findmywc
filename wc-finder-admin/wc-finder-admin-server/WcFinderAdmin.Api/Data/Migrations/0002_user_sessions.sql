DO $$
BEGIN
    IF to_regclass('users') IS NULL THEN
        RETURN;
    END IF;

    CREATE TABLE IF NOT EXISTS user_sessions (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        device_id varchar(128),
        device_name varchar(120),
        platform varchar(32),
        app_version varchar(40),
        ip varchar(100),
        user_agent text,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_seen_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        revoked_at timestamptz,
        revoked_reason varchar(64),
        revoked_by varchar(255)
    );

    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_active ON user_sessions (revoked_at, expires_at);
    CREATE INDEX IF NOT EXISTS idx_user_sessions_last_seen ON user_sessions (last_seen_at DESC);
END $$;
