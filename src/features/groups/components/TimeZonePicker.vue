<script setup lang="ts">
import { PhCaretDown, PhCheck } from '@phosphor-icons/vue'
import { computed, nextTick, ref, watch } from 'vue'

// A time zone chosen by typing: the long list is filtered as you type and shown a page at a time,
// with a small arrow to open more.
const props = defineProps<{ id: string; zones: string[] }>()
const model = defineModel<string>({ required: true })

const PAGE = 20
const root = ref<HTMLElement | null>(null)
const open = ref(false)
const query = ref('')
const limit = ref(PAGE)
const active = ref(0)

// "america new york" finds America/New_York.
const words = (s: string) => s.toLowerCase().replace(/[/_]/g, ' ')
const filtered = computed(() => {
  const q = words(query.value).trim()
  return q ? props.zones.filter((z) => words(z).includes(q)) : props.zones
})
const visible = computed(() => filtered.value.slice(0, limit.value))
const hidden = computed(() => filtered.value.length - visible.value.length)

watch(query, () => {
  limit.value = PAGE
  active.value = 0
})

// Arrow keys move the highlight; keep it inside the scrolled list.
const optionId = (index: number) => `${props.id}-option-${index}`
watch(active, async () => {
  await nextTick()
  document.getElementById(optionId(active.value))?.scrollIntoView?.({ block: 'nearest' })
})

function show() {
  open.value = true
  query.value = ''
  limit.value = PAGE
  active.value = Math.max(0, visible.value.indexOf(model.value))
}

function choose(zone: string) {
  model.value = zone
  open.value = false
}

function onFocusOut(event: FocusEvent) {
  if (!root.value?.contains(event.relatedTarget as Node | null)) open.value = false
}

// Typing after the list was closed (Enter, Escape) opens it again, searching for what was typed.
function onInput(event: Event) {
  if (!open.value) {
    open.value = true
    limit.value = PAGE
    query.value = (event as InputEvent).data ?? ''
    return
  }
  query.value = (event.target as HTMLInputElement).value
}

function onKey(event: KeyboardEvent) {
  if (!open.value) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      show()
    }
    return
  }
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = Math.min(active.value + 1, visible.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = Math.max(active.value - 1, 0)
  } else if (event.key === 'Enter') {
    // While the list is open Enter picks a zone; it must not submit the form behind it.
    event.preventDefault()
    const zone = visible.value[active.value]
    if (zone) choose(zone)
  } else if (event.key === 'Escape') {
    open.value = false
  }
}
</script>

<template>
  <div ref="root" class="relative" @focusout="onFocusOut">
    <input
      :id="id"
      class="field w-full"
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="open && visible.length ? optionId(active) : undefined"
      :value="open ? query : model"
      :placeholder="open ? 'Search time zones' : undefined"
      @focus="show"
      @click="!open && show()"
      @input="onInput"
      @keydown="onKey"
    />
    <PhCaretDown
      class="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      aria-hidden="true"
    />

    <div
      v-if="open"
      :id="`${id}-list`"
      class="glass absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-card p-1 shadow-lg"
      role="listbox"
      aria-label="Time zones"
      @mousedown.prevent
    >
      <p v-if="!filtered.length" class="px-3 py-2 text-sm text-muted-foreground">
        No time zone matches “{{ query.trim() }}”.
      </p>
      <div
        v-for="(zone, i) in visible"
        :key="zone"
        :id="optionId(i)"
        role="option"
        :aria-selected="zone === model"
        class="flex min-h-10 cursor-pointer items-center justify-between rounded-md px-3 text-sm"
        :class="i === active ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'"
        @mousedown.prevent
        @click="choose(zone)"
      >
        {{ zone }}
        <PhCheck
          v-if="zone === model"
          class="size-4 text-primary"
          weight="bold"
          aria-hidden="true"
        />
      </div>
      <button
        v-if="hidden > 0"
        type="button"
        @mousedown.prevent
        class="mt-1 flex min-h-11 w-full flex-col items-center gap-0.5 rounded-md text-[11px] font-medium text-primary hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        @click="limit += PAGE"
      >
        <PhCaretDown class="size-4" weight="bold" aria-hidden="true" />
        Show more · {{ hidden }} left
      </button>
    </div>
  </div>
</template>
