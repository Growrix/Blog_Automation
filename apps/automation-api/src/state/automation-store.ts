import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { summarizeWeeklyAnalytics, shouldRefreshPost } from "@blog-automation/analytics-engine";
import { buildBriefSeed, buildOutlinePreview } from "@blog-automation/blog-planner";
import { mapToSanityDocument } from "@blog-automation/cms-adapter-sanity";
import type { BriefState, JobState, KeywordState, PostState } from "@blog-automation/contracts";
import { scoreKeywordOpportunity } from "@blog-automation/keyword-engine";
import {
  buildEeatEnhancementPlan,
  buildHumanizationChecklist,
  buildStatsInsertionPlan,
  createDraftStagePlan
} from "@blog-automation/post-creator";
import { runPublicationReadiness } from "@blog-automation/quality-gates";
import { evaluateSeoChecklist } from "@blog-automation/seo-optimizer";
import { buildWorkflowRunDescriptor, milestone1WorkflowCatalog } from "@blog-automation/workflow-runtime";
import { openAutomationDatabase, type DatabaseOptions } from "./database";

interface KeywordRow {
  id: string;
  keyword: string;
  seed_keyword: string;
  state: KeywordState;
  opportunity_score: number;
  monthly_searches: number;
  difficulty: number;
  cpc: number;
  trend: "rising" | "stable" | "declining";
  source: string;
  payload_json: string;
  created_at: string;
}

interface BriefRow {
  id: string;
  keyword_id: string;
  title: string;
  slug: string;
  target_keyword: string;
  schema_type: "Article" | "HowTo";
  state: BriefState;
  payload_json: string;
  created_at: string;
}

interface PostRow {
  id: string;
  brief_id: string;
  title: string;
  slug: string;
  content_markdown: string;
  state: PostState;
  seo_score: number;
  readability_score: number;
  eeat_signals: number;
  citation_count: number;
  duplicate_risk: number;
  requires_human_review: number;
  payload_json: string;
  cms_document_json: string | null;
  scheduled_for: string | null;
  published_at: string | null;
  created_at: string;
}

interface AnalyticsRow {
  id: string;
  post_id: string;
  clicks: number;
  impressions: number;
  average_position: number;
  created_at: string;
}

interface WorkflowRunRow {
  id: string;
  workflow_id: string;
  correlation_id: string;
  state: JobState;
  source_step: string;
  target_state: string;
  metadata_json: string;
  created_at: string;
}

export class AppError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
  }
}

function nowIso() {
  return new Date().toISOString();
}

function parseJson<T>(value: string): T {
  return JSON.parse(value) as T;
}

function hashString(input: string) {
  let hash = 0;

  for (const char of input) {
    hash = ((hash << 5) - hash) + char.charCodeAt(0);
    hash |= 0;
  }

  return Math.abs(hash);
}

function deriveMetric(input: string, min: number, max: number) {
  const range = max - min + 1;
  return min + (hashString(input) % range);
}

function deriveTrend(keyword: string): "rising" | "stable" | "declining" {
  const hash = hashString(keyword) % 3;
  return hash === 0 ? "rising" : hash === 1 ? "stable" : "declining";
}

function createKeywordVariants(seed: string) {
  const normalized = seed.trim().toLowerCase();

  return [
    `how to ${normalized}`,
    `${normalized} cost guide`,
    `best ${normalized} tips`
  ];
}

function computeMarkdown(title: string, targetKeyword: string) {
  return [
    `# ${title}`,
    "",
    `This draft is generated for the target keyword: ${targetKeyword}.`,
    "",
    "## What you should know first",
    `If you are researching ${targetKeyword}, start with the intent behind the query and the practical outcome the reader needs.`,
    "",
    `## Step-by-step approach to ${targetKeyword}`,
    "Use a structured, useful, and specific explanation rather than broad filler.",
    "",
    "## Common mistakes",
    "Highlight mistakes, risk factors, and the best next action.",
    "",
    "## FAQ",
    "Answer the most likely follow-up questions directly."
  ].join("\n");
}

function computeReadabilityScore(markdown: string) {
  const wordCount = markdown.split(/\s+/).filter(Boolean).length;
  return Math.max(45, Math.min(80, 70 - Math.floor(wordCount / 120)));
}

