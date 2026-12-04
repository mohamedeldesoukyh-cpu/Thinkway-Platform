BEGIN;
-- Add stable subaccount identity to the existing read-only statement response.
-- Preserve all filtering, totals, permissions and pagination rules.
DO $patch$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.tw_accounting_statement_filtered(uuid,date,date,text,text,uuid,text,integer,uuid,jsonb)'::regprocedure) INTO definition;
 IF position('b.detail_id subaccount_id' IN definition)=0 THEN
  IF position('b.detail_name auxiliary' IN definition)=0 OR position('RETURN result;' IN definition)=0 THEN
   RAISE EXCEPTION 'Unexpected statement function definition';
  END IF;
  definition:=replace(definition,'b.detail_name auxiliary','b.detail_id subaccount_id,b.detail_name auxiliary');
  definition:=replace(definition,'RETURN result;', $enrich$
  result:=jsonb_set(result,'{auxiliaries}',coalesce((
   SELECT jsonb_agg(d || jsonb_build_object('code',coalesce(ax.number::text,c.document_number,i.document_number,'')))
   FROM jsonb_array_elements(result->'auxiliaries') d
   LEFT JOIN tw_accounting_auxiliaries ax ON ax.id=(d->>'id')::uuid AND ax.company_id=p_company
   LEFT JOIN clients c ON c.id=(d->>'id')::uuid
   LEFT JOIN influencers i ON i.id=(d->>'id')::uuid
  ),'[]'::jsonb));
  RETURN result;
  $enrich$);
  EXECUTE definition;
 END IF;
END $patch$;
NOTIFY pgrst,'reload schema';
COMMIT;
