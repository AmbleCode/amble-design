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
