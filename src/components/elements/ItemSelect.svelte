<script lang="ts">
  import { onMount, untrack } from "svelte";

  import { MENUBAR_HEIGHT } from "#lib/stores/menubar.ts";
  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import { userPrefs } from "#lib/stores/prefsStore.ts";
  import { viewStore } from "#lib/stores/viewStore.ts";
  import { storeItemSelect } from "#lib/stores/itemSelect.ts";

  import ModalWrapper from "../ModalWrapper.svelte";

  interface Props {
    /** Specifies the key for a translation to give the items list a title. */
    titleTranslationKey?: string;
    /** The data to render as options. */
    data: readonly string[];
    /** Triggers when an item is clicked. Returns the item's value. */
    onItemSelect: (item: string) => void;
    /** Icons paired with data items by index. If provided, each icon is rendered alongside the data item at the same position. */
    icons?: (string | null)[];
    /**
     * The initial selected item for the component is the first item in the data array. This value can be used to override that.
     * 
     * E.g. pass the value at data[3] instead, or any string.
     * 
     * After an item is selected, this value will get ignored.
     * Use this to initialize the component with the desired value.
     */
    overrideDefaultStartValue?: string;
    /**
     * A display-only string shown in the component in the place of the currently selected data item.
     * It does **not** change which item is actually selected. It only overrides what is rendered.
     * 
     * When set, this value always takes precedence over the selected item, regardless of which item is selected or how it changes.
     * 
     * Use this to pass a value when you need to show a custom label that overrides the selected item at all times.
     */
    overrideWithCustomValue?: string;
    /**
     * Used to change the display values for the data.
     */
    overrideDataValues?: string[];
    /**
     * Position data that gets passed down to ModalWrapper.
     * - `isPositionAbsolute`: determines is the item list position fixed or absolute. Defaults to `true`.
     * - `centerElement`: should the element be centered. Defaults to `true`.
     * - `left`: used to override the default calculated left position.
     * - `top`: used to override the default offset (38px) if positioning is set to absolute. The offset value will be subtracted from the component's DOMRect bottom.
     * - `moveTop`: used to move the item list up or down from the position it spawns at.
     * - `usePortal`: should the ModalWrapper be spawned at document.body. Defaults to `false`.
     */
    position?: {
      isPositionAbsolute?: boolean;
      centerElement?: boolean;
      left?: number;
      top?: number;
      moveTop?: number;
      usePortal?: boolean;
    },
    /** A condition to disable the component */
    disabled?: boolean;
    onMouseLeave?: (e: MouseEvent) => void;
    onMouseEnter?: (e: MouseEvent) => void;
    /** A callback to return the visibility state of the list items. */
    onClick?: (state: boolean) => void;
    /**
     * Used to prevent the component from updating the item list's position. Defaults to `true`.
     * - An example situation when to disable this would be when used the list is inside a scrollable element.
     */
    continuousUpdate?: boolean;
    /**
     * Used to give an identifier for this component's `handleItemSelect` function. The function will be stored inside a Map with the given identifier as its key.
     * By calling `callItemSelect` imported from `itemListCbStore` and passing the given identifier as its `key` property, the component's `handleItemSelect` function can be called from anywhere you like.
     */
    itemSelectMapKey?: string;
  }

  let {
    titleTranslationKey = "",
    data = [],
    onItemSelect,
    icons: rawIcons,
    overrideDefaultStartValue = undefined,
    overrideWithCustomValue = undefined,
    overrideDataValues: rawOverrideValues,
    position: rawPosition,
    disabled = false,
    onMouseEnter,
    onMouseLeave,
    onClick,
    continuousUpdate = true,
    itemSelectMapKey,
  }: Props = $props();

  const measured: { left?: number, top?: number, moveTop?: number } = $state({});
  const position = $derived({
    isPositionAbsolute: rawPosition?.isPositionAbsolute ?? true,
    centerElement: rawPosition?.centerElement ?? true,
    left: rawPosition?.left ?? measured.left ?? 0,
    top: measured.top ?? 0,
    moveTop: rawPosition?.moveTop,
    usePortal: rawPosition?.usePortal ?? false,
  });

  let rect: DOMRect | null = null;
  let selectEl = $state<HTMLButtonElement | null>(null);
  let areOptionsVisible = $state<boolean>(false);
  let itemListHeight = $state<number | undefined>(undefined);

  const overrideDataValues = $derived(rawOverrideValues ? data.map((_, i) => rawOverrideValues[i] ?? null) : undefined);
  const icons = $derived(rawIcons ? data.map((_, i) => rawIcons[i] ?? null) : undefined);
  let selectedIndex = $state<number | null>(null);
  const selectedItem = $derived(selectedIndex !== null ? data[selectedIndex] : (overrideDefaultStartValue ?? data[0]));
  const selectedItemIcon = $derived(icons ? icons[selectedIndex ?? Math.max(data.indexOf(selectedItem), 0)] ?? null : null);
  const label = $derived.by(() => {
    if (overrideWithCustomValue) return overrideWithCustomValue;
    const i = data.indexOf(selectedItem);
    return overrideDataValues && i >= 0
      ? overrideDataValues[i] ?? selectedItem
      : selectedItem;
  });

  onMount(() => {
    if (itemSelectMapKey) return storeItemSelect({ key: itemSelectMapKey, fn: handleItemSelect });
  });

  $effect(() => {
    if (!itemListHeight) return;
    untrack(() => {
      updatePosition();
    });
  });

  $effect(() => {
    if (!selectEl || rect) return;
    rect = selectEl.getBoundingClientRect();
  });

  const updatePosition = () => {
    if (!selectEl || !rect) return;
    if (continuousUpdate) rect = selectEl.getBoundingClientRect();
    
    const OFFSET = 8;
    const xOffset = ($viewStore.isSettingsOverlay ? $userPrefs.settingsOverlayPrefs.gutterAt + 8 : $userPrefs.mainPrefs.gutterAt) + 16;
    const top = rawPosition?.top ?? MENUBAR_HEIGHT - (position.isPositionAbsolute ? OFFSET : 0);

    measured.left = rect.left
      - (position.isPositionAbsolute && position.centerElement ? xOffset : 0)
      + (position.centerElement ? rect.width / 2 : 0);
    measured.top = rect.bottom - top + (!position.isPositionAbsolute ? OFFSET : 0);
  };

  const toggle = () => {
    if (!areOptionsVisible) updatePosition();
    areOptionsVisible = !areOptionsVisible;
    onClick?.(areOptionsVisible);
  };

  const handleItemSelect = (item: string, i: number) => {
    selectedIndex = i;
    onItemSelect(item);
    areOptionsVisible = false;
  };
