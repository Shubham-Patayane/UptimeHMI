# Build the browser client, then run the projects server. SQLite is the default store.
FROM node:24-bookworm-slim AS ui
WORKDIR /src
COPY pyproject.toml LICENSE NOTICE ./
COPY contracts contracts
COPY frontend frontend
WORKDIR /src/frontend
RUN npx -y pnpm@9.15.9 install --frozen-lockfile && npx -y pnpm@9.15.9 build

FROM python:3.14-slim-bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir uv
COPY pyproject.toml uv.lock README.md LICENSE NOTICE ./
COPY backend backend
COPY contracts contracts
COPY deploy/docker/entry.py deploy/docker/entry.py
COPY --from=ui /src/frontend/apps/hmi/dist frontend/apps/hmi/dist
RUN uv sync --frozen --no-dev --extra timescale
ENV PATH="/app/.venv/bin:$PATH"
ENV UPTIME_HMI_PROJECTS_PORT=4188
EXPOSE 4188
VOLUME ["/app/data"]
CMD ["python", "deploy/docker/entry.py"]
