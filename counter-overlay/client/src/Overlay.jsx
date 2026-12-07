import { useEffect } from "react";
import { useCount } from "./useCount";
import { loadCustomCss } from "./customCSS";

export default function Overlay() {
  const { count, title, cssVersion } = useCount();

  useEffect(() => {
    if (cssVersion) { loadCustomCss(cssVersion); }
  }, [cssVersion]);

  return (
    <div className="overlay">
      <div className="overlay-title">{title}</div>
      <div className="overlay-number">{count}</div>
    </div>
  );
}