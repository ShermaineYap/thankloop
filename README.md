# ThankLoop

**Thank every donor and volunteer personally within 48 hours.**

ThankLoop is a free web app for small nonprofits run by volunteers: food banks, animal shelters, tuition centres, soup kitchens. It shows who is still waiting for a thank-you and how much of their 48 hours is left. It writes a personal message with their name, their gift and what the gift paid for, then sends it through WhatsApp or email, or prints it as a card.

Built for the [Thanksgiving Thank You Hackathon](https://thanksgiving-hackathon.devpost.com/) (theme: apps that help nonprofits).

**Live app:** https://shermaineyap.github.io/thankloop/  
**With sample data:** https://shermaineyap.github.io/thankloop/?demo

![ThankLoop waiting list and message composer](media/composer.png)

## Why

- About 14% of first-time donors give again, against about 44% of repeat donors (Fundraising Effectiveness Project, via [Bloomerang](https://bloomerang.com/donor-retention)).
- Once someone gives a second time, about 63% keep giving ([DonorPerfect](https://donorperfect.com/nonprofit-technology-blog/?p=27718)).
- Fundraisers widely cite a finding that first-time donors thanked personally within 48 hours are about 4x more likely to give again ([Bloomerang](https://bloomerang.co/?p=45871)). Treat this as a rule of thumb rather than settled research; Bloomerang also discusses a study that found no effect from late, outsourced thank-you calls.

Donor CRMs handle this, but they are paid and built for organisations with staff. A volunteer coordinator with a spreadsheet and WhatsApp needs something smaller.

## What it does

- **Waiting list.** Everyone not yet thanked, with a bar that drains over 48 hours (green, then amber, then red; striped once overdue). First-time supporters go to the top.
- **Personal message in one click.** Templates in English and Bahasa Melayu fill in the person's name, gift and impact, for example "RM50 covers 10 hot meals" (the rate is set once in settings). Edit the message before sending.
- **Send where supporters already are.** WhatsApp (Malaysian numbers like `012-345 6789` become `60123456789` automatically), email, copy, or print an A5 card.
- **Greet people properly.** An optional "Greet them as" field, because many Malaysian Chinese names put the family name first ("Hi Wei Ling", not "Hi Tan").
- **Mark as thanked** with Undo, and a dashboard showing the share thanked within 48 hours, the number overdue and the average time to thank.
- **Gratitude wall.** A page of first names and what each person gave, for supporters who said yes.
- **Spreadsheet in, spreadsheet out.** Import a CSV (or paste rows); download everything as CSV.
- **Private.** No account and no server. Data stays in the browser's local storage; nothing leaves the device until you press a send button. Fonts are self-hosted, so not even Google Fonts sees the page load.

![ThankLoop on a phone](media/phone.png)

## Run it locally

No build step. Any static file server works:

```bash
python3 -m http.server 8765
# open http://localhost:8765/?demo
```

## Tests

```bash
node --test tests/core.test.js                       # 13 unit tests for the core logic
pip install playwright && playwright install chromium
python3 tests/browser_check.py http://localhost:8765/   # every flow, desktop and phone
```

The browser check covers sample data, ordering, the WhatsApp and email links, the language switch, copy, print, mark as thanked and undo, adding a supporter with validation, settings, CSV export, reload persistence, the gratitude wall, delete-all, CSV import and its error message, the `?demo` link and sideways scrolling on a phone.

## Files

| File | What it is |
|---|---|
| `index.html` | Page structure and dialogs |
| `styles.css` | All styling, including the print card |
| `core.js` | Pure logic: countdowns, ordering, templates, links, stats, CSV. Unit tested |
| `app.js` | Wires the logic to the page and to local storage |
| `tests/` | Unit tests and the browser check |

## Limits

- Data lives in one browser on one device. Clearing browser data deletes it, so download a CSV now and then.
- ThankLoop prepares messages; you still press send in WhatsApp or your mail app. It never sends anything by itself.
- The impact line is a simple rate (RM per unit) that the nonprofit sets.
- It has not yet been tried by a real nonprofit.

## How it was made

Built by Shermaine Yap with help from Claude (Anthropic's AI assistant), which wrote much of the code under my direction; I reviewed and tested it. The hackathon rules discourage AI use, so I am saying so plainly here and on the submission.

## Licence

Code: MIT. Fonts: SIL Open Font License 1.1 (see `fonts/README.md`).
