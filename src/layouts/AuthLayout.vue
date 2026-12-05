<script setup lang="ts">
const appName = import.meta.env.VITE_APP_NAME || 'App'
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-muted p-4">
    <section
      class="w-full max-w-[480px] animate-page-in rounded-2xl bg-card px-6 py-10 text-card-foreground shadow-lg sm:px-10"
    >
      <p class="mb-8 text-center text-sm font-semibold tracking-wide text-muted-foreground">
        {{ appName }}
      </p>

      <slot />
    </section>
  </main>
</template>
