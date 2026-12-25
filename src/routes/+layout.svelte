<script lang="ts">
  import { listen } from "@tauri-apps/api/event";
  import { onDestroy, onMount, setContext } from "svelte";
  import { beforeNavigate, goto, onNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { fade, fly, slide } from "svelte/transition";
  import { flip } from "svelte/animate";
  import { cubicInOut } from "svelte/easing";
  import { emit } from "@tauri-apps/api/event";
  import { openPath } from "@tauri-apps/plugin-opener";
  import { appLocalDataDir } from "@tauri-apps/api/path";
  import { getCurrentWindow } from "@tauri-apps/api/window";

  import type { ExpiresIn } from "#lib/types.ts";
  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import { logout, user, updateSession } from "#lib/services/user.ts";
  import { sendAlert, alerts } from "#lib/classes/alertStore.svelte.ts";
  import { setViewState, viewStore } from "#lib/stores/viewStore.ts";
  import { isNoteUpdateBatchOngoing } from "#lib/services/notes.ts";
  import { createTimer, getTimers, timers, startTimerBatchFlush, isAutoRun, toggleAutoRun, checkTimerRuntimes, timerRuntimes, isTimerUpdateBatchOngoing } from "#lib/services/timers.ts";
  import { handleHorizontalScroll, handleAutoScroll, moveGutter } from "#lib/actions/actions.svelte.ts";
  import { HoverTitle } from "#lib/classes/hoverTitle.svelte.ts";
  import { Gutter } from "#lib/classes/gutter.svelte.ts";
  import { handlePointerDown, handlePointerMove, handlePointerUp } from "#lib/features/dragAndDrop.ts";
  import { handleCursorPositionUpdate, viewport } from "#lib/stores/viewport.ts";
  import { ensureUserPrefsLoaded, resetGutter, updateUserPrefs, userPrefs } from "#lib/stores/prefsStore.ts";
  import { initTransactionsFeed } from "#lib/services/transactions.svelte.ts";

  import "../styles.css";
  import AuthScreen from "../components/auth-user/AuthScreen.svelte";
  import Alert from "../components/Alert.svelte";
  import ChangePwModal from "../components/auth-user/ChangePwModal.svelte";
  import TimerComponent from "../components/timers/Timer.svelte";
  import ToggleSwitch from "../components/elements/ToggleSwitch.svelte";
  import AskPassword from "../components/auth-user/AskPassword.svelte";
  import SettingsOverlay from "../components/settings-overlay/SettingsOverlay.svelte";
  import ModalWrapper from "../components/ModalWrapper.svelte";
  import List from "../components/List.svelte";

  type HoverTarget = { element: "menu" | "i18n" | "timers" | "navbar" | "minimize" | "toggle-maximize" | "close-app" };

  let { children } = $props();
  const APP_WINDOW = getCurrentWindow();
  const MENUBAR_HEIGHT = 48;

  let areTimersLoaded = false;
  let arePrefsLoaded = false;
  let isTransactionsFeedLoaded = false;
  let unlistenAppClose: (() => void) | undefined;
  let unlistenSessionExpired: (() => void) | undefined;
  let unlistenSessionToExpire: (() => void) | undefined;
  let unlistenSessionCleared: (() => void) | undefined;
  let dragIndex = $state<number | null>(null);
  const isSomeTimerRunning = $derived(checkTimerRuntimes($timerRuntimes));
  const navBarWidth = $derived($userPrefs.mainPrefs.gutterAt);
  let updateSessionValue: ExpiresIn = "Hours1";
  const EXPIRES_IN_OPTIONS = ["Hours1", "Hours4", "Hours8", "Hours12"] as const;

  let now = $state(Date.now());
  const time = $derived.by(() => {
    const is12 = $userPrefs.mainPrefs.hourFormat === "12";
    return new Intl.DateTimeFormat(undefined, {
      hour: is12 ? 'numeric' : '2-digit',
      minute: is12 ? 'numeric' : '2-digit',
      hour12: is12
    }).format(now);
  });

  const hover = new HoverTitle<HoverTarget>();
  const gutter = new Gutter();

  let alertsContainer = $state<HTMLDivElement | null>(null);
  let timersCloseBtn = $state<HTMLButtonElement | null>(null);
  let timersModal = $state<HTMLDivElement | null>(null);
  let menuBarButtonRefs = $state<HTMLButtonElement[]>([]);

  const menuBarButtons = {
    mainControls: [
      {
        icon: "/window-minimize.svg",
        command: APP_WINDOW.minimize,
      },
      {
        icon: "/expand.svg",
        command: APP_WINDOW.toggleMaximize,
      },
      {
        icon: "/close-x.svg",
        command: APP_WINDOW.close,
      },
    ],
    others: [
      {
        get disabled() { return page.url.pathname === "/timers"; },
        icon: "/alarm-clock.svg",
        command: () => { setViewState({ viewState: "isTimersMenu", toggle: true }); setViewState({ viewState: "isMenu", state: false }); },
        get toggled() { return $viewStore["isTimersMenu"] ? true : false; },
      },
      {
        disabled: null,
        get icon() { return i18n.lang.toUpperCase() },
        command: () => i18n.lang = i18n.lang === 'en' ? 'fi' : 'en',
        toggled: null,
      },
      {
        get disabled() { return $viewStore.isTimersMenu; },
        icon: "/burger.svg",
        command: () => setViewState({ viewState: "isMenu", toggle: true }),
        get toggled() { return $viewStore["isMenu"] ? true : false; },
      },
    ]
  };

  const navButtons = [
    {
      path: "/",
      img: "/home.svg",
      get name() { return (i18n.t["main.layout.view-title"] as string)[0]; },
    },
    {
      path: "/transactions-table",
      img: "/credit-card.svg",
      get name() { return (i18n.t["main.layout.view-title"] as string)[1]; },
    },
    {
      path: "/calendar",
      img: "/calendar.svg",
      get name() { return (i18n.t["main.layout.view-title"] as string)[2]; },
    },
    {
      path: "/charts",
      img: "/stats.svg",
      get name() { return (i18n.t["main.layout.view-title"] as string)[3]; },
    },
    {
      path: "/notes",
      img: "/notes.svg",
      get name() { return (i18n.t["main.layout.view-title"] as string)[4]; },
    },
    {
      path: "/timers",
      img: "/alarm-clock.svg",
      get name() { return (i18n.t["main.layout.view-title"] as string)[5]; },
    },
  ];

  const settingsButtons = [
    {
      get name() { return i18n.t["settings-banner.button.open-settings"]; },
      command: () => { handleSettingsOverlay(); },
      icon: "/settings-cog.svg",
    },
    {
      get name() { return i18n.t["settings-banner.button.open-data"]; },
      command: () => { openAppData(); },
      icon: "/folder.svg",
    },
    {
      get name() { return i18n.t["main.layout.logout"]; },
      command: () => sendAlert({ message: "alert.logout.confirmation-question", isTimer: false, buttons: true, onConfirm: async () => await logout() }),
      icon: "/logout.svg",
    }
  ];

  onMount(() => {
    (async () => {
      unlistenAppClose = await listen('app-closing', async () => {
        await logout();
        await emit('app-ready-to-close');
      });
      unlistenSessionToExpire = await listen('session-about-to-expire', () => {
        sendAlert({
          message: "alert.session.almost-expired",
          isTimer: false,
          buttons: true,
          onConfirm: () => { updateSession(updateSessionValue); updateSessionValue = "Hours1"; },
          onlyConfirmButton: true,
          confirmButtonI18nKey: "extend.button",
          isConfirmButtonWhite: true,
          selector: {
            selectorData: EXPIRES_IN_OPTIONS,
            selectorOverrideData: i18n.t["alert.session.update-options"] as string[],
          }
        });
      });
      unlistenSessionExpired = await listen('session-expired', async () => {
        await logout();
        sendAlert({ message: "alert.session.expired", isTimer: false, buttons: false });
      });
      unlistenSessionCleared = await listen('session-cleared', async () => {
        await logout();
      });
    })();
    window.addEventListener('mousemove', handleCursorPositionUpdate, { passive: true });
    return () => { window.removeEventListener('mousemove', handleCursorPositionUpdate); };
  });

  onDestroy(() => {
    unlistenAppClose?.();
    unlistenSessionToExpire?.();
    unlistenSessionExpired?.();
    unlistenSessionCleared?.();
    hover.destroy();
    gutter.destroy();
  });

  beforeNavigate(({ to, shallow, type }) => {
    if (shallow && type === 'goto') return;
    if (to?.url.pathname === "/timers") setViewState({ viewState: "isTimersMenu", state: false });
  });

  onNavigate(({ shallow, type }) => {
    if (shallow && type === 'goto') return;

    return new Promise((resolve) => {
      document.startViewTransition(() => {
        resolve();
      });
    });
  });

  $effect(() => {
    if ($user && ($timers.length === 0 && !areTimersLoaded)) {
      areTimersLoaded = true;
      (async () => await getTimers())();
      startTimerBatchFlush();
    }
  });

  $effect(() => {
    if ($user && !arePrefsLoaded) {
      arePrefsLoaded = true;
      (async () => await ensureUserPrefsLoaded())();
    }
  });

  $effect(() => {
    if ($user && !isTransactionsFeedLoaded) {
      isTransactionsFeedLoaded = true;
      (async () => await initTransactionsFeed())();
    }
  });

  $effect(() => {
    if ($user && $userPrefs.mainPrefs.lang !== null) {
      const lang = $userPrefs.mainPrefs.lang;
      document.documentElement.lang = lang;
    }
  });

  $effect(() => {
    const interval = setInterval(() => {
      now = Date.now();
    }, 1000);

    return () => { clearInterval(interval); };
  });

  /***********************************************************************************************************************************\
  |
  | Context, Helper & Wrapper functions
  |
  \***********************************************************************************************************************************/
  const getIgnoredElements = () => [alertsContainer, timersCloseBtn, timersModal, ...menuBarButtonRefs];
  setContext('ignoredElements', getIgnoredElements);
  setContext('MENUBAR_HEIGHT', MENUBAR_HEIGHT);

  /***********************************************************************************************************************************/
  
  const handleSettingsOverlay = () => {
    setViewState({ viewState: "isSettingsOverlay", state: true });
    setViewState({ viewState: "isMenu", state: false });
  };

  const openAppData = async () => {
    await openPath(await appLocalDataDir());
  };
</script>

<svelte:window
  bind:innerHeight={$viewport.height}
  bind:innerWidth={$viewport.width}
></svelte:window>

<div bind:this={alertsContainer} class="alerts-container flex column">
  {#each [...alerts.values()] as alert (alert.id)}
    <div>
      <Alert
        alert={alert}
        getItem={(item) => {
          alert.config.selector?.selectorData.includes(item) ? updateSessionValue = item as ExpiresIn : {};
        }}
      />
    </div>
  {/each}
</div>

{#if hover.isHovering}
  {@const content = (() => {
    switch (hover.target?.element) {
      case "i18n": return i18n.t["language.button.title"] as string;
      case "menu": return i18n.t["main.layout.button.menu-toggle"] as string;
      case "navbar": return `${navBarWidth}px`;
      case "timers": return i18n.t["main.layout.button.timers-toggle"] as string;
      case "minimize": return i18n.t["minimize.button"] as string;
      case "toggle-maximize": return i18n.t["toggle-maximize-app.button"] as string;
      case "close-app": return i18n.t["close.button"] as string;
    }
  })()}
  <ModalWrapper
    attributes={{ "hover-title-owner": hover.id }}
    position={{
      centerElement: true,
      ...content?.endsWith("x")
        ? { isContinuousUpdate: true, moveTop: -50 }
        : { moveTop: 24 }
    }}
    transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
    borderRadius={8}
    outline={{ width: 1, color: 'var(--outline-color2)'}}
    isMenuBarOffset={false}
  >
    <p id="layout-hover-title-content" class="nowrap">
      {content}
    </p>
  </ModalWrapper>
{/if}

<div id="menu-bar" class="flex row" data-tauri-drag-region
  style="height: {MENUBAR_HEIGHT}px;"
>
  <p>{time}</p>
  {#if $user && !$viewStore.isSettingsOverlay}
    {#each [...menuBarButtons["others"]] as button, i (i)}
      {@const options = ["timers", "i18n", "menu"] as const}
      <button
        bind:this={menuBarButtonRefs[i]}
        class="button-primary transparent highlight"
        class:toggled={button.toggled}
        disabled={button.disabled}
        onclick={button.command}
        style={i === 1 ? "font-weight: bold" : ""}
        onmouseenter={(e) => hover.enter(e, { element: options[i] })}
        onmouseleave={(e) => hover.leave(e)}
      >
        {#if i === 1}
          {button.icon}
        {:else}
          <span class="span-icon img-small" style="mask-image: url('{button.icon}');"></span>
        {/if}
      </button>
    {/each}
  {/if}
  <div class="divider"></div>
  {#each [...menuBarButtons["mainControls"]] as button, i (i)}
    {@const options = ["minimize", "toggle-maximize", "close-app"] as const}
    <button
      bind:this={menuBarButtonRefs[menuBarButtons["others"].length + i]}
      aria-label={options[i]}
      class="button-primary transparent highlight"
      onclick={button.command}
      onmouseenter={(e) => hover.enter(e, { element: options[i] })}
      onmouseleave={(e) => hover.leave(e)}
    >
      <span class="span-icon img-small" style="mask-image: url('{button.icon}');"></span>
    </button>
  {/each}
</div>

{#if !$user}
  <AuthScreen />
  {#if $viewStore.isRecoveryView}
    <div id="recovery-view" class="flex column" transition:fade={{ duration: 200, easing: cubicInOut }}>
      <button id="cancel-recovery-button" class="button-primary dark" transition:fly={{ y: -40, duration: 600, easing: cubicInOut }}
        onclick={() => { sendAlert({ message: "alert.password.recover.cancel-confirmation-question", isTimer: false, buttons: true, onConfirm: () => setViewState({ viewState: "isRecoveryView", state: false }) }); }}
      >
        <span class="span-icon img-medium" style="mask-image: url('/logout.svg');"></span>
        {i18n.t["cancel.button"]}
      </button>
      <ChangePwModal isRecovery={true} enableTransitions={true} />
    </div>
  {/if}
{:else}
  <main id="container" style="view-transition-name: container;">
    {#if $viewStore.isMenu && !$viewStore.isTimersMenu}
      <List
        position={{ pos: "fixed", top: MENUBAR_HEIGHT, right: 8 }}
        transition={{ type: "fly", x: 400, duration: 200, easing: "cubic-in-out" }}
        onOutsideClick={() => { setViewState({ viewState: "isMenu", state: false }); }}
        gap={8}
        padding={[8, 16, 16]}
      >
        <div class="flex row" style="justify-content: space-between; border-bottom: 2px solid var(--outline-color2); padding-bottom: 0.5rem;">
          <h2 style="margin: 0 4rem 0 0;">
            {i18n.t["settings-banner.title"]}
          </h2>
          <button aria-label="Close menu" class="button-primary transparent highlight static" onclick={() => setViewState({ viewState: "isMenu", state: false })}>
            <span class="span-icon img-small" style="mask-image: url('/close-x.svg');"></span>
          </button>
        </div>
        <div class="flex column" style="align-items: flex-start; gap: 0;">
          {#each settingsButtons as button, i (i)}
            <button class="button-primary transparent highlight default-corners" style="width: 100%; justify-content: flex-start;" onclick={() => button.command()}>
              <span class="span-icon img-small" style="mask-image: url('{button.icon}');"></span>
              {button.name}
            </button>
          {/each}
        </div>
      </List>
    {/if}

    {#if $viewStore.isAskPassword}
      <AskPassword />
    {/if}

    {#if $viewStore.isSettingsOverlay}
      <SettingsOverlay />
    {/if}

    <div id="layout-grid" style="grid-template-columns: {`${navBarWidth}px`} 0 1fr;">
      {#if $viewStore.isTimersMenu}
        <ModalWrapper
          getSelf={(div) => { timersModal = div; }}
          position={{ top: MENUBAR_HEIGHT, isDraggable: true }}
          transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
          outline={{ width: 1, color: 'var(--outline-color2)' }}
          borderRadius={8}
          dragHandleColor="darker"
        >
          <div id="layout-timers-list" class="flex column">
            <div id="layout-timers-list-topbar" class="primary-toolbar flex row">
              <button class="button-primary transparent highlight outline default-corners" onclick={() => createTimer()}>
                <span class="span-icon img-small" style="mask-image: url('/plus.svg');"></span>
                {i18n.t["add.button"]}
              </button>
              <div class="element-wrapper-for-title flex column">
                <p class="element-paragraph-title">{i18n.t["timers.toggle-autorun.description"]}</p>
                <ToggleSwitch
                  activeStateFrom={$isAutoRun}
                  onClickCommand={toggleAutoRun}
                  hoverContent={i18n.t["timers.toggle-autorun.title"] as string}
                />
              </div>
              <button aria-label="Close timers" bind:this={timersCloseBtn} id="close-button" class="button-primary transparent highlight static" style="position: absolute; right: 0.75rem;"
                onclick={() => setViewState({ viewState: "isTimersMenu", state: false })}
              >
                <span class="span-icon img-small" style="mask-image: url('/close-x.svg');"></span>
              </button>
            </div>
            <div class="timers-list flex column">
              <div class="timers-wrapper flex row" style="height: fit-content;" use:handleHorizontalScroll={{ scrollMultiplier: 0.4 }} use:handleAutoScroll>
                {#if !$timers.length}
                  <p class="no-timers-paragraph">
                    <span class="span-icon img-large" style="mask-image: url('/alarm-clock.svg');"></span>
                    {i18n.t["timers.no-timers"]}
                  </p>
                {:else}
                  {#each $timers.sort((a, b) => a.order_id - b.order_id) as timer, i (timer.id)}
                    <div class="timer-container flex column" style="position: relative; height: fit-content;"
                      animate:flip={{ duration: 200, easing: cubicInOut }}
                      role="timer"
                      class:hovered-over={dragIndex === i}
                      data-index={i}
                      onpointerup={() => { const res = handlePointerUp({ array: timers, arrayType: "timers", idx: i, dragIndex }); if (res) dragIndex = res.dragIndex; }}
                    >
                      <button aria-label="Drag handle" class="drag-handle flex row"
                        disabled={isSomeTimerRunning}
                        onpointerdown={(e) => { const res = handlePointerDown(e, i); if (res) dragIndex = res.dragIndex; }}
                        onpointermove={(e) => { const res = handlePointerMove(e, dragIndex, "timers"); if (res) dragIndex = res.dragIndex; }}
                      >
                        <span class="span-icon img-small" style="mask-image: url('/grip-dots.svg');"></span>
                      </button>
                      <TimerComponent timer={timer} />
                    </div>
                  {/each}
                {/if}
              </div>
            </div>
          </div>
        </ModalWrapper>
      {/if}

      <nav id="nav-bar"
        style:--btn-height={navBarWidth >= 150 ? '30px' : '36px'}
      >
        {#each navButtons as {path, img, name} (path)}
          <button class="button-primary transparent highlight" class:current={page.url.pathname === path} onclick={() => { goto(path); }}>
            <span class="span-icon img-small-medium" style="mask-image: url('{img}');"></span>
            {#if navBarWidth >= 150}
              <span in:slide={{ axis: "x", duration: 200, easing: cubicInOut }}>
                {name}
              </span>
            {/if}
          </button>
        {/each}
      </nav>

      <div role="slider" aria-valuenow={navBarWidth} tabindex="0" id="main-gutter" class="resize-gutter-default flex row" class:highlight={gutter.isHovered}
        use:moveGutter={{ onResize: (newWidth) => { updateUserPrefs("mainPrefs", "gutterAt", newWidth); },  min: 44, max: 300, threshold: { at: 150 , jumpTo: 44 } }}
        onmouseenter={(e) => { hover.enter(e, { element: "navbar" }, false); gutter.enter(); }}
        onmouseleave={(e) => { hover.leave(e); gutter.leave(); }}
        oncontextmenu={(e) => { e.preventDefault(); resetGutter("mainPrefs"); }}
      ></div>

      <div id="main-area">
        <div id="content">
          {@render children()}
        </div>

        <div id="status-bar" class="flex row">
          {#if page.url.pathname === "/notes" || page.url.pathname === "/timers"}
            <p
              class:opacity-breathing={$isNoteUpdateBatchOngoing || $isTimerUpdateBatchOngoing}
              style="color: {$isNoteUpdateBatchOngoing || $isTimerUpdateBatchOngoing ? 'rgb(255, 70, 70)' : '#f6f6f6'};"
            >
              {$isNoteUpdateBatchOngoing || $isTimerUpdateBatchOngoing
                ? i18n.t["saving.saving-in-progress"]
                : i18n.t["saving.up-to-date"]}
            </p>
          {:else}
            <p></p>
          {/if}
        </div>
      </div>
    </div>
  </main>
{/if}

<style>
  #recovery-view {
    position: fixed;
    z-index: 1000;
    inset: 48px 0 0 0;
    background-color: var(--color-primary1);
    justify-content: flex-start;
    padding: 1rem 0;
    overflow-y: scroll;
    scrollbar-gutter: both-edges;
  }

  #menu-bar {
    position: relative;
    justify-content: flex-end;
    z-index: 1000;

    > p {
      margin: 0 0.25rem;
      padding: 0.25rem;
      border-radius: 0.25rem;
      background-color: var(--color-secondary2);
      outline: 1px solid var(--outline-color2);
      font-size: 1rem;
      line-height: 1rem;
      user-select: none;
    }

    button {
      width: 2.25rem;
      height: 100%;
      border-radius: 0;
    }

    .divider {
      height: calc(100% - 0.75rem);
      margin: 0 0.25rem;
    }
  }

  #container {
    position: fixed;
    inset: 48px 0 0 0;
    display: flex;
    flex-direction: column;
  }

  #layout-hover-title-content {
    margin: 0;
    padding: 0.25rem 0.5rem;
    background-color: var(--color-secondary2);
  }

  #layout-grid {
    position: relative;
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 150px 0 1fr;
    padding: 0 0.5rem 0.5rem;
    gap: 0.25rem;
    contain: layout style;
    will-change: grid-template-columns;
  }

  #main-area {
    position: relative;
    min-width: 0;
    border-radius: 0.5rem;
    background-color: var(--color-primary2);
    outline: 1px solid var(--outline-color1);
    overflow: hidden;
  }

  #content {
    position: absolute;
    inset: 0 0 20px 0;
  }

  #nav-bar {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    min-width: 44px;
    padding: 0.25rem;
    gap: 0.25rem;
    border-radius: 0.5rem;
    background-color: var(--color-primary2);
    outline: 1px solid var(--outline-color1);
    user-select: none;
    contain: layout style;
    will-change: width;

    button {
      justify-content: flex-start;
      height: var(--btn-height);
      width: 100%;
      padding: 2px 0.5rem;
      border-radius: 0.5rem;
      transition: height 0.2s ease-in-out;

      &:first-of-type {
        margin-top: 0;
      }

      &.current {
        background-color: var(--color-highlight2);
      }
    }
  }

  #status-bar {
    position: absolute;
    inset: auto 0 0 0;
    height: 20px;
    padding: 2px 0.5rem;
    border-top: 1px solid var(--outline-color2);
    user-select: none;

    p {
      margin: 0;
      text-align: center;
      line-height: 0.75rem;
      font-size: 0.75rem;
      font-weight: bold;
    }
  }

  .alerts-container {
    position: fixed;
    z-index: 10000;
    bottom: 32px;
    left: 50%;
    justify-content: unset;
    transform: translateX(-50%);
    gap: 0.75rem;
    pointer-events: none;

    > * {
      pointer-events: auto;
    }
  }

  #cancel-recovery-button {
    z-index: 1000;
    flex-shrink: 0;
    width: 300px;
    height: 3rem;
    justify-self: center;
    justify-content: flex-start;
    padding: 2px 0.5rem;

    span {
      display: flex;
      align-items: center;
      height: 20px;
      font-size: 15px;
      font-weight: bold;
    }
  }

  #layout-timers-list {
    flex-shrink: 0;
    width: calc(2 * ((1360px - 4.5rem - 6rem) / 4) + 1.5rem + 4rem);
    background-color: var(--color-secondary2);

    .timers-list {
      border-radius: 0;
    }
  }

  #layout-timers-list-topbar {
    position: relative;
    border-bottom: 1px solid var(--outline-color2);

    > button {
      height: 2rem;
    }
  }

  :root::view-transition-old(container), :root::view-transition-new(container) {
    animation-duration: 0.5s;
    animation-timing-function: cubic-bezier(0.645, 0.045, 0.355, 1);
  }

  :root::view-transition-old(container) {
    animation: fade-out 200ms both;
  }
  :root::view-transition-new(container) {
    animation: fade-in 200ms both;
  }
</style>
