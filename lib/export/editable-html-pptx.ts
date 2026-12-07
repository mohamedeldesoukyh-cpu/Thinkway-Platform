import type { ElementHandle } from "puppeteer-core";
import { renderHtmlPages, type HtmlPagesToImagesOptions } from "@/lib/io/vendor-io-pdf";

type Box = { x: number; y: number; w: number; h: number };
type Layer = Box & {
  kind: "shape" | "text" | "image" | "background";
  name: string;
  index: number;
  href?: string;
  text?: string;
  color?: string;
  fill?: string;
  border?: string;
  borderWidth?: number;
  borders?: Array<{side: string; color: string; width: number; style: string}>;
  radius?: number;
  font?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  rtl?: boolean;
  spacing?: number;
  data?: string;
  group?: number;
  assetKey?: string;
  crop?: {left: number; top: number; width: number; height: number};
};
type EditablePage = { width: number; height: number; layers: Layer[] };

/** Measure the final preview DOM, including its pagination, instead of maintaining
 * a second set of template layouts. Text and panels become native Office objects;
 * only photos, logos and complex CSS decorations are raster assets. */
async function captureEditablePage(handle: ElementHandle<Element>, assets: Map<string,string>): Promise<EditablePage> {
  const result = await handle.evaluate((root) => {
    const page = root.getBoundingClientRect();
    const nodes = [root, ...root.querySelectorAll("*")];
    const layers: Layer[] = [];
    const box = (r: DOMRect): Box => ({x: r.x - page.x, y: r.y - page.y, w: r.width, h: r.height});
    const visibleColor = (color: string) => color !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(color);
    function visit(el: Element) {
      if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) return;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return;
      const index = nodes.indexOf(el);
      const name = el.getAttribute("alt") || el.getAttribute("aria-label") || el.classList[0] || el.tagName.toLowerCase();
      const link = el.closest("a[href]")?.getAttribute("href");
      const href = link && /^https?:\/\//i.test(link) ? link : undefined;
      let left = Math.max(rect.left,page.left), top = Math.max(rect.top,page.top);
      let right = Math.min(rect.right,page.right), bottom = Math.min(rect.bottom,page.bottom);
      for (let parent = el.parentElement; parent && root.contains(parent); parent = parent.parentElement) {
        const ps = getComputedStyle(parent), pr = parent.getBoundingClientRect();
        if (/(hidden|clip|auto|scroll)/.test(ps.overflowX)) {left=Math.max(left,pr.left);right=Math.min(right,pr.right);}
        if (/(hidden|clip|auto|scroll)/.test(ps.overflowY)) {top=Math.max(top,pr.top);bottom=Math.min(bottom,pr.bottom);}
      }
      const base = {x:left-page.left,y:top-page.top,w:right-left,h:bottom-top,index,name,href,
        group: el.closest(".creator-card,.collap-creator-card,.showcase-pub-card") ? nodes.indexOf(el.closest(".creator-card,.collap-creator-card,.showcase-pub-card")!) : undefined,
        crop:{left:(left-rect.left)/rect.width,top:(top-rect.top)/rect.height,width:(right-left)/rect.width,height:(bottom-top)/rect.height}};
      const inside = base.w > 0 && base.h > 0;
      if (inside && (el.tagName === "IMG" || el.tagName.toLowerCase() === "svg")) {
        const assetKey = el.tagName === "IMG" ? JSON.stringify([(el as HTMLImageElement).currentSrc,
          rect.width,rect.height,base.crop,style.objectFit,style.objectPosition,style.borderRadius,style.filter,style.opacity]) : undefined;
        layers.push({...base, kind: "image", assetKey});
        return;
      }
      if (inside) {
        const borders = ["Top", "Right", "Bottom", "Left"].map(side => ({side,
          color: style.getPropertyValue(`border-${side.toLowerCase()}-color`),
          width: parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) || 0,
          style: style.getPropertyValue(`border-${side.toLowerCase()}-style`),
        })).filter(border => border.width > 0 && border.style !== "none" && border.style !== "hidden");
        const pseudo = ["::before", "::after"].some(p => {
          const s = getComputedStyle(el, p);
          return s.content !== "none" && s.content !== "normal" && s.display !== "none";
        });
        if (style.backgroundImage !== "none" || pseudo) {
          layers.push({...base, kind: "background"});
        } else if (visibleColor(style.backgroundColor) || borders.length) {
          layers.push({...base, kind: "shape", fill: style.backgroundColor, borders,
            border: style.borderTopColor, borderWidth: parseFloat(style.borderTopWidth),
            radius: parseFloat(style.borderTopLeftRadius)});
        }
      }
      // Text nodes, rather than element.innerText, prevent nested labels being
      // duplicated. Browser-measured line fragments preserve wrapping and RTL.
      for (const child of el.childNodes) {
        if (!inside || child.nodeType !== Node.TEXT_NODE || !child.textContent?.trim()) continue;
        const value = child.textContent;
        const range = document.createRange();
        const lines: Array<{text: string; rect: DOMRect}> = [];
        for (let i = 0; i < value.length; i++) {
          range.setStart(child, i); range.setEnd(child, i + 1);
          const r = range.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const last = lines[lines.length - 1];
          if (last && Math.abs(last.rect.y - r.y) < 1) {
            const left = Math.min(last.rect.x, r.x);
            const right = Math.max(last.rect.right, r.right);
            last.text += value[i];
            last.rect = new DOMRect(left, r.y, right - left, Math.max(last.rect.height, r.height));
          } else lines.push({text: value[i], rect: r});
        }
        for (const line of lines) {
          let text = line.text;
          if (style.textTransform === "uppercase") text = text.toUpperCase();
          if (style.textTransform === "lowercase") text = text.toLowerCase();
          const bounds = box(line.rect);
          if (!text.trim() || line.rect.bottom <= top || line.rect.top >= bottom || line.rect.right <= left || line.rect.left >= right) continue;
          layers.push({...base, ...bounds, kind: "text", text, color: style.color,
            font: style.fontFamily.split(",")[0].replace(/["']/g, "").trim(), size: parseFloat(style.fontSize),
            bold: Number(style.fontWeight) >= 600, italic: style.fontStyle === "italic",
            rtl: style.direction === "rtl", spacing: parseFloat(style.letterSpacing) || 0});
        }
      }
      // Negative-z decorations are painted behind normal children, positive-z
      // overlays last. Stable sorting retains the template's source order.
      const children = Array.from(el.children).sort((a,b) =>
        (Number.parseInt(getComputedStyle(a).zIndex) || 0) - (Number.parseInt(getComputedStyle(b).zIndex) || 0));
      for (const child of children) visit(child);
    }
    visit(root);
    return {width: page.width, height: page.height, layers};
  });
  const nodes = [handle, ...await handle.$$("*")];
  for (const layer of result.layers) {
    if (layer.kind !== "image" && layer.kind !== "background") continue;
    if (layer.assetKey && assets.has(layer.assetKey)) {layer.data=assets.get(layer.assetKey);continue;}
    const element = nodes[layer.index];
    // Render only this asset in isolation. Cropping the live page would bake
    // overlapping siblings/text into transparent logos or decorative panels.
    const isolated = await element.evaluateHandle((el, kind) => {
      const rect = el.getBoundingClientRect();
      const copyStyle = (source: CSSStyleDeclaration, target: HTMLElement | SVGElement) => {
        for (const property of source) target.style.setProperty(property, source.getPropertyValue(property), "important");
      };
      const clone = (kind === "image" ? el.cloneNode(true) : document.createElement("div")) as HTMLElement;
      copyStyle(getComputedStyle(el), clone);
      if (kind === "image") {
        const originals = Array.from(el.querySelectorAll("*"));
        Array.from(clone.querySelectorAll("*")).forEach((child, i) => copyStyle(getComputedStyle(originals[i]), child as HTMLElement));
      } else {
        for (const pseudo of ["::before", "::after"]) {
          const style = getComputedStyle(el, pseudo);
          if (style.content === "none" || style.content === "normal" || style.display === "none") continue;
          const decoration = document.createElement("div");
          copyStyle(style, decoration);
          decoration.textContent = style.content.replace(/^["']|["']$/g, "");
          clone.appendChild(decoration);
        }
      }
      clone.removeAttribute("class"); clone.removeAttribute("id");
      for (const [name, value] of Object.entries({position:"relative",left:"0",top:"0",right:"auto",bottom:"auto",
        margin:"0",transform:"none",visibility:"visible",width:`${rect.width}px`,height:`${rect.height}px`,boxSizing:"border-box"})) {
        clone.style.setProperty(name.replace(/[A-Z]/g, c=>`-${c.toLowerCase()}`),value,"important");
      }
      const holder = document.createElement("div");
      holder.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;visibility:visible;background:transparent";
      holder.appendChild(clone);
      const hidden = Array.from(document.body.children).map(child => ({child,style:child.getAttribute("style")}));
      const surfaces = [document.documentElement,document.body].map(node => ({node,style:node.getAttribute("style")}));
      for (const {node} of surfaces) node.style.setProperty("background","transparent","important");
      for (const {child} of hidden) (child as HTMLElement).style.setProperty("visibility","hidden","important");
      document.body.appendChild(holder);
      // Store temporary cleanup only on our disposable node, never on app data.
      (holder as unknown as {cleanup: () => void}).cleanup = () => {
        for (const {child,style} of hidden) {
          if (style == null) child.removeAttribute("style"); else child.setAttribute("style",style);
        }
        for (const {node,style} of surfaces) {
          if (style == null) node.removeAttribute("style"); else node.setAttribute("style",style);
        }
        holder.remove();
      };
      return clone;
    }, layer.kind);
    try {
      let image = Buffer.from(await isolated.asElement()!.screenshot({type: "png", omitBackground: true}));
      if (layer.crop && (layer.crop.left > .001 || layer.crop.top > .001 || layer.crop.width < .999 || layer.crop.height < .999)) {
        const sharp = (await import("sharp")).default;
        const meta = await sharp(image).metadata();
        const left = Math.max(0,Math.round(layer.crop.left * meta.width!));
        const top = Math.max(0,Math.round(layer.crop.top * meta.height!));
        image = await sharp(image).extract({left,top,width:Math.max(1,Math.min(meta.width!-left,Math.round(layer.crop.width*meta.width!))),
          height:Math.max(1,Math.min(meta.height!-top,Math.round(layer.crop.height*meta.height!)))}).png().toBuffer();
      }
      layer.data = `image/png;base64,${image.toString("base64")}`;
      if (layer.assetKey) assets.set(layer.assetKey,layer.data);
    } finally {
      await isolated.evaluate(el => (el.parentElement as unknown as {cleanup: () => void}).cleanup());
      await isolated.dispose();
    }
  }
  return result;
}

function officeColor(css?: string): {color: string; transparency: number} {
  const values = css?.match(/[\d.]+/g)?.map(Number) ?? [0,0,0,0];
  return {color: values.slice(0,3).map(n => Math.round(n).toString(16).padStart(2,"0")).join(""),
    transparency: Math.round(100 * (1 - (values[3] ?? 1)))};
}

export async function buildEditableHtmlPptx(
  html: string, title: string, options: HtmlPagesToImagesOptions,
): Promise<Buffer> {
  const assets = new Map<string,string>();
  const rendered = await renderHtmlPages(html, options, handle=>captureEditablePage(handle,assets));
  if (!rendered.ok) throw new Error(rendered.error);
  const PptxGenJS = (await import("pptxgenjs")).default;
  const pptx = new PptxGenJS();
  const first = rendered.pages[0];
  if (!first || !first.width || !first.height) throw new Error("No quotation pages found for PowerPoint export");
  const width = first.width / 96;
  const height = first.height / 96;
  pptx.defineLayout({name: "PREVIEW", width, height});
  pptx.layout = "PREVIEW";
  pptx.author = "Thinkway Platform";
  pptx.title = title;
  const slideGroups: Array<Array<{group?: number; box: Box}>> = [];
  for (const page of rendered.pages) {
    // Office has one slide size per presentation. Fit variable-height preview
    // pages proportionally; never stretch their cards or crop their content.
    const scale = Math.min(width / page.width, height / page.height);
    const dx = (width - page.width * scale) / 2;
    const dy = (height - page.height * scale) / 2;
    // Put the page surface on its layout, not in the editable slide's hit area.
    // A normal full-slide picture intercepts drag selection even when sent back.
    // Keeping it on a master also allows editing it in View > Slide Master.
    const masterName = `Preview background ${slideGroups.length + 1}`;
    const surfaces = page.layers.filter(layer => layer.index === 0 && (layer.kind === "background" || layer.kind === "shape"));
    pptx.defineSlideMaster({title: masterName, background: {color: "FFFFFF"},
      objects: surfaces.map(layer => {
        const geometry = {x: dx + layer.x * scale, y: dy + layer.y * scale,
          w: layer.w * scale, h: layer.h * scale};
        return layer.data ? {image: {...geometry, data: layer.data}} :
          {rect: {...geometry, fill: officeColor(layer.fill),
            line: layer.borderWidth ? {...officeColor(layer.border), width: layer.borderWidth * scale * 72} : {type: "none" as const}}};
      })});
    const slide = pptx.addSlide({masterName});
    const objects: Array<{group?: number; box: Box}> = [];
    slideGroups.push(objects);
    for (const layer of page.layers) {
      if (surfaces.includes(layer)) continue;
      const geometry = {x: dx + layer.x * scale, y: dy + layer.y * scale,
        w: layer.w * scale, h: layer.h * scale, objectName: `${layer.kind}: ${layer.name}`,
        ...(layer.href ? {hyperlink: {url: layer.href}} : {})};
      if (layer.kind === "text") {
        objects.push({group:layer.group,box:geometry});
        slide.addText(layer.text ?? "", {...geometry, w: geometry.w + .035, h: geometry.h + .025,
          isTextBox: true, margin: 0, breakLine: false, wrap: false, valign: "middle", fontFace: layer.font,
          fontSize: (layer.size ?? 16) * scale * 72, color: officeColor(layer.color).color,
          bold: layer.bold, italic: layer.italic, rtlMode: layer.rtl,
          charSpacing: (layer.spacing ?? 0) * scale * 72, paraSpaceAfter: 0});
      } else if (layer.data) {
        objects.push({group:layer.group,box:geometry});
        slide.addImage({...geometry, data: layer.data});
      } else if (layer.kind === "shape") {
        objects.push({group:layer.group,box:geometry});
        const uniformBorder = layer.borders?.length === 4 && layer.borders.every(border =>
          border.width === layer.borders![0].width && border.color === layer.borders![0].color && border.style === layer.borders![0].style);
        slide.addShape(layer.radius ? "roundRect" : "rect", {...geometry,
          rectRadius: (layer.radius ?? 0) * scale, fill: officeColor(layer.fill),
          line: uniformBorder ? {...officeColor(layer.border), width: layer.borderWidth! * scale * 72} : {type: "none"}});
        // Tables commonly draw only a bottom/right border. Export each edge as
        // a native line rather than losing it or inventing a four-sided outline.
        if (!uniformBorder) for (const border of layer.borders ?? []) {
          const horizontal = border.side === "Top" || border.side === "Bottom";
          const edge = {x: geometry.x + (border.side === "Right" ? geometry.w : 0),
            y: geometry.y + (border.side === "Bottom" ? geometry.h : 0),
            w: horizontal ? geometry.w : 0, h: horizontal ? 0 : geometry.h};
          objects.push({group: layer.group, box: edge});
          slide.addShape("line", {...edge, objectName: `Border ${border.side}: ${layer.name}`,
            line: {...officeColor(border.color), width: border.width * scale * 72,
              ...(border.style === "dashed" ? {dashType: "dash" as const} : border.style === "dotted" ? {dashType: "sysDot" as const} : {})}});
        }
      }
    }
  }
  const buffer = await pptx.write({outputType: "nodebuffer"}) as Buffer;
  // Native groups let users move a whole creator card, then ungroup it to edit
  // its individual text, panels and photos. Child coordinates stay unchanged.
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  for (let i=0; i<slideGroups.length; i++) {
    const path = `ppt/slides/slide${i+1}.xml`;
    let xml = await zip.file(path)!.async("string");
    const parts = [...xml.matchAll(/<p:(sp|pic)>[\s\S]*?<\/p:\1>/g)];
    const objects = slideGroups[i];
    if (parts.length !== objects.length) throw new Error("PowerPoint object grouping mismatch");
    let nextId = Math.max(...[...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map(m=>Number(m[1]))) + 1;
    const groups = new Map<number, number[]>();
    objects.forEach((object,j)=>{if(object.group != null) groups.set(object.group,[...(groups.get(object.group)??[]),j]);});
    const replacements = new Map<number,string>();
    for (const indexes of groups.values()) {
      const boxes = indexes.map(j=>objects[j].box);
      const x=Math.min(...boxes.map(b=>b.x)), y=Math.min(...boxes.map(b=>b.y));
      const w=Math.max(...boxes.map(b=>b.x+b.w))-x, h=Math.max(...boxes.map(b=>b.y+b.h))-y;
      const emu=(value:number)=>Math.round(value*914400);
      const transform=`<a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/><a:chOff x="${emu(x)}" y="${emu(y)}"/><a:chExt cx="${emu(w)}" cy="${emu(h)}"/>`;
      const group=`<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${nextId++}" name="Creator card"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${transform}</a:xfrm></p:grpSpPr>${indexes.map(j=>parts[j][0]).join("")}</p:grpSp>`;
      indexes.forEach((j,k)=>replacements.set(j,k===0?group:""));
    }
    for (let j=parts.length-1;j>=0;j--) {
      if (!replacements.has(j)) continue;
      const start=parts[j].index!;
      xml=xml.slice(0,start)+replacements.get(j)+xml.slice(start+parts[j][0].length);
    }
    zip.file(path,xml);
  }
  return zip.generateAsync({type:"nodebuffer",compression:"DEFLATE"});
}
