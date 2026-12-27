# traduz /tmp/queda.txt: endereco -> arquivo+deslocamento -> simbolo Mach-O (nm) ou ELF
import re,subprocess,sys,bisect,functools
t=open(sys.argv[1] if len(sys.argv)>1 else '/tmp/queda.txt').read().splitlines(); print(t[0]); m=[]
for l in t:
    q=re.match(r'([0-9a-f]+)-([0-9a-f]+) (\S+) (\S+) \S+ \d+\s*(.*)',l)
    if q: m.append((int(q[1],16),int(q[2],16),int(q[4],16),q[5],q[3]))
@functools.lru_cache(None)
def syms(f):
    o=subprocess.run(['llvm-nm-21','--defined-only','-n',f],capture_output=True,text=True).stdout or subprocess.run(['llvm-nm-21','-D','--defined-only','-n',f],capture_output=True,text=True).stdout
    r=[(int(x[0],16),x[2]) for x in (l.split(None,2) for l in o.splitlines()) if len(x)==3]; return [a for a,_ in r],[b for _,b in r]
def seg(f):
    o=subprocess.run(['llvm-objdump-21','--macho','--private-headers',f],capture_output=True,text=True).stdout
    return [(int(a,16),int(c),int(d)) for a,b,c,d in re.findall(r'cmd LC_SEGMENT_64.*?vmaddr (0x\w+).*?vmsize (0x\w+).*?fileoff (\d+).*?filesize (\d+)',o,re.S)]
seg=functools.lru_cache(None)(seg); n=0; ant=None
for l in t:
    if l[:2] not in('F ','S ','P '): continue
    a=int(l[2:],16); r=next((x for x in m if x[0]<=a<x[1]),None); s='?'
    if l[0]=='P' and (not r or 'x' not in r[4]): continue
    if r and r[3].startswith('/'):
        off=a-r[0]+r[2]; f=r[3]; g=seg(f); v=next((va+off-fo for va,fo,fs in g if fs and fo<=off<fo+fs),off)
        A,B=syms(f); k=bisect.bisect_right(A,v)-1; s=f.split('/')[-1]+' '+(B[k]+f' +{v-A[k]}' if k>=0 else hex(v))
    elif r and next((x for x in m[m.index(r):m.index(r)+9] if '/' in x[3]),None):
        # texto Mach-O: o arquivo aparece no trecho seguinte (LINKEDIT); base = inicio do __TEXT
        f=next(x for x in m[m.index(r):m.index(r)+9] if '/' in x[3])[3]; g=seg(f); v=a-r[0]+(min((x for x in g if x[2]),key=lambda x:x[1])[0] if g else 0)
        A,B=syms(f); k=bisect.bisect_right(A,v)-1; s=f.split('/')[-1]+' '+(B[k]+f' +{v-A[k]}' if k>=0 else hex(v))
    elif r: s=f'(anonimo {r[4]} base {r[0]:x}+{a-r[0]:x}) {r[3]}'
    if s!=ant: print(l[0],s[:230]); n+=1
    ant=s
    if n>45: break
