import { get, writable, type Writable } from "svelte/store";
import { invoke } from "@tauri-apps/api/core";
import { page } from "$app/state";

import { type Timer, type Note, type Tab } from "../types";
import { checkTimerRuntimes } from "../services/timers";
import { sendAlert } from "../classes/alertStore.svelte";

/**
 * 
 * 
 * 
 * 
 * 
 * 
 * 
 * TODO!
 * 
 * REDO/REFACTOR THIS DRAG AND DROP MODULE COMPLETELY!
 * UNIFY IT WITH THE CALENDAR DRAG AND DROP!
 * 
 * 
 * 
 * 
 * 
 * 
 * 
 */

type DragEndOptions = {
  array: Writable<Timer[]>;
  arrayType: "timers";
  idx: number;
  dragIndex: number | null;
} | {
  array: Writable<Tab[]>;
  arrayType: "tabs";
  idx: number;
  dragIndex: number | null;
} | {
  array: Writable<Note[]>;
  arrayType: "notes";
  idx: number;
  dragIndex: number | null;
  currentTabId: number | null;
};

export const isDragging = writable<boolean>(false);

let ghostEl: HTMLElement | null = null;
let lastMoveTime = 0;
let raf: number | null = null;
let latestX = 0;
let latestY = 0;

const handleArraySave = async <T extends Timer | Note | Tab>(array: Writable<T[]>, arrayType: "timers" | "notes" | "tabs") => {
  if (!arrayType) return;

  const orderMap = new Map<number, number>();
  for (const item of get(array)) {
    orderMap.set(item.id, item.order_id);
  }

  try {
    await invoke('reorder_array', { map: orderMap, arrayType: arrayType });
  } catch (error) {
    switch (arrayType) {
      case "timers": sendAlert({ message: "alert.timer-reorder.fail", isTimer: true, buttons: false }); break;
      case "tabs": sendAlert({ message: "alert.tab-reorder.fail", isTimer: true, buttons: false }); break;
      case "notes": sendAlert({ message: "alert.note-reorder.fail", isTimer: true, buttons: false }); break;
    }
  }
};

const handleDragStart = (idx: number) => ({ dragIndex: idx });

const handleDragOver = (
  e: PointerEvent,
  idx: number,
  dragIndex: number | null
) => {
  e.preventDefault();
  if (dragIndex === null || dragIndex === idx) return { dragIndex };
  return { dragIndex: idx };
};

const handleDragEnd = (options: DragEndOptions) => {
  const { idx, dragIndex, arrayType } = options
  if (idx === null || dragIndex === null || idx === dragIndex) return { dragIndex: null };

  if (arrayType === "notes") {
    const { array, currentTabId } = options;

    const reordered = [...get(array).filter((n) => n.tab_id === currentTabId).sort((a, b) => a.order_id - b.order_id)];
    const [movedItem] = reordered.splice(idx, 1);
    reordered.splice(dragIndex, 0, movedItem);

    const orderMap = new Map<Note, number>();
    reordered.forEach((item, i) => orderMap.set(item, i+1));

    array.update((items) => 
      items.map((item) =>
        orderMap.has(item) ? { ...item, order_id: orderMap.get(item)! } : item
      )
    );

    handleArraySave(array, arrayType);
  } else if (arrayType === "tabs") {
    const { array } = options;

    const reordered = [...get(array)];
    const [movedItem] = reordered.splice(idx, 1);
    reordered.splice(dragIndex, 0, movedItem);

    array.update(() => reordered.map((tab, i) => ({ ...tab, order_id: i + 1 })));

    handleArraySave(array, arrayType);
  } else if (arrayType === "timers") {
    const { array } = options;

    const reordered = [...get(array)];
    const [movedItem] = reordered.splice(idx, 1);
    reordered.splice(dragIndex, 0, movedItem);

    array.update(() => reordered.map((timer, i) => ({ ...timer, order_id: i + 1 })));

    handleArraySave(array, arrayType);
  }

  return { dragIndex: null };
};

