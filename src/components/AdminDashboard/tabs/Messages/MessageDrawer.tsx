import React, { useEffect, useId, useState } from "react";
import {
  LuCalendar,
  LuMail,
  LuMailOpen,
  LuMessageSquareText,
  LuReply,
  LuSend,
  LuTrash2,
} from "react-icons/lu";
import type { Message } from "@/types";
import { apiUrl } from "@/utils/apiUrl";
import { adminHeaders } from "@/services/api/adminHeaders";
import { DetailDrawer, DrawerSection } from "../../shell/DetailDrawer";
import { useDash } from "../../shell/DashContext";
import { DISCARD, useConfirmOrNative } from "../../ConfirmContext";
import { AutoTextarea } from "../shared/AutoTextarea";
import { Facts, dateTime, initials } from "../shared/listKit";
import { STATUS_LABEL, STATUS_TONE, statusOf, type MessageStatus } from "./messageView";

type Props = {
  message: Message | null;
  theme: "light" | "dark";
  onClose: () => void;
  onStatus: (id: string, status: MessageStatus) => void;
  onDelete?: (m: Message) => Promise<boolean>;
};

/** One message: who wrote, what they said, and a reply box that sends by email. */
export function MessageDrawer({ message, theme, onClose, onStatus, onDelete }: Props) {
  const { toast } = useDash();
  const confirm = useConfirmOrNative();
  const formId = useId();
  const [subject, setSubject] = useState("");
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  // A fresh reply for each message opened.
  useEffect(() => {
    if (!message) return;
    setSubject(`Re: ${message.subject || "your message"}`);
    setReply("");
    setError("");
  }, [message?.$id]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = async () => {
    if (sending) return;
    if (reply.trim() && !(await confirm(DISCARD))) return;
    onClose();
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message || sending) return;
    if (!reply.trim()) {
      setError("Write a reply first.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const res = await fetch(apiUrl("/api/send-message-reply"), {
        method: "POST",
        headers: await adminHeaders(),
        body: JSON.stringify({
          to: message.email,
          subject,
          message: reply,
          recipientName: message.name,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`send failed (${res.status})`);
      // Only marked replied once the email has actually gone.
      onStatus(message.$id, "replied");
      toast.success(`Reply sent to ${message.name || message.email}.`);
      setReply("");
      onClose();
    } catch {
      setError("Couldn't send the reply. Nothing was sent; try again.");
    } finally {
      setSending(false);
    }
  };

  const status = message ? statusOf(message) : "new";

  return (
    <DetailDrawer
      open={!!message}
      onClose={() => void close()}
      theme={theme}
      lead={
        message && (
          <span className="cw-avatar cw-avatar-lg" aria-hidden="true">
            {initials(message.name)}
          </span>
        )
      }
      title={message?.name || message?.email}
      subtitle={message?.subject || "No subject"}
      footer={
        message && (
          <>
            <button
              type="submit"
              form={formId}
              className="rd-btn rd-btn-primary cw-btn"
              aria-disabled={sending || undefined}
            >
              <LuSend aria-hidden="true" /> {sending ? "Sending…" : "Send reply"}
            </button>
            <button
              type="button"
              className="rd-btn rd-btn-secondary cw-btn"
              onClick={() => onStatus(message.$id, status === "new" ? "read" : "new")}
            >
              {status === "new" ? (
                <>
                  <LuMailOpen aria-hidden="true" /> Mark as read
                </>
              ) : (
                <>
                  <LuMail aria-hidden="true" /> Mark as unread
                </>
              )}
            </button>
            {onDelete && (
              <button
                type="button"
                className="cw-delete lp-end"
                onClick={async () => {
                  if (await onDelete(message)) onClose();
                }}
              >
                <LuTrash2 aria-hidden="true" /> Delete message
              </button>
            )}
          </>
        )
      }
    >
      {message && (
        <>
          <div className="ms-facts">
            <Facts
              label="About this message"
              facts={[
                {
                  icon: LuCalendar,
                  label: "Received",
                  value: dateTime(message.$createdAt) || "Unknown",
                },
                {
                  icon: LuMailOpen,
                  label: "Status",
                  value: (
                    <span className="cw-status" data-tone={STATUS_TONE[status]}>
                      {STATUS_LABEL[status]}
                    </span>
                  ),
                },
                {
                  icon: LuMail,
                  label: "Email",
                  value: (
                    <a className="lp-mail" href={`mailto:${message.email}`}>
                      {message.email}
                    </a>
                  ),
                },
              ]}
            />
          </div>

          <DrawerSection icon={LuMessageSquareText} title="Their message">
            <p className="lp-letter">{message.message || "No message text."}</p>
          </DrawerSection>

          <DrawerSection icon={LuReply} title={`Reply to ${message.name || message.email}`}>
            <form id={formId} className="ms-reply" onSubmit={(e) => void send(e)} noValidate>
              <div>
                <label className="lp-label" htmlFor={`${formId}-subject`}>
                  Subject
                </label>
                <input
                  id={`${formId}-subject`}
                  className="dash-field"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  readOnly={sending}
                />
              </div>
              <div>
                <label className="lp-label" htmlFor={`${formId}-reply`}>
                  Your reply
                </label>
                <AutoTextarea
                  id={`${formId}-reply`}
                  className="dash-field lp-prose"
                  rows={6}
                  value={reply}
                  onChange={(e) => {
                    setReply(e.target.value);
                    if (error) setError("");
                  }}
                  readOnly={sending}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={`${formId}-hint${error ? ` ${formId}-err` : ""}`}
                />
                <p id={`${formId}-hint`} className="lp-hint">
                  Goes to {message.email} by email, and the message is then marked replied.
                </p>
                {error && (
                  <p id={`${formId}-err`} className="lp-field-error" role="alert">
                    {error}
                  </p>
                )}
              </div>
            </form>
          </DrawerSection>
        </>
      )}
    </DetailDrawer>
  );
}
