"""Generate the original hardware plates. Run via Blender background (see README).
Coordinates use screen pixels, X right, Y down, Z toward the viewer.
"""
import bpy
import math, os, sys
from math import pi, sin, cos
from mathutils import Vector, Euler
from pathlib import Path

ARGS = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
FINAL = '--final' in ARGS
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / ('src/assets' if FINAL else '.work')
OUT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 48 if FINAL else 9
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 4
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Khronos PBR Neutral'
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'WEBP' if FINAL else 'PNG'
scene.render.image_settings.quality = 96
scene.render.image_settings.color_mode = 'RGBA'
scene.world = bpy.data.worlds.new('Studio')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.52,.56,.62,1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.53
if '--metal' in ARGS:
    addons=bpy.context.preferences.addons['cycles'].preferences
    addons.compute_device_type='METAL'
    addons.refresh_devices()
    if any(d.type=='METAL' for d in addons.devices):
        scene.cycles.device = 'GPU'
        for d in addons.devices: d.use = d.type=='METAL'

def color(h):
    return tuple(((int(h[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))+(1,)

def mat(name,h,rough=.5,metal=0,grain=None):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    tree=m.node_tree
    b=tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value=color(h)
    b.inputs['Roughness'].default_value=rough
    b.inputs['Metallic'].default_value=metal
    if grain:
        coord=tree.nodes.new('ShaderNodeTexCoord')
        tex=tree.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value=grain[0]
        tex.inputs['Detail'].default_value=2
        tree.links.new(coord.outputs['Object'],tex.inputs['Vector'])
        bump=tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value=grain[1]
        bump.inputs['Distance'].default_value=grain[2]
        tree.links.new(tex.outputs['Fac'],bump.inputs['Height'])
        tree.links.new(bump.outputs['Normal'],b.inputs['Normal'])
    return m

def v(x,y,z):return Vector((x,-y,z))
def add_mesh(name,vertices,faces,m,bev=0,loc=(0,0,0),smooth=True):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    obj.location=v(*loc)
    if m:obj.data.materials.append(m)
    if bev:bevel(obj,bev,smooth)
    return obj

def bevel(obj,width,smooth=True):
    b=obj.modifiers.new('Edge highlights','BEVEL')
    b.width=width
    b.segments=6 if FINAL else 4
    b.limit_method='ANGLE'
    b.angle_limit=0.45
    b.use_clamp_overlap=False
    b.harden_normals = True
    if smooth:
        for p in obj.data.polygons:p.use_smooth=True
        n=obj.modifiers.new('Surface normals','WEIGHTED_NORMAL')
        n.keep_sharp=True
    return obj

def rrect(w,h,r,steps=16,ends=None):
    # counter-clockwise mathematical perimeter
    out=[]
    for j,(dx,dy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        a=r if ends==None else ends[j]
        if a==0:
            out.append((dx*w/2,dy*h/2))
            continue
        for i in range(steps+1):
            theta=pi/2*(j+i/steps)
            out.append((dx*(w/2-a)+a*cos(theta),dy*(h/2-a)+a*sin(theta)))
    return out

def prism(name,xy,x,y,z,d,m,b=0):
    n=len(xy)
    verts=[(a,h,z1) for z1 in (-d,0) for a,h in xy]
    faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return add_mesh(name,verts,faces,m,b,loc=(x,y,z))

def box(x,y,z,w,h,d,m,r=0,b=0,ends=None):
    return prism('Block',rrect(w,h,r,ends=ends),x,y,z,d,m,b)
def rim(x,y,z,w,h,r,t,d,m,b=0):
    rings=[rrect(w,h,r),rrect(w-2*t,h-2*t,r-t)]
    n=len(rings[0])
    vs=[(a,h,Z) for Z in [-d,0] for ring in rings for a,h in ring]
    fs=[]
    for i in range(n):
        j=(i+1)%n
        fs.extend([(i,j,2*n+j,2*n+i),(n+j,n+i,3*n+i,3*n+j),
                   (2*n+i,2*n+j,3*n+j,3*n+i),(i,n+i,n+j,j)])
    return add_mesh('Rim',vs,fs,m,b,(x,y,z))

def round_part(x,y,z,r,d,m,b=0,n=96):
    return prism('Turned part',[(r*cos(i*2*pi/n),r*sin(i*2*pi/n)) for i in range(n)],x,y,z,d,m,b)

def rod(x,y,z,r,h,m,b=.7):
    o=round_part(x,y,z,r,h,m,b)
    o.rotation_euler.x=-pi/2
    return o

def cut(o,cutter):
    mod=o.modifiers.new('Mould','BOOLEAN')
    mod.operation='DIFFERENCE'
    mod.object=cutter
    mod.solver='EXACT'
    bpy.context.view_layer.objects.active=o
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter,do_unlink=True)

def light(x,y,z,w,h,power,c=(1,1,1),at=(340,310,0),name='Softbox'):
    data=bpy.data.lights.new(name,'AREA')
    data.shape='RECTANGLE';data.size=w;data.size_y=h
    data.energy=power*1e6;data.color=c
    o=bpy.data.objects.new(name,data)
    scene.collection.objects.link(o)
    o.location=v(x,y,z)
    o.rotation_euler=(v(*at)-o.location).to_track_quat('-Z','Y').to_euler()
    return o
def studio():
    scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.53
    light(-160,-420,840,920,440,11.4,(1,.958,.901))
    light(1010,180,500,270,620,2.3,(.9,.94,1))
    light(-15,620,260,130,500,.26,(1,.93,.82))
def render(name,W,H,x,y,scale=3):
    camera=bpy.data.cameras.new('Ortho')
    camera.type='ORTHO'
    camera.ortho_scale=max(W,H)
    camera.clip_start=1
    camera.clip_end=9000
    obj=bpy.data.objects.new('Camera',camera)
    scene.collection.objects.link(obj)
    obj.location=v(x,y,3000)
    scene.camera=obj
    scene.render.resolution_x=round(W*(scale if FINAL else 1.5))
    scene.render.resolution_y=round(H*(scale if FINAL else 1.5))
    scene.render.filepath=str(OUT/(name+('.webp' if FINAL else '.png')))
    bpy.ops.render.render(write_still=True)
def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

case=mat('Ceramic ABS','dddcd4',.38,.035,(1.25,.27,.27))
bottom=mat('Lower case','a4a196',.44,.085,(1.4,.21,.2))
rimgray=mat('Warm grey','878680',.49,.14)
black=mat('Rubber','141418',.61,0,(1.75,.35,.17))
charcoal=mat('Anodized','515256',.41,.44,(2.75,.19,.14))
dark=mat('Soft black','363739',.46,.14,(3.5,.24,.1))
nickel=mat('Nickel','b0afab',.29,.88,(4,.25,.065))
steel=mat('Brushed metal','82848a',.36,.83,(4.7,.4,.08))
chrome=mat('Chrome','dce0e6',.141,.97)
safety=mat('Vermilion','ff570c',.275,.02,(1.4,.12,.14))
safetyEdge=mat('Red underside','ae2603',.42)
yellow=mat('Enamel','ffb00a',.36,.12,(2.3,.18,.12))
void=mat('Black felt','060607',.86,.07)
lcd=mat('Reflective display','a8b09a',.28,.16)

def screw(x,y,z,r,theta):
    round_part(x,y,z+.22,r*1.15,2,rimgray,.18,48)
    round_part(x,y,z+.45,r*1.03,2,void,.18,48)
    o=round_part(x,y,z+1.1,r*.91,2.3,nickel,.42,48)
    slot=[(-.13,.61),(-.13,.24),(-.24,.13),(-.61,.13),(-.61,-.13),(-.24,-.13),(-.13,-.24),(-.13,-.61),(.13,-.61),(.13,-.24),(.24,-.13),(.61,-.13),(.61,.13),(.24,.13),(.13,.24),(.13,.61)]
    o=prism('Screw inset',[(a*r,b*r) for a,b in slot],x,y,z+1.22,.2,black,.054)
    o.rotation_euler.z=theta

def panel(outline,sockets):
    from mathutils.geometry import tessellate_polygon
    # A shared planar front with smooth, asymmetric fillets at the seam.
    def path(spec,partial,inner):
        x,y,w,h,radii,b=spec
        shift=b*(1-partial)*(-1 if inner else 1)
        pts=rrect(w-2*shift,h-2*shift,0,steps=20,ends=[r-shift for r in radii])
        return [Vector((x+a,-y+q,0)) for a,q in (reversed(pts) if inner else pts)]
    specs=[outline,*sockets]
    rings=[path(s,0,i>0) for i,s in enumerate(specs)]
    vs=sum(rings,[])
    fs=tessellate_polygon(rings)
    idx=0
    for i,s in enumerate(specs):
        n=len(rings[i])
        last=idx
        for j in range(1,10):
            a=j*pi/18
            pts=path(s,sin(a),i>0)
            depth=(1-cos(a))*s[-1]
            k=len(vs)
            vs.extend((p.x,p.y,-depth) for p in pts)
            fs.extend((last+q,k+q,k+(q+1)%n,last+(q+1)%n) for q in range(n))
            last=k
        k=len(vs)
        vs.extend((p.x,p.y,-18) for p in pts)
        fs.extend((last+q,k+q,k+(q+1)%n,last+(q+1)%n) for q in range(n))
        idx+=n
    o=add_mesh('Moulded face',vs,fs,case)
    for p in o.data.polygons:p.use_smooth=p.index>=len(sum(rings,[]))+len(rings)*2-4

def housing():
    studio()
    # Back and two injection-moulded halves
    box(340,319,-13,676,608,20,bottom,39,7.5)
    box(340,310,-8,678,614,12,dark,39,4)
    panel((340,227.25,680,454.5,(40,40,12,12),9),[(340,252,624,354,(23,)*4,5)])
    panel((340,536.5,680,160,(12,12,36,36),9),[(160,534,242,100,(13,)*4,4.5),(553,534,176,102,(18,)*4,4)])
    # Well and window seal
    rim(340,252,-3.4,634,364,29,13,11,charcoal,2)
    rim(340,252,-3,616,346,21,8,6,black,1.6)
    box(340,252,-9,608,340,4,dark,19,1)
    # LCD in inset graphite rubber
    box(160,534,-4,253,111,9,charcoal,17,4)
    box(160,534,-3,238,96,5,void,12,1)
    box(160,534,-2,228,86,4,lcd,8,1.8)
    # Switch cavity
    box(553,534,-4,186,112,8,steel,20,3.6)
    box(553,534,-2,177,103,8,black,18,2)
    box(553,534,-.7,170,96,4,void,14,1)
    # dial seat
    round_part(373,533,1,51.2,5,rimgray,.8,160)
    round_part(373,533,1.3,50.4,4,black,1,160)
    # Front panel
    for x in [26,654]:
        screw(x,31,0,6.1,x*2.3)
        screw(x,590,0,6.1,x*1.7)
    for x in [525,532,539,546,553,560,567,574]:
        box(x,39,.3,3.8,21,1,rimgray,1.86,.25)
        box(x,38.34,.55,3.06,20,1,black,1.52,.18)
    round_part(611,38.5,.6,18.8,3,rimgray,.5)
    round_part(611,38.5,1.2,17.82,2,black,.5)
    round_part(611,38.5,4.8,16,5,case,2.35)
    render('chassis',680,626,340,313)
    clear()

def keycap():
    studio()
    box(553,536,7,164,90,8,safetyEdge,13,2.8)
    box(553,529,15,164,89,14,safety,14,5.75)
    render('key',170,104,553,534,4)
    clear()

def dial():
    studio()
    x,y=373,533
    round_part(x,y,12,47,13,black,2.5,160)
    for i in range(88):
        a=2*pi*i/88
        o=box(x+46.5*cos(a),y+46.5*sin(a),14,4.15,2.35,15,charcoal,1,.79)
        o.rotation_euler.z=-a
    round_part(x,y,16,45,7,charcoal,2.2,160)
    round_part(x,y,16.2,42,3,black,.75,160)
    round_part(x,y,18,40.95,4,dark,1.3,160)
    render('dial',102,102,x,y,4)
    clear()

if 'shell' in ARGS:housing()
if 'key' in ARGS:keycap()
if 'dial' in ARGS:dial()
def machine_lights():
    # Vertical light cards for sharp banded reflections on cylindrical hardware
    light(-340,-220,260,130,920,2.7,(.97,.98,1),(260,130,0))
    light(860,110,150,50,800,1.35,(1,.93,.8),(240,135,0))
    light(180,-440,440,880,200,4.8,(1,.976,.953),(300,144,0))
    light(320,640,260,940,80,.85,(.84,.9,1),(300,144,0))
    light(560,100,840,84,1130,.89,(1,1,1),(300,144,0))
    for x in [-460,30,490,1050]:
        f=box(x,150,520,118,1100,2,void)
        f.visible_camera=False
        f.visible_shadow=False
    scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.16
def cap(x,y,z,rad,rev):
    for r,h,m,b in [(rad+4,3,black,.54),(rad+8,6,nickel,1.16),(rad+9,2,dark,.5),(rad+13,4,steel,.7)]:
        rod(x,y if rev==1 else y-h,z,r,h,m,b)
        y+=h*rev

def head():
    machine_lights()
    # The striker's rubber foot, steel anvil and replaceable marked fascia
    for x in [154,446]:
        cap(x,37,-36,24,1)
        for dx in [-43,43]:
            rod(x+dx,45,-32,6,7,steel,.78)
            rod(x+dx,50,-32,8,2,black,.26)
    box(300,91,-2,530,10,41,black,3,1.6)
    box(300,85,1,544,10,66,steel,2.4,1.64)
    box(300,86,1.3,542,1,1,dark,.22,.2)
    box(300,67,3,550,33,81,charcoal,5,2.16)
    box(300,67.6,3.5,546,28,1,dark,3,.44)
    # Individual pieces of enamel paint, cropped to the stripe
    box(300,67.5,4,490,23,1,black,1.2,.4)
    for i in range(13):
        x=74+i*36
        prism('Caution chevron',[(-16,-11.5),(1,-11.5),(16,11.5),(-1,11.5)],x,67.5,4.22,.4,yellow,.09)
    for x in [42,558]:
        screw(x,67.35,3.7,5.15,x/12)
    # Guide carriages wrap around the rails
    for x in [15.5,584.5]:
        rod(x,47,-16,12.6,42,steel,1.8)
        for y in [48,85]:
            rod(x,y,-16,13.4,3.3,dark,1.1)
        box(x,68,1,21,31,32,dark,3,1.5)
        box(x,68,1.2,15,23,1,black,1,.2)
        for y in [62,68,74]:
            box(x,y,1.3,10,2,1,charcoal,.8,.3)
    render('platen',600,62,300,66)
    clear()

def frame():
    machine_lights()
    for x in [15.5,584.5]:
        rod(x,-1,-21,8.45,331,chrome)
        for y in [-2,290]:
            rod(x,y,-21,14.5,26,steel,1)
            rod(x,y+3,-21,15,3,dark)
            rod(x,y+18,-21,15,5,dark)
        rod(x,24,-21,11.5,3,black)
        rod(x,287,-21,11.5,4,black)
    for x in [154,446]:
        cap(x,16,-36,24,-1)
    # Floor and anvil
    box(300,327,-18,604,23,50,charcoal,0,1.5)
    box(300,318,-6,604,9,32,steel,0,1.45)
    box(300,323,-5,604,3,12,black,0,.57)
    box(300,330,-4,604,11,44,dark,0,1.4)
    for x in [58,542]:
        screw(x,319,-6,2.6,x*.35)
    render('frame',600,330,300,165)
    clear()

if 'head' in ARGS:head()
if 'frame' in ARGS:frame()

def softened(points,amounts):
    # Fillet a convex outline. Input in clockwise screen order.
    path=[]
    for i,p in enumerate(points):
        a,b,c=[Vector(q) for q in (points[i-1],p,points[(i+1)%len(points)])]
        delta=amounts[i]
        v0=b+(a-b).normalized()*delta
        v1=b+(c-b).normalized()*delta
        for j in range(13):
            t=j/12
            v=v0*(1-t)**2+2*t*(1-t)*b+v1*t*t
            path.append((v.x,-v.y))
    return list(reversed(path))

def files():
    scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.57
    light(-120,-210,310,290,135,1.45,(1,.98,.94),(0,0,0))
    light(185,65,55,120,150,.17,(.88,.96,1),(0,0,0))
    light(0,-180,45,230,45,.24,(1,1,1),(0,0,0))
    light(-100,-160,185,300,150,.1,(1,1,1),(0,0,0))
    sheet=softened([(-42,-52),(16,-52),(42,-26),(42,52),(-42,52)],[9,3.5,3.5,9,9])
    fold=softened([(13.2,-54.4),(44.4,-23.2),(13.2,-23.2)],[6.25,6.25,8])
    page=prism('File',sheet,0,0,0,8,None,2.15)
    page.data.materials.append(case)
    flap=prism('Fold',fold,0,0,4.1,4.4,None,1.6)
    flap.data.materials.append(case)
    for name,base,highlight in [
        ('red','fa3a2a','ffc2a8'),
        ('blue','208aff','c2edff'),
        ('green','0eb87a','b4ffdf'),
        ('purple','9251fc','ebceff'),
        ('gold','ff9810','fff7b8'),
        ('gray','8d98a8','e7ecf3'),
    ]:
        m=mat(name,base,.285,.08,(2,.19,.14))
        # Pigment is slightly lighter near the folded edge
        t=m.node_tree
        uv=t.nodes.new('ShaderNodeTexCoord')
        split=t.nodes.new('ShaderNodeSeparateXYZ')
        t.links.new(uv.outputs['Generated'],split.inputs[0])
        ramp=t.nodes.new('ShaderNodeValToRGB')
        t.links.new(split.outputs['Y'],ramp.inputs[0])
        rgb=color(base)
        ramp.color_ramp.elements[0].color=tuple(0.68*x for x in rgb[:3])+(1,)
        ramp.color_ramp.elements[1].color=tuple(x*1.3+.09 for x in rgb[:3])+(1,)
        ramp.color_ramp.elements.new(.51).color=rgb
        t.links.new(ramp.outputs['Color'],t.nodes.get('Principled BSDF').inputs['Base Color'])
        page.data.materials[0]=m
        flap.data.materials[0]=mat(name+' fold',highlight,.27,.05)
        render(name,86,106,0,0,3)
    clear()
if 'pages' in ARGS:files()
def parcel():
    scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.54
    light(-220,-255,370,330,220,2.15,(1,.97,.9),(0,0,0))
    light(240,20,120,60,280,.22,(.95,.98,1),(0,0,0))
    light(0,-180,-155,290,145,.46,(1,.94,.78),(0,0,0))
    carton=mat('Cardboard','c68746',.6,0,(.85,.42,.5))
    edge=mat('Crease','87502b',.69)
    ink=mat('Ink','3e2413',.58)
    paper=mat('Stock','fff5da',.59,0,(1.3,.32,.3))
    tape=mat('Tape','e4a15b',.33,.07,(1.26,.17,.23))
    tooth=mat('Zipper teeth','c6c8ce',.29,.78)
    canvas=mat('Canvas','312921',.54,.02,(1.7,.3,.1))
    orange=mat('Warning label','fc5412',.35)
    def typeprint(s,x,y,z,size,m):
        font=bpy.data.curves.new('Label',type='FONT')
        font.body=s
        font.align_x='CENTER'
        font.align_y='CENTER'
        font.size=size
        font.offset=size*.024
        font.space_character=.94
        ob=bpy.data.objects.new('Emboss',font)
        scene.collection.objects.link(ob)
        ob.location=v(x,y,z)
        ob.data.materials.append(m)
        return ob
    box(0,0,48,152,106,96,carton,3.7,2.1)
    # Top flaps and packaging tape around the top seam
    for z in [-24,24]:
        box(0,-53,z+23.8,151.4,1.85,47.6,carton,.5,.56)
    box(0,-54.1,13,151,.5,26,tape,.1,.1)
    box(0,-54.5,.6,151,.15,1.2,edge)
    box(75.92,-37,13,.44,31,26,tape,.14,.09)
    box(75.96,45,13,.44,14,26,tape,.14,.09)
    # Embossed keep-upright sign on the side
    for z in [-9,9]:
        box(76.14,18,z+1.55,.3,23,3.1,ink)
        arrow=prism('Arrow',[(-6,0),(6,0),(0,10)],76.2,12,z,.4,ink)
        arrow.rotation_euler.y=pi/2
    box(76.14,35,16,.3,3,32,ink)
    # Shipping label
    box(20,1,48.55,85,66,1,paper,3,.29)
    typeprint('.ZIP',20,-7,48.63,33,black)
    box(20,-25,48.65,67,1.6,.18,black)
    x=-13
    i=0
    while x<53:
        width=[1,.7,2.4,1.55,.55,1,1,2.95,1][i%9]
        box(x,18,48.65,width,13,.17,black)
        x+=width+[.8,1.45,.6][i%3]
        i+=1
    # Canvas zipper and metal teeth
    x=-44
    box(x,-54.6,48,23,1.6,96,canvas,.56,.4)
    box(x,0,49.3,23,105,2,canvas,1,.62)
    box(x,0,49.6,10,105,.8,void,.2,.2)
    box(x,-55.2,48,10,.76,96,void,.2,.24)
    for a in [-1,1]:
        for n in range(20):
            box(x+a*9.2,n*5.1-48,49.5,.7,3.2,.4,tape,.32,.12)
        for n in range(13):
            box(x+a*2.6,7.65*n-48+a*1.9,51.2,6.6,3.4,2,tooth,.7,.58)
            box(x+a*2.6,-56.5,7.25*n-43+a*1.77,6.6,2,3.4,tooth,.68,.53)
    box(x,-27,54,19,22,4,tooth,4,1.5)
    box(x,-20,58,8,21,6,chrome,2.8,1.5)
    pull=box(x,2,61,16,36,4,tooth,5)
    cut(pull,box(x,8,70,8.5,12,27,None,2.3))
    bevel(pull,1.1)
    for q in range(3):
        box(x,-6+q*2.5,61.5,10,1,1,steel,.47,.25)
    # A maker's mark on the reverse doubles as a small surprise.
    box(0,-1,-48,103,70,.85,paper,3,.18)
    flag=mat('Green','038449',.48)
    for offset in (-10,10):
        box(offset,-19,-49,10,17,.35,flag,.3,.1)
    typeprint('MADE IN',0,-1,-49.2,10,ink).rotation_euler.y=pi
    typeprint('LAGOS',0,14,-49.2,21,black).rotation_euler.y=pi
    box(0,25,-49,73,1.35,.4,black)
    for y,width in [(-7,27),(0,19),(7,27)]:
        box(-76.12,y,width/2,.45,5,width,ink)
    # Parent all local parts, including the printed details, to one pose.
    group=bpy.data.objects.new('Package',None)
    scene.collection.objects.link(group)
    for o in list(scene.objects):
        if o.type in {'MESH','FONT'}:o.parent=group
    group.rotation_mode='YXZ'
    group.rotation_euler=(.32,-.39,0)
    render('parcel',204,176,0,0,3)
    if 'spin' in ARGS:
        (ROOT/'.work'/'spin').mkdir(parents=True,exist_ok=True)
        scene.cycles.samples=14
        scene.render.image_settings.file_format='PNG'
        scene.render.resolution_x=408
        scene.render.resolution_y=352
        for i in range(48):
            group.rotation_euler=(.32,-.39+i*pi/24,0)
            scene.render.filepath=str(ROOT/'.work'/'spin'/('%02d.png'%i))
            bpy.ops.render.render(write_still=True)
    clear()
if 'parcel' in ARGS:parcel()
