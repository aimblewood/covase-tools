// ─── INVOICE PDF + SUMMARY SHEET ───
// Draws a Covase invoice / credit note as a real PDF in the browser, in the
// house layout measured off the Word template (invoice 9149, Nov 2026), and
// builds the short-hire summary spreadsheet that goes with a consolidated
// invoice (Woodland Trust). Simon, 9 Dec 2026.
//
// Libraries are vendored in js/vendor/ (pdf-lib 1.17.1, @pdf-lib/fontkit 1.1.1,
// exceljs 4.4.0 — all MIT) and only loaded the first time they are needed, so
// the normal page load does not carry them. Fonts: Netto OT + Open Sans from
// fonts/ (Covase's own / Apache-2.0).
//
// All measurements are PDF points on A4, y measured DOWN from the top of the
// page (the helper flips it), so they can be compared with the reference.

const _billScripts={};
function billLoadScript(src){
  if(!_billScripts[src])_billScripts[src]=new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=()=>res();s.onerror=()=>{delete _billScripts[src];rej(new Error('Could not load '+src));};document.head.appendChild(s);});
  return _billScripts[src];
}
let _billAssets=null;
async function billPdfAssets(){
  if(_billAssets)return _billAssets;
  const get=async p=>{const r=await fetch(p);if(!r.ok)throw new Error('Could not load '+p);return r.arrayBuffer();};
  const [regular,bold,italic,netto,logo]=await Promise.all(['fonts/OpenSans-Regular.ttf','fonts/OpenSans-Semibold.ttf','fonts/OpenSans-Italic.ttf','fonts/NettoOT.otf','img/covase-logo.png'].map(get));
  _billAssets={regular,bold,italic,netto,logo};return _billAssets;
}
async function billPdfLibs(){await billLoadScript('js/vendor/pdf-lib.min.js');await billLoadScript('js/vendor/fontkit.umd.min.js');}

function billPdfMoney(n){const v=Math.round((Number(n)||0)*100)/100;return (v<0?'-':'')+'\u00a3'+Math.abs(v).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});}
function billPdfLongDate(iso){if(!iso)return '';const p=String(iso).slice(0,10).split('-');if(p.length<3)return String(iso);const M=['January','February','March','April','May','June','July','August','September','October','November','December'];return parseInt(p[2],10)+' '+M[parseInt(p[1],10)-1]+' '+p[0];}

