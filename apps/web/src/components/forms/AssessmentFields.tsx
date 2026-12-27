import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useSchoolZoneElsewhere } from "../../hooks/useSchoolZoneElsewhere";
import { MAX_YEAR, MIN_YEAR } from "../../lib/upload/normalize";
import type { EditErrors, EditValues } from "../../utils/assessmentEdit";
import { zoneCity } from "../../utils/timeZone";
import StatusSelect from "../tables/assessments/StatusSelect";
import { Checkbox } from "../ui/checkbox";
import CourseCombobox from "../ui/CourseCombobox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

type TextField = Exclude<keyof EditValues, "status" | "isBonus">;

interface FieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}

const Field = ({ label, htmlFor, hint, error, className, children }: FieldProps) => (
  <div className={cn("min-w-0 space-y-1.5", className)}>
    <Label htmlFor={htmlFor}>{label}</Label>
    {children}
    {hint && (
      <p id={`${htmlFor}-hint`} className="text-meta break-words text-muted-foreground">
        {hint}
      </p>
    )}
    {error && (
      <p id={`${htmlFor}-error`} role="alert" className="text-body text-destructive">
        {error}
      </p>
    )}
  </div>
);

export const fieldId = (idPrefix: string, name: string) => `${idPrefix}-${name}`;

interface AssessmentFieldsProps {
  idPrefix: string;
  values: EditValues;
  errors: EditErrors;
  onChange: (edit: Partial<EditValues>) => void;
  /** The courses to offer. */
  courses: string[];
  courseColors: Record<string, string>;
  /** The fields left out, because the form's place already says them or the student hides them. */
  hidden?: ("dueDate" | "weight" | "status")[];
  /** What the outline said about a due date that needs checking. */
  dateHint?: string;
  /** Shows an example in each empty field of a new assessment. */
  isNew?: boolean;
  autoFocus?: boolean;
}

/**
 * An assessment's fields, the same ones in the same order wherever one is added or edited. Their
 * columns follow the width of the `@container/list` around the form (`list-*`, globals.css): one
 * field a line on a phone, two lines on a laptop, a single line on a wide screen.
 */
const AssessmentFields = ({
  idPrefix,
  values,
  errors,
  onChange,
  courses,
  courseColors,
  hidden = [],
  dateHint,
  isNew = false,
  autoFocus = false,
}: AssessmentFieldsProps) => {
  const showWeight = !hidden.includes("weight");
  const schoolZone = useSchoolZoneElsewhere();
  // The form is in the school's time, as an outline is, which needs saying on another clock
  const timeHint = schoolZone ? `${zoneCity(schoolZone)} time` : undefined;
  const bonusId = fieldId(idPrefix, "isBonus");

  const field = (name: TextField) => {
    const id = fieldId(idPrefix, name);
    const describedBy = [
      name === "dueDate" && dateHint ? `${id}-hint` : null,
      name === "dueTime" && timeHint ? `${id}-hint` : null,
      errors[name] ? `${id}-error` : null,
    ]
      .filter(Boolean)
      .join(" ");
    return {
      id,
      name,
      value: values[name],
      "aria-invalid": errors[name] !== undefined,
      "aria-describedby": describedBy || undefined,
    };
  };
  const input = (name: TextField) => ({
    ...field(name),
    onChange: (e: { target: { value: string } }) => onChange({ [name]: e.target.value }),
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 items-start gap-4 list-sm:grid-cols-2 list-md:grid-cols-12 list-xl:flex">
        <Field
          label="Name"
          htmlFor={fieldId(idPrefix, "assignmentName")}
          error={errors.assignmentName}
          className="list-sm:col-span-2 list-md:col-span-7 list-xl:flex-[1.6]"
        >
          <Input
            {...input("assignmentName")}
            type="text"
            autoFocus={autoFocus}
            placeholder={isNew ? "Midterm exam" : undefined}
          />
        </Field>
        <Field
          label="Course"
          htmlFor={fieldId(idPrefix, "courseName")}
          error={errors.courseName}
          className="list-sm:col-span-2 list-md:col-span-5 list-xl:flex-1"
        >
          <CourseCombobox
            {...field("courseName")}
            onValueChange={(courseName) => onChange({ courseName })}
            courses={courses}
            courseColors={courseColors}
            placeholder={
              isNew ? (courses.length > 0 ? "Choose or type a course" : "CIS 3760") : undefined
            }
          />
        </Field>
        {!hidden.includes("dueDate") && (
          <Field
            label="Due date"
            htmlFor={fieldId(idPrefix, "dueDate")}
            hint={dateHint}
            error={errors.dueDate}
            className={cn(
              "list-sm:col-span-2 list-xl:w-40",
              showWeight ? "list-md:col-span-3" : "list-md:col-span-4",
            )}
          >
            <Input
              {...input("dueDate")}
              type="date"
              min={`${MIN_YEAR}-01-01`}
              max={`${MAX_YEAR}-12-31`}
            />
          </Field>
        )}
        <Field
          label="Due time"
          htmlFor={fieldId(idPrefix, "dueTime")}
          hint={timeHint}
          error={errors.dueTime}
          className={cn(
            "list-xl:w-36",
            showWeight ? "list-md:col-span-3" : "list-sm:col-span-2 list-md:col-span-4",
          )}
        >
          <Input {...input("dueTime")} type="time" />
        </Field>
        {showWeight && (
          <Field
            label="Weight (%)"
            htmlFor={fieldId(idPrefix, "weight")}
            error={errors.weight}
            className="list-md:col-span-2 list-xl:w-28"
          >
            <Input
              {...input("weight")}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={isNew ? "Optional" : undefined}
            />
          </Field>
        )}
        {!hidden.includes("status") && (
          <Field label="Status" className="list-sm:col-span-2 list-md:col-span-4 list-xl:w-44">
            <StatusSelect
              value={values.status}
              onChange={(status) => onChange({ status })}
              className="w-full"
            />
          </Field>
        )}
      </div>
      <Label htmlFor={bonusId} className="flex min-h-11 w-fit cursor-pointer items-center gap-3">
        <Checkbox
          id={bonusId}
          checked={values.isBonus}
          onCheckedChange={(checked) => onChange({ isBonus: checked === true })}
          aria-labelledby={`${bonusId}-label`}
          aria-describedby={`${bonusId}-hint`}
        />
        <span>
          <span id={`${bonusId}-label`} className="block">
            Bonus
          </span>
          <span
            id={`${bonusId}-hint`}
            className="block text-meta font-normal text-muted-foreground"
          >
            Doing it can only raise your grade. Skipping it costs nothing.
          </span>
        </span>
      </Label>
    </div>
  );
};

export default AssessmentFields;
