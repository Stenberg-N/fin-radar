<script lang="ts">
  import type { CalendarDay } from "#lib/types.ts";
  import { userPrefs } from "#lib/utils/prefsStore.ts";

  interface Props {
    calendarDays: CalendarDay[];
  }

  let {
    calendarDays,
  }: Props = $props();

  const HOURS = $derived($userPrefs.mainPrefs.hourFormat === "12"
    ? Array.from({ length: 2 }, (_, i) => [...Array(12)].map((_, idx) => String(idx === 0 ? 12 : idx) + (i === 0 ? " AM" : " PM"))).flatMap((num) => num)
    : Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + ":00"));
  const WEEKS = $derived(new Set(calendarDays.filter((d) => d.enabled).map((d) => d.week)));
</script>

<div
  id="calendar-vertical-view-main"
  class="flex column"
  style:--columns={`3rem repeat(${WEEKS.size}, 1fr)`}
>
  <div id="weeks-row">
    {#each [0, ...WEEKS] as week (week)}
      <p class="week-header">
        week {week}
      </p>
    {/each}
  </div>
  <div id="grid">
    <div id="timeline-y">
      {#each HOURS as hour (hour)}
        <p>{hour}</p>
      {/each}
    </div>
    {#each WEEKS as week (week)}
      <div class="event-column">
        <p>test</p>
      </div>
    {/each}
  </div>
</div>

<style>
  #calendar-vertical-view-main {
    justify-content: flex-start;
    width: 100%;
    height: 100%;
    overflow: auto;

    &::-webkit-scrollbar {
      background-color: var(--color-secondary1);
    }
    
    p {
      margin: 0;
    }

    #weeks-row, #grid {
      display: grid;
      grid-template-columns: var(--columns);
      width: 100%;
      height: 100%;
    }

    #grid {
      height: 100%;
    }

    #weeks-row {
      position: sticky;
      top: 0;
      flex-shrink: 0;
      height: 48px;
      border-bottom: 1px solid var(--outline-color2);
      background-color: var(--color-secondary1);
    }

    .event-column, .week-header {
      height: 100%;
      min-height: 0;
      padding: 0.25rem;

      &:not(:last-of-type) {
        border-right: 1px solid var(--outline-color2);
      }
    }

    #timeline-y {
      height: 100%;
      border-right: 1px solid var(--outline-color2);

      p {
        padding: 0.25rem;
        font-size: 0.75rem;
        text-align: center;
      }
    }

  }
</style>