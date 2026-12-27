// Mount the shared renderer in a standalone fixture document.
// Board data is JSON, never executable markup. The page producer
// must separately ensure safe HTML serialization and isolation.
import { useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import styles from "../styles";
import { StandaloneBoard } from "./StandaloneBoard";
import { createStateSaveCoordinator } from "./stateSaveCapability";
import type { StateSaveCoordinator } from "./stateSaveCoordinator";
import { isEditedBoard, readInitialBoardState } from "./stateSnapshot";
import {
  createActionCoordinator,
  type ActionCoordinator,
} from "./actionCoordinator";
import { installStandaloneTheme } from "./theme";
import { observeNaturalHeight } from "./height";
import themeStyles from "./theme.css";

// Only one mounted renderer may own a document's action capability.
const mounted = new WeakSet<Document>();

function readCapability(doc: Document): unknown {
  try {
    const view = doc.defaultView as
      | (Window & { hermes?: unknown })
      | null;

    return view?.hermes;
  } catch {
    return undefined;
  }
}

function StandalonePage({ doc, data, target, onHeight, coordinator, persistence, remoteImages }: {
  doc: Document;
  data: unknown;
  target: HTMLElement;
  onHeight?: (height: number) => void;
  coordinator: ActionCoordinator;
  persistence: StateSaveCoordinator;
  remoteImages: boolean;
}) {
  useLayoutEffect(() => installStandaloneTheme(doc), [doc]);
  useLayoutEffect(() => {
    if (onHeight) return observeNaturalHeight(target, onHeight);
  }, [target, onHeight]);
  return <StandaloneBoard
    data={data}
    remoteImages={remoteImages}
    coordinator={coordinator}
    persistence={persistence}
  />;
}

export function mountStandalonePage(
  doc: Document,
  onHeight?: (height: number) => void,
): Root | null {
  const target = doc.getElementById("hb-standalone-root");
  if (!target || mounted.has(doc)) return null;

  // The marker belongs to the producer-owned root, never model JSON or the bridge.
  const remoteImages = target.getAttribute("data-remote-images") === "1";
  const payload = doc.getElementById("hb-standalone-data");
  let data: unknown = null;

  if (
    payload?.tagName === "SCRIPT" &&
    payload.getAttribute("type") === "application/json"
  ) {
    try {
      data = JSON.parse(payload.textContent ?? "");
    } catch {
      // The renderer presents its normal unavailable-board note.
    }
  }

  if (!doc.getElementById("hb-standalone-styles")) {
    const style = doc.createElement("style");
    style.id = "hb-standalone-styles";
    style.textContent = themeStyles + "\n" + styles;
    doc.head.append(style);
  }

  const root = createRoot(target);
  // Capture the document's host candidate once. Chat and
  // persistence independently inspect their allowed methods.
  const candidate = isEditedBoard(data) ? undefined : readCapability(doc);
  const coordinator = createActionCoordinator(candidate);
  const persistence = createStateSaveCoordinator(
    readInitialBoardState(doc, data),
    candidate,
  );
  const view = doc.defaultView;

  mounted.add(doc);

  // Even a cached document loses its local action capability when
  // leaving the active page. Only an explicit new mount may obtain
  // another capability; pageshow never does so automatically.
  const revoke = () => {
    // No flush or new persistence call while leaving a page.
    persistence.dispose();
    coordinator.dispose();
  };
  view?.addEventListener("pagehide", revoke);

  let disposed = false;

  const handle: Root = {
    render(node) {
      root.render(node);
    },
    unmount() {
      if (disposed) return;
      disposed = true;

      view?.removeEventListener("pagehide", revoke);
      revoke();

      try {
        root.unmount();
      } finally {
        mounted.delete(doc);
      }
    },
  };

  try {
    // Drawn before the page counts as loaded: the Hermes phone app measures its height once, at that moment.
    flushSync(() => root.render(
      <StandalonePage doc={doc} data={data}
        target={target} onHeight={onHeight}
        coordinator={coordinator} persistence={persistence} remoteImages={remoteImages} />,
    ));
  } catch (error) {
    handle.unmount();
    throw error;
  }

  return handle;
}
