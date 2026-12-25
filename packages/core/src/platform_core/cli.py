"""Boshqaruv buyruqlari.

    python -m platform_core.cli seed-demo
    python -m platform_core.cli create-tenant --name "Kompaniya" --slug kompaniya \
        --template dealer_wholesale --owner-name "Ism Familiya" --owner-telegram-id 123456789
    python -m platform_core.cli templates
    python -m platform_core.cli platform-admin --email admin@kompaniya.uz
    python -m platform_core.cli platform-admin --email admin@kompaniya.uz --revoke
    python -m platform_core.cli bot-setup
    python -m platform_core.cli alert "Server: disk 90% to'ldi"
"""

from __future__ import annotations

import argparse
import asyncio
import secrets
import sys

from platform_core.errors import AppError
from platform_core.i18n import translate
from platform_core.seed import seed_demo
from platform_core.services import tenants
from platform_core.services.accounts import AccountLookup
from platform_core.templates import available_templates, load_template


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="platform_core.cli")
    commands = parser.add_subparsers(dest="command", required=True)

    commands.add_parser("seed-demo", help="ikkita demo tenant yaratadi")
    commands.add_parser("templates", help="soha shablonlari ro'yxati")

    create = commands.add_parser("create-tenant", help="yangi kompaniya ochadi")
    create.add_argument("--name", required=True)
    create.add_argument("--slug", required=True)
    create.add_argument("--template", required=True)
    create.add_argument("--owner-name", required=True)
    owner = create.add_mutually_exclusive_group(required=True)
    owner.add_argument("--owner-telegram-id", type=int)
    owner.add_argument("--owner-email")
    owner.add_argument("--owner-phone")

    sub = commands.add_parser("subscribe", help="tenantga tarif biriktiradi (so'rovni tasdiqlash)")
    sub.add_argument("--slug", required=True)
    sub.add_argument("--plan", required=True)
    sub.add_argument("--status", choices=("trial", "active"), default="active")

    reapply = commands.add_parser(
        "reapply-template",
        help="shablondagi yangi bo'lim va sozlamalarni mavjud tenantga qo'shadi (o'zgartirilganlarga tegmaydi)",
    )
    reapply.add_argument("--slug", required=True)

    admin = commands.add_parser(
        "platform-admin",
        help="shaxsni platforma admini (super admin) qiladi yoki bu huquqni oladi",
    )
    who = admin.add_mutually_exclusive_group(required=True)
    who.add_argument("--email")
    who.add_argument("--phone")
    who.add_argument("--telegram-id", type=int)
    admin.add_argument("--revoke", action="store_true", help="huquqni bekor qilish")
    admin.add_argument("--note", default=None, help="izoh (kim, nima uchun)")

    commands.add_parser(
        "bot-setup",
        help="xodimlar boti: webhook, Mini App menyu tugmasi va buyruqlarni qayta o'rnatadi",
    )

    alert = commands.add_parser(
        "alert",
        help="server ogohlantirishini xodimlar boti orqali platforma adminlarining Telegram'iga yuboradi",
    )
    alert.add_argument("text")
    return parser


async def _platform_admin(args: argparse.Namespace) -> str:
    """Faqat serverda, jadval egasi (`DATABASE_OWNER_URL`) nomidan: ilova roli bu jadvalga yoza olmaydi."""
    from sqlalchemy import delete, select

    from platform_core.config import get_settings
    from platform_core.db.session import create_engine, db_context
    from platform_core.models import Account
    from platform_core.models.platform import PlatformAdmin

    owner_url = get_settings().database_owner_url
    if not owner_url:
        return "DATABASE_OWNER_URL sozlanmagan — platforma admini faqat jadval egasi nomidan tayinlanadi"
    if args.email is not None:
        lookup = AccountLookup.email(args.email)
    elif args.phone is not None:
        lookup = AccountLookup.phone(args.phone)
    else:
        lookup = AccountLookup.telegram(args.telegram_id)
    column = {"email": Account.email, "phone": Account.phone, "tg": Account.telegram_id}[
        lookup.kind
    ]
    value = int(lookup.value) if lookup.kind == "tg" else lookup.value

    engine = create_engine(owner_url, pooled=False)
    try:
        async with db_context(login_lookup=lookup.key, engine=engine) as session:
            account = await session.scalar(select(Account).where(column == value))
            if account is None:
                return (
                    "Shaxs topilmadi — avval u biror kompaniyaga xodim sifatida qo'shilishi kerak"
                )
            existing = await session.get(PlatformAdmin, account.id)
            if args.revoke:
                await session.execute(
                    delete(PlatformAdmin).where(PlatformAdmin.account_id == account.id)
                )
                return f"{account.full_name}: platforma admini huquqi olindi"
            if existing is None:
                session.add(PlatformAdmin(account_id=account.id, note=args.note))
            hint = (
                ""
                if account.totp_enabled_at is not None
                else " (2FA yoqilmagan — yoqmaguncha platforma bo'limi ochilmaydi)"
            )
            return f"{account.full_name}: platforma admini{hint}"
    finally:
        await engine.dispose()


