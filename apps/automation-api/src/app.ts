import express, { type NextFunction, type Request, type Response } from "express";
import { acceptedEnvelope, okEnvelope } from "@blog-automation/shared";
import { AppError, createAutomationStore, type AutomationStoreOptions } from "./state/automation-store";
import {
  apiKeyGuard,
  buildResponseMeta,
  createRateLimitMiddleware,
  idempotencyKeyGuard,
  requestContextMiddleware,
  validateRouteBody
} from "./http/middleware";
import { loadRuntimeConfig, type RuntimeConfigOverrides } from "./runtime/config";

export interface AppOptions extends AutomationStoreOptions {
  runtimeConfigOverrides?: RuntimeConfigOverrides;
}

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

export function createApp(options: AppOptions = {}) {
  const app = express();
  const store = createAutomationStore(options);
  const runtimeConfig = loadRuntimeConfig(options.runtimeConfigOverrides);

  app.use(express.json());
  app.use(requestContextMiddleware);
  app.use(apiKeyGuard(runtimeConfig));
  app.use(createRateLimitMiddleware(runtimeConfig));
  app.use(idempotencyKeyGuard);

  app.locals.close = () => store.close();
  app.locals.runtimeConfig = runtimeConfig;

  app.get("/health", (request, response) => {
    response.status(200).json(
      okEnvelope({
        service: "automation-api",
        status: "healthy",
        milestone: "milestone-1",
        persistence: "sqlite",
        security: {
          apiKeyRequired: runtimeConfig.requireApiKey,
          rateLimitWindowMs: runtimeConfig.rateLimitWindowMs,
          rateLimitMax: runtimeConfig.rateLimitMax
        }
      }, {
        requestId: request.requestContext?.requestId ?? "unknown-request",
        correlationId: request.requestContext?.correlationId ?? "unknown-correlation"
      })
    );
  });

  app.post("/api/keywords/research/run", validateRouteBody("keywords.research.run"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.runKeywordResearch(request.body), buildResponseMeta(request, "keywords.research.run")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/keywords/approve", validateRouteBody("keywords.approve"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.approveKeyword(request.body), buildResponseMeta(request, "keywords.approve")));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/keywords/opportunities", (_request, response, next) => {
    try {
      response.status(200).json(okEnvelope(store.listKeywords(), buildResponseMeta(_request, "keywords.opportunities.list")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/briefs/generate", validateRouteBody("briefs.generate"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.generateBrief(request.body), buildResponseMeta(request, "briefs.generate")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/outlines/generate", validateRouteBody("outlines.generate"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.generateOutline(request.body), buildResponseMeta(request, "outlines.generate")));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/briefs/:id", (request, response, next) => {
    try {
      response.status(200).json(okEnvelope(store.getBrief(request.params.id), buildResponseMeta(request, "briefs.get")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/create-draft", validateRouteBody("posts.create-draft"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.createDraft(request.body), buildResponseMeta(request, "posts.create-draft")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/humanize", validateRouteBody("posts.humanize"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.humanizePost(request.body), buildResponseMeta(request, "posts.humanize")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/enhance-eeat", validateRouteBody("posts.enhance-eeat"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.enhanceEeat(request.body), buildResponseMeta(request, "posts.enhance-eeat")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/posts/insert-stats", validateRouteBody("posts.insert-stats"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.insertStats(request.body), buildResponseMeta(request, "posts.insert-stats")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/seo/optimize", validateRouteBody("seo.optimize"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.optimizeSeo(request.body), buildResponseMeta(request, "seo.optimize")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/quality/run", validateRouteBody("quality.run"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.runQuality(request.body), buildResponseMeta(request, "quality.run")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/quality/approve", validateRouteBody("quality.approve"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.approveQuality(request.body), buildResponseMeta(request, "quality.approve")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/draft", validateRouteBody("publish.draft"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.stagePublishDraft(request.body), buildResponseMeta(request, "publish.draft")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/schedule", validateRouteBody("publish.schedule"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.schedulePublish(request.body), buildResponseMeta(request, "publish.schedule")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/run", validateRouteBody("publish.run"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.publishPost(request.body), buildResponseMeta(request, "publish.run")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/invalidate-cache", validateRouteBody("publish.invalidate-cache"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.invalidateCache(request.body), buildResponseMeta(request, "publish.invalidate-cache")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/publish/notify-sitemap", validateRouteBody("publish.notify-sitemap"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.notifySitemap(request.body), buildResponseMeta(request, "publish.notify-sitemap")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/analytics/sync", validateRouteBody("analytics.sync"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.syncAnalytics(), buildResponseMeta(request, "analytics.sync")));
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/analytics/weekly-report", (request, response, next) => {
    try {
      response.status(200).json(okEnvelope(store.weeklyReport(), buildResponseMeta(request, "analytics.weekly-report")));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/analytics/evaluate-refresh", validateRouteBody("analytics.evaluate-refresh"), (request, response, next) => {
    try {
      response.status(202).json(acceptedEnvelope(store.evaluateRefresh(), buildResponseMeta(request, "analytics.evaluate-refresh")));
    } catch (error) {
      next(error);
    }
  });

  app.use(handleAppError);

  return app;
}