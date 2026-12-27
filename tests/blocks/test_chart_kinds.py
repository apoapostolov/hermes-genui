"""chart gauge / bullet / funnel / pareto / radar / control / bubble / box / treemap (and the heatmap name).

Each kind is proven three ways: a valid board checks clean (so it can be stored and drawn), a malformed one is refused
with the path of the mistake (so the model can fix it in the same turn), and the text fallback keeps the numbers a chat
app that can't draw still needs. The specs live in block_guide's on-demand spec, not in the always-on menu.
"""

import importlib
import json

from conftest import ROOT, load_plugin_package

load_plugin_package()
check_blocks = importlib.import_module("hermes_genui.core.check").check_blocks
tf = importlib.import_module("hermes_genui.hooks.text_fallback")
catalog_text = importlib.import_module("hermes_genui.core.catalog_text")
block_guide = importlib.import_module("hermes_genui.tools.block_guide")
chart_mod = importlib.import_module("hermes_genui.blocks.chart")


def chart(kind, **kw):
    return {"type": "chart", "kind": kind, **kw}


# --- gauge / bullet --------------------------------------------------------------------------------------


def test_a_gauge_passes():
    assert check_blocks([chart("gauge", series=[{"data": [68]}], min=0, max=100, target=75)]) == []
    assert check_blocks([chart("gauge", series=[{"data": [42]}])]) == []


def test_a_gauge_needs_one_number_and_one_series():
    assert check_blocks([chart("gauge", series=[{"data": ["x"]}])]) == ["0.series.0: a gauge needs one number"]
    assert check_blocks([chart("gauge", series=[{"data": [1]}, {"data": [2]}])]) == ["0: a gauge takes one series"]
    assert check_blocks([chart("gauge", series=[{"data": [5]}], min=10, max=5)]) == ["0: max must be greater than min"]


def test_a_bullet_passes_and_caps_at_two_series():
    good = chart("bullet", x=["CPU", "RAM"], series=[{"data": [68, 40]}, {"data": [80, 80]}])
    assert check_blocks([good]) == []
    three = chart("bullet", x=["A"], series=[{"data": [1]}, {"data": [2]}, {"data": [3]}])
    assert check_blocks([three]) == ["0: a bullet chart takes 1-2 series"]


def test_gauge_and_bullet_read_as_text():
    gauge = tf.blocks_as_text(
        [chart("gauge", title="Uptime", unit="%", series=[{"data": [68]}], min=0, max=100, target=75)]
    )
    assert "Uptime" in gauge and "68" in gauge and "0-100" in gauge and "target 75" in gauge
    bullet = tf.blocks_as_text(
        [chart("bullet", title="Load", x=["CPU", "RAM"], series=[{"data": [68, 40]}, {"data": [80, 80]}])]
    )
    assert "CPU 68/80" in bullet and "RAM 40/80" in bullet


# --- funnel / pareto -------------------------------------------------------------------------------------


def test_funnel_and_pareto_pass_and_read_as_text():
    funnel = chart("funnel", title="Signup", x=["Visits", "Signups", "Paid"], series=[{"data": [1000, 200, 40]}])
    pareto = chart("pareto", title="Defects", x=["A", "B"], series=[{"data": [50, 30]}])
    assert check_blocks([funnel, pareto]) == []
    text = tf.blocks_as_text([funnel, pareto])
    assert "Visits 1,000" in text and "Paid 40" in text and "A 50" in text and "B 30" in text


def test_funnel_takes_one_series():
    blk = chart("funnel", x=["A", "B"], series=[{"data": [1, 2]}, {"data": [1, 2]}])
    assert check_blocks([blk]) == ["0: a funnel chart takes 1 series"]


# --- radar / control / bubble / box ----------------------------------------------------------------------


def test_a_radar_takes_up_to_three_series_and_reads_each_by_name():
    two = chart(
        "radar",
        title="Skills",
        x=["a", "b"],
        series=[{"name": "Now", "data": [6, 4]}, {"name": "Goal", "data": [9, 8]}],
    )
    assert check_blocks([two]) == []
    four = chart("radar", x=["a"], series=[{"data": [1]}] * 4)
    assert check_blocks([four]) == ["0: a radar chart takes 1-3 series"]
    text = tf.blocks_as_text([two])
    assert "Now 6 / 4" in text and "Goal 9 / 8" in text


def test_a_control_takes_one_series_and_reads_its_mean_and_limits():
    assert check_blocks([chart("control", x=["a"], series=[{"data": [1]}, {"data": [1]}])]) == [
        "0: a control chart takes 1 series"
    ]
    text = tf.blocks_as_text([chart("control", title="Latency", x=["a", "b", "c"], series=[{"data": [10, 20, 30]}])])
    assert "mean 20" in text and "n 3" in text and "within the limits" in text


