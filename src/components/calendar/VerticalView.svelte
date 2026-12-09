<script lang="ts">
  import { fly } from "svelte/transition";
  import { cubicInOut } from "svelte/easing";

  import type { CalendarDay, CalendarScope } from "#lib/types.ts";
  import { userPrefs } from "#lib/utils/prefsStore.ts";
  import { i18n } from "#lib/i18n/i18n.svelte.ts";

  interface Props {
    calendarDays: CalendarDay[];
    calendarScope: CalendarScope;
    parentWidth: number;
  }

  let {
    calendarDays,
    calendarScope,
    parentWidth,
  }: Props = $props();

  const HOURS = $derived($userPrefs.mainPrefs.hourFormat === "12"
    ? Array.from({ length: 2 }, (_, i) => [...Array(12)].map((_, idx) => String(idx === 0 ? 12 : idx) + (i === 0 ? " AM" : " PM"))).flatMap((num) => num)
    : Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ":00"));
  const WEEKS = $derived(new Set(calendarDays.filter((d) => d.enabled).map((d) => d.week)));
  const columnHeaders = $derived(calendarScope === "weekly"
    ? i18n.t["calendar.weekdays.full-names"] as string[]
    : Array.from([...WEEKS.entries()].map(([_, v]) => (i18n.lang === "en" ? "Week " : "Viikko ") + v)
    )
  );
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
  {#each columnHeaders as header (header)}
    <div class="event-column">
      <div class="column-header flex">
        {header}
      </div>
      <div class="content">
        <p>test</p>
      </div>
    </div>
  {/each}
</div>

<style>
  #calendar-vertical-view-main {
    display: grid;
    grid-template-columns: var(--columns);
    grid-template-rows: 3rem auto;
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
      grid-row: 2;
      grid-column: 1;
      left: 0;
      z-index: 2;
      border-right: 1px solid var(--outline-color2);

      p {
        padding: 0.25rem;
        font-size: 0.75rem;
        text-align: center;
      }
    }

    .column-header {
      top: 0;
      z-index: 1;
      border-bottom: 1px solid var(--outline-color2);
    }

    .event-column {
      grid-row: 1 / span 2;
      display: grid;
      grid-template-rows: subgrid;

      &:not(:last-of-type) {
        border-right: 1px solid var(--outline-color2);
      }
    }

    .content {
      padding: 0.25rem;
    }

  }
</style>