// inv = a covase_sales_invoices row (or an unsaved draft of one); lines = its
// lines in order. Returns a Uint8Array.
async function billPdfBytes(inv,lines){
  await billPdfLibs();
  const {PDFDocument,rgb,degrees}=PDFLib,A=await billPdfAssets(),CO=BILL_CO;
  const doc=await PDFDocument.create();doc.registerFontkit(fontkit);
  const F={r:await doc.embedFont(A.regular,{subset:true}),b:await doc.embedFont(A.bold,{subset:true}),i:await doc.embedFont(A.italic,{subset:true}),h:await doc.embedFont(A.netto)};
  const logo=await doc.embedPng(A.logo);
  const W=595.28,H=841.89,TEAL=rgb(3/255,211/255,198/255),INK=rgb(.07,.07,.07),GREY=rgb(.6,.6,.6),PALE=rgb(.74,.74,.74),RULE=rgb(.35,.35,.35),TH=1.45; // TH: every teal rule on the Word-template invoices is about 1.45pt (measured off invoice 9149); the one grey hairline is under 'Prepared by'
  const credit=inv.kind==='credit',draft=!inv.invoice_number;
  const sets=new Map();
  // Anything the font has no glyph for would stop the PDF being made, so swap
  // the usual suspects and drop the rest.
  const clean=(s,f)=>{let set=sets.get(f);if(!set){set=new Set(f.getCharacterSet());sets.set(f,set);}
    return String(s==null?'':s).replace(/\t/g,' ').replace(/[→➜]/g,'>').replace(/‑/g,'-').replace(/ /g,' ').split('').filter(ch=>set.has(ch.codePointAt(0))).join('');};
  const wOf=(s,f,sz)=>f.widthOfTextAtSize(s,sz);
  let page=null;const pages=[];
  const text=(s,x,y,f,sz,o)=>{o=o||{};s=clean(s,f);if(!s)return 0;const w=wOf(s,f,sz);page.drawText(s,{x:o.right?x-w:x,y:H-y,size:sz,font:f,color:o.color||INK});return w;};
  const rule=(x1,y1,x2,y2,color,th)=>page.drawLine({start:{x:x1,y:H-y1},end:{x:x2,y:H-y2},thickness:th||.6,color:color||RULE});
  const wrap=(s,f,sz,max)=>{const out=[];String(s==null?'':s).replace(/\r/g,'').split('\n').forEach(par=>{par=clean(par,f);if(!par.trim()){out.push('');return;}
    let cur='';par.split(/ +/).forEach(word=>{const t=cur?cur+' '+word:word;if(wOf(t,f,sz)<=max||!cur){cur=t;while(wOf(cur,f,sz)>max&&cur.length>1){let k=cur.length-1;while(k>1&&wOf(cur.slice(0,k),f,sz)>max)k--;out.push(cur.slice(0,k));cur=cur.slice(k);}}else{out.push(cur);cur=word;}});out.push(cur);});
    while(out.length>1&&out[out.length-1]==='')out.pop();return out;};

  // Header, vertical title and small print: the same on every page.
  const chrome=()=>{
    page.drawImage(logo,{x:69,y:H-60.2,width:157,height:157*223/1434});
    const hs=7.4,hy=[43.4,54,64.6];
    CO.addr.forEach((l,k)=>text(l,262.4,hy[k],F.r,hs,{color:GREY}));
    text(CO.tel,386.8,hy[0],F.r,hs,{color:GREY});text(CO.email,386.8,hy[1],F.r,hs,{color:GREY});
    text(CO.web,480.2,hy[0],F.r,hs,{color:GREY});
    page.drawText(credit?'Credit note':'Invoice',{x:106.5,y:H-(credit?395:273),size:57,font:F.h,color:TEAL,rotate:degrees(90)});
    text(CO.small,70.8,816.4,F.r,6.9,{color:PALE});
    if(draft)page.drawText('DRAFT',{x:150,y:230,size:120,font:F.h,color:rgb(.93,.93,.93),rotate:degrees(52)});
  };
  const TOP1=334,TOPN=113,BOT=786,LIMIT=762,LEAD=13.6,GAP=13.4,XD=173.8,XA=520.8,XR=434;
  let colTop=TOP1,y=0;
  const closeColumn=to=>rule(XR+.6,colTop,XR+.6,to,TEAL,TH);
  const addPage=first=>{if(page)closeColumn(BOT);page=doc.addPage([W,H]);pages.push(page);chrome();colTop=first?TOP1:TOPN;y=first?375.2:124.2;};

  // ── Page 1: who it's to, the number box, the terms box ──
  addPage(true);
  let by=124.2;
  text(inv.bill_to_name||'',163,by,F.b,10);by+=LEAD;
  String(inv.bill_to_address||'').split('\n').map(s=>s.trim()).filter(Boolean).slice(0,7).forEach(l=>{text(l,163,by,F.r,10);by+=LEAD;});
  text(credit?'CREDIT NOTE':'INVOICE',330.9,193.4,F.h,11.5);
  rule(320.7,196.85,537.6,196.85,TEAL,TH);
  const no=draft?'Draft':(credit?'CR ':'')+inv.invoice_number;
  text(credit?'Credit note no.':'Invoice no.',330.9,208.4,F.r,10);text(no,534.9,208.4,F.r,10,{right:true});
  text(credit?'Credit note date':'Invoice date',330.9,222.5,F.r,10);text(billPdfLongDate(inv.invoice_date),534.9,222.5,F.r,10,{right:true});
  text(credit?'Credit':'To pay',330.9,236.6,F.b,10);text(billPdfMoney(inv.total),534.9,236.6,F.b,10,{right:true});
  rule(312.5,256.6,537.6,256.6,TEAL,TH);
  text('Prepared by',316.7,267.6,F.i,10);text(inv.prepared_by||'',534.2,267.6,F.b,10,{right:true});
  rule(312.5,271.75,537.6,271.75,rgb(.5,.5,.5),.5);
  if(!credit){text('Payment terms',316.7,282.2,F.i,10);text(inv.payment_terms||'',534.2,282.2,F.i,10,{right:true});text('(from date of invoice)',316.7,293.4,F.i,7.4);}
  text('DESCRIPTION',XD,347.6,F.h,11.5);text('AMOUNT',476.6,347.6,F.h,11.5);
  rule(168.6,351,524.3,351,TEAL,TH);

  // ── Lines ──
  let last=y-GAP-LEAD; // baseline of the last thing drawn in the table
  const item=(desc,amount,font)=>{
    const ls=wrap(desc,font,10,XR-XD-12);
    if(y+(ls.length-1)*LEAD>LIMIT&&y>(colTop===TOP1?375.2:124.2)+1)addPage(false);
    ls.forEach((l,k)=>{if(y>LIMIT)addPage(false);text(l,XD,y,font,10);if(k===0&&amount!=null)text(billPdfMoney(amount),XA,y,F.r,10,{right:true});last=y;y+=LEAD;});
    y+=GAP;
  };
  (lines||[]).forEach(l=>item(l.description||'',l.amount,F.r));
  if(inv.po_number)item('PO Number: '+inv.po_number,null,F.b);

  // ── Totals, registration lines, how to pay ──
  const pay=[];
  if(credit)pay.push('This credit note'+(inv.credit_ref?' relates to invoice '+inv.credit_ref:'')+'.');
  else if(inv.payment_method==='direct_debit')pay.push('Payment will be taken via Direct Debit');
  else{pay.push('Payment can be made via BACS or by cheque made out to '+CO.bank.name+'.','','BACS details','Name: '+CO.bank.name,'Sort code: '+CO.bank.sort,'Account number: '+CO.bank.acc);}
  const note=inv.footer_note?wrap(inv.footer_note,F.r,10,360):[];
  const need=41+28.2+68+(pay.length+(note.length?note.length+1:0))*LEAD;
  if(last+need>BOT+8){addPage(false);last=TOPN-17.5;}
  rule(168.6,last+17.5,524.3,last+17.5,TEAL,TH);
  let ty=last+41;
  [['Net',inv.net],['VAT',inv.vat],['Total',inv.total]].forEach(([k,v],n)=>{text(k,430.8,ty+n*14.1,F.r,10,{right:true});text(billPdfMoney(v),XA,ty+n*14.1,F.r,10,{right:true});});
  ty+=28.2;closeColumn(ty+5);
  text('VAT registration number: '+CO.vat,163,ty+12,F.i,10);
  text('Registered in England + Wales: '+CO.reg,163,ty+26,F.i,10);
  let py=ty+68;
  pay.forEach(l=>{text(l,163,py,l==='BACS details'?F.b:F.r,10);py+=LEAD;});
  if(note.length){py+=LEAD;note.forEach(l=>{text(l,163,py,F.r,10);py+=LEAD;});}
  if(pages.length>1)pages.forEach((p,k)=>{page=p;text('Page '+(k+1)+' of '+pages.length,524.3,816.4,F.r,6.9,{right:true,color:PALE});});
  doc.setTitle((credit?'Covase credit note ':'Covase invoice ')+no);doc.setAuthor(CO.name);doc.setCreator('ORBIS by Covase');
  return doc.save();
}

