# Growrixos Connector Spec

## Purpose
Define the first client-site connector target for BLOG-AUTOMATION under the central-service architecture.

## Scope Resolution
Target type:
- client site connector

Client project:
- `On Going DOCS/Growrixos/`

Connector goal:
- publish BLOG-AUTOMATION output into the Growrixos content system without embedding BLOG-AUTOMATION runtime code into the Growrixos repo

## Current Growrixos Content Surface
Verified current state:
- public blog routes already exist in `web/src/app/blog/**`
- blog reads already come from Sanity through `web/src/server/sanity/blog.ts`
- blog aggregation uses `web/src/server/blog/content.ts`
- cache invalidation exists at `web/src/app/api/revalidate/route.ts`
- Sanity Studio already has `blogPost`, `author`, and `category` schema types
- current editorial workflow is Sanity-first for blog content

## Connector Decision
Growrixos is a strong first connector target because the site already exposes the exact kind of CMS-backed blog surface BLOG-AUTOMATION expects.

The connector should publish to Growrixos through:
- Sanity document writes
- Growrixos revalidation callback

The connector should not depend on:
- cloning the Growrixos repo into BLOG-AUTOMATION
- importing BLOG-AUTOMATION packages into the Growrixos runtime
- running Growrixos-only CLI scripts as the primary production publish path

## Initial Connector Mode
Recommended initial mode:
- `draft_with_human_media_review`

Reason:
- Growrixos `blogPost` requires a cover image and alt text
- Growrixos importer docs already assume manual image handling
- BLOG-AUTOMATION v1 media strategy is manual or curated, not blind AI-image generation

## Target CMS Contract
Target CMS type:
- Sanity

Target document type:
- `blogPost`

Related supporting document types:
- `author`
- `category`

## Required Target Fields
The connector must provide at minimum:
- `title`
- `slug`
- `excerpt`
- `publishedAt` or scheduled equivalent
- `readMinutes`
- `categoryRef`
- `tags`
- `accent`
- `authorRef`
- `body`
- `seo.metaTitle`
- `seo.metaDescription`
- `seo.canonicalUrl`
- `seo.noIndex`

Fields that likely remain human-assisted in the first connector version:
- `mainImage`
- `mainImageAlt`
- optional comment seeding
- optional OG image asset handling

## Source To Target Mapping
Generic BLOG-AUTOMATION payload maps into Growrixos like this:

- generic post title -> `blogPost.title`
- generic slug -> `blogPost.slug.current`
- generic excerpt -> `blogPost.excerpt`
- publish timestamp -> `blogPost.publishedAt`
- schedule timestamp -> `blogPost.scheduledPublishAt`
- generic category label -> resolved `categoryRef`
- generic author identity -> resolved `authorRef`
- generic body blocks -> Sanity Portable Text `body`
- generic SEO summary -> `seo.*`

## Revalidation Contract
After successful publish or publish-state change, the connector should call Growrixos:
- `POST /api/revalidate`

Expected parameters:
- `secret`
- `type=blogPost`

Fallback path behavior already exists on the client site and should be reused.

## Approval Model
Recommended approval path for Growrixos:
1. BLOG-AUTOMATION completes keyword, brief, draft, SEO, and quality stages
2. connector creates or updates a Sanity draft-compatible `blogPost`
3. human editor assigns or uploads the final cover image if needed
4. human editor approves publish
5. connector or CMS webhook triggers Growrixos revalidation

## Non-Goals For Connector V1
- direct modification of Growrixos Next.js code
- automatic schema mutation in Growrixos Studio
- client-side rendering changes for blog routes
- media generation pipeline
- newsletter or non-blog content ownership

## Inputs Still Needed
Before implementing the Growrixos connector, we still need:
- Growrixos Sanity project id
- Growrixos Sanity dataset
- write token with correct scope
- default author strategy
- category strategy for automation-produced posts
- revalidation secret
- final approval policy

## Readiness Classification
currently_supported:
- Sanity-backed blog routes
- existing `blogPost` schema
- revalidation endpoint
- clean site-side separation between frontend and Studio

requires_extension:
- BLOG-AUTOMATION connector registry entry for Growrixos
- Sanity publish adapter field mapping for Growrixos
- category and author reference resolver
- publish callback wiring

missing_knowledge:
- live credentials
- editorial defaults
- approval and media rules
- production cache invalidation secret
