import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/automation-api/src/app";

function buildHeaders(sequence: number) {
  return {
    "x-api-key": "test-api-key",
    "x-correlation-id": `corr-${sequence}`,
    "x-idempotency-key": `idem-${sequence}`
  };
}

describe("automation api milestone-1 flow", () => {
  const directories: string[] = [];

  afterEach(() => {
    while (directories.length > 0) {
      const directory = directories.pop();

      if (directory) {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  });

  it("runs the core milestone-1 flow end to end", async () => {
    const workingDirectory = mkdtempSync(join(tmpdir(), "blog-automation-"));
    directories.push(workingDirectory);
    const originalCwd = process.cwd();
    process.chdir(workingDirectory);

    try {
      const migrationsDirectory = join(workingDirectory, "storage", "migrations");
      const localDirectory = join(workingDirectory, "storage", "local");
      const { mkdirSync, copyFileSync } = await import("node:fs");
      mkdirSync(migrationsDirectory, { recursive: true });
      mkdirSync(localDirectory, { recursive: true });
      copyFileSync(
        join(originalCwd, "storage", "migrations", "001_initial_schema.sql"),
        join(migrationsDirectory, "001_initial_schema.sql")
      );

      const app = createApp({
        databasePath: "storage/local/test.sqlite",
        resetDatabase: true,
        runtimeConfigOverrides: {
          appEnv: "test",
          apiKey: "test-api-key",
          requireApiKey: true,
          rateLimitWindowMs: 60_000,
          rateLimitMax: 200
        }
      });
      const agent = request(app);
      let sequence = 0;

      const researchResponse = await agent
        .post("/api/keywords/research/run")
        .set(buildHeaders(++sequence))
        .send({ seeds: ["pipe repair"] })
        .expect(202);

      expect(researchResponse.body.data.keywords.length).toBeGreaterThan(0);
      expect(researchResponse.body.meta.correlationId).toBe("corr-1");

      const replayResponse = await agent
        .post("/api/keywords/research/run")
        .set(buildHeaders(1))
        .send({ seeds: ["pipe repair"] })
        .expect(202);

      expect(replayResponse.body.data.workflowRunId).toBe(researchResponse.body.data.workflowRunId);
      expect(replayResponse.body.meta.requestId).toBe(researchResponse.body.meta.requestId);

      const keywordId = researchResponse.body.data.keywords[0].id as string;

      await agent
        .post("/api/keywords/approve")
        .set(buildHeaders(++sequence))
        .send({ keywordId })
        .expect(202);

      const briefResponse = await agent
        .post("/api/briefs/generate")
        .set(buildHeaders(++sequence))
        .send({ keywordId })
        .expect(202);

      const briefId = briefResponse.body.data.id as string;

      await agent
        .post("/api/outlines/generate")
        .set(buildHeaders(++sequence))
        .send({ briefId })
        .expect(202);

      const storedBriefResponse = await agent
        .get(`/api/briefs/${briefId}`)
        .set({ "x-api-key": "test-api-key", "x-correlation-id": `corr-${++sequence}` })
        .expect(200);

      expect(storedBriefResponse.body.data.id).toBe(briefId);

      const draftResponse = await agent
        .post("/api/posts/create-draft")
        .set(buildHeaders(++sequence))
        .send({ briefId })
        .expect(202);

      const postId = draftResponse.body.data.postId as string;

      await agent.post("/api/posts/humanize").set(buildHeaders(++sequence)).send({ postId }).expect(202);
      await agent.post("/api/posts/enhance-eeat").set(buildHeaders(++sequence)).send({ postId }).expect(202);
      await agent.post("/api/posts/insert-stats").set(buildHeaders(++sequence)).send({ postId }).expect(202);

      const seoResponse = await agent
        .post("/api/seo/optimize")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      expect(seoResponse.body.data.seo.score).toBeGreaterThanOrEqual(82);

      const qualityResponse = await agent
        .post("/api/quality/run")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      expect(qualityResponse.body.data.result.passes).toBe(true);

      await agent
        .post("/api/quality/approve")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      await agent
        .post("/api/publish/draft")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      await agent
        .post("/api/publish/schedule")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      const publishResponse = await agent
        .post("/api/publish/run")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      expect(publishResponse.body.data.state).toBe("published");

      await agent
        .post("/api/publish/invalidate-cache")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      await agent
        .post("/api/publish/notify-sitemap")
        .set(buildHeaders(++sequence))
        .send({ postId })
        .expect(202);

      const syncResponse = await agent.post("/api/analytics/sync").set(buildHeaders(++sequence)).send({}).expect(202);
      expect(syncResponse.body.data.syncedPosts).toBe(1);

      const reportResponse = await agent.get("/api/analytics/weekly-report").set({ "x-api-key": "test-api-key", "x-correlation-id": `corr-${++sequence}` }).expect(200);
      expect(reportResponse.body.data.summary.totalClicks).toBeGreaterThan(0);

      const refreshResponse = await agent.post("/api/analytics/evaluate-refresh").set(buildHeaders(++sequence)).send({}).expect(202);
      expect(refreshResponse.body.data.recommendations).toHaveLength(1);

      (app.locals.close as (() => void) | undefined)?.();
    } finally {
      process.chdir(originalCwd);
    }
  });
});