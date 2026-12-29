/** Short messages appear at the bottom of the window. Here that is where the controls are, so they go above them. */
export function RaiseMessages({ by }: { by: string }) {
  return <style>{`:root { --cover-bottom: ${by}; }`}</style>;
}
