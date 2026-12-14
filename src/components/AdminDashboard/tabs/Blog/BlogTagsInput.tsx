import React from "react";
import { LuPlus, LuX } from "react-icons/lu";

interface BlogTagsInputProps {
  tags: string[];
  tagInput: string;
  setTagInput: (value: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
  theme: "light" | "dark";
}

export const BlogTagsInput: React.FC<BlogTagsInputProps> = ({
  tags,
  tagInput,
  setTagInput,
  onAddTag,
  onRemoveTag,
}) => (
  <div className="lp-form-field bl-span">
    <label htmlFor="bl-tag" className="lp-label">
      Tags
    </label>
    <div className="bl-tag-add">
      <input
        id="bl-tag"
        type="text"
        value={tagInput}
        onChange={(e) => setTagInput(e.target.value)}
        onKeyDown={(e) => {
          // Enter adds the tag instead of saving the whole post.
          if (e.key === "Enter") {
            e.preventDefault();
            onAddTag();
          }
        }}
        className="dash-field"
        placeholder="Add a tag and press Enter"
      />
      <button
        type="button"
        onClick={onAddTag}
        aria-label="Add tag"
        className="rd-btn rd-btn-secondary cw-icon-btn"
      >
        <LuPlus aria-hidden="true" />
      </button>
    </div>
    {tags.length > 0 && (
      // eslint-disable-next-line jsx-a11y/no-redundant-roles -- Safari drops list semantics once list-style is none
      <ul role="list" className="bl-tags" aria-label="Tags on this post">
        {tags.map((tag) => (
          <li key={tag} className="bl-tag">
            {tag}
            <button type="button" onClick={() => onRemoveTag(tag)} aria-label={`Remove ${tag}`}>
              <LuX aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    )}
  </div>
);
