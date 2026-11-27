"""Draw the thin-ice overlay and its horizontal filmstrip using the game's actual ice.

Run from the source tree: python art/render_fracture.py
Dependencies: Pillow, NumPy and SciPy. Stable coordinates keep standing ice,
each separating sheet, and the final waterline registered to the same cell.
"""
from pathlib import Path
import base64
import io
import re
import sys
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter


SIZE = 192
S = SIZE * 3
N = 15
DST = Path(__file__).resolve().parent
source = Path(sys.argv[1]) if len(sys.argv) > 1 else DST.parent / 'js' / 'campaign.js'
encoded = re.search(r'"ice_plain":"data:image/[^;]+;base64,([^"]+)"', source.read_text())[1]
base = Image.open(io.BytesIO(base64.b64decode(encoded))).convert('RGBA').resize((S, S), Image.Resampling.LANCZOS)

# Shoreline and the tree of joints. Several independent points on the primary
# seam branch into differently sized sheets, like a natural shear fracture.
rim = [( .085,.704),(.112,.621),(.087,.542),(.113,.453),(.101,.382),(.166,.267),
       (.211,.239),(.246,.151),(.351,.165),(.430,.119),(.536,.138),(.628,.105),
       (.705,.145),(.773,.130),(.826,.217),(.814,.278),(.870,.362),(.856,.421),
       (.906,.522),(.875,.620),(.912,.693),(.826,.734),(.789,.807),(.681,.819),
       (.610,.889),(.512,.867),(.447,.901),(.331,.856),(.275,.870),(.227,.803),
       (.156,.793)]
main = [rim[0],(.165,.678),(.207,.610),(.312,.590),(.361,.535),(.447,.515),
        (.477,.434),(.558,.407),(.591,.331),(.653,.306),(.668,.244),(.729,.213),rim[13]]
top = [rim[5],(.209,.300),(.245,.306),(.264,.365),(.324,.380),(.350,.446),(.403,.450),main[5]]
right = [main[7],(.611,.427),(.645,.487),(.712,.482),(.752,.546),(.811,.557),rim[19]]
bottom = [main[3],(.360,.631),(.380,.680),(.443,.688),(.462,.755),(.520,.760),(.550,.824),rim[24]]
sheets = [
    rim[:6]+top[1:]+main[4::-1],
    rim[5:14]+main[-2:4:-1]+top[-2::-1],
    rim[13:20]+right[-2::-1]+main[8:],
    rim[19:25]+bottom[-2::-1]+main[4:8]+right[1:],
    rim[24:]+[rim[0]]+main[1:4]+bottom[1:],
]
branches = [
    [main[2],(.194,.567),(.204,.542),(.182,.510)],
    [main[9],(.624,.264),(.627,.238),(.603,.210)],
    [top[3],(.221,.377),(.197,.363),(.153,.370)],
    [right[4],(.757,.506),(.797,.470),(.802,.446)],
    [bottom[4],(.425,.774),(.404,.824),(.371,.840)],
]
y,x = np.mgrid[:S,:S] / S
rng = np.random.default_rng(431)
grain = gaussian_filter(rng.normal(size=(S,S)), 1.6)
cloud = gaussian_filter(rng.normal(size=(S,S)), S*.025)
cloud /= np.std(cloud)

def smooth(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)

def point(p):
    return (round(p[0]*S),round(p[1]*S))

def mask(poly):
    plane=Image.new('L',(S,S))
    ImageDraw.Draw(plane).polygon([point(p) for p in poly],fill=255)
    return plane

def blend(scene, layer):
    scene.alpha_composite(layer)

def masked(layer, matte):
    img=layer.copy()
    img.putalpha(Image.fromarray((np.array(matte,dtype='float32') * np.array(layer.getchannel('A'))/255).astype('uint8')))
    return img

def bounded(rgb):
    return np.clip(rgb, 0, 255).astype('uint8')

def texture(rgb, alpha):
    return Image.fromarray(np.dstack((bounded(rgb),bounded(alpha))), 'RGBA')

def varied_line(draw, points, width, color, weights, offset=(0.,0.)):
    # Continuous, tapering strokes with bevelled bends; a strong center remains
    # visible on a five- or six-column board.
    xy=np.array(points)+offset
    for j,(a,b) in enumerate(zip(xy,xy[1:])):
        v=b-a
        normal=np.array([-v[1],v[0]])/np.linalg.norm(v)
        ra=weights[j]*width/2
        rb=weights[j+1]*width/2
        quad=[a+ra*normal,b+rb*normal,b-rb*normal,a-ra*normal]
        draw.polygon([point(p) for p in quad],fill=color)
        if j:
            draw.ellipse([point(a-ra),point(a+ra)],fill=color)

