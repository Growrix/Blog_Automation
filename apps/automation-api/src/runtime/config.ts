export interface RuntimeConfig {
  appEnv: "development" | "test" | "production";
  apiKey: string;
  requireApiKey: boolean;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  workflowMaxAttempts: number;
}

export interface RuntimeConfigOverrides extends Partial<RuntimeConfig> {}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (value === undefined) {
    return fallback;
  }

  return value.toLowerCase() === "true";
}

function parsePositiveInteger(value: string | undefined, fallback: number) {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

function resolveAppEnv(rawValue: string | undefined): RuntimeConfig["appEnv"] {
  if (rawValue === "test" || rawValue === "production") {
    return rawValue;
  }

  return "development";
}

export function loadRuntimeConfig(overrides: RuntimeConfigOverrides = {}): RuntimeConfig {
  const appEnv = overrides.appEnv ?? resolveAppEnv(process.env.APP_ENV);
  const defaultApiKey = appEnv === "test" ? "test-api-key" : "local-dev-api-key";
  const apiKey = overrides.apiKey ?? process.env.APP_API_KEY ?? defaultApiKey;
  const requireApiKey = overrides.requireApiKey ?? parseBoolean(process.env.APP_REQUIRE_API_KEY, true);
  const rateLimitWindowMs = overrides.rateLimitWindowMs ?? parsePositiveInteger(process.env.APP_RATE_LIMIT_WINDOW_MS, 60_000);
  const rateLimitMax = overrides.rateLimitMax ?? parsePositiveInteger(process.env.APP_RATE_LIMIT_MAX, 120);
  const workflowMaxAttempts = overrides.workflowMaxAttempts ?? parsePositiveInteger(process.env.APP_WORKFLOW_MAX_ATTEMPTS, 3);

  if (requireApiKey && apiKey.trim().length === 0) {
    throw new Error("APP_API_KEY must be set when API key enforcement is enabled.");
  }

  return {
    appEnv,
    apiKey,
    requireApiKey,
    rateLimitWindowMs,
    rateLimitMax,
    workflowMaxAttempts
  };
}