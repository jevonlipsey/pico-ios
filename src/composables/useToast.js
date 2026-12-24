import { readonly, ref } from "vue";

const message = ref("");
let timer = null;

const showToast = (text, { duration = 2200 } = {}) => {
  clearTimeout(timer);
  message.value = text;
  timer = setTimeout(() => (message.value = ""), duration);
};

export const useToast = () => ({ message: readonly(message), showToast });
