BEGIN;

-- Counters and refresh bookkeeping are operational observations. Dates, content,
-- identity/linkage, cost and currency remain protected by the existing guard.
CREATE OR REPLACE FUNCTION public.publication_metrics_only_update(before_row jsonb, after_row jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT before_row IS NOT NULL AND after_row IS NOT NULL
 AND (before_row - ARRAY[
  'views', 'unique_views', 'reach', 'reach_source', 'actual_reach', 'forecast_reach',
  'impressions', 'impressions_source', 'actual_impressions', 'forecast_impressions',
  'likes', 'comments', 'shares', 'saves', 'engagements', 'engagement_rate',
  'engagement_rate_method', 'plays', 'clicks', 'watch_time_seconds',
  'average_watch_time_seconds', 'completion_rate', 'view_rate', 'cpm', 'cpv', 'cpe', 'cpc',
  'engagement_views', 'engagement_likes', 'engagement_comments', 'engagement_shares',
  'metrics_refresh_status', 'metrics_refresh_attempted_at', 'metrics_next_refresh_at',
  'metrics_collection_source', 'metrics_provider', 'metrics_confidence', 'last_synced_at',
  'sync_status', 'sync_source', 'api_sync_status', 'detection_source', 'updated_at'
 ]) = (after_row - ARRAY[
  'views', 'unique_views', 'reach', 'reach_source', 'actual_reach', 'forecast_reach',
  'impressions', 'impressions_source', 'actual_impressions', 'forecast_impressions',
  'likes', 'comments', 'shares', 'saves', 'engagements', 'engagement_rate',
  'engagement_rate_method', 'plays', 'clicks', 'watch_time_seconds',
  'average_watch_time_seconds', 'completion_rate', 'view_rate', 'cpm', 'cpv', 'cpe', 'cpc',
  'engagement_views', 'engagement_likes', 'engagement_comments', 'engagement_shares',
  'metrics_refresh_status', 'metrics_refresh_attempted_at', 'metrics_next_refresh_at',
  'metrics_collection_source', 'metrics_provider', 'metrics_confidence', 'last_synced_at',
  'sync_status', 'sync_source', 'api_sync_status', 'detection_source', 'updated_at'
 ]);
$$;
REVOKE ALL ON FUNCTION public.publication_metrics_only_update(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

DO $$ DECLARE body text; anchor text := 'IF TG_OP=''UPDATE'' AND before_row=after_row THEN RETURN NEW; END IF;'; BEGIN
 SELECT pg_get_functiondef('public.guard_posted_campaign_edit()'::regprocedure) INTO body;
 IF strpos(body, 'publication_metrics_only_update') > 0 THEN
  RAISE EXCEPTION 'Publication metrics exception already installed';
 END IF;
 IF strpos(body, anchor)=0 THEN RAISE EXCEPTION 'Unexpected Accounting guard definition'; END IF;
 body := replace(body, anchor, anchor || $patch$
 -- Existing RLS and grants still govern who can update publication metrics.
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='campaign_publications'
 AND public.publication_metrics_only_update(before_row,after_row) THEN RETURN NEW; END IF;
 $patch$);
 EXECUTE body;
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
