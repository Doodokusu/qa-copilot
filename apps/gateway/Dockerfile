# --- Derleme aşaması: workspace paketleri TS kaynağı olduğu için tek dosyaya paketlenir ---
FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/core ./packages/core
COPY packages/redaction ./packages/redaction
COPY packages/jira-kit ./packages/jira-kit
COPY apps/gateway ./apps/gateway

RUN pnpm install --frozen-lockfile --filter @qa-copilot/gateway...
RUN pnpm --filter @qa-copilot/gateway build

# --- Çalışma aşaması: yalnızca paketlenmiş tek dosya, node_modules yok ---
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/apps/gateway/dist/server.js ./server.js
USER node
# Konteyner içinde dış arayüze bağlanır; yayını `-p 127.0.0.1:8787:8787` ile sınırla ve TLS'i ters proxy'de sonlandır.
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
# JIRA_ALLOWED_ORIGINS zorunludur; verilmezse süreç başlamaz (fail-closed).
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
