// Development only: the data sets the dev toggle can switch between.

export type DevDataset = "demo" | "worst" | "empty" | "one" | "full";
export const DEV_DATASETS: { id: DevDataset; label: string }[] = [
  { id: "demo", label: "Demo data" },
  { id: "worst", label: "Worst case" },
  { id: "empty", label: "Empty" },
  { id: "one", label: "One" },
  { id: "full", label: "At the caps" },
];

export function isDevDataset(value: string | undefined): value is Exclude<DevDataset, "demo"> {
  return process.env.NODE_ENV !== "production" && !!value && value !== "demo" && DEV_DATASETS.some((d) => d.id === value);
}
