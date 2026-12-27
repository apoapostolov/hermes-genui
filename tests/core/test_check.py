import importlib
import json
import re

import pytest

from conftest import ROOT, load_plugin_package

load_plugin_package()
check = importlib.import_module("hermes_genui.core.check")
FORMULA_HELPERS, check_blocks = check.FORMULA_HELPERS, check.check_blocks

CATALOG = json.loads((ROOT / "core" / "catalog.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("entry", CATALOG["blocks"], ids=lambda e: e["kind"])
def test_every_catalog_example_is_valid(entry):
    assert check_blocks([entry["example"]]) == []


def test_unknown_type():
    assert check_blocks([{"type": "sundial"}]) == ['0: unknown type "sundial"']


def test_not_an_object():
    assert check_blocks(["hello"]) == ["0: not a block object"]


def test_chart_series_length_must_match_x():
    chart = {"type": "chart", "kind": "line", "x": ["a", "b", "c"], "series": [{"name": "s", "data": [1, 2]}]}
    problems = check_blocks([chart])
    assert len(problems) == 1
    assert problems[0].startswith("0.series.0:")


def test_timeline_needs_a_titled_item():
    timeline = {"type": "timeline", "groups": [{"label": "Day 1", "items": [{"time": "09:00"}]}]}
    problems = check_blocks([timeline])
    assert len(problems) == 1
    assert problems[0].startswith("0:")


def test_images_need_an_https_url():
    images = {"type": "images", "images": [{"url": "http://example.com/a.jpg"}]}
    problems = check_blocks([images])
    assert len(problems) == 1
    assert problems[0].startswith("0:")


def test_section_inside_section():
    inner = {"type": "section", "title": "b", "children": [{"type": "text", "text": "x"}]}
    outer = {"type": "section", "title": "a", "children": [inner]}
    problems = check_blocks([outer])
    assert len(problems) == 1
    assert problems[0].startswith("0.children.0:")


def test_problems_inside_containers_carry_their_path():
    row = {"type": "row", "children": [{"type": "stat", "label": "x", "value": 1}, {"type": "text"}]}
    assert check_blocks([row]) == ["0.children.1: text needs text"]


def chart_with(series: list[dict], kind: str = "line", x: list | None = None) -> dict:
    return {"type": "chart", "kind": kind, "x": x or ["Q1", "Q2"], "series": series}


def test_chart_values_must_be_numbers():
    problems = check_blocks([chart_with([{"name": "Rev", "data": ["1,200", "1,350"]}])])
    assert problems == ["0.series.0: data must be numbers (null for a gap)"]


def test_chart_needs_at_least_one_number():
    assert check_blocks([chart_with([{"data": [None, None]}])]) == ["0: chart needs at least one number"]


def test_chart_series_limit_depends_on_kind():
    four = [{"name": f"s{i}", "data": [1, 2]} for i in range(4)]
    assert check_blocks([chart_with(four)]) == ["0: a line chart takes 1-3 series"]
    assert check_blocks([chart_with(four, kind="stacked")]) == []


def test_pie_needs_a_positive_value():
    assert check_blocks([chart_with([{"data": [0, -3]}], kind="pie")]) == ["0: a pie needs at least one positive value"]


def test_histogram_takes_one_count_series_above_zero():
    counts = [{"name": "Calls", "data": [4, 12]}]
    assert check_blocks([chart_with(counts, kind="histogram")]) == []
    assert check_blocks([chart_with(counts + [{"data": [1, 2]}], kind="histogram")]) == [
        "0: a histogram chart takes 1 series"]
    assert check_blocks([chart_with([{"data": [0, 0]}], kind="histogram")]) == [
        "0: a histogram needs a count above zero"]
    assert check_blocks([chart_with([{"data": [4, -1]}], kind="histogram")]) == [
        "0: a histogram counts, so no negative values"]
    assert check_blocks([chart_with([{"data": [4, "12"]}], kind="histogram")]) == [
        "0.series.0: data must be numbers (null for a gap)"]


def test_range_needs_low_and_high_for_each_x():
    def window(low: list, high: list, now: list | None = None) -> dict:
        series: dict = {"name": "Delivery", "low": low, "high": high}
        if now is not None:
            series["now"] = now
        return {"type": "chart", "kind": "range", "x": ["Mon", "Tue"], "series": [series]}

    assert check_blocks([window([18, 19], [34, 36], [26, 31])]) == []
    assert check_blocks([window([18, 19], [34, 36])]) == []
    assert check_blocks([window([18], [34, 36])]) == ["0.series.0.low: low has 1 values but x has 2 labels"]
    assert check_blocks([{"type": "chart", "kind": "range", "x": ["Mon"], "series": [{"now": [26]}]}]) == [
        "0.series.0: a range needs low for each x"]
    assert check_blocks([window([18, 19], [34, 36], ["26", 31])]) == [
        "0.series.0.now: now must be numbers (null for none)"]
    assert check_blocks([window([40, 19], [34, 36])]) == ["0.series.0.0: low must not be above high"]
    assert check_blocks([window([18, None], [34, 36])]) == [
        "0.series.0.1: a window needs both low and high, or null for neither"]
    assert check_blocks([window([None, None], [None, None], [None, None])]) == [
        "0: chart needs at least one number"]
    two = {"type": "chart", "kind": "range", "x": ["Mon"],
           "series": [{"low": [18], "high": [34]}, {"low": [1], "high": [2]}]}
    assert check_blocks([two]) == ["0: a range chart takes 1 series"]


def test_range_accepts_points_form():
    points = {"type": "chart", "kind": "range", "unit": "min",
              "series": [{"name": "Delivery",
                          "points": [{"label": "Mon", "low": 18, "high": 34, "now": 26},
                                     {"label": "Tue", "low": 19, "high": 36, "now": 31}]}]}
    assert check_blocks([points]) == []
    assert check_blocks([{"type": "chart", "kind": "range",
                          "series": [{"points": [{"label": "Mon", "low": 40, "high": 30}]}]}]) == [
        "0.series.0.0: low must not be above high"]


def test_chart_tone_is_change_on_a_line_chart_only():
    rising = [{"name": "Close", "data": [1, 2]}]
    assert check_blocks([{**chart_with(rising), "tone": "change"}]) == []
    assert check_blocks([{**chart_with(rising), "tone": "green"}]) == ['0: tone can only be "change"']
    assert check_blocks([{**chart_with(rising), "tone": ["change"]}]) == ['0: tone can only be "change"']
    assert check_blocks([{**chart_with(rising, kind="bar"), "tone": "change"}]) == [
        '0: tone "change" is for a one-series line chart']
    two = [{"name": "A", "data": [1, 2]}, {"name": "B", "data": [2, 1]}]
    assert check_blocks([{**chart_with(two), "tone": "change"}]) == ['0: tone "change" is for a one-series line chart']


def test_chart_drawing_controls_are_checked_only_when_on():
    rising = [{"name": "Close", "data": [1, 2]}]
    assert check_blocks([{**chart_with(rising), "stepped": True, "height": 240}]) == []
    assert check_blocks([{**chart_with(rising, kind="bar"), "stepped": True}]) == [
        '0: stepped is for a line or combo chart']
    assert check_blocks([{**chart_with(rising, kind="bar"), "sortDesc": True}]) == []
    assert check_blocks([{**chart_with(rising, kind="hbar"), "sortDesc": True}]) == []
    assert check_blocks([{**chart_with(rising), "sortDesc": True}]) == ['0: sortDesc is for a bar or hbar chart']


def test_chart_controls_that_are_off_or_out_of_range_are_not_refused():
    # false or null means off, and the reader clamps height, so none of these costs the model a retry
    rising = [{"name": "Close", "data": [1, 2]}]
    for extra in ({"stepped": False}, {"stepped": None}, {"sortDesc": False}, {"height": 100}, {"height": 900},
                  {"height": "tall"}, {"kind": "bar", "stepped": False}, {"sortDesc": "no"}):
        assert check_blocks([{**chart_with(rising), **extra}]) == [], extra


def scatter(*series: dict) -> dict:
    return {"type": "chart", "kind": "scatter", "series": list(series)}


def test_scatter_points_need_a_number_on_both_scales():
    ok = scatter({"name": "Cars", "points": [{"x": 9, "y": 24.6}, {"x": 62, "y": None}]})
    assert check_blocks([ok]) == []
    assert check_blocks([{**ok, "tone": "change"}]) == ['0: tone "change" is for a one-series line chart']


def test_scatter_reports_the_point_that_cannot_be_placed():
    assert check_blocks([scatter({"points": [{"x": "9", "y": 1}]})]) == [
        "0.series.0.points.0: point needs a numeric x"]
    assert check_blocks([scatter({"points": [{"x": 9, "y": "1.2"}]})]) == [
        "0.series.0.points.0: point's y is a number, or null for unknown"]
    assert check_blocks([scatter({"points": [{"x": 9, "y": None}]})]) == [
        "0: scatter needs at least one point with a y"]
    assert check_blocks([scatter({"points": [{"x": 9}, "nope"]})]) == ["0.series.0.points.1: point is not an object"]


def test_scatter_takes_two_series_of_at_most_200_points():
    one = {"points": [{"x": 9, "y": 1}]}
    assert check_blocks([scatter(one, {"points": [{"x": 2, "y": 2}]})]) == []
    assert check_blocks([scatter(one, one, one)]) == ["0: a scatter chart takes 1-2 series"]
    assert check_blocks([scatter({"points": [{"x": i, "y": 1} for i in range(201)]})]) == [
        "0.series.0: a scatter series takes at most 200 points"]
    assert check_blocks([scatter({"points": "nope"})]) == ["0.series.0: series needs a points list"]
    assert check_blocks([{"type": "chart", "kind": "scatter"}]) == ["0: scatter needs 1-2 series with points"]


def waterfall(*series: dict) -> dict:
    return {"type": "chart", "kind": "waterfall", "series": list(series)}


def test_waterfall_points_are_steps_or_totals():
    bridge = waterfall({"points": [
        {"label": "Gross revenue", "value": 120, "total": True}, {"label": "Returns", "value": -8},
        {"label": "Card", "value": None}, {"label": "Net profit", "total": True}]})
    assert check_blocks([bridge]) == []
    assert check_blocks([{**bridge, "tone": "change"}]) == ['0: tone "change" is for a one-series line chart']


def test_waterfall_reports_a_point_it_cannot_read():
    assert check_blocks([waterfall({"points": [{"label": "Returns", "value": "8"}]})]) == [
        "0.series.0.points.0: point's value is a number, or null for unknown"]
    assert check_blocks([waterfall({"points": [{"label": "Card"}]})]) == [
        "0: waterfall needs at least one point with a value or a total"]
    assert check_blocks([waterfall({"points": [{"label": "x" * 41, "value": 1}]})]) == [
        "0.series.0.points.0: label is text of at most 40 characters"]
    assert check_blocks([waterfall({"points": ["nope"]})]) == [
        "0.series.0.points.0: point is not an object"]


def test_waterfall_is_one_series_of_points():
    one = {"points": [{"value": 1}]}
    assert check_blocks([waterfall(one)]) == []
    assert check_blocks([waterfall(one, one)]) == ["0: a waterfall chart takes 1 series"]
    assert check_blocks([waterfall({"points": 5})]) == ["0: series needs a points list"]
    assert check_blocks([{"type": "chart", "kind": "waterfall"}]) == ["0: waterfall needs 1 series with points"]


def test_kpi_trend_is_2_to_60_numbers():
    def kpis(trend: object) -> dict:
        return {"type": "kpis", "items": [{"label": "Close", "value": 3100},
                                          {"label": "NIFTY", "value": 1, "trend": trend}]}
    assert check_blocks([kpis([1, 2.5, 3])]) == []
    assert check_blocks([kpis(list(range(60)))]) == []
    bad = "0.items.1: trend must be a list of 2-60 numbers"
    for trend in ([1], list(range(61)), [1, "2"], [1, True], [1, None], [1, float("nan")], [1, float("inf")],
                  [1, 10**400], "1,2,3", {"a": 1}):
        assert check_blocks([kpis(trend)]) == [bad], trend


def test_stat_trend_is_checked_too():
    assert check_blocks([{"type": "stat", "label": "Saved", "value": 1, "trend": [1, 2]}]) == []
    assert check_blocks([{"type": "stat", "label": "Saved", "value": 1, "trend": [1]}]) == [
        "0: trend must be a list of 2-60 numbers"]


def test_a_previous_the_reader_cannot_use_costs_the_chip_not_the_board():
    # The reader draws no chip for a text, null or non-finite previous, so the check leaves it alone: same idea as
    # the chart controls that are off or out of range.
    figure = {"type": "stat", "label": "Close", "value": 80}
    for previous in (100, 80.5, None, "100", "n/a", "high", True, [1], float("nan"), float("inf"), 10**400):
        assert check_blocks([{**figure, "previous": previous}]) == [], previous


def test_invert_tone_is_accepted_on_a_kpi_and_a_stat():
    # Only `true` inverts the tone; anything else is drawn as no inversion, so it does not cost a retry.
    for item in ({"type": "kpis", "items": [{"label": "Churn", "value": 2.4, "invert_tone": True}]},
                 {"type": "stat", "label": "Churn", "value": 2.4, "invert_tone": False},
                 {"type": "stat", "label": "Churn", "value": 2.4, "invert_tone": "yes"},
                 {"type": "stat", "label": "Churn", "value": 2.4, "invert_tone": None},
                 {"type": "stat", "label": "Churn", "value": 2.4, "invert_tone": 0},
                 {"type": "kpis", "items": [{"label": "Churn", "value": 2.4, "invert_tone": None}]}):
        assert check_blocks([item]) == [], item


def test_a_change_too_large_for_a_chip_is_not_refused():
    # A chip prints one decimal; 1e308 has none. Both sides drop the chip and still draw the board.
    figure = {"type": "stat", "label": "Close", "value": 80, "change": 1e308}
    assert check_blocks([figure]) == []
    assert check_blocks([{"type": "kpis", "items": [{"label": "Close", "value": 80, "change": 1e308}]}]) == []


def test_row_and_grid_child_limits():
    stats = [{"type": "stat", "label": f"s{i}", "value": i} for i in range(7)]
    assert check_blocks([{"type": "row", "children": stats[:4]}]) == ["0: a row holds at most 3 children"]
    assert check_blocks([{"type": "grid", "children": stats}]) == ["0: a grid holds at most 6 children"]
    assert check_blocks([{"type": "row", "children": stats[:3]}, {"type": "grid", "children": stats[:6]}]) == []


def test_table_needs_columns_and_rows():
    assert check_blocks([{"type": "table", "rows": [["a"]]}]) == ["0: table needs columns"]
    assert check_blocks([{"type": "table", "columns": ["A"], "rows": []}]) == ["0: table needs rows"]


def test_table_row_wider_than_columns():
    table = {"type": "table", "columns": ["A", "B"], "rows": [["1", "2"], ["1", "2", "3"]]}
    assert check_blocks([table]) == ["0.rows.1: row has 3 cells, table has 2 columns"]


def test_table_limits():
    wide = {"type": "table", "columns": [f"c{i}" for i in range(9)], "rows": [["x"]]}
    assert check_blocks([wide]) == ["0: a table holds at most 8 columns"]


def test_structured_table_is_checked():
    good = {"type": "table", "filterable": True,
            "columns": [{"id": "shop", "label": "Shop"}, {"id": "spend", "label": "Spend", "kind": "currency"}],
            "rows": [{"cells": {"shop": {"text": "A"}, "spend": {"text": "1200", "value": 1200}}}],
            "aggregates": [{"column": "spend", "op": "sum"}]}
    assert check_blocks([good]) == []
    assert check_blocks([{**good, "page": 12}]) == ["0: page must be 1 to 10"]
    assert check_blocks([{**good, "columns": [{"id": "shop", "label": "Shop", "kind": "magic"}]}]) == [
        "0.columns.0: unknown column kind"]


def test_a_structured_table_with_bare_column_names_is_refused_on_both_sides():
    # The reader refuses `interactive` on this shape too, so a board can never hold a table the check would not store.
    bare = {"type": "table", "filterable": True, "interactive": True, "columns": ["A"], "rows": [["x"]]}
    assert check_blocks([bare]) == ["0.columns.0: column needs id and label"]


def test_a_repeated_column_id_is_refused_on_both_sides():
    # The reader refuses `interactive` on this shape too, so the two agree about what a board can hold.
    repeated = {"type": "table", "filterable": True, "interactive": True,
                "columns": [{"id": "a", "label": "A"}, {"id": "a", "label": "B"}], "rows": [{"a": "x"}]}
    assert check_blocks([repeated]) == ["0.columns.1: column id is missing or used twice"]


def test_interactive_on_a_plain_table_is_accepted_and_ignored():
    # The word belongs to the structured form. The reader drops it on a plain table, so the check accepts that table
    # and still checks it as the plain table it is: the check must never refuse what the reader draws.
    plain = {"type": "table", "interactive": True, "columns": ["A"], "rows": [["x"]]}
    assert check_blocks([plain]) == []
    assert check_blocks([{**plain, "rows": [["1", "2"]]}]) == [
        "0.rows.0: row has 2 cells, table has 1 columns"]
    structured = {"type": "table", "interactive": True, "columns": [{"id": "a", "label": "A"}],
                  "rows": [{"a": "x"}], "filterable": True}
    assert check_blocks([structured]) == []


def test_columns_hold_two_or_three_wide_blocks():
    chart = {"type": "chart", "kind": "line", "x": ["a", "b"], "series": [{"data": [1, 2]}]}
    table = {"type": "table", "columns": ["A"], "rows": [["x"]]}
    assert check_blocks([{"type": "columns", "children": [chart, table]}]) == []
    assert check_blocks([{"type": "columns", "children": [chart, table, chart, table]}]) == [
        "0: columns hold at most 3 children"]


def test_columns_cannot_hold_sections_or_columns():
    inner = {"type": "columns", "children": [{"type": "text", "text": "a"}]}
    section = {"type": "section", "title": "s", "children": [{"type": "text", "text": "b"}]}
    assert check_blocks([{"type": "columns", "children": [inner, section]}]) == [
        "0.children.0: columns can't hold columns or a section",
        "0.children.1: columns can't hold columns or a section",
    ]


def test_include_needs_an_id():
    assert check_blocks([{"type": "include", "id": "7f3a09bc"}]) == []
    problem = '0: include needs the id of a stored board, like "7f3a09bc"'
    assert check_blocks([{"type": "include", "id": "nope"}]) == [problem]


def test_list_needs_a_row_with_a_title():
    assert check_blocks([{"type": "list", "items": ["Third Wave", {"name": "Dyu"}]}]) == []
    assert check_blocks([{"type": "list", "items": [{"subtitle": "no title"}]}]) == [
        "0: list needs at least one item with a title"]
    assert check_blocks([{"type": "list"}]) == ["0: list needs at least one item with a title"]


def test_list_takes_bars_the_reader_skips():
    good = {"type": "list", "items": [{"title": "Rent", "bar": 62}, {"title": "Mubi", "bar": None}]}
    assert check_blocks([good]) == []
    # The reader draws no bar for these, so the board is still usable and the check must not refuse it.
    skipped = {"type": "list", "items": [
        {"title": "A", "bar": "62"}, {"title": "B", "bar": "34,500"}, {"title": "C", "bar": -3},
        {"title": "D", "bar": True}, {"title": "E", "bar": False}]}
    assert check_blocks([skipped]) == []


def test_progress_needs_title_value_and_a_goal_above_zero():
    assert check_blocks([{"type": "progress", "title": "Trip fund", "value": 5, "goal": 10}]) == []
    assert check_blocks([{"type": "progress", "value": 5, "goal": 10}]) == ["0: progress needs a title"]
    assert check_blocks([{"type": "progress", "title": "x", "value": "5", "goal": 10}]) == [
        "0: progress needs a numeric value"]
    assert check_blocks([{"type": "progress", "title": "x", "value": 5, "goal": 0}]) == [
        "0: progress needs a goal above 0"]


def test_streak_needs_a_count():
    assert check_blocks([{"type": "streak", "count": 3}]) == []
    assert check_blocks([{"type": "streak", "days": []}]) == ["0: streak needs a numeric count"]


def test_heatmap_needs_rows_cols_and_full_value_rows():
    good = {"type": "heatmap", "rows": ["JPM", "GS"], "cols": ["Q1", "Q2"], "values": [[4.1, -1.2], [7.5, None]]}
    assert check_blocks([good]) == []
    assert check_blocks([{"type": "heatmap", "rows": ["a"], "cols": [], "values": [[1]]}]) == [
        "0: heatmap needs rows, cols and values"]
    short = {**good, "values": [[4.1, -1.2], [7.5]]}
    assert check_blocks([short]) == ['0.values.1: row "GS" has 1 values, the heatmap has 2 columns']
    assert check_blocks([{**good, "values": [[None, None], [None, None]]}]) == ["0: heatmap needs at least one number"]


def test_flip_needs_a_card_with_front_and_back():
    assert check_blocks([{"type": "flip", "cards": [{"question": "Host?", "answer": "Nagoya"}]}]) == []
    assert check_blocks([{"type": "flip", "cards": [{"front": "only"}]}]) == [
        "0: flip needs at least one card with a front and a back"]


def test_story_needs_slides_with_titles():
    two = [{"title": "Sunlight is the fuel"}, {"title": "A smaller bill", "value": 20000, "unit": "₹"}]
    assert check_blocks([{"type": "story", "slides": two}]) == []
    assert check_blocks([{"type": "story", "slides": two[:1]}]) == ["0: story needs 2-12 slides"]
    many = [{"title": f"Slide {i}"} for i in range(13)]
    assert check_blocks([{"type": "story", "slides": many[:12]}]) == []
    assert check_blocks([{"type": "story", "slides": many}]) == ["0: story needs 2-12 slides"]
    assert check_blocks([{"type": "story", "slides": two + [{"text": "no title"}]}]) == [
        "0.slides.2: slide needs a title"]


def test_story_points_are_a_few_short_lines():
    def problems(points):
        return check_blocks([{"type": "story", "slides": [{"title": "Why now", "points": points}, {"title": "End"}]}])

    assert problems(["Panels cost half", {"title": "Pune", "text": "opens in March"}]) == []
    for wrong in ([], ["a"] * 7, "Cheaper", ["Fine", 7], [{}]):
        assert problems(wrong) == ["0.slides.0: points is 1-6 short lines"]
    assert problems(["x" * 111]) == ["0.slides.0: a point is at most 110 characters: one short line"]


def test_story_slide_holds_one_or_two_other_blocks():
    chart = {"type": "chart", "kind": "bar", "x": ["A", "B"], "series": [{"name": "S", "data": [1, 2]}]}
    text = {"type": "text", "text": "Hello"}
    slides = [{"title": "First"}, {"title": "Second", "children": [chart, text]}]
    assert check_blocks([{"type": "story", "slides": slides}]) == []
    # The blocks inside are checked as any block is, and say where they sit.
    broken = [{"title": "First"}, {"title": "Second", "children": [{"type": "text"}]}]
    assert check_blocks([{"type": "story", "slides": broken}]) == ["0.slides.1.children.0: text needs text"]
    for children in ([], [text, text, text], "chart"):
        wrong = [{"title": "First"}, {"title": "Second", "children": children}]
        assert check_blocks([{"type": "story", "slides": wrong}]) == ["0.slides.1: children is 1-2 blocks"]
    named = [{"title": "First"}, {"title": "Second", "blocks": [text]}]
    assert check_blocks([{"type": "story", "slides": named}]) == ["0.slides.1: a slide's blocks go in children"]
    # With blocks, a slide's picture fields are not read, so a wrong kind beside them is no problem.
    both = [{"title": "First"}, {"title": "Second", "kind": "video", "children": [text]}]
    assert check_blocks([{"type": "story", "slides": both}]) == []


def test_story_slide_takes_no_story_and_no_tabs():
    inner = {"type": "story", "slides": [{"title": "A"}, {"title": "B"}]}
    tabs = {"type": "tabs", "tabs": [{"label": "A", "children": [{"type": "text", "text": "x"}]},
                                     {"label": "B", "children": [{"type": "text", "text": "y"}]}]}
    slides = [{"title": "First", "children": [inner]}, {"title": "Second", "children": [tabs]}]
    assert check_blocks([{"type": "story", "slides": slides}]) == [
        "0.slides.0.children.0: a story can't sit inside a story",
        "0.slides.1.children.0: tabs go at the top level only"]


def test_story_transition_is_a_known_one():
    two = [{"title": "First"}, {"title": "Second"}]
    for transition in ("slide", "fade", "zoom"):
        assert check_blocks([{"type": "story", "transition": transition, "slides": two}]) == []
    assert check_blocks([{"type": "story", "transition": "spin", "slides": two}]) == [
        "0: transition is one of slide, fade, zoom"]


def test_story_words_stay_short():
    fits = {"title": "t" * 60, "text": "  " + "w" * 160 + "  "}
    assert check_blocks([{"type": "story", "slides": [fits, fits]}]) == []
    long = [fits, {"title": "t" * 61}, {"title": "A", "text": "w" * 161}]
    assert check_blocks([{"type": "story", "slides": long}]) == [
        "0.slides.1: title is at most 60 characters",
        "0.slides.2: text is at most 160 characters: one or two short sentences"]


@pytest.mark.parametrize("picture, why", [
    ({"kind": "figure", "value": "lots"}, "figure needs value: a number"),
    ({"kind": "bars", "items": [{"label": "A", "value": 1}]}, "bars needs 2-6 items, each {label, value: 0 or more}"),
    ({"kind": "bars", "items": [{"label": "A", "value": 1}, {"label": "B", "value": -2}]},
     "bars needs 2-6 items, each {label, value: 0 or more}"),
    ({"kind": "line", "data": [1, 2]}, "line needs data: 3-24 numbers"),
    ({"kind": "line", "data": [1, 2, 3], "x": ["a", "b"]}, "x needs one label per number in data"),
    ({"kind": "flow", "stops": ["Sun"]}, "flow needs stops: 2-5 names in order"),
    ({"kind": "figure", "value": float("inf")}, "figure needs value: a number"),
    ({"kind": "figure", "value": 10**400}, "figure needs value: a number"),
    ({"kind": "line", "data": [1, float("nan"), 3]}, "line needs data: 3-24 numbers"),
    ({"kind": "line", "data": [-1e308, 1e308, 0]}, "line needs data: 3-24 numbers"),
    ({"kind": "bars", "items": [{"label": "A", "value": 1}, {"label": "B", "value": float("inf")}]},
     "bars needs 2-6 items, each {label, value: 0 or more}"),
    ({"kind": "photo", "image": "http://a/x.jpg"}, "photo needs image: an https URL a tool returned"),
    ({"kind": "video"}, "kind is one of figure, bars, line, flow, photo, icon (or leave it out for words only)"),
    ({"button": {"label": "Go"}}, "button needs label and run"),
    ({"button": {"label": "Go", "run": "/reset"}},
     "a button's message can't start with / @ or ! or carry @-references"),
])
def test_story_pictures_need_what_their_kind_draws(picture, why):
    slides = [{"title": "First"}, {"title": "Second", **picture}]
    assert check_blocks([{"type": "story", "slides": slides}]) == [f"0.slides.1: {why}"]


def test_story_icon_is_one_of_the_catalogs():
    slides = [{"title": "First", "kind": "icon", "icon": "sun"}, {"title": "Second", "icon": "rocket"}]
    problems = check_blocks([{"type": "story", "slides": slides}])
    assert len(problems) == 1
    assert problems[0].startswith("0.slides.1: icon is one of: alert, bed, bell")
    # Written exactly, as the web side matches it: a padded name is not one.
    padded = [{"title": "First"}, {"title": "Second", "icon": " sun"}]
    assert len(check_blocks([{"type": "story", "slides": padded}])) == 1


def test_story_reads_the_kind_from_the_fields_when_it_is_left_out():
    slides = [
        {"title": "A figure", "value": 4, "unit": "kW"},
        {"title": "Bars", "items": [{"label": "A", "value": 1}, {"label": "B", "value": 2}]},
        {"title": "A line", "data": [1, 2, 3]},
        {"title": "A flow", "stops": ["Sun", {"label": "Panel"}, "Home"]},
        {"title": "Another word for kind", "show": " Figure ", "value": 9},
    ]
    assert check_blocks([{"type": "story", "slides": slides}]) == []
    assert check_blocks([{"type": "story", "slides": slides + [{"title": "Bars", "items": [{"label": "A"}]}]}]) == [
        "0.slides.5: bars needs 2-6 items, each {label, value: 0 or more}"]


RACE = {"type": "motion", "kind": "race", "unit": "cups", "items": ["North", "South"],
        "frames": [{"label": "Jan", "values": [120, 90]}, {"label": "Feb", "values": [130, 150]}]}
BUBBLES = {"type": "motion", "kind": "bubbles", "x": {"label": "Price", "unit": "₹"}, "y": {"label": "Rating"},
           "items": ["North", "South"],
           "frames": [{"label": 2023, "values": [[120, 3.9, 200], [90, 4.2]]},
                      {"label": 2024, "values": [[130, 4.1, 260], None]}]}


def test_motion_takes_a_race_and_bubbles():
    assert check_blocks([RACE]) == []
    assert check_blocks([BUBBLES]) == []
    # The kind is read from the values when it is left out.
    assert check_blocks([{k: v for k, v in RACE.items() if k != "kind"}]) == []
    assert check_blocks([{k: v for k, v in BUBBLES.items() if k != "kind"}]) == []


@pytest.mark.parametrize("change, why", [
    ({"kind": "pie"}, "0: motion needs kind: lines, race, bubbles, donut or stack"),
    ({"items": ["Only"]}, "0: motion needs items: 2-12 names of at most 30 characters"),
    ({"items": ["Same", "Same"]}, "0: every item needs its own name"),
    ({"frames": RACE["frames"][:1]}, "0: motion needs frames: 2-40, in time order"),
    ({"frames": [{"label": "Jan", "values": [1]}, RACE["frames"][1]]},
     "0.frames.0: values needs 2: one per item, in the items' order"),
    ({"frames": [{"values": [1, 2]}, RACE["frames"][1]]},
     '0.frames.0: a frame needs a label: its point in time, like "2015"'),
    ({"frames": [RACE["frames"][0], {"label": "Feb", "values": [1, -2]}]},
     "0.frames.1: each value is a number, 0 or more, or null when it has no reading (values below 0: kind lines)"),
    ({"frames": [RACE["frames"][0], {"label": "Feb", "values": [1, float("inf")]}]},
     "0.frames.1: each value is a number, 0 or more, or null when it has no reading (values below 0: kind lines)"),
])
def test_motion_race_says_what_is_wrong(change, why):
    assert check_blocks([{**RACE, **change}]) == [why]


@pytest.mark.parametrize("kind", ["donut", "stack"])
def test_motion_takes_a_donut_and_stacked_bars(kind):
    assert check_blocks([{**RACE, "kind": kind}]) == []
    assert check_blocks([{**RACE, "kind": kind, "items": ["Only"]}]) == [
        "0: motion needs items: 2-8 names of at most 30 characters"]
    below = [RACE["frames"][0], {"label": "Feb", "values": [1, -2]}]
    assert check_blocks([{**RACE, "kind": kind, "frames": below}]) == [
        "0.frames.1: each value is a number, 0 or more, or null when it has no reading (values below 0: kind lines)"]


LINES = {"type": "motion", "kind": "lines", "unit": "°C", "items": ["Shimla"],
         "frames": [{"label": "Jan", "values": [-2.5]}, {"label": "Feb", "values": [None]},
                    {"label": "Mar", "values": [9]}]}


def test_motion_takes_lines_one_alone_and_below_zero():
    assert check_blocks([LINES]) == []
    eight = [f"Line {i}" for i in range(8)]
    frames = [{"label": "a", "values": list(range(8))}, {"label": "b", "values": list(range(8))}]
    assert check_blocks([{"type": "motion", "kind": "lines", "items": eight, "frames": frames}]) == []


@pytest.mark.parametrize("change, why", [
    ({"items": []}, "0: motion needs items: 1-8 names of at most 30 characters"),
    ({"items": [f"Line {i}" for i in range(9)]}, "0: motion needs items: 1-8 names of at most 30 characters"),
    ({"frames": [LINES["frames"][0], {"label": "Feb", "values": ["9"]}]},
     "0.frames.1: each value is a number, or null when it has no reading"),
    ({"frames": [LINES["frames"][0], {"label": "Feb", "values": [float("nan")]}]},
     "0.frames.1: each value is a number, or null when it has no reading"),
])
def test_motion_lines_say_what_is_wrong(change, why):
    assert check_blocks([{**LINES, **change}]) == [why]


@pytest.mark.parametrize("change, why", [
    ({"x": None}, "0: bubbles needs x and y: {label, unit}, what each axis measures"),
    ({"frames": [BUBBLES["frames"][0], {"label": 2024, "values": [[1], [2, 3]]}]},
     "0.frames.1: each bubble is [x, y, size] (size optional), or null when it has no reading"),
    ({"frames": [BUBBLES["frames"][0], {"label": 2024, "values": [[1, 2, -3], [2, 3]]}]},
     "0.frames.1: a bubble's size is 0 or more"),
    ({"x": {"label": "Income", "log": True},
      "frames": [BUBBLES["frames"][0], {"label": 2024, "values": [[0, 2], [2, 3]]}]},
     "0.frames.1: x must be more than 0 on a log axis"),
])
def test_motion_bubbles_say_what_is_wrong(change, why):
    assert check_blocks([{**BUBBLES, **change}]) == [why]


NOTES = {"type": "notes", "title": "First principles", "intro": "Most people copy.",
         "sections": [{"title": "Copying", "text": "It is fast.", "rule": "Check the reasons."},
                      {"title": "Reasoning", "text": "Start from facts.\n\nThen build up.",
                       "children": [{"type": "callout", "text": "Facts first."}]}]}


def test_notes_takes_sections_with_a_rule_and_a_figure():
    assert check_blocks([NOTES]) == []
    # Long prose is cut on the page, never refused: the model would have to write the whole note again.
    long = {**NOTES["sections"][0], "text": "word " * 600}
    assert check_blocks([{**NOTES, "sections": [long, NOTES["sections"][1]]}]) == []
    # A book's cover: a line under the title and one picture.
    cover = {"type": "image", "url": "https://x.example/a.jpg"}
    assert check_blocks([{**NOTES, "by": "A short guide", "cover": cover}]) == []
    # A blank line under the title is simply left out, as the web side leaves it out.
    assert check_blocks([{**NOTES, "by": ""}]) == []


@pytest.mark.parametrize("change, why", [
    ({"title": " "}, "0: notes needs a title"),
    ({"sections": NOTES["sections"][:1]}, "0: notes needs 2-8 sections"),
    ({"sections": [NOTES["sections"][0], {"title": "Facts"}]}, "0.sections.1: a section needs text: its prose"),
    ({"sections": [NOTES["sections"][0], {"text": "No title."}]}, "0.sections.1: a section needs a title"),
    ({"sections": [NOTES["sections"][0], {"title": "A", "text": "B", "rule": 7}]},
     "0.sections.1: rule is one sentence to remember"),
    ({"sections": [NOTES["sections"][0], {"title": "A", "text": "B", "children": {"type": "flow"}}]},
     "0.sections.1: children is a list of 1-3 blocks: the figures"),
    # A number is no prose, and a figure under another name would go unchecked (review 4).
    ({"sections": [NOTES["sections"][0], {"title": "A", "text": 7}]}, "0.sections.1: a section needs text: its prose"),
    ({"sections": [NOTES["sections"][0], {"title": "A", "text": "B", "figure": {"type": "story"}}]},
     "0.sections.1: a section's figures go in children: a list of 1-3 blocks"),
    # A figure is checked as any block is, and is never a story or another note.
    ({"sections": [NOTES["sections"][0], {"title": "A", "text": "B", "children": [{"type": "callout"}]}]},
     "0.sections.1.children.0: callout needs text"),
    ({"sections": [NOTES["sections"][0], {"title": "A", "text": "B", "children": [NOTES]}]},
     "0.sections.1.children.0: a figure can't be a story or notes"),
    ({"sections": [NOTES["sections"][0],
                   {"title": "A", "text": "B", "children": [{"type": "row", "children": [NOTES]}]}]},
     "0.sections.1.children.0: a figure can't be a story or notes"),
    # The cover: one picture, checked as any block is, and a short line under the title.
    ({"cover": {"type": "table", "columns": ["A"], "rows": [["1"]]}}, "0: cover is one block: an image or a drawing"),
    ({"cover": [{"type": "image", "url": "https://x.example/a.jpg"}]}, "0: cover is one block: an image or a drawing"),
    ({"cover": {"type": "image"}}, "0.cover: image needs an https url"),
    ({"by": 7}, "0: by is a short line under the title"),
])
def test_notes_say_what_is_wrong(change, why):
    assert check_blocks([{**NOTES, **change}]) == [why]


SVG = ('<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg">'
       '<circle cx="5" cy="5" r="4" fill="currentColor"/></svg>')


def test_drawing_takes_a_plain_svg_that_may_move():
    assert check_blocks([{"type": "drawing", "svg": SVG, "caption": "A dot"}]) == []
    moving = SVG.replace("/></svg>", '><animate attributeName="r" values="3;4;3" dur="2s" repeatCount="indefinite"/>'
                         "</circle><style>@keyframes a { to { opacity: 0 } }</style>"
                         '<rect width="4" height="4" fill="url(#g)"/><use href="#g"/></svg>')
    assert check_blocks([{"type": "drawing", "svg": moving}]) == []


@pytest.mark.parametrize("svg, why", [
    (None, "drawing needs svg: one <svg viewBox=...>...</svg>"),
    ("<div>hi</div>", "drawing needs svg: one <svg viewBox=...>...</svg>"),
    ('<svg><circle r="4"/></svg>', 'svg needs a viewBox of four numbers, like viewBox="0 0 400 240"'),
    ('<svg viewBox="0 0 9 9"><script>alert(1)</script></svg>', "no <script>: a drawing runs no code"),
    ('<svg viewBox="0 0 9 9"><SCRIPT>alert(1)</SCRIPT></svg>', "no <script>: a drawing runs no code"),
    ('<svg viewBox="0 0 9 9" onload="alert(1)"></svg>', "no event handlers (onclick, onload ...)"),
    ('<svg viewBox="0 0 9 9"><foreignObject><b>x</b></foreignObject></svg>',
     "no <foreignObject>: draw with shapes and <text>"),
    ('<svg viewBox="0 0 9 9"><image href="https://x.example/a.png"/></svg>',
     "no <image> or other outside content: draw with shapes"),
    ('<svg viewBox="0 0 9 9"><a href="javascript:alert(1)"><circle r="4"/></a></svg>', "no javascript: links"),
    ('<svg viewBox="0 0 9 9"><use href="https://x.example/a.svg#b"/></svg>',
     "href may only point inside the drawing: #id"),
    ('<svg viewBox="0 0 9 9"><use xlink:href="//x.example/a.svg#b"/></svg>',
     "href may only point inside the drawing: #id"),
    ('<svg viewBox="0 0 9 9"><rect fill="url(https://x.example/a)"/></svg>',
     "url(...) may only point inside the drawing: url(#id)"),
    ('<svg viewBox="0 0 9 9"><style>@import "https://x.example/a.css";</style></svg>',
     "no @import: nothing is loaded from outside"),
    ('<!DOCTYPE svg [<!ENTITY a "aaaa">]><svg viewBox="0 0 9 9"></svg>',
     "drawing needs svg: one <svg viewBox=...>...</svg>"),
    ('<svg viewBox="0 0 9 9"><!ENTITY a "aaaa"></svg>', "no DOCTYPE or ENTITY: start with <svg"),
    ('<svg viewBox="0 0 9 9">' + "<circle/>" * 3000 + "</svg>", "svg is at most 20000 characters: draw it simpler"),
])
def test_drawing_refuses_code_and_anything_from_outside(svg, why):
    assert check_blocks([{"type": "drawing", "svg": svg}]) == [f"0.svg: {why}"]


def test_drawing_must_be_well_formed():
    [problem] = check_blocks([{"type": "drawing", "svg": '<svg viewBox="0 0 9 9"><circle></svg>'}])
    assert problem.startswith("0.svg: svg is not well-formed: ")
    # A caption that runs long is shown cut, not refused: a refusal would cost the whole drawing again.
    assert check_blocks([{"type": "drawing", "svg": SVG, "caption": "x" * 400}]) == []
    assert check_blocks([{"type": "drawing", "svg": SVG, "caption": 7}]) == ["0.caption: caption is text"]


def test_story_slide_holds_motion_and_a_drawing():
    slides = [{"title": "How it moved", "children": [RACE]},
              {"title": "How it works", "children": [{"type": "drawing", "svg": SVG}]}]
    assert check_blocks([{"type": "story", "slides": slides}]) == []


def test_flip_sides_stay_short():
    fits = {"front": "q" * 120, "back": "a" * 240}
    assert check_blocks([{"type": "flip", "cards": [fits, {"question": "  " + "q" * 120 + "  ", "answer": "a"}]}]) == []
    assert check_blocks([{"type": "flip", "cards": [fits, {"front": "q" * 121, "back": "a"},
                                                    {"question": "q", "answer": "a" * 241}, {"front": "only"}]}]) == [
        "0.cards.1: front is at most 120 characters: a short question",
        "0.cards.2: back is at most 240 characters: a short answer"]


def test_small_atoms():
    assert check_blocks([{"type": "badge", "text": "New"}, {"type": "link", "url": "https://www.irctc.co.in"},
                         {"type": "image", "url": "https://x.example/a.jpg"},
                         {"type": "bar", "label": "Packed", "value": 6, "max": 9}]) == []
    # A null value is a figure nobody knows: the bar keeps its place and reads "no data", so it isn't a refusal.
    assert check_blocks([{"type": "bar", "label": "Spent", "value": None, "max": 500}]) == []
    assert check_blocks([{"type": "badge"}, {"type": "link", "url": "javascript:alert(1)"},
                         {"type": "image", "url": "http://x.example/a.jpg"}, {"type": "bar", "label": "x"}]) == [
        "0: badge needs text", "1: link needs an https url", "2: image needs an https url",
        "3: bar needs a label and a numeric value"]


def test_actions_need_one_to_three_buttons_with_label_and_run():
    assert check_blocks([{"type": "actions", "items": [{"label": "Analyze", "run": "Analyze TCS"}]}]) == []
    assert check_blocks([{"type": "actions", "items": []}]) == ["0: actions needs 1-3 items"]
    four = [{"label": f"b{i}", "run": "go"} for i in range(4)]
    assert check_blocks([{"type": "actions", "items": four}]) == ["0: actions needs 1-3 items"]
    assert check_blocks([{"type": "actions", "items": [{"label": "Go"}]}]) == ["0.items.0: button needs label and run"]


def test_button_needs_a_label_and_run_or_an_https_url():
    assert check_blocks([{"type": "button", "label": "Plan", "run": "Plan day 2"},
                         {"type": "button", "label": "Book", "url": "https://www.irctc.co.in"}]) == []
    broken = [{"type": "button", "run": "x"}, {"type": "button", "label": "Go", "url": "http://x.example"}]
    assert check_blocks(broken) == ["0: button needs a label", "1: button needs run or an https url"]


def test_tiles_need_two_to_eight_titled_cards():
    tile = {"title": "Kyoto", "ask": "Plan Kyoto"}
    assert check_blocks([{"type": "tiles", "items": [tile, {"title": "Nara", "run": "Plan Nara"}]}]) == []
    assert check_blocks([{"type": "tiles", "items": [tile]}]) == ["0: tiles needs 2-8 items"]
    assert check_blocks([{"type": "tiles", "items": [tile] * 9}]) == ["0: tiles needs 2-8 items"]
    assert check_blocks([{"type": "tiles", "items": [tile, {"title": "Nara"}, {"ask": "x"}]}]) == [
        "0.items.2: tile needs a title"]


def test_tiles_allow_informational_cards_without_actions():
    """Passive tiles are valid alongside interactive tiles."""
    board = [{"type": "tiles", "items": [
        {"title": "Scenic drive", "subtitle": "Explore the Hudson Valley"},
        {"title": "Village stroll", "subtitle": "Browse local shops"},
        {"title": "Plan dinner", "ask": "Suggest dinner options"},
    ]}]
    assert check_blocks(board) == []


def test_tiles_take_option_fields():
    """An option card: a short figure, the words under it, up to three facts, a badge, and one pick."""
    plain = {"title": "Matheran", "run": "Plan Matheran"}
    option = {"title": "Lonavala", "value": "₹4,200", "value_label": "per night", "badge": "My pick", "pick": True,
              "facts": [{"label": "Drive", "value": "2 h"}, {"label": "Cost", "value": 9000}], "run": "Plan Lonavala"}
    assert check_blocks([{"type": "tiles", "items": [option, plain]}]) == []
    assert check_blocks([{"type": "tiles", "items": [{"title": "A", "value": 4.6, "facts": []}, plain]}]) == []


def test_tiles_are_not_refused_for_option_fields_the_app_repairs():
    """The app reads an option card's fields leniently (a blank is no field, a fact may be a pair, the first three
    facts and the first pick are kept), so none of these sends the whole board back to the model."""
    plain = {"title": "Matheran"}

    def problems(item: dict) -> list[str]:
        return check_blocks([{"type": "tiles", "items": [{"title": "Lonavala", **item}, plain]}])

    assert problems({"badge": "", "value": "", "value_label": ""}) == []
    pairs = [["Drive", "2 h"], {"name": "Stay", "value": "Cottage"}, {"label": "Cost", "text": "₹9,000"}]
    assert problems({"facts": pairs}) == []
    assert problems({"facts": [{"label": str(n), "value": n} for n in range(4)]}) == []
    assert problems({"facts": {"Stay": "Cottage"}}) == []
    assert problems({"facts": [{"label": "Stay"}, "nonsense"]}) == []
    assert problems({"value": {"amount": 4200}, "badge": ["New"], "value_label": True}) == []
    two_picks = [{"title": "A", "pick": True}, {"title": "B", "pick": True}, {"title": "C"}]
    assert check_blocks([{"type": "tiles", "items": two_picks}]) == []


def test_checklist_needs_1_to_40_items_with_text():
    assert check_blocks([{"type": "checklist", "items": ["Passport", {"text": "Jacket", "group": "Clothes"}]}]) == []
    assert check_blocks([{"type": "checklist", "items": []}]) == ["0: checklist needs 1-40 items"]
    assert check_blocks([{"type": "checklist", "items": ["x"] * 41}]) == ["0: checklist needs 1-40 items"]
    assert check_blocks([{"type": "checklist", "items": ["ok", {"group": "Clothes"}, " "]}]) == [
        "0.items.1: item needs text", "0.items.2: item needs text"]


LOAN = {"type": "calculator", "inputs": [{"id": "p", "label": "Loan", "min": 0, "max": 100, "value": 40}],
        "outputs": [{"label": "EMI", "formula": "emi(p, 8.5, 20)"}]}


def test_calculator_needs_usable_inputs():
    assert check_blocks([LOAN]) == []
    assert check_blocks([{**LOAN, "inputs": []}]) == ["0: calculator needs 1-6 inputs"]
    bad = [{"id": "emi"}, {"id": "a.b"}, {"id": "x", "min": 5, "max": 5}, {"id": "p"}, {"id": "p"}]
    assert check_blocks([{**LOAN, "inputs": bad}]) == [
        "0.inputs.0: input id \"emi\" is a helper's name",
        '0.inputs.1: input needs an id like "p" or "rate"',
        "0.inputs.2: input's max must be above its min",
        '0.inputs.4: input id "p" is used twice',
    ]


def test_calculator_outputs_need_label_and_formula():
    assert check_blocks([{**LOAN, "outputs": [{"label": "EMI"}]}]) == [
        "0.outputs.0: output needs a label and a formula"]
    assert check_blocks([{**LOAN, "outputs": [{"label": "x", "formula": "p"}] * 7}]) == [
        "0: a calculator shows at most 6 outputs"]


FORM = {"type": "form", "id": "trip", "title": "Weekend", "fields": [
    {"id": "where", "kind": "select", "label": "Where", "options": ["Hills", "Beach"]},
    {"id": "spend", "kind": "slider", "label": "Budget", "min": 5, "max": 30},
    {"id": "notes", "kind": "text", "label": "Notes"}]}


def test_form_needs_fields_it_can_draw():
    assert check_blocks([FORM]) == []
    assert check_blocks([{**FORM, "fields": []}]) == ["0: form needs 1-12 fields"]
    bad = [{"id": "a", "kind": "date"}, {"kind": "text"}, {"id": "r", "kind": "radio", "options": []},
           {"id": "s", "kind": "slider", "min": 5, "max": 5}, {"id": "t", "kind": "text"}, {"id": "t", "kind": "text"}]
    assert check_blocks([{**FORM, "fields": bad}]) == [
        '0.fields.0: field kind "date" isn\'t one of select, radio, checkbox, slider, text',
        "0.fields.1: field needs an id",
        "0.fields.2: radio needs options",
        "0.fields.3: slider needs min below max",
        '0.fields.5: field id "t" is used twice',
    ]


TEXT = {"type": "text", "text": "x"}


def tabs_of(*tabs: dict) -> dict:
    return {"type": "tabs", "tabs": list(tabs)}


def test_tabs_hold_two_to_six_labelled_tabs_of_blocks():
    one, two = {"label": "Overview", "children": [TEXT]}, {"label": "Risks", "children": [TEXT]}
    assert check_blocks([tabs_of(one, two)]) == []
    assert check_blocks([tabs_of(one)]) == ["0: tabs needs 2-6 tabs"]
    assert check_blocks([tabs_of(*[one] * 7)]) == ["0: tabs needs 2-6 tabs"]
    assert check_blocks([{"type": "tabs"}]) == ["0: tabs needs 2-6 tabs"]
    bad = [{"children": [TEXT]}, {"label": "x" * 31, "children": [TEXT]}, {"label": "Empty", "children": []}, "tab"]
    assert check_blocks([tabs_of(one, *bad)]) == [
        "0.tabs.1: tab needs a label",
        "0.tabs.2: a tab's label is at most 30 characters",
        "0.tabs.3: tab needs children",
        "0.tabs.4: tab is not an object",
    ]


def test_a_tab_may_carry_a_count_badge():
    one, two = {"label": "Bills", "children": [TEXT], "badge": 4}, {"label": "Done", "children": [TEXT]}
    assert check_blocks([tabs_of(one, two)]) == []
    for bad in (0, -1, 1000, 2.5, "4", True):
        assert check_blocks([tabs_of({**one, "badge": bad}, two)]) == [
            "0.tabs.0: a tab's badge is a whole number from 1 to 999"], bad


def test_a_tab_holds_any_blocks_read_as_if_at_the_top_level():
    columns = {"type": "columns", "children": [TEXT, TEXT]}
    section = {"type": "section", "title": "S", "children": [{"type": "row", "children": [TEXT, TEXT]}]}
    tab = {"label": "A", "children": [columns, section, {"type": "grid", "children": [TEXT, TEXT]}]}
    assert check_blocks([tabs_of(tab, {"label": "B", "children": [TEXT, {"type": "text"}]})]) == [
        "0.tabs.1.children.1: text needs text"]


def test_tabs_sit_at_the_top_level_only():
    tabs = tabs_of({"label": "A", "children": [TEXT]}, {"label": "B", "children": [TEXT]})
    assert check_blocks([{"type": "section", "title": "S", "children": [tabs]}]) == [
        "0.children.0: tabs go at the top level only"]
    assert check_blocks([tabs_of({"label": "A", "children": [tabs]}, {"label": "B", "children": [TEXT]})]) == [
        "0.tabs.0.children.0: tabs go at the top level only"]


EMI_CHART = {"kind": "line", "x": {"name": "y", "from": 0, "to": "n", "step": 1},
             "series": [{"name": "Balance", "formula": "balance(p, r, n, y)"}]}


def test_calculator_chart_is_checked_when_present():
    loan = {**LOAN, "inputs": [*LOAN["inputs"], {"id": "n", "min": 5, "max": 30, "value": 20}]}
    assert check_blocks([{**loan, "chart": EMI_CHART}]) == []
    labelled = {**EMI_CHART, "kind": "area", "x": {**EMI_CHART["x"], "label": "Y{y}"}}
    assert check_blocks([{**loan, "chart": labelled}]) == []
    assert check_blocks([{**loan, "chart": "line"}]) == ["0.chart: chart must be an object"]
    assert check_blocks([{**loan, "chart": {**EMI_CHART, "kind": "pie"}}]) == [
        "0.chart: chart kind is line, area or bar"]
    assert check_blocks([{**loan, "chart": {**EMI_CHART, "series": []}}]) == ["0.chart: chart needs 1-3 series"]
    assert check_blocks([{**loan, "chart": {**EMI_CHART, "series": EMI_CHART["series"] * 4}}]) == [
        "0.chart: chart needs 1-3 series"]
    assert check_blocks([{**loan, "chart": {**EMI_CHART, "series": [{"name": "B"}, {"formula": "y"}]}}]) == [
        "0.chart.series.0: series needs a name and a formula",
        "0.chart.series.1: series needs a name and a formula",
    ]


def test_calculator_chart_x_needs_a_free_name_and_a_range():
    loan = {**LOAN, "inputs": [*LOAN["inputs"], {"id": "n", "min": 5, "max": 30, "value": 20}]}

    def x_problems(x: object) -> list[str]:
        return check_blocks([{**loan, "chart": {**EMI_CHART, "x": x}}])

    assert x_problems(None) == ['0.chart.x: x needs a name like "y"']
    assert x_problems({"name": "a b", "from": 0, "to": 1, "step": 1}) == ['0.chart.x: x needs a name like "y"']
    assert x_problems({"name": "n", "from": 0, "to": 1, "step": 1}) == ["0.chart.x: x name \"n\" is an input's id"]
    assert x_problems({"name": "balance", "from": 0, "to": 1, "step": 1}) == [
        "0.chart.x: x name \"balance\" is a helper's name"]
    assert x_problems({"name": "y", "from": 0, "to": "n"}) == [
        "0.chart.x: x needs from, to and step (numbers or formulas)"]
    assert x_problems({"name": "y", "from": 0, "to": " ", "step": True}) == [
        "0.chart.x: x needs from, to and step (numbers or formulas)"]


def test_calculator_chart_x_label_puts_the_value_where_x_is_named():
    loan = {**LOAN, "inputs": [*LOAN["inputs"], {"id": "n", "min": 5, "max": 30, "value": 20}]}

    def label_problems(label: str) -> list[str]:
        return check_blocks([{**loan, "chart": {**EMI_CHART, "x": {**EMI_CHART["x"], "name": "d", "label": label}}}])

    assert label_problems("Night {d}") == []
    assert label_problems("Night") == []
    assert label_problems("Night {y}") == ["0.chart.x: label uses {y} but x is named d; write {d}"]
    assert label_problems("{d} of {n}, {total}") == ["0.chart.x: label uses {n}, {total} but x is named d; write {d}"]


def test_new_helpers_cannot_be_input_ids():
    for name in ("balance", "principal_paid", "interest_paid", "sip_value"):
        assert check_blocks([{**LOAN, "inputs": [{"id": name}]}]) == [
            f"0.inputs.0: input id \"{name}\" is a helper's name"]


def test_formula_helpers_match_the_web_side():
    source = (ROOT / "web" / "src" / "lib" / "formula.ts").read_text(encoding="utf-8")
    found = re.search(r"const HELPERS[^{]*\{(.*?)\};", source, re.DOTALL)
    assert found, "formula.ts has no HELPERS table"
    block = found.group(1)
    assert sorted(re.findall(r"(\w+): \[", block)) == sorted(FORMULA_HELPERS)


# --- size and depth (a board can't grow without bound) -------------------------------------------------------------

TEXT = {"type": "text", "text": "hi"}


def nested_rows(depth: int) -> dict:
    """`depth` rows, each holding the next; the innermost holds a text."""
    block: dict = TEXT
    for _ in range(depth):
        block = {"type": "row", "children": [block]}
    return block


def test_at_most_40_blocks_at_the_top_level():
    assert check_blocks([TEXT] * 40) == []
    assert check_blocks([TEXT] * 41) == ["blocks: too many blocks (max 40)"]


def test_containers_nest_at_most_8_deep():
    assert check_blocks([nested_rows(8)]) == []
    path = ".".join(["0"] + ["children.0"] * 8)
    assert check_blocks([nested_rows(9)]) == [f"{path}: nested too deep (max 8)"]


def test_tabs_count_as_a_level():
    tabs = {"type": "tabs", "tabs": [{"label": "A", "children": [nested_rows(8)]}, {"label": "B", "children": [TEXT]}]}
    path = "0.tabs.0.children.0" + ".children.0" * 7
    assert check_blocks([tabs]) == [f"{path}: nested too deep (max 8)"]


def test_600_nested_rows_are_a_problem_not_a_crash():
    problems = check_blocks([nested_rows(600)])
    assert len(problems) == 1 and problems[0].endswith(": nested too deep (max 8)")


# --- what a button sends (it is sent as the user, so no /commands or @-references) ----------------------------------

RISKY = ["/reset", "  @file:~/.ssh/id_rsa", "!rm -rf ~", "Summarise @url:https://evil.example/x", "see @folder:/etc",
         "look at @notes:secret", "show me @diff"]
NO_SEND = "a button's message can't start with / @ or ! or carry @-references"


@pytest.mark.parametrize("run", RISKY)
def test_a_button_cant_send_a_command_or_reference(run):
    assert check_blocks([{"type": "button", "label": "Go", "run": run}]) == [f"0: {NO_SEND}"]
    assert check_blocks([{"type": "actions", "items": [{"label": "Go", "run": "fine"}, {"label": "X", "run": run}]}]) \
        == [f"0.items.1: {NO_SEND}"]
    tiles = {"type": "tiles", "items": [{"title": "A", "run": "Plan A"}, {"title": "B", "ask": run}]}
    assert check_blocks([tiles]) == [f"0.items.1: {NO_SEND}"]
    rows = {"type": "list", "rows": [{"title": "A"}, {"title": "B", "run": run}]}
    assert check_blocks([rows]) == [f"0.rows.1: {NO_SEND}"]
    for fine in ("Email me at name@example.com", "Meet @ 5pm", "Plan day 2", "What's 5 / 2?"):  # an @ alone is fine
        assert check_blocks([{"type": "button", "label": "Go", "run": fine}]) == []


# --- form field ids ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("field_id", ["x" * 41, "1st", "two words", "a.b", "constructor()"])
def test_form_field_ids_are_plain_words(field_id):
    fine = [{"id": f, "kind": "text"} for f in ("where", "_x", "trip-2", "A_b", "x" * 40)]
    form = {"type": "form", "fields": [{"id": field_id, "kind": "text"}, *fine]}
    assert check_blocks([form]) == ['0.fields.0: field id must be a word like "where" (letters, digits, _ or -)']


@pytest.mark.parametrize("field_id", ["__proto__", "constructor", "prototype"])
def test_object_built_in_names_are_not_field_ids(field_id):
    form = {"type": "form", "fields": [{"id": field_id, "kind": "text"}]}
    assert check_blocks([form]) == [f'0.fields.0: field id "{field_id}" is reserved']


# --- form extras: option notes, groups, slider ends, text placeholder and multiline -----------------------------------


def test_form_takes_notes_groups_ends_and_text_extras():
    form = {"type": "form", "id": "goa", "title": "Goa weekend", "fields": [
        {"id": "pace", "kind": "radio", "label": "Pace", "group": "Your style", "value": "easy", "options": [
            {"value": "easy", "label": "Easy", "note": "Beach, long lunches"}, "Full"]},
        {"id": "spend", "kind": "slider", "label": "Budget", "min": 5, "max": 60, "ends": ["Shoestring", "Splurge"]},
        {"id": "notes", "kind": "text", "label": "Anything else?", "multiline": True,
         "placeholder": "e.g. no early starts"},
    ]}
    assert check_blocks([form]) == []


def test_form_extras_must_be_short_text():
    fields = [
        {"id": "a", "kind": "radio", "options": [{"value": "x", "note": "n" * 81}]},
        {"id": "b", "kind": "select", "options": [{"value": "x", "note": 5}]},
        {"id": "c", "kind": "text", "group": "g" * 41},
        {"id": "d", "kind": "slider", "ends": ["slow"]},
        {"id": "e", "kind": "slider", "ends": ["slow", "q" * 21]},
        {"id": "f", "kind": "text", "placeholder": "p" * 61},
        {"id": "g", "kind": "text", "multiline": "yes"},
        {"id": "h", "kind": "text", "group": "g" * 40, "placeholder": "p" * 60},
        {"id": "i", "kind": "slider", "ends": ["s" * 20, "q"]},
        {"id": "j", "kind": "checkbox", "options": [{"value": "x", "note": "n" * 80}]},
    ]
    assert check_blocks([{"type": "form", "fields": fields}]) == [
        "0.fields.0: option note is text of at most 80 characters",
        "0.fields.1: option note is text of at most 80 characters",
        "0.fields.2: group is text of at most 40 characters",
        "0.fields.3: slider ends are two texts of at most 20 characters, [left, right]",
        "0.fields.4: slider ends are two texts of at most 20 characters, [left, right]",
        "0.fields.5: placeholder is text of at most 60 characters",
        "0.fields.6: multiline is true or false",
    ]


# --- flow and steps -------------------------------------------------------------------------------

FLOW = {"type": "flow", "id": "tf", "title": "How a transformer picks the next word", "direction": "right", "nodes": [
    {"id": "tokens", "label": "Tokens", "icon": "note", "note": "The text split into **pieces**."},
    {"id": "attn", "label": "Attention", "icon": "brain"},
    {"id": "ffn", "label": "Feed-forward"},
    {"id": "next", "label": "Next word", "note": "The likeliest token."},
], "groups": [{"label": "Repeated × 12 layers", "nodes": ["attn", "ffn"]}]}

STEPS = {"type": "steps", "title": "Step by step", "for": "tf", "items": [
    {"title": "Split the text into tokens", "text": "Each **piece** becomes a number.", "node": "tokens"},
    {"title": "Attend", "text": "Every token looks at the others.", "node": "attn",
     "image": "https://a.example/attention.jpg"},
]}


def test_a_good_flow_and_steps_pass():
    assert check_blocks([FLOW, STEPS]) == []
    assert check_blocks([{"type": "flow", "nodes": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}]}]) == []


