import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError, type AutomationCommandContext } from "../state/automation-store";
import type { RuntimeConfig } from "../runtime/config";

declare global {
  namespace Express {
    interface Request {
      requestContext?: {
        requestId: string;
        correlationId: string;
      };
    }
  }
}

function ensureObjectBody(body: unknown, routeId: string) {
  if (body === undefined || body === null) {
    return {} as Record<string, unknown>;
  }

  if (typeof body !== "object" || Array.isArray(body)) {
    throw new AppError(`Invalid request body for route: ${routeId}`, 400);
  }

  return body as Record<string, unknown>;
}

function ensureRequiredString(body: Record<string, unknown>, fieldName: string, routeId: string) {
  const value = body[fieldName];

  if (typeof value !== "string" || value.trim().length === 0) {
    throw new AppError(`Missing or invalid field: ${fieldName} for route ${routeId}`, 400);
  }
}

function ensureOptionalIsoString(body: Record<string, unknown>, fieldName: string, routeId: string) {
  const value = body[fieldName];

  if (value === undefined) {
    return;
  }

  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new AppError(`Invalid ISO timestamp field: ${fieldName} for route ${routeId}`, 400);
  }
}

const routeValidators: Record<string, (body: unknown) => void> = {
  "keywords.research.run": (body) => {
    const objectBody = ensureObjectBody(body, "keywords.research.run");
    const { seeds } = objectBody;

    if (seeds !== undefined && (!Array.isArray(seeds) || seeds.some((item) => typeof item !== "string" || item.trim().length === 0))) {
      throw new AppError("Invalid field: seeds must be a non-empty string array when provided.", 400);
    }
  },
  "keywords.approve": (body) => ensureRequiredString(ensureObjectBody(body, "keywords.approve"), "keywordId", "keywords.approve"),
  "briefs.generate": (body) => ensureRequiredString(ensureObjectBody(body, "briefs.generate"), "keywordId", "briefs.generate"),
  "outlines.generate": (body) => ensureRequiredString(ensureObjectBody(body, "outlines.generate"), "briefId", "outlines.generate"),
  "posts.create-draft": (body) => ensureRequiredString(ensureObjectBody(body, "posts.create-draft"), "briefId", "posts.create-draft"),
  "posts.humanize": (body) => ensureRequiredString(ensureObjectBody(body, "posts.humanize"), "postId", "posts.humanize"),
  "posts.enhance-eeat": (body) => ensureRequiredString(ensureObjectBody(body, "posts.enhance-eeat"), "postId", "posts.enhance-eeat"),
  "posts.insert-stats": (body) => ensureRequiredString(ensureObjectBody(body, "posts.insert-stats"), "postId", "posts.insert-stats"),
  "seo.optimize": (body) => ensureRequiredString(ensureObjectBody(body, "seo.optimize"), "postId", "seo.optimize"),
  "quality.run": (body) => ensureRequiredString(ensureObjectBody(body, "quality.run"), "postId", "quality.run"),
  "quality.approve": (body) => ensureRequiredString(ensureObjectBody(body, "quality.approve"), "postId", "quality.approve"),
  "publish.draft": (body) => ensureRequiredString(ensureObjectBody(body, "publish.draft"), "postId", "publish.draft"),
  "publish.schedule": (body) => {
    const objectBody = ensureObjectBody(body, "publish.schedule");
    ensureRequiredString(objectBody, "postId", "publish.schedule");
    ensureOptionalIsoString(objectBody, "scheduledFor", "publish.schedule");
  },
  "publish.run": (body) => ensureRequiredString(ensureObjectBody(body, "publish.run"), "postId", "publish.run"),
  "publish.invalidate-cache": (body) => ensureRequiredString(ensureObjectBody(body, "publish.invalidate-cache"), "postId", "publish.invalidate-cache"),
  "publish.notify-sitemap": (body) => ensureRequiredString(ensureObjectBody(body, "publish.notify-sitemap"), "postId", "publish.notify-sitemap"),
  "analytics.sync": (body) => {
    ensureObjectBody(body, "analytics.sync");
  },
  "analytics.evaluate-refresh": (body) => {
    ensureObjectBody(body, "analytics.evaluate-refresh");
  }
};

export function requestContextMiddleware(request: Request, response: Response, next: NextFunction) {
  const requestId = request.header("x-request-id")?.trim() || randomUUID();
  const correlationId = request.header("x-correlation-id")?.trim() || requestId;

  request.requestContext = {
    requestId,
    correlationId
  };

  response.setHeader("x-request-id", requestId);
  response.setHeader("x-correlation-id", correlationId);

  next();
}

export function apiKeyGuard(config: RuntimeConfig) {
  return (request: Request, _response: Response, next: NextFunction) => {
    if (!request.path.startsWith("/api/") || !config.requireApiKey) {
      next();
      return;
    }

    const apiKey = request.header("x-api-key");

    if (apiKey !== config.apiKey) {
      next(new AppError("Unauthorized: invalid API key.", 401));
      return;
    }

    next();
  };
}

export function createRateLimitMiddleware(config: RuntimeConfig) {
  const requestCounters = new Map<string, { count: number; resetAt: number }>();

  return (request: Request, _response: Response, next: NextFunction) => {
    if (!request.path.startsWith("/api/")) {
      next();
      return;
    }

    const now = Date.now();
    const rateLimitKey = request.header("x-api-key") ?? request.ip ?? "anonymous";
    const current = requestCounters.get(rateLimitKey);

    if (!current || current.resetAt <= now) {
      requestCounters.set(rateLimitKey, {
        count: 1,
        resetAt: now + config.rateLimitWindowMs
      });
      next();
      return;
    }

    if (current.count >= config.rateLimitMax) {
      next(new AppError("Rate limit exceeded.", 429));
      return;
    }

    current.count += 1;
    requestCounters.set(rateLimitKey, current);
    next();
  };
}

export function idempotencyKeyGuard(request: Request, _response: Response, next: NextFunction) {
  if (request.method !== "POST" || !request.path.startsWith("/api/")) {
    next();
    return;
  }

  const idempotencyKey = request.header("x-idempotency-key");

  if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0) {
    next(new AppError("Missing x-idempotency-key header.", 400));
    return;
  }

  next();
}

export function validateRouteBody(routeId: string) {
  const validator = routeValidators[routeId];

  return (request: Request, _response: Response, next: NextFunction) => {
    if (!validator) {
      next();
      return;
    }

    try {
      validator(request.body);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function buildResponseMeta(request: Request, routeId: string) {
  return {
    routeId,
    requestId: request.requestContext?.requestId ?? "unknown-request",
    correlationId: request.requestContext?.correlationId ?? "unknown-correlation"
  };
}

export function buildCommandContext(request: Request): AutomationCommandContext {
  const idempotencyKey = request.header("x-idempotency-key");

  if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length === 0) {
    throw new AppError("Missing x-idempotency-key header.", 400);
  }

  return {
    correlationId: request.requestContext?.correlationId ?? randomUUID(),
    idempotencyKey: idempotencyKey.trim(),
    actorType: "api"
  };
}