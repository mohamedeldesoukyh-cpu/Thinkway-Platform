BEGIN;
-- Clean quotation option labels in both legacy and mixed prebilling history.
-- The queue remains read-only; stored assignment names and journal amounts are unchanged.
CREATE OR REPLACE FUNCTION tw_accounting_prebilling_queue(p_company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(jsonb_agg(item || jsonb_build_object('name',regexp_replace(item->>'name','[[:space:]]*[·•][[:space:]]*Option[[:space:]]+[0-9]+([[:space:]]*$|[[:space:]]*[·•/])','\1','gi')) ORDER BY ordinal),'[]'::jsonb)
 FROM jsonb_array_elements(tw_accounting_prebilling_queue_legacy(p_company)||tw_accounting_native_prebilling_queue(p_company)) WITH ORDINALITY AS rows(item,ordinal);
$$;
NOTIFY pgrst,'reload schema';
COMMIT;
