"""Render the animated gate, pressure pedal, tunnel and wood with Blender 4.x.
Run blender -b -t 4 -P render_props.py -- /path/to/frames
"""
import bpy
from mathutils import Vector
from pathlib import Path
from math import sin, cos, pi, atan2
import random
import sys

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0])
out.mkdir(parents=True, exist_ok=True)
only = set(args[1:]) or {'gate', 'plate', 'tunnel', 'grain', 'fracture'}
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 28
scene.cycles.use_denoising = False
scene.cycles.transparent_max_bounces = 5
scene.render.threads_mode = 'FIXED'
scene.render.threads = 4
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 256
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -.32
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (.71,.82,.93,1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .56

def linear(n):
    v = n / 255
    return v / 12.92 if v <= .04045 else ((v+.055)/1.055)**2.4

def rgba(code):
    return tuple(linear(int(code[i:i+2],16)) for i in (0,2,4))+(1,)

def material(name, color, metal=0, rough=.38, clipped=False):
    m=bpy.data.materials.new(name);m.use_nodes=True
    tree=m.node_tree
    p=tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=rgba(color)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    if clipped:
        # The cast gate posts are hollow. Sliding slats disappear inside either housing.
        g=tree.nodes.new('ShaderNodeNewGeometry')
        xyz=tree.nodes.new('ShaderNodeSeparateXYZ')
        ab=tree.nodes.new('ShaderNodeMath');ab.operation='ABSOLUTE'
        cut=tree.nodes.new('ShaderNodeMath');cut.operation='GREATER_THAN';cut.inputs[1].default_value=.875
        trans=tree.nodes.new('ShaderNodeBsdfTransparent');mix=tree.nodes.new('ShaderNodeMixShader')
        for start,end in [(g.outputs['Position'],xyz.inputs[0]),(xyz.outputs['X'],ab.inputs[0]),(ab.outputs[0],cut.inputs[0]),
                          (cut.outputs[0],mix.inputs[0]),(p.outputs[0],mix.inputs[1]),(trans.outputs[0],mix.inputs[2]),
                          (mix.outputs[0],tree.nodes['Material Output'].inputs[0])]:tree.links.new(start,end)
    return m

def setup(look=(0,0,.34),camera=(0,-5.1,5.0),scale=2.33):
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
    def aim(obj,target):obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.object.camera_add(location=camera)
    cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=scale;aim(cam,look);scene.camera=cam
    for loc,energy,size,col in [((-3,-4,6),420,4,(1,.90,.79)),((3,-2,4),180,3.5,(.76,.9,1)),((.5,3,4.5),350,3,(.73,.91,1))]:
        bpy.ops.object.light_add(type='AREA',location=loc)
        light=bpy.context.object;light.data.energy=energy;light.data.shape='DISK';light.data.size=size;light.data.color=col;aim(light,look)

def finish(o,name,mat,bevel=0):
    o.name=name;o.data.materials.append(mat)
    if bevel>0:
        mod=o.modifiers.new('Rounded edges','BEVEL');mod.width=bevel;mod.segments=4
        mod=o.modifiers.new('Face normals','WEIGHTED_NORMAL');mod.keep_sharp=True
    return o

def box(name,loc,dim,mat,bevel=.032):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    ob=bpy.context.object;ob.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(ob,name,mat,bevel)

def disc(name,loc,r,depth,mat,bevel=.018,sides=64):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides,radius=r,depth=depth,location=loc)
    return finish(bpy.context.object,name,mat,bevel)

def beam(name,p,q,depth,height,mat,bevel=.014):
    v=Vector(q)-Vector(p);o=box(name,(Vector(p)+Vector(q))*.5,(v.length,depth,height),mat,bevel)
    o.rotation_euler.y=-atan2(v.z,v.x);return o

def polygon(name,points,faces,mat,bevel=0):
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(points,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj)
    return finish(obj,name,mat,bevel)

def ring(name,xy,z,major,minor,mat):
    bpy.ops.mesh.primitive_torus_add(location=(*xy,z),major_segments=64,minor_segments=12,major_radius=major,minor_radius=minor)
    o=bpy.context.object
    for f in o.data.polygons:f.use_smooth=True
    return finish(o,name,mat)

def curve(name,points,width,mat):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.resolution_u=8;data.bevel_depth=width;data.bevel_resolution=2
    part=data.splines.new('BEZIER');part.bezier_points.add(len(points)-1)
    for p,loc in zip(part.bezier_points,points):
        p.co=loc;p.handle_left_type=p.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o);o.data.materials.append(mat)
    return o

