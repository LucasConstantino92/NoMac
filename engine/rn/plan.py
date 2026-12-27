# plan.py binario... : faz os simbolos importados serem procurados em todas as bibliotecas carregadas
import struct,sys
def uleb(b,i):
    r=s=0
    while True:
        c=b[i]; i+=1; r|=(c&127)<<s; s+=7
        if c<128: return r,i
def stream(b,o,n):
    i=o; e=o+n; q=0
    while i<e:
        c=b[i]; op=c&0xf0; j=i+1
        if op==0x10:
            if c&15: b[i]=0x3e; q+=1
        elif op==0x20:
            v,j=uleb(b,j); b[i:j]=b'\x3e'*(j-i); q+=1
        elif op==0x40: j=b.index(0,j)+1
        elif op in(0x60,0x70,0x80,0xa0): _,j=uleb(b,j)
        elif op==0xc0: _,j=uleb(b,j); _,j=uleb(b,j)
        i=j
    return q
for f in sys.argv[1:]:
    b=bytearray(open(f,'rb').read()); assert b[:4]==b'\xcf\xfa\xed\xfe',f
    p=32; q=0; info=False
    for _ in range(struct.unpack_from('<I',b,16)[0]):
        c,z=struct.unpack_from('<II',b,p)
        if c in(0x22,0x80000022):
            v=struct.unpack_from('<10I',b,p+8); info=True; q+=stream(b,v[2],v[3])+stream(b,v[6],v[7])   # weak bind nao tem ordinal
        elif c==0x80000034:
            h=struct.unpack_from('<I',b,p+8)[0]; imp,_,n,fmt=struct.unpack_from('<4I',b,h+8); assert fmt==1,fmt
            for k in range(n): b[h+imp+4*k]=0xfe; q+=1
        elif c==2:
            so,ns=struct.unpack_from('<II',b,p+8)
            for k in range(ns):
                o=so+16*k; t=b[o+4]
                if not t&0xe0 and t&0x0e==0 and t&1 and b[o+7]: b[o+7]=0xfe
        p+=z
    b=b.replace(b'_dispatch_queue_create\0',b'_nmspatch_queue_create\0')
    b=b.replace(b'_objc_allocateClassPair\0',b'_nmjc_allocateClassPair\0')
    open(f,'wb').write(b); print(f.rsplit('/',1)[1],'ajustes',q)
