import { useEffect, useState } from "react";

const post = (action, body) => {
    fetch(`/api/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    }).catch(() => {});
};

export const useCount = () => {
    const [state, setState] = useState({ count: 0, title: "" });
    const [connected, setConnected] = useState(false);

    useEffect(() => {
        const es = new EventSource("/events");
        es.onopen = () => setConnected(true);
        es.onerror = () => setConnected(false);

        es.onmessage = (e) => {
            const s = JSON.parse(e.data);
            setState(s);
            document.title = s.title;
        }

        return () => es.close();
    }, []);

    return {
        ...state,
        connected,
        increment: () => post("increment"),
        decrement: () => post("decrement"),
        reset: () => post("reset"),
        setValue: (n) => post("set", { value: n }),
    };
};