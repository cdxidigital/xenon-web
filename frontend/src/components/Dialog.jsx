import React, { useEffect } from "react";
import { X } from "lucide-react";

export default function Dialog({ title, onClose, children, testid = "dialog" }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="x-modal-backdrop fixed inset-0 z-[60] flex items-center justify-center p-4"
      data-testid={testid}
      role="presentation"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events
      onClick={onClose}
    >
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div
        className="w-full max-w-md x-card p-5 x-scale-in"
        role="dialog"
        aria-modal="true"
        aria-label={title || "dialog"}
        onClick={(e) => e.stopPropagation()}
        data-testid={`${testid}-panel`}
      >
        {title && (
          <div className="flex items-center mb-4">
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            <div className="flex-1" />
            <button
              className="x-btn-icon"
              onClick={onClose}
              data-testid={`${testid}-close`}
              aria-label="close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
        {!title && (
          <div className="flex items-center mb-2 -mt-1">
            <div className="flex-1" />
            <button
              className="x-btn-icon"
              onClick={onClose}
              data-testid={`${testid}-close`}
              aria-label="close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
