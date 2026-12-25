<script lang="ts">
  import { getContext, onDestroy, onMount, type Snippet } from "svelte";
  import { fade, fly, slide, type TransitionConfig } from "svelte/transition";
  import { cubicInOut, cubicIn, cubicOut } from "svelte/easing";

  import { viewport } from "#lib/stores/viewport.ts";
  import { dragElement, draggedElement, handleClickOutside, portalElement } from "#lib/actions/actions.svelte.ts";

  type TransitionOptions = {
    type: "slide";
    axis: "y" | "x";
    duration: number;
    delay?: number;
    easing?: "cubic-in-out" | "cubic-in" | "cubic-out" | undefined;
  } | {
    type: "fade";
    duration: number;
    delay?: number;
    easing?: "cubic-in-out" | "cubic-in" | "cubic-out" | undefined;
  } | {
    type: "fly";
    x?: number;
    y?: number
    duration: number;
    delay?: number;
    easing?: "cubic-in-out" | "cubic-in" | "cubic-out" | undefined;
  };

  type PositionOptions = {
    isContinuousUpdate?: boolean;
    centerElement?: boolean;
    moveLeft?: number;
    moveTop?: number;

    left?: never;
    top?: never;
    isPositionAbsolute?: never;
    isDraggable?: never;
    usePortal?: never;
  } | {
    left?: number;
    top?: number;
    isPositionAbsolute?: boolean;
    centerElement?: boolean;
    usePortal?: boolean;
    moveTop?: number;
    moveLeft?: number;

    isContinuousUpdate?: never;
    isDraggable?: never;
  } | {
    left?: number;
    top?: number;
    isDraggable?: boolean;
    usePortal?: boolean;

    isContinuousUpdate?: never;
    centerElement?: never;
    isPositionAbsolute?: never;
    moveLeft?: never;
    moveTop?: never;
  };

  interface Props {
    children: Snippet<[]>;
    /**
     * Position options for the Wrapper component.
     * 
     * - `left`: The left position value for the wrapper.
     * - `top`: The top position value for the wrapper.
     * - `isPositionAbsolute`: Sets the position to absolute if `true`. Defaults to `false` and position to fixed.
     * - `isDraggable`: Determines if the wrapper should be draggable. Creates a drag bar to the top of the wrapper if set to `true`. Defaults to `false`
     * - `isContinuousUpdate`: Updates the wrapper position continuously if `true`. Defaults to `false`
     * - `centerElement`: Centers the wrapper horizontally to the cursor if `true`. Defaults to `false`
     * - `moveLeft`: Move the wrapper's left position from the current position of the cursor by the given value.
     * - `moveTop`: Move the wrapper's top position from the current position of the cursor by the given value.
     */
    position?: PositionOptions,
    /**
     * - `type`: Transition animation.
     * - `duration`: The duration for the transition.
     * - `easing`: Transition easing.
     * - `delay`: Delay the transition.
     * - `axis`: Determines the axis for the slide transition type.
     * - `x` & `y`: Determines the direction and length of the fly transition.
     */
    transition?: TransitionOptions,
    outline?: { width: number, color: string };
    /**
     * Set the border radius for the wrapper. Give the value in pixels. Defaults to `16px`.
     */
    borderRadius?: number;
    ignorableEls?: (HTMLElement | null)[];
    onOutsideClick?: () => void;
    /**
     * Autofocus on the wrapper when it mounts. Defaults to `false`.
     */
    focus?: boolean;
    dragHandleColor?: "default" | "lighter1" | "darker";
    /**
     * Pass attributes to attach onto the wrapper component.
     * - If using as a HoverTitle element, attach the following as attributes: { "hover-title-owner": `hover.id` }. This ensures the HoverTitle will not linger.
     */
    attributes?: Record<string, string>;
    /** Used to get the reference for the component. */
    getSelf?: (self: HTMLDivElement | null) => void;
    /** Used to get the clientWidth of the component. Use the bind directive to assign it to a $state. */
    wrapperWidth?: number;
    /** Used to get the clientHeight of the component. Use the bind directive to assign it to a $state. */
    wrapperHeight?: number;
    /** Used to get the left and top values when dragging the component. */
    onDrag?: (position: { x: number, y: number }) => void;
    /** Used to lower the z-index to 100. */
    lowerZIndex?: boolean;
    /** Used to offset the wrapper upwards by the height of the menu bar. Defaults to `true`. */
    isMenuBarOffset?: boolean;
  }

  let {
    children,
    position = {},
    transition: rawTransition,
    outline = undefined,
    borderRadius = undefined,
    ignorableEls = [],
    onOutsideClick = (() => {}),
    focus = false,
    dragHandleColor = "default",
    attributes,
    getSelf,
    wrapperWidth = $bindable(),
    wrapperHeight = $bindable(),
    onDrag,
    lowerZIndex = false,
    isMenuBarOffset = true,
  }: Props = $props();

  const {
    moveTop = 0,
    moveLeft = 0,
    isPositionAbsolute = false,
    centerElement = false,
    isContinuousUpdate = false,
    isDraggable = false,
    usePortal = false,
  } = $derived(position);

  const portal = $derived(usePortal ? portalElement : (() => {}));
  const MENUBAR_HEIGHT: number = getContext('MENUBAR_HEIGHT');

  const dragHandleColors = {
    darker: {
      bg: "var(--color-secondary3)",
      outline: "var(--outline-color3)",
    },
    lighter1: {
      bg: "var(--color-secondary5)",
      outline: "var(--outline-color5)",
    },
    default: {
      bg: "var(--color-secondary4)",
      outline: "var(--outline-color4)",
    }
  };
  const dh = $derived(dragHandleColors[dragHandleColor] ?? dragHandleColors.default);

  let wrapperEl = $state<HTMLDivElement | null>(null);
  let raf: number | null = null;
  let latestPosition: {
    cursorX: number;
    cursorY: number;
    viewportWidth: number;
    viewportHeight: number;
    isCentered: boolean;
    moveTop: number;
    moveLeft: number;
  } | null = null;

  onMount(() => {
    if (!wrapperEl) return;
    
    setPosition();
    if (outline) {
      wrapperEl.style.outline = `${outline.width}px solid ${outline.color}`;
    }
  });

  onDestroy(() => {
    if (raf !== null) cancelAnimationFrame(raf);
  });

  $effect(() => {
    if (!isContinuousUpdate) {
      latestPosition = null;
      return;
    }

    latestPosition = {
      cursorX: $viewport.cursorX,
      cursorY: $viewport.cursorY,
      viewportWidth: $viewport.width,
      viewportHeight: $viewport.height,
      isCentered: centerElement,
      moveTop,
      moveLeft,
    };

    if (raf === null) {
      raf = requestAnimationFrame(updatePosition);
    }

    return () => {
      if (raf) cancelAnimationFrame(raf);
      raf = null;
      latestPosition = null;
    }
  });

  $effect(() => {
    if (wrapperEl !== null) getSelf?.(wrapperEl);

    return () => {
      getSelf?.(null);
    };
  });

  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

  const setPosition = () => {
    if (!wrapperEl) return;

    const { width: vw, height: vh, cursorX, cursorY } = $viewport;
    const offset = isMenuBarOffset ? MENUBAR_HEIGHT : 0;
    const w = wrapperEl.clientWidth;
    const h = wrapperEl.clientHeight;

    const x = (position.left ?? cursorX) + moveLeft;
    const xStart =  x - (centerElement ? w / 2 : 0);
    const pointerY = (position.top ?? cursorY) + moveTop;
    const y = pointerY - offset;

    const overflowsRight = xStart + w > vw;
    const overflowsBottom = pointerY + h > vh;

    const left = overflowsRight
      ? clamp(x, 0, $viewport.width - w - 8)
      : Math.max(xStart, 0);
    const top = overflowsBottom
      ? clamp(pointerY - h - MENUBAR_HEIGHT, MENUBAR_HEIGHT, vh - h)
      : Math.max(y, -MENUBAR_HEIGHT);

    wrapperEl.style.setProperty('--modal-wrapper-component-top', `${top}px`);
    wrapperEl.style.setProperty('--modal-wrapper-component-left', `${left}px`);
  };

  const updatePosition = () => {
    if (!wrapperEl || !latestPosition) return;
    raf = null;

    const { cursorX, cursorY, viewportHeight, viewportWidth, isCentered, moveLeft, moveTop } = latestPosition;
    const offset = isMenuBarOffset ? MENUBAR_HEIGHT : 0;
    const offsetInv = isMenuBarOffset ? 0 : MENUBAR_HEIGHT;

    const w = wrapperEl.clientWidth;
    const h = wrapperEl.clientHeight;
    const x = cursorX + moveLeft;
    const xStart = x - (isCentered ? w / 2 : 0);
    const pointerY = cursorY + moveTop;
    const y = pointerY - offset;
    const overflowsRight = xStart + w > viewportWidth;
    const overflowsTop = 0 > y;

    const left = overflowsRight
      ? clamp(x, 0, viewportWidth - w)
      : Math.max(xStart, 0);
    const top = overflowsTop
      ? clamp(pointerY + h + offsetInv, 0, viewportHeight - h - offset)
      : Math.min(y, viewportHeight - h - offset);

    wrapperEl.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  };

  const dragApplyPosition = (top: number, left: number) => {
    const newTop = Math.max((top - MENUBAR_HEIGHT), 0);
    wrapperEl?.style.setProperty('--modal-wrapper-component-left', `${left}px`);
    wrapperEl?.style.setProperty('--modal-wrapper-component-top', `${newTop}px`);
    onDrag?.({ x: Math.round(left), y: Math.round(newTop) });
  };

  const getEasing = (type: TransitionOptions["easing"]) => {
    switch (type) {
      case "cubic-in-out": return cubicInOut;
      case "cubic-in": return cubicIn;
      case "cubic-out": return cubicOut;
      default: return undefined;
    }
  };

  const getTransition = (type: TransitionOptions["type"]) => {
    switch (type) {
      case "fade": return fade;
      case "slide": return slide;
      case "fly": return fly;
      default: return null;
    }
  };

  const applyTransition = (node: HTMLElement): TransitionConfig => {
    if (!rawTransition) return {};

    const transition = getTransition(rawTransition.type);
    if (!transition) return {};

    return transition(node, {
      duration: rawTransition.duration,
      delay: rawTransition.delay,
      easing: getEasing(rawTransition.easing),
      ...(rawTransition.type === "slide" && { axis: rawTransition.axis }),
      ...(rawTransition.type === "fly" && {
        x: rawTransition.x,
        y: rawTransition.y,
      }),
    });
  };
