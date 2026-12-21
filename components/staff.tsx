export type Subject = { id: number; name: string };
export type Person = { id: number; first_name: string; last_name: string };
export type Options = {
  subjects: Subject[];
  groups: {
    code: string;
    year: number;
    program: string;
    module: string | null;
  }[];
  students: (Person & {
    username: string;
    program?: string | null;
    groups?: { academic_year: string; group_code: string }[];
  })[];
};

export function fullName(person: { first_name: string; last_name: string }) {
  return `${person.first_name} ${person.last_name}`;
}
