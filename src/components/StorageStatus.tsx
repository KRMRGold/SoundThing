import { useEffect, useState } from "react";

type Protection = "checking" | "available" | "protected" | "denied" | "unavailable";

export interface StorageProtection {
  protection: Protection;
  usage: string;
  usageRatio: number;
  requesting: boolean;
  result: string;
  protectStorage: () => Promise<void>;
  /** Denied/unavailable protection or nearly-full storage: worth a
   * footer warning. Merely not-yet-protected ("available") is not —
   * that is most browsers, and the control lives in Settings now. */
  atRisk: boolean;
}

// Shared by the Settings control (beside Save/Save As) and the footer
// warning, so protecting storage in Settings clears the footer at once.
export function useStorageProtection(): StorageProtection {
  const [protection, setProtection] = useState<Protection>("checking");
  const [usage, setUsage] = useState<string>("");
  const [usageRatio, setUsageRatio] = useState(0);
  const [requesting, setRequesting] = useState(false);
  // Result of the last Protect click, so pressing it always visibly
  // answers (granted / declined / already protected) instead of
  // silently doing whatever the browser decided.
  const [result, setResult] = useState<string>("");

  useEffect(() => {
    const storage = navigator.storage;
    if (!storage?.persisted || !storage.persist) {
      setProtection("unavailable");
      return;
    }
    let mounted = true;
    void storage.estimate?.().then(({ usage: used, quota }) => {
      if (!mounted || used === undefined || !quota) return;
      const mb = (bytes: number) => `${(bytes / 1_000_000).toFixed(bytes >= 100_000_000 ? 0 : 1)} MB`;
      setUsage(`Using ${mb(used)} of about ${mb(quota)} browser storage.`);
      setUsageRatio(used / quota);
    }, () => {});
    void storage.persisted().then(
      (persistent) => { if (mounted) setProtection(persistent ? "protected" : "available"); },
      () => { if (mounted) setProtection("unavailable"); },
    );
    return () => { mounted = false; };
  }, []);

  async function protectStorage() {
    if (protection === "protected") {
      setResult("Already protected — the browser is keeping local projects and samples.");
      return;
    }
    if (protection === "unavailable" || protection === "checking") {
      setResult("Storage protection is unavailable in this browser — save project files for backup.");
      return;
    }
    setRequesting(true);
    try {
      const persistent = await navigator.storage.persisted().catch(() => false)
        || await navigator.storage.persist();
      setProtection(persistent ? "protected" : "denied");
      setResult(persistent
        ? "Local storage protected from auto-clear ✓ — the browser will keep local projects and samples."
        : "Browser declined storage protection — local projects can still be auto-cleared; save project files for backup.");
    } catch {
      setProtection("denied");
      setResult("Browser declined storage protection — local projects can still be auto-cleared; save project files for backup.");
    } finally {
      setRequesting(false);
    }
  }

  return {
    protection, usage, usageRatio, requesting, result, protectStorage,
    atRisk: protection === "denied" || protection === "unavailable" || usageRatio >= 0.9,
  };
}

// navigator.storage.persist(): asks the browser not to auto-clear
// this site's local storage (saved projects/samples) when space runs
// low. It does not back anything up or send it anywhere.
export default function StorageStatus({ storage }: { storage: StorageProtection }) {
  const { protection, usage, requesting, result } = storage;
  const label = {
    checking: "Checking local storage…",
    available: "Local storage not protected",
    protected: "Local storage protected from auto-clear",
    denied: "Browser declined storage protection",
    unavailable: "Storage protection unavailable in this browser",
  }[protection];
  const explanation = "Asks your browser to keep SoundThing's local projects and samples "
    + "instead of auto-clearing them when storage runs low. Nothing is uploaded.";

  return (
    <div className="storage-status" data-protection={protection}>
      <span role="status" title={explanation}>{result || label}{usage ? ` ${usage}` : ""}</span>
      <button type="button" className="toolbar-button storage-protection-button" disabled={requesting}
        aria-pressed={protection === "protected"}
        title={explanation} onClick={() => void storage.protectStorage()}>
        {requesting ? "Requesting…" : protection === "protected"
          ? "Storage protected ✓" : protection === "denied"
            ? "Ask again to protect local storage" : "Protect local storage"}
      </button>
    </div>
  );
}