</script>

<svelte:window onresize={isDraggable ? null : setPosition} />

<!--
@component Component to wrap content with.

- If wrapping paragraph HTML elements, you can apply the class `nowrap` to the paragraph element to apply nowrap to the white-space property.
  This can be helpful in situations where the wrapper is too close to the app window's edge and thus compresses the element and moves text to new rows.
- If using as a HoverTitle element, attach the following as attributes to the component: { "hover-title-owner": `hover.id` }. This ensures the HoverTitle will not linger.
-->
<div
  role="dialog"
  tabindex="0"
  bind:this={wrapperEl}
  bind:clientWidth={wrapperWidth}
  bind:clientHeight={wrapperHeight}
  class="modal-wrapper-component"
  class:dragged={draggedElement.isDragged}
  {...attributes}
  onkeydown={(e) => {
    switch (e.key) {
      case 'Escape': onOutsideClick(); break;
    }
  }}
  use:handleClickOutside={{ onOutsideClick: onOutsideClick, getAdditionalElements: () => ignorableEls }}
  use:portal
  transition:applyTransition
  style:--z-index={lowerZIndex ? 100 : 10000}
  style:--position={isPositionAbsolute ? "absolute" : "fixed"}
  style:--border-radius={borderRadius ? `${borderRadius}px` : '1rem'}
  style:visibility={wrapperHeight ? "visible" : "hidden"}
  style="{isContinuousUpdate
    ? 'top: 0; left: 0; will-change: transform;'
    : 'top: var(--modal-wrapper-component-top); left: var(--modal-wrapper-component-left); transform: none; will-change: top left;'
  }"
