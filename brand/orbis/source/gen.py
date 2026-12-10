import sys,re,base64,io,os
sys.path.insert(0,os.path.dirname(__file__))
from ttf import TTF,path,mix
from PIL import Image
F='/mnt/skills/examples/canvas-design/canvas-fonts/'
R=TTF(F+'Outfit-Regular.ttf');B=TTF(F+'Outfit-Bold.ttf');T=1/3   # 400 -> 700, one third = weight 500 (as used on screen)
INDIGO='#242254';TEAL='#03d3c6';WHITE='#ffffff';LIME='#a7eb52'
mark=open('mark.svg').read()
inner=re.sub(r'^<svg[^>]*>|</svg>$','',mark.strip())
def mark_inner(light):
    s=inner
    if light:s=s.replace('stroke="#fff"','stroke="%s"'%INDIGO).replace('"#ffffff"','"%s"'%INDIGO)
    return s
def text_paths(txt,x,base,size,weight_t=T,spacing=0):
    sc=size/1000;out=[]
    for ch in txt:
        g=R.cmap[ord(ch)];c=mix(R.glyph(g),B.glyph(B.cmap[ord(ch)]),weight_t)
        out.append(path(c,x,base,sc));x+=(R.adv(g)+(B.adv(g)-R.adv(g))*weight_t)*sc+spacing
    return ''.join(out),x-spacing
def logo_png(white):
    im=Image.open('/home/user/covase-tools/img/covase-logo.png').convert('RGBA')
    if white:
        a=im.split()[3];im=Image.new('RGBA',im.size,(255,255,255,255));im.putalpha(a)
    b=io.BytesIO();im.save(b,'PNG',optimize=True);return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode(),im.size
FS=100;M=8
def wordmark(light,by=False,bg=None,pad=None):
    ink=INDIGO if light else WHITE
    Ox=43;base=100;Oy=base-37;S=86;k=.386*S/20   # same proportions as the sign-in screen
    o=f'<g transform="translate({Ox-32*k:.3f} {Oy-32*k:.3f}) scale({k:.4f})">{mark_inner(light)}</g>'
    d,xe=text_paths('RBIS',S+3,base,FS,spacing=.04*FS)
    parts=[o,f'<path fill="{ink}" d="{d}"/>']
    left=Ox-25.6*k;right=xe;top=Oy-25.6*k;bottom=base+2
    if by:
        y0=base+2+18.75;h=31.25;cy=y0+h/2;bsz=23.4
        bd,bx=text_paths('by',left,cy+bsz*.5*.5,bsz,weight_t=0)
        href,(w0,h0)=logo_png(not light);lw=h*w0/h0
        op='.66' if not light else '.75'
        parts.append(f'<path fill="{ink}" fill-opacity="{op}" d="{bd}"/>')
        parts.append(f'<image href="{href}" x="{bx+15.6:.2f}" y="{y0:.2f}" width="{lw:.2f}" height="{h:.2f}"/>')
        right=max(right,bx+15.6+lw);bottom=y0+h
    m=pad if pad is not None else M
    x0,y0_,w,h=left-m,top-m,right-left+2*m,bottom-top+2*m
    bgr=f'<rect x="{x0:.2f}" y="{y0_:.2f}" width="{w:.2f}" height="{h:.2f}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.2f} {y0_:.2f} {w:.2f} {h:.2f}">{bgr}{"".join(parts)}</svg>',w/h
def o_svg(light,tile=False,circle=False):
    s=mark_inner(light)
    if tile:return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="{INDIGO}"/>{s}</svg>'
    if circle:return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="{INDIGO}"/>{s}</svg>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="5.6 5.6 52.8 52.8">{s}</svg>'
out=sys.argv[1];os.makedirs(out,exist_ok=True);ratios={}
def W(n,svg):open(f'{out}/{n}.svg','w').write(svg)
for n,(svg,r) in {'orbis-logo-white':wordmark(False),'orbis-logo-indigo':wordmark(True),
   'orbis-logo-on-indigo':wordmark(False,bg=INDIGO,pad=40),
   'orbis-by-covase-white':wordmark(False,by=True),'orbis-by-covase-indigo':wordmark(True,by=True),
   'orbis-by-covase-on-indigo':wordmark(False,by=True,bg=INDIGO,pad=40)}.items():W(n,svg);ratios[n]=r
W('orbis-o-white',o_svg(False));W('orbis-o-indigo',o_svg(True));W('orbis-o-app-icon',o_svg(False,tile=True));W('orbis-o-social-square',o_svg(False,circle=True))
print(ratios)
