import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { Toaster } from "@/components/ui/sonner";
import { createQueryClient } from "@/lib/query-client";
import { onCacheRestored, persistOptions } from "@/lib/query-persist";
import "./index.css";

const queryClient = createQueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={() => onCacheRestored(queryClient)}
    >
      <BrowserRouter
        // Switching pages keeps the current one on screen until the next is ready, instead of flashing a skeleton.
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <App />
        <Toaster
          richColors
          closeButton
          position="top-right"
          // Just under the 4rem navbar, so a toast never covers its buttons.
          offset={{ top: "calc(4.75rem + env(safe-area-inset-top))", right: "1rem" }}
          mobileOffset={{ top: "calc(4.75rem + env(safe-area-inset-top))", left: "1rem", right: "1rem" }}
        />
      </BrowserRouter>
    </PersistQueryClientProvider>
  </StrictMode>,
);

// Offline page support (production only, so it never interferes with the dev server).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      /* offline support is optional */
    });
  });
}
