<template>
  <!-- every page is a new one, so it starts at the top -->
  <main :key="page" class="fixed inset-0 bg-screen overflow-y-auto overscroll-contain no-scrollbar touch-pan-y">
    <div
      class="mx-auto px-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+3rem)]"
      :class="page === 'input' ? 'max-w-xl' : 'max-w-2xl'"
    >
      <SettingsPage :page="page" @open="router.push(`/settings/${$event}`)" @back="goBack" />
    </div>
  </main>
</template>

<script setup>
import { useRouter } from "vue-router";
import SettingsPage from "../components/ui/SettingsPage.vue";
import { useGoBack } from "../composables/useGoBack";

// from the address, /settings has none
defineProps({ page: { type: String, default: "main" } });
const router = useRouter();
const goBack = useGoBack();
</script>
