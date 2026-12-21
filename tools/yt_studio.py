#!/usr/bin/env python3
"""
ReviewsGuitar YouTube Studio Automation CLI (Playwright over Brave/Chrome CDP)

Automates channel setup, video upload + scheduling, metadata/thumbnail/playlist/end-screen
syncing, pinned comments, and live audits on @reviewsguitars (bilingual EN + EL Studio UI).

Usage:
  python tools/yt_studio.py audit
  python tools/yt_studio.py setup-channel
  python tools/yt_studio.py upload v06 --schedule "Dec 10, 2026" --time "12:00 AM"
  python tools/yt_studio.py upload v06 --public
  python tools/yt_studio.py sync v01 --playlist --endscreen --pin
  python tools/yt_studio.py sync v05 --all
  python tools/yt_studio.py pin v05
"""

import argparse
import json
import re
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

# Ensure UTF-8 stdout on Windows consoles
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = Path(__file__).resolve().parent.parent
KITS_DIR = ROOT / "youtube" / "kits"
VIDEOS_DIR = ROOT / "youtube" / "videos"
STATE_PATH = ROOT / "youtube" / "channel-state.json"
CONFIG_PATH = ROOT / "youtube" / "config.json"

CDP_ENDPOINTS = ("http://127.0.0.1:9222", "http://[::1]:9222")

CHANNEL_DESC = (
    "Honest, spec-driven guitar buying guides — without the hype.\n\n"
    "We compare manufacturer spec sheets, live US street prices, and real owner feedback "
    "so you know which guitars to skip and which ones are actually worth your money. "
    "Every video has a companion page with full comparison tables, checklists, and today's prices.\n\n"
    "Website & Buying Guides: https://reviewsguitar.com\n"
    "Free 60-Second Guitar Matchmaker Quiz: https://reviewsguitar.com/quiz\n"
    "All Video Companion Guides: https://reviewsguitar.com/videos\n\n"
    "Disclosure: As an Amazon Associate, ReviewsGuitar.com earns from qualifying purchases "
    "at no extra cost to you."
)

CHANNEL_LINKS = [
    ("Guitar Reviews & Guides", "https://reviewsguitar.com"),
    ("60-Second Guitar Quiz", "https://reviewsguitar.com/quiz"),
    ("Video Companion Guides", "https://reviewsguitar.com/videos"),
    ("Head-to-Head Comparisons", "https://reviewsguitar.com/vs"),
    ("Best Guitar Guides", "https://reviewsguitar.com/best"),
]

CHANNEL_EMAIL = "contact@reviewsguitar.com"

PLAYLISTS = [
    {
        "key": "worst-best",
        "title": "Guitars To NEVER Buy (And What's Worth Your Money)",
        "desc": (
            "12–20 minute guitar buyer warnings comparing manufacturer spec sheets, live US street prices, "
            "and real owner reviews — naming the models to skip and what to buy instead.\n"
            "Full comparison tables & checklists: "
            "https://reviewsguitar.com/videos?utm_source=youtube&utm_medium=playlist&utm_campaign=worst_best_playlist\n"
            "Free 60-Second Guitar Matchmaker Quiz: "
            "https://reviewsguitar.com/quiz?utm_source=youtube&utm_medium=playlist&utm_campaign=worst_best_playlist\n"
            "(As an Amazon Associate I earn from qualifying purchases.)"
        ),
    },
    {
        "key": "comparison",
        "title": "Honest Guitar Comparisons (2026 Buying Guides)",
        "desc": (
            "Side-by-side acoustic and electric guitar comparisons breaking down what is actually identical "
            "and what the price gap really buys you.\n"
            "Full written comparisons: "
            "https://reviewsguitar.com/vs?utm_source=youtube&utm_medium=playlist&utm_campaign=comparison_playlist\n"
            "All video companion guides: "
            "https://reviewsguitar.com/videos?utm_source=youtube&utm_medium=playlist&utm_campaign=comparison_playlist\n"
            "(As an Amazon Associate I earn from qualifying purchases.)"
        ),
    },
    {
        "key": "documentary",
        "title": "Who Really Makes Your Guitar? (Factory Documentaries)",
        "desc": (
            "Factory history, OEM paper trails, and serial-number decoders showing who actually builds "
            "today's major guitar brands.\n"
            "Serial decoders & sources: "
            "https://reviewsguitar.com/videos?utm_source=youtube&utm_medium=playlist&utm_campaign=documentary_playlist\n"
            "(As an Amazon Associate I earn from qualifying purchases.)"
        ),
    },
]

GR_MONTHS = {
    "jan": "Ιαν", "feb": "Φεβ", "mar": "Μαρ", "apr": "Απρ",
    "may": "Μαΐ", "jun": "Ιουν", "jul": "Ιουλ", "aug": "Αυγ",
    "sep": "Σεπ", "oct": "Οκτ", "nov": "Νοε", "dec": "Δεκ",
}


def load_config() -> dict:
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def load_state() -> dict:
    if STATE_PATH.exists():
        return json.loads(STATE_PATH.read_text(encoding="utf-8"))
    return {"channelId": load_config()["channelId"], "playlists": {}, "videos": {}}


def save_state(state: dict):
    STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
    STATE_PATH.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def find_kit(vid_id: str) -> tuple[Path, dict]:
    matches = sorted(KITS_DIR.glob(f"{vid_id}-*.json"))
    if not matches:
        raise FileNotFoundError(f"No kit JSON found for {vid_id} in {KITS_DIR}. Run: node tools/build_videos.js")
    p = matches[0]
    return p, json.loads(p.read_text(encoding="utf-8"))


def find_video_json(vid_id: str) -> tuple[Path, dict]:
    matches = sorted(VIDEOS_DIR.glob(f"{vid_id}-*.json"))
    if not matches:
        raise FileNotFoundError(f"No video JSON found for {vid_id} in {VIDEOS_DIR}")
    p = matches[0]
    return p, json.loads(p.read_text(encoding="utf-8"))


def extract_video_id(url_str: str) -> str:
    m = re.search(r"(?:youtu\.be/|/shorts/|/video/|v=)([A-Za-z0-9_-]{11})", url_str or "")
    return m.group(1) if m else ""


def connect_cdp(p):
    last_err = None
    for ep in CDP_ENDPOINTS:
        try:
            browser = p.chromium.connect_over_cdp(ep, timeout=45000)
            return browser, ep
        except Exception as e:
            last_err = e
    raise RuntimeError(
        f"Could not connect to Chrome/Brave CDP on {CDP_ENDPOINTS}. "
        f"Start Brave/Chrome with --remote-debugging-port=9222 and sign into @reviewsguitars. Last error: {last_err}"
    )


def _safe_accept(d):
    try:
        d.accept()
    except Exception:
        pass


def nav(page, url: str):
    for attempt in range(3):
        try:
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
            return
        except Exception as e:
            if attempt == 2:
                raise
            print(f"  WARN: goto retry ({attempt+1}/3) for {url}: {str(e)[:80]}")
            page.wait_for_timeout(1500)


