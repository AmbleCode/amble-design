import { describe, expect, test } from "vitest";
import { inlineAssets, resolveAssetPath, type DesignAssets } from "./inline-assets";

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
