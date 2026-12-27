import { describe, expect, test } from "vitest";
import {
  inlineAssets,
  inlineExportAssets,
  resolveAssetPath,
  type DesignAssets,
} from "./inline-assets";

const assets: DesignAssets = new Map([
  ["styles/site.css", { content: ".hero{background:url(../img/bg.png)}", encoding: "utf8" }],
  ["app.js", { content: "document.title='</script>'", encoding: "utf8" }],
  ["img/bg.png", { content: "QUJD", encoding: "base64" }],
]);

describe("inlining the files kept beside a design", () => {
  test("writes stylesheets, scripts and images into the page", () => {
    const html = inlineAssets(
      '<link rel="stylesheet" href="styles/site.css"><img src="img/bg.png"><script src="app.js"></script><div style="background:url(img/bg.png)"></div>',
      assets,
    );
    expect(html).toContain('<style>.hero{background:url("data:image/png;base64,QUJD")}</style>');
    expect(html).toContain('<img src="data:image/png;base64,QUJD">');
    expect(html).toContain("<script>document.title='<\\/script>'</script>");
    expect(html).toContain("background:url('data:image/png;base64,QUJD')");
  });

  test("leaves remote, rooted, unknown and escaping references alone", () => {
    const html =
      '<img src="https://example.com/a.png"><img src="/etc/hosts"><img src="../secret.png"><a href="app.js">x</a>';
    expect(inlineAssets(html, assets)).toBe(html);
    expect(resolveAssetPath("../../x")).toBeNull();
    expect(resolveAssetPath("data:text/plain,x")).toBeNull();
    expect(resolveAssetPath("//host/x")).toBeNull();
    expect(resolveAssetPath("workspace://abc/img/bg.png")).toBe("img/bg.png");
  });
});

describe("workspace child pages", () => {
  const pages: DesignAssets = new Map([
    ...assets,
    ["pages/child.html", {
      encoding: "utf8",
      content: '<img src="../img/bg.png"><iframe src="child.html"></iframe>',
    }],
  ]);

  test("embeds the child page and its relative assets in a frame with an opaque origin", () => {
    const out = inlineAssets(
      '<iframe title="Child" src="pages/child.html" sandbox="allow-scripts allow-same-origin"></iframe>',
      pages,
    );
    expect(out).toContain('<iframe title="Child" sandbox="allow-scripts" srcdoc="');
    expect(out).toContain('data:image/png;base64,QUJD');
    expect(out).toContain('srcdoc=&quot;&quot;');
    expect(out).not.toContain('allow-same-origin');
    expect(out).not.toContain('pages/child.html');
  });

  test("preserves a stricter sandbox and leaves remote frames and script text alone", () => {
    const remote = '<iframe src="https://example.com/child.html"></iframe>';
    const script = "<script>const tag = '<iframe src=\"pages/child.html\">';</script>";
    const out = inlineAssets('<iframe sandbox src="pages/child.html"></iframe>' + remote + script, pages);
    expect(out).toContain('<iframe sandbox="" srcdoc="');
    expect(out).toContain(remote + script);
  });
});

describe("inlining for an export", () => {
  test("reaches references written in a JSX source, keeping its quotes", () => {
    const out = inlineExportAssets(
      'const style = { backgroundImage: "url(img/bg.png)" };\nreturn <img onLoad={() => go()} src="img/bg.png" />;',
      assets,
    );
    expect(out).toContain('backgroundImage: "url(data:image/png;base64,QUJD)"');
    expect(out).toContain('src="data:image/png;base64,QUJD"');
  });

  test("rewrites srcset candidates and leaves remote ones", () => {
    expect(
      inlineExportAssets('<img srcset="img/bg.png 2x, https://example.com/a.png 1x">', assets),
    ).toBe('<img srcset="data:image/png;base64,QUJD 2x, https://example.com/a.png 1x">');
  });

  test("escapes what would end an unquoted url() or a single-quoted string", () => {
    const out = inlineExportAssets("<a href='app.js'>x</a>", assets);
    expect(out).toContain("%27%3C%2Fscript%3E%27");
    expect(out.match(/'/gu)).toHaveLength(2);
  });
});
