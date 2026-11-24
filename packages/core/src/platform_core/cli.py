"""Boshqaruv buyruqlari.

    python -m platform_core.cli seed-demo
    python -m platform_core.cli create-tenant --name "Kompaniya" --slug kompaniya \
        --template dealer_wholesale --owner-name "Ism Familiya" --owner-telegram-id 123456789
    python -m platform_core.cli templates
"""

from __future__ import annotations

import argparse
import asyncio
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
    return parser


async def _create_tenant(args: argparse.Namespace) -> str:
    if args.owner_telegram_id is not None:
        lookup = AccountLookup.telegram(args.owner_telegram_id)
    elif args.owner_email is not None:
        lookup = AccountLookup.email(args.owner_email)
    else:
        lookup = AccountLookup.phone(args.owner_phone)
    created = await tenants.provision_tenant(
        name=args.name,
        slug=args.slug,
        template_key=args.template,
        owner=lookup,
        owner_name=args.owner_name,
    )
    return f"Tenant yaratildi: {created.tenant_id}"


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
    except AppError as exc:
        print(f"Xato: {translate(exc.code)} {exc.details or ''}".rstrip(), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
