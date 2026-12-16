import type { UpdateState } from "../lib/updater";

export function UpdateBanner({ state, onInstall }: { state: UpdateState; onInstall: () => void }) {
  if (state.kind === "available") {
    return (
      <div className="update-banner" role="status">
        <span>Gradewell {state.version} is available.</span>
        <button type="button" className="btn btn-primary" onClick={onInstall}>
          Install and restart
        </button>
      </div>
    );
  }
  if (state.kind === "downloading") {
    return (
      <div className="update-banner" role="status">
        <span>
          Downloading {state.version}
          {state.percent !== null ? ` · ${state.percent}%` : "…"}
        </span>
      </div>
    );
  }
  return null;
}
