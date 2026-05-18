import express, { type NextFunction, type Request, type Response } from "express";
import { acceptedEnvelope, okEnvelope } from "@blog-automation/shared";
import { AppError, createAutomationStore, type AutomationStoreOptions } from "./state/automation-store";

function handleAppError(error: unknown, _request: Request, response: Response, _next: NextFunction) {
  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      status: "error",
      error: error.message
    });
    return;
  }

  response.status(500).json({
    status: "error",
    error: error instanceof Error ? error.message : "Unknown error"
  });
}

export function createApp(options: AutomationStoreOptions = {}) {
  const app = express();
  const store = createAutomationStore(options);

  app.use(express.json());

  app.locals.close = () => store.close();

  app.get("/health", (_request, response) => {
    response.status(200).json(
      okEnvelope({
        service: "automation-api",
        status: "healthy",
        milestone: "milestone-1",
        persistence: "sqlite"
      })
    );
  });

  app.post("/api/keywords/research/run", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.runKeywordResearch(request.body), { routeId: "keywords.research.run" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/keywords/approve", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.approveKeyword(request.body), { routeId: "keywords.approve" }));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/keywords/opportunities", (_request, response, next) => {
    try {
      response.status(200).json(okEnvelope(store.listKeywords(), { routeId: "keywords.opportunities.list" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/briefs/generate", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.generateBrief(request.body), { routeId: "briefs.generate" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/outlines/generate", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.generateOutline(request.body), { routeId: "outlines.generate" }));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/briefs/:id", (request, response, next) => {
    try {
      response.status(200).json(okEnvelope(store.getBrief(request.params.id), { routeId: "briefs.get" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/create-draft", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.createDraft(request.body), { routeId: "posts.create-draft" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/humanize", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.humanizePost(request.body), { routeId: "posts.humanize" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/enhance-eeat", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.enhanceEeat(request.body), { routeId: "posts.enhance-eeat" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/insert-stats", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.insertStats(request.body), { routeId: "posts.insert-stats" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/seo/optimize", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.optimizeSeo(request.body), { routeId: "seo.optimize" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/quality/run", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.runQuality(request.body), { routeId: "quality.run" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/quality/approve", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.approveQuality(request.body), { routeId: "quality.approve" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/draft", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.stagePublishDraft(request.body), { routeId: "publish.draft" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/schedule", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.schedulePublish(request.body), { routeId: "publish.schedule" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/run", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.publishPost(request.body), { routeId: "publish.run" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/invalidate-cache", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.invalidateCache(request.body), { routeId: "publish.invalidate-cache" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/notify-sitemap", (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.notifySitemap(request.body), { routeId: "publish.notify-sitemap" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/analytics/sync", (_request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.syncAnalytics(), { routeId: "analytics.sync" }));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/analytics/weekly-report", (_request, response, next) => {
    try {
      response.status(200).json(okEnvelope(store.weeklyReport(), { routeId: "analytics.weekly-report" }));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/analytics/evaluate-refresh", (_request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.evaluateRefresh(), { routeId: "analytics.evaluate-refresh" }));
    } catch (error) {
      next(error);
    }
  });

  app.use(handleAppError);

  return app;
}