def crack_overlay():
    scene=Image.new('RGBA',(S,S))
    specs=[(main,.025,[.08,.48,.69,.84,1,.92,.97,.91,.87,.71,.58,.34,.03])]
    for path,width,at_tip in [(top,.016,True),(right,.017,False),(bottom,.019,False)]:
        weights=np.linspace(.02,.93,len(path)) if at_tip else np.linspace(.93,.02,len(path))
        specs.append((path,width,weights))
    for path in branches:
        specs.append((path,.0085,np.linspace(.83,.03,len(path))))
    for color,w,offset in [((69,151,161,95),2.0,(.0008,.0035)),
                            ((229,251,248,232),1.4,(.0028,.0048)),
                            ((68,150,159,233),1.13,(-.0006,-.0008)),
                            ((30,101,116,238),.69,(-.0011,-.0018))]:
        layer=Image.new('RGBA',(S,S))
        draw=ImageDraw.Draw(layer)
        for path,width,weights in specs:
            varied_line(draw,path,width*w,color,weights,offset)
        blend(scene,layer)
    return scene

boundary=mask(rim)
inside=np.asarray(boundary)>0
edge=distance_transform_edt(inside)/S
base_rgb=np.asarray(base.convert('RGB'),dtype=float)
cracks=crack_overlay()
unbroken=Image.alpha_composite(base,cracks)
def ocean(t):
    depth=smooth(edge/.125)
    tint=np.array([61.,158.,167.])*(1-depth[:,:,None])+np.array([22.,97.,115.])*depth[:,:,None]
    # Reflected sky and broad, low-contrast, refracted light below the surface.
    glint=4*np.cos(8*x+3*y) + 2.4*cloud + 1.2*np.sin(47*y+5*np.sin(9*x))
    gleam=(np.maximum(0,np.sin(39*y+5*np.sin(10*x)+5*x)-.899)*29)*(.35+.65*(1-depth))
    rgb=tint+(glint+gleam+grain*3)[:,:,None]*np.array([.62,1,1.08])
    # A short irregular cut face sits between the light surface and deep water.
    dtop=.013+.025*(1-y)+.009*np.sin(14*x+4*y)
    wall=edge<dtop
    front=np.clip(edge / np.maximum(.001,dtop),0,1)
    strata=np.sin(front*13.5+1.3*cloud)*.5+.5
    icy=np.array([77,161,173])+(1-front[:,:,None])*np.array([62.,47.,35.]) + cloud[:,:,None]*3
    icy+=np.maximum(0,strata-.64)[:,:,None]*np.array([24.,20.,15.])
    rgb=np.where(wall[:,:,None],icy,rgb)
    rgb-=12*np.exp(-((edge-dtop-.012)/.016)**2)[:,:,None]
    lip=(edge<(.006 + .0025*np.sin(11*x-4*y)))[:,:,None]
    rgb=np.where(lip,base_rgb*.47+np.array([213,249,241])*.53,rgb)
    water=texture(rgb,inside*255)
    embellish=Image.new('RGBA',(S,S));d=ImageDraw.Draw(embellish)
    for u,v,length,opacity in [(.30,.33,.09,63),(.62,.27,.08,38),(.63,.66,.125,52),(.30,.70,.060,52),(.59,.75,.060,45)]:
        p=[(u-length/2,v+.003),(u-length*.18,v-.002),(u+.01,v+.0008),(u+length/2,v-.003)]
        varied_line(d,p,.005,(173,226,221,opacity),[.12,.85,.7,.05])
    # Small remnant chips on the water, with lit fronts and narrow submerged edges.
    for u,v,w,h,angle in [(.28,.29,.103,.038,-.46),(.73,.72,.078,.032,-.27),(.66,.74,.029,.015,.47)]:
        ca,sa=np.cos(angle),np.sin(angle)
        poly=[(u+a*w*ca-b*h*sa,v+a*w*sa+b*h*ca) for a,b in [(-.53,-.23),(.10,-.57),(.56,-.19),(.27,.45),(-.36,.48)]]
        d.polygon([point((a,b+.011)) for a,b in poly],fill=(25,100,122,190))
        d.polygon([point((a,b+.005)) for a,b in poly],fill=(114,190,195,245))
        d.polygon([point(p) for p in poly],fill=(201,235,228,250))
        d.line([point(p) for p in poly[:3]],fill=(235,250,238,245),width=max(1,round(.004*S)))
    if t<1:
        embellish.putalpha(embellish.getchannel('A').point(lambda a:int(a*smooth((t-.46)/.54))))
    blend(water,embellish)
    return water