def verify_channel(page, ch_id: str):
    nav(page, f"https://studio.youtube.com/channel/{ch_id}")
    page.wait_for_timeout(2500)
    url = page.url
    if "accounts.google.com" in url or "ServiceLogin" in url:
        raise RuntimeError(f"LOGIN_REQUIRED: Studio redirected to Google sign-in ({url})")
    if ch_id not in url:
        raise RuntimeError(
            f"WRONG_CHANNEL: Expected channel {ch_id} (@reviewsguitars), got URL {url}. "
            "Switch to the @reviewsguitars channel in YouTube Studio first."
        )


def is_greek_ui(page) -> bool:
    return page.evaluate("() => (document.documentElement.lang || '').startsWith('el') || document.body.innerText.includes('Πίνακας ελέγχου')")


def format_date_for_ui(date_str: str, greek: bool) -> str:
    """Convert 'Dec 10, 2026' -> '10 Δεκ 2026' when Studio UI is Greek, or pass through if already localized."""
    if not greek:
        return date_str
    m = re.match(r"^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$", date_str.strip())
    if m and m.group(1).lower() in GR_MONTHS:
        return f"{int(m.group(2))} {GR_MONTHS[m.group(1).lower()]} {m.group(3)}"
    return date_str


def format_time_for_ui(time_str: str, greek: bool) -> str:
    """Convert '5:00 PM' -> '5:00 μ.μ.' when Studio UI is Greek, or pass through if already localized."""
    if not greek:
        return time_str
    s = time_str.strip()
    if re.search(r"\bAM\b", s, re.I):
        return re.sub(r"\s*AM\b", " π.μ.", s, flags=re.I)
    if re.search(r"\bPM\b", s, re.I):
        return re.sub(r"\s*PM\b", " μ.μ.", s, flags=re.I)
    return s


def click_save_edit_page(page):
    save_btn = page.locator("#save").first
    if save_btn.count() > 0 and save_btn.get_attribute("aria-disabled") != "true":
        save_btn.click()
        for _ in range(20):
            page.wait_for_timeout(500)
            if save_btn.get_attribute("aria-disabled") == "true":
                break
        page.wait_for_timeout(1200)
        return True
    return False


# ---------------------------------------------------------------------------
# Channel Setup (Profile, Links, Email, Playlists, Home Tab)
# ---------------------------------------------------------------------------

def ensure_profile(page, ch_id: str) -> dict:
    print("\n=== 1. CHANNEL PROFILE & LINKS ===")
    nav(page, f"https://studio.youtube.com/channel/{ch_id}/editing/profile")
    page.wait_for_timeout(3500)

    changed = False

    # Description textbox (on editing/profile there is a single contenteditable #textbox)
    desc_box = page.locator('#textbox[contenteditable="true"]').last
    if desc_box.count() > 0:
        cur_desc = desc_box.inner_text().strip()
        if cur_desc != CHANNEL_DESC.strip():
            desc_box.scroll_into_view_if_needed()
            desc_box.click()
            page.keyboard.press("Control+A")
            desc_box.fill(CHANNEL_DESC)
            page.wait_for_timeout(500)
            changed = True
            print(f"  Updated channel description ({len(CHANNEL_DESC)} chars).")
        else:
            print("  Channel description already up to date.")

    # Links: check existing title+URL inputs
    def read_links():
        return page.evaluate("""() => {
            const titles = Array.from(document.querySelectorAll('input.ytcpChannelLinkItemTitleInput'));
            return titles.map(t => {
                const row = t.closest('ytcp-channel-link-item') || t.parentElement?.parentElement?.parentElement;
                const inputs = row ? Array.from(row.querySelectorAll('input')) : [t];
                const urlInp = inputs.find(i => i !== t);
                return { title: t.value.trim(), url: urlInp ? urlInp.value.trim() : '' };
            });
        }""")

    existing_links = read_links()
    existing_urls = {x["url"].rstrip("/").lower(): idx for idx, x in enumerate(existing_links)}
    print(f"  Existing links ({len(existing_links)}):", existing_links)

    for target_title, target_url in CHANNEL_LINKS:
        norm_url = target_url.rstrip("/").lower()
        if norm_url in existing_urls:
            idx = existing_urls[norm_url]
            if existing_links[idx]["title"] != target_title:
                t_inp = page.locator("input.ytcpChannelLinkItemTitleInput").nth(idx)
                t_inp.scroll_into_view_if_needed()
                t_inp.click()
                page.keyboard.press("Control+A")
                t_inp.fill(target_title)
                page.wait_for_timeout(300)
                changed = True
                print(f"  Renamed link #{idx+1} -> {target_title} ({target_url})")
        else:
            add_btn = page.locator('#add-link-button, ytcp-button:has-text("Προσθήκη συνδέσμου"), ytcp-button:has-text("Add link")').first
            if add_btn.count() == 0:
                print("  WARN: Add link button not found (maybe max links reached).")
                break
            add_btn.scroll_into_view_if_needed()
            add_btn.click()
            page.wait_for_timeout(600)
            new_idx = page.locator("input.ytcpChannelLinkItemTitleInput").count() - 1
            t_inp = page.locator("input.ytcpChannelLinkItemTitleInput").nth(new_idx)
            t_inp.click()
            t_inp.fill(target_title)
            page.wait_for_timeout(200)
            # URL input is the sibling input in the same link item
            row_loc = page.locator("ytcp-channel-link-item").nth(new_idx)
            if row_loc.count() > 0:
                u_inp = row_loc.locator("input").nth(1)
            else:
                u_inp = page.locator('input[placeholder*="URL"], input[placeholder*="url"]').nth(new_idx)
            u_inp.click()
            u_inp.fill(target_url)
            page.wait_for_timeout(300)
            changed = True
            print(f"  Added link: {target_title} -> {target_url}")

    # Contact email
    email_inp = page.locator('input[placeholder*="ηλεκτρονικού ταχυδρομείου"], input[placeholder*="Email"], input[placeholder*="email"]').first
    if email_inp.count() > 0:
        cur_email = email_inp.input_value().strip()
        if cur_email != CHANNEL_EMAIL:
            email_inp.scroll_into_view_if_needed()
            email_inp.click()
            page.keyboard.press("Control+A")
            email_inp.fill(CHANNEL_EMAIL)
            page.wait_for_timeout(300)
            changed = True
            print(f"  Set contact email -> {CHANNEL_EMAIL}")
        else:
            print(f"  Contact email already set ({CHANNEL_EMAIL}).")

    pub_btn = page.locator("#publish-button").first
    if pub_btn.count() > 0 and pub_btn.get_attribute("aria-disabled") != "true":
        pub_btn.click()
        for _ in range(20):
            page.wait_for_timeout(500)
            if pub_btn.get_attribute("aria-disabled") == "true":
                break
        page.wait_for_timeout(1500)
        print("  Published Profile changes.")
    else:
        print("  Profile publish not needed (already published)." if not changed else "  WARN: Publish button stayed disabled!")

    return {"links": read_links(), "email": email_inp.input_value().strip() if email_inp.count() > 0 else ""}


