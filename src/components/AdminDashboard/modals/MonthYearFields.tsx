import { CustomSelect } from "@/components/ui/CustomSelect";
import { months } from "./EducationForm/constants";

const MONTHS = [{ value: "", label: "Not set" }, ...months];
const YEARS = (() => {
  const now = new Date().getFullYear();
  const out: { value: string; label: string }[] = [];
  for (let y = now + 6; y >= now - 40; y--) out.push({ value: String(y), label: String(y) });
  return out;
})();

/** Month and year, side by side, each a dropdown. */
export function MonthYear({
  label,
  idp,
  part,
  month,
  year,
  onMonth,
  onYear,
  theme,
  error,
}: {
  label: string;
  idp: string;
  part: string;
  month: string;
  year: string;
  onMonth: (v: string) => void;
  onYear: (v: string) => void;
  theme: "light" | "dark";
  error?: string;
}) {
  return (
    <>
      <div className="lp-form-field">
        <span id={`${idp}-${part}-m`} className="lp-label">
          {label} month
        </span>
        <CustomSelect
          value={month}
          onChange={onMonth}
          options={MONTHS}
          theme={theme}
          labelId={`${idp}-${part}-m`}
          placeholder="Month"
        />
      </div>
      <div className="lp-form-field" data-field={`${part}-year`}>
        <span id={`${idp}-${part}-y`} className="lp-label">
          {label} year
        </span>
        <CustomSelect
          value={year}
          onChange={onYear}
          options={YEARS}
          theme={theme}
          searchable
          labelId={`${idp}-${part}-y`}
          placeholder="Year"
        />
        {error && (
          <p className="lp-field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
}
