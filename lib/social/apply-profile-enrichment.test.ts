import assert from 'node:assert/strict';
import test from 'node:test';
import { applyProfileEnrichment, type EnrichableProfileFields } from './apply-profile-enrichment';
import { emptyEnrichment } from './enrichment/types';
import { parseProfileInput } from './parse-profile-url';

const account: EnrichableProfileFields = {
  platform: 'instagram', username: 'fixture', profile_url: 'https://instagram.com/fixture',
  profile_display_name: '', profile_bio: '', profile_picture_url: '', is_verified: false,
  duplicate_warning: '', follower_count: '100', following_count: '10', engagement_rate: '1.02345', avg_views: '50',
  metrics_source: 'manual', metrics_last_synced_at: '', metrics_is_manual_override: true,
  sync_status: 'manual', sync_source: '', sync_error: '', last_synced_at: '',
  metric_field_sources: { followers: 'manual', engagement: 'manual', avg_views: 'manual' },
};
const parsed = parseProfileInput(account.profile_url)!;
test('provider engagement replaces existing precision and manual value without replacing other manual metrics', () => {
  const next = applyProfileEnrichment(account, { parsed, duplicates: [], enrichment: {
    ...emptyEnrichment('provider'), sync_status: 'synced', engagement_rate: 2.34567, follower_count: 200, avg_views: 300,
  }});
  assert.equal(next.engagement_rate, '2.34567');
  assert.equal(next.metric_field_sources.engagement, 'synced');
  assert.equal(next.follower_count, '100');
  assert.equal(next.avg_views, '50');
});
test('zero is valid provider engagement and unavailable refresh preserves last known value', () => {
  const next = applyProfileEnrichment(account, { parsed, duplicates: [], enrichment: { ...emptyEnrichment('provider'), engagement_rate: 0 }});
  assert.equal(next.engagement_rate, '0');
  const unavailable = applyProfileEnrichment(next, { parsed, duplicates: [], enrichment: null });
  assert.equal(unavailable.engagement_rate, '0');
});
