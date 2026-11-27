"""Render optional directional surface samples with Blender 4 (transparent PNG).
blender -b -P render_materials.py -- /path/to/frames
"""
import bpy
from mathutils import Vector
from math import sin, cos, pi, exp
from pathlib import Path
import sys

output=Path(sys.argv[sys.argv.index('--')+1]);output.mkdir(exist_ok=True,parents=True)
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=42;scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED';scene.render.threads=4
scene.render.film_transparent=True
scene.render.resolution_x=scene.render.resolution_y=384
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX';scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=-.42
scene.world.use_nodes=True
world=scene.world.node_tree.nodes['Background']
world.inputs['Color'].default_value=(.73,.87,1,1);world.inputs['Strength'].default_value=.62

def aim(obj,target=(0,0,.06)):
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def setup():
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    bpy.ops.object.camera_add(location=(0,-2.05,8.1));cam=bpy.context.object
    cam.data.type='ORTHO';cam.data.ortho_scale=2.10;aim(cam);scene.camera=cam
    for p,energy,size,color in [((-2.8,1.5,5.5),390,3.0,(.9,.97,1)),((.5,-3.1,4),165,3.3,(1,.88,.76)),((2.7,2.4,2.8),240,2.2,(.66,.85,1))]:
        bpy.ops.object.light_add(type='AREA',location=p);light=bpy.context.object
        light.data.energy=energy;light.data.size=size;light.data.color=color;aim(light)

def srgb(c):
    def linear(v):return v/12.92 if v<.04045 else ((v+.055)/1.055)**2.4
    return tuple(linear(int(c[i:i+2],16)/255) for i in (0,2,4))+(1,)
def mat(name,c,rough=.4,metal=0):
    m=bpy.data.materials.new(name);m.use_nodes=True;p=m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value=srgb(c);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal
    return m
def finish(o,name,m,bevel=0):
    o.name=name;o.data.materials.append(m)
    if bevel:
        mod=o.modifiers.new('Rounded profile','BEVEL');mod.width=bevel;mod.segments=3
        mod=o.modifiers.new('Face normals','WEIGHTED_NORMAL');mod.keep_sharp=True
    return o
def mesh(name,vs,faces,m,bevel=0):
    data=bpy.data.meshes.new(name);data.from_pydata(vs,[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o)
    return finish(o,name,m,bevel)
def strip(name,rows,mats):
    n=len(rows[0]);vs=[v for row in rows for v in row]
    faces=[(i*n+j,(i+1)*n+j,(i+1)*n+j+1,i*n+j+1) for i in range(len(rows)-1) for j in range(n-1)]
    o=mesh(name,vs,faces,mats[0])
    for m in mats[1:]:o.data.materials.append(m)
    for i,p in enumerate(o.data.polygons):p.material_index=i%(n-1)
    return o
def box(name,xyz,dim,m,bev=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz);o=bpy.context.object
    o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,name,m,bev)
def cyl(name,xyz,r,h,m,bev=0,n=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=h,location=xyz)
    return finish(bpy.context.object,name,m,bev)
def line(name,pts,r,m):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.bevel_depth=r;data.bevel_resolution=2
    s=data.splines.new('POLY');s.points.add(len(pts)-1)
    for p,pt in zip(s.points,pts):p.co=(*pt,1)
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(m);return o
def render(name):
    scene.render.filepath=str(output/(name+'.png'));bpy.ops.render.render(write_still=True)

