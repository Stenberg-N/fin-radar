<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { cubicInOut } from "svelte/easing";
  import { fly, slide } from "svelte/transition";
  import { onNavigate } from "$app/navigation";
  import { SvelteSet } from "svelte/reactivity";

  import { calendarDays, calendarDate, getCalendarEvents, calendarEvents, deleteCalendarEvent, getCalendarTags, monthWeeks, calendarTags } from "#lib/services/calendar.ts";
  import { sendAlert } from "#lib/classes/alertStore.svelte.ts";
  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import type { CalendarDay, CalendarEvent, CalendarEventWithTag, CalendarTag, CalendarScope } from "#lib/types.ts";
  import { moveGutter, handleHorizontalScroll } from "#lib/actions/actions.svelte.ts";
  import { Gutter } from "#lib/classes/gutter.svelte.ts";
  import { HoverTitle } from "#lib/classes/hoverTitle.svelte.ts";
  import { resetGutter, updateUserPrefs, userPrefs } from "#lib/stores/prefsStore.ts";
  import { formatMonthYear, toIsoDate, toYearMonth, alertBeforeProceeding, secondsToHourMinutes } from "#lib/utils/helpers.svelte.ts";
  import { callItemSelect } from "#lib/stores/itemSelect.ts";

  import EventForm from "../../components/calendar/EventForm.svelte";
  import TagsList from "../../components/calendar/TagsList.svelte";
  import SearchBar from "../../components/elements/SearchBar.svelte";
  import ModalWrapper from "../../components/ModalWrapper.svelte";
  import DateBox from "../../components/elements/DateBox.svelte";
  import HorizontalView from "../../components/calendar/HorizontalView.svelte";
  import CalendarGrid from "../../components/calendar/CalendarGrid.svelte";
  import DateSelect from "../../components/elements/DateSelect.svelte";
  import ItemSelect from "../../components/elements/ItemSelect.svelte";
  import VerticalView from "../../components/calendar/VerticalView.svelte";
  import DailyView from "../../components/calendar/DailyView.svelte";

  type MatchOptions = {
    e: CalendarEventWithTag;
    filter: "regex";
    regex: RegExp;
  } | {
    e: CalendarEventWithTag;
    filter: "set";
    regex?: never;
  };
  type EventControl = {
    ariaLabel: string;
    icon: string;
    onClick: (event: CalendarEvent, tags: CalendarTag[]) => void;
  };
  type HoverTarget = { element: "filter" | "sort" | "order" | "add" | "tags" | "nav-back" | "nav-forward" | "event-list" | "calendar-now" | "calendar-selected" | string };
  type ViewType = (typeof VIEW_TYPES)[number];
  type SortDataOption = (typeof sortDataTypeOptions)[number];

  const sortDataTypeOptions = ["date", "title", "time"] as const;
  const VIEW_TYPES = ["calendar", "horizontal", "vertical", "daily"] as const;
  const CALENDAR_SCOPES: readonly CalendarScope[] = ["full", "weekly"];

  const eventListControls = [
    {
      ariaLabel: "Open form",
      onClick: () => toggleEventFormVisibility(),
      img: "plus.svg",
      get toggled() { return isEventFormVisible; },
    },
    {
      ariaLabel: "Open tags",
      onClick: () => isTagsListVisible = !isTagsListVisible,
      img: "tags.svg",
      get toggled() { return isTagsListVisible; },
    },
    {
      ariaLabel: "Open filters",
      onClick: () => isFilterVisible = !isFilterVisible,
      img: "filter.svg",
      get toggled() { return isFilterVisible; },
    },
    {
      ariaLabel: "Sort by event property",
      onClick: () => sortData.type = sortDataTypeOptions[(sortDataTypeOptions.indexOf(sortData.type) + 1) % sortDataTypeOptions.length],
      img: "bars-sort.svg",
      toggled: null,
    },
    {
      ariaLabel: "Switch sort order",
      onClick: () => sortData.ascending = !sortData.ascending,
      img: "arrow.svg",
      toggled: null,
    },
  ];

  const eventControls: EventControl[] = [
    {
      ariaLabel: "Edit event",
      icon: "/edit-pen.svg",
      onClick: (event: CalendarEvent, tags: CalendarTag[]) => {
        alertBeforeProceeding(isEventFormChanged, () => editEvent({ event, tags }));
      }
    },
    {
      ariaLabel: "Delete event",
      icon: "/trash-can.svg",
      onClick: (event: CalendarEvent) => {
        sendAlert({
          message: "alert.delete-calendar-event.confirmation",
          isTimer: false,
          buttons: true,
          additionalText: [event.title],
          onConfirm: () => handleEventDelete(event)
        });
      }
    },
  ];

  const eventColors = {
    red: {
      bg: "var(--color-highlight1-transparent)",
      outline: "var(--color-highlight1-dimmed)",
      hovered: "var(--color-highlight1-transparent-dimmed)",
      text: "var(--color-white-primary1)",
    },
    blue: {
      bg: "var(--color-highlight3-transparent)",
      outline: "var(--color-highlight3-dimmed)",
      hovered: "var(--color-highlight3-transparent-dimmed)",
      text: "var(--color-white-primary1)",
    },
    green: {
      bg: "var(--color-highlight5-transparent)",
      outline: "var(--color-highlight5-dimmed)",
      hovered: "var(--color-highlight5-transparent-dimmed)",
      text: "var(--color-white-primary1)",
    },
    purple: {
      bg: "var(--color-highlight4-transparent)",
      outline: "var(--color-highlight4-dimmed)",
      hovered: "var(--color-highlight4-transparent-dimmed)",
      text: "var(--color-white-primary1)",
    },
    dark: {
      bg: "var(--color-secondary3)",
      outline: "var(--outline-color3)",
      hovered: "var(--color-secondary4)",
      text: "var(--color-white-primary1)",
    },
    light: {
      bg: "var(--color-white-primary1)",
      outline: "",
      hovered: "var(--hover-color-transparent-white)",
      text: "black",
    }
  };
  const color = $derived(eventColors[$userPrefs.calendarPrefs.eventColor]);

  const NAVBAR_WIDTH = $derived($userPrefs.mainPrefs.gutterAt);
  const EVENT_LIST_WIDTH = $derived($userPrefs.calendarPrefs.gutterAt);
  let CALENDAR_CONTENT_WIDTH = $state<number>(0);
  const VIEWS = {
    calendar: CalendarGrid,
    horizontal: HorizontalView,
    vertical: VerticalView,
    daily: DailyView,
  };
  const DAY_HEIGHT = 26;
  const WEEKDAYS_HEIGHT = 24;

  const isEventsListVisible = $derived(EVENT_LIST_WIDTH >= 200);
  let isEventFormVisible = $state<boolean>(false);
  let isTagsListVisible = $state<boolean>(false);
  let isFilterVisible = $state<boolean>(false);
  let isEventFormChanged = $state<boolean>(false);

  const todayIsodate = toIsoDate(new Date());
  let selectedIsodate = $state<string | null>(null);
  let currentWeek = $state<number>($calendarDays.find((d) => d.isodate === todayIsodate)?.week ?? 1);
  let calendarScope = $state<CalendarScope>("full");
  let navDateValue = $state<Date | null>(null);
  let currentView = $state<ViewType>("calendar");
  let direction = $state(1);
  let searchRegex = $state<RegExp | null>(null);
  let selectedFilterTagIds: SvelteSet<number> = new SvelteSet();
  let sortData = $state<{ type: SortDataOption; ascending: boolean }>({ type: 'date', ascending: true });

  const hover = new HoverTitle<HoverTarget>();
  const gutter = new Gutter();

  let editedEvent = $state<CalendarEventWithTag | null>(null);
  let frozenIds = $state<Set<number> | null>(null);
  const displayEvents = $derived.by(() => {
    const source = $calendarEvents;
    const dates = new Set([...monthWeeks.values()].flat().map((d) => d.isodate));
    let base = source.filter((e) => dates.has(e.event.isodate));

    if (calendarScope === "weekly") {
      base = source.filter((e) => monthWeeks.get(currentWeek)?.some((day) => e.event.isodate === day.isodate));
    }

    if (frozenIds && selectedFilterTagIds.size > 0) {
      base = base.filter((e) => frozenIds!.has(e.event.id) && matches({ e, filter: "set" }));
    } else if (frozenIds) {
      base = base.filter((e) => frozenIds!.has(e.event.id));
    } else if (selectedFilterTagIds.size > 0) {
      base = base.filter((e) => matches({ e, filter: "set" }));
    }

    return sortEvents(base);
  });
  const invisibleEvents = $derived(displayEvents.filter((e) => e.event.start_time === null || e.event.end_time === null));
  const filterTags = $derived($calendarTags.map((tag) => ({
    tag,
    isChecked: selectedFilterTagIds.has(tag.id),
  })));

  let statusBar: HTMLParagraphElement | null = null;
  let tagsListToggleButton = $state<HTMLButtonElement | null>(null);
  let filtersToggleButton = $state<HTMLButtonElement | null>(null);
  let navButtonRefs = $state<HTMLButtonElement[]>([]);
  let eventListButtonRefs = $state<HTMLButtonElement[]>([]);

  onMount(() => {
    calendarDate.set(new Date());
    getCalendarEvents();
    getCalendarTags();
    statusBar = document.getElementById("status-bar")?.firstChild as HTMLParagraphElement;
  });

  onNavigate(({ shallow, type }) => {
    if (shallow && type === 'goto') return;
    if (!statusBar) return;
    statusBar.textContent = null;
  });

  $effect(() => {
    return () => {
      hover.destroy();
      gutter.destroy();
    };
  });

  $effect(() => {
    if ($calendarDate !== null) {
      if (!statusBar) return;
      statusBar.textContent = formatMonthYear($calendarDate);
    }
  });

  $effect(() => {
    if (eventListButtonRefs[1]) tagsListToggleButton = eventListButtonRefs[1];
    if (eventListButtonRefs[2]) filtersToggleButton = eventListButtonRefs[2];
  });

  $effect(() => {
    const regex = searchRegex;

    if (!regex) {
      frozenIds = null;
      return;
    }

    untrack(() => {
      const source = $calendarEvents;
      let base = source;
      base = selectedFilterTagIds.size > 0 ? source.filter((e) => matches({ e, filter: "set" })) : source;
      base = calendarScope === "weekly" ? base.filter((d) => monthWeeks.get(currentWeek)?.some((day) => d.event.isodate === day.isodate)) : base;

      if (!base.some((e) => matches({ e, filter: "regex", regex }))) {
        sendAlert({
          message: "alert.search.nothing-found",
          isTimer: true,
          buttons: false,
        });
        return;
      }

      frozenIds = new Set(untrack(() => base).filter((e) => matches({ e, filter: "regex", regex })).map((e) => e.event.id));
    });
  });

  /***********************************************************************************************************************************\
  |
  | Context, Helper & Wrapper functions
  |
  \***********************************************************************************************************************************/
  const matches = (options: MatchOptions) => {
    switch (options.filter) {
      case "regex": return [options.e.event.title, options.e.event.description, options.e.event.isodate].some((val) => options.regex.test(val as string));
      case "set": return options.e.tags.some((tag) => selectedFilterTagIds.has(tag.id));
    }
  };
  /**
   * Compares the two given dates in the format of YYYY-MM and returns 1 or -1 based on the comparison.
   * @param target The current date.
   * @param cmp The date to go to.
   */
  const calculateDelta = (target: string, cmp: string): 1 | -1 => target <= cmp ? 1 : -1;
  const navigate = (delta: number) => {
    const go = () => { goToDate(delta); isEventFormChanged = false; };
    return alertBeforeProceeding(isEventFormChanged, () => isEventFormChanged ? go() : goToDate(delta));
  };

  /***********************************************************************************************************************************/

  const goToDate = (delta: number) => {
    const _delta = navDateValue ? calculateDelta(toYearMonth($calendarDate), toYearMonth(navDateValue)) : delta;
    const defaultDate = new Date($calendarDate.getFullYear(), $calendarDate.getMonth() + delta, 1);
    const newDate = navDateValue ? navDateValue : defaultDate;

    direction = _delta;
    if (newDate.getTime() !== $calendarDate.getTime()) calendarDate.set(newDate);
    navDateValue = null;
    getCalendarEvents();
  };

  const editEvent = (event: CalendarEventWithTag) => {
    isEventFormVisible = true;
    editedEvent = event;
    selectedIsodate = event.event.isodate;
    if (isEventFormChanged) isEventFormChanged = false;
  };

  const stopEdit = () => {
    isEventFormVisible = false;
    editedEvent = selectedIsodate = null;
  };

  const sortEvents = (data: CalendarEventWithTag[]) => {
    return [...data].sort((a, b) => {
      let order = 0;

      switch (sortData.type) {
        case "date": order = new Date(a.event.isodate).getTime() - new Date(b.event.isodate).getTime(); break;
        case "title": order = a.event.title.localeCompare(b.event.title); break;
        case "time": order = (a.event.start_time ?? 0) - (b.event.start_time ?? 0); break;
      }

      return sortData.ascending ? order : -order;
    });
  };

  const handleEventDelete = async (event: CalendarEvent) => {
    await deleteCalendarEvent(event);
    if (editedEvent?.event.id === event.id) stopEdit();
  };

  const toggleFilterTag = (tagId: number) => {
    if (!selectedFilterTagIds.has(tagId)) selectedFilterTagIds.add(tagId);
    else selectedFilterTagIds.delete(tagId);
  };

  const toggleEventFormVisibility = () => {
    alertBeforeProceeding(
      isEventFormChanged,
      () => { isEventFormChanged
        ? (isEventFormVisible = isEventFormChanged = false, editedEvent = selectedIsodate = null)
        : (isEventFormVisible = !isEventFormVisible, editedEvent = selectedIsodate = null)
      }
    );
  };

  const handleDateChange = async (delta: number, override?: boolean) => {
    const newWeek = currentWeek + delta;

    if (override || calendarScope === "full") {
      if (!(await navigate(delta))) return;
      currentWeek = 1;
    } else if (calendarScope === "weekly") {
      if (newWeek < 1 || newWeek > 6) {
        if (!(await navigate(delta))) return;
        currentWeek = delta === -1 ? 6 : 1;
      } else {
        alertBeforeProceeding(isEventFormChanged, () => (currentWeek = newWeek, isEventFormChanged = false));
      }
    }
  };

  const handleCalendarSelect = (day: CalendarDay) => {
    alertBeforeProceeding(
      isEventFormChanged,
      () => { isEventFormChanged
        ? (editedEvent = null, isEventFormChanged = false, selectedIsodate = day.isodate, currentWeek = day.week)
        : (editedEvent = null, selectedIsodate = day.isodate, isEventFormVisible = true, currentWeek = day.week)
      }
    );
  };

  const handleCalendarDayHover = (e: MouseEvent, day: CalendarDay) => {
    let element = "";
    switch (day.isodate) {
      case todayIsodate && selectedIsodate: element = "calendar-selected"; break;
      case todayIsodate: element = "calendar-now"; break;
      case selectedIsodate: element = "calendar-selected"; break;
      default: element = ""; break;
    }

    hover.enter(e, { element });
  };

  const handleChangeView = (option: ViewType) => {
    selectedIsodate = null;
    if (currentView === option) return;
    currentView = option;
  };
