<script lang="ts">
  import { fly } from "svelte/transition";
  import { cubicInOut } from "svelte/easing";

  import type { CalendarEventWithTag, CalendarScope } from "#lib/types.ts";
  import { userPrefs } from "#lib/stores/prefsStore.ts";
  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import { monthWeeks } from "#lib/services/calendar.ts";
  import { formatDate, getISOWeek, secondsToHourMinutes } from "#lib/utils/helpers.svelte.ts";
  import { getDragState, onPointerDown, onPointerMove, onPointerUp } from "#lib/features/calendarDnd.svelte.ts";

  interface Props {
    calendarEvents: CalendarEventWithTag[];
    calendarScope: CalendarScope;
    parentWidth: number;
    color: {
      bg: string;
      outline: string;
      hovered: string;
      text: string;
    };
    currentWeek: number;
    sortEvents: (data: CalendarEventWithTag[]) => CalendarEventWithTag[];
    onSelect: (e: CalendarEventWithTag) => void;
    setWeeklyScope: (week: number) => void;
    onMouseEnter: (e: MouseEvent, content: string) => void;
    onMouseLeave: (e: MouseEvent) => void;
  }

  let {
    calendarEvents,
    calendarScope,
    parentWidth,
    color,
    currentWeek,
    sortEvents,
    onSelect,
    setWeeklyScope,
    onMouseEnter,
    onMouseLeave,
  }: Props = $props();

  const HOURS = $derived($userPrefs.mainPrefs.hourFormat === "12"
    ? Array.from({ length: 2 }, (_, i) => [...Array(12)].map((_, idx) => String(idx === 0 ? 12 : idx) + (i === 0 ? " AM" : " PM"))).flatMap((num) => num)
    : Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ":00"));
  const CURRENT_WEEK_DAYS = $derived(calendarScope === "weekly"
    ? monthWeeks.get(currentWeek)?.map((day) => formatDate(day.date))
    : [...monthWeeks.values().map((days) => `${formatDate(days[0].date)} - ${formatDate(days[days.length-1].date)}`)]
  );

  const columnHeaders = $derived(calendarScope === "weekly"
    ? i18n.t["calendar.weekdays.full-names"] as string[]
    : [...monthWeeks.values()].map((days) => (i18n.lang === "en" ? "Week " : "Viikko ") + getISOWeek(days[0].date))
  );
  const contentColumns = $derived(columnHeaders.map((c, i) => ({
    column: c,
    events: sortEvents(calendarScope === "weekly"
      ? calendarEvents.filter((ce) => (new Date(ce.event.isodate).getDay() + 6) % 7 === i)
      : monthWeeks.get(i+1)?.flatMap((day) => calendarEvents.filter((ce) => ce.event.isodate === day.isodate)) ?? []
    ).filter((ce) => ce.event.start_time !== null || ce.event.end_time !== null)
  })));

  let dndIndex = $state<number | null>(null);
  let eventRefs = $state<(HTMLElement | null)[]>([]);
</script>

<div
  id="calendar-vertical-view-main"
  style:--columns={`3rem repeat(${columnHeaders.length}, minmax(160px, 1fr))`}
  in:fly={{ x: -parentWidth / 2, duration: 400, easing: cubicInOut }}