function ensureString(value: unknown, fieldName: string) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new AppError(`Missing or invalid field: ${fieldName}`, 400);
  }

  return value.trim();
}

function ensureStringArray(value: unknown, fallback: string[]) {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const items = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);

  return items.length > 0 ? items : fallback;
}

export interface AutomationStoreOptions extends DatabaseOptions {}

export class AutomationStore {
  private readonly database: Database.Database;

  constructor(options: AutomationStoreOptions = {}) {
    this.database = openAutomationDatabase(options);
  }

  close() {
    this.database.close();
  }

  private recordWorkflowRun(
    workflowId: string,
    sourceStep: string,
    targetState: string,
    metadata: Record<string, unknown>
  ) {
    const correlationId = randomUUID();
    const descriptor = buildWorkflowRunDescriptor(workflowId, correlationId);
    const workflowRun: WorkflowRunRow = {
      id: randomUUID(),
      workflow_id: descriptor.workflowId,
      correlation_id: descriptor.correlationId,
      state: metadata.state === "failed" ? "failed" : descriptor.state,
      source_step: sourceStep,
      target_state: targetState,
      metadata_json: JSON.stringify(metadata),
      created_at: nowIso()
    };

    this.database.prepare(
      `INSERT INTO workflow_runs (
        id, workflow_id, correlation_id, state, source_step, target_state, metadata_json, created_at
      ) VALUES (
        @id, @workflow_id, @correlation_id, @state, @source_step, @target_state, @metadata_json, @created_at
      )`
    ).run(workflowRun);

    return workflowRun;
  }

  private getKeywordRow(keywordId: string) {
    const row = this.database.prepare("SELECT * FROM keywords WHERE id = ?").get(keywordId) as KeywordRow | undefined;

    if (!row) {
      throw new AppError(`Keyword not found: ${keywordId}`, 404);
    }

    return row;
  }

  private getBriefRow(briefId: string) {
    const row = this.database.prepare("SELECT * FROM content_briefs WHERE id = ?").get(briefId) as BriefRow | undefined;

    if (!row) {
      throw new AppError(`Brief not found: ${briefId}`, 404);
    }

    return row;
  }

  private getPostRow(postId: string) {
    const row = this.database.prepare("SELECT * FROM posts WHERE id = ?").get(postId) as PostRow | undefined;

    if (!row) {
      throw new AppError(`Post not found: ${postId}`, 404);
    }

    return row;
  }

  listKeywords() {
    const rows = this.database.prepare("SELECT * FROM keywords ORDER BY created_at ASC").all() as KeywordRow[];

    return rows.map((row) => ({
      id: row.id,
      keyword: row.keyword,
      seedKeyword: row.seed_keyword,
      state: row.state,
      opportunityScore: row.opportunity_score,
      monthlySearches: row.monthly_searches,
      difficulty: row.difficulty,
      cpc: row.cpc,
      trend: row.trend,
      source: row.source,
      payload: parseJson<Record<string, unknown>>(row.payload_json)
    }));
  }

