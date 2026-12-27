import { createContext, useContext } from "react";

/**
 * Presentation capabilities belong to the renderer's host, not to
 * model-authored board data. The native renderer keeps its existing
 * behavior; the standalone entry supplies its own restricted policy.
 *
 * This controls rendered features, not the browser security boundary.
 */
export type RenderingCapabilities = {
  externalResources: boolean;
  /** Photos alone; absent retains the existing host policy. */
  remoteImages?: boolean;
  trackerManagement: boolean;
  chatActions: boolean;
  /** Native Desktop historically completes forms after an acknowledged composer draft. */
  completeDraftedForms?: boolean;
  /** Details may rise as a sheet from the bottom of a phone's screen (core/info/InfoSheet.tsx). Absent means yes:
   *  the native renderer draws in the page's own window. A host whose board sits in a frame as tall as the board
   *  says false, because the foot of that frame is the foot of the board, not of the screen. */
  detailSheet?: boolean;
};

export const RenderCapabilities = createContext<RenderingCapabilities>({
  externalResources: true,
  trackerManagement: true,
  chatActions: true,
  completeDraftedForms: true,
});

export function useRemoteImages(): boolean {
  const { remoteImages, externalResources } = useContext(RenderCapabilities);
  return remoteImages ?? externalResources;
}