>
  <div id="filler"></div>
  <div id="timeline-y">
    {#each HOURS as hour (hour)}
      <p>{hour}</p>
    {/each}
  </div>
  {#each contentColumns as { column, events }, i (column)}
    <div class="event-column" data-index={i}>
      {#if dndIndex === i}
        <div class="drag-hovered-column-bg"></div>
      {/if}

      <div
        role="none"
        class="column-header flex column"
        class:full={calendarScope === "full"}
        onclick={() => calendarScope === "full" && setWeeklyScope(i+1)}
      >
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
        <p onclick={(e) => e.stopPropagation()}>{CURRENT_WEEK_DAYS ? CURRENT_WEEK_DAYS[i] : "-"}</p>
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
        <p onclick={(e) => e.stopPropagation()}>{column}</p>
      </div>
      {#each HOURS as _, hour (hour)}
        {@const hourEvents = events.filter((ce) => Math.floor((ce.event.start_time ?? 0) / 3600) === hour)}
        <div class="hour-content flex column" style="grid-row: {hour + 2};">
          {#each hourEvents as ce, idx (ce.event.id)}
            {@const startTime = ce.event.start_time !== null ? secondsToHourMinutes(ce.event.start_time) : null}
            {@const endTime = ce.event.end_time !== null ? secondsToHourMinutes(ce.event.end_time) : null}
            <div
              bind:this={eventRefs[idx]}
              role="button"
              tabindex="0"
              class="event"
              style:--bg={color.bg}
              style:--outline={color.outline}
              style:--hovered={color.hovered}
              style:--text={color.text}
              onclick={() => getDragState() ? {} : onSelect(ce)}
              onkeydown={(e) => {
                switch (e.key) {
                  case "Enter": onSelect(ce); break;
                }
              }}
              onpointerdown={(e) => onPointerDown(e, eventRefs[idx], ce, calendarScope)}
              onpointermove={(e) => dndIndex = onPointerMove(e)}
              onpointerup={() => {
                onPointerUp(monthWeeks.get(currentWeek)?.map((day) => day)[dndIndex ?? i].isodate, dndIndex, i);
                dndIndex = null;
              }}
            >
              <p
                onmouseenter={(e) => onMouseEnter(e, ce.event.title)}
                onmouseleave={(e) => onMouseLeave(e)}
              >
                {ce?.event.title}
              </p>
              <p class="flex">
                <span class="span-icon img-small" style="mask-image: url('/calendar.svg');"></span>
                {ce?.event.isodate}
              </p>
              <p class="flex">
                <span class="span-icon img-small" style="mask-image: url('/clock.svg');"></span>
                {startTime + " - " + endTime}
              </p>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  #calendar-vertical-view-main {
    display: grid;
    grid-template-columns: var(--columns);
    grid-template-rows: 3rem repeat(24, auto);
    width: 100%;
    height: 100%;
    overflow: auto;

    &::-webkit-scrollbar, &::-webkit-scrollbar-corner {
      background-color: var(--color-secondary1);
    }

    p {
      margin: 0;
    }

    #filler, #timeline-y, .column-header {
      position: sticky;
      background-color: var(--color-secondary1);
    }

    #filler {
      grid-row: 1;
      grid-column: 1;
      top: 0;
      left: 0;
      z-index: 3;
      border-bottom: 1px solid var(--outline-color2);
      border-right: 1px solid var(--outline-color2);
    }

    #timeline-y {
      grid-row: 2 / span 24;
      grid-column: 1;
      display: grid;
      grid-template-rows: subgrid;
      left: 0;
      z-index: 2;
      border-right: 1px solid var(--outline-color2);

      p {
        align-self: center;
        padding: 0.25rem;
        font-size: 0.75rem;
        text-align: center;
        user-select: none;
      }
    }

    .column-header {
      grid-row: 1;
      top: 0;
      z-index: 1;
      border-bottom: 1px solid var(--outline-color2);

      &.full:hover {
        cursor: pointer;
        background-color: var(--color-secondary2);
      }

      > p {
        margin: 0 0.25rem;
        cursor: text;
      
        &:first-of-type {
          font-size: 0.75rem;
          line-height: normal;
        }
      }
    }

    .event-column {
      position: relative;
      grid-row: 1 / span 25;
      display: grid;
      grid-template-rows: subgrid;
      grid-template-columns: minmax(0, 1fr);

      .drag-hovered-column-bg {
        content: "";
        position: absolute;
        inset: 0;
        background-color: var(--hover-color-transparent-dimmed);
      }

      &:not(:last-of-type) {
        border-right: 1px solid var(--outline-color2);
      }
    }

    .hour-content {
      justify-content: flex-start;
      align-items: flex-start;
      gap: 0.5rem;
      padding: 0.5rem;

      &:not(:last-of-type) {
        border-bottom: 1px dashed var(--outline-color2);
      }

      .event {
        width: 100%;
        padding: 0.25rem 0.5rem;
        background-color: var(--bg);
        outline: 1px solid var(--outline);
        color: var(--text);
        border-radius: 0.25rem;
        user-select: none;

        p {
          justify-content: flex-start;
          gap: 0.5rem;

          &:first-of-type {
            margin-bottom: 0.25rem;
            font-weight: bold;
            white-space: nowrap;
            text-overflow: ellipsis;
            overflow: hidden;
          }
        }

        &:hover {
          background-color: var(--hovered);
          cursor: pointer;
        }
      }
    }

  }
</style>