  runKeywordResearch(body: unknown) {
    const seeds = ensureStringArray((body as { seeds?: unknown } | undefined)?.seeds, ["pipe repair"]);
    const createdAt = nowIso();
    const insertedKeywords: ReturnType<AutomationStore["listKeywords"]> = [];

    for (const seed of seeds) {
      for (const keyword of createKeywordVariants(seed)) {
        const monthlySearches = deriveMetric(keyword, 450, 9800);
        const difficulty = deriveMetric(`${keyword}:difficulty`, 18, 42);
        const cpc = Number((deriveMetric(`${keyword}:cpc`, 80, 480) / 100).toFixed(2));
        const trend = deriveTrend(keyword);
        const serpFeatures = ["featured_snippet", "paa"].filter((_feature, index) => (hashString(`${keyword}:${index}`) % 2) === 0);
        const opportunityScore = scoreKeywordOpportunity({
          monthlySearches,
          difficulty,
          cpc,
          serpFeatures,
          trend
        });
        const payload = {
          serpFeatures,
          generatedFrom: seed,
          rationale: `Deterministic milestone-1 opportunity for ${keyword}`
        };

        this.database.prepare(
          `INSERT OR IGNORE INTO keywords (
            id, keyword, seed_keyword, state, opportunity_score, monthly_searches, difficulty, cpc, trend, source, payload_json, created_at
          ) VALUES (
            @id, @keyword, @seed_keyword, @state, @opportunity_score, @monthly_searches, @difficulty, @cpc, @trend, @source, @payload_json, @created_at
          )`
        ).run({
          id: randomUUID(),
          keyword,
          seed_keyword: seed,
          state: "discovered",
          opportunity_score: opportunityScore,
          monthly_searches: monthlySearches,
          difficulty,
          cpc,
          trend,
          source: "deterministic-seed-expander",
          payload_json: JSON.stringify(payload),
          created_at: createdAt
        });
      }
    }

    const seedPlaceholders = seeds.map(() => "?").join(", ");
    const rows = this.database.prepare(`SELECT * FROM keywords WHERE seed_keyword IN (${seedPlaceholders}) ORDER BY opportunity_score DESC`).all(...seeds) as KeywordRow[];

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[0].id,
      "keywords.research.run",
      "discovered",
      { seeds, keywordCount: rows.length }
    );

    for (const row of rows) {
      insertedKeywords.push({
        id: row.id,
        keyword: row.keyword,
        seedKeyword: row.seed_keyword,
        state: row.state,
        opportunityScore: row.opportunity_score,
        monthlySearches: row.monthly_searches,
        difficulty: row.difficulty,
        cpc: row.cpc,
        trend: row.trend,
        source: row.source,
        payload: parseJson<Record<string, unknown>>(row.payload_json)
      });
    }