def ensure_playlists(page, ch_id: str, state: dict) -> dict:
    print("\n=== 2. CHANNEL PLAYLISTS ===")
    nav(page, f"https://studio.youtube.com/channel/{ch_id}/content/playlists")
    page.wait_for_timeout(3500)
    # Studio renders playlist rows lazily; a short fixed wait can read an empty list and
    # wrongly "create" a playlist that already exists (duplicate). Wait for rows to appear.
    try:
        page.wait_for_selector("ytcp-playlist-row", timeout=30000)
        page.wait_for_timeout(1500)
    except Exception:
        pass

    def read_rows():
        return page.evaluate("""() => Array.from(document.querySelectorAll('ytcp-playlist-row')).map(r => ({
            href: r.querySelector('a[href*="/playlist/"]')?.getAttribute('href') || '',
            text: r.innerText.replace(/\\s+/g,' ').trim()
        }))""")

    rows = read_rows()
    for pl in PLAYLISTS:
        title = pl["title"]
        matched = [r for r in rows if title.lower() in r["text"].lower()]
        # Prefer the playlist id we already know, so a stray duplicate row never wins.
        known_id = (state.get("playlists", {}).get(title) or {}).get("id")
        if known_id:
            by_id = [r for r in matched if known_id in r["href"]]
            if by_id:
                matched = by_id
        if not matched:
            if "/content/playlists" not in page.url:
                nav(page, f"https://studio.youtube.com/channel/{ch_id}/content/playlists")
                page.wait_for_timeout(3000)
            print(f"  Creating playlist: {title}")
            page.locator('.ytcpAppHeaderCreateIcon button, .ytcpAppHeaderCreateIcon').first.click()
            new_pl_item = page.locator('tp-yt-paper-item[test-id="new-playlist"]').first
            new_pl_item.wait_for(state="visible", timeout=10000)
            new_pl_item.click()
            page.wait_for_selector('ytcp-playlist-creation-dialog #textbox[contenteditable="true"]', timeout=15000)
            page.wait_for_timeout(600)

            dlg = page.locator("ytcp-playlist-creation-dialog").filter(
                has=page.locator('#textbox[contenteditable="true"]:visible')
            ).last
            tbs = dlg.locator('#textbox[contenteditable="true"]')
            # 1st textbox = Title, 2nd = Description
            tbs.nth(0).click()
            tbs.nth(0).fill(title)
            page.wait_for_timeout(400)
            if tbs.count() > 1:
                tbs.nth(1).click()
                tbs.nth(1).fill(pl["desc"])
                page.wait_for_timeout(400)

            create_btn = dlg.locator('#create-button, ytcp-button:has-text("Δημιουργία"), ytcp-button:has-text("Create")').last
            for _ in range(10):
                if create_btn.get_attribute("aria-disabled") != "true":
                    break
                page.wait_for_timeout(300)
            create_btn.click()
            try:
                page.wait_for_selector('ytcp-playlist-creation-dialog #textbox[contenteditable="true"]', state="hidden", timeout=15000)
            except Exception:
                page.wait_for_timeout(4000)

            nav(page, f"https://studio.youtube.com/channel/{ch_id}/content/playlists")
            page.wait_for_timeout(4000)
            rows = read_rows()
            matched = [r for r in rows if title.lower() in r["text"].lower()]

        assert matched, f"Failed to find or create playlist: {title}"
        href = matched[0]["href"]
        pl_id = href.split("/playlist/")[1].split("/")[0]
        state.setdefault("playlists", {})[title] = {
            "key": pl["key"],
            "id": pl_id,
            "url": f"https://www.youtube.com/playlist?list={pl_id}",
        }
        print(f"  Playlist ready: {title} -> {pl_id}")

        # Ensure playlist description is up to date on /playlist/<id>/edit
        nav(page, f"https://studio.youtube.com/playlist/{pl_id}/edit")
        page.wait_for_timeout(3000)
        tbs = page.locator('#textbox[contenteditable="true"]')
        if tbs.count() >= 2:
            cur_d = tbs.nth(1).inner_text().strip()
            if pl["desc"][:40] not in cur_d:
                tbs.nth(1).click()
                page.keyboard.press("Control+A")
                tbs.nth(1).fill(pl["desc"])
                page.wait_for_timeout(400)
                click_save_edit_page(page)
                print(f"    Updated description on {pl_id}")

    save_state(state)
    return state["playlists"]


def pick_video_in_picker(page, title_query: str, video_id: str = ""):
    query = video_id or title_query[:35]
    sb = page.locator("ytcp-video-pick-dialog input:visible, ytcp-video-picker-dialog input:visible").last
    if sb.count() > 0:
        sb.click()
        sb.fill(query)
        page.wait_for_timeout(2000)
    if video_id:
        card = page.locator("ytcp-video-pick-dialog ytcp-entity-card:visible, ytcp-video-picker-dialog ytcp-entity-card:visible").first
        if card.count() > 0:
            card.click()
            page.wait_for_timeout(1500)
            return
    row = page.locator(
        "ytcp-video-pick-dialog ytcp-entity-card:visible, "
        "ytcp-video-picker-dialog ytcp-entity-card:visible, "
        "ytcp-video-pick-dialog [role='option']:visible"
    ).filter(has_text=title_query[:30]).first
    if row.count() > 0:
        row.click()
    else:
        page.locator(f'text="{title_query}"').last.click()
    page.wait_for_timeout(1500)


def ensure_hometab(page, ch_id: str):
    print("\n=== 3. CHANNEL HOME TAB (TRAILER, FEATURED, SHELVES) ===")
    nav(page, f"https://studio.youtube.com/channel/{ch_id}/editing/hometab")
    page.wait_for_timeout(3500)

    def home_text():
        return page.locator("ytcp-channel-editing-hometab, ytcp-channel-editing-section").first.inner_text()

    cur = home_text()
    v01_title = "5 Beginner Acoustic Guitars To NEVER Buy"
    v03_title = "Martin D-18 vs D-28"

    # 1. Channel Trailer (v01) if not already set
    if v01_title not in cur:
        add_sec = page.locator("#add-section-button").first
        if add_sec.count() > 0:
            add_sec.click()
            page.wait_for_timeout(800)
            item = page.locator('tp-yt-paper-item[test-id="SHELF_TYPE_SPOTLIGHT_TRAILER_VIDEO"]').first
            if item.count() > 0 and item.get_attribute("aria-disabled") != "true":
                item.click()
                page.wait_for_timeout(1800)
                pick_video_in_picker(page, v01_title)
                print("  Set Channel Trailer -> v01 (snmEmhNZLtU)")
            else:
                page.keyboard.press("Escape")
                print("  Channel trailer slot already populated or unavailable.")
    else:
        print("  Channel trailer (v01) already configured.")

    # 2. Returning Subscriber Featured Video (v03)
    cur = home_text()
    if v03_title not in cur:
        add_sec = page.locator("#add-section-button").first
        if add_sec.count() > 0:
            add_sec.click()
            page.wait_for_timeout(800)
            item = page.locator('tp-yt-paper-item[test-id="SHELF_TYPE_SPOTLIGHT_FEATURED_VIDEO"]').first
            if item.count() > 0 and item.get_attribute("aria-disabled") != "true":
                item.click()
                page.wait_for_timeout(1800)
                pick_video_in_picker(page, v03_title)
                print("  Set Returning Subscriber Featured Video -> v03 (3lgXyzWDCmw)")
            else:
                page.keyboard.press("Escape")
                print("  Featured video slot already populated or unavailable.")
    else:
        print("  Featured video (v03) already configured.")

    # 3. Created playlists shelf if not already present
    cur = home_text()
    if "Λίστες αναπαραγωγής που δημιουργήθηκαν" not in cur and "Created playlists" not in cur and "Guitars To NEVER Buy" not in cur:
        add_sec = page.locator("#add-section-button").first
        if add_sec.count() > 0:
            add_sec.click()
            page.wait_for_timeout(800)
            item = page.locator('tp-yt-paper-item[test-id="SHELF_TYPE_CREATED_PLAYLISTS"]').first
            if item.count() > 0 and item.get_attribute("aria-disabled") != "true":
                item.click()
                page.wait_for_timeout(1500)
                print("  Added Created Playlists shelf.")
            else:
                page.keyboard.press("Escape")

    pub_btn = page.locator("#publish-button").first
    if pub_btn.count() > 0 and pub_btn.get_attribute("aria-disabled") != "true":
        pub_btn.click()
        for _ in range(20):
            page.wait_for_timeout(500)
            if pub_btn.get_attribute("aria-disabled") == "true":
                break
        page.wait_for_timeout(1500)
        print("  Published Home tab changes.")
    else:
        print("  Home tab already published.")


