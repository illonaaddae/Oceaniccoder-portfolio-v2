import React from "react";
import { LuStar } from "react-icons/lu";
import { KIND_OPTIONS, STATUS_OPTIONS } from "./constants";
import type { FormFieldProps } from "./types";

/** Client or personal, the status, and featured: pills, like every other choice. */
export const StatusFields: React.FC<FormFieldProps> = ({ form, setForm, idp }) => (
  <>
    <div className="lp-form-field lp-span">
      <span id={`${idp}-kind`} className="lp-label">
        Type
      </span>
      <div className="dash-pills" role="group" aria-labelledby={`${idp}-kind`}>
        {KIND_OPTIONS.map((o) => (
          <button
            key={o.value}
            type="button"
            className="dash-pill"
            aria-pressed={form.kind === o.value}
            aria-describedby={`${idp}-kind-hint`}
            onClick={() => setForm({ ...form, kind: o.value === "client" ? "client" : "personal" })}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p id={`${idp}-kind-hint`} className="lp-hint">
        Client projects are listed with your client work on the Projects page. Personal ones go
        under Personal projects.
      </p>
    </div>
    <div className="lp-form-field lp-span">
      <span id={`${idp}-status`} className="lp-label">
        Status
      </span>
      <div className="lp-toggles">
        <div className="dash-pills" role="group" aria-labelledby={`${idp}-status`}>
          {STATUS_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              className="dash-pill"
              aria-pressed={form.status === o.value}
              onClick={() => setForm({ ...form, status: o.value })}
            >
              {o.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="dash-pill lp-star"
          aria-pressed={form.featured}
          onClick={() => setForm({ ...form, featured: !form.featured })}
        >
          <LuStar aria-hidden="true" /> Featured project
        </button>
      </div>
    </div>
  </>
);
