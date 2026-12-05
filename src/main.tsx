import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { DeskProvider } from "./store";
import { SalesProvider } from "./sales/store";
import { PlannerProvider } from "./planner/store";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DeskProvider>
      <SalesProvider>
        <PlannerProvider>
          <App />
        </PlannerProvider>
      </SalesProvider>
    </DeskProvider>
  </StrictMode>,
);
