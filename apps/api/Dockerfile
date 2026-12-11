# Build context: the repo root (or the staged copy deploy/deploy.sh ships). Needs apps/api/dist built first.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# onnxruntime-web ships ~145 MB of browser builds; Node loads only these three files (the face counter, T11).
RUN npm ci -w apps/api --omit=dev && npm cache clean --force  && find node_modules/onnxruntime-web/dist -type f ! -name ort.node.min.mjs ! -name ort-wasm-simd-threaded.mjs ! -name ort-wasm-simd-threaded.wasm -delete
COPY apps/api/dist apps/api/dist
COPY apps/api/models apps/api/models
WORKDIR /app/apps/api
USER node
EXPOSE 8787
CMD ["node", "dist/index.js"]
