import { useState } from "react";
import { ModalSurface } from "./ModalSurface";

export function CopyPreview({
  text,
  onClose,
  title = "Copy selected items",
  description = "Review this text before copying. Nothing is sent to ChatGPT.",
  copiedMessage = "Copied. Paste into ChatGPT when you are ready.",
}: {
  text: string;
  onClose: () => void;
  title?: string;
  description?: string;
  copiedMessage?: string;
}) {
  const [notice, setNotice] = useState("");
  return (
    <ModalSurface
      ariaLabel={title}
      backdropClassName="modal-backdrop"
      className="hp-modal"
      onClose={onClose}
    >
      <h2>{title}</h2>
      <p>{description}</p>
      <label>
        Text to copy
        <textarea
          readOnly
          rows={12}
          value={text}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <p role="status">{notice}</p>
      <div className="hp-actions">
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setNotice(copiedMessage);
            } catch {
              setNotice(
                "Clipboard unavailable. Select the text above and copy it manually.",
              );
            }
          }}
        >
          Copy text
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </ModalSurface>
  );
}