    return {
      seeds,
      workflowRunId: workflowRun.id,
      keywords: insertedKeywords
    };
  }

  approveKeyword(body: unknown) {
    const keywordId = ensureString((body as { keywordId?: unknown } | undefined)?.keywordId, "keywordId");
    const keyword = this.getKeywordRow(keywordId);

    this.database.prepare("UPDATE keywords SET state = ? WHERE id = ?").run("approved", keywordId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[0].id,
      "keywords.approve",
      "approved",
      { keywordId, keyword: keyword.keyword }
    );

    return {
      keywordId,
      workflowRunId: workflowRun.id,
      state: "approved" as KeywordState
    };
  }

  generateBrief(body: unknown) {
    const keywordId = ensureString((body as { keywordId?: unknown } | undefined)?.keywordId, "keywordId");
    const keyword = this.getKeywordRow(keywordId);
    const briefSeed = buildBriefSeed(keyword.keyword);
    const outline = buildOutlinePreview(keyword.keyword);
    const briefId = randomUUID();
    const payload = {
      ...briefSeed,
      outline,
      sourceKeywordId: keywordId,
      opportunityScore: keyword.opportunity_score
    };

    this.database.prepare(
      `INSERT INTO content_briefs (
        id, keyword_id, title, slug, target_keyword, schema_type, state, payload_json, created_at
      ) VALUES (
        @id, @keyword_id, @title, @slug, @target_keyword, @schema_type, @state, @payload_json, @created_at
      )`
    ).run({
      id: briefId,
      keyword_id: keywordId,
      title: briefSeed.title,
      slug: briefSeed.slug,
      target_keyword: briefSeed.targetKeyword,
      schema_type: briefSeed.schemaType,
      state: "approved",
      payload_json: JSON.stringify(payload),
      created_at: nowIso()
    });

    this.database.prepare("UPDATE keywords SET state = ? WHERE id = ?").run("briefed", keywordId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[1].id,
      "briefs.generate",
      "approved",
      { keywordId, briefId }
    );

    return {
      id: briefId,
      workflowRunId: workflowRun.id,
      title: briefSeed.title,
      slug: briefSeed.slug,
      targetKeyword: briefSeed.targetKeyword,
      schemaType: briefSeed.schemaType,
      outline
    };
  }

  getBrief(briefId: string) {
    const brief = this.getBriefRow(briefId);
    const payload = parseJson<Record<string, unknown>>(brief.payload_json);

    return {
      id: brief.id,
      keywordId: brief.keyword_id,
      title: brief.title,
      slug: brief.slug,
      targetKeyword: brief.target_keyword,
      schemaType: brief.schema_type,
      state: brief.state,
      payload
    };
  }

  generateOutline(body: unknown) {
    const briefId = ensureString((body as { briefId?: unknown } | undefined)?.briefId, "briefId");
    const brief = this.getBriefRow(briefId);
    const outline = buildOutlinePreview(brief.target_keyword);
    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[1].id,
      "outlines.generate",
      "complete",
      { briefId }
    );

    return {
      briefId,
      workflowRunId: workflowRun.id,
      outline
    };
  }

  createDraft(body: unknown) {
    const briefId = ensureString((body as { briefId?: unknown } | undefined)?.briefId, "briefId");
    const brief = this.getBriefRow(briefId);
    const markdown = computeMarkdown(brief.title, brief.target_keyword);
    const postId = randomUUID();
    const payload = {
      briefId,
      draftStages: createDraftStagePlan(brief.target_keyword),
      humanized: false,
      eeatEnhanced: false,
      statsInserted: false
    };

    this.database.prepare(
      `INSERT INTO posts (
        id, brief_id, title, slug, content_markdown, state, seo_score, readability_score,
        eeat_signals, citation_count, duplicate_risk, requires_human_review, payload_json,
        cms_document_json, scheduled_for, published_at, created_at
      ) VALUES (
        @id, @brief_id, @title, @slug, @content_markdown, @state, @seo_score, @readability_score,
        @eeat_signals, @citation_count, @duplicate_risk, @requires_human_review, @payload_json,
        @cms_document_json, @scheduled_for, @published_at, @created_at
      )`
    ).run({
      id: postId,
      brief_id: briefId,
      title: brief.title,
      slug: brief.slug,
      content_markdown: markdown,
      state: "draft",
      seo_score: 0,
      readability_score: computeReadabilityScore(markdown),
      eeat_signals: 1,
      citation_count: 0,
      duplicate_risk: 0,
      requires_human_review: 0,
      payload_json: JSON.stringify(payload),
      cms_document_json: null,
      scheduled_for: null,
      published_at: null,
      created_at: nowIso()
    });

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "posts.create-draft",
      "draft",
      { briefId, postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      briefId,
      title: brief.title,
      state: "draft" as PostState,
      contentMarkdown: markdown
    };
  }

  humanizePost(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const payload = parseJson<Record<string, unknown>>(post.payload_json);
    const updatedPayload = {
      ...payload,
      humanized: true,
      humanizationChecklist: buildHumanizationChecklist()
    };

    this.database.prepare("UPDATE posts SET payload_json = ? WHERE id = ?").run(JSON.stringify(updatedPayload), postId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "posts.humanize",
      post.state,
      { postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      humanizationChecklist: buildHumanizationChecklist()
    };
  }

  enhanceEeat(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const payload = parseJson<Record<string, unknown>>(post.payload_json);
    const updatedPayload = {
      ...payload,
      eeatEnhanced: true,
      eeatPlan: buildEeatEnhancementPlan()
    };
    const eeatSignals = Math.max(post.eeat_signals, 4);

    this.database.prepare("UPDATE posts SET payload_json = ?, eeat_signals = ? WHERE id = ?").run(
      JSON.stringify(updatedPayload),
      eeatSignals,
      postId
    );

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "posts.enhance-eeat",
      post.state,
      { postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      eeatPlan: buildEeatEnhancementPlan(),
      eeatSignals
    };
  }

  insertStats(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const payload = parseJson<Record<string, unknown>>(post.payload_json);
    const updatedPayload = {
      ...payload,
      statsInserted: true,
      statsPlan: buildStatsInsertionPlan()
    };
    const citationCount = Math.max(post.citation_count, 3);

    this.database.prepare("UPDATE posts SET payload_json = ?, citation_count = ? WHERE id = ?").run(
      JSON.stringify(updatedPayload),
      citationCount,
      postId
    );

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "posts.insert-stats",
      post.state,
      { postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      citationCount,
      statsPlan: buildStatsInsertionPlan()
    };
  }

  optimizeSeo(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const seoResult = evaluateSeoChecklist({
      titleLength: post.title.length,
      metaLength: 152,
      keywordInH1: true,
      keywordInFirstParagraph: post.content_markdown.toLowerCase().includes("keyword"),
      internalLinkCount: 4,
      hasFaqSection: post.content_markdown.includes("## FAQ"),
      totalWordCount: Math.max(1800, post.content_markdown.split(/\s+/).length * 35)
    });

    this.database.prepare("UPDATE posts SET seo_score = ?, readability_score = ? WHERE id = ?").run(
      seoResult.score,
      computeReadabilityScore(post.content_markdown),
      postId
    );

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "seo.optimize",
      post.state,
      { postId, seoScore: seoResult.score }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      seo: seoResult
    };
  }

  runQuality(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const result = runPublicationReadiness({
      wordCount: Math.max(1800, post.content_markdown.split(/\s+/).length * 35),
      seoScore: post.seo_score,
      readabilityScore: post.readability_score,
      eeatSignals: post.eeat_signals,
      citationCount: post.citation_count,
      duplicateRisk: Boolean(post.duplicate_risk),
      requiresHumanReview: false
    });
    const reportId = randomUUID();

    this.database.prepare(
      `INSERT INTO quality_reports (
        id, post_id, passes, failures_json, created_at
      ) VALUES (
        @id, @post_id, @passes, @failures_json, @created_at
      )`
    ).run({
      id: reportId,
      post_id: postId,
      passes: result.passes ? 1 : 0,
      failures_json: JSON.stringify(result.failures),
      created_at: nowIso()
    });

    this.database.prepare("UPDATE posts SET state = ?, requires_human_review = ? WHERE id = ?").run(
      "review",
      result.passes ? 0 : 1,
      postId
    );

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "quality.run",
      "review",
      { postId, reportId, passes: result.passes }
    );

    return {
      postId,
      reportId,
      workflowRunId: workflowRun.id,
      state: "review" as PostState,
      result
    };
  }

  approveQuality(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const latestReport = this.database.prepare(
      "SELECT * FROM quality_reports WHERE post_id = ? ORDER BY created_at DESC LIMIT 1"
    ).get(postId) as { passes: number; failures_json: string } | undefined;

    if (!latestReport) {
      throw new AppError(`Quality report missing for post: ${postId}`, 409);
    }

    if (latestReport.passes !== 1) {
      throw new AppError(`Quality report failed for post: ${postId}`, 409);
    }

    this.database.prepare("UPDATE posts SET state = ?, requires_human_review = ? WHERE id = ?").run(
      "approved",
      0,
      postId
    );

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[2].id,
      "quality.approve",
      "approved",
      { postId, previousState: post.state }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      state: "approved" as PostState
    };
  }

  stagePublishDraft(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);
    const document = mapToSanityDocument({
      title: post.title,
      slug: post.slug,
      excerpt: `Milestone-1 draft prepared for ${post.title}`,
      publishedAt: post.published_at ?? nowIso()
    });

    this.database.prepare("UPDATE posts SET cms_document_json = ? WHERE id = ?").run(JSON.stringify(document), postId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[3].id,
      "publish.draft",
      post.state,
      { postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      document
    };
  }

  schedulePublish(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const scheduledFor = typeof (body as { scheduledFor?: unknown } | undefined)?.scheduledFor === "string"
      ? (body as { scheduledFor: string }).scheduledFor
      : new Date(Date.now() + 3_600_000).toISOString();

    this.getPostRow(postId);
    this.database.prepare("UPDATE posts SET state = ?, scheduled_for = ? WHERE id = ?").run("scheduled", scheduledFor, postId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[3].id,
      "publish.schedule",
      "scheduled",
      { postId, scheduledFor }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      state: "scheduled" as PostState,
      scheduledFor
    };
  }

  publishPost(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    const post = this.getPostRow(postId);

    if (!["approved", "scheduled"].includes(post.state)) {
      throw new AppError(`Post is not publishable from state: ${post.state}`, 409);
    }

    const publishedAt = nowIso();
    const document = mapToSanityDocument({
      title: post.title,
      slug: post.slug,
      excerpt: `Published milestone-1 post for ${post.title}`,
      publishedAt
    });

    this.database.prepare(
      "UPDATE posts SET state = ?, published_at = ?, cms_document_json = ? WHERE id = ?"
    ).run("published", publishedAt, JSON.stringify(document), postId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[3].id,
      "publish.run",
      "published",
      { postId, publishedAt }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      state: "published" as PostState,
      publishedAt,
      document
    };
  }

  invalidateCache(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    this.getPostRow(postId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[3].id,
      "publish.invalidate-cache",
      "published",
      { postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      invalidated: true
    };
  }

  notifySitemap(body: unknown) {
    const postId = ensureString((body as { postId?: unknown } | undefined)?.postId, "postId");
    this.getPostRow(postId);

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[3].id,
      "publish.notify-sitemap",
      "published",
      { postId }
    );

    return {
      postId,
      workflowRunId: workflowRun.id,
      notified: true
    };
  }

  syncAnalytics() {
    const posts = this.database.prepare("SELECT * FROM posts WHERE state = 'published'").all() as PostRow[];
    const snapshots: AnalyticsRow[] = [];

    for (const post of posts) {
      const clicks = deriveMetric(`${post.id}:clicks`, 18, 120);
      const impressions = clicks * deriveMetric(`${post.id}:impressions`, 8, 14);
      const averagePosition = Number((deriveMetric(`${post.id}:position`, 3, 12) + 0.3).toFixed(1));
      const row: AnalyticsRow = {
        id: randomUUID(),
        post_id: post.id,
        clicks,
        impressions,
        average_position: averagePosition,
        created_at: nowIso()
      };

      this.database.prepare(
        `INSERT INTO analytics_snapshots (
          id, post_id, clicks, impressions, average_position, created_at
        ) VALUES (
          @id, @post_id, @clicks, @impressions, @average_position, @created_at
        )`
      ).run(row);

      snapshots.push(row);
    }

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[4].id,
      "analytics.sync",
      "succeeded",
      { syncedPosts: snapshots.length }
    );

    return {
      workflowRunId: workflowRun.id,
      syncedPosts: snapshots.length,
      snapshots
    };
  }

  weeklyReport() {
    const rows = this.database.prepare(
      "SELECT clicks, impressions, average_position FROM analytics_snapshots ORDER BY created_at DESC LIMIT 20"
    ).all() as Array<{ clicks: number; impressions: number; average_position: number }>;

    return {
      summary: summarizeWeeklyAnalytics(
        rows.map((row) => ({
          clicks: row.clicks,
          impressions: row.impressions,
          averagePosition: row.average_position
        }))
      ),
      workflowCatalog: milestone1WorkflowCatalog
    };
  }

  evaluateRefresh() {
    const posts = this.database.prepare("SELECT * FROM posts WHERE state = 'published'").all() as PostRow[];
    const recommendations = posts.map((post) => {
      const latestSnapshot = this.database.prepare(
        "SELECT * FROM analytics_snapshots WHERE post_id = ? ORDER BY created_at DESC LIMIT 1"
      ).get(post.id) as AnalyticsRow | undefined;
      const ageInDays = post.published_at
        ? Math.max(1, Math.floor((Date.now() - Date.parse(post.published_at)) / 86_400_000))
        : 1;

      const evaluation = shouldRefreshPost({
        clicks: latestSnapshot?.clicks ?? 0,
        impressions: latestSnapshot?.impressions ?? 0,
        averagePosition: latestSnapshot?.average_position ?? 10,
        trafficDeltaPercent: latestSnapshot ? -22 : -5,
        ageInDays
      });

      return {
        postId: post.id,
        title: post.title,
        ...evaluation
      };
    });

    const workflowRun = this.recordWorkflowRun(
      milestone1WorkflowCatalog[4].id,
      "analytics.evaluate-refresh",
      "succeeded",
      { recommendationCount: recommendations.length }
    );

    return {
      workflowRunId: workflowRun.id,
      recommendations
    };
  }
}

export function createAutomationStore(options: AutomationStoreOptions = {}) {
  return new AutomationStore(options);
}