FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/core ./packages/core
COPY packages/redaction ./packages/redaction
COPY packages/jira-kit ./packages/jira-kit
COPY apps/gateway ./apps/gateway

RUN pnpm install --frozen-lockfile --filter @qa-copilot/gateway...
USER node
EXPOSE 8787
CMD ["pnpm", "--filter", "@qa-copilot/gateway", "dev"]
