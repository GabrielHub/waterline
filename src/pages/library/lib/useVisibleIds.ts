import { useCallback, useState } from "react";

const NONE: readonly string[] = [];

/** Ids of the items on screen. The list only changes when the ids do, whatever array the items arrive in. */
export function useVisibleIds(): [readonly string[], (items: readonly { id: string }[]) => void] {
  const [ids, setIds] = useState(NONE);
  const report = useCallback((items: readonly { id: string }[]) => {
    setIds((now) =>
      now.length === items.length && now.every((id, i) => id === items[i].id)
        ? now
        : items.map((item) => item.id),
    );
  }, []);
  return [ids, report];
}
