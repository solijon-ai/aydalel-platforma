# api, worker va migrate uchun bitta obraz.
FROM python:3.12-slim

# uv PyPI'dan: ghcr.io obrazini Docker xostning IPv6 yo'li bilan tortadi, u serverda juda sekin (deploy
# qotib qolgan). RUN esa konteyner tarmog'ida — IPv4 bilan yuklaydi.
RUN pip install --no-cache-dir --disable-pip-version-check --root-user-action=ignore uv==0.13.7

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

# PDF hujjatlar uchun shrift (kirill + lotin): platform_core.pdf shu yo'ldan topadi.
RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Avval faqat bog'liqliklar: kod o'zgarsa bu qatlam keshdan olinadi.
COPY pyproject.toml uv.lock ./
COPY packages/core/pyproject.toml packages/core/pyproject.toml
COPY connectors/pyproject.toml connectors/pyproject.toml
COPY apps/api/pyproject.toml apps/api/pyproject.toml
COPY apps/workers/pyproject.toml apps/workers/pyproject.toml
RUN uv sync --frozen --no-dev --no-install-workspace

COPY alembic.ini ./
COPY packages ./packages
COPY connectors ./connectors
COPY apps/api ./apps/api
COPY apps/workers ./apps/workers
COPY templates ./templates
RUN uv sync --frozen --no-dev

# Celery beat holati: compose.prod.yaml'dagi beatdata hajmi shu yerga ulanadi va egasini shu papkadan oladi
RUN useradd --system --uid 10001 --no-create-home app \
    && mkdir -p /var/lib/celery-beat \
    && chown app: /var/lib/celery-beat
USER app
