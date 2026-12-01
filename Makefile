# Windows'da make yo'q bo'lsa: ./make.ps1 <buyruq>
COMPOSE = docker compose --env-file .env -f infra/compose.yaml

.PHONY: dev infra down test lint fmt migrate seed-demo backup backup-test platform-admin \
	prod-up prod-down prod-logs prod-create-tenant prod-platform-admin prod-backup prod-backup-test server-setup indexnow prod-reapply-template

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

# --- Server (production): .env.prod va infra/compose.prod.yaml. Batafsil: docs/server-deploy.md ---
PROD = docker compose --env-file .env.prod -f infra/compose.prod.yaml
CLI = $(PROD) run --rm --no-deps api python -m platform_core.cli

prod-up:        ## build + ishga tushirish (migratsiya o'zi bajariladi)
	$(PROD) up -d --build --wait

prod-down:
	$(PROD) down

prod-logs:
	$(PROD) logs -f --tail=200 $(S)

# Kompaniyani ochish (bir marta): make prod-create-tenant OWNER_EMAIL=direktor@aydalel.uz OWNER_NAME="Ism Familiya"
prod-create-tenant:
	$(CLI) create-tenant --name "$(or $(NAME),Aydalel Group)" --slug "$(or $(SLUG),aydalel)" 		--template dealer_wholesale --owner-name "$(OWNER_NAME)" --owner-email "$(OWNER_EMAIL)"

# Shablondagi yangi sozlamalarni (masalan tender manbalari) mavjud kompaniyaga qo'llash
prod-reapply-template:
	$(CLI) reapply-template --slug "$(or $(SLUG),aydalel)"

prod-platform-admin:
	$(CLI) platform-admin --email $(EMAIL)

prod-backup:
	$(PROD) --profile tools run --rm --build backup backup.sh

prod-backup-test:
	$(PROD) --profile tools run --rm --build backup restore_test.sh

# Serverni bir marta sozlash: vaqt zonasi, faervol, fail2ban, yangilanishlar, swap, zaxira jadvali
server-setup:
	bash infra/server/setup.sh

indexnow:       ## sayt sahifalarini Yandex/Bing'ga yuborish (IndexNow), deploy'dan keyin
	SITE=$(or $(SITE),https://aydalel.uz) bash infra/server/indexnow.sh