def save(name):
    scene.render.filepath=str(out/(name+'.png'));bpy.ops.render.render(write_still=True)

iron=material('Midnight enamel','224450',.38)
trim=material('Steel blue','537883',.48)
brass=material('Cast brass','D39446',.48)
cream=material('Snow highlights','E0F4F2',.03,.48)
nearblack=material('Recess','12313C',.1)
mint=material('Lit glass','38F3B7',.12,.21)
amber=material('Amber glass','E89234',.2,.28)
lit=mint.node_tree.nodes.get('Principled BSDF')
lit.inputs['Emission Color'].default_value=rgba('35FBC2');lit.inputs['Emission Strength'].default_value=.95

if 'gate' in only:
    setup(look=(0,0,.49),camera=(0,-5.8,4.5))
    moving=[]
    woods=[material('Lacquered cedar '+str(i),color,.13,.34,True) for i,color in enumerate(['D46F32','E9893F','C96932','EBA150'])]
    strap=material('Gate brace','FFCC78',.28,.33,True)
    blackstrap=material('Latch steel','354956',.55,.32,True)
    bolt=material('Latch bolts','F5CC83',.65,.26,True)
    lamps=[]
    for side in (-1,1):
        x=.91*side
        box('Foot',(x,0,.08),(.38,.63,.16),iron,.065)
        box('Foundation seam',(x,0,.17),(.33,.54,.09),trim,.035)
        box('Winch housing',(x,.025,.53),(.284,.47,.75),iron,.055)
        box('Brass collar',(x,.025,.69),(.30,.50,.10),brass,.017)
        box('Canopy',(x,.025,.91),(.34,.56,.17),trim,.054)
        box('Frost cap',(x,.035,1.0),(.31,.50,.078),cream,.033)
        box('Lamp bezel',(x,-.226,.49),(.166,.038,.22),nearblack,.028)
        lamps.append(box('Signal lamp',(x,-.252,.49),(.10,.028,.145),amber,.026))
        for j in range(4):
            xx=side*(.113+j*.21);z=.54+.048*cos(j)
            moving.append((side,box('Shutter slat',(xx,.015,z),(.215,.225,.85+.08*cos(j*.7)),woods[j],.023)))
        for z in (.24,.85):
            moving.append((side,box('Cross rail',(side*.431,-.118,z),(.83,.10,.065),blackstrap,.013)))
        # A diagonal brace and a split latch make a closed pair recognizable at phone size.
        moving.append((side,beam('Diagonal brace',(side*.066,-.184,.325),(side*.791,-.184,.702),.056,.091,strap)))
        moving.append((side,box('Split latch',(side*.064,-.182,.542),(.102,.09,.18),blackstrap,.017)))
        for loc in [(side*.072,-.24,.55),(side*.75,-.218,.69)]:
            moving.append((side,box('Rivet',loc,(.041,.031,.045),bolt,.012)))
    rest=[o.location.x for _,o in moving]
    for i in range(11):
        t=i/10;e=t*t*(3-2*t)
        for (side,obj),x in zip(moving,rest):obj.location.x=x+side*.91*e
        for o in lamps:o.data.materials[0]=mint if i>=6 else amber
        save('gate-%02d'%i)

if 'plate' in only:
    setup(look=(0,0,.24),camera=(0,-5.3,5.3),scale=2.30)
    disc('Socket foot',(0,0,.07),.94,.14,iron,.035)
    disc('Housing',(0,0,.145),.90,.09,trim)
    disc('Gasket',(0,0,.20),.785,.065,nearblack)
    ring('Brass rim',(0,0),.205,.84,.040,brass)
    band=ring('Socket light',(0,0),.211,.75,.032,nearblack)
    disc('Rubber bellows',(0,0,.255),.52,.14,nearblack,.015)
    for zz in (.265,.310,.355):ring('Bellows fold',(0,0),zz,.50,.027,iron)
    piston=disc('Pressure pedal',(0,0,.438),.669,.202,brass,.045)
    cap=disc('Rubber tread',(0,0,.553),.588,.045,material('Ochre rubber','CF7727',.045,.55),.018)
    moving=[piston,cap]
    inner=ring('Pedal bevel',(0,0),.574,.53,.015,material('Rim glint','F4BD6A',.28))
    moving.append(inner)
    footmark=material('Stamped webbed feet','794A2A',.08,.6)
    for side in (-1,1):
        outline=[(-.02,-.19),(-.10,-.11),(-.162,.13),(-.059,.087),(0,.21),(.059,.087),(.162,.13),(.088,-.11),(.02,-.19)]
        obj=polygon('Penguin tread',[(x+side*.212,y,.578) for x,y in outline],[tuple(range(len(outline)))],footmark)
        moving.append(obj)
    lamps=[]
    for angle in [pi/4,3*pi/4,5*pi/4,7*pi/4]:
        forrad=(.846*cos(angle),.846*sin(angle))
        disc('Lamp bezel',(*forrad,.23),.088,.056,nearblack,.014,24)
        lamps.append(disc('Indicator',(*forrad,.263),.061,.028,amber,.009,24))
    rest=[o.location.z for o in moving]
    for i in range(7):
        t=i/6
        for o,z in zip(moving,rest):o.location.z=z-.317*t
        for o in lamps:o.data.materials[0]=mint if i>=3 else amber
        band.data.materials[0]=mint if i>=3 else nearblack
        save('plate-%02d'%i)

