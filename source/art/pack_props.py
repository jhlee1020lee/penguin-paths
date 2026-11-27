"""Pack Blender's transparent frames into the WebP images used by build.cjs."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image

frames=Path(sys.argv[1])
destination=Path(__file__).resolve().parent
size=224

def image_for(name):
    image=Image.open(frames/(name+'.png')).convert('RGBA').resize((size,size),Image.Resampling.LANCZOS)
    image.putalpha(image.getchannel('A').point(lambda v:0 if v<5 else v))
    y,x=np.mgrid[0:size,0:size]/size
    def shadow(cx,cy,rx,ry,amount):
        return amount*np.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2)*1.9)
    if name.startswith('gate-'):
        t=int(name[-2:])/10
        shade=shadow(.12,.70,.085,.055,.23)+shadow(.89,.70,.085,.055,.23)
        length=.305*(1-t*t*(3-2*t))
        for side in (-1,1):
            shade+=shadow(.50+side*(.345-length*.53),.65,max(.026,length*.82),.035,.17*(1-t))
    elif name.startswith('plate-'):
        shade=shadow(.52,.63,.415,.235,.28)
    elif name in ('tunnel','grain'):
        shade=shadow(.52,.64,.43,.22,.27)
    else:
        return image
    result=Image.new('RGBA',image.size,(28,61,69,0))
    result.putalpha(Image.fromarray(np.uint8(np.clip(shade*255,0,255))))
    return Image.alpha_composite(result,image)

def save(pic,name):
    pic.save(destination/(name+'.webp'),'WEBP',quality=88,method=6,alpha_quality=92)

for group,count,lo,hi in [('gate',11,'gate-closed','gate-open'),('plate',7,'plate-idle','plate-active')]:
    row=Image.new('RGBA',(size*count,size))
    for i in range(count):
        pic=image_for(f'{group}-{i:02}');row.paste(pic,(size*i,0))
        if i==0:save(pic,lo)
        if i==count-1:save(pic,hi)
    save(row,group+'-frames')
for original,packed in [('tunnel','tunnel-mouth'),('grain','grain')]:
    save(image_for(original),packed)
