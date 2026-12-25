<script lang="ts">
  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import { calendarDate } from "#lib/services/calendar.ts";
  import { userPrefs } from "#lib/stores/prefsStore.ts";
  import { formatMonthYear } from "#lib/utils/helpers.svelte.ts";
  import { HoverTitle } from "#lib/classes/hoverTitle.svelte.ts";

  import ModalWrapper from "../ModalWrapper.svelte";

  interface Props {
    onDateSelect: (date: Date) => void;
    /**
     * Hides the date refresh button. Defaults to `false`.
     */
    hideRefresh?: boolean;
    /**
     * Hides month buttons and switches to year-level selection. Defaults to `false`.
     * - When `true`, year navigation triggers `onDateSelect` with Jan 1 of the target year.
     * - When `false`, each month button triggers `onDateSelect` for that month.
     */
    hideMonths?: boolean;
    /**
     * Replaces the text content of the toggle button with the provided string. Defaults to the year of `calendarDate`.
     */
    overrideTitle?: string;
    /** A condition when the component is disabled. */
    disabled?: boolean;
    /** Used as a hover title's content. */
    hoverContent?: string;
  }

  let {
    onDateSelect,
    hideRefresh = false,
    hideMonths = false,
    overrideTitle = undefined,
    disabled = false,
    hoverContent = "",
  }: Props = $props();

  const hover = new HoverTitle<{ content: string }>();
  const OFFSET = 8;
  let dateNavToggle = $state<HTMLButtonElement | null>(null);
  let isDateNavVisible = $state<boolean>(false);
  let navDateValue = $state<number>($calendarDate.getFullYear());
  let position = $state({ isPositionAbsolute: true, centerElement: true, left: 0, top: 0 });

  const updatePosition = () => {
    if (!dateNavToggle) return;
    const rect = dateNavToggle.getBoundingClientRect();

    position = {
      isPositionAbsolute: true,
      centerElement: true,
      left: rect.left - ($userPrefs.mainPrefs.gutterAt + 16) + rect.width / 2,
      top: rect.bottom + OFFSET,
    };
  };

  const toggle = () => {
    if (!isDateNavVisible) {
      updatePosition();
      navDateValue = $calendarDate.getFullYear();
    }
    isDateNavVisible = !isDateNavVisible;
  };

  const handleYearChange = (delta: 1 | -1) => {
    navDateValue = navDateValue + delta;
    if (hideMonths) onDateSelect(new Date(navDateValue, 0, 1));
  };
</script>

<svelte:window onresize={() => isDateNavVisible && updatePosition()} />

<div id="date-nav-container">
  {#if hover.isHovering && hoverContent.trim() !== ""}
    <ModalWrapper
      attributes={{ "hover-title-owner": hover.id }}
      position={{ centerElement: true, moveTop: -40 }}
      transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
      borderRadius={8}
      outline={{ width: 1, color: 'var(--outline-color2)'}}
    >
      <p id="hover-title-content">
        {hoverContent}
      </p>
    </ModalWrapper>
  {/if}

  {#if isDateNavVisible}
    <ModalWrapper
      {position}
      transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
      outline={{ width: 1, color: 'var(--outline-color2)'}}
      borderRadius={8}
      onOutsideClick={() => { isDateNavVisible = false; }}
      ignorableEls={[dateNavToggle]}
      focus={true}
    >
      <div id="date-nav-modal-container">
        <div id="topbar" class="flex">
          {#each Array.from({ length: 2 }, (_, i) => i) as btn (btn)}
            <button aria-label={`${btn === 0 ? "Decrease" : "Increase"} year by 1`} class="button-primary transparent highlight default-corners lower-padding"
              onclick={() => handleYearChange(btn === 0 ? -1 : 1)}
            >
              <span class="span-icon img-extra-small" style="mask-image: url('/arrow.svg'); transform: rotate({btn === 0 ? '90' : '-90'}deg);"></span>
            </button>
            {#if btn === 0}
              <input bind:value={navDateValue} type="number" readonly />
            {/if}
          {/each}
          {#if !hideRefresh}
            <button aria-label="Reset to today" id="button-refresh" class="button-primary transparent highlight default-corners lower-padding" class:absolute={!hideMonths}
              onclick={() => { onDateSelect(new Date()); navDateValue = $calendarDate.getFullYear(); }}
            >
              <span class="span-icon img-extra-small" style="mask-image: url('/refresh.svg');"></span>
            </button>
          {/if}
        </div>
        {#if !hideMonths}
          <div id="month-grid">
            {#each (i18n.t["calendar.monthnames"] as string[]) as month, i (month)}
              <button class="button-primary transparent highlight default-corners"
                onclick={() => { onDateSelect(new Date(navDateValue, i, 1)); isDateNavVisible = false; }}
              >
                {i18n.lang === 'en' ? month.slice(0, 3) : month.slice(0, -3)}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </ModalWrapper>
  {/if}

  <button
    bind:this={dateNavToggle}
    class="button-primary transparent highlight outline default-corners"
    class:toggled={isDateNavVisible}
    onclick={toggle}
    disabled={disabled}
    onmouseenter={(e) => hover.enter(e, { content: hoverContent })}
    onmouseleave={(e) => hover.leave(e)}
  >
    {overrideTitle ? overrideTitle : formatMonthYear($calendarDate)}
    <span class="span-icon img-extra-small" style="mask-image: url('/arrow.svg'); transform: rotate({isDateNavVisible ? '' : '-90'}deg); transition: 0.1s ease-in-out;"></span>
  </button>
</div>

<style>
  #date-nav-container {

    #hover-title-content {
      margin: 0;
      padding: 0.25rem 0.5rem;
      background-color: var(--color-secondary2);
    }

    #date-nav-modal-container {
      background-color: var(--color-secondary2);

      input {
        font: inherit;
        field-sizing: content;
        padding: 0;
        background-color: transparent;
        border: none;
        outline: none;
        cursor: default;
        pointer-events: none;
      }

      > div {
        padding: 0.5rem;
      }

      #topbar {
        position: relative;
        gap: 0.25rem;
        background-color: var(--color-secondary1);
        border-bottom: 1px solid var(--outline-color2);

        > #button-refresh.absolute {
          position: absolute;
          right: 0.5rem;
        }

        button {
          height: fit-content;
        }
      }

      #month-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 0.5rem;
      }
    }
  }
</style>
