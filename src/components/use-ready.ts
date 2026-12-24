import { useSyncExternalStore } from "react";
const subscribe = () => () => {};
// False until the page's scripts are running. Sign-in buttons stay disabled
// until then: an earlier click makes the browser submit the form itself, which
// sends nothing to the server and puts the password in the address bar.
export function useReady() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
