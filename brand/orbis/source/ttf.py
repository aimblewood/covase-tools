import struct
class TTF:
    def __init__(s,path):
        d=s.d=open(path,'rb').read();n=struct.unpack('>H',d[4:6])[0];s.t={}
        for i in range(n):
            tag,_,off,ln=struct.unpack('>4sIII',d[12+16*i:28+16*i]);s.t[tag.decode()]=(off,ln)
        h=s.t['head'][0];s.upm=struct.unpack('>H',d[h+18:h+20])[0];s.locfmt=struct.unpack('>h',d[h+50:h+52])[0]
        hh=s.t['hhea'][0];s.nh=struct.unpack('>H',d[hh+34:hh+36])[0];s.asc,s.desc=struct.unpack('>hh',d[hh+4:hh+8])
        s.cmap=s._cmap()
    def _cmap(s):
        d=s.d;o=s.t['cmap'][0];n=struct.unpack('>H',d[o+2:o+4])[0]
        for i in range(n):
            pid,eid,off=struct.unpack('>HHI',d[o+4+8*i:o+12+8*i]);so=o+off;fmt=struct.unpack('>H',d[so:so+2])[0]
            if fmt==4:
                seg=struct.unpack('>H',d[so+6:so+8])[0]//2;e=so+14;m={}
                ends=struct.unpack('>%dH'%seg,d[e:e+2*seg]);st=struct.unpack('>%dH'%seg,d[e+2*seg+2:e+4*seg+2])
                dl=struct.unpack('>%dh'%seg,d[e+4*seg+2:e+6*seg+2]);ro_off=e+6*seg+2;ro=struct.unpack('>%dH'%seg,d[ro_off:ro_off+2*seg])
                for k in range(seg):
                    for c in range(st[k],min(ends[k],0x2000)+1):
                        if ro[k]==0:g=(c+dl[k])&0xffff
                        else:
                            a=ro_off+2*k+ro[k]+2*(c-st[k]);g=struct.unpack('>H',d[a:a+2])[0]
                            if g:g=(g+dl[k])&0xffff
                        m[c]=g
                return m
    def adv(s,g):
        o=s.t['hmtx'][0];g=min(g,s.nh-1);return struct.unpack('>H',s.d[o+4*g:o+4*g+2])[0]
    def glyph(s,g):
        d=s.d;lo=s.t['loca'][0]
        if s.locfmt==0:a,b=[2*x for x in struct.unpack('>HH',d[lo+2*g:lo+2*g+4])]
        else:a,b=struct.unpack('>II',d[lo+4*g:lo+4*g+8])
        if a==b:return []
        o=s.t['glyf'][0]+a;nc=struct.unpack('>h',d[o:o+2])[0];assert nc>=0,'composite'
        ends=struct.unpack('>%dH'%nc,d[o+10:o+10+2*nc]);np_=ends[-1]+1;p=o+10+2*nc
        il=struct.unpack('>H',d[p:p+2])[0];p+=2+il;fl=[]
        while len(fl)<np_:
            f=d[p];p+=1;fl.append(f)
            if f&8:r=d[p];p+=1;fl+= [f]*r
        def coords(sh,same):
            nonlocal p;v=0;out=[]
            for f in fl:
                if f&sh:dv=d[p];p+=1;v+=dv if f&same else -dv
                elif not f&same:v+=struct.unpack('>h',d[p:p+2])[0];p+=2
                out.append(v)
            return out
        xs=coords(2,16);ys=coords(4,32);pts=[(xs[i],ys[i],fl[i]&1) for i in range(np_)]
        cs=[];st=0
        for e in ends:cs.append(pts[st:e+1]);st=e+1
        return cs
def path(contours,ox,oy,sc):
    """contours in font units (y up) -> SVG path, origin ox,oy (baseline), scale sc"""
    P=lambda x,y:f"{ox+x*sc:.2f} {oy-y*sc:.2f}";out=[]
    for c in contours:
        n=len(c)
        # start on an on-curve point
        k=next((i for i in range(n) if c[i][2]),None)
        if k is None:
            a,b=c[0],c[1];start=((a[0]+b[0])/2,(a[1]+b[1])/2,1);c=[start]+c[1:]+c[:1];k=0
        c=c[k:]+c[:k];out.append('M'+P(c[0][0],c[0][1]));i=1;n=len(c)
        while i<=n:
            q=c[i%n]
            if q[2]:out.append('L'+P(q[0],q[1]));i+=1
            else:
                r=c[(i+1)%n]
                if r[2]:out.append('Q'+P(q[0],q[1])+' '+P(r[0],r[1]));i+=2
                else:mx,my=(q[0]+r[0])/2,(q[1]+r[1])/2;out.append('Q'+P(q[0],q[1])+' '+P(mx,my));c[i%n]=(mx,my,1);i+=1
        out.append('Z')
    return ''.join(out)
def mix(a,b,t):
    assert len(a)==len(b)
    r=[]
    for ca,cb in zip(a,b):
        assert len(ca)==len(cb) and all(p[2]==q[2] for p,q in zip(ca,cb))
        r.append([(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]) for p,q in zip(ca,cb)])
    return r
