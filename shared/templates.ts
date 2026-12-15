import type { DesignKind } from "./design";

export interface DesignTemplate {
  id: string;
  label: string;
  summary: string;
  kind: DesignKind;
  html: string;
}

const blank = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Untitled design</title>
    <style>
      :root {
        color-scheme: light;
        --ink: #18181b;
        --muted: #52525b;
        --line: #e4e4e7;
        --surface: #ffffff;
        --accent: #b4462a;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 64px 24px;
        background: #f4f4f5;
        color: var(--ink);
        font: 16px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      main {
        max-width: 720px;
        margin: 0 auto;
        padding: 48px;
        background: var(--surface);
        border: 1px solid var(--line);
        border-radius: 16px;
      }
      h1 { margin: 0 0 12px; font-size: 36px; line-height: 1.15; letter-spacing: -0.02em; }
      p { margin: 0; color: var(--muted); }
      .rule { width: 48px; height: 3px; margin-bottom: 24px; background: var(--accent); }
    </style>
  </head>
  <body>
    <main>
      <div class="rule"></div>
      <h1>Untitled design</h1>
      <p>Replace this copy with the real brief, then ask the agent to expand it.</p>
    </main>
  </body>
</html>`;

const landing = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Northwind Field Notes</title>
    <style>
      :root {
        color-scheme: light;
        --paper: #f6f3ec;
        --ink: #17150f;
        --muted: #5c574b;
        --line: #d9d2c4;
        --accent: #a8422a;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: var(--paper);
        color: var(--ink);
        font: 17px/1.65 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      .wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
      header { border-bottom: 1px solid var(--line); }
      header .wrap {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 24px;
        padding-top: 24px;
        padding-bottom: 24px;
      }
      .wordmark { font: 600 20px/1 Georgia, "Times New Roman", serif; letter-spacing: -0.01em; }
      nav { display: flex; gap: 24px; font-size: 14px; }
      nav a { color: var(--muted); text-decoration: none; }
      nav a:hover, nav a:focus-visible { color: var(--ink); text-decoration: underline; }
      .hero {
        display: grid;
        grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
        gap: 64px;
        padding-block: 96px 80px;
      }
      .eyebrow {
        margin: 0 0 24px;
        font-size: 12px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--accent);
      }
      h1 {
        margin: 0;
        font: 400 clamp(44px, 6vw, 76px)/1.02 Georgia, "Times New Roman", serif;
        letter-spacing: -0.03em;
      }
      .lede { max-width: 34ch; margin: 28px 0 0; font-size: 19px; color: var(--muted); }
      .actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 36px; }
      .button {
        display: inline-block;
        padding: 12px 22px;
        border: 1px solid var(--ink);
        border-radius: 999px;
        font-size: 15px;
        text-decoration: none;
        color: var(--paper);
        background: var(--ink);
      }
      .button.quiet { color: var(--ink); background: transparent; }
      .button:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
      .note {
        align-self: end;
        border-top: 1px solid var(--line);
        padding-top: 16px;
        font-size: 14px;
        color: var(--muted);
      }
      section { padding: 72px 0; border-top: 1px solid var(--line); }
      h2 { margin: 0 0 32px; font: 400 32px/1.2 Georgia, "Times New Roman", serif; }
      .rows { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; }
      .rows li {
        display: grid;
        grid-template-columns: 180px minmax(0, 1fr);
        gap: 24px;
        padding: 20px 0;
        border-top: 1px solid var(--line);
      }
      .rows li:last-child { border-bottom: 1px solid var(--line); }
      .rows h3 { margin: 0; font-size: 16px; font-weight: 600; }
      .rows p { margin: 0; color: var(--muted); }
      footer { padding: 40px 0 64px; font-size: 14px; color: var(--muted); }
      @media (max-width: 820px) {
        .hero { grid-template-columns: 1fr; gap: 40px; padding-block: 64px 48px; }
        .rows li { grid-template-columns: 1fr; gap: 6px; }
        section { padding: 56px 0; }
      }
      @media (prefers-reduced-motion: reduce) {
        * { scroll-behavior: auto; }
      }
    </style>
  </head>
  <body>
    <header>
      <div class="wrap">
        <span class="wordmark">Northwind</span>
        <nav aria-label="Main">
          <a href="#work">Work</a>
          <a href="#method">Method</a>
          <a href="#contact">Contact</a>
        </nav>
      </div>
    </header>

    <main>
      <div class="wrap hero">
        <div>
          <p class="eyebrow">Field research studio</p>
          <h1>We study how work actually gets done.</h1>
          <p class="lede">
            Northwind runs short, focused studies inside real teams, then turns what we
            learn into decisions a product group can act on in the same quarter.
          </p>
          <div class="actions">
            <a class="button" href="#contact">Start a study</a>
            <a class="button quiet" href="#method">Read the method</a>
          </div>
        </div>
        <p class="note">
          Current slate: three studies, two sectors. Next open start: March.
        </p>
      </div>

      <section id="method">
        <div class="wrap">
          <h2>How a study runs</h2>
          <ul class="rows">
            <li>
              <h3>Scope</h3>
              <p>One week to agree the decision, the people and the evidence that would change it.</p>
            </li>
            <li>
              <h3>Fieldwork</h3>
              <p>Two to three weeks of observation and interviews, recorded and coded as we go.</p>
            </li>
            <li>
              <h3>Handoff</h3>
              <p>A decision memo, the clips behind it, and a session with the team that owns the work.</p>
            </li>
          </ul>
        </div>
      </section>
    </main>

    <footer>
      <div class="wrap">Northwind Field Notes. Replace this footer with the real business details.</div>
    </footer>
  </body>
</html>`;

const deck = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Quarterly review</title>
    <style>
      :root {
        color-scheme: light;
        --ink: #14140f;
        --paper: #f3efe6;
        --muted: #6b6557;
        --accent: #c25a2e;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: #24241f;
        font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
        color: var(--ink);
      }
      .slide {
        width: min(100%, 1120px);
        aspect-ratio: 16 / 9;
        margin: 24px auto;
        padding: 56px 64px;
        background: var(--paper);
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        page-break-after: always;
      }
      .kicker {
        margin: 0;
        font-size: 12px;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: var(--accent);
      }
      h1 { margin: 0; font: 400 clamp(40px, 5vw, 64px)/1.05 Georgia, "Times New Roman", serif; letter-spacing: -0.02em; }
      h2 { margin: 0; font: 400 clamp(30px, 3.4vw, 44px)/1.1 Georgia, "Times New Roman", serif; }
      p { margin: 0; max-width: 62ch; color: var(--muted); }
      .big { font: 400 clamp(64px, 12vw, 140px)/1 Georgia, "Times New Roman", serif; color: var(--ink); }
      .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 32px; }
      .grid h3 { margin: 0 0 6px; font-size: 16px; }
      .grid p { font-size: 14px; }
      .rule { height: 1px; background: #d8d1c2; }
      .footer { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); }
      @media print {
        body { background: #ffffff; }
        .slide { margin: 0; width: 100%; height: 100vh; }
      }
    </style>
  </head>
  <body>
    <section class="slide">
      <p class="kicker">Quarterly review</p>
      <h1>Fewer launches. Better launches.</h1>
      <div class="footer"><span>Product group</span><span>01</span></div>
    </section>

    <section class="slide">
      <p class="kicker">Where we are</p>
      <h2>Four launches shipped, thirty-one ideas retired.</h2>
      <div class="rule"></div>
      <div class="grid">
        <div><h3>Shipped</h3><p>Checkout, onboarding, billing and search, all on the new shell.</p></div>
        <div><h3>Retired</h3><p>Ideas that failed their own success test before engineering started.</p></div>
        <div><h3>Cost</h3><p>Median cycle time down from 11 weeks to 6.</p></div>
      </div>
      <div class="footer"><span>Product group</span><span>02</span></div>
    </section>

    <section class="slide">
      <p class="kicker">The number</p>
      <p class="big">31%</p>
      <p>share of sessions that now finish onboarding without a support message.</p>
      <div class="footer"><span>Product group</span><span>03</span></div>
    </section>

    <section class="slide">
      <p class="kicker">Next</p>
      <h2>One bet, one quarter.</h2>
      <div class="grid">
        <div><h3>Build</h3><p>Move project setup into the first conversation.</p></div>
        <div><h3>Stop</h3><p>No new settings screens until the setup rewrite lands.</p></div>
        <div><h3>Measure</h3><p>Time from invite to first working project.</p></div>
      </div>
      <div class="footer"><span>Product group</span><span>04</span></div>
    </section>
  </body>
</html>`;

const dashboard = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Operations</title>
    <style>
      :root {
        color-scheme: light;
        --ink: #16181d;
        --muted: #5c6270;
        --line: #e3e5ea;
        --surface: #ffffff;
        --canvas: #f6f7f9;
        --accent: #1f5f5b;
        --warn: #a35a12;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: var(--canvas);
        color: var(--ink);
        font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
      }
      .app { display: grid; grid-template-columns: 216px minmax(0, 1fr); min-height: 100vh; }
      aside { padding: 20px 16px; background: var(--surface); border-right: 1px solid var(--line); }
      .brand { margin: 4px 8px 24px; font-weight: 650; letter-spacing: -0.01em; }
      aside nav { display: grid; gap: 2px; }
      aside a {
        padding: 8px 10px;
        border-radius: 8px;
        color: var(--muted);
        text-decoration: none;
        font-size: 13px;
      }
      aside a[aria-current="page"] { background: #eef1f4; color: var(--ink); font-weight: 600; }
      main { padding: 28px 32px 48px; }
      .bar { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 12px; }
      h1 { margin: 0; font-size: 22px; letter-spacing: -0.01em; }
      .bar p { margin: 0; color: var(--muted); font-size: 13px; }
      .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 24px 0; }
      .metric { padding: 16px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; }
      .metric span { display: block; font-size: 12px; color: var(--muted); }
      .metric strong { display: block; margin-top: 8px; font-size: 28px; font-weight: 600; letter-spacing: -0.02em; }
      .metric em { font-style: normal; font-size: 12px; color: var(--accent); }
      .panel { background: var(--surface); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
      .panel header { display: flex; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid var(--line); }
      .panel h2 { margin: 0; font-size: 14px; }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: 11px 16px; text-align: left; font-size: 13px; border-bottom: 1px solid var(--line); }
      th { color: var(--muted); font-weight: 500; }
      tr:last-child td { border-bottom: 0; }
      .state { padding: 2px 8px; border-radius: 999px; font-size: 12px; }
      .state.ok { background: #e7f2ef; color: var(--accent); }
      .state.hold { background: #f8eee0; color: var(--warn); }
      @media (max-width: 760px) {
        .app { grid-template-columns: 1fr; }
        aside { display: none; }
        main { padding: 20px 16px 40px; }
      }
    </style>
  </head>
  <body>
    <div class="app">
      <aside>
        <div class="brand">Halden</div>
        <nav aria-label="Sections">
          <a href="#" aria-current="page">Overview</a>
          <a href="#">Runs</a>
          <a href="#">Machines</a>
          <a href="#">Billing</a>
          <a href="#">Settings</a>
        </nav>
      </aside>
      <main>
        <div class="bar">
          <h1>Overview</h1>
          <p>Last 30 days</p>
        </div>
        <div class="metrics">
          <div class="metric"><span>Active runs</span><strong>128</strong><em>+12 this week</em></div>
          <div class="metric"><span>Median duration</span><strong>4m 12s</strong><em>18s faster</em></div>
          <div class="metric"><span>Failures</span><strong>0.7%</strong><em>-0.3 points</em></div>
        </div>
        <div class="panel">
          <header><h2>Recent runs</h2><span>View all</span></header>
          <table>
            <thead>
              <tr><th scope="col">Run</th><th scope="col">Machine</th><th scope="col">Duration</th><th scope="col">State</th></tr>
            </thead>
            <tbody>
              <tr><td>build-4821</td><td>worker-3</td><td>3m 41s</td><td><span class="state ok">passed</span></td></tr>
              <tr><td>build-4820</td><td>worker-1</td><td>4m 02s</td><td><span class="state ok">passed</span></td></tr>
              <tr><td>build-4819</td><td>worker-2</td><td>2m 58s</td><td><span class="state hold">held</span></td></tr>
            </tbody>
          </table>
        </div>
      </main>
    </div>
  </body>
</html>`;

export const DESIGN_TEMPLATES: readonly DesignTemplate[] = [
  {
    id: "blank",
    label: "Blank page",
    summary: "A minimal HTML document with type and spacing already set.",
    kind: "page",
    html: blank,
  },
  {
    id: "landing",
    label: "Landing page",
    summary: "Editorial marketing page with a hero, method rows and footer.",
    kind: "page",
    html: landing,
  },
  {
    id: "deck",
    label: "Deck",
    summary: "16:9 slides with print rules and a quiet serif voice.",
    kind: "deck",
    html: deck,
  },
  {
    id: "dashboard",
    label: "Dashboard",
    summary: "App shell with a side rail, metric cards and a table.",
    kind: "page",
    html: dashboard,
  },
];

export function designTemplate(id: string): DesignTemplate {
  return DESIGN_TEMPLATES.find((template) => template.id === id) ?? DESIGN_TEMPLATES[0];
}
