"""Read-only browser regression checks for StockFlow UI quality.

Checks:
1. Reports search keeps keyboard focus while the filtered query reloads.
2. Inventory report exposes the "Include archived" toggle and requests archived data.
3. All reports render without horizontal overflow at a 320px viewport.
4. Product picker supports combobox/listbox roles and keyboard selection.

Requires running backend/frontend and Python with Playwright + Chromium.
Environment overrides: E2E_BASE_URL, E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path
from typing import TYPE_CHECKING

from playwright.sync_api import expect, sync_playwright

if TYPE_CHECKING:
    from playwright.sync_api import ConsoleMessage, Page

DEFAULT_BASE_URL = "http://localhost:5173"
DEFAULT_EMAIL = "admin@stockflow.demo"
DEFAULT_PASSWORD = "AdminPass123!"
ARTIFACT_DIR = Path(__file__).resolve().parent.parent / "test-results"


def sign_in(page: Page, base_url: str, email: str, password: str) -> None:
    page.goto(f"{base_url}/login", wait_until="networkidle")
    page.locator("#email").fill(email)
    page.locator("#password").fill(password)
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.wait_for_url(lambda url: "/login" not in url)
    expect(page.get_by_role("link", name="Dashboard")).to_be_visible()


def open_inventory_report(page: Page) -> None:
    page.get_by_role("link", name="Reports", exact=True).click()
    page.wait_for_url(re.compile(r"/reports$"))
    expect(page.get_by_text("Inventory Value by Category", exact=True)).to_be_visible()


def check_search_focus(page: Page) -> None:
    search = page.locator('input[aria-label="Search inventory report"]')
    expect(search).to_be_visible()
    search.click()
    with page.expect_response(
        lambda response: "/api/v1/reports/inventory?" in response.url
        and "q=Wireless" in response.url
        and response.ok
    ):
        search.press_sequentially("Wireless", delay=40)

    active_label = page.evaluate("document.activeElement?.getAttribute('aria-label')")
    assert active_label == "Search inventory report", (
        f"Reports search lost focus after query reload (active element: {active_label!r})"
    )
    expect(search).to_have_value("Wireless")
    expect(page.get_by_text("Wireless Mouse", exact=True).first).to_be_visible()

    search.fill("")
    page.wait_for_url(lambda url: "inventory_q" not in url)


def check_include_archived(page: Page) -> None:
    toggle = page.get_by_role("switch", name="Include archived")
    expect(toggle).to_be_visible()
    with page.expect_response(
        lambda response: "/api/v1/reports/inventory?" in response.url
        and "include_archived=true" in response.url
        and response.ok
    ):
        toggle.click()
    expect(toggle).to_be_checked()
    # Toggling back may be served from the fresh unfiltered cache, so no response is required.
    toggle.click()
    expect(toggle).not_to_be_checked()
    expect(page.get_by_text("Inventory Value by Category", exact=True)).to_be_visible()


def assert_no_horizontal_overflow(page: Page, report_name: str) -> None:
    try:
        # Chart containers respond to viewport changes asynchronously; allow a frame to settle.
        page.wait_for_function(
            "() => document.documentElement.scrollWidth <= window.innerWidth",
            timeout=5000,
        )
    except Exception:
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        raise AssertionError(
            f"Horizontal overflow on {report_name} at 320px: +{overflow}px"
        ) from None


def assert_date_inputs_fit(page: Page) -> None:
    for label in ("From date", "To date"):
        box = page.get_by_label(label).bounding_box()
        assert box is not None, f"{label} input is missing"
        assert box["x"] >= 0 and box["x"] + box["width"] <= 320, (
            f"{label} input overflows the 320px viewport: {box}"
        )


def check_mobile_overflow(page: Page) -> None:
    page.set_viewport_size({"width": 320, "height": 800})

    assert_no_horizontal_overflow(page, "Inventory report")

    page.get_by_role("tab", name="Stock Flow").click()
    expect(page.get_by_text("Stock Flow Over Time", exact=True)).to_be_visible()
    assert_no_horizontal_overflow(page, "Stock Flow report")
    assert_date_inputs_fit(page)

    page.get_by_role("tab", name="Movement History").click()
    expect(page.get_by_text("Matching the current filters", exact=True)).to_be_visible()
    assert_no_horizontal_overflow(page, "Movement History report")
    assert_date_inputs_fit(page)

    page.set_viewport_size({"width": 1440, "height": 900})


def check_product_picker_keyboard(page: Page) -> None:
    page.get_by_role("tab", name="Stock Flow").click()
    expect(page.get_by_text("Stock Flow Over Time", exact=True)).to_be_visible()
    picker = page.get_by_role("button", name="All products")
    expect(picker).to_be_visible()
    picker.click()
    search = page.get_by_role("combobox", name="Search products")
    with page.expect_response(
        lambda response: "/api/v1/products?" in response.url
        and "q=Wireless" in response.url
        and response.ok
    ):
        search.fill("Wireless")
    option = page.get_by_role("option", name=re.compile("Wireless Mouse"))
    expect(option).to_be_visible()
    expect(page.get_by_role("option")).to_have_count(1)
    search.press("ArrowDown")
    with page.expect_response(
        lambda response: "/api/v1/reports/stock-flow?" in response.url
        and "product_id=" in response.url
        and response.ok
    ):
        search.press("Enter")
    expect(page.get_by_role("button", name=re.compile("Wireless Mouse"))).to_be_visible()
    expect(page.locator('input[aria-label="Search products"]')).to_have_count(0)


def run(args: argparse.Namespace) -> None:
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
            open_inventory_report(page)
            check_search_focus(page)
            check_include_archived(page)
            check_mobile_overflow(page)
            check_product_picker_keyboard(page)

            if console_errors:
                raise AssertionError("Console errors:\n" + "\n".join(console_errors))
            if page_errors:
                raise AssertionError("Page errors:\n" + "\n".join(page_errors))

            print(
                "E2E UI checks passed: report search keeps focus, archived toggle works, "
                "no horizontal overflow at 320px across report tabs, product picker keyboard selection works"
            )
        except Exception:
            ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
            try:
                page.screenshot(path=str(ARTIFACT_DIR / "e2e-ui-checks-failure.png"), full_page=True)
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
    )
    parser.add_argument(
        "--email",
        default=os.environ.get("E2E_ADMIN_EMAIL", DEFAULT_EMAIL),
    )
    parser.add_argument(
        "--password",
        default=os.environ.get("E2E_ADMIN_PASSWORD", DEFAULT_PASSWORD),
    )
    parser.add_argument("--headed", action="store_true")
    parser.add_argument("--timeout", type=int, default=15_000)
    args = parser.parse_args()
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        run(args)
    except Exception as error:  # noqa: BLE001 - CLI entrypoint should report failure
        print(f"E2E UI checks failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