if 'tunnel' in only:
    setup(look=(0,.02,.28),camera=(0,-6.0,4.8),scale=2.23)
    ice=[material('Carved ice '+str(i),c,.12,.31) for i,c in enumerate(['5CBCCF','A9E8ED','268BB4','86D4E2','3AA8C6'])]
    innermat=material('Blue passage','143B68',.11,.32)
    # An opening cut into a short vault, with a visible floor running into the mouth.
    box('Floor', (0,.00,.065),(1.50,1.10,.12),ice[2],.10)
    for i in range(9):
        lo=i*pi/9+.012;hi=(i+1)*pi/9-.012
        pts=[(r*cos(a),y,.095+r*sin(a)) for y in [-.42,.48] for r,a in [(.57,lo),(.85,lo),(.85,hi),(.57,hi)]]
        faces=[(0,1,2,3),(7,6,5,4),(4,5,1,0),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
        polygon('Ice arch stone',pts,faces,ice[[3,0,2,4,1,0,3,4,2][i]],.024)
    back=[(-.59,.43,.075),(.59,.43,.075)]+[(.61*cos(a*pi/14),.43,.09+.61*sin(a*pi/14)) for a in range(15)]
    polygon('Far passage',back,[tuple(range(len(back)))],innermat)
    box('Icy passage floor',(0,-.03,.141),(1.1,.91,.035),ice[2],.015)
    for side in [-1,1]:
        curve('Passage edge',[(side*.39,-.47,.16),(side*.33,-.08,.159),(side*.25,.32,.16)],.022,ice[1])
    crystal=material('Twin sapphire beacon','247EBB',.32,.22)
    for side in [-1,1]:
        bpy.ops.mesh.primitive_cone_add(vertices=5,radius1=.098,radius2=.029,depth=.22,location=(side*.70,-.34,.66))
        finish(bpy.context.object,'Mouth beacon',crystal,.014)
    save('tunnel')

if 'grain' in only:
    setup(look=(0,0,.1),camera=(0,-2.9,7.8),scale=2.25)
    woods=[material('Driftwood '+str(j),v,.035,.58) for j,v in enumerate(['BB7F4C','D49558','AD7044','D19C68'])]
    for i,m in enumerate(woods):
        tree=m.node_tree;bs=tree.nodes['Principled BSDF']
        geom=tree.nodes.new('ShaderNodeNewGeometry');stretch=tree.nodes.new('ShaderNodeVectorMath');stretch.operation='MULTIPLY'
        stretch.inputs[1].default_value=(1.4,13,8)
        noise=tree.nodes.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=2.1
        noise.inputs['Detail'].default_value=3.2;noise.inputs['Distortion'].default_value=.48
        tone=tree.nodes.new('ShaderNodeValToRGB');tone.color_ramp.elements[0].position=.22;tone.color_ramp.elements[0].color=rgba('72482E')
        tone.color_ramp.elements[1].position=.80;tone.color_ramp.elements[1].color=rgba('DBAD74')
        tone.color_ramp.elements.new(.52+i*.015).color=rgba('AC7246')
        bump=tree.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=.19;bump.inputs['Distance'].default_value=.024
        for a,b in [(geom.outputs['Position'],stretch.inputs[0]),(stretch.outputs[0],noise.inputs['Vector']),(noise.outputs['Fac'],tone.inputs[0]),(tone.outputs[0],bs.inputs['Base Color']),
                    (noise.outputs['Fac'],bump.inputs['Height']),(bump.outputs[0],bs.inputs['Normal'])]:tree.links.new(a,b)
    cut=material('Carved channels','724B37',.02,.55)
    warm=material('Wood lip','EDBD87',.05,.55)
    rng=random.Random(56)
    for j in range(3):
        y=(j-1)*.54
        o=box('Parallel timber',((j%2)*.035-.02,y,.12),(1.86-.06*(j%2),.51,.22),woods[j],.088)
        for k in [-1,1]:
            pts=[(x,y+k*.104+rng.uniform(-.023,.023),.229) for x in [-.81,-.50,-.16,.13,.45,.82]]
            curve('Long groove',pts,.018,cut)
            curve('Raised wood fibre',[(x,yy+.023,z-.005) for x,yy,z in pts],.010,warm)
    save('grain')

if 'fracture' in only:
    setup(look=(0,0,.09),camera=(0,-1.35,6.5),scale=2.14)
    edge=[(-.88,.50),(-.72,.81),(-.34,.88),(.025,.80),(.46,.90),(.83,.66),(.90,.22),(.79,-.12),
          (.90,-.59),(.52,-.84),(.13,-.81),(-.24,-.90),(-.71,-.79),(-.91,-.37),(-.8,-.04)]
    blue=material('Deep inner water','125672',.12,.25)
    dark=material('Water in the fracture','103C50',.03,.47)
    wall=material('Fracture wall','75CFD9',.12,.32)
    shell=material('Frosted edge','CFF3ED',.05,.44)
    surface=[material('Ice facet '+str(i),c,.13,.4) for i,c in enumerate(['A6DEDC','B2E4E0','9DD9DC','AFE1DE','A1DADD'])]
    def flat(name,xy,z,mat):
        return polygon(name,[(x,y,z) for x,y in xy],[tuple(reversed(range(len(xy))))],mat)
    water=flat('Deep pool',edge,.025,dark)
    hub=(.04,-.08);stops=[0,3,6,9,12];paths=[]
    wiggles=[(.10,-.025),(-.086,.045),(.015,.085),(-.068,-.035),(-.09,.075)]
    for i,slot in enumerate(stops):
        dest=edge[slot];dx,dy=dest[0]-hub[0],dest[1]-hub[1];wx,wy=wiggles[i]
        paths.append([hub,(hub[0]+dx*.32+wx,hub[1]+dy*.32+wy),(hub[0]+dx*.59-wx*.55,hub[1]+dy*.59-wy*.55),dest])
    plates=[]
    for i,j in enumerate(stops):
        k=stops[(i+1)%5];outer=(edge+edge)[j+1:(k if k>j else k+len(edge))+1]
        poly=paths[i]+outer+list(reversed(paths[(i+1)%5][1:-1]))
        cx=sum(x for x,y in poly)/len(poly);cy=sum(y for x,y in poly)/len(poly)
        # Leave a visible seam between facets even on a six-column phone board.
        pts=[(cx+.86*(x-cx),cy+.86*(y-cy)) for x,y in poly];n=len(pts)
        vertices=[(x,y,z) for z in [.035,.127+i*.008] for x,y in pts]
        obj=polygon('Cracked slab',vertices,[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[(a,(a+1)%n,(a+1)%n+n,a+n) for a in range(n)],surface[i],.009)
        plates.append(obj)
    save('crack')
    for o in plates:o.hide_render=True
    water.data.materials[0]=blue
    for i,(x,y) in enumerate(edge):
        xx,yy=edge[(i+1)%len(edge)]
        polygon('Sheared edge',[(x,y,.14),(xx,yy,.14),(xx*.91,yy*.91,.032),(x*.91,y*.91,.032)],[(0,1,2,3)],wall if i%3 else surface[2])
        polygon('Snow lip',[(x*1.035,y*1.035,.141),(xx*1.035,yy*1.035,.141),(xx*.987,yy*.987,.141),(x*.987,y*.987,.141)],[(0,1,2,3)],shell)
    shine=material('Water reflections','68B2BB',.18,.26)
    for x,y,size in [(-.30,.39,.32),(.39,-.29,.19),(-.45,-.41,.12)]:
        curve('Short ripple',[(x-size*.5,y,.032),(x,y+.018,.032),(x+size*.5,y+.01,.032)],.012,shine)
    for x,y,s,turn in [(-.5,.58,.18,.3),(.61,-.46,.12,-.5)]:
        chip=box('Floating ice chip',(x,y,.047),(s,s*.54,.038),surface[3],.019);chip.rotation_euler.z=turn
    save('hole')
