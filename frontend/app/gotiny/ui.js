import { shortenUrl, ShortenError } from "./shortening.js";
const query = (selector) => {
    const el = document.querySelector(selector);
    if (!el)
        throw new Error(`GoTiny UI is missing ${selector}`);
    return el;
};
export const mountGoTinyUI = ({ store, onDisableMic }) => {
    const root = query("#app");
    const modeToggle = query(".gotiny-mode-toggle");
    const modeLabel = query(".gotiny-mode-label");
    const breathHint = query(".gotiny-breath-hint");
    const breathHintText = query(".gotiny-breath-hint-text");
    const micBadge = query(".gotiny-mic-indicator");
    const headHotspot = query(".gotiny-head-hotspot");
    const panel = query(".gotiny-panel");
    const panelClose = query(".gotiny-panel-close");
    const form = query(".gotiny-form");
    const urlInput = query(".gotiny-input");
    const hitButton = query(".gotiny-hit");
    const errorBox = query(".gotiny-error");
    const resultBox = query(".gotiny-result");
    const shortLink = query(".gotiny-short-link");
    const copyButton = query(".gotiny-copy");
    const copyLabel = query(".gotiny-copy-text");
    const originalDisplay = query(".gotiny-original-url");
    let mode = "interactive";
    let panelOpenInInteractive = false;
    let isSubmitting = false;
    let lastResult = null;
    let copyResetTimer = 0;
    let lastHeadKey = "";
    const setError = (message) => {
        errorBox.textContent = message;
        errorBox.hidden = !message;
    };
    const renderResult = () => {
        if (!lastResult) {
            resultBox.hidden = true;
            return;
        }
        shortLink.href = lastResult.shortUrl;
        shortLink.textContent = lastResult.shortUrl;
        originalDisplay.textContent = lastResult.originalUrl;
        originalDisplay.title = lastResult.originalUrl;
        resultBox.hidden = false;
    };
    const render = (state) => {
        const isSimple = mode === "simple";
        root.dataset.gotinyMode = mode;
        modeToggle.setAttribute("aria-pressed", String(!isSimple));
        modeToggle.dataset.mode = mode;
        modeLabel.textContent = isSimple ? "Interactive" : "Simple Mode";
        const micFallback = state.mic === "denied" || state.mic === "unavailable";
        const showHint = !isSimple &&
            state.ready &&
            state.attached > 0 &&
            !state.pressing &&
            (!state.hasBlown || micFallback);
        breathHint.hidden = !showHint;
        if (showHint) {
            breathHintText.textContent = micFallback
                ? "Press and hold to blow."
                : "Take a breath and blow.";
            micBadge.dataset.mic = state.mic;
            micBadge.title =
                state.mic === "on"
                    ? "Microphone active"
                    : state.mic === "calibrating"
                        ? "Calibrating microphone"
                        : micFallback
                            ? "Manual blow mode"
                            : "Microphone activates when you hold";
        }
        const isBald = state.ready && state.attached === 0 && !state.pressing;
        const showHotspot = !isSimple && isBald && !panelOpenInInteractive;
        headHotspot.hidden = !showHotspot;
        const showPanel = isSimple || (isBald && panelOpenInInteractive);
        panel.hidden = !showPanel;
        panelClose.hidden = isSimple;
        root.dataset.gotinyPanel = showPanel ? "open" : "closed";
        renderResult();
    };
    const clearMorph = () => {
        delete panel.dataset.morphing;
        panel.style.removeProperty("--gotiny-morph-from-x");
        panel.style.removeProperty("--gotiny-morph-from-y");
        panel.style.removeProperty("--gotiny-morph-to-w");
        panel.style.removeProperty("--gotiny-morph-to-h");
    };
    panel.addEventListener("animationend", (event) => {
        if (event.animationName === "gotiny-panel-morph") {
            clearMorph();
        }
    });
    modeToggle.addEventListener("click", () => {
        if (mode === "interactive") {
            mode = "simple";
            clearMorph();
            onDisableMic();
            render(store.get());
            window.setTimeout(() => urlInput.focus({ preventScroll: true }), 60);
        }
        else {
            mode = "interactive";
            render(store.get());
        }
    });
    headHotspot.addEventListener("click", () => {
        if (mode !== "interactive")
            return;
        const headRect = headHotspot.getBoundingClientRect();
        const headCenterX = headRect.left + headRect.width / 2;
        const headCenterY = headRect.top + headRect.height / 2;
        clearMorph();
        panelOpenInInteractive = true;
        render(store.get());
        const panelRect = panel.getBoundingClientRect();
        panel.style.setProperty("--gotiny-morph-from-x", `${headCenterX.toFixed(1)}px`);
        panel.style.setProperty("--gotiny-morph-from-y", `${headCenterY.toFixed(1)}px`);
        panel.style.setProperty("--gotiny-morph-to-w", `${panelRect.width.toFixed(1)}px`);
        panel.style.setProperty("--gotiny-morph-to-h", `${panelRect.height.toFixed(1)}px`);
        panel.dataset.morphing = "true";
        window.setTimeout(() => urlInput.focus({ preventScroll: true }), 120);
    });
    panelClose.addEventListener("click", () => {
        if (mode !== "interactive")
            return;
        panelOpenInInteractive = false;
        clearMorph();
        render(store.get());
    });
    store.onRegrow(() => {
        panelOpenInInteractive = false;
        clearMorph();
    });
    store.subscribe(render);
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (isSubmitting)
            return;
        setError("");
        isSubmitting = true;
        hitButton.disabled = true;
        hitButton.dataset.loading = "true";
        hitButton.textContent = "…";
        try {
            const result = await shortenUrl(urlInput.value);
            lastResult = result;
            renderResult();
        }
        catch (err) {
            const message = err instanceof ShortenError
                ? err.message
                : "Something went wrong while shortening that URL.";
            setError(message);
        }
        finally {
            isSubmitting = false;
            hitButton.disabled = false;
            hitButton.dataset.loading = "false";
            hitButton.textContent = "Hit";
        }
    });
    urlInput.addEventListener("input", () => {
        if (!errorBox.hidden)
            setError("");
    });
    copyButton.addEventListener("click", async () => {
        if (!lastResult)
            return;
        const text = lastResult.shortUrl;
        try {
            await navigator.clipboard.writeText(text);
        }
        catch {
            const temp = document.createElement("textarea");
            temp.value = text;
            temp.setAttribute("readonly", "");
            temp.style.position = "fixed";
            temp.style.opacity = "0";
            document.body.appendChild(temp);
            temp.select();
            document.execCommand("copy");
            document.body.removeChild(temp);
        }
        copyButton.dataset.copied = "true";
        copyLabel.textContent = "Copied";
        window.clearTimeout(copyResetTimer);
        copyResetTimer = window.setTimeout(() => {
            copyButton.dataset.copied = "false";
            copyLabel.textContent = "Copy";
        }, 2200);
    });
    const placeHead = ({ x, y, radius }) => {
        const clampedR = Math.max(radius, 28);
        const key = `${Math.round(x)} ${Math.round(y)} ${Math.round(clampedR)}`;
        if (key === lastHeadKey)
            return;
        lastHeadKey = key;
        headHotspot.style.setProperty("--gotiny-head-x", `${x.toFixed(1)}px`);
        headHotspot.style.setProperty("--gotiny-head-y", `${y.toFixed(1)}px`);
        headHotspot.style.setProperty("--gotiny-head-r", `${clampedR.toFixed(1)}px`);
    };
    return {
        getMode: () => mode,
        placeHead
    };
};