def test_a_control_text_says_which_reading_broke_the_limits():
    data = [10] * 19 + [40]
    text = tf.blocks_as_text([chart("control", title="T", x=[f"W{i}" for i in range(1, 21)], series=[{"data": data}])])
    assert "1 outside the limits" in text and "W20" in text


def test_a_control_marks_a_spike_among_a_few_readings():
    # #148: limits from the spread of all the readings can never be passed with 10 readings or fewer.
    data = [20, 21, 19, 20, 22, 20, 21, 90]
    text = tf.blocks_as_text([chart("control", title="T", x=[f"W{i}" for i in range(1, 9)], series=[{"data": data}])])
    assert "n 8, 1 outside the limits (W8)" in text


def test_a_control_measures_the_change_across_a_gap():
    # Two flat runs either side of a gap: the only change is the step between them, so the limits must include it.
    data = [5, 5, None, 9, 9]
    text = tf.blocks_as_text([chart("control", title="T", x=["a", "b", "c", "d", "e"], series=[{"data": data}])])
    assert "mean 7, n 4, within the limits" in text
    data = [20, 21, None, 19, 20, 22, None, 20, 21, 90]
    text = tf.blocks_as_text([chart("control", title="T", x=[f"W{i}" for i in range(1, 11)], series=[{"data": data}])])
    assert "n 8, 1 outside the limits (W10)" in text


def test_a_control_text_agrees_with_the_drawing_on_the_limit_itself():
    # The last reading sits on the upper limit, which the drawing leaves unmarked; 0.7 - mean rounds to just above it.
    text = tf.blocks_as_text([chart("control", title="T", x=["a", "b", "c", "d", "e"],
                                    series=[{"data": [0.5, 0.5, 0.5, 0.635, 0.7]}])])
    assert "n 5, within the limits" in text


def test_a_bubble_takes_two_series_names_and_a_non_numeric_x():
    good = chart(
        "bubble",
        x=[10, 20, 30],
        labels=["A", "B", "C"],
        series=[{"name": "G", "data": [4, 7, 2]}, {"name": "S", "data": [100, 400, 50]}],
    )
    assert check_blocks([good]) == []
    assert check_blocks([chart("bubble", x=["N", "S"], series=[{"data": [4, 7]}])]) == []
    assert check_blocks([chart("bubble", x=[1], series=[{"data": [1]}] * 3)]) == ["0: a bubble chart takes 1-2 series"]
    bad = chart("bubble", x=[1, 2], labels=["only one"], series=[{"data": [1, 2]}])
    assert check_blocks([bad]) == ["0: labels has 1 names but x has 2 labels"]


def test_a_bubble_reads_as_its_points_and_names_them():
    text = tf.blocks_as_text(
        [
            chart(
                "bubble",
                title="Markets",
                x=[10, 20, 30],
                labels=["Asia", "EU", "US"],
                series=[{"name": "Growth", "data": [4, 7, 2]}],
            )
        ]
    )
    assert "3 points" in text and "y 2 → 7" in text and "Asia" in text


def test_a_box_takes_one_to_eight_groups_of_numbers():
    assert check_blocks([chart("box", series=[{"name": "Alpha", "data": [1, 2, 3]}])]) == []
    assert check_blocks([chart("box", series=[{"data": [1]}] * 9)]) == ["0: a box plot takes 1-8 groups"]
    assert check_blocks([chart("box", series=[{"name": "A", "data": [1, 2]}, {"name": "B", "data": []}])]) == [
        "0.series.1: group needs a data list"
    ]
    assert check_blocks([chart("box", series=[{"name": "A", "data": ["x"]}])]) == [
        "0.series.0: group data must be numbers"
    ]


def test_a_box_text_names_its_groups_from_the_series_or_the_x_labels():
    named = tf.blocks_as_text(
        [
            chart(
                "box",
                title="S",
                x=["A", "B"],
                series=[{"name": "Alpha", "data": [1, 2, 3, 4, 20]}, {"name": "Beta", "data": [2, 3, 3, 4]}],
            )
        ]
    )
    assert "Alpha median 3" in named and "Beta median 3" in named
    by_x = tf.blocks_as_text([chart("box", title="S", x=["A", "B"], series=[{"data": [1, 2, 3]}, {"data": [2, 3, 4]}])])
    assert "A median 2" in by_x and "B median 3" in by_x


# --- treemap, and its heatmap name -----------------------------------------------------------------------


