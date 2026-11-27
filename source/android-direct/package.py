from pathlib import Path
import re, tempfile, subprocess, sys, shutil, zipfile, hashlib, os
src=Path(__file__).resolve().parent
sdk=Path(os.environ['ANDROID_HOME'])
tools=sdk/'build-tools/35.0.0'
platform=sdk/'platforms/android-35/android.jar'
key=Path(os.environ['PENGUIN_KEYSTORE'])
password=Path(os.environ['PENGUIN_PASSWORD_FILE'])
source=Path(sys.argv[1]).resolve()
deliver=Path(sys.argv[2]).resolve()
def run(*args, capture=False):
 return subprocess.run(list(map(str,args)),check=True, text=True, stdout=subprocess.PIPE if capture else None).stdout
with tempfile.TemporaryDirectory(dir=src) as folder:
 work=Path(folder)
 for sub in ('assets','generated','classes','dex'): (work/sub).mkdir()
 shutil.copyfile(source,work/'assets/index.html')
 digest=hashlib.sha256(source.read_bytes()).hexdigest()
 (work/'generated/BuildInfo.java').write_text('package dev.penguinpaths.uistudy; final class BuildInfo { static final String DIGEST="'+digest+'"; }')
 run(tools/'aapt2','compile','--dir',src/'res','-o',work/'resources.zip')
 run(tools/'aapt2','link','-I',platform,'--manifest',src/'AndroidManifest.xml','--java',work/'generated','-A',work/'assets','-o',work/'raw.apk',work/'resources.zip')
 run(shutil.which('javac') or 'javac','-encoding','UTF-8','-source','8','-target','8','-bootclasspath',os.pathsep.join(map(str,(tools/'core-lambda-stubs.jar',platform))),'-d',work/'classes',*sorted((src/'src').rglob('*.java')),*sorted((work/'generated').rglob('*.java')))
 run(tools/'d8','--release','--min-api','26','--lib',platform,'--output',work/'dex',*sorted((work/'classes').rglob('*.class')))
 with zipfile.ZipFile(work/'raw.apk','a') as apk:apk.write(work/'dex/classes.dex','classes.dex',zipfile.ZIP_DEFLATED)
 run(tools/'zipalign','-f','4',work/'raw.apk',work/'aligned.apk')
 run(tools/'apksigner','sign','--ks',key,'--ks-key-alias',os.environ['PENGUIN_KEY_ALIAS'],'--ks-pass','file:'+str(password),'--v4-signing-enabled','false','--out',work/'signed.apk',work/'aligned.apk')
 sign=run(tools/'apksigner','verify','--verbose','--print-certs',work/'signed.apk',capture=True)
 run(tools/'zipalign','-c','4',work/'signed.apk')
 assert re.search(r'^Verified using v[23] scheme [^:]*: true$',sign,re.MULTILINE),sign
 manifest=run(tools/'aapt','dump','badging',work/'signed.apk',capture=True)
 assert "package: name='dev.penguinpaths.uistudy'" in manifest and "application-label:'Penguin Paths'" in manifest,manifest
 signer = re.compile(r'^Signer #1 certificate SHA-256 digest: ([0-9a-f]+)$',re.MULTILINE)
 for baseline in [Path(v) for v in sys.argv[3:4]]:
  previous = run(tools/'apksigner','verify','--print-certs',baseline,capture=True)
  assert signer.search(sign).group(1) == signer.search(previous).group(1),baseline
 assert "versionCode='24' versionName='24.0'" in manifest,manifest
 assert re.findall(r"^uses-permission[^:]*: name='([^']+)'", manifest, re.MULTILINE)==['android.permission.INTERNET'],manifest
 print('\n'.join(line for line in manifest.splitlines() if line.startswith(('package:','sdkVersion:','targetSdkVersion:','application-label:', 'launchable-activity:'))))
 print('\n'.join(line for line in sign.splitlines() if line.startswith(('Verified using v2','Verified using v3','Signer #1 certificate SHA-256'))))
 current=source.read_bytes()
 with zipfile.ZipFile(work/'signed.apk') as apk:
  assert apk.testzip() is None
  inside=apk.read('assets/index.html')
  assert current==inside
  assert [x for x in apk.namelist() if x.startswith('assets/')]==['assets/index.html']
  print('embedded HTML',len(inside),'bytes, SHA-256',hashlib.sha256(inside).hexdigest())
 print('APK bytes', (work/'signed.apk').stat().st_size,'SHA-256',hashlib.sha256((work/'signed.apk').read_bytes()).hexdigest())
 deliver.parent.mkdir(parents=True,exist_ok=True)
 with tempfile.NamedTemporaryFile(dir=deliver.parent,delete=False) as w:
  with (work/'signed.apk').open('rb') as r:shutil.copyfileobj(r,w)
 Path(w.name).replace(deliver)
 print(deliver)