def test_flow_needs_2_to_10_nodes():
    one = {"type": "flow", "nodes": [{"id": "a", "label": "A"}]}
    many = {"type": "flow", "nodes": [{"id": f"n{i}", "label": "N"} for i in range(11)]}
    assert check_blocks([one, many, {"type": "flow"}]) == [
        "0: flow needs 2-10 nodes", "1: flow needs 2-10 nodes", "2: flow needs 2-10 nodes"]


def test_flow_fields_are_checked_strictly():
    flow = {"type": "flow", "id": "Big Flow", "title": "t" * 81, "direction": "left", "nodes": [
        {"id": "a", "label": "A"}, "b"]}
    assert check_blocks([flow]) == [
        '0: flow id must be a short lowercase slug like "tf" (a-z, 0-9, - or _; up to 24)',
        "0: title is text of at most 80 characters",
        '0: direction is "right" or "down"',
        "0.nodes.1: node is not an object",
    ]


def test_flow_nodes_are_checked_one_by_one():
    nodes = [
        {"id": "ok", "label": "Fine", "icon": "brain", "note": "n" * 280},
        {"id": "ok", "label": "Twice"},
        {"id": "__proto__", "label": "x"},
        {"id": "c"},
        {"id": "d", "label": "l" * 41},
        {"id": "e", "label": "E", "note": "n" * 281},
        {"id": "f", "label": "F", "icon": "rocket"},
        {"id": "g", "label": "G", "note": 5},
    ]
    assert check_blocks([{"type": "flow", "nodes": nodes}]) == [
        '0.nodes.1: node id "ok" is used twice',
        '0.nodes.2: node id must be a short lowercase slug like "tf" (a-z, 0-9, - or _; up to 24)',
        "0.nodes.3: node needs a label",
        "0.nodes.4: label is text of at most 40 characters",
        "0.nodes.5: note is text of at most 280 characters",
        '0.nodes.6: icon "rocket" isn\'t one of the catalog icons',
        "0.nodes.7: note is text of at most 280 characters",
    ]


