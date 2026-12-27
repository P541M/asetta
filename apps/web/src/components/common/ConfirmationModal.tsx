import React, { ReactNode, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "../ui/button";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useScrollLock } from "../../hooks/useScrollLock";

interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (e?: React.FormEvent) => void;
  title: string;
  message: ReactNode;
  confirmText?: string;
  cancelText?: string;
  isDestructive?: boolean;
  /** The answer is on its way: Confirm does nothing until it is in, and closing still works. */
  isConfirming?: boolean;
  confirmingText?: string;
}

/** Small decision dialog on the standard overlay recipe. */
const ConfirmationModal = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  isDestructive = false,
  isConfirming = false,
  confirmingText = confirmText,
}: ConfirmationModalProps) => {
  useScrollLock(isOpen);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose, isOpen);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-150 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm surface-30 surface-inset-5 bg-card shadow-lg outline-hidden"
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-1">
          <h3 className="text-heading text-foreground">{title}</h3>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground"
            onClick={onClose}
            aria-label="Close"
          >
            <X aria-hidden />
          </Button>
        </div>
        <div className="px-5 pb-5">
          <div className="text-body text-muted-foreground">{message}</div>
          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {cancelText}
            </Button>
            <Button
              type="button"
              variant={isDestructive ? "destructive" : "default"}
              // Not `disabled`: that drops the focus to the body, where Escape and Tab are ignored
              aria-disabled={isConfirming || undefined}
              onClick={() => {
                if (!isConfirming) onConfirm();
              }}
            >
              {isConfirming ? confirmingText : confirmText}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationModal;
