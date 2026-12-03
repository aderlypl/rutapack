# syntax=docker/dockerfile:1

# ---------- Etapa 1: dependencias completas (incluye las de desarrollo) ----------
FROM node:22-alpine AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------- Etapa 2: verificación y compilación ----------
# Si el typecheck o las pruebas fallan, la imagen no se construye.
FROM dependencias AS compilacion
COPY tsconfig.json vitest.config.ts ./
COPY src ./src
COPY public ./public
COPY tests ./tests
RUN npm run typecheck && npm test && npm run build

# ---------- Etapa 3: solo dependencias de producción ----------
FROM node:22-alpine AS dependencias-produccion
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- Etapa 4: imagen final mínima ----------
FROM node:22-alpine AS produccion
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app

COPY --from=dependencias-produccion --chown=node:node /app/node_modules ./node_modules
COPY --from=compilacion --chown=node:node /app/dist ./dist
COPY --chown=node:node public ./public
COPY --chown=node:node package.json ./

# No ejecutar como root.
USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "--enable-source-maps", "dist/server.js"]
