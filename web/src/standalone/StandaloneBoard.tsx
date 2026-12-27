// The standalone drawing entry shares the native reader and renderer.
// Chat actions require an explicitly supplied document-local coordinator.
// Model-authored data and enclosing providers cannot grant capabilities.
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Blocks } from "../core/Blocks";
import {
  BoardMemory,
  BoardMemoryPanel,
  BoardPersistence,
  type BoardPersistenceAccess,
} from "../core/blockState";
import {
  FormSubmissionLifetime,
  SubmissionLifetime,
} from "../blocks/form/submissionLifetime";
import {
  TableSubmissions,
  TableSubmissionLifetime,
} from "../blocks/table/submissionLifetime";
import { RenderCapabilities } from "../core/renderCapabilities";
import { HostCapsContext } from "../core/info/context";
import { readBlocksNoted } from "../core/readBlocks";
import type { StateSaveCoordinator } from "./stateSaveCoordinator";
import { isEditedBoard } from "./stateSnapshot";
import { BlockActions, SENT_WORDS, type Actions } from "../host/actions";
import type {
  ActionCoordinator,
  ActionFeedbackSnapshot,
} from "./actionCoordinator";

const previewActions: Actions = {
  send: async () => "nowhere",
  fill: () => {},
};

const disconnected: ActionFeedbackSnapshot = Object.freeze({
  available: false,
  status: "idle",
});

const disconnectedSnapshot = () => disconnected;
const disconnectedSubscribe = () => () => {};
const unavailableSaveStatus = () => "unavailable" as const;

/**
 * Draw a board without the native plugin SDK.
 *
 * The mounting layer owns the coordinator and its lifetime. This
 * component subscribes to it but does not create host capabilities,
 * read browser globals or dispose a caller-owned coordinator.
 */
type StandaloneBoardProps = {
  data: unknown;
  remoteImages?: boolean;
  coordinator?: ActionCoordinator;
  persistence?: StateSaveCoordinator;
};

export function StandaloneBoard(input: StandaloneBoardProps) {
  // A caller supplying coordinators directly must not bypass preview mode.
  const props = isEditedBoard(input.data)
    ? { ...input, coordinator: undefined, persistence: undefined }
    : input;
  // The standalone mount supplies a fixed document snapshot.
  // An explicit replacement of that snapshot or coordinator
  // must not inherit the previous owner's interactive answers.
  const [owner, setOwner] = useState(() => ({
    data: props.data,
    coordinator: props.coordinator,
    persistence: props.persistence,
    generation: 0,
  }));

  if (
    !Object.is(owner.data, props.data) ||
    owner.coordinator !== props.coordinator ||
    owner.persistence !== props.persistence
  ) {
    setOwner({
      data: props.data,
      coordinator: props.coordinator,
      persistence: props.persistence,
      generation: owner.generation + 1,
    });
  }

  return (
    <StandaloneBoardOwner
      key={owner.generation}
      {...props}
    />
  );
}

type SnapshotReader = (key: string) => unknown;

/**
 * Claim persistence only after this owner commits.
 *
 * Delay initial durable hydration until the claim succeeds.
 * An abandoned render cannot consume a coordinator, and a
 * replacement owner cannot read from a refused binding.
 */
function StandaloneBoardOwner(props: StandaloneBoardProps) {
  const { persistence } = props;

  const [ownerToken] = useState<object>(() => ({}));

  const [binding, setBinding] = useState<
    { read: SnapshotReader } | null | undefined
  >(undefined);

  useLayoutEffect(() => {
    if (persistence === undefined) return;

    const read = persistence.claimOwner(ownerToken);

    setBinding(read === null ? null : { read });

    if (read === null) return;

    return () => persistence.releaseOwner(ownerToken);
  }, [persistence, ownerToken]);

  if (persistence === undefined) {
    return <StandaloneBoardInstance {...props} />;
  }

  if (binding === undefined) return null;

  return (
    <StandaloneBoardInstance
      {...props}
      persistence={binding === null ? undefined : persistence}
      snapshotRead={binding?.read}
    />
  );
}

