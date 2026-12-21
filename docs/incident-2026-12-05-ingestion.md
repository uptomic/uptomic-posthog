# Incident: event ingestion stopped, 2026-12-05 to 2026-12-21

## Summary

From 2026-12-05 10:11:46 UTC until 2026-12-21 17:50 UTC no analytics event reached ClickHouse.
Capture kept accepting SDK traffic (HTTP 200) and producing to Kafka, so neither the SDKs nor the
gateway health checks showed a fault. It was found by the Career Mentor Feedback Hub review task,
whose production investigations reported `max(timestamp)` stuck at 2026-12-05T10:11:46Z.

## Cause

Production Redis (`redis-sentinel:7.2`) was redeployed at 2026-12-05 10:10 UTC and came back on a new
private IPv6 address. Six Node roles held the old address as a literal in `REDIS_URL` and
`CDP_REDIS_HOST`, a known risk recorded as follow-up 6 of the
[2026-11-08 promotion](promotion-2026-11-08.md#follow-ups). Their Redis clients timed out
(`ETIMEDOUT`) until the retry limit, then shut down (`Enough of this, I quit!`):
`posthog-ingestion`, Plugins, Cyclotron V2 Janitor and Error Tracking Ingestion ended `CRASHED`;
Recordings Blob Ingestion V2 and Recording API carried the same literal.

## Repair

On 2026-12-21 each of the six roles was set to `REDIS_URL` and `CDP_REDIS_HOST` =
`${{Redis.REDIS_URL}}` (Recording API also `SESSION_RECORDING_API_REDIS_HOST` = `${{REDIS_URL}}`,
per [private networking](private-networking.md#recording-api-redis-client)). No image changed: the
deployed Node overlay (`node@sha256:23db6bc9…`) already selects `family: 0` for
`.railway.internal` Redis URLs. All six redeployed to `SUCCESS`; `posthog-ingestion` subscribed to
its Kafka topics with no Redis errors, and a probe event sent through the public gateway was
queryable in ClickHouse within minutes.

`scripts/render-railway-plan.ts` now owns this wiring for every Node role, and
`scripts/upstream.test.ts` fails if a Node role lacks the reference or any planned value pins a
private network address.

## Data impact

Kafka retained the backlog only back to 2026-12-16. Events for 2026-12-16 onward were ingested on
recovery. Events for 2026-12-06 through 2026-12-15, and most of 2026-12-05 after 10:11 UTC, are
permanently lost. Session recordings and error-tracking events for the window are affected the same
way.

## Remaining gaps

- Nothing alerts on ingestion freshness; this outage ran 16 days unnoticed. Alert on ClickHouse
  `max(_timestamp)` for team 1 lagging, and on any Node role leaving `SUCCESS`.
- Scheduled candidate builds still fail (`NODE_IOREDIS_VERSION_DRIFT`), so no newer bundle exists.
