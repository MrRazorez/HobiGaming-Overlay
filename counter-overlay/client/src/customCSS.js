export const loadCustomCss = (version = "") => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `/custom.css${version ? `?v=${version}` : ""}`;
    link.dataset.custom = "1";
    link.onload = () => {
        for (const el of document.querySelectorAll("link[data-custom]")) {
            if (el === link) { break; }
            el.remove();
        }
    };
    document.head.appendChild(link);
};