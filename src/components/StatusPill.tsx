import type { CheckStatus } from "../lib/api";

const LABEL: Record<CheckStatus | "checking", string> = {
  ready: "Ready",
  warning: "Check",
  missing: "Missing",
  optional: "Optional",
  checking: "Checking…",
};

export function StatusPill({ status }: { status: CheckStatus | "checking" }) {
  return <span className={`pill pill-${status}`}>{LABEL[status]}</span>;
}
