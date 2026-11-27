"""Verify the iOS source distribution with Python 3. Run Apple-native tests separately in Xcode."""
import hashlib
import json
from pathlib import Path
import plistlib
import re
import struct
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]

def check(predicate, message):
    if not predicate:
        raise ValueError(message)

def main():
    html = ROOT/'PenguinPaths/index.html'
    expected = (ROOT/'Configuration/game.sha256').read_text().split()[0]
    digest = hashlib.sha256(html.read_bytes()).hexdigest()
    check(digest == expected, 'Bundled game does not match the frozen v24 store asset')
    text=html.read_text()
    check(text.count('globalThis.PENGUIN_DISTRIBUTION = "store"')==1 and
          'globalThis.PenguinAdPreview =' not in text and 'PuhingStoreReply' in text and 'PENGUIN_STAGE_TEST' in text,
          'Wrong web distribution')
    projects=sorted(ROOT.glob('*.xcodeproj'))
    check(len(projects)==2,'Expected standalone and Google test-ad projects')
    for project in projects:
        pb=(project/'project.pbxproj').read_text()
        ads='TestAds' in project.name
        for filename in ['App.swift','StoreCoordinator.swift','InterstitialController.swift','GameHostTests.swift','StoreTests.swift',
                         'index.html','Info.plist','Assets.xcassets','PrivacyInfo.xcprivacy','LocalProducts.storekit']:
            check('"path" = "'+filename+'";' in pb, 'Project is missing '+filename)
        check(pb.count('"isa" = "PBXNativeTarget";')==2, 'App or tests target missing')
        check(pb.count('"isa" = "XCRemoteSwiftPackageReference";')==(2 if ads else 0), 'SDK packages mismatch')
        check(('"12.14.0"' in pb and '"3.1.0"' in pb)==ads,'SDK version mismatch')
        ids=set(re.findall(r'^\s*"([A-F0-9]{24})" = \{',pb,re.M))
        for use in re.findall(r'"([A-F0-9]{24})"[,;]',pb):
            check(use in ids, 'Unresolved Xcode object '+use)
        schemes=list((project/'xcshareddata/xcschemes').glob('*.xcscheme'))
        check(len(schemes)==2, 'Expected local and Release schemes')
        for scheme in schemes:
            sc=ET.parse(scheme).getroot();launch=sc.find('LaunchAction')
            for build in sc.iter('BuildableReference'):
                check(build.get('BlueprintIdentifier') in ids and build.get('ReferencedContainer')=='container:'+project.name,
                      'Unresolved scheme target')
            catalog=launch.find('StoreKitConfigurationFileReference')
            check((catalog is not None)==(launch.get('buildConfiguration')=='Debug'),'Release must omit local StoreKit')
            if catalog is not None:
                path=(project/'xcshareddata'/catalog.get('identifier')).resolve()
                check(path==(ROOT/'Configuration/LocalProducts.storekit').resolve() and path.is_file(),'Local StoreKit path is wrong')
    product=json.loads((ROOT/'Configuration/LocalProducts.storekit').read_text())['products'][0]
    check(product['type']=='NonConsumable' and product['productID']=='test.penguinpaths.removeads','Local test product mismatch')
    debug=(ROOT/'Configuration/Debug.xcconfig').read_text()
    release=(ROOT/'Configuration/Release.xcconfig').read_text()
    check('PUHING_REMOVE_ADS_PRODUCT = '+product['productID'] in debug and re.search(r'^PUHING_REMOVE_ADS_PRODUCT =\s*$',release,re.M),
          'Missing local configuration or unexpected Release product')
    check('PUHING_ADS_ENABLED = NO' in (ROOT/'Configuration/GoogleTest-Release.xcconfig').read_text(),'Ads enabled in Release')
    check('ca-app-pub-3940256099942544/4411468910' in (ROOT/'Configuration/GoogleTest-Debug.xcconfig').read_text(),'Missing public test unit')
    for plist in [ROOT/'PenguinPaths/Info.plist',ROOT/'Configuration/GoogleTest-Info.plist',ROOT/'PenguinPaths/PrivacyInfo.xcprivacy']:
        plistlib.loads(plist.read_bytes())
    icon=(ROOT/'PenguinPaths/Assets.xcassets/AppIcon.appiconset/AppIcon.png').read_bytes()
    check(icon.startswith(b'\x89PNG') and struct.unpack('>II',icon[16:24])==(1024,1024) and icon[25]==2,'Icon must be opaque 1024×1024 RGB')
    print('Verified 2 Xcode projects, 4 shared schemes, local catalog, release settings, icon and web asset.')
    print(f'{digest}  PenguinPaths/index.html ({html.stat().st_size:,} bytes)')
if __name__=='__main__': main()