# ---------------------------------------------------------------------------
# Video Edit / End Screen / Playlist / Visibility / Pinned Comment Helpers
# ---------------------------------------------------------------------------

def assign_playlist(page, container_sel: str, playlist_title: str):
    pl_trigger = page.locator(f"{container_sel} ytcp-video-metadata-playlists ytcp-dropdown-trigger").first
    pl_trigger.scroll_into_view_if_needed()
    if playlist_title[:25].lower() in pl_trigger.inner_text().lower():
        print(f"    Playlist already assigned: {playlist_title}")
        return False
    pl_trigger.click()
    page.wait_for_timeout(1200)
    cb = page.locator("ytcp-playlist-dialog ytcp-checkbox-group label, ytcp-playlist-dialog tp-yt-paper-checkbox, ytcp-playlist-dialog ytcp-checkbox-lit").filter(has_text=playlist_title[:28]).first
    assert cb.count() > 0, f"Playlist '{playlist_title}' not found in playlist dropdown!"
    cb.click()
    page.wait_for_timeout(500)
    done_btn = page.locator('ytcp-playlist-dialog ytcp-button:has-text("Τέλος"), ytcp-playlist-dialog ytcp-button:has-text("Done")').first
    done_btn.click()
    page.wait_for_timeout(700)
    print(f"    Assigned playlist: {playlist_title}")
    return True


def fill_tags_and_notify(page, container_sel: str, tags_csv: str):
    toggle = page.locator(f"{container_sel} #toggle-button").first
    if toggle.count() > 0:
        txt = toggle.inner_text()
        if "Show more" in txt or "Εμφάνιση περισσότερων" in txt:
            toggle.scroll_into_view_if_needed()
            toggle.click()
            page.wait_for_timeout(900)

    existing_tags = page.evaluate("""(sel) => Array.from(document.querySelectorAll(sel + ' #tags-container ytcp-chip')).map(c => c.innerText.trim())""", container_sel)
    if not existing_tags and tags_csv:
        tag_inp = page.locator(f"{container_sel} #tags-container #text-input, {container_sel} #tags-container input").first
        if tag_inp.count() > 0:
            tag_inp.scroll_into_view_if_needed()
            tag_inp.click()
            tag_inp.fill(tags_csv[:490])
            page.keyboard.press("Enter")
            page.wait_for_timeout(500)
            print("    Populated tags.")

    notify = page.locator(f"{container_sel} #notify-subscribers").first
    if notify.count() > 0:
        if not notify.evaluate("el => el.hasAttribute('checked')"):
            notify.scroll_into_view_if_needed()
            notify.click()
            page.wait_for_timeout(300)


def compute_endscreen_window(end_val: str, seconds_len: int = 15) -> tuple[str, str]:
    """Handle both MM:SS:FF and SS:FF framestamp formats."""
    parts = [int(x) for x in end_val.strip().split(":")]
    if len(parts) == 3:
        mm, ss, ff = parts
        total_s = mm * 60 + ss
        start_s = max(0, total_s - seconds_len)
        return f"{start_s // 60:02d}:{start_s % 60:02d}:{ff:02d}", end_val.strip()
    if len(parts) == 2:
        ss, ff = parts
        start_s = max(0, ss - seconds_len)
        return f"{start_s:02d}:{ff:02d}", end_val.strip()
    return end_val.strip(), end_val.strip()


