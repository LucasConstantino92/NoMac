import struct,sys
s,d=sys.argv[1:]; b=open(s,'rb').read()
if b[:4]==b'\xca\xfe\xba\xbe':
    for i in range(struct.unpack('>I',b[4:8])[0]):
        c,_,o,n,_=struct.unpack('>5I',b[8+20*i:28+20*i])
        if c==0x01000007: b=b[o:o+n]; break
    else: sys.exit('sem x86_64')
open(d,'wb').write(b)