def ice():
    setup()
    # Only the carved faces render; the board's original ice shows between them.
    materials=[mat('Thin frost lip','BCECEF'),mat('Glacial blue','478FA8',.21),mat('Depth of the flute','2D748A',.27),
               mat('Refracted shelf','6ABBC8',.22),mat('Pale cut edge','EDFDF9',.20)]
    for j,(lo,hi,y,bow,w) in enumerate([(-.76,.85,.47,.07,.96),(-.93,.94,.02,.105,1.11),(-.81,.75,-.43,.063,.94)]):
        rows=[]
        for k in range(39):
            t=k/38;x=lo+(hi-lo)*t
            taper=(.025+.975*sin(pi*t)**.51)*w
            mid=y+bow*.67*sin(pi*t-.25)+.025*(t-.5)*(j-1)+.018*sin(1.4*pi*t+.7*j)
            cross=[(-.105,.025),(-.083,.015),(-.023,-.097),(.012,-.107),(.083,-.015),(.116,.029)]
            rows.append([(x,mid+dy*taper,z*taper) for dy,z in cross])
        strip('Carved glacial flute',rows,materials)
        # Slivers along the lip catch the light where the ice has been shaved away.
        for offset,length in [(5+j,7),(23-j,5),(30-j,3)]:
            a=rows[offset][5]; b=rows[offset+length][5]; c=rows[offset+1][5]
            mesh('Spalled frost',[(a[0],a[1]-.007,a[2]+.002),(b[0],b[1],b[2]+.005),(c[0]+.04,c[1]+.034,c[2]+.012)],[(0,1,2)],materials[-1])
        for k in [11,27]:
            x,y0,z=rows[k][0]
            mesh('Ice shaving',[(x-.1,y0-.027,z),(x+.065,y0-.024,z),(x-.026,y0-.04,z+.004)],[(0,1,2)],materials[0])
    frost=mat('Edge splinters','CBF2EF')
    for x,y in [(-.70,.63),(-.62,.66),(.67,-.58),(.75,.16),(-.70,-.22)]:
        mesh('Glint',[(x-.075,y,0),(x+.065,y+.019,0),(x+.021,y+.034,.016)],[(0,1,2)],frost)
    render('glacier')

def rock():
    setup()
    # One low, striated volcanic shelf. The bands share a continuous perimeter.
    base=mat('Basalt sidewall','363946',.75)
    vein=mat('Pale feldspar seam','A1A3A6',.67)
    trough=mat('Basalt fracture','383949',.88)
    bevel=mat('Sloping face','686B7A',.71)
    strata=[mat('Lava stratum '+str(i),c,.72) for i,c in enumerate(['606372','4D5367','676978','4C5262'])]
    grain=mat('Feldspar grain','BBBFC0',.65)
    lines=[(-.72,.092,strata[0])]
    for j,h in enumerate([-.39,-.01,.37]):
        lines.extend([(h-.079,.134,vein),(h-.039,.124,bevel),(h+.018,.071,trough),(h+.065,.132,strata[j+1])])
    lines.append((.72,.124,strata[-1]))
    left=[-.69,-.88,-.85,-.92,-.79];right=[.72,.93,.85,.94,.67]
    def edge(seq,t):
        v=max(0,min(3.999,t*4));k=int(v)
        return seq[k]+(seq[k+1]-seq[k])*(v-k)
    columns=[]
    for j,(y,z,m) in enumerate(lines):
        t=(y+.72)/1.44;lo=edge(left,t);hi=edge(right,t);row=[]
        for k in range(15):
            h=k/14;x=lo+(hi-lo)*h
            # Fold lines are angular and embedded in the face, with splintered ends.
            y2=y+(.048 if abs(y)<.71 else .026)*sin(7.4*h+1.45*t)+.017*sin(15*h-t)
            row.append((x,y2,z+.013*sin(10*h+1.16*t)+.009*t))
        columns.append(row)
    for j in range(len(lines)-1):
        hi=columns[j+1];lo=columns[j]
        for k in range(14):
            mesh('Stone stratum',[lo[k],lo[k+1],hi[k+1],hi[k]],[(0,1,2,3)],lines[j][2])
    outer=columns[0]+[c[-1] for c in columns[1:]]+list(reversed(columns[-1][:-1]))+[c[0] for c in reversed(columns[1:-1])]
    for j,a in enumerate(outer):
        b=outer[(j+1)%len(outer)]
        mesh('Chipped edge',[a,b,(b[0]*.967,b[1]*.97,.005),(a[0]*.967,a[1]*.97,.005)],[(0,1,2,3)],base)
    for j,x,h in [(0,-.52,.08),(1,.34,.09),(3,.52,.11)]:
        y=-.60+j*.34
        mesh('Feldspar inclusion',[(x-h,y,.158),(x+h*.62,y+.021,.158),(x+h,y+.031,.159),(x-.016,y+.032,.159)],[(0,1,2,3)],grain)
    render('basalt')

