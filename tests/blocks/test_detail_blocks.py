"""calendar_add, person and quote: the blocks a details popover holds (an event to add, who someone is, what a
reviewer said)."""

import importlib

from conftest import load_plugin_package

load_plugin_package()
check_blocks = importlib.import_module("hermes_genui.core.check").check_blocks
catalog_text = importlib.import_module("hermes_genui.core.catalog_text")
text_calendar_add = importlib.import_module("hermes_genui.blocks.calendar_add").text_calendar_add
text_person = importlib.import_module("hermes_genui.blocks.person").text_person
text_quote = importlib.import_module("hermes_genui.blocks.quote").text_quote


def test_calendar_add_needs_title_and_a_real_start():
    assert check_blocks([{"type": "calendar_add", "title": "Keynote", "start": "2027-03-12T10:00"}]) == []
    assert check_blocks([{"type": "calendar_add", "title": "Keynote", "start": "next Friday"}]) == [
        '0: start is a date (2027-03-12) or a date and time (2027-03-12T10:00)']
    assert check_blocks([{"type": "calendar_add", "title": "K", "start": "2027-03-12T10:00",
                          "end": "2027-03-12T09:00"}]) == ["0: end is before start"]


def test_calendar_add_edges():
    ok = {"type": "calendar_add", "title": "K", "start": "2027-03-12"}
    assert check_blocks([{**ok, "end": "2027-03-14"}]) == []
    assert check_blocks([{**ok, "end": "2027-03-12T10:00"}]) == []      # a date and a time: only days compare
    assert check_blocks([{**ok, "start": "2027-02-30"}]) != []          # not a real day
    assert check_blocks([{**ok, "end": "soon"}]) != []
    assert check_blocks([{**ok, "title": ""}]) == ["0: calendar_add needs a title"]
    assert check_blocks([{**ok, "title": "x" * 81}]) != []
    assert check_blocks([{**ok, "place": "x" * 81}]) != []
    assert check_blocks([{**ok, "note": "x" * 301}]) != []
    assert check_blocks([{**ok, "note": "x" * 300, "place": "x" * 80}]) == []


def test_quote_needs_a_named_source_and_https_url():
    assert check_blocks([{"type": "quote", "text": "Lovely view", "source": "Google Maps", "rating": 4.5}]) == []
    assert check_blocks([{"type": "quote", "text": "Lovely view"}]) == [
        "0: quote needs a source: the site or person it came from"]
    assert check_blocks([{"type": "quote", "text": "x", "source": "Y", "url": "http://y.com"}]) == [
        "0.url: links must be https"]
    assert check_blocks([{"type": "quote", "text": "x", "source": "Y", "rating": 7}]) == ["0.rating: rating is 0 to 5"]


def test_quote_edges():
    ok = {"type": "quote", "text": "x", "source": "Y"}
    assert check_blocks([{**ok, "rating": 0}]) == []
    assert check_blocks([{**ok, "rating": True}]) != []
    assert check_blocks([{**ok, "text": "x" * 301}]) != []
    assert check_blocks([{**ok, "source": "x" * 61}]) != []
    assert check_blocks([{**ok, "author": "x" * 61}]) != []
    assert check_blocks([{**ok, "text": " "}]) == ["0: quote needs text"]


def test_person_needs_a_name():
    assert check_blocks([{"type": "person", "name": "Ada Lovelace", "role": "Speaker"}]) == []
    assert check_blocks([{"type": "person", "role": "Speaker"}]) == ["0: person needs a name"]


def test_person_edges():
    ok = {"type": "person", "name": "Ada"}
    assert check_blocks([{**ok, "name": "x" * 61}]) != []
    assert check_blocks([{**ok, "role": "x" * 81}]) != []
    assert check_blocks([{**ok, "url": "http://a.org"}]) == ["0.url: links must be https"]
    assert check_blocks([{**ok, "image": "http://a.org/a.jpg"}]) == ["0.image: links must be https"]
    assert check_blocks([{**ok, "image": "https://a.org/a.jpg", "url": "https://a.org"}]) == []


