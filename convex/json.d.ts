declare module "*/counts.json" {
  const value: Record<
    | "articles"
    | "equipment"
    | "glossary"
    | "materials"
    | "parameters"
    | "plants"
    | "problems"
    | "species",
    number
  >;
  export default value;
}
declare module "*.json" {
  const value: unknown;
  export default value;
}
