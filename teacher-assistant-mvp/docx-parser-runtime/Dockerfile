FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /opt/sem/teacher-assistant-mvp/docx-parser-runtime

COPY teacher-assistant-mvp/docx-parser-runtime/package.json ./package.json
COPY teacher-assistant-mvp/docx-parser-runtime/package-lock.json ./package-lock.json
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && npm cache clean --force

COPY teacher-assistant-mvp/docx-parser-runtime/index.cjs ./index.cjs
COPY teacher-assistant-mvp/docx-parser-runtime/worker.cjs ./worker.cjs
COPY teacher-assistant-mvp/docx-parser-runtime/parse-stdin.cjs ./parse-stdin.cjs
COPY teacher-assistant-mvp/docx-parser-adapter.cjs ../docx-parser-adapter.cjs
COPY teacher-assistant-mvp/docx-html-normalizer.cjs ../docx-html-normalizer.cjs
COPY teacher-assistant-mvp/docx-normalized-model.cjs ../docx-normalized-model.cjs
COPY teacher-assistant-mvp/docx-zip-preflight.cjs ../docx-zip-preflight.cjs
COPY teacher-assistant-mvp/docx-in-memory-parts.cjs ../docx-in-memory-parts.cjs

USER node
ENTRYPOINT ["node", "parse-stdin.cjs"]
