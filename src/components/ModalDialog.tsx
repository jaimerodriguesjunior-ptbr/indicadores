"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  function isOutside(e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) {
    const r = dialog.getBoundingClientRect();
    return (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    );
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`app-dialog ${maxWidthClass ?? ""}`}
      onClose={() => {
        if (open) onClose();
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        pressedOutsideRef.current = isOutside(e, dialog);
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (pressedOutsideRef.current && isOutside(e, dialog)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
    >
      <div
        className="flex items-start justify-between gap-4 px-5 py-4 border-b"
        style={{ borderColor: "var(--color-border)" }}
      >
        <div className="min-w-0">
          <h1 id={titleId} className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
            {title}
          </h1>
          {subtitle ? (
            <p className="text-sm mt-0.5" style={{ color: "var(--color-ink-muted)" }}>
              {subtitle}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar janela"
          className="btn btn-ghost px-2 min-h-8 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="overflow-y-auto px-5 py-4">{children}</div>
    </dialog>
  );
}
