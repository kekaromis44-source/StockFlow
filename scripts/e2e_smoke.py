"""End-to-end smoke test for StockFlow using Playwright.

Flow: sign in as Admin -> create a product -> stock in -> stock out -> verify
product stock and history -> (cleanup) stock out remaining units and archive.

Requires a running backend (port 8000) and frontend dev server, and Python with
Playwright + Chromium installed (the system Python on this machine qualifies).
Example:

    python scripts/e2e_smoke.py --base-url http://127.0.0.1:5180

Environment overrides: E2E_BASE_URL, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
import time
from pathlib import Path
from typing import TYPE_CHECKING

from playwright.sync_api import expect, sync_playwright

if TYPE_CHECKING:
    from playwright.sync_api import ConsoleMessage, Locator, Page

DEFAULT_BASE_URL = "http://localhost:5173"
DEFAULT_EMAIL = "admin@stockflow.demo"
DEFAULT_PASSWORD = "AdminPass123!"
ARTIFACT_DIR = Path(__file__).resolve().parent.parent / "test-results"


def kpi_value(page: Page, title: str) -> Locator:
    return page.get_by_text(title, exact=True).locator("xpath=following-sibling::p[1]")


def on_hand_value(page: Page) -> Locator:
    return kpi_value(page, "On Hand")


def open_movement_sheet(page: Page) -> Locator:
    page.get_by_role("button", name="Adjust stock").first.click()
    sheet = page.get_by_role("dialog")
    expect(sheet.get_by_text("Record stock movement")).to_be_visible()
    return sheet


def search_inventory_report(page: Page, sku: str) -> None:
    page.get_by_role("link", name="Reports", exact=True).click()
    page.wait_for_url(re.compile(r"/reports$"))
    expect(page.get_by_text("Inventory Value by Category", exact=True)).to_be_visible()
    search = page.locator('input[aria-label="Search inventory report"]')
    with page.expect_response(
        lambda response: "/api/v1/reports/inventory?" in response.url
        and f"q={sku}" in response.url
        and response.ok
    ):
        search.fill(sku)
    expect(page.get_by_text(sku, exact=True).first).to_be_visible()


def return_to_product(page: Page, product_name: str) -> None:
    page.get_by_role("link", name=product_name, exact=True).first.click()
    page.wait_for_url(re.compile(r"/products/[0-9a-f-]{36}$"))
    expect(page.get_by_role("heading", name=product_name)).to_be_visible()


def sign_in(page: Page, base_url: str, email: str, password: str) -> None:
    page.goto(f"{base_url}/login", wait_until="networkidle")
    page.locator("#email").fill(email)
    page.locator("#password").fill(password)
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_url(lambda url: "/login" not in url)
    expect(page.get_by_role("link", name="Dashboard")).to_be_visible()


def create_product(page: Page, name: str, sku: str) -> None:
    page.get_by_role("link", name="Products", exact=True).click()
    page.wait_for_url(re.compile(r"/products$"))
    page.get_by_role("link", name="New product").first.click()
    page.wait_for_url(re.compile(r"/products/new$"))

    page.locator("#product-name").fill(name)
    page.locator("#product-sku").fill(sku)

    page.locator("#product-category").click()
    option = page.get_by_role("option").first
    expect(option).to_be_visible()
    option.click()

    page.locator("#product-cost").fill("10.00")
    page.locator("#product-selling").fill("15.00")
    page.locator("#product-initial").fill("0")
    page.locator("#product-min-stock").fill("2")

    page.get_by_role("button", name="Create product", exact=True).click()
    page.wait_for_url(re.compile(r"/products/[0-9a-f-]{36}$"))
    expect(page.get_by_role("heading", name=name)).to_be_visible()
    expect(on_hand_value(page)).to_have_text("0")


def record_movement(
    page: Page,
    *,
    movement_type: str,
    quantity: str,
    reason: str,
    expected_toast: str,
) -> None:
    sheet = open_movement_sheet(page)
    if movement_type != "in":
        sheet.get_by_role("button", name="Stock Out", exact=True).click()
    sheet.locator("#movement-quantity").fill(quantity)
    sheet.locator("#movement-reason").fill(reason)
    submit_label = "Receive stock" if movement_type == "in" else "Write off stock"
    sheet.get_by_role("button", name=submit_label, exact=True).click()
    expect(page.get_by_text(expected_toast, exact=True).first).to_be_visible()
    expect(sheet).to_be_hidden()


def archive_product(page: Page) -> None:
    page.get_by_role("button", name="Archive", exact=True).click()
    dialog = page.get_by_role("alertdialog")
    expect(dialog.get_by_text("Archive product?")).to_be_visible()
    dialog.get_by_role("button", name="Archive product", exact=True).click()
    expect(page.get_by_text("Product archived", exact=True).first).to_be_visible()
    expect(page.get_by_text("This product is archived", exact=True)).to_be_visible()


def run(args: argparse.Namespace) -> None:
    stamp = str(int(time.time() * 1000))
    product_name = f"E2E Smoke {stamp}"
    product_sku = f"E2E-{stamp}"
    console_errors: list[str] = []
    page_errors: list[str] = []

    def handle_console(message: ConsoleMessage) -> None:
        if message.type != "error":
            return
        location = (message.location or {}).get("url", "")
        if "Failed to load resource" in message.text and "auth/refresh" in location:
            return
        console_errors.append(f"{message.text} ({location})")

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=not args.headed)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.set_default_timeout(args.timeout)
        page.on("console", handle_console)
        page.on("pageerror", lambda error: page_errors.append(str(error)))

        try:
            sign_in(page, args.base_url, args.email, args.password)
            create_product(page, product_name, product_sku)

            # Before any movement: report shows the product with zero units.
            search_inventory_report(page, product_sku)
            expect(kpi_value(page, "Units on Hand")).to_have_text("0")
            return_to_product(page, product_name)

            record_movement(
                page,
                movement_type="in",
                quantity="10",
                reason="E2E purchase",
                expected_toast="Stock received",
            )
            expect(on_hand_value(page)).to_have_text("10")

            # Stock Out: invalid preview must block submit; valid input proceeds.
            sheet = open_movement_sheet(page)
            close_box = sheet.get_by_role("button", name="Close panel").bounding_box()
            assert close_box is not None, "Close panel button is missing"
            assert close_box["width"] >= 40 and close_box["height"] >= 40, (
                f"Close panel target is too small: {close_box}"
            )
            sheet.get_by_role("button", name="Stock Out", exact=True).click()
            quantity_input = sheet.locator("#movement-quantity")
            quantity_input.fill("11")
            expect(sheet.get_by_text("Only 10 units are available")).to_be_visible()
            submit = sheet.get_by_role("button", name="Write off stock", exact=True)
            expect(submit).to_be_disabled()
            expect(quantity_input).to_have_attribute("aria-invalid", "true")
            quantity_input.fill("4")
            expect(submit).to_be_enabled()
            sheet.locator("#movement-reason").fill("E2E sale")
            submit.click()
            expect(page.get_by_text("Stock written off", exact=True).first).to_be_visible()
            expect(sheet).to_be_hidden()
            expect(on_hand_value(page)).to_have_text("6")
            expect(page.get_by_text("E2E purchase", exact=True)).to_be_visible()
            expect(page.get_by_text("E2E sale", exact=True)).to_be_visible()

            # Report cache must be refreshed after inventory mutations.
            search_inventory_report(page, product_sku)
            expect(kpi_value(page, "Units on Hand")).to_have_text("6")
            return_to_product(page, product_name)

            if not args.no_cleanup:
                record_movement(
                    page,
                    movement_type="out",
                    quantity="6",
                    reason="E2E cleanup",
                    expected_toast="Stock written off",
                )
                expect(on_hand_value(page)).to_have_text("0")
                archive_product(page)

            page.screenshot(path=str(ARTIFACT_DIR / "e2e-smoke.png"), full_page=True)

            if console_errors:
                raise AssertionError("Console errors:\n" + "\n".join(console_errors))
            if page_errors:
                raise AssertionError("Page errors:\n" + "\n".join(page_errors))

            print(
                f"E2E smoke passed: {product_name} ({product_sku}) "
                f"report refreshed, stocked in 10, invalid stock-out blocked, "
                f"stocked out 4, verified quantity 6"
                + ("" if args.no_cleanup else ", then cleaned up and archived")
            )
        except Exception:
            ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
            try:
                page.screenshot(path=str(ARTIFACT_DIR / "e2e-smoke-failure.png"), full_page=True)
            except Exception:
                pass
            raise
        finally:
            context.close()
            browser.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base-url",
        default=os.environ.get("E2E_BASE_URL", DEFAULT_BASE_URL),
        help=f"Frontend base URL (default: {DEFAULT_BASE_URL})",
    )
    parser.add_argument(
        "--email",
        default=os.environ.get("E2E_ADMIN_EMAIL", DEFAULT_EMAIL),
    )
    parser.add_argument(
        "--password",
        default=os.environ.get("E2E_ADMIN_PASSWORD", DEFAULT_PASSWORD),
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Run Chromium with a visible window",
    )
    parser.add_argument(
        "--no-cleanup",
        action="store_true",
        help="Keep the E2E product active instead of archiving it after verification",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=15_000,
        help="Default timeout in milliseconds (default: 15000)",
    )
    args = parser.parse_args()
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        run(args)
    except Exception as error:  # noqa: BLE001 - CLI entrypoint should report failure
        print(f"E2E smoke failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
