/**
 * Takes the reader to the first field in error, if there is one. What was typed there never reached the form, so
 * going on would drop it without a word.
 */
export function focusRefused(form: HTMLFormElement): boolean {
  const field = form.querySelector<HTMLElement>("[aria-invalid=true]");
  field?.focus();
  return field !== null;
}
