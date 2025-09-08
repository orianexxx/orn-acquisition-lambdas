FROM oven/bun:1 as builder

WORKDIR /app

COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile

COPY tsconfig.json ./
COPY index.ts ./

RUN bun run build

FROM public.ecr.aws/lambda/nodejs:18

WORKDIR /var/task

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist/index.js ./
COPY .env ./

CMD ["index.handler"]