def render(t):
    if t==0:return cracks.copy()
    if t==1:return ocean(1)
    water=ocean(t)
    # Pillow maps each projected sheet back to the original surface texture.
    # Taking all samples before displacement keeps the fracture continuous.
    configs=[(-.032,.027,-.35,.64,.00),(.032,-.025,.31,.58,.10),
             (.048,.032,.48,.72,.04),(.030,.053,-.28,.72,.12),(-.050,.029,.45,.56,.05)]
    surface_texture=Image.blend(unbroken,base,.93*float(smooth(t/.58)))
    for poly,(dx,dy,turn,tilt,delay) in zip(sheets,configs):
        phase=float(np.clip((t-.015-delay*.25)/(.90-delay*.25),0,1))
        k=float(smooth(phase))
        center=np.mean(np.array(poly[:-1]),axis=0)
        angle=turn*k;ca,sa=np.cos(angle),np.sin(angle)
        # The leading edge drops first, then the sheet tips away into the water.
        matrix=np.array([[ca,-sa*.86],[sa*.75,ca*(1-tilt*k)]])*(1-.14*k)
        target=center+[dx*k,dy*k+.116*k*k]
        transformed=[target+matrix@(np.asarray(p)-center) for p in poly]
        thickness=.018*min(1,k*11)*(1-.84*k)
        edge_shape=mask([(a,b+thickness) for a,b in transformed])
        edge_img=Image.new('RGBA',(S,S),(85,164,175,0));edge_img.putalpha(edge_shape)
        top_mask=mask(transformed)
        inverse=np.linalg.inv(matrix)
        origin=S*(center-inverse@target)
        a,b,c,d=inverse.ravel()
        surface=surface_texture.transform((S,S),Image.Transform.AFFINE,(a,b,origin[0],c,d,origin[1]),Image.Resampling.BICUBIC)
        color=np.asarray(surface.convert('RGB'),dtype=float)
        submerged=float(smooth((phase-.32)/.65))
        color=(1-submerged*.88)*color+submerged*.88*np.array([38,112,129])
        color+=(1-submerged)*k*15*np.array([-.7,-.18,.18])
        blend(edge_img,texture(color,top_mask))
        # Roll the sheet below a moving waterline rather than fading it in place.
        progress=float(smooth((phase-.46)/.50))
        norm=(y-center[1])*.30 + (x-center[0])*dx*2
        fade=1-smooth((progress-.22+norm)/.70)
        visible=Image.fromarray(bounded(np.asarray(edge_img.getchannel('A'))*fade*inside))
        edge_img.putalpha(visible)
        blend(water,edge_img)
    # Delicate ripples follow displacement, settling back to a quiet opening.
    wave=Image.new('RGBA',(S,S));d=ImageDraw.Draw(wave)
    for u,v,delay,span in [(.47,.50,.19,.33),(.67,.36,.28,.23),(.33,.69,.37,.21)]:
        p=(t-delay)/(.96-delay)
        if not 0<p<1:continue
        radius=.025+span*p
        opacity=int(105*np.sin(np.pi*p))
        r=[point((u-radius,v-radius*.35)),point((u+radius,v+radius*.35))]
        d.arc(r,15,101,fill=(193,238,231,opacity),width=max(1,round(S*.006*(1-.4*p))))
        d.arc(r,168,236,fill=(189,235,230,int(opacity*.72)),width=max(1,round(S*.004)))
    blend(water,masked(wave,boundary))
    return water

def save(layer,path):
    layer.save(path,format='WEBP',quality=93,method=6,alpha_quality=100,exact=True)

def main_job():
    frames=[render(i/(N-1)).resize((SIZE,SIZE),Image.Resampling.LANCZOS) for i in range(N)]
    film=Image.new('RGBA',(SIZE*N,SIZE))
    for i,frame in enumerate(frames):film.paste(frame,(SIZE*i,0))
    save(frames[0],DST/'crack.webp')
    save(frames[-1],DST/'hole.webp')
    save(film,DST/'fracture-frames.webp')

if __name__=='__main__':main_job()