>
  {#if isDraggable}
    <div id="drag-handle"
      role="button"
      tabindex="0"
      class="flex"
      style="
        background-color: {dh.bg};
        border-color: {dh.outline};
      "
      use:dragElement={{ elToMove: wrapperEl, onMove: (top, left) => dragApplyPosition(top, left)}}
    >
      <span class="span-icon img-small" style="mask-image: url('/grip-dots.svg');"></span>
    </div>
  {/if}
  {@render children()}
</div>

{#each [wrapperEl], i (i)}
  {onMount(() => { if (focus === true) wrapperEl?.focus(); })}
{/each}

<style>
  .modal-wrapper-component {
    position: var(--position);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    max-width: fit-content;
    max-height: calc(100vh - 198px);
    height: fit-content;
    z-index: var(--z-index);
    border-radius: var(--border-radius);
    box-shadow: 0 8px 16px rgba(0, 0, 0, 0.8);

    :global(p.nowrap) {
      white-space: nowrap;
    }

    :global(div.item-selector) {
      max-height: calc(32px * 12);
      background-color: var(--color-secondary2);
      overflow-y: auto;

      :global(button.button-primary) {      
        justify-content: flex-start;
        width: 100%;
        min-width: 3rem;
        height: 2rem;
        gap: 0.75rem;
        border-radius: 0;
        text-align: left;
        background-color: transparent;
        box-shadow: none;

        &:hover {
          background-color: var(--hover-color-transparent);
        }
      }

      :global(p.item-selector-title) {
        margin: 0;
        padding: 0.25rem 1rem;
        background-color: var(--color-secondary1);
        border-bottom: 1px solid var(--outline-color2);
        text-align: center;
      }
    }

    &:focus {
      outline: none;
    }

    #drag-handle {
      padding: 0.25rem 0;
      border-bottom: 1px solid;
    }

    &.dragged {
      cursor: grabbing;
    }
  }
</style>
