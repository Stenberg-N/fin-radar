import { MENUBAR_HEIGHT } from "#lib/stores/menubar.ts";

let ghost: HTMLElement | null = null;
let source: HTMLElement | null = null;
const ignoredItems = ["notes-tab-outer-container", "note-container", "timer-container"];

const copyComputedStyle = (source: HTMLElement, clone: HTMLElement) => {
  const styles = getComputedStyle(source);
  for (let i = 0; i < styles.length; i++) {
    const prop = styles[i];
    clone.style.setProperty(prop, styles.getPropertyValue(prop));
  }

  const sourceChildren = source.children;
  const cloneChildren = clone.children;

  for (let i = 0; i < sourceChildren.length; i++) {
    copyComputedStyle(sourceChildren[i] as HTMLElement, cloneChildren[i] as HTMLElement);
  }
};

export const spawnGhost = (e: HTMLElement) => {
  document.querySelectorAll(".drag-ghost").forEach((el) => el.remove());
  ghost = e.cloneNode(true) as HTMLElement;
  source = e;
  ghost.classList.add("drag-ghost");
  copyComputedStyle(e, ghost);

  Object.assign(ghost.style, {
    position: "fixed",
    zIndex: "100",
    pointerEvents: "none",
    outline: ghost.style.background === "rgba(0, 0, 0, 0)" ? "1px solid var(--outline-color2)" : ghost.style.outline,
    transform: `translate3d(-9999px, -9999px, 0) ${ghost.classList.contains("note-container") ? "scale(0.8)" : ""}`,
    transition: "none",
    boxShadow: "0 0.5rem 1rem rgba(0, 0, 0, 0.8)",
    willChange: "transform",
  });

  document.body.appendChild(ghost);
};

export const moveGhost = (position: { x: number, y: number }): null => {
  if (!ghost) return null;
  if (source && !ignoredItems.some((item) => source?.classList.contains(item))) source.style.opacity = "0";
  ghost.style.transform = `translate3d(${position.x - ghost.clientWidth / 2}px, ${position.y - MENUBAR_HEIGHT}px, 0) ${ghost.classList.contains("note-container") ? "scale(0.8)" : ""}`;
  return null;
};

export const removeGhost = () => {
  ghost?.remove();
  if (source && !ignoredItems.some((item) => source?.classList.contains(item))) source.style.opacity = "1";
  source = ghost = null;
};