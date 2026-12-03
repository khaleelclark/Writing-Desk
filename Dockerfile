FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install --global pnpm@11.10.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build
CMD ["sh", "-c", "pnpm db:migrate && pnpm db:seed && exec pnpm start --hostname 0.0.0.0"]
