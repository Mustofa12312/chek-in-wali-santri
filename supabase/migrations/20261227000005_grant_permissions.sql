-- ============================================================================
-- Migration 005: Explicit PostgreSQL Schema & Table Grants for Supabase Cloud
-- Fixes "permission denied for table profiles" (and other public tables/RPCs)
-- when deploying to Supabase Cloud where default privileges may be restricted.
-- Row Level Security (RLS) remains strictly enforced on all tables.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated, service_role;