def configure_endscreen(page, vid: str, kit: dict):
    es_cfg = kit.get("endScreen") or {}
    playlist_title = es_cfg.get("playlistTitle") or kit["playlist"]
    target_title = es_cfg.get("targetTitle") or ""

    nav(page, f"https://studio.youtube.com/video/{vid}/edit")
    page.wait_for_timeout(3500)

    es_link = page.locator("#endscreen-editor-link").first
    es_link.scroll_into_view_if_needed()
    es_link.click(force=True)
    page.wait_for_timeout(3000)

    # Check if already configured (3 rows already present)
    rows_count = page.locator("ytve-endscreen-row").count()
    if rows_count == 0 and page.locator("ytve-endscreen-template-picker:visible").count() > 0:
        page.evaluate("""() => { const tp = document.querySelector('ytve-endscreen-template-picker'); if (tp) tp.scrollTop = tp.scrollHeight; }""")
        page.wait_for_timeout(400)
        tmpl = page.locator(
            'ytve-endscreen-template-picker [aria-label="1 βίντεο, 1 playlist, 1 εγγραφή"], '
            'ytve-endscreen-template-picker [aria-label="1 video, 1 playlist, 1 subscribe"]'
        ).first
        assert tmpl.count() > 0, "End screen template '1 video, 1 playlist, 1 subscribe' not found!"
        tmpl.scroll_into_view_if_needed()
        tmpl.click()
        page.wait_for_timeout(1500)

    def select_row(en_prefix: str, el_prefix: str):
        r = page.locator("ytve-endscreen-row").filter(has_text=el_prefix).first
        if r.count() == 0:
            r = page.locator("ytve-endscreen-row").filter(has_text=en_prefix).first
        assert r.count() > 0, f"End screen row {en_prefix}/{el_prefix} not found"
        r.scroll_into_view_if_needed()
        r.click(position={"x": 25, "y": 12}, force=True)
        page.wait_for_timeout(700)

    def set_window(label: str, total_end=None):
        fis = page.locator("ytve-endscreen-editor-options-panel ytve-framestamp-input input")
        cur_end = fis.nth(1).input_value().strip()
        end_val = total_end or cur_end
        start_val, end_val = compute_endscreen_window(end_val, 15)
        if cur_end != end_val:
            fis.nth(1).click()
            page.keyboard.press("Control+A")
            page.keyboard.type(end_val, delay=20)
            page.keyboard.press("Enter")
            page.wait_for_timeout(350)
        if fis.nth(0).input_value().strip() != start_val:
            fis.nth(0).click()
            page.keyboard.press("Control+A")
            page.keyboard.type(start_val, delay=20)
            page.keyboard.press("Enter")
            page.wait_for_timeout(350)
        print(f"    EndScreen [{label}] -> {fis.nth(0).input_value().strip()} - {fis.nth(1).input_value().strip()}")
        return end_val

    select_row("Subscribe:", "Εγγραφή:")
    end_val = set_window("Subscribe")

    # Video element -> Choose specific video if target_title or target_youtube_id provided
    target_yt_id = es_cfg.get("targetYoutubeId") or ""
    select_row("Video:", "Βίντεο:")
    if target_title or target_yt_id:
        radio = page.locator("ytve-endscreen-editor-options-panel tp-yt-paper-radio-button").filter(
            has_text=re.compile(r"Επιλέξτε συγκεκριμένο βίντεο|Choose specific video")
        ).first
        if radio.count() > 0:
            radio.click()
            page.wait_for_timeout(1200)
            if page.locator("ytcp-video-pick-dialog input:visible").count() > 0:
                pick_video_in_picker(page, target_title, target_yt_id)
    set_window("Video", end_val)

    # Playlist element
    select_row("Playlist:", "Λίστα αναπαραγωγής:")
    try:
        page.wait_for_selector("ytcp-playlist-pick-dialog ytcp-entity-card", timeout=3500)
    except Exception:
        if page.locator("ytcp-playlist-pick-dialog ytcp-entity-card:visible").count() == 0:
            trig = page.locator('ytve-endscreen-editor-options-panel .entity-container, ytve-endscreen-editor-options-panel ytcp-dropdown-trigger, ytve-endscreen-editor-options-panel [role="button"]').last
            if trig.count() > 0:
                trig.click()
                page.wait_for_selector("ytcp-playlist-pick-dialog ytcp-entity-card", timeout=10000)
    pl_card = page.locator("ytcp-playlist-pick-dialog ytcp-entity-card").filter(has_text=playlist_title[:25]).first
    if pl_card.count() > 0 and pl_card.is_visible():
        pl_card.click()
        try:
            page.wait_for_selector("ytcp-playlist-pick-dialog ytcp-entity-card", state="hidden", timeout=8000)
        except Exception:
            page.wait_for_timeout(1000)
    set_window("Playlist", end_val)

    save_es = page.locator("ytve-endscreen-modal #save-button").first
    if save_es.get_attribute("aria-disabled") != "true":
        save_es.click()
        page.wait_for_selector("ytve-endscreen-modal", state="hidden", timeout=20000)
        page.wait_for_timeout(1200)
        print(f"    EndScreen SAVED ({vid}).")
    else:
        page.locator("ytve-endscreen-modal #discard-button").first.click()
        page.wait_for_selector("ytve-endscreen-modal", state="hidden", timeout=15000)
        print(f"    EndScreen unchanged ({vid}).")


def read_schedule_datetime(page, vid: str) -> tuple[bool, str, str]:
    """Return (is_scheduled, date_str, time_str) from /video/<vid>/edit."""
    nav(page, f"https://studio.youtube.com/video/{vid}/edit")
    page.wait_for_selector("ytcp-video-metadata-visibility", timeout=45000)
    page.wait_for_timeout(1500)
    vis_txt = page.locator("ytcp-video-metadata-visibility").first.inner_text()
    is_sched = ("Scheduled" in vis_txt) or ("Προγραμματισμένο" in vis_txt)
    if not is_sched:
        return False, "", ""
    page.locator("ytcp-video-metadata-visibility #select-button").first.click()
    page.wait_for_timeout(1200)
    dt = page.locator("#datepicker-trigger").first.inner_text().replace("\n", " ").strip()
    tm = page.locator("ytcp-datetime-picker tp-yt-paper-input input").first.input_value().strip()
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)
    return True, dt, tm


def set_visibility_modal(page, container_sel: str, mode: str, date_str: str = "", time_str: str = ""):
    """Set visibility inside Upload dialog or Video Edit visibility modal."""
    greek = is_greek_ui(page)
    pfx = f"{container_sel} " if container_sel else ""
    if mode in ("PUBLIC", "UNLISTED", "PRIVATE"):
        expand1 = page.locator(f"{pfx}#first-container-expand-button").first
        if expand1.count() > 0:
            radio = page.locator(f'{pfx}tp-yt-paper-radio-button[name="{mode}"]').first
            if radio.count() == 0 or not radio.is_visible():
                expand1.click()
                page.wait_for_timeout(900)
        radio = page.locator(f'{pfx}tp-yt-paper-radio-button[name="{mode}"]').first
        radio.scroll_into_view_if_needed()
        radio.click()
        page.wait_for_timeout(500)
    elif mode == "SCHEDULE":
        expand2 = page.locator(f"{pfx}#second-container-expand-button").first
        if expand2.count() > 0:
            expand2.scroll_into_view_if_needed()
            expand2.click()
            page.wait_for_timeout(1000)
        dt_ui = format_date_for_ui(date_str, greek)
        tm_ui = format_time_for_ui(time_str, greek)
        page.locator(f"{pfx}#datepicker-trigger").first.click()
        page.wait_for_timeout(800)
        di = page.locator("ytcp-date-picker input:visible").first
        di.click()
        page.keyboard.press("Control+A")
        di.fill(dt_ui)
        page.keyboard.press("Enter")
        page.wait_for_timeout(700)

        ti = page.locator("ytcp-datetime-picker tp-yt-paper-input input:visible").first
        ti.click()
        page.keyboard.press("Control+A")
        ti.fill(tm_ui)
        page.keyboard.press("Enter")
        page.wait_for_timeout(700)

        page.locator(f"{pfx}ytcp-video-visibility-select").first.click(position={"x": 10, "y": 10})
        page.wait_for_timeout(500)


