import { readonly, ref } from "vue";

const message = ref("");
// counts the messages, so that the same one twice is still noticed
const stamp = ref(0);
let timer = null;

const showToast = (text, { duration = 2200 } = {}) => {
  clearTimeout(timer);
  stamp.value++;
  message.value = text;
  timer = setTimeout(() => (message.value = ""), duration);
};

export const useToast = () => ({ message: readonly(message), stamp: readonly(stamp), showToast });
