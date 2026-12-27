"""A board as an HTML file for the Hermes phone app (core/phone_page.py)."""
import base64
import importlib
import json
import os
import re
import shutil
import subprocess
import zlib

import pytest
from conftest import load_plugin_package

load_plugin_package()
page = importlib.import_module("hermes_genui.core.phone_page")
store = importlib.import_module("hermes_genui.core.store")
asset = importlib.import_module("hermes_genui.core.board_page_asset")

BOARD = [{"type": "heading", "text": "Plans"},
         {"type": "checklist", "id": "sw", "title": "Switching", "items": ["Check the exit fee"]},
         {"type": "actions", "items": [{"label": "Hidden fees", "run": "What fees are hidden?"}]}]


@pytest.fixture
def board(tmp_path):
    root, work = tmp_path / "store", tmp_path / "work"
    work.mkdir()
    return store.save(BOARD, root=root), work, root


def test_the_page_fits_what_hermes_reads_and_carries_the_renderer_whole(board):
    block_id, work, root = board
    made = page.write_page(block_id, str(work), root)
    assert made == work / "genui-boards" / f"{block_id}.html"
    text = made.read_bytes()
    assert len(text) < page.MAX_FILE_BYTES
    packed = re.search(rb'data-size="(\d+)">([^<]+)</script>', text)
    renderer = zlib.decompress(base64.b64decode(packed[2]), -15)
    assert renderer == asset.load_renderer().renderer and len(renderer) == int(packed[1])
    policy = re.search(rb'Content-Security-Policy" content="([^"]+)"', text)[1].decode()
    assert "script-src &#x27;unsafe-inline&#x27;" in policy and "sha256" not in policy
    assert "connect-src &#x27;none&#x27;" in policy and "default-src &#x27;none&#x27;" in policy
    assert {p.name for p in made.parent.iterdir()} == {made.name, ".gitignore"}  # no half-written file left


def test_a_projects_git_leaves_the_pages_out_and_a_file_of_the_users_stays(board):
    block_id, work, root = board
    page.write_page(block_id, str(work), root)
    ignore = work / "genui-boards" / ".gitignore"
    assert ignore.read_text() == "*\n"
    ignore.write_text("mine\n")
    page.write_page(block_id, str(work), root)
    assert ignore.read_text() == "mine\n"


def test_a_link_in_the_chats_folder_never_sends_a_page_elsewhere(board, tmp_path):
    block_id, work, root = board
    away, kept = tmp_path / "away", tmp_path / "kept.txt"
    away.mkdir()
    kept.write_text("mine")
    (work / "genui-boards").symlink_to(away, target_is_directory=True)
    assert page.write_page(block_id, str(work), root) is None and list(away.iterdir()) == []
    (work / "genui-boards").unlink()
    (work / "genui-boards").mkdir()
    for name in (f"{block_id}.html", f"{block_id}.part"):
        (work / "genui-boards" / name).symlink_to(kept)
    (work / "genui-boards" / ".gitignore").symlink_to(tmp_path / "not-there.txt")
    made = page.write_page(block_id, str(work), root)
    assert made.is_file() and not made.is_symlink()
    assert kept.read_text() == "mine" and not (tmp_path / "not-there.txt").exists()


@pytest.mark.parametrize("cwd", ["", ".", "no/such", "/no/such/folder"])
def test_no_working_folder_means_no_page(board, cwd):
    block_id, _, root = board
    assert page.write_page(block_id, cwd, root) is None


def test_an_unknown_board_or_a_folder_that_cant_be_written_means_no_page(board):
    block_id, work, root = board
    assert page.write_page("0badc0de", str(work), root) is None
    (work / "genui-boards").write_text("a file in the way")
    assert page.write_page(block_id, str(work), root) is None


def test_only_the_oldest_board_pages_are_dropped(tmp_path):
    for i in range(5):
        file = tmp_path / f"0000000{i}.html"
        file.write_text("x")
        os.utime(file, (i, i))
    (tmp_path / "my-own-page.html").write_text("keep me")
    os.utime(tmp_path / "my-own-page.html", (0, 0))
    page._drop_oldest(tmp_path, keep=2)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["00000003.html", "00000004.html", "my-own-page.html"]


CHROME = os.environ.get("HB_CHROME") or shutil.which("google-chrome") or shutil.which("chromium")
# What the client adds: it measures once the page has loaded, and its own hermes.send answers {ok: true}.
HOST = """<script>window.sent=[];window.hermes={send:function(t){sent.push(t);return Promise.resolve({ok:true})}};
addEventListener("load",function(){
  var root=document.getElementById("hb-standalone-root"),at=Math.round(root.getBoundingClientRect().height);
  var tick=root.querySelector('[role=checkbox]');tick.click();
  [].find.call(root.querySelectorAll("button"),function(b){return /Hidden fees/.test(b.textContent)}).click();
  setTimeout(function(){
    document.title="RESULT "+JSON.stringify({at:at,later:Math.round(root.getBoundingClientRect().height),
      ticked:tick.getAttribute("aria-checked"),sent:sent,said:/Sent to chat/.test(root.textContent)});
  },300);
});</script>"""


@pytest.mark.skipif(not CHROME, reason="Chrome/Chromium unavailable")
def test_the_board_is_drawn_when_the_page_has_loaded_and_its_buttons_reach_the_chat(board, tmp_path):
    block_id, work, root = board
    made = page.write_page(block_id, str(work), root)
    text = made.read_text(encoding="utf-8")
    made.write_text(text.replace("</body>", HOST + "</body>"), encoding="utf-8")
    run = subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-first-run", "--window-size=360,700",
                          f"--user-data-dir={tmp_path / 'profile'}", "--virtual-time-budget=4000", "--dump-dom",
                          made.as_uri()], capture_output=True, text=True, timeout=60)
    found = re.search(r"<title>RESULT (.+?)</title>", run.stdout)
    assert found, run.stderr[-800:]
    result = json.loads(found[1].replace("&amp;", "&"))
    assert result["at"] > 100, result  # 0 when the board is drawn later: the app then shows a sliver of it
    assert result["ticked"] == "true" and result["sent"] == ["What fees are hidden?"] and result["said"], result
