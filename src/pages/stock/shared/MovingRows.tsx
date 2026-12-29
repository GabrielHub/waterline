import { Component, createRef } from "react";
import type { ComponentProps } from "react";
import { isCalm, springEasing } from "../../../ui";

type Places = ReadonlyMap<string | undefined, number>;

/**
 * Holds rows that have `data-animal`. When they change places, or one before them comes or goes, they move there. It
 * is a class because only a class is asked for the old places right before the page changes.
 */
export class MovingRows extends Component<ComponentProps<"div">, object, Places> {
  private readonly root = createRef<HTMLDivElement>();

  /** Each row with its place below the top of the list. */
  private rows(): [HTMLElement, number][] {
    const list = this.root.current;
    if (!list) return [];
    return [...list.querySelectorAll<HTMLElement>("[data-animal]")].map((row) => [
      row,
      row.offsetTop - list.offsetTop,
    ]);
  }

  getSnapshotBeforeUpdate(): Places {
    return new Map(this.rows().map(([row, top]) => [row.dataset.animal, top]));
  }

  componentDidUpdate(_props: unknown, _state: unknown, before: Places): void {
    if (isCalm()) return;
    for (const [row, top] of this.rows()) {
      const by = (before.get(row.dataset.animal) ?? top) - top;
      if (by)
        row.animate(
          { translate: [`0 ${by}px`, "0 0"] },
          { duration: 420, easing: springEasing("settle") },
        );
    }
  }

  render() {
    return <div {...this.props} ref={this.root} />;
  }
}
