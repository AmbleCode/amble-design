// Amble Design's own phone mock-up components (Apache-2.0). Run as a preview script, so React is a
// global and nothing is imported.

const iosFont = "-apple-system, system-ui, sans-serif";
const iosInk = (dark) => (dark ? "#f5f5f7" : "#111113");
const iosFaint = (dark) => (dark ? "#f5f5f766" : "#11111366");
const iosPanel = (dark) => (dark ? "#1c1c1e" : "#ffffff");

function IOSStatusBar({ dark = false, time = "9:41" }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 54, padding: "0 32px", color: iosInk(dark), font: `600 16px ${iosFont}` }}>
      <span>{time}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 6 }} aria-hidden="true">
        <span style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 11 }}>
          {[4, 6, 8, 11].map((height) => (
            <span key={height} style={{ width: 3, height, borderRadius: 1, background: "currentColor" }} />
          ))}
        </span>
        <span style={{ width: 24, height: 12, borderRadius: 4, border: "1px solid currentColor", padding: 1 }}>
          <span style={{ display: "block", width: "80%", height: "100%", borderRadius: 2, background: "currentColor" }} />
        </span>
      </span>
    </div>
  );
}

function IOSGlassPill({ children, dark = false, style = {} }) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44, padding: "0 16px", borderRadius: 22, background: dark ? "#ffffff1f" : "#ffffffb3", border: `1px solid ${dark ? "#ffffff26" : "#0000000f"}`, backdropFilter: "blur(20px)", boxShadow: "0 2px 12px #0000001a", color: iosInk(dark), font: `600 16px ${iosFont}`, ...style }}>
      {children}
    </div>
  );
}

function IOSNavBar({ title = "Title", dark = false, trailingIcon = true }) {
  return (
    <header style={{ padding: "8px 16px 12px", color: iosInk(dark), fontFamily: iosFont }}>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <IOSGlassPill dark={dark}>‹</IOSGlassPill>
        {trailingIcon ? <IOSGlassPill dark={dark}>•••</IOSGlassPill> : null}
      </div>
      <h1 style={{ margin: "12px 0 0", fontSize: 34, letterSpacing: -0.5 }}>{title}</h1>
    </header>
  );
}

function IOSListRow({ title, detail, icon, chevron = true, isLast = false, dark = false }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 52, padding: "0 16px", borderBottom: isLast ? "none" : `1px solid ${dark ? "#ffffff1a" : "#0000000f"}`, color: iosInk(dark), font: `16px ${iosFont}` }}>
      {icon ? <span>{icon}</span> : null}
      <span style={{ flex: 1 }}>{title}</span>
      {detail ? <span style={{ color: iosFaint(dark) }}>{detail}</span> : null}
      {chevron ? <span style={{ color: iosFaint(dark) }} aria-hidden="true">›</span> : null}
    </div>
  );
}

function IOSList({ header, children, dark = false }) {
  return (
    <div style={{ margin: "0 16px 24px", fontFamily: iosFont }}>
      {header ? (
        <div style={{ padding: "0 16px 6px", fontSize: 13, textTransform: "uppercase", color: iosFaint(dark) }}>{header}</div>
      ) : null}
      <div style={{ borderRadius: 24, overflow: "hidden", background: iosPanel(dark) }}>{children}</div>
    </div>
  );
}

function IOSKeyboard({ dark = false }) {
  return (
    <div aria-hidden="true" style={{ padding: "8px 4px 4px", background: dark ? "#2c2c2e" : "#d1d4da", fontFamily: iosFont }}>
      {["qwertyuiop", "asdfghjkl", "zxcvbnm"].map((row) => (
        <div key={row} style={{ display: "flex", justifyContent: "center", gap: 6, marginBottom: 10 }}>
          {row.split("").map((key) => (
            <span key={key} style={{ width: 32, height: 42, borderRadius: 6, display: "grid", placeItems: "center", background: dark ? "#636366" : "#ffffff", color: iosInk(dark), fontSize: 22 }}>{key}</span>
          ))}
        </div>
      ))}
      <div style={{ height: 40, margin: "0 48px", borderRadius: 6, background: dark ? "#636366" : "#ffffff" }} />
    </div>
  );
}

function IOSDevice({ children, width = 402, height = 874, dark = false, title, keyboard = false }) {
  return (
    <div style={{ position: "relative", width, height, borderRadius: 56, overflow: "hidden", display: "flex", flexDirection: "column", background: dark ? "#000000" : "#f2f2f7", border: "10px solid #111113", boxSizing: "content-box", boxShadow: "0 24px 60px #00000040", color: iosInk(dark), fontFamily: iosFont }}>
      <div style={{ position: "absolute", top: 11, left: "50%", width: 124, height: 36, marginLeft: -62, borderRadius: 18, background: "#000000", zIndex: 2 }} />
      <IOSStatusBar dark={dark} />
      {title !== undefined ? <IOSNavBar title={title} dark={dark} /> : null}
      <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>{children}</div>
      {keyboard ? <IOSKeyboard dark={dark} /> : null}
      <div style={{ display: "flex", justifyContent: "center", padding: "8px 0" }}>
        <span style={{ width: 139, height: 5, borderRadius: 3, background: iosInk(dark) }} />
      </div>
    </div>
  );
}

Object.assign(window, {
  IOSDevice,
  IOSStatusBar,
  IOSNavBar,
  IOSGlassPill,
  IOSList,
  IOSListRow,
  IOSKeyboard,
});