async def _bot_setup() -> tuple[str, int]:
    """Xodimlar botini qayta sozlash (token panelda yoki `.env`da; tokenning o'zi chiqmaydi).

    Telegram chaqiruvlari `platform_connectors` orqali (CLAUDE.md 12): u yadroga bog'liq, shuning
    uchun bu yerda faqat buyruq ichida import qilinadi — buyruq api konteynerida ishlaydi.
    """
    try:
        from platform_connectors import telegram
    except ImportError:
        return "platform_connectors o'rnatilmagan — buyruqni api konteynerida ishga tushiring", 1

    from platform_core.config import get_settings
    from platform_core.services import platform_settings

    token = await platform_settings.get("staff_bot_token")
    if not token:
        return (
            "Xodimlar boti tokeni kiritilmagan: panel → Platforma sozlamalari (yoki STAFF_BOT_TOKEN)",
            1,
        )
    tma_url = get_settings().tma_url.strip()
    setup = await telegram.configure_staff_bot(
        telegram.TelegramBot(token),
        webhook_url=platform_settings.staff_webhook_url(),
        secret_token=telegram.webhook_secret(token, "staff"),
        tma_url=tma_url or None,
    )
    lines = [
        f"webhook: {setup.webhook}",
        f"menyu tugmasi (Mini App): {setup.menu_button}",
        f"buyruqlar (/start, /app, /tasks): {setup.commands}",
        f"profil tavsifi (xodimlar uchun): {setup.profile}",
    ]
    if setup.webhook == "skipped":
        lines.append("PUBLIC_API_URL sozlanmagan — webhook o'rnatilmadi")
    if setup.menu_button == "skipped":
        lines.append("TMA_URL bo'sh yoki https:// emas — menyu tugmasi qo'yilmadi")
    failed = "failed" in (setup.webhook, setup.menu_button, setup.commands, setup.profile)
    return "\n".join(lines), 1 if failed or setup.webhook == "skipped" else 0


async def _admin_chats() -> list[int]:
    """Telegram'i tasdiqlangan platforma adminlari (jadval egasi nomidan: ilova roli faqat o'z
    qatorini ko'radi). Har shaxsning hisobi o'z sessiyasida o'qiladi (`account_self` policy)."""
    from sqlalchemy import select

    from platform_core.config import get_settings
    from platform_core.db.session import create_engine, db_context
    from platform_core.models import Account
    from platform_core.models.platform import PlatformAdmin

    owner_url = get_settings().database_owner_url
    if not owner_url:
        return []
    engine = create_engine(owner_url, pooled=False)
    chats: list[int] = []
    try:
        async with db_context(engine=engine) as session:
            admin_ids = list(await session.scalars(select(PlatformAdmin.account_id)))
        for account_id in admin_ids:
            async with db_context(account_id=account_id, engine=engine) as session:
                account = await session.get(Account, account_id)
                if (
                    account is not None
                    and account.telegram_id is not None
                    and account.telegram_verified_at is not None
                ):
                    chats.append(account.telegram_id)
    finally:
        await engine.dispose()
    return chats


async def _alert(text: str) -> tuple[str, int]:
    """Server ogohlantirishi (monitoring, zaxira, deploy) — `infra/server/notify.sh` chaqiradi, agar
    `.env.prod`da alohida `ALERT_TELEGRAM_*` berilmagan bo'lsa. Bot tokeni panelda saqlangan
    (`platform_settings`), shuning uchun serverga uni qo'lda yozish shart emas. Matn oddiy matn
    sifatida yuboriladi (HTML emas): log qatorlaridagi `<`, `&` belgilar xabarni buzmasin."""
    try:
        from platform_connectors import telegram
        from platform_connectors.http import ConnectorError
    except ImportError:
        return "platform_connectors o'rnatilmagan — buyruqni backend obrazida ishga tushiring", 1

    from platform_core.services import platform_settings

    text = text.strip()
    if not text:
        return "Bo'sh xabar", 2
    token = await platform_settings.get("staff_bot_token")
    if not token:
        return "Xodimlar boti tokeni kiritilmagan — ogohlantirish yuborilmadi", 1
    chats = await _admin_chats()
    if not chats:
        return "Telegram'i ulangan platforma admini yo'q — ogohlantirish yuborilmadi", 1
    bot = telegram.TelegramBot(token)
    sent = 0
    for chat in chats:
        try:
            await bot.send_message(chat, text[:3800], html=False)
            sent += 1
        except ConnectorError:
            continue
    return f"Ogohlantirish yuborildi: {sent}/{len(chats)}", 0 if sent else 1