// ── Short-hire summary sheet (the spreadsheet that goes with a consolidated invoice) ──
// Same columns, headings, colours and live formulas as the workbook Simon has
// been building by hand, so the client sees no change.
async function billSummaryXlsx(inv,lines){
  await billLoadScript('js/vendor/exceljs.min.js');
  const wb=new ExcelJS.Workbook();wb.creator='ORBIS by Covase';
  const ws=wb.addWorksheet('Summary',{views:[{showGridLines:true}]});
  [3,25.4,29,20.2,21.1,9.1,17.9,11,26.8,16,10.6,14,10].forEach((w,k)=>ws.getColumn(k+1).width=w);
  const who=String(inv.bill_to_name||inv.customer||'').replace(/^the\s+/i,'');
  const no=inv.invoice_number?(inv.kind==='credit'?'CR ':'')+inv.invoice_number:'DRAFT';
  ws.getCell('B2').value=`${who} Short Hire Summary ${fmtUK(inv.invoice_date)||''} Invoice ${no}`.replace(/\s+/g,' ');
  ws.getCell('B2').font={name:'Calibri',size:18,bold:true};
  const heads=['Reg','Driver','From','To','Rate','Days on Hire','Charges','Charge type','VAT Status','VAT','Grand Total'];
  heads.forEach((h,k)=>{const c=ws.getRow(5).getCell(k+2);c.value=h;c.font={name:'Calibri',size:11,bold:true};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF03D3C6'}};});
  const GBP='"£"#,##0.00',DMY='dd/mm/yyyy';
  const dt=iso=>{if(!iso)return null;const p=String(iso).slice(0,10).split('-').map(Number);return new Date(Date.UTC(p[0],p[1]-1,p[2]));};
  const r2=n=>Math.round(n*100)/100;
  const status=l=>l.vat_code==='standard'?'Full':'Outside of scope';
  const put=(r,l,hire)=>{
    const m=l.meta||{},row=ws.getRow(r),amt=Number(l.amount)||0,vat=l.vat_code==='standard'?amt*(Number(l.vat_rate)||20)/100:0;
    row.getCell(3).value=m.driver||'';
    if(hire){
      row.getCell(2).value=m.reg||'';
      if(l.period_from){row.getCell(4).value=dt(l.period_from);row.getCell(4).numFmt=DMY;}
      if(l.period_to){row.getCell(5).value=dt(l.period_to);row.getCell(5).numFmt=DMY;}
      const calc=l.days!=null&&l.day_rate!=null&&Math.abs(r2(l.days*l.day_rate)-amt)<.005;
      if(l.day_rate!=null){row.getCell(6).value=Number(l.day_rate);row.getCell(6).numFmt=GBP;}
      if(l.days!=null)row.getCell(7).value=Number(l.days);
      row.getCell(8).value=calc?{formula:`F${r}*G${r}`,result:amt}:amt;
      row.getCell(9).value='Hire charge';
    }else{row.getCell(8).value=amt;row.getCell(9).value=m.supp_type||'';}
    row.getCell(8).numFmt=GBP;
    row.getCell(10).value=status(l);
    row.getCell(11).value={formula:`IF(J${r}="Full",H${r}*0.2,0)`,result:r2(vat)};row.getCell(11).numFmt=GBP;
    row.getCell(12).value={formula:`H${r}+K${r}`,result:r2(amt+vat)};row.getCell(12).numFmt=GBP;
    ['D','E','G'].forEach(c=>row.getCell(c).alignment={horizontal:'left'});
  };
  const hires=(lines||[]).filter(l=>l.line_type==='hire'),others=(lines||[]).filter(l=>l.line_type!=='hire');
  let r=6;
  ws.getCell('B'+r).value='Hire Charges';ws.getCell('B'+r).font={name:'Calibri',size:11,bold:true};r+=2;
  const first=r;
  hires.forEach(l=>{put(r,l,true);r++;});
  if(others.length){r++;ws.getCell('B'+r).value='Supplementary Charges';ws.getCell('B'+r).font={name:'Calibri',size:11,bold:true};r+=2;others.forEach(l=>{put(r,l,false);r++;});}
  const lastRow=Math.max(first,r-1);r++;
  const tot=ws.getRow(r),sum=c=>(lines||[]).reduce((s,l)=>{const a=Number(l.amount)||0,v=l.vat_code==='standard'?a*(Number(l.vat_rate)||20)/100:0;return s+(c==='H'?a:c==='K'?v:a+v);},0);
  ['H','K','L'].forEach(c=>{const cell=tot.getCell(c);cell.value={formula:`SUM(${c}${first}:${c}${lastRow})`,result:r2(sum(c))};cell.numFmt=GBP;cell.font={name:'Calibri',size:11,bold:true};cell.border={top:{style:'thin'}};});
  tot.getCell('M').value='Totals';tot.getCell('M').font={name:'Calibri',size:11,bold:true};
  if(inv.po_number){ws.getCell('B'+(r+2)).value='PO Number: '+inv.po_number;ws.getCell('B'+(r+2)).font={name:'Calibri',size:11,bold:true};}
  ws.eachRow(row=>row.eachCell(c=>{if(!c.font)c.font={name:'Calibri',size:11};}));
  return wb.xlsx.writeBuffer();
}

function billDownload(bytes,name,mime){
  const url=URL.createObjectURL(new Blob([bytes],{type:mime||'application/octet-stream'}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
