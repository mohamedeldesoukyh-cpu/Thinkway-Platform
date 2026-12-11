import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { processProfileAnalytics } from "./worker";

const job = {
  id: "request", account_id: "account", identifier: "sample", platform: "instagram",
  work_platform_id: "9bb8913b-ddd9-430b-a66a-d74d846e6c66", provider_run_id: "run",
};

function fixture() {
  const events: Array<{name: string; args: unknown}> = [];
  const responses: Record<string, unknown> = {
    profile_analytics_requests: null,
    influencer_platform_accounts: { normalized_username: "sample", platform: "instagram", influencer_id: "creator" },
    ipl_provider_runs: { influencer_id: "creator" },
  };
  let reserved = true;
  const db = {
    from(table: string) {
      const query = {
        select: () => query, eq: () => query, order: () => query, limit: () => query,
        maybeSingle: async () => ({ data: responses[table], error: null }),
      };
      return query;
    },
    async rpc(name: string, args: unknown) {
      events.push({name,args});
      if (name === "claim_profile_analytics") {
        const data = reserved ? [job] : [];
        reserved = false;
        return {data,error:null};
      }
      return {data:null,error:null};
    },
  } as unknown as SupabaseClient;
  return { db, events };
}

test("one worker dispatch saves the complete response before publishing and leaves ambiguous dispatches held", async () => {
  const entries = {
    PHYLLO_ENVIRONMENT: "staging", VERCEL_ENV: "development",
    PHYLLO_GENERATION_ENABLED: "true", PHYLLO_BILLING_AND_RETENTION_VERIFIED: "true",
    PHYLLO_CLIENT_ID: "fixture-id", PHYLLO_CLIENT_SECRET: "fixture-secret",
  };
  const previous = new Map(Object.keys(entries).map(key => [key,process.env[key]]));
  Object.assign(process.env, entries);
  try {
    const raw = {
      id: "report", work_platform: { id: job.work_platform_id },
      profile: { platform_username: job.identifier, follower_count: 0, new_field: { value: 7 } },
    };
    const success = fixture();
    let posts = 0;
    const transport: typeof fetch = async (url, init) => {
      posts++;
      assert.equal(String(url), "https://api.staging.insightiq.ai/v1/social/creators/profiles/analytics");
      assert.deepEqual(JSON.parse(String(init?.body)), {identifier: job.identifier, work_platform_id:job.work_platform_id});
      return Response.json(raw);
    };
    await processProfileAnalytics(success.db, transport);
    await processProfileAnalytics(success.db, transport);
    assert.equal(posts, 1);
    assert.deepEqual(success.events.map(event => event.name), [
      "claim_profile_analytics","save_profile_analytics_response","publish_profile_analytics","claim_profile_analytics",
    ]);
    assert.deepEqual(success.events[1].args, {p_request:job.id,p_raw:raw});

    const unknown = fixture();
    const interrupted: typeof fetch = async () => { throw new Error("fixture timeout"); };
    await processProfileAnalytics(unknown.db, interrupted);
    assert.deepEqual(unknown.events.map(event => event.name), ["claim_profile_analytics","fail_profile_analytics"]);
    assert.deepEqual(unknown.events[1].args, {p_request:job.id,p_state:"uncertain",p_reason:"provider_outcome_unknown"});
  } finally {
    for (const [key,value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