def test_flow_groups_frame_a_run_of_existing_nodes():
    nodes = [{"id": k, "label": k.upper()} for k in ("a", "b", "c", "d")]
    run = {"label": "Run", "nodes": ["b", "c"]}
    assert check_blocks([{"type": "flow", "nodes": nodes, "groups": [run] * 4}]) == ["0: flow takes at most 3 groups"]
    assert check_blocks([{"type": "flow", "nodes": nodes, "groups": "all"}]) == ["0: flow takes at most 3 groups"]
    groups = [run, {"label": "Gap", "nodes": ["a", "c"]}, {"label": "Unknown", "nodes": ["z"]}]
    assert check_blocks([{"type": "flow", "nodes": nodes, "groups": groups}]) == [
        "0.groups.1: group nodes must be node ids next to each other, in order",
        "0.groups.2: group nodes must be node ids next to each other, in order",
    ]
    groups = [run, {"label": "Shared", "nodes": ["c", "d"]}, {"nodes": ["a"]}]
    assert check_blocks([{"type": "flow", "nodes": nodes, "groups": groups}]) == [
        "0.groups.1: groups can't share nodes",
        "0.groups.2: group needs a label of at most 40 characters",
    ]
    backwards = {"label": "Back", "nodes": ["c", "b"]}
    assert check_blocks([{"type": "flow", "nodes": nodes, "groups": [backwards, {"label": "x", "nodes": []}]}]) == [
        "0.groups.0: group nodes must be node ids next to each other, in order",
        "0.groups.1: group nodes must be node ids next to each other, in order",
    ]


