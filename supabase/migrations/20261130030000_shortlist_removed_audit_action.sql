-- Existing installations may predate the shortlist movement enum expansion.
-- Additive only: preserve every audit record and existing enum value.
ALTER TYPE public.creator_movement_action ADD VALUE IF NOT EXISTS 'creator_removed';
