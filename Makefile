# Windows'da make yo'q bo'lsa: ./make.ps1 <buyruq>
COMPOSE = docker compose --env-file .env -f infra/compose.yaml

.PHONY: dev infra down test lint fmt migrate seed-demo backup backup-test platform-admin \
	prod-up prod-deploy prod-rollback prod-site-refresh prod-down prod-logs prod-create-tenant prod-platform-admin prod-bot-setup prod-backup prod-backup-test prod-offsite prod-basebackup prod-monitor server-setup server-ssh-harden indexnow prod-reapply-template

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
CLI = $(PROD) --profile tools run --rm --no-deps cli python -m platform_core.cli

# Tavsiya etilgan yangilash: toza git daraxti, deploy oldidan zaxira, obrazlar SHA bilan belgilanadi,
# HTTPS tekshiruvi. Batafsil: infra/server/deploy.sh
prod-deploy:
	bash infra/server/deploy.sh deploy

# Oldingi versiya obrazlariga qaytish (baza o'zgarmaydi): make prod-rollback [SHA=abc1234]
prod-rollback:
	SHA="$(SHA)" bash infra/server/deploy.sh rollback

prod-up:        ## eski usul (moslik uchun): build + ishga tushirish, zaxira va tekshiruvsiz
	bash infra/server/ensure-env.sh
	$(PROD) up -d --build --wait
	bash infra/server/deploy.sh refresh

# Sayt sahifalari keshini yangilash (konteyner qo'lda qayta yaratilgan bo'lsa)
prod-site-refresh:
	bash infra/server/deploy.sh refresh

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

# Xodimlar boti: webhook, Mini App menyu tugmasi va buyruqlar (/start, /app, /tasks) qayta o'rnatiladi
prod-bot-setup:
	$(CLI) bot-setup

prod-backup:
	$(PROD) --profile tools run --rm --build backup backup.sh

prod-backup-test:
	$(PROD) --profile tools run --rm --build backup restore_test.sh

# Zaxiralarni boshqa joyga nusxalash (OFFSITE_* .env.prod'da; sozlanmagan bo'lsa faqat ogohlantiradi)
prod-offsite:
	bash infra/backup/offsite.sh $(or $(MODE),daily)

# PITR uchun base backup (offsite sozlangan bo'lsa; cron haftada bir)
prod-basebackup:
	bash infra/backup/basebackup.sh

# Monitoring tekshiruvlarini qo'lda ko'rish (sayt, panel, API, Mini App, konteynerlar, disk)
prod-monitor:
	bash infra/server/monitor.sh -v

# Serverni bir marta sozlash: vaqt zonasi, faervol, fail2ban, yangilanishlar, swap, zaxira jadvali
server-setup:
	bash infra/server/setup.sh

# IXTIYORIY: SSH'ga faqat kalit bilan kirish. /root/.ssh/authorized_keys'da kalit bo'lmasa rad etadi.
server-ssh-harden:
	bash infra/server/ssh-harden.sh

indexnow:       ## sayt sahifalarini Yandex/Bing'ga yuborish (IndexNow), deploy'dan keyin
	SITE=$(or $(SITE),https://aydalel.uz) bash infra/server/indexnow.sh
