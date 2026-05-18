import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../apps/automation-api/src/app";

describe("automation api security", () => {
  const directories: string[] = [];

  afterEach(() => {
    while (directories.length > 0) {
      const directory = directories.pop();

      if (directory) {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  });

  async function createSecuredApp() {
    const workingDirectory = mkdtempSync(join(tmpdir(), "blog-automation-security-"));
    directories.push(workingDirectory);
    const originalCwd = process.cwd();
    process.chdir(workingDirectory);

    const { mkdirSync, copyFileSync } = await import("node:fs");
    mkdirSync(join(workingDirectory, "storage", "migrations"), { recursive: true });
    mkdirSync(join(workingDirectory, "storage", "local"), { recursive: true });
    copyFileSync(
      join(originalCwd, "storage", "migrations", "001_initial_schema.sql"),
      join(workingDirectory, "storage", "migrations", "001_initial_schema.sql")
    );

    const app = createApp({
      databasePath: "storage/local/test.sqlite",
      resetDatabase: true,
      runtimeConfigOverrides: {
        appEnv: "test",
        apiKey: "test-api-key",
        requireApiKey: true,
        rateLimitWindowMs: 60_000,
        rateLimitMax: 1
      }
    });

    return {
      app,
      restore() {
        (app.locals.close as (() => void) | undefined)?.();
        process.chdir(originalCwd);
      }
    };
  }

  it("rejects missing api key for protected routes", async () => {
    const secured = await createSecuredApp();

    try {
      await request(secured.app)
        .get("/api/keywords/opportunities")
        .expect(401);
    } finally {
      secured.restore();
    }
  });

  it("rejects missing idempotency key on post routes", async () => {
    const secured = await createSecuredApp();

    try {
      await request(secured.app)
        .post("/api/keywords/research/run")
        .set({ "x-api-key": "test-api-key" })
        .send({ seeds: ["pipe repair"] })
        .expect(400);
    } finally {
      secured.restore();
    }
  });

  it("rate limits repeated requests with the same api key", async () => {
    const secured = await createSecuredApp();

    try {
      await request(secured.app)
        .get("/api/keywords/opportunities")
        .set({ "x-api-key": "test-api-key", "x-correlation-id": "corr-1" })
        .expect(200);

      await request(secured.app)
        .get("/api/keywords/opportunities")
        .set({ "x-api-key": "test-api-key", "x-correlation-id": "corr-2" })
        .expect(429);
    } finally {
      secured.restore();
    }
  });
});