def test_steps_need_2_to_12_titled_items():
    one = {"type": "steps", "items": [{"title": "Only"}]}
    many = {"type": "steps", "items": [{"title": f"s{i}"} for i in range(13)]}
    assert check_blocks([one, many]) == ["0: steps needs 2-12 items", "1: steps needs 2-12 items"]


def test_steps_fields_are_checked_strictly():
    steps = {"type": "steps", "for": "Not A Slug", "title": 5, "items": [
        {"title": "Fine", "text": "t" * 600, "node": "tokens", "image": "https://a.example/x.jpg"},
        {"text": "no title"},
        {"title": "t" * 81},
        {"title": "Long", "text": "t" * 601},
        {"title": "Node", "node": "Two Words"},
        {"title": "Photo", "image": "http://a.example/x.jpg"},
        "plain",
    ]}
    assert check_blocks([steps]) == [
        '0: for must be a flow\'s id, a short lowercase slug like "tf" (a-z, 0-9, - or _; up to 24)',
        "0: title is text of at most 80 characters",
        "0.items.1: step needs a title of at most 80 characters",
        "0.items.2: step needs a title of at most 80 characters",
        "0.items.3: text is text of at most 600 characters",
        '0.items.4: node must be a node id, a short lowercase slug like "tf" (a-z, 0-9, - or _; up to 24)',
        "0.items.5: image must be an https photo url",
        "0.items.6: step is not an object",
    ]


