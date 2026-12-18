// Amble Design's own canvas components (Apache-2.0): sections of labelled artboards that can be
// panned and zoomed. Run as a preview script, so React is a global and nothing is imported.

function DesignCanvas({ children, minScale = 0.1, maxScale = 8, style = {} }) {
  const [view, setView] = React.useState({ x: 0, y: 0, scale: 1 });
  const drag = React.useRef(null);
  const root = React.useRef(null);

  React.useEffect(() => {
    const element = root.current;
    function wheel(event) {
      event.preventDefault();
      setView((current) => {
        if (!event.ctrlKey && !event.metaKey) {
          return { ...current, x: current.x - event.deltaX, y: current.y - event.deltaY };
        }
        const scale = Math.min(maxScale, Math.max(minScale, current.scale * Math.exp(-event.deltaY / 300)));
        const ratio = scale / current.scale;
        const box = element.getBoundingClientRect();
        const px = event.clientX - box.left;
        const py = event.clientY - box.top;
        return { x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio, scale };
      });
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [minScale, maxScale]);

  return (
    <div
      ref={root}
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return;
        drag.current = { x: event.clientX - view.x, y: event.clientY - view.y };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const from = drag.current;
        if (from) setView((current) => ({ ...current, x: event.clientX - from.x, y: event.clientY - from.y }));
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      style={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        cursor: "grab",
        touchAction: "none",
        background: "radial-gradient(#0000001a 1px, transparent 1px) 0 0 / 20px 20px #f4f4f5",
        ...style,
      }}
    >
      <div
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          transformOrigin: "0 0",
          width: "max-content",
          padding: 48,
          cursor: "auto",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function DCSection({ title, subtitle, children, gap = 48 }) {
  return (
    <section style={{ marginBottom: 72, fontFamily: "system-ui, sans-serif" }}>
      {title ? <h2 style={{ margin: "0 0 4px", fontSize: 22, color: "#18181b" }}>{title}</h2> : null}
      {subtitle ? <p style={{ margin: "0 0 4px", fontSize: 13, color: "#71717a" }}>{subtitle}</p> : null}
      <div style={{ display: "flex", alignItems: "flex-start", gap, marginTop: 20 }}>{children}</div>
    </section>
  );
}

function DCArtboard({ label, children, width, height, style = {} }) {
  return (
    <figure style={{ margin: 0, flexShrink: 0 }}>
      {label ? (
        <figcaption style={{ marginBottom: 8, font: "12px system-ui, sans-serif", color: "#71717a" }}>
          {label}
        </figcaption>
      ) : null}
      <div style={{ width, height, overflow: "hidden", background: "#fff", boxShadow: "0 1px 4px #0000001f", ...style }}>
        {children}
      </div>
    </figure>
  );
}

function DCPostIt({ children, top, left, right, bottom, rotate = -2, width = 180 }) {
  return (
    <aside
      style={{
        position: "absolute",
        top,
        left,
        right,
        bottom,
        width,
        transform: `rotate(${rotate}deg)`,
        background: "#fde68a",
        color: "#422006",
        padding: 12,
        font: "13px/1.4 system-ui, sans-serif",
        boxShadow: "0 4px 12px #00000026",
      }}
    >
      {children}
    </aside>
  );
}

Object.assign(window, { DesignCanvas, DCSection, DCArtboard, DCPostIt });
