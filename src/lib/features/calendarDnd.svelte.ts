import { updateCalendarEvent } from "#lib/services/calendar.ts";
import type { CalendarEventForm, CalendarEventWithTag, CalendarScope } from "#lib/types.ts";
import { moveGhost, removeGhost, spawnGhost } from "./dndGhost.svelte";

//
//
//
//
//
//
// 
// TODO!
// 
// THIS WILL BE REFACTORED INTO A NEW UNIFIED DND MODULE IN THE FUTURE!
// 
//
//
//
//
//
//

let draggedEvent: CalendarEventWithTag | null = null;
let form: CalendarEventForm | null = null;
let initialPos: { x: number, y: number } = { x: 0, y: 0 };
let latestPos: { x: number, y: number } = { x: 0, y: 0 };
let isDragged = $state<boolean>(false);
let dragRaf: number | null = null;

export const getDragState = () => isDragged;

export const onPointerDown = (e: PointerEvent, element: HTMLElement | null, ev: CalendarEventWithTag, calendarScope: CalendarScope): void => {
  if (calendarScope !== "weekly") return;
  if (!element) return;

  element.setPointerCapture(e.pointerId);
  draggedEvent = ev;
  isDragged = false;
  initialPos = { x: e.clientX, y: e.clientY };
  spawnGhost(element);
};

export const onPointerMove = (e: PointerEvent): number | null => {
  if (!draggedEvent) return null;

  isDragged = !isDragged ? (Math.abs(e.clientX - initialPos.x) > 4 || Math.abs(e.clientY - initialPos.y) > 4) : true;
  if (!isDragged) return null;

  const column = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList.contains("event-column"));
  if (!column) return null;

  latestPos = { x: e.clientX, y: e.clientY };
  if (!dragRaf) dragRaf = requestAnimationFrame(() => dragRaf = moveGhost(latestPos));

  return Number((column as HTMLElement).dataset.index);
};

export const onPointerUp = async (isodate: string | undefined, dndIndex: number | null, idx: number): Promise<void> => {
  if (!draggedEvent || !isodate) return;
  if (!dndIndex || dndIndex === idx) {
    draggedEvent = null;
    removeGhost();
    dragRaf = null;
    return;
  }

  form = {
    isodate: isodate,
    title: draggedEvent.event.title,
    description: draggedEvent.event.description,
    startTimeHours: draggedEvent.event.start_time !== null ? String(Math.floor(draggedEvent.event.start_time / 3600)).padStart(2, '0') : null,
    startTimeMinutes: draggedEvent.event.start_time !== null ? String(Math.floor(draggedEvent.event.start_time % 3600 / 60)).padStart(2, '0') : null,
    endTimeHours: draggedEvent.event.end_time !== null ? String(Math.floor(draggedEvent.event.end_time / 3600)).padStart(2, '0') : null,
    endTimeMinutes: draggedEvent.event.end_time !== null ? String(Math.floor(draggedEvent.event.end_time % 3600 / 60)).padStart(2, '0') : null,
    tags: $state.snapshot(draggedEvent.tags),
  };

  await updateCalendarEvent(form, draggedEvent);
  form = draggedEvent = null;
  removeGhost();
  dragRaf = null;
};