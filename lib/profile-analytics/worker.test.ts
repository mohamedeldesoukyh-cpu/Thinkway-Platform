import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { workPlatformId } from "./config";
import { processProfileAnalytics } from "./worker";

const job = {
  id: "request", account_id: "account", identifier: "sample", platform: "instagram",
  work_platform_id: "9bb8913b-ddd9-430b-a66a-d74d846e6c66", provider_run_id: "run",
};

function fixture(queued: typeof job & { free_until?: string } = job) {
  const events: Array<{name: string; args: unknown}> = [];
  const responses: Record<string, unknown> = {
    profile_analytics_requests: null,
    influencer_platform_accounts: { normalized_username: queued.identifier, platform: queued.platform, influencer_id: "creator" },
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
        const data = reserved ? [queued] : [];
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
    PHYLLO_WORK_PLATFORM_IDS: JSON.stringify({
      instagram: job.work_platform_id, facebook: "5712596b-525b-4d2f-a1d7-0ca1ab59cc8d", twitch: job.work_platform_id, rednote: job.work_platform_id,
    }),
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

    const failures = [
      [new Response(null, { status: 504 }), "provider_http_504"],
      [new Response(null, { status: 204 }), "provider_profile_not_found"],
      [new Response(""), "provider_profile_not_found"],
      [Response.json({}), "provider_profile_not_found"],
      [Response.json([]), "provider_profile_not_found"],
      [Response.json(null), "provider_profile_not_found"],
    ] as const;
    for (const [response, reason] of failures) {
      const missing = fixture();
      await processProfileAnalytics(missing.db, async () => response);
      assert.deepEqual(missing.events.map(event => event.name), ["claim_profile_analytics", "fail_profile_analytics"]);
      assert.deepEqual(missing.events[1].args, {p_request:job.id,p_state:"failed",p_reason:reason});
    }

    const facebookId = workPlatformId("facebook");
    assert.ok(facebookId);
    assert.equal(workPlatformId("twitch"), null);
    assert.equal(workPlatformId("rednote"), null);
    const facebook = fixture({ ...job, platform: "facebook", work_platform_id: facebookId });
    await processProfileAnalytics(facebook.db, async (_url, init) => {
      assert.deepEqual(JSON.parse(String(init?.body)), { identifier: job.identifier, work_platform_id: facebookId });
      return Response.json({ ...raw, work_platform: { id: facebookId } });
    });
    assert.equal(facebook.events.at(-1)?.name, "publish_profile_analytics");

    const expired = fixture({ ...job, free_until: new Date(0).toISOString() });
    await processProfileAnalytics(expired.db, async () => assert.fail("An expired free refresh dispatched a request"));
    assert.deepEqual(expired.events[1].args, {p_request:job.id,p_state:"cancelled",p_reason:"free_refresh_window_expired"});

    process.env.PHYLLO_GENERATION_ENABLED = "false";
    const disabled = fixture();
    await processProfileAnalytics(disabled.db, async () => assert.fail("Disabled generation dispatched a request"));
    assert.deepEqual(disabled.events, []);
  } finally {
    for (const [key,value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
