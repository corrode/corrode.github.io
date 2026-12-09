#!/usr/bin/env python3
"""Offline iterator validation regressions. Requires Python Playwright.

    zola build
    python3 scripts/test-playground-validation.py public --browser /path/to/chrome

Screenshots go into the ignored build directory. All network requests are intercepted.
"""

import argparse
import base64
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("build", type=Path)
parser.add_argument("--browser", default="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
args = parser.parse_args()
root = args.build.resolve()
assert (root / "iterator-cheat-sheet/index.html").is_file(), "Build the site first"

nested = {
    "source": {"kind": "nested", "input": "[[1, 2], [3]]"},
    "stages": [{"id": "flatten"}, {"id": "map", "params": {"op": "double"}}, {"id": "take", "params": {"n": 2}}],
    "consumer": {"id": "sum"},
}
words = {
    "source": {"kind": "words", "input": "rust, iterators"},
    "stages": [{"id": "map", "params": {"op": "length"}}],
    "consumer": {"id": "sum"},
}


def load(page, config):
    encoded = base64.urlsafe_b64encode(json.dumps(config).encode()).decode().rstrip("=")
    page.goto("about:blank")
    page.goto("https://iterators.test/iterator-cheat-sheet/#p=" + encoded)
    expect(page.locator("#stage-source")).to_be_visible()
    assert page.evaluate("IteratorAtlasState.error") is None
    code = page.locator("#rust-code").inner_text()
    assert "let result = input\n" in code
    assert "let iter =" not in code and "let mut iter =" not in code
    consumer = page.locator('#rust-code .code-line[data-linked-stage="consumer"]')
    expect(consumer).to_have_count(1)
    assert consumer.inner_text().strip().startswith("." + config["consumer"]["id"])
    assert consumer.inner_text().endswith(";")
    expect(consumer.locator(".code-method")).to_have_attribute("data-doc-method", config["consumer"]["id"])


def config(page):
    return page.evaluate("IteratorAtlasState.config")


def assert_notice_fits(page):
    panel = page.locator("#error-panel")
    expect(panel).to_be_visible()
    bounds = panel.bounding_box()
    viewport = page.viewport_size
    assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= viewport["width"]
    assert bounds["y"] >= 0 and bounds["y"] + bounds["height"] <= viewport["height"]
    assert panel.evaluate("e => e.scrollWidth <= e.clientWidth")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.browser, headless=True)
    for theme in ("light", "dark"):
        for width, height in ((1200, 900), (390, 700), (320, 568)):
            page = browser.new_page(viewport={"width": width, "height": height}, color_scheme=theme)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            def route(request):
                url = urlparse(request.request.url)
                path = root / url.path.lstrip("/")
                if path.is_dir():
                    path /= "index.html"
                if url.hostname == "iterators.test" and path.is_file():
                    request.fulfill(path=str(path))
                else:
                    request.abort()

            page.route("**/*", route)
            load(page, nested)
            original = config(page)
            original_code = page.locator("#rust-code").inner_text()
            saved = page.evaluate('localStorage.getItem("iterator-atlas-v1")')

            # A dependency cannot be removed, but the control explains why.
            expect(page.locator('[data-remove="0"]')).to_have_attribute("aria-disabled", "true")
            page.locator('[data-remove="0"]').dispatch_event("click")
            assert config(page) == original
            assert page.locator("#rust-code").inner_text() == original_code
            assert page.evaluate('localStorage.getItem("iterator-atlas-v1")') == saved
            expect(page.locator("#error-content")).to_contain_text("Change not applied")
            assert_notice_fits(page)
            page.locator("#stage-consumer").scroll_into_view_if_needed()
            assert_notice_fits(page)
            page.screenshot(path=str(root / f"validation-{theme}-{width}.png"))
            page.locator("#error-dismiss").click()
            expect(page.locator("#error-panel")).to_be_hidden()

            # Keyboard moves use the same guard and keep focus at the old index.
            page.locator("#drag-stage-0").focus()
            page.keyboard.press("ArrowDown")
            assert config(page) == original
            expect(page.locator("#drag-stage-0")).to_be_focused()
            assert_notice_fits(page)
            page.locator("#error-dismiss").click()

            # A legal move still works, and can be reversed.
            page.locator("#drag-stage-1").focus()
            page.keyboard.press("ArrowDown")
            assert [s["id"] for s in config(page)["stages"]] == ["flatten", "take", "map"]
            page.keyboard.press("ArrowUp")
            assert config(page) == original

            # A locally compatible adapter must not break downstream steps.
            page.locator("#insert-1").click()
            page.locator("#picker-search").fill("enumerate")
            expect(page.locator("#picker-add")).to_be_disabled()
            expect(page.locator("#picker-preview .preview-warning").first).to_contain_text("Cannot apply this change")
            page.locator('[data-pick="enumerate"]').click()
            assert config(page) == original
            page.locator("#picker-close").click()

            # Invalid text remains editable and playback is disabled until fixed.
            page.locator("#source-input").fill("[[not valid")
            expect(page.locator("#source-input")).to_have_attribute("aria-invalid", "true")
            expect(page.locator("#source-input")).to_have_value("[[not valid")
            expect(page.locator("#trace-play")).to_be_disabled()
            expect(page.locator("#trace-forward")).to_be_disabled()
            assert_notice_fits(page)
            page.locator("#source-input").fill(nested["source"]["input"])
            expect(page.locator("#error-panel")).to_be_hidden()
            expect(page.locator("#trace-play")).to_be_enabled()

            # Type-changing parameter selections cannot invalidate the consumer.
            load(page, words)
            before = config(page)
            page.locator("#select-stage-0").click()
            page.locator("#picker-close").click()
            page.locator("#stage-0-param-op").select_option("uppercase")
            assert config(page) == before
            expect(page.locator("#stage-0-param-op")).to_have_value("length")
            assert_notice_fits(page)
            assert not errors, errors
            page.close()

    # Pointer drops reject incompatible orders without moving the card.
    page = browser.new_page(viewport={"width": 1400, "height": 1200})
    page.route("**/*", route)
    load(page, nested)
    before = config(page)
    handle = page.locator("#drag-stage-0")
    handle.scroll_into_view_if_needed()
    start = handle.bounding_box()
    target = page.locator("#stage-1").bounding_box()
    page.mouse.move(start["x"] + 12, start["y"] + start["height"] / 2)
    page.mouse.down()
    page.mouse.move(target["x"] + 40, target["y"] + target["height"] - 12, steps=12)
    expect(page.locator(".stage-drag-preview")).to_have_class("stage stage-drag-preview drop-invalid")
    assert page.locator(".drop-before,.drop-after").count() == 0
    page.mouse.up()
    assert config(page) == before
    expect(page.locator(".stage-drag-preview")).to_have_count(0)
    assert_notice_fits(page)
    # An Err result is valid Rust behavior, not an invalid editor state.
    load(page, {"source": {"kind": "results", "input": '[Ok(1), Err("stop"), Ok(2)]'},
                "stages": [], "consumer": {"id": "collect", "params": {"target": "result"}}})
    expect(page.locator("#error-panel")).to_be_hidden()
    expect(page.locator("#trace-play")).to_be_enabled()
    expect(page.locator("#result-value")).to_contain_text("Err")
    browser.close()

print("Pipeline validation and responsive error notices passed in both themes at 320, 390, and 1200px.")