function StandaloneBoardInstance({
  data,
  remoteImages,
  coordinator,
  persistence,
  snapshotRead,
}: StandaloneBoardProps & {
  snapshotRead?: SnapshotReader;
}) {
  const [memory] = useState(() => new Map<string, unknown>());

  const [tableSubmissions] = useState(
    () => new TableSubmissionLifetime(
      () => coordinator?.getSnapshot().available === true,
    ),
  );

  useLayoutEffect(() => {
    tableSubmissions.activate();
    return () => tableSubmissions.dispose();
  }, [tableSubmissions]);
  const [submissionLifetime] = useState(
    () => new SubmissionLifetime(),
  );

  useLayoutEffect(() => {
    submissionLifetime.activate();
    return () => submissionLifetime.dispose();
  }, [submissionLifetime]);
  const [rejectedKeys, setRejectedKeys] = useState(
    () => new Set<string>(),
  );

  const [hadWriter] = useState(
    () => persistence !== undefined &&
      persistence.getStatus() !== "unavailable",
  );

  const saveStatus = useSyncExternalStore(
    persistence?.subscribe ?? disconnectedSubscribe,
    persistence?.getStatus ?? unavailableSaveStatus,
    unavailableSaveStatus,
  );

  const boardPersistence: BoardPersistenceAccess | null =
    persistence === undefined
      ? null
      : {
        // Initial hydration belongs to the document owner,
        // not to the lifetime of its remote write authority.
        // Interactive changes are retained by board memory
        // and the existing submission-lifetime stores.
        read: snapshotRead ?? ((key) => persistence.read(key)),
        edit: (key, value) => {
          const accepted = persistence.edit(key, value);

          setRejectedKeys((previous) => {
            if (previous.has(key) === !accepted) return previous;

            const next = new Set(previous);

            if (accepted) next.delete(key);
            else next.add(key);

            return next;
          });

          return accepted;
        },
      };

  const rejected = rejectedKeys.size > 0;

  const saveMessage =
    saveStatus === "unknown" ? "Save unconfirmed"
      : saveStatus === "unavailable"
        ? (rejected || hadWriter ? "Local only" : "")
      : saveStatus === "saving"
        ? (rejected ? "Saving… (some changes not saved)" : "Saving…")
      : saveStatus === "failed" || rejected ? "Not saved"
      : saveStatus === "saved" ? "Saved"
      : "";

  const feedback = useSyncExternalStore(
    coordinator?.subscribe ?? disconnectedSubscribe,
    coordinator?.getSnapshot ?? disconnectedSnapshot,
    disconnectedSnapshot,
  );

  const noted = readBlocksNoted(data);

  if (noted.blocks.length === 0) {
    return <p role="note">This board couldn't be drawn.</p>;
  }

  // Busy is not disconnected. Temporarily changing chatActions
  // while awaiting a response would invalidate a pending Form.
  const available = feedback.available && coordinator !== undefined;

  const actions: Actions = available
    ? {
      send: coordinator.send,
      fill: (text) => { void coordinator.fill(text); },
    }
    : previewActions;

  const status = feedback.status;
  const message =
    status === "idle" ? ""
      : status === "pending" ? "Pending…"
      : SENT_WORDS[status];

  return (
    <HostCapsContext.Provider value={{
      remoteImages: remoteImages === true,
      openOutside: false,
    }}>
    <RenderCapabilities.Provider value={{
      externalResources: false,
      remoteImages: remoteImages === true,
      trackerManagement: false,
      chatActions: available,
      completeDraftedForms: false,
      // The page may sit in a frame as tall as the board (height.ts): a sheet pinned to the window's foot would be
      // pinned to the board's foot there, so details open in place instead.
      detailSheet: false,
    }}>
      <BlockActions.Provider value={actions}>
        <div className="hb-standalone-action-status" data-status={status}>
          {coordinator && (available || status !== "idle") && (
            <p
              className="hb-text hb-standalone-action-feedback"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {message && `Board action: ${message}`}
              {status === "pending" && " Wait for this action to finish."}
            </p>
          )}
          {isEditedBoard(data)
            ? <p className="hb-text" role="note">Answers here are not saved. Chat actions are off.</p>
            : !available && <p className="hb-text" role="note">No chat here.</p>}
        </div>
        {saveMessage && (
          <p
            className="hb-text hb-standalone-state-feedback"
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-save-status={saveStatus}
          >
            {`Board state: ${saveMessage}`}
          </p>
        )}
        <BoardPersistence.Provider value={boardPersistence}>
          <BoardMemory.Provider value={memory}>
            <BoardMemoryPanel.Provider value="">
              <FormSubmissionLifetime.Provider value={submissionLifetime}>
                <TableSubmissions.Provider value={tableSubmissions}>
                  <Blocks
                    blocks={noted.blocks}
                    boardAlign={noted.align}
                    boardTextAlign={noted.textAlign}
                    boardFollowUps={noted.followUps}
                  />
                </TableSubmissions.Provider>
              </FormSubmissionLifetime.Provider>
            </BoardMemoryPanel.Provider>
          </BoardMemory.Provider>
        </BoardPersistence.Provider>
      </BlockActions.Provider>
    </RenderCapabilities.Provider>
    </HostCapsContext.Provider>
  );
}