def post_and_pin_comment(ctx, vid: str, comment_text: str):
    wp = ctx.new_page()
    try:
        nav(wp, f"https://www.youtube.com/watch?v={vid}")
        wp.wait_for_timeout(4500)
        wp.keyboard.press("k")
        for _ in range(6):
            ph = wp.locator("ytd-comments #simplebox-placeholder").first
            if ph.count() > 0 and ph.is_visible():
                break
            wp.mouse.wheel(0, 600)
            wp.wait_for_timeout(800)
        wp.wait_for_timeout(4000)

        raw_first = comment_text.strip().splitlines()[0]
        match_key = re.sub(r"^[^\w]+", "", raw_first).strip()[:24] or raw_first[:24]
        existing = wp.evaluate("""() => Array.from(document.querySelectorAll('ytd-comment-thread-renderer')).map(t => t.innerText.replace(/\\s+/g,' ').trim().slice(0, 220))""")
        if not any(match_key in c for c in existing):
            ph = wp.locator("ytd-comments #simplebox-placeholder, #simplebox-placeholder, #placeholder-area").first
            ph.scroll_into_view_if_needed()
            ph.click()
            wp.wait_for_timeout(1000)
            box = wp.locator('#contenteditable-root[contenteditable="true"]').first
            box.click()
            box.fill(comment_text)
            wp.wait_for_timeout(700)
            wp.locator("#submit-button button, #submit-button").first.click()
            wp.wait_for_timeout(4500)
            print(f"    Posted comment on {vid}.")
        else:
            print(f"    Comment already present on {vid}.")

        thread = wp.locator("ytd-comment-thread-renderer").filter(has_text=match_key).first
        if thread.count() == 0:
            nav(wp, f"https://www.youtube.com/watch?v={vid}")
            wp.wait_for_timeout(4000)
            wp.keyboard.press("k")
            for _ in range(5):
                wp.mouse.wheel(0, 600)
                wp.wait_for_timeout(700)
            wp.wait_for_timeout(3000)
            thread = wp.locator("ytd-comment-thread-renderer").filter(has_text=match_key).first
        t_txt = thread.inner_text() if thread.count() > 0 else ""
        already_pinned = ("Pinned by" in t_txt) or ("Καρφιτσώθηκε από" in t_txt)
        if not already_pinned:
            thread.scroll_into_view_if_needed()
            thread.hover()
            wp.wait_for_timeout(400)
            thread.locator('#action-menu button, ytd-menu-renderer button[aria-label]').first.click()
            wp.wait_for_timeout(1000)
            pin_item = wp.locator('ytd-menu-service-item-renderer:visible, tp-yt-paper-item:visible').filter(
                has_text=re.compile(r"^\s*(Pin|Καρφίτσωμα)\s*$")
            ).first
            pin_item.click()
            wp.wait_for_timeout(1000)
            wp.locator('yt-confirm-dialog-renderer #confirm-button button, tp-yt-paper-dialog #confirm-button button, yt-button-renderer#confirm-button').last.click()
            wp.wait_for_timeout(3500)
            print(f"    Pinned comment on {vid}.")
        else:
            print(f"    Comment already pinned on {vid}.")
    finally:
        wp.close()


def pin_with_schedule_preservation(page, ctx, vid: str, comment_text: str):
    is_sched, orig_dt, orig_tm = read_schedule_datetime(page, vid)
    if is_sched:
        print(f"    Video {vid} is Scheduled ({orig_dt} {orig_tm}) -> temporary Unlisted to post & pin...")
        page.locator("ytcp-video-metadata-visibility #select-button").first.click()
        page.wait_for_timeout(1200)
        set_visibility_modal(page, "", "UNLISTED")
        page.locator('ytcp-button#save-button:visible, tp-yt-paper-dialog ytcp-button:has-text("Done"):visible, tp-yt-paper-dialog ytcp-button:has-text("Τέλος"):visible').last.click()
        page.wait_for_timeout(800)
        click_save_edit_page(page)

    try:
        post_and_pin_comment(ctx, vid, comment_text)
    finally:
        if is_sched:
            print(f"    Restoring exact schedule on {vid}: {orig_dt} @ {orig_tm}...")
            nav(page, f"https://studio.youtube.com/video/{vid}/edit")
            page.wait_for_selector("ytcp-video-metadata-visibility", timeout=45000)
            page.wait_for_timeout(1500)
            page.locator("ytcp-video-metadata-visibility #select-button").first.click()
            page.wait_for_timeout(1200)
            set_visibility_modal(page, "", "SCHEDULE", orig_dt, orig_tm)
            page.locator('ytcp-button#save-button:visible, tp-yt-paper-dialog ytcp-button:has-text("Done"):visible, tp-yt-paper-dialog ytcp-button:has-text("Τέλος"):visible').last.click()
            page.wait_for_timeout(800)
            click_save_edit_page(page)
            _, chk_dt, chk_tm = read_schedule_datetime(page, vid)
            print(f"    Verified restored schedule: {chk_dt} @ {chk_tm}")


# ---------------------------------------------------------------------------
# Subcommands: upload, sync, audit
# ---------------------------------------------------------------------------

