export const activityLabels = {
  teaching: "Nastava",
  exam: "Ispitni rok",
  midterm: "Kolokvijum",
  break: "Neradni dan",
  quiet: "Bez nastavnih aktivnosti",
  unknown: "Nema podataka",
} as const;

export type Activity = keyof typeof activityLabels;
export type ActivityDay = {
  date: string;
  name: string;
  activity: Activity;
  editable: boolean;
};

const sourceCategories: Record<string, Activity> = {
  "nastavni dan": "teaching",
  "ispitni rok": "exam",
  "kolokvijumska nedelja": "midterm",
  "neradni dan": "break",
  "bez nastavnih aktivnosti": "quiet",
};

export function calendarActivity(
  category: string,
  teaching: boolean,
): Activity {
  return sourceCategories[category] ?? (teaching ? "teaching" : "break");
}
