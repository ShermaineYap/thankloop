"""End-to-end check of every ThankLoop flow in headless Chromium.
Usage: python3 tests/browser_check.py http://localhost:8765/ [shots_dir]
"""
import sys, os, re
from playwright.sync_api import sync_playwright, expect

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8765/"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
errors = []

def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, name + ".png"))

def run(viewport, label):
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport=viewport, device_scale_factor=2, permissions=["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(f"{label}: {e}"))
        page.on("console", lambda m: m.type == "error" and errors.append(f"{label} console: {m.text}"))
        page.on("dialog", lambda d: errors.append(f"{label}: unexpected browser dialog {d.message}") or d.dismiss())
        page.goto(URL)
        narrow = viewport["width"] < 860

        # 1. Empty state
        expect(page.locator("#queueEmpty")).to_be_visible()
        shot(page, f"{label}-01-empty")

        # 2. Sample data
        page.click("#demoBtn")
        expect(page.locator("#queueList .row")).to_have_count(5)
        names = page.locator("#queueList .row-name").all_inner_texts()
        assert names[0].startswith("Siti Aminah") and names[1].startswith("Tan Wei Ling"), names  # first-timers first
        assert "overdue" in page.locator("#queueList .row").nth(2).get_attribute("class"), "Nurul should be overdue"
        expect(page.locator("#summary")).to_contain_text("75%")
        if narrow:
            expect(page.locator("#composer")).to_be_hidden()
            shot(page, f"{label}-02-queue")
            page.locator("#queueList .row").first.click()
        expect(page.locator("#composer")).to_be_visible()
        expect(page.locator("#composerName")).to_have_text("Siti Aminah")
        msg = page.input_value("#message")
        assert "RM50" in msg and "10 hot meals" in msg and "first time" in msg, msg
        shot(page, f"{label}-03-composer")

        # 3. WhatsApp link: right number, message survives encoding
        href = page.get_attribute("#waBtn", "href")
        assert href.startswith("https://wa.me/60120000101?text="), href

        # 4. Edit message updates link
        page.fill("#message", msg + "\nP.S. See you Saturday!")
        assert "See%20you%20Saturday" in page.get_attribute("#waBtn", "href")

        # 5. Bahasa Melayu
        page.click(".lang button[data-lang=ms]")
        assert "Terima kasih" in page.input_value("#message") and "hidangan panas" in page.input_value("#message")
        shot(page, f"{label}-04-bm")
        page.click(".lang button[data-lang=en]")

        # 6. Copy
        page.click("#copyBtn")
        expect(page.locator("#toast")).to_contain_text("copied")
        assert "Siti" in page.evaluate("navigator.clipboard.readText()")

        # 7. Print card (window.print is stubbed so headless does not hang)
        page.evaluate("() => { window.__printed = 0; window.print = () => { window.__printed++; }; }")
        page.click("#printBtn")
        assert page.evaluate("window.__printed") == 1
        assert "Siti" in page.inner_text("#pcBody")

        # 8. Mark as thanked, then undo, then mark again
        page.click("#markBtn")
        expect(page.locator("#queueList .row")).to_have_count(4)
        expect(page.locator("#toast")).to_contain_text("Marked as thanked: Siti Aminah")
        expect(page.locator("#summary")).to_contain_text("80%")
        shot(page, f"{label}-05-marked")
        page.click("#toast .undo")
        expect(page.locator("#queueList .row")).to_have_count(5)
        page.click("#markBtn")
        expect(page.locator("#queueList .row")).to_have_count(4)
        if narrow:
            expect(page.locator("#composer")).to_be_hidden()

        # 9. Email link for Tan Wei Ling
        page.locator("#queueList .row", has_text="Tan Wei Ling").click()
        assert page.input_value("#message").startswith("Hi Wei Ling,")
        mail = page.get_attribute("#mailBtn", "href")
        assert mail.startswith("mailto:weiling@example.com?subject=Thank%20you%20from%20Kampung"), mail
        if narrow:
            page.click("#composerClose")

        # 10. Add supporter with validation
        page.click("#addBtn")
        page.fill("input[name=name]", "Lee Mei Fong")
        page.click("#saveSupporter")
        expect(page.locator("#supporterError")).to_contain_text("how much")
        page.fill("input[name=amount]", "120")
        page.fill("input[name=phone]", "019-000 0404")
        page.check("input[name=firstTime]")
        page.check("input[name=onWall]")
        shot(page, f"{label}-06-add")
        page.click("#saveSupporter")
        expect(page.locator("#supporterDialog")).to_be_hidden()
        expect(page.locator("#composerName")).to_have_text("Lee Mei Fong")
        assert "24 hot meals" in page.input_value("#message")
        if narrow:
            page.click("#composerClose")
        expect(page.locator("#queueList .row")).to_have_count(5)

        # 11. Volunteer label switch
        page.click("#addBtn")
        page.check("input[name=type][value=volunteer]")
        expect(page.locator("#amountLabel")).to_have_text("Hours given")
        page.click("#supporterForm button[value=cancel]")

        # 12. Settings change flows into messages
        page.click("#moreBtn"); page.click("#settingsBtn")
        page.fill("#settingsForm input[name=impactPerRM]", "10")
        page.click("#settingsForm button[value=save]")
        page.locator("#queueList .row", has_text="Lee Mei Fong").click()
        assert "12 hot meals" in page.input_value("#message")
        if narrow:
            page.click("#composerClose")

        # 13. Export CSV
        page.click("#moreBtn")
        with page.expect_download() as d:
            page.click("#exportBtn")
        csv = open(d.value.path(), encoding="utf-8-sig").read()
        assert csv.startswith("name,greetName,type,amount") and "Lee Mei Fong" in csv

        # 14. Persistence across reload
        page.reload()
        expect(page.locator("#queueList .row")).to_have_count(5)

        # 15. Gratitude wall
        page.click(".tab[data-view=wall]")
        expect(page.locator("#wallList li")).to_have_count(9)  # Mei Chen opted out
        assert "Mei Chen" not in page.inner_text("#wallList") and "Mei" not in page.locator("#wallList .wall-name").all_inner_texts()
        shot(page, f"{label}-07-wall")
        page.click(".tab[data-view=queue]")

        # 16. Delete all, then import CSV back
        page.click("#moreBtn"); page.click("#clearBtn")
        page.click("#clearDialog button[value=clear]")
        expect(page.locator("#queueEmpty")).to_be_visible()
        page.click("#moreBtn"); page.click("#importBtn")
        page.fill("#importText", csv.replace("﻿", ""))
        page.click("#importGo")
        expect(page.locator("#importDialog")).to_be_hidden()
        expect(page.locator("#queueList .row")).to_have_count(5)
        expect(page.locator("#toast")).to_contain_text("Imported 10")

        # 17. Import error message
        page.click("#moreBtn"); page.click("#importBtn")
        page.fill("#importText", "phone,amount\n1,2")
        page.click("#importGo")
        expect(page.locator("#importError")).to_contain_text("name")
        page.click("#importForm button[value=cancel]")

        # 18. ?demo deep link on a fresh browser
        ctx2 = b.new_context(viewport=viewport)
        p2 = ctx2.new_page()
        p2.goto(URL + "?demo")
        expect(p2.locator("#queueList .row")).to_have_count(5)

        # 19. No horizontal scroll
        overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 0, f"{label}: page scrolls sideways by {overflow}px"
        b.close()
        print(f"{label}: all flows passed")

run({"width": 1366, "height": 860}, "desktop")
run({"width": 390, "height": 844}, "phone")
if errors:
    print("ERRORS:\n" + "\n".join(errors)); sys.exit(1)
print("No console errors.")
