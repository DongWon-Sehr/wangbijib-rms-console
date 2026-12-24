/** Red asterisk after a required field's label. Visual only: the input carries `required` and the form blocks saving. */
export function RequiredMark() {
  return (
    <span className="ml-0.5 text-red-600" aria-hidden="true">
      *
    </span>
  );
}
