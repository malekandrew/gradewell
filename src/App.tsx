import { useCallback, useEffect, useState } from "react";
import { appInfo, getSettings, runSetupCheck, type SetupReport } from "./lib/api";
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
  const [skillsVersion, setSkillsVersion] = useState<string | null>(null);
  const updater = useUpdater({ checkOnStart: false });
  const { checkNow } = updater;
  const openSetup = useCallback(() => setScreen("setup"), []);

  useEffect(() => {
    void appInfo().then((i) => {
      setVersion(i.version);
      setSkillsVersion(i.skillsVersion ?? null);
    });
  }, []);

  // Look for an update on launch, unless the user turned that off.
  useEffect(() => {
    void getSettings()
      .then((s) => {
        if (s.updates.checkOnStart) void checkNow();
      })
      .catch(() => checkNow());
  }, [checkNow]);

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
      onCheckUpdates={checkNow}
      onOpenSetup={openSetup}
      version={version}
      skillsVersion={skillsVersion}
    />
  );
}
