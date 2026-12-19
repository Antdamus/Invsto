// Keep private evidence in the browser. Signed storage URLs never enter the PDF.
window.downloadPaymentReport = async (orders, bucket, dateText) => {
  if (!window.PDFLib) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "vendor/pdf-lib/pdf-lib.min.js";
      script.onload = resolve;
      script.onerror = () => reject(Error("Could not load the PDF tool. Please retry."));
      document.head.append(script);
    });
  }
  const {PDFDocument,StandardFonts,rgb} = window.PDFLib;
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.09,.16,.14), muted = rgb(.29,.35,.33), gold = rgb(.51,.34,.08);
  const stamp = dateText(new Date());
  const itemCount = orders.reduce((n,o) => n + o.items.length, 0);
  let page, y, context = "";
  function newPage() {
    page = pdf.addPage([612,792]);
    page.drawRectangle({x:0,y:721,width:612,height:71,color:ink});
    page.drawText("Pending payment review", {x:36,y:752,font:bold,size:18,color:rgb(1,.96,.84)});
    page.drawText(`eBay   /   ${itemCount} tagged ${itemCount === 1 ? "item" : "items"}   /   ${stamp}`,
      {x:36,y:734,font:normal,size:10,color:rgb(.92,.92,.91)});
    page.drawText("Internal use only    /    Check payment on eBay before releasing stock.", {x:36,y:22,font:normal,size:9,color:muted});
    page.drawText(String(pdf.getPageCount()), {x:550,y:22,font:bold,size:10,color:ink});
    y = 695;
    if (context) line(context + "  (continued)",bold,10,gold);
  }
  function space(height) { if (!page || y-height < 38) newPage(); }

  // Standard PDF fonts cover most orders. Rasterize only lines needing
  // additional scripts so customer names and team notes remain readable.
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  function line(text,font,size,color) {
    space(size+5);
    page.drawText(text,{x:36,y,font,size,color});
    y -= size+5;
  }
  async function print(value,font=normal,size=11,color=ink) {
    const css = `${font===bold ? "bold " : ""}${size*3}px Arial, sans-serif`;
    ctx.font = css;
    for (const row of String(value).replace(/\r/g,"").replace(/\t/g,"  ").split("\n")) {
      let native = true;
      try { font.encodeText(row); } catch { native = false; }
      const width = s => native ? font.widthOfTextAtSize(s,size) : ctx.measureText(s).width/3;
      let part = "";
      async function flush() {
        if (native) line(part,font,size,color);
        else {
          space(size+5);
          canvas.width=1620; canvas.height=(size+5)*3;
          ctx.font=css; ctx.fillStyle="#172923"; ctx.fillText(part,0,size*3);
          const png = await pdf.embedPng(canvas.toDataURL());
          page.drawImage(png,{x:36,y:y-5,width:540,height:size+5});
          y -= size+5;
        }
        part = "";
      }
      for (const word of row.split(/(\s+)/)) {
        if (part && width(part+word)>539) await flush();
        if (!part && !word.trim()) continue;
        if (width(word)<=539) part+=word;
        else for (const ch of word) {
          if (width(part+ch)>539) await flush();
          part+=ch;
        }
      }
      await flush();
    }
  }

  async function photo(path) {
    const {data,error} = await bucket.download(path);
    if (error || !data) throw Error("A receipt could not be read. Refresh and retry the PDF.");
    const bitmap = await createImageBitmap(data);
    const scale = Math.min(1,1080/bitmap.width,640/bitmap.height);
    const image = document.createElement("canvas");
    image.width = Math.max(1,Math.round(bitmap.width*scale));
    image.height = Math.max(1,Math.round(bitmap.height*scale));
    const brush = image.getContext("2d");
    brush.fillStyle = "#fff"; brush.fillRect(0,0,image.width,image.height);
    brush.drawImage(bitmap,0,0,image.width,image.height);
    bitmap.close();
    const jpeg = await pdf.embedJpg(image.toDataURL("image/jpeg",.9));
    const size = jpeg.scaleToFit(540,320);
    space(size.height+10);
    page.drawImage(jpeg,{x:36,y:y-size.height,...size});
    y -= size.height+10;
  }

  for (const o of orders) {
    context = "";
    space(116);
    page.drawLine({start:{x:36,y:y+15},end:{x:576,y:y+15},thickness:1,color:gold});
    await print(`${o.buyer}   /   ${o.number}   /   ${o.status}`,bold,13);
    await print(`Sold ${dateText(o.soldAt)}${o.paidAt ? "     Paid " + dateText(o.paidAt) : ""}`,normal,10,muted);
    if (o.price) await print("Original order total  " + o.price,normal,10,muted);
    for (const item of o.items) {
      context = `Order ${o.number}   /   Item ${item.item_number}`;
      space(57);
      await print(`${item.quantity} x  ${item.title}`,bold,12,gold);
      await print(`eBay reference  ${item.ref}${item.sku ? "    SKU " + item.sku : ""}`,normal,10,muted);
      for (const e of item.entries) {
        space(38);
        await print(`${e.email}   /   ${dateText(e.created_at)}`,bold,9,muted);
        if (e.note) await print(e.note);
        if (e.mime?.startsWith("video/")) await print("Video receipt saved. Open this item's receipts in Pending payment.");
        else if (e.media_path) await photo(e.media_path);
      }
      y -= 10;
    }
    y -= 12;
  }
  const url = URL.createObjectURL(new Blob([await pdf.save()],{type:"application/pdf"}));
  const a = document.createElement("a");
  a.href=url;
  a.download="ebay-payment-review-"+getEbayShippingDay(new Date(),"America/New_York")+".pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
};
