import { useEffect, useState } from "react";
import { appInfo, runSetupCheck, type SetupReport } from "./lib/api";
import { useUpdater } from "./lib/updater";
import { SetupCheck } from "./screens/SetupCheck";
import { Library } from "./screens/Library";

const SETUP_DONE = "gradewell.setupDone";

export function App() {
  const [screen, setScreen] = useState<"setup" | "library">(
    localStorage.getItem(SETUP_DONE) ? "library" : "setup",
  );
  const [report, setReport] = useState<SetupReport | null>(null);
  const [version, setVersion] = useState("");
  const updater = useUpdater();

  useEffect(() => {
    void appInfo().then((i) => setVersion(i.version));
  }, []);

  // Re-check quietly on every launch so the sidebar status stays truthful.
  useEffect(() => {
    if (screen === "library") void runSetupCheck().then(setReport).catch(() => setReport(null));
  }, [screen]);

  if (screen === "setup") {
    return (
      <SetupCheck
        update={updater.state}
        onInstallUpdate={updater.install}
        onContinue={() => {
          localStorage.setItem(SETUP_DONE, "1");
          setScreen("library");
        }}
      />
    );
  }
  return (
    <Library
      report={report}
      update={updater.state}
      onInstallUpdate={updater.install}
      onOpenSetup={() => setScreen("setup")}
      version={version}
    />
  );
}