def test_quote_takes_quote_for_its_text_like_the_web():
    ok = {"type": "quote", "quote": "Lovely view", "source": "Google Maps"}
    assert check_blocks([ok]) == []
    assert check_blocks([{**ok, "quote": "x" * 301}]) == ["0.text: quote text is at most 300 characters"]
    assert check_blocks([{**ok, "text": " ", "quote": "x" * 301}]) != []   # the web reads the quote: so do we
    assert check_blocks([{**ok, "text": "\u0085", "quote": "x" * 301}]) != []  # U+0085 is blank to both sides
    assert text_quote({**ok, "text": "\u0085"}) == '> "Lovely view" — Google Maps'
    assert text_quote(ok) == '> "Lovely view" — Google Maps'
    assert text_quote({**ok, "text": "Great"}) == '> "Great" — Google Maps'


def test_person_takes_subtitle_and_photo_like_the_web():
    ok = {"type": "person", "name": "Ada", "subtitle": "Speaker"}
    assert check_blocks([ok]) == []
    assert check_blocks([{**ok, "subtitle": "x" * 81}]) == ["0.role: role is text of at most 80 characters"]
    assert check_blocks([{**ok, "role": " ", "subtitle": "x" * 81}]) != []  # the web reads the subtitle: so do we
    assert check_blocks([{**ok, "role": "\u0085", "subtitle": "x" * 81}]) != []  # U+0085 is blank to both sides
    assert check_blocks([{**ok, "photo": "http://a.org/a.jpg"}]) == ["0.image: links must be https"]
    assert check_blocks([{**ok, "photo": "https://a.org/a.jpg"}]) == []
    assert text_person(ok) == "**Ada** · Speaker"
    assert text_person({**ok, "role": "Host"}) == "**Ada** · Host"


def test_text_shows_the_field_the_check_and_the_web_read():
    # A role or text that isn't text is passed over for its alias, by the check, the web and the text alike.
    person = {"type": "person", "name": "Ada", "role": 5, "subtitle": "Speaker"}
    assert check_blocks([person]) == []
    assert text_person(person) == "**Ada** · Speaker"
    quote = {"type": "quote", "text": 5, "quote": "Lovely view", "source": "Google Maps"}
    assert check_blocks([quote]) == []
    assert text_quote(quote) == '> "Lovely view" — Google Maps'


def test_detail_blocks_as_text():
    assert text_quote({"type": "quote", "text": "Lovely view", "author": "Asha", "source": "Google Maps",
                       "rating": 4}) == '> "Lovely view" — Asha, Google Maps · ★ 4/5'
    assert text_person({"type": "person", "name": "Ada", "role": "Speaker"}) == "**Ada** · Speaker"
    event = {"type": "calendar_add", "title": "Keynote", "start": "2027-03-12T10:00", "end": "2027-03-12T11:00",
             "place": "Hall A"}
    assert text_calendar_add(event) == "Keynote · 2027-03-12 10:00–11:00 · Hall A"


def test_detail_text_edges():
    assert text_quote({"text": "Nice", "source": "Maps", "rating": 4.5}) == '> "Nice" — Maps · ★ 4.5/5'
    assert text_quote({"text": "Nice", "source": "Maps", "url": "https://m.org"}) == '> "Nice" — [Maps](https://m.org)'
    assert text_person({"name": "Ada", "url": "https://a.org"}) == "[**Ada**](https://a.org)"
    assert text_calendar_add({"title": "Trip", "start": "2027-03-12", "end": "2027-03-14"}) == \
        "Trip · 2027-03-12–2027-03-14"
    assert text_calendar_add({"title": "Trip", "start": "oops"}) == ""


def test_menu_stays_under_the_raised_cap():
    assert len(catalog_text.menu()) <= 3650