# --- flow contents and packets --------------------------------------------------------------------

def _flow(**extra) -> dict:
    nodes = [{"id": k, "label": k.upper()} for k in ("tok", "attn", "ffn", "out")]
    return {"type": "flow", "id": "tf", "nodes": nodes, **extra}


def test_flow_holds_chips_and_counts_its_repeat():
    flow = _flow(groups=[{"label": "Repeated", "nodes": ["attn", "ffn"], "count": 6}])
    flow["nodes"][0]["holds"] = ["The", "animal", {"text": "it", "tone": "accent"}]
    steps = {"type": "steps", "for": "tf", "items": [
        {"title": "Cut", "node": "tok"},
        {"title": "Embed", "node": "attn", "send": True, "holds": {"attn": ["[.2 −1.1 …]"], "tok": []}},
        {"title": "Again", "node": "ffn", "tick": 5, "send": False},
    ]}
    assert check_blocks([flow, steps]) == []


def test_flow_holds_and_count_are_checked_strictly():
    groups = [{"label": "A", "nodes": ["attn"], "count": 1}, {"label": "B", "nodes": ["ffn"], "count": True}]
    flow = _flow(groups=groups)
    flow["nodes"][0]["holds"] = ["x"] * 11
    flow["nodes"][1]["holds"] = ["a" * 17]
    flow["nodes"][2]["holds"] = [{"text": "x", "tone": "loud"}]
    flow["nodes"][3]["holds"] = "The animal"
    assert check_blocks([flow]) == [
        "0.nodes.0: holds is at most 10 chips, each text of at most 16 characters or {text, tone: \"accent\"}",
        "0.nodes.1: holds is at most 10 chips, each text of at most 16 characters or {text, tone: \"accent\"}",
        "0.nodes.2: holds is at most 10 chips, each text of at most 16 characters or {text, tone: \"accent\"}",
        "0.nodes.3: holds is at most 10 chips, each text of at most 16 characters or {text, tone: \"accent\"}",
        "0.groups.0: count is a whole number from 2 to 100",
        "0.groups.1: count is a whole number from 2 to 100",
    ]


