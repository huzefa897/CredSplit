<script setup lang="ts">
import BottomNav from '@/shared/components/layout/BottomNav.vue'
</script>

<template>
  <div class="min-h-dvh">
    <!-- One centred column on every screen size; the room under it is the floating bar's. -->
    <main
      class="mx-auto w-full max-w-2xl animate-page-in px-4 pt-6 pb-[calc(8.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8"
    >
      <slot />
    </main>

    <div
      data-testid="bottom-nav"
      class="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
    >
      <div class="pointer-events-auto w-full max-w-md rounded-xl border glass p-1 shadow-lg">
        <slot name="bar"><BottomNav /></slot>
      </div>
    </div>
  </div>
</template>
