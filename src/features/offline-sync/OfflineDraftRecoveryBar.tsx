import React from "react";

interface OfflineDraftRecoveryBarProps {
  count: number;
  online: boolean;
  syncing: boolean;
  t: (hk: string, en: string) => string;
  onSync: () => void;
}

export function OfflineDraftRecoveryBar({ count, online, syncing, t, onSync }: OfflineDraftRecoveryBarProps) {
  if (!count) return null;
  return (
    <div className="offline-draft-recovery" data-testid="offline-draft-recovery">
      <span role="status">{t(`有 ${count} 項離線修改未同步`, `${count} offline change(s) pending`)}</span>
      <button type="button" disabled={!online || syncing} onClick={onSync}
        title={!online ? t("恢復連線後可同步", "Reconnect to sync") : undefined}>
        {syncing ? t("同步中…", "Syncing…") : t("立即同步", "Sync now")}
      </button>
    </div>
  );
}
