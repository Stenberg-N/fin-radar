import { updateCalendarEvent } from "#lib/services/calendar.ts";
import type { CalendarEventForm, CalendarEventWithTag, CalendarScope } from "#lib/types.ts";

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
let cursorPos: { x: number, y: number } = { x: 0, y: 0 };
let isDragged = $state<boolean>(false);

export const getDragState = () => isDragged;

export const onPointerDown = (e: PointerEvent, ev: CalendarEventWithTag, calendarScope: CalendarScope): void => {
  if (calendarScope !== "weekly") return;

  const target = e.target;
  if (!target) return;

  (target as HTMLElement).setPointerCapture(e.pointerId);
  draggedEvent = ev;
  isDragged = false;
  cursorPos.x = e.clientX;
  cursorPos.y = e.clientY;
};

export const onPointerMove = (e: PointerEvent): number | null => {
  if (!draggedEvent) return null;

  isDragged = Math.abs(e.clientX - cursorPos.x) > 4 || Math.abs(e.clientY - cursorPos.y) > 4;
  if (!isDragged) return null;

  const column = document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList.contains("event-column"));
  if (!column) return null;

  return Number((column as HTMLElement).dataset.index);
};

export const onPointerUp = async (isodate: string | undefined, dndIndex: number | null, idx: number): Promise<void> => {
  if (!draggedEvent || !isodate) return;
  if (!dndIndex || dndIndex === idx) {
    draggedEvent = null;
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
};