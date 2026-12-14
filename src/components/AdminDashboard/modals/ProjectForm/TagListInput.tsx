import React, { useId } from "react";
import { LuPlus, LuX } from "react-icons/lu";

interface TagListInputProps {
  items: string[];
  inputValue: string;
  onInputChange: (value: string) => void;
  onAdd: () => void;
  onRemove: (item: string) => void;
  label: string;
  placeholder: string;
  inputType?: string;
  /** What a remove button names: the item by default. */
  getRemoveLabel?: (item: string) => string;
}

/** A list you add to one item at a time: the field and its +, then the items as chips. */
export const TagListInput: React.FC<TagListInputProps> = ({
  items,
  inputValue,
  onInputChange,
  onAdd,
  onRemove,
  label,
  placeholder,
  inputType = "text",
  getRemoveLabel = (item) => item,
}) => {
  const id = useId();
  return (
    <div className="lp-form-field lp-span">
      <label htmlFor={id} className="lp-label">
        {label}
      </label>
      <div className="lp-tag-add">
        <input
          id={id}
          type={inputType}
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            // Enter adds the item instead of saving the whole project.
            if (e.key === "Enter") {
              e.preventDefault();
              onAdd();
            }
          }}
          className="dash-field"
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={onAdd}
          aria-label={`Add to ${label.toLowerCase()}`}
          className="rd-btn rd-btn-secondary cw-icon-btn"
        >
          <LuPlus aria-hidden="true" />
        </button>
      </div>
      {items.length > 0 && (
        // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
        <ul role="list" className="lp-tags" aria-label={label}>
          {items.map((item) => (
            <li key={item} className="lp-tag">
              <span className="lp-tag-text" title={item}>
                {item}
              </span>
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={`Remove ${getRemoveLabel(item)}`}
              >
                <LuX aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