async def _subscribe(args: argparse.Namespace) -> str:
    from sqlalchemy import select

    from platform_core.db.session import db_context
    from platform_core.models import Tenant
    from platform_core.services import billing

    async with db_context(login_lookup=f"slug:{args.slug}") as session:
        tenant_id = await session.scalar(select(Tenant.id).where(Tenant.slug == args.slug))
    if tenant_id is None:
        return f"Tenant topilmadi: {args.slug}"
    async with db_context(tenant_id=tenant_id) as session:
        sub = await billing.subscribe(session, tenant_id, args.plan, status=args.status)
        return f"{args.slug}: {sub.plan_code} ({sub.status}), {sub.period_end:%Y-%m-%d} gacha"


async def _reapply_template(args: argparse.Namespace) -> str:
    from sqlalchemy import select

    from platform_core.db.session import db_context
    from platform_core.models import Tenant

    async with db_context(login_lookup=f"slug:{args.slug}") as session:
        tenant_id = await session.scalar(select(Tenant.id).where(Tenant.slug == args.slug))
    if tenant_id is None:
        return f"Tenant topilmadi: {args.slug}"
    counts = await tenants.reapply_template(tenant_id)
    changed = ", ".join(f"{name}: {n}" for name, n in counts.items() if n) or "o'zgarish yo'q"
    return f"{args.slug}: shablon qo'llandi ({changed})"


async def _create_tenant(args: argparse.Namespace) -> str:
    if args.owner_telegram_id is not None:
        lookup = AccountLookup.telegram(args.owner_telegram_id)
    elif args.owner_email is not None:
        lookup = AccountLookup.email(args.owner_email)
    else:
        lookup = AccountLookup.phone(args.owner_phone)
    # Email/telefon bilan kiradigan egaga bir martalik vaqtinchalik parol (faqat yangi shaxsga
    # qo'yiladi). Telegram orqali kiradigan egaga parol kerak emas.
    password = None if lookup.kind == "tg" else secrets.token_urlsafe(12)
    created = await tenants.provision_tenant(
        name=args.name,
        slug=args.slug,
        template_key=args.template,
        owner=lookup,
        owner_name=args.owner_name,
        owner_password=password,
    )
    result = f"Tenant yaratildi: {created.tenant_id}"
    if password is not None and not created.owner_created:
        result += (
            "\nEgasi tizimda allaqachon bor: parol qo'yilmadi. U Telegram orqali (Mini App yoki "
            "xodimlar boti) kiradi; o'zi bilgan parol boshqa kompaniya bergan bo'lsa, bu "
            "kompaniyaga kiritmaydi."
        )
    elif password is not None:
        result += (
            f"\nEgasining vaqtinchalik paroli (faqat yangi shaxs uchun, bir marta ko'rsatiladi): "
            f"{password}\nKirgandan keyin Profil → Parol bo'limida almashtiring va 2FA'ni yoqing."
        )
    return result


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    args = _parser().parse_args(argv)
    try:
        if args.command == "seed-demo":
            for line in asyncio.run(seed_demo()):
                print(line)
        elif args.command == "templates":
            for key in available_templates():
                print(f"{key}: {load_template(key).name.uz}")
        elif args.command == "create-tenant":
            print(asyncio.run(_create_tenant(args)))
        elif args.command == "subscribe":
            print(asyncio.run(_subscribe(args)))
        elif args.command == "reapply-template":
            print(asyncio.run(_reapply_template(args)))
        elif args.command == "platform-admin":
            print(asyncio.run(_platform_admin(args)))
        elif args.command == "bot-setup":
            report, code = asyncio.run(_bot_setup())
            print(report)
            return code
        elif args.command == "alert":
            report, code = asyncio.run(_alert(args.text))
            print(report)
            return code
    except AppError as exc:
        print(f"Xato: {translate(exc.code)} {exc.details or ''}".rstrip(), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
