import { createRoot } from "react-dom/client";
import "./styles.css";

const isRemote = window.location.pathname.startsWith("/remote");
const load = isRemote
  ? () => import("./Remote.jsx")
  : () => {
    import("./customCSS.js").then((m) => m.loadCustomCss());
    return import("./Overlay.jsx");
  };

load().then(({ default: Page }) => {
  createRoot(document.getElementById("root")).render(<Page />);
});