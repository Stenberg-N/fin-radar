<script lang="ts">
  import { onMount, onDestroy, untrack } from "svelte";
  import { fade, fly, slide } from "svelte/transition";
  import { flip } from "svelte/animate";
  import { cubicInOut } from "svelte/easing";
  import { goto, beforeNavigate } from "$app/navigation";
  import type { Editor } from "@tiptap/core";

  import { i18n } from "#lib/i18n/i18n.svelte.ts";
  import type { Note, EditorState, FocusedNoteControls } from "#lib/types.ts";
  import { createNote, createTab, getNotes, getTabs, notes, tabs, updateTab, deleteTab, stopNoteBatchFlush, startNoteBatchFlush, isNoteUpdateBatchOngoing, queueNoteUpdate } from "#lib/services/notes.ts";
  import { sendAlert } from "#lib/classes/alertStore.svelte.ts";
  import { handleAutoScroll, handleHorizontalScroll } from "#lib/actions/actions.svelte.ts";
  import { HoverTitle } from "#lib/classes/hoverTitle.svelte.ts";
  import { viewport } from "#lib/stores/viewport.ts";
  import { handlePointerDown, handlePointerMove, handlePointerUp, isDragging } from "#lib/features/dragAndDrop.ts";
  import { userPrefs, updateUserPrefs } from "#lib/stores/prefsStore.ts";

  import NoteComponent from "../../components/notes/Note.svelte";
  import ContextMenu from "../../components/notes/ContextMenu.svelte";
  import ModalWrapper from "../../components/ModalWrapper.svelte";
  import SearchBar from "../../components/elements/SearchBar.svelte";
  import ItemSelect from "../../components/elements/ItemSelect.svelte";
  import ColorList from "../../components/notes/ColorList.svelte";
  import List from "../../components/List.svelte";
  import EditorToolbar from "../../components/notes/EditorToolbar.svelte";

  type HoverContent = { content: string };

  // MAIN
  let searchRegex = $state<RegExp | null>(null);
  let frozenIds = $state<Set<number> | null>(null);
  const displayNotes = $derived(
    (frozenIds
    ? $notes.filter((n) => frozenIds!.has(n.id))
    : $notes.filter((n) => n.tab_id === currentTabId)).sort((a, b) => a.order_id - b.order_id));

  const displayTabs = $derived($tabs.sort((a, b) => a.order_id - b.order_id));
  let focusedNoteControls = $state<FocusedNoteControls>(null);
  let editorState = $state<EditorState>({
    isTaskListActive: false,
    canAddNewItem: false,
    canIndent: false,
    canOutdent: false,
    isUnderline: false,
    isBold: false,
    isItalic: false,
    isBulletList: false,
    fontSize: '',
    textAlignment: '',
  });

  // WITHOUT CLASSIFICATION
  let isHeadings = $state<boolean>(false);
  let isDeleteModalVisible = $state<boolean>(false);
  let isColorOptions = $state<boolean>(false);
  let pendingNavigation = $state<string | null>(null);
  let isColorForNotes = $state<boolean>(false);
  let isColorForText = $state<boolean>(false);
  let noteColor = $state<string | null>(null);
  let zoomedNoteId = $state<number | null>(null);
  const zoomedNote = $derived(displayNotes.find((n) => n.id === zoomedNoteId));
  let noteDragIndex = $state<number | null>(null);
  let lastFocusedNoteId = $state<number | null>(null);
  const hover = new HoverTitle<HoverContent>();

  // STORE
  const {
    noteColumns,
    noteHeight,
    mainBgColor
  } = $derived($userPrefs.notePrefs);
  let mainContainerHeight = $state<number>(0);
  const noteGridRows = $derived(noteHeight === "100%" ? mainContainerHeight - 40 : (mainContainerHeight - 60) / 2); 

  // ADDITIONAL IGNORABLE ELEMENTS FOR HANDLEOUTSIDECLICK
  let toggleColorsButton = $state<HTMLButtonElement | null>(null);
  let editorToolbarColorsButton = $state<HTMLButtonElement | null>(null);
  let toggleHeadingOptions = $state<HTMLButtonElement | null>(null);
  let toolBarMainButtonRefs = $state<HTMLButtonElement[]>([]);

  // TABS
  let currentTabId = $state<number | null>(null);
  let editingTabId = $state<number | null>(null);
  let editingTabTitle = $derived.by(() => {
    const tab = $tabs.find((t) => t.id === editingTabId);
    return tab ? tab.title : 'Unknown title';
  });
  let editingTabInput = $state<HTMLInputElement | null>(null);
  let tabDragIndex = $state<number | null>(null);

  // CONTEXT MENU
  let contextMenuTabId = $state<number | null>(null);
  let isContextMenu = $state<boolean>(false);

  // TOP TOOLBAR
  const isToolbarDetached = $derived($userPrefs.notePrefs.editorToolbarState.detached);
  const isToolbarUnlocked = $derived($userPrefs.notePrefs.editorToolbarState.draggable);
  const isToolbarVisible = $derived($userPrefs.notePrefs.toolbarVisibility);
  let detachedToolbarWidth = $state<number>(0);
  let initialLeft = $state<number>(0);
  let initialTop = $state<number>(0);
  const toolBarMainButtons = [
    {
      get title() { return i18n.t["add.button"] as string; },
      get hover() { return i18n.t["notes.add-note.title"] as string; },
      icon: "/plus.svg",
      command: async () => await addNote(),
      toggled: null,
    },
    {
      get title() { return i18n.t["delete.button"] as string; },
      get hover() { return i18n.t["notes.delete-note.title"] as string; },
      icon: "/trash-can.svg",
      command: () => {
        isDeleteModalVisible = true;
        sendAlert({
          message: "alert.delete-tab.confirmation",
          isTimer: false,
          buttons: true,
          onConfirm: async () => {
            if (currentTabId !== null) {
              await handleTabDelete(currentTabId);
              currentTabId = null;
            } else {}
          },
          onCancel: () => isDeleteModalVisible = false,
          additionalText: $tabs.find((t) => t.id === currentTabId)?.title
        });
      },
      toggled: null,
    },
    {
      get title() { return i18n.t["color.button"] as string; },
      get hover() { return i18n.t["notes.note-bg-color"] as string; },
      icon: "/palette.svg",
      command: () => {
        handleColorMenu(false);
      },
      get toggled() {
        return isColorOptions && !isColorForNotes;
      }
    }
  ];

  const toolbarSelectElements = [
    {
      get title() { return i18n.t["notes.columns-amount"] as string; },
      options: ["1", "2", "3", "4", "5"],
      get: () => String(noteColumns),
      set: (value: string) => updateUserPrefs("notePrefs", "noteColumns", Number(value))
    },
    {
      get title() { return i18n.t["notes.note-height"] as string; },
      options: ["100%", "50%"],
      get: () => noteHeight,
      set: (value: string) => updateUserPrefs("notePrefs", "noteHeight", value as "100%" | "50%")
    },
    {
      get title() { return i18n.t["notes.main-bg-color"] as string; },
      options: ["dark", "light"],
      get: () => mainBgColor,
      set: (value: string) => updateUserPrefs("notePrefs", "mainBgColor", value as "dark" | "light")
    },
  ];

  const availableColors = [
    // DIMMER
    { value: "transparent", title: ["No color", "Ei väriä"]},
    { value: "black", title: ["Black", "Musta"] },
    { value: "#c8c8c8", title: ["White", "Valkoinen"]},
    { value: "rgb(28, 11, 70)", title: ["Dark purple", "Tumma purppura"] },
    { value: "rgb(70, 18, 18)", title: ["Dark red", "Tumma punainen"] },
    { value: "rgb(70, 0, 70)", title: ["Dark pink", "Tumma pinkki"] },
    { value: "rgb(70, 38, 18)", title: ["Dark orange", "Tumma oranssi"] },
    { value: "rgb(70, 55, 0)", title: ["Dark yellow", "Tumma keltainen"] },
    { value: "rgb(24, 70, 24)", title: ["Dark green", "Tumma vihreä"] },
    { value: "rgb(54, 70, 0)", title: ["Dark lime", "Tumma lime"] },
    { value: "rgb(0, 70, 64)", title: ["Dark turquoise", "Tumma turkoosi"] },
    { value: "rgb(0, 40, 70)", title: ["Dark blue", "Tumma sininen"] },

    // BRIGHTER
    { value: "#ddd", title: ["Bright White", "Kirkas valkoinen"]},
    { value: "rgb(113, 45, 255)", title: ["Bright purple", "Kirkas purppura"] },
    { value: "rgb(255, 70, 70)", title: ["Bright red", "Kirkas punainen"] },
    { value: "rgb(255, 0, 255)", title: ["Bright pink", "Kirkas pinkki"] },
    { value: "rgb(255, 150, 72)", title: ["Bright orange", "Kirkas oranssi"] },
    { value: "rgb(255, 220, 0)", title: ["Bright yellow", "Kirkas keltainen"] },
    { value: "rgb(94, 255, 94)", title: ["Bright green", "Kirkas vihreä"] },
    { value: "rgb(164, 240, 164)", title: ["Bright mint", "Kirkas minttu"] },
    { value: "rgb(215, 255, 0)", title: ["Bright lime", "Kirkas lime"] },
    { value: "rgb(0, 255, 240)", title: ["Bright turquoise", "Kirkas turkoosi"] },
    { value: "rgb(0, 140, 255)", title: ["Bright blue", "Kirkas sininen"] },
  ];
  const blackTextColors = $derived(Array.from([availableColors[2], availableColors[12], ...availableColors.slice(16, -1)]));

  onMount(() => {
    (async () => {
      await getTabs();
      await getNotes();
      startNoteBatchFlush();
    })();
  });

  onDestroy(() => {
    (async () => await stopNoteBatchFlush())();
  });

  beforeNavigate(({ to, cancel, shallow, type }) => {
    if (shallow && type === 'goto') return;
    if (!to || !$isNoteUpdateBatchOngoing) return;

    cancel();
    pendingNavigation = to.url.pathname;
    sendAlert({ message: "alert.unsaved-changes", isTimer: true, buttons: false });
  });

  $effect(() => {
    if (pendingNavigation !== null && !$isNoteUpdateBatchOngoing) {
      goto(pendingNavigation);
      pendingNavigation = null;
    }
  });

  $effect(() => {
    const editor = focusedNoteControls?.focusedEditor;
    if (!editor) return;

    const onUpdate = () => updateEditorState(editor);
    const onBlur = () => resetState();

    untrack(() => updateEditorState(editor));

    editor.on("transaction", onUpdate);
    editor.on("selectionUpdate", onUpdate);
    editor.on("blur", onBlur);

    return () => {
      editor.off("transaction", onUpdate);
      editor.off("selectionUpdate", onUpdate);
      editor.off("blur", onBlur);
    };
  });

  $effect(() => {
    const regex = searchRegex;
    const ids = regex ? new Set(untrack(() => $notes).filter((n) => matches(n, regex)).map((n) => n.id)) : null;

    frozenIds = ids && ids.size <= 0
      ? untrack(() => {
        sendAlert({ message: "alert.search.nothing-found", isTimer: true, buttons: false});
        return frozenIds = null;
      })
      : ids;
  });

  $effect(() => {
    if (toolBarMainButtonRefs[2]) toggleColorsButton = toolBarMainButtonRefs[2];
  });

  $effect(() => {
    return () => { hover.destroy(); };
  });

  $effect(() => {
    if (detachedToolbarWidth > 0 && !isToolbarUnlocked) {
      initialTop = $viewport.height - (zoomedNote ? 120 : 184);
      initialLeft = $viewport.width / 2 + (zoomedNote !== undefined ? 0 : ($userPrefs.mainPrefs.gutterAt + 8) / 2) - detachedToolbarWidth / 2;
    } else if (initialTop === 0 && initialLeft === 0) {
      initialTop = $userPrefs.notePrefs.editorToolbarState.position.y;
      initialLeft = $userPrefs.notePrefs.editorToolbarState.position.x;
    }
  });

  /***********************************************************************************************************************************\
  |
  | Context, Helper & Wrapper functions
  |
  \***********************************************************************************************************************************/
  const matches = (n: Note, regex: RegExp) => {
    return [n.content, n.title].some((val) => regex.test(val));
  };

  /***********************************************************************************************************************************/
  const addNote = async () => {
    if (currentTabId === null) return;
    await createNote(currentTabId);
  };

  const saveTabEdit = async () => {
    await updateTab({ id: editingTabId, title: editingTabTitle });
    editingTabId = null;
  };

  const exitTabEdit = () => {
    editingTabId = null;
  };

  const handleTabDelete = async (tabId: number | null) => {
    await deleteTab(tabId);
    if (contextMenuTabId === currentTabId) currentTabId = null;
    isDeleteModalVisible = isContextMenu = false;
    contextMenuTabId = null;
  };

  const changeNoteBgColor = async (color: string) => {
    if (!lastFocusedNoteId) return;

    isNoteUpdateBatchOngoing.update(() => true);
    const id = lastFocusedNoteId;
    queueNoteUpdate({ id, bg_color: color });
  };

  const changeNoteTextColor = (color: string) => {
    noteColor = color;
    isColorForText
    ? focusedNoteControls?.applyProperty('fore-color')
    : focusedNoteControls?.applyProperty('bg-color');
  };

  const handleTabEditStart = (contextmenu?: boolean) => {
    if (contextmenu) {
      editingTabId = contextMenuTabId;
      isContextMenu = false;
    }
    else editingTabId = currentTabId;
  };

  const handleContextMenu = (tabId: number) => {
    contextMenuTabId = tabId;
    isContextMenu = true;
  };

  const handleContextMenuDelete = () => {
    isDeleteModalVisible = true;
    isContextMenu = false;
    sendAlert({
      message: "alert.delete-tab.confirmation",
      isTimer: false,
      buttons: true,
      onConfirm: async () => { await handleTabDelete(contextMenuTabId); },
      onCancel: () => {
        isDeleteModalVisible = false;
        contextMenuTabId = null;
      },
      additionalText: $tabs.find((t) => t.id === contextMenuTabId)?.title
    });
  };

  const handleContextMenuTabColor = async (color: string) => {
    await updateTab({ id: contextMenuTabId, color });
  };

  const handleColorMenu = (isForNotes: boolean) => {
    isColorOptions = !isColorOptions;
    isColorForNotes = isForNotes ? true : false; 
  };

  const updateEditorState = (editor: Editor) => {
    const nodeType = editor.state.selection.$anchor.node().type.name;

    editorState.isTaskListActive = editor.isActive("taskList");
    editorState.canAddNewItem = ["taskItem", "listItem"].some((option) => editor.can().splitListItem(option));
    editorState.canIndent = ["taskItem", "listItem"].some((option) => editor.can().sinkListItem(option));
    editorState.canOutdent = ["taskItem", "listItem"].some((option) => editor.can().liftListItem(option));
    editorState.isUnderline = editor.isActive("underline");
    editorState.isBold = editor.isActive("bold");
    editorState.isItalic = editor.isActive("italic");
    editorState.isBulletList = editor.isActive("bulletList");
    editorState.fontSize = editor.getAttributes('textStyle').fontSize || '16px';
    editorState.textAlignment = editor.getAttributes(nodeType).textAlign || '';
  };

  const resetState = () => {
    editorState = {
      isTaskListActive: false,
      canAddNewItem: false,
      canIndent: false,
      canOutdent: false,
      isUnderline: false,
      isBold: false,
      isItalic: false,
      isBulletList: false,
      fontSize: editorState.fontSize,
      textAlignment: '',
    };
  };

  const patchEditorState = (patch: Partial<EditorState>) => {
    editorState = Object.assign(editorState, patch);
  };

