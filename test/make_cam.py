"""Fake webcam: 8 s empty room, then a person for 8 s. The exposure drops 8% when they step in."""
import subprocess, math, random, numpy as np
from PIL import Image, ImageDraw, ImageFilter
W,H=1280,720; random.seed(4); rng=np.random.default_rng(1)
room=Image.new('RGB',(W,H)); d=ImageDraw.Draw(room)
for x in range(W): d.line((x,0,x,H),fill=(int(196-40*x/W),int(188-36*x/W),int(176-30*x/W)))
d.rectangle((70,80,350,430),fill=(120,96,74)); d.rectangle((84,94,336,416),fill=(196,220,236)); d.rectangle((206,94,214,416),fill=(120,96,74))
for s in range(3):
    y=120+s*140; x=880
    while x<1200:
        w=random.randint(14,34); h=random.randint(80,112)
        d.rectangle((x,y+118-h,x+w,y+118),fill=tuple(random.randint(50,190) for _ in range(3))); x+=w+3
    d.rectangle((860,y+118,1220,y+130),fill=(104,78,56))
d.rectangle((0,600,W,H),fill=(92,74,60)); room=room.filter(ImageFilter.GaussianBlur(1.6))
P=Image.new('RGBA',(900,900)); p=ImageDraw.Draw(P)
p.ellipse((110,470,790,1300),fill=(38,72,120)); p.rectangle((395,400,505,540),fill=(176,122,92))
p.ellipse((300,90,600,470),fill=(48,34,30)); p.ellipse((325,130,575,465),fill=(200,146,112))
p.chord((315,100,585,300),180,360,fill=(48,34,30))
for x in (390,482): p.ellipse((x,270,x+30,288),fill=(250,250,250)); p.ellipse((x+9,270,x+23,288),fill=(40,28,24))
p.arc((400,330,500,400),20,160,fill=(130,60,60),width=7); p.polygon([(395,500),(505,500),(450,580)],fill=(230,232,236))
P=P.filter(ImageFilter.GaussianBlur(1.2))
f=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','30','-i','-','-c:v','mjpeg','-q:v','3','-pix_fmt','yuvj420p','cam.mjpeg'],stdin=subprocess.PIPE)
base=np.asarray(room,np.float32)
noise=[rng.normal(0,4,(H,W,1)).astype(np.float32) for _ in range(8)]
for i in range(480):
    t=i/30; a=base
    if t>=8:
        im=room.copy(); im.paste(P,(int(190+14*math.sin(t*1.3)),int(H-690+6*math.sin(t*2.1))),P); a=np.asarray(im,np.float32)*.92
    f.stdin.write(np.clip(a+noise[i%8],0,255).astype(np.uint8).tobytes())
f.stdin.close(); f.wait()
