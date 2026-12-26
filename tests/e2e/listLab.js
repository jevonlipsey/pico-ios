// the list panel on its own, with downloads that the test answers
import { createApp, h, ref } from "vue";
import "/src/style.css";
import ListImport from "/src/components/library/ListImport.vue";
import { inputManager } from "/src/input/InputManager.js";

const lab = { calls: [], closed: 0 };

lab.open = (links, known = []) => {
  const isOpen = ref(true);
  createApp({
    render: () =>
      isOpen.value &&
      h(ListImport, {
        links,
        isKnown: (url) => known.includes(url),
        addLink: (url) => new Promise((resolve, reject) => lab.calls.push({ url, resolve, reject })),
        onClose: () => {
          lab.closed++;
          isOpen.value = false;
        },
      }),
  }).mount("#app");
};

/** Answers the download that is waiting: an error message makes it fail. */
lab.answer = (error) => {
  const call = lab.calls.at(-1);
  if (error) call.reject(new Error(error));
  else call.resolve();
};

inputManager.start();
document.documentElement.dataset.input = inputManager.device;
inputManager.onDevice((device) => (document.documentElement.dataset.input = device));
window.lab = lab;
