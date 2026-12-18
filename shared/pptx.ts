import { createZip, type ZipEntry } from "./zip";

/**
 * A minimal PowerPoint writer: one full-bleed picture per slide, with alt text. Original Amble
 * code on top of the STORE-only ZIP writer, so it needs no dependency and runs anywhere. Slides are
 * images, not editable shapes; speaker notes are not written.
 */

export interface PptxSlide {
  /** PNG bytes of the rendered slide. */
  png: Uint8Array;
  /** Alternative text for the picture. */
  alt: string;
}

export const PPTX_MAX_SLIDES = 200;
const EMU_PER_PX = 9525;

function stripInvalidXmlControls(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f)) continue;
    output += character;
  }
  return output;
}

function xml(value: string): string {
  return stripInvalidXmlControls(value)
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;");
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NS_P = "http://schemas.openxmlformats.org/presentationml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";

function rels(items: readonly { id: string; type: string; target: string }[]): string {
  return `${HEAD}<Relationships xmlns="${PKG_REL}">${items
    .map(
      (item) =>
        `<Relationship Id="${item.id}" Type="${REL}/${item.type}" Target="${item.target}"/>`,
    )
    .join("")}</Relationships>`;
}

const EMPTY_TREE =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

function theme(): string {
  const color = (name: string, hex: string) => `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`;
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const three = (inner: string) => inner + inner + inner;
  const line = `<a:ln w="6350">${solid}</a:ln><a:ln w="12700">${solid}</a:ln><a:ln w="19050">${solid}</a:ln>`;
  const effect = three("<a:effectStyle><a:effectLst/></a:effectStyle>");
  const font = (name: string) =>
    `<a:${name}><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:${name}>`;
  const colors = [
    color("dk1", "000000"),
    color("lt1", "FFFFFF"),
    color("dk2", "1F2937"),
    color("lt2", "F3F4F6"),
    color("accent1", "2563EB"),
    color("accent2", "16A34A"),
    color("accent3", "D97706"),
    color("accent4", "DC2626"),
    color("accent5", "7C3AED"),
    color("accent6", "0891B2"),
    color("hlink", "2563EB"),
    color("folHlink", "7C3AED"),
  ].join("");
  return `${HEAD}<a:theme xmlns:a="${NS_A}" name="Amble Design"><a:themeElements><a:clrScheme name="Amble">${colors}</a:clrScheme><a:fontScheme name="Amble">${font("majorFont")}${font("minorFont")}</a:fontScheme><a:fmtScheme name="Amble"><a:fillStyleLst>${three(solid)}</a:fillStyleLst><a:lnStyleLst>${line}</a:lnStyleLst><a:effectStyleLst>${effect}</a:effectStyleLst><a:bgFillStyleLst>${three(solid)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

/** Build a .pptx whose slides are the given pictures, sized `width` x `height` CSS pixels. */
export function createPptx(
  slides: readonly PptxSlide[],
  size: { width: number; height: number },
  options: { title?: string; now?: Date } = {},
): Uint8Array {
  if (slides.length === 0 || slides.length > PPTX_MAX_SLIDES) {
    throw new Error(`LYRE_DESIGN_PPTX_LIMIT: A presentation holds 1 to ${PPTX_MAX_SLIDES} slides.`);
  }
  const cx = Math.round(size.width * EMU_PER_PX);
  const cy = Math.round(size.height * EMU_PER_PX);
  const n = slides.length;
  const entries: ZipEntry[] = [];
  const ooxml = "application/vnd.openxmlformats-officedocument.presentationml";

  entries.push({
    path: "[Content_Types].xml",
    data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="${ooxml}.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${ooxml}.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${ooxml}.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${slides
      .map(
        (_, i) =>
          `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${ooxml}.slide+xml"/>`,
      )
      .join("")}</Types>`,
  });
  entries.push({
    path: "_rels/.rels",
    data: `${HEAD}<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="${PKG_REL}/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  });
  const stamp = (options.now ?? new Date()).toISOString().replace(/\.\d+Z$/u, "Z");
  entries.push({
    path: "docProps/core.xml",
    data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(options.title ?? "Amble Design")}</dc:title><dc:creator>Amble Design</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created></cp:coreProperties>`,
  });
  entries.push({
    path: "ppt/presentation.xml",
    data: `${HEAD}<p:presentation xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides
      .map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
      .join(
        "",
      )}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
  });
  entries.push({
    path: "ppt/_rels/presentation.xml.rels",
    data: rels([
      { id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" },
      ...slides.map((_, i) => ({
        id: `rId${i + 2}`,
        type: "slide",
        target: `slides/slide${i + 1}.xml`,
      })),
      { id: `rId${n + 2}`, type: "theme", target: "theme/theme1.xml" },
    ]),
  });
  entries.push({
    path: "ppt/slideMasters/slideMaster1.xml",
    data: `${HEAD}<p:sldMaster xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
  });
  entries.push({
    path: "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    data: rels([
      { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
      { id: "rId2", type: "theme", target: "../theme/theme1.xml" },
    ]),
  });
  entries.push({
    path: "ppt/slideLayouts/slideLayout1.xml",
    data: `${HEAD}<p:sldLayout xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}" type="blank"><p:cSld name="Blank"><p:spTree>${EMPTY_TREE}</p:spTree></p:cSld></p:sldLayout>`,
  });
  entries.push({
    path: "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    data: rels([{ id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" }]),
  });
  entries.push({ path: "ppt/theme/theme1.xml", data: theme() });

  slides.forEach((slide, i) => {
    const number = i + 1;
    entries.push({
      path: `ppt/slides/slide${number}.xml`,
      data: `${HEAD}<p:sld xmlns:a="${NS_A}" xmlns:r="${NS_R}" xmlns:p="${NS_P}"><p:cSld><p:spTree>${EMPTY_TREE}<p:pic><p:nvPicPr><p:cNvPr id="2" name="Slide ${number}" descr="${xml(slide.alt)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic></p:spTree></p:cSld></p:sld>`,
    });
    entries.push({
      path: `ppt/slides/_rels/slide${number}.xml.rels`,
      data: rels([
        { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
        { id: "rId2", type: "image", target: `../media/image${number}.png` },
      ]),
    });
    entries.push({ path: `ppt/media/image${number}.png`, data: slide.png });
  });

  return createZip(entries, { now: options.now });
}
