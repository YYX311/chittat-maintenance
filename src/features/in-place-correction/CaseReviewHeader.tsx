import React from "react";
import type { BallState } from "../../api/v1/types";
import { HandoverBallBadge } from "../handover-ball/HandoverBallBadge";
import type { UiLang } from "../handover-ball/ballState";

interface CaseReviewHeaderProps {
  caseNumber: string;
  title: string;
  statusDescription: string;
  ballState: BallState;
  completeness: number;
  completenessLabel: string;
  saveStatus: string;
  saveHint: string;
  confirmLabel: string;
  assignment?: React.ReactNode;
  disabled?: boolean;
  confirmDisabled?: boolean;
  onConfirm?: () => void;
  lang: UiLang;
}

export function CaseReviewHeader({ caseNumber, title, statusDescription, ballState, completeness,
  completenessLabel, saveStatus, saveHint, confirmLabel, assignment, disabled, confirmDisabled,
  onConfirm, lang }: CaseReviewHeaderProps) {
  return (
    <header className="case-review-header" data-testid="case-review-header">
      <h1 aria-label={`${title} · ${caseNumber}`} title={`${title} · ${statusDescription}`}>{caseNumber}</h1>
      <HandoverBallBadge ballState={ballState} lang={lang} compact />
      {assignment}
      <span className="case-review-percent l0-sr-only" aria-label={`${completenessLabel} ${completeness}%`} title={completenessLabel}>
        {completeness}%
      </span>
      <small className="case-review-save" title={saveHint} role="status">{saveStatus}</small>
      <div className="case-review-actions">
        {onConfirm && <button type="button" className="ux-btn primary" disabled={disabled || confirmDisabled} onClick={onConfirm}>{confirmLabel}</button>}
      </div>
    </header>
  );
}