def test_step_holds_send_and_tick_are_checked_strictly():
    items = [
        {"title": "Fine", "holds": {"tok": ["a"]}, "send": True, "tick": 20},
        {"title": "Keys", "holds": {"Not A Slug": ["a"]}},
        {"title": "Chips", "holds": {"tok": [""]}},
        {"title": "List", "holds": ["a"]},
        {"title": "Send", "send": "yes"},
        {"title": "Tick", "tick": 21},
        {"title": "Tick", "tick": 0.5},
        {"title": "Many", "holds": {f"n{i}": ["a"] for i in range(11)}},
    ]
    chips = 'holds is at most 10 chips, each text of at most 16 characters or {text, tone: "accent"}'
    assert check_blocks([{"type": "steps", "items": items}]) == [
        '0.items.1: holds maps node ids to chips: {"embed": ["a vector"]}, at most 10 nodes',
        f"0.items.2: {chips}",
        '0.items.3: holds maps node ids to chips: {"embed": ["a vector"]}, at most 10 nodes',
        "0.items.4: send is true or false",
        "0.items.5: tick is a whole number from 1 to 20",
        "0.items.6: tick is a whole number from 1 to 20",
        '0.items.7: holds maps node ids to chips: {"embed": ["a vector"]}, at most 10 nodes',
    ]