const showGhost = (card: HTMLElement) => {
  document.querySelectorAll(".drag-ghost").forEach(el => el.remove());

  ghostEl = card.cloneNode(true) as HTMLElement;
  ghostEl.classList.add("drag-ghost"); // Used to find and make sure the element is killed.
  Object.assign(ghostEl.style, {
    position: "fixed",
    pointerEvents: "none",
    zIndex: "1000",
    top: "-9999px",
    left: "-9999px",
    width: `${card.offsetWidth}px`,
    maxHeight: "350px",
    height: ghostEl.classList.contains("note-container") ? "350px" : "fit-content",
    opacity: "0",
    transform: "rotate(0deg) scale(1)",
    boxShadow: "0 4px 8px rgba(0, 0, 0, 0.8)",
    transition: "transform 0.15s, box-shadow 0.15s, opacity 0.15s",
  });
  document.body.appendChild(ghostEl);

  if (!ghostEl) return;
  ghostEl.style.transform = 'rotate(3deg) scale(0.8)';
  ghostEl.style.boxShadow = '0 8px 16px rgba(0, 0, 0, 0.8)';
  ghostEl.style.opacity = '1';
  if (ghostEl.classList.contains("notes-tab-outer-container") && ghostEl.style.backgroundColor === "transparent") ghostEl.style.backgroundColor = '#1c1c1c';
  if (ghostEl.children.item(1)?.classList.contains("button-primary")) {
    ghostEl.style.height = '36px';
    ghostEl.style.outline = 'none';
    const tab = ghostEl.children.item(1) as HTMLButtonElement;
    tab.style.height = '100%';
    tab.style.width = '100%';
    tab.style.whiteSpace = 'nowrap';
    tab.style.overflow = 'hidden';
    tab.style.justifyContent = 'left';
  }
};

const moveGhost = () => {
  if (!ghostEl) return;
  raf = null;

  ghostEl.style.left = `${latestX - ghostEl.offsetWidth / 2}px`;
  ghostEl.style.top = `${latestY - 20}px`;
};

const removeGhost = () => {
  if (!ghostEl) return;
  raf = null;

  ghostEl.style.transform = 'rotate(0deg) scale(1)';
  ghostEl.style.boxShadow = '0 4px 8px rgba(0, 0, 0, 0.8)';
  ghostEl.style.opacity = '0';
  ghostEl.addEventListener('transitionend', () => { ghostEl?.remove(); ghostEl = null; }, { once: true });
};

export const handlePointerDown = (e: PointerEvent, idx: number): { dragIndex: number | null } | void => {
  if (page.url.pathname === "/timers" && checkTimerRuntimes()) return;
  document.querySelectorAll(".drag-ghost").forEach(el => el.remove());

  const target = e.currentTarget as HTMLElement;
  if (!target) return;

  let placeholder: HTMLElement | null = target;
  let parent: HTMLElement | null = null;
  while (parent === null) {
    if (["timer-container", "note-container", "notes-tab-outer-container"].some((str) => placeholder?.classList.contains(str))) parent = placeholder;
    else placeholder = placeholder?.parentElement ?? null;
  }
  if (!parent) return;

  target.setPointerCapture(e.pointerId);
  isDragging.update(() => true);
  const { dragIndex: newDragIndex } = handleDragStart(idx);
  showGhost(parent);
  return { dragIndex: newDragIndex };
};

export const handlePointerMove = (
  e: PointerEvent,
  dragIndex: number | null,
  view: DragEndOptions["arrayType"],
): { dragIndex: number | null } | void => {
  if (!get(isDragging)) return;

  latestX = e.clientX;
  latestY = e.clientY;
  if (!raf) raf = requestAnimationFrame(moveGhost);

  const now = Date.now();
  if (now - lastMoveTime < 25) return;
  lastMoveTime = now;

  const els = document.elementsFromPoint(e.clientX, e.clientY);
  const card = els.find(el => el.classList.contains(view === "timers"
    ? "timer-container"
    : view === "notes"
      ? "note-container"
      : "notes-tab-outer-container"
    ));
  if (!card) return;

  const index = Number((card as HTMLElement).dataset.index);
  if (index === dragIndex) return;
  const { dragIndex: newDragIndex } = handleDragOver(e, index, dragIndex);
  return { dragIndex: newDragIndex };
};

export const handlePointerUp = (options: DragEndOptions): { dragIndex: number | null } | void => {
  if (!get(isDragging)) return;

  isDragging.update(() => false);
  removeGhost();
  const { dragIndex: newDragIndex } = handleDragEnd(options);
  return { dragIndex: newDragIndex };
};