</script>

<div id="calendar-main-container" class="flex column">
  {#if isEventFormVisible}
    <ModalWrapper
      position={{
        left: NAVBAR_WIDTH + EVENT_LIST_WIDTH + 28,
        top: 84,
        isDraggable: true
      }}
      transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
      outline={{ width: 1, color: "var(--outline-color2)"}}
      focus={true}
      isMenuBarOffset={false}
    >
      <EventForm
        editedEvent={editedEvent}
        stopEdit={stopEdit}
        ignorableEls={navButtonRefs}
        updateChanges={(areChanges: boolean) => {
          isEventFormChanged = areChanges;
        }}
        selectedIsodate={selectedIsodate}
      />
    </ModalWrapper>
  {/if}

  {#if isTagsListVisible}
    <ModalWrapper
      position={{ isDraggable: true }}
      transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
      onOutsideClick={() => { isTagsListVisible = false; }}
      ignorableEls={[tagsListToggleButton]}
      outline={{ width: 1, color: "var(--outline-color2)"}}
      focus={true}
    >
      <TagsList setListVisibility={(state) => { isTagsListVisible = state; }} />
    </ModalWrapper>
  {/if}

  {#if isFilterVisible}
    <ModalWrapper
      position={{ isDraggable: true }}
      transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
      onOutsideClick={() => { isFilterVisible = false; }}
      ignorableEls={[filtersToggleButton]}
      outline={{ width: 1, color: "var(--outline-color2)"}}
      focus={true}
    >
      <div id="calendar-filter-list-container" class="flex column">
        <div id="calendar-filter-list-top-bar" class="flex row">
          <h2>{i18n.t["filter-list-header"]}</h2>
          <button aria-label="Close filter list" class="button-primary transparent highlight static" onclick={() => isFilterVisible = false}>
            <span class="span-icon img-small" style="mask-image: url('close-x.svg');"></span>
          </button>
        </div>
        <div id="calendar-filters-wrapper" class="flex column">
          {#if filterTags.length <= 0}
            <p>{i18n.t["calendar.filters.no-tags"]}</p>
          {:else}
            {#each filterTags as {tag, isChecked} (tag.id)}
              <label class="flex row">
                <input type="checkbox" checked={isChecked} onchange={() => toggleFilterTag(tag.id)} />
                <span role="none"
                  onmouseenter={(e) => hover.enter(e, { element: tag.name }, false)}
                  onmouseleave={(e) => hover.leave(e)}
                >
                  {tag.name}
                </span>
              </label>
            {/each}
          {/if}
        </div>
      </div>
    </ModalWrapper>
  {/if}

  {#if hover.isHovering && hover.target?.element.trim() !== ''}
    {@const content = (() => {
      switch (hover.target?.element) {
        case "add": return i18n.t[isEventFormVisible ? "cancel.button" : "calendar.add-event.header"] as string;
        case "filter": return i18n.t["filter-list-header"] as string;
        case "order": return i18n.t["sorted-by.order"] + ((i18n.t["sorted-by.order.options"] as string[])[sortData.ascending ? 0 : 1] as string);
        case "sort": return i18n.t["sorted-by.title"] as string + i18n.t[`${sortData.type === "time" ? "time" : sortData.type+"-input"}.description`] as string;
        case "tags": return i18n.t["calendar.tags-list-header"] as string;
        case "nav-back": return (i18n.t[`${calendarScope === "weekly" ? "week" : "month"}-transition-buttons`] as string[])[0];
        case "nav-forward": return (i18n.t[`${calendarScope === "weekly" ? "week" : "month"}-transition-buttons`] as string[])[1];
        case "event-list": return `${EVENT_LIST_WIDTH}px`;
        case "calendar-selected": return (i18n.t["calendar.selected-day"] as string[])[editedEvent ? 0 : 1] as string;
        case "calendar-now": return i18n.t["calendar.current-day"] as string;
        default: return hover.target?.element;
      }
    })()}
    <ModalWrapper
      attributes={{ "hover-title-owner": hover.id }}
      position={hover.target?.element === "event-list" ? { isContinuousUpdate: true, centerElement: true, moveTop: -50 } : { moveTop: -30, moveLeft: 10 }}
      transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
      outline={{ width: 1, color: 'var(--outline-color2)'}}
      borderRadius={8}
    >
      <p id="hover-title-content">
        {content}
      </p>
    </ModalWrapper>
  {/if}

  <div id="calendar-toolbar" class="primary-toolbar flex row">
    <ItemSelect
      itemSelectMapKey="calendarViews"
      titleTranslationKey="calendar.views.title"
      data={VIEW_TYPES}
      overrideDataValues={i18n.t["calendar.views"] as string[]}
      icons={["/calendar.svg", "/horizontal-lines.svg", "/vertical-lines.svg"]}
      onItemSelect={(item) => { handleChangeView(item.toLowerCase() as ViewType); }}
    />
    <DateSelect
      onDateSelect={(date) => {
        selectedIsodate = null;
        navDateValue = date;
        handleDateChange(1, true); // Passing down 1 as a dummy argument. Real value is calculated on-site!
      }}
    />
    {#if currentView !== "daily"}
      <ItemSelect
        itemSelectMapKey="calendarScopes"
        data={CALENDAR_SCOPES}
        titleTranslationKey="calendar.scopes.title"
        onItemSelect={(item) => {
          calendarScope = item as CalendarScope;
          if (item === "weekly") {
            const d = $calendarDays.find((d) => d.isodate === selectedIsodate);
            if (!d) return;
            currentWeek = d.week;
          }
        }}
        overrideDataValues={i18n.t["calendar.scopes"] as string[]}
      />
    {/if}
    {#if currentView !== "calendar"}
      <ItemSelect
        data={[...Object.keys(eventColors)]}
        titleTranslationKey="calendar.event-colors.title"
        onItemSelect={(item) => updateUserPrefs("calendarPrefs", "eventColor", item as "red" | "dark" | "light")}
        overrideDefaultStartValue={$userPrefs.calendarPrefs.eventColor}
        overrideDataValues={i18n.t["calendar.event-colors"] as string[]}
      />

      <button
        aria-label="Toggle invisible events list"
        class="button-primary transparent highlight outline default-corners"
        onclick={() => updateUserPrefs("calendarPrefs", "isInvisibleEventsList", !$userPrefs.calendarPrefs.isInvisibleEventsList)}
        onmouseenter={(e) => hover.enter(e, { element: i18n.t["calendar.hidden-events.toggle"] as string })}
        onmouseleave={(e) => hover.leave(e)}
      >
        <span class="span-icon img-small" style="mask-image: url('/eye-{$userPrefs.calendarPrefs.isInvisibleEventsList ? "hidden" : "visible"}.svg');"></span>
      </button>
    {/if}
  </div>

  <div id="calendar-content" class="flex row">
    <div id="calendar-sidebar" class="flex column" style="width: {EVENT_LIST_WIDTH}px;" style:--outline={isEventsListVisible ? "1px solid var(--outline-color2)" : ""}>
      {#if isEventsListVisible}
        {@const options = ["add", "tags", "filter", "sort", "order"] as const}
        <div class="calendar-sidebar-top-bar flex">
          <div class="flex">
            {#each eventListControls as button, i (i)}
              <button
                bind:this={eventListButtonRefs[i]}
                aria-label={button.ariaLabel}
                class="button-primary transparent highlight default-corners lower-padding"
                class:toggled={button.toggled}
                onclick={button.onClick}
                onmouseenter={(e) => hover.enter(e, { element: options[i] })}
                onmouseleave={(e) => hover.leave(e)}
              >
                <span
                  class="span-icon img-small"
                  style="
                    mask-image: url({button.img});
                    transform: {i === 0 ? `rotate(${isEventFormVisible ? '45deg' : '0'})` : i === 4 ? `rotate(${sortData.ascending ? '180deg' : '0'})` : ''};
                    transition: transform 0.1s;"
                ></span>
              </button>
            {/each}
          </div>
          <div id="calendar-nav-buttons" class="flex">
            {#each [...Array(2)] as _, i (i)}
              <button
                bind:this={navButtonRefs[i]}
                aria-label={`${i === 0 ? "Previous" : "Next"} month`}
                class="button-primary transparent highlight lower-padding"
                onclick={() => handleDateChange(i === 0 ? -1 : 1)}
                onmouseenter={(e) => hover.enter(e, { element: i === 0 ? "nav-back" : "nav-forward" })}
                onmouseleave={(e) => hover.leave(e)}
              >
                <span class="span-icon img-small" style="mask-image: url('arrow.svg'); transform: rotate({i === 0 ? '90deg' : '-90deg'});"></span>
              </button>
            {/each}
          </div>
        </div>

        <div
          id="calendar-grid"
          class="flex column"
          class:is-weekly={calendarScope === "weekly"}
          style:--weekly-top={`${WEEKDAYS_HEIGHT - 1 + (currentWeek - 1) * DAY_HEIGHT + (currentWeek - 1) * 3}px`}
          style:--day-height={`${DAY_HEIGHT}px`}
          style:--weekdays-height={`${WEEKDAYS_HEIGHT}px`}
        >
          <div id="calendar-weekdays">
            {#each (i18n.t["calendar.weekdays"] as string[]) as day (day)}
              <p>{day}</p>
            {/each}
          </div>
          <div id="calendar-grid-wrapper">
            {#key toYearMonth($calendarDate)}
              <div
                id="calendar-days-grid"
                in:fly={{ x: -direction * EVENT_LIST_WIDTH / 2, duration: 400, easing: cubicInOut }}
                out:fly={{ x: direction * EVENT_LIST_WIDTH / 2, duration: 400, easing: cubicInOut }}
              >
                {#each $calendarDays as day (day.isodate)}
                  <button
                    class="button-primary transparent highlight calendar-day"
                    class:disabled-day={day.enabled === false}
                    class:today={day.isodate === todayIsodate}
                    class:selected-date={day.isodate === selectedIsodate}
                    class:both={day.isodate === todayIsodate && day.isodate === selectedIsodate}
                    onclick={() => handleCalendarSelect(day) }
                    onmouseenter={(e) => handleCalendarDayHover(e, day)}
                    onmouseleave={(e) => hover.leave(e)}
                  >
                    <span>
                      {day.number}
                    </span>
                  </button>
                {/each}
              </div>
            {/key}
          </div>
        </div>

        <div class="calendar-sidebar-top-bar flex">
          <SearchBar sendRegexToParent={(regex) => { searchRegex = regex; }} />
        </div>

        <div id="calendar-event-wrapper" class="flex column">
          {#each displayEvents as { event, tags } (event.id)}
            {@const startTime = event.start_time !== null ? secondsToHourMinutes(event.start_time) : null}
            {@const endTime = event.end_time !== null ? secondsToHourMinutes(event.end_time) : null}
            <div class="calendar-event flex column" in:fly={{ x: EVENT_LIST_WIDTH / 2, duration: 400, easing: cubicInOut }}>
              <div class="flex">
                <DateBox date={event.isodate} theme="darker" noPadding={true} />
                <div class="event-content flex column">
                  <p
                    onmouseenter={(e) => hover.enter(e, { element: event.title })}
                    onmouseleave={(e) => hover.leave(e)}
                  >
                    {event.title}
                  </p>
                  {#if startTime && endTime}
                    {@const hoverMsg = ["start", "end"].map((key) => `${i18n.t[`calendar.${key}-time.description`] as string}: ${key === "start" ? startTime : endTime}`).join(", ")}
                    <div class="event-times-wrapper flex row">
                      <div class="event-time-container flex row">
                        <span role="contentinfo" class="span-icon img-small" style="mask-image: url('/clock.svg');"></span>
                          <p
                            onmouseenter={(e) => hover.enter(e, { element: hoverMsg })}
                            onmouseleave={(e) => hover.leave(e)}
                          >
                            {startTime + " - " + endTime}
                          </p>
                      </div>
                    </div>
                  {/if}
                </div>
              </div>
              <div class="event-controls flex row">
                {#each eventControls as button, i (i)}
                  <button
                    aria-label={button.ariaLabel}
                    class="button-primary transparent highlight default-corners lower-padding"
                    onclick={() => button.onClick(event, tags)}
                  >
                    <span class="span-icon img-small-medium" style="mask-image: url('{button.icon}');"></span>
                  </button>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </div>

    <div role="slider" aria-valuenow={EVENT_LIST_WIDTH} tabindex="0" class="resize-gutter-default flex row" class:highlight={gutter.isHovered}
      use:moveGutter={{ onResize: (newWidth) => { updateUserPrefs("calendarPrefs", "gutterAt", newWidth); },  min: 0, max: 600, threshold: { at: 200, jumpTo: 0 } }}
      onmouseenter={(e) => { hover.enter(e, { element: "event-list" }, false); gutter.enter(); }}
      onmouseleave={(e) => { hover.leave(e); gutter.leave(); }}
      oncontextmenu={(e) => { e.preventDefault(); resetGutter("calendarPrefs"); }}
    ></div>

    <div
      id="calendar-main-content"
      class="flex column"
      bind:clientWidth={CALENDAR_CONTENT_WIDTH}
      style:--overflow={currentView === "calendar" ? "auto" : "hidden"}
      style:--bg={color.bg}
      style:--outline={color.outline}
      style:--hovered={color.hovered}
      style:--text={color.text}
      use:handleHorizontalScroll={{ scrollMultiplier: 0.4 }}
    >
      {#if currentView}
        {@const View = VIEWS[currentView]}
        {#if View}
          <View
            calendarDate={$calendarDate}
            calendarDays={$calendarDays}
            calendarEvents={displayEvents}
            direction={direction}
            parentWidth={CALENDAR_CONTENT_WIDTH}
            todayIsodate={todayIsodate}
            selectedIsodate={selectedIsodate}
            onSelect={(event) => { editEvent(event); }}
            color={color}
            calendarScope={calendarScope}
            currentWeek={currentWeek}
            sortEvents={sortEvents}
            setWeeklyScope={(week) => {
              callItemSelect({ key: "calendarScopes", listItem: "weekly", i: 1 });
              calendarScope = "weekly";
              currentWeek = week;
            }}
            onMouseEnter={(e, content) => hover.enter(e, { element: content })}
            onMouseLeave={(e) => hover.leave(e)}
            selectIsodate={(isodate) => {
              callItemSelect({ key: "calendarViews", listItem: "daily", i: 3 });
              selectedIsodate = isodate;
              currentView = "daily";
            }}
          />

          {#if currentView !== "calendar" && $userPrefs.calendarPrefs.isInvisibleEventsList}
            <div
              id="invisible-events"
              class="flex column"
              use:handleHorizontalScroll={{ scrollMultiplier: 0.4 }}
              transition:slide={{ axis: "y", duration: 300, easing: cubicInOut }}
            >
              <div id="topbar" class="flex row">
                <p>{i18n.t["visible.false"]}</p>
                <span role="contentinfo" class="span-icon img-small-medium" style="mask-image: url('/info.svg');"
                  onmouseenter={(e) => hover.enter(e, { element: i18n.t["calendar.hidden-events.info"] as string })}
                  onmouseleave={(e) => hover.leave(e)}
                ></span>
              </div>
              {#if invisibleEvents.length > 0}
                {#each invisibleEvents as ce (ce.event.id)}
                  <div
                    role="button"
                    tabindex="0"
                    class="item"
                    onclick={() => alertBeforeProceeding(isEventFormChanged, () => editEvent({ event: ce.event, tags: ce.tags }))}
                    onkeydown={(e) => {
                      switch (e.key) {
                        case 'Enter': alertBeforeProceeding(isEventFormChanged, () => editEvent({ event: ce.event, tags: ce.tags })); break;
                      }
                    }}
                  >
                    <p
                      onmouseenter={(e) => hover.enter(e, { element: ce.event.title })}
                      onmouseleave={(e) => hover.leave(e)}
                    >
                      {ce.event.title}
                    </p>
                  </div>
                {/each}
              {:else}
                <p>{i18n.t["calendar.hidden-events.empty"]}</p>
              {/if}
            </div>
          {/if}
        {:else}
          <p>Work in progress / Kehityksen alla</p>
        {/if}
      {/if}
    </div>
  </div>
</div>

<style>
  #calendar-main-container,
  #calendar-content {
    justify-content: flex-start;
    width: 100%;
  }

  #calendar-main-container {
    height: 100%;

    #hover-title-content {
      margin: 0;
      padding: 0.25rem 0.5rem;
      background-color: var(--color-secondary2);
    }

    #invisible-events {
      width: 100%;
      flex-shrink: 0;
      align-items: flex-start;
      justify-content: flex-start;
      max-height: 183px;
      gap: 0.25rem;
      padding: 0.5rem;
      background-color: var(--color-secondary1);
      border-top: 1px solid var(--outline-color2);
      overflow: auto;

      > #topbar {
        gap: 1rem;
        margin-bottom: 0.5rem;
      
        p {
          font-weight: bold;
          user-select: none;
        }
      }

      p {
        margin: 0;
        font-size: 0.75rem;
      }

      .item {
        max-width: 320px;
        padding: 0.5rem 1rem;
        border-radius: 0.25rem;
        background-color: var(--bg);
        border: 1px solid var(--outline);
        color: var(--text);

        &:hover {
          cursor: pointer;
          background-color: var(--hovered);
        }

        p {
          white-space: pre;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
    }
  }

  #calendar-content {
    height: calc(100% - 56px);
    gap: 0.25rem;

    .resize-gutter-default {
      justify-content: center;
    }

    > div {
      height: 100%;
      justify-content: flex-start;
    }
  }

  #calendar-main-content {
    flex: 1 1 auto;
    border-left: 1px solid var(--outline-color2);
    overflow: var(--overflow);
  }

  #calendar-toolbar {
    gap: 1rem;
  }

  #calendar-content #calendar-sidebar {
    flex-shrink: 0;
    justify-content: flex-start;
    align-items: flex-start;
    border-right: var(--outline);
    will-change: width;
    background-color: var(--color-secondary1);

    .calendar-sidebar-top-bar {
      justify-content: space-between;
      width: 100%;
      padding: 0.25rem;
      border-bottom: 1px solid var(--outline-color2);

      > div {
        gap: 0.25rem;
      }
    }

    #calendar-grid {
      position: relative;
      align-items: unset;
      width: 100%;
      padding: 0 0.25rem 0.25rem;
      border-bottom: 1px solid var(--outline-color2);

      &.is-weekly::before {
        content: "";
        position: absolute;
        top: 1px;
        right: 3px;
        z-index: 0;
        width: calc(100% - 0.5rem);
        height: calc((100% - var(--weekdays-height)) / 6 - 1px);
        outline: 1px solid var(--color-highlight5);
        transform: translate3d(-1px, var(--weekly-top), 0);
        transition: transform 100ms ease-in-out;
      }

      #calendar-weekdays {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 3px;

        p {
          flex: 1;
          margin: 0;
          font-size: 14px;
          text-align: center;
          user-select: none;
        }
      }

      #calendar-grid-wrapper {
        position: relative;
        height: calc(6 * var(--day-height) + 5 * 3px + 2px);
        overflow: hidden;
      }
      
      #calendar-days-grid {
        position: absolute;
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        width: 100%;
        gap: 3px;
        padding: 1px;

        .calendar-day {
          z-index: 1;
          height: var(--day-height);
          padding: 0;
          border-radius: 0;
          border: 1px solid var(--outline-color1);

          &.today, &.selected-date {
            background-color: var(--color-highlight2);
            font-weight: bold;
          }

          &.today {
            border: 1px solid var(--color-highlight3);
          }

          &.selected-date {
            border: 1px solid var(--color-highlight1);
          }

          &.both {
            border: 1px solid var(--color-highlight4);
          }

          &.disabled-day span {
            opacity: 0.4;
          }
        }
      }
    }

    #calendar-event-wrapper {
      justify-content: flex-start;
      width: 100%;
      height: 100%;
      overflow-y: auto;

      div.calendar-event {
        align-items: flex-end;
        width: 100%;
        gap: 0.5rem;
        padding: 0.5rem;
        border-bottom: 1px solid var(--outline-color2);

        div {
          justify-content: flex-start;
          width: 100%;
        }

        > div {
          gap: 1rem;

          &.event-controls {
            max-width: 100%;
            width: unset;
            gap: 0.25rem;

            button {
              height: unset;
            }
          }

          .event-content {
            align-items: flex-start;
            width: 100%;
            overflow: hidden;

            > p {
              max-width: 100%;
              font-weight: bold;
            }
          }

          .event-time-container {
            width: unset;
            gap: 0.25rem;
            overflow: hidden;
          }
        }

        p {
          margin: 0;
          font-size: 14px;
          text-wrap: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }
    }
  }

  #calendar-filter-list-container {
    max-width: 360px;
    padding: 1rem 1.5rem;
    gap: 1rem;
    background-color: var(--color-secondary2);

    #calendar-filter-list-top-bar {
      width: 100%;
      justify-content: space-between;
      min-width: 240px;
      padding-bottom: 1rem;
      border-bottom: 2px solid var(--outline-color2);
    }

    #calendar-filters-wrapper {
      justify-content: flex-start;
      width: 100%;
      max-height: calc(6 * 40px + 6 * 0.25rem + 0.25rem);
      gap: 0.25rem;
      padding: 0.25rem;
      overflow-y: auto;
      scrollbar-gutter: stable both-edges;
      mask-image: linear-gradient(to top, rgba(0, 0, 0, 0), rgb(0, 0, 0) 2%, rgb(0, 0, 0) 98%, rgba(0, 0, 0, 0));

      label {
        width: 100%;
        height: 40px;
        justify-content: flex-start;
        padding: 0.5rem;
        gap: 0.75rem;
        background-color: var(--color-secondary4);
        border-radius: 0.25rem;

        &:hover {
          cursor: pointer;
        }

        span {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          user-select: none;
        }
      }

      input[type="checkbox"] {
        margin: 0;
        width: 14px;
        height: 14px;
      }
    }

    h2 {
      margin: 0;
    }
  }
</style>