def cmd_upload(args):
    cfg = load_config()
    ch_id = cfg["channelId"]
    state = load_state()
    _, kit = find_kit(args.video)
    assert kit.get("live"), f"{args.video} is not fact-checked/live yet! Fix verify markers first."
    mp4 = Path(kit["mp4Path"])
    assert mp4.exists(), f"MP4 not found at {mp4}. Render it via pipeline.js first."

    mode = "SCHEDULE" if args.schedule else ("UNLISTED" if args.unlisted else "PUBLIC")
    if mode == "SCHEDULE" and not args.time:
        args.time = "12:00 AM"

    with sync_playwright() as p:
        b, ep = connect_cdp(p)
        print(f"Connected CDP: {ep}")
        ctx = b.contexts[0]
        page = ctx.new_page()
        page.on("dialog", _safe_accept)
        try:
            verify_channel(page, ch_id)
            ensure_playlists(page, ch_id, state)

            print(f"\n=== UPLOADING {kit['id']} ({mp4.name}, {mp4.stat().st_size / 1048576:.1f} MB) ===")
            nav(page, f"https://studio.youtube.com/channel/{ch_id}/videos/upload")
            page.wait_for_timeout(3000)
            page.locator(".ytcpAppHeaderCreateIcon button, .ytcpAppHeaderCreateIcon").first.click()
            page.wait_for_timeout(900)
            page.locator('tp-yt-paper-item[test-id="upload"]').first.click()
            page.wait_for_selector('ytcp-uploads-file-picker input[type="file"], input[type="file"]', state="attached", timeout=20000)
            cdp = ctx.new_cdp_session(page)
            try:
                doc = cdp.send("DOM.getDocument", {"depth": -1})
                root_id = doc["root"]["nodeId"]
                node = cdp.send("DOM.querySelector", {"nodeId": root_id, "selector": 'ytcp-uploads-file-picker input[type="file"]'})
                if not node.get("nodeId"):
                    node = cdp.send("DOM.querySelector", {"nodeId": root_id, "selector": 'input[type="file"]'})
                assert node.get("nodeId"), "Could not locate file input node via CDP"
                cdp.send("DOM.setFileInputFiles", {"files": [str(mp4)], "nodeId": node["nodeId"]})
            finally:
                cdp.detach()
            page.wait_for_selector("ytcp-uploads-dialog #description-textarea #textbox, ytcp-uploads-dialog #title-textarea #textbox", timeout=45000)
            page.wait_for_timeout(2500)

            vid = ""
            for _ in range(45):
                href = page.evaluate("""() => {
                    const dlg = document.querySelector('ytcp-uploads-dialog');
                    if (!dlg) return '';
                    const seen = new Set();
                    const stack = [dlg];
                    while (stack.length) {
                        const root = stack.pop();
                        if (!root || seen.has(root)) continue;
                        seen.add(root);
                        for (const el of root.querySelectorAll('*')) {
                            if (el.tagName === 'A' && el.href && (el.href.includes('youtu.be/') || el.href.includes('youtube.com/watch') || el.href.includes('/video/'))) {
                                return el.href;
                            }
                            if (el.shadowRoot) stack.push(el.shadowRoot);
                        }
                    }
                    const txt = dlg.innerText || '';
                    const m = txt.match(/https?:[/][/]youtu[.]be[/][A-Za-z0-9_-]{11}/);
                    return m ? m[0] : '';
                }""")
                vid = extract_video_id(href)
                if vid:
                    break
                page.wait_for_timeout(1000)
            assert vid, "Failed to capture video ID during upload!"
            print(f"  Captured video ID: {vid}")

            # Title
            title_box = page.locator("ytcp-uploads-dialog #title-textarea #textbox, ytcp-uploads-dialog ytcp-video-title #textbox").first
            if title_box.count() > 0:
                title_box.click()
                page.keyboard.press("Control+A")
                title_box.fill(kit["title"])
                page.wait_for_timeout(400)

            # Description
            desc_box = page.locator("ytcp-uploads-dialog #description-textarea #textbox").first
            desc_box.click()
            page.keyboard.press("Control+A")
            desc_box.fill(kit["description"])
            page.wait_for_timeout(500)

            # Thumbnail
            thumb = Path(kit["thumbnailAbsPath"])
            if thumb.exists():
                t_inp = page.locator('ytcp-uploads-dialog input[type="file"][accept*="image"]').first
                if t_inp.count() > 0:
                    t_inp.set_input_files(str(thumb))
                    page.wait_for_timeout(2000)
                    print(f"  Uploaded thumbnail: {thumb.name}")

            # Playlist
            assign_playlist(page, "ytcp-uploads-dialog", kit["playlist"])

            # Not made for kids
            not_kids = page.locator('ytcp-uploads-dialog tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]').first
            not_kids.scroll_into_view_if_needed()
            not_kids.click()
            page.wait_for_timeout(400)

            # Tags + Notify subscribers
            fill_tags_and_notify(page, "ytcp-uploads-dialog", kit.get("tagsCsv", ""))

            # Advance to Visibility
            for _ in range(3):
                nxt = page.locator("ytcp-uploads-dialog #next-button").first
                if nxt.is_visible():
                    nxt.click()
                    page.wait_for_timeout(1200)

            set_visibility_modal(page, "ytcp-uploads-dialog", mode, args.schedule or "", args.time or "")

            # Wait up to 3600s for full file upload + initial checks before clicking Save/Done
            print("  Waiting for upload & checks to finish before saving...")
            done_btn = page.locator("ytcp-uploads-dialog #done-button").first
            for sec in range(3600):
                prog = page.evaluate("""() => {
                    const dlg = document.querySelector('ytcp-uploads-dialog');
                    return (dlg?.querySelector('.progress-label, ytcp-video-upload-progress')?.innerText || '').trim();
                }""")
                disabled = done_btn.get_attribute("aria-disabled")
                uploading = ("Uploading" in prog) or ("Μεταφόρτωση" in prog)
                if disabled != "true" and not uploading:
                    print(f"  Upload ready at {sec}s ({prog or 'checks clear'}).")
                    break
                if sec % 15 == 0 and prog:
                    print(f"    [{sec}s] {prog}")
                page.wait_for_timeout(1000)

            assert done_btn.get_attribute("aria-disabled") != "true", "Done/Schedule button stayed disabled!"
            done_btn.click()
            page.wait_for_timeout(4000)

            for sa_txt in ("Schedule anyway", "Προγραμματισμός ούτως ή άλλως", "Got it", "Κατάλαβα"):
                sa_btn = page.locator(f'ytcp-dialog button:has-text("{sa_txt}"), ytcp-dialog ytcp-button:has-text("{sa_txt}")').first
                if sa_btn.count() > 0 and sa_btn.is_visible():
                    print(f"  Clicking confirmation: {sa_txt}")
                    sa_btn.click()
                    page.wait_for_timeout(2500)
                    break

            for close_sel in (
                "ytcp-video-share-dialog #close-button",
                "ytcp-uploads-still-processing-dialog #close-button",
                "ytcp-dialog #close-button",
            ):
                cb = page.locator(close_sel).first
                if cb.count() > 0 and cb.is_visible():
                    cb.click()
                    page.wait_for_timeout(800)
                    break

            if not args.no_endscreen:
                configure_endscreen(page, vid, kit)

            if not args.no_pin:
                pin_with_schedule_preservation(page, ctx, vid, kit["pinnedComment"])

        finally:
            page.close()

    if not args.no_rebuild:
        v_path, v_json = find_video_json(kit["id"])
        v_json["status"] = "published"
        v_json["updated"] = time.strftime("%Y-%m-%d")
        v_json.setdefault("youtube", {})
        v_json["youtube"]["id"] = vid
        v_json["youtube"]["publishDate"] = time.strftime("%Y-%m-%d")
        if kit.get("durationSeconds"):
            v_json["youtube"]["durationSeconds"] = kit["durationSeconds"]
        v_path.write_text(json.dumps(v_json, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print(f"\nUpdated {v_path.name} -> youtube.id={vid}")

        subprocess.run(["node", "tools/build_videos.js"], cwd=ROOT, check=True)
        subprocess.run(["node", "validate_routes.js"], cwd=ROOT, check=True)

    print(f"\nSUCCESS: {kit['id']} live/scheduled at https://www.youtube.com/watch?v={vid}")


def cmd_sync(args):
    cfg = load_config()
    ch_id = cfg["channelId"]
    _, kit = find_kit(args.video)
    vid = kit.get("youtubeId")
    assert vid, f"{kit['id']} has no youtube.id set yet. Upload it first or set youtube.id."

    do_meta = args.meta or args.all
    do_thumb = args.thumb or args.all
    do_pl = args.playlist or args.all
    do_es = args.endscreen or args.all
    do_pin = args.pin or args.all
    if not any([do_meta, do_thumb, do_pl, do_es, do_pin]):
        do_pl = do_es = do_pin = True

    with sync_playwright() as p:
        b, ep = connect_cdp(p)
        print(f"Connected CDP: {ep} | Syncing {kit['id']} ({vid})")
        ctx = b.contexts[0]
        page = ctx.new_page()
        page.on("dialog", _safe_accept)
        try:
            verify_channel(page, ch_id)
            nav(page, f"https://studio.youtube.com/video/{vid}/edit")
            page.wait_for_timeout(3500)

            dirty = False
            if do_meta:
                title_box = page.locator("#title-textarea #textbox, ytcp-video-title #textbox").first
                if title_box.count() > 0 and title_box.inner_text().strip() != kit["title"].strip():
                    title_box.click()
                    page.keyboard.press("Control+A")
                    title_box.fill(kit["title"])
                    dirty = True
                desc_box = page.locator("#description-textarea #textbox").first
                if desc_box.count() > 0 and desc_box.inner_text().strip() != kit["description"].strip():
                    desc_box.click()
                    page.keyboard.press("Control+A")
                    desc_box.fill(kit["description"])
                    dirty = True
                fill_tags_and_notify(page, "body", kit.get("tagsCsv", ""))
                dirty = True

            if do_thumb:
                thumb = Path(kit["thumbnailAbsPath"])
                if thumb.exists():
                    t_inp = page.locator('input[type="file"][accept*="image"]').first
                    if t_inp.count() > 0:
                        t_inp.set_input_files(str(thumb))
                        page.wait_for_timeout(2000)
                        dirty = True
                        print(f"    Uploaded thumbnail: {thumb.name}")

            if do_pl:
                if assign_playlist(page, "body", kit["playlist"]):
                    dirty = True

            if dirty:
                click_save_edit_page(page)

            if do_es:
                configure_endscreen(page, vid, kit)

            if do_pin:
                pin_with_schedule_preservation(page, ctx, vid, kit["pinnedComment"])
        finally:
            page.close()


def cmd_audit(args):
    cfg = load_config()
    ch_id = cfg["channelId"]
    state = load_state()

    with sync_playwright() as p:
        b, ep = connect_cdp(p)
        print(f"Connected CDP: {ep} | Auditing @reviewsguitars ({ch_id})")
        ctx = b.contexts[0]
        page = ctx.new_page()
        try:
            verify_channel(page, ch_id)

            # Profile
            nav(page, f"https://studio.youtube.com/channel/{ch_id}/editing/profile")
            page.wait_for_timeout(3000)
            links = page.evaluate("""() => Array.from(document.querySelectorAll('input.ytcpChannelLinkItemTitleInput')).map(t => t.value.trim())""")
            email = page.locator('input[placeholder*="ηλεκτρονικού ταχυδρομείου"], input[placeholder*="Email"], input[placeholder*="email"]').first.input_value().strip()
            print(f"PROFILE: links={len(links)} ({links}) | email={email}")

            # Playlists
            nav(page, f"https://studio.youtube.com/channel/{ch_id}/content/playlists")
            try:
                page.wait_for_selector("ytcp-playlist-row", timeout=8000)
            except Exception:
                pass
            page.wait_for_timeout(1500)
            pl_rows = page.evaluate("""() => Array.from(document.querySelectorAll('ytcp-playlist-row')).map(r => r.innerText.replace(/\\s+/g,' ').trim().slice(0, 120))""")
            print(f"PLAYLISTS ({len(pl_rows)}):", pl_rows)

            # Videos
            print("\nVIDEOS:")
            for vp in sorted(KITS_DIR.glob("v*.json")):
                kit = json.loads(vp.read_text(encoding="utf-8"))
                vid = kit.get("youtubeId")
                if not vid:
                    print(f"  {kit['id']}: not yet uploaded")
                    continue
                nav(page, f"https://studio.youtube.com/video/{vid}/edit")
                page.wait_for_timeout(2800)
                vis = page.locator("ytcp-video-metadata-visibility").first.inner_text().replace("\n", " ").strip()
                pl = page.locator("ytcp-video-metadata-playlists ytcp-dropdown-trigger").first.inner_text().replace("\n", " ").strip()

                page.locator("#endscreen-editor-link").first.click(force=True)
                page.wait_for_timeout(2200)
                es_rows = page.locator("ytve-endscreen-row").count()
                disc = page.locator("ytve-endscreen-modal #discard-button").first
                if disc.count() > 0:
                    disc.click()
                    page.wait_for_selector("ytve-endscreen-modal", state="hidden", timeout=10000)

                # Check pinned comment on watch page (if public or unlisted)
                pinned = "N/A (scheduled)"
                if "Προγραμματισμένο" not in vis and "Scheduled" not in vis:
                    wp = ctx.new_page()
                    nav(wp, f"https://www.youtube.com/watch?v={vid}")
                    wp.wait_for_timeout(3500)
                    wp.keyboard.press("k")
                    for _ in range(5):
                        if wp.locator("ytd-comment-thread-renderer").count() > 0:
                            break
                        wp.mouse.wheel(0, 600)
                        wp.wait_for_timeout(900)
                    wp.wait_for_timeout(2000)
                    pinned = "YES" if wp.evaluate("document.body.innerText.includes('Pinned by') || document.body.innerText.includes('Καρφιτσώθηκε από')") else "NO"
                    wp.close()

                rec = {"vis": vis, "playlist": pl, "endscreenRows": es_rows, "pinned": pinned}
                state.setdefault("videos", {})[kit["id"]] = {"youtubeId": vid, **rec}
                print(f"  {kit['id']} ({vid}): vis={vis} | pl={pl} | endscreen_rows={es_rows} | pinned={pinned}")

            save_state(state)
        finally:
            page.close()


def cmd_setup_channel(args):
    cfg = load_config()
    ch_id = cfg["channelId"]
    state = load_state()
    with sync_playwright() as p:
        b, ep = connect_cdp(p)
        print(f"Connected CDP: {ep} | Setting up @reviewsguitars ({ch_id})")
        page = b.contexts[0].new_page()
        page.on("dialog", _safe_accept)
        try:
            verify_channel(page, ch_id)
            prof = ensure_profile(page, ch_id)
            pls = ensure_playlists(page, ch_id, state)
            ensure_hometab(page, ch_id)
            state["profile"] = prof
            state["playlists"] = pls
            save_state(state)
        finally:
            page.close()


def main():
    parser = argparse.ArgumentParser(description="ReviewsGuitar YouTube Studio CDP Automation")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("audit", help="Read-only audit of channel, playlists, and videos")
    sub.add_parser("status", help="Alias for audit")
    sub.add_parser("setup-channel", help="Configure channel profile, 5 links, email, 3 playlists, and Home tab")

    up = sub.add_parser("upload", help="Upload and schedule/publish a built video kit (e.g. v06)")
    up.add_argument("video", help="Video ID (e.g. v06)")
    up.add_argument("--schedule", help="Schedule date (e.g. 'Dec 10, 2026')")
    up.add_argument("--time", help="Schedule time (e.g. '5:00 PM' or '12:00 AM')")
    up.add_argument("--public", action="store_true")
    up.add_argument("--unlisted", action="store_true")
    up.add_argument("--no-pin", action="store_true")
    up.add_argument("--no-endscreen", action="store_true")
    up.add_argument("--no-rebuild", action="store_true")

    sy = sub.add_parser("sync", help="Sync playlist, end screen, pinned comment, or metadata on an existing video")
    sy.add_argument("video", help="Video ID (e.g. v01)")
    sy.add_argument("--meta", action="store_true")
    sy.add_argument("--thumb", action="store_true")
    sy.add_argument("--playlist", action="store_true")
    sy.add_argument("--endscreen", action="store_true")
    sy.add_argument("--pin", action="store_true")
    sy.add_argument("--all", action="store_true")

    pn = sub.add_parser("pin", help="Post & pin comment from upload kit (preserves schedule)")
    pn.add_argument("video", help="Video ID (e.g. v05)")

    args = parser.parse_args()
    if args.cmd in ("audit", "status"):
        cmd_audit(args)
    elif args.cmd == "setup-channel":
        cmd_setup_channel(args)
    elif args.cmd == "upload":
        cmd_upload(args)
    elif args.cmd == "sync":
        cmd_sync(args)
    elif args.cmd == "pin":
        args.meta = args.thumb = args.playlist = args.endscreen = args.all = False
        args.pin = True
        cmd_sync(args)


if __name__ == "__main__":
    main()