</script>

{#if isContextMenu}
  {#key contextMenuTabId}
    <ContextMenu
      availableColors={availableColors}
      handleContextMenuDelete={handleContextMenuDelete}
      handleContextMenuTabColor={handleContextMenuTabColor}
      handleTabEditStart={handleTabEditStart}
      setContextMenuVisibility={(state) => {
        isContextMenu = state;
      }}
    />
  {/key}
{/if}

{#if isColorOptions}
  <ColorList
    availableColors={availableColors}
    onOutsideClick={(state) => {
      isColorOptions = state;
    }}
    selectColor={(color) => {
      isColorForNotes ? changeNoteTextColor(color) : changeNoteBgColor(color);
    }}
    isColorForNotes={isColorForNotes}
    bind:isColorForText
    ignorableEls={[toggleColorsButton, editorToolbarColorsButton]}
  />
{/if}

{#if isHeadings}
  {#snippet button(command: () => void, title: string)}
    <button class="button-primary transparent highlight default-corners" style="width: 100%; justify-content: flex-start;" onclick={command}>{title}</button>
  {/snippet}
  <ModalWrapper
    transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
    onOutsideClick={() => isHeadings = false}
    ignorableEls={[toggleHeadingOptions]}
    outline={{ width: 1, color: "var(--outline-color1" }}
    borderRadius={8}
  >
    <List
      allDivs100={false}
      padding={[8]}
      borderRadius={0}
    >
      {@render button(() => { focusedNoteControls?.applyProperty("set-paragraph"); isHeadings = false; }, i18n.t["notes.heading-unset"] as string)}
      {@render button(() => { focusedNoteControls?.applyProperty("set-heading-1"); isHeadings = false; }, i18n.t["notes.heading-option"] + " " + "1")}
      {@render button(() => { focusedNoteControls?.applyProperty("set-heading-2"); isHeadings = false; }, i18n.t["notes.heading-option"] + " " + "2")}
    </List>
  </ModalWrapper>
{/if}

{#if zoomedNote}
  <div role="none" id="zoomed-note-container" class="flex column" transition:fade={{ duration: 200, easing: cubicInOut }}
    onkeydown={(e) => { if (e.key === "Escape" && !$isNoteUpdateBatchOngoing) zoomedNoteId = null}}
    style:--toolbar-height={isToolbarDetached || !isToolbarVisible ? "0" : "3.5rem"}
  >
    <button
      aria-label="Toggle toolbar"
      class="toolbar-toggle button-primary dark"
      onclick={() => updateUserPrefs("notePrefs", "toolbarVisibility", !isToolbarVisible)}
      disabled={isToolbarDetached}
    >
      <span class="span-icon img-extra-small" style="mask-image: url('/arrow.svg'); transform: rotate({isToolbarVisible ? "180" : ""}deg);"></span>
    </button>
    <p id="zoomed-note-saving" class:opacity-breathing={$isNoteUpdateBatchOngoing} style="color: {mainBgColor === "light" ? 'black' : 'var(--color-white-primary1)'};">
      {$isNoteUpdateBatchOngoing ? i18n.t["saving.saving-in-progress"] : i18n.t["notes.zoomed-note.has-saved"]}
    </p>
    <div
      id="zoomed-note-wrapper"
      style="background-color: {mainBgColor === "light" ? 'var(--color-primary3)' : 'var(--color-primary2)'};"
      transition:fly={{ y: $viewport.height, duration: 250, easing: cubicInOut }}
    >
      <div
        role="note"
        class="note-container flex column"
        style="background-color: {zoomedNote.bg_color}"
      >
        <NoteComponent
          note={zoomedNote}
          fontSize={editorState.fontSize}
          noteColor={noteColor}
          zoomedNote={zoomedNote}
          isNoteUpdating={$isNoteUpdateBatchOngoing}
          searchRegex={searchRegex}
          index={0}
          noteDragIndex={noteDragIndex}
          isDeleteModalVisible={isDeleteModalVisible}
          onFocusChange={(controls) => {
            focusedNoteControls = controls;
          }}
          setZoomedNote={(noteId) => {
            zoomedNoteId = noteId;
          }}
          setDeleteModalVisibility={(state) => {
            isDeleteModalVisible = state;
          }}
          setDragIndex={(idx) => {
            noteDragIndex = idx;
          }}
        />
      </div>
    </div>
  </div>
{/if}

{#if isToolbarDetached}
  {#key initialLeft}
    <ModalWrapper
      bind:wrapperWidth={detachedToolbarWidth}
      onDrag={(pos) => {
        updateUserPrefs("notePrefs", "editorToolbarState", {
          ...$userPrefs.notePrefs.editorToolbarState,
          position: { x: pos.x, y: pos.y }
        });
      }}
      position={{
        ...isToolbarUnlocked ? { isDraggable: true } : {},
        left: initialLeft,
        top: initialTop
      }}
      outline={{ width: 1, color: "var(--outline-color2)" }}
      lowerZIndex={true}
      isMenuBarOffset={false}
    >
      <EditorToolbar
        nullZoomedNoteId={() => { zoomedNoteId = null; }}
        onToggle={() => { initialLeft = initialTop = 0; }}
        hoverEnter={(e, content) => hover.enter(e, { content })}
        hoverLeave={(e) => hover.leave(e)}
        handleColorMenu={() => {
          handleColorMenu(true);
        }}
        setHeadings={(state) => {
          isHeadings = state;
        }}
        setButtonRef={(btn, ref) => {
          btn === "colors"
            ? editorToolbarColorsButton = ref
            : toggleHeadingOptions = ref;
        }}
        patchEditorState={patchEditorState}
        zoomedNote={zoomedNote}
        editorState={editorState}
        focusedNoteControls={focusedNoteControls}
        currentTabId={currentTabId}
        isToolbarDetached={isToolbarDetached}
        isColorForNotes={isColorForNotes}
        isColorOptions={isColorOptions}
        isHeadings={isHeadings}
        isToolbarUnlocked={isToolbarUnlocked}
      />
    </ModalWrapper>
  {/key}
{/if}

{#if hover.isHovering && hover.target?.content.trim() !== ''}
  <ModalWrapper
    attributes={{ "hover-title-owner": hover.id }}
    position={{ centerElement: true, moveTop: -40 }}
    transition={{ type: "fade", duration: 200, easing: "cubic-in-out" }}
    borderRadius={8}
    outline={{ width: 1, color: 'var(--outline-color2)'}}
  >
    <p id="notes-page-hover-title-content">
      {hover.target?.content}
    </p>
  </ModalWrapper>
{/if}

<div id="notes-main-container" class="flex column"
  style:--toolbar-height={!isToolbarVisible ? "0" : isToolbarDetached ? "3.5rem" : "7rem"}
>
  {#if isToolbarVisible}
    <div
      id="notes-main-toolbar"
      class="flex column"
      transition:slide={{ axis: "y", duration: 200, easing: cubicInOut }}
    >
      <div class="primary-toolbar flex row" use:handleHorizontalScroll={{ scrollMultiplier: 0.4 }}>
        <SearchBar
          sendRegexToParent={(regex) => { searchRegex = regex }}
          disabled={!currentTabId}
          searchModeIndicator={true}
        />
        <div class="divider"></div>
        {#each toolBarMainButtons as button, i (i)}
          <button
            class="button-primary transparent highlight outline default-corners"
            class:toggled={button.toggled}
            disabled={currentTabId === null || i === 2 && !lastFocusedNoteId}
            style="gap: 8px;"
            onclick={() => currentTabId !== null ? button.command() : {}}
            bind:this={toolBarMainButtonRefs[i]}
            onmouseenter={(e) => hover.enter(e, { content: button.hover })}
            onmouseleave={(e) => hover.leave(e)}
          >
            <span class="span-icon img-small" style="mask-image: url('{button.icon}');"></span>
            {button.title}
          </button>
        {/each}
        <div class="divider"></div>
        {#each toolbarSelectElements as el, i (i)}
          <ItemSelect
            data={el.options}
            onItemSelect={(item) => { if (el.get() !== item) el.set(item); }}
            overrideDefaultStartValue={el.get()}
            overrideDataValues={[2, 3].includes(i)
              ? i18n.t["notes.bg-color-options"] as string[]
              : undefined}
            onMouseLeave={(e) => hover.leave(e)}
            onMouseEnter={(e) => hover.enter(e, { content: el.title })}
          />
        {/each}
      </div>
      {#if !isToolbarDetached}
        <EditorToolbar
          nullZoomedNoteId={() => { zoomedNoteId = null; }}
          hoverEnter={(e, content) => hover.enter(e, { content })}
          hoverLeave={(e) => hover.leave(e)}
          handleColorMenu={() => {
            handleColorMenu(true);
          }}
          setHeadings={(state) => {
            isHeadings = state;
          }}
          setButtonRef={(btn, ref) => {
            btn === "colors"
              ? editorToolbarColorsButton = ref
              : toggleHeadingOptions = ref;
          }}
          patchEditorState={patchEditorState}
          zoomedNote={zoomedNote}
          editorState={editorState}
          focusedNoteControls={focusedNoteControls}
          currentTabId={currentTabId}
          isToolbarDetached={isToolbarDetached}
          isColorForNotes={isColorForNotes}
          isColorOptions={isColorOptions}
          isHeadings={isHeadings}
          isToolbarUnlocked={isToolbarUnlocked}
        />
      {/if}
    </div>
  {/if}
  <button
    aria-label="Toggle toolbar"
    class="toolbar-toggle button-primary dark"
    onclick={() => updateUserPrefs("notePrefs", "toolbarVisibility", !isToolbarVisible)}
  >
    <span class="span-icon img-extra-small" style="mask-image: url('/arrow.svg'); transform: rotate({isToolbarVisible ? "180" : ""}deg);"></span>
  </button>

  {#if currentTabId === null}
    <div class="flex column" style="width: 100%; height: 100%; background-color: {mainBgColor === "light" ? 'var(--color-primary3)' : 'var(--color-primary2)'};">
      <p style="color: {mainBgColor === "light" ? 'black' : 'var(--color-white-primary1)'}; font-weight: bold; user-select: none;">
        {i18n.t["notes.no-current-tabid"]}
      </p>
    </div>
  {:else}
    {#if displayNotes.length <= 0}
      <div class="flex column" style="width: 100%; height: 100%; background-color: {mainBgColor === "light" ? 'var(--color-primary3)' : 'var(--color-primary2)'};">
        <p style="font-weight: bold; color: {mainBgColor === "light" ? 'black' : 'var(--color-white-primary1)'};">
          {i18n.t["notes.no-notes-yet"]}
        </p>
        <span class="span-icon" style="mask-image: url('/notes.svg'); width: 6rem; height: 8rem; background-color: {mainBgColor === "light" ? 'black' : 'var(--color-white-primary1)'};"></span>
      </div>
    {:else}
      <div
        bind:clientHeight={mainContainerHeight}
        id="notes-container"
        style="
          grid-template-columns: repeat({noteColumns}, 1fr);
          grid-auto-rows: {noteGridRows}px;
          background-color: {mainBgColor === "light" ? 'var(--color-primary3)' : 'var(--color-primary2)'};
        "
      >
        {#each displayNotes as note, i (note.id)}
          <div role="note" class="note-container flex column"
            animate:flip={{ duration: 200, easing: cubicInOut }}
            style:--bg-color={note.bg_color}
            onpointerup={() => { const res = handlePointerUp({ array: notes, arrayType: "notes", idx: i, dragIndex: noteDragIndex, currentTabId }); if (res) noteDragIndex = res.dragIndex; }}
            data-index={i}
            class:hovered-over={noteDragIndex === i}
          >
            <NoteComponent
              note={note}
              fontSize={editorState.fontSize}
              noteColor={noteColor}
              zoomedNote={zoomedNote}
              isNoteUpdating={$isNoteUpdateBatchOngoing}
              searchRegex={searchRegex}
              noteDragIndex={noteDragIndex}
              index={i}
              isDeleteModalVisible={isDeleteModalVisible}
              onFocusChange={(controls) => {
                focusedNoteControls = controls;
                lastFocusedNoteId = controls.id;
              }}
              setZoomedNote={(noteId) => {
                zoomedNoteId = noteId;
              }}
              setDeleteModalVisibility={(state) => {
                isDeleteModalVisible = state;
              }}
              setDragIndex={(idx) => {
                noteDragIndex = idx;
              }}
            />
          </div>
        {/each}
      </div>
    {/if}
  {/if}

  <div id="notes-tabbar" class="flex row">
    <button id="notes-tab-add-button" class="button-primary transparent highlight" onclick={async () => await createTab()}>
      <span class="span-icon img-small" style="mask-image: url('/plus.svg');"></span>
      {i18n.t["notes.add-tab.button"]}
    </button>
    <div id="notes-tabs-list" class="flex row" use:handleHorizontalScroll use:handleAutoScroll>
      {#each displayTabs as tab, i (tab.id)}
        <div
          class="notes-tab-outer-container flex row"
          class:currentTab={tab.id === currentTabId && !$isDragging}
          class:in-editmode={tab.id === editingTabId}
          class:hovered-over={tabDragIndex === i}
          class:disabled={isDeleteModalVisible}
          style="background-color: {tab.color};"
          role="tab"
          tabindex="0"
          onpointerup={() => { const res = handlePointerUp({ array: tabs, arrayType: "tabs", idx: i, dragIndex: tabDragIndex }); if (res) tabDragIndex = res.dragIndex; }}
          data-index={i}
          animate:flip={{ duration: 200, easing: cubicInOut }}
        >
          <button aria-label="Drag handle" class="drag-handle flex row"
            disabled={isDeleteModalVisible}
            onpointermove={(e) => { const res = handlePointerMove(e, tabDragIndex, "tabs"); if (res) tabDragIndex = res.dragIndex; }}
            onpointerdown={(e) => { if (!isDeleteModalVisible) { const res = handlePointerDown(e, i); if (res) tabDragIndex = res.dragIndex; }}}
          >
            <span class="span-icon img-small" style="mask-image: url('/grip-dots.svg'); mask-position: center;"></span>
          </button>
          {#if editingTabId === tab.id}
            <input
              bind:value={editingTabTitle}
              bind:this={editingTabInput}
              class="transparent-input"
              type="text"
              onblur={() => saveTabEdit()}
              onkeydown={(e) => { if (e.key === "Enter") saveTabEdit(); if (e.key === "Escape") exitTabEdit(); }}
            />
            {#each [editingTabInput], i (i)}
              {onMount(() => editingTabInput?.focus())}
            {/each}
          {:else}
            <button
              class="button-primary transparent"
              style="color: {tab.color === "black" ? 'black' : 'var(--color-white-primary1)'}"
              onclick={() => currentTabId = tab.id}
              oncontextmenu={(e) => { e.preventDefault(); handleContextMenu(tab.id); }}
              ondblclick={() => handleTabEditStart()}
              disabled={isDeleteModalVisible}
              onmouseenter={(e) => hover.enter(e, { content: tab.title })}
              onmouseleave={(e) => hover.leave(e)}
            >
              <span style="user-select: none; color: {blackTextColors.some((color) => color.value === tab.color) ? "black" : "var(--color-white-primary1)"};">
                {tab.title}
              </span>
            </button>
          {/if}
        </div>
      {/each}
    </div>
  </div>
</div>

<style>
  #notes-page-hover-title-content {
    margin: 0;
    padding: 0.25rem 0.5rem;
    background-color: var(--color-secondary2);
  }

  .toolbar-toggle {
    position: fixed;
    z-index: 1;
    padding: 2px 0.5rem;
  }

  #notes-main-container {
    position: relative;
    justify-content: space-between;
    height: 100%;
    width: 100%;

    .toolbar-toggle {
      top: var(--toolbar-height);
      transition: top 0.1s ease-in-out;
    }
  }

  #notes-main-toolbar {
    justify-content: flex-start;
    flex-shrink: 0;
    width: 100%;
    height: var(--toolbar-height);

    .primary-toolbar {
      overflow-x: auto;
      overflow-y: hidden;

      .divider {
        padding-right: 2px;
      }
    }
  }

  #notes-container {
    display: grid;
    gap: 20px;
    padding: 20px 12px;
    width: 100%;
    height: 100%;
    overflow-y: auto;
    scrollbar-gutter: stable both-edges;
  }

  .note-container {
    position: relative;
    justify-content: flex-start;
    height: 100%;
    width: 100%;
    min-width: 240px;
    gap: 6px;
    padding: 0.5rem 0.5rem 1rem;
    border-radius: 4px;
    background-color: var(--bg-color);
    overflow: hidden;
  }

  #notes-tabbar {
    justify-content: flex-start;
    flex-shrink: 0;
    width: 100%;
    height: 2rem;
    padding: 0 0.25rem 0 0;
    border-top: 1px solid var(--outline-color2);
    overflow: hidden;

    button:not(.drag-handle) {
      justify-content: flex-start;
      gap: 0.25rem;
      padding: 6px 0.5rem;
      transform: none;
      box-shadow: none;
    }

    #notes-tab-add-button {
      gap: 0.5rem;
      height: 100%;
      border-radius: 0;
      margin-right: 0.25rem;
      white-space: nowrap;
    }
  }

  #notes-tabs-list {
    height: 100%;
    justify-content: flex-start;
    align-items: flex-start;
    padding: 1px 1px 1px 0;
    gap: 1px;
    overflow-x: auto;
    overflow-y: hidden;

    button.button-primary.transparent {
      position: relative;
      width: 6rem;
      height: 100%;
      padding: 0;
      outline: none;
      overflow: hidden;

      > * {
        width: 100%;
        outline: none;
        padding-left: 0.25rem;
      }

      span {
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    .transparent-input {
      align-self: flex-start;
      max-width: 6rem;
      z-index: 1;
      outline: none;
      font: inherit;
      font-size: 14px;
    }
  }

  .notes-tab-outer-container {
    position: relative;
    flex-shrink: 0;
    height: 100%;
    padding-right: 24px;

    &.currentTab {
      outline: 1px solid var(--color-highlight1);
    }

    &:first-of-type {
      margin-left: 1px;
    }

    &:not(.disabled):hover::before {
      position: absolute;
      content: "";
      inset: 0;
      z-index: 0;
      background-color: var(--hover-color-transparent) !important;
    }
  }

  #zoomed-note-container {
    position: fixed;
    inset: 0;
    z-index: 100;

    &::before {
      content: "";
      position: absolute;
      z-index: -1;
      inset: -48px 0 0;
      background-color: var(--color-primary1);
    }

    .toolbar-toggle {
      top: var(--toolbar-height);
    }
  }

  #zoomed-note-wrapper {
    width: 100%;
    height: 100%;
    padding: 120px 25%;
  }

  #zoomed-note-saving {
    position: fixed;
    top: 4rem;
    margin-top: 1.5rem;
    font-weight: bold;
    user-select: none;
  }
</style>