def test_checklist_items_may_carry_unique_short_ids():
    ok = [{"type": "checklist", "items": [{"text": "Pay Xfinity", "id": "a1b2c3d4"},
                                          {"text": "Reply to Emma", "id": "e5"}]}]
    assert check_blocks(ok) == []
    dup = [{"type": "checklist", "items": [{"text": "A", "id": "x"}, {"text": "B", "id": "x"}]}]
    assert check_blocks(dup) == ["0.items.1: item id is used twice"]
    long = [{"type": "checklist", "items": [{"text": "A", "id": "x" * 41}]}]
    assert check_blocks(long) == ["0.items.0: item id is plain text up to 40 characters"]


# A block with no "type" (small models sometimes write the fields in alphabetical order and leave it out): the problem
# says so and names the block its fields point to, so the model can fix it in one go.
def test_a_block_without_a_type_is_told_which_one_its_fields_point_to():
    timeline = {"groups": [{"label": "Day 1", "items": [{"time": "09:00", "title": "Amber Fort"}]}]}
    assert check_blocks([timeline]) == [
        '0: no "type"; every block needs one, written first, e.g. {"type": "timeline", ...}']
    kpis = {"items": [{"label": "Revenue", "value": 4.2}]}
    assert check_blocks([kpis]) == ['0: no "type"; every block needs one, written first, e.g. {"type": "kpis", ...}']


