import { useEffect, useState } from "react";

type Protection = "checking" | "available" | "protected" | "denied" | "unavailable";

export default function StorageStatus() {
  const [protection, setProtection] = useState<Protection>("checking");
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    const storage = navigator.storage;
    if (!storage?.persisted || !storage.persist) {
      setProtection("unavailable");
      return;
    }
    let mounted = true;
    void storage.persisted().then(
      (persistent) => { if (mounted) setProtection(persistent ? "protected" : "available"); },
      () => { if (mounted) setProtection("unavailable"); },
    );
    return () => { mounted = false; };
  }, []);

  async function protectStorage() {
    setRequesting(true);
    try {
      setProtection(await navigator.storage.persist() ? "protected" : "denied");
    } catch {
      setProtection("denied");
    } finally {
      setRequesting(false);
    }
  }

  const label = {
    checking: "Checking local storage…",
    available: "Local browser storage",
    protected: "Browser storage protected",
    denied: "Browser may clear local storage",
    unavailable: "Storage protection unavailable",
  }[protection];

  return (
    <div className="storage-status">
      <span role="status">{label}</span>
      {(protection === "available" || protection === "denied") && (
        <button className="storage-protection-button" disabled={requesting} onClick={() => void protectStorage()}>
          {requesting ? "Requesting…" : "Protect browser storage"}
        </button>
      )}
    </div>
  );
}
