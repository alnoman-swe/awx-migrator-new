import type { TransformId } from "@/lib/types";

export const TRANSFORMS: { value: TransformId; label: string }[] = [
  { value: "none", label: "As is" },
  { value: "trim", label: "Trim spaces" },
  { value: "title", label: "Title Case" },
  { value: "upper", label: "UPPERCASE" },
  { value: "lower", label: "lowercase" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone digits" },
  { value: "number", label: "Number" },
  { value: "int", label: "Whole number" },
  { value: "bool", label: "Yes/No" },
  { value: "date", label: "Date" },
  { value: "first_name", label: "First name of full name" },
  { value: "last_name", label: "Last name of full name" },
  { value: "vehicle_year", label: "Year from vehicle text" },
  { value: "vehicle_make", label: "Make from vehicle text" },
  { value: "vehicle_model", label: "Model from vehicle text" },
  { value: "concat", label: "Join several columns" },
  { value: "constant", label: "Same value for all rows" },
];