</script>

<svelte:window onresize={() => { rect = selectEl?.getBoundingClientRect() ?? null; }} />

<div class="item-selector-component-container">
  {#if areOptionsVisible}
    {#key itemListHeight}
      <ModalWrapper
        bind:wrapperHeight={itemListHeight}
        position={{ ...position, moveTop: position.moveTop }}
        transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
        outline={{ width: 1, color: 'var(--outline-color2)'}}
        borderRadius={8}
        onOutsideClick={() => { areOptionsVisible = false; }}
        ignorableEls={[selectEl]}
        focus={true}
        isMenuBarOffset={false}
      >
        <div class="item-selector">
          {#if titleTranslationKey.trim().length > 0}
            <p class="item-selector-title">
              {i18n.t[titleTranslationKey] as string}
            </p>
          {/if}
          {#each data as option, i (i)}
            <button class="button-primary" onclick={() => handleItemSelect(option, i)}>
              {#if icons && icons.length > 0}
                <span class="span-icon img-small" style="mask-image: url({icons[i]});"></span>
              {/if}
              {overrideDataValues ? overrideDataValues[i] : option}
            </button>
          {/each}
        </div>
      </ModalWrapper>
    {/key}
  {/if}

  <button
    bind:this={selectEl}
    class="button-primary transparent highlight outline default-corners"
    class:toggled={areOptionsVisible}
    onclick={toggle}
    disabled={disabled}
    {...(onMouseEnter && onMouseLeave)
      ? { onmouseleave: (e) => onMouseLeave(e), onmouseenter: (e) => onMouseEnter(e) }
      : {}
    }
  >
    {#if selectedItemIcon}
      <span class="span-icon img-small" style="mask-image: url({selectedItemIcon});"></span>
    {/if}
    <span>{label}</span>
    <span class="span-icon img-extra-small" style="mask-image: url('/arrow.svg'); transform: rotate({areOptionsVisible ? '' : '-90'}deg); transition: 0.1s ease-in-out;"></span>
  </button>
</div>

<style>
  .item-selector-component-container {
    > button.button-primary {
      max-height: 2rem;
    }
  }
</style>
