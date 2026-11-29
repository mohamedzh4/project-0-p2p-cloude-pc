import "@fontsource-variable/literata/wght.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import { CursorLight } from "./components/CursorLight";
import "./styles.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("root element is missing");
}

createRoot(root).render(
  <StrictMode>
    <App />
    <CursorLight />
  </StrictMode>,
);
