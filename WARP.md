# WARP.md

This file provides guidance to WARP (warp.dev) when working with code in this repository.

Repository purpose
- AWS Lambda suite (TypeScript, Bun runtime) for social media data acquisition. Instagram is fully implemented with three lambdas: acquisition, content, handles. TikTok is scaffolded.

Prerequisites
- Bun (preferred), Node.js 18+ (compatible), Docker, AWS CLI configured for account 509399609859 in us-east-1 as needed for deploys.
- Per-lambda environment files: copy .env.sample to .env and set IMAGE_NAME plus required keys.

Common development commands (per lambda)
- Lambdas live under:
  - /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/acquisition
  - /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/content
  - /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/handles

Handles lambda (/home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/handles)
- Setup:
  - cd /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/handles
  - cp .env.sample .env
  - bun install
- Build (type-check compile):
  - bun run build
- Run locally:
  - bun run start
- Tests:
  - bun test
  - Single test examples:
    - bun test /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/handles/test.spec.ts
    - bun test -t "pattern"

Content lambda (/home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/content)
- Setup:
  - cd /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/content
  - cp .env.sample .env
  - bun install
- Build (type-check compile):
  - bun run build
- Run locally:
  - bun run start
- Tests (optimized mode uses NODE_ENV=test):
  - bun test   (package.json sets NODE_ENV=test for the test script)
  - Single test examples:
    - bun test /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/content/test.spec.ts
    - bun test -t "pattern"

Acquisition lambda (/home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/acquisition)
- Setup:
  - cd /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/acquisition
  - cp .env.sample .env
  - bun install
- Build (type-check compile):
  - bun run build
- Run locally:
  - bun run start
- Tests:
  - bun test
  - Single test examples:
    - bun test /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/acquisition/test.spec.ts
    - bun test -t "pattern"

Linting and type-checking
- No repository-wide linter is configured. Use TypeScript compilation as the primary check:
  - bun run build (runs tsc in each lambda)

Build and deploy containers (interactive CLI)
- Entry point: /home/quantium/labs/oriane/orn-acquisition-lambdas/deploy-cli.sh
- What it does: interactively select a platform and lambda, validate env/Docker/AWS, build linux/amd64 image via each lambda’s Dockerfile, and push to ECR.
- Required per-lambda setup:
  - Ensure /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/<lambda>/.env exists with IMAGE_NAME set (use .env.sample as a starting point).
- Run:
  - ./deploy-cli.sh
- Resulting ECR image reference format:
  - 509399609859.dkr.ecr.us-east-1.amazonaws.com/IMAGE_NAME:latest
- Notes:
  - docs/CLI_USAGE.md references push_image.sh as legacy; deploy-cli.sh is the current entry point.

High-level architecture and structure
- Lambdas
  - handles: profile ingestion. Fetches profile data via Hiker API, stores full metadata and profile picture in S3, upserts structured data into insta_profiles and creates/updates oriane_users.
  - content: processes individual video codes. Retrieves full video metadata and all comments, stores metadata/comments/thumbnail in S3, and updates insta_content.
  - acquisition: bulk collection. Paginates user reels, applies lookback filters, downloads media and thumbnails, stores raw API responses for collections and reels in S3, and writes structured data.
- Storage design (S3)
  - instagram/<username>/pfp.jpg and metadata.json (handles)
  - instagram/content/<code>/metadata.json (+ comments.json, thumbnail when applicable) (content)
  - instagram/acquisition/<userId>/collections/<timestamp>_page_<pageId>_metadata.json; instagram/acquisition/<username>/reels/<code>/metadata.json (acquisition)
- Shared deployment tooling
  - /home/quantium/labs/oriane/orn-acquisition-lambdas/lib/utils.sh: defaults (ACCOUNT_ID=509399609859, AWS_REGION=us-east-1), env validation, Docker/AWS checks.
  - /home/quantium/labs/oriane/orn-acquisition-lambdas/lib/menu.sh: interactive directory selection and confirmation prompts.
  - /home/quantium/labs/oriane/orn-acquisition-lambdas/lib/deploy.sh: ECR repo creation, auth, docker build/save/load/push, tagging, and logs.
- Documentation
  - Root README summarizes platforms, deployment flow, and storage model.
  - docs/SUMMARY.md gives completion status and shared features.
  - docs/METADATA_STORAGE.md details S3 layout and metadata envelopes.
  - docs/CLI_USAGE.md documents the interactive deploy flow (legacy name push_image.sh referenced).

Configuration notes
- Per-lambda configuration lives in each directory. Use .env.sample as the template and provide .env (includes IMAGE_NAME for deploy CLI and runtime settings like DB, S3, HIKER_*).
- Dockerfiles target linux/amd64 and copy .env into the image at build time via the deploy flow.
- AWS context in-repo: Account 509399609859, Region us-east-1, Role OrianeCollector (see lib/utils.sh).

Useful file paths
- /home/quantium/labs/oriane/orn-acquisition-lambdas/deploy-cli.sh (interactive deploy entry)
- /home/quantium/labs/oriane/orn-acquisition-lambdas/lib/{utils.sh,menu.sh,deploy.sh} (deploy internals)
- /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/*/.env.sample (template envs)
- /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/*/package.json (scripts)
- /home/quantium/labs/oriane/orn-acquisition-lambdas/lambdas/instagram/*/test.spec.ts (tests)
- /home/quantium/labs/oriane/orn-acquisition-lambdas/docs/{SUMMARY.md,CLI_USAGE.md,METADATA_STORAGE.md}

Cross-file clarifications
- CLI doc mentions push_image.sh; use deploy-cli.sh instead.
- There is no top-level package.json; run Bun/Node scripts inside each lambda directory.

