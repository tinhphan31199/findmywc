CREATE TABLE IF NOT EXISTS admin_users (
    id uuid PRIMARY KEY,
    email varchar(255) NOT NULL,
    name varchar(255) NOT NULL,
    password_hash text NOT NULL,
    role varchar(30) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'MODERATOR', 'VIEWER')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_users_email_lower ON admin_users (lower(email));

CREATE TABLE IF NOT EXISTS admin_refresh_tokens (
    id uuid PRIMARY KEY,
    admin_user_id uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
    token_hash varchar(64) NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    ip varchar(100) NULL,
    user_agent text NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_refresh_tokens_user ON admin_refresh_tokens (admin_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_refresh_tokens_expires ON admin_refresh_tokens (expires_at);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id bigserial PRIMARY KEY,
    admin_user_id uuid NULL REFERENCES admin_users(id) ON DELETE SET NULL,
    admin_email varchar(255) NULL,
    action varchar(80) NOT NULL,
    entity_type varchar(50) NOT NULL,
    entity_id varchar(64) NULL,
    summary text NULL,
    metadata jsonb NULL,
    ip varchar(100) NULL,
    user_agent text NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON admin_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_entity ON admin_audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin ON admin_audit_logs (admin_user_id);