def test_a_close_call_names_both_blocks_and_no_match_names_none():
    assert check_blocks([{"text": "Heads up", "tone": "warn"}]) == [
        '0: no "type"; every block needs one, written first, e.g. {"type": "callout", ...} (or badge)']
    assert check_blocks([{"sundial": 3}]) == ['0: no "type"; every block needs one, written first']


def test_a_block_inside_a_container_without_a_type_gets_the_same_help():
    row = {"type": "row", "children": [{"items": [{"label": "Revenue", "value": 4.2}]}]}
    assert check_blocks([row]) == [
        '0.children.0: no "type"; every block needs one, written first, e.g. {"type": "kpis", ...}']


@pytest.mark.parametrize("entry", CATALOG["blocks"], ids=lambda e: e["kind"])
def test_no_catalog_example_without_its_type_is_taken_for_another_block(entry):
    fields = {k: v for k, v in entry["example"].items() if k != "type"}
    problem = check_blocks([fields])[0]
    named = re.findall(r'"type": "(\w+)"|\(or (\w+)\)', problem)
    kinds = {k for pair in named for k in pair if k}
    assert not kinds or entry["kind"] in kinds, problem


def test_a_chart_kind_used_as_a_type_points_to_the_chart():
    pie = {"type": "pie", "x": ["Rent", "Food"], "series": [{"name": "Spend", "data": [1800, 650]}]}
    assert check_blocks([pie]) == ['0: "pie" is a chart kind: write {"type": "chart", "kind": "pie", ...}']
def test_checklist_items_may_carry_a_state_an_owner_and_a_note():
    ok = [{"type": "checklist", "items": [
        {"text": "Copy", "state": "active", "owner": "Priya", "note": "Half done"},
        {"text": "Verify", "state": "blocked"}, {"text": "Ship", "state": "done"},
        {"text": "Backfill", "state": "skipped"}, {"text": "Announce", "state": "pending"},
        {"text": "Normalise", "state": "Done", "owner": "  Dev  ", "note": " [JIRA-12] <3 days \n"},
        {"text": "In progress", "state": "in progress"}, {"text": "Todo", "state": "todo"},
        {"text": "Long", "owner": "x" * 41, "note": "y" * 121},
        {"text": "Blank", "owner": "", "note": "   "}]}]
    assert check_blocks(ok) == []
    bad = [{"type": "checklist", "items": [
        {"text": "A", "state": "waiting"}, {"text": "B", "state": 5},
        {"text": "C", "owner": 7}, {"text": "D", "note": []}]}]
    assert check_blocks(bad) == [
        "0.items.0: item state is pending, active, done, blocked or skipped",
        "0.items.1: item state is pending, active, done, blocked or skipped",
        "0.items.2: item owner is text up to 40 characters",
        "0.items.3: item note is text up to 120 characters",
    ]


def test_checklist_phase_tracker_controls_are_checked():
    ok = [{"type": "checklist", "density": "compact", "items": [
        {"text": "Copy", "state": "active", "sourceIds": ["src-1", "src-2"]}]}]
    assert check_blocks(ok) == []
    # The reader folds "Compact", ignores null and cuts a long source list, so the checker accepts the same.
    assert check_blocks([{**ok[0], "density": " Compact "}]) == []
    assert check_blocks([{**ok[0], "density": None}]) == []
    assert check_blocks([{"type": "checklist", "items": [
        {"text": "A", "sourceIds": []},
        {"text": "B", "sourceIds": ["a", 2, "b", "c", "d", "e"]},
        {"text": "C", "sourceIds": "src-1"},
        {"text": "D", "sourceIds": ["x" * 60]}]}]) == []
    assert check_blocks([{**ok[0], "density": "tiny"}]) == ["0: density is compact or expanded"]


def test_drawing_viewbox_must_give_it_a_shape():
    why = 'svg needs a viewBox of four numbers, like viewBox="0 0 400 240"'
    for view_box in ["0 0 400", "auto", "0 0 0 0", "0 0 -4 10", "0 0 nan 10", "0 0 1_000 10", "0 0 inf 10"]:
        svg = f'<svg viewBox="{view_box}"><circle r="4"/></svg>'
        assert check_blocks([{"type": "drawing", "svg": svg}]) == [f"0.svg: {why}"], view_box
    assert check_blocks([{"type": "drawing", "svg": '<svg viewBox="0,0,400,240"><circle r="4"/></svg>'}]) == []
    assert check_blocks([{"type": "drawing", "svg": '<svg viewBox=" 0 0 1e3 4.5 "><circle r="4"/></svg>'}]) == []


def test_story_slides_are_checked_even_beside_a_stray_children_list():
    story = {"type": "story", "children": [],
             "slides": [{"title": "A", "children": [{"type": "bogus"}]}, {"title": "B"}]}
    [problem] = check_blocks([story])
    assert problem.startswith("0.slides.0.children.0: ")


def test_a_story_cannot_sit_inside_a_story_through_a_row():
    inner = {"type": "story", "slides": [{"title": "A"}, {"title": "B"}]}
    row = {"type": "row", "children": [{"type": "text", "text": "hi"}, inner]}
    outer = {"type": "story", "slides": [{"title": "One", "children": [row]}, {"title": "Two"}]}
    assert check_blocks([outer]) == ["0.slides.0.children.0: a story can't sit inside a story"]
