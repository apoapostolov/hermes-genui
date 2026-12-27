// The plugin's one stylesheet, put together from the shared files and each block's own css (each imported as text).
// The order is fixed: tokens and shared pieces first, so a block's rules can build on them (a chart's padding
// replaces a card's), then the blocks. A new block's css goes in this list.
import tokens from "./tokens.css";
import shared from "./shared.css";
import blockTag from "../host/blockTag.css";
import atoms from "../blocks/atoms/atoms.css";
import source from "../blocks/source/source.css";
import callout from "../blocks/callout/callout.css";
import kpis from "../blocks/kpis/kpis.css";
import cards from "../blocks/cards/cards.css";
import tasks from "../blocks/tasks/tasks.css";
import result from "../blocks/result/result.css";
import suggestions from "../blocks/suggestions/suggestions.css";
import timeline from "../blocks/timeline/timeline.css";
import layout from "../blocks/layout/layout.css";
import chart from "../blocks/chart/chart.css";
import images from "../blocks/images/images.css";
import table from "../blocks/table/table.css";
import list from "../blocks/list/list.css";
import heatmap from "../blocks/heatmap/heatmap.css";
import flip from "../blocks/flip/flip.css";
import story from "../blocks/story/story.css";
import storyThemes from "../blocks/story/themes.css";
import motion from "../blocks/motion/motion.css";
import drawing from "../blocks/drawing/drawing.css";
import video from "../blocks/video/video.css";
import notes from "../blocks/notes/notes.css";
import noteLooks from "../blocks/notes/looks.css";
import flow from "../blocks/flow/flow.css";
import steps from "../blocks/steps/steps.css";
import layers from "../blocks/layers/layers.css";
import progress from "../blocks/progress/progress.css";
import streak from "../blocks/streak/streak.css";
import actions from "../blocks/actions/actions.css";
import tiles from "../blocks/tiles/tiles.css";
import checklist from "../blocks/checklist/checklist.css";
import calculator from "../blocks/calculator/calculator.css";
import simulate from "../blocks/simulate/simulate.css";
import form from "../blocks/form/form.css";
import briefing from "../blocks/briefing/briefing.css";
import tracker from "../blocks/tracker/tracker.css";
import prepared from "../blocks/prepared/prepared.css";
import calendar from "../blocks/calendar/calendar.css";
import upnext from "../blocks/upnext/upnext.css";
import weather from "../blocks/weather/weather.css";
import widget from "../blocks/widget/widget.css";
import calendarAdd from "../blocks/calendar_add/calendar_add.css";
import person from "../blocks/person/person.css";
import quote from "../blocks/quote/quote.css";
import info from "../core/info/info.css";
import dashboard from "../live/dashboard.css";
import prompts from "../prompts/prompts.css";
import { aboveHost } from "./aboveHost";

export const STYLE_PARTS = [
  tokens, shared, blockTag, atoms, source, callout, kpis, cards, tasks, result, suggestions, timeline, layout, chart,
  images, table, list, heatmap, flip, story, storyThemes, motion, drawing, video, notes, noteLooks, flow, steps, layers, progress, streak, actions, tiles, checklist, calculator,
  simulate, form, briefing, tracker, prepared, calendar, upnext, weather, widget, calendarAdd, person, quote, info,
  dashboard, prompts,
];

export default STYLE_PARTS.join("\n");

/** The stylesheet in Hermes's own window: a board's rules go before the app's rules for a reply. The ✦ button is one of
 *  the message box's buttons, whose height and place the app sets, so its rules keep the weight they are written with. */
export function stylesInHermes(): string {
  return STYLE_PARTS.map((part) => (part === prompts ? part : aboveHost(part))).join("\n");
}
