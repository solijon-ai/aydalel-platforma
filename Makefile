# Windows'da make yo'q bo'lsa: ./make.ps1 <buyruq>
COMPOSE = docker compose --env-file .env -f infra/compose.yaml

.PHONY: dev infra down test lint fmt migrate seed-demo backup backup-test platform-admin

dev:            ## barcha xizmatlar (baza, Redis, API, worker)
	$(COMPOSE) --profile app up -d --build --wait

infra:          ## faqat PostgreSQL va Redis
	$(COMPOSE) up -d --wait postgres redis

down:
	$(COMPOSE) --profile app --profile tools down

test: infra     ## backend testlari
	uv run pytest

lint:
	uv run ruff check .
	uv run ruff format --check .
	uv run mypy

fmt:
	uv run ruff check --fix .
	uv run ruff format .

migrate: infra
	uv run alembic upgrade head

seed-demo: migrate
	uv run python -m platform_core.cli seed-demo

# Platforma admini (super admin) faqat serverda tayinlanadi: make platform-admin EMAIL=ism@kompaniya.uz
platform-admin: migrate
	uv run python -m platform_core.cli platform-admin --email $(EMAIL)

backup:
	$(COMPOSE) --profile tools run --rm --build backup backup.sh

backup-test:
	$(COMPOSE) --profile tools run --rm --build backup restore_test.sh
