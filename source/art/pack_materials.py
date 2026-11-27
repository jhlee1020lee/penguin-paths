"""Pack the transparent 3D surface frames for the game."""
from pathlib import Path
from PIL import Image
import sys
root=Path(__file__).resolve().parent
frames=Path(sys.argv[1]) if len(sys.argv)>1 else root/'frames'
art=Path(sys.argv[2]) if len(sys.argv)>2 else root/'art'
art.mkdir(exist_ok=True,parents=True)
for name in ['glacier','basalt','shell','steel']:
    s=Image.open(frames/(name+'.png')).convert('RGBA').resize((256,256),Image.Resampling.LANCZOS)
    s.save(art/('material-'+name+'.webp'),'WEBP',quality=92,alpha_quality=100,method=6)
