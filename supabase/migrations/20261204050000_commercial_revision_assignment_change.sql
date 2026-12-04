-- Preserve creator replacement and its new scope through commercial approval.
-- Existing revisions remain financial-only; never infer discarded scope.
alter table public.commercial_revision_lines
  add column if not exists assignment_change jsonb;

alter table public.commercial_revision_lines
  add constraint commercial_revision_assignment_change_object
  check (assignment_change is null or jsonb_typeof(assignment_change) = 'object');

comment on column public.commercial_revision_lines.assignment_change is
  'Validated replacement assignment form and original scope snapshot, applied with the approved commercial revision.';