def test_a_treemap_passes_and_needs_one_positive_size():
    assert check_blocks([chart("treemap", x=["Rent", "Food"], series=[{"data": [30000, 12000]}])]) == []
    assert check_blocks([chart("treemap", x=["A", "B"], series=[{"data": [0, -5]}])]) == [
        "0: a treemap needs at least one positive value"
    ]
    assert check_blocks([chart("treemap", series=[{"data": [1]}])]) == ["0: chart needs x labels"]
    assert check_blocks([chart("treemap", x=["A"], series=[{"data": [1]}, {"data": [1]}])]) == [
        "0: a treemap chart takes 1 series"
    ]


def test_heatmap_is_a_name_for_the_treemap():
    assert chart_mod.chart_kind("heatmap") == "treemap"
    assert chart_mod.chart_kind("Heat Map") == "treemap"


def test_a_treemap_takes_a_signed_change_and_may_size_by_the_move_alone():
    weighted = chart("heatmap", x=["IT", "Banks"], series=[{"data": [30, 40]}], change=[1.8, -2.3])
    assert check_blocks([weighted]) == []
    only_change = chart("treemap", x=["IT", "Banks"], change=[1.8, -2.3])
    assert check_blocks([only_change]) == []
    signed_series = chart("heatmap", x=["IT", "Banks"], series=[{"data": [1.8, -2.3]}])
    assert check_blocks([signed_series]) == []
    assert check_blocks([chart("treemap", x=["A", "B"], change=[0, 0])]) == [
        "0: a treemap needs at least one positive value or a change"
    ]


def test_a_treemap_change_must_line_up_with_x_and_be_numbers():
    assert check_blocks([chart("treemap", x=["A", "B"], series=[{"data": [1, 2]}], change=[1])]) == [
        "0: change has 1 values but x has 2 labels"
    ]
    assert check_blocks([chart("treemap", x=["A", "B"], series=[{"data": [1, 2]}], change=["x", 1])]) == [
        "0: change must be numbers (null for none)"
    ]


def test_a_treemap_reads_as_parts_with_share_and_signed_change():
    text = tf.blocks_as_text(
        [
            chart(
                "heatmap",
                title="Sectors",
                x=["IT", "Banks", "Auto"],
                series=[{"data": [30, 40, 30]}],
                change=[1.8, -2.3, 0],
            )
        ]
    )
    assert "Banks 40 (40%) -2.3" in text and "IT 30 (30%) +1.8" in text
    plain = tf.blocks_as_text(
        [chart("treemap", title="Spend", x=["Rent", "Empty", "Refund"], series=[{"data": [30, 0, -4]}])]
    )
    assert "Rent 30 (100%)" in plain and "Empty" not in plain and "Refund" not in plain


# --- where the specs live --------------------------------------------------------------------------------

NEW = ("gauge", "bullet", "funnel", "pareto", "radar", "control", "bubble", "box", "treemap")


def test_the_chart_spec_names_the_new_kinds_and_each_has_a_spec_from_block_guide():
    spec = catalog_text.spec("chart")
    assert len(spec) <= 1500
    for kind in NEW:
        assert kind in spec, kind
        own = block_guide.block_guide({"blocks": [kind]})
        assert own.startswith(f'{kind} (a chart kind): write {{"type": "chart", "kind": "{kind}"'), kind
        assert "Example:" in own and own.endswith("Now call show_blocks once, with all your blocks in order.")
    assert "heatmap" in spec


def test_the_treemap_spec_teaches_change_and_the_heatmap_name():
    own = catalog_text.spec("treemap")
    assert "change" in own and "heatmap" in own and "green up, red down" in own


def test_every_chart_kind_example_checks_clean():
    catalog = json.loads((ROOT / "core" / "catalog.json").read_text(encoding="utf-8"))
    assert [e["kind"] for e in catalog["chart_kinds"]] == list(NEW)
    for entry in catalog["chart_kinds"]:
        assert check_blocks([entry["example"]]) == [], entry["kind"]


def test_the_always_on_menu_and_the_full_guide_do_not_grow_a_catalogue():
    menu = catalog_text.menu()
    chart_line = next(line for line in menu.splitlines() if line.startswith("- chart:"))
    assert all(kind not in chart_line for kind in NEW)
    assert len(menu) <= 3650
    full = catalog_text.describe()
    assert "radar: several measures" not in full and "Fields: title. x: the axes" not in full


def test_an_unknown_chart_kind_is_still_no_block():
    assert catalog_text.spec("sundial") is None
    assert catalog_text.chart_kind_spec("line") is None
