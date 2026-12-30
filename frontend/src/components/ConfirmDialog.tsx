import { createContext, useContext, useId, useRef, type ReactNode } from "react";
import { Button, type ButtonProps, type ButtonSize } from "./Button";
import { useDialogFocus } from "./useDialogFocus";
import "./ConfirmDialog.css";

/**
 * Footer buttons share one size per screen kind (docs/design/danger-and-dialog-buttons.md):
 * 40 on wide operator screens, 48 on narrow field and participant screens.
 */
const FooterSize = createContext<ButtonSize>(40);

/** A footer button of a ConfirmDialog. The dialog sets its size; the caller picks the variant. */
export function DialogAction(props: Omit<ButtonProps, "size">) {
  return <Button type="button" {...props} size={useContext(FooterSize)} />;
}

export function ConfirmDialog({
  title,
  children,
  dismiss,
  dismissDisabled = false,
  actions,
  onClose,
  touch = false,
  scroll = false,
  portrait = false,
  sheet = false,
}: {
  title: string;
  children: ReactNode;
  /** Label of the button that only closes the dialog. It is always the quiet secondary button and calls onClose. */
  dismiss: string;
  dismissDisabled?: boolean;
  /** The deciding buttons, as DialogAction, placed after the dismiss button. */
  actions?: ReactNode;
  onClose: () => void;
  /** Narrow field or participant screen: 48px footer buttons instead of 40px. */
  touch?: boolean;
  /** Long bodies scroll inside the panel so the footer stays reachable on a phone. */
  scroll?: boolean;
  /** A 3:4 portrait panel for one roster seen large, such as a group on 조 편성. */
  portrait?: boolean;
  /** On a phone the panel rises from the bottom edge as a sheet; wider screens keep the centred dialog. */
  sheet?: boolean;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(dialogRef, onClose);
  return (
    <div className={`confirm-dialog${sheet ? " confirm-dialog--sheet" : ""}`}>
      <div
        ref={dialogRef}
        className={`confirm-dialog__panel${scroll ? " confirm-dialog__panel--scroll" : ""}${portrait ? " confirm-dialog__panel--portrait" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h2 id={titleId} className="confirm-dialog__title">
          {title}
        </h2>
        <div className="confirm-dialog__body">{children}</div>
        <div className="confirm-dialog__footer">
          <FooterSize.Provider value={touch ? 48 : 40}>
            <DialogAction variant="secondary" disabled={dismissDisabled} onClick={onClose}>
              {dismiss}
            </DialogAction>
            {actions}
          </FooterSize.Provider>
        </div>
      </div>
    </div>
  );
}
