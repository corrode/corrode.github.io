#!/usr/bin/env python3
"""Offline browser checks: zola build && python3 scripts/test-iterator-cheat-sheet.py public.

Requires Python Playwright and its Chromium browser. Screenshots go in the build
folder. All requests are served locally or blocked, including analytics.
"""

import argparse
import re
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("build", type=Path)
parser.add_argument("--browser", help="Optional Chromium executable path")
args = parser.parse_args()
root = args.build.resolve()
assert (root / "iterator-cheat-sheet/index.html").is_file(), "Build the site first"


def serve(route):
    url = urlparse(route.request.url)
    file = (root / url.path.lstrip("/")).resolve()
    if file.is_dir():
        file /= "index.html"
    if url.netloc != "iterators.test" or not file.is_relative_to(root) or not file.is_file():
        route.abort()
    else:
        route.fulfill(path=str(file))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.browser)
    errors = []
    for scheme in ["light", "dark"]:
        for width in [390, 768, 1280, 1563]:
            context = browser.new_context(
                viewport={"width": width, "height": 1100}, color_scheme=scheme
            )
            context.route("**/*", serve)
            page = context.new_page()
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto("https://iterators.test/iterator-cheat-sheet/")
            expect(page.locator("#result-value")).to_have_text("[4, 8, 12]")
            expect(page.locator("#method-index")).to_have_count(0)
            expect(page.locator("#method-help")).not_to_be_visible()
            expect(page.locator("#stage-source")).to_have_css(
                "background-color", "rgb(26, 28, 38)" if scheme == "dark" else "rgb(255, 255, 255)"
            )
            for selector in ["#stage-consumer", ".code-snippet", ".code-snippet .rust-code"]:
                expect(page.locator(selector)).to_have_css(
                    "background-color", "rgb(26, 28, 38)" if scheme == "dark" else "rgb(255, 255, 255)"
                )
            expect(page.locator("#expand-code-btn")).to_have_count(0)
            # Shared components retain their appearance inside the scoped tool.
            expect(page.locator("#trace-forward")).to_have_class("button")
            expect(page.locator("#trace-forward")).to_have_css("color", "rgb(255, 255, 255)")
            expect(page.locator("#trace-forward")).to_have_css("background-color", "rgb(17, 17, 17)")
            expect(page.locator("#sequence-title")).to_have_css("margin-top", "0px")
            expect(page.locator("#code-title")).to_have_css("margin-top", "0px")
            assert page.locator("#sequence-title").evaluate("el => getComputedStyle(el).fontFamily").startswith("Inter")
            expect(page.locator(".intro a")).to_have_css("text-decoration-line", "underline")
            snippet = page.locator(".code-snippet").bounding_box()
            copy_button = page.locator("#copy-code-btn").bounding_box()
            assert 0 < copy_button["y"] - snippet["y"] < 16
            assert 0 < snippet["x"] + snippet["width"] - copy_button["x"] - copy_button["width"] < 16
            header = page.locator(".iterator-atlas .site-header").bounding_box()
            heading = page.locator(".iterator-atlas h1").bounding_box()
            intro = page.locator(".iterator-atlas .intro").bounding_box()
            expect(page.locator(".header-actions, .header-docs, #share-btn")).to_have_count(0)
            expect(page.locator(".status-note")).to_have_count(0)
            assert header["width"] <= 1200
            assert intro["y"] >= heading["y"] + heading["height"]
            assert abs((intro["x"] + intro["width"] / 2) - (heading["x"] + heading["width"] / 2)) < 1
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.screenshot(path=str(root / f"iterators-{scheme}-{width}.png"), full_page=True)

            # Collected values share lineage highlighting in both directions.
            result_tokens = page.locator("#result-value .token")
            expect(result_tokens).to_have_count(3)
            token_styles = page.evaluate("""() => {
                const properties = ['width', 'height', 'fontSize', 'fontWeight', 'padding'];
                return ['#stage-2 .token', '#result-value .token'].map(selector => {
                    const style = getComputedStyle(document.querySelector(selector));
                    return properties.map(property => style[property]);
                });
            }""")
            assert token_styles[0] == token_styles[1], token_styles
            page.locator('#stage-source .token[data-origins="[1]"]').hover()
            expect(result_tokens.nth(0)).to_have_class(re.compile(r"highlighted"))
            expect(result_tokens.nth(1)).to_have_class(re.compile(r"dimmed"))
            result_tokens.nth(1).click()
            expect(page.locator('#stage-source .token[data-origins="[3]"]')).to_have_class(re.compile(r"pinned"))
            page.locator("#sequence-title").hover()
            expect(result_tokens.nth(1)).to_have_class(re.compile(r"pinned"))
            page.locator("#stage-consumer").screenshot(path=str(root / f"collect-highlight-{scheme}-{width}.png"))
            page.keyboard.press("Escape")
            page.keyboard.press("Escape")
            expect(page.locator("#pipeline .pinned")).to_have_count(0)

            # Clicking the consumer name replaces it directly from the menu.
            page.locator("#select-consumer").click()
            page.locator("#picker-search").fill("sum")
            page.locator("#picker-option-sum").click()
            expect(page.locator("#picker")).not_to_be_visible()
            expect(page.locator("#result-value")).to_have_text("24")
            page.locator("#undo-btn").click()
            expect(page.locator("#result-value")).to_have_text("[4, 8, 12]")

            # Replacements preserve position and downstream stages, and support undo.
            before = page.evaluate("IteratorAtlasState.config")
            page.locator("#select-stage-1").click()
            expect(page.locator("#picker")).to_have_attribute("aria-label", "Replace adapter")
            expect(page.locator("#picker-option-map")).to_have_attribute("aria-selected", "true")
            page.locator("#picker-search").fill("skip")
            page.locator("#picker-option-skip .picker-method").click()
            expect(page.locator("#picker")).not_to_be_visible()
            expect(page.locator("#stage-count")).to_have_text("3 adapters")
            after = page.evaluate("IteratorAtlasState.config")
            assert after["stages"][1]["id"] == "skip"
            assert after["stages"][0] == before["stages"][0]
            assert after["stages"][2] == before["stages"][2]
            assert after["consumer"] == before["consumer"]
            page.locator("#undo-btn").click()
            assert page.evaluate("IteratorAtlasState.config") == before

            # Dismissing a replacement keeps the existing method and its parameters.
            page.locator("#select-stage-1").click()
            page.mouse.move(0, 0)
            page.locator("#picker-search").press("Escape")
            page.keyboard.press("Escape")
            expect(page.locator("#picker")).not_to_be_visible()
            assert page.evaluate("IteratorAtlasState.config") == before

            # Hover help follows the method, including unselected picker entries.
            page.locator("#source-input").focus()
            page.mouse.move(0, 0)
            page.locator("#select-stage-0").hover()
            expect(page.locator("#method-help .doc-title")).to_have_text(".filter()")
            page.locator("#method-help").hover()
            expect(page.locator("#method-help")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.locator("#method-help")).not_to_be_visible()
            page.locator("#insert-3").click()
            page.locator("#picker-search").fill("filter_map")
            page.locator("#picker-option-filter_map").hover()
            expect(page.locator("#method-help .doc-title")).to_have_text(".filter_map()")
            expect(page.locator("#method-help")).to_contain_text("Some(value) yields value")
            page.screenshot(path=str(root / f"iterators-help-{scheme}-{width}.png"))
            page.keyboard.press("Escape")
            page.keyboard.press("Escape")
            page.locator("#rust-code").evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
            page.mouse.move(0, 0)
            page.locator("#rust-code [data-doc-method='map']").focus()
            expect(page.locator("#method-help .doc-title")).to_have_text(".map()")
            page.keyboard.press("Escape")

            # Resize by keyboard and pointer; mobile stacks without a divider.
            divider = page.locator("#panel-divider")
            if width > 940:
                before = page.locator("#sequence-panel").bounding_box()["width"]
                divider.focus()
                divider.press("ArrowRight")
                after = page.locator("#sequence-panel").bounding_box()["width"]
                assert after > before
                rect = divider.bounding_box()
                page.mouse.move(rect["x"] + rect["width"] / 2, rect["y"] + 50)
                page.mouse.down()
                page.mouse.move(rect["x"] - 60, rect["y"] + 50)
                page.mouse.up()
                assert page.locator("#sequence-panel").bounding_box()["width"] < after
                saved = divider.get_attribute("aria-valuenow")
                page.reload()
                expect(divider).to_have_attribute("aria-valuenow", saved)
                # Short pipelines still extend the divider to the fold.
                page.locator("#reset-btn").click()
                page.evaluate("window.scrollTo(0, 0)")
                dimensions = divider.evaluate("""el => ({
                    bottom: el.getBoundingClientRect().bottom + scrollY,
                    workspaceBottom: el.parentElement.getBoundingClientRect().bottom + scrollY,
                    viewport: innerHeight
                })""")
                assert dimensions["bottom"] >= dimensions["viewport"] - 1, dimensions
                assert abs(dimensions["bottom"] - dimensions["workspaceBottom"]) < 1, dimensions
                page.screenshot(path=str(root / f"iterators-divider-{scheme}.png"))
                page.locator("#undo-btn").click()

            else:
                expect(divider).not_to_be_visible()

            # Clicking an adapter name adds it at the chosen insertion point.
            page.locator("#insert-0").click()
            page.locator("#picker-search").fill("filter_map")
            page.locator("#picker-option-filter_map .picker-method").click()
            expect(page.locator("#picker")).not_to_be_visible()
            expect(page.locator("#stage-count")).to_have_text("4 adapters")
            expect(page.locator("#result-value")).to_have_text("[4, 8]")
            page.locator("#undo-btn").click()
            expect(page.locator("#result-value")).to_have_text("[4, 8, 12]")

            # Incompatible entries remain previews, even if a click is dispatched.
            page.locator("#insert-3").click()
            page.locator("#picker-search").fill("flatten")
            page.locator("#picker-option-flatten").evaluate("el => el.click()")
            expect(page.locator("#picker")).to_be_visible()
            expect(page.locator("#picker-add")).to_be_disabled()
            expect(page.locator("#stage-count")).to_have_text("3 adapters")
            page.keyboard.press("Escape")
            page.keyboard.press("Escape")

            # Search and keyboard selection add a stage, and undo restores it.
            page.locator("#insert-3").click()
            page.locator("#picker-search").fill("enumerate")
            page.locator("#picker-search").press("Enter")
            expect(page.locator("#result-value")).to_have_text("[(0, 4), (1, 8), (2, 12)]")
            page.locator("#undo-btn").click()

            # Only adapters move; pointer and keyboard reordering share undo/history.
            expect(page.locator("#stage-source [data-drag-stage], #stage-consumer [data-drag-stage]")).to_have_count(0)
            before = page.evaluate("IteratorAtlasState.config")
            page.locator("#stage-2").scroll_into_view_if_needed()
            handle = page.locator("#drag-stage-1").bounding_box()
            target = page.locator("#stage-2").bounding_box()
            page.mouse.move(handle["x"] + handle["width"] / 2, handle["y"] + handle["height"] / 2)
            page.mouse.down()
            page.mouse.move(target["x"] + target["width"] / 2, target["y"] + target["height"] - 4, steps=8)
            expect(page.locator("#stage-2")).to_have_class(re.compile(r"drop-after"))
            if width == 1280:
                page.screenshot(path=str(root / f"iterators-drag-{scheme}.png"))
            page.mouse.up()
            assert [stage["id"] for stage in page.evaluate("IteratorAtlasState.config.stages")] == ["filter", "take", "map"]
            expect(page.locator("#drag-stage-2")).to_be_focused()
            expect(page.locator(".stage-drag-preview, .dragging, .drop-before, .drop-after")).to_have_count(0)
            assert page.evaluate("IteratorAtlasState.config.consumer") == before["consumer"]
            page.locator("#undo-btn").click()
            assert page.evaluate("IteratorAtlasState.config") == before
            page.locator("#drag-stage-1").focus()
            page.keyboard.press("ArrowUp")
            assert [stage["id"] for stage in page.evaluate("IteratorAtlasState.config.stages")] == ["map", "filter", "take"]
            expect(page.locator("#drag-stage-0")).to_be_focused()
            page.keyboard.press("ArrowUp")  # First adapter cannot move into the input.
            page.locator("#undo-btn").click()
            assert page.evaluate("IteratorAtlasState.config") == before

            # Escape cancels a drag without changing the pipeline.
            page.locator("#drag-stage-1").scroll_into_view_if_needed()
            handle = page.locator("#drag-stage-1").bounding_box()
            page.mouse.move(handle["x"] + 12, handle["y"] + 12)
            page.mouse.down()
            page.mouse.move(handle["x"] + 12, handle["y"] + 70)
            expect(page.locator(".stage-drag-preview")).to_be_visible()
            page.keyboard.press("Escape")
            page.mouse.up()
            expect(page.locator(".stage-drag-preview, .dragging")).to_have_count(0)
            assert page.evaluate("IteratorAtlasState.config") == before

            # Manual stepping is reversible and bounded at both ends.
            forward = page.locator("#trace-forward")
            backward = page.locator("#trace-backward")
            expect(backward).to_be_disabled()
            expect(page.locator("#trace-play, #trace-restart, #trace-speed, #trace-close, #trace-step")).to_have_count(0)
            forward.click()
            expect(page.locator("#trace-controls")).to_be_visible()
            expect(page.locator(".status-note")).to_have_count(0)
            assert page.evaluate("IteratorAtlasState.traceIndex") == 1
            first_status = page.locator("#trace-status").text_content()
            forward.click()
            assert page.evaluate("IteratorAtlasState.traceIndex") == 2
            backward.click()
            assert page.evaluate("IteratorAtlasState.traceIndex") == 1
            expect(page.locator("#trace-status")).to_have_text(first_status)
            backward.click()
            expect(backward).to_be_disabled()
            assert page.evaluate("IteratorAtlasState.traceIndex") == 0
            expect(page.locator("#stage-0 .tokens .token")).to_have_count(0)
            page.locator("#trace-range").evaluate("el => { el.value = el.max; el.dispatchEvent(new Event('input', {bubbles: true})); }")
            expect(forward).to_be_disabled()
            expect(page.locator("#result-value")).to_have_text("[4, 8, 12]")
            backward.click()
            expect(forward).to_be_enabled()
            expect(page.locator("#result-value")).to_have_text("…")
            forward.click()
            expect(page.locator("#result-value .token")).to_have_count(3)
            page.locator(".sequence-panel").screenshot(path=str(root / f"iterators-stepping-{scheme}-{width}.png"))

            # Validation, recovery and local persistence.
            page.locator("#source-input").fill("invalid")
            expect(page.locator("#error-panel")).to_contain_text("whole numbers")
            expect(forward).to_be_disabled()
            expect(backward).to_be_disabled()
            page.locator("#source-input").fill("2, 4")
            expect(page.locator("#result-value")).to_have_text("[4, 8]")
            expect(page.locator("#trace-controls")).not_to_be_visible()
            expect(forward).to_be_enabled()
            expect(backward).to_be_disabled()
            page.reload()
            expect(page.locator("#result-value")).to_have_text("[4, 8]")

            # Site theme toggle must also update this page's scoped styles.
            page.evaluate("toggleColorScheme()")
            expect(page.locator("#stage-source")).to_have_css(
                "background-color", "rgb(255, 255, 255)" if scheme == "dark" else "rgb(26, 28, 38)"
            )
            page.evaluate("toggleColorScheme()")
            expect(page.locator("#stage-source")).to_have_css(
                "background-color", "rgb(26, 28, 38)" if scheme == "dark" else "rgb(255, 255, 255)"
            )
            context.close()

    # A shared URL takes precedence over locally saved input, including Unicode.
    context = browser.new_context()
    context.route("**/*", serve)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("https://iterators.test/iterator-cheat-sheet/")
    # Invalid reorders remain editable and undoable, without moving the consumer.
    page.locator("#select-stage-1").click()
    page.locator("#picker-search").fill("enumerate")
    page.mouse.move(0, 0)
    page.locator("#picker-option-enumerate").focus()
    page.locator("#picker-option-enumerate").press("Enter")
    before_invalid = page.evaluate("IteratorAtlasState.config")
    page.locator("#drag-stage-1").focus()
    page.keyboard.press("ArrowUp")
    assert page.evaluate("IteratorAtlasState.error.kind") == "type"
    expect(page.locator("#error-panel")).to_contain_text("numeric items")
    expect(page.locator("#stage-count")).to_have_text("3 adapters")
    assert page.evaluate("IteratorAtlasState.config.consumer") == before_invalid["consumer"]
    page.locator("#undo-btn").click()
    assert page.evaluate("IteratorAtlasState.config") == before_invalid
    assert page.evaluate("IteratorAtlasState.error") is None
    page.locator("#undo-btn").click()

    # Dropping outside the pipeline and pointer cancellation do not commit a move.
    before_cancel = page.evaluate("IteratorAtlasState.config")
    for cancel in [False, True]:
        page.locator("#drag-stage-1").scroll_into_view_if_needed()
        handle = page.locator("#drag-stage-1").bounding_box()
        page.mouse.move(handle["x"] + 12, handle["y"] + 12)
        page.mouse.down()
        page.mouse.move(handle["x"] + 12, handle["y"] + 50)
        expect(page.locator(".stage-drag-preview")).to_be_visible()
        if cancel:
            page.locator("#drag-stage-1").dispatch_event("pointercancel", {"pointerId": 1})
        else:
            page.mouse.move(1, handle["y"] + 50)
        page.mouse.up()
        expect(page.locator(".stage-drag-preview, .dragging, .drop-before, .drop-after")).to_have_count(0)
        assert page.evaluate("IteratorAtlasState.config") == before_cancel

    # Set deduplication retains every source origin; equal Vec items stay distinct.
    provenance = page.evaluate("""() => {
        const evaluate = (input, target, kind = 'numbers') => RustLab.evaluate({
            source: {kind, input}, stages: [], consumer: {id: 'collect', params: {target}}
        }).result;
        return {
            set: evaluate('3, 1, 3', 'btreeset'),
            vector: evaluate('3, 1, 3', 'vec'),
            string: evaluate('rust, café', 'string', 'words'),
            empty: evaluate('', 'vec')
        };
    }""")
    assert provenance["set"]["value"] == [1, 3]
    assert [t["origins"] for t in provenance["set"]["tokens"]] == [[1], [0, 2]]
    assert [t["origins"] for t in provenance["vector"]["tokens"]] == [[0], [1], [2]]
    assert provenance["string"]["value"] == "rustcafé"
    assert [t["origins"] for t in provenance["string"]["tokens"]] == [[0], [1]]
    assert provenance["empty"]["tokens"] == []
    # Final outputs expose meaningful lineage, including short-circuit consumers.
    results = page.evaluate("""() => Object.fromEntries(RustLab.consumers.map(({id}) => [id,
        RustLab.evaluate({source: {kind: 'numbers', input: '3, 2, 1, 2'}, stages: [],
            consumer: { ...RustLab.makeConsumer(id), params: { ...RustLab.makeConsumer(id).params, predicate: 'even' } }}).result
    ]))""")
    for name in ["sum", "product", "count", "fold", "reduce"]:
        assert results[name]["resultToken"]["origins"] == [0, 1, 2, 3], name
    for name, origins in {"next": [0], "last": [3], "min": [2], "max": [0],
                          "find": [1], "position": [1], "any": [0, 1], "all": [0]}.items():
        assert results[name]["resultToken"]["origins"] == origins, name
    assert [[t["origins"] for t in group] for group in results["partition"]["groups"]] == [[[1], [3]], [[0], [2]]]
    assert results["for_each"]["resultToken"] is None

    for name in ["sum", "product", "count", "fold", "reduce", "min", "max", "next", "last", "find", "position", "any", "all", "partition", "for_each"]:
        page.locator("#select-consumer").click()
        page.locator("#picker-search").fill(name)
        page.mouse.move(0, 0)
        page.locator(f"#picker-option-{name}").focus()
        page.locator(f"#picker-option-{name}").press("Enter")
        expect(page.locator("#picker")).not_to_be_visible()
        output = page.locator("#result-value .token").first
        expect(output).to_be_visible()
        if name != "for_each":
            output.hover()
            assert page.locator("#stage-source .token.highlighted").count() > 0, name
            output.click()
            expect(output).to_have_class(re.compile(r"pinned"))
            if name == "sum":
                page.locator(".workspace").screenshot(path=str(root / "iterators-output-highlighting.png"))
            page.keyboard.press("Escape")
            page.keyboard.press("Escape")
        page.locator("#undo-btn").click()

    # Option-aware examples retain None unless the operation explicitly removes it.
    option_examples = page.evaluate("""() => {
        const evaluate = (stages, consumer = RustLab.makeConsumer('collect', 'Option<i32>'), input = '[Some(1), None, Some(2)]') =>
            RustLab.evaluate({source: {kind: 'options', input}, stages, consumer});
        return {
            double: evaluate([{id: 'map', params: {op: 'double'}}]),
            default: evaluate([{id: 'map', params: {op: 'unwrap_or_default'}}]),
            some: evaluate([{id: 'map', params: {op: 'is_some'}}]),
            none: evaluate([{id: 'map', params: {op: 'is_none'}}]),
            filter: evaluate([RustLab.makeStage('filter', 'Option<i32>')]),
            filter_map: evaluate([RustLab.makeStage('filter_map', 'Option<i32>')]),
            flat_map: evaluate([RustLab.makeStage('flat_map', 'Option<i32>')]),
            take_while: evaluate([RustLab.makeStage('take_while', 'Option<i32>')]),
            skip_while: evaluate([RustLab.makeStage('skip_while', 'Option<i32>')]),
            partition: evaluate([], RustLab.makeConsumer('partition', 'Option<i32>')),
            find: evaluate([], RustLab.makeConsumer('find', 'Option<i32>')),
            sum: evaluate([{id: 'map', params: {op: 'unwrap_or_default'}}], RustLab.makeConsumer('sum')),
            overflow: evaluate([{id: 'map', params: {op: 'double'}}], undefined, '[Some(2147483647)]')
        };
    }""")
    for name, display in {
        "double": "[Some(2), None, Some(4)]", "default": "[1, 0, 2]",
        "some": "[true, false, true]", "none": "[false, true, false]",
        "filter": "[Some(1), Some(2)]", "filter_map": "[1, 2]", "flat_map": "[1, 2]",
        "take_while": "[Some(1)]", "skip_while": "[None, Some(2)]",
        "partition": "([Some(1), Some(2)], [None])", "find": "Some(Some(1))", "sum": "3"
    }.items():
        example = option_examples[name]
        assert example["error"] is None, (name, example["error"])
        assert example["result"]["display"] == display, (name, example["result"])
    assert option_examples["overflow"]["error"]["kind"] == "overflow"
    assert [t["origins"] for t in option_examples["double"]["result"]["tokens"]] == [[0], [1], [2]]
    import json
    (root / "iterator-option-examples.json").write_text(json.dumps(option_examples))

    # Options use Rust notation in the editor, validation, and generated code.
    parsed = page.evaluate("""() => ['[Some(1), None, Some(-2),]', 'Some(1_000), None', '[]', ''].map(
        input => RustLab.parseInput(input, 'options'))""")
    assert parsed == [[1, None, -2], [1000, None], [], []]
    for invalid in ["[1, null]", "[Some(1), null]", "[Some(1.5)]", "[Some(2147483648)]", "[Some(1),, None]", "[None", "[,]", "Some()"]:
        assert page.evaluate("""input => {
            try { RustLab.parseInput(input, 'options'); return false; }
            catch { return true; }
        }""", invalid), invalid
    page.locator("#source-kind").select_option("options")
    expect(page.locator("#source-input")).to_have_value("[Some(1), None, Some(2), None, Some(3)]")
    expect(page.locator(".source-note")).not_to_contain_text("null")
    expect(page.locator("#rust-code")).to_contain_text("vec![Some(1), None, Some(2), None, Some(3)]")
    page.locator("#insert-0").click()
    page.locator("#picker-search").fill("map")
    page.mouse.move(0, 0)
    page.locator("#picker-option-map").focus()
    page.locator("#picker-option-map").press("Enter")
    expect(page.locator("#result-value")).to_have_text("[Some(2), None, Some(4), None, Some(6)]")
    page.locator("#stage-0-param-op").select_option("unwrap_or_default")
    expect(page.locator("#result-value")).to_have_text("[1, 0, 2, 0, 3]")
    page.locator("#rust-code").evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
    page.mouse.move(0, 0)
    page.screenshot(path=str(root / "iterators-option-map.png"))
    page.locator("#reset-btn").click()
    page.locator("#source-input").fill("[Some(-2), None, Some(4)]")
    expect(page.locator("#result-value")).to_have_text("[Some(-2), None, Some(4)]")
    page.reload()
    expect(page.locator("#source-input")).to_have_value("[Some(-2), None, Some(4)]")
    page.locator("#source-input").fill("[1, null]")
    expect(page.locator("#error-panel")).to_contain_text("Use Some(number) or None")

    # Old local state and shared links are migrated without changing the pipeline.
    page.evaluate("""() => {
        const config = IteratorAtlasState.config;
        config.source.input = '[1, null, 2]';
        localStorage.setItem('iterator-atlas-v1', JSON.stringify(config));
    }""")
    page.reload()
    expect(page.locator("#source-input")).to_have_value("[Some(1), None, Some(2)]")
    expect(page.locator("#result-value")).to_have_text("[Some(1), None, Some(2)]")
    page.evaluate("""() => {
        const config = IteratorAtlasState.config;
        config.source.input = '[null, 3]';
        location.hash = 'p=' + btoa(JSON.stringify(config));
    }""")
    expect(page.locator("#source-input")).to_have_value("[None, Some(3)]")
    page.reload()
    expect(page.locator("#source-input")).to_have_value("[None, Some(3)]")
    expect(page.locator("#result-value")).to_have_text("[None, Some(3)]")

    page.locator("#source-kind").select_option("words")
    page.locator("#source-input").fill("rust, café")
    expect(page.locator("#result-value")).to_have_text('["rust", "café"]')
    url = page.evaluate("""() => location.href.split('#')[0] + '#p=' + btoa(
        Array.from(new TextEncoder().encode(JSON.stringify(IteratorAtlasState.config)),
            byte => String.fromCharCode(byte)).join(''))""")
    assert "#p=" in url
    page.goto(url)
    expect(page.locator("#result-value")).to_have_text('["rust", "café"]')
    page.evaluate("navigator.clipboard.writeText = async text => { window.copiedCode = text; }")
    page.locator("#copy-code-btn").click()
    expect(page.locator("#toast")).to_have_text("Rust code copied.")
    assert page.evaluate("window.copiedCode") == page.locator("#rust-code").text_content()
    expect(page.locator("#modal")).not_to_be_visible()
    context.close()
    # Reduced motion disables both the lift and scripted settling animations.
    context = browser.new_context(viewport={"width": 1280, "height": 1100}, reduced_motion="reduce")
    context.route("**/*", serve)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("https://iterators.test/iterator-cheat-sheet/")
    page.locator("#stage-2").scroll_into_view_if_needed()
    handle = page.locator("#drag-stage-1").bounding_box()
    target = page.locator("#stage-2").bounding_box()
    page.mouse.move(handle["x"] + 12, handle["y"] + 12)
    page.mouse.down()
    page.mouse.move(target["x"] + target["width"] / 2, target["y"] + target["height"] - 4, steps=8)
    preview = page.locator(".stage-drag-preview")
    expect(preview).to_be_visible()
    expect(preview).to_have_attribute("inert", "")
    expect(preview.locator("[id]")).to_have_count(0)
    expect(preview).to_have_css("animation-name", "none")
    expect(page.locator("#stage-2")).to_have_css("transition-duration", "0s")
    page.mouse.up()
    assert [stage["id"] for stage in page.evaluate("IteratorAtlasState.config.stages")] == ["filter", "take", "map"]
    assert page.locator("#pipeline").evaluate("el => el.getAnimations({subtree: true}).length") == 0
    context.close()
    browser.close()
    assert not errors, errors
    print("Passed: desktop/tablet/mobile, both themes, hover/focus docs, resizable panels, picker, undo, trace, input validation, persistence, shared-link restoration, and inline code copying.")