def shells():
    setup()
    palettes=[
        ('AC797D','DFAE99','F3D7AF','DFA9A5','AA898E'),
        ('A37583','D6A6B1','EDD7CB','E8D2B2','C0909C'),
        ('BA8A73','E2BD8C','E9C4AD','E8AC98','AE8794')]
    for j,(lo,hi,y) in enumerate([(-.86,.79,.47),(-.95,.94,0),(-.80,.86,-.47)]):
        colors=palettes[j];ms=[mat('Nacre band '+str(j)+' '+str(i),c,.22,.27) for i,c in enumerate(colors)]
        for m in ms:
            p=m.node_tree.nodes['Principled BSDF']
            p.inputs['Coat Weight'].default_value=.38
            if 'Thin Film Thickness' in p.inputs:p.inputs['Thin Film Thickness'].default_value=385
        rows=[];striae=[[] for _ in range(3)]
        for k in range(35):
            t=k/34;x=lo+(hi-lo)*t
            if j==1:t=1-t
            w=.003+.205*(sin(pi*t)**.52)*(.72+.51*t)
            yy=y+.043*sin(pi*(t+.1))+.016*sin(t*pi*2)
            cross=[(-1,.015),(-.73,.055),(-.29,.13),(.17,.165),(.65,.094),(1,.021)]
            rows.append([(x,yy+w*dy,z*(w/.202)) for dy,z in cross])
            for h,(dy,z) in enumerate([(-.25,.14),(.14,.178),(.68,.098)]):
                striae[h].append((x,yy+w*dy,z*(w/.202)))
        strip('Razor shell',rows,ms)
        for h,pts in enumerate(striae):line('Lengthwise fluting',pts[2:-2],.008 if h!=1 else .013,ms[1 if h==0 else 2])
        # Layered growth bands curl around one tapered end.
        for k in [24,26,28,30,32]:
            row=rows[k if j!=1 else 34-k]
            pts=[(x-.081*sin(pi*h/5)*(1 if j!=1 else -1),yy,z+.006) for h,(x,yy,z) in enumerate(row)]
            line('Growth ring',pts,.008,ms[0])
    render('shell')

def steel():
    setup();frame=mat('Oxidised rim','3C5965',.41,.56);face=mat('Blue steel','869DA5',.34,.65)
    slot=mat('Channel recess','283E46',.44,.45);lip=mat('Exposed metal','C3D8D9',.23,.79)
    brass=mat('Bronze fastener','D99E5E',.28,.72)
    # Pressed rectangular plate with clipped corners and a recessed outer rim.
    boundary=[(-.80,-.76),(.80,-.76),(.94,-.59),(.94,.60),(.79,.76),(-.80,.76),(-.94,.61),(-.94,-.59)]
    for z,h,s,m in [(0,.078,1,frame),(.071,.052,.96,face)]:
        vs=[(x*s,y*s,z+dz) for dz in [0,h] for x,y in boundary]
        mesh('Stamped plate',vs,[tuple(reversed(range(8))),tuple(range(8,16))]+[(i,(i+1)%8,(i+1)%8+8,i+8) for i in range(8)],m,.025)
    for y in [-.40,0,.40]:
        notch=box('Pressed track',(0,y,.128),(1.52,.204,.026),slot,.09)
        inset=box('Dished runner',(0,y-.014,.147),(1.34,.061,.025),frame,.023)
        box('Polished leading lip',(0,y+.076,.153),(1.35,.049,.041),lip,.019)
    for x in [-.76,.76]:
        for y in [-.58,.58]:
            cyl('Countersunk recess',(x,y,.128),.068,.019,slot,.006)
            cyl('Slotted fastener',(x,y,.143),.052,.023,brass,.009)
            o=box('Machined slot',(x,y,.157),(.066,.013,.005),slot,.004);o.rotation_euler.z=.59
    render('steel')
ice();rock();shells();steel()
